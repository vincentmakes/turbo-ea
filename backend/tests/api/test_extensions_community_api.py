"""API tests for the community extension catalogue and the publisher tier."""

from __future__ import annotations

import hashlib
import json
from typing import Any

import pytest
from sqlalchemy import select

from app.api.v1 import extensions as ext_api
from app.config import settings
from app.models.extension import ExtensionInstall
from app.services.extensions import community_catalog as cat
from app.services.extensions import installer as ext_installer
from app.services.extensions.registry import extension_registry
from tests.api.test_extensions_api import (
    CONTENT_PACK,
    _audit_rows,
    _noop_job,
    catalog_payload,
    make_admin,
    make_member,
    mock_store,
    upload_and_preview,
)
from tests.conftest import auth_headers, create_tag_group
from tests.language_library import FakeLibrary
from tests.teax_helpers import (
    build_teax,
    make_keypair,
    trust_community_key,
    trust_publisher_key,
    trust_test_key,
)

URL = "https://catalogue.example/dist/index.json"
DATA_KEY = "community-alice--iso"
CODE_KEY = "local-bob--jira"
STAMP = "2026-12-01T00:00:00Z"
CATALOG = "/api/v1/admin/extensions/community/catalog"
INSTALL = "/api/v1/admin/extensions/community/install"

PACK = {
    "TagGroups": [{"name": "ISO 27001", "description": "Annex A", "mode": "multi"}],
}


@pytest.fixture(autouse=True)
def _reset_registry():
    extension_registry.clear()
    yield
    extension_registry.clear()


@pytest.fixture
def keys(monkeypatch, tmp_path, db):
    """Vendor, community and publisher ``bob`` keys; the catalogue on a fake host."""
    vendor, vendor_pub = make_keypair()
    community, community_pub = make_keypair()
    bob, bob_pub = make_keypair()
    trust_test_key(monkeypatch, vendor_pub)
    trust_community_key(monkeypatch, community_pub)
    trust_publisher_key(monkeypatch, "bob", bob_pub)
    monkeypatch.setattr(settings, "ENVIRONMENT", "development")
    monkeypatch.setattr(settings, "EXTENSION_COMMUNITY_URL", URL)
    monkeypatch.setattr(ext_api, "_UPLOAD_DIR", tmp_path / "uploads")
    monkeypatch.setattr(ext_installer, "EXTENSIONS_DIR", tmp_path / "extensions")
    monkeypatch.setattr(ext_api, "_verify_and_preview_job", _noop_job)
    monkeypatch.setattr(ext_api, "_apply_job", _noop_job)
    return {"vendor": vendor, "community": community, "bob": bob, "bob_pub": bob_pub}


@pytest.fixture
def server(monkeypatch, db) -> FakeLibrary:
    library = FakeLibrary().install(monkeypatch)
    library.count_sessions(monkeypatch, db)
    return library


def community_bundle(private, key: str = DATA_KEY, version: str = "1.0.0") -> bytes:
    files = {"content/pack.json": json.dumps(PACK).encode()}
    return build_teax(private, files=files, key=key, version=version)


def code_bundle(private, key: str = CODE_KEY) -> bytes:
    files = {"content/pack.json": json.dumps(CONTENT_PACK).encode()}
    return build_teax(private, files=files, key=key)


def entry_for(raw: bytes, key: str, **kw: Any) -> dict[str, Any]:
    code = not key.startswith("community-")
    entry = {
        "key": key,
        "tier": "code" if code else "data",
        "publisher": key.split("-", 1)[1].split("--")[0],
        "name": "Jira sync" if code else "ISO 27001",
        "summary": "A summary.",
        "version": "1.0.0",
        "core_min": "0.0.1",
        "capabilities": ["content"],
        "sha256": hashlib.sha256(raw).hexdigest(),
        "size": len(raw),
        "published_at": STAMP,
    }
    entry.update(kw)
    return entry


def publish(
    server: FakeLibrary,
    *bundles: tuple[bytes, dict[str, Any]],
    revoked=(),
    revoked_publishers=(),
) -> None:
    for raw, entry in bundles:
        server.serve(cat.bundle_url(URL, entry["key"], entry["version"]), raw)
    server.serve(
        URL,
        {
            "format": cat.INDEX_FORMAT,
            "format_version": cat.INDEX_FORMAT_VERSION,
            "extensions": [entry for _, entry in bundles],
            "revoked": list(revoked),
            "revoked_publishers": list(revoked_publishers),
        },
    )


