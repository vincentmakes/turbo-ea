"""The rules that end a session, and the settings around them. No database."""

from __future__ import annotations

import logging
import runpy
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path

import pytest
import yaml

from app import config, main
from app.config import settings
from app.models.mcp_session import McpSession
from app.models.user import SETUP_LINK_TTL, User
from app.services import session_validity as sv
from app.services.workspace_io.exporter import USER_SHEET_COLUMNS

NOW = datetime(2026, 1, 31, 12, 0, 0, 500_000, tzinfo=timezone.utc)
STAMP = NOW.timestamp()


@pytest.mark.parametrize(
    "claims, cutoff, refused",
    [
        ({"iat": STAMP - 1}, None, False),
        ({}, None, False),
        ({"iat": STAMP - 0.001}, NOW, True),
        ({"iat": STAMP}, NOW, False),
        ({"iat": STAMP + 0.001}, NOW, False),
        ({}, NOW, True),
    ],
)
def test_a_token_from_before_the_cut_off(claims, cutoff, refused):
    assert sv.issued_before(claims, cutoff) is refused


def test_the_sign_in_time():
    assert sv.signed_in_at({"auth_time": 3, "iat": 5}) == 3
    assert sv.signed_in_at({"iat": 5}) == 5
    assert sv.signed_in_at({}) == 0


def test_the_age_a_session_may_be_renewed_at(monkeypatch):
    monkeypatch.setattr(settings, "SESSION_MAX_AGE_DAYS", 2)
    limit = (NOW - timedelta(days=2)).timestamp()
    assert sv.too_old_to_renew({"auth_time": limit}, NOW) is False
    assert sv.too_old_to_renew({"auth_time": limit - 1, "iat": STAMP}, NOW) is True


@pytest.mark.parametrize(
    "own, target, allowed",
    [
        ({"*": True}, {"admin.users": True}, True),
        ({"*": True}, {"*": True}, True),
        ({"a": True, "b": True}, {"a": True}, True),
        ({"a": True}, {"a": True, "b": False}, True),
        ({"a": True}, {"a": True, "b": True}, False),
        ({"a": True, "b": False}, {"b": True}, False),
        ({"a": True}, {"*": True}, False),
        ({"*": False, "a": True}, {"b": True}, False),
    ],
)
def test_which_role_may_be_viewed_as(own, target, allowed):
    assert sv.may_view_as(own, target) is allowed


@pytest.mark.parametrize(
    "claims, role, permissions, holds",
    [
        ({"role": "x"}, "y", {}, True),
        ({"role": "s", "impersonated_role": "v"}, "s", {"admin.impersonate": True}, True),
        ({"role": "s", "impersonated_role": "v"}, "s", {"*": True}, True),
        ({"role": "s", "impersonated_role": "v"}, "s", {"admin.impersonate": False}, False),
        ({"role": "s", "impersonated_role": "v"}, "s", {"a": True}, False),
        ({"role": "s", "impersonated_role": "v"}, "t", {"*": True}, False),
    ],
)
def test_when_a_viewed_role_still_counts(claims, role, permissions, holds):
    assert sv.impersonation_holds(claims, role, permissions) is holds


async def test_ending_the_sessions_stamps_the_cut_off_and_the_connections(monkeypatch):
    class Frozen(datetime):
        @classmethod
        def now(cls, tz=None):
            return datetime.fromtimestamp(STAMP, tz)

    earlier = NOW - timedelta(days=1)
    live = McpSession()
    ended = McpSession(revoked_at=earlier, revoked_reason="revoked_by_user")

    class Session:
        async def scalars(self, _query):
            return [live, ended]

    monkeypatch.setattr(sv, "datetime", Frozen)
    person = User(id=uuid.uuid4())
    await sv.end_sessions(Session(), person)
    # A naive time would never equal this one.
    assert person.sessions_valid_after == NOW
    assert (live.revoked_at, live.revoked_reason) == (NOW, "sessions_ended")
    assert (ended.revoked_at, ended.revoked_reason) == (earlier, "revoked_by_user")


def test_a_setup_link_starts_its_week_when_it_is_set():
    assert SETUP_LINK_TTL == timedelta(days=7)
    before = datetime.now(timezone.utc)
    user = User(password_setup_token="t")
    after = datetime.now(timezone.utc)
    assert before + SETUP_LINK_TTL <= user.password_setup_token_expires_at <= after + SETUP_LINK_TTL
    assert user.password_setup_token == "t"
    user.password_setup_token = None
    assert user.password_setup_token is None
    assert user.password_setup_token_expires_at is None


def test_the_new_columns_stay_out_of_a_workspace_bundle():
    assert {"sessions_valid_after", "password_setup_token_expires_at"}.isdisjoint(
        USER_SHEET_COLUMNS
    )


def test_relinking_is_off_and_said_in_the_log_when_on(monkeypatch, caplog):
    assert settings.SSO_ALLOW_RELINK is False
    assert settings.SESSION_MAX_AGE_DAYS == 30
    with caplog.at_level(logging.WARNING):
        main._warn_if_sso_relink_allowed()
        assert caplog.messages == []
        monkeypatch.setattr(settings, "SSO_ALLOW_RELINK", True)
        main._warn_if_sso_relink_allowed()
    (message,) = caplog.messages
    assert message == (
        "TURBO_EA_SSO_ALLOW_RELINK is on: an SSO sign-in may take over an account "
        "linked to another identity when the email address matches. Switch it off "
        "once everyone has signed in through the new identity provider."
    )


@pytest.mark.parametrize(
    "value, on",
    [(None, False), ("", False), ("false", False), ("0", False)]
    + [(v, True) for v in ("1", "true", "TRUE", "yes")],
)
def test_the_verified_email_switch_is_read_from_the_environment(monkeypatch, value, on):
    name = "TURBO_EA_SSO_REQUIRE_VERIFIED_EMAIL"
    if value is None:
        monkeypatch.delenv(name, raising=False)
    else:
        monkeypatch.setenv(name, value)
    # A fresh copy of the module: the running settings stay as they are.
    fresh = runpy.run_path(config.__file__)["settings"]
    assert fresh.SSO_REQUIRE_VERIFIED_EMAIL is on
    assert fresh.SSO_ALLOW_RELINK is settings.SSO_ALLOW_RELINK


def test_compose_hands_the_verified_email_switch_to_the_backend():
    compose = Path(__file__).resolve().parents[3] / "docker-compose.yml"
    backend = yaml.safe_load(compose.read_text(encoding="utf-8"))["services"]["backend"]
    name = "TURBO_EA_SSO_REQUIRE_VERIFIED_EMAIL"
    assert backend["environment"][name] == f"${{{name}:-false}}"
