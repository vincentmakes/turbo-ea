"""Extension Store admin API + lightweight status endpoint.

``GET    /admin/extensions``                — installed extensions + entitlement states
``GET    /admin/extensions/instance``       — this instance's licensing identity (TEA-…)
``GET    /admin/extensions/license``        — active license summary
``PUT    /admin/extensions/license``        — upload/paste a signed license (supersedes)
``DELETE /admin/extensions/license``        — remove the license (soft-disable, no data loss)
``GET    /admin/extensions/install``        — recent bundle uploads
``POST   /admin/extensions/install``        — upload a ``.teax``, background verify+preview
``GET    /admin/extensions/install/{id}``   — poll upload status + dry-run diff
``POST   /admin/extensions/install/{id}/apply`` — background install + content apply
``DELETE /admin/extensions/install/{id}``   — discard an upload
``GET    /admin/extensions/store/catalog``  — proxy the vendor's public catalog.json
``POST   /admin/extensions/store/install``  — download a catalogue bundle → upload pipeline
``GET    /admin/extensions/community/catalog`` — the community catalogue, annotated
``POST   /admin/extensions/community/install`` — download a community bundle → upload pipeline
``GET    /admin/extensions/community/publishers`` — trusted community publishers
``POST   /admin/extensions/community/publishers`` — trust a catalogue entry's publisher
``DELETE /admin/extensions/community/publishers/{publisher}`` — remove an in-app trust
``PUT    /admin/extensions/{key}/enabled``  — enable/disable (soft, immediate)
``DELETE /admin/extensions/{key}``          — uninstall (files removed, data retained)
``GET    /extensions/status``               — non-admin: key/version/entitlement per extension

Admin routes are gated by ``admin.manage_extensions``, trusting a publisher by
``admin.trust_extension_publishers``. Bundles must be
signed by the vendor key, or — for a self-built ``local-*`` extension — by
an operator key listed in ``EXTENSION_LOCAL_PUBLIC_KEYS`` or the key of a
community publisher trusted here (verified in the
background job and re-verified at every boot by the loader); applying
additionally requires a usable license entitlement for the extension key,
which a free or ``local-*`` extension has without a licence. Everything works from files —
no network — so air-gapped installs are first-class. The Store tab is a
read-only convenience over public static vendor hosting (see the Store
section below); its catalogue URL is a code constant, not configuration,
and an unreachable store degrades to a friendly offline hint.
"""

from __future__ import annotations

import asyncio
import io
import json
import logging
import re
import uuid
import zipfile
import zlib
from collections.abc import Awaitable, Callable, Collection, Iterator
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path, PurePosixPath
from typing import Any, Literal
from urllib.parse import urljoin, urlsplit

import httpx
from fastapi import (
    APIRouter,
    BackgroundTasks,
    Depends,
    File,
    HTTPException,
    Request,
    Response,
    UploadFile,
)
from fastapi import Path as PathParam
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user
from app.config import settings
from app.core.extension_signing import trusted_publishers
from app.core.rate_limit import limiter
from app.database import async_session, get_db
from app.models.extension import Extension, ExtensionInstall, ExtensionLicense
from app.models.user import User
from app.services import audit_log
from app.services.extensions import agent_tools as ext_agent_tools
from app.services.extensions import community_catalog, publisher_trust
from app.services.extensions import installer as ext_installer
from app.services.extensions.bundle import (
    COMMUNITY_KEY_PREFIX,
    LOCAL_KEY_PREFIX,
    LOGO_EXTENSIONS,
    MANIFEST_NAME,
    MAX_BUNDLE_BYTES,
    MAX_HASHED_FILE_BYTES,
    BundleError,
    VerifiedBundle,
    extension_logo_path,
    is_community_key,
    is_local_key,
    key_origin,
    read_bundle,
)
from app.services.extensions.changelog_source import (
    bundle_changelog_from_zip,
    notes_between,
    resolve_extension_notes,
)
from app.services.extensions.content_pack import (
    ContentPackError,
    apply_content,
    load_content_from_zip,
    preview_content,
    set_content_visibility,
)
from app.services.extensions.field_contributions import (
    apply_field_contributions,
    apply_subtype_contributions,
    contributions_live,
    remove_field_contributions,
    remove_subtype_contributions,
)
from app.services.extensions.installer import install_bundle, uninstall
from app.services.extensions.instance_id import get_instance_id, license_binding_problem
from app.services.extensions.license import LicenseError, entitlement_state, parse_and_verify
from app.services.extensions.license_refresh import persist_license, refresh_license_if_due
from app.services.extensions.registry import extension_registry
from app.services.extensions.store_catalog import (
    STORE_CATALOG_TIMEOUT,
    classify_store_error,
    fetch_store_catalog,
    parsed_version,
    store_client,
    store_update_available,
)
from app.services.extensions.update_announce import (
    NOTIFICATION_TYPE as EXTENSION_UPDATED_TYPE,
)
from app.services.extensions.update_announce import build_update_digest
from app.services.notification_service import deliver_notification_batch
from app.services.permission_service import PermissionService
from app.services.release_notes import valid_version

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/admin/extensions", tags=["Extensions"])
status_router = APIRouter(prefix="/extensions", tags=["Extensions"])

_UPLOAD_DIR = Path("data/extension_installs")


# ---------------------------------------------------------------------------
# Response models
# ---------------------------------------------------------------------------


class EntitlementOut(BaseModel):
    state: str  # active | grace | expired | unlicensed | free
    expires_at: datetime | None = None
    grace_until: datetime | None = None
    # Whether the backing store subscription renews at period end; None on
    # manual/offline licenses and licenses issued before the flag existed.
    auto_renew: bool | None = None
    # Store-issued trial entitlement (no grace window; labelled in the UI).
    trial: bool | None = None


class RevokedOut(BaseModel):
    reason: str


class ExtensionOut(BaseModel):
    key: str
    name: str
    version: str
    status: str
    enabled: bool
    capabilities: list[str] = []
    last_error: str | None = None
    # Same-origin URL of the bundle's own logo artwork, when it ships one.
    # This response, not /extensions/ui-manifest, is the carrier: the
    # ui-manifest covers only enabled + entitled *UI* plugins, and a content
    # pack or a lapsed extension still has a logo worth rendering.
    logo_url: str | None = None
    # Who signed it: the vendor, an operator key from
    # EXTENSION_LOCAL_PUBLIC_KEYS ("local" — a self-built extension), a trusted
    # publisher's key ("publisher"), or the community key ("community").
    # Read off the key (and the configured publisher names), which install and
    # every boot hold to the signer.
    origin: Literal["vendor", "local", "publisher", "community"] = "vendor"
    # The publisher of a "publisher" or "community" extension.
    publisher: str | None = None
    # Whether that publisher's key counts now; None unless origin is
    # "publisher". False means the extension, still running after its
    # publisher's trust was removed, will not load at the next start.
    publisher_trusted: bool | None = None
    # Set when the community catalogue revoked this extension (read from its
    # cached index — the list never touches the network). Nothing is disabled
    # automatically; the administrator decides.
    revoked: RevokedOut | None = None
    entitlement: EntitlementOut
    created_at: datetime | None = None
    updated_at: datetime | None = None


class LicenseOut(BaseModel):
    licensee: str
    customer_id: str = ""
    key_id: str = ""
    issued_at: datetime | None = None
    grace_days: int
    entitlements: list[dict]
    uploaded_at: datetime | None = None
    # Why the stored license is not in effect (bound to another instance,
    # failed verification) — None when everything is fine.
    problem: str | None = None
    # True when the license carries a store renewal credential — i.e. the
    # subscription can be managed via the store billing portal. Computed from
    # the credential's PRESENCE only; the credential itself never leaves the
    # backend.
    store_managed: bool = False


class InstanceOut(BaseModel):
    instance_id: str


class LicenseIn(BaseModel):
    text: str
    # Acknowledge an entitlement downgrade. Core keeps ONE active license per
    # instance, so applying a license REPLACES the previous one. When the new
    # license omits entitlement keys the current license still covers (active
    # or in grace), the apply is refused with 409 until the admin confirms —
    # otherwise pasting a narrower (e.g. single-extension) license silently
    # lapses everything it does not carry.
    confirm: bool = False


class ExtensionInstallOut(BaseModel):
    id: str
    filename: str
    status: str
    extension_key: str | None = None
    extension_version: str | None = None
    diff: dict | None = None
    result: dict | None = None
    error_message: str | None = None
    created_at: datetime | None = None
    previewed_at: datetime | None = None
    applied_at: datetime | None = None


class EnabledIn(BaseModel):
    enabled: bool


class ExtensionStatusOut(BaseModel):
    key: str
    version: str
    entitlement_state: str
    grants: list[str] = []


def _extension_out(
    row: Extension, revoked: community_catalog.Index | None, trusted: Collection[str]
) -> ExtensionOut:
    """``trusted``: the names of ``trusted_publishers()``, read once per request."""
    ent = extension_registry.entitlement(row.key)
    origin, publisher = key_origin(row.key)
    reason = community_catalog.revocation_for(revoked, row.key, row.version)
    # Re-run the validator rather than trusting the stored manifest: it is one
    # pure call, and it means a hand-edited row can never widen what the asset
    # route will serve.
    logo_rel = extension_logo_path(row.manifest or {})
    return ExtensionOut(
        key=row.key,
        name=row.name,
        version=row.version,
        status=row.status,
        enabled=row.enabled,
        capabilities=list(row.capabilities or []),
        last_error=row.last_error,
        logo_url=(f"/api/v1/ext-assets/{row.key}/{row.version}/{logo_rel}" if logo_rel else None),
        origin=origin,
        publisher=publisher,
        publisher_trusted=publisher in trusted if origin == "publisher" else None,
        revoked=RevokedOut(reason=reason) if reason is not None else None,
        entitlement=EntitlementOut(
            state=ent.state,
            expires_at=ent.expires_at,
            grace_until=ent.grace_until,
            auto_renew=ent.auto_renew,
            trial=ent.trial,
        ),
        created_at=row.created_at,
        updated_at=row.updated_at,
    )


