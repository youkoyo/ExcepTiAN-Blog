"""Decrypt active configuration on demand and support the existing ECS environment."""

from dataclasses import dataclass, field

from cryptography.fernet import Fernet, InvalidToken
from django.conf import settings
from django.core.mail.backends.smtp import EmailBackend
from pydantic import BaseModel, Field, ValidationError

from .models import ServiceConfiguration

SMTP_HOSTS = (
    ("smtp.qq.com", "QQ 邮箱"),
    ("smtp.163.com", "网易 163 邮箱"),
    ("smtp.126.com", "网易 126 邮箱"),
    ("smtpdm.aliyun.com", "阿里云邮件推送"),
)
DEEPSEEK_ENDPOINT = "https://api.deepseek.com"


class ConfigurationError(Exception):
    """A safe operator-facing error with details that contain no secrets."""


class MailConfiguration(BaseModel):
    host: str
    user: str
    password: str = Field(repr=False)
    sender: str
    security: str

    def connection(self) -> EmailBackend:
        use_ssl = self.security == "ssl"
        return EmailBackend(
            host=self.host,
            port=465 if use_ssl else 587,
            username=self.user,
            password=self.password,
            use_ssl=use_ssl,
            use_tls=not use_ssl,
            timeout=10,
        )


class ModelConfiguration(BaseModel):
    mode: str
    model: str
    api_key: str = Field(repr=False)


@dataclass(frozen=True)
class ModelProvider:
    mode: str
    model: str
    api_key: str = field(repr=False)


def cipher() -> Fernet:
    """Use a separate ECS-held key, independent of Django's session signing key."""
    try:
        return Fernet(settings.BLOG_INTEGRATION_KEY)
    except (ValueError, TypeError) as exc:
        raise ConfigurationError("请先配置有效的后台配置加密密钥。") from exc


def encrypt(value: MailConfiguration | ModelConfiguration) -> str:
    return cipher().encrypt(value.model_dump_json().encode()).decode("ascii")


def decrypt[T: (MailConfiguration, ModelConfiguration)](
    token: str, schema: type[T]
) -> T:
    try:
        data = cipher().decrypt(token.encode("ascii"))
        return schema.model_validate_json(data)
    except (InvalidToken, UnicodeError, ValidationError) as exc:
        raise ConfigurationError("无法读取已保存的配置，请检查加密密钥。") from exc


def _active(kind: str) -> str:
    # 旧安装尚未初始化密钥时直接走原有环境配置，常规请求无需查询配置表。
    if not settings.BLOG_INTEGRATION_KEY:
        return ""
    return (
        ServiceConfiguration.objects.filter(pk=kind)
        .values_list("active", flat=True)
        .first()
        or ""
    )


def active_mail() -> MailConfiguration | None:
    token = _active(ServiceConfiguration.Kind.MAIL)
    return decrypt(token, MailConfiguration) if token else None


def model_provider() -> ModelProvider:
    token = _active(ServiceConfiguration.Kind.MODEL)
    if token:
        config = decrypt(token, ModelConfiguration)
        return ModelProvider(
            config.mode,
            config.model,
            config.api_key if config.mode == "deepseek" else "",
        )
    return ModelProvider(
        settings.BLOG_ASSISTANT_MODE, settings.DEEPSEEK_MODEL, settings.DEEPSEEK_API_KEY
    )
