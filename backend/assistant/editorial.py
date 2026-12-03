"""Claim a daily run and publish through the shared content transaction."""

from datetime import datetime, timedelta
from io import BytesIO
from uuid import UUID, uuid4

from allauth.account.models import EmailAddress
from django.core.files.uploadedfile import SimpleUploadedFile
from django.db import transaction
from django.utils import timezone
from PIL import Image, ImageDraw
from rest_framework.exceptions import APIException, ValidationError

from accounts.models import User
from content import services
from content.audit import audit
from content.images import save_image
from content.serializers import NewDraftInput
from engagement.models import Profile

from .editorial_provider import EditorialFailure, generate_digest
from .identity import agent_character
from .models import EditorialDesk, EditorialRun

AUTHOR_EMAIL = "editorial-agent@blog.invalid"
LEASE_TIME = timedelta(minutes=5)


@transaction.atomic
def configure_identity(*, actor: User | None = None) -> EditorialDesk:
    """Provision a non-login author explicitly tied to this one editorial account."""
    desk, _ = EditorialDesk.objects.select_for_update().get_or_create(pk=1)
    if desk.author_id:
        return desk
    if User.objects.filter(email=AUTHOR_EMAIL).exists():
        raise EditorialFailure("author_address_in_use")
    author = User.objects.create_user(AUTHOR_EMAIL)
    # Reserved address plus unusable password gives the publish service an internal verified actor.
    EmailAddress.objects.create(
        user=author, email=author.email, verified=True, primary=True
    )
    image = Image.new("RGB", (144, 144), "#122332")
    draw = ImageDraw.Draw(image)
    draw.rounded_rectangle((33, 39, 111, 104), radius=14, fill="#c6e7ec")
    draw.ellipse((54, 62, 65, 73), fill="#122332")
    draw.ellipse((79, 62, 90, 73), fill="#122332")
    draw.line((64, 86, 80, 86), fill="#122332", width=4)
    with BytesIO() as buffer:
        image.save(buffer, format="PNG")
        avatar = save_image(
            author, SimpleUploadedFile("editorial-agent.png", buffer.getvalue())
        )
    Profile.objects.create(
        user=author,
        display_name=desk.display_name,
        bio=desk.bio,
        show_bio=True,
        avatar=avatar,
    )
    desk.author = author
    desk.save(update_fields=["author"])
    if actor:
        audit(actor, "assistant.editorial_initialized", desk.pk)
    return desk


@transaction.atomic
def claim_today(
    now: datetime, *, retry_no_sources: bool = False, retry_failed: bool = False
) -> tuple[EditorialDesk, EditorialRun] | None:
    """Reserve one local-day slot and allow a new time after a failed attempt."""
    desk = EditorialDesk.objects.select_for_update().filter(pk=1, enabled=True).first()
    if desk is None or not desk.author_id:
        return None
    local = timezone.localtime(now)
    scheduled = timezone.make_aware(datetime.combine(local.date(), desk.daily_at))
    manual_retry = retry_no_sources or retry_failed
    if local < scheduled or (
        not manual_retry and local >= scheduled + timedelta(hours=2)
    ):
        return None
    run = EditorialRun.objects.select_for_update().filter(day=local.date()).first()
    if run is None:
        if manual_retry:
            return None
        return desk, EditorialRun.objects.create(day=local.date(), started_at=now)

    if run.publication_id or run.state == EditorialRun.State.PUBLISHED:
        return None
    if manual_retry:
        if run.state != EditorialRun.State.FAILED or (
            retry_no_sources and run.error_code != "no_recent_sources"
        ):
            return None
    elif run.state == EditorialRun.State.FAILED:
        # 失败后改到更晚的时刻才会重新执行，原计划的每分钟检查不会反复请求上游。
        if not run.completed_at or scheduled <= run.completed_at:
            return None
    elif run.state != EditorialRun.State.RUNNING or now - run.started_at < LEASE_TIME:
        return None

    run.lease = uuid4()
    run.started_at = now
    run.completed_at = None
    run.error_code = ""
    run.state = EditorialRun.State.RUNNING
    run.save(
        update_fields=["lease", "started_at", "completed_at", "error_code", "state"]
    )
    return desk, run


@transaction.atomic
def publish_digest(desk: EditorialDesk, run_id: int, lease: UUID, fields: dict) -> None:
    """Commit the only article for this run, provided config and reservation still match."""
    current = EditorialDesk.objects.select_for_update().get(pk=desk.pk)
    run = EditorialRun.objects.select_for_update().get(pk=run_id)
    if run.lease != lease or run.state != EditorialRun.State.RUNNING:
        return
    if (
        not current.enabled
        or current.updated_at != desk.updated_at
        or current.author_id != desk.author_id
    ):
        raise EditorialFailure("configuration_changed")
    author = User.objects.select_for_update().get(pk=current.author_id)
    if (
        author.email != AUTHOR_EMAIL
        or author.has_usable_password()
        or author.is_staff
        or author.is_superuser
        or not author.is_active
    ):
        raise EditorialFailure("invalid_author_account")
    data = NewDraftInput(data={"kind": "article", **fields})
    data.is_valid(raise_exception=True)
    draft = services.create_draft(author, data.validated_data)
    run.publication = services.transition(
        author, draft.pk, draft.version, "submit", scheduled=True
    )
    run.state = EditorialRun.State.PUBLISHED
    run.completed_at = timezone.now()
    run.save(update_fields=["publication", "state", "completed_at"])


def run_due(
    now: datetime, *, retry_no_sources: bool = False, retry_failed: bool = False
) -> bool:
    """Keep provider I/O outside locks, then commit the post and run together."""
    reservation = claim_today(
        now, retry_no_sources=retry_no_sources, retry_failed=retry_failed
    )
    if not reservation:
        return False
    desk, run = reservation
    try:
        fields = generate_digest(
            desk.search_query,
            desk.instructions,
            desk.item_limit,
            timezone.localtime(now),
            persona=agent_character(desk.display_name, desk.persona),
        )
        publish_digest(desk, run.pk, run.lease, fields)
    except (EditorialFailure, APIException) as exc:
        error = "publication_failed"
        if isinstance(exc, EditorialFailure):
            error = str(exc)
        elif isinstance(exc, ValidationError):
            error = "invalid_article"
        EditorialRun.objects.filter(
            pk=run.pk, lease=run.lease, state=EditorialRun.State.RUNNING
        ).update(
            state=EditorialRun.State.FAILED,
            error_code=error,
            completed_at=timezone.now(),
        )
    return True
