from __future__ import annotations

import logging
import secrets
from datetime import datetime, timedelta, timezone
from typing import Any, NoReturn

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel
from sqlalchemy import delete, func, or_, select, text, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user, get_optional_user
from app.config import settings
from app.core.rate_limit import limiter
from app.core.security import create_access_token, hash_password, verify_password
from app.database import get_db
from app.models.sso_invitation import SsoInvitation
from app.models.user import SETUP_LINK_TTL, User
from app.schemas.auth import (
    ImpersonateRequest,
    LoginRequest,
    RegisterRequest,
    TokenResponse,
    UserResponse,
)
from app.services import (
    audit_labels,
    audit_log,
    directory_roles,
    email_service,
    proxy_auth_service,
    session_validity,
    sso_service,
)
from app.services.public_url import public_base_url
from app.services.session_activity import touch_last_login

# SSO / OIDC machinery lives in ``app.services.sso_service`` so more than one
# route module can reuse it (user login here, SSO-gated portals in
# ``web_portals``). The underscore-aliased re-exports keep this module's route
# bodies — and ``app.api.v1.users`` which imports ``_get_sso_config`` — working
# unchanged.
from app.services.sso_service import PROVIDER_LABELS
from app.services.sso_service import discover_oidc as _discover_oidc
from app.services.sso_service import get_general_settings as _get_general_settings
from app.services.sso_service import get_provider_config as _get_provider_config

router = APIRouter(prefix="/auth", tags=["auth"])
logger = logging.getLogger(__name__)

AUTH_COOKIE = "access_token"
# Shared by setting and deleting the cookie: a delete that names another path
# or SameSite leaves the original in place. SameSite=Lax is the CSRF control.
_AUTH_COOKIE_FLAGS = {"httponly": True, "samesite": "lax", "path": "/api"}
_FORWARDED_PROTO = "x-forwarded-proto"


def _is_secure_request(request: Request) -> bool:
    """Detect whether the original client connection used HTTPS.

    Checks X-Forwarded-Proto (set by reverse proxies / TLS terminators)
    and falls back to the request URL scheme. This avoids hardcoding
    Secure=True for 'production' environments that run behind plain HTTP
    (e.g. local-network deployments without TLS).
    """
    forwarded_proto = request.headers.get(_FORWARDED_PROTO)
    return forwarded_proto == "https" or request.url.scheme == "https"


def _set_auth_cookie(response: Response, token: str, *, secure: bool) -> None:
    """Set an httpOnly cookie carrying the JWT.

    - httponly: prevents JS from reading the token (XSS-safe)
    - samesite "lax": sent on same-site navigations, blocked cross-site
    - secure: only over HTTPS (auto-detected from the request)
    - path restricted to /api so the cookie isn't sent for static assets
    """
    response.set_cookie(
        key=AUTH_COOKIE,
        value=token,
        secure=secure,
        max_age=settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60,
        **_AUTH_COOKIE_FLAGS,
    )


def _clear_auth_cookie(response: Response, *, secure: bool) -> None:
    """Delete the auth cookie."""
    response.delete_cookie(key=AUTH_COOKIE, secure=secure, **_AUTH_COOKIE_FLAGS)


# ---------------------------------------------------------------------------
# Security audit log (``services/audit_log.py``)
# ---------------------------------------------------------------------------

_LOGIN_FAILED = "auth.login.failed"
_SSO_FAILED = "auth.sso.failed"
_PROXY_FAILED = "auth.proxy_session.failed"

SUBJECT_MISMATCH_DETAIL = (
    "This account is already linked to a different identity at your identity provider. "
    "Ask an administrator to reset the link: in Users & Roles, edit the account, set its "
    "Authentication Method to local and save, then set it back to SSO and save. "
    "The next SSO sign-in links it again."
)


def _provision_reason(exc: HTTPException) -> str:
    """The audit log's reason code for a refusal from ``_provision_federated_user``."""
    if exc.status_code != 409:
        return "no_account"
    return "subject_mismatch" if exc.detail == SUBJECT_MISMATCH_DETAIL else "local_account"


async def _role_label(db: AsyncSession, key: str) -> str:
    """The label a role is shown under, for an audit row; the key itself when no
    role (or no label) answers to it."""
    return (await audit_labels.role_labels(db, [key])).get(key, key)


async def _fail(
    db: AsyncSession,
    status_code: int,
    detail: Any,
    *,
    action: str,
    subject_email: str | None = None,
    actor: User | None = None,
    details: dict[str, Any] | None = None,
) -> NoReturn:
    """Record a refused authentication attempt, commit it, then raise.

    ``get_db`` never commits, so an audit row flushed on a path that then raises
    is rolled back with the request — and a failed sign-in that leaves no trace
    is exactly what the audit log exists to prevent. Every recorded failure of
    the auth routes goes through here, so the commit cannot be forgotten on one
    branch, and the response is the very ``HTTPException(status_code, detail)``
    the route raised before the log existed. The commit also persists what the
    route had pending, which is intended: on a wrong password that is the
    failed-attempt counter and the lockout.

    This is the one deliberate exception to "a helper never commits a session it
    was handed": it is not a reusable helper but the tail of a request that is
    about to end in an error. ``tests/services/test_auth_audit_guard.py`` pins
    both its shape and that no recording route raises around it.
    """
    await audit_log.record(
        db,
        action=action,
        category="auth",
        outcome="failure",
        actor=actor,
        subject_email=subject_email,
        details=details,
    )
    await db.commit()
    raise HTTPException(status_code, detail)


def _session_block(user: User) -> tuple[str, str] | None:
    """Why ``user`` may not be handed a session: ``(reason, detail)``, or None.

    The reason is the audit log's code; the detail is the 403 body. Shared by
    ``_issue_session`` and the routes that record the refusal before calling it.
    """
    if not user.is_active:
        return "inactive", "Account disabled"
    expires = user.access_expires_at
    now = datetime.now(timezone.utc)
    if expires is not None and expires < now:  # pragma: no mutate, <= differs only at that µs
        return "expired", "Account access has expired"
    return None


MCP_TOKEN_NOT_EXCHANGEABLE = "A token of an MCP connection cannot be exchanged for a new session"


def _refuse_mcp_connection_token(request: Request) -> None:
    """403 for a token minted for an MCP connection (``msid``).

    Such a token lives an hour and dies with its connection. Exchanged here for
    an ordinary session it would outlive both, so a revoked connection would
    keep a way in. The MCP server renews through ``/auth/mcp/sessions/refresh``.
    Reads the claims ``get_current_user`` kept on the request."""
    if "msid" in request.state.token_claims:
        raise HTTPException(403, MCP_TOKEN_NOT_EXCHANGEABLE)


SESSION_TOO_OLD = "You signed in too long ago to renew this session. Sign in again."


def _refuse_aged_session(request: Request) -> None:
    """401 when the sign-in behind the request is past ``SESSION_MAX_AGE_DAYS``.

    Called by every route that swaps a session token for a new one, so none of
    them is a way round the limit of ``/auth/refresh``."""
    if session_validity.too_old_to_renew(request.state.token_claims, datetime.now(timezone.utc)):
        raise HTTPException(401, SESSION_TOO_OLD)


def renew_own_session(request: Request, response: Response, user: User) -> None:
    """Give the person who just ended their own sessions a fresh cookie, so the
    browser they did it in stays signed in.

    The new token keeps the time of the original sign-in and an active
    impersonation. An MCP connection's token gets none: it is not a browser
    session and must not become one."""
    claims = request.state.token_claims
    if "msid" in claims:
        return
    token = create_access_token(
        user.id,
        user.role,
        impersonated_role=claims.get("impersonated_role"),
        signed_in_at=session_validity.signed_in_at(claims),
    )
    _set_auth_cookie(response, token, secure=_is_secure_request(request))


