"""Use one PostgreSQL query path for public and owner-scoped indexed search."""

import re
import unicodedata

import jieba
from django.contrib.postgres.search import SearchQuery, SearchRank, SearchVector
from django.db.models import F, Q, Value

from .models import Comment, Content


def search_terms(text: str) -> str:
    """Normalize Chinese segmentation and Latin technical terms for PostgreSQL."""
    # 建索引和查关键词使用同一套规范化。例如全角字符和英文大小写会被统一。
    clean = unicodedata.normalize("NFKC", text).lower()
    if re.search(r"[\u3400-\u9fff]", clean):
        words = jieba.cut_for_search(clean, HMM=False)
    else:
        words = clean.split()
    # join 消费生成器，根据正则去掉全是符号的分词，再用空格交给数据库处理。
    return " ".join(word for word in words if re.search(r"\w", word))


def index_revision(revision) -> None:
    """Index the revision once when created, before a reviewer can publish it."""
    # SearchVector 是交给 PostgreSQL 计算的表达式。A、B、C 让标题、摘要和正文具有不同权重。
    fields = [(revision.title, "A"), (revision.summary, "B"), (revision.markdown, "C")]
    vectors = [
        SearchVector(Value(search_terms(value)), config="simple", weight=weight)
        for value, weight in fields
    ]
    revision.__class__.objects.filter(pk=revision.pk).update(
        search_vector=vectors[0] + vectors[1] + vectors[2]
    )


def public_content(*, include_body: bool = False):
    """Use the published revision even while a newer draft waits for approval."""
    # QuerySet 可以继续拼接筛选条件。下面只是构造查询，遍历或序列化时才读取数据。
    queryset = (
        Content.objects.exclude(
            status__in=[Content.State.ARCHIVED, Content.State.DELETED]
        )
        .filter(published__isnull=False)
        # 单个关联用 JOIN 获取。标签是多对多，批量预取后合并可避免逐篇查询。
        .select_related("published", "owner__profile__avatar")
        .prefetch_related("published__tags")
        .defer("published__markdown", "published__search_vector", "owner__password")
    )
    # 列表和推荐通常只需要标题、摘要和标签，延后读取正文列可以少传数据。
    if not include_body:
        queryset = queryset.defer("published__html", "published__headings")
    return queryset


def owned_content(user_id: int):
    # 工作台和小管家从这里读取私人稿件，调用方传入已认证的用户 ID。
    return (
        Content.objects.filter(owner_id=user_id)
        .exclude(status=Content.State.DELETED)
        .select_related("draft", "published")
        .prefetch_related("draft__tags")
    )


def public_comments():
    """Only approved comments on a currently visible publication are public."""
    return Comment.objects.filter(
        status=Comment.State.APPROVED, content__in=public_content().values("pk")
    )


def match_content(queryset, text: str, pointer: str):
    """Apply ranked search after the caller fixes the audience and revision."""
    text = text.strip()[:120]
    if not text:
        return queryset
    field = f"{pointer}__search_vector"
    # Q 用来组合 SQL 条件。** 把动态生成的「关联字段加查法」拆成关键字参数。
    fallback = Q(**{f"{pointer}__title__icontains": text}) | Q(
        **{f"{pointer}__tags__name__icontains": text}
    )
    terms = search_terms(text)
    if not terms.strip():
        return queryset.filter(fallback).distinct()
    query = SearchQuery(terms, config="simple")
    return (
        queryset.filter(Q(**{field: query}) | fallback)
        .annotate(relevance=SearchRank(F(field), query))
        # 标签联合查询可能让一篇文章出现多行。去重后再排序，才能正确分页。
        .distinct()
        .order_by("-relevance", "-updated_at", "-id")
    )
