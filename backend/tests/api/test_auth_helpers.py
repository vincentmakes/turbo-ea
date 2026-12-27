"""The helpers behind the sign-in routes in ``app/api/v1/auth.py``.

The route handlers are decorated, so mutation testing never reaches them;
everything that decides *who* gets a session, *with which role* and *on what
cookie* lives in these plain functions instead. They are tested directly here,
with exact values: the cookie attributes are the app's XSS and CSRF controls
(CLAUDE.md, "The browser never holds the JWT"), and the provisioning rules are
what stop a forged proxy header from minting or upgrading an account.
"""

from __future__ import annotations

import os
import time
import uuid
from datetime import datetime, timedelta, timezone

import pytest
from fastapi import HTTPException, Response
from sqlalchemy import select
from starlette.requests import Request

from app.api.v1 import auth
from app.config import settings
from app.core.security import decode_access_token
from app.models.audit_log import AuditLogEntry
from app.models.role import Role
from app.models.sso_invitation import SsoInvitation
from app.models.user import User
from app.services import proxy_auth_service
from tests.conftest import create_role, create_user


def request(scheme: str = "http", host: str = "ea.example", **headers: str) -> Request:
    return Request(
        {
            "type": "http",
            "scheme": scheme,
            "server": (host, 443 if scheme == "https" else 80),
            "path": "/api/v1/auth/login",
            "root_path": "",
            "query_string": b"",
            "headers": [(k.lower().encode(), v.encode()) for k, v in headers.items()],
        }
    )


def set_cookie(response: Response) -> str:
    (header,) = [v for k, v in response.raw_headers if k == b"set-cookie"]
    return header.decode()


# ── secure-request detection and the session cookie ─────────────────────────


@pytest.mark.parametrize(
    "scheme, proto, secure",
    [
        ("http", None, False),
        ("https", None, True),
        ("http", "https", True),
        ("https", "http", True),
        ("http", "http", False),
        ("http", "HTTPS", False),
        ("http", "https, http", False),
    ],
)
def test_is_secure_request(scheme, proto, secure):
    headers = {} if proto is None else {"X-Forwarded-Proto": proto}
    assert auth._is_secure_request(request(scheme, **headers)) is secure


@pytest.mark.parametrize("secure", [True, False])
def test_the_auth_cookie_attributes(monkeypatch, secure):
    monkeypatch.setattr(settings, "ACCESS_TOKEN_EXPIRE_MINUTES", 90)
    response = Response()
    auth._set_auth_cookie(response, "jwt-value", secure=secure)
    expected = "access_token=jwt-value; HttpOnly; Max-Age=5400; Path=/api; SameSite=lax"
    if secure:
        expected += "; Secure"
    assert set_cookie(response) == expected


@pytest.mark.parametrize("secure", [True, False])
def test_clearing_the_auth_cookie_matches_its_attributes(secure):
    response = Response()
    auth._clear_auth_cookie(response, secure=secure)
    header = set_cookie(response)
    assert header.startswith('access_token=""; expires=')
    parts = header.split("; ")
    assert "HttpOnly" in parts and "Max-Age=0" in parts and "Path=/api" in parts
    assert "SameSite=lax" in parts
    assert ("Secure" in parts) is secure


# ── _issue_session ──────────────────────────────────────────────────────────


def user(**overrides) -> User:
    fields = {
        "id": uuid.uuid4(),
        "email": "u@example.com",
        "display_name": "U",
        "role": "member",
        "is_active": True,
        "access_expires_at": None,
    }
    fields.update(overrides)
    return User(**fields)


def test_issue_session_mints_a_token_for_the_user_and_sets_the_cookie():
    person = user(role="viewer")
    response = Response()
    token = auth._issue_session(request("https"), response, person)
    claims = decode_access_token(token.access_token)
    assert claims["sub"] == str(person.id) and claims["role"] == "viewer"
    cookie = set_cookie(response)
    assert cookie.startswith(f"access_token={token.access_token}; ")
    assert cookie.endswith("; Secure")


def test_issue_session_follows_the_request_scheme_for_secure():
    response = Response()
    auth._issue_session(request("http"), response, user())
    assert "Secure" not in set_cookie(response).split("; ")


def test_a_disabled_account_gets_no_session():
    response = Response()
    with pytest.raises(HTTPException) as exc:
        auth._issue_session(request(), response, user(is_active=False))
    assert (exc.value.status_code, exc.value.detail) == (403, "Account disabled")
    assert not [k for k, _ in response.raw_headers if k == b"set-cookie"]


def test_an_expired_account_gets_no_session():
    past = datetime.now(timezone.utc) - timedelta(minutes=1)
    with pytest.raises(HTTPException) as exc:
        auth._issue_session(request(), Response(), user(access_expires_at=past))
    assert (exc.value.status_code, exc.value.detail) == (403, "Account access has expired")


