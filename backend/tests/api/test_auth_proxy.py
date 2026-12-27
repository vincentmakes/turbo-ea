"""Tests for trusted reverse-proxy authentication (#1006).

The security-relevant assertions here are the ones about what an *unverified*
header may do. The seeded default role is ``member``, which can create, edit and
archive across the whole inventory, so "a forged header only gets you a member"
is not a mitigation — hence the tests that no user row is written on the
unverified path, and that a pending invitation confers nothing.

Gated features are enabled by patching the settings attribute rather than the env
var, because settings are read at class-definition time (same pattern as
``test_ops.py``).
"""

from __future__ import annotations

import base64
import json

import pytest
from sqlalchemy import func, select

from app.config import _parse_role_map, settings
from app.core.security import decode_access_token
from app.models.audit_log import AuditLogEntry
from app.models.user import User
from app.services import proxy_auth_service, sso_service
from tests.conftest import create_role, create_user
from tests.seams import ai_settings


async def create_federated_user(db, *, email, role="member", subject_id=None):
    """An already-provisioned federated account.

    ``create_user`` seeds ``auth_provider="local"``, which correctly trips the
    no-auto-merge rule, so it cannot stand in for a user who already signs in
    through the proxy.
    """
    user = await create_user(db, email=email, role=role)
    user.auth_provider = "sso"
    user.password_hash = None
    user.sso_subject_id = subject_id
    return user


SECRET = "proxy-shared-secret-value"
SECRET_HEADER = "X-Turbo-EA-Proxy-Secret"
ENDPOINT = "/api/v1/auth/proxy/session"


def azure_principal(**claims: str) -> str:
    """Build an App Service style base64 principal header."""
    payload = {
        "auth_typ": "aad",
        "claims": [{"typ": typ, "val": val} for typ, val in claims.items()],
    }
    return base64.b64encode(json.dumps(payload).encode()).decode()


@pytest.fixture
def proxy_enabled(monkeypatch):
    """Turn on proxy auth in header mode with a shared secret and an allowlist."""
    monkeypatch.setattr(settings, "PROXY_AUTH_ENABLED", True)
    monkeypatch.setattr(settings, "PROXY_AUTH_MODE", "header")
    monkeypatch.setattr(settings, "PROXY_AUTH_SHARED_SECRET", SECRET)
    monkeypatch.setattr(settings, "PROXY_AUTH_SECRET_HEADER", SECRET_HEADER)
    monkeypatch.setattr(settings, "PROXY_AUTH_VERIFY_ID_TOKEN", False)
    monkeypatch.setattr(settings, "PROXY_AUTH_ALLOWED_DOMAINS", ["example.com"])
    monkeypatch.setattr(settings, "PROXY_AUTH_ALLOW_ANY_DOMAIN", False)
    monkeypatch.setattr(settings, "PROXY_AUTH_BOOTSTRAP_ADMIN_EMAIL", "")
    monkeypatch.setattr(settings, "PROXY_AUTH_TRUST_PLATFORM_HEADERS", False)
    # Pinned off: role mapping must be inert unless an operator configures it.
    monkeypatch.setattr(settings, "PROXY_AUTH_ROLE_MAP", [])
    monkeypatch.setattr(settings, "PROXY_AUTH_ROLE_CLAIM", "roles")
    monkeypatch.setattr(settings, "PROXY_AUTH_ROLE_HEADER", "X-Forwarded-Groups")


def hdrs(email: str = "alice@example.com", **extra: str) -> dict:
    base = {SECRET_HEADER: SECRET, "X-Forwarded-Email": email}
    base.update(extra)
    return base


# ---------------------------------------------------------------------------
# Gating
# ---------------------------------------------------------------------------


async def test_404_when_feature_disabled(client, monkeypatch):
    """Off by default, and invisible when off — same posture as the ops API."""
    monkeypatch.setattr(settings, "PROXY_AUTH_ENABLED", False)
    response = await client.post(ENDPOINT, headers=hdrs())
    assert response.status_code == 404


async def test_missing_shared_secret_is_rejected(client, proxy_enabled):
    response = await client.post(ENDPOINT, headers={"X-Forwarded-Email": "alice@example.com"})
    assert response.status_code == 401


async def test_wrong_shared_secret_is_rejected(client, proxy_enabled):
    response = await client.post(
        ENDPOINT,
        headers={SECRET_HEADER: "not-the-secret", "X-Forwarded-Email": "alice@example.com"},
    )
    assert response.status_code == 401


async def test_secret_is_checked_before_any_identity_is_parsed(client, db, proxy_enabled):
    """A forged principal must not even reach the decoder, let alone the database."""
    before = (await db.execute(select(func.count(User.id)))).scalar()
    response = await client.post(
        ENDPOINT,
        headers={SECRET_HEADER: "wrong", "X-Forwarded-Email": "attacker@example.com"},
    )
    assert response.status_code == 401
    assert (await db.execute(select(func.count(User.id)))).scalar() == before


