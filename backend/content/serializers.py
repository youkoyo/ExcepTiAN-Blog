"""Public revision, author revision and write contracts."""

from urllib.parse import urlsplit
from uuid import UUID

from drf_spectacular.utils import extend_schema_field
from rest_framework import serializers

from accounts.models import User

from .image_paths import image_url
from .models import Comment, Content, Revision, Tag


def public_name(user) -> str:
    # getattr 的第三个参数是缺少属性时的默认值。用户没填昵称时，用 ID 生成公开名称。
    profile = getattr(user, "profile", None)
    return (profile.display_name if profile else "") or f"读者 {user.pk}"


def public_avatar_url(user: User) -> str:
    """仅公开有效账号本人持有的头像，与媒体读取权限保持一致。"""
    profile = getattr(user, "profile", None)
    if user.is_active and profile and profile.avatar_id:
        if profile.avatar.owner_id == user.pk:
            return image_url(profile.avatar_id)
    return ""


def check_web_url(value: str) -> str:
    if value and urlsplit(value).scheme not in {"http", "https"}:
        raise serializers.ValidationError("请输入 HTTP 或 HTTPS 链接。")
    return value


class TagSerializer(serializers.ModelSerializer):
    class Meta:
        # ModelSerializer 根据模型推导字段，fields 明确允许哪些字段出现在接口里。
        model = Tag
        fields = ["id", "name", "slug"]


class RevisionSummary(serializers.ModelSerializer):
    # many=True 让子序列化器处理标签列表，而非单一标签。
    tags = TagSerializer(many=True)
    cover_url = serializers.SerializerMethodField()

    def get_cover_url(self, revision: Revision) -> str:
        return image_url(revision.cover_image_id) if revision.cover_image_id else ""

    class Meta:
        model = Revision
        fields = ["title", "summary", "tags", "cover_url"]


class HeadingSerializer(serializers.Serializer):
    id = serializers.CharField()
    title = serializers.CharField()
    level = serializers.IntegerField()


class PreviewSerializer(serializers.Serializer):
    html = serializers.CharField()
    headings = HeadingSerializer(many=True)


class RevisionDetail(RevisionSummary):
    headings = HeadingSerializer(many=True)

    class Meta(RevisionSummary.Meta):
        fields = [
            *RevisionSummary.Meta.fields,
            "html",
            "headings",
            "demo_url",
            "source_url",
        ]


class AuthorRevision(RevisionDetail):
    cover_image_id = serializers.UUIDField(read_only=True, allow_null=True)

    class Meta(RevisionDetail.Meta):
        # * 展开父类字段列表，再添加作者可读取的 Markdown 原文。
        fields = [*RevisionDetail.Meta.fields, "markdown", "cover_image_id"]


class ContentCard(serializers.ModelSerializer):
    # JSON 字段叫 revision，实际从 Content.published 取数据。作者接口改读 draft。
    revision = RevisionSummary(source="published")
    # SerializerMethodField 自动调用同名的 get_author，适合生成只读的派生值。
    author = serializers.SerializerMethodField()

    def get_author(self, instance: Content) -> str:
        return public_name(instance.owner)

    class Meta:
        model = Content
        fields = [
            "id",
            "slug",
            "kind",
            "featured",
            "published_at",
            "revision",
            "author",
        ]


class PublicAuthorCard(ContentCard):
    """公开作品自带作者主页和头像地址，列表无需逐项请求资料。"""

    author_id = serializers.SerializerMethodField()
    author_avatar_url = serializers.SerializerMethodField()

    def get_author_id(self, instance: Content) -> UUID | None:
        return instance.owner.public_id if instance.owner.is_active else None

    def get_author_avatar_url(self, instance: Content) -> str:
        return public_avatar_url(instance.owner)

    class Meta(ContentCard.Meta):
        fields = [*ContentCard.Meta.fields, "author_id", "author_avatar_url"]


class PublicListCard(PublicAuthorCard):
    # 由列表页的批量查询提供，详情和阅读清单继续使用各自的契约。
    inline_image_url = serializers.CharField(
        read_only=True, default="", allow_blank=True
    )

    class Meta(PublicAuthorCard.Meta):
        fields = [*PublicAuthorCard.Meta.fields, "inline_image_url"]


class PublicDetail(PublicAuthorCard):
    revision = RevisionDetail(source="published")


