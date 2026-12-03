"""Keep the Markdown image syntax aligned with the guarded media endpoint."""

import re
from uuid import UUID

IMAGE_URL = "/api/v1/media/"
_uuid_path = r"[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}"
_image_path = re.compile(rf"{IMAGE_URL}({_uuid_path})")
# 已清洗 HTML 的图片属性都带引号。只捕获实际 img 标签里的站内 src。
RENDERED_IMAGE_PATH = rf'<img(?:\s+[\w-]+="[^"]*")*?\s+src="({IMAGE_URL}{_uuid_path})"'


def image_url(image_id: UUID) -> str:
    """Return the browser URL without exposing the storage path."""
    return f"{IMAGE_URL}{image_id}"


def read_image_id(path: str) -> UUID | None:
    """Recognize only canonical local asset paths in submitted Markdown."""
    match = _image_path.fullmatch(path)
    return UUID(match[1]) if match else None
