"""Entry point for Django maintenance and development commands."""

import os
import sys

from django.core.management import execute_from_command_line

# 直接用 python manage.py 执行此文件时才进入这里，单纯 import 不会运行命令。
if __name__ == "__main__":
    # setdefault 保留外部给的配置模块。sys.argv 传递 migrate、test 等命令名和参数。
    os.environ.setdefault("DJANGO_SETTINGS_MODULE", "blog.settings")
    execute_from_command_line(sys.argv)
