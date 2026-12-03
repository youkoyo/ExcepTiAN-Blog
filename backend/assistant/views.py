"""Expose native ASGI streaming and a separate authenticated JSON confirmation."""

from functools import partial

from asgiref.sync import sync_to_async
from django.http import Http404, JsonResponse, StreamingHttpResponse
from drf_spectacular.utils import extend_schema
from pydantic import ValidationError
from rest_framework import generics, serializers
from rest_framework.exceptions import Throttled
from rest_framework.response import Response

from blog.api import VerifiedAccount, has_verified_account
from content.models import Content
from engagement.site_weather import weather_for_reader
from integrations.runtime import ConfigurationError, model_provider

from .actions import confirm
from .controls import AssistantPaused, configured_mode
from .conversations import ConversationFull, begin_turn
from .editorial_actions import can_manage_editorial
from .identity import read_agent_persona
from .quota import account_usage, reserve
from .reader_context import ReaderContext
from .stream import ChatHistory, ChatRequest, chat_stream


async def chat(request):
    if request.method != "POST":
        return JsonResponse(
            {"code": "method_not_allowed"}, status=405, headers={"Allow": "POST"}
        )
    # auser 异步解析 Session 中的账号。CSRF 校验仍由全局中间件负责。
    user = await request.auser()
    if not await sync_to_async(has_verified_account, thread_sensitive=True)(user):
        return JsonResponse({"code": "account_required"}, status=403)
    try:
        provider = await sync_to_async(model_provider)()
        mode = configured_mode(provider)
    except ConfigurationError:
        mode = None
    if mode is None:
        return JsonResponse(
            {
                "code": "assistant_unavailable",
                "errors": {"detail": "小管家暂时不可用，请使用站内搜索。"},
            },
            status=503,
        )

    try:
        # 先限制原始请求体的字节数，再校验 JSON 字段和历史长度。
        if len(request.body) > 24 * 1024:
            raise ValueError("Chat request too large")
        prompt = ChatRequest.model_validate_json(request.body)
        if not prompt.message.strip() or "\0" in prompt.message:
            raise ValueError("Invalid chat message")
    except (ValueError, ValidationError):
        return JsonResponse(
            {"code": "invalid_chat", "errors": {"detail": "请输入有效的对话内容。"}},
            status=400,
        )

    prompt._editorial_allowed = await sync_to_async(can_manage_editorial)(user)
    prompt._model_provider = provider
    prompt._reader = ReaderContext(
        time_zone=prompt.time_zone,
        weather=partial(
            weather_for_reader, request, prompt.locale, prompt.weather_city.strip()
        ),
    )
    if mode == "deepseek":
        prompt._persona = await sync_to_async(read_agent_persona)()
    turn_id = None
    try:
        if prompt.conversation_id is None:
            usage_id = await sync_to_async(reserve, thread_sensitive=True)(user.pk)
        else:
            usage_id, turn_id, recent = await sync_to_async(
                begin_turn, thread_sensitive=True
            )(user.pk, prompt.conversation_id, prompt.message, prompt.allow_private)
            # 有会话 ID 时只恢复服务器保存的历史，避免转发浏览器提供的旧私人上下文。
            prompt.recent = [ChatHistory.model_validate(item) for item in recent]
    except Http404:
        return JsonResponse({"code": "not_found"}, status=404)
    except (AssistantPaused, ConversationFull) as exc:
        return JsonResponse(
            {"code": exc.default_code, "errors": {"detail": str(exc.detail)}},
            status=exc.status_code,
        )
    except Throttled as exc:
        return JsonResponse(
            {"code": "quota_reached", "errors": {"detail": str(exc.detail)}}, status=429
        )

    # Django 在写响应时才逐段消费异步生成器。禁止代理缓冲，以便片段及时到浏览器。
    return StreamingHttpResponse(
        chat_stream(user.pk, usage_id, prompt, mode, turn_id=turn_id),
        content_type="text/event-stream; charset=utf-8",
        headers={"Cache-Control": "no-store", "X-Accel-Buffering": "no"},
    )


class ConfirmResult(serializers.Serializer):
    id = serializers.IntegerField()
    status = serializers.ChoiceField(
        choices=[*Content.State.choices, ("configured", "定时设置已保存")]
    )
    version = serializers.IntegerField()
    operation = serializers.ChoiceField(
        choices=["create", "edit", "submit", "archive", "delete", "schedule"]
    )


class PausedResponse(serializers.Serializer):
    """Document the stable error code shared by chat and write confirmation."""

    code = serializers.ChoiceField(choices=[AssistantPaused.default_code])
    errors = serializers.DictField(child=serializers.CharField())


class AccountUsageResponse(serializers.Serializer):
    date = serializers.DateField()
    limit_tokens = serializers.IntegerField(min_value=0)
    used_tokens = serializers.IntegerField(min_value=0)
    remaining_tokens = serializers.IntegerField(min_value=0)
    reserved_tokens = serializers.IntegerField(min_value=0)
    reservation_tokens = serializers.IntegerField(min_value=0)
    estimated_cost_min_cny = serializers.DecimalField(
        max_digits=16, decimal_places=8, allow_null=True
    )
    estimated_cost_max_cny = serializers.DecimalField(
        max_digits=16, decimal_places=8, allow_null=True
    )
    unpriced_requests = serializers.IntegerField(min_value=0)


class AccountUsage(generics.GenericAPIView):
    """Serve only the signed-in account's own metering data."""

    permission_classes = [VerifiedAccount]
    serializer_class = AccountUsageResponse

    def get(self, request):
        return Response(self.get_serializer(account_usage(request.user.pk)).data)


class ConfirmAction(generics.GenericAPIView):
    permission_classes = [VerifiedAccount]
    serializer_class = ConfirmResult

    @extend_schema(request=None, responses={200: ConfirmResult, 503: PausedResponse})
    def post(self, request, action_id):
        # 触发确认只需 URL 中的动作 ID，目标、操作和参数都从服务端保存的提议读取。
        return Response(confirm(request.user, action_id))
