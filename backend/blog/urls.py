"""Expose the operational probes and the browser authentication API."""

from django.conf import settings
from django.contrib import admin
from django.contrib.staticfiles.urls import staticfiles_urlpatterns
from django.urls import include, path, re_path
from drf_spectacular.views import SpectacularAPIView
from rest_framework.permissions import AllowAny

from assistant.conversation_views import ConversationHistory, Conversations
from assistant.identity import AgentIdentityResource
from assistant.views import AccountUsage, ConfirmAction, chat
from content.site import SiteView, rss, sitemap
from engagement.site_status import LocalWeather, SiteStatus
from integrations.admin_views import configuration_page

from .api import unknown_api
from .health import health, readiness
from .server_status import server_status_page, server_status_snapshot

admin.site.index_template = "admin/site_overview.html"

# Django 从上到下匹配路由。include 先匹配共同前缀，再由子模块匹配剩余路径。
urlpatterns = [
    path("healthz", health, name="health"),
    path("readyz", readiness, name="readiness"),
    path("_allauth/", include("allauth.headless.urls")),
    path(
        "admin/integrations/mail/",
        admin.site.admin_view(configuration_page),
        {"kind": "mail"},
        name="admin_mail_configuration",
    ),
    path(
        "admin/integrations/model/",
        admin.site.admin_view(configuration_page),
        {"kind": "model"},
        name="admin_model_configuration",
    ),
    path(
        "admin/server-status/",
        admin.site.admin_view(server_status_page),
        name="admin_server_status",
    ),
    path(
        "admin/server-status/snapshot/",
        admin.site.admin_view(server_status_snapshot),
        name="admin_server_snapshot",
    ),
    path("admin/", admin.site.urls),
    path("rss.xml", rss, name="rss"),
    path("sitemap.xml", sitemap, name="sitemap"),
    path("api/v1/site", SiteView.as_view()),
    path("api/v1/site/status", SiteStatus.as_view()),
    path("api/v1/site/weather", LocalWeather.as_view()),
    path("api/v1/", include("content.urls")),
    path("api/v1/", include("engagement.urls")),
    path("api/v1/assistant/chat", chat),
    path("api/v1/assistant/identity", AgentIdentityResource.as_view()),
    path("api/v1/assistant/usage", AccountUsage.as_view()),
    path("api/v1/assistant/conversations", Conversations.as_view()),
    path(
        "api/v1/assistant/conversations/<uuid:conversation_id>",
        ConversationHistory.as_view(),
    ),
    # path 转换器把 URL 里的 action_id 转成 UUID 对象，再传给视图。
    path("api/v1/assistant/actions/<uuid:action_id>/confirm", ConfirmAction.as_view()),
    path("api/schema", SpectacularAPIView.as_view(permission_classes=[AllowAny])),
    # 通用 API 404 必须排在具体路由之后，让未匹配的接口仍返回 JSON。
    re_path(r"^api(?:/.*)?$", unknown_api),
]

if settings.DEBUG:
    # 开发服务可直接提供后台静态资源。部署时由静态文件服务器提供。
    urlpatterns += staticfiles_urlpatterns()
