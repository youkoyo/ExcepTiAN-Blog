"""Shared safeguards for account data that is only intended for local previews."""

from django.conf import settings
from django.core.management.base import CommandError

# 本地测试账号的共享演示密码。所有写入命令都先检查调试开关和数据库地址。
DEMO_PASSWORD = "BlogDemo!2026"


def require_local_demo_database() -> None:
    """Reject demo account writes unless debug mode and a loopback database are active."""
    # or 表示只要有一个安全条件不满足就停止命令。
    if not settings.DEBUG or settings.DATABASES["default"]["HOST"] not in {
        "127.0.0.1",
        "localhost",
        "::1",
    }:
        raise CommandError(
            "The demo account requires debug mode and a loopback database."
        )
