"""Model immutable revisions separately from the public and working pointers."""

from uuid import uuid4

from django.conf import settings
from django.contrib.postgres.indexes import GinIndex
from django.contrib.postgres.search import SearchVectorField
from django.core.validators import MaxLengthValidator
from django.db import models


class SiteCopy(models.Model):
    """Store the localized homepage and About text as plain text."""

    class Locale(models.TextChoices):
        CHINESE = "zh", "简体中文"
        ENGLISH = "en", "English"
        JAPANESE = "ja", "日本語"

    locale = models.CharField("语言", max_length=2, choices=Locale, unique=True)
    welcome = models.CharField("首页欢迎语", max_length=500)
    quotes = models.TextField(
        "首页轮播短句",
        validators=[MaxLengthValidator(6000)],
        help_text="每行一句，按顺序每 10 秒轮播。最多 30 句，每句最多 160 字符。",
    )
    about_title = models.CharField("关于页小标题", max_length=80, blank=True)
    about = models.TextField(
        "关于页正文",
        validators=[MaxLengthValidator(6000)],
        help_text="支持换行和空行。联系人链接和站点统计由站点配置提供。",
    )

    class Meta:
        verbose_name = verbose_name_plural = "站点文案"
        ordering = ("id",)

    def __str__(self) -> str:
        return self.get_locale_display()


# 在 Django 中，Model 通常对应一张表，实例对应一行。字段同时描述数据库类型和约束。
class Tag(models.Model):
    # name 用于展示，slug 用于 URL 和接口筛选，避免依赖可能修改的展示名称。
    name = models.CharField("名称", max_length=60, unique=True)
    slug = models.SlugField("标识", max_length=60, unique=True)

    class Meta:
        # Meta 放模型级选项，下面的 ordering 是查询未另行排序时的默认顺序。
        ordering = ["name"]
        verbose_name = "标签"
        verbose_name_plural = "标签"

    def __str__(self) -> str:
        # 后台下拉框和 Django shell 会用这个方法把对象转换成可读文字。
        return self.name


class Content(models.Model):
    class Kind(models.TextChoices):
        # 每项用「写入数据库的值、界面标签」表示，接口使用前者。
        ARTICLE = "article", "文章"
        PROJECT = "project", "项目"

    class State(models.TextChoices):
        DRAFT = "draft", "草稿"
        PENDING = "pending", "待审核"
        PUBLISHED = "published", "已发布"
        ARCHIVED = "archived", "已下架"
        DELETED = "deleted", "已删除"

    # ForeignKey 用其他记录的主键建立关联。PROTECT 防止删掉仍有内容关联的账号。
    owner = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT)
    kind = models.CharField(max_length=12, choices=Kind)
    slug = models.SlugField(unique=True, max_length=90)
    status = models.CharField(
        max_length=12, choices=State, default=State.DRAFT, db_index=True
    )
    # version 校验操作时看到的状态是否过期，Revision 则保存某一份正文。
    version = models.PositiveIntegerField(default=1)
    featured = models.BooleanField(default=False)
    # 两个指针可以同时指向不同版本。作者编辑 draft 时，读者仍可看到 published。
    # 两者都指向 Revision，related_name="+" 让 Django 不创建这两个反向查询入口。
    draft = models.ForeignKey(
        "Revision", on_delete=models.PROTECT, related_name="+", null=True
    )
    published = models.ForeignKey(
        "Revision", on_delete=models.PROTECT, related_name="+", null=True
    )
    published_at = models.DateTimeField(null=True, db_index=True)
    updated_at = models.DateTimeField(auto_now=True)
    review_note = models.CharField(max_length=500, blank=True)

    class Meta:
        verbose_name = "内容审核"
        verbose_name_plural = "内容审核"
        # 联合索引对应工作台按作者和状态筛选、按更新时间倒序读取的查询。
        indexes = [models.Index(fields=["owner", "status", "-updated_at"])]
        permissions = [("moderate_content", "可审核发布内容")]

    def __str__(self) -> str:
        return self.draft.title if self.draft_id else self.slug


