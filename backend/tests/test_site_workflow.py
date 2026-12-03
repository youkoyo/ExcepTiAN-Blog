"""Verify revision visibility, ownership, moderation, and recommendation contracts."""

import pytest
from django.contrib.auth.models import Group, Permission
from rest_framework.test import APIClient

from content.models import AuditRecord, Comment, Content, Revision, Tag
from engagement.models import UserInterest

API = "/api/v1"
pytestmark = pytest.mark.django_db


def client_for(user=None) -> APIClient:
    # force_login 直接创建测试会话，让这里专注于登录后的内容权限和流程。
    client = APIClient()
    if user:
        client.force_login(user)
    return client


def draft(api, title="中文检索教程", text="## 安全正文\n\n<script>不可执行</script>"):
    response = api.post(
        API + "/studio/contents",
        {"kind": "article", "title": title, "markdown": text},
        format="json",
    )
    assert response.status_code == 201, response.content
    return response.json()


def submit(api, item):
    response = api.post(
        f"{API}/studio/contents/{item['id']}/transitions",
        {"action": "submit", "version": item["version"]},
        format="json",
    )
    assert response.status_code == 200, response.content
    return response.json()


def moderate(client, item, action, note=""):
    # 发布测试按真实后台地址提交审核，与浏览器表单一样携带版本和审核说明。
    return client.post(
        f"/admin/content/content/{item['id']}/moderate/",
        {"action": action, "version": item["version"], "note": note},
    )


def test_create_and_submit_waits_for_moderation(make_account):
    owner = make_account("direct-submit")
    author = client_for(owner)
    editor = client_for(make_account("direct-editor", is_staff=True, is_superuser=True))
    visitor = client_for()
    response = author.post(
        f"{API}/studio/contents",
        {
            "kind": "article",
            "title": "直接投稿",
            "markdown": "**已经完成的正文**",
            "submit_for_review": True,
        },
        format="json",
    )
    assert response.status_code == 201, response.content
    item = response.json()
    assert item["status"] == Content.State.PENDING
    assert item["public"] is False
    assert Content.objects.filter(owner=owner).count() == 1
    assert visitor.get(f"{API}/contents/{item['slug']}").status_code == 404
    assert moderate(editor, item, "approve").status_code == 302
    assert visitor.get(f"{API}/contents/{item['slug']}").status_code == 200


def test_invalid_direct_submission_rolls_back_new_draft(make_account):
    owner = make_account("invalid-submission")
    response = client_for(owner).post(
        f"{API}/studio/contents",
        {
            "kind": "article",
            "title": "正文为空",
            "markdown": " \n ",
            "submit_for_review": True,
        },
        format="json",
    )
    assert response.status_code == 400
    assert "markdown" in response.json()["errors"]
    assert not Content.objects.filter(owner=owner).exists()
    assert not Revision.objects.filter(content__owner=owner).exists()
    assert not AuditRecord.objects.filter(actor=owner).exists()


def test_review_feedback_preserves_the_item_until_a_valid_action(browser, make_account):
    author = client_for(make_account("review-owner"))
    editor = make_account("review-staff", is_staff=True)
    editor.user_permissions.add(
        *Permission.objects.filter(
            content_type__app_label="content",
            codename__in=["view_content", "moderate_content"],
        )
    )
    browser.force_login(editor)
    item = submit(author, draft(author))
    page = f"/admin/content/content/{item['id']}/change/"
    action_url = f"/admin/content/content/{item['id']}/moderate/"
    assert browser.get(page).status_code == 200
    data = {"action": "return", "version": item["version"]}
    assert browser.post(action_url, data).status_code == 403
    headers = {"X-CSRFToken": browser.cookies["csrftoken"].value}
    without_note = browser.post(action_url, data, headers=headers, follow=True)
    assert "请填写退回原因。" in without_note.content.decode()
    assert Content.objects.get(pk=item["id"]).status == Content.State.PENDING

    data.update(action="approve")
    assert browser.post(action_url, data, headers=headers).status_code == 302
    stale = browser.post(action_url, data, headers=headers, follow=True)
    assert "版本已更新，请重新加载编辑页。" in stale.content.decode()
    assert Content.objects.get(pk=item["id"]).status == Content.State.PUBLISHED
    assert (
        AuditRecord.objects.filter(
            actor=editor, event="content.approve", target_id=str(item["id"])
        ).count()
        == 1
    )


