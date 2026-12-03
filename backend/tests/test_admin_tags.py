"""Check the admin tag catalog against the public API and protected revisions."""

from concurrent.futures import ThreadPoolExecutor
from threading import Event

import pytest
from django.db import connection, connections, transaction
from django.test import Client
from django.urls import reverse
from rest_framework.exceptions import ValidationError

from content.models import Content, Tag
from content.services import create_draft, save_draft, transition

TAGS = "/api/v1/tags"
CONTENTS = "/api/v1/contents"


@pytest.mark.django_db
def test_admin_changes_reach_public_filters_and_preserve_old_revisions(
    browser: Client, make_account
):
    manager = make_account("tag-admin", is_staff=True, is_superuser=True)
    author = make_account("tag-author")
    editor = make_account("tag-editor", is_staff=True)
    visitor = Client()
    editor_session = Client()
    editor_session.force_login(editor)
    add = reverse("admin:content_tag_add")
    assert editor_session.get(add).status_code == 403
    assert (
        editor_session.post(add, {"name": "编辑尝试", "slug": "editor-tag"}).status_code
        == 403
    )

    browser.force_login(manager)
    assert browser.get(add).status_code == 200
    headers = {"X-CSRFToken": browser.cookies["csrftoken"].value}
    assert (
        browser.post(
            add, {"name": "旧标签", "slug": "old-tag"}, headers=headers
        ).status_code
        == 302
    )
    tag = Tag.objects.get(slug="old-tag")
    assert visitor.get(TAGS).json() == [
        {"id": tag.pk, "name": "旧标签", "slug": "old-tag"}
    ]

    item = create_draft(
        author,
        {
            "kind": "article",
            "title": "标签审核稿件",
            "markdown": "测试正文",
            "tags": [tag],
        },
        submit_for_review=True,
    )
    item = transition(manager, item.pk, item.version, "approve")
    change = reverse("admin:content_tag_change", args=[tag.pk])
    delete = reverse("admin:content_tag_delete", args=[tag.pk])
    assert "已被 1 个内容版本引用" in browser.get(change).content.decode()
    assert (
        browser.post(
            change, {"name": "新标签", "slug": "new-tag"}, headers=headers
        ).status_code
        == 302
    )
    catalog = [{"id": tag.pk, "name": "新标签", "slug": "new-tag"}]
    assert visitor.get(TAGS).json() == catalog
    assert visitor.get(f"{CONTENTS}/{item.slug}").json()["revision"]["tags"] == catalog
    assert visitor.get(CONTENTS, {"tag": "new-tag"}).json()["count"] == 1
    assert visitor.get(CONTENTS, {"tag": "old-tag"}).json()["count"] == 0

    # 即使作者发布了不含此标签的新稿，旧修订中的引用仍然受保护。
    former_revision = item.published
    item = save_draft(
        author, item.pk, item.version, {"tags": []}, submit_for_review=True
    )
    item = transition(manager, item.pk, item.version, "approve")
    assert not item.published.tags.exists()
    assert "无法删除" in browser.get(change).content.decode()
    assert browser.post(delete, {"post": "yes"}, headers=headers).status_code == 403
    assert former_revision.tags.filter(pk=tag.pk).exists()


@pytest.mark.django_db
def test_unused_tag_deletion_and_an_outdated_tag_selection(
    browser: Client, make_account
):
    manager = make_account("unused-tag-manager", is_staff=True, is_superuser=True)
    author = make_account("unused-tag-author")
    tag = Tag.objects.create(name="未引用", slug="unused-tag")
    browser.force_login(manager)
    url = reverse("admin:content_tag_delete", args=[tag.pk])
    assert browser.get(url).status_code == 200
    assert Tag.objects.filter(pk=tag.pk).exists()
    assert browser.post(url, {"post": "yes"}).status_code == 403
    headers = {"X-CSRFToken": browser.cookies["csrftoken"].value}
    assert browser.post(url, {"post": "yes"}, headers=headers).status_code == 302
    assert Client().get(TAGS).json() == []

    # 模拟作者的输入已通过校验，但在保存修订前标签被管理员删除。
    with pytest.raises(ValidationError, match="有标签已被删除"):
        create_draft(author, {"kind": "article", "title": "过期表单", "tags": [tag]})
    assert not Content.objects.filter(owner=author).exists()


@pytest.mark.django_db(transaction=True)
def test_delete_confirmation_rechecks_references_after_concurrent_save(make_account):
    manager = make_account("race-tag-manager", is_staff=True, is_superuser=True)
    author = make_account("race-tag-author")
    tag = Tag.objects.create(name="同时被选中", slug="pending-tag")
    url = reverse("admin:content_tag_delete", args=[tag.pk])
    browser = Client()
    browser.force_login(manager)
    assert browser.get(url).status_code == 200
    attempting_lock = Event()

    def observe_lock(execute, sql, params, many, context):
        if '"content_tag"' in sql and "FOR UPDATE" in sql:
            attempting_lock.set()
        return execute(sql, params, many, context)

    def confirm_delete() -> int:
        try:
            with connection.execute_wrapper(observe_lock):
                return browser.post(url, {"post": "yes"}).status_code
        finally:
            connections.close_all()

    with ThreadPoolExecutor(max_workers=1) as pool:
        with transaction.atomic():
            item = create_draft(
                author, {"kind": "article", "title": "并发引用", "tags": [tag]}
            )
            confirmation = pool.submit(confirm_delete)
            # 管理员确认时，作者仍在事务中。提交后删除视图必须看到刚写入的引用。
            assert attempting_lock.wait(timeout=10)
        assert confirmation.result(timeout=10) == 403
    assert item.draft.tags.filter(pk=tag.pk).exists()
