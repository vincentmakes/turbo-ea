from __future__ import annotations

import copy
import uuid
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy import delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user
from app.core.security import hash_password
from app.database import get_db
from app.models.role import Role
from app.models.sso_invitation import SsoInvitation
from app.models.user import (
    DEFAULT_NOTIFICATION_PREFERENCES,
    DEFAULT_UI_PREFERENCES,
    NOTIFICATION_TYPE_SPECS,
    SETUP_LINK_TTL,
    User,
)
from app.services import (
    audit_changes,
    audit_labels,
    audit_log,
    custom_locale_store,
    directory_roles,
    proxy_auth_service,
    session_validity,
    stakeholder_service,
)
from app.services.extensions import notification_channels, notification_types
from app.services.permission_service import PermissionService
from app.services.sso_service import get_sso_config

router = APIRouter(prefix="/users", tags=["users"])

SUPPORTED_LOCALES = {"en", "de", "fr", "es", "it", "pt", "zh", "ru", "da", "ar"}


class UserCreate(BaseModel):
    email: EmailStr
    display_name: str
    password: str | None = None
    # Omitted (or null) means "the default role" — the one flagged in
    # Admin → Users & Roles → Roles, resolved in ``create_user`` (#1388).
    role: str | None = None
    send_email: bool = False
    # Optional — when set, forces the auth provider on the new user.
    # When None, falls back to the legacy heuristic (local iff a password is
    # supplied). The import flow forwards the auth_provider column so a row
    # explicitly tagged «local» (with a password) lands as a local account
    # even in SSO-enabled tenants, and vice versa (#584 follow-up).
    auth_provider: Literal["local", "sso"] | None = None


class UserUpdate(BaseModel):
    display_name: str | None = None
    email: EmailStr | None = None
    role: str | None = None
    is_active: bool | None = None
    password: str | None = None
    locale: str | None = None
    auth_provider: str | None = None  # admin only: "local" or "sso"


class NotificationPreferencesUpdate(BaseModel):
    in_app: dict[str, bool] | None = None
    email: dict[str, bool] | None = None
    # Extension-delivered channels, namespaced under "channels" so a channel
    # key can never collide with a core one. Keys for channels that are not
    # currently registered are IGNORED, not rejected: the dialog sends the
    # whole object, so a 400 for a channel that de-registered between the GET
    # and the PATCH would stop the user saving their in-app settings too.
    # Stored values for such channels are preserved, so an opt-in survives a
    # license lapse and reappears when the extension comes back.
    channels: dict[str, dict[str, bool]] | None = None


class UiPreferencesUpdate(BaseModel):
    # The key of the dashboard the homepage opens on — a built-in one
    # (``overview``, ``workspace``, ``admin``) or an admin's own. Not checked
    # against the table: a pin on a dashboard deleted or hidden later is
    # ignored by the frontend's stale-preference guard, like a tab it cannot see.
    dashboard_default_tab: str | None = Field(
        None, min_length=1, max_length=60, pattern=r"^[a-z0-9_-]+$"
    )
    # Enabled Draw.io "More Shapes" libraries the user chose to remember, in the
    # order Draw.io reports them (e.g. ["general", "uml", "archimate3"]). Restored
    # as the embedded editor's `libs` URL param so the selection survives sessions.
    diagram_libraries: list[str] | None = None


class InvitationCreate(BaseModel):
    email: EmailStr
    role: str = "viewer"
    send_email: bool = False


class UserBulkUpdateFields(BaseModel):
    role: str | None = None
    is_active: bool | None = None


class UserBulkUpdate(BaseModel):
    ids: list[str]
    updates: UserBulkUpdateFields


class UserBulkDelete(BaseModel):
    ids: list[str]


def _user_response(u: User, *, role_managed: bool) -> dict:
    """The full user record, for the Users admin and the user's own profile.

    ``role_managed`` is the request's ``_RoleLock`` answer for this account: the
    role is set by the identity provider at every sign-in and cannot be edited.
    """
    return {
        "id": str(u.id),
        "email": u.email,
        "display_name": u.display_name,
        "role": u.role,
        "is_active": u.is_active,
        "locale": u.locale or "en",
        "auth_provider": u.auth_provider or "local",
        "has_password": bool(u.password_hash),
        "pending_setup": bool(u.password_setup_token),
        "ui_preferences": u.ui_preferences or DEFAULT_UI_PREFERENCES,
        "created_at": u.created_at.isoformat() if u.created_at else None,
        "last_login": u.last_login.isoformat() if u.last_login else None,
        # Lockout state (5 failed sign-ins lock an account for 15 minutes), so
        # the Users screen can show a Locked chip and offer Unlock. Admin-only
        # payload: never in ``_user_response_lite``.
        "locked_until": u.locked_until.isoformat() if u.locked_until else None,
        "failed_login_attempts": u.failed_login_attempts or 0,
        "role_managed_externally": role_managed,
    }


class _RoleLock:
    """Which accounts' roles a directory role map sets, for one request.

    Reads the SSO settings once (``load``), never per row. A role is managed by
    the identity provider when the account is federated and a native SSO map
    (``directory_roles.native_role_map``) or the reverse-proxy map
    (``proxy_auth_service.role_map_in_force``) is in force.
    """

    def __init__(self, *, native_active: bool, proxy_active: bool) -> None:
        self.native_active = native_active
        self.proxy_active = proxy_active

    @classmethod
    def from_sso(cls, sso: dict) -> _RoleLock:
        """The lock for an SSO block the route has already read."""
        return cls(
            native_active=bool(directory_roles.native_role_map(sso)),
            proxy_active=proxy_auth_service.role_map_in_force(),
        )

    @classmethod
    async def load(cls, db: AsyncSession) -> _RoleLock:
        return cls.from_sso(await get_sso_config(db))

    def managed(self, auth_provider: str | None) -> bool:
        return directory_roles.role_is_directory_managed(
            auth_provider, native_active=self.native_active, proxy_active=self.proxy_active
        )

    def response(self, u: User) -> dict:
        return _user_response(u, role_managed=self.managed(u.auth_provider))