async def test_enabled_without_any_secret_is_a_configuration_error(client, monkeypatch):
    """Enabling the feature without securing it must fail loudly, not fail open."""
    monkeypatch.setattr(settings, "PROXY_AUTH_ENABLED", True)
    monkeypatch.setattr(settings, "PROXY_AUTH_MODE", "header")
    monkeypatch.setattr(settings, "PROXY_AUTH_SHARED_SECRET", "")
    monkeypatch.setattr(settings, "PROXY_AUTH_TRUST_PLATFORM_HEADERS", False)
    response = await client.post(ENDPOINT, headers={"X-Forwarded-Email": "alice@example.com"})
    assert response.status_code == 500


async def test_no_identity_headers_is_rejected(client, proxy_enabled):
    response = await client.post(ENDPOINT, headers={SECRET_HEADER: SECRET})
    assert response.status_code == 401


# ---------------------------------------------------------------------------
# The core guarantee: an unverified header cannot create an account
# ---------------------------------------------------------------------------


async def test_unverified_header_cannot_create_a_user(client, db, proxy_enabled):
    await create_role(db, key="member")
    await create_federated_user(db, email="someone@example.com")
    await db.commit()
    before = (await db.execute(select(func.count(User.id)))).scalar()

    response = await client.post(ENDPOINT, headers=hdrs("brand-new@example.com"))

    assert response.status_code == 403
    assert (await db.execute(select(func.count(User.id)))).scalar() == before


async def test_unverified_header_signs_in_an_existing_user(client, db, proxy_enabled):
    await create_role(db, key="member")
    await create_federated_user(db, email="alice@example.com")
    await db.commit()

    response = await client.post(ENDPOINT, headers=hdrs("alice@example.com"))

    assert response.status_code == 200
    assert response.json()["access_token"]
    assert "access_token" in response.cookies


async def test_pending_invitation_confers_no_role_on_the_proxy_path(client, db, proxy_enabled):
    """Guessing one invited address must not hand over that invitation's role."""
    from app.models.sso_invitation import SsoInvitation

    await create_role(db, key="member")
    db.add(SsoInvitation(email="incoming-admin@example.com", role="admin"))
    await db.commit()
    before = (await db.execute(select(func.count(User.id)))).scalar()

    response = await client.post(ENDPOINT, headers=hdrs("incoming-admin@example.com"))

    assert response.status_code == 403
    assert (await db.execute(select(func.count(User.id)))).scalar() == before


async def test_local_account_is_not_auto_merged(client, db, proxy_enabled):
    await create_role(db, key="member")
    await create_user(db, email="local@example.com", role="member")
    await db.commit()
    # create_user seeds auth_provider="local"
    response = await client.post(ENDPOINT, headers=hdrs("local@example.com"))
    assert response.status_code == 409


# ---------------------------------------------------------------------------
# Domain and address checks
# ---------------------------------------------------------------------------


async def test_domain_allowlist_rejects_an_outside_domain(client, db, proxy_enabled):
    await create_role(db, key="member")
    await create_federated_user(db, email="guest@partner.example")
    await db.commit()

    response = await client.post(ENDPOINT, headers=hdrs("guest@partner.example"))
    assert response.status_code == 403


async def test_missing_allowlist_is_a_configuration_error(client, monkeypatch, proxy_enabled):
    """No allowlist and no explicit opt-out means refuse, not accept everyone."""
    monkeypatch.setattr(settings, "PROXY_AUTH_ALLOWED_DOMAINS", [])
    monkeypatch.setattr(settings, "PROXY_AUTH_ALLOW_ANY_DOMAIN", False)
    response = await client.post(ENDPOINT, headers=hdrs("alice@example.com"))
    assert response.status_code == 500


async def test_email_is_lowercased_before_matching(client, db, proxy_enabled):
    await create_role(db, key="member")
    await create_federated_user(db, email="mixed@example.com")
    await db.commit()

    response = await client.post(ENDPOINT, headers=hdrs("Mixed@Example.com"))
    assert response.status_code == 200


# ---------------------------------------------------------------------------
# Account state
# ---------------------------------------------------------------------------


async def test_disabled_account_is_refused(client, db, proxy_enabled):
    await create_role(db, key="member")
    user = await create_federated_user(db, email="alice@example.com")
    user.is_active = False
    await db.commit()

    response = await client.post(ENDPOINT, headers=hdrs("alice@example.com"))
    assert response.status_code == 403


async def test_expired_access_does_not_mint_a_doomed_token(client, db, proxy_enabled):
    """``get_current_user`` rejects on ``access_expires_at``.

    Minting a token here anyway would 401 on the very next call, and with an
    auto-signin frontend that is a tight mint/401/retry loop. Refuse up front.
    """
    from datetime import datetime, timedelta, timezone

    await create_role(db, key="member")
    user = await create_federated_user(db, email="alice@example.com")
    user.access_expires_at = datetime.now(timezone.utc) - timedelta(days=1)
    await db.commit()

    response = await client.post(ENDPOINT, headers=hdrs("alice@example.com"))
    assert response.status_code == 403


