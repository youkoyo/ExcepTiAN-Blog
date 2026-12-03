"""Exercise the site switch through Django Admin and the real studio endpoints."""

import pytest
from test_site_workflow import API, client_for, draft, moderate, submit

from content.models import AuditRecord, Comment, Content

pytestmark = pytest.mark.django_db
POLICY = "/admin/content/publicationpolicy/1/change/"
STUDIO = f"{API}/studio/contents"


def test_toggle_changes_new_publications_and_revisions(make_account):
    staff = client_for(make_account("publication-staff", is_staff=True))
    editor = client_for(
        make_account("publication-admin", is_superuser=True, is_staff=True)
    )
    writer = client_for(make_account("publication-writer"))
    visitor = client_for()

    pending = submit(writer, draft(writer, title="Original pending"))
    assert pending["status"] == Content.State.PENDING
    assert staff.post(POLICY, {"_save": "Save"}).status_code == 403
    assert editor.get(POLICY).status_code == 200
    assert editor.post(POLICY, {"_save": "Save"}).status_code == 302
    assert visitor.get(f"{API}/contents/{pending['slug']}").status_code == 404

    direct = writer.post(
        STUDIO,
        {
            "kind": "project",
            "title": "Direct project",
            "markdown": "Original public body",
            "submit_for_review": True,
        },
        format="json",
    )
    assert direct.status_code == 201
    project = direct.json()
    assert project["status"] == Content.State.PUBLISHED
    project_url = f"{API}/contents/{project['slug']}"
    assert visitor.get(project_url).status_code == 200
    assert AuditRecord.objects.filter(
        event="content.publish", target_id=str(project["id"])
    ).exists()
    revision = writer.patch(
        f"{STUDIO}/{project['id']}",
        {
            "title": "New public title",
            "version": project["version"],
            "submit_for_review": True,
        },
        format="json",
    )
    assert revision.status_code == 200
    assert revision.json()["status"] == Content.State.PUBLISHED
    assert visitor.get(project_url).json()["revision"]["title"] == "New public title"
    assert (
        submit(writer, draft(writer, title="Direct article"))["status"]
        == Content.State.PUBLISHED
    )

    assert (
        editor.post(POLICY, {"review_required": "on", "_save": "Save"}).status_code
        == 302
    )
    next_item = submit(writer, draft(writer, title="Requires review again"))
    assert next_item["status"] == Content.State.PENDING
    assert visitor.get(f"{API}/contents/{next_item['slug']}").status_code == 404
    assert visitor.get(project_url).status_code == 200


def test_comments_use_their_own_review_switch(make_account):
    editor = client_for(
        make_account("comment-policy-admin", is_superuser=True, is_staff=True)
    )
    reader = client_for(make_account("comment-policy-reader"))
    visitor = client_for()
    article = submit(reader, draft(reader))
    assert moderate(editor, article, "approve").status_code == 302
    comments = f"{API}/contents/{article['slug']}/comments"
    pending = reader.post(comments, {"body": "Old pending"}, format="json")
    assert pending.json()["status"] == Comment.State.PENDING

    assert (
        editor.post(POLICY, {"review_required": "on", "_save": "Save"}).status_code
        == 302
    )
    assert (
        submit(reader, draft(reader, title="Article still requires review"))["status"]
        == Content.State.PENDING
    )
    direct = reader.post(comments, {"body": "New comment"}, format="json")
    assert direct.status_code == 201
    item = direct.json()
    assert item["status"] == Comment.State.APPROVED
    assert visitor.get(comments).json()["count"] == 1
    endpoint = f"{API}/comments/{item['id']}"
    assert (
        reader.patch(endpoint, {"body": "Public edit"}, format="json").json()["status"]
        == Comment.State.APPROVED
    )
    assert visitor.get(comments).json()["results"][0]["body"] == "Public edit"

    version = Comment.objects.get(pk=item["id"]).updated_at.isoformat()
    assert (
        editor.post(
            f"/admin/content/comment/{item['id']}/moderate/",
            {"action": "hidden", "version": version},
        ).status_code
        == 302
    )
    for body in ("Hidden first edit", "Hidden second edit"):
        updated = reader.patch(endpoint, {"body": body}, format="json")
        assert updated.json()["status"] == Comment.State.HIDDEN
    assert visitor.get(comments).json()["count"] == 0

    assert (
        editor.post(
            POLICY, {"comment_review_required": "on", "_save": "Save"}
        ).status_code
        == 302
    )
    assert (
        reader.post(comments, {"body": "Review restored"}, format="json").json()[
            "status"
        ]
        == Comment.State.PENDING
    )
    assert (
        submit(reader, draft(reader, title="Articles publish directly"))["status"]
        == Content.State.PUBLISHED
    )
