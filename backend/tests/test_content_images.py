"""Exercise upload, image sanitization and publication visibility via HTTP."""

from io import BytesIO

import pytest
from django.contrib.auth.models import Permission
from django.core.files.uploadedfile import SimpleUploadedFile
from PIL import Image
from test_site_workflow import API, client_for, draft, moderate, submit

from content import services
from content.models import Comment, ImageAsset

pytestmark = pytest.mark.django_db
UPLOAD = f"{API}/studio/images"
STUDIO = f"{API}/studio/contents"


@pytest.fixture(autouse=True)
def isolated_media(settings, tmp_path):
    # 测试生成的文件不能进入站点正在使用的媒体目录。
    settings.MEDIA_ROOT = tmp_path


def png(color: str) -> SimpleUploadedFile:
    with BytesIO() as buffer:
        Image.new("RGB", (32, 18), color).save(buffer, "PNG")
        return SimpleUploadedFile("example.png", buffer.getvalue(), "image/png")


def upload(client, color: str) -> dict:
    response = client.post(UPLOAD, {"file": png(color)}, format="multipart")
    assert response.status_code == 201, response.content
    return response.json()


def test_comment_only_avatar_follows_comment_visibility(make_account):
    """A commenter with no published work can still have a public byline."""
    author = client_for(make_account("comment-article-author"))
    reader_account = make_account("comment-avatar-owner")
    reader = client_for(reader_account)
    admin = make_account("comment-avatar-reviewer", is_staff=True, is_superuser=True)
    visitor = client_for()
    article = submit(author, draft(author))
    assert moderate(client_for(admin), article, "approve").status_code == 302

    avatar = upload(reader, "green")
    assert (
        reader.patch(
            f"{API}/me/profile",
            {"display_name": "留言读者", "avatar_id": avatar["id"]},
            format="json",
        ).status_code
        == 200
    )
    comments = f"{API}/contents/{article['slug']}/comments"
    response = reader.post(comments, {"body": "感谢分享"}, format="json")
    assert response.status_code == 201
    entry = response.json()
    assert entry["author_avatar_url"] == avatar["url"]
    assert entry["created_at"]
    assert visitor.get(comments).json()["count"] == 0
    assert visitor.get(avatar["url"]).status_code == 404

    for state in (Comment.State.APPROVED, Comment.State.HIDDEN):
        comment = Comment.objects.get(pk=entry["id"])
        services.moderate_comment(
            admin, comment.pk, state, expected_updated_at=comment.updated_at.isoformat()
        )
        listed = visitor.get(comments).json()["results"]
        if state == Comment.State.APPROVED:
            assert listed == [
                {
                    **entry,
                    "status": state,
                    "mine": False,
                    "author_id": str(reader_account.public_id),
                }
            ]
            assert listed[0]["author"] == "留言读者"
            assert visitor.get(avatar["url"]).status_code == 200
        else:
            assert listed == []
            assert visitor.get(avatar["url"]).status_code == 404


def test_upload_validation_and_owner_scoping(make_account):
    author = client_for(make_account("image-owner"))
    stranger = client_for(make_account("image-stranger"))
    visitor = client_for()
    assert visitor.post(UPLOAD, {"file": png("red")}).status_code == 403
    bad_file = SimpleUploadedFile("invalid.png", b"<svg />", "image/png")
    assert author.post(UPLOAD, {"file": bad_file}).status_code == 400
    assert not ImageAsset.objects.exists()

    image = upload(author, "blue")
    response = author.get(image["url"])
    assert response.headers["Cache-Control"] == "no-store"
    assert response.headers["Content-Type"] == "image/webp"
    with Image.open(BytesIO(response.content)) as encoded:
        assert encoded.size == (32, 18)
    assert stranger.get(image["url"]).status_code == 404

    leaked = stranger.post(
        STUDIO,
        {"kind": "article", "title": "陌生稿件", "cover_image_id": image["id"]},
        format="json",
    )
    assert leaked.status_code == 400
    errors = stranger.post(
        f"{API}/studio/preview",
        {"markdown": f"![引用他人图片]({image['url']})"},
        format="json",
    )
    assert errors.status_code == 400


