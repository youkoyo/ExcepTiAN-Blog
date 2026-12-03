"""Reserve daily token headroom and global/per-account live stream slots."""

from datetime import timedelta
from decimal import Decimal

from django.conf import settings
from django.db import transaction
from django.db.models import Count, Q, Sum
from django.utils import timezone
from rest_framework.exceptions import Throttled

from .controls import require_enabled
from .models import ChatUsage
from .pricing import ModelCost


def account_usage(user_id: int) -> dict:
    """Report the viewer's quota and known costs for the same day used by reserve()."""
    now = timezone.now()
    day = timezone.localdate(now)
    limit = settings.BLOG_ASSISTANT_USER_BUDGET
    totals = ChatUsage.objects.filter(user_id=user_id, day=day).aggregate(
        used=Sum("charged_tokens", default=0),
        reserved=Sum("charged_tokens", filter=Q(lease_expires_at__gt=now), default=0),
        unpriced=Count(
            "pk",
            filter=Q(estimated_cost_min_cny__isnull=True)
            | Q(external_fetch_cost_cny__isnull=True),
        ),
        minimum=Sum("estimated_cost_min_cny"),
        maximum=Sum("estimated_cost_max_cny"),
        fetch_cost=Sum("external_fetch_cost_cny", default=0),
    )
    # 没有请求才是确定的零元。有记录但缺少费用数据时让前端显示未知。
    minimum, maximum = totals["minimum"], totals["maximum"]
    if minimum is None and totals["unpriced"] == 0:
        minimum = maximum = Decimal(0)
    if totals["fetch_cost"]:
        # 抓取按次计价，和模型峰闲费率无关。即使只知道抓取费也显示已知部分。
        minimum = (minimum or Decimal(0)) + totals["fetch_cost"]
        maximum = (maximum or Decimal(0)) + totals["fetch_cost"]
    return {
        "date": day,
        "limit_tokens": limit,
        "used_tokens": totals["used"],
        "remaining_tokens": max(0, limit - totals["used"]),
        "reserved_tokens": totals["reserved"],
        "reservation_tokens": settings.BLOG_ASSISTANT_RESERVATION,
        "estimated_cost_min_cny": minimum,
        "estimated_cost_max_cny": maximum,
        "unpriced_requests": totals["unpriced"],
    }


@transaction.atomic
def reserve(user_id: int) -> int:
    """Reserve before contacting the model and release the database lock immediately."""
    # 所有进程先锁同一个门闩行，再执行「检查、写入」。这样两个请求不能同时占最后一个名额。
    require_enabled()
    now = timezone.now()
    live = ChatUsage.objects.filter(lease_expires_at__gt=now)
    if live.filter(user_id=user_id).exists() or live.count() >= 2:
        raise Throttled(detail="小管家正在处理其他对话，请稍后再试。")

    day = timezone.localdate(now)
    # 日期使用站点时区。aggregate 在数据库里求和，空集合会返回 None。
    todays = ChatUsage.objects.filter(day=day)
    charged = settings.BLOG_ASSISTANT_RESERVATION
    site_total = todays.aggregate(total=Sum("charged_tokens"))["total"] or 0
    user_total = (
        todays.filter(user_id=user_id).aggregate(total=Sum("charged_tokens"))["total"]
        or 0
    )
    if (
        site_total + charged > settings.BLOG_ASSISTANT_SITE_BUDGET
        or user_total + charged > settings.BLOG_ASSISTANT_USER_BUDGET
    ):
        raise Throttled(detail="今日对话额度已用完。")
    # 到期时间略长于流的处理时限。正常结束主动释放，进程崩溃时可靠过期恢复。
    return ChatUsage.objects.create(
        user_id=user_id,
        charged_tokens=charged,
        day=day,
        lease_expires_at=now + timedelta(seconds=45),
    ).pk


def release(
    usage_id: int,
    actual: int | None,
    *,
    cost: ModelCost | None = None,
    fetch_cost: Decimal | None = Decimal(0),
) -> None:
    """Keep the conservative reservation when an upstream charge cannot be determined."""
    # None 表示量不到，0 是合法的实际用量。必须区分这两种情况。
    update = {"lease_expires_at": None}
    if fetch_cost != 0:
        update["external_fetch_cost_cny"] = fetch_cost
    if actual is not None:
        update["charged_tokens"] = actual
        if cost is not None:
            update["estimated_cost_min_cny"] = cost.minimum
            update["estimated_cost_max_cny"] = cost.maximum
    # ** 将字典展开为 update 的关键字参数，在一条 SQL 中结算和释放名额。
    ChatUsage.objects.filter(pk=usage_id).update(**update)
