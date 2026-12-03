"""Exercise signup and recovery through allauth's public browser endpoints."""

import re
from urllib.parse import parse_qs, urlsplit

import pytest
from allauth.account.models import EmailAddress
from django.contrib.auth.tokens import PasswordResetTokenGenerator
from django.test import Client

from accounts.models import User

AUTH = "/_allauth/browser/v1/auth"
PASSWORD = "My-Local-Reader-1973!"
NEW_PASSWORD = "A-Replacement-Secret-896!"
pytestmark = pytest.mark.django_db


def post(browser: Client, endpoint: str, data: dict):
    # 测试请求也要把 Session 读取时拿到的 CSRF Cookie 值传回请求头。
    return browser.post(
        AUTH + endpoint,
        data,
        content_type="application/json",
        headers={"X-CSRFToken": browser.cookies["csrftoken"].value},
    )


def mail_key(body: str, path: str) -> str:
    # urlsplit 留出 URL 的片段，parse_qs 再把 key=... 解析成键和值。
    link = re.search(r"https?://[^\s]+" + re.escape(path) + r"#[^\s]+", body)
    assert link, f"No {path} link in email"
    return parse_qs(urlsplit(link[0]).fragment)["key"][0]


def test_signup_requires_verification_and_duplicate_does_not_create_account(
    browser, mailoutbox
):
    email = "signup@blog.example.test"
    browser.get(AUTH + "/session")
    signup = post(browser, "/signup", {"email": email, "password": PASSWORD})
    assert signup.status_code == 401
    assert (
        post(browser, "/signup", {"email": email, "password": PASSWORD}).status_code
        == 401
    )
    assert User.objects.filter(email=email).count() == 1
    assert not EmailAddress.objects.get(email=email).verified
    key = mail_key(mailoutbox[0].body, "/auth/verify-email")
    assert (
        post(browser, "/login", {"email": email, "password": PASSWORD}).status_code
        == 401
    )
    assert post(browser, "/email/verify", {"key": key}).status_code == 401
    assert (
        post(browser, "/login", {"email": email, "password": PASSWORD}).status_code
        == 200
    )


def test_weak_password_is_a_field_error(browser):
    browser.get(AUTH + "/session")
    response = post(
        browser, "/signup", {"email": "weak@blog.example.test", "password": "1"}
    )
    assert response.status_code == 400
    assert not User.objects.filter(email="weak@blog.example.test").exists()


def test_password_reset_is_one_time_and_forgot_response_does_not_expose_users(
    browser, mailoutbox
):
    user = User.objects.create_user("reset@blog.example.test", PASSWORD)
    EmailAddress.objects.create(
        user=user, email=user.email, verified=True, primary=True
    )
    browser.get(AUTH + "/session")
    known = post(browser, "/password/request", {"email": user.email})
    unknown = post(browser, "/password/request", {"email": "unknown@blog.example.test"})
    assert known.status_code == unknown.status_code == 200
    assert known.json() == unknown.json()
    key = mail_key(mailoutbox[0].body, "/auth/password/reset")
    assert (
        browser.get(
            AUTH + "/password/reset", headers={"X-Password-Reset-Key": key}
        ).status_code
        == 200
    )
    changed = post(browser, "/password/reset", {"key": key, "password": NEW_PASSWORD})
    assert changed.status_code == 401
    assert (
        post(browser, "/password/reset", {"key": key, "password": PASSWORD}).status_code
        == 400
    )
    assert (
        post(browser, "/login", {"email": user.email, "password": PASSWORD}).status_code
        == 400
    )
    assert (
        post(
            browser, "/login", {"email": user.email, "password": NEW_PASSWORD}
        ).status_code
        == 200
    )


def test_expired_password_reset_is_rejected(browser, mailoutbox, monkeypatch):
    user = User.objects.create_user("expired@blog.example.test", PASSWORD)
    browser.get(AUTH + "/session")
    with monkeypatch.context() as clock:
        original = PasswordResetTokenGenerator._num_seconds
        clock.setattr(
            PasswordResetTokenGenerator,
            "_num_seconds",
            lambda self, date: original(self, date) - 86400 * 10,
        )
        assert (
            post(browser, "/password/request", {"email": user.email}).status_code == 200
        )
    key = mail_key(mailoutbox[0].body, "/auth/password/reset")
    assert (
        browser.get(
            AUTH + "/password/reset", headers={"X-Password-Reset-Key": key}
        ).status_code
        == 400
    )