class ImageAsset(models.Model):
    """Store an author's processed upload outside the public static directory."""

    id = models.UUIDField(primary_key=True, default=uuid4, editable=False)
    owner = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT)
    file = models.FileField(upload_to="article-images")


class Revision(models.Model):
    # related_name 使 item.revisions 可以查到该内容对应的所有版本。
    content = models.ForeignKey(
        Content, on_delete=models.CASCADE, related_name="revisions"
    )
    title = models.CharField(max_length=140)
    summary = models.CharField(max_length=300, blank=True)
    # 保存编辑原文，也保存清洗后的 HTML 和目录。公开详情可直接读取渲染结果。
    markdown = models.TextField()
    html = models.TextField()
    # 把 list 函数传给 default，每条新记录都会得到自己的空列表。
    headings = models.JSONField(default=list)
    cover_image = models.ForeignKey(
        ImageAsset, on_delete=models.PROTECT, related_name="+", null=True, blank=True
    )
    # 正文与封面共用这组关联。访问图片时只查当前公开版或待审核版的引用。
    images = models.ManyToManyField(ImageAsset, blank=True, related_name="revisions")
    tags = models.ManyToManyField(Tag, blank=True, related_name="revisions")
    demo_url = models.URLField(max_length=400, blank=True)
    source_url = models.URLField(max_length=400, blank=True)
    search_vector = SearchVectorField(null=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        indexes = [GinIndex(fields=["search_vector"])]


class Comment(models.Model):
    class State(models.TextChoices):
        PENDING = "pending", "待审核"
        APPROVED = "approved", "已通过"
        HIDDEN = "hidden", "已隐藏"

    content = models.ForeignKey(
        Content, on_delete=models.CASCADE, related_name="comments"
    )
    owner = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT)
    reply_to = models.ForeignKey(
        "self",
        verbose_name="回复对象",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="replies",
    )
    # 服务根据站点设置选择公开或待审，默认保持待审。
    body = models.CharField(max_length=1000)
    # 收件人由原评论的作者确定，只记录已读时间，无需另存通知正文。
    reply_read_at = models.DateTimeField(null=True, blank=True, editable=False)
    status = models.CharField(max_length=12, choices=State, default=State.PENDING)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name = "评论审核"
        verbose_name_plural = "评论审核"
        indexes = [models.Index(fields=["content", "status", "-created_at"])]
        permissions = [("moderate_comment", "可审核评论")]

    def __str__(self) -> str:
        return f"{self.content.slug} · #{self.pk}"


class PublicationPolicy(models.Model):
    """Store the site's one publishing policy, independent of individual drafts."""

    id = models.PositiveSmallIntegerField(primary_key=True, default=1, editable=False)
    review_required = models.BooleanField(
        "发布前需要审核",
        default=True,
        help_text="关闭后，作者提交的文章和项目直接发布。已待审的稿件继续留在审核队列。",
    )
    comment_review_required = models.BooleanField(
        "评论公开前需要审核",
        default=True,
        help_text="关闭后，新评论和普通评论的编辑会立即公开。已有待审或已隐藏的评论不会自动公开。",
    )

    class Meta:
        verbose_name = "发布设置"
        verbose_name_plural = "发布设置"
        constraints = [
            models.CheckConstraint(
                condition=models.Q(id=1), name="one_publication_policy"
            )
        ]

    def __str__(self) -> str:
        return "站点发布设置"


class AuditRecord(models.Model):
    """Keep actor and object identifiers without copying drafts, email or credentials."""

    actor = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT)
    event = models.CharField(max_length=60, db_index=True)
    # 统一用字符串存目标 ID，可容纳内容的整数主键和确认动作的 UUID。
    target_id = models.CharField(max_length=64)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        verbose_name = "审计记录"
        verbose_name_plural = "审计记录"
        # 默认时间排序与后台日期筛选共用此索引，相同秒的记录按主键稳定排序。
        indexes = [models.Index(fields=["-created_at", "-id"], name="audit_recent_idx")]