# ---------------------------------------------------------------------------
# Bootstrap
# ---------------------------------------------------------------------------


async def test_bootstrap_admin_email_creates_the_first_admin(
    client, db, monkeypatch, proxy_enabled
):
    """The configured address is the *only* way this path grants admin.

    Deliberately not "first user on an empty instance": on the proxy path the
    identity can be an unverified header, so that rule would hand admin to
    whoever arrived first.
    """
    monkeypatch.setattr(settings, "PROXY_AUTH_BOOTSTRAP_ADMIN_EMAIL", "founder@example.com")
    await create_role(db, key="member")
    await create_role(db, key="admin")
    await db.commit()

    response = await client.post(ENDPOINT, headers=hdrs("founder@example.com"))

    assert response.status_code == 200
    result = await db.execute(select(User).where(User.email == "founder@example.com"))
    assert result.scalar_one().role == "admin"


async def test_register_is_closed_while_proxy_auth_is_on(client, db, proxy_enabled):
    """Otherwise self-registration stays open, since sso.enabled is false here."""
    await create_role(db, key="member")
    await create_user(db, email="existing@example.com", role="member")
    await db.commit()

    response = await client.post(
        "/api/v1/auth/register",
        json={
            "email": "walkup@example.com",
            "password": "TestPassword1",
            "display_name": "Walk Up",
        },
    )
    assert response.status_code == 403


# ---------------------------------------------------------------------------
# Directory role mapping — the pure half
# ---------------------------------------------------------------------------


def test_map_role_takes_the_first_match_in_map_order(monkeypatch):
    """Map order decides, not claim order.

    The principal blob and the verified id token disagree on the ordering of a
    multi-valued claim, so claim order cannot be the tie-break — this is the whole
    reason the map is a list of pairs rather than a dict.
    """
    monkeypatch.setattr(
        settings,
        "PROXY_AUTH_ROLE_MAP",
        [("admin", "admin"), ("manager", "member")],
    )
    assert proxy_auth_service.map_role(("MANAGER", "ADMIN")) == "admin"
    assert proxy_auth_service.map_role(("ADMIN", "MANAGER")) == "admin"


def test_map_role_matches_the_source_case_insensitively(monkeypatch):
    monkeypatch.setattr(settings, "PROXY_AUTH_ROLE_MAP", [("read-only", "viewer")])
    assert proxy_auth_service.map_role(("Read-Only",)) == "viewer"


def test_map_role_returns_none_when_nothing_matches(monkeypatch):
    monkeypatch.setattr(settings, "PROXY_AUTH_ROLE_MAP", [("admin", "admin")])
    assert proxy_auth_service.map_role(("Monitoring",)) is None
    assert proxy_auth_service.map_role(()) is None


def test_role_map_parsing_keeps_order_and_skips_malformed_entries():
    assert _parse_role_map("ADMIN:admin, MANAGER:member ,READ-ONLY:viewer") == [
        ("admin", "admin"),
        ("manager", "member"),
        ("read-only", "viewer"),
    ]
    assert _parse_role_map("nocolon,:orphan,ADMIN:,ok:member") == [("ok", "member")]
    assert _parse_role_map("") == []


def test_principal_blob_keeps_every_value_of_a_repeated_claim():
    """App Service emits one entry per app role; dropping all but the first was #1006.

    The verified id-token path returns the same claim as a list, so collapsing here
    made one user resolve two ways depending on whether the token store was on.
    """
    payload = {
        "auth_typ": "aad",
        "claims": [
            {"typ": "preferred_username", "val": "first.last@example.org"},
            {"typ": "roles", "val": "ADMIN"},
            {"typ": "roles", "val": "MANAGER"},
        ],
    }
    claims = proxy_auth_service._decode_azure_principal(
        base64.b64encode(json.dumps(payload).encode()).decode()
    )
    assert claims["roles"] == ["ADMIN", "MANAGER"]
    # Single-valued lookups are unchanged by the list shape.
    assert (
        proxy_auth_service._first_claim(claims, ("preferred_username",)) == "first.last@example.org"
    )


def test_claim_values_normalises_both_shapes():
    assert proxy_auth_service._claim_values({"roles": "ADMIN"}, "roles") == ("ADMIN",)
    assert proxy_auth_service._claim_values({"roles": ["A", "B"]}, "roles") == ("A", "B")
    assert proxy_auth_service._claim_values({}, "roles") == ()
    # Non-strings are dropped rather than coerced.
    assert proxy_auth_service._claim_values({"roles": [1, "A", None]}, "roles") == ("A",)


# ---------------------------------------------------------------------------
# Directory role mapping — sign-in behaviour
# ---------------------------------------------------------------------------


@pytest.fixture
def role_map(monkeypatch):
    monkeypatch.setattr(
        settings,
        "PROXY_AUTH_ROLE_MAP",
        [("admin", "admin"), ("manager", "member"), ("read-only", "viewer")],
    )


