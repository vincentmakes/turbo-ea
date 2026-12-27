"""ServiceNow integration endpoints — connections, mappings, sync operations."""

from __future__ import annotations

import logging
import re
import uuid
from datetime import datetime, timezone
from types import SimpleNamespace

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.api.deps import get_current_user
from app.database import get_db
from app.models.card_type import CardType
from app.models.servicenow import (
    SnowConnection,
    SnowFieldMapping,
    SnowIdentityMap,
    SnowMapping,
    SnowStagedRecord,
    SnowSyncRun,
)
from app.models.user import User
from app.services import audit_labels, audit_log
from app.services.permission_service import PermissionService
from app.services.secret_destination import (
    address_host,
    is_new_secret,
    needs_secret_again,
    refuse_kept_secret,
)
from app.services.servicenow_service import (
    ServiceNowClient,
    SyncEngine,
    decrypt_credentials,
    encrypt_credentials,
)

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/servicenow", tags=["ServiceNow"])

# ---------------------------------------------------------------------------
# Schemas
# ---------------------------------------------------------------------------


class ConnectionCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=255)
    instance_url: str = Field(..., min_length=1, max_length=500)
    auth_type: str = Field("basic", pattern=r"^(basic|oauth2)$")
    username: str = ""
    password: str = ""
    client_id: str = ""
    client_secret: str = ""


class ConnectionUpdate(BaseModel):
    name: str | None = None
    instance_url: str | None = None
    auth_type: str | None = Field(None, pattern=r"^(basic|oauth2)$")
    username: str | None = None
    password: str | None = None
    client_id: str | None = None
    client_secret: str | None = None
    is_active: bool | None = None


class ConnectionOut(BaseModel):
    id: str
    name: str
    instance_url: str
    auth_type: str
    is_active: bool
    last_tested_at: str | None = None
    test_status: str | None = None
    mapping_count: int = 0
    created_at: str | None = None
    updated_at: str | None = None


class FieldMappingIn(BaseModel):
    turbo_field: str
    # Empty for a hardcoded constant row (default_value only, no ServiceNow source).
    snow_field: str = ""
    direction: str = Field("snow_leads", pattern=r"^(snow_leads|turbo_leads)$")
    transform_type: str | None = None
    transform_config: dict | None = None
    # Default / constant written to turbo_field on inbound sync. Sent as a string
    # from the UI and coerced to the target field's type (list for multiple_select).
    default_value: object | None = None
    is_identity: bool = False


class MappingCreate(BaseModel):
    connection_id: str
    card_type_key: str
    snow_table: str
    sync_direction: str = Field(
        "snow_to_turbo", pattern=r"^(snow_to_turbo|turbo_to_snow|bidirectional)$"
    )
    sync_mode: str = Field("conservative", pattern=r"^(additive|conservative|strict)$")
    max_deletion_ratio: float = Field(0.5, ge=0.0, le=1.0)
    filter_query: str | None = None
    skip_staging: bool = False
    field_mappings: list[FieldMappingIn] = []


class MappingUpdate(BaseModel):
    card_type_key: str | None = None
    snow_table: str | None = None
    sync_direction: str | None = None
    sync_mode: str | None = None
    max_deletion_ratio: float | None = None
    filter_query: str | None = None
    skip_staging: bool | None = None
    is_active: bool | None = None
    field_mappings: list[FieldMappingIn] | None = None


class FieldMappingOut(BaseModel):
    id: str
    turbo_field: str
    snow_field: str
    direction: str
    transform_type: str | None = None
    transform_config: dict | None = None
    default_value: object | None = None
    is_identity: bool


class MappingOut(BaseModel):
    id: str
    connection_id: str
    card_type_key: str
    snow_table: str
    sync_direction: str
    sync_mode: str
    max_deletion_ratio: float
    filter_query: str | None = None
    skip_staging: bool = False
    is_active: bool
    field_mappings: list[FieldMappingOut] = []
    created_at: str | None = None
    updated_at: str | None = None


class SyncRunOut(BaseModel):
    id: str
    connection_id: str
    mapping_id: str | None = None
    status: str
    direction: str
    started_at: str | None = None
    completed_at: str | None = None
    stats: dict | None = None
    error_message: str | None = None
    created_by: str | None = None


class StagedRecordOut(BaseModel):
    id: str
    snow_sys_id: str
    snow_data: dict | None = None
    card_id: str | None = None
    action: str
    diff: dict | None = None
    status: str
    error_message: str | None = None
    created_at: str | None = None


class SnowLinkOut(BaseModel):
    """A resolved deep link from a card to its ServiceNow record."""

    connection_name: str
    table: str
    sys_id: str
    url: str
    last_synced_at: str | None = None


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------


def _validate_instance_url(url: str) -> None:
    """Validate ServiceNow instance URL format."""
    if not url.startswith("https://"):
        raise HTTPException(400, "Instance URL must use HTTPS")
    # Allow *.service-now.com, *.servicenowservices.com, or custom domains
    pattern = re.compile(r"^https://[\w.-]+(:\d+)?(/.*)?$")
    if not pattern.match(url):
        raise HTTPException(400, "Invalid instance URL format")


