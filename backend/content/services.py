"""Apply ownership, moderation and optimistic version checks to shared writes."""

from collections.abc import Iterable
from typing import Literal
from uuid import UUID, uuid4

from django.db import transaction
from django.dispatch import Signal
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.utils.text import slugify
from rest_framework.exceptions import PermissionDenied, ValidationError

from blog.api import Conflict, has_verified_account

from .audit import audit
from .images import validate_image_references
from .models import Comment, Content, PublicationPolicy, Revision, Tag
from .rendering import render_markdown
from .search import index_revision, public_content

# Signal 允许推荐模块监听首次发布。发布服务可以保持与推荐模型解耦。
first_published = Signal()


def require_author(actor) -> None:
    if not has_verified_account(actor):
        raise PermissionDenied("请先验证邮箱。")


def lock_tags(tag_ids: Iterable[int]) -> list[Tag]:
    """Lock existing tags in ID order until the caller's transaction completes."""
    # 作者保存和后台删除用同一把行锁。按主键顺序获取多把锁，避免两个作者反向等待。
    return list(Tag.objects.select_for_update().filter(pk__in=tag_ids).order_by("pk"))


def new_revision(
    content: Content, fields: dict, previous: Revision | None = None
) -> Revision:
    # 从可编辑字段白名单取值。PATCH 缺少的字段继承旧稿，显式传入空字符串则清空。
    editable = ("title", "summary", "markdown", "demo_url", "source_url")
    values = {name: fields.get(name, getattr(previous, name, "")) for name in editable}
    cover_id = fields.get("cover_image_id", getattr(previous, "cover_image_id", None))
    inline_ids: set[UUID] = set()
    html, headings = render_markdown(values["markdown"], image_ids=inline_ids)
    image_ids = validate_image_references(content.owner_id, inline_ids, cover_id)
    revision = Revision.objects.create(
        content=content, html=html, headings=headings, cover_image_id=cover_id, **values
    )
    if image_ids:
        revision.images.set(image_ids)
    # 多对多关系需要先有 revision 的主键再写入。空列表表示主动移除全部标签。
    tags = fields.get("tags")
    if tags is not None:
        tag_ids = {tag.pk for tag in tags}
        current_tags = lock_tags(tag_ids)
        if len(current_tags) != len(tag_ids):
            # 表单校验和写入之间可能发生删除。返回字段错误，事务会撤销本次修订。
            raise ValidationError({"tags": "有标签已被删除，请刷新后重新选择。"})
        revision.tags.set(current_tags)
    elif previous:
        # 上一份修订仍保留引用，继承这些标签期间后台也不能删除它们。
        revision.tags.set(previous.tags.all())
    index_revision(revision)
    return revision


# atomic 把内容行、版本行和审计记录放在同一事务里。中途抛异常时一并回滚。
@transaction.atomic
def create_draft(actor, fields: dict, *, submit_for_review: bool = False) -> Content:
    """Create a revision and optionally submit it under the current site policy."""
    require_author(actor)
    kind = fields["kind"]
    # 标题可能无法转成 ASCII slug。用内容类型兜底，随机后缀降低重名冲突。
    prefix = slugify(fields["title"])[:67] or kind
    item = Content.objects.create(
        owner=actor, kind=kind, slug=f"{prefix}-{uuid4().hex[:12]}"
    )
    item.draft = new_revision(item, fields)
    item.save(update_fields=["draft"])
    audit(actor, "content.created", item.pk)
    if submit_for_review:
        # 投稿失败时一并回滚新稿、版本和审计，作者可以修正后重新提交。
        return transition(actor, item.pk, item.version, "submit")
    return item


def lock_content(content_id: int, *, owner_id: int | None = None) -> Content:
    # 参数里的 * 要求调用方写出 owner_id=。查询取到记录时才加锁，锁由外层事务释放。
    # 作者的查询先按归属过滤，所以别人传入正确的 ID 时也只能收到 404。
    rows = Content.objects.select_for_update().exclude(status=Content.State.DELETED)
    if owner_id is not None:
        rows = rows.filter(owner_id=owner_id)
    return get_object_or_404(rows, pk=content_id)


def check_version(item: Content, expected: int) -> None:
    # 行锁把写入请求排队，版本号则检测排到当前请求时，页面手里的旧版本是否仍有效。
    if item.version != expected:
        raise Conflict("版本已更新，请重新加载编辑页。")


@transaction.atomic
def save_draft(
    actor,
    content_id: int,
    expected: int,
    fields: dict,
    *,
    submit_for_review: bool = False,
) -> Content:
    """Persist one revision and optionally submit it under the current site policy."""
    require_author(actor)
    item = lock_content(content_id, owner_id=actor.pk)
    check_version(item, expected)
    # 每次保存新增修订并替换工作稿指针。已公开的指针和旧稿内容继续可读。
    item.draft = new_revision(item, fields, item.draft)
    item.status = Content.State.DRAFT
    item.review_note = ""
    item.version += 1
    # update_fields 只写列出的字段。显式列出 updated_at 才会触发该字段的 auto_now。
    item.save(update_fields=["draft", "status", "review_note", "version", "updated_at"])
    audit(actor, "content.edited", item.pk)
    if submit_for_review:
        # 复用投稿规则。空正文等错误会让这一轮编辑和投稿一起回滚。
        return transition(actor, item.pk, item.version, "submit")
    return item


