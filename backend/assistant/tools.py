"""Validate the tool allowlist and apply the caller's live access boundary."""

from typing import Literal

from django.db.models import F
from django.shortcuts import get_object_or_404
from pydantic import BaseModel, ConfigDict, Field
from rest_framework.exceptions import PermissionDenied

from accounts.models import User
from content.models import Content, Tag
from content.search import match_content, owned_content, public_content
from content.services import require_author
from content.site import public_path
from engagement.recommendations import recommend, record_search

from .actions import propose, propose_editorial
from .editorial_actions import EditorialChanges
from .publication_evidence import published_excerpts
from .reader_context import ReaderContext

type PublicScope = Literal["site", "mine"]


class ToolInput(BaseModel):
    # Pydantic 按字段声明解析模型发来的 JSON。额外字段一律拒绝，例如伪造的用户 ID。
    model_config = ConfigDict(extra="forbid")


class Query(ToolInput):
    query: str = Field(min_length=1, max_length=120)


class PublicQuery(Query):
    kind: Literal["article", "project"] | None = None
    scope: PublicScope = "site"


class PublishedArticleQuery(Query):
    slug: str = Field(min_length=1, max_length=90)
    scope: PublicScope = "mine"


class Target(ToolInput):
    content_id: int = Field(gt=0)


class NewDraft(ToolInput):
    title: str = Field(min_length=1, max_length=140)
    kind: Literal["article", "project"] = "article"
    markdown: str = Field(min_length=1, max_length=12000)
    summary: str = Field(default="", max_length=300)
    tags: list[str] = Field(default_factory=list, max_length=8)


class ChangeDraft(Target):
    # Literal 列出允许的字符串。None 表示未提议修改此字段，空字符串可以用于清空正文等字段。
    operation: Literal["edit", "submit", "archive", "delete"]
    title: str | None = Field(default=None, min_length=1, max_length=140)
    markdown: str | None = Field(default=None, max_length=12000)
    summary: str | None = Field(default=None, max_length=300)


# 工具名映射到「校验模型、模型可见的说明」。发送工具定义和运行工具都用这张白名单。
TOOL_INFO = {
    "get_current_datetime": (
        ToolInput,
        "读取服务器当前时间在读者时区里的日期、时间、星期和时区；星期以 1 表示周一，7 表示周日。",
    ),
    "get_reader_weather": (
        ToolInput,
        "查询导航栏正在用的城市、时区和实况天气。conditions 提供摄氏气温、WMO 天气代码和昼夜；空数据表示无法获取，不能猜测。",
    ),
    "search_public": (
        PublicQuery,
        "按标题或关键词搜索公开文章和项目，返回链接与 slug。scope=mine 只看当前用户已公开内容。",
    ),
    "read_published_article": (
        PublishedArticleQuery,
        "用搜索结果的 slug 读取当前公开文章版本。query 填具体指标。默认核对本人归属，查其他公开文章时用 scope=site。",
    ),
    "count_published_articles": (
        ToolInput,
        "统计当前用户目前仍然公开的文章总数，不含项目、下架、删除和未发布草稿。",
    ),
    "search_mine": (Query, "按标题和正文查找当前用户自己的草稿与文章。"),
    "read_mine": (Target, "读取本人指定内容的有限 Markdown 片段。"),
    "recommend": (ToolInput, "获取当前用户的站内个性化推荐及理由。"),
    "propose_create": (NewDraft, "提出创建一篇草稿供用户确认。"),
    "propose_change": (
        ChangeDraft,
        "提出编辑、投稿、下架或删除指定的本人内容，需要用户确认。",
    ),
    "propose_editorial_schedule": (
        EditorialChanges,
        "仅管理者可用。提议更新已有的站内 AI 作者每日任务。daily_at 为站点时区 HH:MM。只填写用户要求变动的字段，首次要求每天发文时填写内容、搜索关键词、时间，并设 enabled=true。暂停设为 false。含糊的时间先询问。此工具只生成待确认卡片。",
    ),
}


def tool_schema(*, include_editorial: bool = False) -> list[dict]:
    # 从 Pydantic 模型生成参数说明，避免工具定义和真实校验各维护一份。
    return [
        {
            "type": "function",
            "function": {
                "name": name,
                "description": description,
                "parameters": model.model_json_schema(),
            },
        }
        for name, (model, description) in TOOL_INFO.items()
        if include_editorial or name != "propose_editorial_schedule"
    ]


def public_reference(item, reason: str = "") -> dict:
    # 引用地址由站点生成，给浏览器可点击的详情链接。摘要做长度限制。
    return {
        "title": item.published.title,
        "url": public_path(item.kind, item.slug),
        "summary": item.published.summary[:220],
        "reason": reason,
    }


