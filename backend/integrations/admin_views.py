"""Render a shared, CSRF-protected Unfold settings page for each service."""

from django.contrib import admin, messages
from django.core.exceptions import PermissionDenied
from django.http import HttpRequest, HttpResponse
from django.shortcuts import redirect
from django.template.response import TemplateResponse
from django.views.decorators.http import require_http_methods

from accounts.services import is_site_owner

from .forms import MailForm, ModelForm
from .models import ServiceConfiguration
from .runtime import ConfigurationError, cipher
from .services import (
    activate,
    draft_configuration,
    save_draft,
    test_draft,
)


@require_http_methods(["GET", "POST"])
def configuration_page(request: HttpRequest, kind: str) -> HttpResponse:
    if not is_site_owner(request.user):
        raise PermissionDenied
    request.current_app = admin.site.name
    record = ServiceConfiguration.objects.filter(pk=kind).first()
    record = record or ServiceConfiguration(kind=kind)
    is_mail = kind == ServiceConfiguration.Kind.MAIL
    page = "admin_mail_configuration" if is_mail else "admin_model_configuration"
    form_class = MailForm if is_mail else ModelForm
    if request.method == "POST":
        form = form_class(request.POST)
        try:
            cipher()
            version = int(request.POST.get("version", ""))
            action = request.POST.get("action")
            if action == "save":
                if not form.is_valid():
                    messages.error(request, "请检查表单，未保存配置。")
                else:
                    save_draft(request.user, kind, version, form)
                    messages.success(request, "草稿已保存。")
                    return redirect(page)
            elif action == "test":
                test_draft(request.user, kind, version)
                messages.success(
                    request,
                    "测试邮件已提交给 SMTP，请检查收件箱。"
                    if is_mail
                    else "模型配置测试通过。",
                )
                return redirect(page)
            elif action == "activate":
                activate(request.user, kind, version)
                messages.success(request, "配置已启用。")
                return redirect(page)
            else:
                return HttpResponse(status=400)
        except ValueError:
            messages.error(request, "配置版本无效，请刷新后重试。")
            return redirect(page)
        except ConfigurationError as exc:
            messages.error(request, str(exc))
            return redirect(page)

    setup_error = ""
    initial = {}
    try:
        cipher()
        draft = draft_configuration(record)
        if draft:
            # 排除凭据后才把数据交给模板，密码控件也禁止回显提交值。
            initial = draft.model_dump(exclude={"password", "api_key"})
    except ConfigurationError as exc:
        setup_error = str(exc)
    if request.method == "GET":
        form = form_class(initial=initial)
    return TemplateResponse(
        request,
        "admin/integrations/configuration.html",
        {
            **admin.site.each_context(request),
            "title": ServiceConfiguration.Kind(kind).label,
            "form": form,
            "setup_error": setup_error,
            "draft_version": record.draft_version,
            "active_version": record.active_version,
            "tested": bool(
                record.draft and record.tested_version == record.draft_version
            ),
            "is_mail": is_mail,
        },
    )
