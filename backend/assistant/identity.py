"""Expose the configured Agent profile while keeping model settings server-side."""

from django.shortcuts import get_object_or_404
from rest_framework import generics, serializers
from rest_framework.permissions import AllowAny
from rest_framework.response import Response

from content.serializers import public_avatar_url, public_name

from .models import EditorialDesk


class AgentIdentityFields(serializers.Serializer):
    public_id = serializers.UUIDField()
    display_name = serializers.CharField()
    avatar_url = serializers.CharField(allow_blank=True)
    welcome_message = serializers.CharField(allow_blank=True)


class AgentIdentityResource(generics.RetrieveAPIView):
    """The landing screen and chat share the same identity as published work."""

    permission_classes = [AllowAny]
    serializer_class = AgentIdentityFields

    def get_object(self) -> EditorialDesk:
        return get_object_or_404(
            EditorialDesk.objects.select_related("author__profile__avatar"),
            pk=1,
            author__is_active=True,
        )

    def retrieve(self, request, *args, **kwargs) -> Response:
        desk = self.get_object()
        return Response(
            self.get_serializer(
                {
                    "public_id": desk.author.public_id,
                    "display_name": public_name(desk.author),
                    "avatar_url": public_avatar_url(desk.author),
                    "welcome_message": desk.welcome_message,
                }
            ).data
        )


def agent_character(display_name: str, persona: str) -> str:
    """Keep the model's self-description aligned with the published identity."""
    return f"站内公开名称：{display_name}\n{persona}".strip()


def read_agent_persona() -> str:
    """Load the active Agent's identity and instructions once per model request."""
    identity = (
        EditorialDesk.objects.filter(pk=1, author__is_active=True)
        .values_list("display_name", "persona")
        .first()
    )
    return agent_character(*identity) if identity else ""


def with_agent_persona(rules: str, persona: str) -> str:
    """Place presentation preferences after the server's fixed behavior rules."""
    if not persona:
        return rules
    return (
        f"{rules}\n\n以下站长设定只用于身份、语气与内容风格。"
        f"与前述权限、事实核对或输出格式冲突时，遵守前述规则。\n{persona}"
    )
