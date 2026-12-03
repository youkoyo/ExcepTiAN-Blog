"""Store user-owned profile data and independent bookmark and reading states."""

from django.conf import settings
from django.db import models

from content.models import Content, Tag


class Profile(models.Model):
    # 一对一关系保证每个账号最多一份资料，并允许用 user.profile 反向访问。
    user = models.OneToOneField(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="profile"
    )
    display_name = models.CharField(max_length=60, blank=True)
    bio = models.CharField(max_length=300, blank=True)
    # 已有简介保留在私有设置里，发布简介需要账号本人主动开启。
    show_bio = models.BooleanField(default=False)
    github_url = models.URLField(blank=True)
    website_url = models.URLField(blank=True)
    # 新平台共用一个字段，扩展白名单时无需给账号表增加列。
    social_links = models.JSONField(default=dict, blank=True)
    avatar = models.ForeignKey(
        "content.ImageAsset", null=True, blank=True, on_delete=models.SET_NULL
    )
    pinned_article = models.ForeignKey(
        Content, null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )
    pinned_project = models.ForeignKey(
        Content, null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )
    # 用户主动开启后，搜索和发布才会累计兴趣分。
    personalized = models.BooleanField(default=False)


class LibraryItem(models.Model):
    class Reading(models.TextChoices):
        NONE = "", "不在清单"
        LATER = "later", "待读"
        FINISHED = "finished", "已读"

    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    content = models.ForeignKey(Content, on_delete=models.CASCADE)
    # 收藏开关和阅读状态可以独立改变，同一份记录支持两个清单页。
    bookmarked = models.BooleanField(default=False)
    reading = models.CharField(max_length=10, choices=Reading, blank=True, default="")
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        # 数据库层的唯一约束兜住并发请求，防止同一用户与内容出现重复清单项。
        constraints = [
            models.UniqueConstraint(
                fields=["user", "content"], name="one_library_item_per_user_content"
            )
        ]
        indexes = [models.Index(fields=["user", "-updated_at"])]


class UserInterest(models.Model):
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    tag = models.ForeignKey(Tag, on_delete=models.CASCADE)
    # score 记录累计权重。daily_score 用于限制单日重复操作带来的权重变化。
    score = models.FloatField(default=0)
    daily_score = models.PositiveSmallIntegerField(default=0)
    updated_at = models.DateTimeField()

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["user", "tag"], name="one_interest_per_user_tag"
            )
        ]


class BrowserPresence(models.Model):
    """A short-lived browser heartbeat, independent of its IP address."""

    browser_id = models.UUIDField(primary_key=True, editable=False)
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, on_delete=models.CASCADE
    )
    last_seen = models.DateTimeField(db_index=True)
