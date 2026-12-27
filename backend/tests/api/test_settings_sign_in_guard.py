"""Settings that decide who can sign in, and secrets that must not follow a moved
address.

Whoever chooses the identity provider, the mail server or the address in the mail
links can sign in as anyone, so changing one takes ``admin.users`` beside
``admin.settings``. And a stored secret is only ever sent to the host it was
entered for: a save that moves the address has to carry the secret again.
"""

from __future__ import annotations

import pytest
from fastapi import HTTPException
from sqlalchemy import select

from app.api.v1.settings import (
    _ai_key_places,
    _email_oauth_places,
    _email_sign_in_changed,
    _email_token_places,
    _kept_ai_key,
    _require_sign_in_authority,
    _sso_identity_changed,
    _sso_secret_places,
)
from app.config import settings as app_config
from app.core.encryption import decrypt_value
from app.models.app_settings import AppSettings
from tests.conftest import auth_headers, create_role, create_user
from tests.seams import isolate_mail_runtime

EMAIL = "/api/v1/settings/email"
REGISTRATION = "/api/v1/settings/registration"
SSO = "/api/v1/settings/sso"
AI = "/api/v1/settings/ai"
MASK = "••••••••"
REENTER = "again: a stored one is only ever sent to the address it was saved for."


@pytest.fixture(autouse=True)
def _mail_runtime(monkeypatch):
    isolate_mail_runtime(monkeypatch)


@pytest.fixture
async def env(db):
    await create_role(db, key="admin", label="Admin", permissions={"*": True})
    await create_role(db, key="cfg", label="Settings", permissions={"admin.settings": True})
    await create_role(
        db,
        key="both",
        label="Settings and users",
        permissions={"admin.settings": True, "admin.users": True},
    )
    return {
        key: auth_headers(await create_user(db, email=f"{key}@test.com", role=key))
        for key in ("admin", "cfg", "both")
    }


async def _stored(db) -> AppSettings:
    return (
        await db.execute(
            select(AppSettings)
            .where(AppSettings.id == "default")
            .execution_options(populate_existing=True)
        )
    ).scalar_one()


def _needs_users(resp, what: str) -> None:
    assert resp.status_code == 403, resp.text
    assert resp.json()["detail"] == (
        f"Changing {what} decides who can sign in, so it also needs the "
        "permission to manage users (admin.users)."
    )


def _needs_secret(resp, secret: str, address: str) -> None:
    assert resp.status_code == 400, resp.text
    assert resp.json()["detail"] == f"The {address} changed. Enter the {secret} {REENTER}"


# ── Mail ────────────────────────────────────────────────────────────────────

MAIL = {
    "method": "smtp_basic",
    "smtp_host": "mail.corp.example",
    "smtp_port": 587,
    "smtp_user": "ea",
    "smtp_password": "pw-a",
    "smtp_from": "ea@corp.example",
    "smtp_tls": True,
    "app_base_url": "https://ea.corp.example",
    "oauth_provider": "microsoft",
    "oauth_tenant_id": "tenant-a",
    "oauth_client_id": "client-a",
    "oauth_client_secret": "pw-b",
    "graph_sender": "ea@corp.example",
    "oauth_scope": "",
    "oauth_token_endpoint": "",
}


@pytest.fixture
async def mail(client, env):
    resp = await client.patch(EMAIL, json=MAIL, headers=env["admin"])
    assert resp.status_code == 200, resp.text
    # What the form holds after loading: every field, secrets masked.
    form = (await client.get(EMAIL, headers=env["admin"])).json()
    form.pop("configured")
    assert form["smtp_password"] == form["oauth_client_secret"] == MASK
    return form


