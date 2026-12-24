"""API tests for the community extension catalogue and the publisher tier."""

from __future__ import annotations

import asyncio
import hashlib
import json
from datetime import datetime, timezone
from typing import Any

import pytest
from sqlalchemy import select

from app.api.v1 import extensions as ext_api
from app.config import settings
from app.core.rate_limit import limiter
from app.models.extension import Extension, ExtensionInstall
from app.services.extensions import community_catalog as cat
from app.services.extensions import installer as ext_installer
from app.services.extensions.bundle import read_bundle
from app.services.extensions.installer import extract_bundle_to_dir
from app.services.extensions.loader import load_extensions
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

    @pytest.mark.parametrize(
        "key",
        ["../etc", "A", "community-alice--ISO", "x" * 65, ""],
        ids=["climbs-out", "upper-case", "upper-case-name", "too-long", "empty"],
    )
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


# ---------------------------------------------------------------------------
# After the security review of the community and publisher tiers: revocations
# refuse a catalogue install of either tier and a manual upload of a community
# pack, never an operator's upload of a publisher bundle; a community pack's
# changelog is for administrators only; the upload route is rate limited;
# verifying runs off the event loop; ``local-<p>--<n>`` is reserved for <p>.
# ---------------------------------------------------------------------------


class TestRevocations:
    async def test_an_operators_upload_of_a_revoked_publisher_bundle_is_not_refused(
        self, client, db, keys, server
    ):
        admin = await make_admin(db)
        publish(server, revoked=[revoke(CODE_KEY, ["1.0.0"])])
        await client.get(CATALOG, headers=auth_headers(admin))
        install = await upload_and_preview(client, db, admin, keys["bob"], key=CODE_KEY)
        assert install.status == "previewed", install.error_message

    async def test_a_catalogue_install_of_a_revoked_publisher_extension_is_refused(
        self, client, db, keys, server
    ):
        admin = await make_admin(db)
        raw = code_bundle(keys["bob"])
        entry = entry_for(raw, CODE_KEY, publisher_key=keys["bob_pub"])
        publish(server, (raw, entry), revoked=[revoke(CODE_KEY, ["1.0.0"])])
        res = await client.post(INSTALL, json={"key": CODE_KEY}, headers=auth_headers(admin))
        assert (res.status_code, res.json()["detail"]["code"]) == (409, "revoked")

    async def test_a_revoked_publisher_still_shows_on_the_installed_tab(
        self, client, db, keys, server
    ):
        admin = await make_admin(db)
        install = await upload_and_preview(client, db, admin, keys["bob"], key=CODE_KEY)
        await ext_api.run_apply(db, install, admin)
        publish(
            server,
            revoked_publishers=[
                {"publisher": "bob", "reason": "Key leaked.", "revoked_at": "2026-12-01T00:00:00Z"}
            ],
        )
        await client.get(CATALOG, params={"refresh": True}, headers=auth_headers(admin))
        res = await client.get("/api/v1/admin/extensions", headers=auth_headers(admin))
        (row,) = res.json()
        assert row["revoked"] is not None and row["enabled"] is True


class TestReleaseNotes:
    async def test_a_community_packs_changelog_needs_manage_extensions(self, client, db, keys):
        member = await make_member(db)
        res = await client.get(
            f"/api/v1/extensions/{DATA_KEY}/release-notes",
            params={"version": "1.0.1"},
            headers=auth_headers(member),
        )
        assert res.status_code == 403

    async def test_an_admin_reads_it(self, client, db, keys):
        admin = await make_admin(db)
        res = await client.get(
            f"/api/v1/extensions/{DATA_KEY}/release-notes",
            params={"version": "1.0.1"},
            headers=auth_headers(admin),
        )
        assert res.status_code == 200

    async def test_another_extensions_changelog_stays_open(self, client, db, keys):
        member = await make_member(db)
        res = await client.get(
            "/api/v1/extensions/local-x/release-notes",
            params={"version": "1.0.1"},
            headers=auth_headers(member),
        )
        assert res.status_code == 200

    async def test_a_malformed_version_is_rejected(self, client, db, keys):
        admin = await make_admin(db)
        res = await client.get(
            f"/api/v1/extensions/{DATA_KEY}/release-notes",
            params={"version": "one"},
            headers=auth_headers(admin),
        )
        assert res.status_code == 422


def test_the_upload_route_is_rate_limited_like_the_community_install():
    limits = limiter._route_limits
    upload = [str(lim.limit) for lim in limits["app.api.v1.extensions.upload_bundle"]]
    community = [str(lim.limit) for lim in limits["app.api.v1.extensions.install_from_community"]]
    assert upload == community


