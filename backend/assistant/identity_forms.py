"""Validate the administrator's public profile and bounded Markdown instructions."""

from pathlib import Path

from django import forms
from rest_framework.exceptions import APIException

from content.images import encode_image
from engagement.models import Profile
from engagement.profile_settings import ProfileFields
from engagement.social_links import SOCIAL_HOSTS, SocialLinksField

from .editorial_provider import search_groups
from .models import EditorialDesk

PERSONA_LIMIT = 4000
PROFILE_FIELDS = ("github_url", "website_url", "social_links")


def profile_url(label: str) -> forms.URLField:
    """Use the same input rules for each platform's editable link."""
    return forms.URLField(
        label=label, required=False, max_length=200, assume_scheme="https"
    )


class EditorialDeskForm(forms.ModelForm):
    """Keep all upload validation in the editor before persisting its changes."""

    avatar_upload = forms.FileField(
        label="替换头像",
        required=False,
        help_text="接受 JPEG、PNG 和 WebP 静态图片，最大 5 MB。",
        widget=forms.ClearableFileInput(
            attrs={"accept": "image/jpeg,image/png,image/webp"}
        ),
    )
    remove_avatar = forms.BooleanField(label="移除当前头像", required=False)
    github_url = profile_url("GitHub")
    website_url = profile_url("个人网站")
    bilibili = profile_url("B 站")
    x = profile_url("X")
    weibo = profile_url("微博")
    gitee = profile_url("Gitee")
    linkedin = profile_url("LinkedIn")
    juejin = profile_url("掘金")
    zhihu = profile_url("知乎")
    csdn = profile_url("CSDN")
    persona_upload = forms.FileField(
        label="导入人设 .md",
        required=False,
        help_text="使用 UTF-8 编码，最多 4000 字符。导入会替换上方人设。",
        widget=forms.ClearableFileInput(attrs={"accept": ".md"}),
    )

    class Meta:
        model = EditorialDesk
        fields = "__all__"
        widgets = {"persona": forms.Textarea(attrs={"rows": 8})}
        help_texts = {
            "search_query": "可直接填关键词。分栏目检索时，填写「栏目:关键词 | 栏目:关键词」，最多三个不同栏目。"
        }

    def __init__(self, *args, **kwargs) -> None:
        super().__init__(*args, **kwargs)
        self.profile = getattr(self.instance.author, "profile", None)
        if self.profile:
            for field in ("github_url", "website_url"):
                self.initial.setdefault(field, getattr(self.profile, field))
            self.initial.update(
                SocialLinksField().to_representation(self.profile.social_links)
            )

    def clean_avatar_upload(self) -> bytes | None:
        upload = self.cleaned_data["avatar_upload"]
        if not upload:
            return None
        try:
            return encode_image(upload)
        except APIException as exc:
            detail = exc.detail
            raise forms.ValidationError(
                str(detail.get("file") if isinstance(detail, dict) else detail)
            ) from exc

    def clean_search_query(self) -> str:
        query = self.cleaned_data["search_query"]
        if ("|" in query or "｜" in query) and len(search_groups(query)) == 1:
            # 保留已经保存的普通关键词，以便管理员编辑旧配置中的其他字段。
            if query != self.instance.search_query:
                raise forms.ValidationError(
                    "请填写二至三个不同的「栏目:关键词」，用 | 隔开。"
                )
        return query

    def clean_persona_upload(self) -> str | None:
        upload = self.cleaned_data["persona_upload"]
        if not upload:
            return None
        if (
            Path(upload.name).suffix.lower() != ".md"
            or upload.size > 4 * PERSONA_LIMIT + 3
        ):
            raise forms.ValidationError(
                "请选择不超过 4000 字符的 UTF-8 Markdown 文件。"
            )
        try:
            text = upload.read().decode("utf-8-sig").strip()
        except UnicodeDecodeError as exc:
            raise forms.ValidationError("文件必须使用 UTF-8 编码。") from exc
        if not text or len(text) > PERSONA_LIMIT or "\0" in text:
            raise forms.ValidationError("人设须包含 1 至 4000 个有效字符。")
        return text

    def clean(self) -> dict:
        values = super().clean()
        if values.get("avatar_upload") and values.get("remove_avatar"):
            self.add_error("remove_avatar", "请选择上传或移除头像其中一项。")
        if values.get("persona_upload") is not None:
            values["persona"] = values["persona_upload"]
        if self.errors:
            return values

        # 与普通用户资料共用网站链接和社交平台的校验规则。
        profile = self.profile or Profile(user_id=self.instance.author_id)
        serializer = ProfileFields(
            profile,
            data={
                "github_url": values["github_url"],
                "website_url": values["website_url"],
                "social_links": {
                    field: values[field]
                    for field in SOCIAL_HOSTS
                    if field in self.fields
                },
            },
            partial=True,
        )
        if serializer.is_valid():
            values.update(serializer.validated_data)
        else:
            for field, errors in serializer.errors.items():
                if isinstance(errors, dict):
                    for platform, details in errors.items():
                        self.add_error(
                            platform if platform in self.fields else None, details
                        )
                else:
                    self.add_error(field if field in self.fields else None, errors)
        return values
