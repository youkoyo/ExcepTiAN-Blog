"""Verify production email and registration settings without sending real mail."""

import runpy
from pathlib import Path

import pytest
from django.core.exceptions import ImproperlyConfigured

SETTINGS_FILE = Path(__file__).resolve().parents[1] / "blog" / "settings.py"


@pytest.fixture
def mail_settings(monkeypatch):
    """Load settings with isolated mail variables, without changing Django's app state."""
    for name in ("HOST", "USER", "PASSWORD", "SECURITY", "PORT", "FROM"):
        monkeypatch.delenv(f"BLOG_SMTP_{name}", raising=False)
    monkeypatch.setenv("DJANGO_DEBUG", "0")
    return monkeypatch


def test_production_signup_requires_smtp_configuration(mail_settings):
    mail_settings.setenv("BLOG_SMTP_HOST", "smtp.example.test")
    assert not runpy.run_path(str(SETTINGS_FILE))["ACCOUNT_SIGNUP_ENABLED"]


@pytest.mark.parametrize(
    ("security", "port", "ssl", "tls"),
    [("ssl", 465, True, False), ("starttls", 587, False, True)],
)
def test_configured_smtp_enables_signup_and_uses_one_tls_mode(
    mail_settings, security, port, ssl, tls
):
    mail_settings.setenv("BLOG_SMTP_HOST", "smtp.example.test")
    mail_settings.setenv("BLOG_SMTP_USER", "sender@example.test")
    mail_settings.setenv("BLOG_SMTP_PASSWORD", "example-application-password")
    mail_settings.setenv("BLOG_SMTP_SECURITY", security)
    config = runpy.run_path(str(SETTINGS_FILE))
    assert config["ACCOUNT_SIGNUP_ENABLED"]
    assert config["ACCOUNT_EMAIL_VERIFICATION"] == "mandatory"
    assert config["DEFAULT_FROM_EMAIL"] == "sender@example.test"
    assert (config["EMAIL_PORT"], config["EMAIL_USE_SSL"], config["EMAIL_USE_TLS"]) == (
        port,
        ssl,
        tls,
    )


def test_invalid_security_and_local_demo_mail(mail_settings):
    mail_settings.setenv("BLOG_SMTP_SECURITY", "none")
    with pytest.raises(ImproperlyConfigured, match="BLOG_SMTP_SECURITY"):
        runpy.run_path(str(SETTINGS_FILE))

    mail_settings.setenv("DJANGO_DEBUG", "1")
    mail_settings.setenv("BLOG_DEV_MAIL_DIR", "")
    config = runpy.run_path(str(SETTINGS_FILE))
    assert config["ACCOUNT_SIGNUP_ENABLED"]
    assert config["EMAIL_BACKEND"].endswith("console.EmailBackend")
