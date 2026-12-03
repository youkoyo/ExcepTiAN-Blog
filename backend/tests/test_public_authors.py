"""Verify author identity and published content from anonymous entry points."""

import pytest
from test_content_images import upload
from test_site_workflow import API, client_for, draft, moderate, submit

from engagement.models import Profile

pytestmark = pytest.mark.django_db


def test_author_page_exposes_only_public_identity_and_own_works(make_account):
    owner = make_account("profile-owner")
    other = make_account("profile-other")
    reviewer = client_for(
        make_account("profile-reviewer", is_staff=True, is_superuser=True)
    )
    author = client_for(owner)
    visitor = client_for()
    profile = Profile.objects.create(
        user=owner, display_name="公开昵称", bio="等待确认的简介"
    )
    author_url = f"{API}/authors/{owner.public_id}"
    draft(author, title="私人文章")
    article = submit(author, draft(author, title="公开文章"))
    assert visitor.get(author_url).status_code == 404
    assert moderate(reviewer, article, "approve").status_code == 302
    unrelated_client = client_for(other)
    unrelated = submit(unrelated_client, draft(unrelated_client, title="别人的文章"))
    assert moderate(reviewer, unrelated, "approve").status_code == 302

    assert visitor.get(author_url).json() == {
        "public_id": str(owner.public_id),
        "is_agent": False,
        "display_name": "公开昵称",
        "article_count": 1,
        "project_count": 0,
        "bio": "",
        "avatar_url": "",
        "github_url": "",
        "website_url": "",
        "social_links": {},
        "pins": [],
    }
    works = visitor.get(f"{API}/contents", {"author": owner.public_id}).json()
    assert works["count"] == 1
    assert works["results"][0]["slug"] == article["slug"]
    assert works["results"][0]["author_id"] == str(owner.public_id)
    detail = visitor.get(f"{API}/contents/{article['slug']}").json()
    assert detail["author_id"] == str(owner.public_id)
    assert detail["author_avatar_url"] == ""

    profile.display_name = "修改后的昵称"
    profile.save(update_fields=["display_name"])
    assert visitor.get(author_url).json()["display_name"] == "修改后的昵称"

    owner.is_active = False
    owner.save(update_fields=["is_active"])
    assert visitor.get(author_url).status_code == 404
    assert (
        visitor.get(f"{API}/contents", {"author": owner.public_id}).json()["count"] == 0
    )
    assert visitor.get(f"{API}/contents/{article['slug']}").json()["author_id"] is None


def test_author_settings_publish_only_owned_avatar_and_eligible_pins(
    make_account, settings, tmp_path
):
    settings.MEDIA_ROOT = tmp_path
    owner = make_account("profile-assets-owner")
    author = client_for(owner)
    other = client_for(make_account("profile-assets-other"))
    reviewer = client_for(
        make_account("profile-assets-reviewer", is_staff=True, is_superuser=True)
    )
    visitor = client_for()
    settings_url = f"{API}/me/profile"
    author_url = f"{API}/authors/{owner.public_id}"
    own_avatar = upload(author, "green")
    other_avatar = upload(other, "blue")
    article = submit(author, draft(author, title="公开代表作"))
    unrelated = submit(other, draft(other, title="别人的代表作"))
    waiting = draft(author, title="私有草稿")
    for row in (article, unrelated):
        assert moderate(reviewer, row, "approve").status_code == 302
    for invalid in (
        {"avatar_id": other_avatar["id"]},
        {"pinned_article_id": unrelated["id"]},
        {"pinned_article_id": waiting["id"]},
        {"pinned_project_id": article["id"]},
        {"github_url": "https://github.com.example.test/other"},
        {"social_links": {"x": "https://x.com.example.test/profile"}},
        {"social_links": {"linkedin": "https://name@www.linkedin.com/in/profile"}},
        {"social_links": {"gitee": "http://gitee.com/profile"}},
        {"social_links": {"unknown": "https://example.test/profile"}},
        {"website_url": "https://user:password@example.test"},
    ):
        assert author.patch(settings_url, invalid, format="json").status_code == 400

    assert visitor.get(own_avatar["url"]).status_code == 404
    response = author.patch(
        settings_url,
        {
            "bio": "公开自我介绍",
            "show_bio": True,
            "avatar_id": own_avatar["id"],
            "github_url": "https://github.com/example",
            "website_url": "https://example.test",
            "social_links": {
                "bilibili": "https://space.bilibili.com/42",
                "x": "https://twitter.com/example",
                "weibo": "",
                "gitee": "https://gitee.com/example",
                "linkedin": "https://www.linkedin.com/in/example",
                "juejin": "https://juejin.cn/user/42",
                "zhihu": "https://www.zhihu.com/people/example",
                "csdn": "https://blog.csdn.net/example",
            },
            "pinned_article_id": article["id"],
        },
        format="json",
    )
    assert response.status_code == 200, response.content
    assert response.json()["can_preview"] is True
    public = visitor.get(author_url).json()
    assert public["bio"] == "公开自我介绍"
    assert public["avatar_url"] == own_avatar["url"]
    contents_url = f"{API}/contents"
    detail_url = f"{contents_url}/{article['slug']}"
    row = visitor.get(contents_url, {"author": owner.public_id}).json()["results"][0]
    assert row["author_avatar_url"] == own_avatar["url"]
    assert visitor.get(detail_url).json()["author_avatar_url"] == own_avatar["url"]
    assert public["github_url"] == "https://github.com/example"
    assert public["website_url"] == "https://example.test"
    assert set(public["social_links"]) == {
        "bilibili",
        "x",
        "gitee",
        "linkedin",
        "juejin",
        "zhihu",
        "csdn",
    }
    assert public["social_links"] == response.json()["social_links"]
    assert public["pins"] == [
        {"kind": "article", "slug": article["slug"], "title": "公开代表作"}
    ]
    assert visitor.get(own_avatar["url"]).status_code == 200

    # 即使旧资料或运营操作留下错误归属，公开端也不能返回他人的图片。
    Profile.objects.filter(user=owner).update(avatar_id=other_avatar["id"])
    assert visitor.get(author_url).json()["avatar_url"] == ""
    assert visitor.get(detail_url).json()["author_avatar_url"] == ""
    Profile.objects.filter(user=owner).update(avatar_id=own_avatar["id"])
    owner.is_active = False
    owner.save(update_fields=["is_active"])
    assert visitor.get(detail_url).json()["author_avatar_url"] == ""
    owner.is_active = True
    owner.save(update_fields=["is_active"])

    assert (
        author.patch(
            settings_url, {"show_bio": False, "avatar_id": None}, format="json"
        ).status_code
        == 200
    )
    assert visitor.get(author_url).json()["bio"] == ""
    assert visitor.get(detail_url).json()["author_avatar_url"] == ""
    assert visitor.get(own_avatar["url"]).status_code == 404
    assert (
        author.patch(settings_url, {"social_links": {}}, format="json").status_code
        == 200
    )
    assert visitor.get(author_url).json()["social_links"] == {}
    assert visitor.get(author_url).json()["github_url"] == "https://github.com/example"

    # 另有作品让主页继续公开，便于确认下架只会移除受影响的置顶。
    second = submit(author, draft(author, title="另一篇公开文稿"))
    assert moderate(reviewer, second, "approve").status_code == 302
    current = author.get(f"{API}/studio/contents/{article['id']}").json()
    assert moderate(reviewer, current, "moderator_archive").status_code == 302
    assert visitor.get(author_url).json()["pins"] == []