async def _federated_user_exists(
    db: AsyncSession, *, subject_id: str, email: str, subject_trusted: bool
) -> bool:
    """Whether ``_provision_federated_user`` would find an account rather than
    create one — what the audit row's ``created`` flag reports. Same keys as the
    provisioner: the email, and the subject only when it is trusted."""
    match = User.email == email
    if subject_trusted:
        match = or_(User.sso_subject_id == subject_id, match)
    return await db.scalar(select(User.id).where(match)) is not None


async def _unverified_email_refused(
    db: AsyncSession,
    email_verified: object,
    sso: dict,
    *,
    subject_id: str,
    subject_trusted: bool,
) -> bool:
    """Whether a federated sign-in is refused because its address is not verified
    (``sso_service.unverified_email_refused``, ``sso`` being the stored SSO
    settings). An identity already linked to an account is exempt: its trusted
    subject selects the account, not the email. An untrusted one never is."""
    if not sso_service.unverified_email_refused(email_verified, sso):
        return False
    linked = await db.scalar(select(User.id).where(User.sso_subject_id == subject_id))
    return not subject_trusted or linked is None


# ---------------------------------------------------------------------------
# Standard auth endpoints
# ---------------------------------------------------------------------------


async def _default_role_key(db: AsyncSession) -> str:
    """Return the admin-configured default role key, falling back to "member".

    Prefers a non-archived role flagged ``is_default``. Mirrors the lookup the
    roles admin UI writes via ``PATCH /roles/{key}`` (see ``api/v1/roles.py``),
    which enforces at most one default role, so ``.first()`` is safe.
    """
    from app.models.role import Role

    result = await db.execute(
        select(Role).where(
            Role.is_default == True,  # noqa: E712
            Role.is_archived == False,  # noqa: E712
        )
    )
    role = result.scalars().first()
    return role.key if role else "member"


def _issue_session(request: Request, response: Response, user: User) -> TokenResponse:
    """Mint the JWT + httpOnly cookie for an already-resolved user.

    Centralises the three checks that must happen between "we know who this is"
    and "they have a session". ``access_expires_at`` matters more than it looks:
    ``get_current_user`` rejects on it (``api/deps.py``), so a path that mints a
    token without checking it produces a token that 401s on the very next call —
    and with an auto-signin frontend that becomes a tight mint/401/retry loop.
    """
    blocked = _session_block(user)
    if blocked is not None:
        raise HTTPException(403, blocked[1])
    token = create_access_token(user.id, user.role)
    _set_auth_cookie(response, token, secure=_is_secure_request(request))
    return TokenResponse(access_token=token)


def _bound_to_an_identity(user: User) -> bool:
    """Whether the account is linked to an id an identity provider vouched for.
    The placeholder of a sign-in by asserted email alone is no such link."""
    placeholder = proxy_auth_service.placeholder_subject(user.email)
    return user.sso_subject_id not in (None, placeholder)


async def _release_placeholder(db: AsyncSession, subject_id: str, email: str) -> None:
    """Take the placeholder of ``email`` off any other account.

    An account keeps it when its address was changed before that cleared it; the
    column is unique, so the address's present holder could not sign in."""
    await db.execute(
        update(User)
        .where(User.sso_subject_id == subject_id, User.email != email)
        .values(sso_subject_id=None)
    )


async def _provision_federated_user(
    db: AsyncSession,
    *,
    email: str,
    subject_id: str,
    subject_trusted: bool,
    display_name: str,
    allow_create: bool,
    honour_invitation: bool,
) -> User:
    """Find, link, or create the user behind a federated identity.

    Shared by the SSO callback and trusted-proxy sign-in so the two provisioning
    paths cannot drift apart — a divergence between them is exactly where the next
    authentication bug would land.

    The three flags are what the proxy path tightens:

    - ``subject_trusted`` says whether ``subject_id`` came out of a
      signature-verified token. Only then does it select an account, before the
      email, and only then is it stored. An account found by email that is
      already linked to another identity is refused (409): the provider gave the
      address to somebody else, or the provider was changed, and an administrator
      decides which (``SSO_ALLOW_RELINK`` answers for all accounts at once).
      Without trust, the asserted email is the only key and the stored subject is
      the placeholder ``proxy:<email>``: a client can send a subject header
      through many proxies, and it must neither open nor claim an account.
    - ``allow_create=False`` lets an identity sign in an account that already
      exists but never mint one. The proxy path passes False unless the identity
      was signature-verified, so a forged header cannot conjure a user. The seeded
      default role is ``member``, which can create, edit and archive across the
      whole inventory, so "it would only be a member" is not a mitigation.
    - ``honour_invitation=False`` ignores a pending ``SsoInvitation`` role. On the
      SSO path the invitee proved control of the mailbox by completing an OIDC
      flow. On the proxy path nothing binds the asserted email to the invitation,
      so guessing one pending invited address would otherwise hand over that
      invitation's role, which is commonly admin.
    """
    if subject_trusted:
        result = await db.execute(select(User).where(User.sso_subject_id == subject_id))
        user = result.scalar_one_or_none()
        if user:
            return user
    else:
        subject_id = proxy_auth_service.placeholder_subject(email)
        await _release_placeholder(db, subject_id, email)

    result = await db.execute(select(User).where(User.email == email))
    user = result.scalar_one_or_none()

    if user:
        # ── M11: Don't auto-merge local accounts with SSO ──
        if user.auth_provider == "local":
            raise HTTPException(
                409,
                "A local account with this email already exists. "
                "Contact an administrator to link your SSO account.",
            )
        relinks = subject_trusted and _bound_to_an_identity(user)
        if relinks and not settings.SSO_ALLOW_RELINK:
            raise HTTPException(409, SUBJECT_MISMATCH_DETAIL)
        # An account that may hold no session is refused by the route: nothing is
        # linked, and a pending invitation stays, for a sign-in that is refused.
        if _session_block(user) is not None:
            return user
        if relinks:
            await audit_log.record(
                db,
                action="auth.sso.relinked",
                category="auth",
                actor=user,
                changes={"subject": {"old": user.sso_subject_id, "new": subject_id}},
            )
        user.sso_subject_id = subject_id
        if display_name and not user.display_name:
            user.display_name = display_name
        user.password_setup_token = None
        user.last_login = datetime.now(timezone.utc)
        # The user has now accepted the invite; clear any pending SsoInvitation
        # row for this email (#539).
        await db.execute(delete(SsoInvitation).where(SsoInvitation.email == email))
        await db.commit()
        return user

    if not allow_create:
        raise HTTPException(
            403,
            "No Turbo EA account exists for this identity, and one cannot be created "
            "automatically from an unverified proxy header. Ask an administrator to "
            "invite you, or enable identity-token verification on this instance.",
        )

    role = await _default_role_key(db)
    if honour_invitation:
        inv_result = await db.execute(select(SsoInvitation).where(SsoInvitation.email == email))
        invitation = inv_result.scalar_one_or_none()
        if invitation:
            role = invitation.role
            await db.delete(invitation)

    signed_in_at = datetime.now(timezone.utc)  # pragma: no mutate, asyncpg reads naive as local
    # No password_hash: a federated account never signs in with a password.
    user = User(
        email=email,
        display_name=display_name or email.split("@")[0],
        role=role,
        auth_provider="sso",
        sso_subject_id=subject_id,
        last_login=signed_in_at,
    )
    db.add(user)
    await db.commit()
    await db.refresh(user)
    return user


