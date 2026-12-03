"""Serve the homepage status and accept CSRF-protected browser heartbeats."""

from django.http import HttpRequest
from django.utils.decorators import method_decorator
from django.views.decorators.cache import never_cache
from django.views.decorators.csrf import csrf_protect, ensure_csrf_cookie
from drf_spectacular.utils import extend_schema
from rest_framework import generics, serializers
from rest_framework.permissions import AllowAny
from rest_framework.response import Response

from .presence import record_browser, site_statistics
from .site_weather import weather_for_reader


class StatisticsFields(serializers.Serializer):
    visitors = serializers.IntegerField(min_value=0)
    users = serializers.IntegerField(min_value=0)
    days_online = serializers.IntegerField(min_value=0, allow_null=True)


class BrowserFields(serializers.Serializer):
    browser_id = serializers.UUIDField()


class ConditionsFields(serializers.Serializer):
    temperature = serializers.IntegerField()
    code = serializers.IntegerField()
    is_day = serializers.BooleanField()


class LocalWeatherFields(serializers.Serializer):
    city = serializers.CharField()
    timezone = serializers.CharField(allow_null=True)
    conditions = ConditionsFields(allow_null=True)


class LocalWeatherQuery(serializers.Serializer):
    lang = serializers.ChoiceField(choices=("zh", "en", "ja"), default="en")
    city = serializers.CharField(min_length=2, max_length=80, required=False)


@method_decorator([never_cache, ensure_csrf_cookie, csrf_protect], name="dispatch")
class SiteStatus(generics.GenericAPIView):
    permission_classes = [AllowAny]
    serializer_class = StatisticsFields

    def get(self, request: HttpRequest) -> Response:
        return Response(site_statistics())

    @extend_schema(request=BrowserFields, responses=StatisticsFields)
    def post(self, request: HttpRequest) -> Response:
        ping = BrowserFields(data=request.data)
        ping.is_valid(raise_exception=True)
        record_browser(ping.validated_data["browser_id"], request.user)
        return Response(site_statistics())


@method_decorator(never_cache, name="dispatch")
class LocalWeather(generics.GenericAPIView):
    permission_classes = [AllowAny]
    serializer_class = LocalWeatherFields

    @extend_schema(
        parameters=[LocalWeatherQuery], responses={200: LocalWeatherFields, 204: None}
    )
    def get(self, request: HttpRequest) -> Response:
        query = LocalWeatherQuery(data=request.query_params)
        query.is_valid(raise_exception=True)
        result = weather_for_reader(
            request, query.validated_data["lang"], query.validated_data.get("city", "")
        )
        return Response(result) if result else Response(status=204)