def test_an_account_expiring_later_still_gets_a_session():
    future = datetime.now(timezone.utc) + timedelta(minutes=5)
    assert auth._issue_session(request(), Response(), user(access_expires_at=future)).access_token


def test_the_expiry_instant_itself_still_gets_a_session(monkeypatch):
    """Expired means strictly past, the rule ``get_current_user`` applies to the
    token right after; a stricter check here would refuse a session the rest
    of the app still honours."""
    instant = datetime(2026, 1, 1, 12, 0, tzinfo=timezone.utc)

    class Frozen(datetime):
        @classmethod
        def now(cls, tz=None):
            return instant

    monkeypatch.setattr(auth, "datetime", Frozen)
    assert auth._issue_session(request(), Response(), user(access_expires_at=instant)).access_token


# ── _refuse_aged_session ────────────────────────────────────────────────────


@pytest.fixture
def host_that_changed_its_clocks():
    """A host in a zone that went to summer time on 29 March 2026."""
    previous = os.environ.get("TZ")
    os.environ["TZ"] = "CET-1CEST,M3.5.0,M10.5.0/3"
    time.tzset()
    yield
    if previous is None:
        del os.environ["TZ"]
    else:
        os.environ["TZ"] = previous
    time.tzset()


@pytest.mark.parametrize("minutes_inside, refused", [(30, False), (0, False), (-1, True)])
def test_the_renewal_limit_is_counted_in_utc(
    monkeypatch, host_that_changed_its_clocks, minutes_inside, refused
):
    """Thirty days are thirty times 24 hours: counted on the host's own clock,
    they would come out an hour short across the change to summer time."""
    now = datetime(2026, 4, 10, 12, 0, tzinfo=timezone.utc)

    class Frozen(datetime):
        @classmethod
        def now(cls, tz=None):
            return datetime.fromtimestamp(now.timestamp(), tz)

    monkeypatch.setattr(auth, "datetime", Frozen)
    monkeypatch.setattr(settings, "SESSION_MAX_AGE_DAYS", 30)
    signed_in = now - timedelta(days=30) + timedelta(minutes=minutes_inside)
    asked = request()
    asked.state.token_claims = {"auth_time": signed_in.timestamp()}
    if not refused:
        auth._refuse_aged_session(asked)
        return
    with pytest.raises(HTTPException) as exc:
        auth._refuse_aged_session(asked)
    assert (exc.value.status_code, exc.value.detail) == (401, auth.SESSION_TOO_OLD)


# ── _require_may_view_as ────────────────────────────────────────────────────


async def test_viewing_as_a_role_is_measured_against_the_stored_role(db):
    """The caller's role is read from the database, not only from the cache."""
    await create_role(db, key="support", permissions={"inventory.view": True})
    caller = user(role="support")
    await auth._require_may_view_as(db, caller, {"inventory.view": True})
    with pytest.raises(HTTPException) as exc:
        await auth._require_may_view_as(db, caller, {"admin.users": True})
    assert (exc.value.status_code, exc.value.detail) == (403, auth.IMPERSONATION_EXCEEDS_ROLE)


async def test_a_role_that_is_gone_covers_nothing(db):
    caller = user(role="gone")
    with pytest.raises(HTTPException) as exc:
        await auth._require_may_view_as(db, caller, {"inventory.view": True})
    assert (exc.value.status_code, exc.value.detail) == (403, auth.IMPERSONATION_EXCEEDS_ROLE)


# ── emailed links ───────────────────────────────────────────────────────────


def test_the_base_url_prefers_the_configured_one(monkeypatch):
    monkeypatch.setattr(settings, "_app_base_url", "https://ea.corp.example/", raising=False)
    assert auth.public_base_url() == "https://ea.corp.example"


@pytest.mark.parametrize("configured", ["", None])
def test_the_base_url_falls_back_to_the_deployment_never_the_request(monkeypatch, configured):
    """The resolver takes no request, so no Host header can reach a mailed link."""
    monkeypatch.setattr(settings, "_app_base_url", configured, raising=False)
    monkeypatch.setattr(settings, "PUBLIC_URL", "https://deployed.example", raising=False)
    assert auth.public_base_url() == "https://deployed.example"
    assert not hasattr(auth, "_resolve_app_base_url")


def test_the_base_url_strips_only_the_trailing_slash(monkeypatch):
    monkeypatch.setattr(settings, "_app_base_url", "https://ea.exampleX/", raising=False)
    assert auth.public_base_url() == "https://ea.exampleX"
    monkeypatch.setattr(settings, "_app_base_url", "", raising=False)
    monkeypatch.setattr(settings, "PUBLIC_URL", "http://hostX/", raising=False)
    assert auth.public_base_url() == "http://hostX"