def revoke(key: str, versions=None) -> dict:
    return {"key": key, "versions": versions, "reason": "It deletes cards.", "revoked_at": STAMP}


async def install_via_catalogue(client, db, admin, key: str) -> ExtensionInstall:
    res = await client.post(INSTALL, json={"key": key}, headers=auth_headers(admin))
    assert res.status_code == 202, res.text
    install = (
        await db.execute(select(ExtensionInstall).where(ExtensionInstall.id == res.json()["id"]))
    ).scalar_one()
    await ext_api.run_verify_and_preview(db, install, admin)
    return install


async def apply(client, db, admin, install) -> None:
    res = await client.post(
        f"/api/v1/admin/extensions/install/{install.id}/apply", headers=auth_headers(admin)
    )
    assert res.status_code == 202, res.text
    await ext_api.run_apply(db, install, admin)


# ---------------------------------------------------------------------------
# GET /community/catalog
# ---------------------------------------------------------------------------


class TestCatalogRoute:
    async def test_lists_entries_for_this_instance(self, client, db, keys, server):
        admin = await make_admin(db)
        data = community_bundle(keys["community"])
        code = code_bundle(keys["bob"])
        publish(
            server,
            (data, entry_for(data, DATA_KEY)),
            (code, entry_for(code, CODE_KEY, publisher_key=keys["bob_pub"])),
        )
        res = await client.get(CATALOG, headers=auth_headers(admin))
        assert res.status_code == 200, res.text
        body = res.json()
        assert body["enabled"] is True and body["status"] == "ok"
        assert body["data_tier_available"] is True
        assert body["repo_url"] is None  # not the default index
        items = {i["key"]: i for i in body["items"]}
        assert set(items) == {DATA_KEY, CODE_KEY}
        assert items[DATA_KEY]["publisher_trust"] is None
        assert items[CODE_KEY]["publisher_trust"] == "trusted"
        assert items[CODE_KEY]["trust_line"] == f"bob={keys['bob_pub']}"
        assert server.open_at_request == [0]

    async def test_revoked_entries_are_not_listed(self, client, db, keys, server):
        admin = await make_admin(db)
        data = community_bundle(keys["community"])
        publish(server, (data, entry_for(data, DATA_KEY)), revoked=[revoke(DATA_KEY)])
        res = await client.get(CATALOG, headers=auth_headers(admin))
        assert res.json()["items"] == []

    async def test_switched_off(self, client, db, keys, server, monkeypatch):
        admin = await make_admin(db)
        monkeypatch.setattr(settings, "EXTENSION_COMMUNITY_URL", "")
        res = await client.get(CATALOG, headers=auth_headers(admin))
        assert res.status_code == 200
        assert res.json()["enabled"] is False
        assert server.requested == []

    async def test_unreachable(self, client, db, keys, server):
        admin = await make_admin(db)
        res = await client.get(CATALOG, params={"refresh": True}, headers=auth_headers(admin))
        assert res.json()["status"] == "unreachable"

    async def test_member_is_refused(self, client, db, keys, server):
        member = await make_member(db)
        res = await client.get(CATALOG, headers=auth_headers(member))
        assert res.status_code == 403
        assert server.requested == []

    async def test_rejects_a_bad_refresh_flag(self, client, db, keys, server):
        admin = await make_admin(db)
        res = await client.get(CATALOG, params={"refresh": "maybe"}, headers=auth_headers(admin))
        assert res.status_code == 422


# ---------------------------------------------------------------------------
# POST /community/install
# ---------------------------------------------------------------------------


