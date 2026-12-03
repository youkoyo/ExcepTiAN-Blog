"""Protect personal quotas and preserve unknown provider costs in API responses."""

from datetime import timedelta
from decimal import Decimal

import pytest
from django.utils import timezone

from assistant.models import ChatUsage
from assistant.pricing import ModelCost
from assistant.quota import release, reserve

USAGE = "/api/v1/assistant/usage"


@pytest.mark.django_db
def test_account_usage_is_personal_and_limited_to_today(
    browser, make_account, settings
):
    settings.BLOG_ASSISTANT_USER_BUDGET = 64_000
    author = make_account("metered-user")
    other = make_account("other-metered-user")
    today = timezone.localdate()

    assert browser.get(USAGE).status_code == 403
    browser.force_login(author)
    assert browser.get(USAGE).json()["estimated_cost_max_cny"] == "0.00000000"
    ChatUsage.objects.create(user=other, day=today, charged_tokens=999)
    ChatUsage.objects.create(
        user=author, day=today - timedelta(days=1), charged_tokens=777
    )
    ChatUsage.objects.create(user=author, day=today, charged_tokens=120)

    lease = reserve(author.pk)
    response = browser.get(USAGE, {"user_id": other.pk})
    assert response.status_code == 200
    assert response.headers["Cache-Control"] == "no-store"
    assert response.json() == {
        "date": today.isoformat(),
        "limit_tokens": 64_000,
        "used_tokens": 32_120,
        "remaining_tokens": 31_880,
        "reserved_tokens": 32_000,
        "reservation_tokens": 32_000,
        "estimated_cost_min_cny": None,
        "estimated_cost_max_cny": None,
        "unpriced_requests": 2,
    }

    # 同一笔记录结算时同时替换预占额度和费用，历史未知费用仍单独计数。
    release(lease, 39, cost=ModelCost(Decimal("0.00005620"), Decimal("0.00011240")))
    settled = browser.get(USAGE).json()
    assert settled["used_tokens"] == 159
    assert settled["remaining_tokens"] == 63_841
    assert settled["reserved_tokens"] == 0
    assert settled["estimated_cost_min_cny"] == "0.00005620"
    assert settled["estimated_cost_max_cny"] == "0.00011240"
    assert settled["unpriced_requests"] == 1


@pytest.mark.django_db
def test_release_without_usage_keeps_reserved_charge_but_not_active_slot(
    browser, make_account
):
    author = make_account("interrupted-usage")
    browser.force_login(author)
    lease = reserve(author.pk)
    release(lease, None)
    usage = browser.get(USAGE).json()
    assert usage["used_tokens"] == 32_000
    assert usage["reserved_tokens"] == 0
    assert usage["estimated_cost_min_cny"] is None
    assert usage["estimated_cost_max_cny"] is None
    assert usage["unpriced_requests"] == 1