RESET_HTML = (
    '<div style="font-family: sans-serif; max-width: 600px; margin: 0 auto">'
    '<div style="background: #1a1a2e; padding: 16px 24px">'
    '<h2 style="color:#64b5f6;margin:0">Turbo &amp; EA</h2></div>'
    '<div style="padding: 24px; border: 1px solid #e0e0e0">'
    '<p style="color:#333">Hi Ann &lt;b&gt;,</p>'
    '<p style="color:#555">We received a request to reset the password for your '
    "Turbo &amp; EA account. Click the button below to choose a new password. "
    "This link is valid for one hour.</p>"
    "<a href='https://ea.example/reset?t=a&amp;b' style='display: inline-block; "
    "margin-top: 12px; padding: 10px 18px; background: #1976d2; color: white; "
    "text-decoration: none; border-radius: 4px;'>Reset password</a>"
    '<p style="color:#777;font-size:12px;margin-top:24px">'
    "If you didn't request a password reset, you can safely ignore this email — "
    "your password will not change.</p>"
    "</div></div>"
)
RESET_TEXT = (
    # plain text is not HTML: the name goes in as written (2.157.3)
    "Hi Ann <b>,\n\n"
    "We received a request to reset the password for your Turbo & EA account.\n"
    "Open the link below to choose a new password (valid for one hour):\n\n"
    "https://ea.example/reset?t=a&b\n\n"
    "If you didn't request a password reset, you can safely ignore this email."
)


def test_the_reset_email_body():
    """Pinned whole: a change to an email users receive should show in review."""
    body_html, body_text = auth._build_reset_email_body(
        "Ann <b>", "Turbo & EA", "https://ea.example/reset?t=a&b"
    )
    assert body_html == RESET_HTML
    assert body_text == RESET_TEXT


SETUP_HTML = (
    '<div style="font-family: sans-serif; max-width: 600px; margin: 0 auto">'
    '<div style="background: #1a1a2e; padding: 16px 24px">'
    '<h2 style="color:#64b5f6;margin:0">Turbo EA</h2></div>'
    '<div style="padding: 24px; border: 1px solid #e0e0e0">'
    '<p style="color:#333">Hi,</p>'
    '<p style="color:#555">Your Turbo EA account is ready. '
    "Click the button below to set your password and sign in. "
    "This link is valid for 7 days.</p>"
    "<a href='https://ea.example/setup?t=x' style='display: inline-block; "
    "margin-top: 12px; padding: 10px 18px; background: #1976d2; color: white; "
    "text-decoration: none; border-radius: 4px;'>Set password</a>"
    '<p style="color:#777;font-size:12px;margin-top:24px">'
    "If you didn't expect this email, you can safely ignore it.</p>"
    "</div></div>"
)
SETUP_TEXT = (
    "Hi,\n\n"
    "Your Turbo EA account is ready.\n"
    "Open the link below to set your password and sign in (valid for 7 days):\n\n"
    "https://ea.example/setup?t=x\n\n"
    "If you didn't expect this email, you can safely ignore it."
)


@pytest.mark.parametrize("name", ["", None])
def test_the_setup_email_body_without_a_name(name):
    body_html, body_text = auth._build_setup_email_body(
        name, "Turbo EA", "https://ea.example/setup?t=x"
    )
    assert body_html == SETUP_HTML
    assert body_text == SETUP_TEXT


def test_the_setup_email_greets_by_name_escaped_only_in_html():
    body_html, body_text = auth._build_setup_email_body("O'Brien <i>Bo</i>", "T", "https://x")
    assert '<p style="color:#333">Hi O&#x27;Brien &lt;i&gt;Bo&lt;/i&gt;,</p>' in body_html
    assert body_text.startswith("Hi O'Brien <i>Bo</i>,\n\n")


def test_the_reset_email_without_a_name():
    body_html, body_text = auth._build_reset_email_body("", "T", "https://x")
    assert '<p style="color:#333">Hi,</p>' in body_html
    assert body_text.startswith("Hi,\n\n")


def test_setup_tokens_are_long_and_unique():
    tokens = {auth.generate_setup_token() for _ in range(20)}
    assert len(tokens) == 20
    assert all(len(t) == 64 for t in tokens)  # 48 random bytes, url-safe base64


# ── _provision_federated_user ───────────────────────────────────────────────


async def provision(db, **overrides):
    args = {
        "email": "fed@example.com",
        "subject_id": "sub-1",
        "subject_trusted": True,
        "display_name": "Fed User",
        "allow_create": True,
        "honour_invitation": True,
    }
    args.update(overrides)
    return await auth._provision_federated_user(db, **args)


@pytest.fixture
async def roles(db):
    await create_role(db, key="member", label="Member", permissions={})
    await create_role(db, key="admin", label="Admin", permissions={"*": True})
    await create_role(db, key="viewer", label="Viewer", permissions={})


