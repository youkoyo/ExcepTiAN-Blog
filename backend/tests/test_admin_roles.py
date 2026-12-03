"""Exercise group grants and revocations through the real Django admin forms."""

import pytest
from django.contrib.auth.models import Group, Permission
from django.test import Client
from django.urls import reverse

from content.models import AuditRecord, Content
from content.services import create_draft

pytestmark = pytest.mark.django_db
CONTENT_LIST = reverse("admin:content_content_changelist")
ROLE_LIST = reverse("admin:auth_group_changelist")


def csrf_headers(client: Client) -> dict[str, str]:
    """Read the CSRF token issued by a previously opened admin form."""
    return {"X-CSRFToken": client.cookies["csrftoken"].value}


def test_role_grants_and_revocations_apply_to_an_existing_staff_session(
    browser: Client, make_account
):
    manager = make_account("roles-manager", is_staff=True, is_superuser=True)
    editor = make_account("roles-editor", is_staff=True)
    author = make_account("roles-writer")
    item = create_draft(
        author,
        {"kind": "article", "title": "角色审核测试", "markdown": "测试正文"},
        submit_for_review=True,
    )
    detail = reverse("admin:content_content_change", args=[item.pk])
    moderate = reverse("admin:content_content_moderate", args=[item.pk])
    view, approve = (
        Permission.objects.get(content_type__app_label="content", codename=codename)
        for codename in ("view_content", "moderate_content")
    )

    editor_session = Client(enforce_csrf_checks=True)
    editor_session.force_login(editor)
    assert CONTENT_LIST not in editor_session.get("/admin/").content.decode()
    assert editor_session.get(CONTENT_LIST).status_code == 403

    # 通过组表单配置权限，再通过用户表单分配组，避免测试跳过实际授权入口。
    browser.force_login(manager)
    create_role = reverse("admin:auth_group_add")
    assert browser.get(create_role).status_code == 200
    headers = csrf_headers(browser)
    grant = {"name": "测试内容编辑", "permissions": [view.pk, approve.pk]}
    assert browser.post(create_role, grant, headers=headers).status_code == 302
    role = Group.objects.get(name=grant["name"])
    account_url = reverse("admin:accounts_user_change", args=[editor.pk])
    account = {"email": editor.email, "is_staff": "on", "groups": [role.pk]}
    assert browser.post(account_url, account, headers=headers).status_code == 302
    assert browser.post(account_url, account, headers=headers).status_code == 302
    role_row = browser.get(ROLE_LIST, {"q": role.name}).context["cl"].result_list.get()
    assert role_row.role_member_count == 1

    assert CONTENT_LIST in editor_session.get("/admin/").content.decode()
    assert moderate in editor_session.get(detail).content.decode()
    editor_headers = csrf_headers(editor_session)
    response = editor_session.post(
        moderate, {"action": "approve", "version": item.version}, headers=editor_headers
    )
    assert response.status_code == 302
    item.refresh_from_db()
    assert item.status == Content.State.PUBLISHED

    # 只撤销审核权限时还能阅读详情，登录中的编辑也无法再提交曾经可用的动作。
    role_url = reverse("admin:auth_group_change", args=[role.pk])
    grant["permissions"] = [view.pk]
    assert browser.post(role_url, grant, headers=headers).status_code == 302
    view_only = editor_session.get(detail)
    assert view_only.status_code == 200
    assert moderate not in view_only.content.decode()
    archive = {"action": "moderator_archive", "version": item.version}
    assert (
        editor_session.post(moderate, archive, headers=editor_headers).status_code
        == 404
    )

    item.refresh_from_db()
    assert item.status == Content.State.PUBLISHED

    account["groups"] = []
    assert browser.post(account_url, account, headers=headers).status_code == 302
    assert CONTENT_LIST not in editor_session.get("/admin/").content.decode()
    assert editor_session.get(detail).status_code == 403
    assert (
        editor_session.post(moderate, archive, headers=editor_headers).status_code
        == 404
    )
    # 同一份表单保存两次，只记录一次授予。第二笔账号角色变更来自撤销。
    rows = AuditRecord.objects.filter(actor=manager, event__startswith="role.")
    assert list(rows.order_by("pk").values_list("event", "target_id")) == [
        ("role.group_created", str(role.pk)),
        ("role.user_updated", str(editor.pk)),
        ("role.group_updated", str(role.pk)),
        ("role.user_updated", str(editor.pk)),
    ]


def test_role_deletions_record_each_target(browser: Client, make_account):
    manager = make_account("roles-delete-manager", is_staff=True, is_superuser=True)
    groups = [Group.objects.create(name=f"测试角色 {number}") for number in range(3)]
    group_ids = [group.pk for group in groups]
    browser.force_login(manager)
    delete = reverse("admin:auth_group_delete", args=[group_ids[0]])
    assert browser.get(delete).status_code == 200
    headers = csrf_headers(browser)
    assert browser.post(delete, {"post": "yes"}, headers=headers).status_code == 302
    bulk = {
        "action": "delete_selected",
        "_selected_action": group_ids[1:],
        "post": "yes",
    }
    assert browser.post(ROLE_LIST, bulk, headers=headers).status_code == 302
    assert not Group.objects.filter(pk__in=group_ids).exists()
    assert set(
        AuditRecord.objects.filter(
            actor=manager, event="role.group_deleted"
        ).values_list("target_id", flat=True)
    ) == {str(pk) for pk in group_ids}


@pytest.mark.parametrize("is_staff", [False, True])
def test_only_superusers_can_grant_roles(browser: Client, make_account, is_staff: bool):
    reader = make_account("role-grant-attempt", is_staff=is_staff)
    role = Group.objects.create(name="受保护的角色")
    browser.force_login(reader)
    # 取到有效 CSRF 令牌，确保请求是因角色权限被拒绝。
    browser.get("/admin/" if is_staff else "/admin/login/")
    headers = csrf_headers(browser)
    denied = 403 if is_staff else 302
    role_url = reverse("admin:auth_group_change", args=[role.pk])
    user_url = reverse("admin:accounts_user_change", args=[reader.pk])
    assert browser.get(ROLE_LIST).status_code == denied
    assert (
        browser.post(role_url, {"name": "擅自更改"}, headers=headers).status_code
        == denied
    )
    assert (
        browser.post(
            user_url,
            {
                "email": reader.email,
                "is_staff": "on",
                "is_superuser": "on",
                "groups": [role.pk],
            },
            headers=headers,
        ).status_code
        == denied
    )
    reader.refresh_from_db()
    assert Group.objects.filter(pk=role.pk, name="受保护的角色").exists()
    assert not reader.groups.exists()
    assert not reader.is_superuser
