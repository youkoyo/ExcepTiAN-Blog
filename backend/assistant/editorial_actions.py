"""Prepare and confirm authorized changes to the existing daily editorial desk."""

from datetime import time

from django.conf import settings
from django.shortcuts import get_object_or_404
from django.utils.html import format_html
from pydantic import BaseModel, ConfigDict, Field
from pydantic import ValidationError as ModelValidationError
from rest_framework.exceptions import PermissionDenied, ValidationError

from accounts.models import User
from blog.api import Conflict
from content.audit import audit

from .models import EditorialDesk


class EditorialChanges(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    daily_at: str | None = Field(
        default=None, pattern=r"^(?:[01][0-9]|2[0-3]):[0-5][0-9]$"
    )
    search_query: str | None = Field(default=None, min_length=1, max_length=128)
    instructions: str | None = Field(default=None, min_length=1, max_length=2000)
    item_limit: int | None = Field(default=None, ge=1, le=15, strict=True)
    enabled: bool | None = Field(default=None, strict=True)


def can_manage_editorial(actor: User) -> bool:
    return (
        actor.is_active
        and actor.is_staff
        and actor.has_perm("assistant.change_editorialdesk")
    )


def require_editorial_permission(actor: User) -> None:
    if not can_manage_editorial(actor):
        raise PermissionDenied("需要定时发帖管理权限。")


def read_changes(fields: dict) -> dict:
    try:
        changes = EditorialChanges.model_validate(fields).model_dump(exclude_none=True)
    except ModelValidationError as exc:
        raise ValidationError("定时发帖设置无效。") from exc
    if not changes:
        raise ValidationError("请至少指定一项要修改的设置。")
    return changes


def prepare_editorial(actor: User, fields: dict) -> tuple[dict, str, str]:
    """Compile a preview of the complete resulting schedule and mark its base revision."""
    require_editorial_permission(actor)
    desk = get_object_or_404(EditorialDesk, pk=1, author__isnull=False)
    changes = read_changes(fields)
    preview = format_html(
        "<p><strong>每天 {}（{}） · {}</strong></p>"
        "<p>搜索关键词：{}</p><p>每篇最多 {} 条</p><p>写作要求：{}</p>",
        changes.get("daily_at", desk.daily_at.strftime("%H:%M")),
        settings.TIME_ZONE,
        "自动发布已启用" if changes.get("enabled", desk.enabled) else "保持停用",
        changes.get("search_query", desk.search_query),
        changes.get("item_limit", desk.item_limit),
        changes.get("instructions", desk.instructions),
    )
    return (
        {"changes": changes, "observed_at": desk.updated_at.isoformat()},
        desk.display_name,
        preview,
    )


def apply_editorial(actor: User, payload: dict) -> dict:
    """Apply settings under the confirmation transaction and reject stale proposals."""
    require_editorial_permission(actor)
    desk = get_object_or_404(
        EditorialDesk.objects.select_for_update(), pk=1, author__isnull=False
    )
    if desk.updated_at.isoformat() != payload.get("observed_at"):
        raise Conflict("定时设置已变化，请重新生成确认卡。")
    changes = read_changes(payload["changes"])
    if "daily_at" in changes:
        changes["daily_at"] = time.fromisoformat(changes["daily_at"])
    for field, value in changes.items():
        setattr(desk, field, value)
    desk.save(update_fields=[*changes, "updated_at"])
    audit(actor, "assistant.editorial_configured", desk.pk)
    return {
        "id": desk.pk,
        "status": "configured",
        "version": int(desk.updated_at.timestamp() * 1_000_000),
        "operation": "schedule",
    }