async def seed_roles(db):
    for key in ("admin", "member", "viewer"):
        await create_role(db, key=key)
    await db.commit()


async def seed_other_admin(db):
    """A second active admin, so a demotion by the map is not refused as the
    last admin's (``_apply_directory_role``)."""
    await create_user(db, email="other-admin@example.com", role="admin")


async def role_of(db, email: str) -> str:
    result = await db.execute(select(User).where(User.email == email))
    return result.scalar_one().role


async def test_mapped_claim_promotes_on_sign_in(client, db, proxy_enabled, role_map):
    """Also pins the comma split and that map order, not header order, decides."""
    await seed_roles(db)
    await create_federated_user(db, email="alice@example.com", role="viewer")
    await db.commit()

    response = await client.post(
        ENDPOINT, headers=hdrs("alice@example.com", **{"X-Forwarded-Groups": "MANAGER, ADMIN"})
    )

    assert response.status_code == 200
    assert await role_of(db, "alice@example.com") == "admin"


async def test_mapped_claim_demotes_a_role_granted_by_hand(client, db, proxy_enabled, role_map):
    """The directory is authoritative on every sign-in — that is the point of the map.

    An admin promoted in the Users admin does not survive their next sign-in, which
    is what makes removing someone's directory role actually take effect.
    """
    await seed_roles(db)
    await seed_other_admin(db)
    await create_federated_user(db, email="alice@example.com", role="admin")
    await db.commit()

    response = await client.post(
        ENDPOINT, headers=hdrs("alice@example.com", **{"X-Forwarded-Groups": "READ-ONLY"})
    )

    assert response.status_code == 200
    assert await role_of(db, "alice@example.com") == "viewer"


async def test_bootstrap_admin_beats_a_conflicting_map_entry(
    client, db, monkeypatch, proxy_enabled, role_map
):
    """Otherwise one mapping mistake locks the operator out of their own instance."""
    monkeypatch.setattr(settings, "PROXY_AUTH_BOOTSTRAP_ADMIN_EMAIL", "founder@example.com")
    await seed_roles(db)
    await create_federated_user(db, email="founder@example.com", role="admin")
    await db.commit()

    response = await client.post(
        ENDPOINT, headers=hdrs("founder@example.com", **{"X-Forwarded-Groups": "READ-ONLY"})
    )

    assert response.status_code == 200
    assert await role_of(db, "founder@example.com") == "admin"


async def test_unrecognised_claim_value_falls_back_to_the_default_role(
    client, db, proxy_enabled, role_map
):
    """Present but unmapped means the directory has spoken: no role here."""
    await seed_roles(db)
    await seed_other_admin(db)
    await create_federated_user(db, email="alice@example.com", role="admin")
    await db.commit()

    response = await client.post(
        ENDPOINT, headers=hdrs("alice@example.com", **{"X-Forwarded-Groups": "Monitoring"})
    )

    assert response.status_code == 200
    assert await role_of(db, "alice@example.com") == "member"


async def test_absent_claim_leaves_the_existing_role_untouched(client, db, proxy_enabled, role_map):
    """Deliberately distinct from "present but unmapped".

    A mistyped ROLE_CLAIM, or a token store that stopped forwarding the claim,
    would otherwise demote every user on the instance in a single pass.
    """
    await seed_roles(db)
    await create_federated_user(db, email="alice@example.com", role="admin")
    await db.commit()

    response = await client.post(ENDPOINT, headers=hdrs("alice@example.com"))

    assert response.status_code == 200
    assert await role_of(db, "alice@example.com") == "admin"


async def test_archived_target_role_falls_back_to_the_default_role(
    client, db, monkeypatch, proxy_enabled
):
    """The roles table is the authority, not the env var."""
    await seed_roles(db)
    archived = await create_role(db, key="viewer_old")
    archived.is_archived = True
    monkeypatch.setattr(settings, "PROXY_AUTH_ROLE_MAP", [("contractor", "viewer_old")])
    await seed_other_admin(db)
    await create_federated_user(db, email="alice@example.com", role="admin")
    await db.commit()

    response = await client.post(
        ENDPOINT, headers=hdrs("alice@example.com", **{"X-Forwarded-Groups": "CONTRACTOR"})
    )

    assert response.status_code == 200
    assert await role_of(db, "alice@example.com") == "member"


async def test_unknown_target_role_falls_back_to_the_default_role(
    client, db, monkeypatch, proxy_enabled
):
    await seed_roles(db)
    monkeypatch.setattr(settings, "PROXY_AUTH_ROLE_MAP", [("admin", "no_such_role")])
    await seed_other_admin(db)
    await create_federated_user(db, email="alice@example.com", role="admin")
    await db.commit()

    response = await client.post(
        ENDPOINT, headers=hdrs("alice@example.com", **{"X-Forwarded-Groups": "ADMIN"})
    )

    assert response.status_code == 200
    assert await role_of(db, "alice@example.com") == "member"


