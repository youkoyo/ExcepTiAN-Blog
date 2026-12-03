"""Test schedule, author profile, review independence, and one post per day."""

import json
from datetime import datetime, timedelta
from types import SimpleNamespace
from unittest.mock import patch
from zoneinfo import ZoneInfo

import httpx
import pytest
from rest_framework.exceptions import PermissionDenied
from rest_framework.test import APIClient
from test_site_workflow import client_for, draft, moderate, submit

from assistant.editorial import configure_identity, run_due
from assistant.editorial_feeds import FEEDS_BY_TOPIC
from assistant.editorial_provider import (
    EditorialFailure,
    collect_sources,
    generate_digest,
    parse_digest_response,
    recent_search_query,
    recent_sources,
)
from assistant.models import EditorialRun
from assistant.tools import run_tool, tool_schema

NOW = datetime(2026, 12, 2, 9, tzinfo=ZoneInfo("Asia/Shanghai"))


@pytest.mark.django_db
def test_publish_daily_as_the_dedicated_author(settings, tmp_path):
    settings.MEDIA_ROOT = tmp_path
    desk = configure_identity()
    assert not desk.author.has_usable_password()
    assert desk.author.profile.avatar_id
    assert not run_due(NOW)
    desk.enabled = True
    desk.persona = "用简洁的技术语言写作。"
    desk.save()
    with patch(
        "assistant.editorial.generate_digest",
        return_value={
            "title": "AI 资讯日报",
            "summary": "导语",
            "markdown": "## 今天\n\n来自公开资料。",
        },
    ) as generate:
        assert not run_due(NOW - timedelta(seconds=1))
        assert run_due(NOW)
        assert not run_due(NOW + timedelta(minutes=1))
        generate.assert_called_once()
        assert generate.call_args.kwargs["persona"].endswith(desk.persona)
    run = EditorialRun.objects.get(day=NOW.date())
    assert run.state == EditorialRun.State.PUBLISHED
    assert run.publication.owner_id == desk.author_id
    visitor = APIClient()
    assert visitor.get(f"/api/v1/contents/{run.publication.slug}").status_code == 200
    profile = visitor.get(f"/api/v1/authors/{desk.author.public_id}").json()
    assert profile["display_name"] == desk.display_name
    assert visitor.get(profile["avatar_url"]).status_code == 200


@pytest.mark.django_db
def test_digest_filter_separates_older_user_articles_before_pagination(make_account):
    writer = client_for(make_account("archive-writer"))
    editor = client_for(
        make_account("archive-editor", is_staff=True, is_superuser=True)
    )

    def publish():
        item = submit(writer, draft(writer, title="AI 简报与检索实践"))
        assert moderate(editor, item, "approve").status_code == 302
        return item["id"]

    user_id = publish()
    # 同名的较新文章只有绑定了已完成的定时记录，才算每日 AI 简报。
    brief_id = publish()
    EditorialRun.objects.create(
        day=NOW.date(),
        started_at=NOW,
        state=EditorialRun.State.PUBLISHED,
        publication_id=brief_id,
    )
    visitor = APIClient()
    url = "/api/v1/contents"
    params = {"type": "article", "page_size": 1, "q": "AI 简报"}
    for source, expected_id in (("community", user_id), ("digest", brief_id)):
        response = visitor.get(url, {**params, "source": source})
        assert response.status_code == 200
        payload = response.json()
        assert payload["count"] == 1 and payload["next"] is None
        assert payload["results"][0]["id"] == expected_id
    assert visitor.get(url, params).json()["count"] == 2
    assert visitor.get(url, {**params, "source": "unexpected"}).status_code == 400


