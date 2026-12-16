"""The daily check's community part: announce revoked installed extensions once,
disable nothing, and fetch nothing unless something revocable is installed."""

from __future__ import annotations

import json
from contextlib import asynccontextmanager

import pytest
from sqlalchemy import select

from app.config import settings
from app.models.extension import Extension
from app.models.notification import Notification
from app.services import extension_store_check as check
from app.services.extensions import community_catalog as cat
from tests.conftest import create_role, create_user
from tests.language_library import FakeLibrary
from tests.teax_helpers import make_keypair, trust_publisher_key

URL = "https://catalogue.example/dist/index.json"
STAMP = "2026-12-01T00:00:00Z"


def index_bytes(revoked=(), revoked_publishers=()) -> bytes:
    return json.dumps(
        {
            "format": cat.INDEX_FORMAT,
            "format_version": cat.INDEX_FORMAT_VERSION,
            "extensions": [],
            "revoked": list(revoked),
            "revoked_publishers": list(revoked_publishers),
        }
    ).encode()


def revoke(key: str, versions=None, reason: str = "It deletes cards.") -> dict:
    return {"key": key, "versions": versions, "reason": reason, "revoked_at": STAMP}


async def install(db, key: str, version: str = "1.0.0", name: str = "ISO") -> Extension:
    row = Extension(
        key=key,
        name=name,
        version=version,
        status="installed",
        enabled=True,
        capabilities=["content"],
        manifest={},
    )
    db.add(row)
    await db.flush()
    return row


@pytest.fixture
def server(monkeypatch, db) -> FakeLibrary:
    library = FakeLibrary().install(monkeypatch)

    @asynccontextmanager
    async def factory():
        library.open_sessions += 1
        try:
            yield db
        finally:
            library.open_sessions -= 1

    monkeypatch.setattr("app.database.async_session", factory)
    monkeypatch.setattr(settings, "EXTENSION_COMMUNITY_URL", URL)
    return library


@pytest.fixture
async def admin(db):
    await create_role(db, key="admin", permissions={"*": True})
    return await create_user(db, role="admin", email="admin@example.com")


async def revoked_notices(db) -> list[Notification]:
    rows = (
        await db.execute(
            select(Notification).where(Notification.type == check.REVOKED_NOTIFICATION_TYPE)
        )
    ).scalars()
    return [n for n in rows if (n.data or {}).get("kind") == "revoked"]


class TestPure:
    def test_only_community_and_publisher_installs_are_tracked(self, monkeypatch):
        trust_publisher_key(monkeypatch, "bob", make_keypair()[1])
        assert check.community_tracked({"community-alice--iso": "1.0.0"})
        assert check.community_tracked({"local-bob--jira": "1.0.0"})
        assert not check.community_tracked({"local-jira": "1.0.0", "sample": "1.0.0"})
        assert not check.community_tracked({})

    def test_revoked_installed(self):
        index = cat.build_index({"revoked": [revoke("community-alice--iso", ["1.0.0"])]})
        rows = [
            Extension(key="community-alice--iso", name="ISO", version="1.0.0"),
            Extension(key="community-alice--soc", name="SOC", version="1.0.0"),
            Extension(key="community-alice--iso2", name="ISO2", version="2.0.0"),
        ]
        (hit,) = check.revoked_installed(index, rows)
        assert (hit.key, hit.version, hit.reason) == (
            "community-alice--iso",
            "1.0.0",
            "It deletes cards.",
        )


class TestRecordRevocations:
    async def test_announces_once_and_disables_nothing(self, db, admin):
        row = await install(db, "community-alice--iso")
        index = cat.build_index({"revoked": [revoke("community-alice--iso")]})

        rows = await check.record_revocations(db, index)
        assert [r["user_id"] for r in rows] == [admin.id]
        assert rows[0]["title"] == "ISO has been revoked"
        assert "It deletes cards." in rows[0]["message"]
        assert rows[0]["link"] == "/admin/extensions"
        assert rows[0]["data"] == {
            "kind": "revoked",
            "key": "community-alice--iso",
            "version": "1.0.0",
            "reason": "It deletes cards.",
        }
        assert await check.record_revocations(db, index) == []
        assert row.enabled is True and row.status == "installed"

    async def test_a_newly_revoked_version_is_announced_again(self, db, admin):
        row = await install(db, "community-alice--iso")
        index = cat.build_index({"revoked": [revoke("community-alice--iso")]})
        await check.record_revocations(db, index)
        row.version = "1.1.0"
        await db.flush()
        assert len(await check.record_revocations(db, index)) == 1

    async def test_nothing_revoked(self, db, admin):
        await install(db, "community-alice--iso")
        assert await check.record_revocations(db, cat.Index()) == []


