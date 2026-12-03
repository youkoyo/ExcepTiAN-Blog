"""Name the content application in the administration UI."""

from django.apps import AppConfig


class ContentConfig(AppConfig):
    # name 用于 Python 应用路径，verbose_name 只影响后台显示名称。
    name = "content"
    verbose_name = "内容与标签"
