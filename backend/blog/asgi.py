"""ASGI entry point for the Django HTTP service."""

import os

from django.core.asgi import get_asgi_application

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "blog.settings")
# 启动命令中的 blog.asgi:application 指向这个对象。Uvicorn 用它交给 Django 处理 HTTP 请求。
application = get_asgi_application()
