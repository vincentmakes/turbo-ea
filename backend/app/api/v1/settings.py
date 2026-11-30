"""Admin-only application settings — email / SMTP configuration + logo management."""

from __future__ import annotations

import re
from collections.abc import Iterable, Mapping
from typing import Any, Literal

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from fastapi.responses import RedirectResponse, Response
from pydantic import BaseModel, Field
from sqlalchemy import cast, func, literal, or_, select, update
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user
from app.config import settings as app_config
from app.core.encryption import decrypt_value, encrypt_value
from app.database import get_db
from app.models.app_settings import AppSettings
from app.models.card_type import CardType
from app.models.compliance_regulation import ComplianceRegulation
from app.models.relation_type import RelationType
from app.models.resource_type import ResourceType
from app.models.role import Role
from app.models.user import User
from app.services import (
    audit_changes,
    audit_labels,
    audit_log,
    card_type_categories,
    custom_locale_store,
    directory_roles,
    lifecycle_phase_help,
)
from app.services.ai_service import DEFAULT_AZURE_API_VERSION
from app.services.app_identity import DEFAULT_APP_TITLE
from app.services.bedrock import is_valid_region
from app.services.email_backends.base import (
    ALLOWED_METHODS as ALLOWED_EMAIL_METHODS,
)
from app.services.email_backends.base import (
    EmailConfig,
    get_backend,
)
from app.services.email_backends.runtime import apply_email_settings_to_runtime
from app.services.permission_service import PermissionService

router = APIRouter(prefix="/settings", tags=["settings"])

ALLOWED_LOGO_MIMES = {"image/png", "image/jpeg", "image/webp", "image/gif"}
MAX_LOGO_SIZE = 2 * 1024 * 1024  # 2 MB


# ---------------------------------------------------------------------------
# Schemas
# ---------------------------------------------------------------------------


class EmailSettingsPayload(BaseModel):
    # Transport method: smtp_basic (default) | smtp_oauth | graph_api
    method: str = "smtp_basic"
    # SMTP basic (also reused for the SMTP XOAUTH2 connection)
    smtp_host: str = ""
    smtp_port: int = 587
    smtp_user: str = ""
    smtp_password: str = ""
    smtp_from: str = "noreply@turboea.local"
    smtp_tls: bool = True
    app_base_url: str = ""
    # OAuth (dedicated email app registration) — used by graph_api & smtp_oauth
    oauth_provider: str = "microsoft"
    oauth_tenant_id: str = ""
    oauth_client_id: str = ""
    oauth_client_secret: str = ""
    graph_sender: str = ""
    oauth_scope: str = ""
    oauth_token_endpoint: str = ""
    service_account_json: str = ""


class CurrencyPayload(BaseModel):
    currency: str = "USD"


class AppTitlePayload(BaseModel):
    app_title: str = Field(default="", max_length=64)


class SsoRoleMapRow(BaseModel):
    """One row of the SSO role map: a directory value (group, app role) and the
    Turbo EA role key it grants."""

    value: str
    role: str


class SsoSettingsPayload(BaseModel):
    enabled: bool = False
    provider: str = "microsoft"  # microsoft | google | okta | oidc
    client_id: str = ""
    client_secret: str = ""
    tenant_id: str = "organizations"  # Microsoft: "organizations" or specific tenant ID
    domain: str = ""  # Google: hosted domain filter; Okta: Okta domain (e.g. dev-12345.okta.com)
    issuer_url: str = ""  # Generic OIDC: issuer URL (e.g. https://auth.example.com/realms/myapp)
    # Optional manual OIDC endpoints — override auto-discovery when the backend
    # cannot reach the provider's /.well-known/openid-configuration endpoint
    # (e.g. Docker networking issues, self-signed certificates on local network).
    authorization_endpoint: str = ""
    token_endpoint: str = ""
    jwks_uri: str = ""
    # Directory role mapping (discussion 1446). ``None`` (omitted) keeps what is
    # stored: only a field the caller sends is applied, so an older client that
    # does not know them cannot wipe the map.
    role_claim: str | None = None
    role_map: list[SsoRoleMapRow] | None = None
    extra_scopes: str | None = None


DEFAULT_CURRENCY = "USD"

# Archived cards are auto-purged after this many days by default. ``0`` means
# "keep indefinitely" (auto-purge disabled). Kept in sync with the
# ``_PURGE_RETENTION_DAYS`` fallback in ``app.main``.
DEFAULT_ARCHIVE_RETENTION_DAYS = 30
MAX_ARCHIVE_RETENTION_DAYS = 3650  # ~10 years

# Rows of the security & admin audit log (``audit_log``) are purged daily after
# this many days by default; ``0`` keeps them forever. The values live in
# ``services/audit_log.py`` beside the purge's own reader.
DEFAULT_AUDIT_LOG_RETENTION_DAYS = audit_log.DEFAULT_RETENTION_DAYS
MAX_AUDIT_LOG_RETENTION_DAYS = audit_log.MAX_RETENTION_DAYS

DEFAULT_DATE_FORMAT = "DD MMM YYYY"
ALLOWED_DATE_FORMATS = {
    "MM/DD/YYYY",
    "DD/MM/YYYY",
    "YYYY-MM-DD",
    "DD MMM YYYY",
    "MMM DD, YYYY",
}


class DateFormatPayload(BaseModel):
    date_format: str = DEFAULT_DATE_FORMAT


HEX_COLOR_PATTERN = r"^#[0-9a-fA-F]{6}$"
DEFAULT_NAVBAR_BG = "#1a1a2e"
DEFAULT_NAVBAR_FG = "#ffffff"


class NavbarStylePayload(BaseModel):
    navbar_bg: str = Field(default=DEFAULT_NAVBAR_BG, pattern=HEX_COLOR_PATTERN)
    navbar_fg: str = Field(default=DEFAULT_NAVBAR_FG, pattern=HEX_COLOR_PATTERN)


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------


async def _get_or_create_row(db: AsyncSession) -> AppSettings:
    result = await db.execute(select(AppSettings).where(AppSettings.id == "default"))
    row = result.scalar_one_or_none()
    if not row:
        row = AppSettings(id="default", email_settings={})
        db.add(row)
        await db.flush()
    return row


EMAIL_SECRET_FIELDS = ("smtp_password", "oauth_client_secret", "service_account_json")
MASK = "••••••••"


def _email_configured(stored: dict) -> bool:
    """Whether the currently-selected email backend has enough config to send.

    Delegates to the backend's own ``is_configured`` over a stored-over-runtime
    config snapshot, so this stays in lockstep with what ``send_email()``
    actually requires.
    """
    cfg = EmailConfig.from_stored(stored)
    return get_backend(cfg.method).is_configured(cfg)


# The ``changes`` field a scalar setting is recorded under, by route slug. Every
# other ``*-enabled`` toggle reads as ``enabled`` (``setting_field``).
_SETTING_FIELDS = {
    "currency": "currency",
    "date-format": "date_format",
    "app-title": "app_title",
    "fiscal-year-start": "fiscal_year_start",
    "archive-retention-days": "retention_days",
    "audit-log-retention-days": "retention_days",
    "bpm-row-order": "row_order",
    "principles-display": "show_principles_tab",
    "bpm-separate-approver": "separate_approver",
    "registration": "enabled",
}

_CAMEL_BOUNDARY = re.compile(r"(?<=[a-z0-9])(?=[A-Z])")


def snake_case(name: str) -> str:
    """``providerUrl`` → ``provider_url``; a snake_case name is returned as it is."""
    return _CAMEL_BOUNDARY.sub("_", name).lower()


def setting_field(key: str) -> str:
    """The field name a scalar setting's change is recorded under."""
    if key in _SETTING_FIELDS:
        return _SETTING_FIELDS[key]
    if key.endswith("-enabled"):
        return "enabled"
    return key.replace("-", "_")


def setting_changes(key: str, old: Any, new: Any) -> dict[str, dict[str, Any]]:
    """``{field: {"old", "new"}}`` for the setting ``key``, as the audit row's
    ``changes`` stores it.

    A structured setting (SMTP, SSO, AI, MCP, branding) is compared key by key,
    so the row names the one field that moved instead of copying the whole
    block twice; its stored camelCase keys are recorded snake_case
    (``providerUrl`` → ``provider_url``), and a key present on one side only
    reads as ``None`` on the other. A scalar or list setting is one field named
    by ``setting_field`` (``currency``, ``retention_days``, ``enabled``). Secrets
    are masked by ``audit_log.redact`` on the way in (``smtp_password``,
    ``client_secret``, ``api_key`` and any ``enc:`` ciphertext read ``***``).
    """
    if isinstance(old, Mapping) or isinstance(new, Mapping):
        before = {snake_case(k): v for k, v in (old if isinstance(old, Mapping) else {}).items()}
        after = {snake_case(k): v for k, v in (new if isinstance(new, Mapping) else {}).items()}
        return {
            field: {"old": before.get(field), "new": after.get(field)}
            for field in sorted(set(before) | set(after))
            if before.get(field) != after.get(field)
        }
    field = setting_field(key)
    return audit_log.diff({field: old}, {field: new})


async def _type_labels(db: AsyncSession, keys: Iterable[str]) -> list[str]:
    """Card-type labels for ``keys``, in order; a key with no type is kept as it is."""
    keys = list(keys)
    labels = await audit_labels.card_type_labels(db, keys)
    return [labels.get(key, key) for key in keys]


async def _audit_setting(
    db: AsyncSession,
    user: User,
    key: str,
    old: Any = None,
    new: Any = None,
    *,
    action: str = "admin.settings.updated",
    items: list[dict[str, Any]] | None = None,
    context: dict[str, Any] | None = None,
) -> None:
    """Record an admin's change to the setting ``key`` (the route's own slug).

    Called by every mutating handler in this module before its commit; the
    guard test ``tests/services/test_audit_log_guard.py`` counts a call to this
    helper as the handler's audit record. Never commits.

    ``old`` / ``new`` become ``changes`` (``setting_changes``); a setting that is
    better told as change items (the enabled locales, a replaced logo) passes
    ``items`` and, for plain facts, ``context`` instead. A save that changed
    nothing (the same value re-sent) records nothing: "nothing changed" is not
    an audit event. ``record`` redacts the details.
    """
    changes = setting_changes(key, old, new)
    if not changes and not items:
        return
    await audit_log.record(
        db,
        action=action,
        category="admin",
        actor=user,
        target=("setting", key, key),
        changes=changes,
        items=items,
        context=context,
    )


