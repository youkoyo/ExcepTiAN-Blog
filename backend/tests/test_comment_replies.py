"""Verify comment replies from the public API and the moderation service."""

import pytest
from test_site_workflow import API, client_for, draft, moderate, submit

from content.models import Comment, PublicationPolicy
from content.services import moderate_comment
from engagement.models import Profile

pytestmark = pytest.mark.django_db


def test_comment_reply_permissions_and_moderation(make_account):
    article_author = make_account("reply-article-author")
    reader = make_account("reply-reader")
    reviewer = make_account("reply-reviewer", is_staff=True, is_superuser=True)
    author_client, reader_client, admin, visitor = (
        client_for(user) for user in (article_author, reader, reviewer, None)
    )
    Profile.objects.create(user=article_author, display_name="原评论作者")
    article, other_article = (
        submit(author_client, draft(author_client, title=title))
        for title in ("讨论区", "另一个讨论区")
    )
    for item in (article, other_article):
        assert moderate(admin, item, "approve").status_code == 302
    url = f"{API}/contents/{article['slug']}/comments"
    other_url = f"{API}/contents/{other_article['slug']}/comments"

    original = author_client.post(url, {"body": "原评论"}, format="json").json()
    original_id = original["id"]
    assert original["reply_to"] is None
    payload = {"body": "这是一条回复", "reply_to_id": original_id}
    assert visitor.post(url, payload, format="json").status_code == 403
    assert reader_client.post(url, payload, format="json").status_code == 404

    def review(comment_id: int, state: str) -> None:
        comment = Comment.objects.get(pk=comment_id)
        moderate_comment(
            reviewer,
            comment_id,
            state,
            expected_updated_at=comment.updated_at.isoformat(),
        )

    review(original_id, Comment.State.APPROVED)
    assert reader_client.post(other_url, payload, format="json").status_code == 404
    response = reader_client.post(url, payload, format="json")
    assert response.status_code == 201
    reply = response.json()
    reply_id = reply["id"]
    reference = {"id": original_id, "author": "原评论作者", "excerpt": "原评论"}
    assert reply["reply_to"] == reference
    assert reply["status"] == Comment.State.PENDING
    assert [item["id"] for item in visitor.get(url).json()["results"]] == [original_id]

    review(reply_id, Comment.State.APPROVED)
    assert visitor.get(url).json()["results"][0]["reply_to"] == reference

    # 自动发布也允许回复另一条已公开的回复。
    PublicationPolicy.objects.update_or_create(
        pk=1, defaults={"comment_review_required": False}
    )
    nested = reader_client.post(
        url, {"body": "继续讨论", "reply_to_id": reply_id}, format="json"
    )
    assert nested.status_code == 201
    assert nested.json()["status"] == Comment.State.APPROVED
    assert nested.json()["reply_to"]["id"] == reply_id

    review(original_id, Comment.State.HIDDEN)
    assert reader_client.post(url, payload, format="json").status_code == 404
    listed = {item["id"]: item for item in visitor.get(url).json()["results"]}
    assert original_id not in listed
    assert listed[reply_id]["reply_to"] is None
    assert author_client.delete(f"{API}/comments/{original_id}").status_code == 204
    assert Comment.objects.get(pk=reply_id).reply_to_id is None


def test_reply_inbox_profiles_and_deep_links(make_account):
    """Only recipients can read notifications, and deep links honor moderation."""
    author = make_account("inbox-article-author", is_staff=True, is_superuser=True)
    reader = make_account("inbox-reader")
    commenter = make_account("inbox-commenter")
    author_client, reader_client, sender, visitor = (
        client_for(user) for user in (author, reader, commenter, None)
    )
    Profile.objects.create(user=reader, display_name="评论读者")
    article = submit(author_client, draft(author_client, title="站内通知测试"))
    assert moderate(author_client, article, "approve").status_code == 302
    PublicationPolicy.objects.update_or_create(
        pk=1, defaults={"comment_review_required": False}
    )
    comments_url = f"{API}/contents/{article['slug']}/comments"
    inbox_url = f"{API}/me/comment-replies"
    original = reader_client.post(
        comments_url, {"body": "第一行\n第二行"}, format="json"
    )
    assert original.status_code == 201
    assert original.json()["author_id"] == str(reader.public_id)
    assert visitor.get(f"{API}/authors/{reader.public_id}").json()["article_count"] == 0
    parent_id = original.json()["id"]
    self_reply = reader_client.post(
        comments_url, {"body": "自我补充", "reply_to_id": parent_id}, format="json"
    )
    assert self_reply.status_code == 201
    reply = sender.post(
        comments_url, {"body": "一个具体回复", "reply_to_id": parent_id}, format="json"
    )
    assert reply.status_code == 201
    shown = reply.json()
    assert shown["reply_to"]["excerpt"] == "第一行 第二行"
    assert shown["author_id"] == str(commenter.public_id)
    reply_id = shown["id"]

    focused = visitor.get(comments_url, {"focus": parent_id, "page_size": 1}).json()
    assert focused["page"] == 3
    assert focused["results"][0]["id"] == parent_id
    assert visitor.get(inbox_url).status_code == 403
    assert sender.get(inbox_url).json()["count"] == 0
    listing = reader_client.get(inbox_url)
    assert listing["Cache-Control"] == "no-store"
    assert listing.json()["unread_count"] == 1
    assert listing.json()["results"] == [
        {
            "id": reply_id,
            "article_slug": article["slug"],
            "article_title": "站内通知测试",
            "author": shown["author"],
            "excerpt": "一个具体回复",
            "read": False,
            "created_at": shown["created_at"],
        }
    ]
    endpoint = f"{inbox_url}/{reply_id}"
    assert sender.patch(endpoint).status_code == 404
    for _ in range(2):
        assert reader_client.patch(endpoint).status_code == 204
    assert reader_client.get(inbox_url).json()["unread_count"] == 0

    parent = Comment.objects.get(pk=parent_id)
    moderate_comment(
        author,
        parent.pk,
        Comment.State.HIDDEN,
        expected_updated_at=parent.updated_at.isoformat(),
    )
    assert reader_client.get(inbox_url).json()["results"] == []
    assert reader_client.patch(endpoint).status_code == 404
    focused = visitor.get(comments_url, {"focus": parent_id}).json()
    assert all(row["id"] != parent_id for row in focused["results"])
    assert all(row["reply_to"] is None for row in focused["results"])
