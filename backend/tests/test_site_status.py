"""Check aggregate visibility, heartbeat CSRF and an isolated weather provider."""

from datetime import timedelta
from unittest.mock import patch
from uuid import uuid4

import pytest
from django.core.cache import cache
from django.utils import timezone
from rest_framework.test import APIClient
from test_site_workflow import client_for

from engagement.models import BrowserPresence

STATUS = "/api/v1/site/status"
WEATHER = "/api/v1/site/weather?lang=zh"


@pytest.mark.django_db
def test_site_and_admin_share_counts_without_counting_tabs_or_old_visits(
    settings, make_account
):
    settings.BLOG_LAUNCH_DATE = (timezone.localdate() - timedelta(days=12)).isoformat()
    browser = APIClient(enforce_csrf_checks=True)
    guest = {"browser_id": str(uuid4())}
    assert browser.post(STATUS, guest, format="json").status_code == 403
    initial = browser.get(STATUS)
    assert initial.json() == {"visitors": 0, "users": 0, "days_online": 12}
    options = {"format": "json", "HTTP_X_CSRFTOKEN": browser.cookies["csrftoken"].value}
    assert browser.post(STATUS, guest, **options).status_code == 200
    assert browser.post(STATUS, guest, **options).json()["visitors"] == 1
    BrowserPresence.objects.create(
        browser_id=uuid4(), last_seen=timezone.now() - timedelta(minutes=3)
    )

    account = make_account("presence-reader")
    user = client_for(account)
    # Opening a second tab keeps one browser ID. A second device also counts as one signed-in account.
    device = {"browser_id": str(uuid4())}
    assert user.post(STATUS, device, format="json").status_code == 200
    assert (
        user.post(STATUS, {"browser_id": str(uuid4())}, format="json").status_code
        == 200
    )
    snapshot = browser.get(STATUS)
    assert "no-store" in snapshot.headers["Cache-Control"]
    expected = {"visitors": 1, "users": 1, "days_online": 12}
    assert snapshot.json() == expected
    assert browser.get("/admin/").status_code == 302
    admin = client_for(make_account("presence-admin", is_staff=True, is_superuser=True))
    dashboard = admin.get("/admin/")
    assert dashboard.status_code == 200
    assert dashboard.context["site_statistics"] == expected
    assert dashboard.context["online_chart_scale"] == 1
    assert dashboard.content.count(b'style="width: 100%"') == 2
    assert "建站天数" in dashboard.content.decode()


def test_weather_ignores_spoofed_private_peer_and_omits_coordinates(
    settings, monkeypatch
):
    cache.clear()
    calls = []

    def fetch(url, params):
        calls.append((url, params))
        if "ipwho.is" in url:
            return {
                "success": True,
                "city": "上海",
                "latitude": 31.23,
                "longitude": 121.47,
                "timezone": {"id": "Asia/Shanghai"},
            }
        return {"current": {"temperature_2m": 19.6, "weather_code": 2, "is_day": 1}}

    monkeypatch.setattr("engagement.site_weather._json", fetch)
    browser = APIClient()
    settings.DEBUG = False
    settings.BLOG_TRUSTED_PROXY_IPS = set()
    assert browser.get(WEATHER, HTTP_X_REAL_IP="8.8.4.4").status_code == 204
    assert not calls

    settings.BLOG_TRUSTED_PROXY_IPS = {"127.0.0.1"}
    for _ in range(2):
        response = browser.get(WEATHER, HTTP_X_REAL_IP="8.8.4.4")
        assert response.json() == {
            "city": "上海",
            "timezone": "Asia/Shanghai",
            "conditions": {"temperature": 20, "code": 2, "is_day": True},
        }
        assert "no-store" in response.headers["Cache-Control"]
    assert len(calls) == 2
    assert calls[1][1]["latitude"] == 31.2
    cache.clear()