def test_edit_can_submit_atomically_and_preserve_public_version(make_account):
    owner = make_account("revision-submit")
    author = client_for(owner)
    editor = client_for(
        make_account("revision-editor", is_staff=True, is_superuser=True)
    )
    item = submit(author, draft(author, title="已公开标题"))
    assert moderate(editor, item, "approve").status_code == 302
    path = f"{API}/studio/contents/{item['id']}"
    public_path = f"{API}/contents/{item['slug']}"
    published = author.get(path).json()
    changes = {
        "version": published["version"],
        "title": "新修订",
        "submit_for_review": True,
    }
    response = author.patch(path, changes, format="json")
    assert response.status_code == 200
    revised = response.json()
    assert revised["status"] == Content.State.PENDING
    assert revised["revision"]["title"] == "新修订"
    assert client_for().get(public_path).json()["revision"]["title"] == "已公开标题"

    changes.update(version=revised["version"], title="失败的修订", markdown=" ")
    assert author.patch(path, changes, format="json").status_code == 400
    assert author.get(path).json() == revised
    assert not Revision.objects.filter(
        content__owner=owner, title="失败的修订"
    ).exists()


def test_public_version_changes_only_after_admin_approval(make_account):
    owner = make_account("writer")
    other = make_account("other")
    editor = make_account("editor", is_staff=True, is_superuser=True)
    author, stranger, admin, visitor = (
        client_for(user) for user in (owner, other, editor, None)
    )
    item = draft(author)
    public_path = f"{API}/contents/{item['slug']}"
    studio_path = f"{API}/studio/contents/{item['id']}"
    assert visitor.get(public_path).status_code == 404
    assert stranger.get(studio_path).status_code == 404
    assert (
        stranger.patch(
            studio_path,
            {"version": item["version"], "title": "非法修改"},
            format="json",
        ).status_code
        == 404
    )
    assert moderate(admin, submit(author, item), "approve").status_code == 302
    published = visitor.get(public_path).json()
    assert "<script>" not in published["revision"]["html"]
    assert published["revision"]["headings"][0]["title"] == "安全正文"
    assert (
        visitor.get(API + "/contents", {"type": "article", "q": "中文检索"}).json()[
            "count"
        ]
        == 1
    )
    assert item["slug"] in visitor.get("/rss.xml").content.decode()
    assert item["slug"] in visitor.get("/sitemap.xml").content.decode()

    current = author.get(studio_path).json()
    change = {"version": current["version"], "title": "改进后的检索教程"}
    saved = author.patch(studio_path, change, format="json")
    assert saved.status_code == 200
    assert author.patch(studio_path, change, format="json").status_code == 409
    assert visitor.get(public_path).json()["revision"]["title"] == "中文检索教程"
    proposal = submit(author, saved.json())
    assert moderate(admin, proposal, "return", "补充结果").status_code == 302
    revised = author.get(studio_path).json()
    assert revised["review_note"] == "补充结果"
    assert moderate(admin, submit(author, revised), "approve").status_code == 302
    assert visitor.get(public_path).json()["revision"]["title"] == "改进后的检索教程"
    last_version = author.get(studio_path).json()["version"]
    assert (
        author.post(
            studio_path + "/transitions",
            {"action": "archive", "version": last_version},
            format="json",
        ).status_code
        == 200
    )
    assert visitor.get(public_path).status_code == 404
    assert item["slug"] not in visitor.get("/rss.xml").content.decode()
    assert (
        visitor.get(API + "/missing")
        .headers["Content-Type"]
        .startswith("application/json")
    )


