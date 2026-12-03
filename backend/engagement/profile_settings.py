"""Validate public-facing profile changes within the session owner's scope."""

from urllib.parse import urlsplit

from rest_framework import serializers

from content.models import Content, ImageAsset
from content.search import public_content

from .models import Profile
from .social_links import SocialLinksField


class ProfileFields(serializers.ModelSerializer):
    public_id = serializers.UUIDField(source="user.public_id", read_only=True)
    can_preview = serializers.SerializerMethodField()
    social_links = SocialLinksField(required=False)
    avatar_id = serializers.UUIDField(required=False, allow_null=True)
    pinned_article_id = serializers.IntegerField(
        min_value=1, required=False, allow_null=True
    )
    pinned_project_id = serializers.IntegerField(
        min_value=1, required=False, allow_null=True
    )

    class Meta:
        model = Profile
        fields = [
            "public_id",
            "can_preview",
            "display_name",
            "bio",
            "show_bio",
            "github_url",
            "website_url",
            "social_links",
            "avatar_id",
            "pinned_article_id",
            "pinned_project_id",
        ]

    def get_can_preview(self, profile: Profile) -> bool:
        return public_content().filter(owner_id=profile.user_id).exists()

    def validate_github_url(self, value: str) -> str:
        url = urlsplit(value)
        if value and (url.scheme != "https" or url.netloc.lower() != "github.com"):
            raise serializers.ValidationError("请输入 https://github.com/ 下的链接。")
        return value

    def validate_website_url(self, value: str) -> str:
        url = urlsplit(value)
        if value and (url.scheme not in {"https", "http"} or url.username is not None):
            raise serializers.ValidationError(
                "请输入不含登录凭据的 HTTP 或 HTTPS 链接。"
            )
        return value

    def validate(self, attrs: dict) -> dict:
        # 只校验新选中的资源。已有置顶下架时，仍可保存昵称等无关设置。
        owner_id = self.instance.user_id
        avatar_id = attrs.get("avatar_id")
        if (
            avatar_id
            and not ImageAsset.objects.filter(pk=avatar_id, owner_id=owner_id).exists()
        ):
            raise serializers.ValidationError({"avatar_id": "请选择自己的图片。"})
        for kind in Content.Kind:
            field = f"pinned_{kind}_id"
            item_id = attrs.get(field)
            if (
                item_id
                and item_id != getattr(self.instance, field)
                and not public_content()
                .filter(pk=item_id, kind=kind, owner_id=owner_id)
                .exists()
            ):
                raise serializers.ValidationError(
                    {field: "只能置顶自己已发布的对应类型作品。"}
                )
        return attrs