class TestInstallRoute:
    async def test_a_data_pack_installs_and_applies_append_only(self, client, db, keys, server):
        admin = await make_admin(db)
        data = community_bundle(keys["community"])
        publish(server, (data, entry_for(data, DATA_KEY)))

        install = await install_via_catalogue(client, db, admin, DATA_KEY)
        assert install.status == "previewed", install.error_message
        assert install.extension_key == DATA_KEY
        await apply(client, db, admin, install)
        assert install.status == "installed", install.error_message

        res = await client.get("/api/v1/admin/extensions", headers=auth_headers(admin))
        (row,) = res.json()
        assert (row["origin"], row["publisher"], row["revoked"]) == ("community", "alice", None)
        assert row["entitlement"]["state"] == "free"

        rows = await _audit_rows(db, "admin.extension.community.")
        (audit,) = rows
        assert audit.outcome == "success"
        assert audit.details["context"]["tier"] == "data"
        assert audit.details["context"]["sha256"] == hashlib.sha256(data).hexdigest()

    async def test_a_pack_that_would_change_existing_rows_fails_its_preview(
        self, client, db, keys, server
    ):
        admin = await make_admin(db)
        await create_tag_group(db, name="ISO 27001", description="Ours")
        data = community_bundle(keys["community"])
        publish(server, (data, entry_for(data, DATA_KEY)))
        install = await install_via_catalogue(client, db, admin, DATA_KEY)
        assert install.status == "failed"
        assert "only add to this workspace" in install.error_message

    async def test_a_publisher_extension(self, client, db, keys, server):
        admin = await make_admin(db)
        code = code_bundle(keys["bob"])
        publish(server, (code, entry_for(code, CODE_KEY, publisher_key=keys["bob_pub"])))
        install = await install_via_catalogue(client, db, admin, CODE_KEY)
        assert install.status == "previewed", install.error_message
        await apply(client, db, admin, install)
        res = await client.get("/api/v1/admin/extensions", headers=auth_headers(admin))
        (row,) = res.json()
        assert (row["origin"], row["publisher"]) == ("publisher", "bob")
        assert row["entitlement"]["state"] == "free"

    async def test_member_is_refused(self, client, db, keys, server):
        member = await make_member(db)
        res = await client.post(INSTALL, json={"key": DATA_KEY}, headers=auth_headers(member))
        assert res.status_code == 403
        assert server.requested == []

    @pytest.mark.parametrize("key", ["../etc", "A", "community-alice--ISO", "x" * 65, ""])
    async def test_rejects_a_malformed_key(self, client, db, keys, server, key):
        admin = await make_admin(db)
        res = await client.post(INSTALL, json={"key": key}, headers=auth_headers(admin))
        assert res.status_code == 422
        assert server.requested == []

    async def refused(self, client, admin, key: str = DATA_KEY) -> tuple[int, dict]:
        res = await client.post(INSTALL, json={"key": key}, headers=auth_headers(admin))
        return res.status_code, res.json()["detail"]

    async def test_switched_off(self, client, db, keys, server, monkeypatch):
        admin = await make_admin(db)
        monkeypatch.setattr(settings, "EXTENSION_COMMUNITY_URL", "")
        status, detail = await self.refused(client, admin)
        assert (status, detail["code"]) == (404, "community_disabled")
        assert detail["message"] == cat.MESSAGES[cat.DISABLED]

    async def test_not_listed(self, client, db, keys, server):
        admin = await make_admin(db)
        publish(server)
        assert await self.refused(client, admin) == (
            404,
            {"code": "not_in_catalogue", "message": cat.MESSAGES[cat.NOT_LISTED]},
        )

    async def test_revoked(self, client, db, keys, server):
        admin = await make_admin(db)
        data = community_bundle(keys["community"])
        publish(server, (data, entry_for(data, DATA_KEY)), revoked=[revoke(DATA_KEY, ["1.0.0"])])
        status, detail = await self.refused(client, admin)
        assert (status, detail["code"]) == (409, "revoked")

    async def test_untrusted_publisher(self, client, db, keys, server, monkeypatch):
        admin = await make_admin(db)
        code = code_bundle(keys["bob"])
        publish(server, (code, entry_for(code, CODE_KEY, publisher_key=keys["bob_pub"])))
        monkeypatch.setattr(settings, "EXTENSION_LOCAL_PUBLIC_KEYS", "")
        status, detail = await self.refused(client, admin, CODE_KEY)
        assert (status, detail["code"]) == (409, "publisher_not_trusted")
        assert "EXTENSION_LOCAL_PUBLIC_KEYS" in detail["message"]

    async def test_unreachable(self, client, db, keys, server):
        admin = await make_admin(db)
        status, detail = await self.refused(client, admin)
        assert (status, detail["code"]) == (502, "catalogue_unreachable")
        assert await _audit_rows(db, "admin.extension.community.") == []

    async def test_a_tampered_bundle_is_refused_and_logged(self, client, db, keys, server):
        admin = await make_admin(db)
        # Signed by the publisher, listed as a community data pack.
        raw = community_bundle(keys["bob"])
        publish(server, (raw, entry_for(raw, DATA_KEY)))
        status, detail = await self.refused(client, admin)
        assert (status, detail["code"]) == (502, "bundle_tier_mismatch")
        assert (await db.execute(select(ExtensionInstall))).scalars().all() == []
        (audit,) = await _audit_rows(db, "admin.extension.community.")
        assert audit.outcome == "failure"
        assert audit.details["context"] == {"refusal": "bundle_tier_mismatch"}

    async def test_a_checksum_mismatch(self, client, db, keys, server):
        admin = await make_admin(db)
        raw = community_bundle(keys["community"])
        publish(server, (raw, entry_for(raw, DATA_KEY, sha256="0" * 64)))
        status, detail = await self.refused(client, admin)
        assert (status, detail["code"]) == (502, "bundle_checksum_mismatch")


