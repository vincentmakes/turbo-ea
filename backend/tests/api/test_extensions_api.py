"""API tests for the Extension Store (license, bundle install lifecycle, RBAC)."""

from __future__ import annotations

import base64
import json
import logging
from datetime import datetime, timedelta, timezone

import httpx
import pytest
from fastapi import HTTPException
from sqlalchemy import select

from app.api.v1 import extensions as ext_api
from app.config import settings
from app.core.encryption import decrypt_value, is_encrypted
from app.models.card_type import CardType
from app.models.extension import Extension, ExtensionInstall, ExtensionLicense
from app.services.extensions import installer as ext_installer
from app.services.extensions.license import LICENSE_UNDECRYPTABLE_MESSAGE
from app.services.extensions.registry import extension_registry
from tests.conftest import auth_headers, create_role, create_user
from tests.teax_helpers import build_teax, make_keypair, trust_local_key, trust_test_key

EXPIRES = (datetime.now(timezone.utc) + timedelta(days=365)).strftime("%Y-%m-%dT%H:%M:%SZ")

CONTENT_PACK = {
    "CardTypes": [
        {
            "key": "EsgMetric",
            "label": "ESG Metric",
            "description": "Extension-provided type",
            "icon": "eco",
            "color": "#0f7e11",
            "category": "Business Architecture",
            "has_hierarchy": False,
            "has_successors": False,
            "subtypes": [],
            "fields_schema": [],
            "stakeholder_roles": [],
            "section_config": {},
            "built_in": False,
            "is_hidden": False,
            "sort_order": 90,
            "translations": {},
        }
    ]
}


@pytest.fixture(autouse=True)
def _reset_registry():
    extension_registry.clear()
    yield
    extension_registry.clear()


@pytest.fixture
def vendor(monkeypatch, tmp_path):
    """Trusted test keypair + tmp dirs for uploads and installed extensions."""
    private, public_b64 = make_keypair()
    monkeypatch.setattr(settings, "ENVIRONMENT", "development")
    trust_test_key(monkeypatch, public_b64)
    monkeypatch.setattr(ext_api, "_UPLOAD_DIR", tmp_path / "uploads")
    monkeypatch.setattr(ext_installer, "EXTENSIONS_DIR", tmp_path / "extensions")
    # Background jobs open their own session outside the test savepoint —
    # neuter them; tests drive run_verify_and_preview / run_apply directly.
    monkeypatch.setattr(ext_api, "_verify_and_preview_job", _noop_job)
    monkeypatch.setattr(ext_api, "_apply_job", _noop_job)
    return private


async def _noop_job(*args, **kwargs):
    return None


def make_license_text(
    private,
    *,
    extension_key="sample-ext",
    expires_at=EXPIRES,
    renewal_key="",
    instance_id="",
    auto_renew=None,
    entitlements=None,
) -> str:
    if entitlements is None:
        entitlement = {"extension_key": extension_key, "expires_at": expires_at}
        if auto_renew is not None:
            entitlement["auto_renew"] = auto_renew
        entitlements = [entitlement]
    payload = {
        "licensee": "ACME Corp",
        "customer_id": "cus_1",
        "issued_at": "2026-01-01T00:00:00Z",
        "grace_days": 30,
        "entitlements": entitlements,
    }
    if renewal_key:
        payload["renewal_key"] = renewal_key
    if instance_id:
        payload["instance_id"] = instance_id
    payload_bytes = json.dumps(payload).encode()
    return json.dumps(
        {
            "schema": "turboea-license/1",
            "key_id": "vendor-1",
            "payload": base64.b64encode(payload_bytes).decode(),
            "signature": base64.b64encode(private.sign(payload_bytes)).decode(),
        }
    )


async def make_admin(db):
    await create_role(db, key="admin")
    return await create_user(db, role="admin")


async def make_member(db):
    await create_role(db, key="member", permissions={"inventory.view": True}, is_system=True)
    return await create_user(db, role="member")


async def upload_and_preview(client, db, admin, private, **teax_kwargs):
    """Upload a bundle then run the preview step inline (job is neutered)."""
    files = teax_kwargs.pop("files", {"content/pack.json": json.dumps(CONTENT_PACK).encode()})
    raw = build_teax(private, files=files, **teax_kwargs)
    res = await client.post(
        "/api/v1/admin/extensions/install",
        files={"file": ("sample.teax", raw, "application/zip")},
        headers=auth_headers(admin),
    )
    assert res.status_code == 202, res.text
    install_id = res.json()["id"]
    install = (
        await db.execute(select(ExtensionInstall).where(ExtensionInstall.id == install_id))
    ).scalar_one()
    await ext_api.run_verify_and_preview(db, install, admin)
    return install


class TestLicenseRoutes:
    async def test_put_and_get_license(self, client, db, vendor):
        admin = await make_admin(db)
        res = await client.put(
            "/api/v1/admin/extensions/license",
            json={"text": make_license_text(vendor)},
            headers=auth_headers(admin),
        )
        assert res.status_code == 200, res.text
        assert res.json()["licensee"] == "ACME Corp"

        res = await client.get("/api/v1/admin/extensions/license", headers=auth_headers(admin))
        assert res.status_code == 200
        body = res.json()
        assert body["entitlements"][0]["extension_key"] == "sample-ext"
        assert body["grace_days"] == 30

    async def test_reupload_supersedes(self, client, db, vendor):
        admin = await make_admin(db)
        res = await client.put(
            "/api/v1/admin/extensions/license",
            json={"text": make_license_text(vendor, extension_key="sample-ext")},
            headers=auth_headers(admin),
        )
        assert res.status_code == 200
        # Replacing an active entitlement with a license that drops it is a
        # downgrade — confirmed applies, and the new license supersedes.
        res = await client.put(
            "/api/v1/admin/extensions/license",
            json={"text": make_license_text(vendor, extension_key="other-ext"), "confirm": True},
            headers=auth_headers(admin),
        )
        assert res.status_code == 200
        res = await client.get("/api/v1/admin/extensions/license", headers=auth_headers(admin))
        assert res.json()["entitlements"][0]["extension_key"] == "other-ext"

    async def test_downgrade_paste_refused_without_confirm(self, client, db, vendor):
        admin = await make_admin(db)
        res = await client.put(
            "/api/v1/admin/extensions/license",
            json={"text": make_license_text(vendor, extension_key="sample-ext")},
            headers=auth_headers(admin),
        )
        assert res.status_code == 200
        res = await client.put(
            "/api/v1/admin/extensions/license",
            json={"text": make_license_text(vendor, extension_key="other-ext")},
            headers=auth_headers(admin),
        )
        assert res.status_code == 409, res.text
        detail = res.json()["detail"]
        assert detail["code"] == "entitlement_downgrade"
        assert detail["dropped"] == ["sample-ext"]
        # The refused paste changed nothing — the original license stays active.
        res = await client.get("/api/v1/admin/extensions/license", headers=auth_headers(admin))
        assert res.json()["entitlements"][0]["extension_key"] == "sample-ext"

    async def test_superset_paste_needs_no_confirm(self, client, db, vendor):
        admin = await make_admin(db)
        res = await client.put(
            "/api/v1/admin/extensions/license",
            json={"text": make_license_text(vendor, extension_key="sample-ext")},
            headers=auth_headers(admin),
        )
        assert res.status_code == 200
        composite = make_license_text(
            vendor,
            entitlements=[
                {"extension_key": "sample-ext", "expires_at": EXPIRES},
                {"extension_key": "other-ext", "expires_at": EXPIRES},
            ],
        )
        res = await client.put(
            "/api/v1/admin/extensions/license",
            json={"text": composite},
            headers=auth_headers(admin),
        )
        assert res.status_code == 200, res.text
        res = await client.get("/api/v1/admin/extensions/license", headers=auth_headers(admin))
        keys = {e["extension_key"] for e in res.json()["entitlements"]}
        assert keys == {"sample-ext", "other-ext"}

    async def test_dropping_expired_entitlement_needs_no_confirm(self, client, db, vendor):
        admin = await make_admin(db)
        # Expired beyond the 30-day grace window — dropping it is not a downgrade.
        res = await client.put(
            "/api/v1/admin/extensions/license",
            json={
                "text": make_license_text(
                    vendor, extension_key="sample-ext", expires_at="2020-01-01T00:00:00Z"
                )
            },
            headers=auth_headers(admin),
        )
        assert res.status_code == 200
        res = await client.put(
            "/api/v1/admin/extensions/license",
            json={"text": make_license_text(vendor, extension_key="other-ext")},
            headers=auth_headers(admin),
        )
        assert res.status_code == 200, res.text

    async def test_tampered_license_rejected(self, client, db, vendor):
        admin = await make_admin(db)
        text = make_license_text(vendor).replace("ACME", "EVIL")
        # Tampering the envelope JSON changes the payload → 400
        forged = json.loads(make_license_text(vendor))
        forged["payload"] = base64.b64encode(
            json.dumps({"licensee": "Evil", "entitlements": []}).encode()
        ).decode()
        res = await client.put(
            "/api/v1/admin/extensions/license",
            json={"text": json.dumps(forged)},
            headers=auth_headers(admin),
        )
        assert res.status_code == 400
        assert "signature" in res.json()["detail"]
        assert text  # silence lints

    async def test_get_license_404_when_absent(self, client, db, vendor):
        admin = await make_admin(db)
        res = await client.get("/api/v1/admin/extensions/license", headers=auth_headers(admin))
        assert res.status_code == 404

    async def test_member_cannot_manage_license(self, client, db, vendor):
        member = await make_member(db)
        res = await client.put(
            "/api/v1/admin/extensions/license",
            json={"text": make_license_text(vendor)},
            headers=auth_headers(member),
        )
        assert res.status_code == 403

    async def test_delete_license_removes_it(self, client, db, vendor):
        admin = await make_admin(db)
        await client.put(
            "/api/v1/admin/extensions/license",
            json={"text": make_license_text(vendor)},
            headers=auth_headers(admin),
        )
        res = await client.delete("/api/v1/admin/extensions/license", headers=auth_headers(admin))
        assert res.status_code == 204
        # Gone from the summary and the in-memory registry.
        got = await client.get("/api/v1/admin/extensions/license", headers=auth_headers(admin))
        assert got.status_code == 404
        assert extension_registry.license is None

    async def test_delete_license_404_when_absent(self, client, db, vendor):
        admin = await make_admin(db)
        res = await client.delete("/api/v1/admin/extensions/license", headers=auth_headers(admin))
        assert res.status_code == 404

    async def test_member_cannot_remove_license(self, client, db, vendor):
        member = await make_member(db)
        res = await client.delete("/api/v1/admin/extensions/license", headers=auth_headers(member))
        assert res.status_code == 403