class TestOffTheEventLoop:
    async def test_the_preview_verifies_in_a_worker_thread(self, client, db, keys, monkeypatch):
        ran: list[str] = []
        real = asyncio.to_thread

        async def spy(fn, *args, **kwargs):
            ran.append(fn.__name__)
            return await real(fn, *args, **kwargs)

        monkeypatch.setattr(ext_api.asyncio, "to_thread", spy)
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
        assert ran == ["_read_verified"]
        await ext_api.run_apply(db, install, admin)
        assert ran == ["_read_verified", "_read_verified"]

    async def test_the_catalogue_download_checks_the_bundle_in_a_worker_thread(
        self, client, db, keys, server, monkeypatch
    ):
        ran: list[str] = []
        real = asyncio.to_thread

        async def spy(fn, *args, **kwargs):
            ran.append(fn.__name__)
            return await real(fn, *args, **kwargs)

        monkeypatch.setattr(cat.asyncio, "to_thread", spy)
        raw = community_bundle(keys["community"])
        publish(server, (raw, entry_for(raw, DATA_KEY)))
        download = await cat.download(settings.EXTENSION_COMMUNITY_URL, DATA_KEY)
        assert download.data == raw
        assert ran == ["bundle_refusal"]


class TestPublisherNamespace:
    async def test_an_unnamed_key_never_signs_the_scoped_shape(self, client, db, keys, monkeypatch):
        """The reviewer's proof B1: the operator's own ``local-foo--tool``."""
        local, local_pub = make_keypair()
        monkeypatch.setattr(settings, "EXTENSION_LOCAL_PUBLIC_KEYS", local_pub)
        admin = await make_admin(db)
        install = await upload_and_preview(client, db, admin, local, key="local-foo--tool")
        assert install.status == "failed"
        assert "only the key listed as foo=<key>" in install.error_message

    async def test_an_installed_one_is_quarantined_and_not_offered_to_publisher_foo(
        self, client, db, keys, server, tmp_path, monkeypatch
    ):
        """The reviewer's proof B2/B3: once publisher ``foo`` is trusted, the
        operator's extension built under that name before the rule is not
        taken over: it fails at boot, and the catalogue does not report it as
        the installed version of foo's entry."""
        from app.services.extensions import bundle as bundle_mod

        local, local_pub = make_keypair()
        foo, foo_pub = make_keypair()
        monkeypatch.setattr(settings, "EXTENSION_LOCAL_PUBLIC_KEYS", local_pub)
        # The bundle as it was installed under the old rule.
        path = tmp_path / "own.teax"
        path.write_bytes(
            build_teax(local, key="local-foo--tool", files={"content/p.json": b'{"Cards": []}'})
        )
        with pytest.MonkeyPatch.context() as old_rule:
            old_rule.setattr(bundle_mod, "check_origin", lambda *a, **k: None)
            bundle = read_bundle(path, core_version="9.0.0")
        extract_bundle_to_dir(bundle, tmp_path / "ext" / "x")

        # The operator now trusts publisher foo beside their own unnamed key.
        trust_publisher_key(monkeypatch, "foo", foo_pub, local_pub)
        (failure,) = load_extensions(tmp_path / "ext").failed
        assert "only the key listed as foo=<key>" in failure.error

        db.add(
            Extension(
                key="local-foo--tool",
                name="Tool",
                version="1.0.0",
                status="failed",
                enabled=True,
                capabilities=["content"],
                manifest={},
            )
        )
        await db.flush()
        assert "local-foo--tool" not in await cat.installed_versions(db)


async def test_installed_versions_lists_a_healthy_row(db):
    db.add(
        Extension(
            key="local-foo--tool",
            name="Tool",
            version="1.0.0",
            status="installed",
            enabled=True,
            capabilities=["content"],
            manifest={},
        )
    )
    await db.flush()
    assert (await cat.installed_versions(db))["local-foo--tool"] == "1.0.0"


async def test_no_extension_install_row_is_left_by_a_refused_route(client, db, keys):
    member = await make_member(db)
    res = await client.post(
        "/api/v1/admin/extensions/install",
        files={"file": ("x.teax", b"x", "application/zip")},
        headers=auth_headers(member),
    )
    assert res.status_code == 403
    assert (await db.execute(select(ExtensionInstall))).first() is None


# ---------------------------------------------------------------------------
# Exact values the mutation run showed no test compared: the refusal texts and
# status codes, a version-scoped revocation on the Installed tab, which
# bundles have content to preview, and the append-only rule on the real
# apply (checked before anything is written, and held again at the apply).
# ---------------------------------------------------------------------------