async def test_a_known_subject_signs_in_its_own_user(db, roles):
    existing = await create_user(db, email="other@example.com")
    existing.auth_provider = "sso"
    existing.sso_subject_id = "sub-1"
    await db.flush()
    assert (await provision(db)).id == existing.id


async def test_a_federated_user_found_by_email_is_linked(db, roles):
    existing = await create_user(db, email="fed@example.com", role="viewer")
    existing.auth_provider = "sso"
    existing.display_name = ""
    existing.password_setup_token = "pending"
    await db.flush()
    db.add(SsoInvitation(email="fed@example.com", role="admin"))
    await db.flush()
    before = datetime.now(timezone.utc)
    linked = await provision(db, subject_id="sub-new")
    assert linked.id == existing.id
    assert linked.sso_subject_id == "sub-new"
    assert linked.display_name == "Fed User"
    assert linked.password_setup_token is None
    assert linked.last_login >= before
    assert linked.role == "viewer"  # linking never takes the invitation's role
    left = (await db.execute(select(SsoInvitation))).scalars().all()
    assert left == []


@pytest.fixture
def no_relink(monkeypatch):
    monkeypatch.setattr(settings, "SSO_ALLOW_RELINK", False)


async def _federated(db, email="fed@example.com", *, subject=None, **kwargs):
    user = await create_user(db, email=email, **kwargs)
    user.auth_provider = "sso"
    user.sso_subject_id = subject
    await db.flush()
    return user


async def _invitations(db) -> list[tuple[str, str]]:
    return [
        (row.email, row.role) for row in (await db.execute(select(SsoInvitation))).scalars().all()
    ]


async def test_an_account_of_another_identity_is_refused_and_unchanged(db, roles, no_relink):
    existing = await _federated(db, subject="sub-old")
    db.add(SsoInvitation(email="fed@example.com", role="admin"))
    await db.flush()
    with pytest.raises(HTTPException) as exc:
        await provision(db, subject_id="sub-new")
    assert exc.value.status_code == 409
    assert exc.value.detail == auth.SUBJECT_MISMATCH_DETAIL
    assert auth._provision_reason(exc.value) == "subject_mismatch"
    await db.refresh(existing)
    assert existing.sso_subject_id == "sub-old"
    assert existing.last_login is None
    assert await _invitations(db) == [("fed@example.com", "admin")]


async def test_a_placeholder_of_the_same_address_is_linked(db, roles, no_relink):
    existing = await _federated(db, subject="proxy:fed@example.com")
    assert (await provision(db, subject_id="sub-new")).id == existing.id
    assert existing.sso_subject_id == "sub-new"


async def test_a_placeholder_of_another_address_is_not(db, roles, no_relink):
    await _federated(db, subject="proxy:else@example.com")
    with pytest.raises(HTTPException) as exc:
        await provision(db, subject_id="sub-new")
    assert exc.value.status_code == 409


async def test_with_relinking_on_the_account_moves_and_it_is_logged(db, roles, monkeypatch):
    monkeypatch.setattr(settings, "SSO_ALLOW_RELINK", True)
    existing = await _federated(db, subject="sub-old")
    assert (await provision(db, subject_id="sub-new")).id == existing.id
    assert existing.sso_subject_id == "sub-new"
    await db.rollback()
    (row,) = (await db.execute(select(AuditLogEntry))).scalars().all()
    assert (row.action, row.category, row.outcome) == ("auth.sso.relinked", "auth", "success")
    assert (row.actor_user_id, row.actor_email) == (existing.id, "fed@example.com")
    assert row.details == {"changes": {"subject": {"old": "sub-old", "new": "sub-new"}}}


async def test_a_first_link_is_not_logged_as_a_relink(db, roles, monkeypatch):
    monkeypatch.setattr(settings, "SSO_ALLOW_RELINK", True)
    await _federated(db)
    await provision(db)
    assert (await db.execute(select(AuditLogEntry))).scalars().all() == []


@pytest.mark.parametrize("subject_trusted", [True, False])
async def test_an_inactive_account_is_returned_without_being_linked(
    db, roles, no_relink, subject_trusted
):
    existing = await _federated(db)
    existing.is_active = False
    db.add(SsoInvitation(email="fed@example.com", role="admin"))
    await db.flush()
    assert (await provision(db, subject_trusted=subject_trusted)).id == existing.id
    assert existing.sso_subject_id is None
    assert existing.last_login is None
    assert await _invitations(db) == [("fed@example.com", "admin")]


async def test_an_untrusted_subject_never_selects_an_account(db, roles):
    victim = await _federated(db, "victim@example.com", subject="sub-1", role="admin")
    own = await _federated(db)
    assert (await provision(db, subject_trusted=False)).id == own.id
    assert own.sso_subject_id == "proxy:fed@example.com"
    await db.refresh(victim)
    assert victim.sso_subject_id == "sub-1"