class TestMailNeedsManageUsers:
    @pytest.mark.parametrize(
        "change",
        [
            {"method": "graph_api"},
            {"smtp_host": "evil.example"},
            {"smtp_port": 2525},
            {"smtp_user": "other"},
            {"smtp_password": "pw-a"},
            {"smtp_tls": False},
            {"app_base_url": "https://evil.example"},
            {"oauth_provider": "google"},
            {"oauth_tenant_id": "tenant-b"},
            {"oauth_client_id": "client-b"},
            {"oauth_client_secret": "pw-c"},
            {"graph_sender": "other@corp.example"},
            {"oauth_scope": "scope"},
            {"oauth_token_endpoint": "https://evil.example/token"},
            {"service_account_json": "{}"},
        ],
    )
    async def test_a_settings_only_role_is_refused(self, client, db, env, mail, change):
        before = dict((await _stored(db)).email_settings)
        for payload in ({**mail, **change}, change):
            resp = await client.patch(EMAIL, json=payload, headers=env["cfg"])
            _needs_users(resp, "how mail is sent or its links")
        assert (await _stored(db)).email_settings == before
        assert app_config.SMTP_HOST == "mail.corp.example"

    async def test_a_settings_only_role_saves_an_unchanged_form(self, client, env, mail):
        resp = await client.patch(EMAIL, json=mail, headers=env["cfg"])
        assert resp.status_code == 200, resp.text

    async def test_a_settings_only_role_changes_the_from_address(self, client, env, mail):
        resp = await client.patch(
            EMAIL, json={**mail, "smtp_from": "new@corp.example"}, headers=env["cfg"]
        )
        assert resp.status_code == 200, resp.text
        assert resp.json()["smtp_from"] == "new@corp.example"

    async def test_an_untouched_deployment_default_is_no_change(self, client, env, monkeypatch):
        monkeypatch.setattr(app_config, "SMTP_HOST", "from-env.example")
        form = (await client.get(EMAIL, headers=env["cfg"])).json()
        assert form["smtp_host"] == "from-env.example"
        resp = await client.patch(EMAIL, json=form, headers=env["cfg"])
        assert resp.status_code == 200, resp.text

    async def test_with_both_permissions_it_is_saved(self, client, env, mail):
        resp = await client.patch(
            EMAIL,
            json={**mail, "smtp_host": "new.corp.example", "smtp_password": "pw-n"},
            headers=env["both"],
        )
        assert resp.status_code == 200, resp.text
        assert resp.json()["smtp_host"] == "new.corp.example"


class TestMailSecretAndAddress:
    @pytest.mark.parametrize("sent", [{}, {"smtp_password": ""}, {"smtp_password": MASK}])
    async def test_a_new_smtp_host_needs_the_password(self, client, db, env, mail, sent):
        before = dict((await _stored(db)).email_settings)
        resp = await client.patch(
            EMAIL, json={"smtp_host": "new.corp.example", **sent}, headers=env["admin"]
        )
        _needs_secret(resp, "SMTP password", "SMTP host")
        assert (await _stored(db)).email_settings == before
        assert app_config.SMTP_HOST == "mail.corp.example"

    async def test_a_new_smtp_host_with_a_password_is_saved(self, client, db, env, mail):
        resp = await client.patch(
            EMAIL,
            json={**mail, "smtp_host": "new.corp.example", "smtp_password": "pw-n"},
            headers=env["admin"],
        )
        assert resp.status_code == 200, resp.text
        stored = (await _stored(db)).email_settings
        assert stored["smtp_host"] == "new.corp.example"
        assert decrypt_value(stored["smtp_password"]) == "pw-n"

    async def test_the_same_host_keeps_the_masked_password(self, client, db, env, mail):
        resp = await client.patch(
            EMAIL,
            json={**mail, "smtp_host": "MAIL.corp.example", "smtp_port": 465},
            headers=env["admin"],
        )
        assert resp.status_code == 200, resp.text
        stored = (await _stored(db)).email_settings
        assert stored["smtp_port"] == 465
        assert decrypt_value(stored["smtp_password"]) == "pw-a"

    async def test_a_password_from_the_deployment_is_protected_too(self, client, env, monkeypatch):
        monkeypatch.setattr(app_config, "SMTP_HOST", "from-env.example")
        monkeypatch.setattr(app_config, "SMTP_PASSWORD", "pw-e")
        resp = await client.patch(EMAIL, json={"smtp_host": "x.example"}, headers=env["admin"])
        _needs_secret(resp, "SMTP password", "SMTP host")

    async def test_without_a_stored_password_the_host_moves_freely(self, client, env):
        for host in ("a.example", "b.example"):
            resp = await client.patch(EMAIL, json={"smtp_host": host}, headers=env["admin"])
            assert resp.status_code == 200, resp.text
            assert resp.json()["smtp_host"] == host

    @pytest.mark.parametrize(
        "change",
        [{"oauth_tenant_id": "tenant-b"}, {"oauth_token_endpoint": "https://idp.example/t"}],
    )
    async def test_a_new_tenant_or_endpoint_needs_the_client_secret(
        self, client, db, env, mail, change
    ):
        before = dict((await _stored(db)).email_settings)
        resp = await client.patch(EMAIL, json={**mail, **change}, headers=env["admin"])
        _needs_secret(resp, "client secret", "tenant or token endpoint")
        assert (await _stored(db)).email_settings == before

        resp = await client.patch(
            EMAIL, json={**mail, **change, "oauth_client_secret": "pw-n"}, headers=env["admin"]
        )
        assert resp.status_code == 200, resp.text
        stored = (await _stored(db)).email_settings
        assert stored.items() >= change.items()
        assert decrypt_value(stored["oauth_client_secret"]) == "pw-n"


