"""Give authorized staff metering and runtime controls in one Unfold page."""

from datetime import timedelta

from django import forms
from django.conf import settings
from django.contrib import admin, messages
from django.core.exceptions import PermissionDenied
from django.db import transaction
from django.db.models import QuerySet, Sum
from django.http import HttpRequest, HttpResponse
from django.shortcuts import redirect
from django.urls import path, reverse
from django.utils import timezone
from django.utils.decorators import method_decorator
from django.utils.html import format_html
from django.views.decorators.http import require_POST
from rest_framework.exceptions import APIException
from unfold.admin import ModelAdmin

from blog.api import Conflict
from content.audit import audit
from content.images import save_encoded_image
from content.serializers import public_avatar_url
from engagement.models import Profile
from engagement.social_links import SOCIAL_HOSTS

from .controls import MANAGE_ASSISTANT, configured_mode, get_control, set_enabled
from .editorial import configure_identity
from .editorial_provider import EditorialFailure
from .identity_forms import PROFILE_FIELDS, EditorialDeskForm
from .models import ChatUsage, EditorialDesk, EditorialRun


@admin.register(EditorialDesk)
class EditorialDeskAdmin(ModelAdmin):
    """Manage the site-owned Agent's identity, persona and publishing schedule."""

    form = EditorialDeskForm
    change_list_template = "admin/assistant/editorialdesk/change_list.html"
    list_display = ("display_name", "daily_at", "enabled")
    fieldsets = (
        (
            "公开资料",
            {
                "fields": (
                    "public_profile",
                    "display_name",
                    "bio",
                    "avatar_upload",
                    "remove_avatar",
                    "github_url",
                    "website_url",
                )
            },
        ),
        ("社交链接", {"fields": tuple(SOCIAL_HOSTS), "classes": ("collapse",)}),
        ("聊天和人设", {"fields": ("welcome_message", "persona", "persona_upload")}),
        (
            "定时发帖",
            {
                "fields": (
                    "enabled",
                    "daily_at",
                    "search_query",
                    "instructions",
                    "item_limit",
                )
            },
        ),
    )
    readonly_fields = ("public_profile",)

    @admin.display(description="公开主页与当前头像")
    def public_profile(self, obj: EditorialDesk):
        if not obj.author_id:
            return "请从定时发帖列表初始化 Agent 作者。"
        avatar_url = public_avatar_url(obj.author)
        preview = (
            format_html(
                '<img src="{}" width="40" height="40" alt="" class="rounded-full inline-block mr-2">',
                avatar_url,
            )
            if avatar_url
            else ""
        )
        return format_html(
            '{}<a href="{}/people/{}" target="_blank" rel="noopener">查看公开资料</a>',
            preview,
            settings.BLOG_FRONTEND_ORIGIN.rstrip("/"),
            obj.author.public_id,
        )

    def has_add_permission(self, request) -> bool:
        return False

    def has_delete_permission(self, request, obj=None) -> bool:
        return False

    def get_urls(self):
        return [
            path(
                "initialize/",
                self.admin_site.admin_view(self.initialize_identity),
                name="assistant_editorialdesk_initialize",
            ),
            *super().get_urls(),
        ]

    def changelist_view(self, request: HttpRequest, extra_context=None):
        # 用真实初始化状态判断空页，避免搜索无结果时误显示初始化按钮。
        context = {
            **(extra_context or {}),
            "editorial_identity_missing": not EditorialDesk.objects.filter(
                pk=1, author__isnull=False
            ).exists(),
            "can_initialize_identity": self.has_change_permission(request),
        }
        return super().changelist_view(request, context)

    @method_decorator(require_POST)
    def initialize_identity(self, request: HttpRequest) -> HttpResponse:
        """Create the one dedicated author and open its editable settings."""
        if not self.has_change_permission(request):
            raise PermissionDenied
        try:
            desk = configure_identity(actor=request.user)
        except EditorialFailure:
            self.message_user(
                request,
                "初始化失败，Agent 的保留邮箱已被占用。请检查用户管理中的账号。",
                messages.ERROR,
            )
            return redirect("admin:assistant_editorialdesk_changelist")
        self.message_user(request, "Agent 作者已就绪，可以编辑资料和发帖计划。")
        return redirect("admin:assistant_editorialdesk_change", desk.pk)

    def changeform_view(self, request, object_id=None, form_url="", extra_context=None):
        try:
            return super().changeform_view(request, object_id, form_url, extra_context)
        except APIException as exc:
            # Django 会回滚此 POST。若图片配额冲突，展示原因并允许重新提交。
            detail = exc.detail
            self.message_user(
                request,
                str(detail.get("file") if isinstance(detail, dict) else detail),
                messages.ERROR,
            )
            return redirect(request.path)

    @transaction.atomic
    def save_model(self, request, obj, form, change):
        super().save_model(request, obj, form, change)
        if obj.author_id:
            public_fields = {
                field: form.cleaned_data[field] for field in PROFILE_FIELDS
            }
            if form.cleaned_data.get("avatar_upload"):
                public_fields["avatar"] = save_encoded_image(
                    obj.author, form.cleaned_data["avatar_upload"]
                )
            elif form.cleaned_data.get("remove_avatar"):
                public_fields["avatar"] = None
            Profile.objects.update_or_create(
                user_id=obj.author_id,
                defaults={
                    "display_name": obj.display_name,
                    "bio": obj.bio,
                    "show_bio": True,
                    **public_fields,
                },
            )
        audit(request.user, "assistant.editorial_configured", obj.pk)


