"""Name the assistant application consistently in Unfold navigation."""

from django.apps import AppConfig


class AssistantConfig(AppConfig):
    name = "assistant"
    verbose_name = "小管家运营"
