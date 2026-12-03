"""Verify that browser search results affect only the opted-in reader."""

import pytest
from django.test import Client

from content.models import Tag
from content.services import create_draft, transition
from engagement.models import Profile, UserInterest

SEARCH_INTERESTS = "/api/v1/me/interests/search"
INTERESTS = "/api/v1/me/interests"
RECOMMENDATIONS = "/api/v1/me/recommendations"


@pytest.mark.django_db
def test_search_results_feed_personalized_recommendations(
    browser: Client, make_account
):
    first = make_account("recommend-first")
    second = make_account("recommend-second")
    writer = make_account("recommend-writer")
    reviewer = make_account("recommend-reviewer", is_staff=True, is_superuser=True)
    alpha = Tag.objects.create(name="Python", slug="python-recommend")
    beta = Tag.objects.create(name="数据库", slug="database-recommend")
    private_topic = Tag.objects.create(name="草稿标签", slug="draft-recommend")

    def make_draft(tag: Tag):
        return create_draft(
            writer,
            {
                "kind": "article",
                "title": tag.name,
                "markdown": "用于验证推荐的公开正文",
                "tags": [tag],
            },
            submit_for_review=True,
        )

    first_item, second_item, pending = [
        make_draft(tag) for tag in (alpha, beta, private_topic)
    ]
    for item in (first_item, second_item):
        transition(reviewer, item.pk, item.version, "approve")

    def report(client: Client, ids: list[int], headers: dict | None = None):
        return client.post(
            SEARCH_INTERESTS,
            {"content_ids": ids},
            content_type="application/json",
            headers=headers,
        )

    assert report(browser, [first_item.pk]).status_code == 403
    browser.force_login(first)
    browser.get("/_allauth/browser/v1/auth/session")
    headers = {"X-CSRFToken": browser.cookies["csrftoken"].value}
    assert report(browser, [first_item.pk]).status_code == 403
    assert report(browser, [first_item.pk], headers).status_code == 204
    assert not UserInterest.objects.filter(user=first).exists()

    Profile.objects.create(user=first, personalized=True)
    Profile.objects.create(user=second, personalized=True)
    assert report(browser, [first_item.pk] * 4, headers).status_code == 400
    assert (
        report(browser, [first_item.pk, first_item.pk, pending.pk], headers).status_code
        == 204
    )
    assert list(
        UserInterest.objects.filter(user=first).values_list("tag_id", "score")
    ) == [(alpha.pk, 1)]

    other = Client()
    other.force_login(second)
    assert report(other, [second_item.pk]).status_code == 204
    first_pick = browser.get(RECOMMENDATIONS)
    assert first_pick.headers["Cache-Control"] == "no-store"
    first_pick = first_pick.json()[0]
    second_pick = other.get(RECOMMENDATIONS).json()[0]
    assert first_pick["content"]["id"] == first_item.pk
    assert first_pick["topics"] == [alpha.name]
    assert first_pick["reason"] == "你最近关注了Python"
    assert second_pick["content"]["id"] == second_item.pk
    assert second_pick["topics"] == [beta.name]

    assert browser.delete(INTERESTS, headers=headers).status_code == 204
    fallback = browser.get(RECOMMENDATIONS).json()
    assert [row["content"]["id"] for row in fallback] == [second_item.pk, first_item.pk]
    assert all(row["topics"] == [] and row["reason"] == "近期发布" for row in fallback)
    assert UserInterest.objects.filter(user=second, tag=beta).exists()

    second_item.refresh_from_db()
    transition(reviewer, second_item.pk, second_item.version, "moderator_archive")
    assert report(browser, [second_item.pk], headers).status_code == 204
    assert not UserInterest.objects.filter(user=first).exists()
    assert [row["content"]["id"] for row in other.get(RECOMMENDATIONS).json()] == [
        first_item.pk
    ]
