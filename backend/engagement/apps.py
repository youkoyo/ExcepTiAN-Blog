"""Connect publication interest signals on startup."""

from django.apps import AppConfig


class EngagementConfig(AppConfig):
    name = "engagement"

    def ready(self) -> None:
        # 在 Django 加载完模型后再导入监听函数，避免启动时过早访问模型。
        from content.services import first_published

        from .recommendations import record_publication

        # dispatch_uid 是监听注册的唯一标识，避免重复挂载同一监听函数。
        first_published.connect(
            record_publication, dispatch_uid="engagement.first_published"
        )