class TestCheckCommunityRevocations:
    async def test_no_url_means_no_request(self, server, db, monkeypatch):
        monkeypatch.setattr(settings, "EXTENSION_COMMUNITY_URL", "")
        await install(db, "community-alice--iso")
        assert await check.check_community_revocations() == 0
        assert server.requested == []

    async def test_nothing_revocable_installed_means_no_request(self, server, db):
        await install(db, "local-jira")
        await install(db, "sample-ext")
        assert await check.check_community_revocations() == 0
        assert server.requested == []

    async def test_notifies_admins_of_a_revoked_install(self, server, db, admin):
        await install(db, "community-alice--iso")
        server.serve(URL, index_bytes(revoked=[revoke("community-alice--iso")]))

        assert await check.check_community_revocations() == 1
        assert server.open_at_request == [0]
        (notice,) = await revoked_notices(db)
        assert notice.user_id == admin.id
        # The second day says nothing new.
        assert await check.check_community_revocations() == 0
        assert len(await revoked_notices(db)) == 1

    async def test_a_revoked_publisher(self, server, db, admin, monkeypatch):
        trust_publisher_key(monkeypatch, "bob", make_keypair()[1])
        await install(db, "local-bob--jira", name="Jira")
        server.serve(
            URL,
            index_bytes(
                revoked_publishers=[
                    {"publisher": "bob", "reason": "Key leaked.", "revoked_at": STAMP}
                ]
            ),
        )
        assert await check.check_community_revocations() == 1
        (notice,) = await revoked_notices(db)
        assert notice.data["reason"] == "Key leaked."

    async def test_an_unreachable_catalogue_is_quiet(self, server, db, admin):
        await install(db, "community-alice--iso")
        assert await check.check_community_revocations() == 0
        assert len(server.requested) == 1
        assert await revoked_notices(db) == []

    async def test_the_refreshed_index_is_cached(self, server, db, admin):
        await install(db, "community-alice--iso")
        server.serve(URL, index_bytes(revoked=[revoke("community-alice--iso")]))
        await check.check_community_revocations()
        cached = await cat.revocations(db, URL)
        assert cat.revocation_for(cached, "community-alice--iso", "1.0.0") == "It deletes cards."


# ---------------------------------------------------------------------------
# Exact values the mutation run showed no test compared.
# ---------------------------------------------------------------------------


class TestRecordRevocationsExact:
    async def test_the_notice_says_nothing_is_disabled(self, db, admin):
        await install(db, "community-alice--iso")
        index = cat.build_index({"revoked": [revoke("community-alice--iso")]})
        (row,) = await check.record_revocations(db, index)
        assert row["message"] == (
            "The community catalogue revoked ISO 1.0.0: It deletes cards. "
            "It keeps running until you disable or uninstall it."
        )

    async def test_a_removed_extension_is_not_announced(self, db, admin):
        row = await install(db, "community-alice--iso")
        row.status = "removed"
        await db.flush()
        index = cat.build_index({"revoked": [revoke("community-alice--iso")]})
        assert await check.record_revocations(db, index) == []

    async def test_the_settings_row_it_creates_is_whole(self, db, admin):
        from app.models.app_settings import AppSettings

        assert await check._settings_row(db) is None
        await install(db, "community-alice--iso")
        index = cat.build_index({"revoked": [revoke("community-alice--iso")]})
        await check.record_revocations(db, index)
        await db.flush()
        row = (await db.execute(select(AppSettings))).scalar_one()
        assert row.id == "default"
        assert row.email_settings == {}
        assert row.general_settings == {
            check.STATE_SETTING: {check.REVOKED_STATE: ["community-alice--iso@1.0.0"]}
        }

    async def test_whoever_may_manage_extensions_is_told(self, db):
        await create_role(db, key="extensions", permissions={check.ADMIN_PERMISSION: True})
        await create_role(db, key="viewer", permissions={"inventory.view": True})
        keeper = await create_user(db, role="extensions", email="keeper@example.com")
        await create_user(db, role="viewer", email="viewer@example.com")
        await install(db, "community-alice--iso")
        index = cat.build_index({"revoked": [revoke("community-alice--iso")]})
        rows = await check.record_revocations(db, index)
        assert [r["user_id"] for r in rows] == [keeper.id]


class TestCheckCommunityRevocationsLog:
    async def test_an_unreachable_catalogue_is_logged_with_its_code(
        self, server, db, admin, caplog
    ):
        import logging

        await install(db, "community-alice--iso")
        with caplog.at_level(logging.INFO, logger="app.services.extension_store_check"):
            assert await check.check_community_revocations() == 0
        lines = [
            r.getMessage() for r in caplog.records if r.name == "app.services.extension_store_check"
        ]
        assert lines == [f"Community extension catalogue not refreshed: {cat.UNREACHABLE}"]