class AuthorCard(serializers.ModelSerializer):
    revision = RevisionSummary(source="draft")
    public = serializers.SerializerMethodField()

    def get_public(self, instance: Content) -> bool:
        return instance.published_id is not None

    class Meta:
        model = Content
        fields = [
            "id",
            "slug",
            "kind",
            "status",
            "version",
            "updated_at",
            "public",
            "review_note",
            "revision",
        ]


class AuthorDetail(AuthorCard):
    revision = AuthorRevision(source="draft")


class DraftInput(serializers.Serializer):
    title = serializers.CharField(max_length=140)
    cover_image_id = serializers.UUIDField(required=False, allow_null=True)
    summary = serializers.CharField(max_length=300, allow_blank=True, required=False)
    # Markdown 的缩进和换行有含义。关闭自动去空白以保留用户输入的格式。
    markdown = serializers.CharField(
        max_length=24000, trim_whitespace=False, allow_blank=True, required=False
    )
    # 这里接收标签主键。校验通过后 validated_data 里已经是 Tag 对象。
    tags = serializers.PrimaryKeyRelatedField(
        queryset=Tag.objects.all(), many=True, required=False
    )
    demo_url = serializers.URLField(
        max_length=400, allow_blank=True, required=False, validators=[check_web_url]
    )
    source_url = serializers.URLField(
        max_length=400, allow_blank=True, required=False, validators=[check_web_url]
    )
    submit_for_review = serializers.BooleanField(
        default=False,
        write_only=True,
        help_text="提交发布。根据站点审核设置进入待审或直接公开。",
    )

    def validate_tags(self, tags: list[Tag]) -> list[Tag]:
        # DRF 先校验字段类型，再自动调用 validate_<字段名> 检查业务约束。
        if len(tags) > 8:
            raise serializers.ValidationError("最多选择 8 个标签。")
        return tags


class NewDraftInput(DraftInput):
    kind = serializers.ChoiceField(choices=Content.Kind.choices)


class EditDraftInput(DraftInput):
    version = serializers.IntegerField(min_value=1)


class VersionInput(serializers.Serializer):
    version = serializers.IntegerField(min_value=1)


class TransitionInput(VersionInput):
    action = serializers.ChoiceField(choices=["submit", "archive"])


class MarkdownInput(serializers.Serializer):
    markdown = serializers.CharField(
        max_length=24000, trim_whitespace=False, allow_blank=True
    )


def comment_excerpt(body: str) -> str:
    """Keep short quotes readable even for multiline comments."""
    text = " ".join(body.split())
    return text if len(text) <= 96 else f"{text[:95]}…"


class CommentReplyReference(serializers.Serializer):
    """Public identity and excerpt for a visible original comment."""

    id = serializers.IntegerField()
    author = serializers.CharField()
    excerpt = serializers.CharField()


class CommentOutput(serializers.ModelSerializer):
    author = serializers.SerializerMethodField()
    author_id = serializers.SerializerMethodField()
    author_avatar_url = serializers.SerializerMethodField()
    reply_to = serializers.SerializerMethodField()
    mine = serializers.SerializerMethodField()

    def get_author(self, instance: Comment) -> str:
        return public_name(instance.owner)

    def get_author_id(self, instance: Comment) -> UUID | None:
        if instance.status == Comment.State.APPROVED and instance.owner.is_active:
            return instance.owner.public_id
        return None

    def get_author_avatar_url(self, instance: Comment) -> str:
        return public_avatar_url(instance.owner)

    @extend_schema_field(CommentReplyReference(allow_null=True))
    def get_reply_to(self, instance: Comment) -> dict[str, int | str] | None:
        # 原评论隐藏或重新送审时，回复保持可见，但不泄露原评论的身份。
        target = instance.reply_to
        if (
            target is None
            or target.status != Comment.State.APPROVED
            or target.content_id != instance.content_id
        ):
            return None
        return {
            "id": target.pk,
            "author": public_name(target.owner),
            "excerpt": comment_excerpt(target.body),
        }

    def get_mine(self, instance: Comment) -> bool:
        # View 用 get_serializer 时会注入 request 上下文，序列化器据此标记评论是否可编辑。
        return self.context["request"].user.pk == instance.owner_id

    class Meta:
        model = Comment
        fields = [
            "id",
            "body",
            "status",
            "created_at",
            "author",
            "author_id",
            "author_avatar_url",
            "reply_to",
            "mine",
        ]


class CommentInput(serializers.Serializer):
    body = serializers.CharField(max_length=1000)


class CommentCreateInput(CommentInput):
    """Only creation can set a reply target. Editing preserves the relationship."""

    reply_to_id = serializers.IntegerField(
        min_value=1, max_value=2**53 - 1, required=False
    )
