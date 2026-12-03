"""Coordinate runtime pause state across all backend workers."""

from django.db import transaction
from rest_framework.exceptions import APIException, PermissionDenied

from blog.api import Conflict
from content.audit import audit
from integrations.runtime import ConfigurationError, ModelProvider, model_provider

from .models import LeaseGate

MANAGE_ASSISTANT = "assistant.change_leasegate"


class AssistantPaused(APIException):
    status_code = 503
    default_code = "assistant_paused"
    default_detail = "小管家已暂停，请稍后再试。"


def configured_mode(provider: ModelProvider | None = None) -> str | None:
    """Return the configured provider only when it can accept traffic."""
    try:
        provider = provider or model_provider()
    except ConfigurationError:
        return None
    if provider.mode == "demo" or (provider.mode == "deepseek" and provider.api_key):
        return provider.mode
    return None


def get_control() -> LeaseGate:
    """Reading a new installation uses the default state without creating a row."""
    return LeaseGate.objects.filter(pk=1).first() or LeaseGate(pk=1)


def lock_control() -> LeaseGate:
    """Get the same singleton row in reservations, writes, and admin changes."""
    # 必须在事务中调用。PostgreSQL 行锁会一直持有到外层事务提交。
    return LeaseGate.objects.select_for_update().get_or_create(pk=1)[0]


def require_enabled() -> None:
    """Reject work before creating a reservation or executing a new confirmation."""
    if not lock_control().enabled:
        raise AssistantPaused()


@transaction.atomic
def set_enabled(actor, *, enabled: bool, version: int) -> bool:
    """Apply an explicit setting once and record the operator without private data."""
    if not actor.is_staff or not actor.has_perm(MANAGE_ASSISTANT):
        raise PermissionDenied("没有管理小管家的权限。")
    control = lock_control()
    # 网络重试同一个目标状态时无需再写一条审计。旧页面发出相反指令时报告版本冲突。
    if control.enabled == enabled:
        return False
    if control.version != version:
        raise Conflict("小管家状态已更新，请刷新后重试。")
    control.enabled = enabled
    control.version += 1
    control.save(update_fields=["enabled", "version"])
    audit(actor, "assistant.resumed" if enabled else "assistant.paused", control.pk)
    return True
