"""Cover stream failures, private ownership, and idempotent action confirmation."""

import asyncio
import json
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from threading import Barrier
from unittest.mock import patch

import pytest
from asgiref.sync import sync_to_async
from django.db import close_old_connections
from django.test import AsyncClient, override_settings
from django.utils import timezone
from rest_framework.exceptions import Throttled
from rest_framework.test import APIClient

from assistant import quota
from assistant.actions import confirm, propose
from assistant.models import ChatUsage, PendingAction
from assistant.stream import MAX_REPLY_MARKDOWN_CHARS, ChatRequest, chat_stream
from content.models import AuditRecord, Content
from content.services import create_draft

API = "/api/v1/assistant"


def before_action(actor, item, operation):
    candidate = propose(
        actor,
        operation,
        item.pk,
        {"markdown": "更新后的正文"} if operation == "edit" else {},
    )
    return f"{API}/actions/{candidate['id']}/confirm"


@pytest.mark.django_db
def test_confirm_rechecks_owner_revision_and_expiry(make_account):
    actor = make_account("actor")
    other = make_account("other")
    item = create_draft(
        actor, {"kind": "article", "title": "初始草稿", "markdown": "原稿"}
    )
    client, stranger = APIClient(), APIClient()
    client.force_login(actor)
    stranger.force_login(other)

    endpoint = before_action(actor, item, "edit")
    assert stranger.post(endpoint).status_code == 404
    result = client.post(endpoint)
    assert result.status_code == 200
    assert client.post(endpoint).json() == result.json()
    item.refresh_from_db()
    assert item.draft.markdown == "更新后的正文"
    assert item.revisions.count() == 2

    stale = before_action(actor, item, "edit")
    item.version += 1
    item.save(update_fields=["version"])
    assert client.post(stale).status_code == 409
    expired = before_action(actor, item, "delete")
    PendingAction.objects.filter(pk=expired.split("/")[-2]).update(
        expires_at=timezone.now() - timedelta(seconds=1)
    )
    assert client.post(expired).status_code == 410

    fresh = before_action(actor, item, "delete")
    assert client.post(fresh).json()["status"] == "deleted"
    assert client.get(f"/api/v1/studio/contents/{item.id}").status_code == 404


# 允许真实提交，让不同线程中的数据库连接都能看到相同的测试数据和行锁。
@pytest.mark.django_db(transaction=True)
def test_concurrent_confirm_only_creates_one_draft(make_account):
    actor = make_account("actor")
    pending = propose(
        actor,
        "create",
        None,
        {"kind": "article", "title": "并发草稿", "markdown": "同一个动作"},
    )
    # 两个线程在屏障处互相等候，避免一个线程已经确认完，另一个才开始。
    barrier = Barrier(2)

    def apply():
        close_old_connections()
        try:
            barrier.wait(timeout=10)
            return confirm(actor, pending["id"])
        finally:
            close_old_connections()

    with ThreadPoolExecutor(2) as pool:
        left, right = pool.submit(apply), pool.submit(apply)
        assert left.result(timeout=10) == right.result(timeout=10)
    assert Content.objects.filter(owner=actor).count() == 1
    assert (
        AuditRecord.objects.filter(actor=actor, event="assistant.confirmed").count()
        == 1
    )


@pytest.mark.django_db
@override_settings(
    BLOG_ASSISTANT_RESERVATION=10,
    BLOG_ASSISTANT_USER_BUDGET=10,
    BLOG_ASSISTANT_SITE_BUDGET=40,
)
def test_quota_limits_both_concurrency_and_daily_budget(make_account):
    # 用很小的配额检查边界，无需真的连外部模型消耗 token。
    people = [make_account(f"actor-{idx}") for idx in range(3)]
    first, second = quota.reserve(people[0].pk), quota.reserve(people[1].pk)
    with pytest.raises(Throttled):
        quota.reserve(people[0].pk)
    with pytest.raises(Throttled):
        quota.reserve(people[2].pk)
    quota.release(first, None)
    quota.release(second, 0)
    with pytest.raises(Throttled):
        quota.reserve(people[0].pk)
    assert quota.reserve(people[2].pk)


