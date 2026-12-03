"""Connect Unfold moderation forms to the content service layer."""

from django import forms
from django.contrib import admin, messages
from django.db import transaction
from django.db.models import Count, QuerySet
from django.http import Http404, HttpRequest, HttpResponse, HttpResponseNotAllowed
from django.shortcuts import redirect
from django.urls import path, reverse
from django.utils import timezone
from django.utils.html import format_html, format_html_join
from rest_framework.exceptions import APIException, ValidationError
from unfold.admin import ModelAdmin

from . import services
from .audit import audit
from .image_paths import image_url
from .models import AuditRecord, Comment, Content, PublicationPolicy, SiteCopy, Tag
from .serializers import VersionInput
from .site import public_path


class SiteCopyForm(forms.ModelForm):
    def clean_quotes(self) -> str:
        """Keep bounded, nonempty lines so the homepage always has a valid quote."""
        lines = [
            line.strip()
            for line in self.cleaned_data["quotes"].splitlines()
            if line.strip()
        ]
        if not 1 <= len(lines) <= 30 or any(len(line) > 160 for line in lines):
            raise forms.ValidationError("请输入 1 至 30 句，每句最多 160 字符。")
        return "\n".join(lines)


@admin.register(SiteCopy)
class SiteCopyAdmin(ModelAdmin):
    """Keep one editable row for each supported language."""

    form = SiteCopyForm
    fields = ("locale", "welcome", "quotes", "about_title", "about")
    readonly_fields = ("locale",)
    list_display = ("locale", "welcome")

    def has_add_permission(self, request) -> bool:
        return False

    def has_delete_permission(self, request, obj=None) -> bool:
        return False

    def save_model(self, request, obj, form, change):
        super().save_model(request, obj, form, change)
        audit(request.user, "site.copy_updated", obj.pk)


@admin.register(PublicationPolicy)
class PublicationPolicyAdmin(ModelAdmin):
    """Expose the existing singleton and audit changes through the admin form."""

    list_display = ["__str__", "review_required", "comment_review_required"]
    fields = ["review_required", "comment_review_required"]

    def has_add_permission(self, request) -> bool:
        return False

    def has_delete_permission(self, request, obj=None) -> bool:
        return False

    def save_model(self, request, obj, form, change):
        super().save_model(request, obj, form, change)
        for field, category in (
            ("review_required", "content"),
            ("comment_review_required", "comment"),
        ):
            if field in form.changed_data:
                event = "review_enabled" if getattr(obj, field) else "review_disabled"
                audit(request.user, f"{category}.{event}", obj.pk)


class ModerationAdmin(ModelAdmin):
    # 两类审核页面共用操作区。各子类提供自己的具名权限和可执行动作。
    change_form_template = "admin/moderation/change_form.html"
    moderation_permission = ""
    allows_review_note = False

    def has_add_permission(self, request) -> bool:
        return False

    def has_delete_permission(self, request, obj=None) -> bool:
        return False

    def get_urls(self):
        opts = self.model._meta
        # 自定义地址先于默认地址匹配。admin_view 为它套用后台站点的访问和 CSRF 检查。
        return [
            path(
                "<int:object_id>/moderate/",
                self.admin_site.admin_view(self.moderate),
                name=f"{opts.app_label}_{opts.model_name}_moderate",
            )
        ] + super().get_urls()

    def change_view(self, request, object_id, form_url="", extra_context=None):
        # 复制模板参数，避免改到调用方给的字典。只有有权限时才传审核按钮给模板。
        context = dict(extra_context or {})
        obj = self.get_object(request, object_id)
        if (
            obj
            and self.has_view_or_change_permission(request, obj)
            and request.user.has_perm(self.moderation_permission)
        ):
            opts = self.model._meta
            context.update(
                {
                    # reverse 根据名字和主键找地址，模板不用写死路径。
                    "moderation_url": reverse(
                        f"admin:{opts.app_label}_{opts.model_name}_moderate",
                        args=[obj.pk],
                    ),
                    "moderation_actions": self.allowed_actions(obj),
                    "moderation_version": self.moderation_version(obj),
                    "allows_review_note": self.allows_review_note,
                }
            )
        return super().change_view(request, object_id, form_url, context)

    def moderate(self, request, object_id: int):
        if request.method != "POST":
            return HttpResponseNotAllowed(["POST"])
        # 隐藏按钮只是界面行为。收到 POST 时必须重新查对象、权限及当前可用动作。
        obj = self.get_object(request, str(object_id))
        if (
            not obj
            or not self.has_view_or_change_permission(request, obj)
            or not request.user.has_perm(self.moderation_permission)
        ):
            raise Http404
        action = request.POST.get("action")
        if not self.accepts_action(obj, action):
            self.message_user(request, "当前状态不支持此操作。", level=messages.ERROR)
        else:
            try:
                self.transition(request, obj, action)
            except ValidationError as exc:
                # Service 的字段错误在后台显示正文，避免把 Python 字典直接显示给审核人。
                details = (
                    exc.detail.values() if isinstance(exc.detail, dict) else exc.detail
                )
                for detail in details:
                    self.message_user(request, str(detail), level=messages.ERROR)
            except (APIException, ValueError) as exc:
                self.message_user(request, str(exc), level=messages.ERROR)
            else:
                self.message_user(request, "审核结果已保存。", level=messages.SUCCESS)
        opts = self.model._meta
        # 提交后重定向到详情。刷新会重做 GET，不会再次提交审批表单。
        return redirect(f"admin:{opts.app_label}_{opts.model_name}_change", object_id)

    def accepts_action(self, obj, action: str | None) -> bool:
        """Check whether the operation can be handed to the domain service."""
        return any(value == action for value, _ in self.allowed_actions(obj))

    def moderation_version(self, obj) -> int | str:
        """Return the revision token embedded in the action form."""
        return obj.version