def publication_scope(user_id: int, scope: PublicScope):
    """Use the same published pointer and visibility filter as the public site."""
    rows = public_content()
    return rows.filter(owner_id=user_id) if scope == "mine" else rows


def run_tool(
    user_id: int,
    allow_private: bool,
    name: str,
    arguments: str,
    *,
    reader: ReaderContext | None = None,
) -> tuple[dict, str | None, list | dict | None]:
    """Only emit site-generated references and proposals and never execute writes here."""
    if name not in TOOL_INFO:
        raise ValueError("Unsupported tool")
    model = TOOL_INFO[name][0]
    args = model.model_validate_json(arguments).model_dump(exclude_none=True)
    # user_id 由会话传入，独立于工具参数。执行前重新读取账号，确保权限仍有效。
    actor = User.objects.get(pk=user_id)
    require_author(actor)
    if name == "get_current_datetime":
        return (reader or ReaderContext()).clock(), None, None
    if name == "get_reader_weather":
        return (reader or ReaderContext()).current_weather(), None, None
    if name == "count_published_articles":
        # 新修订待审时旧版本仍公开。用公开查询口径计数，避免按工作稿状态漏算。
        total = (
            publication_scope(actor.pk, "mine")
            .filter(kind=Content.Kind.ARTICLE)
            .count()
        )
        return {"count": total}, None, None
    if name == "search_public":
        rows = publication_scope(actor.pk, args["scope"])
        if args.get("kind"):
            rows = rows.filter(kind=args["kind"])
        query = args["query"].strip()
        # 找自己的旧文时，优先按完整标题定位。没有同名记录再走站内关键词索引。
        exact_title = rows.filter(published__title__iexact=query)
        if args["scope"] == "mine" and exact_title.exists():
            rows = exact_title.order_by("-published_at", "-pk")
        else:
            rows = match_content(rows, query, "published")
        record_search(actor, rows, query)
        items = rows[:5]
        refs = [public_reference(item) for item in items]
        results = [
            {**ref, "slug": item.slug} for item, ref in zip(items, refs, strict=True)
        ]
        return {"results": results}, "sources", refs
    if name == "read_published_article":
        # 正文只取已公开版本的指针。annotate 一次查询带回原文，草稿授权与此无关。
        item = (
            publication_scope(actor.pk, args["scope"])
            .filter(kind=Content.Kind.ARTICLE, slug=args["slug"])
            .annotate(evidence_markdown=F("published__markdown"))
            .prefetch_related(None)
            .first()
        )
        if item is None:
            return {"error": "指定范围内没有这篇公开文章。"}, None, None
        reference = public_reference(item)
        evidence = published_excerpts(item.evidence_markdown, args["query"])
        return {"source": reference, "excerpts": evidence}, "sources", [reference]
    if name == "recommend":
        refs = [
            public_reference(pick.content, pick.reason)
            for pick in recommend(user_id, 5)
        ]
        return {"results": refs}, "sources", refs
    # 访问作者私人内容还要获得本轮授权。授权后查询也只会包含自己的稿件。
    if name in {"search_mine", "read_mine"} and not allow_private:
        raise PermissionDenied("请先授权将本人内容的必要片段用于本轮对话。")
    if name == "search_mine":
        rows = match_content(owned_content(user_id), args["query"], "draft")[:5]
        return (
            {
                "results": [
                    {"id": item.pk, "title": item.draft.title, "status": item.status}
                    for item in rows
                ]
            },
            None,
            None,
        )
    if name == "read_mine":
        item = get_object_or_404(owned_content(user_id), pk=args["content_id"])
        # 返回限长片段用于生成回复。它走工具结果通道，不会被当成公开引用。
        return (
            {
                "id": item.pk,
                "title": item.draft.title,
                "markdown": item.draft.markdown[:1600],
            },
            None,
            None,
        )
    if name == "propose_editorial_schedule":
        proposal = propose_editorial(actor, args)
    elif name == "propose_create":
        tags = args.get("tags", [])
        # 模型填标签的 URL 标识，业务序列化器接收主键。这里也会丢弃不存在的标签。
        args["tags"] = list(
            Tag.objects.filter(slug__in=tags).values_list("pk", flat=True)
        )
        proposal = propose(actor, "create", None, args)
    else:
        target_id = args.pop("content_id")
        operation = args.pop("operation")
        if operation == "edit" and not args:
            raise ValueError("An edit requires a changed field")
        proposal = propose(actor, operation, target_id, args)
    # Do not send the proposed preview or private revision back to the provider.
    # 返回值第 1 项给模型续答，第 2、3 项是浏览器要收到的 SSE 事件名和数据。
    return (
        {"proposal_created": True, "requires_user_confirmation": True},
        "action_proposal",
        proposal,
    )
