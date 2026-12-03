"""Verify account status from the admin confirmation to the browser session."""

import pytest
from django.contrib.admin.models import LogEntry
from django.test import Client
from django.urls import reverse

SESSION = "/_allauth/browser/v1/auth/session"
STUDIO = "/api/v1/studio/contents"


@pytest.mark.django_db
def test_admin_can_disable_and_reenable_an_account(browser: Client, make_account):
    manager = make_account("user-manager", is_staff=True, is_superuser=True)
    target = make_account("manageable-reader")
    existing = Client()
    existing.force_login(target)
    assert existing.get(SESSION).status_code == 200
    assert existing.get(STUDIO).status_code == 200

    browser.force_login(manager)
    user_list = reverse("admin:accounts_user_changelist")
    assert (
        target.email
        in browser.get(user_list, {"q": "MANAGEABLE-reader"}).content.decode()
    )
    status_url = reverse("admin:accounts_user_status", args=[target.pk])
    detail = reverse("admin:accounts_user_change", args=[target.pk])
    assert browser.get(detail).status_code == 200
    assert browser.get(status_url).status_code == 405
    assert browser.post(status_url, {"action": "disable"}).status_code == 403
    headers = {"X-CSRFToken": browser.cookies["csrftoken"].value}

    for _ in range(2):
        assert (
            browser.post(status_url, {"action": "disable"}, headers=headers).url
            == detail
        )
    target.refresh_from_db()
    assert target.is_active is False
    assert existing.get(SESSION).status_code == 401
    assert existing.get(STUDIO).status_code == 403
    assert (
        "已停用"
        in browser.get(
            user_list, {"q": target.email, "is_active__exact": "0"}
        ).content.decode()
    )
    assert LogEntry.objects.filter(user=manager, object_id=str(target.pk)).count() == 1

    # 工作台旧表单中即使携带状态字段，保存账号资料也不能改变状态。
    assert (
        browser.post(
            detail,
            {"email": target.email, "is_active": "on", "_save": "Save"},
            headers=headers,
        ).status_code
        == 302
    )
    target.refresh_from_db()
    assert target.is_active is False
    assert browser.post(status_url, {"action": "enable"}, headers=headers).url == detail
    target.refresh_from_db()
    assert target.is_active is True


@pytest.mark.django_db
def test_account_status_denies_editors_and_self_deactivation(make_account):
    manager = make_account("protected-manager", is_staff=True, is_superuser=True)
    editor = make_account("status-editor", is_staff=True)
    url = reverse("admin:accounts_user_status", args=[manager.pk])
    client = Client()
    client.force_login(editor)
    assert client.get(reverse("admin:accounts_user_changelist")).status_code == 403
    assert client.post(url, {"action": "disable"}).status_code == 403
    client.force_login(manager)
    detail = reverse("admin:accounts_user_change", args=[manager.pk])
    assert url not in client.get(detail).content.decode()
    assert client.post(url, {"action": "disable"}).status_code == 403
    manager.refresh_from_db()
    assert manager.is_active