def test_images_follow_the_approved_revision(make_account):
    author = client_for(make_account("image-writer"))
    reviewer = make_account("image-reviewer", is_staff=True)
    reviewer.user_permissions.add(
        *Permission.objects.filter(
            content_type__app_label="content",
            codename__in=["view_content", "moderate_content"],
        )
    )
    editor, visitor = client_for(reviewer), client_for()
    first, inline = upload(author, "red"), upload(author, "blue")
    body = f"![正文图片]({inline['url']})\n\n![外站图片](https://example.com/a.jpg)"
    response = author.post(
        STUDIO,
        {
            "kind": "article",
            "title": "图片审核测试",
            "cover_image_id": first["id"],
            "markdown": body,
            "submit_for_review": True,
        },
        format="json",
    )
    assert response.status_code == 201, response.content
    item = response.json()
    assert item["revision"]["cover_url"] == first["url"]
    review = editor.get(f"/admin/content/content/{item['id']}/change/")
    assert first["url"] in review.content.decode()
    for asset in (first, inline):
        assert visitor.get(asset["url"]).status_code == 404
        assert editor.get(asset["url"]).status_code == 200
    assert moderate(editor, item, "approve").status_code == 302

    public = f"{API}/contents/{item['slug']}"
    revision = visitor.get(public).json()["revision"]
    assert revision["cover_url"] == first["url"]
    assert f'src="{inline["url"]}"' in revision["html"]
    assert 'alt="正文图片"' in revision["html"]
    assert "https://example.com/a.jpg" not in revision["html"]
    assert visitor.get(inline["url"]).status_code == 200
    draft = f"{STUDIO}/{item['id']}"
    second = upload(author, "green")
    response = author.patch(
        draft,
        {
            "version": author.get(draft).json()["version"],
            "cover_image_id": second["id"],
            "submit_for_review": True,
        },
        format="json",
    )
    assert response.status_code == 200, response.content
    assert visitor.get(first["url"]).status_code == 200
    assert visitor.get(second["url"]).status_code == 404
    assert moderate(editor, response.json(), "approve").status_code == 302
    assert visitor.get(public).json()["revision"]["cover_url"] == second["url"]
    assert visitor.get(first["url"]).status_code == 404
    assert visitor.get(second["url"]).status_code == 200
    current = author.get(draft).json()
    assert moderate(editor, current, "moderator_archive").status_code == 302
    assert visitor.get(second["url"]).status_code == 404
    assert visitor.get(inline["url"]).status_code == 404


@pytest.mark.parametrize("kind", ["article", "project"])
def test_archive_uses_first_public_inline_image_when_cover_is_absent(
    make_account, kind
):
    author = client_for(make_account("archive-image-writer"))
    reviewer = client_for(
        make_account("archive-image-editor", is_superuser=True, is_staff=True)
    )
    visitor = client_for()
    cover, first, second = [upload(author, color) for color in ("red", "blue", "green")]
    draft = author.post(
        STUDIO,
        {
            "kind": kind,
            "title": "归档缩略图",
            "markdown": (
                f'正文示例：`<img src="{second["url"]}">`\n\n'
                f"![第一张]({first['url']})\n\n![第二张]({second['url']})"
            ),
            "submit_for_review": True,
        },
        format="json",
    ).json()

    def rows():
        response = visitor.get(f"{API}/contents", {"type": kind})
        assert response.status_code == 200
        return response.json()["results"]

    assert rows() == []
    assert moderate(reviewer, draft, "approve").status_code == 302
    original = rows()[0]
    assert original["inline_image_url"] == first["url"]
    assert "html" not in original["revision"]
    endpoint = f"{STUDIO}/{draft['id']}"
    revised = author.patch(
        endpoint,
        {
            "version": author.get(endpoint).json()["version"],
            "cover_image_id": cover["id"],
            "markdown": f"![改稿图片]({second['url']})",
            "submit_for_review": True,
        },
        format="json",
    ).json()
    assert rows()[0]["inline_image_url"] == first["url"]
    assert moderate(reviewer, revised, "approve").status_code == 302
    with_cover = rows()[0]
    assert with_cover["revision"]["cover_url"] == cover["url"]
    assert with_cover["inline_image_url"] == ""
