"""Render a bounded CommonMark subset with an explicit allowlist."""

from uuid import UUID

import nh3
from markdown_it import MarkdownIt

from .image_paths import read_image_id

# 输入可能来自普通用户或模型。解析阶段禁用原始 HTML，并限制 Markdown 的嵌套深度。
_markdown = MarkdownIt("commonmark", {"html": False, "maxNesting": 16}).enable("table")
_tags = {
    "a",
    "img",
    "p",
    "br",
    "h1",
    "h2",
    "h3",
    "h4",
    "h5",
    "h6",
    "strong",
    "em",
    "hr",
    "blockquote",
    "ul",
    "ol",
    "li",
    "pre",
    "code",
    "table",
    "thead",
    "tbody",
    "tr",
    "th",
    "td",
}


def render_markdown(
    markdown: str, *, image_ids: set[UUID] | None = None, index_headings: bool = True
) -> tuple[str, list[dict]]:
    """Return sanitized HTML and a table of contents from the same syntax tree."""
    tokens = _markdown.parse(markdown)
    headings = []
    # enumerate 同时给出位置和元素。标题的文字在 heading_open 后面的语法元素里。
    for index, token in enumerate(tokens):
        for child in token.children or ():
            if child.type != "image":
                continue
            image_id = read_image_id(child.attrGet("src") or "")
            # 外部图片、任意站内路径和 data URL 一律退回替代文字。
            if image_id is None or image_ids is None:
                child.type = "text"
                continue
            image_ids.add(image_id)
            child.attrSet("loading", "lazy")
            child.attrSet("decoding", "async")
        # Agent 的对话页会同时展示多条回复，不给标题重复分配文档内锚点。
        if index_headings and token.type == "heading_open":
            key = f"section-{len(headings) + 1}"
            token.attrSet("id", key)
            headings.append(
                {
                    "id": key,
                    "title": tokens[index + 1].content,
                    "level": int(token.tag[1]),
                }
            )
    raw = _markdown.renderer.render(tokens, _markdown.options, {})
    # 再从 HTML 结果中只保留允许的标签、属性和 URL 协议，例如排除脚本链接。
    clean = nh3.clean(
        raw,
        tags=_tags,
        attributes={
            "a": {"href", "title"},
            "img": {"src", "alt", "title", "loading", "decoding"},
            "ol": {"start"},
            "code": {"class"},
            **{f"h{level}": {"id"} for level in range(1, 7)},
        },
        url_schemes={"https", "http", "mailto"},
        link_rel="noopener noreferrer",
    )
    return clean, headings
