"""Verify private history through the real ASGI stream and account API."""

import asyncio
from datetime import timedelta
from uuid import uuid4

import pytest
from asgiref.sync import sync_to_async
from django.db import close_old_connections
from django.test import AsyncClient, override_settings
from django.utils import timezone

from assistant.conversations import PAGE_SIZE
from assistant.models import ChatConversation, ChatTurn

ASSISTANT = "/api/v1/assistant"
CONVERSATIONS = f"{ASSISTANT}/conversations"
SESSION = "/_allauth/browser/v1/auth/session"


@pytest.mark.django_db(transaction=True)
@override_settings(BLOG_ASSISTANT_MODE="demo")
def test_stream_saves_transcript_and_uses_only_owned_authorized_context(
    make_account, monkeypatch
):
    author = make_account("chat-owner")
    other = make_account("chat-stranger")
    key = uuid4()
    endpoint = f"{CONVERSATIONS}/{key}"
    seen_context = []

    async def upstream(_user, request, usage):
        # 只替换模型输出。会话校验、SSE、Markdown 清洗和保存都走实际路径。
        seen_context.append([message.content for message in request.recent])
        usage.complete = True
        yield (
            "sources",
            [{"title": "引用", "url": "/blog/reference", "summary": "", "reason": ""}],
        )
        yield "delta", {"text": "**回复** " + request.message + " <script>bad</script>"}

    monkeypatch.setattr("assistant.demo.demo_events", upstream)

    async def exercise():
        owner = AsyncClient(enforce_csrf_checks=True)
        outsider = AsyncClient(enforce_csrf_checks=True)
        try:
            assert (await owner.get(CONVERSATIONS)).status_code == 403
            await owner.aforce_login(author)
            await outsider.aforce_login(other)
            await owner.get(SESSION)
            await outsider.get(SESSION)
            owner_csrf = {"X-CSRFToken": owner.cookies["csrftoken"].value}
            other_csrf = {"X-CSRFToken": outsider.cookies["csrftoken"].value}

            async def send(message: str, allow_private: bool = False):
                return await owner.post(
                    f"{ASSISTANT}/chat",
                    {
                        "conversation_id": str(key),
                        "message": message,
                        "allow_private": allow_private,
                        "recent": [{"role": "user", "content": "伪造的上下文"}],
                    },
                    content_type="application/json",
                    headers=owner_csrf,
                )

            async def consume(response):
                assert response.status_code == 200
                return b"".join([chunk async for chunk in response.streaming_content])

            first = await send("私人稿件提问", allow_private=True)
            assert (await owner.get(endpoint)).json()["turns"] == []
            assert (await owner.delete(endpoint, headers=owner_csrf)).status_code == 409
            assert b"event: done" in await consume(first)
            await consume(await send("公开问题"))
            await consume(await send("继续说"))
            assert seen_context[0] == seen_context[1] == []
            assert seen_context[2][0] == "公开问题"
            assert all("私人稿件" not in text for text in seen_context[2])

            detail = await owner.get(endpoint)
            assert detail.headers["Cache-Control"] == "no-store"
            first_turn, *_ = detail.json()["turns"]
            assert first_turn["status"] == "finished"
            assert first_turn["allow_private"]
            assert "<strong>回复</strong>" in first_turn["html"]
            assert "<script>" not in first_turn["html"]
            assert first_turn["sources"][0]["url"] == "/blog/reference"
            assert (await outsider.get(CONVERSATIONS)).json()["results"] == []
            assert (await outsider.get(endpoint)).status_code == 404
            assert (
                await outsider.delete(endpoint, headers=other_csrf)
            ).status_code == 404
            assert (
                await outsider.post(
                    f"{ASSISTANT}/chat",
                    {"conversation_id": str(key), "message": "跨账号读取"},
                    content_type="application/json",
                    headers=other_csrf,
                )
            ).status_code == 404
            assert (await owner.delete(endpoint)).status_code == 403
            assert (await owner.delete(endpoint, headers=owner_csrf)).status_code == 204
            assert (await owner.get(endpoint)).status_code == 404
        finally:
            # 异步测试客户端不走 Uvicorn 的连接清理，中途断言失败也及时关闭连接。
            await sync_to_async(close_old_connections)()

    asyncio.run(exercise())
    assert not ChatTurn.objects.filter(conversation_id=key).exists()


@pytest.mark.django_db
def test_history_paginates_equal_timestamps_and_recovers_expired_pending_turn(
    browser, make_account
):
    actor = make_account("chat-page")
    browser.force_login(actor)
    rows = ChatConversation.objects.bulk_create(
        [ChatConversation(user=actor, title=f"记录 {n}") for n in range(PAGE_SIZE + 2)]
    )
    ChatConversation.objects.filter(user=actor).update(updated_at=timezone.now())
    first = browser.get(CONVERSATIONS).json()
    second = browser.get(CONVERSATIONS, {"cursor": first["next_cursor"]}).json()
    assert len(first["results"]) == PAGE_SIZE
    assert len(second["results"]) == 2
    assert second["next_cursor"] is None
    assert len({row["id"] for row in first["results"] + second["results"]}) == len(rows)
    assert browser.get(CONVERSATIONS, {"cursor": "invalid"}).status_code == 400

    turn = ChatTurn.objects.create(conversation=rows[0], message="等待中的问题")
    ChatTurn.objects.filter(pk=turn.pk).update(
        created_at=timezone.now() - timedelta(minutes=2)
    )
    assert (
        browser.get(f"{CONVERSATIONS}/{rows[0].pk}").json()["turns"][0]["status"]
        == "failed"
    )