@admin.register(Content)
class ContentAdmin(ModerationAdmin):
    moderation_permission = "content.moderate_content"
    allows_review_note = True
    review_actions = {
        "approve": "审核通过并发布",
        "return": "退回修改",
        "moderator_archive": "下架公开版本",
    }
    ordering = ["-updated_at", "-pk"]
    list_display = ["draft_title", "owner", "kind", "status", "version", "updated_at"]
    list_filter = ["status", "kind"]
    search_fields = ["draft__title", "owner__email"]
    list_select_related = ["draft", "owner"]
    # 状态、修订和归属在详情中只读，修改它们必须经过审核动作和业务服务。
    readonly_fields = [
        "slug",
        "owner",
        "kind",
        "status",
        "version",
        "draft_title",
        "draft_body",
        "draft_images",
        "public_revision",
        "review_note",
    ]
    fields = [*readonly_fields, "featured"]

    def get_queryset(self, request):
        return (
            super()
            .get_queryset(request)
            .exclude(status=Content.State.DELETED)
            .select_related("draft", "owner")
        )

    @admin.display(description="稿件标题", ordering="draft__title")
    def draft_title(self, obj: Content) -> str:
        return obj.draft.title if obj.draft_id else obj.slug

    @admin.display(description="Markdown 正文")
    def draft_body(self, obj: Content):
        # format_html 会转义插入的 Markdown 文本，审核人能查看原文而无需执行其中的 HTML。
        return format_html(
            '<pre style="white-space: pre-wrap; overflow-wrap: anywhere">{}</pre>',
            obj.draft.markdown if obj.draft_id else "",
        )

    @admin.display(description="待审核图片")
    def draft_images(self, obj: Content):
        if obj.status != Content.State.PENDING or not obj.draft_id:
            return "—"
        # 审核人可从缩略图打开原图。图片接口会再次校验审核权限和稿件状态。
        image_ids = obj.draft.images.order_by("pk").values_list("pk", flat=True)
        return (
            format_html_join(
                " ",
                '<a href="{}" target="_blank" rel="noopener noreferrer">'
                '<img src="{}" alt="{}" loading="lazy" '
                'style="width:110px;height:70px;object-fit:contain"></a>',
                (
                    (
                        image_url(pk),
                        image_url(pk),
                        "封面" if pk == obj.draft.cover_image_id else "正文插图",
                    )
                    for pk in image_ids
                ),
            )
            or "—"
        )

    @admin.display(description="当前公开版本")
    def public_revision(self, obj: Content) -> str:
        if not obj.published:
            return "暂无公开版本"
        return format_html(
            '<a href="{}" target="_blank" rel="noopener noreferrer">{}</a>',
            public_path(obj.kind, obj.slug),
            obj.published.title,
        )

    def allowed_actions(self, obj: Content) -> list[tuple[str, str]]:
        actions = ["approve", "return"] if obj.status == Content.State.PENDING else []
        if obj.published_id:
            actions.append("moderator_archive")
        return [(code, self.review_actions[code]) for code in actions]

    def accepts_action(self, obj: Content, action: str | None) -> bool:
        # 这里只确认动作属于后台。当前状态和版本由 Service 在拿到行锁后一起检查。
        return action in self.review_actions

    def transition(self, request, obj, action: str) -> None:
        # 传回表单加载时的版本；另一人先审核或作者重新保存后，旧表单会得到版本冲突提示。
        version = VersionInput(data=request.POST)
        if not version.is_valid():
            raise ValueError("稿件版本无效，请刷新后重试。")
        note = request.POST.get("note", "").strip()
        if len(note) > 500:
            raise ValueError("审核说明最多 500 字。")
        services.transition(
            request.user, obj.pk, version.validated_data["version"], action, note
        )


