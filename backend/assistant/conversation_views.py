"""Expose authenticated list, transcript and deletion operations."""

from uuid import UUID

from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework import generics, serializers
from rest_framework.request import Request
from rest_framework.response import Response

from blog.api import VerifiedAccount

from .conversations import conversation_detail, conversation_page, delete_conversation
from .models import ChatTurn


class ConversationSummary(serializers.Serializer):
    id = serializers.UUIDField()
    title = serializers.CharField()
    updated_at = serializers.DateTimeField()


class ConversationPage(serializers.Serializer):
    results = ConversationSummary(many=True)
    next_cursor = serializers.CharField(allow_null=True)


class TranscriptSource(serializers.Serializer):
    title = serializers.CharField()
    url = serializers.CharField()
    summary = serializers.CharField(allow_blank=True)
    reason = serializers.CharField(allow_blank=True)


class TranscriptTurn(serializers.Serializer):
    id = serializers.UUIDField()
    message = serializers.CharField()
    allow_private = serializers.BooleanField()
    status = serializers.ChoiceField(choices=["finished", "failed", "stopped"])
    text = serializers.CharField(allow_blank=True)
    html = serializers.SerializerMethodField()
    sources = TranscriptSource(many=True)

    def get_html(self, turn: ChatTurn) -> str | None:
        # HTML 来自生成回复时的后端清洗结果。失败或断流的回复继续按文本展示。
        return turn.html or None


class ConversationTranscript(ConversationSummary):
    turns = TranscriptTurn(many=True)


class Conversations(generics.GenericAPIView):
    permission_classes = [VerifiedAccount]
    serializer_class = ConversationPage

    @extend_schema(
        operation_id="assistant_conversations_list",
        parameters=[OpenApiParameter("cursor", str)],
    )
    def get(self, request: Request) -> Response:
        rows, next_cursor = conversation_page(
            request.user.pk, request.query_params.get("cursor")
        )
        data = self.get_serializer({"results": rows, "next_cursor": next_cursor}).data
        return Response(data)


class ConversationHistory(generics.GenericAPIView):
    permission_classes = [VerifiedAccount]
    serializer_class = ConversationTranscript

    def get(self, request: Request, conversation_id: UUID) -> Response:
        chat, turns = conversation_detail(request.user.pk, conversation_id)
        data = self.get_serializer(
            {
                "id": chat.pk,
                "title": chat.title,
                "updated_at": chat.updated_at,
                "turns": turns,
            }
        ).data
        return Response(data)

    @extend_schema(responses={204: None})
    def delete(self, request: Request, conversation_id: UUID) -> Response:
        # 服务层串行化删除和正在开始的对话，避免误删正在处理的消息。
        delete_conversation(request.user.pk, conversation_id)
        return Response(status=204)