ROLE_MANAGED_DETAIL = "This user's role is managed by the identity provider"


# The account fields whose old/new values an ``admin.user.updated`` row carries.
# Never the password: its change is recorded as a masked marker instead.
USER_AUDIT_FIELDS = ("role", "is_active", "email", "display_name", "auth_provider", "locale")


def _user_target(u: User) -> tuple[str, str, str]:
    return ("user", str(u.id), u.email)


async def _role_label(db: AsyncSession, key: str | None) -> str | None:
    """A role named the way the Users screen names it, for an audit row; the key
    itself when no role (or label) answers to it, ``None`` for ``None``."""
    return (await audit_labels.role_labels(db, [key])).get(key, key) if key else key


async def _another_admin_remains(db: AsyncSession, leaving: User) -> bool:
    """Whether an administrator is left once ``leaving`` is deleted, demoted or deactivated.

    An active admin must leave another *active* admin behind, or nobody can
    administer the instance. A deactivated admin takes nothing away from who can
    administer today, so only the last admin *row* is kept for it — the floor
    bulk delete holds. Counting active admins for both refused every deactivated
    admin while exactly one admin was active (issue #1543).
    """
    stmt = select(func.count(User.id)).where(User.role == "admin", User.id != leaving.id)
    if leaving.is_active:
        stmt = stmt.where(User.is_active.is_(True))
    return ((await db.execute(stmt)).scalar() or 0) > 0


def _cancel_password_links(u: User) -> None:
    """Make the account's set-password and reset links worthless. Done when its
    email changes (they were sent to the old address), when it becomes an SSO
    account and when it is deactivated."""
    u.password_setup_token = None
    u.password_reset_token = None
    u.password_reset_expires_at = None


async def _follow_email_change(db: AsyncSession, u: User, new_email: str) -> None:
    """Move what is keyed by ``u``'s present address to ``new_email``.

    The pending invitation goes along: left behind, it would hand its role to
    whoever signs in with the old address through SSO, and the Pending
    Invitations list would offer to mail that address. An invitation the new
    address already has is kept and the old one dropped. The subject id of a
    sign-in by asserted email alone names the old address, so it is cleared and
    the next sign-in sets it again."""
    if u.sso_subject_id == proxy_auth_service.placeholder_subject(u.email):
        u.sso_subject_id = None
    invitation = await db.scalar(select(SsoInvitation).where(SsoInvitation.email == u.email))
    if invitation is None:
        return
    if await db.scalar(select(SsoInvitation.id).where(SsoInvitation.email == new_email)):
        await db.delete(invitation)
    else:
        invitation.email = new_email


async def _deactivate(db: AsyncSession, u: User) -> None:
    """End what a deactivated account could still sign in with, so enabling it
    again brings back neither an old session nor an old link."""
    _cancel_password_links(u)
    await session_validity.end_sessions(db, u)


def _new_setup_link(u: User | None) -> str | None:
    """Issue the set-password token a re-sent invitation carries, replacing the
    one before it; ``None`` for an account that does not set a password this way."""
    from app.api.v1.auth import generate_setup_token

    if u is None or u.password_hash or u.auth_provider == "sso" or not u.is_active:
        return None
    u.password_setup_token = generate_setup_token()
    return u.password_setup_token


def _labelled_role_change(change: dict, labels: dict[str, str]) -> dict:
    """An ``{"old", "new"}`` role change with each side's key replaced by its label
    (``labels`` from ``audit_labels.role_labels``; an unknown key reads as itself)."""
    return {side: labels.get(change[side], change[side]) for side in ("old", "new")}


def _user_response_lite(u: User) -> dict:
    """Minimal user payload for non-admin callers.

    `GET /users` feeds owner / assignee / stakeholder / signer pickers that
    every authenticated user needs, so the endpoint can't be locked behind
    `admin.users`. Instead we shape the response to the caller: non-admins get
    only what those pickers consume (`id`, `display_name`, `email`,
    `is_active`) and are denied the account-security / attacker-surface fields
    (`role`, `auth_provider`, `has_password`, `pending_setup`, `last_login`,
    `created_at`, `locale`, `ui_preferences`) that only the admin Users screen
    reads. `email` stays: pickers display and search by it, and it is already
    surfaced to non-admins via the stakeholders endpoint.
    """
    return {
        "id": str(u.id),
        "display_name": u.display_name,
        "email": u.email,
        "is_active": u.is_active,
    }


def _invitation_response(inv: SsoInvitation) -> dict:
    return {
        "id": str(inv.id),
        "email": inv.email,
        "role": inv.role,
        "invited_by": str(inv.invited_by) if inv.invited_by else None,
        "created_at": inv.created_at.isoformat() if inv.created_at else None,
    }


# ---------------------------------------------------------------------------
# Fixed-path routes MUST be declared before /{user_id} to avoid shadowing
# ---------------------------------------------------------------------------


