"""Read bounded RSS evidence from fixed publishers when topic search is stale."""

from email.utils import parsedate_to_datetime
from html import unescape
from xml.etree import ElementTree

import httpx
from django.utils.html import strip_tags

FEEDS_BY_TOPIC = {
    "politics": (
        "https://www.chinanews.com.cn/rss/china.xml",
        "https://www.chinanews.com.cn/rss/world.xml",
    ),
    "technology": (
        "https://www.ithome.com/rss/",
        "https://feeds.arstechnica.com/arstechnica/technology-lab",
    ),
    "ai": (
        "https://techcrunch.com/category/artificial-intelligence/feed/",
        "https://arstechnica.com/ai/feed/",
    ),
}
TOPIC_LABELS = {
    "政治与公共事务": "politics",
    "政治": "politics",
    "时政": "politics",
    "政经": "politics",
    "科技": "technology",
    "ai": "ai",
    "人工智能": "ai",
}
MAX_FEED_BYTES = 512 * 1024
MAX_FEED_ITEMS = 60


def read_feed(url: str) -> list[dict[str, str]]:
    """Read publication time and short descriptions, without forwarding credentials."""
    try:
        with httpx.stream("GET", url, timeout=7) as response:
            response.raise_for_status()
            body = bytearray()
            for chunk in response.iter_bytes(chunk_size=8192):
                if len(body) + len(chunk) > MAX_FEED_BYTES:
                    return []
                body.extend(chunk)
        # Only normal RSS XML is needed. Reject DTDs and non ASCII-compatible encodings.
        if b"\0" in body or b"<!DOCTYPE" in body:
            return []
        tree = ElementTree.fromstring(body)
    except (httpx.HTTPError, ElementTree.ParseError, LookupError, ValueError):
        return []

    rows = []
    for entry in tree.findall("./channel/item")[:MAX_FEED_ITEMS]:
        try:
            published = parsedate_to_datetime(entry.findtext("pubDate", ""))
        except (TypeError, ValueError, OverflowError):
            continue
        rows.append(
            {
                "url": entry.findtext("link", "").strip(),
                "title": unescape(entry.findtext("title", "")).strip(),
                "summary": strip_tags(
                    unescape(entry.findtext("description", ""))
                ).strip(),
                "date": published.isoformat(),
            }
        )
    return rows