async def _audit_image(
    db: AsyncSession,
    user: User,
    image: str,
    *,
    had_custom: bool,
    mime: str | None = None,
    size_bytes: int | None = None,
) -> None:
    """Record a custom ``image`` (``logo`` / ``favicon``) uploaded (``mime`` set)
    or reset to the default (``mime`` ``None``). Resetting when no custom image
    was set records nothing."""
    if mime is not None:
        await _audit_setting(
            db,
            user,
            image,
            items=[audit_changes.item("image.replaced", image=image)],
            context={"mime": mime, "size_bytes": size_bytes},
        )
    elif had_custom:
        await _audit_setting(
            db, user, image, items=[audit_changes.item("image.removed", image=image)]
        )


# ---------------------------------------------------------------------------
# Endpoints
# ---------------------------------------------------------------------------


@router.get("/bootstrap")
async def get_bootstrap(db: AsyncSession = Depends(get_db)):
    """Public endpoint — returns all small boot-time settings in one round-trip.

    The frontend calls this once on app boot to prime its module-level caches
    so each individual settings hook (currency, date format, BPM/PPM/TurboLens
    toggles, locales, etc.) doesn't have to fire its own GET. Replaces what
    used to be ~8 sequential round-trips with one query against the singleton
    AppSettings row. Per-endpoint reads remain available for selective
    refresh after admin edits.
    """
    result = await db.execute(select(AppSettings).where(AppSettings.id == "default"))
    row = result.scalar_one_or_none()
    general = (row.general_settings if row else None) or {}

    reg_rows = (
        (
            await db.execute(
                select(ComplianceRegulation).order_by(
                    ComplianceRegulation.sort_order, ComplianceRegulation.label
                )
            )
        )
        .scalars()
        .all()
    )
    compliance_regulations = [
        {
            "id": str(r.id),
            "key": r.key,
            "label": r.label,
            "description": r.description,
            "is_enabled": r.is_enabled,
            "built_in": r.built_in,
            "sort_order": r.sort_order,
            "translations": r.translations or {},
        }
        for r in reg_rows
    ]

    rt_rows = (
        (
            await db.execute(
                select(ResourceType).order_by(
                    ResourceType.kind, ResourceType.sort_order, ResourceType.label
                )
            )
        )
        .scalars()
        .all()
    )
    resource_types = [
        {
            "id": str(r.id),
            "kind": r.kind,
            "key": r.key,
            "label": r.label,
            "description": r.description,
            "icon": r.icon,
            "is_enabled": r.is_enabled,
            "built_in": r.built_in,
            "sort_order": r.sort_order,
            "translations": r.translations or {},
        }
        for r in rt_rows
    ]

    card_type_category_rows = await card_type_categories.list_categories(db)

    # Enabled custom languages ({code, name, rtl, hash}; the hash versions
    # ``GET /custom-locales/{code}/bundle``) and the lifecycle phase help with
    # their phase texts laid over it — one read for both.
    custom_locales, phase_help = await custom_locale_store.bootstrap_payload(
        db, lifecycle_phase_help.read_phase_help(general)
    )

    email_settings = (row.email_settings if row else None) or {}
    email_configured = _email_configured(email_settings)

    return {
        "currency": general.get("currency", DEFAULT_CURRENCY),
        "date_format": general.get("dateFormat", DEFAULT_DATE_FORMAT),
        "app_title": (general.get("app_title") or "").strip() or DEFAULT_APP_TITLE,
        "navbar_bg": general.get("navbarBg", DEFAULT_NAVBAR_BG),
        "navbar_fg": general.get("navbarFg", DEFAULT_NAVBAR_FG),
        "bpm_enabled": general.get("bpmEnabled", True),
        "bpm_require_separate_approver": general.get("bpmRequireSeparateApprover", False),
        "ppm_enabled": general.get("ppmEnabled", False),
        "turbolens_enabled": general.get("turboLensEnabled", True),
        "grc_enabled": general.get("grcEnabled", True),
        "sponsor_button_enabled": general.get("sponsorButtonEnabled", True),
        "gamification_enabled": general.get("gamificationEnabled", False),
        "diagram_notation": _diagram_notation(general),
        "update_check_enabled": general.get("updateCheckEnabled", True),
        "announce_upgrades_enabled": general.get("announceUpgradesEnabled", True),
        "extension_notices_enabled": general.get("extensionNoticesEnabled", True),
        "file_uploads_enabled": general.get("fileUploadsEnabled", True),
        "enabled_locales": general.get("enabledLocales", SUPPORTED_LOCALES),
        "custom_locales": custom_locales,
        "fiscal_year_start": general.get("fiscalYearStart", 1),
        "lifecycle_phase_help": phase_help,
        "archive_retention_days": general.get(
            "archiveRetentionDays", DEFAULT_ARCHIVE_RETENTION_DAYS
        ),
        "audit_log_retention_days": audit_log.retention_days(general),
        # Env-configured (``MUTATION_BATCH_RETENTION_DAYS``), not an admin
        # setting — carried so the Audit log's Changes tab can name it.
        "mutation_batch_retention_days": max(1, app_config.MUTATION_BATCH_RETENTION_DAYS),
        "bpm_row_order": general.get("bpmRowOrder", ["management", "core", "support"]),
        "show_principles_tab": general.get("showPrinciplesTab", True),
        "compliance_regulations": compliance_regulations,
        "resource_types": resource_types,
        "card_type_categories": [
            card_type_categories.serialize(c) for c in card_type_category_rows
        ],
        "login_tagline": (general.get("loginTagline") or "").strip(),
        "login_tagline_hidden": bool(general.get("loginTaglineHidden", False)),
        "login_help_text": (general.get("loginHelpText") or "").strip(),
        "login_help_link": (general.get("loginHelpLink") or "").strip(),
        # email_configured is method-aware; smtp_configured kept as an alias for
        # frontend backward compatibility.
        "email_configured": email_configured,
        "smtp_configured": email_configured,
    }


def _email_settings_response(stored: dict) -> dict:
    """Masked email-settings body shared by GET and PATCH /settings/email."""

    def _secret_mask(key: str, env_fallback: str = "") -> str:
        return MASK if stored.get(key) or env_fallback else ""

    return {
        "method": stored.get("method", app_config.EMAIL_METHOD),
        "smtp_host": stored.get("smtp_host", app_config.SMTP_HOST),
        "smtp_port": stored.get("smtp_port", app_config.SMTP_PORT),
        "smtp_user": stored.get("smtp_user", app_config.SMTP_USER),
        "smtp_password": _secret_mask("smtp_password", app_config.SMTP_PASSWORD),
        "smtp_from": stored.get("smtp_from", app_config.SMTP_FROM),
        "smtp_tls": stored.get("smtp_tls", app_config.SMTP_TLS),
        "app_base_url": stored.get("app_base_url", ""),
        "oauth_provider": stored.get("oauth_provider", app_config.EMAIL_OAUTH_PROVIDER),
        "oauth_tenant_id": stored.get("oauth_tenant_id", app_config.EMAIL_OAUTH_TENANT_ID),
        "oauth_client_id": stored.get("oauth_client_id", app_config.EMAIL_OAUTH_CLIENT_ID),
        "oauth_client_secret": _secret_mask(
            "oauth_client_secret", app_config.EMAIL_OAUTH_CLIENT_SECRET
        ),
        "graph_sender": stored.get("graph_sender", app_config.EMAIL_GRAPH_SENDER),
        "oauth_scope": stored.get("oauth_scope", app_config.EMAIL_OAUTH_SCOPE),
        "oauth_token_endpoint": stored.get(
            "oauth_token_endpoint", app_config.EMAIL_OAUTH_TOKEN_ENDPOINT
        ),
        "service_account_json": _secret_mask(
            "service_account_json", app_config.EMAIL_SERVICE_ACCOUNT_JSON
        ),
        "configured": _email_configured(stored),
    }


