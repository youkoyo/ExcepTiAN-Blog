"""Share the CSRF-enforcing browser across account API tests."""

import pytest
from allauth.account.models import EmailAddress
from django.core.cache import cache
from django.test import Client

from accounts.models import User


# pytest 根据测试函数的参数名找到同名 fixture，并注入它返回的值。
@pytest.fixture
def browser() -> Client:
    # allauth stores rate limit counters outside PostgreSQL test transactions.
    cache.clear()
    return Client(enforce_csrf_checks=True)


@pytest.fixture
def account_password() -> str:
    """Supply the password used by verified accounts in browser tests."""
    return "Verified-test-reader-981!"


@pytest.fixture
def make_account(account_password):
    """Create a verified identity in a PostgreSQL test transaction."""

    # 返回一个工厂函数，测试可以按需创建多位用户，并传入不同的权限标记。
    def create(name: str, **flags):
        user = User.objects.create_user(
            f"{name}@blog.example.test", account_password, **flags
        )
        EmailAddress.objects.create(
            user=user, email=user.email, primary=True, verified=True
        )
        return user

    return create
