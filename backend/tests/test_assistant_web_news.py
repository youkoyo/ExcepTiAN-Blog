"""Check native search boundaries, cited SSE replies and metering."""

import asyncio
import json

import httpx
import pytest
from openai import AsyncOpenAI

from assistant.stream import StreamUsage
from assistant.web_news import NO_EVIDENCE, asks_web_news, web_news_events


def test_search_routing_keeps_site_actions_and_links_separate():
    assert asks_web_news("你知道最近黄仁勋的事件吗？")
    assert asks_web_news("请联网查一下黄仁勋")
    assert not asks_web_news("我最近发布过哪些文章？")
    assert not asks_web_news("帮我整理最近的新闻 https://www.nvidia.com/")


@pytest.mark.parametrize("source", ["https://www.nvidia.com/news/", "http://127.0.0.1"])
def test_native_search_sends_only_current_message_and_verifies_citations(
    monkeypatch, settings, source
):
    settings.DEEPSEEK_API_KEY = "mock"
    question = "最近黄仁勋的事件是什么？"

    def respond(request):
        body = json.loads(request.content)
        assert body["tools"] == [{"type": "deepseek_web_search"}]
        assert body["messages"][1:] == [{"role": "user", "content": question}]
        frames = [
            {
                "choices": [
                    {
                        "index": 0,
                        "delta": {
                            "content": "这里是带日期的新闻摘要。",
                            "annotations": [
                                {
                                    "type": "url_citation",
                                    "url_citation": {"url": source, "title": "来源"},
                                }
                            ],
                        },
                        "finish_reason": "stop",
                    }
                ]
            },
            {
                "choices": [],
                "usage": {
                    "prompt_tokens": 10,
                    "completion_tokens": 5,
                    "total_tokens": 15,
                    "prompt_cache_hit_tokens": 0,
                },
            },
        ]
        wire = "".join(f"data: {json.dumps(frame)}\n\n" for frame in frames)
        return httpx.Response(
            200,
            headers={"content-type": "text/event-stream"},
            text=wire + "data: [DONE]\n\n",
        )

    def gateway(**kwargs):
        return AsyncOpenAI(
            **kwargs,
            http_client=httpx.AsyncClient(transport=httpx.MockTransport(respond)),
        )

    monkeypatch.setattr("assistant.web_news.AsyncOpenAI", gateway)
    usage = StreamUsage()

    async def collect():
        return [row async for row in web_news_events(question, False, usage)]

    events = asyncio.run(collect())
    assert events[0] == ("progress", {"step": "webSearch"})
    assert usage.settled_tokens == 15 and usage.settled_cost is not None
    if source.startswith("https:"):
        assert events[1][1][0]["url"] == source
        assert events[-1][1]["text"] == "这里是带日期的新闻摘要。"
    else:
        assert events[1:] == [("delta", {"text": NO_EVIDENCE})]
