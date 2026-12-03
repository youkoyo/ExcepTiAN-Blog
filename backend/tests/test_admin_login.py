"""Check the Unfold login form with Django's real session and CSRF middleware."""

import pytest
from django.contrib.auth import SESSION_KEY

ADMIN_INDEX = "/admin/"
ADMIN_LOGIN = "/admin/login/"

pytestmark = pytest.mark.django_db


def test_editor_can_sign_in_and_out_of_admin(browser, make_account, account_password):
    editor = make_account("admin-login-editor", is_staff=True)
    destination = "/admin/password_change/"
    requested = browser.get(destination)
    assert requested.status_code == 302
    login_url = requested.url
    assert login_url == f"{ADMIN_LOGIN}?next={destination}"

    form = browser.get(login_url)
    assert form.status_code == 200
    assert "no-store" in form.headers["Cache-Control"]
    assert form.headers["X-Robots-Tag"] == "noindex, nofollow"
    credentials = {"username": editor.email, "password": account_password}
    # Test Client only enforces CSRF when explicitly enabled by the browser fixture.
    assert browser.post(login_url, credentials).status_code == 403

    csrf = browser.cookies["csrftoken"].value
    signed_in = browser.post(login_url, {**credentials, "csrfmiddlewaretoken": csrf})
    assert signed_in.status_code == 302
    assert signed_in.url == destination
    assert browser.session[SESSION_KEY] == str(editor.pk)
    assert browser.get(ADMIN_INDEX).status_code == 200

    # Django rotates CSRF when login succeeds, so the logout uses the new token.
    signed_out = browser.post(
        "/admin/logout/", {"csrfmiddlewaretoken": browser.cookies["csrftoken"].value}
    )
    assert signed_out.status_code in {200, 302}
    assert SESSION_KEY not in browser.session
    assert browser.get(ADMIN_INDEX).url == f"{ADMIN_LOGIN}?next={ADMIN_INDEX}"


@pytest.mark.parametrize(
    ("staff", "active", "password_matches"),
    [(False, True, True), (True, False, True), (True, True, False)],
    ids=["normal-account", "inactive-staff", "incorrect-password"],
)
def test_admin_form_rejects_accounts_without_valid_staff_credentials(
    browser, make_account, account_password, staff, active, password_matches
):
    account = make_account("admin-login-denied", is_staff=staff, is_active=active)
    assert browser.get(ADMIN_LOGIN).status_code == 200
    failed = browser.post(
        ADMIN_LOGIN,
        {
            "username": account.email,
            "password": account_password if password_matches else "wrong",
            "csrfmiddlewaretoken": browser.cookies["csrftoken"].value,
        },
    )
    assert failed.status_code == 200
    error = failed.context["form"].non_field_errors().as_data()[0]
    assert error.code == "invalid_login"
    assert SESSION_KEY not in browser.session
    assert browser.get(ADMIN_INDEX).url == f"{ADMIN_LOGIN}?next={ADMIN_INDEX}"
