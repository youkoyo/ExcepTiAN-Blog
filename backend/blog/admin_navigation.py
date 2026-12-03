"""Organize the Django admin modules the current account can open."""

from typing import Any

from allauth.account.models import EmailAddress
from django.contrib import admin
from django.contrib.auth.models import Group
from django.http import HttpRequest
from django.urls import reverse

from accounts.models import User
from assistant.models import ChatUsage, EditorialDesk, EditorialRun
from content.models import (
    AuditRecord,
    Comment,
    Content,
    PublicationPolicy,
    SiteCopy,
    Tag,
)
from engagement.presence import site_statistics

from .server_status import can_view_server_status

SECTIONS = (
    (
        "内容管理",
        (
            (Content, "内容审核", "article"),
            (PublicationPolicy, "发布设置", "settings"),
            (Comment, "评论审核", "forum"),
            (Tag, "标签管理", "label"),
        ),
    ),
    (
        "账号与权限",
        (
            (User, "用户管理", "person"),
            (Group, "角色与权限", "groups"),
            (EmailAddress, "邮箱记录", "mail"),
        ),
    ),
    (
        "运营",
        (
            (SiteCopy, "站点文案", "edit_note"),
            (AuditRecord, "审计记录", "receipt_long"),
            (ChatUsage, "AI 用量与开关", "smart_toy"),
            (EditorialDesk, "Agent 资料与定时发帖", "smart_toy"),
            (EditorialRun, "定时发帖记录", "history"),
        ),
    ),
)
APP_TITLES = {
    "content": "内容管理",
    "accounts": "用户账号",
    "auth": "角色管理",
    "account": "邮箱验证",
}


def sidebar_navigation(request: HttpRequest) -> list[dict[str, Any]]:
    """Build Unfold links from the same permission-filtered list as the home page."""
    # Django 只为能查看或修改的后台列表提供 admin_url，添加权限本身不能打开列表。
    destinations = {
        module["model"]: module["admin_url"]
        for app in admin.site.get_app_list(request)
        for module in app["models"]
        if module["admin_url"]
    }
    groups = [
        {
            "items": [
                {
                    "title": "后台首页",
                    "icon": "dashboard",
                    "link": reverse("admin:index"),
                }
            ]
        }
    ]
    for title, entries in SECTIONS:
        items = [
            {"title": label, "icon": icon, "link": destinations[model]}
            for model, label, icon in entries
            if model in destinations
        ]
        if items:
            groups.append({"title": title, "separator": True, "items": items})
    if can_view_server_status(request):
        items = [
            {
                "title": "服务器状态",
                "icon": "monitoring",
                "link": reverse("admin_server_status"),
            },
            {
                "title": "邮件服务",
                "icon": "mail",
                "link": reverse("admin_mail_configuration"),
            },
            {
                "title": "模型服务",
                "icon": "smart_toy",
                "link": reverse("admin_model_configuration"),
            },
        ]
        groups.append(
            {
                "title": "运维",
                "separator": True,
                "items": items,
            }
        )
    return groups


def dashboard_labels(_request: HttpRequest, context: dict[str, Any]) -> dict[str, Any]:
    """Reuse sidebar labels on the default dashboard without changing permissions."""
    titles = {model: label for _, entries in SECTIONS for model, label, _ in entries}
    # Unfold 已准备好首页能显示的模块、列表和创建链接，只调整显示名称。
    groups = context["app_list"]
    for group in groups:
        group["name"] = APP_TITLES.get(group["app_label"], group["name"])
        for module in group["models"]:
            module["name"] = titles.get(module["model"], module["name"])
    groups.sort(key=lambda group: group["app_label"] != "content")
    statistics = site_statistics()
    context["site_statistics"] = statistics
    # 两条柱使用同一人数刻度，站龄使用独立的天数单位。
    context["online_chart_scale"] = max(
        statistics["visitors"] or 0, statistics["users"] or 0, 1
    )
    return context