async def test_an_untrusted_subject_without_an_own_account_is_refused(db, roles):
    victim = await _federated(db, "victim@example.com", subject="sub-1", role="admin")
    with pytest.raises(HTTPException) as exc:
        await provision(db, subject_trusted=False, allow_create=False)
    assert exc.value.status_code == 403
    assert auth._provision_reason(exc.value) == "no_account"
    await db.refresh(victim)
    assert victim.sso_subject_id == "sub-1"


async def test_an_untrusted_sign_in_replaces_a_subject_a_header_once_set(db, roles, no_relink):
    existing = await _federated(db, subject="from-a-header")
    assert (await provision(db, subject_trusted=False)).id == existing.id
    assert existing.sso_subject_id == "proxy:fed@example.com"


async def test_an_untrusted_sign_in_never_merges_a_local_account(db, roles):
    local = await create_user(db, email="fed@example.com")
    with pytest.raises(HTTPException) as exc:
        await provision(db, subject_trusted=False)
    assert exc.value.status_code == 409
    assert auth._provision_reason(exc.value) == "local_account"
    await db.refresh(local)
    assert (local.auth_provider, local.sso_subject_id) == ("local", None)


async def test_a_placeholder_left_on_another_account_is_released(db, roles):
    """The unique column would refuse it to the address's present holder."""
    renamed = await _federated(db, "renamed@example.com", subject="proxy:fed@example.com")
    bystander = await _federated(db, "by@example.com", subject="proxy:by@example.com")
    created = await provision(db, subject_trusted=False)
    assert (created.email, created.sso_subject_id) == ("fed@example.com", "proxy:fed@example.com")
    await db.refresh(renamed)
    await db.refresh(bystander)
    assert renamed.sso_subject_id is None
    assert bystander.sso_subject_id == "proxy:by@example.com"


async def test_the_present_holder_keeps_its_placeholder(db, roles):
    """Only another account loses it: a refused sign-in changes nothing, so the
    holder's own link must not be cleared on the way."""
    holder = await _federated(db, subject="proxy:fed@example.com")
    holder.is_active = False
    await db.flush()
    await auth._release_placeholder(db, "proxy:fed@example.com", "fed@example.com")
    await db.refresh(holder)
    assert holder.sso_subject_id == "proxy:fed@example.com"
    assert (await provision(db, subject_trusted=False)).id == holder.id
    await db.refresh(holder)
    assert holder.sso_subject_id == "proxy:fed@example.com"


async def test_the_existed_flag_uses_the_subject_only_when_trusted(db, roles):
    await _federated(db, "other@example.com", subject="sub-1")
    exists = auth._federated_user_exists
    asked = {"subject_id": "sub-1", "email": "fed@example.com"}
    assert await exists(db, **asked, subject_trusted=True) is True
    assert await exists(db, **asked, subject_trusted=False) is False
    asked = {"subject_id": "sub-2", "email": "other@example.com"}
    assert await exists(db, **asked, subject_trusted=True) is True
    assert await exists(db, **asked, subject_trusted=False) is True


async def test_only_a_trusted_linked_subject_is_exempt_from_the_verified_email(
    db, roles, monkeypatch
):
    await _federated(db, "other@example.com", subject="sub-1")
    refused = auth._unverified_email_refused
    linked = {"subject_id": "sub-1"}
    monkeypatch.setattr(settings, "SSO_REQUIRE_VERIFIED_EMAIL", True)
    assert await refused(db, False, {}, **linked, subject_trusted=True) is False
    assert await refused(db, False, {}, **linked, subject_trusted=False) is True
    assert await refused(db, False, {}, subject_id="sub-2", subject_trusted=True) is True
    assert await refused(db, None, {}, subject_id="sub-2", subject_trusted=False) is False
    monkeypatch.setattr(settings, "SSO_REQUIRE_VERIFIED_EMAIL", False)
    assert await refused(db, False, {}, subject_id="sub-2", subject_trusted=False) is False
    stored = {"require_verified_email": True}
    assert await refused(db, False, stored, subject_id="sub-2", subject_trusted=True) is True
    assert await refused(db, False, stored, **linked, subject_trusted=True) is False


async def test_linking_keeps_an_existing_display_name(db, roles):
    existing = await create_user(db, email="fed@example.com")
    existing.auth_provider = "sso"
    existing.display_name = "Chosen Name"
    await db.flush()
    assert (await provision(db)).display_name == "Chosen Name"


async def test_a_local_account_is_never_merged(db, roles):
    await create_user(db, email="fed@example.com")  # auth_provider="local"
    with pytest.raises(HTTPException) as exc:
        await provision(db)
    assert exc.value.status_code == 409
    assert exc.value.detail == (
        "A local account with this email already exists. "
        "Contact an administrator to link your SSO account."
    )


