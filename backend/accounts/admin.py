"""Allow only superusers to administer identities and role grants."""

from django import forms
from django.contrib import admin, messages
from django.contrib.auth.admin import GroupAdmin, UserAdmin
from django.contrib.auth.forms import BaseUserCreationForm, UserChangeForm
from django.contrib.auth.models import Group
from django.db import transaction
from django.db.models import Count
from django.http import HttpRequest, HttpResponse, HttpResponseBadRequest
from django.shortcuts import redirect
from django.urls import path, reverse
from django.views.decorators.http import require_POST
from unfold.admin import ModelAdmin
from unfold.decorators import display

from content.audit import audit

from .models import User
from .services import (
    account_role_state,
    can_manage_account_status,
    group_role_state,
    set_account_status,
)


class AccountCreationForm(BaseUserCreationForm):
    class Meta:
        # 创建表单复用 Django 的两次密码输入校验，只把模型字段换成 email。
        model = User
        fields = ["email"]


class AccountChangeForm(UserChangeForm):
    class Meta(UserChangeForm.Meta):
        model = User
        fields = "__all__"


class IdentityAdmin:
    """Restrict administration of credentials, groups and permissions."""

    # 模块权限控制是否出现入口，查看和修改权限仍单独处理，直接访问地址也要检查。
    def has_module_permission(self, request) -> bool:
        return request.user.is_superuser

    def has_view_permission(self, request, obj=None) -> bool:
        return request.user.is_superuser

    def has_add_permission(self, request) -> bool:
        return request.user.is_superuser

    def has_change_permission(self, request, obj=None) -> bool:
        return request.user.is_superuser


@admin.register(User)
class BlogUserAdmin(IdentityAdmin, UserAdmin, ModelAdmin):
    # 注册装饰器把模型和管理页面关联。权限方法优先取 IdentityAdmin，保留原有表单与样式。
    form = AccountChangeForm
    add_form = AccountCreationForm
    ordering = ["email"]
    list_display = ["email", "account_status", "is_staff", "date_joined"]
    list_filter = ["is_staff", "is_active", "groups"]
    search_fields = ["email"]
    fieldsets = [
        (None, {"fields": ("email", "password")}),
        (
            "权限",
            {
                "description": (
                    "授予后台编辑角色时，启用工作人员状态并选择对应的组。"
                    "工作人员状态允许登录后台，组内权限决定可用功能。"
                ),
                "fields": (
                    "is_active",
                    "is_staff",
                    "is_superuser",
                    "groups",
                    "user_permissions",
                ),
            },
        ),
        ("账号时间", {"fields": ("last_login", "date_joined")}),
    ]
    add_fieldsets = [(None, {"fields": ("email", "password1", "password2")})]
    readonly_fields = ["is_active", "last_login", "date_joined"]
    change_form_template = "admin/accounts/user/change_form.html"
    actions = None

    def has_delete_permission(self, request, obj=None) -> bool:
        return False

    @display(
        description="账号状态",
        ordering="is_active",
        label={"已启用": "success", "已停用": "danger"},
    )
    def account_status(self, obj: User) -> str:
        return "已启用" if obj.is_active else "已停用"

    def get_urls(self):
        return [
            path(
                "<int:object_id>/status/",
                self.admin_site.admin_view(require_POST(self.change_status)),
                name="accounts_user_status",
            )
        ] + super().get_urls()

    def change_view(self, request, object_id, form_url="", extra_context=None):
        context = dict(extra_context or {})
        if (
            object_id.isascii()
            and object_id.isdecimal()
            and can_manage_account_status(request.user, int(object_id))
        ):
            context["account_status_url"] = reverse(
                "admin:accounts_user_status", args=[object_id]
            )
        return super().change_view(request, object_id, form_url, context)

    @transaction.atomic
    def change_status(self, request: HttpRequest, object_id: int) -> HttpResponse:
        """Change the account status after the administrator confirms the target."""
        action = request.POST.get("action")
        if action not in {"enable", "disable"}:
            return HttpResponseBadRequest("无效的账号状态操作。")

        user = set_account_status(request.user, object_id, active=action == "enable")
        if user:
            status = self.account_status(user)
            self.log_change(request, user, f"账号状态：{status}")
            self.message_user(
                request, f"账号 {user.email} {status}。", messages.SUCCESS
            )
        return redirect("admin:accounts_user_change", object_id)

    def save_model(self, request, obj, form, change):
        # 普通表单保存其他字段时保留数据库中的状态，防止旧页面覆盖并发的停用操作。
        if change:
            previous = User.objects.select_for_update().get(pk=obj.pk)
            obj.is_active = previous.is_active
            form.role_before = account_role_state(previous)
        super().save_model(request, obj, form, change)

    def save_related(self, request, form, formsets, change):
        # Django 保存主表后才更新组和具名权限。审计与这些写入共用管理表单事务。
        super().save_related(request, form, formsets, change)
        if change and account_role_state(form.instance) != form.role_before:
            audit(request.user, "role.user_updated", form.instance.pk)

    def get_form(self, request, obj=None, change=False, **kwargs):
        base = super().get_form(request, obj, change=change, **kwargs)
        if not obj or obj.pk != request.user.pk:
            return base

        # 只给修改自己这一次请求返回新的表单子类，避免影响别的管理员或其他账号。
        class SelfForm(base):
            def clean(self):
                values = super().clean()
                if not (values.get("is_staff") and values.get("is_superuser")):
                    raise forms.ValidationError("不能移除当前账号的管理权限。")
                return values

        return SelfForm


