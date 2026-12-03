"""Define the shared online and site-age calculation used by the site and admin."""

from datetime import date, timedelta
from uuid import UUID

from django.conf import settings
from django.contrib.auth.models import AnonymousUser
from django.core.cache import cache
from django.db.models import Count, Q
from django.utils import timezone

from accounts.models import User

from .models import BrowserPresence

ACTIVE_FOR = timedelta(minutes=2)


def record_browser(browser_id: UUID, user: User | AnonymousUser) -> None:
    """Refresh the browser row and expire stale identifiers periodically."""
    now = timezone.now()
    BrowserPresence.objects.update_or_create(
        browser_id=browser_id,
        defaults={
            "user_id": user.pk if user.is_authenticated else None,
            "last_seen": now,
        },
    )
    if cache.add("site-presence-cleanup", True, timeout=60):
        BrowserPresence.objects.filter(last_seen__lt=now - ACTIVE_FOR).delete()


def site_statistics() -> dict[str, int | None]:
    """Anonymous browsers and signed-in accounts are counted separately."""
    totals = BrowserPresence.objects.filter(
        last_seen__gte=timezone.now() - ACTIVE_FOR
    ).aggregate(
        visitors=Count("pk", filter=Q(user__isnull=True)),
        users=Count("user", distinct=True, filter=Q(user__is_active=True)),
    )
    try:
        launch = date.fromisoformat(settings.BLOG_LAUNCH_DATE)
    except ValueError:
        return {**totals, "days_online": None}
    return {**totals, "days_online": max(0, (timezone.localdate() - launch).days)}
