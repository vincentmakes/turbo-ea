"""Nobody is locked out: every sign-in path, over every provider's default token.

Release 2.249.1 refused a sign-in whose token says ``email_verified: false``.
authentik sends that for every user and Keycloak for the accounts an
administrator created, so whole instances were locked out, administrators
included (#1568). The tests of that release used hand-made tokens. These run
over ``tests/idp_claims.py``, what the providers send by default.

* ``TestDefault…`` leaves the product's settings alone. A refusal there is a
  lockout, whatever the change that caused it meant to do.
* ``TestStrict…`` turns the verified-email rule on, by the environment variable
  and by the switch in the settings. What it expects follows from the profile's
  own claim, never from a list of providers.

Only the code exchange is replaced (``sso_service.exchange_code_for_claims``, or
``verify_id_token`` behind a proxy): what the product does with the claims is real.
"""

from __future__ import annotations

import pytest

from app.config import settings
from app.core.security import decode_access_token
from app.models.sso_invitation import SsoInvitation
from app.models.user import User
from app.services import sso_service
from tests.api import test_auth_proxy as proxy
from tests.api import test_auth_sso_callback as callback
from tests.api import test_diagrams_publish as diagrams
from tests.api import test_web_portals_access as portals
from tests.conftest import create_role, stored_role
from tests.idp_claims import DOMAIN, PROFILES, IdpProfile
from tests.seams import ai_settings

# The harness of the existing sign-in tests: roles, a proxy that verifies its
# token, a published portal's and diagram's administrator.
env = callback.env
proxy_enabled = proxy.proxy_enabled
token_claims = proxy.token_claims
portals_env = portals.portals_env
publish_env = diagrams.publish_env

EMAIL = f"pat@{DOMAIN}"
SUBJECT = "subject-1"
NAME = "Pat"

every_profile = pytest.mark.parametrize("profile", PROFILES, ids=lambda p: p.key)

# App Service forwards a token of Microsoft's own. The two stated values stand for
# a tenant that adds the claim; the plain profiles send none.
_microsoft = tuple(p for p in PROFILES if p.provider == "microsoft")
PROXY_PROFILES = (*_microsoft, *(_microsoft[-1].stating(value) for value in (False, True)))
every_proxy_profile = pytest.mark.parametrize("profile", PROXY_PROFILES, ids=lambda p: p.key)


STORED_SWITCH = {"require_verified_email": True}


@pytest.fixture(params=["environment", "stored"])
async def verified_email_required(request, db, monkeypatch) -> dict:
    """The verified-email rule, switched on. The one place that says how.

    Returns what the exchange's SSO block must carry: the code exchange is faked,
    so the stored switch reaches the callback and the published pages through it.
    Proxy sign-in reads the database.
    """
    if request.param == "environment":
        monkeypatch.setattr(settings, "SSO_REQUIRE_VERIFIED_EMAIL", True)
        return {}
    await ai_settings(db, general={"sso": dict(STORED_SWITCH)})
    return STORED_SWITCH


def _status_when_required(profile: IdpProfile) -> int:
    """What an identity no account is linked to gets while the rule is on."""
    return 403 if profile.email_verified is False else 200


def _expect(resp, status: int, profile: IdpProfile, step: str) -> None:
    assert resp.status_code == status, f"{profile.key} / {step}: {resp.status_code} {resp.text}"


def _provider_answers(monkeypatch, profile: IdpProfile, stored: dict | None = None) -> None:
    callback._exchange(
        monkeypatch,
        profile.claims(EMAIL, SUBJECT, NAME),
        provider=profile.provider,
        sso_cfg={**profile.sso_config, **(stored or {})},
    )


async def _sso_sign_in(client, monkeypatch, profile: IdpProfile, stored: dict | None = None):
    _provider_answers(monkeypatch, profile, stored)
    return await client.post(callback.CALLBACK, json=callback.BODY)


async def _proxy_sign_in(client, token_claims: dict, profile: IdpProfile):
    token_claims.clear()
    token_claims.update(profile.claims(EMAIL, SUBJECT, NAME))
    return await client.post(proxy.ENDPOINT, headers=proxy.TOKEN_HEADERS)


async def _open_portal(
    client, db, admin, monkeypatch, profile: IdpProfile, stored: dict | None = None
):
    await portals._set_sso_config(db)
    created = await portals._create_portal(
        client, admin, access_mode="sso", allowed_email_domains=[DOMAIN]
    )
    assert created.status_code == 201, created.text
    _provider_answers(monkeypatch, profile, stored)
    return await client.post("/api/v1/web-portals/public/catalog/sso/callback", json=callback.BODY)


async def _open_diagram(
    client, admin, monkeypatch, profile: IdpProfile, stored: dict | None = None
):
    diagram_id = await diagrams._make_diagram(client, admin)
    published = await diagrams.TestSsoGate()._publish_sso(client, admin, diagram_id, [DOMAIN])
    _provider_answers(monkeypatch, profile, stored)
    return await client.post(
        f"/api/v1/diagrams/public/{published['public_slug']}/sso/callback", json=callback.BODY
    )


def _signed_in_as(resp) -> str:
    return decode_access_token(resp.json()["access_token"])["sub"]


def test_every_provider_the_product_offers_has_a_profile():
    assert {p.provider for p in PROFILES} == set(sso_service.PROVIDER_LABELS)