@router.get("")
async def list_users(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
    include_inactive: bool = Query(
        False,
        description=(
            "Include disabled (is_active=False) users in the result. "
            "Default False so owner / assignee / stakeholder pickers don't "
            "list disabled accounts. The Users admin page passes True."
        ),
    ),
):
    stmt = select(User).order_by(User.display_name)
    if not include_inactive:
        stmt = stmt.where(User.is_active.is_(True))
    result = await db.execute(stmt)
    users = result.scalars().all()

    # Shape the payload to the caller. Admins (Users admin screen) get the full
    # record; everyone else gets the lite payload the pickers need — never the
    # PII / attacker-surface metadata.
    is_admin = await PermissionService.has_app_permission(db, user, "admin.users")
    if not is_admin:
        return [_user_response_lite(u) for u in users]
    lock = await _RoleLock.load(db)
    return [lock.response(u) for u in users]


@router.get("/invitations")
async def list_invitations(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Admin only — list pending invitations.

    «Pending» means the invited user has not yet actually used the system. The
    criterion is `users.last_login IS NULL` — an admin who has set a password
    on behalf of the user (PATCH /users/{id}) hasn't *accepted* anything, so
    the invitation stays on the list until the user signs in for the first
    time. This is what powers the «resend invite» UX (#539).
    """
    await PermissionService.require_permission(db, current_user, "admin.users")
    has_logged_in = (
        select(User.id)
        .where(
            User.email == SsoInvitation.email,
            User.last_login.is_not(None),
        )
        .exists()
    )
    stmt = select(SsoInvitation).where(~has_logged_in).order_by(SsoInvitation.email)
    result = await db.execute(stmt)
    return [_invitation_response(inv) for inv in result.scalars().all()]


@router.post("/invitations/{invitation_id}/resend")
async def resend_invitation_by_invitation(
    invitation_id: str,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Re-send the invitation email for a row in the Pending Invitations list.

    Looks up the matching user by email and reuses the same email shape
    as ``POST /users/{id}/resend-invitation``. Falls back to a generic
    invite when no user row exists yet (shouldn't normally happen, but
    keeps the action safe for SSO-only deployments).
    """
    await PermissionService.require_permission(db, current_user, "admin.users")

    inv_result = await db.execute(
        select(SsoInvitation).where(SsoInvitation.id == uuid.UUID(invitation_id))
    )
    inv = inv_result.scalar_one_or_none()
    if not inv:
        raise HTTPException(404, "Invitation not found")

    from app.services.email_service import _get_app_title, send_notification_email

    user_result = await db.execute(select(User).where(User.email == inv.email))
    matching_user = user_result.scalar_one_or_none()

    sso_cfg = await get_sso_config(db)
    sso_enabled = sso_cfg.get("enabled", False)
    title, message, link = _build_invite_email(
        app_title=_get_app_title(),
        # With SSO on, the mail leads to the sign-in page and carries no token.
        setup_token=None if sso_enabled else _new_setup_link(matching_user),
        sso_enabled=sso_enabled,
    )

    try:
        sent = await send_notification_email(to=inv.email, title=title, message=message, link=link)
    except Exception as exc:
        import logging

        logging.getLogger(__name__).exception("Failed to resend invitation email to %s", inv.email)
        raise HTTPException(
            502,
            "Failed to send invitation email. Check the email settings and "
            "server logs for details.",
        ) from exc

    if not sent:
        raise HTTPException(
            400,
            "Email is not configured. Configure an email sending method in admin "
            "settings before resending.",
        )

    await audit_log.record(
        db,
        action="admin.user.invitation.resent",
        category="admin",
        actor=current_user,
        subject_email=inv.email,
        target=("invitation", str(inv.id), inv.email),
    )
    await db.commit()
    return {"email_sent": True, "sent_to": inv.email}


@router.delete("/invitations/{invitation_id}", status_code=204)
async def delete_invitation(
    invitation_id: str,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Admin only — delete/revoke a pending SSO invitation."""
    await PermissionService.require_permission(db, current_user, "admin.users")

    result = await db.execute(
        select(SsoInvitation).where(SsoInvitation.id == uuid.UUID(invitation_id))
    )
    inv = result.scalar_one_or_none()
    if not inv:
        raise HTTPException(404, "Invitation not found")

    await audit_log.record(
        db,
        action="admin.user.invitation.deleted",
        category="admin",
        actor=current_user,
        subject_email=inv.email,
        target=("invitation", str(inv.id), inv.email),
        context={"role": await _role_label(db, inv.role)},
    )
    await db.delete(inv)
    await db.commit()


@router.get("/me/notification-preferences")
async def get_notification_preferences(
    current_user: User = Depends(get_current_user),
):
    """Stored opt-ins, plus what the dialog needs to render itself.

    ``types`` is served rather than hardcoded in the frontend because the two
    lists had already drifted: fourteen emitted types appeared in neither, so
    they could not be configured at all. The dialog renders one row per entry
    here, so adding a type to ``NOTIFICATION_TYPE_SPECS`` is all it takes.
    """
    prefs = current_user.notification_preferences or DEFAULT_NOTIFICATION_PREFERENCES
    return {
        **prefs,
        "available_channels": notification_channels.channel_descriptors(),
        "types": [
            {
                "key": spec.key,
                "in_app_default": spec.in_app_default,
                "email_default": spec.email_default,
                "in_app_only": spec.in_app_only,
                "email_locked": spec.email_locked,
            }
            for spec in NOTIFICATION_TYPE_SPECS
            if spec.user_configurable
        ]
        # Types a live extension declared in its manifest (SDK 1.11), after
        # core's own so the dialog keeps its familiar order. These carry a
        # ``label`` resolved for the viewer's locale — core has no i18n key
        # for a type it did not define — and the owning ``extension_key``.
        + notification_types.type_descriptors(current_user.locale),
    }


@router.patch("/me/notification-preferences")
async def update_notification_preferences(
    body: NotificationPreferencesUpdate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    # deepcopy, not dict(): the column default shares its inner per-channel
    # dicts with DEFAULT_NOTIFICATION_PREFERENCES, so a nested in-place write
    # here would edit the module constant for the life of the process.
    prefs = copy.deepcopy(current_user.notification_preferences or DEFAULT_NOTIFICATION_PREFERENCES)

    if body.in_app is not None:
        prefs["in_app"] = {**prefs.get("in_app", {}), **body.in_app}
    if body.email is not None:
        prefs["email"] = {**prefs.get("email", {}), **body.email}
    if body.channels is not None:
        live = set(notification_channels.registered_channel_keys())
        known_types = {spec.key for spec in NOTIFICATION_TYPE_SPECS if spec.user_configurable}
        known_types |= set(notification_types.registered_type_keys())
        stored = dict(prefs.get("channels") or {})
        for channel_key, values in body.channels.items():
            if channel_key not in live:
                continue
            stored[channel_key] = {
                **stored.get(channel_key, {}),
                # Bounded to the types the dialog actually offers, so this
                # surface cannot be used to grow the JSONB blob arbitrarily.
                **{t: v for t, v in values.items() if t in known_types},
            }
        prefs["channels"] = stored

    current_user.notification_preferences = prefs
    await db.commit()
    return prefs


@router.get("/me/ui-preferences")
async def get_ui_preferences(
    current_user: User = Depends(get_current_user),
):
    return current_user.ui_preferences or DEFAULT_UI_PREFERENCES


@router.patch("/me/ui-preferences")
async def update_ui_preferences(
    body: UiPreferencesUpdate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    prefs = dict(current_user.ui_preferences or DEFAULT_UI_PREFERENCES)
    data = body.model_dump(exclude_unset=True)

    if "dashboard_default_tab" in data:
        value = data["dashboard_default_tab"]
        if value is None:
            prefs.pop("dashboard_default_tab", None)
        else:
            prefs["dashboard_default_tab"] = value

    if "diagram_libraries" in data:
        libs = data["diagram_libraries"]
        if libs is None:
            prefs.pop("diagram_libraries", None)
        else:
            prefs["diagram_libraries"] = libs

    current_user.ui_preferences = prefs
    await db.commit()
    return prefs


@router.patch("/bulk")
async def bulk_update_users(
    body: UserBulkUpdate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Admin only — bulk update role and/or is_active for many users at once.

    Only `role` and `is_active` are bulk-editable. Email, password, locale and
    auth_provider are per-user identity / sensitive fields and stay one-by-one.
    """
    await PermissionService.require_permission(db, current_user, "admin.users")

    data = body.updates.model_dump(exclude_unset=True)
    if not data:
        raise HTTPException(400, "No updates provided")
    if not body.ids:
        raise HTTPException(400, "No user ids provided")

    if "role" in data:
        role_result = await db.execute(select(Role).where(Role.key == data["role"]))
        if not role_result.scalar_one_or_none():
            raise HTTPException(400, f"Unknown role '{data['role']}'")

    try:
        target_uuids = [uuid.UUID(i) for i in body.ids]
    except ValueError as exc:
        raise HTTPException(400, f"Invalid user id: {exc}") from exc

    result = await db.execute(select(User).where(User.id.in_(target_uuids)))
    users = result.scalars().all()
    if not users:
        raise HTTPException(404, "No matching users found")

    # Self-lockout guard. Distinct from the last-admin guard below: that one asks
    # "does *an* admin remain?", this one asks "are you demoting or deactivating
    # *yourself*?" — a mistake that stays possible with other admins around, and
    # one only another admin can undo. ``current_user.role`` is the DB column, so
    # an impersonation session cannot dodge it. Hard 400 rather than the
    # skip-with-reason shape used by bulk-delete: this endpoint returns a bare
    # list of users, and the UI already excludes the caller before it gets here.
    if current_user.id in {u.id for u in users}:
        if data.get("is_active") is False:
            raise HTTPException(
                400,
                "Your own account is in the selection. You cannot deactivate your "
                "own account — deselect it first.",
            )
        if current_user.role == "admin" and data.get("role", "admin") != "admin":
            raise HTTPException(
                400,
                "Your own account is in the selection. You cannot change your own "
                "role away from admin — ask another administrator, or deselect "
                "yourself first.",
            )

    # A role a directory role map sets cannot be changed by hand: the next sign-in
    # would revert it. Refused for the whole call, like the guards around it.
    lock = await _RoleLock.load(db)
    if "role" in data:
        managed = sorted(
            u.email for u in users if u.role != data["role"] and lock.managed(u.auth_provider)
        )
        if managed:
            raise HTTPException(
                400,
                "The role of these users is managed by the identity provider: "
                f"{', '.join(managed)}. Deselect them first.",
            )

    # Guard against losing the last admin via bulk role change or deactivation.
    # We evaluate the *post-change* state and refuse if zero active admins
    # would remain.
    needs_admin_guard = ("role" in data and data["role"] != "admin") or (
        "is_active" in data and data["is_active"] is False
    )
    if needs_admin_guard:
        target_ids_set = {u.id for u in users}
        all_admins_result = await db.execute(
            select(User).where(User.role == "admin", User.is_active.is_(True))
        )
        remaining_admins = 0
        for admin_user in all_admins_result.scalars().all():
            if admin_user.id in target_ids_set:
                still_admin = data.get("role", admin_user.role) == "admin"
                still_active = data.get("is_active", admin_user.is_active)
                if still_admin and still_active:
                    remaining_admins += 1
            else:
                remaining_admins += 1
        if remaining_admins < 1:
            raise HTTPException(
                400,
                "Bulk change would leave no active admin. "
                "Keep at least one user with the admin role and active status.",
            )

    changed: list[tuple[str, dict]] = []
    for u in users:
        before = {field: getattr(u, field) for field in data}
        for field, value in data.items():
            setattr(u, field, value)
        if before.get("is_active") and data["is_active"] is False:
            await _deactivate(db, u)
        user_changes = audit_log.diff(before, data)
        if user_changes:
            changed.append((u.email, user_changes))

    # Re-applying values every selected user already holds changes nothing,
    # and "nothing changed" is not an audit event.
    if changed:
        labels = await audit_labels.role_labels(
            db,
            [
                side
                for _, c in changed
                if "role" in c
                for side in (c["role"]["old"], c["role"]["new"])
            ],
        )
        items = []
        for email, user_changes in changed:
            for field, change in user_changes.items():
                if field == "role":
                    change = _labelled_role_change(change, labels)
                items.append(
                    audit_changes.item(
                        "user.changed",
                        user=email,
                        field=field,
                        old=change["old"],
                        new=change["new"],
                    )
                )
        await audit_log.record(
            db,
            action="admin.user.bulk_updated",
            category="admin",
            actor=current_user,
            target=("users", None, None),
            context={"count": len(users)},
            items=[*audit_changes.cap_items(items)],
        )
    await db.commit()

    refreshed = await db.execute(select(User).where(User.id.in_(target_uuids)))
    return [lock.response(u) for u in refreshed.scalars().all()]


@router.post("/bulk-delete")
async def bulk_delete_users(
    body: UserBulkDelete,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Admin only — hard-delete many users at once.

    Matches the single-row constraint in the admin UI: only deactivated users
    can be deleted. Active users in the selection are skipped and surfaced in
    the response so the admin can deactivate them first.
    """
    await PermissionService.require_permission(db, current_user, "admin.users")

    if not body.ids:
        raise HTTPException(400, "No user ids provided")

    try:
        target_uuids = [uuid.UUID(i) for i in body.ids]
    except ValueError as exc:
        raise HTTPException(400, f"Invalid user id: {exc}") from exc

    result = await db.execute(select(User).where(User.id.in_(target_uuids)))
    users = result.scalars().all()

    skipped: list[dict[str, str]] = []
    deletable: list[User] = []
    for u in users:
        if u.id == current_user.id:
            skipped.append({"id": str(u.id), "reason": "Cannot delete your own account"})
            continue
        if u.is_active:
            skipped.append({"id": str(u.id), "reason": "User is active — deactivate first"})
            continue
        deletable.append(u)

    # Block removing the last active admin even via bulk-delete (defense in
    # depth: deactivated admins can theoretically still be reactivated, but
    # leaving zero admin *rows* would be irrecoverable).
    admin_count_result = await db.execute(select(func.count(User.id)).where(User.role == "admin"))
    total_admins = admin_count_result.scalar() or 0
    deletable_admin_ids = {u.id for u in deletable if u.role == "admin"}
    if total_admins - len(deletable_admin_ids) < 1 and deletable_admin_ids:
        raise HTTPException(
            400,
            "Bulk delete would remove the last admin user. "
            "Keep at least one user with the admin role.",
        )

    await audit_log.record(
        db,
        action="admin.user.bulk_deleted",
        category="admin",
        actor=current_user,
        target=("users", None, None),
        context={"count": len(deletable), "skipped": len(skipped)},
        items=[
            *audit_changes.cap_items(
                [audit_changes.item("user.deleted", user=u.email) for u in deletable]
            )
        ],
    )

    # The stakeholder rows go first, explicitly, so their cards say who left
    # and are re-scored (the FK cascade would drop them silently).
    await stakeholder_service.remove_user_assignments(db, deletable, actor_id=current_user.id)
    deleted_count = 0
    for u in deletable:
        await db.execute(delete(SsoInvitation).where(SsoInvitation.email == u.email))
        await db.delete(u)
        deleted_count += 1

    await db.commit()
    return {"deleted": deleted_count, "skipped": skipped}


# ---------------------------------------------------------------------------
# Parameterized routes — /{user_id} catch-all comes after fixed paths
# ---------------------------------------------------------------------------


@router.get("/{user_id}")
async def get_user(
    user_id: str,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    result = await db.execute(select(User).where(User.id == uuid.UUID(user_id)))
    u = result.scalar_one_or_none()
    if not u:
        raise HTTPException(404, "User not found")

    # Full record only for admins or the user reading their own profile;
    # everyone else gets the lite payload (mirrors list_users).
    is_admin = await PermissionService.has_app_permission(db, current_user, "admin.users")
    is_self = str(current_user.id) == user_id
    if not (is_admin or is_self):
        return _user_response_lite(u)
    return (await _RoleLock.load(db)).response(u)


INVITE_ALLOWED_ROLES: set[str] = {"member", "viewer"}


@router.post("", status_code=201)
async def create_user(
    body: UserCreate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    # admin.users grants full create-any-role power; users.invite is the
    # delegated variant for stakeholder/owner pickers and is gated to
    # non-privileged roles below.
    is_admin = await PermissionService.check_permission(db, current_user, "admin.users")
    can_invite = is_admin or await PermissionService.check_permission(
        db, current_user, "users.invite"
    )
    if not can_invite:
        raise HTTPException(403, "Insufficient permissions")

    # No role given means the admin-configured default role — the same one
    # self-registration and SSO provisioning hand out (#1388). Imported here
    # for the same reason as ``generate_setup_token`` below.
    from app.api.v1.auth import _default_role_key

    default_role = await _default_role_key(db)
    role_key = body.role or default_role

    # Validate role key exists in roles table
    role_result = await db.execute(select(Role).where(Role.key == role_key))
    if not role_result.scalar_one_or_none():
        raise HTTPException(400, f"Unknown role '{role_key}'")

    # Privilege-escalation guard: a users.invite holder without admin.users
    # may only create users with non-privileged roles. The default role counts
    # as one: every self-registered or SSO-provisioned account already gets
    # it, and a wildcard role can never be made the default (``roles.py``).
    delegated_roles = INVITE_ALLOWED_ROLES | {default_role}
    if not is_admin and role_key not in delegated_roles:
        raise HTTPException(
            403,
            f"Inviting users with role '{role_key}' requires admin.users. "
            f"Allowed delegated roles: {sorted(delegated_roles)}",
        )

    email = body.email.lower().strip()

    existing = await db.execute(select(User).where(User.email == email))
    if existing.scalar_one_or_none():
        raise HTTPException(409, "A user with this email already exists")

    # Also check if an SSO invitation already exists for this email
    existing_inv = await db.execute(select(SsoInvitation).where(SsoInvitation.email == email))
    if existing_inv.scalar_one_or_none():
        raise HTTPException(409, "An invitation for this email already exists")

    # Decide the auth provider for the new user. When the caller passes an
    # explicit value (e.g. the import flow forwarding the `auth_provider`
    # column from the sheet), honour it; otherwise fall back to the legacy
    # heuristic (local iff a password is supplied).
    sso_cfg = await get_sso_config(db)
    sso_enabled = sso_cfg.get("enabled", False)

    if body.auth_provider == "local":
        # A local account may be created without a password: it gets a
        # single-use setup token (below) so the user picks their own
        # password on first login. When no invite email is sent, the
        # setup link is returned in the response so the creator can hand
        # it over out-of-band (and «Forgot password» can re-deliver it).
        auth_provider = "local"
    elif body.auth_provider == "sso":
        auth_provider = "sso"
        if not sso_enabled:
            raise HTTPException(
                400,
                "Cannot create an SSO account when SSO is disabled. "
                "Enable SSO in admin settings first.",
            )
    else:
        # Legacy heuristic — no explicit provider passed. A password means
        # a local account. Without a password we default to SSO when it's
        # enabled (the invite binds the SSO identity on first sign-in);
        # otherwise the account is local and password-less, relying on the
        # setup-token flow rather than being rejected.
        if not body.password:
            auth_provider = "sso" if sso_enabled else "local"
        else:
            auth_provider = "local"

    pw_hash = hash_password(body.password) if body.password else None

    # For local accounts created without a password, generate a single-use
    # setup token. The invite email links to /auth/set-password?token=<...>
    # so the user picks their own password — the password never has to
    # travel through an import sheet or the admin's clipboard.
    from app.api.v1.auth import generate_setup_token

    setup_token = generate_setup_token() if auth_provider == "local" and not body.password else None

    u = User(
        email=email,
        display_name=body.display_name,
        password_hash=pw_hash,
        role=role_key,
        auth_provider=auth_provider,
        password_setup_token=setup_token,
    )
    db.add(u)

    # Create the SsoInvitation row only when the admin actually asked to
    # send an invite email. The row carries two semantics: (a) it's what
    # drives the «Invited» chip in the admin grid (and the pending
    # invitations list that powers the resend-invite UX, #539), and (b)
    # it's the email→role binding the SSO callback consults *only when no
    # User row exists yet*. The create_user path always creates the User
    # row with the role baked in above, so the SSO callback's «link
    # existing user» branch uses `user.role` directly — no SsoInvitation
    # needed for role binding in this scenario (#584).
    if body.send_email:
        sso_inv = SsoInvitation(
            email=email,
            role=role_key,
            invited_by=current_user.id,
        )
        db.add(sso_inv)

    # Flush first so the row has its id for the audit target.
    await db.flush()
    await audit_log.record(
        db,
        action="admin.user.created",
        category="admin",
        actor=current_user,
        subject_email=email,
        target=_user_target(u),
        context={
            "role": await _role_label(db, role_key),
            "auth_provider": auth_provider,
            "invited": body.send_email,
        },
    )
    await db.commit()
    await db.refresh(u)

    # Send invitation email if requested. The user has already been
    # committed above, so we don't roll back on email failure — instead
    # we surface the SMTP error in the response so the admin can see it
    # and re-send (e.g. via the test-email endpoint after fixing creds).
    response = _RoleLock.from_sso(sso_cfg).response(u)
    if body.send_email:
        from app.services.email_service import _get_app_title, send_notification_email

        invite_title, invite_message, invite_link = _build_invite_email(
            app_title=_get_app_title(),
            setup_token=u.password_setup_token,
            sso_enabled=sso_enabled,
        )

        try:
            sent = await send_notification_email(
                to=email,
                title=invite_title,
                message=invite_message,
                link=invite_link,
            )
            response["email_sent"] = bool(sent)
            if not sent:
                response["email_error"] = (
                    "Email is not configured, so the invitation email could not "
                    "be sent. The account was created — configure an email "
                    "sending method in admin settings and re-send manually if needed."
                )
        except Exception:
            import logging

            logging.getLogger(__name__).exception("Failed to send invitation email to %s", email)
            response["email_sent"] = False
            response["email_error"] = (
                "The account was created, but the invitation email could not be "
                "sent. Check the email settings and server logs for details."
            )

    return response


def _build_invite_email(
    *, app_title: str, setup_token: str | None, sso_enabled: bool
) -> tuple[str, str, str]:
    """Return (title, message, link) for an invitation email."""
    invite_title = f"You've been invited to {app_title}"
    if setup_token and not sso_enabled:
        invite_message = (
            f"You have been invited to join {app_title}. "
            "Click the button below to set your password and get started. "
            f"The link is valid for {SETUP_LINK_TTL.days} days."
        )
        invite_link = f"/auth/set-password?token={setup_token}"
    elif sso_enabled:
        invite_message = (
            f"You have been invited to join {app_title}. Click the button below to sign in."
        )
        invite_link = "/"
    else:
        invite_message = (
            f"You have been invited to join {app_title}. "
            "A password has been set for your account. "
            "Click the button below to sign in."
        )
        invite_link = "/"
    return invite_title, invite_message, invite_link


@router.patch("/{user_id}")
async def update_user(
    user_id: str,
    body: UserUpdate,
    request: Request,
    response: Response,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    is_admin = await PermissionService.has_app_permission(db, current_user, "admin.users")
    is_self = str(current_user.id) == user_id
    if not is_admin and not is_self:
        raise HTTPException(403, "Admin only or own profile")

    result = await db.execute(select(User).where(User.id == uuid.UUID(user_id)))
    u = result.scalar_one_or_none()
    if not u:
        raise HTTPException(404, "User not found")

    data = body.model_dump(exclude_unset=True)
    # Read before ``password`` is popped below. An administrator setting someone
    # else's password is an admin action, not this one.
    changes_own_password = is_self and "password" in data
    sets_password = "password" in data
    before = {field: getattr(u, field) for field in USER_AUDIT_FIELDS}

    # Non-admin can only update own display_name, password, and locale
    if not is_admin:
        allowed = {"display_name", "password", "locale"}
        if not set(data.keys()).issubset(allowed):
            raise HTTPException(403, "Non-admin can only update display_name, password, and locale")

    lock = await _RoleLock.load(db)
    if "role" in data:
        role_result = await db.execute(select(Role).where(Role.key == data["role"]))
        if not role_result.scalar_one_or_none():
            raise HTTPException(400, f"Unknown role '{data['role']}'")
        # A role a directory role map sets is refused when it would change, judged
        # on the account as this edit leaves it (the same PATCH may switch
        # ``auth_provider``). The edit dialog re-sends the role unchanged, which
        # stays allowed.
        provider_after = data.get("auth_provider", u.auth_provider)
        if data["role"] != u.role and lock.managed(provider_after):
            raise HTTPException(400, ROLE_MANAGED_DETAIL)
        # Self-demotion guard, checked before the last-admin count so the more
        # specific message wins. An admin who drops their own role loses the
        # admin UI in the same request, and only another admin can give it back
        # — the fact that other admins happen to exist does not make that a
        # recoverable mistake for the person who made it. Re-sending your own
        # current role is a no-op and stays allowed.
        if is_self and u.role == "admin" and data["role"] != "admin":
            raise HTTPException(
                400,
                "Cannot change your own role away from admin. "
                "Ask another administrator to change it for you.",
            )
        # Prevent last admin from losing admin role
        if (
            u.role == "admin"
            and data["role"] != "admin"
            and not await _another_admin_remains(db, u)
        ):
            raise HTTPException(400, "Cannot remove the last admin role")

    # Deactivating yourself signs you out of administration exactly like a
    # self-demotion does, so it is refused on the same grounds. Role-independent
    # and mirrors "Cannot delete your own account" below: only ``admin.users``
    # holders can reach this field at all (non-admin self-updates 403 above).
    if is_self and data.get("is_active") is False:
        raise HTTPException(400, "Cannot deactivate your own account.")
    # The last active admin stays active: the floor the role change above and
    # the delete below hold, and the one the bulk change holds.
    if (
        data.get("is_active") is False
        and u.is_active
        and u.role == "admin"
        and not await _another_admin_remains(db, u)
    ):
        raise HTTPException(400, "Cannot deactivate the last active admin")

    if "email" in data:
        existing = await db.execute(
            select(User).where(User.email == data["email"], User.id != u.id)
        )
        if existing.scalar_one_or_none():
            raise HTTPException(409, "A user with this email already exists")

    if "locale" in data:
        # A built-in locale, or a custom language an admin added and enabled.
        locale = data["locale"]
        built_in = locale in SUPPORTED_LOCALES
        if not built_in and not await custom_locale_store.is_enabled_code(db, locale):
            raise HTTPException(400, f"Unsupported locale '{locale}'")

    if "email" in data and data["email"] != u.email:
        _cancel_password_links(u)
        await _follow_email_change(db, u, data["email"])
    sessions_end = False

    if "auth_provider" in data:
        new_provider = data.pop("auth_provider")
        if new_provider not in ("local", "sso"):
            raise HTTPException(400, "auth_provider must be 'local' or 'sso'")
        if new_provider != u.auth_provider:
            u.auth_provider = new_provider
            if new_provider == "sso":
                # Clear sso_subject_id so it gets linked on next SSO login
                u.sso_subject_id = None
                _cancel_password_links(u)
            elif new_provider == "local":
                u.sso_subject_id = None
            sessions_end = True

    if "password" in data:
        # Block password changes for SSO users
        if u.auth_provider == "sso":
            raise HTTPException(400, "Cannot set password for SSO users")
        u.password_hash = hash_password(data.pop("password"))
        # Setting a password from the admin side invalidates the one-time
        # setup link (so the legacy email link can no longer overwrite the
        # admin-chosen password). The matching SsoInvitation row is NOT
        # deleted here: the *user* hasn't accepted yet — admin merely set
        # their credentials on their behalf. The invitation stays on the
        # Pending list so admin can still resend it, and disappears once
        # the user signs in for the first time (#539).
        u.password_setup_token = None
        sessions_end = True

    if sessions_end:
        await session_validity.end_sessions(db, u)
    if u.is_active and data.get("is_active") is False:
        await _deactivate(db, u)

    for field, value in data.items():
        setattr(u, field, value)

    if changes_own_password:
        await audit_log.record(
            db, action="auth.password.changed", category="auth", actor=current_user
        )
    after = {field: getattr(u, field) for field in USER_AUDIT_FIELDS}
    changes = audit_log.diff(before, after, keys=USER_AUDIT_FIELDS)
    if sets_password and not changes_own_password:
        # An administrator set someone else's password: say so, never what to.
        changes["password"] = {"old": audit_log.MASK, "new": audit_log.MASK}
    # A user editing their own profile (name, locale) is not an administrative
    # act, so only an ``admin.users`` holder's edit is recorded — their own
    # profile included. The self-service password change above is its own row.
    if changes and is_admin:
        if "role" in changes:
            # Named the way the Users screen names them, not by key.
            labels = await audit_labels.role_labels(
                db, [changes["role"]["old"], changes["role"]["new"]]
            )
            changes["role"] = _labelled_role_change(changes["role"], labels)
        await audit_log.record(
            db,
            action="admin.user.updated",
            category="admin",
            actor=current_user,
            subject_email=u.email,
            target=_user_target(u),
            changes=changes,
        )
    await db.commit()
    if sessions_end and is_self:
        from app.api.v1.auth import renew_own_session

        renew_own_session(request, response, u)
    return lock.response(u)


@router.post("/{user_id}/unlock")
async def unlock_user(
    user_id: str,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Admin only — lift a sign-in lockout before it expires.

    Five failed password attempts lock an account for 15 minutes
    (``auth.login``). This clears the failure counter and the lock so the user
    can sign in again at once, and records ``admin.user.unlocked`` with what
    was cleared.
    """
    await PermissionService.require_permission(db, current_user, "admin.users")

    try:
        uid = uuid.UUID(user_id)
    except ValueError as exc:
        raise HTTPException(404, "User not found") from exc
    result = await db.execute(select(User).where(User.id == uid))
    u = result.scalar_one_or_none()
    if not u:
        raise HTTPException(404, "User not found")

    # Only what was actually cleared is reported. Unlocking an account that
    # holds no lock and no failed attempts is a no-op: it answers 200 as before
    # but records nothing.
    changes = audit_log.diff(
        {
            "failed_login_attempts": u.failed_login_attempts or 0,
            "locked_until": u.locked_until.isoformat() if u.locked_until else None,
        },
        {"failed_login_attempts": 0, "locked_until": None},
    )
    u.failed_login_attempts = 0
    u.locked_until = None
    if changes:
        await audit_log.record(
            db,
            action="admin.user.unlocked",
            category="admin",
            actor=current_user,
            subject_email=u.email,
            target=_user_target(u),
            changes=changes,
        )
    await db.commit()
    return (await _RoleLock.load(db)).response(u)


@router.delete("/{user_id}", status_code=204)
async def delete_user(
    user_id: str,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    await PermissionService.require_permission(db, current_user, "admin.users")

    if str(current_user.id) == user_id:
        raise HTTPException(400, "Cannot delete your own account")

    result = await db.execute(select(User).where(User.id == uuid.UUID(user_id)))
    u = result.scalar_one_or_none()
    if not u:
        raise HTTPException(404, "User not found")

    # Prevent removing the last admin so the instance stays manageable.
    if u.role == "admin" and not await _another_admin_remains(db, u):
        if u.is_active:
            raise HTTPException(400, "Cannot delete the last active admin")
        raise HTTPException(400, "Cannot delete the last admin user")

    # Hard delete. Migration 070 added ON DELETE SET NULL on author / owner /
    # assignee FKs and ON DELETE CASCADE was already in place for the
    # user-scoped tables (stakeholders, comments, bookmarks, favorites, saved
    # reports, notifications, survey responses), so PostgreSQL handles the
    # fan-out. Also remove any pending SSO invitation for the same email so
    # the row doesn't survive and re-grant the role on next SSO login.
    await audit_log.record(
        db,
        action="admin.user.deleted",
        category="admin",
        actor=current_user,
        subject_email=u.email,
        target=_user_target(u),
        context={
            "role": await _role_label(db, u.role),
            "display_name": u.display_name,
        },
    )
    # Stakeholder rows go first, explicitly: an event on each card and a
    # re-score, where the cascade would drop them and leave the score standing.
    await stakeholder_service.remove_user_assignments(db, [u], actor_id=current_user.id)
    await db.execute(delete(SsoInvitation).where(SsoInvitation.email == u.email))
    await db.delete(u)
    await db.commit()
