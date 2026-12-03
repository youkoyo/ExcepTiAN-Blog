"""Read only one small image URL for the visible archive page."""

from collections.abc import Sequence

from django.db.models import CharField, F, Func, Value

from .image_paths import RENDERED_IMAGE_PATH
from .models import Content, Revision


def add_inline_previews(entries: Sequence[Content]) -> None:
    """Attach the first published inline image to entries without an explicit cover."""
    candidates = [entry for entry in entries if not entry.published.cover_image_id]
    if not candidates:
        return
    # 在分页后只查本页候选的公开修订。PostgreSQL 负责提取 URL，不把整篇 HTML 交给列表。
    paths = dict(
        Revision.objects.filter(pk__in=[entry.published_id for entry in candidates])
        .annotate(
            first_image=Func(
                F("html"),
                Value(RENDERED_IMAGE_PATH),
                function="SUBSTRING",
                output_field=CharField(),
            )
        )
        .values_list("pk", "first_image")
    )
    for entry in candidates:
        entry.inline_image_url = paths.get(entry.published_id) or ""
