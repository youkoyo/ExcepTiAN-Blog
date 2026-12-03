"""Look up public IP city and weather through fixed, cached providers."""

import logging
from collections.abc import Callable
from ipaddress import IPv6Address, ip_address
from math import isfinite
from urllib.parse import urlsplit
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

import httpx
from django.conf import settings
from django.core.cache import cache
from django.http import HttpRequest
from django.http.request import split_domain_port
from django.utils.crypto import salted_hmac

logger = logging.getLogger(__name__)
UPSTREAM_TIMEOUT = httpx.Timeout(4, connect=3)
UNAVAILABLE_CACHE_SECONDS = 30


def public_client_ip(request: HttpRequest) -> str | None:
    """Trust a forwarded header only when the immediate peer is configured."""
    peer = request.META.get("REMOTE_ADDR", "")
    address = (
        request.META.get("HTTP_X_REAL_IP", "")
        if peer in settings.BLOG_TRUSTED_PROXY_IPS
        else peer
    )
    try:
        ip = ip_address(address)
    except ValueError:
        return None
    if isinstance(ip, IPv6Address) and ip.ipv4_mapped:
        ip = ip.ipv4_mapped
    return (
        str(ip) if ip.is_global and not ip.is_multicast and "%" not in str(ip) else None
    )


def _json(url: str, params: dict) -> dict:
    try:
        response = httpx.get(
            url, params=params, timeout=UPSTREAM_TIMEOUT, follow_redirects=False
        )
        response.raise_for_status()
        data = response.json()
    except (httpx.HTTPError, ValueError) as exc:
        # The request URL or exception can contain a reader's IP or coordinates.
        logger.warning(
            "Weather upstream failed: provider=%s reason=%s status=%s",
            urlsplit(url).hostname,
            type(exc).__name__,
            exc.response.status_code if isinstance(exc, httpx.HTTPStatusError) else "-",
        )
        return {}
    return data if isinstance(data, dict) else {}


def _cached_lookup(key: str, lookup: Callable[[], dict], ttl: int) -> dict:
    """Keep a short cooldown on empty results so transient failures recover quickly."""
    cached = cache.get(key)
    if cached is not None:
        return cached
    result = lookup()
    if result:
        cache.set(key, result, ttl)
        return result
    cache.add(key, result, UNAVAILABLE_CACHE_SECONDS)
    return cache.get(key, result)


def _number(value: object, limit: int) -> bool:
    return type(value) in (int, float) and -limit <= value <= limit and isfinite(value)


def _city(address: str, language: str) -> dict:
    # 本地预览用空路径参数，请定位服务直接按请求的公网出口返回城市。
    data = _json(
        f"https://ipwho.is/{address}",
        {"fields": "success,city,latitude,longitude,timezone.id", "lang": language},
    )
    if data.get("success") is not True:
        return {}
    zone = data.get("timezone")
    return _normalize_city(
        data.get("city"),
        data.get("latitude"),
        data.get("longitude"),
        zone.get("id") if isinstance(zone, dict) else None,
    )


def _named_city(name: str, language: str) -> dict:
    """Resolve a reader-supplied city name without forwarding their IP."""
    results = _json(
        "https://geocoding-api.open-meteo.com/v1/search",
        {"name": name, "language": language, "count": 1},
    ).get("results")
    if not isinstance(results, list) or not results or not isinstance(results[0], dict):
        return {}
    city = results[0]
    return _normalize_city(
        city.get("name"),
        city.get("latitude"),
        city.get("longitude"),
        city.get("timezone"),
    )


def _normalize_city(city: object, lat: object, lon: object, zone: object) -> dict:
    if (
        not isinstance(city, str)
        or not city.strip()
        or not _number(lat, 90)
        or not _number(lon, 180)
    ):
        return {}
    try:
        zone = ZoneInfo(zone).key if isinstance(zone, str) else None
    except (ValueError, ZoneInfoNotFoundError):
        zone = None
    return {
        "city": city.strip()[:100],
        "lat": round(lat, 1),
        "lon": round(lon, 1),
        "timezone": zone,
    }


def _conditions(lat: float, lon: float) -> dict:
    result = _json(
        "https://api.open-meteo.com/v1/forecast",
        {
            "latitude": lat,
            "longitude": lon,
            "current": "temperature_2m,weather_code,is_day",
        },
    ).get("current")
    if not isinstance(result, dict):
        return {}
    temperature, code, day = (
        result.get(key) for key in ("temperature_2m", "weather_code", "is_day")
    )
    if not _number(temperature, 100) or type(code) is not int or not 0 <= code <= 99:
        return {}
    return {"temperature": round(temperature), "code": code, "is_day": day != 0}


def weather_for_reader(
    request: HttpRequest, language: str, city_name: str = ""
) -> dict:
    """Return approximate city and conditions without returning or storing the raw IP."""
    language = language if language in {"zh", "ja"} else "en"
    if city_name:
        key = salted_hmac("chosen-weather-city", city_name.casefold()).hexdigest()
        city = _cached_lookup(
            f"chosen-weather-city:{key}:{language}",
            lambda: _named_city(city_name, language),
            900,
        )
    else:
        ip = public_client_ip(request)
        if ip is None and not _allow_local_egress(request):
            return {}
        key = salted_hmac("reader-city", ip).hexdigest() if ip else "local-egress"
        provider_language = "zh-CN" if language == "zh" else language
        city = _cached_lookup(
            f"reader-city:{key}:{language}",
            lambda: _city(ip or "", provider_language),
            900,
        )
    if not city:
        return {}
    lat, lon = city["lat"], city["lon"]
    conditions = _cached_lookup(
        f"reader-weather:{lat}:{lon}", lambda: _conditions(lat, lon), 600
    )
    return {
        "city": city["city"],
        "timezone": city["timezone"],
        "conditions": conditions or None,
    }


def _allow_local_egress(request: HttpRequest) -> bool:
    """Allow the authorized preview to resolve its own egress, never a deployed request."""
    return (
        settings.DEBUG
        and settings.BLOG_WEATHER_LOCAL_EGRESS
        and request.META.get("REMOTE_ADDR") in {"127.0.0.1", "::1"}
        and split_domain_port(request.get_host())[0]
        in {"localhost", "127.0.0.1", "[::1]"}
    )