async def test_without_allow_create_no_account_is_minted(db, roles):
    with pytest.raises(HTTPException) as exc:
        await provision(db, allow_create=False)
    assert exc.value.status_code == 403
    assert exc.value.detail == (
        "No Turbo EA account exists for this identity, and one cannot be created "
        "automatically from an unverified proxy header. Ask an administrator to "
        "invite you, or enable identity-token verification on this instance."
    )
    assert (await db.execute(select(User))).scalars().all() == []


async def test_a_new_user_gets_the_default_role(db, roles):
    before = datetime.now(timezone.utc)
    created = await provision(db)
    assert (created.email, created.display_name, created.role) == (
        "fed@example.com",
        "Fed User",
        "member",
    )
    assert created.auth_provider == "sso"
    assert created.sso_subject_id == "sub-1"
    assert created.password_hash is None
    assert created.last_login >= before


async def test_a_new_user_without_a_name_is_named_after_the_mailbox(db, roles):
    assert (await provision(db, display_name="")).display_name == "fed"


async def test_the_admin_configured_default_role_is_used(db, roles):
    viewer = (await db.execute(select(Role).where(Role.key == "viewer"))).scalar_one()
    viewer.is_default = True
    await db.flush()
    assert (await provision(db)).role == "viewer"


async def test_an_archived_default_role_falls_back_to_member(db, roles):
    viewer = (await db.execute(select(Role).where(Role.key == "viewer"))).scalar_one()
    viewer.is_default = True
    viewer.is_archived = True
    await db.flush()
    assert (await provision(db)).role == "member"


async def test_an_invitation_sets_the_role_and_is_consumed(db, roles):
    db.add(SsoInvitation(email="fed@example.com", role="admin"))
    await db.flush()
    assert (await provision(db)).role == "admin"
    assert (await db.execute(select(SsoInvitation))).scalars().all() == []


async def test_an_invitation_is_ignored_when_not_honoured(db, roles):
    db.add(SsoInvitation(email="fed@example.com", role="admin"))
    await db.flush()
    assert (await provision(db, honour_invitation=False)).role == "member"
    assert len((await db.execute(select(SsoInvitation))).scalars().all()) == 1


async def test_an_invitation_for_another_address_is_ignored(db, roles):
    db.add(SsoInvitation(email="someone@example.com", role="admin"))
    await db.flush()
    assert (await provision(db)).role == "member"


# ── _is_bootstrap_admin / _resolve_proxy_role ───────────────────────────────


@pytest.mark.parametrize(
    "configured, email, expected",
    [
        ("boss@example.com", "boss@example.com", True),
        ("  Boss@Example.COM ", "boss@example.com", True),
        ("boss@example.com", "Boss@example.com", False),  # callers pass it lower-cased
        ("boss@example.com", "other@example.com", False),
        ("", "", False),
        ("   ", "", False),
    ],
)
def test_is_bootstrap_admin(monkeypatch, configured, email, expected):
    monkeypatch.setattr(settings, "PROXY_AUTH_BOOTSTRAP_ADMIN_EMAIL", configured)
    assert auth._is_bootstrap_admin(email) is expected


def identity(*roles: str, verified: bool = True, email: str = "p@example.com"):
    return proxy_auth_service.ProxyIdentity(
        email=email,
        display_name="P",
        subject_id="s",
        verified=verified,
        email_verified=None,
        roles=roles,
    )


@pytest.fixture
def role_map(monkeypatch):
    monkeypatch.setattr(settings, "PROXY_AUTH_BOOTSTRAP_ADMIN_EMAIL", "")
    monkeypatch.setattr(settings, "PROXY_AUTH_SHARED_SECRET", "")
    monkeypatch.setattr(
        settings, "PROXY_AUTH_ROLE_MAP", [("ea-admins", "admin"), ("ea-gone", "retired")]
    )


async def test_the_bootstrap_admin_always_wins(db, roles, role_map, monkeypatch):
    monkeypatch.setattr(settings, "PROXY_AUTH_BOOTSTRAP_ADMIN_EMAIL", "p@example.com")
    assert await auth._resolve_proxy_role(db, identity(verified=False)) == "admin"


async def test_no_map_or_no_claim_changes_nothing(db, roles, role_map, monkeypatch):
    assert await auth._resolve_proxy_role(db, identity()) is None
    monkeypatch.setattr(settings, "PROXY_AUTH_ROLE_MAP", [])
    assert await auth._resolve_proxy_role(db, identity("ea-admins")) is None


async def test_an_untrusted_identity_is_granted_nothing(db, roles, role_map, caplog):
    with caplog.at_level("WARNING", logger=auth.logger.name):
        assert await auth._resolve_proxy_role(db, identity("ea-admins", verified=False)) is None
    assert [r.getMessage() for r in caplog.records if r.name == auth.logger.name] == [
        "Ignoring TURBO_EA_PROXY_AUTH_ROLE_MAP for p@example.com: the identity was neither "
        "signature-verified nor accompanied by a shared secret."
    ]