async def test_the_map_never_demotes_the_last_active_admin(client, db, proxy_enabled, role_map):
    """Without another active admin nobody could give the role back."""
    await seed_roles(db)
    await create_federated_user(db, email="alice@example.com", role="admin")
    retired = await create_user(db, email="retired-admin@example.com", role="admin")
    retired.is_active = False  # an inactive admin does not count
    await db.commit()

    response = await client.post(
        ENDPOINT, headers=hdrs("alice@example.com", **{"X-Forwarded-Groups": "READ-ONLY"})
    )

    assert response.status_code == 200
    assert await role_of(db, "alice@example.com") == "admin"


async def test_a_refused_sign_in_never_changes_the_role(client, db, proxy_enabled, role_map):
    """The account is checked before the map is applied: a disabled user's role
    stays as it was, rather than being committed by the refusal's audit row."""
    await seed_roles(db)
    user = await create_federated_user(db, email="alice@example.com", role="viewer")
    user.is_active = False
    await db.commit()

    response = await client.post(
        ENDPOINT, headers=hdrs("alice@example.com", **{"X-Forwarded-Groups": "ADMIN"})
    )

    assert response.status_code == 403
    assert await role_of(db, "alice@example.com") == "viewer"


async def test_role_is_never_touched_without_a_configured_map(client, db, proxy_enabled):
    """Backwards-compatibility pin: an unset map means today's behaviour, exactly."""
    await seed_roles(db)
    await create_federated_user(db, email="alice@example.com", role="admin")
    await db.commit()

    response = await client.post(
        ENDPOINT, headers=hdrs("alice@example.com", **{"X-Forwarded-Groups": "READ-ONLY"})
    )

    assert response.status_code == 200
    assert await role_of(db, "alice@example.com") == "admin"


async def test_role_map_is_ignored_on_the_untrusted_tier(client, db, monkeypatch, role_map):
    """Azure + TRUST_PLATFORM_HEADERS, no secret, no token verification.

    A forged principal header can already impersonate an existing account on this
    tier; it must not additionally hand out that account's permissions.
    """
    monkeypatch.setattr(settings, "PROXY_AUTH_ENABLED", True)
    monkeypatch.setattr(settings, "PROXY_AUTH_MODE", "azure_easyauth")
    monkeypatch.setattr(settings, "PROXY_AUTH_SHARED_SECRET", "")
    monkeypatch.setattr(settings, "PROXY_AUTH_TRUST_PLATFORM_HEADERS", True)
    monkeypatch.setattr(settings, "PROXY_AUTH_VERIFY_ID_TOKEN", False)
    monkeypatch.setattr(settings, "PROXY_AUTH_ALLOWED_DOMAINS", ["example.com"])
    monkeypatch.setattr(settings, "PROXY_AUTH_ALLOW_ANY_DOMAIN", False)
    monkeypatch.setattr(settings, "PROXY_AUTH_BOOTSTRAP_ADMIN_EMAIL", "")
    monkeypatch.setattr(settings, "PROXY_AUTH_ROLE_CLAIM", "roles")
    await seed_roles(db)
    await create_federated_user(db, email="alice@example.com", role="viewer")
    await db.commit()

    response = await client.post(
        ENDPOINT,
        headers={
            "X-MS-CLIENT-PRINCIPAL": azure_principal(
                preferred_username="alice@example.com", roles="ADMIN"
            )
        },
    )

    assert response.status_code == 200
    assert await role_of(db, "alice@example.com") == "viewer"


async def test_verified_id_token_maps_a_list_valued_roles_claim(client, db, monkeypatch, role_map):
    """The production shape on App Service with the token store on.

    Also the first end-to-end exercise of the verified path at all — everything
    else here runs unverified.
    """
    monkeypatch.setattr(settings, "PROXY_AUTH_ENABLED", True)
    monkeypatch.setattr(settings, "PROXY_AUTH_MODE", "azure_easyauth")
    monkeypatch.setattr(settings, "PROXY_AUTH_SHARED_SECRET", "")
    monkeypatch.setattr(settings, "PROXY_AUTH_TRUST_PLATFORM_HEADERS", True)
    monkeypatch.setattr(settings, "PROXY_AUTH_VERIFY_ID_TOKEN", True)
    monkeypatch.setattr(settings, "PROXY_AUTH_ISSUER", "https://issuer.example")
    monkeypatch.setattr(settings, "PROXY_AUTH_AUDIENCE", "client-id")
    monkeypatch.setattr(settings, "PROXY_AUTH_JWKS_URI", "https://issuer.example/keys")
    monkeypatch.setattr(settings, "PROXY_AUTH_ALLOWED_DOMAINS", ["example.com"])
    monkeypatch.setattr(settings, "PROXY_AUTH_ALLOW_ANY_DOMAIN", False)
    monkeypatch.setattr(settings, "PROXY_AUTH_BOOTSTRAP_ADMIN_EMAIL", "")
    monkeypatch.setattr(settings, "PROXY_AUTH_ROLE_CLAIM", "roles")
    monkeypatch.setattr(
        sso_service,
        "verify_id_token",
        lambda *a, **k: {
            "preferred_username": "alice@example.com",
            "oid": "entra-object-id",
            "roles": ["MANAGER", "ADMIN"],
        },
    )
    await seed_roles(db)

    response = await client.post(ENDPOINT, headers={"X-MS-TOKEN-AAD-ID-TOKEN": "signed.id.token"})

    assert response.status_code == 200
    # Created by the verified identity, and mapped in map order, not claim order.
    assert await role_of(db, "alice@example.com") == "admin"


