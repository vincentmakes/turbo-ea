"""Boot-time loader for backend extension code.

Runs at import time in ``app.main`` — BEFORE ``app.include_router`` —
because FastAPI's route table is static once the app starts serving.
Consequences:

- no database access here (activation state is enforced per-request by
  ``require_extension`` and per-tick by the job loops),
- installing or uninstalling a code-bearing extension needs a backend
  restart (surfaced as the ``needs_restart`` status in the admin UI).

Provenance is re-checked on every boot: each installed extension's
``manifest.sig`` is verified against the vendor keys (or, for a
self-built ``local-*`` extension, the operator keys in
``EXTENSION_LOCAL_PUBLIC_KEYS``; for a ``community-*`` pack, the community
key — and its data-only limits are checked against every file in its
directory) again, so dropping files onto the
extensions volume bypasses nothing — and removing an operator key
quarantines the extensions it signed on the next boot. Any failure —
signature, SDK mismatch, import error, protocol violation — quarantines
that one extension (recorded, surfaced in the admin UI at startup) and
never prevents core from booting.
"""

from __future__ import annotations

import importlib
import logging
import sys
from collections.abc import Callable
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

from fastapi import APIRouter, Depends

from app.config import APP_VERSION
from app.core.extension_signing import identify_bundle_signer
from app.services.extensions.bundle import (
    MANIFEST_NAME,
    SIGNATURE_NAME,
    UNTRUSTED_SIGNATURE_HINT,
    BundleError,
    _validate_manifest,
    check_community_limits,
    check_origin,
    community_size_problem,
    parse_manifest_bytes,
    verify_files_on_disk,
)
from app.services.extensions.gate import require_extension
from app.services.extensions.installer import EXTENSIONS_DIR, extract_wheels_to_lib
from app.services.extensions.sdk import (
    SDK_VERSION,
    TurboExtension,
    sdk_compatible,
    sdk_minor_newer,
)

logger = logging.getLogger(__name__)


@dataclass
class LoadedExtension:
    key: str
    manifest: dict[str, Any]
    directory: Path
    instance: TurboExtension | None = None  # None for content/frontend-only bundles
    # The router ``mount_extension_routers`` mounted, kept so the agent-tools
    # registry can check declarations against the routes actually served —
    # ``get_router()`` may build a fresh router per call, so it is never
    # called a second time.
    router: APIRouter | None = None


@dataclass
class FailedExtension:
    key: str
    error: str


@dataclass
class LoadReport:
    loaded: list[LoadedExtension] = field(default_factory=list)
    failed: list[FailedExtension] = field(default_factory=list)


def _verify_installed_dir(ext_dir: Path) -> dict[str, Any]:
    """Re-verify an installed extension's signature, compat, and on-disk files.

    The signature only pins ``manifest.json``; the manifest in turn pins every
    file's sha256. Re-hashing the extracted files (``verify_files_on_disk``) is
    what makes tampering with code dropped onto the extensions volume
    detectable — without it, a manifest-only re-check leaves the actual
    imported bytes unverified.
    """
    manifest_path = ext_dir / MANIFEST_NAME
    signature_path = ext_dir / SIGNATURE_NAME
    if not manifest_path.is_file() or not signature_path.is_file():
        raise BundleError("Installed extension is missing its signed manifest")
    manifest_bytes = manifest_path.read_bytes()
    signature_b64 = signature_path.read_text(encoding="ascii", errors="replace").strip()
    signer = identify_bundle_signer(manifest_bytes, signature_b64)
    if signer is None:
        raise BundleError(
            "Installed extension failed signature re-verification — refusing to load: "
            f"{UNTRUSTED_SIGNATURE_HINT}"
        )
    manifest = parse_manifest_bytes(manifest_bytes)
    _validate_manifest(manifest, APP_VERSION)
    check_origin(manifest, signer.tier, signer.publisher)
    verify_files_on_disk(manifest, ext_dir)
    if signer.tier == "community":
        # Every file on the volume counts, not only the signed ones: a file
        # dropped beside a community pack's signed members refuses it here.
        on_disk = _files_on_disk(ext_dir)
        problem = community_size_problem(sum((ext_dir / rel).lstat().st_size for rel in on_disk))
        if problem:
            raise BundleError(f"Community pack {manifest.get('key')!r}: {problem}")
        check_community_limits(manifest, on_disk, _reader(ext_dir))
    return manifest


def _files_on_disk(ext_dir: Path) -> list[str]:
    """Every regular file under ``ext_dir`` as a relative POSIX path (links included)."""
    return sorted(
        p.relative_to(ext_dir).as_posix()
        for p in ext_dir.rglob("*")
        if p.is_file() or p.is_symlink()
    )


def _reader(ext_dir: Path) -> Callable[[str], bytes]:
    def read(rel: str) -> bytes:
        return (ext_dir / rel).read_bytes()

    return read


