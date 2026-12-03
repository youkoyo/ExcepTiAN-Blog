"""Exercise development email links against allauth and the real database."""

import re
from datetime import timedelta
from urllib.parse import parse_qs, urlsplit

import pytest
from allauth.account.models import EmailAddress
from django.conf import settings
from django.core.management import call_command
from django.core.management.base import CommandError
from django.core.signing import TimestampSigner, b62_encode
from django.test import Client, override_settings
from django.utils import timezone

from accounts.management.demo import DEMO_PASSWORD

AUTH = "/_allauth/browser/v1/auth"
VERIFY = f"{AUTH}/email/verify"
pytestmark = pytest.mark.django_db


def read_demo_email(output: str) -> tuple[EmailAddress, str]:
    # 从命令打印的演示邮件提取真正签发的链接和收件人，而不是在测试里自造凭据。
    link = re.search(r"http://localhost:2323/auth/verify-email#[^\s]+", output)
    recipient = re.search(r"^To: (verify-[a-f0-9]+@blog\.example\.test)$", output, re.M)
    assert link and recipient
    url = urlsplit(link[0])
    assert not url.query
    key = parse_qs(url.fragment)["key"][0]
    return EmailAddress.objects.get(email=recipient[1]), key


@override_settings(DEBUG=True)
def test_real_email_link_is_read_only_then_consumed(
    browser: Client, capsys: pytest.CaptureFixture[str]
) -> None:
    # capsys 捕获终端输出，便于取到管理命令打印的邮件内容。
    call_command("issue_demo_verification")
    address, key = read_demo_email(capsys.readouterr().out)
    assert not address.verified

    check = browser.get(VERIFY, headers={"X-Email-Verification-Key": key})
    assert check.status_code == 200
    assert check.json()["data"]["email"] == address.email
    assert "no-store" in check.headers["Cache-Control"]
    address.refresh_from_db()
    assert not address.verified

    payload = {"key": key}
    headers = {"X-CSRFToken": check.cookies["csrftoken"].value}
    assert (
        browser.post(VERIFY, payload, content_type="application/json").status_code
        == 403
    )
    verified = browser.post(
        VERIFY, payload, content_type="application/json", headers=headers
    )
    assert verified.status_code == 401  # Successful confirmation does not sign in.
    assert verified.json()["meta"]["is_authenticated"] is False
    address.refresh_from_db()
    assert address.verified

    repeated = browser.post(
        VERIFY, payload, content_type="application/json", headers=headers
    )
    assert repeated.status_code == 400
    assert repeated.json()["errors"][0]["code"] == "invalid_or_expired_key"
    assert (
        browser.get(VERIFY, headers={"X-Email-Verification-Key": key}).status_code
        == 400
    )

    login = browser.post(
        f"{AUTH}/login",
        {"email": address.email, "password": DEMO_PASSWORD},
        content_type="application/json",
        headers=headers,
    )
    assert login.status_code == 200


@override_settings(DEBUG=True)
def test_expired_and_invalid_keys_do_not_verify_the_address(
    browser: Client, capsys: pytest.CaptureFixture[str], monkeypatch: pytest.MonkeyPatch
) -> None:
    days = getattr(settings, "ACCOUNT_EMAIL_CONFIRMATION_EXPIRE_DAYS", 3)
    expired_at = timezone.now() - timedelta(days=days + 1)
    with monkeypatch.context() as clock:
        # Only the signed timestamp moves backwards. The endpoint still uses real time.
        clock.setattr(
            TimestampSigner,
            "timestamp",
            lambda signer: b62_encode(int(expired_at.timestamp())),
        )
        call_command("issue_demo_verification")
    address, expired_key = read_demo_email(capsys.readouterr().out)

    for key in (expired_key, "invalid-verification-key"):
        rejected = browser.get(VERIFY, headers={"X-Email-Verification-Key": key})
        assert rejected.status_code == 400
        assert rejected.json()["errors"][0]["code"] == "invalid_or_expired_key"
        rejected = browser.post(
            VERIFY,
            {"key": key},
            content_type="application/json",
            headers={"X-CSRFToken": rejected.cookies["csrftoken"].value},
        )
        assert rejected.status_code == 400

    address.refresh_from_db()
    assert not address.verified


@override_settings(DEBUG=False)
def test_email_preview_command_is_unavailable_outside_debug() -> None:
    with pytest.raises(CommandError, match="requires debug mode"):
        call_command("issue_demo_verification")
    assert not EmailAddress.objects.filter(email__startswith="verify-").exists()
