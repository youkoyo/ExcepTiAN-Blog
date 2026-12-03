"""Separate process health from database readiness for the local runtime check."""

from django.db import DatabaseError, connections
from rest_framework import status
from rest_framework.decorators import (
    api_view,
    authentication_classes,
    permission_classes,
)
from rest_framework.permissions import AllowAny
from rest_framework.request import Request
from rest_framework.response import Response


# 装饰器给下面的函数添加 DRF 行为。两个探针允许匿名访问，并跳过 Session 认证。
@api_view(["GET"])
@authentication_classes([])
@permission_classes([AllowAny])
def health(_request: Request) -> Response:
    """Report whether Django can serve a request, even during a database outage."""
    return Response({"status": "ok"}, headers={"Cache-Control": "no-store"})


@api_view(["GET"])
@authentication_classes([])
@permission_classes([AllowAny])
def readiness(_request: Request) -> Response:
    """Check the configured database without leaking its credentials or diagnostics."""
    headers = {"Cache-Control": "no-store"}
    if not database_ready():
        return Response(
            {"status": "not_ready", "database": "unavailable"},
            status=status.HTTP_503_SERVICE_UNAVAILABLE,
            headers=headers,
        )
    return Response({"status": "ready", "database": "connected"}, headers=headers)


def database_ready() -> bool:
    """Check that the default database can answer a minimal read-only query."""
    try:
        # with 负责关闭游标。SELECT 1 只验证数据库能响应查询，无需依赖任何业务表。
        with connections["default"].cursor() as cursor:
            cursor.execute("SELECT 1")
    except DatabaseError:
        return False
    return True