def _resolve_entrypoint(ext_dir: Path, manifest: dict[str, Any]) -> TurboExtension:
    # ``lib/`` is derived by extracting the (now signature-verified) wheels, so
    # it is not itself in the signed files map. Re-extract it from the verified
    # wheels on every boot so the imported bytes always match signed code — a
    # tampered on-disk lib/ is overwritten rather than trusted.
    lib_dir = ext_dir / "lib"
    extract_wheels_to_lib(ext_dir, manifest)
    lib_str = str(lib_dir.resolve())
    if lib_dir.is_dir() and lib_str not in sys.path:
        sys.path.insert(0, lib_str)

    entrypoint = str((manifest.get("backend") or {}).get("entrypoint", ""))
    module_name, _, attr = entrypoint.partition(":")
    if not module_name or not attr:
        raise BundleError(f"Invalid backend entrypoint: {entrypoint!r}")
    module = importlib.import_module(module_name)
    instance = getattr(module, attr)

    if not isinstance(instance, TurboExtension):
        raise BundleError(f"Entrypoint {entrypoint!r} does not satisfy the TurboExtension protocol")
    if instance.key != manifest["key"]:
        raise BundleError(
            f"Extension key mismatch: manifest says {manifest['key']!r}, code says {instance.key!r}"
        )
    if not sdk_compatible(instance.sdk_version):
        raise BundleError(
            f"Extension was built for SDK {instance.sdk_version}, this core provides "
            f"SDK {SDK_VERSION} — rebuild the extension against a compatible SDK"
        )
    if sdk_minor_newer(instance.sdk_version):
        # Same major, newer minor: additive surfaces the extension references
        # may be missing on this core. Load anyway (missing surfaces fail
        # with clear AttributeErrors), but tell the operator why.
        logger.warning(
            "Extension %s targets SDK %s but this core provides SDK %s — "
            "consider updating Turbo EA",
            manifest.get("key"),
            instance.sdk_version,
            SDK_VERSION,
        )
    return instance


def load_extensions(extensions_dir: Path | None = None) -> LoadReport:
    """Scan the extensions volume and load every backend-capable extension.

    Fail-soft per extension; core always boots.
    """
    extensions_dir = extensions_dir if extensions_dir is not None else EXTENSIONS_DIR
    report = LoadReport()
    if not extensions_dir.is_dir():
        return report

    for ext_dir in sorted(p for p in extensions_dir.iterdir() if p.is_dir()):
        key = ext_dir.name
        if key.startswith(".tmp-"):
            continue
        try:
            manifest = _verify_installed_dir(ext_dir)
            loaded = LoadedExtension(key=str(manifest["key"]), manifest=manifest, directory=ext_dir)
            if "backend" in (manifest.get("capabilities") or []):
                loaded.instance = _resolve_entrypoint(ext_dir, manifest)
            report.loaded.append(loaded)
            logger.info(
                "Loaded extension %s %s (backend code: %s)",
                loaded.key,
                manifest.get("version"),
                "yes" if loaded.instance else "no",
            )
        except Exception as exc:  # noqa: BLE001 — quarantine, never block boot
            logger.exception("Failed to load extension %s", key)
            report.failed.append(FailedExtension(key=key, error=str(exc)[:1000]))
    return report


def mount_extension_routers(api_router: APIRouter, report: LoadReport) -> None:
    """Mount every loaded extension's router under ``/ext/{key}/``.

    Every route is request-gated by ``require_extension(key)`` — that is
    the soft-disable/entitlement enforcement point (routes themselves are
    static once mounted).
    """
    for ext in report.loaded:
        if ext.instance is None:
            continue
        try:
            router = ext.instance.get_router()
        except Exception as exc:  # noqa: BLE001
            logger.exception("Extension %s get_router() failed", ext.key)
            report.failed.append(FailedExtension(key=ext.key, error=str(exc)[:1000]))
            continue
        if router is None:
            continue
        ext.router = router
        api_router.include_router(
            router,
            prefix=f"/ext/{ext.key}",
            tags=[f"ext:{ext.key}"],
            dependencies=[Depends(require_extension(ext.key))],
        )
        logger.info("Mounted extension router at /ext/%s", ext.key)


def merge_extension_permissions(report: LoadReport) -> None:
    """Inject validated ``ext.{key}.*`` permission keys into the registry."""
    from app.core import permissions as perm_registry

    merged: dict[str, str] = {}
    for ext in report.loaded:
        if ext.instance is None:
            continue
        try:
            declared = ext.instance.get_permissions() or {}
        except Exception as exc:  # noqa: BLE001
            logger.exception("Extension %s get_permissions() failed", ext.key)
            report.failed.append(FailedExtension(key=ext.key, error=str(exc)[:1000]))
            continue
        prefix = f"ext.{ext.key}."
        for perm_key, description in declared.items():
            if not str(perm_key).startswith(prefix):
                logger.error(
                    "Extension %s declared permission %r outside its namespace %r — skipped",
                    ext.key,
                    perm_key,
                    prefix,
                )
                continue
            merged[str(perm_key)] = str(description)

    if not merged:
        return
    group = perm_registry.APP_PERMISSIONS.setdefault(
        "extensions", {"label": "Extensions", "permissions": {}}
    )
    group["permissions"].update(merged)
    perm_registry.ALL_APP_PERMISSION_KEYS.update(merged.keys())
    logger.info("Registered %d extension permission key(s)", len(merged))