def _conn_to_out(conn: SnowConnection, mapping_count: int = 0) -> ConnectionOut:
    return ConnectionOut(
        id=str(conn.id),
        name=conn.name,
        instance_url=conn.instance_url,
        auth_type=conn.auth_type,
        is_active=conn.is_active,
        last_tested_at=conn.last_tested_at.isoformat() if conn.last_tested_at else None,
        test_status=conn.test_status,
        mapping_count=mapping_count,
        created_at=conn.created_at.isoformat() if conn.created_at else None,
        updated_at=conn.updated_at.isoformat() if conn.updated_at else None,
    )


def _mapping_to_out(mapping: SnowMapping) -> MappingOut:
    return MappingOut(
        id=str(mapping.id),
        connection_id=str(mapping.connection_id),
        card_type_key=mapping.card_type_key,
        snow_table=mapping.snow_table,
        sync_direction=mapping.sync_direction,
        sync_mode=mapping.sync_mode,
        max_deletion_ratio=mapping.max_deletion_ratio,
        filter_query=mapping.filter_query,
        skip_staging=mapping.skip_staging,
        is_active=mapping.is_active,
        field_mappings=[
            FieldMappingOut(
                id=str(fm.id),
                turbo_field=fm.turbo_field,
                snow_field=fm.snow_field,
                direction=fm.direction,
                transform_type=fm.transform_type,
                transform_config=fm.transform_config,
                default_value=fm.default_value,
                is_identity=fm.is_identity,
            )
            for fm in mapping.field_mappings
        ],
        created_at=mapping.created_at.isoformat() if mapping.created_at else None,
        updated_at=mapping.updated_at.isoformat() if mapping.updated_at else None,
    )


def _field_type_for(fields_schema: list | None, turbo_field: str) -> str:
    """Resolve the target field's metamodel type for a dotted turbo_field path.

    Only ``attributes.<key>`` paths map to a custom field type; core paths
    (``name``, ``description``, ``lifecycle.*``) are treated as ``text``.
    """
    if not turbo_field.startswith("attributes."):
        return "text"
    key = turbo_field.split(".", 1)[1]
    for section in fields_schema or []:
        for f in section.get("fields", []) or []:
            if f.get("key") == key:
                return str(f.get("type", "text"))
    return "text"


def _coerce_default_value(value: object, field_type: str) -> object | None:
    """Coerce a UI-supplied default to the target field's type.

    ``multiple_select`` targets accept a comma-separated string and are stored
    as a JSON list so lists survive intact; ``boolean``/``number``/``cost`` are
    parsed to scalars; everything else is stored as a trimmed string.
    """
    if value is None:
        return None
    if field_type == "multiple_select":
        if isinstance(value, list):
            return [str(v).strip() for v in value if str(v).strip()]
        return [v.strip() for v in str(value).split(",") if v.strip()]
    if field_type == "boolean":
        if isinstance(value, bool):
            return value
        return str(value).strip().lower() in ("true", "1", "yes")
    if field_type in ("number", "cost", "percentage"):
        if isinstance(value, (int, float)):
            return value
        s = str(value).strip()
        try:
            return int(s) if re.fullmatch(r"-?\d+", s) else float(s)
        except ValueError:
            return None
    # text, url, date, single_select — keep as a plain (trimmed) string
    if isinstance(value, (list, dict)):
        return value
    return str(value).strip()


async def _persist_field_mappings(
    db: AsyncSession,
    mapping: SnowMapping,
    field_mappings: list[FieldMappingIn],
) -> None:
    """Create ``SnowFieldMapping`` rows for a mapping, coercing default values.

    Rows are skipped when they carry neither a ``snow_field`` (source column)
    nor a ``default_value`` — a mapping needs at least one of the two to do
    anything. The default is coerced against the target card type's field type.
    """
    ct_result = await db.execute(select(CardType).where(CardType.key == mapping.card_type_key))
    card_type = ct_result.scalar_one_or_none()
    fields_schema = card_type.fields_schema if card_type else []

    for position, fm_in in enumerate(field_mappings):
        if not fm_in.turbo_field:
            continue
        default_value = _coerce_default_value(
            fm_in.default_value, _field_type_for(fields_schema, fm_in.turbo_field)
        )
        # A row with no source column and no default does nothing — skip it.
        if not fm_in.snow_field and default_value is None:
            continue
        db.add(
            SnowFieldMapping(
                mapping_id=mapping.id,
                turbo_field=fm_in.turbo_field,
                snow_field=fm_in.snow_field,
                direction=fm_in.direction,
                transform_type=fm_in.transform_type,
                transform_config=fm_in.transform_config,
                default_value=default_value,
                is_identity=fm_in.is_identity,
                position=position,
            )
        )


# ---------------------------------------------------------------------------
# Security & admin audit log
#
# Connection rows carry credentials; an audit row never does. Connections are
# described by name, instance URL and auth type only, and a credential change is
# recorded as the bare fact that one happened.
# ---------------------------------------------------------------------------

_CONNECTION_AUDIT_FIELDS = ("name", "instance_url", "auth_type", "is_active")
_MAPPING_AUDIT_FIELDS = (
    "card_type_key",
    "snow_table",
    "sync_direction",
    "sync_mode",
    "max_deletion_ratio",
    "filter_query",
    "skip_staging",
    "is_active",
)


def _connection_target(conn: SnowConnection) -> tuple[str, str, str]:
    return ("servicenow_connection", str(conn.id), conn.name)


