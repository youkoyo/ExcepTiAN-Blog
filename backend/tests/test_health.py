"""Exercise the readiness contract with an isolated substitute for PostgreSQL."""

from __future__ import annotations

import os
from typing import TYPE_CHECKING
from unittest.mock import patch

import pytest
from django.db import OperationalError
from django.test import Client

if TYPE_CHECKING:
    from pytest_django.plugin import DjangoDbBlocker


def test_health_reports_process_without_querying_database(client: Client) -> None:
    # patch 临时替换被测试模块中的依赖。退出 with 后恢复真实对象。
    with patch("blog.health.connections") as connections:
        response = client.get("/healthz")

    assert response.status_code == 200
    assert response.json() == {"status": "ok"}
    assert response.headers["Cache-Control"] == "no-store"
    assert not connections.mock_calls


def test_readiness_reports_database_connection(client: Client) -> None:
    with patch("blog.health.connections") as connections:
        response = client.get("/readyz")
        # 取到 with 语句实际使用的模拟游标，并验证探针执行的 SQL。
        cursor = connections["default"].cursor.return_value.__enter__.return_value
        cursor.execute.assert_called_once_with("SELECT 1")

    assert response.status_code == 200
    assert response.json() == {"status": "ready", "database": "connected"}


def test_readiness_masks_database_error(client: Client) -> None:
    with patch("blog.health.connections") as connections:
        # side_effect 让访问游标时抛出指定异常，便于检查降级响应是否隐藏数据库内部信息。
        connections["default"].cursor.side_effect = OperationalError("database details")
        response = client.get("/readyz")

    assert response.status_code == 503
    assert response.json() == {"status": "not_ready", "database": "unavailable"}
    assert response.headers["Cache-Control"] == "no-store"


def test_readiness_rejects_write_method(client: Client) -> None:
    assert client.post("/readyz").status_code == 405


# 其余探针测试使用模拟对象。显式设置环境变量后再检查已配置的 PostgreSQL。
@pytest.mark.skipif(
    os.environ.get("BLOG_TEST_DATABASE") != "1",
    reason="Set BLOG_TEST_DATABASE=1 to exercise the configured PostgreSQL instance",
)
def test_readiness_with_postgres(
    client: Client, django_db_blocker: DjangoDbBlocker
) -> None:
    # The probe only reads SELECT 1. Verify it against the configured database directly.
    with django_db_blocker.unblock():
        response = client.get("/readyz")

    assert response.status_code == 200
    assert response.json() == {"status": "ready", "database": "connected"}
