"""Route allauth registration, verification and recovery through the active mail setup."""

from functools import cached_property

from allauth.account.adapter import DefaultAccountAdapter
from django.core.mail import EmailMessage
from django.http import HttpRequest

from integrations.runtime import MailConfiguration, active_mail


class RuntimeAccountAdapter(DefaultAccountAdapter):
    @cached_property
    def mail(self) -> MailConfiguration | None:
        # 注册校验与同次发信看到同一份配置。配置变更从下一次请求生效。
        return active_mail()

    def is_open_for_signup(self, request: HttpRequest) -> bool:
        return self.mail is not None or super().is_open_for_signup(request)

    def render_mail(
        self,
        template_prefix: str,
        email: str | list[str],
        context: dict,
        headers: dict[str, str] | None = None,
    ) -> EmailMessage:
        message = super().render_mail(template_prefix, email, context, headers)
        if self.mail:
            message.from_email = self.mail.sender
            message.connection = self.mail.connection()
        return message