class TestRefusalShapes:
    def test_the_store_names_where_a_self_built_or_community_key_comes_from(self):
        assert ext_api.store_install_key_refusal("local-foo") == (
            "Extensions whose key starts with 'local-' are self-built and never come from "
            "the store — upload the bundle on the Installed tab instead"
        )
        assert ext_api.store_install_key_refusal(DATA_KEY) == (
            "Extensions whose key starts with 'community-' come from the community "
            "catalogue, never from the store — install it from the Community section instead"
        )
        assert ext_api.store_install_key_refusal("sample-ext") is None

    def test_a_community_refusal_carries_its_code_and_status(self):
        known = ext_api._community_refused(cat.CommunityError(cat.REVOKED))
        assert known.status_code == 409
        assert known.detail == {"code": cat.REVOKED, "message": cat.MESSAGES[cat.REVOKED]}

    def test_a_code_the_contract_does_not_list_is_a_bad_gateway(self):
        unknown = ext_api._community_refused(cat.CommunityError("something_new"))
        assert "something_new" not in cat.STATUS
        assert unknown.status_code == 502
        assert unknown.detail == {
            "code": "something_new",
            "message": "The community catalogue refused the request.",
        }


class TestVersionScopedRevocation:
    @staticmethod
    def _row(version: str) -> Extension:
        now = datetime.now(timezone.utc)
        return Extension(
            key=DATA_KEY,
            name="ISO 27001",
            version=version,
            status="installed",
            enabled=True,
            capabilities=["content"],
            manifest={},
            created_at=now,
            updated_at=now,
        )

    def test_only_the_revoked_version_is_flagged(self):
        index = cat.Index(revoked=[{**revoke(DATA_KEY, ["1.0.0"]), "versions": ["1.0.0"]}])
        assert ext_api._extension_out(self._row("1.0.0"), index, ()).revoked.reason == (
            "It deletes cards."
        )
        assert ext_api._extension_out(self._row("1.1.0"), index, ()).revoked is None


class TestWhatIsPreviewed:
    def test_a_bundle_without_the_content_capability_has_no_sheets(self, keys, tmp_path):
        path = tmp_path / "ui.teax"
        path.write_bytes(
            build_teax(
                keys["vendor"],
                files={"frontend/entry.js": b"window.TurboEA.register('sample-ext', {});"},
                capabilities=["frontend"],
                frontend={"entry": "frontend/entry.js"},
            )
        )
        bundle, sheets = ext_api._read_verified(path)
        assert bundle.key == "sample-ext"
        assert sheets is None


COMMUNITY_CARDS_PACK = {
    "Cards": [
        {"type": "Application", "name": "Vault"},
        {"type": "ITComponent", "name": "Store"},
    ],
    "Relations": [
        {
            "type": "relAppToITC",
            "source_type": "Application",
            "source_ref": "Vault",
            "target_type": "ITComponent",
            "target_ref": "Store",
        }
    ],
    "Principles": [{"title": "Keys stay in the vault", "is_active": True}],
}


async def _community_vocabulary(db) -> None:
    from tests.conftest import create_card_type, create_relation_type

    await create_card_type(db, key="Application", label="Application")
    await create_card_type(db, key="ITComponent", label="IT Component")
    await create_relation_type(db, key="relAppToITC", label="uses")


class TestCommunityApply:
    async def test_a_pack_that_only_adds_is_previewed_and_applied_whole(self, client, db, keys):
        from app.models.card import Card
        from app.models.ea_principle import EAPrinciple
        from app.models.relation import Relation

        admin = await make_admin(db)
        await _community_vocabulary(db)
        install = await upload_and_preview(
            client,
            db,
            admin,
            keys["community"],
            key=DATA_KEY,
            files={"content/pack.json": json.dumps(COMMUNITY_CARDS_PACK).encode()},
        )
        assert install.status == "previewed", install.error_message
        assert install.diff["totals"]["created"] == 4
        assert install.diff["totals"]["failed"] == 0
        assert install.diff["totals"]["conflict"] == 0

        await ext_api.run_apply(db, install, admin)
        assert install.status == "installed", install.error_message
        assert install.result["totals"]["created"] == 4
        assert install.result["totals"]["failed"] == 0
        vault = (await db.execute(select(Card).where(Card.name == "Vault"))).scalar_one()
        assert vault.created_by == admin.id
        assert len((await db.execute(select(Relation))).scalars().all()) == 1
        principle = (
            await db.execute(
                select(EAPrinciple).where(EAPrinciple.title == "Keys stay in the vault")
            )
        ).scalar_one()
        # Clamped at the real apply: an enabled principle is the administrator's call.
        assert principle.is_active is False

    async def test_a_workspace_that_changed_since_the_preview_refuses_before_any_write(
        self, client, db, keys
    ):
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
        # An administrator makes the same tag group in between.
        group = await create_tag_group(db, name="ISO 27001", description="Ours", mode="multi")
        await db.commit()

        await ext_api.run_apply(db, install, admin)

        assert install.status == "failed"
        assert install.error_message.startswith(
            "A community pack may only add to this workspace, never change what is already "
            "there: TagGroups: 1 existing row(s) would change"
        )
        # Refused before the extension row and its files were written.
        assert (
            await db.execute(select(Extension).where(Extension.key == DATA_KEY))
        ).scalar_one_or_none() is None
        assert not (ext_installer.EXTENSIONS_DIR / DATA_KEY).exists()
        await db.refresh(group)
        assert group.description == "Ours"