async def test_a_shared_secret_makes_the_identity_trusted(db, roles, role_map, monkeypatch):
    monkeypatch.setattr(settings, "PROXY_AUTH_SHARED_SECRET", "s")
    assert await auth._resolve_proxy_role(db, identity("ea-admins", verified=False)) == "admin"


async def test_a_mapped_role_is_returned(db, roles, role_map):
    assert await auth._resolve_proxy_role(db, identity("EA-Admins")) == "admin"


async def test_an_unmatched_value_falls_back_to_the_default_role(db, roles, role_map):
    assert await auth._resolve_proxy_role(db, identity("unknown-group")) == "member"


async def test_an_undefined_target_falls_back_and_says_so(db, roles, role_map, caplog):
    with caplog.at_level("WARNING", logger=auth.logger.name):
        assert await auth._resolve_proxy_role(db, identity("ea-gone")) == "member"
    assert [r.getMessage() for r in caplog.records if r.name == auth.logger.name] == [
        "TURBO_EA_PROXY_AUTH_ROLE_MAP points at role 'retired', which is not defined. "
        "Falling back to the default role."
    ]


async def test_an_archived_target_falls_back_and_says_so(db, roles, role_map, caplog):
    await create_role(db, key="retired", label="Retired", permissions={})
    retired = (await db.execute(select(Role).where(Role.key == "retired"))).scalar_one()
    retired.is_archived = True
    await db.flush()
    with caplog.at_level("WARNING", logger=auth.logger.name):
        assert await auth._resolve_proxy_role(db, identity("ea-gone")) == "member"
    assert [r.getMessage() for r in caplog.records if r.name == auth.logger.name] == [
        "TURBO_EA_PROXY_AUTH_ROLE_MAP points at role 'retired', which is archived. "
        "Falling back to the default role."
    ]


# ── _resolve_mapped_role (shared with native SSO) ───────────────────────────

SSO_MAP = [("ea-admins", "admin"), ("ea-readers", "viewer"), ("ea-gone", "retired")]


async def test_mapped_role_changes_nothing_without_values_or_a_map(db, roles):
    assert await auth._resolve_mapped_role(db, (), SSO_MAP, source="M") is None
    assert await auth._resolve_mapped_role(db, ("ea-admins",), [], source="M") is None


async def test_mapped_role_returns_the_first_match_in_map_order(db, roles):
    values = ("EA-Readers", "ea-admins")
    assert await auth._resolve_mapped_role(db, values, SSO_MAP, source="M") == "admin"


async def test_mapped_role_without_a_match_is_the_default_role(db, roles):
    assert await auth._resolve_mapped_role(db, ("nobody",), SSO_MAP, source="M") == "member"


async def test_mapped_role_honours_the_configured_default(db, roles):
    viewer = (await db.execute(select(Role).where(Role.key == "viewer"))).scalar_one()
    viewer.is_default = True
    await db.flush()
    assert await auth._resolve_mapped_role(db, ("nobody",), SSO_MAP, source="M") == "viewer"


async def test_mapped_role_names_its_source_when_the_target_is_undefined(db, roles, caplog):
    with caplog.at_level("WARNING", logger=auth.logger.name):
        role = await auth._resolve_mapped_role(db, ("ea-gone",), SSO_MAP, source="The SSO role map")
    assert role == "member"
    assert [r.getMessage() for r in caplog.records if r.name == auth.logger.name] == [
        "The SSO role map points at role 'retired', which is not defined. "
        "Falling back to the default role."
    ]


async def test_mapped_role_falls_back_from_an_archived_target(db, roles):
    viewer = (await db.execute(select(Role).where(Role.key == "viewer"))).scalar_one()
    viewer.is_archived = True
    await db.flush()
    assert await auth._resolve_mapped_role(db, ("ea-readers",), SSO_MAP, source="M") == "member"


# ── _apply_directory_role ───────────────────────────────────────────────────


async def test_applying_no_role_or_the_same_role_changes_nothing(db, roles):
    person = await create_user(db, email="a@example.com", role="viewer")
    assert await auth._apply_directory_role(db, person, None) == (None, None)
    assert await auth._apply_directory_role(db, person, "viewer") == (None, None)
    assert person.role == "viewer"


async def test_applying_a_role_sets_it_and_reports_the_labels(db, roles):
    person = await create_user(db, email="a@example.com", role="viewer")
    changes, context = await auth._apply_directory_role(db, person, "admin")
    assert changes == {"role": {"old": "Viewer", "new": "Admin"}}
    assert context is None
    assert person.role == "admin"


