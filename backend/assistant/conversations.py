"""Keep account-owned transcripts and assemble bounded model context."""

from dataclasses import dataclass, field
from datetime import timedelta
from uuid import UUID

from django.core import signing
from django.db import transaction
from django.db.models import Q
from django.http import Http404
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.utils.dateparse import parse_datetime
from rest_framework.exceptions import APIException, ValidationError

from .models import ChatConversation, ChatTurn
from .quota import reserve

PAGE_SIZE = 30
MAX_TURNS = 100
MAX_TRANSCRIPT_CHARS = 12_000
# 等待窗口比 SSE 总时限长。进程崩溃留下的未结束消息，到期后以失败状态显示。
PENDING_WINDOW = timedelta(seconds=45)
CURSOR_SALT = "assistant.conversations.cursor"


class ConversationFull(APIException):
    status_code = 409
    default_code = "conversation_full"
    default_detail = "此会话已达到消息上限，请开启新对话。"


class ConversationBusy(APIException):
    status_code = 409
    default_code = "conversation_busy"
    default_detail = "此会话正在生成回复，请稍后删除。"


@transaction.atomic
def begin_turn(
    user_id: int, conversation_id: UUID, message: str, allow_private: bool
) -> tuple[int, UUID, list[dict[str, str]]]:
    """Reserve capacity and record the prompt in one transaction."""
    # 首条可处理的消息创建会话。重复使用同一个 ID 时，核对归属后才读取对话。
    title = " ".join(message.split())
    conversation, created = ChatConversation.objects.select_for_update().get_or_create(
        pk=conversation_id,
        defaults={
            "user_id": user_id,
            "title": title[:71] + "…" if len(title) > 72 else title,
        },
    )
    if conversation.user_id != user_id:
        raise Http404

    turns = ChatTurn.objects.filter(conversation=conversation)
    if turns.count() >= MAX_TURNS:
        raise ConversationFull
    usage_id = reserve(user_id)

    recent = turns.filter(status=ChatTurn.State.FINISHED).exclude(text="")
    if not allow_private:
        # 授权每轮恢复默认。上一轮基于私人稿件的回复也受同一条规则约束。
        recent = recent.filter(allow_private=False)
    previous = list(
        recent.order_by("-created_at", "-pk").values_list("message", "text")[:2]
    )
    context = [
        {"role": role, "content": content[:600]}
        for user_message, assistant_text in reversed(previous)
        for role, content in (("user", user_message), ("assistant", assistant_text))
    ]
    turn = ChatTurn.objects.create(
        conversation=conversation, message=message, allow_private=allow_private
    )
    if not created:
        conversation.save(update_fields=["updated_at"])
    return usage_id, turn.pk, context


def conversation_page(
    user_id: int, cursor: str | None
) -> tuple[list[ChatConversation], str | None]:
    """Page by update time and UUID so equal timestamps do not skip rows."""
    rows = ChatConversation.objects.filter(user_id=user_id).order_by(
        "-updated_at", "-pk"
    )
    if cursor is not None:
        try:
            if len(cursor) > 512:
                raise ValueError
            updated_at, key = signing.loads(cursor, salt=CURSOR_SALT)
            timestamp = parse_datetime(updated_at)
            if timestamp is None or timezone.is_naive(timestamp):
                raise ValueError
            cursor_id = UUID(key)
        except (signing.BadSignature, TypeError, ValueError) as exc:
            raise ValidationError({"cursor": "会话分页标记无效。"}) from exc
        rows = rows.filter(
            Q(updated_at__lt=timestamp) | Q(updated_at=timestamp, pk__lt=cursor_id)
        )
    page = list(rows[: PAGE_SIZE + 1])
    if len(page) <= PAGE_SIZE:
        return page, None
    last = page[PAGE_SIZE - 1]
    next_cursor = signing.dumps(
        [last.updated_at.isoformat(), str(last.pk)], salt=CURSOR_SALT
    )
    return page[:PAGE_SIZE], next_cursor


def conversation_detail(
    user_id: int, conversation_id: UUID
) -> tuple[ChatConversation, list[ChatTurn]]:
    """Load one owned transcript and recover prompts left by a stopped worker."""
    conversation = get_object_or_404(
        ChatConversation, pk=conversation_id, user_id=user_id
    )
    cutoff = timezone.now() - PENDING_WINDOW
    turns = list(
        ChatTurn.objects.filter(conversation=conversation)
        .exclude(status=ChatTurn.State.PENDING, created_at__gt=cutoff)
        .order_by("created_at", "pk")
    )
    for turn in turns:
        if turn.status == ChatTurn.State.PENDING:
            turn.status = ChatTurn.State.FAILED
    return conversation, turns


@transaction.atomic
def delete_conversation(user_id: int, conversation_id: UUID) -> None:
    """Serialize deletion against a new turn and remove its transcript via the FK."""
    conversation = get_object_or_404(
        ChatConversation.objects.select_for_update(),
        pk=conversation_id,
        user_id=user_id,
    )
    if ChatTurn.objects.filter(
        conversation=conversation,
        status=ChatTurn.State.PENDING,
        created_at__gt=timezone.now() - PENDING_WINDOW,
    ).exists():
        raise ConversationBusy
    conversation.delete()


@dataclass
class ReplySnapshot:
    """Keep bounded display data from server-generated SSE events."""

    turn_id: UUID
    text: str = ""
    sources: dict[str, dict] = field(default_factory=dict)
    html: str = ""
    status: str = ChatTurn.State.FAILED
    saw_error: bool = False

    def observe(self, name: str, payload: dict | list) -> None:
        if name == "error":
            self.saw_error = True
        elif name == "delta" and isinstance(payload, dict):
            self.text = (self.text + payload["text"].replace("\0", ""))[
                :MAX_TRANSCRIPT_CHARS
            ]
        elif name == "sources" and isinstance(payload, list):
            for source in payload:
                url = source["url"]
                if url in self.sources or len(self.sources) < 12:
                    self.sources[url] = source

    def save(self) -> None:
        # 使用原消息 ID 更新防止断流重试覆盖别的消息或重新创建已删除的对话。
        ChatTurn.objects.filter(pk=self.turn_id, status=ChatTurn.State.PENDING).update(
            status=self.status,
            text=self.text if self.text.strip() else "",
            html=self.html,
            sources=list(self.sources.values()),
        )