class TestInstallLifecycle:
    async def test_upload_verify_apply_flow(self, client, db, vendor):
        admin = await make_admin(db)
        # License first (apply requires a usable entitlement)
        await client.put(
            "/api/v1/admin/extensions/license",
            json={"text": make_license_text(vendor)},
            headers=auth_headers(admin),
        )

        install = await upload_and_preview(client, db, admin, vendor)
        assert install.status == "previewed"
        assert install.extension_key == "sample-ext"
        totals = install.diff["totals"]
        assert totals["created"] == 1  # the EsgMetric card type, dry-run

        # Dry-run must not have persisted the card type
        ct = (
            await db.execute(select(CardType).where(CardType.key == "EsgMetric"))
        ).scalar_one_or_none()
        assert ct is None

        res = await client.post(
            f"/api/v1/admin/extensions/install/{install.id}/apply",
            headers=auth_headers(admin),
        )
        assert res.status_code == 202, res.text
        await ext_api.run_apply(db, install, admin)
        assert install.status == "installed"

        ct = (
            await db.execute(select(CardType).where(CardType.key == "EsgMetric"))
        ).scalar_one_or_none()
        assert ct is not None and ct.label == "ESG Metric"

        row = (
            await db.execute(select(Extension).where(Extension.key == "sample-ext"))
        ).scalar_one()
        assert row.status == "installed"  # content-only → no restart needed
        assert row.enabled is True

        # Extension list shows it with an active entitlement
        res = await client.get("/api/v1/admin/extensions", headers=auth_headers(admin))
        assert res.status_code == 200
        listed = res.json()
        assert listed[0]["key"] == "sample-ext"
        assert listed[0]["entitlement"]["state"] == "active"

    async def test_post_content_failure_leaves_content_governed(
        self, client, db, vendor, monkeypatch
    ):
        """A failure after content commits must not orphan ungoverned metamodel data.

        The extension row is committed before the content pack, so even if a
        later step (field contributions) blows up, the committed card type is
        governed by an existing extension row rather than stranded.
        """
        admin = await make_admin(db)
        await client.put(
            "/api/v1/admin/extensions/license",
            json={"text": make_license_text(vendor)},
            headers=auth_headers(admin),
        )
        install = await upload_and_preview(client, db, admin, vendor)

        async def _boom(*args, **kwargs):
            raise RuntimeError("contribution step failed")

        monkeypatch.setattr(ext_api, "apply_field_contributions", _boom)
        install_id = install.id
        await ext_api.run_apply(db, install, admin)

        refreshed = (
            await db.execute(select(ExtensionInstall).where(ExtensionInstall.id == install_id))
        ).scalar_one()
        assert refreshed.status == "failed"
        # The extension row exists — the committed card type is governed by it.
        row = (
            await db.execute(select(Extension).where(Extension.key == "sample-ext"))
        ).scalar_one_or_none()
        assert row is not None
        ct = (
            await db.execute(select(CardType).where(CardType.key == "EsgMetric"))
        ).scalar_one_or_none()
        assert ct is not None

    async def test_apply_without_entitlement_is_403(self, client, db, vendor):
        admin = await make_admin(db)
        install = await upload_and_preview(client, db, admin, vendor)
        res = await client.post(
            f"/api/v1/admin/extensions/install/{install.id}/apply",
            headers=auth_headers(admin),
        )
        assert res.status_code == 403
        assert "entitlement" in res.json()["detail"]

    async def test_free_extension_applies_without_license(self, client, db, vendor):
        """A free bundle installs with no license — the free flag is honoured
        at the apply gate even though the extension row does not exist yet."""
        admin = await make_admin(db)
        install = await upload_and_preview(client, db, admin, vendor, free=True)
        res = await client.post(
            f"/api/v1/admin/extensions/install/{install.id}/apply",
            headers=auth_headers(admin),
        )
        assert res.status_code == 202, res.text
        await ext_api.run_apply(db, install, admin)
        assert install.status == "installed"

        # Listed with a "free" entitlement (usable, no license present)
        res = await client.get("/api/v1/admin/extensions", headers=auth_headers(admin))
        listed = res.json()
        assert listed[0]["key"] == "sample-ext"
        assert listed[0]["entitlement"]["state"] == "free"

    async def test_tampered_bundle_fails_preview(self, client, db, vendor):
        admin = await make_admin(db)
        install = await upload_and_preview(
            client, db, admin, vendor, tamper_manifest_after_signing=True
        )
        assert install.status == "failed"
        assert "signature" in install.error_message

    async def test_incompatible_core_fails_preview(self, client, db, vendor):
        admin = await make_admin(db)
        install = await upload_and_preview(client, db, admin, vendor, core_min="99.0.0")
        assert install.status == "failed"
        assert "99.0.0" in install.error_message

    async def test_member_cannot_upload(self, client, db, vendor):
        member = await make_member(db)
        res = await client.post(
            "/api/v1/admin/extensions/install",
            files={"file": ("sample.teax", b"zip", "application/zip")},
            headers=auth_headers(member),
        )
        assert res.status_code == 403

    async def test_reapply_is_idempotent(self, client, db, vendor):
        admin = await make_admin(db)
        await client.put(
            "/api/v1/admin/extensions/license",
            json={"text": make_license_text(vendor)},
            headers=auth_headers(admin),
        )
        install = await upload_and_preview(client, db, admin, vendor)
        await ext_api.run_apply(db, install, admin)
        assert install.status == "installed"

        # Second upload of the same bundle: preview reports all-skip
        install2 = await upload_and_preview(client, db, admin, vendor)
        assert install2.status == "previewed"
        totals = install2.diff["totals"]
        assert totals["created"] == 0
        assert totals["skipped"] >= 1

    async def test_frontend_only_install_needs_no_restart(self, client, db, vendor):
        """A UI-only extension is live immediately: `installed` status and
        listed by /extensions/ui-manifest without a backend restart. Guard —
        the Store's buy-and-install flow must not end in `needs_restart` for
        extensions that carry no backend code."""
        admin = await make_admin(db)
        await client.put(
            "/api/v1/admin/extensions/license",
            json={"text": make_license_text(vendor)},
            headers=auth_headers(admin),
        )
        install = await upload_and_preview(
            client,
            db,
            admin,
            vendor,
            files={"frontend/entry.js": b"window.TurboEA.register('sample-ext', {});"},
            capabilities=["frontend"],
            frontend={"entry": "frontend/entry.js"},
        )
        await ext_api.run_apply(db, install, admin)
        assert install.status == "installed"

        row = (
            await db.execute(select(Extension).where(Extension.key == "sample-ext"))
        ).scalar_one()
        assert row.status == "installed"  # NOT needs_restart

        res = await client.get("/api/v1/extensions/ui-manifest", headers=auth_headers(admin))
        assert res.status_code == 200
        entries = res.json()
        assert [e["key"] for e in entries] == ["sample-ext"]
        assert entries[0]["entry"].endswith("/ext-assets/sample-ext/1.0.0/entry.js")
        # The display name rides along so the bell can say who sent a
        # notification without a second request.
        assert entries[0]["name"] == "Sample Extension"

    async def test_backend_install_still_needs_restart(self, client, db, vendor):
        """Backend code loads at import time — installing it must keep the
        needs_restart gate (and stay off the ui-manifest until reboot)."""
        from tests.teax_helpers import build_wheel

        admin = await make_admin(db)
        await client.put(
            "/api/v1/admin/extensions/license",
            json={"text": make_license_text(vendor)},
            headers=auth_headers(admin),
        )
        wheel_rel = "wheels/turbo_ext_sample_ext-1.0.0-py3-none-any.whl"
        wheel = build_wheel("turbo_ext_sample_ext", "extension = None\n")
        install = await upload_and_preview(
            client,
            db,
            admin,
            vendor,
            files={
                wheel_rel: wheel,
                "frontend/entry.js": b"window.TurboEA.register('sample-ext', {});",
            },
            capabilities=["backend", "frontend"],
            backend={"entrypoint": "turbo_ext_sample_ext:extension", "wheels": [wheel_rel]},
            frontend={"entry": "frontend/entry.js"},
        )
        await ext_api.run_apply(db, install, admin)

        row = (
            await db.execute(select(Extension).where(Extension.key == "sample-ext"))
        ).scalar_one()
        assert row.status == "needs_restart"

        res = await client.get("/api/v1/extensions/ui-manifest", headers=auth_headers(admin))
        assert res.json() == []


class TestEnableDisableUninstall:
    async def _install(self, client, db, admin, vendor):
        await client.put(
            "/api/v1/admin/extensions/license",
            json={"text": make_license_text(vendor)},
            headers=auth_headers(admin),
        )
        install = await upload_and_preview(client, db, admin, vendor)
        await ext_api.run_apply(db, install, admin)

    async def test_disable_and_enable(self, client, db, vendor):
        admin = await make_admin(db)
        await self._install(client, db, admin, vendor)
        res = await client.put(
            "/api/v1/admin/extensions/sample-ext/enabled",
            json={"enabled": False},
            headers=auth_headers(admin),
        )
        assert res.status_code == 200
        assert res.json()["status"] == "disabled"
        assert extension_registry.get("sample-ext").enabled is False

        res = await client.put(
            "/api/v1/admin/extensions/sample-ext/enabled",
            json={"enabled": True},
            headers=auth_headers(admin),
        )
        assert res.json()["status"] == "installed"

    async def test_uninstall_keeps_data_but_hides_pack_types(self, client, db, vendor):
        admin = await make_admin(db)
        await self._install(client, db, admin, vendor)
        res = await client.delete(
            "/api/v1/admin/extensions/sample-ext", headers=auth_headers(admin)
        )
        assert res.status_code == 200
        assert res.json()["status"] == "removed"
        # Content-pack data survives the uninstall — but the pack's card
        # type is soft-hidden so the metamodel visibly reflects the removal.
        ct = (
            await db.execute(select(CardType).where(CardType.key == "EsgMetric"))
        ).scalar_one_or_none()
        assert ct is not None
        assert ct.is_hidden is True
        # And the list no longer shows the extension
        res = await client.get("/api/v1/admin/extensions", headers=auth_headers(admin))
        assert res.json() == []

    async def test_uninstall_releases_its_lifecycle_claims(self, client, db, vendor):
        from tests.conftest import create_card

        admin = await make_admin(db)
        await self._install(client, db, admin, vendor)
        card = await create_card(
            db,
            name="Claimed",
            lifecycle={"active": "2020-01-01"},
            lifecycle_maintained={"ext": "sample-ext", "phases": ["active"]},
        )
        other = await create_card(
            db, name="Other", lifecycle_maintained={"ext": "other-ext", "phases": ["active"]}
        )
        await db.commit()
        res = await client.delete(
            "/api/v1/admin/extensions/sample-ext", headers=auth_headers(admin)
        )
        assert res.status_code == 200
        await db.refresh(card)
        await db.refresh(other)
        assert card.lifecycle_maintained is None
        assert card.lifecycle == {"active": "2020-01-01"}
        assert other.lifecycle_maintained == {"ext": "other-ext", "phases": ["active"]}

    async def test_disable_hides_pack_types_and_enable_restores_them(self, client, db, vendor):
        admin = await make_admin(db)
        await self._install(client, db, admin, vendor)

        res = await client.put(
            "/api/v1/admin/extensions/sample-ext/enabled",
            json={"enabled": False},
            headers=auth_headers(admin),
        )
        assert res.status_code == 200
        ct = (await db.execute(select(CardType).where(CardType.key == "EsgMetric"))).scalar_one()
        await db.refresh(ct)
        assert ct.is_hidden is True

        res = await client.put(
            "/api/v1/admin/extensions/sample-ext/enabled",
            json={"enabled": True},
            headers=auth_headers(admin),
        )
        assert res.status_code == 200
        await db.refresh(ct)
        assert ct.is_hidden is False

    async def test_reinstall_after_uninstall_unhides_pack_types(self, client, db, vendor):
        admin = await make_admin(db)
        await self._install(client, db, admin, vendor)
        await client.delete("/api/v1/admin/extensions/sample-ext", headers=auth_headers(admin))
        ct = (await db.execute(select(CardType).where(CardType.key == "EsgMetric"))).scalar_one()
        await db.refresh(ct)
        assert ct.is_hidden is True

        # Reinstall the same bundle — the pack's types come back.
        install = await upload_and_preview(client, db, admin, vendor)
        await ext_api.run_apply(db, install, admin)
        await db.refresh(ct)
        assert ct.is_hidden is False

    async def test_unknown_extension_404(self, client, db, vendor):
        admin = await make_admin(db)
        res = await client.delete("/api/v1/admin/extensions/nope", headers=auth_headers(admin))
        assert res.status_code == 404


class TestDisabledUpdate:
    """Updating a deliberately disabled extension must keep it disabled —
    content stays hidden (including anything new in the update) and nothing
    re-enables until the admin flips the switch."""

    async def _install_v1(self, client, db, admin, vendor):
        await client.put(
            "/api/v1/admin/extensions/license",
            json={"text": make_license_text(vendor)},
            headers=auth_headers(admin),
        )
        install = await upload_and_preview(client, db, admin, vendor)
        await ext_api.run_apply(db, install, admin)

    async def test_update_of_disabled_extension_stays_disabled(self, client, db, vendor):
        admin = await make_admin(db)
        await self._install_v1(client, db, admin, vendor)
        res = await client.put(
            "/api/v1/admin/extensions/sample-ext/enabled",
            json={"enabled": False},
            headers=auth_headers(admin),
        )
        assert res.status_code == 200

        install = await upload_and_preview(client, db, admin, vendor, version="2.0.0")
        assert install.status == "previewed"
        assert "downgrade" not in (install.diff or {})  # upgrades never flag
        await ext_api.run_apply(db, install, admin)
        assert install.status == "installed"

        row = (
            await db.execute(select(Extension).where(Extension.key == "sample-ext"))
        ).scalar_one()
        await db.refresh(row)
        assert row.version == "2.0.0"
        assert row.enabled is False
        assert row.status == "disabled"
        # the pack's card type stays hidden through the update
        ct = (await db.execute(select(CardType).where(CardType.key == "EsgMetric"))).scalar_one()
        await db.refresh(ct)
        assert ct.is_hidden is True

        # enabling later restores visibility from the UPDATED manifest
        res = await client.put(
            "/api/v1/admin/extensions/sample-ext/enabled",
            json={"enabled": True},
            headers=auth_headers(admin),
        )
        assert res.status_code == 200
        assert res.json()["status"] == "installed"
        await db.refresh(ct)
        assert ct.is_hidden is False

    async def test_update_of_disabled_backend_extension_keeps_restart_gate(
        self, client, db, vendor
    ):
        """A disabled backend extension carries status needs_restart with
        enabled=False — the update must preserve BOTH (the restart signal
        survives so a later enable never runs stale code)."""
        from tests.teax_helpers import build_wheel

        admin = await make_admin(db)
        await client.put(
            "/api/v1/admin/extensions/license",
            json={"text": make_license_text(vendor)},
            headers=auth_headers(admin),
        )
        wheel_rel = "wheels/turbo_ext_sample_ext-1.0.0-py3-none-any.whl"
        backend_kwargs = dict(
            files={wheel_rel: build_wheel("turbo_ext_sample_ext", "extension = None\n")},
            capabilities=["backend"],
            backend={"entrypoint": "turbo_ext_sample_ext:extension", "wheels": [wheel_rel]},
        )
        install = await upload_and_preview(client, db, admin, vendor, **backend_kwargs)
        await ext_api.run_apply(db, install, admin)
        res = await client.put(
            "/api/v1/admin/extensions/sample-ext/enabled",
            json={"enabled": False},
            headers=auth_headers(admin),
        )
        assert res.status_code == 200

        install2 = await upload_and_preview(
            client, db, admin, vendor, version="2.0.0", **backend_kwargs
        )
        await ext_api.run_apply(db, install2, admin)
        row = (
            await db.execute(select(Extension).where(Extension.key == "sample-ext"))
        ).scalar_one()
        await db.refresh(row)
        assert row.version == "2.0.0"
        assert row.enabled is False
        assert row.status == "needs_restart"