async def test_an_unlabelled_role_is_reported_by_its_key(db, roles):
    person = await create_user(db, email="a@example.com", role="ghost")
    changes, _ = await auth._apply_directory_role(db, person, "member")
    assert changes == {"role": {"old": "ghost", "new": "Member"}}


async def test_the_last_active_admin_is_kept(db, roles, caplog):
    person = await create_user(db, email="only@example.com", role="admin")
    retired = await create_user(db, email="retired@example.com", role="admin")
    retired.is_active = False
    await db.flush()
    with caplog.at_level("WARNING", logger=auth.logger.name):
        changes, context = await auth._apply_directory_role(db, person, "viewer")
    assert (changes, context) == (None, {"last_admin_kept": True})
    assert person.role == "admin"
    assert [r.getMessage() for r in caplog.records if r.name == auth.logger.name] == [
        "Directory role map: kept only@example.com as admin instead of 'viewer', because "
        "they are the last active admin."
    ]


async def test_only_active_admins_count_towards_the_last_admin(db, roles):
    # other active accounts that are not admins do not make the admin demotable
    person = await create_user(db, email="only@example.com", role="admin")
    await create_user(db, email="m1@example.com", role="member")
    await create_user(db, email="m2@example.com", role="viewer")
    changes, context = await auth._apply_directory_role(db, person, "viewer")
    assert (changes, context) == (None, {"last_admin_kept": True})
    assert person.role == "admin"


async def test_a_role_change_is_logged_with_the_old_and_new_role(db, roles, caplog):
    person = await create_user(db, email="a@example.com", role="member")
    with caplog.at_level("INFO", logger=auth.logger.name):
        await auth._apply_directory_role(db, person, "viewer")
    assert [r.getMessage() for r in caplog.records if r.name == auth.logger.name] == [
        "Directory sign-in: role for a@example.com changed from 'member' to 'viewer'."
    ]
    assert [r.levelname for r in caplog.records if r.name == auth.logger.name] == ["INFO"]
    assert person.role == "viewer"


async def test_an_admin_is_demoted_while_another_admin_is_active(db, roles):
    person = await create_user(db, email="one@example.com", role="admin")
    await create_user(db, email="two@example.com", role="admin")
    changes, context = await auth._apply_directory_role(db, person, "viewer")
    assert changes == {"role": {"old": "Admin", "new": "Viewer"}}
    assert context is None
    assert person.role == "viewer"


@pytest.fixture
def user_selects(db):
    """Every ``SELECT … FROM users`` the session sends, rendered upper-case."""
    from sqlalchemy import event as sa_event

    statements: list[str] = []
    bind = db.sync_session.get_bind()

    def _record(conn, cursor, statement, parameters, context, executemany):
        text_ = " ".join(statement.split()).upper()
        if text_.startswith("SELECT") and " FROM USERS" in text_:
            statements.append(text_)

    sa_event.listen(bind, "before_cursor_execute", _record)
    yield statements
    sa_event.remove(bind, "before_cursor_execute", _record)


async def test_a_demotion_locks_the_active_admin_rows_before_counting(db, roles, user_selects):
    # two admins signing in at once must not both be demoted: the count runs
    # under FOR UPDATE, so the second transaction waits and re-reads
    person = await create_user(db, email="one@example.com", role="admin")
    await create_user(db, email="two@example.com", role="admin")
    user_selects.clear()
    await auth._apply_directory_role(db, person, "viewer")
    locked = [s for s in user_selects if "FOR UPDATE" in s]
    assert locked, user_selects
    # the lock selects the admin ids it counts, not a constant
    assert all(s.startswith("SELECT USERS.ID FROM USERS WHERE ") for s in locked), locked
    assert person.role == "viewer"


async def test_a_promotion_takes_no_lock(db, roles, user_selects):
    person = await create_user(db, email="a@example.com", role="viewer")
    user_selects.clear()
    await auth._apply_directory_role(db, person, "admin")
    assert not [s for s in user_selects if "FOR UPDATE" in s]
    assert person.role == "admin"


async def test_applying_a_role_never_commits(db, roles, monkeypatch):
    person = await create_user(db, email="a@example.com", role="viewer")

    async def no_commit():
        raise AssertionError("_apply_directory_role must not commit")

    monkeypatch.setattr(db, "commit", no_commit)
    await auth._apply_directory_role(db, person, "member")
    assert person.role == "member"


# ── _local_login_available ──────────────────────────────────────────────────


async def test_local_login_is_available_only_with_an_active_local_account(db, roles):
    assert await auth._local_login_available(db) is False
    fed = await create_user(db, email="sso@example.com")
    fed.auth_provider = "sso"
    await db.flush()
    assert await auth._local_login_available(db) is False
    local = await create_user(db, email="local@example.com")
    local.is_active = False
    await db.flush()
    assert await auth._local_login_available(db) is False
    local.is_active = True
    await db.flush()
    assert await auth._local_login_available(db) is True