def test_comments_library_and_admin_roles(make_account):
    user = make_account("reader")
    editor = make_account("editor", is_staff=True)
    staff = make_account("moderator", is_staff=True, is_superuser=True)
    reader, editor_client, admin, visitor = (
        client_for(account) for account in (user, editor, staff, None)
    )
    doc = submit(reader, draft(reader))
    moderate(admin, doc, "approve")
    comments = f"{API}/contents/{doc['slug']}/comments"
    response = reader.post(comments, {"body": "这条评论待审核"}, format="json")
    assert response.status_code == 201, response.content
    comment_id = response.json()["id"]
    assert visitor.get(comments).json()["count"] == 0
    assert editor_client.get("/admin/content/comment/").status_code == 403
    group = Group.objects.create(name="内容编辑")
    group.permissions.add(
        *Permission.objects.filter(
            codename__in=[
                "view_content",
                "view_comment",
                "moderate_content",
                "moderate_comment",
            ]
        )
    )
    editor.groups.add(group)
    assert editor_client.get("/admin/content/comment/").status_code == 200
    assert editor_client.get("/admin/accounts/user/").status_code == 403
    assert reader.get("/admin/").status_code == 302
    assert (
        editor_client.patch(
            f"{API}/comments/{comment_id}", {"body": "跨账号"}, format="json"
        ).status_code
        == 404
    )
    review = f"/admin/content/comment/{comment_id}/moderate/"
    version = Comment.objects.get(pk=comment_id).updated_at.isoformat()
    editor_client.post(review, {"action": "approved", "version": version})
    assert visitor.get(comments).json()["count"] == 1
    version = Comment.objects.get(pk=comment_id).updated_at.isoformat()
    assert (
        reader.patch(
            f"{API}/comments/{comment_id}", {"body": "作者已修改"}, format="json"
        ).status_code
        == 200
    )
    assert visitor.get(comments).json()["count"] == 0
    stale = editor_client.post(
        review, {"action": "approved", "version": version}, follow=True
    )
    assert "评论已更新，请重新阅读正文后审核。" in stale.content.decode()
    assert visitor.get(comments).json()["count"] == 0
    version = Comment.objects.get(pk=comment_id).updated_at.isoformat()
    editor_client.post(review, {"action": "approved", "version": version})
    version = Comment.objects.get(pk=comment_id).updated_at.isoformat()
    editor_client.post(review, {"action": "hidden", "version": version})
    assert visitor.get(comments).json()["count"] == 0
    assert (
        AuditRecord.objects.filter(
            event="comment.hidden", actor=editor, target_id=str(comment_id)
        ).count()
        == 1
    )
    editor.groups.remove(group)
    assert editor_client.post(review, {"action": "approved"}).status_code == 404

    path = f"{API}/me/library/{doc['id']}"
    assert reader.patch(path, {"bookmarked": True}, format="json").status_code == 200
    assert reader.patch(path, {"reading": "later"}, format="json").status_code == 200
    assert reader.patch(path, {"bookmarked": False}, format="json").status_code == 200
    assert reader.get(API + "/me/library", {"view": "reading"}).json()["count"] == 1
    assert reader.get(API + "/me/library", {"view": "bookmarks"}).json()["count"] == 0
    assert (
        editor_client.get(API + "/me/library", {"view": "reading"}).json()["count"] == 0
    )

    user.is_active = False
    user.save(update_fields=["is_active"])
    assert reader.get(API + "/studio/contents").status_code == 403


def test_search_topics_separate_accounts_and_clearing_falls_back(make_account):
    owner = make_account("author")
    another = make_account("another")
    third = make_account("third")
    staff = make_account("moderator", is_staff=True, is_superuser=True)
    author, reader_a, reader_b, admin = (
        client_for(account) for account in (owner, another, third, staff)
    )
    author.patch(API + "/me/preferences", {"personalized": True}, format="json")
    for label in ("Django", "PostgreSQL"):
        tag = Tag.objects.create(name=label, slug=label.lower())
        created = author.post(
            API + "/studio/contents",
            {
                "kind": "article",
                "title": label + " 发布实践",
                "markdown": "## 正文",
                "tags": [tag.id],
            },
            format="json",
        )
        assert created.status_code == 201, created.content
        moderate(admin, submit(author, created.json()), "approve")
        assert UserInterest.objects.get(user=owner, tag=tag).score == 2
    for label, client in (("Django", reader_a), ("PostgreSQL", reader_b)):
        client.patch(API + "/me/preferences", {"personalized": True}, format="json")
        assert (
            client.patch(
                API + "/me/profile", {"display_name": label}, format="json"
            ).status_code
            == 200
        )
        assert client.get(API + "/me/profile").json()["display_name"] == label
        assert (
            client.get(API + "/contents", {"q": label, "tag": label.lower()}).json()[
                "count"
            ]
            == 1
        )
        pick = client.get(API + "/me/recommendations").json()[0]
        assert pick["content"]["revision"]["title"].startswith(label)
        assert label in pick["reason"]
    assert reader_a.delete(API + "/me/interests").status_code == 204
    assert reader_a.get(API + "/me/recommendations").json()[0]["reason"] == "近期发布"
    assert (
        reader_b.patch(
            API + "/me/preferences", {"personalized": False}, format="json"
        ).status_code
        == 200
    )
    assert reader_b.get(API + "/me/recommendations").json()[0]["reason"] == "近期发布"
    assert Content.objects.filter(status=Content.State.PUBLISHED).count() == 2
    assert all(
        result["content"]["author"] != f"读者 {owner.pk}"
        for result in author.get(API + "/me/recommendations").json()
    )