@router.get("/email")
async def get_email_settings(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    await PermissionService.require_permission(db, user, "admin.settings")
    row = await _get_or_create_row(db)
    await db.commit()
    return _email_settings_response(row.email_settings or {})


@router.patch("/email")
async def update_email_settings(
    body: EmailSettingsPayload,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    await PermissionService.require_permission(db, user, "admin.settings")

    if body.method not in ALLOWED_EMAIL_METHODS:
        raise HTTPException(400, f"Unsupported email method: {body.method}")

    row = await _get_or_create_row(db)

    before = dict(row.email_settings or {})
    email = dict(before)
    # Only fields the caller actually sent — a client built against an older
    # payload shape must not reset method/oauth fields to Pydantic defaults.
    payload = body.model_dump(exclude_unset=True)

    # Secret fields: drop when masked/empty (preserve stored value), otherwise encrypt.
    for field in EMAIL_SECRET_FIELDS:
        value = payload.get(field)
        if value in ("", MASK):
            payload.pop(field, None)
        elif value:
            payload[field] = encrypt_value(value)

    email.update(payload)
    row.email_settings = email
    await _audit_setting(db, user, "email", before, email)
    await db.commit()

    apply_email_settings_to_runtime(email)

    # Return the same masked body as GET so the client can refresh its state
    # (incl. the computed `configured` flag) without a second round-trip.
    return {"ok": True, **_email_settings_response(email)}


@router.post("/email/test")
async def test_email_settings(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Send a test email to the admin's own address using current SMTP settings."""
    await PermissionService.require_permission(db, user, "admin.settings")

    from app.services.email_service import _get_app_title, send_notification_email

    try:
        sent = await send_notification_email(
            to=user.email,
            title=f"Test Email from {_get_app_title()}",
            message="If you received this, your email settings are configured correctly.",
            link="/admin/settings",
        )
    except Exception as exc:
        import logging

        logging.getLogger(__name__).exception("Failed to send test email")
        raise HTTPException(502, f"Failed to send test email: {exc}") from exc

    if not sent:
        raise HTTPException(
            400,
            "Email is not configured for the selected sending method. "
            "Complete the required fields under Admin → Settings → Email before testing.",
        )

    return {"ok": True, "sent_to": user.email}


# ---------------------------------------------------------------------------
# Currency endpoint
# ---------------------------------------------------------------------------


@router.get("/currency")
async def get_currency(db: AsyncSession = Depends(get_db)):
    """Public endpoint — returns the configured display currency."""
    result = await db.execute(select(AppSettings).where(AppSettings.id == "default"))
    row = result.scalar_one_or_none()
    general = (row.general_settings if row else None) or {}
    return {"currency": general.get("currency", DEFAULT_CURRENCY)}


@router.patch("/currency")
async def update_currency(
    body: CurrencyPayload,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Admin endpoint — set the display currency for all cost fields."""
    await PermissionService.require_permission(db, user, "admin.settings")

    row = await _get_or_create_row(db)
    general = dict(row.general_settings or {})
    old = general.get("currency", DEFAULT_CURRENCY)
    general["currency"] = body.currency
    row.general_settings = general
    await _audit_setting(db, user, "currency", old, general["currency"])
    await db.commit()

    return {"ok": True}


# ---------------------------------------------------------------------------
# Date format endpoint
# ---------------------------------------------------------------------------


@router.get("/date-format")
async def get_date_format(db: AsyncSession = Depends(get_db)):
    """Public endpoint — returns the configured date display format."""
    result = await db.execute(select(AppSettings).where(AppSettings.id == "default"))
    row = result.scalar_one_or_none()
    general = (row.general_settings if row else None) or {}
    return {"date_format": general.get("dateFormat", DEFAULT_DATE_FORMAT)}


@router.patch("/date-format")
async def update_date_format(
    body: DateFormatPayload,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Admin endpoint — set the display format for all dates in the UI."""
    await PermissionService.require_permission(db, user, "admin.settings")

    if body.date_format not in ALLOWED_DATE_FORMATS:
        raise HTTPException(400, "Unsupported date format")

    row = await _get_or_create_row(db)
    general = dict(row.general_settings or {})
    old = general.get("dateFormat", DEFAULT_DATE_FORMAT)
    general["dateFormat"] = body.date_format
    row.general_settings = general
    await _audit_setting(db, user, "date-format", old, general["dateFormat"])
    await db.commit()

    return {"ok": True}


# ---------------------------------------------------------------------------
# App title endpoint
# ---------------------------------------------------------------------------


@router.get("/app-title")
async def get_app_title(db: AsyncSession = Depends(get_db)):
    """Public endpoint — returns the configured app title.

    Public because the login page and browser tab title need it before the
    user authenticates. Falls back to the default brand name when unset.
    """
    result = await db.execute(select(AppSettings).where(AppSettings.id == "default"))
    row = result.scalar_one_or_none()
    general = (row.general_settings if row else None) or {}
    title = (general.get("app_title") or "").strip() or DEFAULT_APP_TITLE
    return {"app_title": title}


@router.patch("/app-title")
async def update_app_title(
    body: AppTitlePayload,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Admin endpoint — set the app title shown in navbar, tab, and emails."""
    await PermissionService.require_permission(db, user, "admin.settings")

    row = await _get_or_create_row(db)
    general = dict(row.general_settings or {})
    old = general.get("app_title", "")
    trimmed = body.app_title.strip()
    general["app_title"] = trimmed
    row.general_settings = general
    await _audit_setting(db, user, "app-title", old, trimmed)
    await db.commit()

    # Mirror to the runtime config so email templates pick up the change
    # without having to query the DB on every send.
    app_config.APP_TITLE = trimmed or DEFAULT_APP_TITLE

    return {"ok": True}


# ---------------------------------------------------------------------------
# Navbar style (background + text color)
# ---------------------------------------------------------------------------


@router.get("/navbar-style")
async def get_navbar_style(db: AsyncSession = Depends(get_db)):
    """Public endpoint — returns the configured navbar colors.

    Public because every authenticated user's shell needs the colors at boot
    and they are not sensitive. Falls back to the built-in navy defaults.
    """
    result = await db.execute(select(AppSettings).where(AppSettings.id == "default"))
    row = result.scalar_one_or_none()
    general = (row.general_settings if row else None) or {}
    return {
        "navbar_bg": general.get("navbarBg", DEFAULT_NAVBAR_BG),
        "navbar_fg": general.get("navbarFg", DEFAULT_NAVBAR_FG),
    }


def _read_navbar_style(general: dict) -> dict:
    return {
        "navbar_bg": general.get("navbarBg", DEFAULT_NAVBAR_BG),
        "navbar_fg": general.get("navbarFg", DEFAULT_NAVBAR_FG),
    }


@router.patch("/navbar-style")
async def update_navbar_style(
    body: NavbarStylePayload,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Admin endpoint — set the navbar background + text color for all users."""
    await PermissionService.require_permission(db, user, "admin.settings")

    row = await _get_or_create_row(db)
    general = dict(row.general_settings or {})
    old = _read_navbar_style(general)
    general["navbarBg"] = body.navbar_bg.lower()
    general["navbarFg"] = body.navbar_fg.lower()
    row.general_settings = general
    await _audit_setting(db, user, "navbar-style", old, _read_navbar_style(general))
    await db.commit()

    return {"navbar_bg": general["navbarBg"], "navbar_fg": general["navbarFg"]}


# ---------------------------------------------------------------------------
# Login-page branding (tagline + help text + contact link)
# ---------------------------------------------------------------------------


class LoginBrandingPayload(BaseModel):
    login_tagline: str = Field(default="", max_length=200)
    login_tagline_hidden: bool = False
    login_help_text: str = Field(default="", max_length=500)
    login_help_link: str = Field(default="", max_length=300)


def _read_login_branding(general: dict) -> dict:
    return {
        "login_tagline": (general.get("loginTagline") or "").strip(),
        "login_tagline_hidden": bool(general.get("loginTaglineHidden", False)),
        "login_help_text": (general.get("loginHelpText") or "").strip(),
        "login_help_link": (general.get("loginHelpLink") or "").strip(),
    }


@router.get("/login-branding")
async def get_login_branding(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Admin endpoint — read the customizable login-page strings.

    Public consumers (the login page itself) read these via
    ``GET /settings/bootstrap`` instead, where they're returned alongside
    other public boot-time settings.
    """
    await PermissionService.require_permission(db, user, "admin.settings")
    result = await db.execute(select(AppSettings).where(AppSettings.id == "default"))
    row = result.scalar_one_or_none()
    general = (row.general_settings if row else None) or {}
    return _read_login_branding(general)


@router.patch("/login-branding")
async def update_login_branding(
    body: LoginBrandingPayload,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Admin endpoint — update login-page tagline / help text / contact link."""
    await PermissionService.require_permission(db, user, "admin.settings")

    row = await _get_or_create_row(db)
    general = dict(row.general_settings or {})
    old = _read_login_branding(general)
    general["loginTagline"] = body.login_tagline.strip()
    general["loginTaglineHidden"] = bool(body.login_tagline_hidden)
    general["loginHelpText"] = body.login_help_text.strip()
    general["loginHelpLink"] = body.login_help_link.strip()
    row.general_settings = general
    await _audit_setting(db, user, "login-branding", old, _read_login_branding(general))
    await db.commit()

    return _read_login_branding(general)


# ---------------------------------------------------------------------------
# BPM row-order endpoint
# ---------------------------------------------------------------------------


class BpmRowOrderPayload(BaseModel):
    row_order: list[str]


class BpmEnabledPayload(BaseModel):
    enabled: bool


@router.get("/bpm-enabled")
async def get_bpm_enabled(db: AsyncSession = Depends(get_db)):
    """Public endpoint — returns whether the BPM module is enabled."""
    result = await db.execute(select(AppSettings).where(AppSettings.id == "default"))
    row = result.scalar_one_or_none()
    general = (row.general_settings if row else None) or {}
    return {"enabled": general.get("bpmEnabled", True)}


@router.patch("/bpm-enabled")
async def update_bpm_enabled(
    body: BpmEnabledPayload,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Admin endpoint — enable or disable the BPM module.

    Also toggles is_hidden on the BusinessProcess card type and all
    relation types that touch BusinessProcess, so that cards, relations,
    and reports are properly hidden/shown across the entire platform.
    """
    await PermissionService.require_permission(db, user, "admin.settings")

    row = await _get_or_create_row(db)
    general = dict(row.general_settings or {})
    old = general.get("bpmEnabled", True)
    general["bpmEnabled"] = body.enabled
    row.general_settings = general

    # Toggle is_hidden on the BusinessProcess card type
    hide = not body.enabled
    fst_result = await db.execute(select(CardType).where(CardType.key == "BusinessProcess"))
    fst = fst_result.scalar_one_or_none()
    if fst:
        fst.is_hidden = hide

    # Toggle is_hidden on all relation types connected to BusinessProcess
    rt_result = await db.execute(
        select(RelationType).where(
            or_(
                RelationType.source_type_key == "BusinessProcess",
                RelationType.target_type_key == "BusinessProcess",
            )
        )
    )
    for rt in rt_result.scalars().all():
        rt.is_hidden = hide

    await _audit_setting(db, user, "bpm-enabled", old, general["bpmEnabled"])
    await db.commit()

    return {"ok": True}


class PpmEnabledPayload(BaseModel):
    enabled: bool


@router.get("/ppm-enabled")
async def get_ppm_enabled(db: AsyncSession = Depends(get_db)):
    """Public endpoint — returns whether the PPM module is enabled."""
    result = await db.execute(select(AppSettings).where(AppSettings.id == "default"))
    row = result.scalar_one_or_none()
    general = (row.general_settings if row else None) or {}
    return {"enabled": general.get("ppmEnabled", False)}


@router.patch("/ppm-enabled")
async def update_ppm_enabled(
    body: PpmEnabledPayload,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Admin endpoint — enable or disable the PPM module."""
    await PermissionService.require_permission(db, user, "admin.settings")

    row = await _get_or_create_row(db)
    general = dict(row.general_settings or {})
    old = general.get("ppmEnabled", False)
    general["ppmEnabled"] = body.enabled
    row.general_settings = general

    await _audit_setting(db, user, "ppm-enabled", old, general["ppmEnabled"])
    await db.commit()
    return {"ok": True}


class FileUploadsEnabledPayload(BaseModel):
    enabled: bool


@router.get("/file-uploads-enabled")
async def get_file_uploads_enabled(db: AsyncSession = Depends(get_db)):
    """Public endpoint — returns whether card file uploads are enabled."""
    result = await db.execute(select(AppSettings).where(AppSettings.id == "default"))
    row = result.scalar_one_or_none()
    general = (row.general_settings if row else None) or {}
    return {"enabled": general.get("fileUploadsEnabled", True)}


@router.patch("/file-uploads-enabled")
async def update_file_uploads_enabled(
    body: FileUploadsEnabledPayload,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Admin endpoint — enable or disable card file uploads."""
    await PermissionService.require_permission(db, user, "admin.settings")

    row = await _get_or_create_row(db)
    general = dict(row.general_settings or {})
    old = general.get("fileUploadsEnabled", True)
    general["fileUploadsEnabled"] = body.enabled
    row.general_settings = general

    await _audit_setting(db, user, "file-uploads-enabled", old, general["fileUploadsEnabled"])
    await db.commit()
    return {"ok": True}


class GrcEnabledPayload(BaseModel):
    enabled: bool


@router.get("/grc-enabled")
async def get_grc_enabled(db: AsyncSession = Depends(get_db)):
    """Public endpoint — returns whether the GRC module is enabled."""
    result = await db.execute(select(AppSettings).where(AppSettings.id == "default"))
    row = result.scalar_one_or_none()
    general = (row.general_settings if row else None) or {}
    return {"enabled": general.get("grcEnabled", True)}


@router.patch("/grc-enabled")
async def update_grc_enabled(
    body: GrcEnabledPayload,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Admin endpoint — enable or disable the GRC module (Governance, Risk, Compliance)."""
    await PermissionService.require_permission(db, user, "admin.settings")

    row = await _get_or_create_row(db)
    general = dict(row.general_settings or {})
    old = general.get("grcEnabled", True)
    general["grcEnabled"] = body.enabled
    row.general_settings = general

    await _audit_setting(db, user, "grc-enabled", old, general["grcEnabled"])
    await db.commit()
    return {"ok": True}


class SponsorButtonEnabledPayload(BaseModel):
    enabled: bool


@router.get("/sponsor-button-enabled")
async def get_sponsor_button_enabled(db: AsyncSession = Depends(get_db)):
    """Public endpoint — returns whether the Sponsor button is shown in the user menu.

    Defaults to True so existing installations keep showing it; administrators can
    hide it from the avatar menu via the admin UI. It always remains reachable from
    Admin → Settings regardless of this flag.
    """
    result = await db.execute(select(AppSettings).where(AppSettings.id == "default"))
    row = result.scalar_one_or_none()
    general = (row.general_settings if row else None) or {}
    return {"enabled": general.get("sponsorButtonEnabled", True)}


@router.patch("/sponsor-button-enabled")
async def update_sponsor_button_enabled(
    body: SponsorButtonEnabledPayload,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Admin endpoint — show or hide the Sponsor button in the user (avatar) menu."""
    await PermissionService.require_permission(db, user, "admin.settings")

    row = await _get_or_create_row(db)
    general = dict(row.general_settings or {})
    old = general.get("sponsorButtonEnabled", True)
    general["sponsorButtonEnabled"] = body.enabled
    row.general_settings = general

    await _audit_setting(db, user, "sponsor-button-enabled", old, general["sponsorButtonEnabled"])
    await db.commit()
    return {"ok": True}


class GamificationEnabledPayload(BaseModel):
    enabled: bool


@router.get("/gamification-enabled")
async def get_gamification_enabled(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Whether saves that raise a card's data-quality score play the reward animation.

    Off by default: the animated score, the flying gain and the sticky score
    bar only appear once an administrator turns them on. The value also rides
    along on ``GET /settings/bootstrap``; this read is the hook's fallback.
    """
    result = await db.execute(select(AppSettings).where(AppSettings.id == "default"))
    row = result.scalar_one_or_none()
    general = (row.general_settings if row else None) or {}
    return {"enabled": general.get("gamificationEnabled", False)}


@router.patch("/gamification-enabled")
async def update_gamification_enabled(
    body: GamificationEnabledPayload,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Admin endpoint — turn the gamified data-quality feedback on or off."""
    await PermissionService.require_permission(db, user, "admin.settings")

    row = await _get_or_create_row(db)
    general = dict(row.general_settings or {})
    old = general.get("gamificationEnabled", False)
    general["gamificationEnabled"] = body.enabled
    row.general_settings = general

    await _audit_setting(db, user, "gamification-enabled", old, general["gamificationEnabled"])
    await db.commit()
    return {"ok": True}


DiagramNotation = Literal["standard", "archimate"]
DEFAULT_DIAGRAM_NOTATION: DiagramNotation = "standard"
_DIAGRAM_NOTATIONS: frozenset[str] = frozenset({"standard", "archimate"})


def _diagram_notation(general: Mapping[str, Any]) -> str:
    """The stored default notation for new diagrams; ``"standard"`` when unset
    or when the stored value is not one this release knows."""
    value = general.get("diagramNotation")
    return value if value in _DIAGRAM_NOTATIONS else DEFAULT_DIAGRAM_NOTATION


class DiagramNotationPayload(BaseModel):
    notation: DiagramNotation


@router.get("/diagram-notation")
async def get_diagram_notation(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """The notation a new diagram starts in: ``"standard"`` (the house style,
    the default) or ``"archimate"``. Only the create dialog reads it — an
    existing diagram keeps the notation stamped in its own ``data.notation``.
    The value also rides along on ``GET /settings/bootstrap``; this read is the
    hook's fallback."""
    result = await db.execute(select(AppSettings).where(AppSettings.id == "default"))
    row = result.scalar_one_or_none()
    general = (row.general_settings if row else None) or {}
    return {"notation": _diagram_notation(general)}


@router.patch("/diagram-notation")
async def update_diagram_notation(
    body: DiagramNotationPayload,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Admin endpoint — set the default notation for new diagrams.

    The one key is merged server-side (``||``), so no other setting is read
    back or rewritten."""
    await PermissionService.require_permission(db, user, "admin.settings")

    row = await _get_or_create_row(db)
    old = _diagram_notation(row.general_settings or {})
    await db.execute(
        update(AppSettings)
        .where(AppSettings.id == "default")
        .values(
            general_settings=func.coalesce(
                AppSettings.general_settings, cast(literal({}, JSONB), JSONB)
            ).op("||")(literal({"diagramNotation": body.notation}, JSONB))
        )
        .execution_options(synchronize_session=False)
    )
    # The row in this session still holds the blob as it was read.
    db.expire(row, ["general_settings"])

    await _audit_setting(db, user, "diagram-notation", old, body.notation)
    await db.commit()
    return {"ok": True}


@router.get("/update-status")
async def get_update_status(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Cached result of the last update check, for the release-notes dialog.

    Gated on ``admin.settings`` — the same permission that decides who gets
    notified in the first place, so the endpoint cannot tell a non-admin
    anything the notification would not have. Serves only what the daily check
    already stored; it never reaches out to GitHub itself.
    """
    await PermissionService.require_permission(db, user, "admin.settings")

    from app.services.update_check import read_status

    return await read_status(db)


@router.get("/extension-store-status")
async def get_extension_store_status(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Cached result of the last extension-store check, for the Store tab.

    The daily check is otherwise completely silent — a store that refuses the
    request records the reason in the settings row and nowhere else, so an
    administrator who is not being notified has no way to tell "nothing was
    new" from "the fetch has been failing for a fortnight". Gated on
    ``admin.settings`` like its ``/update-status`` neighbour, and it serves only
    what the daily check already stored; it never reaches out to the store.
    """
    await PermissionService.require_permission(db, user, "admin.settings")

    from app.services.extension_store_check import read_status

    return await read_status(db)


@router.post("/extension-store-check")
async def run_extension_store_check_now(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Run the extension-store check immediately and report what it found.

    Without this, verifying the daily check means waiting up to a day and then
    inferring the result from whether a notification turned up — which cannot
    distinguish "nothing was new" from "the fetch is failing".

    Same three phases as the daily loop, over this request's session rather
    than sessions of its own: read the toggle, hand the connection back, fetch
    holding nothing, reopen for the writes. It is spelled out here rather than
    delegated because a helper must never commit a session it was handed, and
    the loop's entry point owns sessions this request does not have. Honours
    the notices toggle, so a switched-off instance makes no outbound request
    here any more than it does on the timer.
    """
    await PermissionService.require_permission(db, user, "admin.settings")

    from app.services.extension_store_check import (
        deliver_digests,
        extension_notices_enabled,
        read_status,
        record_notified,
        record_result,
    )
    from app.services.extensions.store_catalog import fetch_store_catalog_safe

    base_url = app_config.EXTENSION_STORE_URL.strip()
    if not base_url:
        return {"configured": False}
    if not await extension_notices_enabled(db):
        # Off means off: the toggle governs the outbound request, not just the
        # bell, so the on-demand path honours it exactly as the timer does.
        return {"configured": True, "disabled": True}

    # Same three-phase shape as the daily loop, on this request's session
    # instead of its own: read, hand the connection back, fetch holding
    # nothing, then reopen for the writes. The commit is what releases the
    # connection — ``get_db`` is a yield-dependency, so without it the
    # permission check's connection stays checked out for the whole round-trip
    # to the store.
    await db.commit()
    items, error = await fetch_store_catalog_safe(base_url)

    digests = await record_result(db, items=items, error=error)
    # Commit before delivering for the same reason as above: the send ends in
    # an SMTP handshake per emailed administrator and must not sit on this
    # request's pooled connection.
    await db.commit()
    created = await deliver_digests(digests)
    if created:
        await record_notified(db, created)
        await db.commit()
    status = await read_status(db)

    return {
        "configured": True,
        "disabled": False,
        "new": status["last_new"],
        "updates": status["last_updates"],
        "notified": created,
        "error": status["error"],
        "checked_at": status["checked_at"],
    }


@router.get("/whats-new")
async def get_whats_new(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Changelog for the versions this instance was last upgraded across.

    Authenticated but **not** permission-gated, unlike ``/update-status``:
    every active user is notified when the app is updated, so every one of them
    has to be able to read what changed. A changelog is public information —
    the same text is on the project's releases page.

    Served from the changelog bundled in the image, so it needs no network and
    answers identically on an air-gapped install.
    """
    from app.services.upgrade_announce import read_whats_new

    return await read_whats_new(db)


@router.get("/release-notes")
async def get_release_notes(
    version: str | None = None,
    from_version: str | None = None,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Release notes for one specific version, as a notification announced it.

    ``/whats-new`` answers "what changed in the most recent upgrade?" — right
    for the newest notification and wrong for every older one still sitting in
    the bell. This takes the versions off the notification itself, so a notice
    from six releases ago still opens its own notes.

    Authenticated but **not** permission-gated, on the same reasoning as
    ``/whats-new``: every user is told when the app is updated, so every user
    has to be able to read the changelog, which is public information anyway.
    The one privileged ingredient is narrower — the cached GitHub body for a
    release this instance has *not* installed is readable only by holders of
    ``admin.settings``, matching ``/update-status``, since they are also the
    only people who ever receive an update-available notification. None of that
    endpoint's operational state (``checked_at``, ``error``, ``enabled``) is
    exposed here.
    """
    from app.services.release_notes import resolve_release_notes, valid_version

    # Reject junk before it reaches the lenient version parser.
    for value in (version, from_version):
        if value is not None and not valid_version(value):
            raise HTTPException(status_code=422, detail="Invalid version")

    allow_cached_github = await PermissionService.check_permission(db, user, "admin.settings")

    return await resolve_release_notes(
        db,
        version=version,
        from_version=from_version,
        allow_cached_github=allow_cached_github,
    )


class AnnounceUpgradesEnabledPayload(BaseModel):
    enabled: bool


@router.patch("/announce-upgrades-enabled")
async def update_announce_upgrades_enabled(
    body: AnnounceUpgradesEnabledPayload,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Admin endpoint — announce upgrades to all users, or keep them silent.

    Switching it off does not suppress a *pending* announcement retroactively:
    the version marker still advances on every boot, so re-enabling this later
    announces the next upgrade rather than replaying an old one.
    """
    await PermissionService.require_permission(db, user, "admin.settings")

    row = await _get_or_create_row(db)
    general = dict(row.general_settings or {})
    old = general.get("announceUpgradesEnabled", True)
    general["announceUpgradesEnabled"] = body.enabled
    row.general_settings = general

    await _audit_setting(
        db, user, "announce-upgrades-enabled", old, general["announceUpgradesEnabled"]
    )
    await db.commit()
    return {"ok": True}


class UpdateCheckEnabledPayload(BaseModel):
    enabled: bool


@router.patch("/update-check-enabled")
async def update_update_check_enabled(
    body: UpdateCheckEnabledPayload,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Admin endpoint — enable or disable the daily "newer release available" check.

    Turning it off stops the outbound request to GitHub entirely (the flag is
    read before the fetch), which is what an egress-restricted or air-gapped
    install wants. The current value rides along on ``GET /settings/bootstrap``
    rather than getting its own endpoint — only the admin page reads it.
    """
    await PermissionService.require_permission(db, user, "admin.settings")

    row = await _get_or_create_row(db)
    general = dict(row.general_settings or {})
    old = general.get("updateCheckEnabled", True)
    general["updateCheckEnabled"] = body.enabled
    row.general_settings = general

    await _audit_setting(db, user, "update-check-enabled", old, general["updateCheckEnabled"])
    await db.commit()
    return {"ok": True}


class ExtensionNoticesEnabledPayload(BaseModel):
    enabled: bool


@router.patch("/extension-notices-enabled")
async def update_extension_notices_enabled(
    body: ExtensionNoticesEnabledPayload,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Admin endpoint — enable or disable the daily extension-store check.

    Turning it off stops the outbound request to the store entirely (the flag is
    read before the fetch), which is what an egress-restricted or air-gapped
    install wants. Gated on ``admin.settings`` like its two neighbours: who owns
    the switch for outbound traffic is a separate question from who receives the
    resulting notifications (``admin.manage_extensions``).
    """
    await PermissionService.require_permission(db, user, "admin.settings")

    row = await _get_or_create_row(db)
    general = dict(row.general_settings or {})
    old = general.get("extensionNoticesEnabled", True)
    general["extensionNoticesEnabled"] = body.enabled
    row.general_settings = general

    await _audit_setting(
        db, user, "extension-notices-enabled", old, general["extensionNoticesEnabled"]
    )
    await db.commit()
    return {"ok": True}


class SeparateApproverPayload(BaseModel):
    enabled: bool


@router.get("/bpm-separate-approver")
async def get_bpm_separate_approver(db: AsyncSession = Depends(get_db)):
    """Public endpoint — whether a process flow needs a second person to approve it.

    Off by default so upgrading changes nothing for a team where one person both
    submits and approves; regulated instances turn it on deliberately.
    """
    result = await db.execute(select(AppSettings).where(AppSettings.id == "default"))
    row = result.scalar_one_or_none()
    general = (row.general_settings if row else None) or {}
    return {"enabled": general.get("bpmRequireSeparateApprover", False)}


@router.patch("/bpm-separate-approver")
async def update_bpm_separate_approver(
    body: SeparateApproverPayload,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Admin endpoint — require a separate approver for BPMN flow revisions."""
    await PermissionService.require_permission(db, user, "admin.settings")

    row = await _get_or_create_row(db)
    general = dict(row.general_settings or {})
    old = general.get("bpmRequireSeparateApprover", False)
    general["bpmRequireSeparateApprover"] = body.enabled
    row.general_settings = general

    await _audit_setting(
        db, user, "bpm-separate-approver", old, general["bpmRequireSeparateApprover"]
    )
    await db.commit()
    return {"ok": True}


class TurboLensEnabledPayload(BaseModel):
    enabled: bool


@router.get("/turbolens-enabled")
async def get_turbolens_enabled(db: AsyncSession = Depends(get_db)):
    """Public endpoint — returns whether the TurboLens module is enabled.

    Defaults to True so existing installations keep their previous behaviour;
    administrators can opt out via the admin UI.
    """
    result = await db.execute(select(AppSettings).where(AppSettings.id == "default"))
    row = result.scalar_one_or_none()
    general = (row.general_settings if row else None) or {}
    return {"enabled": general.get("turboLensEnabled", True)}


@router.patch("/turbolens-enabled")
async def update_turbolens_enabled(
    body: TurboLensEnabledPayload,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Admin endpoint — enable or disable the TurboLens module."""
    await PermissionService.require_permission(db, user, "admin.settings")

    row = await _get_or_create_row(db)
    general = dict(row.general_settings or {})
    old = general.get("turboLensEnabled", True)
    general["turboLensEnabled"] = body.enabled
    row.general_settings = general

    await _audit_setting(db, user, "turbolens-enabled", old, general["turboLensEnabled"])
    await db.commit()
    return {"ok": True}


@router.get("/bpm-row-order")
async def get_bpm_row_order(db: AsyncSession = Depends(get_db)):
    """Public endpoint — returns the configured BPM process type row order."""
    result = await db.execute(select(AppSettings).where(AppSettings.id == "default"))
    row = result.scalar_one_or_none()
    general = (row.general_settings if row else None) or {}
    return {"row_order": general.get("bpmRowOrder", ["management", "core", "support"])}


@router.patch("/bpm-row-order")
async def update_bpm_row_order(
    body: BpmRowOrderPayload,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Admin endpoint — set BPM process type row display order."""
    await PermissionService.require_permission(db, user, "admin.settings")

    row = await _get_or_create_row(db)
    general = dict(row.general_settings or {})
    old = general.get("bpmRowOrder", ["management", "core", "support"])
    general["bpmRowOrder"] = body.row_order
    row.general_settings = general
    await _audit_setting(db, user, "bpm-row-order", old, general["bpmRowOrder"])
    await db.commit()

    return {"ok": True}


# ---------------------------------------------------------------------------
# Fiscal Year Start
# ---------------------------------------------------------------------------


class FiscalYearStartPayload(BaseModel):
    month: int  # 1-12 (January = 1)


@router.get("/fiscal-year-start")
async def get_fiscal_year_start(db: AsyncSession = Depends(get_db)):
    """Public endpoint — returns the fiscal year start month (1-12)."""
    result = await db.execute(select(AppSettings).where(AppSettings.id == "default"))
    row = result.scalar_one_or_none()
    general = (row.general_settings if row else None) or {}
    return {"month": general.get("fiscalYearStart", 1)}


@router.patch("/fiscal-year-start")
async def update_fiscal_year_start(
    body: FiscalYearStartPayload,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Admin endpoint — set the fiscal year start month (1-12)."""
    await PermissionService.require_permission(db, user, "admin.settings")
    if body.month < 1 or body.month > 12:
        raise HTTPException(status_code=422, detail="Month must be between 1 and 12")

    row = await _get_or_create_row(db)
    general = dict(row.general_settings or {})
    old = general.get("fiscalYearStart", 1)
    general["fiscalYearStart"] = body.month
    row.general_settings = general
    await _audit_setting(db, user, "fiscal-year-start", old, general["fiscalYearStart"])
    await db.commit()

    return {"month": body.month}


# ---------------------------------------------------------------------------
# Lifecycle phase help
# ---------------------------------------------------------------------------


class LifecyclePhaseHelpPayload(BaseModel):
    # {phase: {locale: text}} — phases are the five fixed lifecycle keys.
    phases: dict[str, dict[str, str]]


@router.get("/lifecycle-phase-help")
async def get_lifecycle_phase_help(
    db: AsyncSession = Depends(get_db),
    _user: User = Depends(get_current_user),
):
    """The admin-written help text of each lifecycle phase.

    Signed-in only: nothing before sign-in shows a lifecycle. ``/bootstrap``
    carries the same map, so this is the refresh path after an admin edit.
    """
    result = await db.execute(select(AppSettings).where(AppSettings.id == "default"))
    row = result.scalar_one_or_none()
    general = (row.general_settings if row else None) or {}
    return {"phases": lifecycle_phase_help.read_phase_help(general)}


@router.patch("/lifecycle-phase-help")
async def update_lifecycle_phase_help(
    body: LifecyclePhaseHelpPayload,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Admin endpoint — replace the lifecycle phase help texts.

    Gated on ``admin.metamodel``: what a phase means is metamodel
    configuration, edited under Admin → Metamodel.
    """
    await PermissionService.require_permission(db, user, "admin.metamodel")
    try:
        phases = lifecycle_phase_help.normalize_phase_help(body.phases, SUPPORTED_LOCALES)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    row = await _get_or_create_row(db)
    general = dict(row.general_settings or {})
    old = lifecycle_phase_help.read_phase_help(general)
    general[lifecycle_phase_help.SETTING_KEY] = phases
    row.general_settings = general
    await _audit_setting(
        db,
        user,
        "lifecycle-phase-help",
        lifecycle_phase_help.audit_view(old),
        lifecycle_phase_help.audit_view(phases),
    )
    await db.commit()

    return {"phases": phases}


class ArchiveRetentionPayload(BaseModel):
    days: int  # number of days to keep archived cards; 0 = keep indefinitely


@router.get("/archive-retention-days")
async def get_archive_retention_days(db: AsyncSession = Depends(get_db)):
    """Public endpoint — days an archived card is kept before auto-purge.

    ``0`` means archived cards are kept indefinitely (auto-purge disabled).
    """
    result = await db.execute(select(AppSettings).where(AppSettings.id == "default"))
    row = result.scalar_one_or_none()
    general = (row.general_settings if row else None) or {}
    return {"days": general.get("archiveRetentionDays", DEFAULT_ARCHIVE_RETENTION_DAYS)}


@router.patch("/archive-retention-days")
async def update_archive_retention_days(
    body: ArchiveRetentionPayload,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Admin endpoint — set how long archived cards are kept before auto-purge.

    ``0`` disables auto-purge so archived cards (and their history) are kept
    indefinitely. The hourly purge loop re-reads this value each cycle, so the
    change takes effect without a restart.
    """
    await PermissionService.require_permission(db, user, "admin.settings")
    if body.days < 0 or body.days > MAX_ARCHIVE_RETENTION_DAYS:
        raise HTTPException(
            status_code=422,
            detail=f"Days must be between 0 and {MAX_ARCHIVE_RETENTION_DAYS}",
        )

    row = await _get_or_create_row(db)
    general = dict(row.general_settings or {})
    old = general.get("archiveRetentionDays", DEFAULT_ARCHIVE_RETENTION_DAYS)
    general["archiveRetentionDays"] = body.days
    row.general_settings = general
    await _audit_setting(db, user, "archive-retention-days", old, general["archiveRetentionDays"])
    await db.commit()

    return {"days": body.days}


class AuditLogRetentionPayload(BaseModel):
    days: int  # days to keep security & admin audit log rows; 0 = keep forever


@router.get("/audit-log-retention-days")
async def get_audit_log_retention_days(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Days a security & admin audit log row is kept before the daily purge.

    ``0`` means rows are kept forever.
    """
    result = await db.execute(select(AppSettings).where(AppSettings.id == "default"))
    row = result.scalar_one_or_none()
    general = (row.general_settings if row else None) or {}
    return {"days": audit_log.retention_days(general)}


@router.patch("/audit-log-retention-days")
async def update_audit_log_retention_days(
    body: AuditLogRetentionPayload,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Admin endpoint — set how long security & admin audit log rows are kept.

    ``0`` disables the purge. The daily purge re-reads the value on every run,
    so the change takes effect without a restart.
    """
    await PermissionService.require_permission(db, user, "admin.settings")
    if body.days < 0 or body.days > MAX_AUDIT_LOG_RETENTION_DAYS:
        raise HTTPException(
            status_code=422,
            detail=f"Days must be between 0 and {MAX_AUDIT_LOG_RETENTION_DAYS}",
        )

    row = await _get_or_create_row(db)
    general = dict(row.general_settings or {})
    old = audit_log.retention_days(general)
    general[audit_log.RETENTION_SETTING_KEY] = body.days
    row.general_settings = general
    await _audit_setting(db, user, "audit-log-retention-days", old, body.days)
    await db.commit()

    return {"days": body.days}


# ---------------------------------------------------------------------------
# Logo endpoints
# ---------------------------------------------------------------------------


@router.get("/logo")
async def get_logo(db: AsyncSession = Depends(get_db)):
    """Public endpoint — returns the current logo (custom or default)."""
    # `custom_logo` is deferred on the model; select the two columns directly
    # rather than loading the ORM row, so this is the only settings read that
    # transfers the blob.
    row = (
        await db.execute(
            select(AppSettings.custom_logo, AppSettings.custom_logo_mime).where(
                AppSettings.id == "default"
            )
        )
    ).one_or_none()

    if row and row.custom_logo:
        return Response(
            content=row.custom_logo,
            media_type=row.custom_logo_mime or "image/png",
            headers={"Cache-Control": "public, max-age=300"},
        )

    # No custom logo — redirect to the static default in frontend/public/.
    # Cache the redirect itself so browsers don't re-do this round-trip on
    # every page nav (the static target is cached separately by nginx).
    return RedirectResponse(
        url="/logo.png",
        status_code=302,
        headers={"Cache-Control": "public, max-age=300"},
    )


@router.get("/favicon")
async def get_favicon(db: AsyncSession = Depends(get_db)):
    """Public endpoint — returns the current favicon.

    Priority: custom favicon → default favicon.
    """
    # Column-level select — see get_logo above.
    row = (
        await db.execute(
            select(AppSettings.custom_favicon, AppSettings.custom_favicon_mime).where(
                AppSettings.id == "default"
            )
        )
    ).one_or_none()

    if row and row.custom_favicon:
        return Response(
            content=row.custom_favicon,
            media_type=row.custom_favicon_mime or "image/png",
            headers={"Cache-Control": "public, max-age=300"},
        )

    # No custom favicon — redirect to the static default in frontend/public/.
    # Same Cache-Control treatment as the logo redirect above.
    return RedirectResponse(
        url="/favicon.png",
        status_code=302,
        headers={"Cache-Control": "public, max-age=300"},
    )


@router.get("/logo/info")
async def get_logo_info(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Admin endpoint — returns metadata about the current logo."""
    await PermissionService.require_permission(db, user, "admin.settings")
    # Ask Postgres whether the blob is there instead of fetching it to call
    # bool() on it — this endpoint only ever needed the answer, not the bytes.
    row = (
        await db.execute(
            select(
                AppSettings.custom_logo.is_not(None).label("has_custom"),
                AppSettings.custom_logo_mime,
            ).where(AppSettings.id == "default")
        )
    ).one_or_none()

    has_custom = bool(row and row.has_custom)
    return {
        "has_custom_logo": has_custom,
        "mime_type": (row.custom_logo_mime if has_custom else "image/png"),
    }


@router.post("/logo")
async def upload_logo(
    file: UploadFile = File(...),
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Admin endpoint — upload a custom logo."""
    await PermissionService.require_permission(db, user, "admin.settings")

    content_type = file.content_type or ""
    if content_type not in ALLOWED_LOGO_MIMES:
        raise HTTPException(
            400,
            f"Unsupported file type: {content_type}. Allowed: PNG, JPEG, WebP, GIF.",
        )

    data = await file.read()
    if len(data) > MAX_LOGO_SIZE:
        raise HTTPException(400, f"Logo must be under {MAX_LOGO_SIZE // (1024 * 1024)} MB.")

    row = await _get_or_create_row(db)
    had_custom = row.custom_logo_mime is not None
    row.custom_logo = data
    row.custom_logo_mime = content_type
    await _audit_image(
        db, user, "logo", had_custom=had_custom, mime=content_type, size_bytes=len(data)
    )
    await db.commit()

    return {"ok": True}


@router.delete("/logo")
async def reset_logo(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Admin endpoint — reset to the default logo."""
    await PermissionService.require_permission(db, user, "admin.settings")

    row = await _get_or_create_row(db)
    had_custom = row.custom_logo_mime is not None
    row.custom_logo = None
    row.custom_logo_mime = None
    await _audit_image(db, user, "logo", had_custom=had_custom)
    await db.commit()

    return {"ok": True}


# ---------------------------------------------------------------------------
# Favicon endpoints
# ---------------------------------------------------------------------------


@router.get("/favicon/info")
async def get_favicon_info(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Admin endpoint — returns metadata about the current favicon."""
    await PermissionService.require_permission(db, user, "admin.settings")
    # Presence check in SQL — see get_logo_info above.
    row = (
        await db.execute(
            select(
                AppSettings.custom_favicon.is_not(None).label("has_custom"),
                AppSettings.custom_favicon_mime,
            ).where(AppSettings.id == "default")
        )
    ).one_or_none()

    has_custom = bool(row and row.has_custom)
    return {
        "has_custom_favicon": has_custom,
        "mime_type": (row.custom_favicon_mime if has_custom else "image/png"),
    }


@router.post("/favicon")
async def upload_favicon(
    file: UploadFile = File(...),
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Admin endpoint — upload a custom favicon."""
    await PermissionService.require_permission(db, user, "admin.settings")

    content_type = file.content_type or ""
    if content_type not in ALLOWED_LOGO_MIMES:
        raise HTTPException(
            400,
            f"Unsupported file type: {content_type}. Allowed: PNG, JPEG, WebP, GIF.",
        )

    data = await file.read()
    if len(data) > MAX_LOGO_SIZE:
        raise HTTPException(400, f"Favicon must be under {MAX_LOGO_SIZE // (1024 * 1024)} MB.")

    row = await _get_or_create_row(db)
    had_custom = row.custom_favicon_mime is not None
    row.custom_favicon = data
    row.custom_favicon_mime = content_type
    await _audit_image(
        db, user, "favicon", had_custom=had_custom, mime=content_type, size_bytes=len(data)
    )
    await db.commit()

    return {"ok": True}


@router.delete("/favicon")
async def reset_favicon(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Admin endpoint — reset to the default favicon."""
    await PermissionService.require_permission(db, user, "admin.settings")

    row = await _get_or_create_row(db)
    had_custom = row.custom_favicon_mime is not None
    row.custom_favicon = None
    row.custom_favicon_mime = None
    await _audit_image(db, user, "favicon", had_custom=had_custom)
    await db.commit()

    return {"ok": True}


# ---------------------------------------------------------------------------
# SSO / Entra ID endpoints
# ---------------------------------------------------------------------------


@router.get("/sso")
async def get_sso_settings(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Admin endpoint — get SSO configuration."""
    await PermissionService.require_permission(db, user, "admin.settings")
    row = await _get_or_create_row(db)
    await db.commit()
    general = row.general_settings or {}
    sso = general.get("sso", {})
    return {
        "enabled": sso.get("enabled", False),
        "provider": sso.get("provider", "microsoft"),
        "client_id": sso.get("client_id", ""),
        "client_secret": "••••••••" if sso.get("client_secret") else "",
        "tenant_id": sso.get("tenant_id", "organizations"),
        "domain": sso.get("domain", ""),
        "issuer_url": sso.get("issuer_url", ""),
        "authorization_endpoint": sso.get("authorization_endpoint", ""),
        "token_endpoint": sso.get("token_endpoint", ""),
        "jwks_uri": sso.get("jwks_uri", ""),
        "role_claim": directory_roles.role_claim(sso),
        "role_map": directory_roles.normalise_role_map(sso.get("role_map")),
        "extra_scopes": sso.get("extra_scopes") or "",
    }


# The directory role-mapping keys of ``general_settings["sso"]``, applied only
# when the caller sends them (``SsoSettingsPayload``).
SSO_ROLE_MAPPING_FIELDS = ("role_claim", "role_map", "extra_scopes")


async def _apply_sso_role_mapping(
    db: AsyncSession, body: SsoSettingsPayload, stored: dict[str, Any], sso: dict[str, Any]
) -> None:
    """Apply the role-mapping fields the caller sent onto ``sso``, or raise 400.

    ``stored`` is the SSO block before this save and ``sso`` the block with the
    request's other fields already applied, so the checks judge the settings as
    they will be. An empty value is not written over a key that was never set,
    so a save that leaves the feature off records no change. Never commits.
    """
    sent = body.model_fields_set
    try:
        if "role_claim" in sent:
            _set_sso_key(sso, "role_claim", (body.role_claim or "").strip())
        if "extra_scopes" in sent:
            _set_sso_key(
                sso, "extra_scopes", directory_roles.validate_scopes(body.extra_scopes or "")
            )
        if "role_map" in sent:
            rows = directory_roles.validate_role_map(
                row.model_dump() for row in body.role_map or []
            )
            await _check_role_map_targets(db, rows, stored.get("role_map"))
            _set_sso_key(sso, "role_map", rows)
        directory_roles.check_role_map_config(
            provider=sso.get("provider"),
            tenant_id=sso.get("tenant_id"),
            claim=directory_roles.role_claim(sso),
            rows=directory_roles.normalise_role_map(sso.get("role_map")),
        )
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from exc


def _set_sso_key(sso: dict[str, Any], key: str, value: Any) -> None:
    """``sso[key] = value``, except an empty value over a key never set."""
    if value or key in sso:
        sso[key] = value


async def _check_role_map_targets(
    db: AsyncSession, rows: list[dict[str, str]], stored: Any
) -> None:
    """``ValueError`` when a new or changed row names a role that does not exist
    or is archived (``directory_roles.roles_to_check``)."""
    wanted = directory_roles.roles_to_check(rows, stored)
    if not wanted:
        return
    result = await db.execute(select(Role.key, Role.is_archived).where(Role.key.in_(wanted)))
    live = {key for key, archived in result.all() if not archived}
    for key in wanted:
        if key not in live:
            raise ValueError(
                f"The role map names the role '{key}', which does not exist or is archived."
            )


async def _sso_audit_shape(db: AsyncSession, sso: Mapping[str, Any]) -> dict[str, Any]:
    """A copy of the SSO block an audit row can hold: ``role_map`` as a flat list
    of ``"value → Role label"`` strings (a list of objects is not a flat value,
    and a role is named by its label). Unchanged when there is no ``role_map``."""
    shaped = dict(sso)
    if "role_map" not in shaped:
        return shaped
    rows = directory_roles.normalise_role_map(shaped["role_map"])
    labels = await audit_labels.role_labels(db, [row["role"] for row in rows])
    shaped["role_map"] = [
        f"{row['value']} → {labels.get(row['role'], row['role'])}" for row in rows
    ]
    return shaped


@router.patch("/sso")
async def update_sso_settings(
    body: SsoSettingsPayload,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Admin endpoint — update SSO configuration."""
    await PermissionService.require_permission(db, user, "admin.settings")

    row = await _get_or_create_row(db)
    general = dict(row.general_settings or {})
    old = dict(general.get("sso", {}))
    sso = dict(old)

    payload = body.model_dump(exclude=set(SSO_ROLE_MAPPING_FIELDS))

    # Validate provider
    valid_providers = {"microsoft", "google", "okta", "oidc"}
    if payload.get("provider") and payload["provider"] not in valid_providers:
        opts = ", ".join(valid_providers)
        raise HTTPException(400, f"Invalid SSO provider: {opts}")

    # Only overwrite client_secret if the caller sends a real value
    if payload.get("client_secret") in ("", "••••••••"):
        payload.pop("client_secret", None)
    elif payload.get("client_secret"):
        payload["client_secret"] = encrypt_value(payload["client_secret"])

    sso.update(payload)
    await _apply_sso_role_mapping(db, body, old, sso)
    # Mapping a directory group onto a role hands that role out at every sign-in,
    # so changing the claim or the map is user management too: a custom role with
    # ``admin.settings`` alone could otherwise map its own group onto ``admin``.
    if directory_roles.role_mapping_changed(old, sso):
        await PermissionService.require_permission(db, user, "admin.users")
    general["sso"] = sso
    row.general_settings = general
    await _audit_setting(
        db, user, "sso", await _sso_audit_shape(db, old), await _sso_audit_shape(db, sso)
    )
    await db.commit()

    return {"ok": True}


@router.get("/sso/status")
async def get_sso_status(db: AsyncSession = Depends(get_db)):
    """Public endpoint — returns whether SSO is enabled (no secrets exposed)."""
    result = await db.execute(select(AppSettings).where(AppSettings.id == "default"))
    row = result.scalar_one_or_none()
    general = (row.general_settings if row else None) or {}
    sso = general.get("sso", {})
    return {"enabled": sso.get("enabled", False)}


# ---------------------------------------------------------------------------
# Self-registration toggle
# ---------------------------------------------------------------------------


class RegistrationPayload(BaseModel):
    enabled: bool


@router.get("/registration")
async def get_registration_settings(db: AsyncSession = Depends(get_db)):
    """Public endpoint — returns whether self-registration is enabled."""
    result = await db.execute(select(AppSettings).where(AppSettings.id == "default"))
    row = result.scalar_one_or_none()
    general = (row.general_settings if row else None) or {}
    return {"enabled": general.get("registrationEnabled", True)}


@router.patch("/registration")
async def update_registration_settings(
    body: RegistrationPayload,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Admin endpoint — enable or disable self-registration."""
    await PermissionService.require_permission(db, user, "admin.settings")

    row = await _get_or_create_row(db)
    general = dict(row.general_settings or {})
    old = general.get("registrationEnabled", True)
    general["registrationEnabled"] = body.enabled
    row.general_settings = general
    await _audit_setting(db, user, "registration", old, general["registrationEnabled"])
    await db.commit()

    return {"ok": True}


# ---------------------------------------------------------------------------
# Enabled locales
# ---------------------------------------------------------------------------

# ---------------------------------------------------------------------------
# AI settings
# ---------------------------------------------------------------------------


_AI_KEY_MASK = "\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022"
_VALID_PROVIDER_TYPES = {"ollama", "openai", "azure_openai", "anthropic", "bedrock"}


class AiSettingsPayload(BaseModel):
    enabled: bool = False
    provider_type: str = "ollama"
    provider_url: str = ""
    api_key: str = ""
    model: str = ""
    api_version: str = DEFAULT_AZURE_API_VERSION
    search_provider: str = "duckduckgo"
    search_url: str = ""
    enabled_types: list[str] = []
    portfolio_insights_enabled: bool = False


def _migrate_ai_cfg(ai: dict) -> dict:
    """Ensure legacy AI config has the new split fields."""
    # Old structure stored a single "enabled" that controlled descriptions.
    # New structure keeps "enabled" for descriptions and adds
    # "portfolioInsightsEnabled" for portfolio insights.
    if "portfolioInsightsEnabled" not in ai:
        ai["portfolioInsightsEnabled"] = False
    return ai


@router.get("/ai")
async def get_ai_settings(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Admin endpoint — get AI configuration."""
    await PermissionService.require_permission(db, user, "admin.settings")
    row = await _get_or_create_row(db)
    await db.commit()
    general = row.general_settings or {}
    ai = _migrate_ai_cfg(general.get("ai", {}))
    api_key_stored = ai.get("apiKey", "")
    return {
        "enabled": ai.get("enabled", False),
        "provider_type": ai.get("providerType", "ollama"),
        "provider_url": ai.get("providerUrl", ""),
        "api_key": _AI_KEY_MASK if api_key_stored else "",
        "model": ai.get("model", ""),
        "api_version": ai.get("apiVersion", DEFAULT_AZURE_API_VERSION),
        "search_provider": ai.get("searchProvider", "duckduckgo"),
        "search_url": ai.get("searchUrl", ""),
        "enabled_types": ai.get("enabledTypes", []),
        "portfolio_insights_enabled": ai.get("portfolioInsightsEnabled", False),
    }


@router.patch("/ai")
async def update_ai_settings(
    body: AiSettingsPayload,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Admin endpoint — update AI configuration."""
    await PermissionService.require_permission(db, user, "admin.settings")

    provider_type = body.provider_type
    if provider_type not in _VALID_PROVIDER_TYPES:
        raise HTTPException(
            400,
            f"Invalid provider_type '{provider_type}'. "
            f"Must be one of: {', '.join(sorted(_VALID_PROVIDER_TYPES))}",
        )

    # Bedrock stores the AWS region in the shared providerUrl slot (the UI
    # labels that field "AWS Region"), so validate it here rather than letting
    # the AWS SDK reject it on the first call. Checked before the key is
    # encrypted below so an unusable configuration is never stored.
    if provider_type == "bedrock":
        region = body.provider_url.strip()
        if not region:
            raise HTTPException(
                400,
                "AWS region is required for Amazon Bedrock (e.g. eu-central-1).",
            )
        if not is_valid_region(region):
            raise HTTPException(
                400,
                f"'{region}' is not a valid AWS region (e.g. eu-central-1).",
            )
        supplied_key = body.api_key
        if supplied_key and supplied_key != _AI_KEY_MASK and ":" not in supplied_key:
            raise HTTPException(
                400,
                "Bedrock credentials must be ACCESS_KEY_ID:SECRET_ACCESS_KEY, or leave "
                "the field empty to use the IAM role of the container.",
            )

    row = await _get_or_create_row(db)
    general = dict(row.general_settings or {})
    prev_ai = general.get("ai", {})

    # Encrypt API key (preserve existing if masked or empty)
    new_api_key = body.api_key
    if new_api_key == _AI_KEY_MASK or (not new_api_key and prev_ai.get("apiKey")):
        encrypted_key = prev_ai.get("apiKey", "")
    elif new_api_key:
        encrypted_key = encrypt_value(new_api_key)
    else:
        encrypted_key = ""

    # Default Anthropic URL if not provided
    provider_url = body.provider_url
    if provider_type == "anthropic" and not provider_url:
        provider_url = "https://api.anthropic.com"

    # For bedrock, providerUrl holds the AWS region (validated above).
    if provider_type == "bedrock":
        provider_url = provider_url.strip()

    # Azure requires a provider URL
    if provider_type == "azure_openai" and not provider_url:
        raise HTTPException(
            400,
            "Provider URL is required for Azure Hosted OpenAI "
            "(e.g. https://your-resource.openai.azure.com).",
        )

    general["ai"] = {
        "enabled": body.enabled,
        "providerType": provider_type,
        "providerUrl": provider_url,
        "apiKey": encrypted_key,
        "model": body.model,
        "apiVersion": body.api_version if provider_type == "azure_openai" else "",
        "searchProvider": "duckduckgo",
        "searchUrl": "",
        "enabledTypes": body.enabled_types,
        "portfolioInsightsEnabled": body.portfolio_insights_enabled,
    }
    row.general_settings = general
    # The enabled card types are named by label, the way the AI settings list them.
    audit_old, audit_new = dict(prev_ai), dict(general["ai"])
    for side in (audit_old, audit_new):
        if isinstance(side.get("enabledTypes"), list):
            side["enabledTypes"] = await _type_labels(db, side["enabledTypes"])
    await _audit_setting(db, user, "ai", audit_old, audit_new)
    await db.commit()

    return {"ok": True}


@router.post("/ai/test")
async def test_ai_connection(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Admin endpoint — test connectivity to the AI provider."""
    import httpx as _httpx

    from app.services.ai_service import check_provider_connection

    await PermissionService.require_permission(db, user, "admin.settings")

    row = await _get_or_create_row(db)
    await db.commit()
    general = row.general_settings or {}
    ai = general.get("ai", {})
    provider_type = ai.get("providerType", "ollama")
    provider_url = ai.get("providerUrl", "")
    model = ai.get("model", "")
    encrypted_key = ai.get("apiKey", "")

    if provider_type == "bedrock" and not provider_url:
        raise HTTPException(400, "AWS region is required for Amazon Bedrock.")

    if not provider_url and provider_type not in ("anthropic", "azure_openai"):
        raise HTTPException(400, "AI provider URL is not configured.")

    # Use default Anthropic URL if not set
    if provider_type == "anthropic" and not provider_url:
        provider_url = "https://api.anthropic.com"

    if provider_type == "azure_openai" and not provider_url:
        raise HTTPException(
            400,
            "Provider URL is required for Azure Hosted OpenAI.",
        )

    # Decrypt API key for the test
    api_key = decrypt_value(encrypted_key) if encrypted_key else ""

    if provider_type in ("openai", "azure_openai", "anthropic") and not api_key:
        raise HTTPException(400, "API key is required for commercial LLM providers.")

    api_version = ai.get("apiVersion", DEFAULT_AZURE_API_VERSION)

    try:
        result = await check_provider_connection(
            provider_url=provider_url,
            provider_type=provider_type,
            api_key=api_key,
            model=model,
            api_version=api_version,
        )
    except _httpx.HTTPError as exc:
        raise HTTPException(502, str(exc)) from exc

    return result


SUPPORTED_LOCALES = ["en", "de", "fr", "es", "it", "pt", "zh", "ru", "da", "ar"]


class EnabledLocalesPayload(BaseModel):
    locales: list[str]


@router.get("/enabled-locales")
async def get_enabled_locales(db: AsyncSession = Depends(get_db)):
    """Public endpoint — returns which locales are enabled (defaults to all)."""
    result = await db.execute(select(AppSettings).where(AppSettings.id == "default"))
    row = result.scalar_one_or_none()
    general = (row.general_settings if row else None) or {}
    locales = general.get("enabledLocales", SUPPORTED_LOCALES)
    return {"locales": locales}


@router.patch("/enabled-locales")
async def update_enabled_locales(
    body: EnabledLocalesPayload,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Admin endpoint — set which locales are available to users."""
    await PermissionService.require_permission(db, user, "admin.settings")

    # Validate — must be a subset of supported locales, at least one
    valid = [loc for loc in body.locales if loc in SUPPORTED_LOCALES]
    if not valid:
        raise HTTPException(status_code=400, detail="At least one valid locale is required.")

    row = await _get_or_create_row(db)
    general = dict(row.general_settings or {})
    old = general.get("enabledLocales", SUPPORTED_LOCALES)
    general["enabledLocales"] = valid
    row.general_settings = general
    await _audit_setting(
        db,
        user,
        "enabled-locales",
        items=audit_changes.list_items(
            old,
            general["enabledLocales"],
            kind_added="locale.enabled",
            kind_removed="locale.disabled",
            arg="locale",
        ),
    )
    await db.commit()

    return {"locales": valid}


# ---------------------------------------------------------------------------
# MCP integration settings
# ---------------------------------------------------------------------------


class McpSettingsPayload(BaseModel):
    enabled: bool = False


@router.get("/mcp")
async def get_mcp_settings(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Admin endpoint — get MCP integration configuration."""
    await PermissionService.require_permission(db, user, "admin.mcp")
    row = await _get_or_create_row(db)
    await db.commit()
    general = row.general_settings or {}
    mcp = general.get("mcp", {})
    sso = general.get("sso", {})
    return {
        "enabled": mcp.get("enabled", False),
        "sso_configured": bool(sso.get("enabled")),
    }


@router.patch("/mcp")
async def update_mcp_settings(
    body: McpSettingsPayload,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Admin endpoint — enable or disable MCP integration."""
    await PermissionService.require_permission(db, user, "admin.mcp")

    row = await _get_or_create_row(db)
    general = dict(row.general_settings or {})
    old = dict(general.get("mcp", {}))
    mcp = dict(old)
    mcp["enabled"] = body.enabled
    general["mcp"] = mcp
    row.general_settings = general
    await _audit_setting(db, user, "mcp", old, mcp)
    await db.commit()

    return {"ok": True}


# ---------------------------------------------------------------------------
# Principles display toggle
# ---------------------------------------------------------------------------


@router.get("/principles-display")
async def get_principles_display(db: AsyncSession = Depends(get_db)):
    """Public endpoint — whether the EA Principles tab is shown on EA Delivery."""
    result = await db.execute(select(AppSettings).where(AppSettings.id == "default"))
    row = result.scalar_one_or_none()
    general = (row.general_settings if row else None) or {}
    return {"enabled": general.get("showPrinciplesTab", True)}


@router.patch("/principles-display")
async def update_principles_display(
    body: dict,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Admin endpoint — toggle EA Principles tab visibility on EA Delivery."""
    await PermissionService.require_permission(db, user, "admin.settings")

    row = await _get_or_create_row(db)
    general = dict(row.general_settings or {})
    old = general.get("showPrinciplesTab", True)
    general["showPrinciplesTab"] = bool(body.get("enabled", True))
    row.general_settings = general
    await _audit_setting(db, user, "principles-display", old, general["showPrinciplesTab"])
    await db.commit()

    return {"ok": True}


@router.get("/mcp/status")
async def get_mcp_status(db: AsyncSession = Depends(get_db)):
    """Public endpoint — returns MCP + SSO availability (no secrets exposed).
    Used by the MCP server to check if it should operate."""
    result = await db.execute(select(AppSettings).where(AppSettings.id == "default"))
    row = result.scalar_one_or_none()
    general = (row.general_settings if row else None) or {}
    mcp = general.get("mcp", {})
    sso = general.get("sso", {})
    return {
        "enabled": mcp.get("enabled", False),
        "sso_configured": bool(sso.get("enabled")),
    }