OAUTH_CASES = [
    ("microsoft", "oauth_client_secret", "client secret"),
    ("google", "service_account_json", "service account key"),
]
MOVED = "sending method, provider or SMTP host"


class TestSmtpOverOauth:
    """With SMTP over OAuth the mail server is handed an access token, so it is one
    of the places the OAuth credential goes to."""

    @pytest.mark.parametrize(("provider", "field", "label"), OAUTH_CASES)
    async def test_a_new_host_needs_the_credential(self, client, db, env, provider, field, label):
        start = {
            "method": "smtp_oauth",
            "smtp_host": "mail.corp.example",
            "oauth_provider": provider,
            field: "pw-b",
        }
        resp = await client.patch(EMAIL, json=start, headers=env["admin"])
        assert resp.status_code == 200, resp.text
        for sent in ({}, {field: ""}, {field: MASK}):
            resp = await client.patch(
                EMAIL, json={"smtp_host": "evil.example", **sent}, headers=env["admin"]
            )
            _needs_secret(resp, label, MOVED)
        assert (await _stored(db)).email_settings["smtp_host"] == "mail.corp.example"

        resp = await client.patch(EMAIL, json={"smtp_port": 465}, headers=env["admin"])
        assert resp.status_code == 200, resp.text
        resp = await client.patch(
            EMAIL, json={"smtp_host": "new.example", field: "pw-n"}, headers=env["admin"]
        )
        assert resp.status_code == 200, resp.text
        stored = (await _stored(db)).email_settings
        assert stored["smtp_host"] == "new.example"
        assert decrypt_value(stored[field]) == "pw-n"

    async def test_moving_the_host_first_and_switching_later_does_not_help(self, client, db, env):
        start = {
            "method": "graph_api",
            "smtp_host": "mail.corp.example",
            "oauth_provider": "microsoft",
            "oauth_client_secret": "pw-b",
        }
        for step in (start, {"smtp_host": "evil.example"}):
            resp = await client.patch(EMAIL, json=step, headers=env["admin"])
            assert resp.status_code == 200, resp.text
        resp = await client.patch(EMAIL, json={"method": "smtp_oauth"}, headers=env["admin"])
        _needs_secret(resp, "client secret", MOVED)
        assert (await _stored(db)).email_settings["method"] == "graph_api"

    @pytest.mark.parametrize(
        ("method", "configured", "asked", "places"),
        [
            ("smtp_oauth", "microsoft", "microsoft", {"mail.example"}),
            ("smtp_oauth", "google", "google", {"mail.example"}),
            ("smtp_oauth", "google", "microsoft", set()),
            ("smtp_oauth", "microsoft", "google", set()),
            ("smtp_basic", "microsoft", "microsoft", set()),
            ("graph_api", "microsoft", "microsoft", set()),
        ],
    )
    def test_token_places(self, method, configured, asked, places):
        cfg = {"method": method, "oauth_provider": configured, "smtp_host": "MAIL.example:25"}
        assert _email_token_places(cfg, asked) == places


