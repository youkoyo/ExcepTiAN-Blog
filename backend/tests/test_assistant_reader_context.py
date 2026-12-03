"""Verify the real chat endpoint can answer basic questions from trusted tools."""

import asyncio
from datetime import UTC, datetime
from unittest.mock import Mock

import pytest
from asgiref.sync import sync_to_async
from django.db import connections
from django.test import AsyncClient
from pydantic import ValidationError

from assistant.tools import run_tool, tool_schema


@pytest.mark.django_db(transaction=True)
def test_basic_chat_uses_clock_and_weather_without_model(
    settings, monkeypatch, make_account
):
    settings.BLOG_ASSISTANT_MODE = "demo"
    actor = make_account("reader-context")
    now = datetime(2026, 12, 3, 1, 15, tzinfo=UTC)
    monkeypatch.setattr("assistant.reader_context.timezone.now", lambda: now)
    weather = Mock(
        return_value={
            "city": "杭州",
            "timezone": "Asia/Shanghai",
            "conditions": {"temperature": 18, "code": 2, "is_day": True},
        }
    )
    monkeypatch.setattr("assistant.views.weather_for_reader", weather)

    async def exercise():
        client = AsyncClient()
        await client.aforce_login(actor)

        async def ask(message):
            response = await client.post(
                "/api/v1/assistant/chat",
                {
                    "message": message,
                    "weather_city": "杭州",
                    "time_zone": "America/Phoenix",
                },
                content_type="application/json",
            )
            assert response.status_code == 200
            return b"".join(
                [part async for part in response.streaming_content]
            ).decode()

        date = await ask("今天是几号？")
        assert '"step":"clock"' in date and "12 月 2 日" in date
        assert "18:15" in date and '"tokens":0' in date
        weather.assert_not_called()
        conditions = await ask("今天天气怎么样？")
        assert (
            '"step":"weather"' in conditions
            and "杭州" in conditions
            and "18°C" in conditions
        )
        assert '"tokens":0' in conditions
        assert weather.call_args.args[1:] == ("zh", "杭州")

    async def run():
        try:
            await exercise()
        finally:
            # Release the ASGI worker connection before pytest drops its test database.
            await sync_to_async(connections.close_all)()

    asyncio.run(run())


@pytest.mark.django_db
def test_reader_tools_reject_model_supplied_context(make_account):
    actor = make_account("reader-context-boundary")
    names = {entry["function"]["name"] for entry in tool_schema()}
    assert {"get_current_datetime", "get_reader_weather"} <= names
    with pytest.raises(ValidationError):
        run_tool(actor.pk, False, "get_reader_weather", '{"city":"任意城市"}')
