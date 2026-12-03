"""Exercise the real browser API on PostgreSQL with Django's CSRF checks enabled."""

from io import StringIO

import pytest
from allauth.account.models import EmailAddress
from django.contrib.sessions.models import Session
from django.core.management import call_command
from django.core.management.base import CommandError
from django.test import Client, override_settings

from accounts.management.commands.seed_test_account import TEST_EMAIL
from accounts.management.demo import DEMO_PASSWORD
from accounts.models import User

AUTH = "/_allauth/browser/v1/auth"
LOGIN = f"{AUTH}/login"
SESSION = f"{AUTH}/session"
PASSWORD = "Test-only-Password16!"
pytestmark = pytest.mark.django_db


@pytest.fixture
def verified_user() -> User:
    # fixture 按测试创建临时登录账号。EmailAddress 记录独立于密码，因此也要准备。
    user = User.objects.create_user("Reader@blog.example.test", PASSWORD)
    EmailAddress.objects.create(
        user=user, email=user.email, verified=True, primary=True
    )
    return user


def test_authenticated_session_rotates_csrf_and_logout_flushes_session(
    browser: Client, verified_user: User
) -> None:
    anonymous = browser.get(SESSION)
    assert anonymous.status_code == 401
    assert anonymous.json()["meta"]["is_authenticated"] is False
    assert "can_access_admin" not in anonymous.json()["meta"]
    csrf = anonymous.cookies["csrftoken"].value

    login = browser.post(
        LOGIN,
        {"email": verified_user.email.upper(), "password": PASSWORD},
        content_type="application/json",
        headers={"X-CSRFToken": csrf},
    )
    assert login.status_code == 200
    assert login.cookies["sessionid"]["httponly"]
    assert login.cookies["sessionid"]["samesite"] == "Lax"
    assert login.cookies["csrftoken"].value != csrf
    session_key = login.cookies["sessionid"].value

    session = browser.get(SESSION)
    assert session.status_code == 200
    assert "no-store" in session.headers["Cache-Control"]
    assert session.json()["data"]["user"]["email"] == verified_user.email
    assert session.json()["meta"]["can_access_admin"] is False

    logout = browser.delete(
        SESSION, headers={"X-CSRFToken": browser.cookies["csrftoken"].value}
    )
    assert logout.status_code == 401
    assert logout.cookies["sessionid"].value == ""
    assert browser.get(SESSION).status_code == 401
    assert not Session.objects.filter(session_key=session_key).exists()


def test_browser_session_follows_current_admin_permission(
    browser: Client, make_account, account_password: str
) -> None:
    editor = make_account("menu-editor", is_staff=True)
    browser.get(SESSION)
    login = browser.post(
        LOGIN,
        {"email": editor.email, "password": account_password},
        content_type="application/json",
        headers={"X-CSRFToken": browser.cookies["csrftoken"].value},
    )
    assert login.status_code == 200
    assert login.json()["meta"]["can_access_admin"] is True
    assert browser.get(SESSION).json()["meta"]["can_access_admin"] is True
    assert browser.get("/admin/").status_code == 200

    # 权限撤销后，同一份会话还能访问博客，后台和菜单以当前权限为准。
    editor.is_staff = False
    editor.save(update_fields=["is_staff"])
    assert browser.get(SESSION).json()["meta"]["can_access_admin"] is False
    assert browser.get("/admin/").status_code == 302


def test_missing_csrf_token_rejects_login_and_logout(browser: Client) -> None:
    # Cookie 会随客户端保存，但仅有 Cookie 的写请求仍需要显式的 CSRF 请求头。
    browser.get(SESSION)
    assert browser.post(LOGIN, {}, content_type="application/json").status_code == 403
    assert browser.delete(SESSION).status_code == 403


def test_bad_password_and_unknown_email_have_the_same_response(
    browser: Client, verified_user: User
) -> None:
    browser.get(SESSION)
    attempts = [
        browser.post(
            LOGIN,
            {"email": email, "password": "Incorrect-password-12!"},
            content_type="application/json",
            headers={"X-CSRFToken": browser.cookies["csrftoken"].value},
        )
        for email in (verified_user.email, "unknown@blog.example.test")
    ]

    assert all(response.status_code == 400 for response in attempts)
    assert attempts[0].json() == attempts[1].json()
    assert browser.get(SESSION).status_code == 401


def test_unverified_email_has_no_authenticated_session(browser: Client) -> None:
    user = User.objects.create_user("unverified@blog.example.test", PASSWORD)
    EmailAddress.objects.create(user=user, email=user.email, primary=True)
    browser.get(SESSION)
    login = browser.post(
        LOGIN,
        {"email": user.email, "password": PASSWORD},
        content_type="application/json",
        headers={"X-CSRFToken": browser.cookies["csrftoken"].value},
    )
    assert login.status_code == 401
    assert login.json()["meta"]["is_authenticated"] is False
    assert {"id": "verify_email", "is_pending": True} in login.json()["data"]["flows"]
    assert browser.get(SESSION).status_code == 401


def test_demo_account_is_verified_ordinary_and_seed_is_repeatable() -> None:
    with override_settings(DEBUG=True):
        call_command("seed_test_account", stdout=StringIO())
        user = User.objects.get(email=TEST_EMAIL)
        password_hash = user.password
        assert user.check_password(DEMO_PASSWORD)
        assert not user.is_staff and not user.is_superuser
        assert EmailAddress.objects.get(user=user).verified

        call_command("seed_test_account", stdout=StringIO())
        user.refresh_from_db()
        assert user.password == password_hash
        assert EmailAddress.objects.filter(user=user).count() == 1


@override_settings(DEBUG=False)
def test_demo_seed_is_unavailable_outside_debug() -> None:
    with pytest.raises(CommandError, match="requires debug mode"):
        call_command("seed_test_account", stdout=StringIO())
    assert not User.objects.filter(email=TEST_EMAIL).exists()