class TestDowngradeGuard:
    """Installing an OLDER bundle over a newer installed version requires an
    explicit confirmation — the preview stamps it, apply gates on it."""

    async def _install_v2(self, client, db, admin, vendor):
        await client.put(
            "/api/v1/admin/extensions/license",
            json={"text": make_license_text(vendor)},
            headers=auth_headers(admin),
        )
        install = await upload_and_preview(client, db, admin, vendor, version="2.0.0")
        await ext_api.run_apply(db, install, admin)

    async def test_preview_stamps_downgrade(self, client, db, vendor):
        admin = await make_admin(db)
        await self._install_v2(client, db, admin, vendor)
        install = await upload_and_preview(client, db, admin, vendor, version="1.0.0")
        assert install.status == "previewed"
        assert install.diff["downgrade"] == {"from": "2.0.0", "to": "1.0.0"}

    async def test_apply_refuses_downgrade_without_confirm(self, client, db, vendor):
        admin = await make_admin(db)
        await self._install_v2(client, db, admin, vendor)
        install = await upload_and_preview(client, db, admin, vendor, version="1.0.0")
        res = await client.post(
            f"/api/v1/admin/extensions/install/{install.id}/apply",
            headers=auth_headers(admin),
        )
        assert res.status_code == 409, res.text
        detail = res.json()["detail"]
        assert detail["code"] == "version_downgrade"
        assert detail["installed"] == "2.0.0"
        assert detail["bundle"] == "1.0.0"
        await db.refresh(install)
        assert install.status == "previewed"  # untouched — still reviewable

    async def test_apply_with_confirm_downgrades(self, client, db, vendor):
        admin = await make_admin(db)
        await self._install_v2(client, db, admin, vendor)
        install = await upload_and_preview(client, db, admin, vendor, version="1.0.0")
        res = await client.post(
            f"/api/v1/admin/extensions/install/{install.id}/apply",
            json={"confirm_downgrade": True},
            headers=auth_headers(admin),
        )
        assert res.status_code == 202, res.text
        await ext_api.run_apply(db, install, admin)
        row = (
            await db.execute(select(Extension).where(Extension.key == "sample-ext"))
        ).scalar_one()
        await db.refresh(row)
        assert row.version == "1.0.0"
        [applied] = await _audit_rows(db, "admin.extension.install.applied")
        # The confirmed rollback is on the record, labelled with the name of
        # the extension it rolled back.
        assert (applied.target_id, applied.target_label) == ("sample-ext", "Sample Extension")
        assert applied.details == {"context": {"version": "1.0.0", "downgrade_from": "2.0.0"}}

    async def test_same_or_newer_version_never_flags(self, client, db, vendor):
        admin = await make_admin(db)
        await self._install_v2(client, db, admin, vendor)
        same = await upload_and_preview(client, db, admin, vendor, version="2.0.0")
        assert "downgrade" not in (same.diff or {})
        res = await client.post(
            f"/api/v1/admin/extensions/install/{same.id}/apply",
            headers=auth_headers(admin),
        )
        assert res.status_code == 202, res.text


class TestStatusEndpoint:
    async def test_status_lists_enabled_extensions_for_members(self, client, db, vendor):
        admin = await make_admin(db)
        member = await make_member(db)
        await client.put(
            "/api/v1/admin/extensions/license",
            json={"text": make_license_text(vendor)},
            headers=auth_headers(admin),
        )
        install = await upload_and_preview(client, db, admin, vendor)
        await ext_api.run_apply(db, install, admin)

        res = await client.get("/api/v1/extensions/status", headers=auth_headers(member))
        assert res.status_code == 200
        assert res.json() == [
            {"key": "sample-ext", "version": "1.0.0", "entitlement_state": "active", "grants": []}
        ]

    async def test_status_requires_auth(self, client, db, vendor):
        res = await client.get("/api/v1/extensions/status")
        assert res.status_code == 401


# ---------------------------------------------------------------------------
# Store (catalogue proxy + install-from-store)
# ---------------------------------------------------------------------------

STORE_URL = "https://extensions.example.com"


def mock_store(
    monkeypatch,
    catalog: dict | None,
    bundles: dict[str, bytes] | None = None,
    claim: dict | None = None,
    renew: dict | None = None,
    portal: dict | None = None,
    catalog_status: int = 200,
):
    """Point EXTENSION_STORE_URL at a MockTransport-backed fake static host.

    ``catalog=None`` simulates an unreachable host (connection error).
    ``catalog_status`` simulates a host that answers and refuses — bot
    protection or a WAF in front of the store (#958), which is a different
    diagnosis from being offline.
    ``claim`` / ``renew`` / ``portal`` are the JSON bodies of /account/claim,
    /account/renew and /account/portal.
    """
    monkeypatch.setattr(settings, "EXTENSION_STORE_URL", STORE_URL)

    def handler(request: httpx.Request) -> httpx.Response:
        if catalog is None:
            raise httpx.ConnectError("boom", request=request)
        if request.url.path == "/catalog.json":
            if catalog_status != 200:
                return httpx.Response(catalog_status, text="Forbidden")
            return httpx.Response(200, json=catalog)
        if request.url.path == "/account/claim":
            return httpx.Response(200, json=claim or {"status": "pending"})
        if request.url.path == "/account/renew":
            if renew is None:
                return httpx.Response(403, json={"error": "invalid renewal credential"})
            return httpx.Response(200, json=renew)
        if request.url.path == "/account/portal":
            if portal is None:
                return httpx.Response(404, json={"error": "no active subscriptions"})
            return httpx.Response(200, json=portal)
        data = (bundles or {}).get(request.url.path)
        if data is not None:
            return httpx.Response(200, content=data)
        return httpx.Response(404)

    transport = httpx.MockTransport(handler)
    real_client = httpx.AsyncClient

    def factory(**kwargs):
        kwargs.pop("timeout", None)
        return real_client(transport=transport, **kwargs)

    monkeypatch.setattr(ext_api.httpx, "AsyncClient", factory)


def catalog_payload(**overrides) -> dict:
    item = {
        "key": "sample-ext",
        "name": "Sample Extension",
        "description": "Adds sample things",
        "price": "990 EUR / year",
        "payment_link": "https://buy.stripe.test/pl_1",
        "version": "1.0.0",
        "bundle_url": "/bundles/sample-ext-1.0.0.teax",
    }
    item.update(overrides)
    return {"extensions": [item]}


class TestExtensionAssets:
    """``GET /ext-assets/…`` — the unauthenticated static surface.

    Unauthenticated by design (a dynamic ``import()`` and an ``<img src>``
    cannot carry an Authorization header), so what it will and will not
    resolve is the whole of its security. The logo widens the reachable set by
    exactly one path per extension; these pin that it is one path and not a
    directory.
    """

    LOGO = b"\x89PNG\r\n\x1a\n" + b"logo-bytes"

    async def _install(self, client, db, admin, vendor, **teax_kwargs):
        await client.put(
            "/api/v1/admin/extensions/license",
            json={"text": make_license_text(vendor)},
            headers=auth_headers(admin),
        )
        install = await upload_and_preview(client, db, admin, vendor, **teax_kwargs)
        await ext_api.run_apply(db, install, admin)
        return install

    async def _install_content_pack_with_logo(self, client, db, admin, vendor):
        """A content-only pack: no ``frontend/`` directory exists at all, which
        is the case the pre-logo route could not serve."""
        return await self._install(
            client,
            db,
            admin,
            vendor,
            files={
                "content/pack.json": json.dumps(CONTENT_PACK).encode(),
                "logo.png": self.LOGO,
            },
            logo="logo.png",
        )

    async def test_logo_served_for_a_content_only_pack(self, client, db, vendor):
        admin = await make_admin(db)
        await self._install_content_pack_with_logo(client, db, admin, vendor)

        res = await client.get("/api/v1/ext-assets/sample-ext/1.0.0/logo.png")
        assert res.status_code == 200
        assert res.content == self.LOGO
        assert res.headers["content-type"].startswith("image/png")
        assert res.headers["cache-control"] == "public, max-age=31536000, immutable"
        assert res.headers["x-content-type-options"] == "nosniff"

    async def test_logo_url_is_reported_on_the_extension_list(self, client, db, vendor):
        admin = await make_admin(db)
        await self._install_content_pack_with_logo(client, db, admin, vendor)

        res = await client.get("/api/v1/admin/extensions", headers=auth_headers(admin))
        (row,) = [e for e in res.json() if e["key"] == "sample-ext"]
        assert row["logo_url"] == "/api/v1/ext-assets/sample-ext/1.0.0/logo.png"

    async def test_no_logo_reports_none(self, client, db, vendor):
        admin = await make_admin(db)
        await self._install(client, db, admin, vendor)
        res = await client.get("/api/v1/admin/extensions", headers=auth_headers(admin))
        (row,) = [e for e in res.json() if e["key"] == "sample-ext"]
        assert row["logo_url"] is None

    @pytest.mark.parametrize("asset_path", ["manifest.json", "content/pack.json"])
    async def test_only_the_declared_logo_escapes_the_frontend_dir(
        self, client, db, vendor, asset_path
    ):
        """One extra reachable path per extension, not a directory: a sibling
        of the logo inside the extension root stays unreachable."""
        admin = await make_admin(db)
        await self._install_content_pack_with_logo(client, db, admin, vendor)

        res = await client.get(f"/api/v1/ext-assets/sample-ext/1.0.0/{asset_path}")
        assert res.status_code == 404

    @pytest.mark.parametrize(
        "asset_path",
        [
            "logo.png/../../manifest.json",
            "../manifest.json",
            "../../../../etc/passwd",
        ],
    )
    async def test_traversal_out_of_the_extension_root_is_refused(
        self, client, db, vendor, asset_path
    ):
        """Called on the handler rather than through the client, because httpx
        normalises ``..`` out of the path before it is ever sent — so the HTTP
        route would answer 307 for a string the server must still refuse if it
        ever arrives from a client that does not normalise.

        The gate is string EQUALITY against the signature-covered manifest
        value, never a prefix: ``logo.png/../..`` is not the declared logo, so
        it falls into the frontend branch and dies on the containment check.
        """
        admin = await make_admin(db)
        await self._install_content_pack_with_logo(client, db, admin, vendor)

        with pytest.raises(HTTPException) as exc:
            await ext_api.get_extension_asset("sample-ext", "1.0.0", asset_path)
        assert exc.value.status_code == 404

    async def test_frontend_assets_still_served(self, client, db, vendor):
        admin = await make_admin(db)
        await self._install(
            client,
            db,
            admin,
            vendor,
            files={"frontend/entry.js": b"window.TurboEA.register('sample-ext', {});"},
            capabilities=["frontend"],
            frontend={"entry": "frontend/entry.js"},
        )
        res = await client.get("/api/v1/ext-assets/sample-ext/1.0.0/entry.js")
        assert res.status_code == 200
        assert res.headers["content-type"].startswith("text/javascript")

    async def test_svg_logo_is_served_sandboxed(self, client, db, vendor):
        """An SVG never executes inside an <img>, but navigating straight to
        this URL renders it as a document in the app's own origin."""
        admin = await make_admin(db)
        svg = b'<svg xmlns="http://www.w3.org/2000/svg"/>'
        await self._install(
            client,
            db,
            admin,
            vendor,
            files={"content/pack.json": json.dumps(CONTENT_PACK).encode(), "logo.svg": svg},
            logo="logo.svg",
        )
        res = await client.get("/api/v1/ext-assets/sample-ext/1.0.0/logo.svg")
        assert res.status_code == 200
        assert "sandbox" in res.headers["content-security-policy"]

    async def test_a_disabled_extension_still_serves_its_logo(self, client, db, vendor):
        """The Installed tab renders disabled rows, and artwork is not code —
        so `enabled` gates the frontend branch only."""
        admin = await make_admin(db)
        await self._install(
            client,
            db,
            admin,
            vendor,
            files={
                "content/pack.json": json.dumps(CONTENT_PACK).encode(),
                "logo.png": self.LOGO,
                "frontend/entry.js": b"window.TurboEA.register('sample-ext', {});",
            },
            capabilities=["content", "frontend"],
            frontend={"entry": "frontend/entry.js"},
            logo="logo.png",
        )
        await client.put(
            "/api/v1/admin/extensions/sample-ext/enabled",
            json={"enabled": False},
            headers=auth_headers(admin),
        )

        assert (await client.get("/api/v1/ext-assets/sample-ext/1.0.0/logo.png")).status_code == 200
        assert (await client.get("/api/v1/ext-assets/sample-ext/1.0.0/entry.js")).status_code == 404

    async def test_unknown_extension_is_not_found(self, client, db, vendor):
        res = await client.get("/api/v1/ext-assets/nope-ext/1.0.0/logo.png")
        assert res.status_code == 404


