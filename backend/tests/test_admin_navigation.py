"""Check that the Unfold dashboard and direct URLs agree for each staff role."""

import pytest
from django.contrib.auth.models import Permission
from django.test import Client

CONTENT_LISTS = {"/admin/content/content/", "/admin/content/comment/"}
AUDIT_LIST = "/admin/content/auditrecord/"
USAGE_LIST = "/admin/assistant/chatusage/"
SERVER_STATUS = "/admin/server-status/"
ALL_LISTS = CONTENT_LISTS | {
    AUDIT_LIST,
    USAGE_LIST,
    "/admin/content/tag/",
    "/admin/content/publicationpolicy/",
    "/admin/content/sitecopy/",
    "/admin/assistant/editorialdesk/",
    "/admin/assistant/editorialrun/",
    "/admin/accounts/user/",
    "/admin/auth/group/",
    "/admin/account/emailaddress/",
}


@pytest.mark.django_db
@pytest.mark.parametrize(
    ("role", "allowed_urls"),
    [
        ("administrator", ALL_LISTS),
        ("editor", CONTENT_LISTS),
        ("auditor", {AUDIT_LIST}),
        ("staff_without_modules", set()),
    ],
)
def test_staff_navigation_matches_their_access(
    browser: Client, make_account, role: str, allowed_urls: set[str]
) -> None:
    user = make_account(role, is_staff=True, is_superuser=role == "administrator")
    if role == "editor":
        # 即使有审核权限，打开列表仍需要对应模型的查看权限。
        user.user_permissions.add(
            *Permission.objects.filter(
                content_type__app_label="content",
                codename__in=[
                    "view_content",
                    "moderate_content",
                    "view_comment",
                    "moderate_comment",
                ],
            )
        )
    if role == "auditor":
        user.user_permissions.add(
            Permission.objects.get(
                content_type__app_label="content", codename="view_auditrecord"
            )
        )
    browser.force_login(user)
    home = browser.get("/admin/")
    assert home.status_code == 200
    sections = home.context["sidebar_navigation"]
    assert all(section["items"] for section in sections)
    sidebar_titles = {
        item["link"]: item["title"] for section in sections for item in section["items"]
    }
    assert sidebar_titles.pop("/admin/") == "后台首页"
    if role == "administrator":
        assert sidebar_titles.pop(SERVER_STATUS) == "服务器状态"
        assert sidebar_titles.pop("/admin/integrations/mail/") == "邮件服务"
        assert sidebar_titles.pop("/admin/integrations/model/") == "模型服务"
    assert sidebar_titles.keys() == allowed_urls
    # 首页主体继续用 Unfold 默认组件，读取的是 Django 同一份应用列表。
    assert {
        model["admin_url"]: model["name"]
        for app in home.context["app_list"]
        for model in app["models"]
        if model["admin_url"]
    } == sidebar_titles
    for url in ALL_LISTS:
        assert browser.get(url).status_code == (200 if url in allowed_urls else 403)
