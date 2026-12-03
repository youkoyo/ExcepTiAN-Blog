"""Verify staff edits update the public locale without affecting other languages."""

import pytest
from django.urls import reverse
from test_site_workflow import client_for

from content.models import SiteCopy


@pytest.mark.django_db
def test_site_copy_admin_updates_public_home_and_about(make_account):
    zh = SiteCopy.objects.get(locale="zh")
    assert len(zh.quotes.splitlines()) > 6
    url = reverse("admin:content_sitecopy_change", args=[zh.pk])
    reader = client_for(make_account("copy-reader", is_staff=True))
    assert reader.get(url).status_code == 403
    admin = client_for(make_account("copy-admin", is_staff=True, is_superuser=True))
    payload = {
        "welcome": "新的首页欢迎语",
        "quotes": "第一句\n\n 最后一字。 ",
        "about_title": "关于本站",
        "about": "正文第一段。\n\n正文第二段。",
    }
    invalid = admin.post(url, {**payload, "quotes": "长" * 161}, format="multipart")
    assert invalid.status_code == 200
    assert "每句最多 160 字符" in invalid.content.decode()
    assert admin.post(url, payload, format="multipart").status_code == 302
    site = client_for()
    assert site.get("/api/v1/site?locale=zh").json()["copy"] == {
        "welcome": payload["welcome"],
        "quotes": ["第一句", "最后一字。"],
        "about_title": payload["about_title"],
        "about": payload["about"],
    }
    assert (
        site.get("/api/v1/site?locale=en").json()["copy"]["welcome"]
        != payload["welcome"]
    )