class TestStoreCatalog:
    async def test_unconfigured_store(self, client, db, vendor, monkeypatch):
        admin = await make_admin(db)
        monkeypatch.setattr(settings, "EXTENSION_STORE_URL", "")
        res = await client.get(
            "/api/v1/admin/extensions/store/catalog", headers=auth_headers(admin)
        )
        assert res.status_code == 200
        assert res.json() == {
            "configured": False,
            "reachable": False,
            "reason": "",
            "status_code": None,
            "store_url": "",
            "items": [],
        }

    async def test_unreachable_store_degrades_gracefully(self, client, db, vendor, monkeypatch):
        admin = await make_admin(db)
        mock_store(monkeypatch, catalog=None)
        res = await client.get(
            "/api/v1/admin/extensions/store/catalog", headers=auth_headers(admin)
        )
        assert res.status_code == 200
        body = res.json()
        assert body["configured"] is True and body["reachable"] is False

    async def test_unreachable_store_is_reported_as_offline(self, client, db, vendor, monkeypatch):
        """A transport failure is the only thing that may read as air-gapped."""
        admin = await make_admin(db)
        mock_store(monkeypatch, catalog=None)
        res = await client.get(
            "/api/v1/admin/extensions/store/catalog", headers=auth_headers(admin)
        )
        body = res.json()
        assert body["reason"] == "offline"
        assert body["status_code"] is None

    async def test_refused_store_is_reported_as_blocked(self, client, db, vendor, monkeypatch):
        """A store that answers 403 is blocked, not air-gapped.

        Collapsing the two is what sent #958's reporter auditing security groups
        and NAT for a problem that was never on his side.
        """
        admin = await make_admin(db)
        mock_store(monkeypatch, catalog=catalog_payload(), catalog_status=403)
        res = await client.get(
            "/api/v1/admin/extensions/store/catalog", headers=auth_headers(admin)
        )
        assert res.status_code == 200
        body = res.json()
        assert body["configured"] is True and body["reachable"] is False
        assert body["reason"] == "blocked"
        assert body["status_code"] == 403

    async def test_catalog_annotated_with_license_and_install_state(
        self, client, db, vendor, monkeypatch
    ):
        admin = await make_admin(db)
        # Entitle sample-ext, install v0.9.0, and publish v1.0.0 in the catalogue.
        await client.put(
            "/api/v1/admin/extensions/license",
            json={"text": make_license_text(vendor)},
            headers=auth_headers(admin),
        )
        install = await upload_and_preview(client, db, admin, vendor, version="0.9.0")
        await ext_api.run_apply(db, install, admin)
        mock_store(
            monkeypatch,
            catalog=catalog_payload(
                demo_url="https://youtu.be/demo",
                trial_link="https://buy.stripe.test/pl_trial_1",
                monthly_payment_link="https://buy.stripe.test/pl_month_1",
            ),
        )

        res = await client.get(
            "/api/v1/admin/extensions/store/catalog", headers=auth_headers(admin)
        )
        assert res.status_code == 200
        body = res.json()
        assert body["configured"] and body["reachable"]
        (item,) = body["items"]
        assert item["key"] == "sample-ext"
        assert item["price"] == "990 EUR / year"
        assert item["payment_link"] == "https://buy.stripe.test/pl_1"
        # Trial checkout link passes through; absent from the catalogue → "".
        assert item["trial_link"] == "https://buy.stripe.test/pl_trial_1"
        # A second billing plan is its own link, beside the yearly one.
        assert item["monthly_payment_link"] == "https://buy.stripe.test/pl_month_1"
        # A paid (non-trial) entitlement is not flagged as a trial.
        assert item["entitlement_trial"] is False
        assert item["demo_url"] == "https://youtu.be/demo"
        assert item["installed_version"] == "0.9.0"
        assert item["update_available"] is True
        assert item["entitlement_state"] == "active"
        # Details metadata absent from the catalogue → safe defaults.
        assert item["long_description"] == ""
        assert item["homepage"] == ""
        assert item["license"] == ""
        assert item["license_url"] == ""
        assert item["screenshots"] == []
        assert item["logo"] == ""

    async def test_catalog_flags_trial_entitlements(self, client, db, vendor, monkeypatch):
        """A trial entitlement (active here; same for expired) surfaces as
        entitlement_trial=True so the UI can keep the Buy button visible for
        in-product conversion even though the state is not "unlicensed"."""
        admin = await make_admin(db)
        await client.put(
            "/api/v1/admin/extensions/license",
            json={
                "text": make_license_text(
                    vendor,
                    entitlements=[
                        {
                            "extension_key": "sample-ext",
                            "expires_at": EXPIRES,
                            "auto_renew": False,
                            "trial": True,
                        }
                    ],
                )
            },
            headers=auth_headers(admin),
        )
        mock_store(monkeypatch, catalog=catalog_payload())

        res = await client.get(
            "/api/v1/admin/extensions/store/catalog", headers=auth_headers(admin)
        )
        assert res.status_code == 200
        (item,) = res.json()["items"]
        assert item["entitlement_state"] == "active"
        assert item["entitlement_trial"] is True
        # the card's chip needs the dates without cross-referencing installed rows
        assert item["entitlement_expires_at"] is not None
        assert item["entitlement_auto_renew"] is False

    async def test_catalog_ignores_a_catalogue_version_with_no_digits(
        self, client, db, vendor, monkeypatch
    ):
        """A rolling tag must not read as an upgrade over a real version.

        The old comparator returned an empty tuple for anything unparseable,
        which made this comparison silently false for the *right* reason but
        also hid genuine upgrades whose version carried a pre-release suffix.
        The shared ``store_update_available`` refuses to compare either side
        without a digit instead.
        """
        admin = await make_admin(db)
        await client.put(
            "/api/v1/admin/extensions/license",
            json={"text": make_license_text(vendor)},
            headers=auth_headers(admin),
        )
        install = await upload_and_preview(client, db, admin, vendor, version="0.9.0")
        await ext_api.run_apply(db, install, admin)
        mock_store(monkeypatch, catalog=catalog_payload(version="nightly"))

        res = await client.get(
            "/api/v1/admin/extensions/store/catalog", headers=auth_headers(admin)
        )
        assert res.status_code == 200
        (item,) = res.json()["items"]
        assert item["installed_version"] == "0.9.0"
        assert item["update_available"] is False

    async def test_catalog_surfaces_details_metadata(self, client, db, vendor, monkeypatch):
        admin = await make_admin(db)
        mock_store(
            monkeypatch,
            catalog=catalog_payload(
                long_description="A much longer description.\nSecond line.",
                homepage="https://example.com/ext",
                license="MIT",
                license_url="https://example.com/license",
                screenshots=[
                    "/screenshots/sample-ext/a.png",
                    "//evil.example.net/x.png",  # protocol-relative → dropped
                    "https://evil.example.net/y.png",  # off-origin → dropped
                    "/screenshots/sample-ext/b.png",
                ],
                logo="/logos/sample-ext.png",
            ),
        )
        res = await client.get(
            "/api/v1/admin/extensions/store/catalog", headers=auth_headers(admin)
        )
        assert res.status_code == 200
        (item,) = res.json()["items"]
        assert item["long_description"] == "A much longer description.\nSecond line."
        assert item["homepage"] == "https://example.com/ext"
        assert item["license"] == "MIT"
        assert item["license_url"] == "https://example.com/license"
        # Only same-origin, /-rooted paths survive, resolved to absolute store URLs
        # so the in-product <img> loads from the store origin rather than 404-ing
        # against the Turbo EA instance's own origin.
        assert item["screenshots"] == [
            f"{STORE_URL}/screenshots/sample-ext/a.png",
            f"{STORE_URL}/screenshots/sample-ext/b.png",
        ]
        assert item["logo"] == f"{STORE_URL}/logos/sample-ext.png"

    @pytest.mark.parametrize(
        "raw",
        [
            "//evil.example.net/logo.png",  # protocol-relative
            "https://evil.example.net/logo.png",  # off-origin
            "logos/sample-ext.png",  # not /-rooted
            "/logos/sample-ext.html",  # not an image suffix
            42,  # not even a string
        ],
    )
    async def test_catalog_logo_goes_through_the_same_origin_guard(
        self, client, db, vendor, monkeypatch, raw
    ):
        """The catalogue is external data. A logo path that is not a
        same-origin, /-rooted image is dropped rather than handed to an
        <img src>, exactly as a screenshot path is."""
        admin = await make_admin(db)
        mock_store(monkeypatch, catalog=catalog_payload(logo=raw))
        res = await client.get(
            "/api/v1/admin/extensions/store/catalog", headers=auth_headers(admin)
        )
        (item,) = res.json()["items"]
        assert item["logo"] == ""

    async def test_catalog_surfaces_sanitized_tags(self, client, db, vendor, monkeypatch):
        """Category tags pass through as slugs only, deduped and capped — the
        catalogue is external data, so anything markup-ish is dropped."""
        admin = await make_admin(db)
        mock_store(
            monkeypatch,
            catalog=catalog_payload(
                tags=[
                    "commercial",
                    "integration",
                    "integration",  # duplicate → dropped
                    "<script>",  # not a slug → dropped
                    "Way Too Loud",  # spaces/uppercase → dropped (slugs only)
                    123,  # not a string → dropped
                    "x" * 40,  # over the length cap → dropped
                ]
            ),
        )
        res = await client.get(
            "/api/v1/admin/extensions/store/catalog", headers=auth_headers(admin)
        )
        assert res.status_code == 200
        (item,) = res.json()["items"]
        assert item["tags"] == ["commercial", "integration"]

    async def test_catalog_caps_tag_count(self, client, db, vendor, monkeypatch):
        admin = await make_admin(db)
        mock_store(
            monkeypatch,
            catalog=catalog_payload(tags=[f"tag-{i}" for i in range(40)]),
        )
        res = await client.get(
            "/api/v1/admin/extensions/store/catalog", headers=auth_headers(admin)
        )
        (item,) = res.json()["items"]
        assert len(item["tags"]) == 16

    async def test_catalog_without_tags_defaults_empty(self, client, db, vendor, monkeypatch):
        admin = await make_admin(db)
        mock_store(monkeypatch, catalog=catalog_payload())
        res = await client.get(
            "/api/v1/admin/extensions/store/catalog", headers=auth_headers(admin)
        )
        (item,) = res.json()["items"]
        assert item["tags"] == []

    async def test_catalog_surfaces_category_slug(self, client, db, vendor, monkeypatch):
        """The store section slug passes through untouched — the frontend owns
        the vocabulary and files an unknown slug under its "Other" section."""
        admin = await make_admin(db)
        mock_store(monkeypatch, catalog=catalog_payload(category="integrations"))
        res = await client.get(
            "/api/v1/admin/extensions/store/catalog", headers=auth_headers(admin)
        )
        assert res.status_code == 200
        (item,) = res.json()["items"]
        assert item["category"] == "integrations"

    @pytest.mark.parametrize(
        "raw",
        ["<script>", "Not A Slug", 123, ["integrations"], "x" * 40],
    )
    async def test_catalog_drops_a_category_that_is_not_a_slug(
        self, client, db, vendor, monkeypatch, raw
    ):
        admin = await make_admin(db)
        mock_store(monkeypatch, catalog=catalog_payload(category=raw))
        res = await client.get(
            "/api/v1/admin/extensions/store/catalog", headers=auth_headers(admin)
        )
        (item,) = res.json()["items"]
        assert item["category"] == ""

    async def test_catalog_without_category_defaults_empty(self, client, db, vendor, monkeypatch):
        admin = await make_admin(db)
        mock_store(monkeypatch, catalog=catalog_payload())
        res = await client.get(
            "/api/v1/admin/extensions/store/catalog", headers=auth_headers(admin)
        )
        (item,) = res.json()["items"]
        assert item["category"] == ""

    async def test_unlicensed_uninstalled_item(self, client, db, vendor, monkeypatch):
        admin = await make_admin(db)
        mock_store(monkeypatch, catalog=catalog_payload(key="other-ext", name="Other"))
        res = await client.get(
            "/api/v1/admin/extensions/store/catalog", headers=auth_headers(admin)
        )
        (item,) = res.json()["items"]
        assert item["installed_version"] is None
        assert item["update_available"] is False
        assert item["entitlement_state"] == "unlicensed"
        assert item["free"] is False

    async def test_free_catalog_item_flag_surfaced(self, client, db, vendor, monkeypatch):
        admin = await make_admin(db)
        mock_store(
            monkeypatch,
            catalog=catalog_payload(key="free-ext", name="Free", free=True, payment_link=""),
        )
        res = await client.get(
            "/api/v1/admin/extensions/store/catalog", headers=auth_headers(admin)
        )
        (item,) = res.json()["items"]
        assert item["free"] is True
        assert item["payment_link"] == ""

    async def test_member_cannot_read_catalog(self, client, db, vendor, monkeypatch):
        member = await make_member(db)
        mock_store(monkeypatch, catalog=catalog_payload())
        res = await client.get(
            "/api/v1/admin/extensions/store/catalog", headers=auth_headers(member)
        )
        assert res.status_code == 403