def _is_bootstrap_admin(email: str) -> bool:
    """Whether this email is the configured first admin for a proxy-auth install.

    Deliberately *only* the explicitly configured address. Mirroring ``register``'s
    "first user on an empty instance becomes admin" rule here looked tempting, but
    on the proxy path the identity can come from an unverified header, so an empty
    instance would hand admin to whoever arrived first. ``register`` keeps that
    rule and is safe because it always bypasses its own blocks for the first user
    (see ``is_first_user`` below), so a fresh proxy-auth install can still be
    bootstrapped that way. This env var is the alternative for operators who would
    rather never open registration at all.
    """
    configured = settings.PROXY_AUTH_BOOTSTRAP_ADMIN_EMAIL.strip().lower()
    return bool(configured) and configured == email


async def _resolve_proxy_role(
    db: AsyncSession, identity: proxy_auth_service.ProxyIdentity
) -> str | None:
    """The role key to enforce for this proxy identity, or None to leave it alone.

    Turns the directory's own answer into a Turbo EA role
    (``TURBO_EA_PROXY_AUTH_ROLE_MAP``), so operators whose app registration already
    declares app roles stop promoting every new user by hand.

    Four rules, in this order:

    1. **The bootstrap admin always wins.** Otherwise one mapping typo locks an
       operator out of their own instance, with no route back in — ``/auth/register``
       is closed while proxy auth is on.
    2. **An absent claim changes nothing.** Deliberately different from "present but
       unrecognised": a mistyped ``ROLE_CLAIM``, or a token store that stopped
       forwarding, would otherwise demote every user on the instance in one pass.
       An unrecognised *value* does fall back to the default role, so removing
       someone's directory role takes effect.
    3. **Only a trusted identity may be granted a role** (``role_mapping_trusted``),
       mirroring the ``allow_create`` tiering above.
    4. **An unknown or archived target falls back to the default role**, the way
       ``_default_role_key`` already falls back to ``member``. Validated with the
       existence + ``is_archived`` pair used by ``impersonate`` below — the roles
       table is the authority, not the env var.

    Rules 2 and 4 are ``_resolve_mapped_role``'s, shared with native SSO sign-in.
    """
    if _is_bootstrap_admin(identity.email):
        return "admin"
    if not settings.PROXY_AUTH_ROLE_MAP or not identity.roles:
        return None
    if not proxy_auth_service.role_mapping_trusted(identity):
        logger.warning(
            "Ignoring TURBO_EA_PROXY_AUTH_ROLE_MAP for %s: the identity was neither "
            "signature-verified nor accompanied by a shared secret.",
            identity.email,
        )
        return None

    return await _resolve_mapped_role(
        db,
        identity.roles,
        settings.PROXY_AUTH_ROLE_MAP,
        source="TURBO_EA_PROXY_AUTH_ROLE_MAP",
    )


async def _resolve_mapped_role(
    db: AsyncSession,
    values: tuple[str, ...],
    role_map: list[tuple[str, str]],
    *,
    source: str,
) -> str | None:
    """The role key a directory role map gives these claim values, or None.

    Shared by native SSO and reverse-proxy sign-in (``directory_roles``), so the
    two apply the same three rules:

    1. **No values changes nothing** (None): an absent or empty claim must not
       demote anyone — a mistyped claim name would otherwise demote everyone.
    2. **No match gives the default role**, so removing someone's directory group
       takes effect.
    3. **An unknown or archived target gives the default role**, with a warning
       naming ``source`` (the map's name in the log) — the roles table is the
       authority, not the map.
    """
    if not values or not role_map:
        return None
    mapped = directory_roles.map_role(values, role_map)
    if mapped is None:
        return await _default_role_key(db)

    from app.models.role import Role

    result = await db.execute(select(Role).where(Role.key == mapped))
    role = result.scalar_one_or_none()
    if role is None or role.is_archived:
        logger.warning(
            "%s points at role %r, which is %s. Falling back to the default role.",
            source,
            mapped,
            "archived" if role is not None else "not defined",
        )
        return await _default_role_key(db)
    return mapped


async def _apply_directory_role(
    db: AsyncSession, user: User, desired: str | None
) -> tuple[dict[str, Any] | None, dict[str, Any] | None]:
    """Set ``user.role`` to what the directory says, without committing.

    Returns ``(changes, context)`` for the sign-in's success audit row: ``changes``
    is ``{"role": {"old": label, "new": label}}`` when the role moved, and
    ``context`` is ``{"last_admin_kept": True}`` when a demotion was refused.
    Both are None when nothing happened (``desired`` None or already the role).

    **The last active admin is never demoted by a map.** Native SSO has no other
    way back into an instance whose only admin a map typo demoted (proxy mode has
    the bootstrap admin address, which wins before this is reached). Same count as
    ``update_user``'s last-admin guard in ``api/v1/users.py``.

    The route's own commit carries the role and the audit row together, so a
    refused sign-in (checked before this) never changes a role.
    """
    if desired is None or desired == user.role:
        return None, None
    if user.role == "admin":
        # Row locks on every active admin before counting: two admins signing in
        # at once would otherwise each count two and both be demoted. The second
        # transaction waits here until the first commits, then re-reads and sees
        # one admin left. FOR UPDATE cannot lock an aggregate, so the ids are
        # selected and counted. Only on this demotion path — no other sign-in waits.
        admin_ids = (
            await db.scalars(
                select(User.id)
                .where(User.role == "admin", User.is_active.is_(True))
                .with_for_update()
            )
        ).all()
        if len(admin_ids) <= 1:
            logger.warning(
                "Directory role map: kept %s as admin instead of %r, because they are "
                "the last active admin.",
                user.email,
                desired,
            )
            return None, {"last_admin_kept": True}
    changes = {
        "role": {
            "old": await _role_label(db, user.role),
            "new": await _role_label(db, desired),
        }
    }
    # Logged because a demotion is otherwise invisible: the map is authoritative,
    # so a role granted by hand in the Users admin is reverted here, and this line
    # is what answers "why did I lose admin?".
    logger.info(
        "Directory sign-in: role for %s changed from %r to %r.",
        user.email,
        user.role,
        desired,
    )
    user.role = desired
    return changes, None


@router.post("/register", response_model=TokenResponse)
@limiter.limit("5/minute")
async def register(
    request: Request,
    response: Response,
    body: RegisterRequest,
    db: AsyncSession = Depends(get_db),
):
    general = await _get_general_settings(db)

    # ── M1: Use advisory lock to prevent race condition on first-user admin ──
    await db.execute(text("SELECT pg_advisory_xact_lock(1)"))
    count_result = await db.execute(select(func.count(User.id)))
    user_count = count_result.scalar()
    is_first_user = user_count == 0
    role = "admin" if is_first_user else await _default_role_key(db)

    # Always allow first-user bootstrap registration
    if not is_first_user:
        # Block registration when SSO is enabled
        sso_config = general.get("sso", {})
        if sso_config.get("enabled"):
            raise HTTPException(
                403, "Registration is disabled when SSO is enabled. Sign in via SSO."
            )

        # Same for trusted-proxy auth. Without this, a proxy-auth install — where
        # sso.enabled is false by design — would leave self-registration open to
        # anyone who can reach the login page.
        if proxy_auth_service.is_enabled():
            raise HTTPException(
                403,
                "Registration is disabled when proxy authentication is enabled. "
                "Sign in through your identity provider.",
            )

        # Block registration when admin has disabled self-registration
        if not general.get("registrationEnabled", True):
            raise HTTPException(403, "Self-registration is disabled. Contact an administrator.")

    existing = await db.execute(select(User).where(User.email == body.email))
    if existing.scalar_one_or_none():
        raise HTTPException(400, "Email already registered")

    user = User(
        email=body.email,
        display_name=body.display_name,
        password_hash=hash_password(body.password),
        role=role,
        auth_provider="local",
    )
    db.add(user)
    # Flushed first so the audit row can snapshot the new user's id.
    await db.flush()
    await audit_log.record(
        db,
        action="auth.register",
        category="auth",
        actor=user,
        context={"role": await _role_label(db, role), "first_user": is_first_user},
    )
    await db.commit()
    await db.refresh(user)
    token = create_access_token(user.id, user.role)
    _set_auth_cookie(response, token, secure=_is_secure_request(request))
    return TokenResponse(access_token=token)