def publish_revision(item: Content) -> bool:
    """Promote the current draft and report whether this is the first publication."""
    # 下架会清空公开指针，但保留发布时间。重发时不重复发出首次发布事件。
    first = item.published_at is None
    item.published = item.draft
    item.published_at = timezone.now()
    item.status = Content.State.PUBLISHED
    item.review_note = ""
    return first


def requires_review(
    field: Literal["review_required", "comment_review_required"],
) -> bool:
    """Read the current policy and require review if the singleton is missing."""
    return (
        PublicationPolicy.objects.filter(pk=1).values_list(field, flat=True).first()
        is not False
    )


@transaction.atomic
def transition(
    actor,
    content_id: int,
    expected: int,
    action: str,
    note: str = "",
    *,
    scheduled: bool = False,
) -> Content:
    """Serialize publication changes and preserve the old public revision during edits."""
    # 审核员可处理他人的稿件，所以使用具名权限。作者入口继续限定为本人的内容。
    moderation = action in {"approve", "return", "moderator_archive"}
    if moderation and not actor.has_perm("content.moderate_content"):
        raise PermissionDenied("没有内容审核权限。")
    if not moderation:
        require_author(actor)
    item = lock_content(content_id, owner_id=None if moderation else actor.pk)
    check_version(item, expected)
    first = False
    event = action
    # match 按动作进入分支，case 后的 if 同时限制允许这个动作的稿件状态。
    match action:
        case "submit" if item.status in {Content.State.DRAFT, Content.State.ARCHIVED}:
            if not item.draft.markdown.strip():
                raise ValidationError({"markdown": "有正文的稿件才能提交发布。"})
            # The private scheduler verifies its dedicated account before setting scheduled.
            if not scheduled and requires_review("review_required"):
                item.status = Content.State.PENDING
                item.review_note = ""
            else:
                first = publish_revision(item)
                event = "publish"
        case "approve" if item.status == Content.State.PENDING:
            first = publish_revision(item)
        case "return" if item.status == Content.State.PENDING:
            if not note.strip():
                raise ValidationError({"note": "请填写退回原因。"})
            item.status = Content.State.DRAFT
            item.review_note = note.strip()
        case "archive" | "moderator_archive" if item.published_id:
            item.status = Content.State.ARCHIVED
            # Clearing the pointer means later private edits never republish an archive.
            item.published = None
            item.review_note = note.strip()
        case "delete":
            # 软删除只修改状态并撤掉公开指针，版本和审计仍有可追溯的目标。
            item.status = Content.State.DELETED
            item.published = None
        case _:
            raise Conflict("当前状态不支持此操作。")
    item.version += 1
    item.save(
        update_fields=[
            "status",
            "published",
            "published_at",
            "review_note",
            "version",
            "updated_at",
        ]
    )
    audit(actor, f"content.{event}", item.pk)
    if first:
        first_published.send(sender=Content, item=item)
    return item


@transaction.atomic
def add_comment(
    actor, slug: str, body: str, *, reply_to_id: int | None = None
) -> Comment:
    """Create a comment or a reply to a currently public comment on the same work."""
    require_author(actor)
    # 评论入口复用公开查询，未发布和已下架的文章无法接受新评论。
    item = get_object_or_404(public_content(), slug=slug)
    reply_to = None
    if reply_to_id is not None:
        # 与评论编辑、删除和审核使用同一行锁，避免校验后目标又变为不可见。
        reply_to = get_object_or_404(
            Comment.objects.select_for_update(),
            pk=reply_to_id,
            content=item,
            status=Comment.State.APPROVED,
        )
    return Comment.objects.create(
        content=item,
        owner=actor,
        body=body,
        status=comment_write_status(),
        reply_to=reply_to,
    )


def comment_write_status() -> str:
    """Choose the state for a comment that is eligible for immediate publication."""
    return (
        Comment.State.PENDING
        if requires_review("comment_review_required")
        else Comment.State.APPROVED
    )


@transaction.atomic
def edit_comment(actor, comment_id: int, body: str | None) -> Comment:
    require_author(actor)
    comment = get_object_or_404(
        Comment.objects.select_for_update(),
        pk=comment_id,
        owner=actor,
        content_id__in=public_content().values("pk"),
    )
    if body is None:
        comment.delete()
    else:
        comment.body = body
        # 保留隐藏状态，避免作者反复编辑绕过管理员决定。
        if comment.status != Comment.State.HIDDEN:
            comment.status = comment_write_status()
        comment.save(update_fields=["body", "status", "updated_at"])
    return comment


COMMENT_REVIEW_STATES = (Comment.State.APPROVED, Comment.State.HIDDEN)


@transaction.atomic
def moderate_comment(
    actor, comment_id: int, status: str, *, expected_updated_at: str
) -> None:
    """Apply a decision to the exact text and status the moderator opened."""
    if not actor.has_perm("content.moderate_comment"):
        raise PermissionDenied("没有评论审核权限。")
    if status not in COMMENT_REVIEW_STATES:
        raise ValidationError("当前审核操作无效。")
    # 锁保证比较和写入连在一起。作者修改后时间戳会变化，旧页面不能批准新正文。
    comment = get_object_or_404(Comment.objects.select_for_update(), pk=comment_id)
    if comment.updated_at.isoformat() != expected_updated_at:
        raise Conflict("评论已更新，请重新阅读正文后审核。")
    if comment.status == status:
        return
    comment.status = status
    comment.save(update_fields=["status", "updated_at"])
    audit(actor, f"comment.{status}", comment_id)