# Django 已注册默认的组页面。先解除注册，才能换成带站点权限规则的页面。
admin.site.unregister(Group)


@admin.register(Group)
class BlogGroupAdmin(IdentityAdmin, GroupAdmin, ModelAdmin):
    """Present membership and grant permissions with Django's group editor."""

    list_display = ("name", "member_count")
    fieldsets = (
        (None, {"fields": ("name",)}),
        (
            "角色权限",
            {
                "description": (
                    "权限会应用到该组的所有成员。内容编辑需要同时有内容查看和审核发布权限，"
                    "评论编辑需要同时有评论查看和评论审核权限。请到用户管理中分配角色。"
                ),
                "fields": ("permissions",),
            },
        ),
    )

    def get_queryset(self, request: HttpRequest):
        # user 是 User.groups 的反向查询名。让数据库一次统计列表中各组的成员数。
        return super().get_queryset(request).annotate(role_member_count=Count("user"))

    @display(description="成员数", ordering="role_member_count")
    def member_count(self, obj: Group) -> int:
        return obj.role_member_count

    def has_delete_permission(self, request, obj=None) -> bool:
        return request.user.is_superuser

    def save_model(self, request, obj, form, change):
        if change:
            previous = Group.objects.select_for_update().get(pk=obj.pk)
            form.role_before = group_role_state(previous)
        super().save_model(request, obj, form, change)

    def save_related(self, request, form, formsets, change):
        super().save_related(request, form, formsets, change)
        # 新建或真实变动各记录一次，直接保存原值时不追加审计。
        if not change or group_role_state(form.instance) != form.role_before:
            event = "role.group_updated" if change else "role.group_created"
            audit(request.user, event, form.instance.pk)

    def delete_model(self, request, obj):
        self.delete_queryset(request, Group.objects.filter(pk=obj.pk))

    @transaction.atomic
    def delete_queryset(self, request, queryset):
        # 单条删除和批量删除都锁定实际选中的组；名单来自带成员数注解的列表。
        selected_ids = queryset.values("pk")
        groups = Group.objects.filter(pk__in=selected_ids).order_by("pk")
        locked_ids = list(groups.select_for_update().values_list("pk", flat=True))
        super().delete_queryset(request, Group.objects.filter(pk__in=locked_ids))
        for group_id in locked_ids:
            audit(request.user, "role.group_deleted", group_id)