class TestStoreInstall:
    async def test_service_catalog_item_flag_surfaced(self, client, db, vendor, monkeypatch):
        # A service listing has nothing to install: no version, no bundle. It
        # still annotates like any item, and is never "update available".
        admin = await make_admin(db)
        mock_store(
            monkeypatch,
            catalog=catalog_payload(
                key="support", name="Support", service=True, version="", bundle_url=""
            ),
        )
        res = await client.get(
            "/api/v1/admin/extensions/store/catalog", headers=auth_headers(admin)
        )
        (item,) = res.json()["items"]
        assert item["service"] is True
        assert item["version"] == ""
        assert item["installed_version"] is None
        assert item["update_available"] is False
        assert item["entitlement_state"] == "unlicensed"

    async def test_service_flag_defaults_false(self, client, db, vendor, monkeypatch):
        admin = await make_admin(db)
        mock_store(monkeypatch, catalog=catalog_payload())
        res = await client.get(
            "/api/v1/admin/extensions/store/catalog", headers=auth_headers(admin)
        )
        (item,) = res.json()["items"]
        assert item["service"] is False

    async def test_install_from_store_refuses_a_service_listing(
        self, client, db, vendor, monkeypatch
    ):
        admin = await make_admin(db)
        mock_store(
            monkeypatch,
            catalog=catalog_payload(key="support", service=True, version="", bundle_url=""),
        )
        res = await client.post(
            "/api/v1/admin/extensions/store/install",
            json={"key": "support"},
            headers=auth_headers(admin),
        )
        assert res.status_code == 404
        assert "service" in res.json()["detail"]

    async def test_install_from_store_lands_in_upload_pipeline(
        self, client, db, vendor, monkeypatch
    ):
        admin = await make_admin(db)
        raw = build_teax(vendor, files={"content/pack.json": json.dumps(CONTENT_PACK).encode()})
        mock_store(
            monkeypatch,
            catalog=catalog_payload(),
            bundles={"/bundles/sample-ext-1.0.0.teax": raw},
        )
        res = await client.post(
            "/api/v1/admin/extensions/store/install",
            json={"key": "sample-ext"},
            headers=auth_headers(admin),
        )
        assert res.status_code == 202, res.text
        body = res.json()
        assert body["status"] == "verifying"
        assert body["filename"] == "sample-ext-1.0.0.teax"

        # The downloaded bytes verify + preview exactly like a manual upload.
        install = (
            await db.execute(select(ExtensionInstall).where(ExtensionInstall.id == body["id"]))
        ).scalar_one()
        await ext_api.run_verify_and_preview(db, install, admin)
        assert install.status == "previewed"
        assert install.extension_key == "sample-ext"

    async def test_off_origin_bundle_url_refused(self, client, db, vendor, monkeypatch):
        admin = await make_admin(db)
        mock_store(
            monkeypatch,
            catalog=catalog_payload(bundle_url="https://evil.example.net/x.teax"),
        )
        res = await client.post(
            "/api/v1/admin/extensions/store/install",
            json={"key": "sample-ext"},
            headers=auth_headers(admin),
        )
        assert res.status_code == 400
        assert "origin" in res.json()["detail"]

    async def test_unknown_key_404(self, client, db, vendor, monkeypatch):
        admin = await make_admin(db)
        mock_store(monkeypatch, catalog=catalog_payload())
        res = await client.post(
            "/api/v1/admin/extensions/store/install",
            json={"key": "nope"},
            headers=auth_headers(admin),
        )
        assert res.status_code == 404

    async def test_unconfigured_store_install_400(self, client, db, vendor, monkeypatch):
        admin = await make_admin(db)
        monkeypatch.setattr(settings, "EXTENSION_STORE_URL", "")
        res = await client.post(
            "/api/v1/admin/extensions/store/install",
            json={"key": "sample-ext"},
            headers=auth_headers(admin),
        )
        assert res.status_code == 400

    async def test_member_cannot_install_from_store(self, client, db, vendor, monkeypatch):
        member = await make_member(db)
        mock_store(monkeypatch, catalog=catalog_payload())
        res = await client.post(
            "/api/v1/admin/extensions/store/install",
            json={"key": "sample-ext"},
            headers=auth_headers(member),
        )
        assert res.status_code == 403


class TestInstalledStateAcrossTabs:
    """Both Extensions tabs must agree on what is installed (#1515).

    The report: an installed free extension offered **Install** on the Store
    tab and was missing from the Installed tab. The Installed tab lists
    ``GET /admin/extensions`` and the Store tile reads ``installed_version`` /
    ``update_available`` from ``GET /admin/extensions/store/catalog``; both
    count every row whose status is not ``removed``. These pin that contract
    so a change to either filter, or to what an update writes, cannot make a
    live install read as "not installed" on one tab only.

    ``test_catalog_annotated_with_license_and_install_state`` already pins the
    catalogue half for a plainly installed row; the list half for an
    uninstalled one is pinned by ``test_uninstall_keeps_data_but_hides_pack_types``.
    """

    async def _install(self, client, db, admin, vendor, version: str) -> Extension:
        await client.put(
            "/api/v1/admin/extensions/license",
            json={"text": make_license_text(vendor)},
            headers=auth_headers(admin),
        )
        install = await upload_and_preview(client, db, admin, vendor, version=version)
        await ext_api.run_apply(db, install, admin)
        row = (
            await db.execute(select(Extension).where(Extension.key == "sample-ext"))
        ).scalar_one()
        await db.refresh(row)
        assert row.version == version
        return row

    async def _both_tabs(self, client, admin) -> tuple[list[dict], dict]:
        listed = await client.get("/api/v1/admin/extensions", headers=auth_headers(admin))
        assert listed.status_code == 200, listed.text
        catalog = await client.get(
            "/api/v1/admin/extensions/store/catalog", headers=auth_headers(admin)
        )
        assert catalog.status_code == 200, catalog.text
        (item,) = catalog.json()["items"]
        return listed.json(), item

    @pytest.mark.parametrize("status", ["installed", "disabled", "needs_restart", "failed"])
    async def test_every_live_status_is_installed_on_both_tabs(
        self, client, db, vendor, monkeypatch, status
    ):
        admin = await make_admin(db)
        row = await self._install(client, db, admin, vendor, "1.0.0")
        row.status = status
        row.enabled = status != "disabled"
        await db.flush()
        mock_store(monkeypatch, catalog=catalog_payload(version="2.0.0"))

        listed, item = await self._both_tabs(client, admin)

        assert [(e["key"], e["version"], e["status"]) for e in listed] == [
            ("sample-ext", "1.0.0", status)
        ]
        assert item["installed_version"] == "1.0.0"
        assert item["update_available"] is True

    async def test_removed_row_is_not_installed_on_either_tab(
        self, client, db, vendor, monkeypatch
    ):
        admin = await make_admin(db)
        await self._install(client, db, admin, vendor, "1.0.0")
        res = await client.delete(
            "/api/v1/admin/extensions/sample-ext", headers=auth_headers(admin)
        )
        assert res.status_code == 200
        assert res.json()["status"] == "removed"
        mock_store(monkeypatch, catalog=catalog_payload(version="2.0.0"))

        listed, item = await self._both_tabs(client, admin)

        assert listed == []
        # A newer catalogue version is an Install for a removed extension,
        # never an Update of a version the instance no longer has.
        assert item["installed_version"] is None
        assert item["update_available"] is False

    async def test_update_from_store_keeps_it_installed_on_both_tabs(
        self, client, db, vendor, monkeypatch
    ):
        admin = await make_admin(db)
        await self._install(client, db, admin, vendor, "1.0.0")
        raw = build_teax(
            vendor,
            version="2.0.0",
            files={"content/pack.json": json.dumps(CONTENT_PACK).encode()},
        )
        mock_store(
            monkeypatch,
            catalog=catalog_payload(version="2.0.0", bundle_url="/bundles/sample-ext-2.0.0.teax"),
            bundles={"/bundles/sample-ext-2.0.0.teax": raw},
        )
        _, before = await self._both_tabs(client, admin)
        assert before["installed_version"] == "1.0.0"
        assert before["update_available"] is True

        # The Store tile's "Update to 2.0.0" runs the store install endpoint,
        # which lands in the same verify → preview → apply pipeline.
        res = await client.post(
            "/api/v1/admin/extensions/store/install",
            json={"key": "sample-ext"},
            headers=auth_headers(admin),
        )
        assert res.status_code == 202, res.text
        install = (
            await db.execute(
                select(ExtensionInstall).where(ExtensionInstall.id == res.json()["id"])
            )
        ).scalar_one()
        await ext_api.run_verify_and_preview(db, install, admin)
        assert install.status == "previewed"
        await ext_api.run_apply(db, install, admin)
        assert install.status == "installed"

        listed, item = await self._both_tabs(client, admin)

        assert [(e["key"], e["version"], e["status"]) for e in listed] == [
            ("sample-ext", "2.0.0", "installed")
        ]
        assert item["installed_version"] == "2.0.0"
        assert item["update_available"] is False

    async def test_a_manual_upload_counts_as_installed_only_once_applied(
        self, client, db, vendor, monkeypatch
    ):
        """The reporter of #1515 installed by hand (``.teax`` upload), not from
        the Store. Upload → verify/preview → apply, through the real endpoints,
        for a FREE extension (no licence) that ships content and contributes a
        field section to an existing card type: until the apply, nothing of it
        is installed anywhere — no row, no listing, no catalogue
        ``installed_version``, no pack card type, no contributed section; after
        it, both tabs agree. (The licensed, already-applied cases above use the
        same upload endpoint through ``upload_and_preview``.)"""
        from tests.conftest import create_card_type

        await create_card_type(db, key="Application", label="Application")
        admin = await make_admin(db)
        install = await upload_and_preview(
            client,
            db,
            admin,
            vendor,
            free=True,
            capabilities=["content", "metamodel"],
            metamodel={
                "field_sections": [
                    {
                        "card_type": "Application",
                        "section": "Sovereignty",
                        "fields": [{"key": "sov_level", "label": "Level", "type": "text"}],
                    }
                ]
            },
        )
        assert install.status == "previewed"
        mock_store(monkeypatch, catalog=catalog_payload(version="2.0.0", free=True))

        async def application_sections() -> list:
            ct = (
                await db.execute(select(CardType).where(CardType.key == "Application"))
            ).scalar_one()
            await db.refresh(ct)
            return [(s.get("section"), s.get("ext")) for s in ct.fields_schema or []]

        async def pack_type_exists() -> bool:
            row = (
                await db.execute(select(CardType).where(CardType.key == "EsgMetric"))
            ).scalar_one_or_none()
            return row is not None

        # Verified and previewed, never applied: installed nowhere, no effect.
        listed, item = await self._both_tabs(client, admin)
        assert listed == []
        assert item["installed_version"] is None
        assert item["update_available"] is False
        assert (await db.execute(select(Extension))).scalars().all() == []
        assert extension_registry.get("sample-ext") is None
        assert await application_sections() == []
        assert await pack_type_exists() is False

        res = await client.post(
            f"/api/v1/admin/extensions/install/{install.id}/apply",
            headers=auth_headers(admin),
        )
        assert res.status_code == 202, res.text
        await ext_api.run_apply(db, install, admin)
        assert install.status == "installed"

        listed, item = await self._both_tabs(client, admin)
        assert [(e["key"], e["version"], e["status"]) for e in listed] == [
            ("sample-ext", "1.0.0", "installed")
        ]
        assert listed[0]["entitlement"]["state"] == "free"
        assert item["installed_version"] == "1.0.0"
        assert item["update_available"] is True
        assert await application_sections() == [("Sovereignty", "sample-ext")]
        assert await pack_type_exists() is True


class TestUploadDirNotWritable:
    async def test_unwritable_upload_dir_returns_actionable_500(
        self, client, db, vendor, tmp_path, monkeypatch
    ):
        """A broken data volume must produce a diagnosable error, not a bare 500."""
        blocker = tmp_path / "blocked"
        blocker.write_text("a file where the upload dir should be")
        monkeypatch.setattr(ext_api, "_UPLOAD_DIR", blocker)

        admin = await make_admin(db)
        raw = build_teax(vendor, files={"content/pack.json": json.dumps(CONTENT_PACK).encode()})
        res = await client.post(
            "/api/v1/admin/extensions/install",
            files={"file": ("sample.teax", raw, "application/zip")},
            headers=auth_headers(admin),
        )
        assert res.status_code == 500
        assert "not writable" in res.json()["detail"] or "Cannot write" in res.json()["detail"]


