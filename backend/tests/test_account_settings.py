"""Exercise the settings contracts and their verified-account boundary."""

import pytest
from django.test import Client

from accounts.models import User
from content.models import Tag
from engagement.models import Profile, UserInterest
from engagement.recommendations import record_topics

PROFILE = "/api/v1/me/profile"
PREFERENCES = "/api/v1/me/preferences"
INTERESTS = "/api/v1/me/interests"


@pytest.mark.django_db
def test_private_settings_use_the_session_and_keep_topic_controls_independent(
    browser: Client, make_account
):
    first = make_account("settings-first")
    second = make_account("settings-second")
    second_profile = Profile.objects.create(
        user=second, display_name="另一个账号", bio="独立设置", personalized=True
    )
    tag = Tag.objects.create(name="主题", slug="settings-topic")
    record_topics(second.pk, [tag.pk], 2)
    browser.force_login(first)
    browser.get("/_allauth/browser/v1/auth/session")
    headers = {"X-CSRFToken": browser.cookies["csrftoken"].value}

    initial = browser.get(PROFILE)
    assert initial.json() == {
        "public_id": str(first.public_id),
        "can_preview": False,
        "display_name": "",
        "bio": "",
        "show_bio": False,
        "avatar_id": None,
        "github_url": "",
        "website_url": "",
        "social_links": {},
        "pinned_article_id": None,
        "pinned_project_id": None,
    }
    assert initial.headers["Cache-Control"] == "no-store"
    assert browser.get(PREFERENCES).json() == {"personalized": False}
    assert browser.delete(INTERESTS).status_code == 403
    assert (
        browser.patch(
            PROFILE, {"display_name": "无令牌"}, content_type="application/json"
        ).status_code
        == 403
    )

    # 即使请求提供别人的主键，服务端也只更新当前会话，并过滤其他设置字段。
    payload = {
        "user_id": second.pk,
        "display_name": "新名称",
        "bio": "我的简介",
        "personalized": True,
    }
    response = browser.patch(
        PROFILE, payload, content_type="application/json", headers=headers
    )
    assert response.status_code == 200
    assert response.json() == {
        **initial.json(),
        "display_name": "新名称",
        "bio": "我的简介",
    }
    assert browser.get(PROFILE).json() == response.json()
    assert browser.get(PREFERENCES).json() == {"personalized": False}

    def set_preference(value: bool):
        return browser.patch(
            PREFERENCES,
            {"personalized": value},
            content_type="application/json",
            headers=headers,
        )

    assert set_preference(True).json() == {"personalized": True}
    record_topics(first.pk, [tag.pk], 3)
    assert set_preference(False).json() == {"personalized": False}
    record_topics(first.pk, [tag.pk], 2)
    assert UserInterest.objects.get(user=first, tag=tag).score == 3

    assert set_preference(True).status_code == 200
    for _ in range(2):
        assert browser.delete(INTERESTS, headers=headers).status_code == 204
    assert browser.get(PREFERENCES).json() == {"personalized": True}
    assert not UserInterest.objects.filter(user=first).exists()
    assert UserInterest.objects.get(user=second, tag=tag).score == 2
    second_profile.refresh_from_db()
    assert (
        second_profile.display_name,
        second_profile.bio,
        second_profile.personalized,
    ) == ("另一个账号", "独立设置", True)


@pytest.mark.django_db
def test_settings_reject_unverified_and_signed_out_accounts():
    unverified = User.objects.create_user("settings-unverified@blog.example.test")
    browser = Client()
    for user in (None, unverified):
        if user:
            browser.force_login(user)
        for path in (PROFILE, PREFERENCES):
            assert browser.get(path).status_code == 403
            assert (
                browser.patch(path, {}, content_type="application/json").status_code
                == 403
            )
        assert browser.delete(INTERESTS).status_code == 403
