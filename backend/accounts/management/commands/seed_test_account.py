"""Create a synthetic, verified login for repeatable local demonstrations."""

from allauth.account.models import EmailAddress
from django.contrib.auth.hashers import make_password
from django.core.management.base import BaseCommand
from django.db import transaction

from accounts.management.demo import DEMO_PASSWORD, require_local_demo_database
from accounts.models import User

TEST_EMAIL = "demo@blog.example.test"


class Command(BaseCommand):
    help = "Create the verified local demo account documented in README.md."
    requires_migrations_checks = True

    @transaction.atomic
    def handle(self, **options: object) -> None:
        """Seed one ordinary account and its verified address as a single operation."""
        require_local_demo_database()

        # Retain any existing account data on repeat runs, including its password and roles.
        user, created = User.objects.get_or_create(
            email=TEST_EMAIL,
            defaults={"password": make_password(DEMO_PASSWORD)},
        )
        if created:
            # User 存储账号与密码，allauth 的 EmailAddress 单独保存邮箱验证状态。
            EmailAddress.objects.create(
                user=user, email=TEST_EMAIL, primary=True, verified=True
            )
        self.stdout.write(
            f"{TEST_EMAIL}: {'created and verified' if created else 'already exists'}"
        )