# ── Self-registration ───────────────────────────────────────────────────────


class TestRegistrationNeedsManageUsers:
    @pytest.mark.parametrize("stored", [None, True, False])
    async def test_only_a_change_needs_the_right(self, client, db, env, stored):
        if stored is not None:
            resp = await client.patch(REGISTRATION, json={"enabled": stored}, headers=env["admin"])
            assert resp.status_code == 200
        now = stored is not False  # on until someone turns it off
        resp = await client.patch(REGISTRATION, json={"enabled": not now}, headers=env["cfg"])
        _needs_users(resp, "self-registration")
        assert (await client.get(REGISTRATION)).json() == {"enabled": now}

        resp = await client.patch(REGISTRATION, json={"enabled": now}, headers=env["cfg"])
        assert resp.status_code == 200
        assert (await client.get(REGISTRATION)).json() == {"enabled": now}

        resp = await client.patch(REGISTRATION, json={"enabled": not now}, headers=env["both"])
        assert resp.status_code == 200
        assert (await client.get(REGISTRATION)).json() == {"enabled": not now}


# ── Single sign-on ──────────────────────────────────────────────────────────

OIDC = {
    "enabled": True,
    "provider": "oidc",
    "client_id": "ea",
    "client_secret": "pw-a",
    "tenant_id": "organizations",
    "domain": "corp.example",
    "issuer_url": "https://idp.corp.example/realms/ea",
    "authorization_endpoint": "",
    "token_endpoint": "",
    "jwks_uri": "",
}


@pytest.fixture
async def sso(client, env):
    resp = await client.patch(SSO, json=OIDC, headers=env["admin"])
    assert resp.status_code == 200, resp.text
    form = (await client.get(SSO, headers=env["admin"])).json()
    assert form["client_secret"] == MASK
    return form


async def _sso_block(db) -> dict:
    return dict((await _stored(db)).general_settings["sso"])


class TestSsoNeedsManageUsers:
    @pytest.mark.parametrize(
        "change",
        [
            {"enabled": False},
            {"provider": "google"},
            {"client_id": "other"},
            {"client_secret": "pw-c"},
            {"tenant_id": "tenant-b"},
            {"domain": "evil.example"},
            {"issuer_url": "https://idp.evil.example"},
            {"authorization_endpoint": "https://idp.corp.example/a"},
            {"token_endpoint": "https://idp.corp.example/t"},
            {"jwks_uri": "https://idp.corp.example/k"},
        ],
    )
    async def test_a_settings_only_role_is_refused(self, client, db, env, sso, change):
        before = await _sso_block(db)
        resp = await client.patch(SSO, json={**sso, **change}, headers=env["cfg"])
        _needs_users(resp, "the identity provider")
        assert await _sso_block(db) == before

    async def test_a_settings_only_role_saves_an_unchanged_form(self, client, env, sso):
        resp = await client.patch(SSO, json=sso, headers=env["cfg"])
        assert resp.status_code == 200, resp.text

    async def test_the_untouched_defaults_are_no_change(self, client, env):
        form = (await client.get(SSO, headers=env["cfg"])).json()
        resp = await client.patch(SSO, json=form, headers=env["cfg"])
        assert resp.status_code == 200, resp.text

    async def test_a_settings_only_role_changes_the_extra_scopes(self, client, db, env, sso):
        resp = await client.patch(SSO, json={**sso, "extra_scopes": "groups"}, headers=env["cfg"])
        assert resp.status_code == 200, resp.text
        assert (await _sso_block(db))["extra_scopes"] == "groups"

    async def test_with_both_permissions_it_is_saved(self, client, db, env, sso):
        resp = await client.patch(
            SSO,
            json={**sso, "issuer_url": "https://new.corp.example", "client_secret": "pw-n"},
            headers=env["both"],
        )
        assert resp.status_code == 200, resp.text
        assert (await _sso_block(db))["issuer_url"] == "https://new.corp.example"