# ---------------------------------------------------------------------------
# Azure mode
# ---------------------------------------------------------------------------


async def test_azure_principal_header_is_decoded(client, db, monkeypatch):
    monkeypatch.setattr(settings, "PROXY_AUTH_ENABLED", True)
    monkeypatch.setattr(settings, "PROXY_AUTH_MODE", "azure_easyauth")
    monkeypatch.setattr(settings, "PROXY_AUTH_SHARED_SECRET", SECRET)
    monkeypatch.setattr(settings, "PROXY_AUTH_SECRET_HEADER", SECRET_HEADER)
    monkeypatch.setattr(settings, "PROXY_AUTH_VERIFY_ID_TOKEN", False)
    monkeypatch.setattr(settings, "PROXY_AUTH_ALLOWED_DOMAINS", ["example.com"])
    monkeypatch.setattr(settings, "PROXY_AUTH_ALLOW_ANY_DOMAIN", False)
    monkeypatch.setattr(settings, "PROXY_AUTH_BOOTSTRAP_ADMIN_EMAIL", "")

    await create_role(db, key="member")
    await create_federated_user(db, email="alice@example.com", subject_id="oid-123")
    await db.commit()

    principal = azure_principal(email="alice@example.com", name="Alice", oid="oid-123")
    response = await client.post(
        ENDPOINT,
        headers={SECRET_HEADER: SECRET, "X-MS-CLIENT-PRINCIPAL": principal},
    )
    assert response.status_code == 200


async def test_guest_upn_is_not_treated_as_an_email(client, db, monkeypatch):
    """An Entra guest's UPN is not their address; matching on it collides accounts."""
    monkeypatch.setattr(settings, "PROXY_AUTH_ENABLED", True)
    monkeypatch.setattr(settings, "PROXY_AUTH_MODE", "azure_easyauth")
    monkeypatch.setattr(settings, "PROXY_AUTH_SHARED_SECRET", SECRET)
    monkeypatch.setattr(settings, "PROXY_AUTH_SECRET_HEADER", SECRET_HEADER)
    monkeypatch.setattr(settings, "PROXY_AUTH_VERIFY_ID_TOKEN", False)
    monkeypatch.setattr(settings, "PROXY_AUTH_ALLOWED_DOMAINS", ["example.com"])
    monkeypatch.setattr(settings, "PROXY_AUTH_ALLOW_ANY_DOMAIN", False)

    # Principal carrying only a UPN-shaped name header and no email claim.
    response = await client.post(
        ENDPOINT,
        headers={
            SECRET_HEADER: SECRET,
            "X-MS-CLIENT-PRINCIPAL-NAME": "alice_gmail.com#EXT#@tenant.onmicrosoft.com",
            "X-MS-CLIENT-PRINCIPAL-ID": "oid-999",
        },
    )
    assert response.status_code == 401


async def test_verification_enabled_without_a_token_is_refused(client, monkeypatch):
    """Fail-closed: omitting the token must not reach the claims-header path."""
    monkeypatch.setattr(settings, "PROXY_AUTH_ENABLED", True)
    monkeypatch.setattr(settings, "PROXY_AUTH_MODE", "azure_easyauth")
    monkeypatch.setattr(settings, "PROXY_AUTH_SHARED_SECRET", SECRET)
    monkeypatch.setattr(settings, "PROXY_AUTH_SECRET_HEADER", SECRET_HEADER)
    monkeypatch.setattr(settings, "PROXY_AUTH_VERIFY_ID_TOKEN", True)

    principal = azure_principal(email="alice@example.com", oid="oid-123")
    response = await client.post(
        ENDPOINT,
        headers={SECRET_HEADER: SECRET, "X-MS-CLIENT-PRINCIPAL": principal},
    )
    assert response.status_code == 401


async def test_malformed_principal_header_is_rejected(client, proxy_enabled, monkeypatch):
    monkeypatch.setattr(settings, "PROXY_AUTH_MODE", "azure_easyauth")
    response = await client.post(
        ENDPOINT,
        headers={SECRET_HEADER: SECRET, "X-MS-CLIENT-PRINCIPAL": "!!!not-base64!!!"},
    )
    assert response.status_code == 401


# ---------------------------------------------------------------------------
# Advertisement to the login page
# ---------------------------------------------------------------------------


