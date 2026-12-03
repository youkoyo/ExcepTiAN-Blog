"""Find committed audit events through the read-only admin without copying inputs."""

from datetime import timedelta

import pytest
from django.contrib.auth.models import Permission
from django.test import Client
from django.urls import reverse
from django.utils import timezone

from assistant.actions import propose
from content.audit import audit
from content.models import AuditRecord
from content.services import add_comment, create_draft

pytestmark = pytest.mark.django_db
AUDIT_LIST = reverse("admin:content_auditrecord_changelist")


def test_find_publish_comment_and_confirmation_by_operator_and_day(
    browser: Client, make_account, account_password: str
):
    manager = make_account("audit-manager", is_staff=True, is_superuser=True)
    author = make_account("audit-author")
    manuscript = "测试私稿正文 17a5"
    proposal_input = "测试小管家草稿正文 754e"
    comment_body = "测试评论正文 82b3"
    article = create_draft(
        author,
        {"kind": "article", "title": "发布事件测试", "markdown": manuscript},
        submit_for_review=True,
    )
    browser.force_login(manager)
    detail = reverse("admin:content_content_change", args=[article.pk])
    assert browser.get(detail).status_code == 200
    headers = {"X-CSRFToken": browser.cookies["csrftoken"].value}
    review = reverse("admin:content_content_moderate", args=[article.pk])
    assert (
        browser.post(
            review, {"action": "approve", "version": article.version}, headers=headers
        ).status_code
        == 302
    )

    pending = propose(
        manager,
        "create",
        None,
        {"kind": "article", "title": "确认事件测试", "markdown": proposal_input},
    )
    confirm = f"/api/v1/assistant/actions/{pending['id']}/confirm"
    for _ in range(2):
        assert browser.post(confirm, headers=headers).status_code == 200

    comment = add_comment(author, article.slug, comment_body)
    moderate_comment = reverse("admin:content_comment_moderate", args=[comment.pk])
    assert (
        browser.post(
            moderate_comment,
            {"action": "approved", "version": comment.updated_at.isoformat()},
            headers=headers,
        ).status_code
        == 302
    )

    audit(manager, "content.approve", "old-target")
    AuditRecord.objects.filter(target_id="old-target").update(
        created_at=timezone.now() - timedelta(days=1)
    )
    day = timezone.localdate()
    filters = {
        "q": manager.email,
        "created_at__year": day.year,
        "created_at__month": day.month,
        "created_at__day": day.day,
    }
    result = browser.get(AUDIT_LIST, filters)
    assert result.status_code == 200
    rows = result.context["cl"].result_list
    assert len(rows) == 4  # 小管家确认新增草稿，同时产生一次内容创建记录。
    events = {(row.event, row.target_id) for row in rows}
    assert ("content.approve", str(article.pk)) in events
    assert ("assistant.confirmed", pending["id"]) in events
    assert ("comment.approved", str(comment.pk)) in events

    selected = browser.get(AUDIT_LIST, {**filters, "category": "assistant"})
    record = selected.context["cl"].result_list.get()
    assert record.target_id == pending["id"]
    assert (
        browser.get(AUDIT_LIST, {"q": pending["id"]}).context["cl"].result_list.get().pk
        == record.pk
    )
    record_url = reverse("admin:content_auditrecord_change", args=[record.pk])
    audit_detail = browser.get(record_url)
    assert audit_detail.status_code == 200
    event_time = timezone.localtime(record.created_at).strftime("%Y-%m-%d %H:%M:%S")
    for response in (result, audit_detail):
        page = response.content.decode()
        assert manager.email in page
        assert event_time in page
        assert "确认小管家操作" in page
        assert all(
            value not in page
            for value in (
                manuscript,
                proposal_input,
                comment_body,
                account_password,
                manager.password,
            )
        )


def test_audit_records_cannot_be_created_changed_or_deleted_in_admin(
    browser: Client, make_account
):
    manager = make_account("readonly-audits-manager", is_staff=True, is_superuser=True)
    auditor = make_account("readonly-auditor", is_staff=True)
    editor = make_account("non-auditor", is_staff=True)
    auditor.user_permissions.add(
        Permission.objects.get(
            content_type__app_label="content", codename="view_auditrecord"
        )
    )
    audit(manager, "content.approve", 100)
    record = AuditRecord.objects.get(actor=manager)
    url = reverse("admin:content_auditrecord_change", args=[record.pk])

    browser.force_login(editor)
    assert browser.get(AUDIT_LIST).status_code == 403
    assert browser.get(url).status_code == 403
    for user in (auditor, manager):
        browser.force_login(user)
        assert browser.get(url).status_code == 200
        headers = {"X-CSRFToken": browser.cookies["csrftoken"].value}
        assert (
            browser.post(url, {"target_id": "altered"}, headers=headers).status_code
            == 403
        )
        delete = reverse("admin:content_auditrecord_delete", args=[record.pk])
        assert browser.post(delete, {"post": "yes"}, headers=headers).status_code == 403
        assert browser.get(reverse("admin:content_auditrecord_add")).status_code == 403
    record.refresh_from_db()
    assert record.target_id == "100"