class TestStoreClaimAndRefresh:
    async def test_claim_pending_until_checkout_completes(self, client, db, vendor, monkeypatch):
        admin = await make_admin(db)
        mock_store(monkeypatch, catalog=catalog_payload(), claim={"status": "pending"})
        res = await client.post(
            "/api/v1/admin/extensions/store/claim",
            json={"token": "tok_1234567890abcdef"},
            headers=auth_headers(admin),
        )
        assert res.status_code == 200
        assert res.json() == {"status": "pending", "license": None}
        # Nothing applied yet.
        res = await client.get("/api/v1/admin/extensions/license", headers=auth_headers(admin))
        assert res.status_code == 404

    async def test_claim_applies_license_when_checkout_found(self, client, db, vendor, monkeypatch):
        admin = await make_admin(db)
        text = make_license_text(vendor, renewal_key="rk_abcdefabcdefabcd")
        mock_store(
            monkeypatch,
            catalog=catalog_payload(),
            claim={"status": "applied", "license": text},
        )
        res = await client.post(
            "/api/v1/admin/extensions/store/claim",
            json={"token": "tok_1234567890abcdef"},
            headers=auth_headers(admin),
        )
        assert res.status_code == 200, res.text
        body = res.json()
        assert body["status"] == "applied"
        assert body["license"]["licensee"] == "ACME Corp"
        # The license is now the active one.
        res = await client.get("/api/v1/admin/extensions/license", headers=auth_headers(admin))
        assert res.status_code == 200

    async def test_claim_rejects_malformed_token(self, client, db, vendor, monkeypatch):
        admin = await make_admin(db)
        mock_store(monkeypatch, catalog=catalog_payload())
        res = await client.post(
            "/api/v1/admin/extensions/store/claim",
            json={"token": "short"},
            headers=auth_headers(admin),
        )
        assert res.status_code == 400

    async def test_claim_needs_the_extensions_permission(self, client, db, vendor, monkeypatch):
        await create_role(db, key="member", permissions={"inventory.view": True})
        member = await create_user(db, role="member", email="member@claim.test")
        text = make_license_text(vendor, renewal_key="rk_abcdefabcdefabcd")
        mock_store(
            monkeypatch,
            catalog=catalog_payload(),
            claim={"status": "applied", "license": text},
        )
        res = await client.post(
            "/api/v1/admin/extensions/store/claim",
            json={"token": "tok_1234567890abcdef", "confirm": True},
            headers=auth_headers(member),
        )
        assert res.status_code == 403

    async def test_claim_that_drops_an_entitlement_waits_for_confirm(
        self, client, db, vendor, monkeypatch
    ):
        """A purchase must not silently lapse what the current license covers.

        The instance holds a license for two extensions and buys a
        subscription to one of them: the store's license carries that one
        only. Applying it replaces the current license, so the claim answers
        409 with the entitlement it would drop — and applies once confirmed.
        """
        admin = await make_admin(db)
        held = make_license_text(
            vendor,
            entitlements=[
                {"extension_key": "sample-ext", "expires_at": EXPIRES},
                {"extension_key": "other-ext", "expires_at": EXPIRES},
            ],
        )
        res = await client.put(
            "/api/v1/admin/extensions/license",
            json={"text": held},
            headers=auth_headers(admin),
        )
        assert res.status_code == 200, res.text

        bought = make_license_text(
            vendor, extension_key="sample-ext", renewal_key="rk_abcdefabcdefabcd"
        )
        mock_store(
            monkeypatch,
            catalog=catalog_payload(),
            claim={"status": "applied", "license": bought},
        )
        res = await client.post(
            "/api/v1/admin/extensions/store/claim",
            json={"token": "tok_1234567890abcdef"},
            headers=auth_headers(admin),
        )
        assert res.status_code == 409, res.text
        detail = res.json()["detail"]
        assert detail["code"] == "entitlement_downgrade"
        assert detail["dropped"] == ["other-ext"]
        # Refused means unchanged: both entitlements are still there.
        res = await client.get("/api/v1/admin/extensions/license", headers=auth_headers(admin))
        assert sorted(e["extension_key"] for e in res.json()["entitlements"]) == [
            "other-ext",
            "sample-ext",
        ]
        assert res.json()["store_managed"] is False

        res = await client.post(
            "/api/v1/admin/extensions/store/claim",
            json={"token": "tok_1234567890abcdef", "confirm": True},
            headers=auth_headers(admin),
        )
        assert res.status_code == 200, res.text
        assert res.json()["status"] == "applied"
        res = await client.get("/api/v1/admin/extensions/license", headers=auth_headers(admin))
        assert [e["extension_key"] for e in res.json()["entitlements"]] == ["sample-ext"]
        assert res.json()["store_managed"] is True

    async def test_claim_replacing_the_same_entitlement_needs_no_confirm(
        self, client, db, vendor, monkeypatch
    ):
        """Buying the one extension a hand-issued license covers just applies."""
        admin = await make_admin(db)
        res = await client.put(
            "/api/v1/admin/extensions/license",
            json={"text": make_license_text(vendor, extension_key="sample-ext")},
            headers=auth_headers(admin),
        )
        assert res.status_code == 200, res.text
        bought = make_license_text(
            vendor, extension_key="sample-ext", renewal_key="rk_abcdefabcdefabcd", auto_renew=True
        )
        mock_store(
            monkeypatch,
            catalog=catalog_payload(),
            claim={"status": "applied", "license": bought},
        )
        res = await client.post(
            "/api/v1/admin/extensions/store/claim",
            json={"token": "tok_1234567890abcdef"},
            headers=auth_headers(admin),
        )
        assert res.status_code == 200, res.text
        assert res.json()["status"] == "applied"
        res = await client.get("/api/v1/admin/extensions/license", headers=auth_headers(admin))
        assert res.json()["store_managed"] is True

    async def test_claim_never_applies_a_foreign_signed_license(
        self, client, db, vendor, monkeypatch
    ):
        """A compromised store cannot push an untrusted license into the core."""
        admin = await make_admin(db)
        attacker, _ = make_keypair()
        forged = make_license_text(attacker)
        mock_store(
            monkeypatch,
            catalog=catalog_payload(),
            claim={"status": "applied", "license": forged},
        )
        res = await client.post(
            "/api/v1/admin/extensions/store/claim",
            json={"token": "tok_1234567890abcdef"},
            headers=auth_headers(admin),
        )
        assert res.status_code == 400
        assert "signature" in res.json()["detail"]

    async def test_refresh_applies_extended_license(self, client, db, vendor, monkeypatch):
        admin = await make_admin(db)
        near = (datetime.now(timezone.utc) + timedelta(days=5)).strftime("%Y-%m-%dT%H:%M:%SZ")
        far = (datetime.now(timezone.utc) + timedelta(days=370)).strftime("%Y-%m-%dT%H:%M:%SZ")
        # Active store license (has a renewal credential) close to expiry.
        await client.put(
            "/api/v1/admin/extensions/license",
            json={
                "text": make_license_text(
                    vendor, expires_at=near, renewal_key="rk_0123456789abcdef"
                )
            },
            headers=auth_headers(admin),
        )
        extended = make_license_text(vendor, expires_at=far, renewal_key="rk_0123456789abcdef")
        mock_store(monkeypatch, catalog=catalog_payload(), renew={"license": extended})

        res = await client.post(
            "/api/v1/admin/extensions/store/refresh-license", headers=auth_headers(admin)
        )
        assert res.status_code == 200
        assert res.json() == {"refreshed": True}
        res = await client.get("/api/v1/admin/extensions/license", headers=auth_headers(admin))
        assert res.json()["entitlements"][0]["expires_at"].startswith(far[:10])

    async def test_refresh_refused_by_the_store_warns(
        self, client, db, vendor, monkeypatch, caplog
    ):
        """A refused renewal must be audible.

        Renewal failures used to log at debug and return False, so a blocked
        instance lost its extensions when the grace period ended with nothing in
        the logs at default level — the expensive half of #958.
        """
        admin = await make_admin(db)
        near = (datetime.now(timezone.utc) + timedelta(days=5)).strftime("%Y-%m-%dT%H:%M:%SZ")
        await client.put(
            "/api/v1/admin/extensions/license",
            json={
                "text": make_license_text(
                    vendor, expires_at=near, renewal_key="rk_0123456789abcdef"
                )
            },
            headers=auth_headers(admin),
        )
        # renew=None -> the fake store answers 403.
        mock_store(monkeypatch, catalog=catalog_payload())

        with caplog.at_level(logging.WARNING, logger="app.services.extensions.license_refresh"):
            res = await client.post(
                "/api/v1/admin/extensions/store/refresh-license", headers=auth_headers(admin)
            )
        assert res.status_code == 200
        assert res.json() == {"refreshed": False}
        assert any("403" in r.getMessage() for r in caplog.records), caplog.text

    async def test_refresh_noop_for_manual_license(self, client, db, vendor, monkeypatch):
        admin = await make_admin(db)
        await client.put(
            "/api/v1/admin/extensions/license",
            json={"text": make_license_text(vendor)},  # no renewal_key
            headers=auth_headers(admin),
        )
        mock_store(monkeypatch, catalog=catalog_payload())
        res = await client.post(
            "/api/v1/admin/extensions/store/refresh-license", headers=auth_headers(admin)
        )
        assert res.status_code == 200
        assert res.json() == {"refreshed": False}

    async def test_refresh_applies_auto_renew_flip_at_same_coverage(
        self, client, db, vendor, monkeypatch
    ):
        """A billing-portal cancellation reaches the instance: identical
        coverage, only auto_renew flipped — the refresh must apply it."""
        admin = await make_admin(db)
        await client.put(
            "/api/v1/admin/extensions/license",
            json={
                "text": make_license_text(
                    vendor, renewal_key="rk_0123456789abcdef", auto_renew=True
                )
            },
            headers=auth_headers(admin),
        )
        cancelled = make_license_text(vendor, renewal_key="rk_0123456789abcdef", auto_renew=False)
        mock_store(monkeypatch, catalog=catalog_payload(), renew={"license": cancelled})

        res = await client.post(
            "/api/v1/admin/extensions/store/refresh-license", headers=auth_headers(admin)
        )
        assert res.status_code == 200
        assert res.json() == {"refreshed": True}
        res = await client.get("/api/v1/admin/extensions/license", headers=auth_headers(admin))
        assert res.json()["entitlements"][0]["auto_renew"] is False


class TestAutoRenewAndBillingPortal:
    async def test_auto_renew_surfaced_on_license_and_extension(
        self, client, db, vendor, monkeypatch
    ):
        admin = await make_admin(db)
        await client.put(
            "/api/v1/admin/extensions/license",
            json={"text": make_license_text(vendor, auto_renew=False)},
            headers=auth_headers(admin),
        )
        res = await client.get("/api/v1/admin/extensions/license", headers=auth_headers(admin))
        assert res.json()["entitlements"][0]["auto_renew"] is False

        # The per-extension entitlement carries the flag too.
        install = await upload_and_preview(client, db, admin, vendor)
        await ext_api.run_apply(db, install, admin)
        res = await client.get("/api/v1/admin/extensions", headers=auth_headers(admin))
        rows = {r["key"]: r for r in res.json()}
        assert rows["sample-ext"]["entitlement"]["auto_renew"] is False

    async def test_auto_renew_unknown_on_pre_field_license(self, client, db, vendor):
        admin = await make_admin(db)
        await client.put(
            "/api/v1/admin/extensions/license",
            json={"text": make_license_text(vendor)},  # no auto_renew key
            headers=auth_headers(admin),
        )
        res = await client.get("/api/v1/admin/extensions/license", headers=auth_headers(admin))
        assert res.json()["entitlements"][0].get("auto_renew") is None

    async def test_store_managed_reflects_renewal_credential(self, client, db, vendor):
        admin = await make_admin(db)
        # Manual license → not store-managed.
        await client.put(
            "/api/v1/admin/extensions/license",
            json={"text": make_license_text(vendor)},
            headers=auth_headers(admin),
        )
        res = await client.get("/api/v1/admin/extensions/license", headers=auth_headers(admin))
        assert res.json()["store_managed"] is False
        # Store license → store-managed.
        await client.put(
            "/api/v1/admin/extensions/license",
            json={"text": make_license_text(vendor, renewal_key="rk_0123456789abcdef")},
            headers=auth_headers(admin),
        )
        res = await client.get("/api/v1/admin/extensions/license", headers=auth_headers(admin))
        assert res.json()["store_managed"] is True

    async def test_renewal_credential_never_serialized(self, client, db, vendor):
        """The credential authenticates against the store — its VALUE must
        never reach the browser, only the store_managed boolean."""
        admin = await make_admin(db)
        secret = "rk_super_secret_credential_0001"
        put = await client.put(
            "/api/v1/admin/extensions/license",
            json={"text": make_license_text(vendor, renewal_key=secret)},
            headers=auth_headers(admin),
        )
        assert secret not in put.text
        for path in ("/api/v1/admin/extensions/license", "/api/v1/admin/extensions"):
            res = await client.get(path, headers=auth_headers(admin))
            assert secret not in res.text, path

    async def test_billing_portal_returns_store_url(self, client, db, vendor, monkeypatch):
        admin = await make_admin(db)
        await client.put(
            "/api/v1/admin/extensions/license",
            json={"text": make_license_text(vendor, renewal_key="rk_0123456789abcdef")},
            headers=auth_headers(admin),
        )
        mock_store(
            monkeypatch,
            catalog=catalog_payload(),
            portal={"url": "https://billing.stripe.test/p/session_1"},
        )
        res = await client.post(
            "/api/v1/admin/extensions/store/billing-portal", headers=auth_headers(admin)
        )
        assert res.status_code == 200, res.text
        assert res.json() == {"url": "https://billing.stripe.test/p/session_1"}

    async def test_billing_portal_404_without_store_license(self, client, db, vendor, monkeypatch):
        admin = await make_admin(db)
        mock_store(monkeypatch, catalog=catalog_payload())
        # No license at all.
        res = await client.post(
            "/api/v1/admin/extensions/store/billing-portal", headers=auth_headers(admin)
        )
        assert res.status_code == 404
        # Manual license (no renewal credential) — nothing to manage either.
        await client.put(
            "/api/v1/admin/extensions/license",
            json={"text": make_license_text(vendor)},
            headers=auth_headers(admin),
        )
        res = await client.post(
            "/api/v1/admin/extensions/store/billing-portal", headers=auth_headers(admin)
        )
        assert res.status_code == 404

    async def test_billing_portal_502_when_store_unreachable(self, client, db, vendor, monkeypatch):
        admin = await make_admin(db)
        await client.put(
            "/api/v1/admin/extensions/license",
            json={"text": make_license_text(vendor, renewal_key="rk_0123456789abcdef")},
            headers=auth_headers(admin),
        )
        mock_store(monkeypatch, catalog=None)  # connection error
        res = await client.post(
            "/api/v1/admin/extensions/store/billing-portal", headers=auth_headers(admin)
        )
        assert res.status_code == 502

    async def test_member_cannot_open_billing_portal(self, client, db, vendor):
        member = await make_member(db)
        res = await client.post(
            "/api/v1/admin/extensions/store/billing-portal", headers=auth_headers(member)
        )
        assert res.status_code == 403