@pytest.mark.django_db(transaction=True)
@override_settings(BLOG_ASSISTANT_MODE="demo")
def test_asgi_stream_emits_proposal_without_writing_content(make_account):
    actor = make_account("actor")

    # 让 Django 异步测试客户端发请求并消费 SSE，确认发了提议却没有直接保存草稿。
    async def browser_flow():
        browser = AsyncClient(enforce_csrf_checks=True)
        await browser.aforce_login(actor)
        await browser.get("/_allauth/browser/v1/auth/session")
        params = {"message": "帮我写一篇 PostgreSQL 学习笔记"}
        assert (
            await browser.post(API + "/chat", params, content_type="application/json")
        ).status_code == 403
        response = await browser.post(
            API + "/chat",
            params,
            content_type="application/json",
            headers={"X-CSRFToken": browser.cookies["csrftoken"].value},
        )
        assert response.status_code == 200
        assert response.headers["X-Accel-Buffering"] == "no"
        return b"".join([block async for block in response.streaming_content]).decode()

    output = asyncio.run(browser_flow())
    packets = {
        line.splitlines()[0]: json.loads(line.splitlines()[1][6:])
        for line in output.strip().split("\n\n")
    }
    assert packets["event: action_proposal"]["operation"] == "create"
    assert packets["event: done"]["mode"] == "demo"
    assert "请核对目标与预览" in packets["event: done"]["html"]
    assert not Content.objects.filter(owner=actor).exists()
    assert not ChatUsage.objects.filter(
        user=actor, lease_expires_at__isnull=False
    ).exists()


@pytest.mark.django_db(transaction=True)
def test_stream_fault_and_cancellation_release_the_lease(make_account):
    actor = make_account("actor")

    async def simulate(fault: bool):
        usage = await sync_to_async(quota.reserve)(actor.pk)

        async def upstream(*args):
            yield "delta", {"text": "首段"}
            if fault:
                raise ConnectionError("simulated provider cut")
            await asyncio.sleep(5)

        with patch("assistant.stream.deepseek_events", upstream):
            stream = chat_stream(
                actor.pk, usage, ChatRequest(message="测试"), "deepseek"
            )
            first = await anext(stream)
            assert b"event: delta" in first
            if fault:
                remainder = [block async for block in stream]
                assert any(b"event: error" in block for block in remainder)
            else:
                task = asyncio.create_task(anext(stream))
                await asyncio.sleep(0)
                task.cancel()
                with pytest.raises(asyncio.CancelledError):
                    await task
        return usage

    async def exercise():
        try:
            return await simulate(True), await simulate(False)
        finally:
            # The direct iterator test has no ASGI request-finished connection cleanup.
            await sync_to_async(close_old_connections)()

    first, second = asyncio.run(exercise())
    assert (
        ChatUsage.objects.filter(
            pk__in=[first, second], lease_expires_at__isnull=True
        ).count()
        == 2
    )


@pytest.mark.parametrize("error", [True, False], ids=["error", "overlong"])
def test_final_html_is_optional_for_unrenderable_replies(monkeypatch, error):
    text = "已有回复" if error else "x" * (MAX_REPLY_MARKDOWN_CHARS + 1)

    async def upstream(_user, _request, usage):
        yield "delta", {"text": text}
        if error:
            yield "error", {"message": "输出已达上限"}
        usage.tokens = 40
        usage.complete = True

    monkeypatch.setattr("assistant.stream.deepseek_events", upstream)
    with patch.object(quota, "release") as release:

        async def read_stream():
            return [
                frame.decode()
                async for frame in chat_stream(
                    1, 3, ChatRequest(message="测试"), "deepseek"
                )
            ]

        frames = asyncio.run(read_stream())

    assert json.loads(frames[0].splitlines()[1].removeprefix("data: ")) == {
        "text": text
    }
    if error:
        assert frames[-2].startswith("event: error\n")
    assert frames[-1] == 'event: done\ndata: {"mode":"deepseek","tokens":40}\n\n'
    release.assert_called_once_with(3, 40, cost=None)
