"""Resolve basic live information without sending raw IP or session data to the model."""

import re
from collections.abc import Callable
from dataclasses import dataclass
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from django.conf import settings
from django.utils import timezone

CURRENT_DATE = re.compile(
    r"(?:请问[，, ]*)?(?:今天(?:是)?(?:几(?:月几)?[号日]|哪(?:一)?天|什么日期|星期几|周几)|现在(?:是)?(?:几点(?:钟)?|什么时间|什么日期)|(?:今天|现在)日期)(?:了|啊|呢|呀)?[？?。！!\s]*"
)
CURRENT_WEATHER = re.compile(
    r"(?:请问[，, ]*)?(?:我(?:现在)?在(?:哪(?:个城市|座城市|里)?|什么城市)|"
    r"(?:我们?这里|当地|今天|现在)?(?:的)?(?:天气(?:怎么样|如何)?|(?:气温|温度)(?:多少|几度)?)|"
    r"(?:今天|现在)几度)(?:了|啊|呢|呀)?[？?。！!\s]*"
)


def weather_description(code: int) -> str:
    """Map the WMO groups returned by the weather service to concise Chinese labels."""
    if code == 0:
        return "晴"
    if code <= 3:
        return "多云" if code < 3 else "阴"
    if code < 50:
        return "有雾"
    if 71 <= code <= 77 or code in {85, 86}:
        return "有雪"
    return "雷雨" if code >= 95 else "有雨"


def clock_reply(result: dict) -> str:
    year, month, day = map(int, result["date"].split("-"))
    weekday = "一二三四五六日"[result["weekday"] - 1]
    return (
        f"今天是 **{year} 年 {month} 月 {day} 日，星期{weekday}**。"
        f"现在是 {result['time']}（{result['timezone']}）。"
    )


def weather_reply(result: dict) -> str:
    city = result.get("city")
    conditions = result.get("conditions")
    if not city:
        return "暂时没有识别到城市。你可以在导航栏的天气区域选择城市，再问我当地天气。"
    if not conditions:
        return f"导航栏当前使用的城市是 {city}。暂时没有取到当地天气。"
    return (
        f"导航栏当前使用的城市是 {city}。当地目前{weather_description(conditions['code'])}，"
        f"气温 **{conditions['temperature']}°C**。"
    )


@dataclass(frozen=True)
class ReaderContext:
    time_zone: str | None = None
    weather: Callable[[], dict] | None = None

    def clock(self) -> dict:
        """Use the server clock and validate the browser's display time zone."""
        try:
            zone = ZoneInfo(self.time_zone or settings.TIME_ZONE)
        except (ValueError, ZoneInfoNotFoundError):
            zone = timezone.get_default_timezone()
        now = timezone.localtime(timezone.now(), zone)
        return {
            "date": now.date().isoformat(),
            "time": now.strftime("%H:%M"),
            "weekday": now.isoweekday(),
            "timezone": zone.key,
        }

    def current_weather(self) -> dict:
        """Reuse the public weather response, which excludes IP and coordinates."""
        return (self.weather() if self.weather else None) or {"available": False}
