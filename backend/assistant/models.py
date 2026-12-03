"""Persist action idempotency separately from daily chat usage and leases."""

from datetime import time
from uuid import uuid4

from django.conf import settings
from django.core.validators import MaxValueValidator, MinValueValidator
from django.db import models
from django.db.models import F, Q

from content.models import Content


class LeaseGate(models.Model):
    """Use one PostgreSQL row to coordinate availability and reservations."""

    enabled = models.BooleanField(default=True)
    version = models.PositiveIntegerField(default=1)


class ChatUsage(models.Model):
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    # 新建时用预留量占额度。流结束后，只有拿到完整的上游用量才写回实际值。
    charged_tokens = models.PositiveIntegerField()
    day = models.DateField("用量日期")
    # NULL 表示并发名额已释放。异常退出留下的名额也会到期，后续请求可继续进入。
    lease_expires_at = models.DateTimeField(null=True, db_index=True)
    # 旧记录和用量不完整的记录保留 NULL，避免把未知金额计成零元。
    estimated_cost_min_cny = models.DecimalField(
        max_digits=16, decimal_places=8, null=True
    )
    estimated_cost_max_cny = models.DecimalField(
        max_digits=16, decimal_places=8, null=True
    )
    # 独立保存抓取费。即使对话中断，已经成功读取的网页仍产生费用。
    external_fetch_cost_cny = models.DecimalField(
        max_digits=16, decimal_places=8, default=0, null=True
    )

    class Meta:
        indexes = [models.Index(fields=["day", "user"])]
        constraints = [
            models.CheckConstraint(
                condition=Q(
                    estimated_cost_min_cny__isnull=True,
                    estimated_cost_max_cny__isnull=True,
                )
                | Q(
                    estimated_cost_min_cny__isnull=False,
                    estimated_cost_max_cny__isnull=False,
                    estimated_cost_min_cny__gte=0,
                    estimated_cost_max_cny__gte=F("estimated_cost_min_cny"),
                ),
                name="assistant_usage_valid_cost_range",
            )
        ]
        verbose_name = "AI 用量与开关"
        verbose_name_plural = "AI 用量与开关"


class PendingAction(models.Model):
    # default 接收 uuid4 函数，每次新建都生成一个 ID。editable=False 使表单不编辑该字段。
    id = models.UUIDField(primary_key=True, default=uuid4, editable=False)
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    content = models.ForeignKey(Content, null=True, on_delete=models.SET_NULL)
    operation = models.CharField(max_length=12)
    # 新建草稿没有目标版本。其他动作记下提议时的版本，用于确认时发现中途改动。
    expected_version = models.PositiveIntegerField(null=True)
    payload = models.JSONField(default=dict)
    expires_at = models.DateTimeField(db_index=True)
    # result 为空表示尚未执行。成功后保留结果，重复确认时可以直接返回。
    result = models.JSONField(null=True)


class ChatConversation(models.Model):
    """Private history owned by one verified account."""

    id = models.UUIDField(primary_key=True, default=uuid4, editable=False)
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    title = models.CharField(max_length=72)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        indexes = [models.Index(fields=["user", "-updated_at", "-id"])]


class ChatTurn(models.Model):
    """Store just the user-visible exchange, without raw tool inputs or outputs."""

    class State(models.TextChoices):
        PENDING = "pending"
        FINISHED = "finished"
        FAILED = "failed"
        STOPPED = "stopped"

    id = models.UUIDField(primary_key=True, default=uuid4, editable=False)
    conversation = models.ForeignKey(ChatConversation, on_delete=models.CASCADE)
    created_at = models.DateTimeField(auto_now_add=True)
    message = models.CharField(max_length=1200)
    allow_private = models.BooleanField(default=False)
    status = models.CharField(
        max_length=8, choices=State.choices, default=State.PENDING
    )
    text = models.TextField(blank=True)
    html = models.TextField(blank=True)
    sources = models.JSONField(default=list)

    class Meta:
        indexes = [models.Index(fields=["conversation", "created_at", "id"])]


class EditorialDesk(models.Model):
    """Site-owned author and one editable daily editorial slot."""

    id = models.PositiveSmallIntegerField(primary_key=True, default=1, editable=False)
    author = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.PROTECT,
        editable=False,
    )
    display_name = models.CharField("作者名称", max_length=60, default="AI 资讯编辑")
    bio = models.CharField(
        "公开简介",
        max_length=300,
        default="站内 AI 作者，按站长设定的主题搜集公开资料并编写摘要。",
    )
    welcome_message = models.CharField("聊天欢迎语", max_length=300, blank=True)
    persona = models.TextField(
        "Agent 人设（Markdown）",
        max_length=4000,
        blank=True,
        help_text="适用于聊天和定时发帖的身份与语气。请勿填入密钥或私人资料。",
    )
    enabled = models.BooleanField("启用自动发布", default=False)
    daily_at = models.TimeField(
        "每日发布时间", default=time(9), help_text="使用站点时间 Asia/Shanghai。"
    )
    search_query = models.CharField(
        "搜索关键词",
        max_length=128,
        default="人工智能 AI 热点新闻 大模型 产品发布 研究进展",
    )
    instructions = models.TextField(
        "写作要求",
        max_length=2000,
        default="以中文整理过去一天值得关注的 AI 新闻 Top 10，概述事件及其影响。资料不足时按实际数量发布。",
    )
    item_limit = models.PositiveSmallIntegerField(
        "每篇最多条数",
        default=10,
        validators=[MinValueValidator(1), MaxValueValidator(15)],
    )
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name = verbose_name_plural = "定时发帖 Agent"
        constraints = [
            models.CheckConstraint(condition=models.Q(id=1), name="one_editorial_desk")
        ]

    def __str__(self):
        return self.display_name


class EditorialRun(models.Model):
    """Use one durable record per site-local date to prevent duplicate posts."""

    class State(models.TextChoices):
        RUNNING = "running", "运行中"
        PUBLISHED = "published", "已发布"
        FAILED = "failed", "失败"

    day = models.DateField("计划日期", unique=True)
    state = models.CharField(
        "运行状态", max_length=12, choices=State, default=State.RUNNING
    )
    lease = models.UUIDField(default=uuid4, editable=False)
    started_at = models.DateTimeField("开始时间")
    completed_at = models.DateTimeField("结束时间", null=True)
    publication = models.ForeignKey(
        "content.Content", null=True, on_delete=models.SET_NULL, verbose_name="稿件"
    )
    error_code = models.CharField("失败原因", max_length=40, blank=True)

    class Meta:
        verbose_name = verbose_name_plural = "定时发帖记录"