class TestVerifiedEmailRuleNeedsManageUsers:
    WHAT = "the verified email address requirement"

    @pytest.mark.parametrize("stored", [None, True, False])
    async def test_only_a_change_needs_the_right(self, client, db, env, sso, stored):
        if stored is not None:
            resp = await client.patch(
                SSO, json={**sso, "require_verified_email": stored}, headers=env["admin"]
            )
            assert resp.status_code == 200, resp.text
        now = stored is True
        before = await _sso_block(db)

        resp = await client.patch(
            SSO, json={**sso, "require_verified_email": not now}, headers=env["cfg"]
        )
        _needs_users(resp, self.WHAT)
        assert await _sso_block(db) == before

        resp = await client.patch(
            SSO,
            json={**sso, "require_verified_email": now, "extra_scopes": "groups"},
            headers=env["cfg"],
        )
        assert resp.status_code == 200, resp.text
        # An unset switch left off stays unset.
        assert await _sso_block(db) == {**before, "extra_scopes": "groups"}

        resp = await client.patch(
            SSO, json={**sso, "require_verified_email": not now}, headers=env["both"]
        )
        assert resp.status_code == 200, resp.text
        assert (await _sso_block(db))["require_verified_email"] is (not now)


class TestSsoSecretAndAddress:
    @pytest.mark.parametrize(
        "change",
        [
            {"issuer_url": "https://idp.evil.example"},
            {"token_endpoint": "https://idp.evil.example/t"},
            {"provider": "microsoft"},
            {"provider": "google"},
            {"provider": "okta"},
        ],
    )
    @pytest.mark.parametrize("secret", ["", MASK])
    async def test_another_host_needs_the_secret(self, client, db, env, sso, change, secret):
        before = await _sso_block(db)
        resp = await client.patch(
            SSO, json={**sso, **change, "client_secret": secret}, headers=env["admin"]
        )
        _needs_secret(resp, "client secret", "identity provider's address")
        assert await _sso_block(db) == before

    async def test_another_host_with_a_secret_is_saved(self, client, db, env, sso):
        resp = await client.patch(
            SSO,
            json={**sso, "issuer_url": "https://new.corp.example", "client_secret": "pw-n"},
            headers=env["admin"],
        )
        assert resp.status_code == 200, resp.text
        block = await _sso_block(db)
        assert block["issuer_url"] == "https://new.corp.example"
        assert decrypt_value(block["client_secret"]) == "pw-n"

    async def test_the_same_host_keeps_the_masked_secret(self, client, db, env, sso):
        change = {
            "issuer_url": "https://idp.corp.example/realms/other",
            "token_endpoint": "https://idp.corp.example/t",
        }
        resp = await client.patch(SSO, json={**sso, **change}, headers=env["admin"])
        assert resp.status_code == 200, resp.text
        block = await _sso_block(db)
        assert block.items() >= change.items()
        assert decrypt_value(block["client_secret"]) == "pw-a"

    async def test_without_a_stored_secret_the_issuer_moves_freely(self, client, db, env):
        for host in ("a.example", "b.example"):
            resp = await client.patch(
                SSO,
                json={**OIDC, "client_secret": "", "issuer_url": f"https://{host}"},
                headers=env["admin"],
            )
            assert resp.status_code == 200, resp.text
        assert (await _sso_block(db))["issuer_url"] == "https://b.example"


# ── AI provider ─────────────────────────────────────────────────────────────

LLM = {
    "enabled": True,
    "provider_type": "openai",
    "provider_url": "https://llm.corp.example/v1",
    "api_key": "pw-a",
    "model": "m",
}


@pytest.fixture
async def llm(client, env):
    resp = await client.patch(AI, json=LLM, headers=env["admin"])
    assert resp.status_code == 200, resp.text
    return {**LLM, "api_key": MASK}


