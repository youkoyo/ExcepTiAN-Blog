"""Cover URL admission, bounded provider reads and partial cost reporting."""

import asyncio
import json
from decimal import Decimal

import httpx
import pytest

from assistant import external, quota
from assistant.models import ChatUsage
from assistant.pricing import ModelCost


@pytest.mark.parametrize(
    "value",
    [
        "https://www.example.com https://other.example.com",
        "http://127.0.0.1/slugs",
        "http://[::1]/settings",
        "http://192.168.0.1/",
        "https://my-host.internal/index",
        "https://localhost/",
        "https://example.com:5000/article",
        "https://example.com@private.example.test/",
        "https://example.com\\@internal.local/x",
    ],
)
def test_reject_unclear_or_nonpublic_external_links(value):
    with pytest.raises(external.InvalidExternalLink):
        external.external_url(value)


def test_extract_one_link_from_current_user_message():
    assert (
        external.external_url(
            "请读 [页面](https://WWW.Example.COM:443/x?q=123#heading)。"
        )
        == "https://www.example.com/x?q=123"
    )
    assert external.external_url("搜索 Django") is None


class Bytes(httpx.AsyncByteStream):
    """Model a streamed provider response with no real network access."""

    def __init__(self, payload: bytes):
        self.payload = payload

    async def __aiter__(self):
        yield self.payload


@pytest.mark.parametrize(
    ("status", "body", "known_cost"),
    [
        (200, "x" * (external.MAX_CONTEXT_CHARS + 2), external.FETCH_PRICE_CNY),
        (200, "", Decimal(0)),
        (200, "x" * external.MAX_RESPONSE_BYTES, None),
        (404, "", Decimal(0)),
        (307, "", Decimal(0)),
    ],
)
def test_fetch_fixed_endpoint_without_redirects(settings, status, body, known_cost):
    settings.DEEPSEEK_API_KEY = "fetch-test-only"
    link = "https://example.com/article"
    requests = []

    async def upstream(request):
        requests.append(request.url)
        assert str(request.url) == external.FETCH_ENDPOINT
        assert request.headers["Authorization"] == "Bearer fetch-test-only"
        assert request.headers["Accept-Encoding"] == "identity"
        assert json.loads(request.content) == {"url": link}
        payload = json.dumps({"title": "A public page", "content": body}).encode()
        return httpx.Response(
            status,
            stream=Bytes(payload),
            headers={"Location": "https://different.example.com/"},
        )

    async def run():
        async with httpx.AsyncClient(transport=httpx.MockTransport(upstream)) as client:
            return await external.fetch_page(link, client)

    result = asyncio.run(run())
    assert len(requests) == 1
    assert result.cost_cny == known_cost
    if known_cost == external.FETCH_PRICE_CNY:
        assert result.page.truncated is True
        assert len(result.page.markdown) == external.MAX_CONTEXT_CHARS
        assert result.page.reference() == {
            "title": "A public page",
            "url": link,
            "reason": "",
            "summary": "",
        }
    else:
        assert result.page is None


@pytest.mark.django_db
def test_usage_includes_known_fetch_cost_even_when_stream_stops(make_account):
    person = make_account("made-fetch")
    interrupted = quota.reserve(person.pk)
    quota.release(interrupted, None, fetch_cost=external.FETCH_PRICE_CNY)
    another = quota.reserve(person.pk)
    known_model = ModelCost(Decimal("0.0001"), Decimal("0.0002"))
    quota.release(another, 100, cost=known_model, fetch_cost=None)
    summary = quota.account_usage(person.pk)
    assert summary["estimated_cost_min_cny"] == Decimal("0.0051")
    assert summary["estimated_cost_max_cny"] == Decimal("0.0052")
    assert summary["unpriced_requests"] == 2
    assert summary["reserved_tokens"] == 0
    first = ChatUsage.objects.get(pk=interrupted)
    assert first.external_fetch_cost_cny == external.FETCH_PRICE_CNY
    assert first.estimated_cost_min_cny is None