async def test_sso_config_advertises_proxy_auth_when_sso_is_off(client, proxy_enabled):
    """The flag must survive the early return, or the login page never sees it."""
    response = await client.get("/api/v1/auth/sso/config")
    assert response.status_code == 200
    body = response.json()
    assert body["enabled"] is False
    assert body["proxy_auth"] is True
    assert "local_login_available" in body


async def test_sso_config_reports_proxy_auth_off_by_default(client, monkeypatch):
    monkeypatch.setattr(settings, "PROXY_AUTH_ENABLED", False)
    response = await client.get("/api/v1/auth/sso/config")
    body = response.json()
    assert body["proxy_auth"] is False
    assert "proxy_logout_url" not in body


async def test_sso_config_carries_the_proxy_logout_url(client, monkeypatch, proxy_enabled):
    """The frontend redirects here after logout so the proxy session ends too."""
    monkeypatch.setattr(settings, "PROXY_AUTH_LOGOUT_URL", "/.auth/logout")
    response = await client.get("/api/v1/auth/sso/config")
    assert response.json()["proxy_logout_url"] == "/.auth/logout"


async def test_sso_config_omits_logout_url_when_unset(client, monkeypatch, proxy_enabled):
    monkeypatch.setattr(settings, "PROXY_AUTH_LOGOUT_URL", "")
    response = await client.get("/api/v1/auth/sso/config")
    assert "proxy_logout_url" not in response.json()


# ---------------------------------------------------------------------------
# A subject header neither opens nor claims an account
# ---------------------------------------------------------------------------


async def test_a_foreign_subject_header_signs_in_the_asserted_email(client, db, proxy_enabled):
    await create_role(db, key="admin", permissions={"*": True})
    await create_role(db, key="member")
    admin = await create_federated_user(
        db, email="admin@example.com", role="admin", subject_id="proxy:admin@example.com"
    )
    mallory = await create_federated_user(db, email="mallory@example.com")
    await db.commit()

    response = await client.post(
        ENDPOINT,
        headers=hdrs("mallory@example.com", **{"X-Forwarded-Subject": "proxy:admin@example.com"}),
    )

    assert response.status_code == 200
    claims = decode_access_token(response.json()["access_token"])
    assert (claims["sub"], claims["role"]) == (str(mallory.id), "member")
    await db.refresh(admin)
    await db.refresh(mallory)
    assert admin.sso_subject_id == "proxy:admin@example.com"
    assert mallory.sso_subject_id == "proxy:mallory@example.com"


async def test_a_foreign_subject_header_without_an_account_is_403(client, db, proxy_enabled):
    await create_role(db, key="admin", permissions={"*": True})
    await create_federated_user(
        db, email="admin@example.com", role="admin", subject_id="proxy:admin@example.com"
    )
    await db.commit()
    response = await client.post(
        ENDPOINT,
        headers=hdrs("mallory@example.com", **{"X-Forwarded-Subject": "proxy:admin@example.com"}),
    )
    assert response.status_code == 403
    assert "set-cookie" not in response.headers


async def test_an_unverified_azure_principal_id_selects_nobody(
    client, db, proxy_enabled, monkeypatch
):
    monkeypatch.setattr(settings, "PROXY_AUTH_MODE", "azure_easyauth")
    principal = azure_principal(email="mallory@example.com", oid="victim-oid")
    await create_role(db, key="admin", permissions={"*": True})
    await create_role(db, key="member")
    await create_federated_user(
        db, email="victim@example.com", role="admin", subject_id="victim-oid"
    )
    mallory = await create_federated_user(db, email="mallory@example.com")
    await db.commit()
    response = await client.post(
        ENDPOINT, headers={SECRET_HEADER: SECRET, "X-MS-CLIENT-PRINCIPAL": principal}
    )
    assert response.status_code == 200
    claims = decode_access_token(response.json()["access_token"])
    assert claims["sub"] == str(mallory.id)


async def test_a_verified_token_of_another_identity_is_409(client, db, proxy_enabled, monkeypatch):
    monkeypatch.setattr(settings, "PROXY_AUTH_MODE", "azure_easyauth")
    monkeypatch.setattr(settings, "PROXY_AUTH_VERIFY_ID_TOKEN", True)
    monkeypatch.setattr(settings, "PROXY_AUTH_ISSUER", "https://issuer.example")
    monkeypatch.setattr(settings, "PROXY_AUTH_AUDIENCE", "client-id")
    monkeypatch.setattr(settings, "PROXY_AUTH_JWKS_URI", "https://issuer.example/keys")
    monkeypatch.setattr(settings, "SSO_ALLOW_RELINK", False)
    monkeypatch.setattr(
        sso_service,
        "verify_id_token",
        lambda *a, **k: {"email": "alice@example.com", "oid": "new-oid"},
    )
    await create_role(db, key="member")
    alice = await create_federated_user(db, email="alice@example.com", subject_id="old-oid")
    await db.commit()
    alice_id = alice.id

    response = await client.post(ENDPOINT, headers={**hdrs(), "X-MS-TOKEN-AAD-ID-TOKEN": "a.b.c"})

    assert response.status_code == 409
    await db.rollback()
    (row,) = (await db.execute(select(AuditLogEntry))).scalars().all()
    assert (row.action, row.details) == (
        "auth.proxy_session.failed",
        {"reason": "subject_mismatch"},
    )
    stored = await db.scalar(select(User.sso_subject_id).where(User.id == alice_id))
    assert stored == "old-oid"


