"""Enforce draft, probe and activation boundaries for outbound credentials."""

from datetime import timedelta
from smtplib import SMTPException

from django.core.exceptions import PermissionDenied, ValidationError
from django.core.mail import EmailMessage
from django.core.validators import validate_email
from django.db import transaction
from django.utils import timezone
from openai import OpenAI, OpenAIError

from accounts.models import User
from accounts.services import is_site_owner
from content.audit import audit

from .forms import MailForm, ModelForm
from .models import ServiceConfiguration
from .runtime import (
    DEEPSEEK_ENDPOINT,
    ConfigurationError,
    MailConfiguration,
    ModelConfiguration,
    decrypt,
    encrypt,
)


def _lock(actor: User, kind: str, version: int) -> ServiceConfiguration:
    if not is_site_owner(actor):
        raise PermissionDenied
    record, _ = ServiceConfiguration.objects.select_for_update().get_or_create(pk=kind)
    if record.draft_version != version:
        raise ConfigurationError("草稿已更新，请刷新后再操作。")
    return record


def draft_configuration(
    record: ServiceConfiguration,
) -> MailConfiguration | ModelConfiguration | None:
    if not record.draft:
        return None
    if record.kind == ServiceConfiguration.Kind.MAIL:
        return decrypt(record.draft, MailConfiguration)
    return decrypt(record.draft, ModelConfiguration)


@transaction.atomic
def save_draft(
    actor: User, kind: str, version: int, form: MailForm | ModelForm
) -> None:
    record = _lock(actor, kind, version)
    previous = draft_configuration(record)
    if isinstance(form, MailForm):
        config = form.configuration(
            previous if isinstance(previous, MailConfiguration) else None
        )
    else:
        config = form.configuration(
            previous if isinstance(previous, ModelConfiguration) else None
        )
    record.draft = encrypt(config)
    record.draft_version += 1
    record.save(update_fields=["draft", "draft_version"])
    audit(actor, "integration.draft_saved", kind)


@transaction.atomic
def _claim_probe(
    actor: User, kind: str, version: int
) -> MailConfiguration | ModelConfiguration:
    record = _lock(actor, kind, version)
    config = draft_configuration(record)
    if config is None:
        raise ConfigurationError("请先保存配置草稿。")
    now = timezone.now()
    if record.last_test_started and now - record.last_test_started < timedelta(
        seconds=30
    ):
        raise ConfigurationError("测试间隔为 30 秒，请稍后再试。")
    record.last_test_started = now
    record.tested_version = 0
    record.save(update_fields=["last_test_started", "tested_version"])
    return config


def test_draft(actor: User, kind: str, version: int) -> None:
    config = _claim_probe(actor, kind, version)
    # 等待外部 SMTP 或 DeepSeek 时不锁数据库。测试完成后再核对草稿版本。
    try:
        if isinstance(config, MailConfiguration):
            validate_email(actor.email)
            connection = config.connection()
            sent = EmailMessage(
                subject="ExcepTiAN Blog 发信测试",
                body="这封邮件用于验证后台 SMTP 配置。",
                from_email=config.sender,
                to=[actor.email],
                connection=connection,
            ).send()
            if sent != 1:
                raise ConfigurationError("发信服务没有接受测试邮件。")
        elif config.mode == "deepseek":
            with OpenAI(
                api_key=config.api_key,
                base_url=DEEPSEEK_ENDPOINT,
                timeout=10,
                max_retries=0,
            ) as client:
                client.chat.completions.create(
                    model=config.model,
                    messages=[{"role": "user", "content": "Reply with OK."}],
                    max_tokens=2,
                    extra_body={"thinking": {"type": "disabled"}},
                )
    except (
        SMTPException,
        OSError,
        OpenAIError,
        ValidationError,
        ConfigurationError,
    ) as exc:
        audit(actor, "integration.probe_failed", kind)
        raise ConfigurationError(
            "服务测试失败，请检查账号、授权码或 API Key，以及服务器网络。"
        ) from exc

    with transaction.atomic():
        record = _lock(actor, kind, version)
        record.tested_version = version
        record.save(update_fields=["tested_version"])
        audit(actor, "integration.probe_passed", kind)


@transaction.atomic
def activate(actor: User, kind: str, version: int) -> None:
    record = _lock(actor, kind, version)
    if not record.draft or record.tested_version != version:
        raise ConfigurationError("请先测试当前草稿。")
    if record.active_version != version:
        record.active = record.draft
        record.active_version = version
        record.save(update_fields=["active", "active_version"])
        audit(actor, "integration.activated", kind)
