"""Rank public content with bounded, decaying topic interests."""

from collections.abc import Iterable
from dataclasses import dataclass

from django.db import transaction
from django.db.models import QuerySet
from django.utils import timezone

from accounts.models import User
from content.models import Content
from content.search import public_content

from .models import Profile, UserInterest

SEARCH_RESULT_LIMIT = 3


@dataclass(frozen=True, slots=True)
class RecommendationPick:
    """Keep ranking inputs separate from the human-readable recommendation reason."""

    content: Content
    topics: tuple[str, ...] = ()

    @property
    def reason(self) -> str:
        # 旧版推荐和小管家继续使用中文理由，Shiro 可用同一组主题生成页面语言的理由。
        return "你最近关注了" + "、".join(self.topics) if self.topics else "近期发布"


def decay(score: float, age_days: float) -> float:
    # ** 是乘方。每过 30 天，旧权重就乘以 0.5，负天数按 0 处理。
    return score * 0.5 ** (max(0, age_days) / 30)


@transaction.atomic
def record_topics(user_id: int, tags: Iterable[int], points: int) -> None:
    # One profile lock serializes interest updates, opt-out and clearing per reader.
    profile = Profile.objects.select_for_update().filter(user_id=user_id).first()
    if not profile or not profile.personalized:
        return
    now = timezone.now()
    # set 去掉重复标签。get_or_create 返回「记录、是否新建」，这里用 _ 忽略第二项。
    for tag_id in set(tags):
        interest, _ = UserInterest.objects.get_or_create(
            user_id=user_id, tag_id=tag_id, defaults={"updated_at": now}
        )
        daily = (
            interest.daily_score
            if timezone.localdate(interest.updated_at) == timezone.localdate(now)
            else 0
        )
        # 跨自然日重新计算上限。同一个主题一天最多加 5 分。
        awarded = min(points, max(0, 5 - daily))
        if not awarded:
            continue
        elapsed = (now - interest.updated_at).total_seconds() / 86400
        interest.score = decay(interest.score, elapsed) + awarded
        interest.daily_score = daily + awarded
        interest.updated_at = now
        interest.save(update_fields=["score", "daily_score", "updated_at"])


def record_publication(sender, item: Content, **kwargs) -> None:
    # 信号还会传入其他关键字参数。这里只取已公开稿件上的标签 ID。
    record_topics(item.owner_id, item.published.tags.values_list("id", flat=True), 2)


def record_search(user: User, matches: QuerySet[Content], query: str) -> None:
    """Record result topics without retaining the search text."""
    if len(query.strip()) >= 2:
        record_search_matches(user, matches)


def record_search_matches(user: User, matches: QuerySet[Content]) -> None:
    """Derive topic weights from a bounded set of public matches."""
    if not user.is_authenticated or not user.is_active:
        return
    if not Profile.objects.filter(user_id=user.pk, personalized=True).exists():
        return
    # 只读前三条结果。写入时 record_topics 还会在行锁下复核个性化开关。
    rows = list(matches[:SEARCH_RESULT_LIMIT])
    if rows:
        record_topics(
            user.pk, (tag.pk for item in rows for tag in item.published.tags.all()), 1
        )


def recommend(user_id: int, limit: int = 9) -> list[RecommendationPick]:
    """Rank published content by reader interests and fill gaps with recent items."""
    profile = Profile.objects.filter(user_id=user_id, personalized=True).first()
    topics = {}
    if profile:
        now = timezone.now()
        topics = {
            row.tag_id: decay(row.score, (now - row.updated_at).total_seconds() / 86400)
            for row in UserInterest.objects.filter(user_id=user_id)
        }
        topics = {key: score for key, score in topics.items() if score >= 0.2}
    # 候选统一经过公开查询，再排除用户自己的内容，避免推荐下架稿件或自己的笔记。
    base = public_content().exclude(owner_id=user_id).order_by("-published_at", "-id")
    ranked = []
    if topics:
        for item in base.filter(published__tags__in=topics).distinct()[:100]:
            matches = [
                (topics[tag.pk], tag.name)
                for tag in item.published.tags.all()
                if tag.pk in topics
            ]
            matches.sort(reverse=True)
            if matches:
                score = sum(value for value, _ in matches)
                ranked.append(
                    (
                        score,
                        item,
                        tuple(name for _, name in matches[:3]),
                    )
                )
        # lambda 为每一项计算排序键。先比较兴趣分，同分时优先更晚发布的内容。
        ranked.sort(key=lambda row: (row[0], row[1].published_at), reverse=True)
    result = [RecommendationPick(item, names) for _, item, names in ranked[:limit]]
    picked = [pick.content.pk for pick in result]
    result.extend(
        RecommendationPick(item)
        for item in base.exclude(pk__in=picked)[: limit - len(result)]
    )
    return result
