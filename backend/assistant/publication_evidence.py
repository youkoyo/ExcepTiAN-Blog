"""Locate small verbatim excerpts in the current public Markdown revision."""

import re
from collections.abc import Iterator
from unicodedata import normalize

from content.search import search_terms

EXCERPT_LENGTH = 900
EXCERPT_LIMIT = 3
_COUNT_QUESTION = re.compile(
    r"(?:请问\s*)?(?:我|本人)(?:目前|现在|一共|总共)?"
    r"(?:已经|已)?(?:在本站)?(?:发布|发表)(?:了|过)?"
    r"(?:几|多少)\s*篇(?:公开)?文章"
)
_BLOCK_BREAK = re.compile(r"\n[ \t]*\n+")


def asks_current_article_count(message: str) -> bool:
    """Match standalone count questions so qualifiers still reach the model."""
    # 整句匹配避免把「今天发布了几篇」或「顺便列出来」误当成无条件总数。
    question = normalize("NFKC", message).strip().rstrip("?!。").rstrip()
    return _COUNT_QUESTION.fullmatch(question) is not None


def excerpt_candidates(markdown: str) -> Iterator[str]:
    """Keep short paragraphs and tables intact, even deep into the article."""
    text = markdown.replace("\r\n", "\n").replace("\r", "\n")
    for block in _BLOCK_BREAK.split(text.strip()):
        if len(block) <= EXCERPT_LENGTH:
            if block.strip():
                yield block
            continue
        first, separator, body = block.partition("\n")
        alignment, _, rows = body.partition("\n")
        if separator and "|" in first and re.fullmatch(r"[|:\- ]+", alignment):
            header = f"{first}\n{alignment}\n"
            if len(header) < EXCERPT_LENGTH // 2:
                # 大表格按行保留表头，防止模型将同一行的数值读到错误的列。
                for row in rows.splitlines():
                    if len(row) + len(header) <= EXCERPT_LENGTH:
                        yield header + row
                continue
        # 单段过长时保留部分重叠，让恰逢截断处的指标名和数值仍可一起命中。
        start = 0
        while start < len(block):
            yield block[start : start + EXCERPT_LENGTH]
            if start + EXCERPT_LENGTH >= len(block):
                break
            start += EXCERPT_LENGTH - 180


def published_excerpts(markdown: str, query: str) -> list[str]:
    """Rank exact phrases and keyword hits, returning original Markdown text."""
    phrase = normalize("NFKC", query).casefold().strip()
    if not phrase:
        return []
    keywords = {term for term in search_terms(phrase).split() if len(term) > 1}
    scored: list[tuple[int, str]] = []
    for excerpt in excerpt_candidates(markdown):
        searchable = normalize("NFKC", excerpt).casefold()
        score = sum(len(term) for term in keywords if term in searchable)
        if phrase in searchable:
            score += len(phrase) * 2
        if score:
            scored.append((score, excerpt))
    scored.sort(key=lambda candidate: candidate[0], reverse=True)
    return [excerpt for _, excerpt in scored[:EXCERPT_LIMIT]]
