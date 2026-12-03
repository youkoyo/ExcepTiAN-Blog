"""Verify Linux metric accounting and the private Unfold monitoring endpoints."""

from unittest.mock import patch

import pytest

from blog.server_metrics import _cpu_counters, _media_filesystem, _memory, _uptime

PAGE_URL = "/admin/server-status/"
SNAPSHOT_URL = f"{PAGE_URL}snapshot/"


def test_linux_metrics_use_available_memory_and_do_not_double_count_guest_cpu(tmp_path):
    stat = tmp_path / "stat"
    stat.write_text("cpu  100 20 30 400 50 5 8 7 99 88\ncpu0 0\n", encoding="ascii")
    meminfo = tmp_path / "meminfo"
    meminfo.write_text(
        "MemTotal: 1638400 kB\nMemFree: 204800 kB\nMemAvailable: 1126400 kB\n"
        "SwapTotal: 4096000 kB\nSwapFree: 4067328 kB\n",
        encoding="ascii",
    )
    uptime = tmp_path / "uptime"
    uptime.write_text("86400.90 35000.00\n", encoding="ascii")
    assert _cpu_counters(stat) == {"total": 620, "idle": 450}
    assert _memory(meminfo) == {
        "total": 1638400 * 1024,
        "available": 1126400 * 1024,
        "swap_total": 4096000 * 1024,
        "swap_used": 28672 * 1024,
    }
    assert _uptime(uptime) == 86400
    assert _media_filesystem(tmp_path / "future" / "uploads", tmp_path) == (None, True)


def test_partial_or_unreadable_metrics_are_missing(tmp_path):
    missing = tmp_path / "missing"
    assert _cpu_counters(missing) is None
    assert _uptime(missing) is None
    meminfo = tmp_path / "meminfo"
    meminfo.write_text("MemTotal: 1638400 kB\nMemFree: 204800 kB\n", encoding="ascii")
    assert _memory(meminfo) is None


@pytest.mark.django_db
def test_only_superusers_can_view_the_page_or_sample_metrics(browser, make_account):
    with patch("blog.server_status.collect_server_metrics") as collector:
        assert browser.get(PAGE_URL).status_code == 302
        assert browser.get(SNAPSHOT_URL).status_code == 302
        browser.force_login(make_account("monitor-staff", is_staff=True))
        assert browser.get(PAGE_URL).status_code == 403
        assert browser.get(SNAPSHOT_URL).status_code == 403
        collector.assert_not_called()


@pytest.mark.django_db
def test_status_page_and_read_only_snapshot_on_unsupported_platform(
    browser, make_account
):
    browser.force_login(make_account("monitor-owner", is_staff=True, is_superuser=True))
    page = browser.get(PAGE_URL)
    assert page.status_code == 200
    assert f'data-snapshot-url="{SNAPSHOT_URL}"'.encode() in page.content
    assert b"/static/admin/js/blog-server-status.js" in page.content
    assert "no-store" in page.headers["Cache-Control"]
    with (
        patch("blog.server_metrics.platform.system", return_value="Windows"),
        patch("blog.server_status.database_ready", return_value=False),
    ):
        response = browser.get(SNAPSHOT_URL)
    assert response.status_code == 200
    assert "no-store" in response.headers["Cache-Control"]
    assert "private" in response.headers["Cache-Control"]
    data = response.json()
    assert data["source"] == "unsupported"
    assert data["database_ready"] is False
    assert data["cpu"] is None
    assert data["memory"] is None
    assert (
        browser.post(
            SNAPSHOT_URL, HTTP_X_CSRFTOKEN=browser.cookies["csrftoken"].value
        ).status_code
        == 405
    )
