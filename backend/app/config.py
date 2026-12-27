from __future__ import annotations

import os
from pathlib import Path
from urllib.parse import quote

# Placeholder keys the lifespan check refuses outside development: the two
# code defaults and the value shipped in `.env.example` (an operator who copies
# the file without editing it must not end up with a well-known signing key —
# backend/tests/core/test_startup.py reads the example file to keep these in
# step).
_DEFAULT_SECRET_KEYS = (
    "change-me-in-production",
    "dev-secret-key-change-in-production",
    "changeme_generate_with_python_c_import_secrets_print_secrets_token_urlsafe_64",
)

# Placeholder From address used when the admin never configured one. The Graph
# backend treats it as "unset" and lets the sender mailbox supply the From.
DEFAULT_SMTP_FROM = "noreply@turboea.local"


def _read_version() -> str:
    """Read version from the project-root VERSION file."""
    here = Path(__file__).resolve().parent
    # Local dev: backend/app/config.py -> ../../VERSION
    # Docker:    /app/app/config.py    -> /app/VERSION
    for candidate in [here.parent.parent / "VERSION", here.parent / "VERSION"]:
        if candidate.is_file():
            return candidate.read_text().strip()
    return "0.0.0-dev"


APP_VERSION = _read_version()

# The vendor's extension catalogue — a hard constant, deliberately NOT an
# environment variable. The Store tab on Admin → Extensions is part of the
# product on every install; there is no opt-in/opt-out configuration
# (repointing it means forking, exactly like the trusted vendor keys in
# app/core/extension_signing.py). Air-gapped instances need nothing: an
# unreachable catalogue degrades to a friendly offline hint and the
# file-based install flow is always fully functional.
EXTENSION_STORE_URL = "https://store.turbo-ea.org"
#: The index of the community language library (services/language_catalogue.py).
DEFAULT_LANGUAGE_CATALOGUE_URL = (
    "https://raw.githubusercontent.com/vincentmakes/turbo-ea-translations/main/index.json"
)
#: The index of the community extension catalogue
#: (services/extensions/community_catalog.py), on the repository's ``dist`` branch.
DEFAULT_EXTENSION_COMMUNITY_URL = (
    "https://raw.githubusercontent.com/vincentmakes/turbo-ea-community-extensions/dist/index.json"
)
#: The community extension repository's web address, used for source and report
#: links only while EXTENSION_COMMUNITY_URL is the default.
COMMUNITY_REPO_URL = "https://github.com/vincentmakes/turbo-ea-community-extensions"


def _parse_role_map(raw: str) -> list[tuple[str, str]]:
    """Parse ``SOURCE:target,SOURCE:target`` into ordered (source, target) pairs.

    A **list of pairs, not a dict**: the configured order is the tie-break when a
    user carries several directory roles, so it has to survive parsing.

    The source side is lower-cased here so matching is case-insensitive (an Entra
    app-role value is operator-typed and will not always match the map's case);
    the target is a Turbo EA role key and is kept verbatim. Malformed entries are
    skipped rather than raising — a typo in one pair must not stop the app
    booting, and the sign-in path falls back to the default role anyway.
    """
    pairs: list[tuple[str, str]] = []
    for entry in raw.split(","):
        source, sep, target = entry.partition(":")
        if not sep:
            continue
        source, target = source.strip().lower(), target.strip()
        if source and target:
            pairs.append((source, target))
    return pairs


def env_days(name: str, default: int, *, minimum: int) -> int:
    """A whole number of days from the environment, never below ``minimum``."""
    return max(minimum, int(os.getenv(name, str(default))))