def _install_out(row: ExtensionInstall) -> ExtensionInstallOut:
    return ExtensionInstallOut(
        id=str(row.id),
        filename=row.filename,
        status=row.status,
        extension_key=row.extension_key,
        extension_version=row.extension_version,
        diff=row.diff or None,
        result=row.result or None,
        error_message=row.error_message,
        created_at=row.created_at,
        previewed_at=row.previewed_at,
        applied_at=row.applied_at,
    )


# ---------------------------------------------------------------------------
# Installed extensions + license
# ---------------------------------------------------------------------------


@router.get("", response_model=list[ExtensionOut])
async def list_extensions(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> list[ExtensionOut]:
    await PermissionService.require_permission(db, user, "admin.manage_extensions")
    await extension_registry.refresh_from_db(db)
    rows = (
        (
            await db.execute(
                select(Extension).where(Extension.status != "removed").order_by(Extension.key)
            )
        )
        .scalars()
        .all()
    )
    revoked = await community_catalog.revocations(db, settings.EXTENSION_COMMUNITY_URL)
    trusted = trusted_publishers()
    return [_extension_out(row, revoked, trusted) for row in rows]


@router.get("/instance", response_model=InstanceOut)
async def get_instance(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> InstanceOut:
    """This instance's licensing identity (TEA-XXXX-XXXX-XXXX).

    Quoted at purchase time (automatically by the in-app Buy button, or
    pasted into the storefront's checkout field) so the store aggregates
    every entitlement bought for this instance into one composite license.
    Identity only — never a credential.
    """
    await PermissionService.require_permission(db, user, "admin.manage_extensions")
    return InstanceOut(instance_id=get_instance_id() or "")


@router.get("/license", response_model=LicenseOut)
async def get_license(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> LicenseOut:
    await PermissionService.require_permission(db, user, "admin.manage_extensions")
    row = (
        await db.execute(
            select(ExtensionLicense)
            .where(ExtensionLicense.is_active == True)  # noqa: E712
            .order_by(ExtensionLicense.created_at.desc())
            .limit(1)
        )
    ).scalar_one_or_none()
    if row is None:
        raise HTTPException(status_code=404, detail="No license installed")
    return LicenseOut(
        licensee=row.licensee,
        customer_id=row.customer_id or "",
        key_id=row.key_id or "",
        issued_at=row.issued_at,
        grace_days=row.grace_days,
        entitlements=list(row.entitlements or []),
        uploaded_at=row.created_at,
        problem=extension_registry.license_problem,
        store_managed=_license_store_managed(),
    )


def _license_audit_context(lic: LicenseOut) -> dict:
    """What an audit row says about a license (its ``context``): who it is for
    and what it covers, the entitlements as extension keys.

    Never the license text, a claim token or the renewal credential — the text
    is a bearer document (whoever holds it can install it) and the renewal key
    authenticates this instance to the store.
    """
    return {
        "licensee": lic.licensee,
        "customer_id": lic.customer_id,
        "key_id": lic.key_id,
        "entitlements": sorted(
            str(ent.get("extension_key")) for ent in lic.entitlements if ent.get("extension_key")
        ),
    }


def _license_store_managed() -> bool:
    """Whether the active license carries a store renewal credential.

    Read from the registry's parsed document — the credential lives only
    inside the signed ``raw_text`` (encrypted at rest), is never denormalised
    to a column, and is never serialized to the browser; only this boolean is.
    """
    doc = extension_registry.license
    return bool(doc and doc.renewal_key)


async def _apply_license_text(
    db: AsyncSession, text: str, user_id: uuid.UUID, *, confirm: bool = False
) -> LicenseOut:
    """Verify a license and make it the active one (supersede + registry refresh).

    A license may be pasted directly or read from an uploaded file; either
    way it goes through the same signature verification here. The persist
    step is shared with the automatic store renewal (license_refresh.py).

    Because one active license per instance means REPLACE, a license that
    drops entitlement keys the current license still covers (active or in
    grace) is refused with 409 until ``confirm`` is set — the trap is a
    manually issued single-extension license lapsing everything else. The
    auto-renew path never comes through here and is already shrink-proof
    (``_should_apply`` in license_refresh.py).
    """
    try:
        doc = parse_and_verify(text)
    except LicenseError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    # Instance binding — a license issued for another instance is refused
    # outright (the vendor re-keys it; see docs). Applies equally to pasted
    # files, store claims, and auto-renew fetches.
    binding = license_binding_problem(doc.instance_id)
    if binding:
        raise HTTPException(status_code=400, detail=binding)

    # Downgrade gate. ``extension_registry.license`` is None when no license
    # is installed or the stored one is not in effect (binding/verify
    # problem) — nothing usable can be dropped in those cases. Long-expired
    # entitlements are noise, so only active/grace keys count.
    current = extension_registry.license
    if current is not None and not confirm:
        usable = {
            ent.extension_key
            for ent in current.entitlements
            if entitlement_state(ent, current.grace_days) in ("active", "grace")
        }
        dropped = sorted(usable - {ent.extension_key for ent in doc.entitlements})
        if dropped:
            raise HTTPException(
                status_code=409,
                detail={
                    "code": "entitlement_downgrade",
                    "message": (
                        "This license does not include entitlements the current "
                        f"license still covers: {', '.join(dropped)}. Applying it "
                        "will disable those extensions (no data is deleted)."
                    ),
                    "dropped": dropped,
                },
            )

    row = await persist_license(db, doc, created_by=user_id)
    logger.info("Extension license updated: licensee=%s", doc.licensee)
    return LicenseOut(
        licensee=row.licensee,
        customer_id=row.customer_id or "",
        key_id=row.key_id or "",
        issued_at=row.issued_at,
        grace_days=row.grace_days,
        entitlements=list(row.entitlements or []),
        uploaded_at=row.created_at,
        store_managed=bool(doc.renewal_key),
    )


@router.put("/license", response_model=LicenseOut)
async def put_license(
    payload: LicenseIn,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> LicenseOut:
    await PermissionService.require_permission(db, user, "admin.manage_extensions")
    lic = await _apply_license_text(db, payload.text, user.id, confirm=payload.confirm)
    await audit_log.record(
        db,
        action="admin.extension.license.updated",
        category="admin",
        actor=user,
        target=("license", lic.customer_id or None, lic.licensee),
        context={**_license_audit_context(lic), "confirmed_downgrade": payload.confirm},
    )
    await db.commit()
    return lic


@router.delete("/license", status_code=204)
async def delete_license(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> None:
    """Remove the installed license (deactivate it, keep the audit rows).

    Extensions soft-disable exactly as on expiry — pages disappear, APIs
    refuse, jobs pause — but **no data is deleted**, so applying a license
    again restores everything. Idempotent-ish: 404 when there is nothing to
    remove so the UI can tell the admin.
    """
    await PermissionService.require_permission(db, user, "admin.manage_extensions")
    actives = (
        (
            await db.execute(
                select(ExtensionLicense).where(ExtensionLicense.is_active == True)  # noqa: E712
            )
        )
        .scalars()
        .all()
    )
    if not actives:
        raise HTTPException(status_code=404, detail="No license installed")
    for row in actives:
        row.is_active = False
    await audit_log.record(
        db,
        action="admin.extension.license.removed",
        category="admin",
        actor=user,
        target=("license", actives[0].customer_id, actives[0].licensee),
        context={
            "licensee": ", ".join(sorted({row.licensee for row in actives})),
            "customer_id": actives[0].customer_id,
            "key_id": actives[0].key_id,
            "entitlements": sorted(
                {
                    str(ent.get("extension_key"))
                    for row in actives
                    for ent in (row.entitlements or [])
                    if isinstance(ent, dict) and ent.get("extension_key")
                }
            ),
        },
    )
    await db.commit()
    await extension_registry.refresh_from_db(db)
    logger.info("Extension license removed by user %s", user.id)


# ---------------------------------------------------------------------------
# Bundle upload → verify/preview → apply
# ---------------------------------------------------------------------------


@router.get("/install", response_model=list[ExtensionInstallOut])
async def list_installs(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> list[ExtensionInstallOut]:
    await PermissionService.require_permission(db, user, "admin.manage_extensions")
    rows = (
        (
            await db.execute(
                select(ExtensionInstall).order_by(ExtensionInstall.created_at.desc()).limit(20)
            )
        )
        .scalars()
        .all()
    )
    return [_install_out(row) for row in rows]


async def _persist_upload(
    db: AsyncSession, filename: str, raw: bytes, user_id: uuid.UUID
) -> ExtensionInstall:
    """Land bundle bytes on disk + create the install row (status=verifying)."""
    install_id = uuid.uuid4()
    storage_path = _UPLOAD_DIR / f"{install_id}.bin"
    try:
        _UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
        storage_path.write_bytes(raw)
    except OSError as exc:
        # Most commonly a root-owned backend_data volume created by an image
        # that predates the /app/data mkdir — surface it instead of a bare 500.
        logger.error("Cannot write bundle to %s: %s", _UPLOAD_DIR, exc)
        raise HTTPException(
            status_code=500,
            detail=(
                f"Cannot write to {_UPLOAD_DIR} — the data volume is not "
                "writable by the backend user. Fix the volume ownership "
                "(chown to the app user, UID 1000) and retry."
            ),
        ) from exc

    install = ExtensionInstall(
        id=install_id,
        filename=filename,
        file_size=len(raw),
        storage_path=str(storage_path),
        status="verifying",
        created_by=user_id,
    )
    db.add(install)
    await db.commit()
    await db.refresh(install)
    return install


async def _install_audit_label(db: AsyncSession, install: ExtensionInstall) -> str:
    """How an audit row names the extension an upload carries: the installed
    extension's name when this is an upgrade, else its key, else the file."""
    if install.extension_key:
        name = (
            await db.execute(select(Extension.name).where(Extension.key == install.extension_key))
        ).scalar_one_or_none()
        return name or install.extension_key
    return install.filename


@router.post("/install", response_model=ExtensionInstallOut, status_code=202)
@limiter.limit("10/minute")
async def upload_bundle(
    request: Request,
    background_tasks: BackgroundTasks,
    file: UploadFile = File(...),
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ExtensionInstallOut:
    await PermissionService.require_permission(db, user, "admin.manage_extensions")

    # Bounded read so a huge upload can't exhaust memory before the signature
    # gate even runs. Read one byte past the cap to detect overflow; the edge
    # nginx body limit is a second line of defence, not the only one.
    raw = await file.read(_STORE_BUNDLE_MAX_BYTES + 1)
    if not raw:
        raise HTTPException(status_code=400, detail="Empty bundle file")
    if len(raw) > _STORE_BUNDLE_MAX_BYTES:
        raise HTTPException(status_code=413, detail="Bundle file is too large")

    install = await _persist_upload(db, file.filename or "extension.teax", raw, user.id)
    await audit_log.record(
        db,
        action="admin.extension.install.uploaded",
        category="admin",
        actor=user,
        target=("extension", None, install.filename),
        # The target names the file, not the upload, so the upload's id rides
        # along as the reference that ties this row to the apply / discard.
        context={
            "file_name": install.filename,
            "file_size": install.file_size,
            "reference": str(install.id),
        },
    )
    await db.commit()
    background_tasks.add_task(_verify_and_preview_job, str(install.id), str(user.id))
    return _install_out(install)


@router.get("/install/{install_id}", response_model=ExtensionInstallOut)
async def get_install(
    install_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ExtensionInstallOut:
    await PermissionService.require_permission(db, user, "admin.manage_extensions")
    return _install_out(await _load_install(db, install_id))


class ApplyInstallIn(BaseModel):
    """Optional apply-time flags. The body may be omitted entirely."""

    confirm_downgrade: bool = False


@router.post("/install/{install_id}/apply", response_model=ExtensionInstallOut, status_code=202)
async def apply_install(
    install_id: uuid.UUID,
    background_tasks: BackgroundTasks,
    payload: ApplyInstallIn | None = None,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ExtensionInstallOut:
    await PermissionService.require_permission(db, user, "admin.manage_extensions")
    install = await _load_install(db, install_id)
    if install.status not in {"previewed", "failed"}:
        raise HTTPException(
            status_code=400, detail=f"Cannot apply an upload in status {install.status!r}"
        )
    # Installing an OLDER version over a newer one is a silent rollback —
    # require an explicit confirmation. Recomputed server-side (never trust
    # the stamped preview) so the manual-upload and store paths both gate.
    downgrade = await _detect_downgrade(db, install.extension_key, install.extension_version)
    if downgrade is not None and not (payload and payload.confirm_downgrade):
        raise HTTPException(
            status_code=409,
            detail={
                "code": "version_downgrade",
                "installed": downgrade["from"],
                "bundle": downgrade["to"],
            },
        )
    # Second gate: installing an extension requires a usable entitlement for
    # its key (a valid signature alone is provenance, not activation) — UNLESS
    # the bundle is free or self-built (``local-*`` keys are entitled by the
    # registry on the key alone). The extension row does not exist yet at apply time, so
    # the registry can't see the manifest's free flag; re-read the on-disk
    # bundle (which re-verifies the signature) to honour it here.
    await extension_registry.refresh_from_db(db)
    if install.extension_key and not extension_registry.entitlement(install.extension_key).usable:
        is_free = False
        if install.storage_path:
            try:
                is_free = read_bundle(Path(install.storage_path)).free
            except BundleError:
                is_free = False
        if not is_free:
            raise HTTPException(
                status_code=403,
                detail=(
                    "No usable license entitlement for this extension — "
                    "upload the license file first"
                ),
            )
    install.status = "applying"
    await audit_log.record(
        db,
        action="admin.extension.install.applied",
        category="admin",
        actor=user,
        target=("extension", install.extension_key, await _install_audit_label(db, install)),
        context={
            "version": install.extension_version,
            **({"downgrade_from": downgrade["from"]} if downgrade else {}),
        },
    )
    await db.commit()
    await db.refresh(install)
    background_tasks.add_task(_apply_job, str(install.id), str(user.id))
    return _install_out(install)


@router.delete("/install/{install_id}", status_code=204)
async def delete_install(
    install_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> None:
    await PermissionService.require_permission(db, user, "admin.manage_extensions")
    install = await _load_install(db, install_id)
    if install.storage_path:
        try:
            Path(install.storage_path).unlink(missing_ok=True)
        except OSError:
            logger.warning("Could not delete bundle upload %s", install.storage_path)
    await audit_log.record(
        db,
        action="admin.extension.install.discarded",
        category="admin",
        actor=user,
        target=("extension", install.extension_key, await _install_audit_label(db, install)),
        context={"version": install.extension_version, "status": install.status},
    )
    await db.delete(install)
    await db.commit()


# ---------------------------------------------------------------------------
# Store — read-only catalogue proxy + install-from-store
#
# The "store" is NOT a service the instance connects to: it is a static
# catalog.json + public .teax bundles on vendor hosting
# (settings.EXTENSION_STORE_URL — a baked-in code constant, deliberately
# not configurable; see config.py). Bundles are inert without a signed
# license, so no account, token, or auth is involved — the instance only
# ever READS public files, and every downloaded bundle goes through the
# exact same signature verification + dry-run preview pipeline as a manual
# upload. Payment happens entirely outside (the catalogue's payment_link
# opens in a new browser tab); the license still arrives as a pasted file.
# Air-gapped installs need nothing: an unreachable store degrades to a
# friendly offline hint and file-based installs are unaffected.
# ---------------------------------------------------------------------------

_STORE_BUNDLE_TIMEOUT = 120.0
_STORE_BUNDLE_MAX_BYTES = MAX_BUNDLE_BYTES  # generous; signature is the real gate


class StoreItemOut(BaseModel):
    key: str
    name: str
    description: str = ""
    long_description: str = ""
    price: str = ""
    payment_link: str = ""
    # Optional checkout link for a no-card trial of this extension. Same
    # treatment as payment_link: opened in a new tab, license claimed through
    # the ordinary claim-token flow.
    trial_link: str = ""
    # Optional SECOND billing plan: the same listing sold on a monthly
    # interval beside the yearly `payment_link`. Present only when the
    # catalogue offers both; the Store tab then lets the buyer pick.
    monthly_payment_link: str = ""
    demo_url: str = ""
    homepage: str = ""
    license: str = ""
    license_url: str = ""
    screenshots: list[str] = []
    # Same-origin catalogue logo, shown before the extension is installed.
    logo: str = ""
    tags: list[str] = []
    # Store section the item is listed under. A slug the catalogue assigns
    # from a small fixed vocabulary; the vocabulary, its order and the labels
    # live in the frontend, which files anything it does not recognise under
    # a trailing "Other" section — so this is shape-checked, never allow-listed.
    category: str = ""
    version: str = ""
    # True while this instance's entitlement for the item is a trial (active
    # OR already expired) — the UI keeps the Buy button visible so a trialing
    # customer can convert in-product, even though the state isn't
    # "unlicensed".
    entitlement_trial: bool = False
    # Expiry/renewal info so the store card can show "Trial until …" /
    # "Renews on …" without cross-referencing the installed-extensions list
    # (a licensed-but-not-installed item has no row there).
    entitlement_expires_at: datetime | None = None
    entitlement_grace_until: datetime | None = None
    entitlement_auto_renew: bool | None = None
    installed_version: str | None = None
    update_available: bool = False
    entitlement_state: str = "unlicensed"
    free: bool = False
    # A service listing: sold and licensed exactly like an extension (its key
    # rides in the licence as an entitlement, so the entitlement fields above
    # are meaningful), but there is nothing to download or install — the
    # catalogue carries no bundle for it, and the Store tab offers Buy only.
    service: bool = False


class StoreCatalogOut(BaseModel):
    configured: bool
    reachable: bool = False
    # Why the catalogue could not be read: "blocked" when the store answered and
    # refused us (bot protection, WAF, corporate proxy), "offline" when there was
    # no route to it at all. Empty when the read succeeded. The Store tab used to
    # call every failure air-gapped, which is a misdiagnosis an operator can only
    # disprove by auditing their own egress (#958).
    reason: str = ""
    status_code: int | None = None
    store_url: str = ""
    items: list[StoreItemOut] = []


class StoreInstallIn(BaseModel):
    key: str


def _resolve_store_path(
    base_url: str, raw: object, *, suffixes: frozenset[str] | None = None
) -> str:
    """One catalogue image path resolved to an absolute, same-origin URL.

    The catalogue stores same-origin ``/screenshots/<key>/…`` and
    ``/logos/<key>.png`` paths. We prefix each with the store base URL so the
    in-product ``<img src>`` resolves against the store origin (a relative
    path would otherwise resolve against the Turbo EA instance's own origin
    and 404), and we reject anything that is not a ``/``-rooted relative path
    — an off-origin absolute URL, or a protocol-relative ``//host`` path —
    mirroring the same-origin ``bundle_url`` guard so a tampered catalogue can
    never point the browser at an arbitrary host. ``suffixes`` narrows it
    further, so a catalogue cannot aim an ``<img src>`` at ``/anything.html``.

    Returns ``""`` for anything that does not pass.
    """
    if not isinstance(raw, str):
        return ""
    path = raw.strip()
    if not path.startswith("/") or path.startswith("//"):
        return ""
    if suffixes is not None and PurePosixPath(path).suffix.lower() not in suffixes:
        return ""
    return base_url.rstrip("/") + path


def _resolve_screenshots(base_url: str, raw: object) -> list[str]:
    """Every catalogue screenshot path, resolved through the same guard."""
    if not isinstance(raw, list):
        return []
    return [url for url in (_resolve_store_path(base_url, entry) for entry in raw) if url]


# Category tags are external catalogue data: keep only short kebab-case slugs
# and cap the list so a tampered catalogue can't inject markup-ish strings or
# unbounded payloads into the Store tab's filter pills.
_STORE_TAG_RE = re.compile(r"^[a-z0-9][a-z0-9-]{0,31}\Z")
_STORE_TAG_MAX = 16


def _sanitize_tags(raw: object) -> list[str]:
    if not isinstance(raw, list):
        return []
    out: list[str] = []
    for entry in raw:
        if isinstance(entry, str) and _STORE_TAG_RE.match(entry) and entry not in out:
            out.append(entry)
        if len(out) >= _STORE_TAG_MAX:
            break
    return out


def _sanitize_category(raw: object) -> str:
    """The catalogue's section slug, or ``""`` when it is not a slug.

    Same shape rule as a tag: the value only ever becomes a lookup key for a
    frontend label, so a slug that the frontend does not know degrades to its
    "Other" section rather than being rejected here.
    """
    if isinstance(raw, str) and _STORE_TAG_RE.match(raw):
        return raw
    return ""


@router.get("/store/catalog", response_model=StoreCatalogOut)
async def store_catalog(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> StoreCatalogOut:
    await PermissionService.require_permission(db, user, "admin.manage_extensions")
    base_url = settings.EXTENSION_STORE_URL.strip()
    if not base_url:
        return StoreCatalogOut(configured=False)

    try:
        raw_items = await fetch_store_catalog(base_url)
    except (httpx.HTTPError, ValueError) as exc:
        reason, status = classify_store_error(exc)
        logger.warning(
            "Extension store catalogue %s (%s): %s",
            "refused the request" if reason == "blocked" else "unreachable",
            base_url,
            exc,
        )
        return StoreCatalogOut(
            configured=True,
            reachable=False,
            reason=reason,
            status_code=status,
            store_url=base_url,
        )

    installed = {
        row.key: row.version
        for row in (
            await db.execute(select(Extension).where(Extension.status != "removed"))
        ).scalars()
    }
    await extension_registry.refresh_from_db(db)

    items: list[StoreItemOut] = []
    for item in raw_items:
        key = str(item["key"])
        catalog_version = str(item.get("version") or "")
        installed_version = installed.get(key)
        entitlement = extension_registry.entitlement(key)
        items.append(
            StoreItemOut(
                key=key,
                name=str(item.get("name") or key),
                description=str(item.get("description") or ""),
                long_description=str(item.get("long_description") or ""),
                price=str(item.get("price") or ""),
                payment_link=str(item.get("payment_link") or ""),
                trial_link=str(item.get("trial_link") or ""),
                monthly_payment_link=str(item.get("monthly_payment_link") or ""),
                demo_url=str(item.get("demo_url") or ""),
                homepage=str(item.get("homepage") or ""),
                license=str(item.get("license") or ""),
                license_url=str(item.get("license_url") or ""),
                screenshots=_resolve_screenshots(base_url, item.get("screenshots")),
                logo=_resolve_store_path(base_url, item.get("logo"), suffixes=LOGO_EXTENSIONS),
                tags=_sanitize_tags(item.get("tags")),
                category=_sanitize_category(item.get("category")),
                version=catalog_version,
                installed_version=installed_version,
                update_available=store_update_available(catalog_version, installed_version),
                entitlement_state=entitlement.state,
                entitlement_trial=entitlement.trial is True,
                entitlement_expires_at=entitlement.expires_at,
                entitlement_grace_until=entitlement.grace_until,
                entitlement_auto_renew=entitlement.auto_renew,
                free=item.get("free") is True,
                service=item.get("service") is True,
            )
        )
    return StoreCatalogOut(configured=True, reachable=True, store_url=base_url, items=items)


class StoreClaimIn(BaseModel):
    token: str
    # Set once the admin has confirmed that the purchased license may replace
    # one that still covers other extensions (409 ``entitlement_downgrade``) —
    # the same switch as ``LicenseIn.confirm`` on a pasted license.
    confirm: bool = False


class StoreClaimOut(BaseModel):
    status: str  # applied | pending
    license: LicenseOut | None = None


_CLAIM_TOKEN_RE = re.compile(r"^[A-Za-z0-9_-]{16,64}\Z")


@router.post("/store/claim", response_model=StoreClaimOut)
async def claim_store_purchase(
    payload: StoreClaimIn,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> StoreClaimOut:
    """Poll the store for the license of a just-completed purchase.

    The Buy button generated ``token`` client-side and attached it to the
    Stripe Payment Link as ``client_reference_id``; the store looks the
    completed checkout up by it and returns the issued license, which is
    verified against the trusted vendor keys before being applied — the
    exact same gate as a manual paste. ``pending`` means the checkout has
    not completed yet (the frontend keeps polling).

    That gate includes the downgrade check: a purchased license that omits
    entitlements the current one still covers answers 409
    ``entitlement_downgrade`` until the call carries ``confirm``. The store
    keeps answering the claim for a day, so the confirmed retry finds it.
    """
    await PermissionService.require_permission(db, user, "admin.manage_extensions")
    base_url = settings.EXTENSION_STORE_URL.strip()
    if not base_url:
        raise HTTPException(status_code=400, detail="No extension store is configured")
    if not _CLAIM_TOKEN_RE.match(payload.token):
        raise HTTPException(status_code=400, detail="Invalid claim token")

    url = base_url.rstrip("/") + "/account/claim"
    try:
        async with store_client(STORE_CATALOG_TIMEOUT) as client:
            resp = await client.get(url, params={"token": payload.token})
            resp.raise_for_status()
            data = resp.json()
    except (httpx.HTTPError, ValueError) as exc:
        raise HTTPException(status_code=502, detail=f"Extension store unreachable: {exc}") from exc

    if data.get("status") != "applied" or not data.get("license"):
        return StoreClaimOut(status="pending")

    license_out = await _apply_license_text(
        db, str(data["license"]), user.id, confirm=payload.confirm
    )
    # Only the claim that applied a license is an admin action: the frontend
    # polls this route while checkout completes, and a "pending" answer
    # changes nothing. The claim token itself is never recorded.
    await audit_log.record(
        db,
        action="admin.extension.store.claimed",
        category="admin",
        actor=user,
        target=("license", license_out.customer_id or None, license_out.licensee),
        context=_license_audit_context(license_out),
    )
    await db.commit()
    return StoreClaimOut(status="applied", license=license_out)


class StorePortalOut(BaseModel):
    url: str


_STORE_PORTAL_TIMEOUT = 10.0


@router.post("/store/billing-portal", response_model=StorePortalOut)
async def open_billing_portal(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> StorePortalOut:
    """Mint a store billing-portal session for this instance's subscription.

    Backs the "Manage subscription" button: the customer sees the renewal
    date, cancels or restores auto-renew, updates the payment method, and
    downloads invoices — all on the store's hosted portal. The renewal
    credential authenticating the request lives inside the active license's
    signed payload and is forwarded server-side only; it never reaches the
    browser. Only store-issued licenses carry one — for manual/offline
    licenses this returns 404 and the UI shows no button.
    """
    await PermissionService.require_permission(db, user, "admin.manage_extensions")
    base_url = settings.EXTENSION_STORE_URL.strip()
    if not base_url:
        raise HTTPException(status_code=400, detail="No extension store is configured")

    doc = extension_registry.license
    if doc is None or not doc.renewal_key:
        raise HTTPException(status_code=404, detail="No store-managed license installed")

    # Same body shape as the renewal call: credential in the body (never the
    # query string), instance for instance-keyed accounts, customer for
    # legacy customer-keyed licenses.
    body = {"customer": doc.customer_id, "key": doc.renewal_key}
    instance = get_instance_id()
    if instance:
        body["instance"] = instance

    url = base_url.rstrip("/") + "/account/portal"
    try:
        async with store_client(_STORE_PORTAL_TIMEOUT) as client:
            resp = await client.post(url, json=body)
            resp.raise_for_status()
            data = resp.json()
    except (httpx.HTTPError, ValueError) as exc:
        raise HTTPException(status_code=502, detail=f"Extension store unreachable: {exc}") from exc

    portal_url = data.get("url") if isinstance(data, dict) else None
    if not isinstance(portal_url, str) or not portal_url.startswith("https://"):
        raise HTTPException(status_code=502, detail="Extension store returned no portal URL")
    return StorePortalOut(url=portal_url)


class StoreRefreshOut(BaseModel):
    refreshed: bool


@router.post("/store/refresh-license", response_model=StoreRefreshOut)
async def refresh_store_license(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> StoreRefreshOut:
    """Immediately refetch the license from the store (per-row Renew button,
    and the instant pickup of an additional purchase by an existing
    customer). Only works for store-issued licenses (renewal credential
    present); returns ``refreshed: false`` when the store has nothing newer.
    """
    await PermissionService.require_permission(db, user, "admin.manage_extensions")
    refreshed = await refresh_license_if_due(db, force=True)
    current = extension_registry.license
    await audit_log.record(
        db,
        action="admin.extension.store.refreshed",
        category="admin",
        actor=user,
        target=(
            "license",
            (current.customer_id or None) if current else None,
            current.licensee if current else None,
        ),
        context={"refreshed": refreshed},
    )
    await db.commit()
    return StoreRefreshOut(refreshed=refreshed)


class ExtensionNotesOut(BaseModel):
    """Resolved release notes for one extension version."""

    key: str
    version: str
    from_version: str | None = None
    #: Keep-a-Changelog markdown, or "" when neither source had anything.
    notes: str
    #: "store" | "bundle" | "none" — which source answered.
    source: str
    #: The store listing's own page — the complete customer-facing changelog —
    #: when the store answered, so the dialog can offer "Full changelog".
    changelog_url: str | None = None


@router.get("/store/changelog/{key}", response_model=ExtensionNotesOut)
async def store_changelog(
    key: str,
    version: str,
    from_version: str | None = None,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ExtensionNotesOut:
    """What changed between the installed version and the one being offered.

    Read before applying an update, so the administrator decides on what the
    release actually contains rather than on a version number. Prefers the
    store's published feed — it covers every listed extension, including those
    whose bundle predates per-extension changelogs — and falls back to the
    installed bundle so an air-gapped instance still gets an answer.
    """
    await PermissionService.require_permission(db, user, "admin.manage_extensions")
    if not valid_version(version) or (from_version and not valid_version(from_version)):
        raise HTTPException(status_code=422, detail="Malformed version")
    notes = await resolve_extension_notes(key=key, version=version, from_version=from_version)
    return ExtensionNotesOut(**notes)


def store_install_key_refusal(requested_key: str) -> str | None:
    """Why ``requested_key`` can never be installed from the store, else ``None``.

    ``local-*`` names a self-built extension signed by the operator and
    ``community-*`` a community pack; the store never serves either
    (``fetch_store_catalog`` drops such rows too).
    """
    if is_local_key(requested_key):
        return (
            f"Extensions whose key starts with {LOCAL_KEY_PREFIX!r} are self-built and never "
            "come from the store — upload the bundle on the Installed tab instead"
        )
    if is_community_key(requested_key):
        return (
            f"Extensions whose key starts with {COMMUNITY_KEY_PREFIX!r} come from the community "
            "catalogue, never from the store — install it from the Community section instead"
        )
    return None


def store_bundle_key_refusal(requested_key: str, raw: bytes) -> str | None:
    """Why a downloaded store bundle does not match the listing, else ``None``.

    Reads the key out of the bundle's ``manifest.json`` WITHOUT verifying the
    signature: the answer is only ever used to refuse, never to trust, and the
    verify job checks the signature of anything that passes. Reading just the
    manifest keeps a full re-hash of up to 200 MB out of the request handler.
    A bundle whose manifest cannot be read at all is left to the verify job,
    which reports why on the upload row like any other unverifiable bundle.
    A bundle with two ``manifest.json`` members is read here as the last one;
    the verify job refuses duplicate entry names, so that cannot pass as the
    other key.
    """
    try:
        with zipfile.ZipFile(io.BytesIO(raw)) as zf:
            if zf.getinfo(MANIFEST_NAME).file_size > MAX_HASHED_FILE_BYTES:
                return None
            manifest = json.loads(zf.read(MANIFEST_NAME))
    except (
        # Every way reading and parsing an untrusted, unverified member fails:
        # not a zip / no manifest (BadZipFile, KeyError), bad JSON or bytes
        # (ValueError), corrupt deflate data (zlib.error), a truncated stream
        # (EOFError, OSError), an unsupported compression method
        # (NotImplementedError), an encrypted member (RuntimeError) and JSON
        # nested past the parser's depth (RecursionError, a RuntimeError).
        zipfile.BadZipFile,
        KeyError,
        ValueError,
        zlib.error,
        EOFError,
        OSError,
        NotImplementedError,
        RuntimeError,
    ):
        return None
    bundle_key = manifest.get("key") if isinstance(manifest, dict) else None
    if bundle_key != requested_key:
        return (
            f"The store's bundle for {requested_key!r} is for a different extension "
            f"({bundle_key!r}) — refusing to install it"
        )
    return None


@router.post("/store/install", response_model=ExtensionInstallOut, status_code=202)
async def install_from_store(
    payload: StoreInstallIn,
    background_tasks: BackgroundTasks,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ExtensionInstallOut:
    """Download a catalogue bundle and run it through the upload pipeline.

    Identical trust posture to a manual upload: the downloaded bytes are
    landed in ``data/extension_installs/`` and the background job verifies
    the vendor signature before anything is previewed or applied. Downloads
    are restricted to the configured store origin (SSRF guard) — a bundle
    hosted elsewhere must be installed via manual upload.
    """
    await PermissionService.require_permission(db, user, "admin.manage_extensions")
    refusal = store_install_key_refusal(payload.key)
    if refusal:
        raise HTTPException(status_code=400, detail=refusal)
    base_url = settings.EXTENSION_STORE_URL.strip()
    if not base_url:
        raise HTTPException(status_code=400, detail="No extension store is configured")

    try:
        raw_items = await fetch_store_catalog(base_url)
    except (httpx.HTTPError, ValueError) as exc:
        raise HTTPException(status_code=502, detail=f"Extension store unreachable: {exc}") from exc

    item = next((i for i in raw_items if str(i.get("key")) == payload.key), None)
    if item is not None and item.get("service") is True:
        # A service listing has nothing to install: the purchase is confirmed
        # by the licence that reaches the instance, never by a bundle.
        raise HTTPException(
            status_code=404, detail="This listing is a service — there is nothing to install"
        )
    if item is None or not str(item.get("bundle_url") or "").strip():
        raise HTTPException(
            status_code=404, detail="This extension is not available from the store"
        )

    bundle_url = urljoin(base_url.rstrip("/") + "/", str(item["bundle_url"]).strip())
    base_origin = urlsplit(base_url)
    bundle_origin = urlsplit(bundle_url)
    if (bundle_origin.scheme, bundle_origin.netloc) != (base_origin.scheme, base_origin.netloc):
        raise HTTPException(
            status_code=400,
            detail="Bundle download refused: not hosted on the configured store origin",
        )

    try:
        async with store_client(_STORE_BUNDLE_TIMEOUT) as client:
            resp = await client.get(bundle_url)
            resp.raise_for_status()
            raw = resp.content
    except httpx.HTTPError as exc:
        raise HTTPException(status_code=502, detail=f"Bundle download failed: {exc}") from exc
    if not raw:
        raise HTTPException(status_code=502, detail="Bundle download was empty")
    if len(raw) > _STORE_BUNDLE_MAX_BYTES:
        raise HTTPException(status_code=502, detail="Bundle download exceeds the size limit")
    refusal = store_bundle_key_refusal(payload.key, raw)
    if refusal:
        raise HTTPException(status_code=400, detail=refusal)

    filename = Path(urlsplit(bundle_url).path).name or f"{payload.key}.teax"
    install = await _persist_upload(db, filename, raw, user.id)
    await audit_log.record(
        db,
        action="admin.extension.store.installed",
        category="admin",
        actor=user,
        target=("extension", payload.key, str(item.get("name") or payload.key)),
        # The apply / discard rows target the extension key, not this upload,
        # so the upload's id is the reference that ties them to this row.
        context={
            "version": item.get("version"),
            "file_size": install.file_size,
            "reference": str(install.id),
        },
    )
    await db.commit()
    background_tasks.add_task(_verify_and_preview_job, str(install.id), str(user.id))
    return _install_out(install)


# ---------------------------------------------------------------------------
# Community catalogue — community-written extensions, not reviewed by the
# project. Read-only over public static files (EXTENSION_COMMUNITY_URL, empty =
# off), every download checked against the index entry and then run through
# the SAME verify → dry-run preview → apply pipeline as a manual upload.
# ---------------------------------------------------------------------------


class CommunityItemOut(BaseModel):
    key: str
    tier: Literal["data", "code"]
    publisher: str
    name: str
    summary: str
    description: str = ""
    version: str
    core_min: str
    capabilities: list[str]
    size: int
    published_at: str
    installed_version: str | None = None
    update_available: bool = False
    compatible: bool = True
    # Code entries: "trusted" (the publisher is configured here with exactly
    # this key), "untrusted" (not configured) or "key_mismatch". Null on data.
    publisher_trust: Literal["trusted", "untrusted", "key_mismatch"] | None = None
    # Where that publisher's key was trusted, also on a "key_mismatch": "server"
    # (EXTENSION_LOCAL_PUBLIC_KEYS) or "app" (this page). Null when it is not.
    publisher_trust_source: Literal["server", "app"] | None = None
    publisher_key: str | None = None
    publisher_key_fingerprint: str | None = None
    # ``<publisher>=<publisher_key>``, the entry to add to EXTENSION_LOCAL_PUBLIC_KEYS.
    trust_line: str | None = None
    source_url: str | None = None
    report_url: str | None = None


class CommunityCatalogOut(BaseModel):
    enabled: bool
    status: Literal["ok", "unreachable", "invalid"] = "ok"
    # True when the download failed and the last good copy is served.
    stale: bool = False
    fetched_at: str | None = None
    repo_url: str | None = None
    # False while this build carries no community signing key: data entries
    # are then left out of ``items``.
    data_tier_available: bool = False
    # Whether a publisher can be trusted on this page
    # (EXTENSION_IN_APP_PUBLISHER_TRUST).
    in_app_trust: bool = False
    items: list[CommunityItemOut] = []


class CommunityInstallIn(BaseModel):
    key: str = Field(min_length=2, max_length=64, pattern=r"^[a-z0-9][a-z0-9-]{1,63}$")


class PublisherExtensionOut(BaseModel):
    key: str
    name: str
    version: str


class TrustedPublisherOut(BaseModel):
    publisher: str
    fingerprint: str
    source: Literal["server", "app"]
    # Snapshots of the display name and time; null for a server entry.
    trusted_by: str | None = None
    trusted_at: str | None = None
    extensions: list[PublisherExtensionOut] = []


class TrustedPublishersOut(BaseModel):
    in_app_trust: bool
    items: list[TrustedPublisherOut] = []


class TrustPublisherIn(BaseModel):
    # The catalogue entry whose publisher to trust. There is no field for the
    # key: it is read from the catalogue, and the fingerprint the administrator
    # was shown only confirms it.
    key: str = Field(min_length=2, max_length=64, pattern=r"^[a-z0-9][a-z0-9-]{1,63}$")
    fingerprint: str = Field(min_length=1, max_length=100)


def _community_refused(exc: community_catalog.CommunityError) -> HTTPException:
    """The store install's refusal shape, with a code from the contract."""
    return HTTPException(
        status_code=exc.status,
        detail={"code": exc.code, "message": exc.message},
    )


# A refused download is worth a Security-log row: a checksum, key or tier
# mismatch is what a tampered catalogue looks like.
_COMMUNITY_TAMPER_CODES = frozenset(
    {
        community_catalog.BUNDLE_CHECKSUM,
        community_catalog.BUNDLE_KEY_MISMATCH,
        community_catalog.BUNDLE_TIER_MISMATCH,
        community_catalog.BUNDLE_TOO_LARGE,
    }
)


# Refusals to trust a publisher that look like tampering or a changed key. Not
# ``REVOKED``: a withdrawn entry is the library saying no.
_TRUST_TAMPER_CODES = frozenset(
    {
        publisher_trust.FINGERPRINT_MISMATCH,
        publisher_trust.KEY_MISMATCH,
        publisher_trust.KEY_UNUSABLE,
    }
)


@contextmanager
def _undone_unless_logged(undo: Callable[[], None]) -> Iterator[None]:
    """Record a trust change inside this: when that fails, or the request is
    cancelled, the change is undone — on the spot, since a cancelled request
    may not get to await anything — and the request fails."""
    try:
        yield
    except BaseException:
        logger.exception("Undoing a publisher trust change: it could not be logged")
        undo()
        raise


@router.get("/community/catalog", response_model=CommunityCatalogOut)
@limiter.limit("30/minute")
async def community_catalog_list(
    request: Request,
    refresh: bool = False,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> CommunityCatalogOut:
    """The community catalogue, annotated for this instance.

    The index is downloaded when ``refresh`` is asked or the cached copy is
    older than a few minutes; a failed download serves the last good copy
    with ``stale`` set. Revoked entries are never listed.
    """
    await PermissionService.require_permission(db, user, "admin.manage_extensions")
    # Hand the pooled connection back: the service downloads with no session
    # open and opens its own short ones.
    await db.commit()
    payload = await community_catalog.catalogue(settings.EXTENSION_COMMUNITY_URL, refresh=refresh)
    return CommunityCatalogOut(**payload)


@router.post("/community/install", response_model=ExtensionInstallOut, status_code=202)
@limiter.limit("10/minute")
async def install_from_community(
    request: Request,
    payload: CommunityInstallIn,
    background_tasks: BackgroundTasks,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ExtensionInstallOut:
    """Download a community catalogue bundle and run it through the upload pipeline.

    Before anything lands: the index is read afresh, the entry must be listed,
    not revoked, compatible and installable here (a data entry needs the
    community key, a code entry its publisher's key configured exactly as the
    index states), and the download must match the entry's size and sha256,
    carry the entry's key and verify as the entry's tier and publisher. The
    background job then verifies everything else, as for a manual upload.
    """
    await PermissionService.require_permission(db, user, "admin.manage_extensions")
    await db.commit()
    try:
        download = await community_catalog.download(settings.EXTENSION_COMMUNITY_URL, payload.key)
    except community_catalog.CommunityError as exc:
        if exc.code in _COMMUNITY_TAMPER_CODES:
            await audit_log.record(
                db,
                action="admin.extension.community.installed",
                category="admin",
                outcome="failure",
                actor=user,
                target=("extension", payload.key, payload.key),
                # An enumeration code, labelled through securityLog.values.*.
                context={"refusal": exc.code},
            )
            await db.commit()
        raise _community_refused(exc) from exc

    entry = download.entry
    install = await _persist_upload(db, download.filename, download.data, user.id)
    await audit_log.record(
        db,
        action="admin.extension.community.installed",
        category="admin",
        actor=user,
        target=("extension", entry["key"], entry["name"]),
        context={
            "version": entry["version"],
            "tier": entry["tier"],
            "publisher": entry["publisher"],
            "sha256": entry["sha256"],
            "file_size": install.file_size,
            "reference": str(install.id),
        },
    )
    await db.commit()
    background_tasks.add_task(_verify_and_preview_job, str(install.id), str(user.id))
    return _install_out(install)


@router.get("/community/publishers", response_model=TrustedPublishersOut)
async def list_trusted_publishers(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> TrustedPublishersOut:
    """The publishers whose extensions this instance accepts, and what each installed.

    While trusting on this page is switched off, only server entries are
    trusted and only they are listed.
    """
    await PermissionService.require_permission(db, user, "admin.manage_extensions")
    installed = await publisher_trust.installed_by_publisher(db)
    return TrustedPublishersOut(
        in_app_trust=settings.EXTENSION_IN_APP_PUBLISHER_TRUST,
        items=[
            TrustedPublisherOut(**t.as_item(installed.get(t.publisher, [])))
            for t in publisher_trust.trusted()
        ],
    )


@router.post(
    "/community/publishers",
    response_model=TrustedPublisherOut,
    status_code=201,
    responses={200: {"model": TrustedPublisherOut, "description": "Already trusted"}},
)
@limiter.limit("5/minute")
async def trust_community_publisher(
    request: Request,
    response: Response,
    payload: TrustPublisherIn,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> TrustedPublisherOut:
    """Trust the publisher of a community catalogue entry.

    The key trusted is the one the catalogue lists, read afresh; the posted
    fingerprint must be that key's. Trusting a publisher again with the same
    key changes nothing and answers 200.
    """
    await PermissionService.require_permission(db, user, "admin.trust_extension_publishers")
    await db.commit()
    try:
        result = await publisher_trust.trust(
            settings.EXTENSION_COMMUNITY_URL,
            payload.key,
            payload.fingerprint,
            trusted_by=user.display_name,
        )
    except community_catalog.CommunityError as exc:
        if exc.code in _TRUST_TAMPER_CODES:
            await audit_log.record(
                db,
                action="admin.extension.publisher.trusted",
                category="admin",
                outcome="failure",
                actor=user,
                # The entry asked for: a refusal does not always know the publisher.
                target=("extension", payload.key, payload.key),
                context={"refusal": exc.code, "fingerprint": payload.fingerprint},
            )
            await db.commit()
        raise _community_refused(exc) from exc
    publisher = result.trust.publisher
    if result.created:
        with _undone_unless_logged(lambda: publisher_trust.undo_trust(result)):
            await audit_log.record(
                db,
                action="admin.extension.publisher.trusted",
                category="admin",
                actor=user,
                target=("publisher", publisher, publisher),
                context={
                    "fingerprint": payload.fingerprint,
                    "extension": result.entry["name"],
                    "reference": result.entry["key"],
                },
            )
            await db.commit()
    else:
        response.status_code = 200
    installed = await publisher_trust.installed_by_publisher(db)
    return TrustedPublisherOut(**result.trust.as_item(installed.get(publisher, [])))


@router.delete("/community/publishers/{publisher}", status_code=204)
async def untrust_community_publisher(
    # ``extension_trust_store.PUBLISHER_PATTERN`` without its look-ahead, which
    # the validator's regex engine does not have.
    publisher: str = PathParam(max_length=39, pattern=r"^[a-z0-9]+(?:-[a-z0-9]+)*$"),
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> None:
    """Remove a publisher trusted on this page.

    Its installed extensions keep their files and data but do not load at the
    next start. A publisher listed in ``EXTENSION_LOCAL_PUBLIC_KEYS`` can only
    be removed there.
    """
    await PermissionService.require_permission(db, user, "admin.trust_extension_publishers")
    await db.commit()
    try:
        removed = await publisher_trust.untrust(publisher)
    except community_catalog.CommunityError as exc:
        raise _community_refused(exc) from exc
    with _undone_unless_logged(lambda: publisher_trust.undo_untrust(removed)):
        await audit_log.record(
            db,
            action="admin.extension.publisher.untrusted",
            category="admin",
            actor=user,
            target=("publisher", publisher, publisher),
            context={"fingerprint": community_catalog.fingerprint(removed.key)},
        )
        await db.commit()


# ---------------------------------------------------------------------------
# Enable / disable / uninstall
# ---------------------------------------------------------------------------


@router.put("/{key}/enabled", response_model=ExtensionOut)
async def set_extension_enabled(
    key: str,
    payload: EnabledIn,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ExtensionOut:
    await PermissionService.require_permission(db, user, "admin.manage_extensions")
    row = (
        await db.execute(
            select(Extension).where(Extension.key == key, Extension.status != "removed")
        )
    ).scalar_one_or_none()
    if row is None:
        raise HTTPException(status_code=404, detail="Extension not found")
    row.enabled = payload.enabled
    if row.status in {"installed", "disabled"}:
        row.status = "installed" if payload.enabled else "disabled"
    # A content pack's "features" ARE its metamodel entries — disabling
    # must visibly deactivate them. Soft-hide the pack's card/relation
    # types (never the cards/data); enabling flips them back.
    await set_content_visibility(
        db, ext_installer.EXTENSIONS_DIR / key, row.manifest or {}, not payload.enabled
    )
    # Same soft semantics for manifest field contributions: strip the
    # extension's sections/fields from card types on disable (attribute
    # values untouched), re-merge them on enable.
    if payload.enabled:
        # A quarantined community pack's stored manifest failed verification:
        # nothing is re-applied from it (``contributions_live``).
        if contributions_live(row.key, row.status):
            await apply_field_contributions(db, key, row.manifest or {})
            await apply_subtype_contributions(db, key, row.manifest or {})
    else:
        await remove_field_contributions(db, key)
        await remove_subtype_contributions(db, key)
    await audit_log.record(
        db,
        action="admin.extension.enabled" if payload.enabled else "admin.extension.disabled",
        category="admin",
        actor=user,
        target=("extension", row.key, row.name),
        context={"version": row.version},
    )
    await db.commit()
    await db.refresh(row)
    await extension_registry.refresh_from_db(db)
    revoked = await community_catalog.revocations(db, settings.EXTENSION_COMMUNITY_URL)
    return _extension_out(row, revoked, trusted_publishers())


@router.delete("/{key}", response_model=ExtensionOut)
async def uninstall_extension(
    key: str,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ExtensionOut:
    await PermissionService.require_permission(db, user, "admin.manage_extensions")
    row = await uninstall(db, key)
    if row is None:
        raise HTTPException(status_code=404, detail="Extension not found")
    await audit_log.record(
        db,
        action="admin.extension.uninstalled",
        category="admin",
        actor=user,
        target=("extension", row.key, row.name),
        context={"version": row.version},
    )
    await db.commit()
    await db.refresh(row)
    await extension_registry.refresh_from_db(db)
    revoked = await community_catalog.revocations(db, settings.EXTENSION_COMMUNITY_URL)
    return _extension_out(row, revoked, trusted_publishers())


# ---------------------------------------------------------------------------
# Non-admin status (consumed by the frontend extension loader)
# ---------------------------------------------------------------------------


@status_router.get("/status", response_model=list[ExtensionStatusOut])
async def extensions_status(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> list[ExtensionStatusOut]:
    """Least-privilege list of enabled extensions for any authenticated user."""
    await extension_registry.refresh_from_db(db)
    return [
        ExtensionStatusOut(
            key=info.key,
            version=info.version,
            entitlement_state=extension_registry.entitlement(info.key).state,
            grants=extension_registry.grants_for(info.key),
        )
        for info in extension_registry.all()
        if info.enabled and info.status != "removed"
    ]


class UiExtensionOut(BaseModel):
    key: str
    name: str
    version: str
    entry: str
    entitlement_state: str


@status_router.get("/{key}/release-notes", response_model=ExtensionNotesOut)
async def extension_release_notes(
    key: str,
    version: str,
    from_version: str | None = None,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ExtensionNotesOut:
    """What changed in an extension release, for the person who was told about it.

    Authenticated but **not** permission-gated, exactly as ``/settings/whats-new``
    is: everyone who receives the "extension updated" notification has to be
    able to read what changed, and a changelog is not privileged information —
    the same text is on the vendor's public store page. A ``community-*`` pack
    is the exception: its changelog is a stranger's text, announced to no one,
    so reading it needs ``admin.manage_extensions``.

    Prefers the installed bundle: this describes a release that has *landed on
    this instance*, so the bytes on disk are the authority, not whatever the
    catalogue has moved on to since.
    """
    if key.startswith(COMMUNITY_KEY_PREFIX):
        # A community pack's changelog is a stranger's text: only the people
        # who install extensions read it (no update digest announces one).
        await PermissionService.require_permission(db, user, "admin.manage_extensions")
        await db.commit()  # never hold the session across the notes fetch
    if not valid_version(version) or (from_version and not valid_version(from_version)):
        raise HTTPException(status_code=422, detail="Malformed version")
    del db  # the resolver opens nothing — bundle on disk, or an outbound fetch
    notes = await resolve_extension_notes(
        key=key, version=version, from_version=from_version, prefer_store=False
    )
    return ExtensionNotesOut(**notes)


@status_router.get("/ui-manifest", response_model=list[UiExtensionOut])
async def ui_manifest(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> list[UiExtensionOut]:
    """UI bundles the frontend loader should import — THE entitlement gate
    for extension UI. Only enabled extensions with a usable (active or
    grace) entitlement and a frontend entry are listed."""
    await extension_registry.refresh_from_db(db)
    out: list[UiExtensionOut] = []
    for info in extension_registry.all():
        if not info.enabled or info.status in ("removed", "failed", "needs_restart"):
            continue
        entry = str(((info.manifest or {}).get("frontend") or {}).get("entry") or "")
        if not entry:
            continue
        ent = extension_registry.entitlement(info.key)
        if not ent.usable:
            continue
        rel = entry.removeprefix("frontend/")
        out.append(
            UiExtensionOut(
                key=info.key,
                name=info.name,
                version=info.version,
                entry=f"/api/v1/ext-assets/{info.key}/{info.version}/{rel}",
                entitlement_state=ent.state,
            )
        )
    return out


class AgentToolOut(BaseModel):
    name: str
    title: str
    description: str
    kind: str
    method: str
    path: str
    path_params: list[str]
    query_params: list[str]
    input_schema: dict[str, Any]
    supports_dry_run: bool


class AgentToolExtensionOut(BaseModel):
    key: str
    name: str
    version: str
    tools: list[AgentToolOut]


class AgentToolCatalogueOut(BaseModel):
    extensions: list[AgentToolExtensionOut]


@status_router.get("/agent-tools", response_model=AgentToolCatalogueOut)
async def agent_tool_catalogue(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> AgentToolCatalogueOut:
    """Operations installed extensions offer to AI assistants (SDK 1.18).

    Read by the MCP server on every extension call. Lists only extensions that
    are enabled, licensed and declare the ``core.agent.tools`` grant, and within
    them only the tools whose permission the caller holds — the same permission
    the extension's route checks when the tool is then called. Configuration is
    never offered: the registry refused such declarations at startup.
    """
    await extension_registry.refresh_from_db(db)
    entries = await ext_agent_tools.catalogue_for(db, user)
    return AgentToolCatalogueOut(
        extensions=[AgentToolExtensionOut.model_validate(entry) for entry in entries]
    )


# ---------------------------------------------------------------------------
# Static UI assets (unauthenticated by design)
# ---------------------------------------------------------------------------

assets_router = APIRouter(prefix="/ext-assets", tags=["Extensions"])

_ASSET_MEDIA_TYPES = {
    ".js": "text/javascript",
    ".mjs": "text/javascript",
    ".css": "text/css",
    ".map": "application/json",
    ".json": "application/json",
    ".svg": "image/svg+xml",
    ".woff2": "font/woff2",
    # Logo artwork. Explicit rather than left to FileResponse's mimetypes
    # guess, so the served type does not depend on the container's mime
    # database.
    ".png": "image/png",
    ".webp": "image/webp",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
}


@assets_router.get("/{key}/{version}/{asset_path:path}")
async def get_extension_asset(key: str, version: str, asset_path: str):
    """Serve an extension's frontend bundle files.

    Deliberately unauthenticated: dynamic ``import()`` cannot carry an
    Authorization header, and extension code is not a secret — the
    entitlement gate is the authenticated ``/extensions/ui-manifest``
    plus every ``/ext/{key}/`` data API. Same-origin serving keeps the
    strict ``script-src 'self'`` CSP intact. The version segment exists
    for cache-busting (assets are served immutable).
    """
    import os

    from fastapi.responses import FileResponse

    from app.services.extensions.bundle import KEY_PATTERN, extension_logo_path
    from app.services.extensions.installer import EXTENSIONS_DIR

    # The registry lookup already 404s unknown keys, but validate the raw URL
    # segments BEFORE any path construction too (defence in depth): the key
    # must match the bundle key grammar and the version must be a plain
    # dotted token — neither may carry separators or traversal.
    if not KEY_PATTERN.match(key) or not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9._-]{0,63}", version):
        raise HTTPException(status_code=404, detail="Not found")
    info = extension_registry.get(key)
    if info is None or info.status == "removed":
        raise HTTPException(status_code=404, detail="Not found")

    # The logo is artwork, not code, and the Installed tab renders disabled
    # rows — so it stays readable while everything else here is gated on
    # `enabled`. `removed` still 404s either way.
    declared_logo = extension_logo_path(info.manifest or {})
    is_logo = declared_logo is not None and asset_path == declared_logo
    if not is_logo and not info.enabled:
        raise HTTPException(status_code=404, detail="Not found")

    # Path-traversal barrier: realpath both the key-derived base and the final
    # target, then require each to sit under its untainted parent (prefix guard
    # terminated by os.sep so a sibling like `<root>-evil` can't slip through).
    # This is the canonical realpath + startswith form for path containment.
    #
    # A content-only pack has no `frontend/` directory at all, so the
    # manifest-declared logo resolves against the extension ROOT instead. That
    # widens the reachable set by exactly one path per extension, gated by
    # string EQUALITY against a signature-covered manifest value — never a
    # prefix match, so `logo.png/../../wheels/x.whl` is not the declared logo,
    # falls into the frontend branch, and dies on the containment check below.
    # NOTE the asymmetry with /extensions/ui-manifest, which strips a leading
    # `frontend/` from its entry: here the *base* moves and the path is used
    # verbatim. Stripping here would break the equality gate.
    root = os.path.realpath(str(EXTENSIONS_DIR))
    ext_root = os.path.realpath(os.path.join(root, key))
    base = ext_root if is_logo else os.path.realpath(os.path.join(ext_root, "frontend"))
    target = os.path.realpath(os.path.join(base, asset_path))
    if (
        not ext_root.startswith(root + os.sep)
        or not base.startswith(root + os.sep)
        or not target.startswith(base + os.sep)
        or not os.path.isfile(target)
    ):
        raise HTTPException(status_code=404, detail="Not found")

    suffix = os.path.splitext(target)[1].lower()
    media_type = _ASSET_MEDIA_TYPES.get(suffix)
    headers = {
        "Cache-Control": "public, max-age=31536000, immutable",
        "X-Content-Type-Options": "nosniff",
    }
    if suffix == ".svg":
        # An SVG never executes inside an <img>, but navigating straight to
        # this URL renders it as a document in the app's own origin. Neuter it.
        headers["Content-Security-Policy"] = (
            "default-src 'none'; style-src 'unsafe-inline'; sandbox"
        )
    return FileResponse(target, media_type=media_type, headers=headers)


# ---------------------------------------------------------------------------
# Background jobs
# ---------------------------------------------------------------------------


async def _load_install(db: AsyncSession, install_id: uuid.UUID) -> ExtensionInstall:
    install = (
        await db.execute(select(ExtensionInstall).where(ExtensionInstall.id == install_id))
    ).scalar_one_or_none()
    if install is None:
        raise HTTPException(status_code=404, detail="Extension upload not found")
    return install


async def _installed_version(db: AsyncSession, key: str | None) -> str | None:
    """The version currently installed under ``key``, or ``None``."""
    if not key:
        return None
    row = (
        await db.execute(
            select(Extension).where(Extension.key == key, Extension.status != "removed")
        )
    ).scalar_one_or_none()
    return row.version if row is not None else None


def _bundle_changelog_entry(storage: Path, key: str, version: str, installed: str | None) -> dict:
    """``{version, from_version, notes, source}`` for the bundle being previewed.

    Read from the bundle rather than the store: these bytes are already on
    disk and already signature-verified, so the preview costs no network call
    and works air-gapped. The Store tab additionally asks the published feed,
    which covers bundles packaged before per-extension changelogs existed.

    An update shows the span since the installed version; a first install
    shows only the version being installed.
    """
    notes = notes_between(
        bundle_changelog_from_zip(storage), version=version, from_version=installed
    )
    return {
        "version": version,
        "from_version": installed,
        "notes": notes,
        "source": "bundle" if notes else "none",
        "changelog_url": None,
    }


async def _detect_downgrade(db: AsyncSession, key: str | None, version: str | None) -> dict | None:
    """``{"from": installed, "to": bundle}`` when the bundle's version is
    strictly OLDER than the installed one (same comparator as the store's
    update detection); ``None`` otherwise. Unparseable versions never flag."""
    if not key or not version:
        return None
    installed_row = (
        await db.execute(
            select(Extension).where(Extension.key == key, Extension.status != "removed")
        )
    ).scalar_one_or_none()
    if installed_row is None:
        return None
    bundle_v = parsed_version(version)
    installed_v = parsed_version(installed_row.version)
    if bundle_v is None or installed_v is None or bundle_v >= installed_v:
        return None
    return {"from": installed_row.version, "to": version}


async def _refuse_if_revoked(db: AsyncSession, bundle: VerifiedBundle) -> None:
    """Refuse a ``community-*`` bundle the community catalogue revoked.

    Read from the cached index only (no network): a manual upload of a revoked
    community pack is refused just as an install from the catalogue is, and an
    instance that never read the catalogue (air-gapped) refuses nothing here.

    A publisher-tier bundle is not refused here: uploading one is the
    operator's own decision about a key they listed by name, so a poisoned
    cached list cannot block a publisher the operator trusts. A catalogue
    install of either tier is refused by ``community_catalog.download``
    against a fresh index, and the Installed tab still flags a revoked
    publisher extension (``ExtensionOut.revoked``).
    """
    if bundle.origin != "community":
        return
    index = await community_catalog.revocations(db, settings.EXTENSION_COMMUNITY_URL)
    reason = community_catalog.revocation_for(index, bundle.key, bundle.version)
    if reason is not None:
        raise BundleError(
            f"{bundle.key} {bundle.version} has been revoked by the community catalogue: {reason}"
        )


def _read_verified(storage: Path) -> tuple[VerifiedBundle, dict | None]:
    """Verify the bundle at ``storage`` and load its content sheets (``None``
    without the content capability). Plain CPU and disk work, run off the
    event loop by the two install jobs with no transaction open."""
    bundle = read_bundle(storage)
    sheets = (
        load_content_from_zip(storage, bundle.manifest)
        if "content" in bundle.capabilities
        else None
    )
    return bundle, sheets


async def run_verify_and_preview(db: AsyncSession, install: ExtensionInstall, user: User) -> None:
    """Verify a bundle upload and dry-run its content pack.

    Session-agnostic core of the background job (also driven directly by
    tests under the savepoint fixture). Failures land on the install row,
    never raise.
    """
    install_id = install.id  # captured before any rollback expires the instance
    try:
        if not install.storage_path:
            raise BundleError("Upload has no stored bundle file")
        storage = Path(install.storage_path)
        # Verifying is seconds of CPU on a large bundle: off the event loop,
        # and with no transaction held across it.
        await db.commit()
        bundle, sheets = await asyncio.to_thread(_read_verified, storage)
        install.extension_key = bundle.key
        install.extension_version = bundle.version
        # "turboea-extension/1" -> "1" (column width mirrors workspace_transfers)
        install.format_version = str(bundle.manifest.get("schema", "")).rsplit("/", 1)[-1][:16]
        await _refuse_if_revoked(db, bundle)
        if sheets is not None:
            # A community pack may only add: the preview refuses it when any
            # row would change what already exists.
            result = await preview_content(
                db, sheets, user, append_only=bundle.origin == "community"
            )
            install.diff = result.as_dict()
        else:
            install.diff = {}
        installed = await _installed_version(db, bundle.key)
        # What the administrator is about to accept. Stamped for every bundle,
        # content pack or not: for a code-only extension the preview is
        # otherwise empty, so this is the only thing the confirm step can show.
        install.diff = {
            **(install.diff or {}),
            "changelog": _bundle_changelog_entry(storage, bundle.key, bundle.version, installed),
        }
        downgrade = await _detect_downgrade(db, bundle.key, bundle.version)
        if downgrade is not None:
            install.diff = {**(install.diff or {}), "downgrade": downgrade}
        install.status = "previewed"
        install.previewed_at = datetime.now(timezone.utc)
        await db.commit()
    except (BundleError, ContentPackError) as exc:
        await db.rollback()
        await _mark_failed(db, install_id, str(exc))
    except Exception as exc:  # noqa: BLE001
        logger.exception("extension verify/preview failed")
        await db.rollback()
        await _mark_failed(db, install_id, str(exc)[:1000])


async def run_apply(db: AsyncSession, install: ExtensionInstall, user: User) -> list[dict] | None:
    """Install a verified bundle: register the extension, then apply its content.

    The extension row + files are committed **before** the content pack, so any
    committed metamodel/card data is always governed by an existing extension
    row (disable/uninstall can soft-hide it). Applying content first — as an
    earlier version did — could leave committed card types with no governing row
    if a later step failed. A content failure now leaves the extension installed
    with its partial content governed (visible in the admin UI as failed), which
    the admin can retry (idempotent) or uninstall.

    Returns the "extension updated" digest for the caller to deliver once this
    session is closed, or ``None``. Delivery is not done here: it ends in
    notification rows for potentially every active user and must not run with
    the install transaction open.
    """
    install_id = install.id  # captured before any rollback expires the instance
    try:
        if not install.storage_path:
            raise BundleError("Upload has no stored bundle file")
        storage = Path(install.storage_path)
        # Re-verify from disk — the upload could predate a core upgrade. Off
        # the event loop, with no transaction held across it.
        await db.commit()
        bundle, sheets = await asyncio.to_thread(_read_verified, storage)
        await _refuse_if_revoked(db, bundle)
        community = bundle.origin == "community"
        # Read before install_bundle overwrites the row: this is what separates
        # an update worth announcing from a first install.
        previous_version = await _installed_version(db, bundle.key)
        if community and sheets is not None:
            # Append-only, checked against the workspace as it is NOW (it may
            # have changed since the preview) before the extension row and its
            # files are written, so a refusal leaves nothing behind.
            await preview_content(db, sheets, user, append_only=True)

        # Register the extension (extract files + upsert row) and commit it first
        # so the row exists to govern anything the content pack commits next.
        extension = await install_bundle(db, bundle, user.id)
        await db.commit()

        if sheets is not None:
            # The real apply holds the rule again, before its commit: a row
            # that changed between the check above and here refuses the apply
            # and rolls back every content write.
            result = await apply_content(db, sheets, user, append_only=community)
            install.result = result.as_dict()
            if result.total_failed:
                install.status = "failed"
                install.error_message = (
                    f"{result.total_failed} content section error(s) — see result"
                )
                await db.commit()
                await extension_registry.refresh_from_db(db)
                # A partial install is not an update anyone should be told
                # about; the administrator sees it as failed and retries.
                return None

        if extension.enabled:
            # Reinstalling after an uninstall must bring the pack's
            # soft-hidden card/relation types back.
            await set_content_visibility(
                db, ext_installer.EXTENSIONS_DIR / extension.key, bundle.manifest, False
            )
            # Merge manifest field + subtype contributions into their target
            # card types (idempotent; updates re-sync the ext-owned entries).
            await apply_field_contributions(db, extension.key, bundle.manifest)
            await apply_subtype_contributions(db, extension.key, bundle.manifest)
        else:
            # Updating a DISABLED extension: content stays hidden — including
            # card/relation types NEW in this version — and field
            # contributions stay stripped. The enable path restores both from
            # the row's (now updated) manifest.
            await set_content_visibility(
                db, ext_installer.EXTENSIONS_DIR / extension.key, bundle.manifest, True
            )
        install.status = "installed"
        install.applied_at = datetime.now(timezone.utc)
        await db.commit()
        await extension_registry.refresh_from_db(db)
        logger.info(
            "Extension %s %s installed via upload %s (status=%s)",
            extension.key,
            extension.version,
            install.id,
            extension.status,
        )
        # Built after the registry refresh so the entitlement check sees the
        # row this install just wrote.
        return await build_update_digest(
            db,
            key=extension.key,
            name=str(bundle.manifest.get("name") or extension.key),
            from_version=previous_version,
            to_version=extension.version,
        )
    except (BundleError, ContentPackError) as exc:
        await db.rollback()
        await _mark_failed(db, install_id, str(exc))
    except Exception as exc:  # noqa: BLE001
        logger.exception("extension apply failed")
        await db.rollback()
        await _mark_failed(db, install_id, str(exc)[:1000])
    return None


async def _mark_failed(db: AsyncSession, install_id: uuid.UUID, message: str) -> None:
    install = (
        await db.execute(select(ExtensionInstall).where(ExtensionInstall.id == install_id))
    ).scalar_one_or_none()
    if install is not None:
        install.status = "failed"
        install.error_message = message
        await db.commit()


InstallRunner = Callable[[AsyncSession, ExtensionInstall, User], Awaitable[list[dict] | None]]


async def _run_job(
    install_id_str: str, user_id_str: str, runner: InstallRunner
) -> list[dict] | None:
    async with async_session() as db:
        install = (
            await db.execute(
                select(ExtensionInstall).where(ExtensionInstall.id == uuid.UUID(install_id_str))
            )
        ).scalar_one_or_none()
        if install is None:
            return None
        user = (
            await db.execute(select(User).where(User.id == uuid.UUID(user_id_str)))
        ).scalar_one_or_none()
        if user is None or not install.storage_path:
            install.status = "failed"
            install.error_message = "Upload user or bundle file no longer exists"
            await db.commit()
            return None
        return await runner(db, install, user)


async def _verify_and_preview_job(install_id_str: str, user_id_str: str) -> None:
    await _run_job(install_id_str, user_id_str, run_verify_and_preview)


async def _apply_job(install_id_str: str, user_id_str: str) -> None:
    digest = await _run_job(install_id_str, user_id_str, run_apply)
    # Outside the install session on purpose: this fans out to everyone who can
    # use the extension, and holding the transaction across that is the rule
    # test_db_session_holding.py exists to enforce.
    if digest:
        # The administrator who clicked Update is the actor, so they are not
        # told about their own action — they are watching the install finish.
        await deliver_notification_batch(
            digest,
            notif_type=EXTENSION_UPDATED_TYPE,
            actor_id=uuid.UUID(user_id_str),
        )