def test_news_sources_need_recent_public_timestamps_and_distinct_safe_urls():
    recent = {
        "url": "https://example.test/ai#story",
        "title": "AI 新闻",
        "snippet": "发布记录",
        "date": (NOW - timedelta(hours=1)).isoformat(),
    }
    rows = [
        recent,
        {**recent, "url": "https://example.test/ai"},
        {**recent, "date": None},
        {**recent, "url": "https://user@example.test/private"},
        {**recent, "date": (NOW - timedelta(days=2)).isoformat()},
    ]
    assert [row["url"] for row in recent_sources({"results": rows}, NOW)] == [
        "https://example.test/ai"
    ]


def test_search_filters_dates_before_applying_the_exact_time_window():
    as_of = datetime(2026, 12, 4, 4, 31, tzinfo=ZoneInfo("Asia/Shanghai"))
    assert recent_search_query("AI 热点", as_of) == "AI 热点 after:2026-12-01"
    query = recent_search_query("人工智能" * 50, as_of)
    assert len(query) == 128 and query.endswith(" after:2026-12-01")


def test_grouped_digest_searches_topics_and_renders_source_backed_sections():
    row = {
        "url": "https://example.test/news",
        "title": "新闻",
        "snippet": "发布记录",
        "date": (NOW - timedelta(hours=1)).isoformat(),
    }
    searches = []
    completions = []

    def respond(request):
        body = json.loads(request.content)
        if request.url.path == "/v1/tools/search":
            query = body["query"].split()[0]
            searches.append((query, body["count"]))
            return httpx.Response(
                200,
                json={
                    "results": [{**row, "url": f"{row['url']}/{len(searches)}"}, row]
                },
            )
        sources = json.loads(body["messages"][1]["content"])["sources"]
        assert body["thinking"] == {"type": "disabled"}
        completions.append(body["messages"][0]["content"])
        if len(completions) == 1:
            return httpx.Response(
                200,
                json={
                    "choices": [{"finish_reason": "stop", "message": {"content": " "}}]
                },
            )
        assert [source["section"] for source in sources] == [
            "政坛",
            "政坛",
            "科技",
            "AI",
        ]
        result = {
            "title": "每日新闻简报",
            "summary": "导语",
            "items": [
                {
                    "source": source["id"],
                    "headline": "新闻",
                    "summary": "概述",
                    "impact": "影响",
                }
                for source in reversed(sources)
            ],
        }
        return httpx.Response(
            200, json={"choices": [{"message": {"content": json.dumps(result)}}]}
        )

    client = httpx.Client(
        base_url="https://example.test", transport=httpx.MockTransport(respond)
    )
    with (
        patch("assistant.editorial_provider.httpx.Client", return_value=client),
        patch(
            "assistant.editorial_provider.model_provider",
            return_value=SimpleNamespace(api_key="test", model="test"),
        ),
    ):
        result = generate_digest("政坛:外交 ｜ 科技：芯片 | AI:模型", "中文", 5, NOW)

    assert searches == [("外交", 50), ("芯片", 50), ("模型", 50)]
    assert len(completions) == 2 and "输出完整 JSON 对象" in completions[1]
    markdown = result["markdown"]
    sections = [line for line in markdown.splitlines() if line.startswith("## ")]
    assert sections == ["## 政坛", "## 科技", "## AI"]
    assert "### 1. 新闻" in markdown and "**值得关注** · 影响" in markdown
    assert markdown.count("[查看来源](") == 4


@pytest.mark.parametrize(
    ("finish_reason", "content", "error"),
    [
        ("length", '{"title":', "digest_response_truncated"),
        ("stop", "   ", "empty_digest_response"),
        ("stop", '{"title":"缺少条目"}', "invalid_digest_json"),
    ],
)
def test_model_output_errors_record_distinct_codes(finish_reason, content, error):
    response = httpx.Response(
        200,
        json={
            "choices": [
                {"finish_reason": finish_reason, "message": {"content": content}}
            ]
        },
    )
    with pytest.raises(EditorialFailure, match=error):
        parse_digest_response(response)