@admin.register(Comment)
class CommentAdmin(ModerationAdmin):
    moderation_permission = "content.moderate_comment"
    ordering = ["-updated_at", "-pk"]
    list_display = ["excerpt", "content", "owner", "status", "updated_at"]
    list_filter = ["status"]
    list_select_related = ["content__draft", "owner"]
    search_fields = ["body", "content__draft__title"]
    fields = readonly_fields = ["content", "owner", "reply_to", "body", "status"]

    @admin.display(description="评论摘要")
    def excerpt(self, obj: Comment) -> str:
        body = " ".join(obj.body.split())
        return body if len(body) <= 60 else f"{body[:60]}…"

    def moderation_version(self, obj: Comment) -> str:
        return obj.updated_at.isoformat()

    def allowed_actions(self, obj: Comment) -> list[tuple[str, str]]:
        labels = {Comment.State.APPROVED: "审核通过", Comment.State.HIDDEN: "隐藏评论"}
        return [
            (state, labels[state])
            for state in services.COMMENT_REVIEW_STATES
            if state != obj.status
        ]

    def accepts_action(self, obj: Comment, action: str | None) -> bool:
        return action in services.COMMENT_REVIEW_STATES

    def transition(self, request, obj, action: str) -> None:
        services.moderate_comment(
            request.user,
            obj.pk,
            action,
            expected_updated_at=request.POST.get("version", ""),
        )


@admin.register(Tag)
class TagAdmin(ModelAdmin):
    """Manage the tag catalog shared by publication filters and the studio."""

    list_display = ["name", "slug", "revision_usage"]
    search_fields = ["name", "slug"]
    readonly_fields = ["usage_notice"]
    actions = None
    fieldsets = (
        (
            None,
            {
                "description": (
                    "名称显示在文章和项目筛选中。请手动填写标识，使用英文字母、数字、"
                    "短横线或下划线。修改标识后请更新旧筛选链接。"
                ),
                "fields": ("name", "slug", "usage_notice"),
            },
        ),
    )

    def get_queryset(self, request: HttpRequest) -> QuerySet[Tag]:
        # 批量统计多对多关系，列表翻页时不为每一行单独查询引用数。
        return super().get_queryset(request).annotate(revision_count=Count("revisions"))

    @admin.display(description="引用版本数", ordering="revision_count")
    def revision_usage(self, obj: Tag) -> int:
        return obj.revision_count

    @admin.display(description="引用状态")
    def usage_notice(self, obj: Tag | None) -> str:
        if not obj or not obj.pk:
            return "保存后可查看引用。"
        if count := obj.revision_count:
            return f"已被 {count} 个内容版本引用（含草稿和历史版本），无法删除。可以修改名称。"
        return "当前没有内容版本引用此标签，可以删除。"

    def has_delete_permission(
        self, request: HttpRequest, obj: Tag | None = None
    ) -> bool:
        # 任一版本仍引用此标签时先禁止删除，历史修订使用的标签也算在内。
        return bool(
            super().has_delete_permission(request, obj)
            and obj
            and not obj.revision_count
        )

    @transaction.atomic
    def delete_view(
        self, request: HttpRequest, object_id: str, extra_context=None
    ) -> HttpResponse:
        # 确认提交时先拿锁，原生删除视图再重新统计引用。仅浏览确认页时不占用行锁。
        if (
            request.method == "POST"
            and super().has_delete_permission(request)
            and object_id.isascii()
            and object_id.isdecimal()
        ):
            services.lock_tags([int(object_id)])
        return super().delete_view(request, object_id, extra_context)