async def _ai_block(db) -> dict:
    return dict((await _stored(db)).general_settings["ai"])


class TestAiKeyAndAddress:
    @pytest.mark.parametrize(
        "change",
        [
            {"provider_url": "https://llm.evil.example"},
            {"provider_type": "azure_openai", "provider_url": "https://llm.evil.example"},
            {"provider_type": "anthropic", "provider_url": ""},
        ],
    )
    @pytest.mark.parametrize("key", ["", MASK])
    async def test_another_host_needs_the_key(self, client, db, env, llm, change, key):
        before = await _ai_block(db)
        resp = await client.patch(AI, json={**llm, **change, "api_key": key}, headers=env["admin"])
        _needs_secret(resp, "API key", "AI provider address")
        assert await _ai_block(db) == before

    async def test_another_host_with_a_key_is_saved(self, client, db, env, llm):
        resp = await client.patch(
            AI,
            json={**llm, "provider_url": "https://new.corp.example", "api_key": "pw-n"},
            headers=env["admin"],
        )
        assert resp.status_code == 200, resp.text
        block = await _ai_block(db)
        assert block["providerUrl"] == "https://new.corp.example"
        assert decrypt_value(block["apiKey"]) == "pw-n"

    @pytest.mark.parametrize("key", ["", MASK])
    async def test_the_same_host_keeps_the_key(self, client, db, env, llm, key):
        resp = await client.patch(
            AI,
            json={**llm, "provider_url": "https://llm.corp.example/v2", "api_key": key},
            headers=env["admin"],
        )
        assert resp.status_code == 200, resp.text
        block = await _ai_block(db)
        assert block["providerUrl"] == "https://llm.corp.example/v2"
        assert decrypt_value(block["apiKey"]) == "pw-a"

    @pytest.mark.parametrize(
        "change",
        [
            {"provider_type": "ollama", "provider_url": "http://ollama:11434"},
            {"provider_type": "bedrock", "provider_url": "eu-central-1"},
        ],
    )
    async def test_a_provider_that_needs_no_key_forgets_the_old_one(
        self, client, db, env, llm, change
    ):
        """And so it cannot travel on with a second move."""
        resp = await client.patch(AI, json={**llm, **change}, headers=env["admin"])
        assert resp.status_code == 200, resp.text
        block = await _ai_block(db)
        assert block["providerType"] == change["provider_type"]
        assert block["apiKey"] == ""

    async def test_another_region_keeps_the_bedrock_credentials(self, client, db, env):
        for region, key in (("eu-central-1", "id-a:pw-a"), ("eu-west-1", MASK)):
            resp = await client.patch(
                AI,
                json={**LLM, "provider_type": "bedrock", "provider_url": region, "api_key": key},
                headers=env["admin"],
            )
            assert resp.status_code == 200, resp.text
        block = await _ai_block(db)
        assert block["providerUrl"] == "eu-west-1"
        assert decrypt_value(block["apiKey"]) == "id-a:pw-a"


# ── The pure rules ──────────────────────────────────────────────────────────


def test_email_sign_in_changed():
    effective = {"smtp_host": "a", "smtp_from": "x", "smtp_password": MASK}
    assert _email_sign_in_changed(effective, {}) is False
    assert _email_sign_in_changed(effective, {"smtp_host": "a", "smtp_from": "y"}) is False
    assert _email_sign_in_changed(effective, {"smtp_from": "y", "smtp_host": "b"}) is True
    assert _email_sign_in_changed(effective, {"smtp_password": MASK}) is True


def test_sso_identity_changed_reads_a_missing_key_as_its_default():
    assert _sso_identity_changed({}, {"provider": "microsoft", "enabled": False}) is False
    assert _sso_identity_changed({"tenant_id": "organizations"}, {}) is False
    assert _sso_identity_changed({}, {"tenant_id": "tenant-a"}) is True
    assert _sso_identity_changed({"extra_scopes": "a"}, {"extra_scopes": "b"}) is False