# ---------------------------------------------------------------------------
# Instance ID + license binding
# ---------------------------------------------------------------------------


class TestInstanceBinding:
    """Licenses are bound to the instance ID (TEA-XXXX-XXXX-XXXX)."""

    @pytest.fixture(autouse=True)
    def _instance(self):
        from app.services.extensions.instance_id import generate_instance_id, set_instance_id

        iid = generate_instance_id()
        set_instance_id(iid)
        yield iid
        set_instance_id(None)

    async def test_instance_endpoint_returns_id(self, client, db, vendor, _instance):
        admin = await make_admin(db)
        res = await client.get("/api/v1/admin/extensions/instance", headers=auth_headers(admin))
        assert res.status_code == 200
        assert res.json() == {"instance_id": _instance}

    async def test_matching_license_is_accepted(self, client, db, vendor, _instance):
        admin = await make_admin(db)
        res = await client.put(
            "/api/v1/admin/extensions/license",
            json={"text": make_license_text(vendor, instance_id=_instance)},
            headers=auth_headers(admin),
        )
        assert res.status_code == 200
        got = await client.get("/api/v1/admin/extensions/license", headers=auth_headers(admin))
        assert got.json()["problem"] is None

    async def test_mismatched_license_is_refused(self, client, db, vendor, _instance):
        from app.services.extensions.instance_id import generate_instance_id

        admin = await make_admin(db)
        other = generate_instance_id()
        res = await client.put(
            "/api/v1/admin/extensions/license",
            json={"text": make_license_text(vendor, instance_id=other)},
            headers=auth_headers(admin),
        )
        assert res.status_code == 400
        assert other in res.json()["detail"] and _instance in res.json()["detail"]

    async def test_unbound_license_refused_outside_development(
        self, client, db, vendor, _instance, monkeypatch
    ):
        admin = await make_admin(db)
        # In production the dev-key override is ignored, so trust the test key
        # via the baked-in map — the point here is binding, not provenance.
        import base64 as b64

        from cryptography.hazmat.primitives import serialization

        public_b64 = b64.b64encode(
            vendor.public_key().public_bytes(
                encoding=serialization.Encoding.Raw, format=serialization.PublicFormat.Raw
            )
        ).decode()
        monkeypatch.setattr(
            "app.core.extension_signing.DEFAULT_VENDOR_PUBLIC_KEYS", {"vendor-1": public_b64}
        )
        monkeypatch.setattr(settings, "ENVIRONMENT", "production")
        res = await client.put(
            "/api/v1/admin/extensions/license",
            json={"text": make_license_text(vendor)},  # no instance_id
            headers=auth_headers(admin),
        )
        assert res.status_code == 400
        assert "instance" in res.json()["detail"].lower()

    async def test_stored_mismatch_soft_disables_with_problem(self, client, db, vendor, _instance):
        """A license applied before a re-install (new ID) stops being effective."""
        from app.services.extensions.instance_id import generate_instance_id, set_instance_id

        admin = await make_admin(db)
        await client.put(
            "/api/v1/admin/extensions/license",
            json={"text": make_license_text(vendor, instance_id=_instance)},
            headers=auth_headers(admin),
        )
        # Simulate the re-install: same DB row, different runtime instance ID.
        set_instance_id(generate_instance_id())
        await extension_registry.refresh_from_db(db)
        assert extension_registry.license is None
        assert extension_registry.license_problem is not None
        got = await client.get("/api/v1/admin/extensions/license", headers=auth_headers(admin))
        assert got.status_code == 200
        assert _instance in (got.json()["problem"] or "")


# ---------------------------------------------------------------------------
# Security & admin audit log
# ---------------------------------------------------------------------------


async def _audit_rows(db, prefix: str = "admin.extension."):
    """Discard what a request flushed but never committed, then read the log."""
    from app.models.audit_log import AuditLogEntry

    await db.rollback()
    result = await db.execute(
        select(AuditLogEntry)
        .where(AuditLogEntry.action.like(f"{prefix}%"))
        .order_by(AuditLogEntry.created_at)
    )
    return list(result.scalars().all())


RENEWAL_KEY = "rk_auditsecret0123456"
CLAIM_TOKEN = "tok_auditclaim0123456789"


def _never_leaks(rows, *secrets: str) -> None:
    for row in rows:
        dumped = json.dumps(row.details)
        for secret in secrets:
            assert secret not in dumped, f"{row.action} stored a secret: {dumped}"


class TestExtensionAudit:
    async def test_license_update_and_removal_never_store_the_license(self, client, db, vendor):
        admin = await make_admin(db)
        admin_id, headers = admin.id, auth_headers(admin)
        text = make_license_text(vendor, renewal_key=RENEWAL_KEY)
        signature = json.loads(text)["signature"]

        res = await client.put(
            "/api/v1/admin/extensions/license", json={"text": text}, headers=headers
        )
        assert res.status_code == 200, res.text
        res = await client.delete("/api/v1/admin/extensions/license", headers=headers)
        assert res.status_code == 204

        updated, removed = await _audit_rows(db, "admin.extension.license.")
        assert updated.action == "admin.extension.license.updated"
        assert updated.actor_user_id == admin_id and updated.category == "admin"
        assert (updated.target_type, updated.target_label) == ("license", "ACME Corp")
        assert updated.details == {
            "context": {
                "licensee": "ACME Corp",
                "customer_id": "cus_1",
                "key_id": "vendor-1",
                "entitlements": ["sample-ext"],
                "confirmed_downgrade": False,
            }
        }
        assert removed.action == "admin.extension.license.removed"
        assert removed.details == {
            "context": {
                "licensee": "ACME Corp",
                "customer_id": "cus_1",
                "key_id": "vendor-1",
                "entitlements": ["sample-ext"],
            }
        }
        _never_leaks([updated, removed], RENEWAL_KEY, signature, json.loads(text)["payload"])

    async def test_a_refused_license_records_nothing(self, client, db, vendor):
        admin = await make_admin(db)
        attacker, _ = make_keypair()
        res = await client.put(
            "/api/v1/admin/extensions/license",
            json={"text": make_license_text(attacker)},
            headers=auth_headers(admin),
        )
        assert res.status_code == 400
        assert await _audit_rows(db) == []

    async def test_install_lifecycle_enable_disable_uninstall(self, client, db, vendor):
        admin = await make_admin(db)
        headers = auth_headers(admin)
        await client.put(
            "/api/v1/admin/extensions/license",
            json={"text": make_license_text(vendor)},
            headers=headers,
        )
        install = await upload_and_preview(client, db, admin, vendor)
        install_id, file_size = str(install.id), install.file_size
        res = await client.post(
            f"/api/v1/admin/extensions/install/{install_id}/apply", headers=headers
        )
        assert res.status_code == 202, res.text
        await ext_api.run_apply(db, install, admin)
        for enabled in (False, True):
            res = await client.put(
                "/api/v1/admin/extensions/sample-ext/enabled",
                json={"enabled": enabled},
                headers=headers,
            )
            assert res.status_code == 200
        res = await client.delete("/api/v1/admin/extensions/sample-ext", headers=headers)
        assert res.status_code == 200

        rows = await _audit_rows(db, "admin.extension.")
        actions = [r.action for r in rows if not r.action.startswith("admin.extension.license")]
        assert actions == [
            "admin.extension.install.uploaded",
            "admin.extension.install.applied",
            "admin.extension.disabled",
            "admin.extension.enabled",
            "admin.extension.uninstalled",
        ]
        by_action = {r.action: r for r in rows}
        uploaded = by_action["admin.extension.install.uploaded"]
        assert (uploaded.target_type, uploaded.target_id, uploaded.target_label) == (
            "extension",
            None,
            "sample.teax",
        )
        # The target names the file, so the upload's id is kept as the reference.
        assert uploaded.details == {
            "context": {
                "file_name": "sample.teax",
                "file_size": file_size,
                "reference": install_id,
            }
        }
        assert file_size > 0
        applied = by_action["admin.extension.install.applied"]
        # A first install has no installed name yet: the key labels it.
        assert (applied.target_type, applied.target_id, applied.target_label) == (
            "extension",
            "sample-ext",
            "sample-ext",
        )
        assert applied.details == {"context": {"version": "1.0.0"}}
        for action in (
            "admin.extension.disabled",
            "admin.extension.enabled",
            "admin.extension.uninstalled",
        ):
            row = by_action[action]
            assert (row.target_id, row.target_label) == ("sample-ext", "Sample Extension")
            assert row.details == {"context": {"version": "1.0.0"}}

    async def test_discarding_an_upload_is_recorded(self, client, db, vendor):
        admin = await make_admin(db)
        install = await upload_and_preview(client, db, admin, vendor)
        install_id = str(install.id)
        res = await client.delete(
            f"/api/v1/admin/extensions/install/{install_id}", headers=auth_headers(admin)
        )
        assert res.status_code == 204
        [row] = await _audit_rows(db, "admin.extension.install.discarded")
        assert row.details == {"context": {"version": "1.0.0", "status": "previewed"}}
        assert (row.target_id, row.target_label) == ("sample-ext", "sample-ext")

    async def test_an_upgrade_is_labelled_with_the_installed_name(self, client, db, vendor):
        admin = await make_admin(db)
        headers = auth_headers(admin)
        await client.put(
            "/api/v1/admin/extensions/license",
            json={"text": make_license_text(vendor)},
            headers=headers,
        )
        first = await upload_and_preview(client, db, admin, vendor)
        first_id = str(first.id)
        res = await client.post(
            f"/api/v1/admin/extensions/install/{first_id}/apply", headers=headers
        )
        assert res.status_code == 202, res.text
        await ext_api.run_apply(db, first, admin)
        second = await upload_and_preview(client, db, admin, vendor, version="1.1.0")
        second_id = str(second.id)
        res = await client.post(
            f"/api/v1/admin/extensions/install/{second_id}/apply", headers=headers
        )
        assert res.status_code == 202, res.text

        applied = await _audit_rows(db, "admin.extension.install.applied")
        assert [(r.target_label, r.details) for r in applied] == [
            ("sample-ext", {"context": {"version": "1.0.0"}}),
            ("Sample Extension", {"context": {"version": "1.1.0"}}),
        ]

    async def test_store_claim_records_only_an_applied_license(
        self, client, db, vendor, monkeypatch
    ):
        admin = await make_admin(db)
        headers = auth_headers(admin)
        # A pending claim commits nothing, and reading the log rolls back:
        # make the admin durable first.
        await db.commit()
        # One mock for both requests: ``mock_store`` wraps whatever
        # ``httpx.AsyncClient`` currently is, so patching twice would nest the
        # factories and pass ``transport`` twice. The handler reads ``claim``
        # by closure, so mutating the dict flips the store's answer.
        claim: dict = {"status": "pending"}
        mock_store(monkeypatch, catalog=catalog_payload(), claim=claim)
        res = await client.post(
            "/api/v1/admin/extensions/store/claim", json={"token": CLAIM_TOKEN}, headers=headers
        )
        assert res.json()["status"] == "pending"
        assert await _audit_rows(db, "admin.extension.store.") == []

        text = make_license_text(vendor, renewal_key=RENEWAL_KEY)
        claim.clear()
        claim.update({"status": "applied", "license": text})
        res = await client.post(
            "/api/v1/admin/extensions/store/claim", json={"token": CLAIM_TOKEN}, headers=headers
        )
        assert res.json()["status"] == "applied"
        [row] = await _audit_rows(db, "admin.extension.store.")
        assert row.action == "admin.extension.store.claimed"
        assert row.details == {
            "context": {
                "licensee": "ACME Corp",
                "customer_id": "cus_1",
                "key_id": "vendor-1",
                "entitlements": ["sample-ext"],
            }
        }
        _never_leaks([row], CLAIM_TOKEN, RENEWAL_KEY, json.loads(text)["signature"])

    async def test_store_refresh_and_install(self, client, db, vendor, monkeypatch):
        admin = await make_admin(db)
        headers = auth_headers(admin)
        await client.put(
            "/api/v1/admin/extensions/license",
            json={"text": make_license_text(vendor, renewal_key=RENEWAL_KEY)},
            headers=headers,
        )
        raw = build_teax(vendor, files={"content/pack.json": json.dumps(CONTENT_PACK).encode()})
        mock_store(
            monkeypatch,
            catalog=catalog_payload(),
            bundles={"/bundles/sample-ext-1.0.0.teax": raw},
        )
        res = await client.post("/api/v1/admin/extensions/store/refresh-license", headers=headers)
        assert res.json() == {"refreshed": False}
        res = await client.post(
            "/api/v1/admin/extensions/store/install", json={"key": "sample-ext"}, headers=headers
        )
        assert res.status_code == 202, res.text

        refreshed, installed = await _audit_rows(db, "admin.extension.store.")
        assert refreshed.action == "admin.extension.store.refreshed"
        assert refreshed.details == {"context": {"refreshed": False}}
        assert installed.action == "admin.extension.store.installed"
        assert (installed.target_id, installed.target_label) == ("sample-ext", "Sample Extension")
        # The upload's id ties this row to the apply / discard rows, which
        # target the extension key.
        assert installed.details == {
            "context": {"version": "1.0.0", "file_size": len(raw), "reference": res.json()["id"]}
        }
        _never_leaks([refreshed, installed], RENEWAL_KEY)