async def _mapping_target(
    db: AsyncSession, mapping: SnowMapping, type_labels: dict[str, str] | None = None
) -> tuple[str, str, str]:
    """``("servicenow_mapping", id, "<snow_table> → <card type label>")``.
    ``type_labels`` (from ``audit_labels.card_type_labels``) spares the lookup
    when the caller already resolved the mapping's type."""
    if type_labels is None:
        type_labels = await audit_labels.card_type_labels(db, [mapping.card_type_key])
    label = type_labels.get(mapping.card_type_key, mapping.card_type_key)
    return ("servicenow_mapping", str(mapping.id), f"{mapping.snow_table} → {label}")


async def _connection_name(db: AsyncSession, connection_id: uuid.UUID) -> str | None:
    return (
        await db.execute(select(SnowConnection.name).where(SnowConnection.id == connection_id))
    ).scalar_one_or_none()


def _mapping_audit_values(values: dict, type_labels: dict[str, str]) -> dict:
    """A mapping's audited columns with the card type as ``card_type`` (its
    label from ``type_labels``, else its key) instead of ``card_type_key``."""
    out = {k: v for k, v in values.items() if k != "card_type_key"}
    key = values.get("card_type_key")
    return {"card_type": type_labels.get(key, key) if key else key, **out}


# What a sync run's ``stats`` / an apply's counts may contribute to an audit
# row's ``context``; anything else the engine might add is left out.
_RUN_STAT_KEYS = ("fetched", "processed", "created", "updated", "deleted", "skipped", "errors")


def _run_stats(stats: object) -> dict:
    if not isinstance(stats, dict):
        return {}
    return {k: stats[k] for k in _RUN_STAT_KEYS if k in stats}


def _actor_snapshot(user: User) -> SimpleNamespace:
    """The acting user's id and email, detached from the session.

    A failed sync rolls the session back before recording the failure, and a
    rollback expires every loaded instance — reading ``user.id`` afterwards
    would lazy-load on an async session. ``audit_log.record`` reads only
    ``id`` and ``email`` from its actor.
    """
    return SimpleNamespace(id=user.id, email=user.email)


# The secret a connection of each auth type is entered with, and every secret its
# credentials may hold (``access_token`` is what an OAuth connection presents).
_AUTH_SECRET = {"basic": "password", "oauth2": "client_secret"}
_CREDENTIAL_SECRETS = ("password", "client_secret", "access_token")


def _merged_credentials(
    stored: dict, body: ConnectionUpdate, *, auth_type: str, old_url: str, new_url: str
) -> dict:
    """The credentials after an edit; an empty or masked field keeps the stored one.

    An instance moved to another host needs its secret entered again (400), and
    keeps no other stored secret: one left behind for the other auth type would
    reach the new host with the next switch.
    """
    secret = _AUTH_SECRET.get(auth_type, "client_secret")
    identity = "username" if secret == "password" else "client_id"
    sent = getattr(body, secret)
    creds = dict(stored)
    if any(stored.get(key) for key in _CREDENTIAL_SECRETS):
        old, new = address_host(old_url), address_host(new_url)
        if needs_secret_again(stored=True, old={old}, new={new}, sent=[sent]):
            raise refuse_kept_secret(secret.replace("_", " "), "ServiceNow instance address")
        if old != new:
            creds = {k: v for k, v in creds.items() if k not in _CREDENTIAL_SECRETS}
    if getattr(body, identity):
        creds[identity] = getattr(body, identity)
    if is_new_secret(sent):
        creds[secret] = sent
    return creds


def _build_client(conn: SnowConnection) -> ServiceNowClient:
    """Build a ServiceNowClient from a connection model."""
    creds = decrypt_credentials(conn.credentials or {})
    return ServiceNowClient(conn.instance_url, creds, conn.auth_type)


def _try_build_client(conn: SnowConnection, label: str) -> ServiceNowClient | None:
    """Build a ServiceNowClient, returning None on failure (logs the error)."""
    try:
        return _build_client(conn)
    except Exception:
        logger.exception("Failed to build ServiceNow client for %s", label)
        return None


# ---------------------------------------------------------------------------
# Connection endpoints
# ---------------------------------------------------------------------------


