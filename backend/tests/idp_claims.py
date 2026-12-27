"""What each identity provider's ID token says about a first-time user.

Every rule that can refuse a sign-in is tested over these profiles
(``tests/api/test_sign_in_provider_profiles.py``), because a claim set made up
for one test looks the way its author imagines a provider. Release 2.249.1
refused ``email_verified: false``; authentik sends that for every user, and
whole instances were locked out (#1568).

**These are DOCUMENTED DEFAULT SHAPES, NOT CAPTURED TOKENS.** Each one is
written from the provider's documentation, named in its ``source``, for the
provider's default configuration and the scopes the product asks for
(``openid email profile``) in the authorization-code flow. It holds the claims
the product reads plus a few characteristic ones, not every claim the provider
sends. When a captured token is available (addresses and ids blanked), it
should replace the profile. Where the documentation leaves a claim open, a
comment says so.

A rule that depends on another claim, or a provider whose default answer
matters to it, gets a profile here.
"""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass, field, replace
from types import MappingProxyType
from typing import Any, Mapping

DOMAIN = "example.com"

ClaimsBuilder = Callable[[str, str, str], dict[str, Any]]


@dataclass(frozen=True)
class IdpProfile:
    """One provider in its default configuration."""

    key: str  # the test id
    provider: str  # the product's provider key (``sso_service.PROVIDER_LABELS``)
    source: str  # where the shape comes from
    build: ClaimsBuilder
    # What the administrator has to fill in for this provider, besides the client.
    sso_config: Mapping[str, str] = field(default_factory=lambda: MappingProxyType({}))

    def claims(self, email: str, subject: str, name: str) -> dict[str, Any]:
        """A fresh ID-token payload. ``subject`` is the identity the product
        stores: ``oid`` for Microsoft, ``sub`` for everyone else."""
        return self.build(email, subject, name)

    @property
    def email_verified(self) -> bool | None:
        """The profile's own claim, ``None`` when the token carries none."""
        return self.claims(f"a@{DOMAIN}", "s", "A").get("email_verified")

    def stating(self, email_verified: bool) -> IdpProfile:
        """The same provider made to send this ``email_verified``."""

        def build(email: str, subject: str, name: str) -> dict[str, Any]:
            return {**self.build(email, subject, name), "email_verified": email_verified}

        key = f"{self.key}+email_verified={str(email_verified).lower()}"
        return replace(self, key=key, build=build)


def _local_part(email: str) -> str:
    return email.partition("@")[0]


def _authentik(email_verified: bool) -> ClaimsBuilder:
    def build(email: str, subject: str, name: str) -> dict[str, Any]:
        return {
            "iss": "https://authentik.example.com/application/o/turbo-ea/",
            "sub": subject,
            "email": email,
            "email_verified": email_verified,
            "name": name,
            "given_name": name,
            "preferred_username": _local_part(email),
            "nickname": _local_part(email),
            "groups": [],
        }

    return build


def _keycloak(email_verified: bool) -> ClaimsBuilder:
    def build(email: str, subject: str, name: str) -> dict[str, Any]:
        return {
            "iss": "https://keycloak.example.com/realms/main",
            "sub": subject,
            "typ": "ID",
            "email_verified": email_verified,
            "name": name,
            # The Keycloak username, which need not be an address.
            "preferred_username": _local_part(email),
            "email": email,
        }

    return build


def _entra_upn_only(email: str, subject: str, name: str) -> dict[str, Any]:
    return {
        "iss": "https://login.microsoftonline.com/tenant-1/v2.0",
        "tid": "tenant-1",
        "oid": subject,
        "sub": f"pairwise-{subject}",  # differs per application, never the oid
        "name": name,
        "preferred_username": email,
        "ver": "2.0",
    }


def _entra_with_email(email: str, subject: str, name: str) -> dict[str, Any]:
    return {
        **_entra_upn_only(email, subject, name),
        # The sign-in name need not be the mail address.
        "preferred_username": f"{_local_part(email)}@tenant-1.onmicrosoft.com",
        "email": email,
    }


