"""Expose navigation capabilities alongside the current browser session."""

from typing import Any

from allauth.headless.adapter import DefaultHeadlessAdapter
from django.contrib import admin
from django.http import HttpRequest

from assistant.editorial_actions import can_manage_editorial


class BrowserHeadlessAdapter(DefaultHeadlessAdapter):
    """Let the blog show the admin entry using Django's own permission check."""

    def populate_response_meta(
        self, request: HttpRequest, meta: dict[str, Any]
    ) -> None:
        # 登录与会话查询使用同一字段。待验证的登录没有这个权限信息。
        if meta.get("is_authenticated") is True:
            meta["can_access_admin"] = admin.site.has_permission(request)
            meta["can_manage_agent"] = can_manage_editorial(request.user)
