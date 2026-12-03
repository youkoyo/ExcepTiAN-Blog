"""Validate the settings owner can edit without reflecting stored credentials."""

from django import forms
from unfold.widgets import (
    UnfoldAdminPasswordWidget,
    UnfoldAdminSelectWidget,
    UnfoldAdminTextInputWidget,
)

from .runtime import (
    SMTP_HOSTS,
    ConfigurationError,
    MailConfiguration,
    ModelConfiguration,
)


class MailForm(forms.Form):
    host = forms.ChoiceField(
        label="发信服务商", choices=SMTP_HOSTS, widget=UnfoldAdminSelectWidget
    )
    user = forms.CharField(
        label="SMTP 登录账号", max_length=254, widget=UnfoldAdminTextInputWidget
    )
    sender = forms.EmailField(
        label="发件邮箱", max_length=254, widget=UnfoldAdminTextInputWidget
    )
    security = forms.ChoiceField(
        label="加密方式",
        choices=[("ssl", "SSL / 465"), ("starttls", "STARTTLS / 587")],
        widget=UnfoldAdminSelectWidget,
    )
    password = forms.CharField(
        label="SMTP 授权码",
        max_length=512,
        required=False,
        widget=UnfoldAdminPasswordWidget(attrs={"autocomplete": "new-password"}),
        help_text="更换服务商或登录账号时请重新填写。其他修改可留空以沿用草稿授权码。",
    )

    def configuration(self, previous: MailConfiguration | None) -> MailConfiguration:
        values = self.cleaned_data.copy()
        if not values["password"]:
            if not previous or (previous.host, previous.user) != (
                values["host"],
                values["user"],
            ):
                raise ConfigurationError("请填写该 SMTP 账号的授权码。")
            values["password"] = previous.password
        return MailConfiguration(**values)


class ModelForm(forms.Form):
    mode = forms.ChoiceField(
        label="运行模式",
        choices=[("off", "关闭"), ("demo", "演示"), ("deepseek", "DeepSeek")],
        widget=UnfoldAdminSelectWidget,
    )
    model = forms.ChoiceField(
        label="对话模型",
        choices=[
            ("deepseek-flash", "DeepSeek Flash"),
            ("deepseek-v4-pro", "DeepSeek V4 Pro"),
        ],
        widget=UnfoldAdminSelectWidget,
    )
    api_key = forms.CharField(
        label="DeepSeek API Key",
        max_length=512,
        required=False,
        widget=UnfoldAdminPasswordWidget(attrs={"autocomplete": "new-password"}),
        help_text="留空可沿用草稿中的密钥。关闭和演示模式无需密钥。",
    )

    def configuration(self, previous: ModelConfiguration | None) -> ModelConfiguration:
        values = self.cleaned_data.copy()
        values["api_key"] = values["api_key"] or (previous.api_key if previous else "")
        if values["mode"] == "deepseek" and not values["api_key"]:
            raise ConfigurationError("请填写 DeepSeek API Key。")
        return ModelConfiguration(**values)