class TestLicenseTextAtRest:
    """``extension_licenses.raw_text`` is encrypted at rest (migration 162).

    The signature covers the envelope's exact bytes, so the whole text is
    encrypted rather than a column of it.
    """

    RENEWAL_KEY = "rk_0123456789abcdef"

    async def _stored_rows(self, db) -> list[ExtensionLicense]:
        return list(
            (await db.execute(select(ExtensionLicense).order_by(ExtensionLicense.created_at)))
            .scalars()
            .all()
        )

    async def _active_and_superseded(self, db) -> tuple[ExtensionLicense, ExtensionLicense]:
        """The one active and the one superseded row, told apart by ``is_active``.

        Never by position: ``created_at`` is ``now()``, which is constant within
        the test's single outer transaction, so the two rows tie.
        """
        rows = await self._stored_rows(db)
        assert len(rows) == 2
        (active,) = [r for r in rows if r.is_active]
        (superseded,) = [r for r in rows if not r.is_active]
        return active, superseded

    async def test_pasted_license_is_stored_encrypted(self, client, db, vendor):
        admin = await make_admin(db)
        text = make_license_text(vendor, renewal_key=self.RENEWAL_KEY)
        res = await client.put(
            "/api/v1/admin/extensions/license",
            json={"text": text},
            headers=auth_headers(admin),
        )
        assert res.status_code == 200, res.text
        assert res.json()["store_managed"] is True

        (row,) = await self._stored_rows(db)
        assert is_encrypted(row.raw_text)
        assert self.RENEWAL_KEY not in row.raw_text
        assert json.loads(text)["payload"] not in row.raw_text
        assert decrypt_value(row.raw_text) == text  # byte-exact

        res = await client.get("/api/v1/admin/extensions/license", headers=auth_headers(admin))
        assert res.status_code == 200
        assert res.json()["problem"] is None
        assert res.json()["store_managed"] is True
        assert self.RENEWAL_KEY not in res.text
        assert extension_registry.entitlement("sample-ext").usable

    async def test_superseded_rows_stay_encrypted(self, client, db, vendor):
        admin = await make_admin(db)
        first, second = (
            make_license_text(vendor, extension_key=key, renewal_key=self.RENEWAL_KEY)
            for key in ("sample-ext", "other-ext")
        )
        for text in (first, second):
            res = await client.put(
                "/api/v1/admin/extensions/license",
                json={"text": text, "confirm": True},
                headers=auth_headers(admin),
            )
            assert res.status_code == 200, res.text
        active, superseded = await self._active_and_superseded(db)
        assert decrypt_value(active.raw_text) == second
        assert decrypt_value(superseded.raw_text) == first
        assert all(is_encrypted(r.raw_text) for r in (active, superseded))
        assert all(self.RENEWAL_KEY not in r.raw_text for r in (active, superseded))

    async def test_legacy_plaintext_row_still_verifies(self, client, db, vendor):
        admin = await make_admin(db)
        text = make_license_text(vendor, renewal_key=self.RENEWAL_KEY)
        db.add(
            ExtensionLicense(
                raw_text=text,
                licensee="ACME Corp",
                customer_id="cus_1",
                grace_days=30,
                entitlements=[{"extension_key": "sample-ext", "expires_at": EXPIRES}],
                is_active=True,
            )
        )
        await db.flush()
        await extension_registry.refresh_from_db(db)

        assert extension_registry.license_problem is None
        assert extension_registry.entitlement("sample-ext").usable
        res = await client.get("/api/v1/admin/extensions/license", headers=auth_headers(admin))
        assert res.status_code == 200
        assert res.json()["problem"] is None
        assert res.json()["store_managed"] is True

    async def test_rotated_secret_key_soft_disables_and_repaste_recovers(
        self, client, db, vendor, monkeypatch
    ):
        admin = await make_admin(db)
        text = make_license_text(vendor, renewal_key=self.RENEWAL_KEY)
        res = await client.put(
            "/api/v1/admin/extensions/license",
            json={"text": text},
            headers=auth_headers(admin),
        )
        assert res.status_code == 200, res.text
        (row,) = await self._stored_rows(db)
        sealed = row.raw_text

        monkeypatch.setattr(settings, "SECRET_KEY", settings.SECRET_KEY + "-rotated")
        await extension_registry.refresh_from_db(db)

        assert extension_registry.license is None
        assert extension_registry.license_problem == LICENSE_UNDECRYPTABLE_MESSAGE
        assert extension_registry.entitlement("sample-ext").state == "unlicensed"
        res = await client.get("/api/v1/admin/extensions/license", headers=auth_headers(admin))
        assert res.status_code == 200
        assert res.json()["problem"] == LICENSE_UNDECRYPTABLE_MESSAGE
        assert res.json()["licensee"] == "ACME Corp"

        # No renewal is attempted with a credential the instance cannot read.
        extended = make_license_text(vendor, renewal_key=self.RENEWAL_KEY)
        mock_store(monkeypatch, catalog=catalog_payload(), renew={"license": extended})
        res = await client.post(
            "/api/v1/admin/extensions/store/refresh-license", headers=auth_headers(admin)
        )
        assert res.status_code == 200
        assert res.json() == {"refreshed": False}

        # Nothing was deleted or rewritten.
        (still,) = await self._stored_rows(db)
        assert still.raw_text == sealed and still.is_active

        # Re-pasting the file restores it under the new key.
        res = await client.put(
            "/api/v1/admin/extensions/license",
            json={"text": text},
            headers=auth_headers(admin),
        )
        assert res.status_code == 200, res.text
        assert extension_registry.license_problem is None
        assert extension_registry.entitlement("sample-ext").usable
        active, superseded = await self._active_and_superseded(db)
        assert decrypt_value(active.raw_text) == text
        assert superseded.raw_text == sealed  # kept as it was, not rewritten

    async def test_member_cannot_read_the_license(self, client, db, vendor):
        member = await make_member(db)
        res = await client.get("/api/v1/admin/extensions/license", headers=auth_headers(member))
        assert res.status_code == 403


class TestSelfBuiltExtensions:
    """``local-*`` bundles signed with a key from EXTENSION_LOCAL_PUBLIC_KEYS."""

    @pytest.fixture
    def local(self, monkeypatch, vendor):
        private, public_b64 = make_keypair()
        trust_local_key(monkeypatch, public_b64)
        return private

    async def test_local_bundle_installs_without_a_license(self, client, db, vendor, local):
        admin = await make_admin(db)
        install = await upload_and_preview(client, db, admin, local, key="local-pack")
        assert install.status == "previewed", install.error_message
        assert install.extension_key == "local-pack"

        res = await client.post(
            f"/api/v1/admin/extensions/install/{install.id}/apply",
            headers=auth_headers(admin),
        )
        assert res.status_code == 202, res.text
        await ext_api.run_apply(db, install, admin)
        assert install.status == "installed"

        res = await client.get("/api/v1/admin/extensions", headers=auth_headers(admin))
        (row,) = res.json()
        assert row["key"] == "local-pack"
        assert row["origin"] == "local"
        assert row["entitlement"]["state"] == "free"

    async def test_vendor_bundle_reports_vendor_origin(self, client, db, vendor, local):
        admin = await make_admin(db)
        install = await upload_and_preview(client, db, admin, vendor, free=True)
        await client.post(
            f"/api/v1/admin/extensions/install/{install.id}/apply",
            headers=auth_headers(admin),
        )
        await ext_api.run_apply(db, install, admin)
        res = await client.get("/api/v1/admin/extensions", headers=auth_headers(admin))
        (row,) = res.json()
        assert row["key"] == "sample-ext"
        assert row["origin"] == "vendor"

    async def test_local_key_cannot_sign_a_store_extension(self, client, db, vendor, local):
        admin = await make_admin(db)
        install = await upload_and_preview(client, db, admin, local)  # key sample-ext
        assert install.status == "failed"
        assert "must start with 'local-'" in install.error_message

    async def test_vendor_key_cannot_sign_a_local_extension(self, client, db, vendor, local):
        admin = await make_admin(db)
        install = await upload_and_preview(client, db, admin, vendor, key="local-pack")
        assert install.status == "failed"
        assert "reserved for self-built" in install.error_message

    async def test_unregistered_key_fails_preview_naming_the_setting(
        self, client, db, vendor, monkeypatch
    ):
        admin = await make_admin(db)
        stranger, _ = make_keypair()
        trust_local_key(monkeypatch)
        install = await upload_and_preview(client, db, admin, stranger, key="local-pack")
        assert install.status == "failed"
        assert "EXTENSION_LOCAL_PUBLIC_KEYS" in install.error_message

    async def test_member_cannot_upload_a_local_bundle(self, client, db, vendor, local):
        member = await make_member(db)
        raw = build_teax(
            local,
            files={"content/pack.json": json.dumps(CONTENT_PACK).encode()},
            key="local-pack",
        )
        res = await client.post(
            "/api/v1/admin/extensions/install",
            files={"file": ("local.teax", raw, "application/zip")},
            headers=auth_headers(member),
        )
        assert res.status_code == 403

    async def test_catalog_drops_local_rows(self, client, db, vendor, monkeypatch):
        admin = await make_admin(db)
        catalog = catalog_payload()
        catalog["extensions"].append({"key": "local-sneaky", "name": "Sneaky", "version": "1"})
        mock_store(monkeypatch, catalog=catalog)
        res = await client.get(
            "/api/v1/admin/extensions/store/catalog", headers=auth_headers(admin)
        )
        assert [i["key"] for i in res.json()["items"]] == ["sample-ext"]

    async def test_store_install_refuses_a_local_key(self, client, db, vendor, monkeypatch):
        admin = await make_admin(db)
        mock_store(monkeypatch, catalog=catalog_payload(key="local-sneaky"))
        res = await client.post(
            "/api/v1/admin/extensions/store/install",
            json={"key": "local-sneaky"},
            headers=auth_headers(admin),
        )
        assert res.status_code == 400
        assert "self-built" in res.json()["detail"]
        installs = (await db.execute(select(ExtensionInstall))).scalars().all()
        assert installs == []

    async def test_store_install_refuses_a_bundle_for_another_key(
        self, client, db, vendor, monkeypatch
    ):
        admin = await make_admin(db)
        raw = build_teax(
            vendor,
            files={"content/pack.json": json.dumps(CONTENT_PACK).encode()},
            key="other-ext",
        )
        mock_store(
            monkeypatch,
            catalog=catalog_payload(),
            bundles={"/bundles/sample-ext-1.0.0.teax": raw},
        )
        res = await client.post(
            "/api/v1/admin/extensions/store/install",
            json={"key": "sample-ext"},
            headers=auth_headers(admin),
        )
        assert res.status_code == 400
        assert "'other-ext'" in res.json()["detail"]
        installs = (await db.execute(select(ExtensionInstall))).scalars().all()
        assert installs == []

    async def test_member_cannot_install_a_local_key_from_store(
        self, client, db, vendor, monkeypatch
    ):
        member = await make_member(db)
        mock_store(monkeypatch, catalog=catalog_payload())
        res = await client.post(
            "/api/v1/admin/extensions/store/install",
            json={"key": "local-sneaky"},
            headers=auth_headers(member),
        )
        assert res.status_code == 403
