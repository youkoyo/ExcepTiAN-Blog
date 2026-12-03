"""Exercise real admin permissions, usage summaries, and paused API behavior."""

import asyncio
from datetime import timedelta

import pytest
from django.contrib.auth.models import Permission
from django.utils import timezone

from assistant.actions import propose
from assistant.models import ChatUsage, LeaseGate
from content.models import AuditRecord

USAGE_URL = "/admin/assistant/chatusage/"
SWITCH_URL = f"{USAGE_URL}availability/"
CHAT_URL = "/api/v1/assistant/chat"


def csrf(client) -> dict[str, str]:
    return {"X-CSRFToken": client.cookies["csrftoken"].value}


def confirm_url(action: dict) -> str:
    return f"/api/v1/assistant/actions/{action['id']}/confirm"


@pytest.mark.django_db
def test_usage_filters_and_switch_permissions(browser, make_account, settings):
    settings.BLOG_ASSISTANT_MODE = "demo"
    viewer = make_account("usage-viewer", is_staff=True)
    writer = make_account("usage-writer")
    other = make_account("usage-other")
    viewer.user_permissions.add(
        Permission.objects.get(
            content_type__app_label="assistant", codename="view_chatusage"
        )
    )
    today = timezone.localdate()
    ChatUsage.objects.create(user=writer, day=today, charged_tokens=120)
    ChatUsage.objects.create(user=other, day=today, charged_tokens=80)
    ChatUsage.objects.create(
        user=writer, day=today - timedelta(days=3), charged_tokens=55
    )

    browser.force_login(viewer)
    response = browser.get(USAGE_URL)
    assert response.status_code == 200
    assert response.context["can_toggle"] is False
    assert response.context["today_tokens"] == 200
    assert [tokens for _, tokens in response.context["daily_usage"]] == [
        0,
        0,
        0,
        55,
        0,
        0,
        200,
    ]
    assert response.context["daily_usage_scale"] == 200
    assert b"<progress" in response.content
    assert response.context["filtered_tokens"] == 255
    assert response.context["cl"].result_count == 3
    assert not LeaseGate.objects.exists()
    assert b"assistant-filtered-tokens" in response.content

    filtered = browser.get(
        USAGE_URL,
        {
            "q": writer.email,
            "day__gte": today.isoformat(),
            "day__lt": (today + timedelta(days=1)).isoformat(),
        },
    )
    assert filtered.context["today_tokens"] == 200
    assert filtered.context["daily_usage"] == response.context["daily_usage"]
    assert filtered.context["filtered_tokens"] == 120
    assert filtered.context["cl"].result_count == 1
    assert writer.email.encode() in filtered.content
    assert other.email.encode() not in filtered.content
    assert (
        browser.post(
            SWITCH_URL, {"enabled": "0", "version": "1"}, headers=csrf(browser)
        ).status_code
        == 403
    )
    assert not LeaseGate.objects.exists()


@pytest.mark.django_db(transaction=True)
def test_pause_blocks_new_ai_work_and_resume_restores_it(
    browser, make_account, settings
):
    settings.BLOG_ASSISTANT_MODE = "demo"
    author = make_account("assistant-reader")
    manager = make_account("assistant-operator", is_staff=True)
    manager.user_permissions.add(
        *Permission.objects.filter(
            content_type__app_label="assistant",
            codename__in=["view_chatusage", "change_leasegate"],
        )
    )
    # 两个独立会话模拟操作员与作者，作者没有后台用量权限。
    author_browser = type(browser)(enforce_csrf_checks=True)
    author_browser.force_login(author)
    author_browser.get("/_allauth/browser/v1/auth/session")
    author_headers = csrf(author_browser)
    fields = {"kind": "article", "title": "操作确认", "markdown": "一段普通正文"}
    executed = confirm_url(propose(author, "create", None, fields))
    waiting = confirm_url(propose(author, "create", None, fields))
    prior = author_browser.post(executed, headers=author_headers)
    assert prior.status_code == 200

    browser.force_login(manager)
    assert browser.get(SWITCH_URL).status_code == 405
    assert browser.get(USAGE_URL).context["can_toggle"] is True
    pause = {"enabled": "0", "version": "1"}
    assert browser.post(SWITCH_URL, pause).status_code == 403
    headers = csrf(browser)
    assert browser.post(SWITCH_URL, pause, headers=headers).status_code == 302
    assert browser.post(SWITCH_URL, pause, headers=headers).status_code == 302

    def chat():
        return author_browser.post(
            CHAT_URL,
            {"message": "搜索 Django"},
            content_type="application/json",
            headers=author_headers,
        )

    paused = chat()
    assert paused.status_code == 503
    assert paused.json()["code"] == "assistant_paused"
    assert not ChatUsage.objects.exists()
    confirmation = author_browser.post(waiting, headers=author_headers)
    assert confirmation.status_code == 503
    assert confirmation.json()["code"] == "assistant_paused"
    assert author_browser.post(executed, headers=author_headers).json() == prior.json()
    assert author_browser.get("/api/v1/contents").status_code == 200
    assert (
        author_browser.post(
            "/api/v1/studio/contents",
            fields,
            content_type="application/json",
            headers=author_headers,
        ).status_code
        == 201
    )

    assert (
        browser.post(
            SWITCH_URL, {"enabled": "1", "version": "1"}, headers=headers
        ).status_code
        == 302
    )
    assert LeaseGate.objects.get(pk=1).enabled is False
    assert (
        browser.post(
            SWITCH_URL, {"enabled": "1", "version": "2"}, headers=headers
        ).status_code
        == 302
    )
    assert author_browser.post(waiting, headers=author_headers).status_code == 200

    stream = chat()
    assert stream.status_code == 200

    async def collect() -> bytes:
        return b"".join([part async for part in stream.streaming_content])

    assert b"event: done" in asyncio.run(collect())
    assert ChatUsage.objects.get(user=author).charged_tokens == 0
    assert ChatUsage.objects.get(user=author).lease_expires_at is None
    assert set(
        AuditRecord.objects.filter(actor=manager).values_list("event", flat=True)
    ) == {"assistant.paused", "assistant.resumed"}
    assert AuditRecord.objects.filter(actor=manager).count() == 2