AUDIT_LABELS = {
    "content.created": "创建草稿",
    "content.edited": "保存稿件",
    "content.submit": "提交审核",
    "content.publish": "直接发布稿件",
    "content.review_enabled": "开启稿件审核",
    "content.review_disabled": "关闭稿件审核",
    "content.approve": "审核通过并发布",
    "content.return": "退回修改",
    "content.archive": "作者下架",
    "content.moderator_archive": "审核下架",
    "content.delete": "删除稿件",
    "comment.approved": "审核通过评论",
    "comment.hidden": "隐藏评论",
    "comment.review_enabled": "开启评论审核",
    "comment.review_disabled": "关闭评论审核",
    "role.user_updated": "更新账号角色或权限",
    "role.group_created": "创建角色",
    "role.group_updated": "更新角色",
    "role.group_deleted": "删除角色",
    "assistant.confirmed": "确认小管家操作",
    "assistant.paused": "暂停小管家",
    "assistant.resumed": "恢复小管家",
}


class AuditCategoryFilter(admin.SimpleListFilter):
    """Group stable event codes by the operation area displayed in Unfold."""

    title = "事件类别"
    parameter_name = "category"
    categories = (
        ("content", "内容操作"),
        ("comment", "评论审核"),
        ("role", "角色变更"),
        ("assistant", "小管家操作"),
    )

    def lookups(self, request, model_admin):
        return self.categories

    def queryset(self, request, queryset):
        category = self.value()
        if category in dict(self.categories):
            return queryset.filter(event__startswith=f"{category}.")
        return queryset


@admin.register(AuditRecord)
class AuditRecordAdmin(ModelAdmin):
    """Read-only business audit available to explicitly authorized staff."""

    # 窄屏优先展示操作名和时间，操作者和完整编号也可在只读详情中查看。
    list_display = ("operation", "event_time", "actor_email", "target_reference")
    fields = readonly_fields = (
        "event_time",
        "actor_email",
        "operation",
        "target_reference",
    )
    list_filter = (AuditCategoryFilter,)
    date_hierarchy = "created_at"
    ordering = ("-created_at", "-pk")
    search_fields = ("actor__email", "=target_id")
    search_help_text = "输入操作者邮箱或完整目标编号。"
    list_per_page = 40
    show_full_result_count = False
    actions = None

    def get_queryset(self, request: HttpRequest) -> QuerySet[AuditRecord]:
        # 搜索显示需要操作者邮箱，联查只读这个字段，避免逐条查询或加载密码哈希。
        return (
            super()
            .get_queryset(request)
            .select_related("actor")
            .only("event", "target_id", "created_at", "actor__email")
        )

    def has_view_permission(self, request: HttpRequest, obj=None) -> bool:
        return request.user.has_perm("content.view_auditrecord")

    def has_add_permission(self, request: HttpRequest) -> bool:
        return False

    def has_change_permission(self, request: HttpRequest, obj=None) -> bool:
        return False

    def has_delete_permission(self, request: HttpRequest, obj=None) -> bool:
        return False

    @admin.display(description="发生时间", ordering="created_at")
    def event_time(self, record: AuditRecord) -> str:
        return timezone.localtime(record.created_at).strftime("%Y-%m-%d %H:%M:%S")

    @admin.display(description="操作者", ordering="actor__email")
    def actor_email(self, record: AuditRecord) -> str:
        return record.actor.email

    @admin.display(description="操作", ordering="event")
    def operation(self, record: AuditRecord) -> str:
        return format_html(
            '<span class="whitespace-nowrap">{}</span>',
            AUDIT_LABELS.get(record.event, record.event),
        )

    @admin.display(description="目标编号", ordering="target_id")
    def target_reference(self, record: AuditRecord) -> str:
        return record.target_id