def _google(email: str, subject: str, name: str) -> dict[str, Any]:
    # Google's example payload shows the string "true"; its claim table and the
    # OpenID Connect specification describe a boolean, which is used here.
    return {
        "iss": "https://accounts.google.com",
        "sub": subject,
        "email": email,
        "email_verified": True,
        "name": name,
    }


def _google_workspace(email: str, subject: str, name: str) -> dict[str, Any]:
    return {**_google(email, subject, name), "hd": email.rpartition("@")[2]}


def _okta(email: str, subject: str, name: str) -> dict[str, Any]:
    # Okta's pages do not list exactly which of these a code-flow token holds.
    # Without ``email`` or ``preferred_username`` nobody could sign in at all.
    return {
        "iss": "https://example.okta.com/oauth2/default",
        "sub": subject,
        "ver": 1,
        "name": name,
        "email": email,
        "preferred_username": email,
    }


def _okta_full(email: str, subject: str, name: str) -> dict[str, Any]:
    return {**_okta(email, subject, name), "email_verified": True}


_KEYCLOAK_CONFIG = MappingProxyType({"issuer_url": "https://keycloak.example.com/realms/main"})
_AUTHENTIK_CONFIG = MappingProxyType(
    {"issuer_url": "https://authentik.example.com/application/o/turbo-ea/"}
)
_OKTA_CONFIG = MappingProxyType({"domain": "example.okta.com"})

PROFILES: tuple[IdpProfile, ...] = (
    IdpProfile(
        # 2025.10 and later, default email scope mapping: false for every user.
        key="authentik-2025.10",
        provider="oidc",
        source='authentik "Release 2025.10", breaking changes: default OAuth scope mappings',
        build=_authentik(False),
        sso_config=_AUTHENTIK_CONFIG,
    ),
    IdpProfile(
        key="authentik-before-2025.10",
        provider="oidc",
        source='authentik "Release 2025.10" (the previous default it describes)',
        build=_authentik(True),
        sso_config=_AUTHENTIK_CONFIG,
    ),
    IdpProfile(
        # Also an account synced from LDAP without "Trust Email". The claim is the
        # account's "Email verified" switch, which an administrator can turn on.
        key="keycloak-admin-created",
        provider="oidc",
        source='Keycloak "OIDC token and SAML assertion mappings"',
        build=_keycloak(False),
        sso_config=_KEYCLOAK_CONFIG,
    ),
    IdpProfile(
        key="keycloak-confirmed-address",
        provider="oidc",
        source='Keycloak "OIDC token and SAML assertion mappings"',
        build=_keycloak(True),
        sso_config=_KEYCLOAK_CONFIG,
    ),
    IdpProfile(
        # The account has no mail address: only the sign-in name arrives.
        key="entra-sign-in-name-only",
        provider="microsoft",
        source='Microsoft "ID token claims reference" (v2.0); it lists no email_verified',
        build=_entra_upn_only,
    ),
    IdpProfile(
        # ``email`` comes with the email scope or the optional claim, and for guests.
        key="entra-with-email",
        provider="microsoft",
        source='Microsoft "ID token claims reference" (v2.0); it lists no email_verified',
        build=_entra_with_email,
    ),
    IdpProfile(
        # With the product's hosted-domain restriction, which reads ``hd``.
        key="google-workspace",
        provider="google",
        source='Google "OpenID Connect": an ID token\'s payload',
        build=_google_workspace,
        sso_config=MappingProxyType({"domain": DOMAIN}),
    ),
    IdpProfile(
        # An account outside any Workspace organisation: no ``hd``.
        key="google-personal",
        provider="google",
        source='Google "OpenID Connect": an ID token\'s payload',
        build=_google,
    ),
    IdpProfile(
        # Next to an access token, Okta leaves email_verified to /userinfo.
        key="okta-code-flow",
        provider="okta",
        source='Okta "How to return the email_verified claim"',
        build=_okta,
        sso_config=_OKTA_CONFIG,
    ),
    IdpProfile(
        key="okta-with-email-verified",
        provider="okta",
        source='Okta "OpenID Connect & OAuth 2.0 API": scope-dependent claims',
        build=_okta_full,
        sso_config=_OKTA_CONFIG,
    ),
)
