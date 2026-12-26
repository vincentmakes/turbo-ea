"""Set-password (invitation) links end: after seven days, and when the account's
email changes, it becomes an SSO account or it is deactivated."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone

import pytest
from sqlalchemy import select

import app.services.email_service as email_service
from app.api.v1 import auth, users
from app.core.permissions import MEMBER_PERMISSIONS
from app.models.audit_log import AuditLogEntry
from app.models.sso_invitation import SsoInvitation
from app.models.user import User
from tests.conftest import auth_headers, create_role, create_user

SET = "/api/v1/auth/set-password"
VALIDATE = "/api/v1/auth/validate-setup-token"
PASSWORD = "Another1Pass"
GENERIC = {"detail": "Invalid or expired setup token"}


@pytest.fixture
async def env(db):
    await create_role(db, key="admin", permissions={"*": True})
    await create_role(db, key="member", permissions=MEMBER_PERMISSIONS)
    admin = await create_user(db, email="admin@test.com", role="admin")
    invited = User(
        email="old@test.com",
        display_name="Invited",
        role="member",
        auth_provider="local",
        password_setup_token="link-1",
    )
    db.add(invited)
    await db.commit()
    return admin, invited


async def _works(client, token="link-1") -> bool:
    checked = await client.get(VALIDATE, params={"token": token})
    if checked.status_code == 200:
        return True
    assert (checked.status_code, checked.json()) == (404, GENERIC)
    refused = await client.post(SET, json={"token": token, "password": PASSWORD})
    assert (refused.status_code, refused.json()) == (404, GENERIC)
    return False


async def _patch(client, admin, user, body) -> None:
    resp = await client.patch(f"/api/v1/users/{user.id}", json=body, headers=auth_headers(admin))
    assert resp.status_code == 200, resp.text


class TestAge:
    async def test_a_link_is_good_for_seven_days(self, client, db, env):
        _admin, invited = env
        left = invited.password_setup_token_expires_at - datetime.now(timezone.utc)
        assert timedelta(days=6, hours=23, minutes=59) < left <= timedelta(days=7)
        resp = await client.post(SET, json={"token": "link-1", "password": PASSWORD})
        assert resp.status_code == 200
        me = await client.get(
            "/api/v1/auth/me", headers={"Authorization": f"Bearer {resp.json()['access_token']}"}
        )
        assert me.status_code == 200
        await db.refresh(invited)
        assert invited.password_setup_token is None
        assert invited.password_setup_token_expires_at is None
        assert invited.sessions_valid_after is not None

    async def test_an_expired_link_answers_like_an_unknown_one(self, client, db, env):
        _admin, invited = env
        invited.password_setup_token_expires_at = datetime.now(timezone.utc) - timedelta(seconds=1)
        await db.commit()
        assert await _works(client) is False
        await db.rollback()
        (row,) = (await db.execute(select(AuditLogEntry))).scalars().all()
        assert (row.action, row.outcome) == ("auth.password.set", "failure")
        assert row.subject_email == "old@test.com"
        assert row.details == {"reason": "invalid_token"}

    async def test_a_link_without_an_end_is_refused(self, client, db, env):
        _admin, invited = env
        invited.password_setup_token_expires_at = None
        await db.commit()
        assert await _works(client) is False
        await db.refresh(invited)
        assert invited.password_hash is None


class TestWhoMayUseALink:
    @pytest.mark.parametrize(
        "change",
        [
            {"is_active": False},
            {"auth_provider": "sso"},
            {"access_expires_at": datetime(2020, 1, 1, tzinfo=timezone.utc)},
        ],
    )
    async def test_not_an_account_that_may_not_sign_in_with_a_password(
        self, client, db, env, change
    ):
        _admin, invited = env
        for field, value in change.items():
            setattr(invited, field, value)
        await db.commit()
        assert await _works(client) is False
        await db.refresh(invited)
        assert invited.password_hash is None

    def test_the_rule(self):
        now = datetime.now(timezone.utc)
        user = User(email="a@b.c", auth_provider="local", is_active=True)
        user.password_setup_token = "t"
        assert auth.setup_link_works(user, now) is True
        end = user.password_setup_token_expires_at
        assert auth.setup_link_works(user, end - timedelta(microseconds=1)) is True
        assert auth.setup_link_works(user, end) is False
        user.password_setup_token_expires_at = None
        assert auth.setup_link_works(user, now) is False


class TestWhatCancelsALink:
    @pytest.fixture
    async def with_reset(self, db, env):
        _admin, invited = env
        invited.password_reset_token = "reset-1"
        invited.password_reset_expires_at = datetime.now(timezone.utc) + timedelta(minutes=30)
        await db.commit()
        return env

    def _links(self, user) -> tuple:
        return (
            user.password_setup_token,
            user.password_setup_token_expires_at,
            user.password_reset_token,
            user.password_reset_expires_at,
        )

    @pytest.mark.parametrize(
        "body", [{"email": "new@test.com"}, {"auth_provider": "sso"}, {"is_active": False}]
    )
    async def test_the_three_changes(self, client, db, with_reset, body):
        admin, invited = with_reset
        await _patch(client, admin, invited, body)
        await db.refresh(invited)
        assert self._links(invited) == (None, None, None, None)
        assert await _works(client) is False

    async def test_a_bulk_deactivation(self, client, db, with_reset):
        admin, invited = with_reset
        resp = await client.patch(
            "/api/v1/users/bulk",
            json={"ids": [str(invited.id)], "updates": {"is_active": False}},
            headers=auth_headers(admin),
        )
        assert resp.status_code == 200
        await db.refresh(invited)
        assert self._links(invited) == (None, None, None, None)

    async def test_another_edit_leaves_them(self, client, db, with_reset):
        admin, invited = with_reset
        before = self._links(invited)
        assert None not in before
        body = {"email": "old@test.com", "is_active": True, "auth_provider": "local"}
        await _patch(client, admin, invited, {**body, "display_name": "Renamed"})
        resp = await client.patch(
            "/api/v1/users/bulk",
            json={"ids": [str(invited.id)], "updates": {"role": "member", "is_active": True}},
            headers=auth_headers(admin),
        )
        assert resp.status_code == 200
        await db.refresh(invited)
        assert self._links(invited) == before


class TestTheInvitationFollowsTheEmail:
    async def _invitations(self, db) -> list[tuple[str, str]]:
        rows = (await db.execute(select(SsoInvitation).order_by(SsoInvitation.email))).scalars()
        return [(row.email, row.role) for row in rows]

    async def test_it_moves_with_its_role(self, client, db, env):
        admin, invited = env
        db.add(SsoInvitation(email="old@test.com", role="member"))
        db.add(SsoInvitation(email="other@test.com", role="admin"))
        await db.commit()
        await _patch(client, admin, invited, {"email": "new@test.com"})
        db.expire_all()
        assert await self._invitations(db) == [
            ("new@test.com", "member"),
            ("other@test.com", "admin"),
        ]

    async def test_one_the_new_address_already_has_is_kept(self, client, db, env):
        admin, invited = env
        db.add(SsoInvitation(email="old@test.com", role="admin"))
        db.add(SsoInvitation(email="new@test.com", role="member"))
        await db.commit()
        await _patch(client, admin, invited, {"email": "new@test.com"})
        db.expire_all()
        assert await self._invitations(db) == [("new@test.com", "member")]

    @pytest.mark.parametrize(
        "subject, after", [("proxy:old@test.com", None), ("real-id", "real-id")]
    )
    async def test_only_the_old_addresss_placeholder_is_cleared(
        self, client, db, env, subject, after
    ):
        admin, invited = env
        invited.auth_provider, invited.sso_subject_id = "sso", subject
        await db.commit()
        await _patch(client, admin, invited, {"email": "new@test.com"})
        await db.refresh(invited)
        assert invited.sso_subject_id == after


class TestResend:
    async def _resend(self, client, db, admin, monkeypatch) -> dict:
        sent: list[dict] = []

        async def fake(**kwargs):
            sent.append(kwargs)
            return True

        monkeypatch.setattr(email_service, "send_notification_email", fake)
        invitation = SsoInvitation(email="old@test.com", role="member")
        db.add(invitation)
        await db.commit()
        resp = await client.post(
            f"/api/v1/users/invitations/{invitation.id}/resend", headers=auth_headers(admin)
        )
        assert resp.status_code == 200
        (mail,) = sent
        return mail

    async def test_it_carries_a_new_link_with_a_full_week(self, client, db, env, monkeypatch):
        admin, invited = env
        invited.password_setup_token_expires_at = datetime.now(timezone.utc) - timedelta(days=1)
        mail = await self._resend(client, db, admin, monkeypatch)
        await db.refresh(invited)
        assert invited.password_setup_token not in (None, "link-1")
        assert mail["link"] == f"/auth/set-password?token={invited.password_setup_token}"
        assert mail["message"].endswith("The link is valid for 7 days.")
        left = invited.password_setup_token_expires_at - datetime.now(timezone.utc)
        assert left > timedelta(days=6, hours=23)
        assert await _works(client, invited.password_setup_token) is True
        assert await _works(client) is False

    async def test_after_the_link_was_cancelled_there_is_one_again(
        self, client, db, env, monkeypatch
    ):
        admin, invited = env
        invited.password_setup_token = None
        mail = await self._resend(client, db, admin, monkeypatch)
        await db.refresh(invited)
        assert invited.password_setup_token is not None
        assert mail["link"].endswith(invited.password_setup_token)

    def test_who_gets_a_new_link(self):
        def user(**kwargs):
            return User(**{"auth_provider": "local", "is_active": True, **kwargs})

        assert users._new_setup_link(None) is None
        for no_link in (
            user(password_hash="x"),
            user(auth_provider="sso"),
            user(is_active=False),
        ):
            assert users._new_setup_link(no_link) is None
            assert no_link.password_setup_token is None
        invited = user()
        assert users._new_setup_link(invited) == invited.password_setup_token
        assert len(invited.password_setup_token) == 64
