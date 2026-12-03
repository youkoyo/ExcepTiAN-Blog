"""Check current publication counts through the verified account's actual chat route."""

import asyncio
from decimal import Decimal
from uuid import uuid4

import pytest
from asgiref.sync import sync_to_async
from django.db import close_old_connections
from django.test import AsyncClient, override_settings
from pydantic import ValidationError

from assistant.models import ChatUsage
from assistant.publication_evidence import (
    asks_current_article_count,
    published_excerpts,
)
from assistant.tools import run_tool
from content.services import create_draft, save_draft, transition

CHAT = "/api/v1/assistant/chat"


@pytest.mark.django_db(transaction=True)
@override_settings(BLOG_ASSISTANT_MODE="deepseek", DEEPSEEK_API_KEY="never-requests")
def test_count_current_public_articles_without_reading_drafts_or_model(
    make_account, monkeypatch
):
    owner = make_account("count-owner")
    other = make_account("count-other")
    reviewer = make_account("count-reviewer", is_superuser=True, is_staff=True)

    def publish(author, title: str, kind: str = "article"):
        draft = create_draft(author, {"kind": kind, "title": title, "markdown": "正文"})
        queued = transition(author, draft.pk, draft.version, "submit")
        return transition(reviewer, queued.pk, queued.version, "approve")

    publish(owner, "公开文章")
    revised = publish(owner, "编辑中的公开文章")
    save_draft(
        owner,
        revised.pk,
        revised.version,
        {"markdown": "未审核修改"},
        submit_for_review=True,
    )
    for action in ("archive", "delete"):
        item = publish(owner, f"撤销公开 {action}")
        transition(owner, item.pk, item.version, action)
    publish(owner, "公开项目", kind="project")
    publish(other, "他人的文章")
    draft = create_draft(
        owner, {"kind": "article", "title": "私稿", "markdown": "正文"}
    )
    transition(owner, draft.pk, draft.version, "submit")

    # 禁止模型替换数据库统计。这个测试只有真实 Django 查询和 SSE。
    def forbidden_upstream(**_options):
        pytest.fail("The count question must not call the model")

    monkeypatch.setattr("assistant.stream.AsyncOpenAI", forbidden_upstream)
    conversation = uuid4()
    message = {
        "message": "我已经发布了几篇文章？",
        "conversation_id": str(conversation),
    }

    async def ask():
        browser = AsyncClient(enforce_csrf_checks=True)
        try:
            await browser.get("/_allauth/browser/v1/auth/session")
            csrf = {"X-CSRFToken": browser.cookies["csrftoken"].value}
            assert (
                await browser.post(
                    CHAT, message, content_type="application/json", headers=csrf
                )
            ).status_code == 403
            await browser.aforce_login(owner)
            await browser.get("/_allauth/browser/v1/auth/session")
            csrf = {"X-CSRFToken": browser.cookies["csrftoken"].value}
            response = await browser.post(
                CHAT, message, content_type="application/json", headers=csrf
            )
            assert response.status_code == 200
            assert response["Cache-Control"] == "no-store, no-transform"
            wire = b"".join(
                [piece async for piece in response.streaming_content]
            ).decode()
            assert "你目前有 **2 篇**公开文章。" in wire
            assert '"tokens":0' in wire
            detail = await browser.get(
                f"/api/v1/assistant/conversations/{conversation}"
            )
            turn = detail.json()["turns"][0]
            assert turn["allow_private"] is False
            assert turn["text"] == "你目前有 **2 篇**公开文章。"
        finally:
            await sync_to_async(close_old_connections)()

    asyncio.run(ask())
    usage = ChatUsage.objects.get(user=owner)
    assert usage.charged_tokens == 0
    assert usage.estimated_cost_max_cny == Decimal(0)
    assert usage.lease_expires_at is None
    with pytest.raises(ValidationError):
        run_tool(
            owner.pk, False, "count_published_articles", f'{{"user_id":{other.pk}}}'
        )


@pytest.mark.parametrize(
    "message",
    ["我今天发布了几篇文章？", "他已经发布了几篇文章？", "我发布了几篇文章，列一下。"],
)
def test_qualified_questions_still_reach_the_agent(message):
    assert not asks_current_article_count(message)


def test_long_table_retains_column_labels_and_matching_row():
    header = "| 负载 | P95 延迟 |\n| --- | --- |\n"
    rows = "\n".join(f"| 高负载 {index:03} | {index} ms |" for index in range(80))
    result = published_excerpts(header + rows, "高负载 078")
    assert result[0] == header + "| 高负载 078 | 78 ms |"
    assert len(result) == 3 and all(len(text) <= 900 for text in result)
    assert published_excerpts(header + rows, "容器镜像") == []
