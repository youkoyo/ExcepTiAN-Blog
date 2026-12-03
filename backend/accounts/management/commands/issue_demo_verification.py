"""Issue an actual allauth email for a fresh local verification scenario."""

from urllib.parse import urlsplit
from uuid import uuid4

from allauth.account.models import EmailAddress
from allauth.core import context
from django.conf import settings
from django.core.management.base import BaseCommand
from django.db import transaction
from django.test import RequestFactory, override_settings

from accounts.management.demo import DEMO_PASSWORD, require_local_demo_database
from accounts.models import User


class Command(BaseCommand):
    help = "Print a real allauth verification email for a fresh local demo account."
    requires_migrations_checks = True

    def handle(self, **options: object) -> None:
        """Create an unverified demo account and run allauth's existing mail flow."""
        require_local_demo_database()
        email = f"verify-{uuid4().hex[:12]}@blog.example.test"
        # RequestFactory 创建一个请求对象，但不启动 HTTP 服务。allauth 用这里的主机生成链接。
        origin = urlsplit(settings.BLOG_FRONTEND_ORIGIN or "http://localhost:2323")
        request = RequestFactory().get(
            "/", HTTP_HOST=origin.netloc, secure=origin.scheme == "https"
        )

        # Commit before printing the credential, so it can be opened immediately.
        with transaction.atomic():
            user = User.objects.create_user(email, DEMO_PASSWORD)
            address = EmailAddress.objects.create(user=user, email=email, primary=True)

        # The preview always prints to the console, even with a custom mail backend.
        # with 在退出时恢复原邮件配置和请求上下文，调整只对这次演示发信有效。
        with (
            override_settings(
                EMAIL_BACKEND="django.core.mail.backends.console.EmailBackend"
            ),
            context.request_context(request),
        ):
            address.send_confirmation(request, signup=True)
