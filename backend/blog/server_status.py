"""Serve the monitoring dashboard and same-origin read-only snapshot."""

from django.contrib import admin
from django.core.exceptions import PermissionDenied
from django.http import HttpRequest, HttpResponse, JsonResponse
from django.template.response import TemplateResponse
from django.utils import timezone
from django.views.decorators.http import require_safe

from .health import database_ready
from .server_metrics import collect_server_metrics


def can_view_server_status(request: HttpRequest) -> bool:
    """Restrict OS and deployment information to active site owners."""
    user = request.user
    return user.is_active and user.is_staff and user.is_superuser


@require_safe
def server_status_page(request: HttpRequest) -> HttpResponse:
    """Render the Unfold page shell for an authorized administrator."""
    if not can_view_server_status(request):
        raise PermissionDenied
    request.current_app = admin.site.name
    return TemplateResponse(
        request,
        "admin/server_status/index.html",
        {**admin.site.each_context(request), "title": "服务器状态"},
    )


@require_safe
def server_status_snapshot(request: HttpRequest) -> JsonResponse:
    """Expose a private aggregate reading without hostnames or file paths."""
    if not can_view_server_status(request):
        raise PermissionDenied
    metrics = collect_server_metrics()
    return JsonResponse(
        {
            **metrics,
            "database_ready": database_ready(),
            "sampled_at": timezone.now().isoformat(),
        },
        headers={"Cache-Control": "private, no-store"},
    )
