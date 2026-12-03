"""Check the operator editor, public identity and downstream model settings."""

from io import BytesIO

import pytest
from django.core.files.uploadedfile import SimpleUploadedFile
from django.urls import reverse
from PIL import Image
from test_site_workflow import client_for

from assistant.editorial import configure_identity
from assistant.identity import read_agent_persona, with_agent_persona


@pytest.mark.django_db
def test_admin_profiles_agent_before_any_publication(settings, tmp_path, make_account):
    settings.MEDIA_ROOT = tmp_path
    visitor = client_for()
    identity_url = "/api/v1/assistant/identity"
    assert visitor.get(identity_url).status_code == 404
    desk = configure_identity()
    public_url = f"/api/v1/authors/{desk.author.public_id}"
    assert visitor.get(public_url).json()["article_count"] == 0
    prior_avatar = visitor.get(identity_url).json()["avatar_url"]
    assert visitor.get(prior_avatar).status_code == 200
    editor = client_for(
        make_account("identity-admin", is_staff=True, is_superuser=True)
    )
    admin_url = reverse("admin:assistant_editorialdesk_change", args=[desk.pk])
    assert (
        client_for(make_account("identity-member")).post(admin_url, {}).status_code
        == 302
    )

    with BytesIO() as buffer:
        Image.new("RGB", (24, 24), "blue").save(buffer, format="PNG")
        avatar = SimpleUploadedFile("agent.png", buffer.getvalue())
    fields = {
        "display_name": "小榕",
        "bio": "站内 AI 编辑",
        "welcome_message": "今天想读点什么？",
        "github_url": "https://github.com/example",
        "bilibili": "https://space.bilibili.com/42",
        "daily_at": "09:00",
        "search_query": desk.search_query,
        "instructions": desk.instructions,
        "item_limit": desk.item_limit,
        "persona": "导入后将被替换",
    }
    rejected = editor.post(
        admin_url,
        {**fields, "persona_upload": SimpleUploadedFile("bad.md", b"\xff")},
        format="multipart",
    )
    assert rejected.status_code == 200
    assert "文件必须使用 UTF-8" in rejected.content.decode()
    assert visitor.get(identity_url).json()["display_name"] == desk.display_name

    character = "## 风格\n用短句介绍有证据的技术细节。"
    response = editor.post(
        admin_url,
        {
            **fields,
            "avatar_upload": avatar,
            "persona_upload": SimpleUploadedFile("agent.md", character.encode()),
        },
        format="multipart",
    )
    assert response.status_code == 302, response.context["adminform"].form.errors
    public = visitor.get(identity_url).json()
    profile = visitor.get(public_url).json()
    assert public == {
        "public_id": str(desk.author.public_id),
        "display_name": "小榕",
        "avatar_url": profile["avatar_url"],
        "welcome_message": "今天想读点什么？",
    }
    assert public["avatar_url"] != prior_avatar
    assert visitor.get(public["avatar_url"]).status_code == 200
    assert visitor.get(prior_avatar).status_code == 404
    assert profile["bio"] == "站内 AI 编辑"
    assert profile["is_agent"] is True
    assert profile["github_url"] == fields["github_url"]
    assert profile["social_links"]["bilibili"] == "https://space.bilibili.com/42"
    desk.refresh_from_db()
    assert desk.persona == character and not desk.enabled
    instructions = with_agent_persona("固定权限", read_agent_persona())
    assert instructions.startswith("固定权限")
    assert "站内公开名称：小榕" in instructions
    assert instructions.endswith(character)
