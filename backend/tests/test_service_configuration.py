"""Exercise private admin configuration and actual runtime reads using fake upstreams."""

from unittest.mock import patch

import pytest
from cryptography.fernet import Fernet
from django.core import mail
from django.core.mail.backends.locmem import EmailBackend
from openai import OpenAIError

from integrations.models import ServiceConfiguration
from integrations.runtime import active_mail, model_provider

MAIL = "/admin/integrations/mail/"
MODEL = "/admin/integrations/model/"
SIGNUP = "/_allauth/browser/v1/auth/signup"
pytestmark = pytest.mark.django_db


@pytest.fixture
def owner(browser, make_account, settings):
    settings.BLOG_INTEGRATION_KEY = Fernet.generate_key().decode()
    user = make_account("config-owner", is_staff=True, is_superuser=True)
    browser.force_login(user)
    return user


def post(browser, url, **values):
    token = browser.cookies["csrftoken"].value
    return browser.post(url, values, headers={"X-CSRFToken": token})


def test_mail_draft_is_private_and_signup_uses_activated_smtp(browser, owner, settings):
    settings.ACCOUNT_SIGNUP_ENABLED = False
    settings.BLOG_FRONTEND_ORIGIN = "https://blog.example.test"
    assert browser.get(MAIL).status_code == 200
    password = "sample-authorized-mail-password"
    values = {
        "host": "smtp.qq.com",
        "user": "sender@example.test",
        "sender": "sender@example.test",
        "password": password,
        "security": "ssl",
    }
    assert post(browser, MAIL, action="save", version=0, **values).status_code == 302
    row = ServiceConfiguration.objects.get(pk="mail")
    assert password not in row.draft
    assert password.encode() not in browser.get(MAIL).content
    assert active_mail() is None
    assert post(browser, MAIL, action="activate", version=1).status_code == 302
    assert active_mail() is None
    with patch(
        "integrations.runtime.MailConfiguration.connection", return_value=EmailBackend()
    ):
        assert post(browser, MAIL, action="test", version=1).status_code == 302
        assert mail.outbox[-1].to == [owner.email]
        assert post(browser, MAIL, action="activate", version=1).status_code == 302
        assert active_mail().sender == values["sender"]

        browser.logout()
        browser.get("/_allauth/browser/v1/auth/session")
        response = browser.post(
            SIGNUP,
            {"email": "new-mail-reader@example.test", "password": "Reader-Testing-482"},
            content_type="application/json",
            headers={"X-CSRFToken": browser.cookies["csrftoken"].value},
        )
        assert response.status_code == 401  # allauth awaits email verification.
        assert mail.outbox[-1].to == ["new-mail-reader@example.test"]
        assert mail.outbox[-1].from_email == values["sender"]


def test_model_activates_tested_versions_only_and_preserves_live_key(browser, owner):
    assert browser.get(MODEL).status_code == 200
    key = "synthetic-model-key"
    original = model_provider()
    assert (
        post(
            browser,
            MODEL,
            action="save",
            version=0,
            mode="deepseek",
            model="deepseek-flash",
            api_key=key,
        ).status_code
        == 302
    )
    assert model_provider() == original
    with patch("integrations.services.OpenAI") as fake:
        assert post(browser, MODEL, action="test", version=1).status_code == 302
    fake.assert_called_once()
    assert fake.call_args.kwargs["api_key"] == key
    assert post(browser, MODEL, action="activate", version=1).status_code == 302
    assert model_provider().api_key == key
    assert key.encode() not in browser.get(MODEL).content
    assert (
        post(
            browser,
            MODEL,
            action="save",
            version=1,
            mode="deepseek",
            model="deepseek-v4-pro",
            api_key="synthetic-invalid-key",
        ).status_code
        == 302
    )
    # 生产端测试有冷却期，这里清除时间以模拟稍后重试。
    ServiceConfiguration.objects.filter(pk="model").update(last_test_started=None)
    with patch(
        "integrations.services.OpenAI", side_effect=OpenAIError("private error")
    ):
        assert post(browser, MODEL, action="test", version=2).status_code == 302
    assert b"private error" not in browser.get(MODEL).content
    assert post(browser, MODEL, action="activate", version=2).status_code == 302
    assert model_provider().api_key == key


def test_configuration_pages_reject_staff_and_csrf_failures(
    browser, owner, make_account
):
    for url in (MAIL, MODEL):
        assert browser.post(url, {"action": "save"}).status_code == 403
    browser.force_login(make_account("config-staff", is_staff=True))
    for url in (MAIL, MODEL):
        assert browser.get(url).status_code == 403
    assert not ServiceConfiguration.objects.exists()