@pytest.fixture
def token_claims(monkeypatch, proxy_enabled):
    """Azure with a verified token; the test fills in what the token says."""
    monkeypatch.setattr(settings, "PROXY_AUTH_MODE", "azure_easyauth")
    monkeypatch.setattr(settings, "PROXY_AUTH_VERIFY_ID_TOKEN", True)
    monkeypatch.setattr(settings, "PROXY_AUTH_ISSUER", "https://issuer.example")
    monkeypatch.setattr(settings, "PROXY_AUTH_AUDIENCE", "client-id")
    monkeypatch.setattr(settings, "PROXY_AUTH_JWKS_URI", "https://issuer.example/keys")
    claims = {"email": "alice@example.com", "oid": "alice-oid"}
    monkeypatch.setattr(sso_service, "verify_id_token", lambda *a, **k: claims)
    return claims


TOKEN_HEADERS = {**hdrs(), "X-MS-TOKEN-AAD-ID-TOKEN": "a.b.c"}


@pytest.mark.parametrize(
    "required, claim",
    [(False, {"email_verified": False}), (True, {"email_verified": True}), (True, {})],
)
async def test_a_verified_token_signs_a_new_person_in(
    client, db, token_claims, monkeypatch, required, claim
):
    monkeypatch.setattr(settings, "SSO_REQUIRE_VERIFIED_EMAIL", required)
    token_claims.update(claim)
    await create_role(db, key="member")

    response = await client.post(ENDPOINT, headers=TOKEN_HEADERS)

    assert response.status_code == 200, response.text
    stored = await db.scalar(select(User.sso_subject_id).where(User.email == "alice@example.com"))
    assert stored == "alice-oid"


async def test_an_unverified_address_is_403_with_the_switch_on(
    client, db, token_claims, monkeypatch
):
    monkeypatch.setattr(settings, "SSO_REQUIRE_VERIFIED_EMAIL", True)
    token_claims["email_verified"] = False
    await create_role(db, key="member")
    alice = await create_federated_user(db, email="alice@example.com")
    await db.commit()
    alice_id = alice.id

    response = await client.post(ENDPOINT, headers=TOKEN_HEADERS)

    assert response.status_code == 403
    assert response.json()["detail"] == (
        "Your email address is not verified with the identity provider."
    )
    await db.rollback()
    (row,) = (await db.execute(select(AuditLogEntry))).scalars().all()
    assert (row.action, row.subject_email, row.details) == (
        "auth.proxy_session.failed",
        None,
        {"reason": "identity_rejected"},
    )
    assert await db.scalar(select(User.sso_subject_id).where(User.id == alice_id)) is None


async def test_a_linked_identity_signs_in_whatever_the_claim_says(
    client, db, token_claims, monkeypatch
):
    monkeypatch.setattr(settings, "SSO_REQUIRE_VERIFIED_EMAIL", True)
    token_claims["email_verified"] = False
    await create_role(db, key="member")
    alice = await create_federated_user(db, email="old@example.com", subject_id="alice-oid")
    await db.commit()
    alice_id = alice.id

    response = await client.post(ENDPOINT, headers=TOKEN_HEADERS)

    assert response.status_code == 200, response.text
    assert decode_access_token(response.json()["access_token"])["sub"] == str(alice_id)


@pytest.mark.parametrize("claim, status", [({"email_verified": "false"}, 403), ({}, 200)])
async def test_without_token_verification_a_linked_account_is_not_exempt(
    client, db, proxy_enabled, monkeypatch, claim, status
):
    """App Service without token verification: the forwarded subject is not proven,
    so the rule cannot tell that this person signed in before."""
    monkeypatch.setattr(settings, "PROXY_AUTH_MODE", "azure_easyauth")
    await ai_settings(db, general={"sso": {"require_verified_email": True}})
    await create_role(db, key="member")
    alice = await create_federated_user(db, email="alice@example.com", subject_id="alice-oid")
    await db.commit()
    alice_id = alice.id
    principal = azure_principal(email="alice@example.com", oid="alice-oid", **claim)

    response = await client.post(
        ENDPOINT, headers={SECRET_HEADER: SECRET, "X-MS-CLIENT-PRINCIPAL": principal}
    )

    assert response.status_code == status, response.text
    if status == 403:
        assert response.json()["detail"] == sso_service.UNVERIFIED_EMAIL_DETAIL
    else:
        assert decode_access_token(response.json()["access_token"])["sub"] == str(alice_id)