@router.get("/connections", response_model=list[ConnectionOut])
async def list_connections(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    await PermissionService.require_permission(db, user, "servicenow.view")
    result = await db.execute(select(SnowConnection).order_by(SnowConnection.created_at.desc()))
    conns = result.scalars().all()
    out = []
    for conn in conns:
        mc_result = await db.execute(
            select(func.count(SnowMapping.id)).where(SnowMapping.connection_id == conn.id)
        )
        mc = mc_result.scalar() or 0
        out.append(_conn_to_out(conn, mc))
    return out


@router.post("/connections", response_model=ConnectionOut)
async def create_connection(
    body: ConnectionCreate,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    await PermissionService.require_permission(db, user, "servicenow.manage")
    _validate_instance_url(body.instance_url)

    creds: dict
    if body.auth_type == "basic":
        creds = {"username": body.username, "password": body.password}
    else:
        creds = {"client_id": body.client_id, "client_secret": body.client_secret}

    conn = SnowConnection(
        name=body.name,
        instance_url=body.instance_url.rstrip("/"),
        auth_type=body.auth_type,
        credentials=encrypt_credentials(creds),
    )
    db.add(conn)
    await db.flush()
    await audit_log.record(
        db,
        action="admin.servicenow.connection.created",
        category="admin",
        actor=user,
        target=_connection_target(conn),
        context={"instance_url": conn.instance_url, "auth_type": conn.auth_type},
    )
    await db.commit()
    await db.refresh(conn)
    return _conn_to_out(conn)


@router.get("/connections/{conn_id}", response_model=ConnectionOut)
async def get_connection(
    conn_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    await PermissionService.require_permission(db, user, "servicenow.view")
    result = await db.execute(select(SnowConnection).where(SnowConnection.id == conn_id))
    conn = result.scalar_one_or_none()
    if not conn:
        raise HTTPException(404, "Connection not found")
    mc_result = await db.execute(
        select(func.count(SnowMapping.id)).where(SnowMapping.connection_id == conn.id)
    )
    return _conn_to_out(conn, mc_result.scalar() or 0)


@router.patch("/connections/{conn_id}", response_model=ConnectionOut)
async def update_connection(
    conn_id: uuid.UUID,
    body: ConnectionUpdate,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    await PermissionService.require_permission(db, user, "servicenow.manage")
    result = await db.execute(select(SnowConnection).where(SnowConnection.id == conn_id))
    conn = result.scalar_one_or_none()
    if not conn:
        raise HTTPException(404, "Connection not found")
    audit_before = {f: getattr(conn, f) for f in _CONNECTION_AUDIT_FIELDS}

    new_url = conn.instance_url
    if body.instance_url is not None:
        _validate_instance_url(body.instance_url)
        new_url = body.instance_url.rstrip("/")
    auth_type = conn.auth_type if body.auth_type is None else body.auth_type
    # Before anything is written, so a refused edit leaves the row untouched.
    creds_before = decrypt_credentials(conn.credentials or {})
    new_creds = _merged_credentials(
        creds_before, body, auth_type=auth_type, old_url=conn.instance_url, new_url=new_url
    )

    if body.name is not None:
        conn.name = body.name
    conn.instance_url = new_url
    conn.auth_type = auth_type
    if body.is_active is not None:
        conn.is_active = body.is_active
    conn.credentials = encrypt_credentials(new_creds)

    changes: dict = audit_log.diff(
        audit_before, {f: getattr(conn, f) for f in _CONNECTION_AUDIT_FIELDS}
    )
    credentials_changed = new_creds != creds_before
    # A new credential is a change too, though never a diffed value.
    if changes or credentials_changed:
        await audit_log.record(
            db,
            action="admin.servicenow.connection.updated",
            category="admin",
            actor=user,
            target=_connection_target(conn),
            # Whether the credentials moved is context, never a value: they are
            # never diffed.
            changes=changes,
            context={"credentials_changed": credentials_changed},
        )
    await db.commit()
    await db.refresh(conn)
    return _conn_to_out(conn)


@router.delete("/connections/{conn_id}")
async def delete_connection(
    conn_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    await PermissionService.require_permission(db, user, "servicenow.manage")
    result = await db.execute(select(SnowConnection).where(SnowConnection.id == conn_id))
    conn = result.scalar_one_or_none()
    if not conn:
        raise HTTPException(404, "Connection not found")
    await audit_log.record(
        db,
        action="admin.servicenow.connection.deleted",
        category="admin",
        actor=user,
        target=_connection_target(conn),
        context={"instance_url": conn.instance_url},
    )
    await db.delete(conn)
    await db.commit()
    return {"ok": True}


@router.post("/connections/{conn_id}/test")
async def test_connection(
    conn_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    await PermissionService.require_permission(db, user, "servicenow.manage")
    result = await db.execute(select(SnowConnection).where(SnowConnection.id == conn_id))
    conn = result.scalar_one_or_none()
    if not conn:
        raise HTTPException(404, "Connection not found")

    client = _try_build_client(conn, f"connection {conn_id}")
    if client is None:
        conn.last_tested_at = datetime.now(timezone.utc)
        conn.test_status = "failed"
        await db.commit()
        return {"success": False, "message": "Connection failed"}

    success = False
    try:
        success, _ = await client.test_connection()
    except Exception:
        logger.error("Connection test failed for %s", conn_id)
    finally:
        await client.close()

    conn.last_tested_at = datetime.now(timezone.utc)
    conn.test_status = "success" if success else "failed"
    await db.commit()

    safe_message = "Connection successful" if success else "Connection failed"
    return {"success": success, "message": safe_message}


@router.get("/connections/{conn_id}/tables")
async def list_tables(
    conn_id: uuid.UUID,
    search: str = Query("", max_length=100),
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    await PermissionService.require_permission(db, user, "servicenow.manage")
    result = await db.execute(select(SnowConnection).where(SnowConnection.id == conn_id))
    conn = result.scalar_one_or_none()
    if not conn:
        raise HTTPException(404, "Connection not found")

    client = _try_build_client(conn, f"connection {conn_id}")
    if client is None:
        raise HTTPException(502, "Failed to connect to ServiceNow")

    fetch_failed = False
    tables = []
    try:
        tables = await client.list_tables(search)
    except Exception:
        fetch_failed = True
        logger.error("Failed to list tables from ServiceNow connection %s", conn_id)
    finally:
        await client.close()

    if fetch_failed:
        raise HTTPException(502, "Failed to fetch tables from ServiceNow")

    return tables


@router.get("/connections/{conn_id}/tables/{table}/fields")
async def list_table_fields(
    conn_id: uuid.UUID,
    table: str,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    await PermissionService.require_permission(db, user, "servicenow.manage")
    if not re.match(r"^[a-zA-Z0-9_]+$", table):
        raise HTTPException(400, "Invalid table name")
    result = await db.execute(select(SnowConnection).where(SnowConnection.id == conn_id))
    conn = result.scalar_one_or_none()
    if not conn:
        raise HTTPException(404, "Connection not found")

    client = _try_build_client(conn, f"connection {conn_id}")
    if client is None:
        raise HTTPException(502, "Failed to connect to ServiceNow")

    fetch_failed = False
    fields = []
    try:
        fields = await client.list_table_fields(table)
    except Exception:
        fetch_failed = True
        logger.error("Failed to list fields for table %s from connection %s", table, conn_id)
    finally:
        await client.close()

    if fetch_failed:
        raise HTTPException(502, "Failed to fetch table fields from ServiceNow")

    return fields


# ---------------------------------------------------------------------------
# Mapping endpoints
# ---------------------------------------------------------------------------


@router.get("/mappings", response_model=list[MappingOut])
async def list_mappings(
    connection_id: uuid.UUID | None = None,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    await PermissionService.require_permission(db, user, "servicenow.view")
    stmt = (
        select(SnowMapping)
        .options(selectinload(SnowMapping.field_mappings))
        .order_by(SnowMapping.created_at.desc())
    )
    if connection_id:
        stmt = stmt.where(SnowMapping.connection_id == connection_id)
    result = await db.execute(stmt)
    return [_mapping_to_out(m) for m in result.scalars().all()]


@router.post("/mappings", response_model=MappingOut)
async def create_mapping(
    body: MappingCreate,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    await PermissionService.require_permission(db, user, "servicenow.manage")

    # Validate connection exists
    conn_result = await db.execute(
        select(SnowConnection).where(SnowConnection.id == uuid.UUID(body.connection_id))
    )
    if not conn_result.scalar_one_or_none():
        raise HTTPException(404, "Connection not found")

    if not re.match(r"^[a-zA-Z0-9_]+$", body.snow_table):
        raise HTTPException(400, "Invalid ServiceNow table name")

    mapping = SnowMapping(
        connection_id=uuid.UUID(body.connection_id),
        card_type_key=body.card_type_key,
        snow_table=body.snow_table,
        sync_direction=body.sync_direction,
        sync_mode=body.sync_mode,
        max_deletion_ratio=body.max_deletion_ratio,
        filter_query=body.filter_query,
        skip_staging=body.skip_staging,
    )
    db.add(mapping)
    await db.flush()

    await _persist_field_mappings(db, mapping, body.field_mappings)

    type_labels = await audit_labels.card_type_labels(db, [mapping.card_type_key])
    await audit_log.record(
        db,
        action="admin.servicenow.mapping.created",
        category="admin",
        actor=user,
        target=await _mapping_target(db, mapping, type_labels),
        context={
            "connection": await _connection_name(db, mapping.connection_id),
            **_mapping_audit_values(
                {f: getattr(mapping, f) for f in _MAPPING_AUDIT_FIELDS}, type_labels
            ),
            "field_mappings": len(body.field_mappings),
        },
    )
    await db.commit()

    # Reload with field mappings
    result = await db.execute(
        select(SnowMapping)
        .options(selectinload(SnowMapping.field_mappings))
        .where(SnowMapping.id == mapping.id)
    )
    return _mapping_to_out(result.scalar_one())


@router.get("/mappings/{mapping_id}", response_model=MappingOut)
async def get_mapping(
    mapping_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    await PermissionService.require_permission(db, user, "servicenow.view")
    result = await db.execute(
        select(SnowMapping)
        .options(selectinload(SnowMapping.field_mappings))
        .where(SnowMapping.id == mapping_id)
    )
    mapping = result.scalar_one_or_none()
    if not mapping:
        raise HTTPException(404, "Mapping not found")
    return _mapping_to_out(mapping)


@router.patch("/mappings/{mapping_id}", response_model=MappingOut)
async def update_mapping(
    mapping_id: uuid.UUID,
    body: MappingUpdate,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    await PermissionService.require_permission(db, user, "servicenow.manage")
    result = await db.execute(
        select(SnowMapping)
        .options(selectinload(SnowMapping.field_mappings))
        .where(SnowMapping.id == mapping_id)
    )
    mapping = result.scalar_one_or_none()
    if not mapping:
        raise HTTPException(404, "Mapping not found")
    audit_before = {f: getattr(mapping, f) for f in _MAPPING_AUDIT_FIELDS}
    old_field_mappings = len(mapping.field_mappings)

    if body.card_type_key is not None:
        mapping.card_type_key = body.card_type_key
    if body.snow_table is not None:
        if not re.match(r"^[a-zA-Z0-9_]+$", body.snow_table):
            raise HTTPException(400, "Invalid ServiceNow table name")
        mapping.snow_table = body.snow_table
    if body.sync_direction is not None:
        mapping.sync_direction = body.sync_direction
    if body.sync_mode is not None:
        mapping.sync_mode = body.sync_mode
    if body.max_deletion_ratio is not None:
        mapping.max_deletion_ratio = body.max_deletion_ratio
    if body.filter_query is not None:
        mapping.filter_query = body.filter_query
    if body.skip_staging is not None:
        mapping.skip_staging = body.skip_staging
    if body.is_active is not None:
        mapping.is_active = body.is_active

    # Replace field mappings if provided
    if body.field_mappings is not None:
        # Delete existing
        for fm in list(mapping.field_mappings):
            await db.delete(fm)
        await db.flush()

        # Create new (coerces default values against the target field type)
        await _persist_field_mappings(db, mapping, body.field_mappings)

    audit_after = {f: getattr(mapping, f) for f in _MAPPING_AUDIT_FIELDS}
    # Both sides' card types in one lookup, shared by the diff and the target.
    type_labels = await audit_labels.card_type_labels(
        db, [audit_before["card_type_key"], audit_after["card_type_key"]]
    )
    changes: dict = audit_log.diff(
        _mapping_audit_values(audit_before, type_labels),
        _mapping_audit_values(audit_after, type_labels),
    )
    # Recorded whenever the set was replaced, even at the same size: the count
    # is the only trace of a replacement whose rows are not diffed.
    if body.field_mappings is not None:
        changes["field_mappings"] = {"old": old_field_mappings, "new": len(body.field_mappings)}
    if changes:
        await audit_log.record(
            db,
            action="admin.servicenow.mapping.updated",
            category="admin",
            actor=user,
            target=await _mapping_target(db, mapping, type_labels),
            changes=changes,
        )
    await db.commit()

    # Reload. ``populate_existing`` is what makes this a reload: the mapping
    # is already in the session with its field_mappings collection loaded,
    # and a plain select leaves a loaded collection as it is — the response
    # then carried the rows just deleted and none of the rows just added.
    result = await db.execute(
        select(SnowMapping)
        .options(selectinload(SnowMapping.field_mappings))
        .where(SnowMapping.id == mapping.id)
        .execution_options(populate_existing=True)
    )
    return _mapping_to_out(result.scalar_one())


@router.delete("/mappings/{mapping_id}")
async def delete_mapping(
    mapping_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    await PermissionService.require_permission(db, user, "servicenow.manage")
    result = await db.execute(select(SnowMapping).where(SnowMapping.id == mapping_id))
    mapping = result.scalar_one_or_none()
    if not mapping:
        raise HTTPException(404, "Mapping not found")
    await audit_log.record(
        db,
        action="admin.servicenow.mapping.deleted",
        category="admin",
        actor=user,
        target=await _mapping_target(db, mapping),
        context={"connection": await _connection_name(db, mapping.connection_id)},
    )
    await db.delete(mapping)
    await db.commit()
    return {"ok": True}


@router.post("/mappings/{mapping_id}/preview")
async def preview_mapping(
    mapping_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Dry-run: fetch a sample of records and show how they would be mapped."""
    await PermissionService.require_permission(db, user, "servicenow.manage")
    result = await db.execute(
        select(SnowMapping)
        .options(selectinload(SnowMapping.field_mappings))
        .where(SnowMapping.id == mapping_id)
    )
    mapping = result.scalar_one_or_none()
    if not mapping:
        raise HTTPException(404, "Mapping not found")

    # Load connection
    conn_result = await db.execute(
        select(SnowConnection).where(SnowConnection.id == mapping.connection_id)
    )
    conn = conn_result.scalar_one_or_none()
    if not conn:
        raise HTTPException(404, "Connection not found")

    client = _try_build_client(conn, f"mapping {mapping_id}")
    if client is None:
        raise HTTPException(502, "Failed to connect to ServiceNow")

    fetch_failed = False
    records: list = []
    total = 0
    try:
        snow_fields = [fm.snow_field for fm in mapping.field_mappings]
        records, total = await client.fetch_records(
            mapping.snow_table,
            fields=snow_fields,
            query=mapping.filter_query or "",
            limit=5,
        )
    except Exception:
        fetch_failed = True
        logger.error("Failed to preview records for mapping %s", mapping_id)
    finally:
        await client.close()

    if fetch_failed:
        raise HTTPException(502, "Failed to fetch records from ServiceNow")

    from app.services.servicenow_service import FieldTransformer

    previews = []
    for record in records:
        transformed = FieldTransformer.apply_mappings(
            record, mapping.field_mappings, "snow_to_turbo"
        )
        previews.append(
            {
                "snow_record": record,
                "transformed": transformed,
            }
        )

    return {"total_records": total, "sample_count": len(previews), "previews": previews}


# ---------------------------------------------------------------------------
# Sync endpoints
# ---------------------------------------------------------------------------


@router.post("/sync/pull/{mapping_id}", response_model=SyncRunOut)
async def trigger_pull_sync(
    mapping_id: uuid.UUID,
    auto_apply: bool = Query(True, description="Auto-apply staged changes"),
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    await PermissionService.require_permission(db, user, "servicenow.manage")
    result = await db.execute(
        select(SnowMapping)
        .options(selectinload(SnowMapping.field_mappings))
        .where(SnowMapping.id == mapping_id)
    )
    mapping = result.scalar_one_or_none()
    if not mapping:
        raise HTTPException(404, "Mapping not found")
    if not mapping.is_active:
        raise HTTPException(400, "Mapping is inactive")

    conn_result = await db.execute(
        select(SnowConnection).where(SnowConnection.id == mapping.connection_id)
    )
    conn = conn_result.scalar_one_or_none()
    if not conn or not conn.is_active:
        raise HTTPException(400, "Connection is inactive or not found")

    client = _try_build_client(conn, f"pull sync {mapping_id}")
    if client is None:
        raise HTTPException(502, "Failed to connect to ServiceNow")

    audit_actor = _actor_snapshot(user)
    # Resolved before the sync: a failure rolls the session back and expires
    # the mapping, and the failure row still names what was synced.
    audit_target = await _mapping_target(db, mapping)
    sync_failed = False
    run = None
    try:
        engine = SyncEngine(db, client)
        run = await engine.pull_sync(
            mapping,
            mapping.field_mappings,
            user_id=user.id,
            auto_apply=auto_apply,
        )
        await audit_log.record(
            db,
            action="admin.servicenow.sync.pulled",
            category="admin",
            actor=user,
            target=audit_target,
            # The row targets the mapping, so the run it produced is the
            # reference.
            context={
                "status": run.status,
                "auto_apply": auto_apply,
                **_run_stats(run.stats),
                "reference": str(run.id),
            },
        )
        await db.commit()
    except Exception:
        sync_failed = True
        logger.error("Pull sync failed for mapping %s", mapping_id)
    finally:
        await client.close()

    if sync_failed or run is None:
        # The failed run's own writes are discarded with the request; the audit
        # row is committed on its own so the attempt is not lost with them.
        await db.rollback()
        await audit_log.record(
            db,
            action="admin.servicenow.sync.pulled",
            category="admin",
            outcome="failure",
            actor=audit_actor,
            target=audit_target,
            context={"auto_apply": auto_apply},
        )
        await db.commit()
        raise HTTPException(502, "Pull sync operation failed")

    return SyncRunOut(
        id=str(run.id),
        connection_id=str(run.connection_id),
        mapping_id=str(run.mapping_id) if run.mapping_id else None,
        status=run.status,
        direction=run.direction,
        started_at=run.started_at.isoformat() if run.started_at else None,
        completed_at=run.completed_at.isoformat() if run.completed_at else None,
        stats=run.stats,
        error_message=run.error_message,
        created_by=str(run.created_by) if run.created_by else None,
    )


@router.post("/sync/push/{mapping_id}", response_model=SyncRunOut)
async def trigger_push_sync(
    mapping_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    await PermissionService.require_permission(db, user, "servicenow.manage")
    result = await db.execute(
        select(SnowMapping)
        .options(selectinload(SnowMapping.field_mappings))
        .where(SnowMapping.id == mapping_id)
    )
    mapping = result.scalar_one_or_none()
    if not mapping:
        raise HTTPException(404, "Mapping not found")
    if not mapping.is_active:
        raise HTTPException(400, "Mapping is inactive")

    conn_result = await db.execute(
        select(SnowConnection).where(SnowConnection.id == mapping.connection_id)
    )
    conn = conn_result.scalar_one_or_none()
    if not conn or not conn.is_active:
        raise HTTPException(400, "Connection is inactive or not found")

    client = _try_build_client(conn, f"push sync {mapping_id}")
    if client is None:
        raise HTTPException(502, "Failed to connect to ServiceNow")

    audit_actor = _actor_snapshot(user)
    audit_target = await _mapping_target(db, mapping)
    sync_failed = False
    run = None
    try:
        engine = SyncEngine(db, client)
        run = await engine.push_sync(
            mapping,
            mapping.field_mappings,
            user_id=user.id,
        )
        await audit_log.record(
            db,
            action="admin.servicenow.sync.pushed",
            category="admin",
            actor=user,
            target=audit_target,
            context={
                "status": run.status,
                **_run_stats(run.stats),
                "reference": str(run.id),
            },
        )
        await db.commit()
    except Exception:
        sync_failed = True
        logger.error("Push sync failed for mapping %s", mapping_id)
    finally:
        await client.close()

    if sync_failed or run is None:
        await db.rollback()
        await audit_log.record(
            db,
            action="admin.servicenow.sync.pushed",
            category="admin",
            outcome="failure",
            actor=audit_actor,
            target=audit_target,
        )
        await db.commit()
        raise HTTPException(502, "Push sync operation failed")

    return SyncRunOut(
        id=str(run.id),
        connection_id=str(run.connection_id),
        mapping_id=str(run.mapping_id) if run.mapping_id else None,
        status=run.status,
        direction=run.direction,
        started_at=run.started_at.isoformat() if run.started_at else None,
        completed_at=run.completed_at.isoformat() if run.completed_at else None,
        stats=run.stats,
        error_message=run.error_message,
        created_by=str(run.created_by) if run.created_by else None,
    )


@router.get("/sync/runs", response_model=list[SyncRunOut])
async def list_sync_runs(
    connection_id: uuid.UUID | None = None,
    mapping_id: uuid.UUID | None = None,
    limit: int = Query(20, ge=1, le=100),
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    await PermissionService.require_permission(db, user, "servicenow.view")
    stmt = select(SnowSyncRun).order_by(SnowSyncRun.started_at.desc()).limit(limit)
    if connection_id:
        stmt = stmt.where(SnowSyncRun.connection_id == connection_id)
    if mapping_id:
        stmt = stmt.where(SnowSyncRun.mapping_id == mapping_id)
    result = await db.execute(stmt)

    return [
        SyncRunOut(
            id=str(r.id),
            connection_id=str(r.connection_id),
            mapping_id=str(r.mapping_id) if r.mapping_id else None,
            status=r.status,
            direction=r.direction,
            started_at=r.started_at.isoformat() if r.started_at else None,
            completed_at=r.completed_at.isoformat() if r.completed_at else None,
            stats=r.stats,
            error_message=r.error_message,
            created_by=str(r.created_by) if r.created_by else None,
        )
        for r in result.scalars().all()
    ]


@router.get("/sync/runs/{run_id}", response_model=SyncRunOut)
async def get_sync_run(
    run_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    await PermissionService.require_permission(db, user, "servicenow.view")
    result = await db.execute(select(SnowSyncRun).where(SnowSyncRun.id == run_id))
    run = result.scalar_one_or_none()
    if not run:
        raise HTTPException(404, "Sync run not found")
    return SyncRunOut(
        id=str(run.id),
        connection_id=str(run.connection_id),
        mapping_id=str(run.mapping_id) if run.mapping_id else None,
        status=run.status,
        direction=run.direction,
        started_at=run.started_at.isoformat() if run.started_at else None,
        completed_at=run.completed_at.isoformat() if run.completed_at else None,
        stats=run.stats,
        error_message=run.error_message,
        created_by=str(run.created_by) if run.created_by else None,
    )


@router.get("/sync/runs/{run_id}/staged", response_model=list[StagedRecordOut])
async def list_staged_records(
    run_id: uuid.UUID,
    action: str | None = None,
    status: str | None = None,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    await PermissionService.require_permission(db, user, "servicenow.view")
    stmt = (
        select(SnowStagedRecord)
        .where(SnowStagedRecord.sync_run_id == run_id)
        .order_by(SnowStagedRecord.created_at)
    )
    if action:
        stmt = stmt.where(SnowStagedRecord.action == action)
    if status:
        stmt = stmt.where(SnowStagedRecord.status == status)
    result = await db.execute(stmt)

    return [
        StagedRecordOut(
            id=str(s.id),
            snow_sys_id=s.snow_sys_id,
            snow_data=s.snow_data,
            card_id=str(s.card_id) if s.card_id else None,
            action=s.action,
            diff=s.diff,
            status=s.status,
            error_message=s.error_message,
            created_at=s.created_at.isoformat() if s.created_at else None,
        )
        for s in result.scalars().all()
    ]


@router.post("/sync/runs/{run_id}/apply")
async def apply_staged_records(
    run_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Apply all pending staged records for a sync run."""
    await PermissionService.require_permission(db, user, "servicenow.manage")
    result = await db.execute(select(SnowSyncRun).where(SnowSyncRun.id == run_id))
    run = result.scalar_one_or_none()
    if not run:
        raise HTTPException(404, "Sync run not found")

    conn_result = await db.execute(
        select(SnowConnection).where(SnowConnection.id == run.connection_id)
    )
    conn = conn_result.scalar_one_or_none()
    if not conn:
        raise HTTPException(404, "Connection not found")

    client = _try_build_client(conn, f"apply staged {run_id}")
    if client is None:
        raise HTTPException(502, "Failed to connect to ServiceNow")

    audit_actor = _actor_snapshot(user)
    audit_label = conn.name
    apply_failed = False
    applied: dict[str, int] = {}
    try:
        engine = SyncEngine(db, client)
        applied = await engine._apply_staged(run)
        await audit_log.record(
            db,
            action="admin.servicenow.sync.applied",
            category="admin",
            actor=user,
            target=("servicenow_sync_run", str(run_id), conn.name),
            context=_run_stats(applied),
        )
        await db.commit()
    except Exception:
        apply_failed = True
        logger.error("Failed to apply staged records for run %s", run_id)
    finally:
        await client.close()

    if apply_failed:
        await db.rollback()
        await audit_log.record(
            db,
            action="admin.servicenow.sync.applied",
            category="admin",
            outcome="failure",
            actor=audit_actor,
            target=("servicenow_sync_run", str(run_id), audit_label),
        )
        await db.commit()
        raise HTTPException(502, "Failed to apply staged records")

    return {"ok": True, "applied": applied}


# ---------------------------------------------------------------------------
# Card → ServiceNow record links
# ---------------------------------------------------------------------------


@router.get("/cards/{card_id}/links", response_model=list[SnowLinkOut])
async def list_card_servicenow_links(
    card_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Return deep links to the ServiceNow record(s) a card is synced with.

    Derived read-only from the sync identity map — a card may map to more than
    one ServiceNow record if it is covered by several mappings. The URL is the
    direct record form on the connection's instance.
    """
    await PermissionService.require_permission(db, user, "servicenow.view")
    result = await db.execute(
        select(SnowIdentityMap, SnowConnection)
        .join(SnowConnection, SnowConnection.id == SnowIdentityMap.connection_id)
        .where(SnowIdentityMap.card_id == card_id)
        .order_by(SnowIdentityMap.last_synced_at.desc().nullslast())
    )
    links: list[SnowLinkOut] = []
    for entry, conn in result.all():
        base = (conn.instance_url or "").rstrip("/")
        links.append(
            SnowLinkOut(
                connection_name=conn.name,
                table=entry.snow_table,
                sys_id=entry.snow_sys_id,
                url=f"{base}/{entry.snow_table}.do?sys_id={entry.snow_sys_id}",
                last_synced_at=entry.last_synced_at.isoformat() if entry.last_synced_at else None,
            )
        )
    return links