@router.post("/login", response_model=TokenResponse)
@limiter.limit("10/minute")
async def login(
    request: Request,
    response: Response,
    body: LoginRequest,
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(select(User).where(User.email == body.email))
    user = result.scalar_one_or_none()
    # Every refusal below is recorded as ``auth.login.failed`` with a reason code
    # (docs/admin/audit-log.md lists them). The response bodies are unchanged, so
    # the reason is visible to an administrator and never to the caller.
    if not user:
        await _fail(
            db,
            401,
            "Invalid credentials",
            action=_LOGIN_FAILED,
            subject_email=body.email,
            details={"reason": "unknown_user"},
        )
    # Block password login for SSO-only users
    if user.auth_provider == "sso":
        await _fail(
            db,
            403,
            "This account uses SSO authentication. Please sign in via SSO.",
            action=_LOGIN_FAILED,
            subject_email=body.email,
            actor=user,
            details={"reason": "sso_account"},
        )
    if not user.password_hash:
        # Local account with no password — shouldn't happen for new accounts (password
        # is mandatory at creation when SSO is disabled) but legacy data can have it.
        # Don't leak any detail beyond the standard 401 response.
        await _fail(
            db,
            401,
            "Invalid credentials",
            action=_LOGIN_FAILED,
            subject_email=body.email,
            actor=user,
            details={"reason": "no_password"},
        )

    # ── M5: Account lockout check ──
    if user.locked_until and user.locked_until > datetime.now(timezone.utc):
        await _fail(
            db,
            423,
            "Account temporarily locked. Try again later.",
            action=_LOGIN_FAILED,
            subject_email=body.email,
            actor=user,
            details={
                "reason": "locked",
                "context": {"locked_until": user.locked_until.isoformat()},
            },
        )

    if not verify_password(body.password, user.password_hash):
        attempts = (user.failed_login_attempts or 0) + 1
        user.failed_login_attempts = attempts
        failure = {"reason": "bad_password", "context": {"attempts": attempts}}
        if attempts >= 5:
            user.locked_until = datetime.now(timezone.utc) + timedelta(minutes=15)
            logger.warning("Account locked due to repeated failed logins: %s", user.email)
            # The attempt that trips the lock is still a failed attempt: record it,
            # then let the lockout row be the one ``_fail`` commits, so the log
            # reads failure first, lockout second.
            await audit_log.record(
                db,
                action=_LOGIN_FAILED,
                category="auth",
                outcome="failure",
                actor=user,
                subject_email=body.email,
                details=failure,
            )
            await _fail(
                db,
                401,
                "Invalid credentials",
                action="auth.login.locked",
                subject_email=body.email,
                actor=user,
                details={
                    "context": {"locked_until": user.locked_until.isoformat(), "attempts": attempts}
                },
            )
        await _fail(
            db,
            401,
            "Invalid credentials",
            action=_LOGIN_FAILED,
            subject_email=body.email,
            actor=user,
            details=failure,
        )

    if not user.is_active:
        await _fail(
            db,
            403,
            "Account disabled",
            action=_LOGIN_FAILED,
            subject_email=body.email,
            actor=user,
            details={"reason": "inactive"},
        )

    # Reset failed attempts on successful login
    user.failed_login_attempts = 0
    user.locked_until = None
    first_login = user.last_login is None
    user.last_login = datetime.now(timezone.utc)
    # First login = invitation consumed. Drop any matching SsoInvitation so
    # the row disappears from the Pending Invitations admin list (#539).
    # Idempotent for subsequent logins — deletes nothing.
    if first_login:
        await db.execute(delete(SsoInvitation).where(SsoInvitation.email == user.email))
    await audit_log.record(
        db,
        action="auth.login.succeeded",
        category="auth",
        actor=user,
        context={"first_login": first_login},
    )
    await db.commit()

    token = create_access_token(user.id, user.role)
    _set_auth_cookie(response, token, secure=_is_secure_request(request))
    return TokenResponse(access_token=token)


@router.get("/me", response_model=UserResponse)
async def me(
    request: Request,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    from app.models.user import DEFAULT_UI_PREFERENCES
    from app.services.permission_service import PermissionService

    # The app calls this on every load: a visit shorter than the refresh timer
    # still counts as using the session (#1537). Not for an MCP connection's token.
    if await touch_last_login(db, user, request.state.token_claims):
        await db.commit()

    # Detect an active role-impersonation session from the JWT. We could
    # read the contextvar, but the middleware already set it from the same
    # token we'd decode here — the explicit decode keeps this endpoint
    # self-contained and easy to test.
    impersonated_role_key: str | None = None
    raw_auth = request.headers.get("Authorization", "")
    raw_token = (
        raw_auth[7:] if raw_auth.startswith("Bearer ") else request.cookies.get("access_token", "")
    )
    if raw_token:
        from app.core.security import decode_access_token

        payload = decode_access_token(raw_token)
        if payload:
            impersonated_role_key = payload.get("impersonated_role")

    # Effective role drives label / color / permissions so the entire
    # frontend behaves as that role after the impersonator hits "View as".
    effective_role_key = impersonated_role_key or user.role
    role_data = await PermissionService.load_role(db, effective_role_key)
    impersonated_role_label: str | None = None
    if impersonated_role_key:
        impersonated_role_label = role_data["label"] if role_data else impersonated_role_key

    return UserResponse(
        id=str(user.id),
        email=user.email,
        display_name=user.display_name,
        role=effective_role_key,
        role_label=role_data["label"] if role_data else effective_role_key,
        role_color=role_data["color"] if role_data else "#757575",
        is_active=user.is_active,
        locale=user.locale or "en",
        permissions=role_data["permissions"] if role_data else {},
        type_permissions=await PermissionService.type_permissions_for_role(db, effective_role_key),
        ui_preferences=user.ui_preferences or DEFAULT_UI_PREFERENCES,
        impersonated_role=impersonated_role_key,
        impersonated_role_label=impersonated_role_label,
    )


IMPERSONATION_EXCEEDS_ROLE = (
    "This role holds permissions your own role does not have, so you cannot view the app as it."
)


async def _require_may_view_as(db: AsyncSession, user: User, target: dict[str, Any]) -> None:
    """403 unless ``user``'s stored role covers the ``target`` permissions.

    The impersonated role is what every permission check then uses, so a wider
    one would let the caller act with rights nobody gave them — and keep them,
    by editing their own account."""
    from app.services.permission_service import PermissionService

    own = await PermissionService.load_role(db, user.role)
    if not session_validity.may_view_as(own["permissions"] if own else {}, target):
        raise HTTPException(403, IMPERSONATION_EXCEEDS_ROLE)


@router.post("/impersonate", response_model=TokenResponse)
async def impersonate_role(
    body: ImpersonateRequest,
    request: Request,
    response: Response,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Start a role-impersonation session.

    Requires ``admin.impersonate``, and a target role that grants nothing the
    caller's own role lacks (a full-access role may view as any other). Issues a
    fresh JWT carrying an ``impersonated_role`` claim — the rest of the request
    lifecycle (PermissionService, audit fan-out) honours it. The real ``user.role``
    column is never modified; impersonation lives entirely in the token.
    """
    from app.models.role import Role
    from app.services.permission_service import PermissionService

    await PermissionService.require_permission(db, user, "admin.impersonate")
    _refuse_mcp_connection_token(request)
    _refuse_aged_session(request)

    target = body.role.strip()
    if not target:
        raise HTTPException(400, "role is required")
    if target == "admin":
        # No value to "impersonate admin" — an admin already has the
        # wildcard. Hard-reject so any future custom role keyed "admin"
        # doesn't accidentally become an impersonation target either.
        raise HTTPException(400, "Cannot impersonate the admin role")
    if target == user.role:
        raise HTTPException(400, "Already acting as this role")

    role_result = await db.execute(select(Role).where(Role.key == target))
    role = role_result.scalar_one_or_none()
    if role is None:
        raise HTTPException(404, "Role not found")
    if role.is_archived:
        raise HTTPException(400, "Role is archived")
    await _require_may_view_as(db, user, role.permissions or {})

    await audit_log.record(
        db,
        action="auth.impersonation.started",
        category="auth",
        actor=user,
        target=("role", role.key, role.label),
    )
    await db.commit()

    token = create_access_token(
        user.id,
        user.role,
        impersonated_role=target,
        signed_in_at=session_validity.signed_in_at(request.state.token_claims),
    )
    _set_auth_cookie(response, token, secure=_is_secure_request(request))
    return TokenResponse(access_token=token)


@router.post("/stop-impersonating", response_model=TokenResponse)
async def stop_impersonating(
    request: Request,
    response: Response,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """End a role-impersonation session.

    Reads the current JWT; if there's no active impersonation, returns
    400 to flag the misuse (caller has stale UI state). Issues a fresh
    JWT without the claim so all subsequent checks revert to the user's
    real role.
    """
    _refuse_mcp_connection_token(request)
    _refuse_aged_session(request)
    payload = request.state.token_claims
    if not payload or not payload.get("impersonated_role"):
        raise HTTPException(400, "No active impersonation session")

    from app.models.role import Role

    role_key = payload["impersonated_role"]
    role = (await db.execute(select(Role).where(Role.key == role_key))).scalar_one_or_none()
    # The middleware has already stamped this request as impersonated, so the
    # row also carries the impersonator and the role being left.
    await audit_log.record(
        db,
        action="auth.impersonation.stopped",
        category="auth",
        actor=user,
        target=("role", role_key, role.label if role is not None else role_key),
    )
    await db.commit()

    token = create_access_token(
        user.id, user.role, signed_in_at=session_validity.signed_in_at(payload)
    )
    _set_auth_cookie(response, token, secure=_is_secure_request(request))
    return TokenResponse(access_token=token)


# ── H3: Token refresh endpoint ──
@router.post("/refresh", response_model=TokenResponse)
async def refresh_token(
    request: Request,
    response: Response,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Issue a new short-lived access token. Re-reads role and active status from DB.

    A token of an MCP connection is refused (``_refuse_mcp_connection_token``),
    and so is a session signed in more than ``SESSION_MAX_AGE_DAYS`` ago.
    Moves ``last_login`` forward (``session_activity.touch_last_login``)."""
    _refuse_mcp_connection_token(request)
    _refuse_aged_session(request)
    if not user.is_active:
        raise HTTPException(403, "Account disabled")
    # A session kept alive counts as being used: Last Login, and the admin
    # dashboard's active / idle users, follow it (#1537).
    if await touch_last_login(db, user, request.state.token_claims):
        await db.commit()
    token = create_access_token(
        user.id,
        user.role,
        signed_in_at=session_validity.signed_in_at(request.state.token_claims),
    )
    _set_auth_cookie(response, token, secure=_is_secure_request(request))
    return TokenResponse(access_token=token)


# ---------------------------------------------------------------------------
# SSO / Entra ID endpoints
# ---------------------------------------------------------------------------


async def _local_login_available(db: AsyncSession) -> bool:
    """Whether any *active* local (non-SSO) account exists.

    When every usable account is federated the login page hides the
    email/password form entirely — nobody could use it (password login is
    rejected for SSO users, and disabled accounts can't log in at all). A single
    active local or invited account keeps the form so they can sign in or set
    their password.
    """
    local_count = await db.execute(
        select(func.count()).where(
            User.auth_provider != "sso",
            User.is_active.is_(True),
        )
    )
    return (local_count.scalar() or 0) > 0


@router.get("/sso/config")
async def sso_config_endpoint(db: AsyncSession = Depends(get_db)):
    """Public endpoint — returns SSO configuration needed by the frontend to
    build the authorization URL. No secrets are exposed.
    Also includes registration_enabled so the login page knows whether to
    show the Register tab."""
    general = await _get_general_settings(db)
    registration_enabled = general.get("registrationEnabled", True)

    # Trusted-proxy auth is independent of SSO and must be advertised even when
    # SSO is off, which is the whole point of it — so this is resolved before the
    # early return below. ``local_login_available`` likewise: a proxy-auth-only
    # install needs to hide the password form too.
    proxy_auth = proxy_auth_service.is_enabled()

    sso = general.get("sso", {})
    if not sso.get("enabled"):
        payload = {
            "enabled": False,
            "registration_enabled": registration_enabled,
            "proxy_auth": proxy_auth,
        }
        if proxy_auth:
            payload["local_login_available"] = await _local_login_available(db)
            # Where to send the browser after logout so the proxy session ends
            # too — without it the proxy re-asserts the identity immediately.
            if settings.PROXY_AUTH_LOGOUT_URL:
                payload["proxy_logout_url"] = settings.PROXY_AUTH_LOGOUT_URL
        return payload

    provider = sso.get("provider", "microsoft")
    client_id = sso.get("client_id", "")

    try:
        provider_cfg = _get_provider_config(sso)
    except ValueError as exc:
        logger.error("SSO provider config error: %s", exc)
        return {
            "enabled": False,
            "registration_enabled": registration_enabled,
            "proxy_auth": proxy_auth,
        }

    auth_endpoint = provider_cfg["authorization_endpoint"]

    # For Generic OIDC, fetch discovery document to get the authorization endpoint
    if provider_cfg.get("discovery_required"):
        issuer_url = sso.get("issuer_url", "")
        discovery_url = f"{issuer_url.rstrip('/')}/.well-known/openid-configuration"
        try:
            discovery = await _discover_oidc(issuer_url)
            auth_endpoint = discovery["authorization_endpoint"]
        except Exception:
            logger.exception(
                "Failed to fetch OIDC discovery document from %s. "
                "Ensure the backend container can reach this URL, or configure "
                "manual endpoints (authorization_endpoint, token_endpoint, jwks_uri) "
                "in SSO settings.",
                discovery_url,
            )
            return {
                "enabled": False,
                "registration_enabled": registration_enabled,
                "proxy_auth": proxy_auth,
            }

    local_login_available = await _local_login_available(db)

    result = {
        "enabled": True,
        "provider": provider,
        "provider_name": PROVIDER_LABELS.get(provider, provider),
        "client_id": client_id,
        "authorization_endpoint": auth_endpoint,
        # The app's own sign-in may ask for more (a groups claim for the role map),
        # never for Google; portal and published-diagram sign-in keep the base scopes.
        "scopes": directory_roles.login_scopes(sso, provider_cfg["scopes"]),
        "registration_enabled": registration_enabled,
        "local_login_available": local_login_available,
        "proxy_auth": proxy_auth,
    }
    if proxy_auth and settings.PROXY_AUTH_LOGOUT_URL:
        result["proxy_logout_url"] = settings.PROXY_AUTH_LOGOUT_URL

    # Include extra auth params (e.g. Google hd parameter)
    if provider_cfg.get("extra_auth_params"):
        result["extra_auth_params"] = provider_cfg["extra_auth_params"]

    return result


class SsoCallbackRequest(BaseModel):
    code: str
    redirect_uri: str


@router.post("/sso/callback", response_model=TokenResponse)
@limiter.limit("20/minute")
async def sso_callback(
    request: Request,
    response: Response,
    body: SsoCallbackRequest,
    db: AsyncSession = Depends(get_db),
):
    """Exchange an authorization code from an SSO provider for a Turbo EA JWT.

    Every refusal is recorded as ``auth.sso.failed`` with the provider and a
    reason code; a sign-in as ``auth.sso.succeeded``.
    """
    try:
        claims, sso, provider = await sso_service.exchange_code_for_claims(
            db, body.code, body.redirect_uri, login=True
        )
    except HTTPException as exc:
        await _fail(
            db,
            exc.status_code,
            exc.detail,
            action=_SSO_FAILED,
            details={"reason": "exchange_failed"},
        )

    # Microsoft carries the stable object id in "oid"; every other provider
    # uses "sub" (mirrors provider_cfg["subject_claim"]).
    subject_claim = "oid" if provider == "microsoft" else "sub"

    # Extract user info from claims (provider-aware)
    sso_subject_id = claims.get(subject_claim) or claims.get("sub")
    email = claims.get("email") or claims.get("preferred_username", "")
    display_name = claims.get("name", "")
    # The address the identity provider asserted, as the audit log records it
    # (normalised the way provisioning normalises it below).
    claimed_email = email.lower().strip() if email else None

    # Google: validate hosted domain if configured
    if provider == "google" and sso.get("domain"):
        token_hd = claims.get("hd", "")
        if token_hd != sso["domain"]:
            await _fail(
                db,
                403,
                f"Sign-in restricted to {sso['domain']} accounts.",
                action=_SSO_FAILED,
                subject_email=claimed_email,
                details={"reason": "hd_mismatch", "context": {"provider": provider}},
            )

    if not email:
        await _fail(
            db,
            401,
            "No email claim in SSO token. Ensure email scope is granted.",
            action=_SSO_FAILED,
            details={"reason": "no_email", "context": {"provider": provider}},
        )
    if not sso_subject_id:
        await _fail(
            db,
            401,
            "No subject identifier found in SSO token.",
            action=_SSO_FAILED,
            subject_email=claimed_email,
            details={"reason": "no_subject", "context": {"provider": provider}},
        )

    email = email.lower().strip()

    if await _unverified_email_refused(
        db, claims.get("email_verified"), sso, subject_id=sso_subject_id, subject_trusted=True
    ):
        await _fail(
            db,
            403,
            sso_service.UNVERIFIED_EMAIL_DETAIL,
            action=_SSO_FAILED,
            subject_email=email,
            details={"reason": "identity_rejected", "context": {"provider": provider}},
        )

    existed = await _federated_user_exists(
        db, subject_id=sso_subject_id, email=email, subject_trusted=True
    )
    try:
        user = await _provision_federated_user(
            db,
            email=email,
            subject_id=sso_subject_id,
            subject_trusted=True,
            display_name=display_name,
            allow_create=True,
            honour_invitation=True,
        )
    except HTTPException as exc:
        await _fail(
            db,
            exc.status_code,
            exc.detail,
            action=_SSO_FAILED,
            subject_email=email,
            details={
                "reason": _provision_reason(exc),
                "context": {"provider": provider},
            },
        )

    blocked = _session_block(user)
    if blocked is not None:
        await _fail(
            db,
            403,
            blocked[1],
            action=_SSO_FAILED,
            subject_email=email,
            actor=user,
            details={"reason": blocked[0], "context": {"provider": provider}},
        )

    # The directory role map (``general_settings["sso"]["role_map"]``), applied at
    # every sign-in from the signature-verified ID token's claims, after the
    # account check above so a refused sign-in never changes a role. Off unless
    # ``directory_roles.native_role_map`` says a map is in force.
    desired_role = await _resolve_mapped_role(
        db,
        directory_roles.claim_values(claims, directory_roles.role_claim(sso)),
        directory_roles.native_role_map(sso),
        source="The SSO role map",
    )
    role_change, role_context = await _apply_directory_role(db, user, desired_role)

    await audit_log.record(
        db,
        action="auth.sso.succeeded",
        category="auth",
        actor=user,
        changes=role_change,
        context={
            "provider": provider,
            "subject": sso_subject_id,
            "created": not existed,
            **(role_context or {}),
        },
    )
    await db.commit()
    return _issue_session(request, response, user)


# ---------------------------------------------------------------------------
# Trusted reverse-proxy sign-in (#1006)
# ---------------------------------------------------------------------------


@router.post("/proxy/session", response_model=TokenResponse)
async def proxy_session(
    request: Request,
    response: Response,
    db: AsyncSession = Depends(get_db),
):
    """Exchange a proxy-asserted identity for a Turbo EA session.

    For instances behind a proxy that has already authenticated the user (Azure
    App Service EasyAuth, oauth2-proxy, Authelia, Cloudflare Access). No OIDC
    client and no app registration are needed. See
    ``app/services/proxy_auth_service.py`` for the trust model.

    **404 when the feature is off**, mirroring the ops API with ``OPS_PUBLIC_KEY``
    unset: an instance that has not opted in should look like one where this
    route does not exist.

    Deliberately an endpoint rather than a branch inside ``get_current_user``.
    The ``samesite=lax`` cookie is currently the app's CSRF control; making
    authentication ambient proxy headers would hand that control to the proxy's
    own cookie policy, and oauth2-proxy and Cloudflare Access can both be
    configured ``SameSite=None``. Minting a lax cookie at one POST-only route
    keeps the existing posture, and leaves ``get_optional_user`` alone so
    anonymous portal and embedded-diagram visitors stay anonymous.

    Deliberately *not* rate limited: ``get_remote_address`` always resolves to the
    nginx container (uvicorn runs without ``--proxy-headers``), so a limit here
    would be one shared bucket. It would not slow an attacker, who needs a single
    request, and would lock out a whole office once the SPA calls this on load.
    """
    if not proxy_auth_service.is_enabled():
        raise HTTPException(status_code=404, detail="Not Found")

    # Refusals are recorded as ``auth.proxy_session.failed``. A 5xx from either
    # check is an operator misconfiguration, not a sign-in attempt, and is not.
    #
    # Before any claim parsing, so a forged principal header never reaches the
    # decoder.
    try:
        proxy_auth_service.check_shared_secret(request)
    except HTTPException as exc:
        if exc.status_code >= 500:
            raise
        await _fail(
            db,
            exc.status_code,
            exc.detail,
            action=_PROXY_FAILED,
            details={"reason": "unauthenticated"},
        )

    try:
        identity = proxy_auth_service.resolve_identity(request)
    except HTTPException as exc:
        if exc.status_code >= 500:
            raise
        await _fail(
            db,
            exc.status_code,
            exc.detail,
            action=_PROXY_FAILED,
            details={
                "reason": "unauthenticated" if exc.status_code == 401 else "identity_rejected"
            },
        )

    if await _unverified_email_refused(
        db,
        identity.email_verified,
        await sso_service.get_sso_config(db),
        subject_id=identity.subject_id,
        subject_trusted=identity.verified,
    ):
        await _fail(
            db,
            403,
            sso_service.UNVERIFIED_EMAIL_DETAIL,
            action=_PROXY_FAILED,
            details={"reason": "identity_rejected"},
        )

    # An unverified header may sign in an existing user but must never create one.
    # A verified identity came from a signature-checked id token, so it may.
    existed = await _federated_user_exists(
        db,
        subject_id=identity.subject_id,
        email=identity.email,
        subject_trusted=identity.verified,
    )
    try:
        user = await _provision_federated_user(
            db,
            email=identity.email,
            subject_id=identity.subject_id,
            subject_trusted=identity.verified,
            display_name=identity.display_name,
            allow_create=identity.verified or _is_bootstrap_admin(identity.email),
            honour_invitation=False,
        )
    except HTTPException as exc:
        await _fail(
            db,
            exc.status_code,
            exc.detail,
            action=_PROXY_FAILED,
            subject_email=identity.email,
            details={"reason": _provision_reason(exc)},
        )

    # What the ``auth.proxy_session.succeeded`` row reports (plus a ``role`` change,
    # by label, when the sign-in below changes it).
    success: dict[str, Any] = {
        "subject": identity.subject_id,
        "verified": identity.verified,
        "created": not existed,
    }

    # A refused sign-in must not change a role: ``_fail`` commits what is
    # pending, so the account is checked before the directory role is applied.
    blocked = _session_block(user)
    if blocked is not None:
        await _fail(
            db,
            403,
            blocked[1],
            action=_PROXY_FAILED,
            subject_email=identity.email,
            actor=user,
            details={"reason": blocked[0]},
        )

    # Role assignment, re-asserted on every sign-in. Two things live here: the
    # first-admin bootstrap (a proxy-auth-only install has no other route to an
    # admin, because /auth/register is closed while proxy auth is on) and the
    # optional directory role map. See _resolve_proxy_role for the precedence and
    # _apply_directory_role for the last-admin rule.
    #
    # Deliberately *after* provisioning rather than inside it: that covers all
    # three of _provision_federated_user's branches — including the subject-id
    # match, which returns early without a commit — through one code path, and
    # _issue_session then mints the JWT from the corrected role. The commit below
    # carries the role together with its audit row.
    desired_role = await _resolve_proxy_role(db, identity)
    role_change, role_context = await _apply_directory_role(db, user, desired_role)
    if role_context:
        success.update(role_context)

    await audit_log.record(
        db,
        action="auth.proxy_session.succeeded",
        category="auth",
        actor=user,
        changes=role_change,
        context=success,
    )
    await db.commit()
    return _issue_session(request, response, user)


# ---------------------------------------------------------------------------
# Password setup endpoints (for invited users without a password)
# ---------------------------------------------------------------------------


class SetPasswordRequest(BaseModel):
    token: str
    password: str


def setup_link_works(user: User, now: datetime) -> bool:
    """Whether ``user``'s set-password link may still be used: before its end, and
    only on an account that signs in with a password and may hold a session. The
    model stamps every link it is given, so one without an end is refused."""
    expires = user.password_setup_token_expires_at
    if expires is None or expires <= now:
        return False
    return user.auth_provider != "sso" and _session_block(user) is None


@router.get("/validate-setup-token")
async def validate_setup_token(token: str, db: AsyncSession = Depends(get_db)):
    """Check if a password-setup token is valid. Returns the user's email."""
    result = await db.execute(select(User).where(User.password_setup_token == token))
    user = result.scalar_one_or_none()
    if user is None or not setup_link_works(user, datetime.now(timezone.utc)):
        raise HTTPException(404, "Invalid or expired setup token")
    return {"email": user.email, "display_name": user.display_name}


@router.post("/set-password", response_model=TokenResponse)
async def set_password(
    request: Request,
    response: Response,
    body: SetPasswordRequest,
    db: AsyncSession = Depends(get_db),
):
    """Set a password for an invited user using a one-time setup token."""
    from app.schemas.auth import _validate_password_strength

    try:
        _validate_password_strength(body.password)
    except ValueError:
        raise HTTPException(
            400,
            "Password does not meet strength requirements: "
            "minimum 10 characters, at least one uppercase letter, "
            "and at least one digit.",
        )

    result = await db.execute(select(User).where(User.password_setup_token == body.token))
    user = result.scalar_one_or_none()
    if user is None or not setup_link_works(user, datetime.now(timezone.utc)):
        # The answer is the one an unknown link gets; the row says whose it was.
        await _fail(
            db,
            404,
            "Invalid or expired setup token",
            action="auth.password.set",
            subject_email=user.email if user is not None else None,
            details={"reason": "invalid_token"},
        )

    user.password_hash = hash_password(body.password)
    user.password_setup_token = None
    await session_validity.end_sessions(db, user)
    # The user has now accepted the invite (set-password effectively logs them
    # in by returning a token). Mark last_login so they no longer count as
    # «pending» in the admin invitations list, and drop the SsoInvitation
    # row for tidiness (#539).
    user.last_login = datetime.now(timezone.utc)
    await db.execute(delete(SsoInvitation).where(SsoInvitation.email == user.email))
    await audit_log.record(db, action="auth.password.set", category="auth", actor=user)
    await db.commit()

    token = create_access_token(user.id, user.role)
    _set_auth_cookie(response, token, secure=_is_secure_request(request))
    return TokenResponse(access_token=token)


@router.post("/logout")
async def logout(
    request: Request,
    response: Response,
    db: AsyncSession = Depends(get_db),
    user: User | None = Depends(get_optional_user),
):
    """Clear the auth cookie, recording ``auth.logout`` when a session resolved.

    A sign-out without a valid session (no cookie, an expired token) records
    nothing: there is nobody to attribute it to. The cookie is cleared either way.
    """
    if user is not None:
        await audit_log.record(db, action="auth.logout", category="auth", actor=user)
        await db.commit()
    _clear_auth_cookie(response, secure=_is_secure_request(request))
    return {"ok": True}


def generate_setup_token() -> str:
    """Generate a cryptographically secure setup token."""
    return secrets.token_urlsafe(48)


# ---------------------------------------------------------------------------
# Password reset (forgot password) endpoints — local accounts only
# ---------------------------------------------------------------------------


class ForgotPasswordRequest(BaseModel):
    email: str


class ResetPasswordRequest(BaseModel):
    token: str
    password: str


PASSWORD_RESET_TTL = timedelta(hours=1)


def _build_reset_email_body(display_name: str, app_title: str, reset_url: str) -> tuple[str, str]:
    """Return (html, plain_text) email body for the reset link.

    Mirrors the visual style of `send_notification_email` but with a fixed
    template — we keep it inline so the reset flow doesn't depend on the
    notification helper (which carries a generic "view in app" CTA).
    """
    import html as _html

    safe_name = _html.escape(display_name or "")
    safe_app = _html.escape(app_title)
    safe_link = _html.escape(reset_url)

    intro = f"Hi {safe_name}," if safe_name else "Hi,"
    # Plain text is not HTML: the name goes in as written.
    plain_intro = f"Hi {display_name}," if display_name else "Hi,"
    wrapper = "font-family: sans-serif; max-width: 600px; margin: 0 auto"
    header_s = "background: #1a1a2e; padding: 16px 24px"
    body_s = "padding: 24px; border: 1px solid #e0e0e0"
    btn = (
        f"<a href='{safe_link}' style='display: inline-block; margin-top: 12px; "
        "padding: 10px 18px; background: #1976d2; color: white; "
        "text-decoration: none; border-radius: 4px;'>Reset password</a>"
    )
    body_html = (
        f'<div style="{wrapper}">'
        f'<div style="{header_s}">'
        f'<h2 style="color:#64b5f6;margin:0">{safe_app}</h2></div>'
        f'<div style="{body_s}">'
        f'<p style="color:#333">{intro}</p>'
        '<p style="color:#555">We received a request to reset the password for your '
        f"{safe_app} account. Click the button below to choose a new password. "
        "This link is valid for one hour.</p>"
        f"{btn}"
        '<p style="color:#777;font-size:12px;margin-top:24px">'
        "If you didn't request a password reset, you can safely ignore this email — "
        "your password will not change.</p>"
        "</div></div>"
    )
    body_text = (
        f"{plain_intro}\n\n"
        f"We received a request to reset the password for your {app_title} account.\n"
        f"Open the link below to choose a new password (valid for one hour):\n\n"
        f"{reset_url}\n\n"
        "If you didn't request a password reset, you can safely ignore this email."
    )
    return body_html, body_text


def _build_setup_email_body(display_name: str, app_title: str, setup_url: str) -> tuple[str, str]:
    """Return (html, plain_text) email body for a password-setup link.

    Used when «Forgot password» is triggered for a local account that was
    created without a password (it has a setup token but no hash). Mirrors
    the reset email's styling but frames the action as first-time setup and
    names the link's own lifetime (``SETUP_LINK_TTL``).
    """
    import html as _html

    safe_name = _html.escape(display_name or "")
    safe_app = _html.escape(app_title)
    safe_link = _html.escape(setup_url)

    intro = f"Hi {safe_name}," if safe_name else "Hi,"
    # Plain text is not HTML: the name goes in as written.
    plain_intro = f"Hi {display_name}," if display_name else "Hi,"
    wrapper = "font-family: sans-serif; max-width: 600px; margin: 0 auto"
    header_s = "background: #1a1a2e; padding: 16px 24px"
    body_s = "padding: 24px; border: 1px solid #e0e0e0"
    btn = (
        f"<a href='{safe_link}' style='display: inline-block; margin-top: 12px; "
        "padding: 10px 18px; background: #1976d2; color: white; "
        "text-decoration: none; border-radius: 4px;'>Set password</a>"
    )
    body_html = (
        f'<div style="{wrapper}">'
        f'<div style="{header_s}">'
        f'<h2 style="color:#64b5f6;margin:0">{safe_app}</h2></div>'
        f'<div style="{body_s}">'
        f'<p style="color:#333">{intro}</p>'
        f'<p style="color:#555">Your {safe_app} account is ready. '
        "Click the button below to set your password and sign in. "
        f"This link is valid for {SETUP_LINK_TTL.days} days.</p>"
        f"{btn}"
        '<p style="color:#777;font-size:12px;margin-top:24px">'
        "If you didn't expect this email, you can safely ignore it.</p>"
        "</div></div>"
    )
    body_text = (
        f"{plain_intro}\n\n"
        f"Your {app_title} account is ready.\n"
        "Open the link below to set your password and sign in "
        f"(valid for {SETUP_LINK_TTL.days} days):\n\n"
        f"{setup_url}\n\n"
        "If you didn't expect this email, you can safely ignore it."
    )
    return body_html, body_text


def mails_password_link(user: User) -> bool:
    """Whether «Forgot password» may mail ``user`` a link: an active account that
    signs in with a password. Any other is treated like an unknown address."""
    return user.is_active and user.auth_provider != "sso"


def reset_link_works(user: User, now: datetime) -> bool:
    """Whether ``user``'s reset link may still be used: before its end, and only on
    an account that signs in with a password."""
    expires = user.password_reset_expires_at
    if expires is None or expires < now:
        return False
    return user.auth_provider != "sso"


@router.post("/forgot-password")
@limiter.limit("5/minute")
async def forgot_password(
    request: Request,
    body: ForgotPasswordRequest,
    db: AsyncSession = Depends(get_db),
):
    """Initiate a password reset — or first-time password setup — for a local account.

    Anti-enumeration: always returns `{"ok": True}` regardless of whether the
    email matches a user. An email is only sent for an active local account when
    SMTP is configured, and its shape depends on the account's state:

    - The account already has a password → a one-hour **reset** link.
    - The account has no password yet (created without one, e.g. via a
      stakeholder invite left un-emailed) → a new **set-password** link so the user
      can self-serve on first login. It replaces the one before it.

    An SSO account (`auth_provider="sso"`) gets nothing, also when it still holds
    the password hash of the time it was a local one: password sign-in refuses it.
    """
    raw_email = (body.email or "").strip().lower()
    user: User | None = None
    if raw_email:
        # A missing email is treated like an unknown one — anti-enumeration.
        result = await db.execute(select(User).where(User.email == raw_email))
        user = result.scalar_one_or_none()

    email_sent = False
    if user is not None and mails_password_link(user) and email_service._is_configured():
        # Never from the request: its Host header is the sender's choice, and
        # this link carries the token that sets the account's password.
        base_url = public_base_url()
        app_title = email_service._get_app_title()

        if user.password_hash is not None:
            # Existing local password → reset flow.
            token = secrets.token_urlsafe(32)
            user.password_reset_token = token
            user.password_reset_expires_at = datetime.now(timezone.utc) + PASSWORD_RESET_TTL
            await db.commit()

            reset_url = f"{base_url}/auth/reset-password?token={token}"
            body_html, body_text = _build_reset_email_body(user.display_name, app_title, reset_url)
            subject = f"[{app_title}] Reset your password"
        else:
            # Password-less local account → deliver a set-password link. Always a
            # new one: anybody can post an address here, and that must not keep an
            # older link alive or bring an expired one back.
            user.password_setup_token = generate_setup_token()
            await db.commit()

            setup_url = f"{base_url}/auth/set-password?token={user.password_setup_token}"
            body_html, body_text = _build_setup_email_body(user.display_name, app_title, setup_url)
            subject = f"[{app_title}] Set your password"

        try:
            await email_service.send_email(user.email, subject, body_html, body_text)
            email_sent = True
        except Exception:
            # Email delivery failure must not leak via response status —
            # the user still receives the generic success screen.
            logger.exception("Failed to send password email to %s", user.email)

    # Recorded once the outcome is known, always as a success, on every path.
    # Anti-enumeration is a property of the *response*, which stays identical;
    # the row is admin-only (``admin.audit_log``), so it may say truthfully
    # whether an account answered to the typed address and whether mail left.
    await audit_log.record(
        db,
        action="auth.password.reset_requested",
        category="auth",
        subject_email=raw_email or None,
        context={"account_matched": user is not None, "email_sent": email_sent},
    )
    await db.commit()
    return {"ok": True}


@router.get("/validate-reset-token")
async def validate_reset_token(token: str, db: AsyncSession = Depends(get_db)):
    """Check whether a password-reset token is valid and unexpired."""
    if not token:
        raise HTTPException(404, "Invalid or expired reset token")
    result = await db.execute(select(User).where(User.password_reset_token == token))
    user = result.scalar_one_or_none()
    if user is None or not reset_link_works(user, datetime.now(timezone.utc)):
        raise HTTPException(404, "Invalid or expired reset token")
    return {"email": user.email}


@router.post("/reset-password")
@limiter.limit("5/minute")
async def reset_password(
    request: Request,
    body: ResetPasswordRequest,
    db: AsyncSession = Depends(get_db),
):
    """Consume a reset token and set a new password. Does NOT auto-log-in."""
    from app.schemas.auth import _validate_password_strength

    try:
        _validate_password_strength(body.password)
    except ValueError:
        raise HTTPException(
            400,
            "Password does not meet strength requirements: "
            "minimum 10 characters, at least one uppercase letter, "
            "and at least one digit.",
        )

    if not body.token:
        await _fail(
            db,
            404,
            "Invalid or expired reset token",
            action="auth.password.reset",
            details={"reason": "invalid_token"},
        )

    result = await db.execute(select(User).where(User.password_reset_token == body.token))
    user = result.scalar_one_or_none()
    if user is None or not reset_link_works(user, datetime.now(timezone.utc)):
        # The answer is the one an unknown link gets; the row says whose it was.
        await _fail(
            db,
            404,
            "Invalid or expired reset token",
            action="auth.password.reset",
            subject_email=user.email if user is not None else None,
            details={"reason": "invalid_token"},
        )

    user.password_hash = hash_password(body.password)
    user.password_reset_token = None
    user.password_reset_expires_at = None
    # A successful reset clears any account lockout — the user proved
    # control of their inbox.
    user.failed_login_attempts = 0
    user.locked_until = None
    # Whoever signed in with the old password is signed out.
    await session_validity.end_sessions(db, user)
    await audit_log.record(db, action="auth.password.reset", category="auth", actor=user)
    await db.commit()

    return {"ok": True}