@admin.register(EditorialRun)
class EditorialRunAdmin(ModelAdmin):
    """Give operators a read-only record of publication outcomes."""

    list_display = ("day", "state", "started_at", "publication", "error_code")
    fields = readonly_fields = (*list_display, "completed_at")
    ordering = ("-day",)

    def has_add_permission(self, request) -> bool:
        return False

    def has_change_permission(self, request, obj=None) -> bool:
        return False

    def has_delete_permission(self, request, obj=None) -> bool:
        return False


class AvailabilityForm(forms.Form):
    """Keep a malformed or stale control request from changing availability."""

    version = forms.IntegerField(min_value=1)
    enabled = forms.ChoiceField(choices=[("1", "恢复"), ("0", "暂停")])


@admin.register(ChatUsage)
class ChatUsageAdmin(ModelAdmin):
    list_before_template = "admin/assistant/usage_overview.html"
    list_display = ("day", "metered_tokens", "account_email")
    list_display_links = None
    fields = readonly_fields = list_display
    list_filter = (("day", admin.DateFieldListFilter),)
    search_fields = ("user__email",)
    search_help_text = "按账号邮箱搜索，合计会随日期和邮箱筛选更新。"
    ordering = ("-day", "-pk")
    list_per_page = 30
    show_full_result_count = False
    actions = None

    def has_view_permission(self, request: HttpRequest, obj=None) -> bool:
        return request.user.has_perm("assistant.view_chatusage")

    def has_add_permission(self, request: HttpRequest) -> bool:
        return False

    def has_change_permission(self, request: HttpRequest, obj=None) -> bool:
        return False

    def has_delete_permission(self, request: HttpRequest, obj=None) -> bool:
        return False

    def get_queryset(self, request: HttpRequest) -> QuerySet[ChatUsage]:
        # 一次联查列表上的邮箱。用量页面不读取账号密码或对话内容。
        return (
            super()
            .get_queryset(request)
            .select_related("user")
            .only("day", "charged_tokens", "user__email")
        )

    @admin.display(description="账号邮箱", ordering="user__email")
    def account_email(self, usage: ChatUsage) -> str:
        # 邮箱可很长，主动换行让窄屏能同屏查看日期和用量。
        return format_html(
            '<span class="whitespace-normal" style="overflow-wrap:anywhere">{}</span>',
            usage.user.email,
        )

    @admin.display(description="Token", ordering="charged_tokens")
    def metered_tokens(self, usage: ChatUsage) -> int:
        return usage.charged_tokens

    def changelist_view(self, request: HttpRequest, extra_context=None):
        response = super().changelist_view(request, extra_context=extra_context)
        context = getattr(response, "context_data", None)
        if not context or "cl" not in context:
            return response
        entries = context["cl"]
        # 聚合本次筛选的完整结果。翻页只影响表格，不改变计入额度合计。
        today = timezone.localdate()
        first_day = today - timedelta(days=6)
        # 趋势是全站口径。一次按日期聚合，同时得到今天的额度用量。
        daily_totals = dict(
            ChatUsage.objects.filter(day__range=(first_day, today))
            .order_by()
            .values("day")
            .annotate(tokens=Sum("charged_tokens"))
            .values_list("day", "tokens")
        )
        usage_days = [first_day + timedelta(days=offset) for offset in range(7)]
        daily_usage = [(day, daily_totals.get(day, 0)) for day in usage_days]
        context.update(
            control=get_control(),
            mode=configured_mode(),
            can_toggle=request.user.has_perm(MANAGE_ASSISTANT),
            control_url=reverse("admin:assistant_chatusage_availability"),
            today_tokens=daily_usage[-1][1],
            daily_usage=daily_usage,
            daily_usage_scale=max(1, max(tokens for _, tokens in daily_usage)),
            site_budget=settings.BLOG_ASSISTANT_SITE_BUDGET,
            account_budget=settings.BLOG_ASSISTANT_USER_BUDGET,
            filtered_tokens=entries.queryset.aggregate(
                tokens=Sum("charged_tokens", default=0)
            )["tokens"],
        )
        return response

    def get_urls(self):
        return [
            path(
                "availability/",
                self.admin_site.admin_view(self.change_availability),
                name="assistant_chatusage_availability",
            ),
            *super().get_urls(),
        ]

    @method_decorator(require_POST)
    def change_availability(self, request: HttpRequest):
        if not self.has_view_permission(request) or not request.user.has_perm(
            MANAGE_ASSISTANT
        ):
            raise PermissionDenied
        # admin_view 套用后台会话和 CSRF 检查。只有明确提交目标状态才会写数据库。
        form = AvailabilityForm(request.POST)
        if not form.is_valid():
            messages.error(request, "开关请求无效，请刷新后重试。")
        else:
            enabled = form.cleaned_data["enabled"] == "1"
            try:
                set_enabled(
                    request.user, enabled=enabled, version=form.cleaned_data["version"]
                )
            except Conflict as exc:
                messages.warning(request, str(exc.detail))
            else:
                messages.success(
                    request, "已允许小管家请求。" if enabled else "小管家已暂停。"
                )
        return redirect("admin:assistant_chatusage_changelist")