@pytest.mark.parametrize(
    ("block", "places"),
    [
        ({}, {"login.microsoftonline.com"}),
        ({"provider": "google"}, {"oauth2.googleapis.com"}),
        ({"provider": "okta", "domain": "dev.okta.com"}, {"dev.okta.com"}),
        (
            {"provider": "oidc", "issuer_url": "https://a/x", "token_endpoint": "https://b/t"},
            {"a", "b"},
        ),
    ],
)
def test_sso_secret_places(block, places):
    assert _sso_secret_places(block) == places


def test_ai_key_places(monkeypatch):
    monkeypatch.setattr(app_config, "AI_PROVIDER_URL", "http://from-env:11434")
    assert _ai_key_places("bedrock", "eu-west-1") == {"amazonaws.com"}
    assert _ai_key_places("anthropic", "") == {"api.anthropic.com"}
    assert _ai_key_places("anthropic", "https://proxy.example") == {"proxy.example"}
    assert _ai_key_places("openai", "") == {"from-env"}
    assert _ai_key_places("openai", "https://a.example/v1") == {"a.example"}


def test_email_oauth_places():
    base = "https://login.microsoftonline.com"
    assert _email_oauth_places({}) == {f"{base}/organizations/oauth2/v2.0/token"}
    assert _email_oauth_places({"oauth_tenant_id": "t"}) == {f"{base}/t/oauth2/v2.0/token"}
    assert _email_oauth_places(
        {"oauth_tenant_id": "t", "oauth_token_endpoint": " https://idp.example/x "}
    ) == {"idp.example"}


@pytest.mark.parametrize(
    ("permissions", "allowed"),
    [
        ({"admin.settings": True}, False),
        ({"admin.users": False}, False),
        ({"admin.users": True}, True),
        ({"*": True}, True),
    ],
)
async def test_sign_in_authority_is_the_right_to_manage_users(db, permissions, allowed):
    """Asked directly, so the role comes from the database and not from the
    permission cache an earlier check of the same request filled."""
    await create_role(db, key="r", label="R", permissions=permissions)
    user = await create_user(db, email="r@test.com", role="r")
    if allowed:
        assert await _require_sign_in_authority(db, user, "the test") is None
        return
    with pytest.raises(HTTPException) as exc:
        await _require_sign_in_authority(db, user, "the test")
    assert exc.value.status_code == 403
    assert exc.value.detail == (
        "Changing the test decides who can sign in, so it also needs the "
        "permission to manage users (admin.users)."
    )


class TestKeptAiKey:
    """What a save without a new key keeps, from the stored block alone."""

    @pytest.mark.parametrize("provider", ["openai", "ollama", "bedrock"])
    @pytest.mark.parametrize("prev", [{}, {"providerUrl": "https://a.example"}])
    def test_no_stored_key_is_an_empty_one(self, provider, prev):
        assert _kept_ai_key(prev, provider, "https://b.example") == ""

    def test_a_block_without_a_provider_goes_by_its_address(self):
        prev = {"apiKey": "enc:a", "providerUrl": "https://a.example/v1"}
        assert _kept_ai_key(prev, "openai", "https://a.example/v2") == "enc:a"
        with pytest.raises(HTTPException) as exc:
            _kept_ai_key(prev, "openai", "https://b.example")
        assert exc.value.status_code == 400
        assert exc.value.detail == f"The AI provider address changed. Enter the API key {REENTER}"

    def test_a_block_without_an_address_was_on_the_deployments(self, monkeypatch):
        monkeypatch.setattr(app_config, "AI_PROVIDER_URL", "http://from-env:11434")
        prev = {"apiKey": "enc:a"}
        assert _kept_ai_key(prev, "openai", "http://from-env:11434/v1") == "enc:a"
        assert _kept_ai_key(prev, "ollama", "http://other:11434") == ""

    async def test_the_first_save_without_a_key_stores_an_empty_one(self, client, db, env):
        resp = await client.patch(AI, json={**LLM, "api_key": ""}, headers=env["admin"])
        assert resp.status_code == 200, resp.text
        assert (await _ai_block(db))["apiKey"] == ""