@every_profile
class TestDefaultSsoCallback:
    async def test_first_sign_in(self, client, db, env, monkeypatch, profile):
        resp = await _sso_sign_in(client, monkeypatch, profile)

        _expect(resp, 200, profile, "first sign-in")
        user = await callback._user(db, EMAIL)
        assert _signed_in_as(resp) == str(user.id)
        assert (user.sso_subject_id, user.role) == (SUBJECT, "member")

    async def test_pre_created_account(self, client, db, env, monkeypatch, profile):
        user = await callback._sso_user(db, EMAIL, "admin", None)

        resp = await _sso_sign_in(client, monkeypatch, profile)

        _expect(resp, 200, profile, "pre-created account")
        assert _signed_in_as(resp) == str(user.id)
        assert await callback._linked_subject(db, EMAIL) == SUBJECT

    async def test_returning_sign_in(self, client, db, env, monkeypatch, profile):
        user = await callback._sso_user(db, EMAIL, "admin", SUBJECT)

        resp = await _sso_sign_in(client, monkeypatch, profile)

        _expect(resp, 200, profile, "returning sign-in")
        assert _signed_in_as(resp) == str(user.id)

    async def test_invited_address(self, client, db, env, monkeypatch, profile):
        db.add(SsoInvitation(email=EMAIL, role="admin"))
        await db.flush()

        resp = await _sso_sign_in(client, monkeypatch, profile)

        _expect(resp, 200, profile, "invited address")
        assert await stored_role(db, User, EMAIL) == "admin"


@every_profile
class TestDefaultPublishedPages:
    async def test_portal_visitor(self, client, db, portals_env, monkeypatch, profile):
        resp = await _open_portal(client, db, portals_env["admin"], monkeypatch, profile)

        _expect(resp, 200, profile, "portal visitor")
        assert "portal_access=" in resp.headers.get("set-cookie", "")

    async def test_diagram_visitor(self, client, db, publish_env, monkeypatch, profile):
        resp = await _open_diagram(client, publish_env["admin"], monkeypatch, profile)

        _expect(resp, 200, profile, "diagram visitor")
        assert "portal_access=" in resp.headers.get("set-cookie", "")


@every_proxy_profile
class TestDefaultVerifiedProxy:
    async def test_first_sign_in(self, client, db, token_claims, profile):
        await create_role(db, key="member")

        resp = await _proxy_sign_in(client, token_claims, profile)

        _expect(resp, 200, profile, "proxy first sign-in")
        assert await callback._linked_subject(db, EMAIL) == SUBJECT

    async def test_returning_sign_in(self, client, db, token_claims, profile):
        await create_role(db, key="member")
        user = await callback._sso_user(db, EMAIL, "member", SUBJECT)

        resp = await _proxy_sign_in(client, token_claims, profile)

        _expect(resp, 200, profile, "proxy returning sign-in")
        assert _signed_in_as(resp) == str(user.id)


@every_profile
class TestStrictSso:
    async def test_first_sign_in(
        self, client, db, env, monkeypatch, verified_email_required, profile
    ):
        await db.commit()

        resp = await _sso_sign_in(client, monkeypatch, profile, verified_email_required)

        status = _status_when_required(profile)
        _expect(resp, status, profile, "strict first sign-in")
        assert (await callback._user(db, EMAIL) is not None) is (status == 200)

    async def test_linked_identity(
        self, client, db, env, monkeypatch, verified_email_required, profile
    ):
        user = await callback._sso_user(db, EMAIL, "admin", SUBJECT)

        resp = await _sso_sign_in(client, monkeypatch, profile, verified_email_required)

        _expect(resp, 200, profile, "strict linked identity")
        assert _signed_in_as(resp) == str(user.id)

    async def test_portal_visitor(
        self, client, db, portals_env, monkeypatch, verified_email_required, profile
    ):
        """A visitor has no account, so no link can exempt them."""
        resp = await _open_portal(
            client, db, portals_env["admin"], monkeypatch, profile, verified_email_required
        )

        _expect(resp, _status_when_required(profile), profile, "strict portal visitor")

    async def test_diagram_visitor(
        self, client, db, publish_env, monkeypatch, verified_email_required, profile
    ):
        resp = await _open_diagram(
            client, publish_env["admin"], monkeypatch, profile, verified_email_required
        )

        _expect(resp, _status_when_required(profile), profile, "strict diagram visitor")


@every_proxy_profile
class TestStrictVerifiedProxy:
    async def test_first_sign_in(self, client, db, token_claims, verified_email_required, profile):
        await create_role(db, key="member")
        await db.commit()

        resp = await _proxy_sign_in(client, token_claims, profile)

        status = _status_when_required(profile)
        _expect(resp, status, profile, "strict proxy first sign-in")
        assert (await callback._user(db, EMAIL) is not None) is (status == 200)

    async def test_linked_identity(
        self, client, db, token_claims, verified_email_required, profile
    ):
        await create_role(db, key="member")
        user = await callback._sso_user(db, EMAIL, "member", SUBJECT)

        resp = await _proxy_sign_in(client, token_claims, profile)

        _expect(resp, 200, profile, "strict proxy linked identity")
        assert _signed_in_as(resp) == str(user.id)