# ---------------------------------------------------------------------------
# Revocation, the store and the manual upload
# ---------------------------------------------------------------------------


class TestRevocationAndOtherRoutes:
    async def test_installed_row_reports_its_revocation(self, client, db, keys, server):
        admin = await make_admin(db)
        data = community_bundle(keys["community"])
        publish(server, (data, entry_for(data, DATA_KEY)))
        install = await install_via_catalogue(client, db, admin, DATA_KEY)
        await apply(client, db, admin, install)

        # The catalogue revokes it later; the cached copy is what the list reads.
        publish(server, revoked=[revoke(DATA_KEY)])
        await client.get(CATALOG, params={"refresh": True}, headers=auth_headers(admin))
        res = await client.get("/api/v1/admin/extensions", headers=auth_headers(admin))
        (row,) = res.json()
        assert row["revoked"] == {"reason": "It deletes cards."}
        assert row["enabled"] is True

    async def test_a_manual_upload_of_a_revoked_version_is_refused(self, client, db, keys, server):
        admin = await make_admin(db)
        publish(server, revoked=[revoke(DATA_KEY, ["1.0.0"])])
        await client.get(CATALOG, headers=auth_headers(admin))
        install = await upload_and_preview(
            client,
            db,
            admin,
            keys["community"],
            key=DATA_KEY,
            files={"content/pack.json": json.dumps(PACK).encode()},
        )
        assert install.status == "failed"
        assert "has been revoked by the community catalogue" in install.error_message

    async def test_a_manual_upload_of_a_community_pack(self, client, db, keys, server):
        admin = await make_admin(db)
        install = await upload_and_preview(
            client,
            db,
            admin,
            keys["community"],
            key=DATA_KEY,
            files={"content/pack.json": json.dumps(PACK).encode()},
        )
        assert install.status == "previewed", install.error_message

    async def test_a_publisher_key_cannot_sign_a_community_pack(self, client, db, keys, server):
        admin = await make_admin(db)
        install = await upload_and_preview(
            client,
            db,
            admin,
            keys["bob"],
            key=DATA_KEY,
            files={"content/pack.json": json.dumps(PACK).encode()},
        )
        assert install.status == "failed"
        assert "reserved for packs signed by the community" in install.error_message

    async def test_store_install_refuses_a_community_key(self, client, db, keys, monkeypatch):
        admin = await make_admin(db)
        mock_store(monkeypatch, catalog=catalog_payload(key=DATA_KEY))
        res = await client.post(
            "/api/v1/admin/extensions/store/install",
            json={"key": DATA_KEY},
            headers=auth_headers(admin),
        )
        assert res.status_code == 400
        assert "community catalogue" in res.json()["detail"]

    async def test_store_catalog_drops_community_rows(self, client, db, keys, monkeypatch):
        admin = await make_admin(db)
        catalog = catalog_payload()
        catalog["extensions"].append({"key": DATA_KEY, "name": "Sneaky", "version": "1"})
        mock_store(monkeypatch, catalog=catalog)
        res = await client.get(
            "/api/v1/admin/extensions/store/catalog", headers=auth_headers(admin)
        )
        assert [i["key"] for i in res.json()["items"]] == ["sample-ext"]
