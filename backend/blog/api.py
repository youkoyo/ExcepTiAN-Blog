"""Shared API errors, pagination and verified-account permissions."""

from uuid import uuid4

from allauth.account.models import EmailAddress
from django.http import JsonResponse
from rest_framework.exceptions import APIException
from rest_framework.pagination import PageNumberPagination
from rest_framework.permissions import BasePermission
from rest_framework.views import exception_handler


class Conflict(APIException):
    # APIException 由 DRF 转成响应，业务层只抛异常即可表达 409 冲突。
    status_code = 409
    default_code = "conflict"
    default_detail = "此记录已经变化，请刷新后重试。"


class Gone(APIException):
    status_code = 410
    default_code = "expired"
    default_detail = "此操作已经过期。"


def has_verified_account(user) -> bool:
    """Check the live account and allauth's verified address, not browser input."""
    # and 会在条件为假时停止，匿名或停用用户不会继续查询已验证邮箱。
    return (
        user.is_authenticated
        and user.is_active
        and EmailAddress.objects.filter(
            user=user, email=user.email, verified=True
        ).exists()
    )


class VerifiedAccount(BasePermission):
    message = "请先登录并验证邮箱。"

    def has_permission(self, request, view) -> bool:
        # DRF 在调用视图方法前执行权限类，request.user 已由认证组件解析。
        return has_verified_account(request.user)


class PagePagination(PageNumberPagination):
    # 接口允许传 page_size，但最多 30 条，防止列表请求一次读出过多数据。
    page_size = 9
    page_size_query_param = "page_size"
    max_page_size = 30


def api_error(exception: Exception, context: dict):
    """Keep validation details and stable error codes at the HTTP boundary."""
    response = exception_handler(exception, context)
    # 先交给 DRF 识别异常和 HTTP 状态。它无法处理时返回 None，交由 Django 处理。
    if response is not None:
        code = getattr(
            exception,
            "default_code",
            {403: "permission_denied", 404: "not_found"}.get(
                response.status_code, "request_error"
            ),
        )
        if hasattr(exception, "get_codes"):
            # 字段校验可能得到一组错误码。只有单个字符串错误码才替换顶层 code。
            codes = exception.get_codes()
            if isinstance(codes, str):
                code = codes
        response.data = {"code": code, "errors": response.data}
    return response


def unknown_api(request, *args, **kwargs):
    return JsonResponse(
        {"code": "not_found", "errors": {"detail": "接口不存在。"}}, status=404
    )


def request_metadata(get_response):
    """Attach API request IDs and mark admin pages as excluded from indexing."""

    # 内层函数记住外层传入的 get_response。Django 每次请求时调用这个中间件函数。
    def middleware(request):
        response = get_response(request)
        if request.path.startswith("/api/"):
            response["X-Request-ID"] = uuid4().hex
            # SSE 按事件推送，禁止代理为转换或压缩而聚合小包。
            is_sse = response.streaming and response.headers.get(
                "Content-Type", ""
            ).startswith("text/event-stream")
            response["Cache-Control"] = (
                "no-store, no-transform" if is_sse else "no-store"
            )
        elif request.path == "/admin" or request.path.startswith("/admin/"):
            # 从 Django 设置，站点入口直接反代后台时也会带上这一响应头。
            response["X-Robots-Tag"] = "noindex, nofollow"
        return response

    return middleware
