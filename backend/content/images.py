"""Validate, normalize and authorize local publication images."""

from io import BytesIO
from threading import BoundedSemaphore
from uuid import UUID

from django.core.files.base import ContentFile
from django.core.files.uploadedfile import UploadedFile
from django.db import transaction
from PIL import Image, ImageOps
from rest_framework.exceptions import Throttled, ValidationError

from engagement.models import Profile

from .models import Content, ImageAsset
from .search import public_comments, public_content

MAX_UPLOAD_BYTES = 5 * 1024 * 1024
MAX_UPLOADS_PER_AUTHOR = 200
MAX_INLINE_IMAGES = 16
# 先限制压缩文件体积，再限制解码后的像素与并发。每个进程最多同时处理两张图。
_encoding_slots = BoundedSemaphore(2)


def encode_image(upload: UploadedFile) -> bytes:
    """Decode one raster image and write clean WebP without source metadata."""
    if upload.size > MAX_UPLOAD_BYTES:
        raise ValidationError({"file": "单张图片不能超过 5 MB。"})
    if not _encoding_slots.acquire(blocking=False):
        raise Throttled(wait=2)
    try:
        # formats 按实际内容识别，文件名和浏览器声明的 MIME 不参与判断。
        with Image.open(upload, formats=("JPEG", "PNG", "WEBP")) as source:
            if source.width * source.height > 12_000_000:
                raise ValidationError({"file": "图片不能超过 1200 万像素。"})
            if getattr(source, "n_frames", 1) != 1:
                raise ValidationError({"file": "请选择静态图片。"})
            image = ImageOps.exif_transpose(source)
            image.thumbnail((1920, 1920), Image.Resampling.LANCZOS)
            pixels = image.convert("RGBA" if image.has_transparency_data else "RGB")
            # 新图只携带像素，去除拍摄地点等元数据。
            pixels.info.clear()
            with BytesIO() as output:
                pixels.save(output, format="WEBP", quality=82)
                if output.tell() > MAX_UPLOAD_BYTES:
                    raise ValidationError({"file": "压缩后的图片仍超过 5 MB。"})
                return output.getvalue()
    except (OSError, ValueError, SyntaxError, Image.DecompressionBombError) as exc:
        raise ValidationError(
            {"file": "请选择有效的 JPEG、PNG 或 WebP 图片。"}
        ) from exc
    finally:
        _encoding_slots.release()


def save_image(owner, upload: UploadedFile) -> ImageAsset:
    """Store one upload under the authenticated author and a generated key."""
    return save_encoded_image(owner, encode_image(upload))


def save_encoded_image(owner, encoded: bytes) -> ImageAsset:
    """Persist WebP bytes already produced by encode_image under the owner's quota."""
    asset = ImageAsset(owner=owner)
    try:
        with transaction.atomic():
            # 存储配额在账号行锁下检查，两个并发上传不能同时占用最后一个名额。
            owner.__class__.objects.select_for_update().only("pk").get(pk=owner.pk)
            if ImageAsset.objects.filter(owner=owner).count() >= MAX_UPLOADS_PER_AUTHOR:
                raise ValidationError({"file": "已达到账号的图片上传上限。"})
            asset.file.save(f"{asset.pk}.webp", ContentFile(encoded), save=False)
            asset.save(force_insert=True)
    except Exception:
        if asset.file.name:
            # 文件系统独立于数据库。事务失败时显式删除已写入的文件。
            asset.file.delete(save=False)
        raise
    return asset


def validate_image_references(
    owner_id: int, inline_ids: set[UUID], cover_id: UUID | None = None
) -> set[UUID]:
    """Verify every reference against the writer before saving a revision."""
    if len(inline_ids) > MAX_INLINE_IMAGES:
        raise ValidationError({"markdown": "正文最多使用 16 张不同的图片。"})
    image_ids = inline_ids | {cover_id} if cover_id else inline_ids
    owned = set(
        ImageAsset.objects.filter(pk__in=image_ids, owner_id=owner_id).values_list(
            "pk", flat=True
        )
    )
    if cover_id is not None and cover_id not in owned:
        raise ValidationError({"cover_image_id": "封面图片不可用，请重新上传。"})
    if inline_ids - owned:
        raise ValidationError({"markdown": "正文中有不可用的图片，请重新上传。"})
    return image_ids


def can_read_image(user, asset: ImageAsset) -> bool:
    """Use existing publication visibility and a narrowly scoped reviewer check."""
    if user.is_authenticated and user.is_active:
        if asset.owner_id == user.pk:
            return True
        if (
            user.is_staff
            and user.has_perm("content.moderate_content")
            and (
                user.has_perm("content.view_content")
                or user.has_perm("content.change_content")
            )
            and Content.objects.filter(
                status=Content.State.PENDING, draft__images=asset
            ).exists()
        ):
            return True
    works = public_content()
    if works.filter(published__images=asset).exists():
        return True
    # 上传未保存时仍只有本人可读。取消头像或主页下线后停止公开读取。
    avatar = Profile.objects.filter(
        avatar=asset, user_id=asset.owner_id, user__is_active=True
    )
    # Agent 的公开主页在首篇文章发布前就可访问，头像沿用同一可见范围。
    return avatar.exists() and (
        works.filter(owner_id=asset.owner_id).exists()
        or avatar.filter(user__editorialdesk__pk=1).exists()
        # 只参与评论的用户也可展示头像，前提是仍有公开内容下的已通过评论。
        or public_comments().filter(owner_id=asset.owner_id).exists()
    )