def test_grouped_digest_reports_upstream_failure_when_no_sources_are_available():
    def respond(request):
        if "芯片" in json.loads(request.content)["query"]:
            return httpx.Response(503)
        return httpx.Response(200, json={"results": []})

    client = httpx.Client(
        base_url="https://example.test", transport=httpx.MockTransport(respond)
    )
    with (
        patch("assistant.editorial_provider.httpx.Client", return_value=client),
        patch(
            "assistant.editorial_provider.model_provider",
            return_value=SimpleNamespace(api_key="test", model="test"),
        ),
        patch("assistant.editorial_provider.read_feed", return_value=[]),
        pytest.raises(EditorialFailure, match="provider_request_failed"),
    ):
        generate_digest("政坛:外交 | 科技:芯片 | AI:模型", "中文", 5, NOW)


def test_stale_search_uses_dated_publisher_feed_without_forwarding_credentials():
    as_of = datetime(2026, 12, 4, 5, 10, tzinfo=ZoneInfo("Asia/Shanghai"))
    stale = {
        "date": "2026-12-02T16:00:00+00:00",
        "url": "https://example.test/stale",
        "title": "旧文章",
        "summary": "旧文章内容",
    }
    feed = """<rss><channel>
      <item><title>近期新闻</title><link>https://example.test/new</link>
        <pubDate>Thu, 03 Dec 2026 20:00:00 GMT</pubDate>
        <description><![CDATA[<p>新闻摘要</p>]]></description>
      </item>
      <item><title>超出窗口</title><link>https://example.test/stale</link>
        <pubDate>Wed, 02 Dec 2026 16:00:00 GMT</pubDate>
        <description>旧文章内容</description>
      </item>
      <item><title>没有日期</title><link>https://example.test/unknown</link>
        <description>摘要</description>
      </item>
    </channel></rss>"""
    urls = []

    def read_rss(request):
        assert "Authorization" not in request.headers
        urls.append(str(request.url))
        return httpx.Response(200, text=feed)

    with (
        httpx.Client(
            base_url="https://example.test",
            headers={"Authorization": "Bearer test"},
            transport=httpx.MockTransport(
                lambda request: httpx.Response(200, json={"results": [stale]})
            ),
        ) as search,
        httpx.Client(transport=httpx.MockTransport(read_rss)) as rss,
        patch("assistant.editorial_feeds.httpx.stream", side_effect=rss.stream),
    ):
        sources = collect_sources(search, [("政治与公共事务", "新闻")], as_of)

    assert urls == list(FEEDS_BY_TOPIC["politics"])
    assert [
        (row["section"], row["id"], row["url"], row["summary"]) for row in sources
    ] == [("政治与公共事务", 1, "https://example.test/new", "新闻摘要")]


@pytest.mark.django_db
@pytest.mark.parametrize(
    ("error", "option"),
    [
        ("no_recent_sources", "retry_no_sources"),
        ("invalid_provider_response", "retry_failed"),
    ],
)
def test_manual_retry_reuses_todays_failed_run_and_cannot_duplicate_post(
    settings, tmp_path, error, option
):
    settings.MEDIA_ROOT = tmp_path
    desk = configure_identity()
    desk.enabled = True
    desk.save(update_fields=["enabled"])
    fields = {
        "title": "AI 资讯日报",
        "summary": "导语",
        "markdown": "来自近期公开资料。",
    }
    with patch(
        "assistant.editorial.generate_digest",
        side_effect=[EditorialFailure(error), fields],
    ) as generate:
        assert not run_due(NOW, **{option: True})
        assert run_due(NOW)
        failed = EditorialRun.objects.get(day=NOW.date())
        assert failed.error_code == error
        assert not run_due(NOW + timedelta(minutes=1))
        if option == "retry_failed":
            assert not run_due(NOW + timedelta(hours=3), retry_no_sources=True)
        assert run_due(NOW + timedelta(hours=3), **{option: True})
        assert not run_due(NOW + timedelta(hours=3), **{option: True})
        assert generate.call_count == 2
    failed.refresh_from_db()
    assert failed.state == EditorialRun.State.PUBLISHED
    assert failed.error_code == ""
    assert EditorialRun.objects.count() == 1
    assert failed.publication_id is not None