def test_manual_city_weather_works_from_loopback_without_ip_lookup(
    settings, monkeypatch
):
    cache.clear()
    settings.BLOG_TRUSTED_PROXY_IPS = set()
    calls = []

    def fetch(url, params):
        calls.append((url, params))
        if "geocoding-api" in url:
            return {
                "results": [
                    {
                        "name": "上海",
                        "latitude": 31.23,
                        "longitude": 121.47,
                        "timezone": "Asia/Shanghai",
                    }
                ]
            }
        return {"current": {"temperature_2m": 19.6, "weather_code": 2, "is_day": 1}}

    monkeypatch.setattr("engagement.site_weather._json", fetch)
    browser = APIClient()
    assert browser.get(WEATHER, HTTP_HOST="localhost").status_code == 204
    assert browser.get(WEATHER + "&city=x", HTTP_HOST="localhost").status_code == 400
    assert calls == []

    for _ in range(2):
        response = browser.get(WEATHER + "&city=Shanghai", HTTP_HOST="localhost:2323")
        assert response.status_code == 200
        assert response.json()["city"] == "上海"
        assert response.json()["conditions"]["temperature"] == 20
    assert calls[0][0] == "https://geocoding-api.open-meteo.com/v1/search"
    assert not any("ipwho" in url for url, _ in calls)
    assert len(calls) == 2
    cache.clear()


def test_weather_recovers_after_short_cache_for_unavailable_forecast(monkeypatch):
    cache.clear()
    forecasts = iter(
        [
            {},
            {"current": {"temperature_2m": 13.4, "weather_code": 0, "is_day": 0}},
        ]
    )

    def fetch(url, params):
        if "geocoding-api" in url:
            return {
                "results": [
                    {
                        "name": "上海",
                        "latitude": 31.2,
                        "longitude": 121.5,
                        "timezone": "Asia/Shanghai",
                    }
                ]
            }
        return next(forecasts)

    monkeypatch.setattr("engagement.site_weather._json", fetch)
    browser = APIClient()
    url = WEATHER + "&city=Shanghai"
    with patch(
        "django.core.cache.backends.locmem.time.time", return_value=1000
    ) as time:
        assert browser.get(url).json()["conditions"] is None
        time.return_value += 29
        assert browser.get(url).json()["conditions"] is None
        time.return_value += 2
        assert browser.get(url).json()["conditions"] == {
            "temperature": 13,
            "code": 0,
            "is_day": False,
        }
        time.return_value += 40
        assert browser.get(url).json()["conditions"]["temperature"] == 13
    cache.clear()


def test_local_egress_weather_requires_opt_in_and_a_local_debug_request(
    settings, monkeypatch
):
    cache.clear()
    settings.ALLOWED_HOSTS = ["localhost", "127.0.0.1", "[::1]", "blog.example.test"]
    settings.BLOG_TRUSTED_PROXY_IPS = set()
    settings.DEBUG = True
    settings.BLOG_WEATHER_LOCAL_EGRESS = False
    calls = []

    def fetch(url, params):
        calls.append((url, params))
        if url == "https://ipwho.is/":
            return {
                "success": True,
                "city": "上海",
                "latitude": 31.23,
                "longitude": 121.47,
                "timezone": {"id": "Asia/Shanghai"},
            }
        assert url == "https://api.open-meteo.com/v1/forecast"
        return {"current": {"temperature_2m": 19.6, "weather_code": 2, "is_day": 1}}

    monkeypatch.setattr("engagement.site_weather._json", fetch)
    browser = APIClient()
    localhost = "localhost:2323"
    assert browser.get(WEATHER, HTTP_HOST=localhost).status_code == 204

    settings.BLOG_WEATHER_LOCAL_EGRESS = True
    assert (
        browser.get(WEATHER, HTTP_HOST=localhost, REMOTE_ADDR="192.168.1.2").status_code
        == 204
    )
    assert browser.get(WEATHER, HTTP_HOST="blog.example.test").status_code == 204
    settings.DEBUG = False
    assert browser.get(WEATHER, HTTP_HOST=localhost).status_code == 204
    assert calls == []

    settings.DEBUG = True
    for host, peer in (
        (localhost, "127.0.0.1"),
        ("127.0.0.1:2323", "127.0.0.1"),
        ("[::1]:2323", "::1"),
    ):
        response = browser.get(WEATHER, HTTP_HOST=host, REMOTE_ADDR=peer)
        assert response.status_code == 200
        assert response.json() == {
            "city": "上海",
            "timezone": "Asia/Shanghai",
            "conditions": {"temperature": 20, "code": 2, "is_day": True},
        }
        assert "no-store" in response.headers["Cache-Control"]
    assert len(calls) == 2
    assert calls[0][0] == "https://ipwho.is/"
    assert calls[1][1]["latitude"] == 31.2
    cache.clear()