class Settings:
    PROJECT_NAME: str = "Turbo EA"
    API_V1_PREFIX: str = "/api/v1"

    POSTGRES_HOST: str = os.getenv("POSTGRES_HOST", "localhost")
    POSTGRES_PORT: str = os.getenv("POSTGRES_PORT", "5432")
    POSTGRES_DB: str = os.getenv("POSTGRES_DB", "turboea")
    POSTGRES_USER: str = os.getenv("POSTGRES_USER", "turboea")
    POSTGRES_PASSWORD: str = os.getenv("POSTGRES_PASSWORD", "turboea")

    # Connection-pool sizing for the single async engine (app/database.py).
    # The backend runs one uvicorn process, so its total connection budget is
    # ``DB_POOL_SIZE + DB_MAX_OVERFLOW`` — 30 by default. The bundled Postgres
    # allows 100, but a managed instance on a low-cost plan often caps the
    # database far below 30 (``ALTER DATABASE … CONNECTION LIMIT``), which
    # surfaces as ``too many connections for database "turboea"``. Lower these
    # to fit under such a cap; see docs/admin/operations.md.
    DB_POOL_SIZE: int = int(os.getenv("DB_POOL_SIZE", "20"))
    DB_MAX_OVERFLOW: int = int(os.getenv("DB_MAX_OVERFLOW", "10"))
    DB_POOL_TIMEOUT: int = int(os.getenv("DB_POOL_TIMEOUT", "30"))

    # Audit-log (mutation_batches) retention. The hourly purge loop
    # deletes batches whose ``created_at`` is older than this; events
    # under those batches keep their rows but lose the ``batch_id``
    # link (FK is ON DELETE SET NULL on the events table). Tune via
    # the ``MUTATION_BATCH_RETENTION_DAYS`` env var.
    MUTATION_BATCH_RETENTION_DAYS: int = int(os.getenv("MUTATION_BATCH_RETENTION_DAYS", "15"))

    # Whether the backend may trust the ``X-Real-IP`` header for the client
    # address it records in the security audit log (``core/request_context``).
    # Only safe when every request reaches the backend through the bundled edge
    # nginx, which overwrites ``X-Real-IP`` with ``$remote_addr`` on every
    # proxied location — otherwise a client could forge its own address. The
    # backend image sets it to true; a bare ``uvicorn`` in development does not.
    TRUST_PROXY_HEADERS: bool = os.getenv("TRUST_PROXY_HEADERS", "").lower() in (
        "1",
        "true",
        "yes",
    )

    RESET_DB: bool = os.getenv("RESET_DB", "").lower() in ("1", "true", "yes")
    SEED_DEMO: bool = os.getenv("SEED_DEMO", "").lower() in ("1", "true", "yes")
    SEED_BPM: bool = os.getenv("SEED_BPM", "").lower() in ("1", "true", "yes")
    SEED_PPM: bool = os.getenv("SEED_PPM", "").lower() in ("1", "true", "yes")
    SEED_SECURITY: bool = os.getenv("SEED_SECURITY", "").lower() in ("1", "true", "yes")

    SECRET_KEY: str = os.getenv("SECRET_KEY", "change-me-in-production")
    ACCESS_TOKEN_EXPIRE_MINUTES: int = int(os.getenv("ACCESS_TOKEN_EXPIRE_MINUTES", "1440"))

    # Lifetime of an SSO-gated web-portal visitor session (account-less). Kept
    # shorter than a user session: portal tokens are stateless, so the TTL is
    # the revocation granularity for a de-provisioned visitor (unpublishing the
    # portal is the instant kill switch). Default 8h.
    PORTAL_TOKEN_EXPIRE_MINUTES: int = int(os.getenv("PORTAL_TOKEN_EXPIRE_MINUTES", "480"))

    # An AI tool's MCP connection (``mcp_sessions``). It renews itself while it
    # is used at least once every MCP_SESSION_IDLE_DAYS, and ends for good
    # MCP_SESSION_MAX_DAYS after the sign-in that created it, whatever the use
    # (0 = no such end). The second is what makes a person removed at the
    # identity provider, but still active here, sign in again eventually.
    # At least a day of idleness (0 would end every connection at once); a
    # negative maximum reads as 0, no end.
    MCP_SESSION_IDLE_DAYS: int = env_days("MCP_SESSION_IDLE_DAYS", 30, minimum=1)
    MCP_SESSION_MAX_DAYS: int = env_days("MCP_SESSION_MAX_DAYS", 180, minimum=0)

    # How long after a sign-in a browser session may keep renewing itself
    # (``/auth/refresh``). Past it the person signs in again. At least a day.
    SESSION_MAX_AGE_DAYS: int = env_days("SESSION_MAX_AGE_DAYS", 30, minimum=1)

    # After a change of identity provider every federated account carries the
    # former provider's subject id, and a sign-in with another one is refused.
    # On, an account is linked again by its email address instead (and the
    # re-link is written to the Security & admin log). For the days of the
    # change only: while it is on, whoever the provider gives an address to
    # gets the account that holds it.
    SSO_ALLOW_RELINK: bool = os.getenv("TURBO_EA_SSO_ALLOW_RELINK", "").lower() in (
        "1",
        "true",
        "yes",
    )

    # On, a sign-in (SSO, proxy, published page) with ``email_verified: false``
    # is refused, unless its identity is already linked to an account. Off by
    # default: authentik says false for every user, Keycloak for those an
    # administrator created. Forces on the switch an administrator has in the
    # authentication settings. Read by ``sso_service.verified_email_forced``.
    SSO_REQUIRE_VERIFIED_EMAIL: bool = os.getenv(
        "TURBO_EA_SSO_REQUIRE_VERIFIED_EMAIL", ""
    ).lower() in ("1", "true", "yes")

    ENVIRONMENT: str = os.getenv("ENVIRONMENT", "development")

    ALLOWED_ORIGINS: list[str] = [
        o.strip() for o in os.getenv("ALLOWED_ORIGINS", "http://localhost:8920").split(",")
    ]

    # ------------------------------------------------------------------
    # Trusted reverse-proxy authentication (optional — #1006)
    #
    # Lets Turbo EA accept an identity an authenticating proxy has already
    # established (Azure App Service EasyAuth, oauth2-proxy, Authelia,
    # Cloudflare Access, AWS ALB, Traefik forwardAuth) instead of running its
    # own OIDC flow. No OIDC client and no app registration are required.
    #
    # OFF by default: when PROXY_AUTH_ENABLED is false the endpoint answers
    # 404, exactly like the ops API with OPS_PUBLIC_KEY unset. Identity
    # headers are only as trustworthy as the guarantee that nothing can reach
    # the backend except through the proxy, so this must be opted into.
    # ------------------------------------------------------------------
    PROXY_AUTH_ENABLED: bool = os.getenv("TURBO_EA_PROXY_AUTH_ENABLED", "").lower() in (
        "1",
        "true",
        "yes",
    )
    # "azure_easyauth" reads the App Service principal headers; "header" reads
    # the generic header names configured below.
    PROXY_AUTH_MODE: str = os.getenv("TURBO_EA_PROXY_AUTH_MODE", "azure_easyauth")

    # The primary control. The proxy injects this value in PROXY_AUTH_SECRET_HEADER
    # and the backend compares it with secrets.compare_digest before parsing any
    # claim. It is an operator-generated value, NOT an IdP credential — nothing
    # registers it. Required in "header" mode; see PROXY_AUTH_TRUST_PLATFORM_HEADERS
    # for why Azure cannot use it.
    PROXY_AUTH_SHARED_SECRET: str = os.getenv("TURBO_EA_PROXY_AUTH_SHARED_SECRET", "")
    PROXY_AUTH_SECRET_HEADER: str = os.getenv(
        "TURBO_EA_PROXY_AUTH_SECRET_HEADER", "X-Turbo-EA-Proxy-Secret"
    )
    # Azure App Service does not let you add a custom header, so azure_easyauth
    # mode cannot use the shared secret and must instead rely on App Service
    # sanitising inbound X-MS-CLIENT-PRINCIPAL* headers itself. That is an
    # explicit, acknowledged risk rather than a silent default.
    PROXY_AUTH_TRUST_PLATFORM_HEADERS: bool = os.getenv(
        "TURBO_EA_PROXY_AUTH_TRUST_PLATFORM_HEADERS", ""
    ).lower() in ("1", "true", "yes")

    # Generic "header" mode header names.
    PROXY_AUTH_EMAIL_HEADER: str = os.getenv(
        "TURBO_EA_PROXY_AUTH_EMAIL_HEADER", "X-Forwarded-Email"
    )
    PROXY_AUTH_NAME_HEADER: str = os.getenv("TURBO_EA_PROXY_AUTH_NAME_HEADER", "X-Forwarded-User")
    PROXY_AUTH_SUBJECT_HEADER: str = os.getenv(
        "TURBO_EA_PROXY_AUTH_SUBJECT_HEADER", "X-Forwarded-Subject"
    )

    # Id-token verification. FAIL-CLOSED: when enabled and the proxy forwards no
    # token, the request is refused rather than downgraded to the claims header
    # (a downgrade would let an attacker simply omit the token). Verification
    # cannot reuse the SSO settings — they are empty by definition here — so it
    # takes its own issuer / audience / JWKS.
    PROXY_AUTH_VERIFY_ID_TOKEN: bool = os.getenv(
        "TURBO_EA_PROXY_AUTH_VERIFY_ID_TOKEN", ""
    ).lower() in ("1", "true", "yes")
    PROXY_AUTH_ISSUER: str = os.getenv("TURBO_EA_PROXY_AUTH_ISSUER", "")
    PROXY_AUTH_AUDIENCE: str = os.getenv("TURBO_EA_PROXY_AUTH_AUDIENCE", "")
    PROXY_AUTH_JWKS_URI: str = os.getenv("TURBO_EA_PROXY_AUTH_JWKS_URI", "")

    # Mandatory unless PROXY_AUTH_ALLOW_ANY_DOMAIN is set: an Entra guest / B2B
    # identity would otherwise mint an account on your instance.
    PROXY_AUTH_ALLOWED_DOMAINS: list[str] = [
        d.strip().lower().lstrip("@")
        for d in os.getenv("TURBO_EA_PROXY_AUTH_ALLOWED_DOMAINS", "").split(",")
        if d.strip()
    ]
    PROXY_AUTH_ALLOW_ANY_DOMAIN: bool = os.getenv(
        "TURBO_EA_PROXY_AUTH_ALLOW_ANY_DOMAIN", ""
    ).lower() in ("1", "true", "yes")

    # A proxy-auth-only install has no other path to a first admin: only the
    # first-user branch of /auth/register mints one, and that route is closed
    # when proxy auth is on. This email is granted admin on first sign-in.
    PROXY_AUTH_BOOTSTRAP_ADMIN_EMAIL: str = os.getenv(
        "TURBO_EA_PROXY_AUTH_BOOTSTRAP_ADMIN_EMAIL", ""
    )

    # Directory-driven role assignment (#1006). Empty PROXY_AUTH_ROLE_MAP is the
    # off switch and the default: without it every proxy sign-in behaves exactly
    # as before, landing new users on the admin-configured default role.
    #
    # With it set, the directory becomes authoritative on EVERY sign-in, not just
    # at account creation — a promotion made by hand in the Users admin does not
    # survive the user's next sign-in. That is the point of it (removing someone's
    # directory role must actually take effect), but it is a bigger behaviour
    # change than the setting looks, hence the opt-in.
    #
    # PROXY_AUTH_BOOTSTRAP_ADMIN_EMAIL always wins over the map, so one mapping
    # mistake can never lock an operator out of their own instance.
    PROXY_AUTH_ROLE_CLAIM: str = os.getenv("TURBO_EA_PROXY_AUTH_ROLE_CLAIM", "roles")
    PROXY_AUTH_ROLE_MAP: list[tuple[str, str]] = _parse_role_map(
        os.getenv("TURBO_EA_PROXY_AUTH_ROLE_MAP", "")
    )
    # "header" mode equivalent of the claim above: a comma-separated header.
    # X-Forwarded-Groups is what oauth2-proxy emits.
    PROXY_AUTH_ROLE_HEADER: str = os.getenv("TURBO_EA_PROXY_AUTH_ROLE_HEADER", "X-Forwarded-Groups")

    # Where to send the browser on logout so the proxy session ends too
    # (/.auth/logout for EasyAuth, /oauth2/sign_out for oauth2-proxy). Without
    # it, signing out of Turbo EA leaves the upstream session live.
    PROXY_AUTH_LOGOUT_URL: str = os.getenv("TURBO_EA_PROXY_AUTH_LOGOUT_URL", "")

    # Email / SMTP (optional — if not configured, email notifications are skipped)
    SMTP_HOST: str = os.getenv("SMTP_HOST", "")
    SMTP_PORT: int = int(os.getenv("SMTP_PORT", "587"))
    SMTP_USER: str = os.getenv("SMTP_USER", "")
    SMTP_PASSWORD: str = os.getenv("SMTP_PASSWORD", "")
    SMTP_FROM: str = os.getenv("SMTP_FROM", DEFAULT_SMTP_FROM)
    SMTP_TLS: bool = os.getenv("SMTP_TLS", "true").lower() in ("1", "true", "yes")

    # Email transport method: smtp_basic (default) | smtp_oauth | graph_api.
    # OAuth fields are a *dedicated* email app registration (not the SSO one) —
    # used by the Microsoft Graph backend and SMTP XOAUTH2. Secrets may be
    # sourced from the environment / a secret store instead of the database.
    EMAIL_METHOD: str = os.getenv("EMAIL_METHOD", "smtp_basic")
    EMAIL_OAUTH_PROVIDER: str = os.getenv("EMAIL_OAUTH_PROVIDER", "microsoft")
    EMAIL_OAUTH_TENANT_ID: str = os.getenv("EMAIL_OAUTH_TENANT_ID", "")
    EMAIL_OAUTH_CLIENT_ID: str = os.getenv("EMAIL_OAUTH_CLIENT_ID", "")
    EMAIL_OAUTH_CLIENT_SECRET: str = os.getenv("EMAIL_OAUTH_CLIENT_SECRET", "")
    EMAIL_OAUTH_SCOPE: str = os.getenv("EMAIL_OAUTH_SCOPE", "")
    EMAIL_OAUTH_TOKEN_ENDPOINT: str = os.getenv("EMAIL_OAUTH_TOKEN_ENDPOINT", "")
    EMAIL_GRAPH_SENDER: str = os.getenv("EMAIL_GRAPH_SENDER", "")
    EMAIL_SERVICE_ACCOUNT_JSON: str = os.getenv("EMAIL_SERVICE_ACCOUNT_JSON", "")

    # Display name shown in the navbar, browser tab, and outgoing emails.
    # Seeded from the DB on startup and updated when the admin changes it.
    APP_TITLE: str = "Turbo EA"

    # Public base URL used in email links — seeded from the stored email
    # settings (app_base_url) at startup / on save; empty means the address
    # below (``services/public_url.py`` holds the order).
    _app_base_url: str = ""

    # The address people open the instance at, the same variable the edge
    # nginx and the MCP server read. Mail links fall back to it when App Base
    # URL is empty — never to the request's Host header.
    PUBLIC_URL: str = os.getenv("TURBO_EA_PUBLIC_URL", "")

    # Control-plane ops API (optional — the /api/v1/ops router only accepts
    # requests when this Ed25519 public key (base64 raw 32 bytes) is set.
    # Managed Turbo EA Cloud deployments inject it; self-hosted installs
    # leave it empty and the ops API answers 404.
    OPS_PUBLIC_KEY: str = os.getenv("OPS_PUBLIC_KEY", "")

    # Base URL of the vendor's extension catalogue (static hosting serving
    # catalog.json + the public .teax bundles). Powers the in-product Store
    # tab: the backend proxies the catalogue and downloads bundles from
    # here — read-only, no account, no token, and every download goes
    # through the same signature verification as a manual upload. A code
    # constant by design (see the module-level comment) — no env override.
    EXTENSION_STORE_URL: str = EXTENSION_STORE_URL

    # Operator-registered Ed25519 public keys (base64 raw 32 bytes, as
    # ``teax keygen`` prints them; comma- or whitespace-separated) that may
    # sign the operator's OWN extension bundles. Bundle-only and scoped to
    # ``local-*`` extension keys: they never verify a licence and never a
    # store extension (``extension_signing.local_public_keys``). Empty — the
    # default — means only vendor-signed bundles install. Operator-level on
    # purpose: a backend extension runs code inside this process.
    EXTENSION_LOCAL_PUBLIC_KEYS: str = os.getenv("EXTENSION_LOCAL_PUBLIC_KEYS", "")

    # Whether an administrator holding ``admin.trust_extension_publishers`` may
    # trust the publisher of a community catalogue entry on the Extensions
    # page. On by default. Off: publishers are trusted only through named
    # entries in EXTENSION_LOCAL_PUBLIC_KEYS, and keys already trusted in the
    # app are ignored (the extensions they signed do not load at the next
    # start) but kept, so switching it back on restores them.
    EXTENSION_IN_APP_PUBLISHER_TRUST: bool = os.getenv(
        "EXTENSION_IN_APP_PUBLISHER_TRUST", "true"
    ).lower() in ("1", "true", "yes")

    # Extension write-bridge guardrails (SDK 1.5). Mirrors the MCP_* write
    # guardrails: a kill switch that pauses all extension writes (reads keep
    # working), a per-batch write cap, and an in-process per-extension rate cap
    # on batches. Read once at start, so a change needs a restart.
    EXTENSION_WRITES_ENABLED: bool = os.getenv("EXTENSION_WRITES_ENABLED", "true").lower() in (
        "1",
        "true",
        "yes",
    )
    EXTENSION_MAX_WRITES_PER_BATCH: int = int(os.getenv("EXTENSION_MAX_WRITES_PER_BATCH", "500"))
    EXTENSION_MAX_BATCHES_PER_MINUTE: int = int(os.getenv("EXTENSION_MAX_BATCHES_PER_MINUTE", "60"))

    # AI / LLM (optional — disabled by default)
    AI_PROVIDER_URL: str = os.getenv("AI_PROVIDER_URL", "")
    AI_MODEL: str = os.getenv("AI_MODEL", "")
    AI_SEARCH_PROVIDER: str = os.getenv("AI_SEARCH_PROVIDER", "")
    AI_SEARCH_URL: str = os.getenv("AI_SEARCH_URL", "")
    AI_AUTO_CONFIGURE: bool = os.getenv("AI_AUTO_CONFIGURE", "").lower() in ("1", "true", "yes")

    # Custom languages: where the English UI strings are read from. Empty means
    # the image's /app/i18n/en, else the frontend sources in a checkout
    # (services/language_pack.py).
    I18N_EN_DIR: str = os.getenv("I18N_EN_DIR", "")
    # Custom languages: the community library's index.json. Read only when an
    # administrator opens or refreshes the list; empty switches the feature
    # off (air-gapped installs). Packs are downloaded from beside it.
    LANGUAGE_CATALOGUE_URL: str = os.getenv(
        "LANGUAGE_CATALOGUE_URL", DEFAULT_LANGUAGE_CATALOGUE_URL
    ).strip()

    # The community extension catalogue's index.json (community-written
    # extensions, not reviewed by the project). Read only when an administrator
    # opens or refreshes the catalogue, installs from it, or — once a day, and
    # only while a community or publisher extension is installed — to check for
    # revocations. Empty switches the feature off (air-gapped installs).
    # Bundles are downloaded from beside it.
    EXTENSION_COMMUNITY_URL: str = os.getenv(
        "EXTENSION_COMMUNITY_URL", DEFAULT_EXTENSION_COMMUNITY_URL
    ).strip()

    @property
    def database_url(self) -> str:
        # Percent-encode the credentials: managed-database consoles generate
        # passwords with URL-reserved characters (@ / : # ? %), and an unencoded
        # value splits the DSN at the wrong place.
        user = quote(self.POSTGRES_USER, safe="")
        password = quote(self.POSTGRES_PASSWORD, safe="")
        return (
            f"postgresql+asyncpg://{user}:{password}"
            f"@{self.POSTGRES_HOST}:{self.POSTGRES_PORT}/{self.POSTGRES_DB}"
        )


settings = Settings()
