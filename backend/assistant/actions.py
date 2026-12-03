"""Create scoped proposals and apply confirmed actions through content services."""

from datetime import timedelta
from uuid import UUID

from django.db import transaction
from django.shortcuts import get_object_or_404
from django.utils import timezone

from blog.api import Gone
from content import services
from content.audit import audit
from content.rendering import render_markdown
from content.search import owned_content
from content.serializers import DraftInput, NewDraftInput

from .controls import require_enabled
from .editorial_actions import (
    apply_editorial,
    prepare_editorial,
    require_editorial_permission,
)
from .models import PendingAction


def propose_editorial(actor, fields: dict) -> dict:
    """Reuse private confirmation ownership and expiry for editorial settings."""
    services.require_author(actor)
    payload, title, preview = prepare_editorial(actor, fields)
    action = PendingAction.objects.create(
        user=actor,
        operation="schedule",
        payload=payload,
        expires_at=timezone.now() + timedelta(minutes=10),
    )
    return {
        "id": str(action.pk),
        "operation": action.operation,
        "title": title,
        "previous_title": None,
        "preview": preview,
        "target_id": None,
        "expires_at": action.expires_at.isoformat(),
    }


def propose(actor, operation: str, target_id: int | None, fields: dict) -> dict:
    """Freeze the target and observed version before displaying a confirmation card."""
    services.require_author(actor)
    # 有目标时只查当前用户的内容。工具参数里的 ID 本身不代表有权访问。
    item = (
        get_object_or_404(owned_content(actor.pk), pk=target_id) if target_id else None
    )
    if operation == "create" and item is None:
        data = NewDraftInput(data=fields)
    elif operation == "edit" and item:
        data = DraftInput(data=fields, partial=True)
    else:
        data = DraftInput(data={}, partial=True)
    data.is_valid(raise_exception=True)
    payload = dict(data.validated_data)
    if "tags" in payload:
        # 序列化器给出的是 Tag 对象，JSONField 需要简单值，所以保存主键列表。
        payload["tags"] = [tag.pk for tag in payload["tags"]]
    action = PendingAction.objects.create(
        user=actor,
        operation=operation,
        content=item,
        expected_version=item.version if item else None,
        payload=payload,
        expires_at=timezone.now() + timedelta(minutes=10),
    )
    title = payload.get("title") or (item.draft.title if item else "")
    before = item.draft.title if item and operation == "edit" else None
    preview = None
    if operation in {"create", "edit"} and "markdown" in payload:
        # 卡片复用工作台的清洗规则。解包时只取 HTML，目录用 _ 忽略。
        preview, _ = render_markdown(payload["markdown"])
    return {
        "id": str(action.pk),
        "operation": operation,
        "title": title,
        "previous_title": before,
        "preview": preview,
        "target_id": target_id,
        "expires_at": action.expires_at.isoformat(),
    }


@transaction.atomic
def confirm(actor, action_id: UUID) -> dict:
    """Apply a user's explicit selection once, even across simultaneous browser requests."""
    services.require_author(actor)
    # 两个请求同时确认时，后到的会等行锁释放，然后读取前一个已写好的结果。
    action = get_object_or_404(
        PendingAction.objects.select_for_update(), pk=action_id, user=actor
    )
    if action.operation == "schedule":
        require_editorial_permission(actor)
    if action.result is not None:
        # 已执行的动作即使后来超过有效期，也返回原结果，便于网络重试。
        return action.result
    if action.expires_at <= timezone.now():
        raise Gone()
    # 暂停时暂存待确认动作，恢复后仍可在原有效期内确认。已执行的重试在上方读原结果。
    require_enabled()
    # 用和工作台相同的序列化器及服务执行。编辑、删除等仍要核对当前版本。
    if action.operation == "schedule":
        result = apply_editorial(actor, action.payload)
    elif action.operation == "create":
        fields = NewDraftInput(data=action.payload)
        fields.is_valid(raise_exception=True)
        item = services.create_draft(actor, fields.validated_data)
    elif action.operation == "edit":
        fields = DraftInput(data=action.payload, partial=True)
        fields.is_valid(raise_exception=True)
        item = services.save_draft(
            actor, action.content_id, action.expected_version, fields.validated_data
        )
    else:
        item = services.transition(
            actor, action.content_id, action.expected_version, action.operation
        )
    if action.operation != "schedule":
        result = {
            "id": item.pk,
            "status": item.status,
            "version": item.version,
            "operation": action.operation,
        }
    action.result = result
    # 草稿正文可能是私人内容。成功后清除提议的临时输入，只留下重试需要的结果。
    action.payload = {}
    action.save(update_fields=["result", "payload"])
    audit(actor, "assistant.confirmed", action.pk)
    return result