@pytest.mark.django_db
def test_failed_run_can_be_rescheduled_to_later_today(settings, tmp_path):
    settings.MEDIA_ROOT = tmp_path
    desk = configure_identity()
    desk.enabled = True
    desk.save(update_fields=["enabled"])
    fields = {
        "title": "资讯日报",
        "summary": "导语",
        "markdown": "来自近期公开资料。",
    }
    with (
        patch(
            "assistant.editorial.timezone.now", return_value=NOW + timedelta(seconds=30)
        ),
        patch(
            "assistant.editorial.generate_digest",
            side_effect=[EditorialFailure("no_recent_sources"), fields],
        ) as generate,
    ):
        assert run_due(NOW)
        run = EditorialRun.objects.get(day=NOW.date())
        assert run.state == EditorialRun.State.FAILED
        assert not run_due(NOW + timedelta(minutes=1))

        later = NOW + timedelta(minutes=40)
        desk.daily_at = later.time()
        desk.save(update_fields=["daily_at", "updated_at"])
        assert not run_due(later - timedelta(seconds=1))
        assert run_due(later)
        run.refresh_from_db()
        assert run.state == EditorialRun.State.PUBLISHED and run.started_at == later

        later += timedelta(minutes=15)
        desk.daily_at = later.time()
        desk.save(update_fields=["daily_at", "updated_at"])
        assert not run_due(later)
        assert generate.call_count == 2
    assert EditorialRun.objects.count() == 1


@pytest.mark.django_db
def test_chat_editorial_requires_confirmation_and_live_permissions(
    settings, tmp_path, make_account
):
    settings.MEDIA_ROOT = tmp_path
    desk = configure_identity()
    manager = make_account("desk-chat-admin", is_staff=True, is_superuser=True)
    reader = make_account("desk-chat-reader")
    tool = "propose_editorial_schedule"
    changes = json.dumps(
        {
            "daily_at": "08:30",
            "enabled": True,
            "item_limit": 5,
            "instructions": "整理开源项目进展",
        }
    )
    assert tool not in {item["function"]["name"] for item in tool_schema()}
    assert tool in {
        item["function"]["name"] for item in tool_schema(include_editorial=True)
    }
    with pytest.raises(PermissionDenied):
        run_tool(reader.pk, False, tool, changes)

    _, event, proposal = run_tool(manager.pk, False, tool, changes)
    assert event == "action_proposal"
    assert "08:30" in proposal["preview"] and "Asia/Shanghai" in proposal["preview"]
    desk.refresh_from_db()
    assert not desk.enabled

    author, stranger = APIClient(), APIClient()
    author.force_login(manager)
    stranger.force_login(reader)
    endpoint = f"/api/v1/assistant/actions/{proposal['id']}/confirm"
    assert stranger.post(endpoint).status_code == 404
    response = author.post(endpoint)
    assert response.status_code == 200
    assert response.json()["status"] == "configured"
    assert author.post(endpoint).json() == response.json()
    desk.refresh_from_db()
    assert desk.enabled and desk.daily_at.strftime("%H:%M") == "08:30"
    assert desk.instructions == "整理开源项目进展" and desk.item_limit == 5

    _, _, stale = run_tool(manager.pk, False, tool, '{"enabled":false}')
    desk.save(update_fields=["updated_at"])
    assert (
        author.post(f"/api/v1/assistant/actions/{stale['id']}/confirm").status_code
        == 409
    )
    manager.is_staff = False
    manager.save(update_fields=["is_staff"])
    assert (
        author.post(f"/api/v1/assistant/actions/{stale['id']}/confirm").status_code
        == 403
    )
