"""Verify isolation, safe retries and public visibility for the reading library."""

import pytest
from django.test import Client

from content.services import create_draft, transition
from engagement.models import LibraryItem

LIBRARY = "/api/v1/me/library"


@pytest.mark.django_db
def test_library_writes_are_independent_and_keep_only_one_row(
    browser: Client, make_account
):
    author = make_account("library-author")
    reviewer = make_account("library-reviewer", is_staff=True, is_superuser=True)
    reader = make_account("library-reader")
    other = make_account("library-other")
    article = create_draft(
        author,
        {
            "kind": "article",
            "title": "阅读清单验收",
            "summary": "公开摘要",
            "markdown": "公开正文",
        },
        submit_for_review=True,
    )
    article = transition(reviewer, article.pk, article.version, "approve")
    entry = f"{LIBRARY}/{article.pk}"
    assert browser.get(entry).status_code == 403
    assert browser.get(LIBRARY).status_code == 403

    browser.force_login(reader)
    browser.get("/_allauth/browser/v1/auth/session")
    headers = {"X-CSRFToken": browser.cookies["csrftoken"].value}
    initial = browser.get(entry)
    assert initial.json() == {"bookmarked": False, "reading": ""}
    assert initial.headers["Cache-Control"] == "no-store"
    assert not LibraryItem.objects.filter(user=reader).exists()
    assert (
        browser.patch(
            entry, {"bookmarked": True}, content_type="application/json"
        ).status_code
        == 403
    )

    def update(**fields):
        return browser.patch(
            entry, fields, content_type="application/json", headers=headers
        )

    for _ in range(2):
        assert update(bookmarked=True).json() == {"bookmarked": True, "reading": ""}
    assert update(reading="later").json() == {"bookmarked": True, "reading": "later"}
    bookmarks = browser.get(LIBRARY, {"view": "bookmarks"}).json()
    assert bookmarks["count"] == 1
    assert bookmarks["results"][0]["content"]["revision"] == {
        "title": "阅读清单验收",
        "summary": "公开摘要",
        "tags": [],
        "cover_url": "",
    }
    assert update(bookmarked=False).json() == {"bookmarked": False, "reading": "later"}
    assert (
        browser.get(LIBRARY, {"view": "reading"}).json()["results"][0]["reading"]
        == "later"
    )
    assert browser.get(LIBRARY, {"view": "bookmarks"}).json()["count"] == 0
    assert update(reading="unknown").status_code == 400
    assert update(reading="finished").json() == {
        "bookmarked": False,
        "reading": "finished",
    }
    assert LibraryItem.objects.filter(user=reader, content=article).count() == 1

    other_session = Client()
    other_session.force_login(other)
    assert other_session.get(entry).json() == {"bookmarked": False, "reading": ""}
    assert other_session.get(LIBRARY, {"view": "reading"}).json()["count"] == 0

    transition(reviewer, article.pk, article.version, "moderator_archive")
    assert browser.get(entry).status_code == 404
    assert update(bookmarked=True).status_code == 404
    assert browser.get(LIBRARY, {"view": "reading"}).json()["count"] == 0
