# Operations & Upgrades

This page is the operator's guide to running Turbo EA in production: how upgrades and database migrations work, how to back up and roll back, which environments to run, and the pitfalls that catch teams at scale.

## Production images and version pinning

The published images at `ghcr.io/vincentmakes/turbo-ea/*` are the recommended way to run production — the stock `docker-compose.yml` pulls them by default, and building from source is a development workflow. Beyond convenience, the published images carry supply-chain guarantees a local build does not: every publish is multi-arch (amd64 + arm64), signed with cosign (keyless OIDC, verifiable against the GitHub Actions workflow identity), and attested with SLSA provenance and an SBOM. Images are gated on critical CVEs at publish time, re-scanned daily once live, and rebuilt weekly against fresh Alpine repositories so base-image patches flow in automatically. If your organization enforces image-signature verification at admission, the cosign signatures slot straight into that — see [Supply chain](supply-chain.md) for verification commands.

The most important habit: **pin your version**. The `:latest` tag is retagged on releases and on the weekly rebuild — not on every commit — so it can move underneath you on a schedule you don't control. Set an explicit tag in your `.env`:

```bash
TURBO_EA_TAG=2.23.1
```

See [Pinning a version](../getting-started/setup.md#pinning-a-version) for the basics and [Releases](../reference/releases.md) for the full tag tree and pre-release channel policy.

## Managed PostgreSQL

In corporate environments with access to a managed PostgreSQL service — Azure Database for PostgreSQL, Amazon RDS / Aurora, Google Cloud SQL, or similar — running Turbo EA against it is the recommended setup. The bundled `db` container is a zero-dependency default, not a requirement: point the backend at your instance with the `POSTGRES_*` variables and skip the bundled service (see [Use an existing PostgreSQL](../getting-started/setup.md)).

On Kubernetes, the [Helm chart](kubernetes.md) takes the same managed database as its only supported database — it never runs PostgreSQL in the cluster.

What the managed service takes off your plate:

- **Backups and point-in-time recovery** — automated, retention-managed, and restorable to any moment, which is exactly what the rollback strategy below needs.
- **High availability and failover** — zonal or regional redundancy without running your own replication.
- **Engine patching, encryption at rest, network isolation** — handled to your organization's compliance baseline (private endpoints, IAM integration).

Three things that do **not** change: the backend still runs its own Alembic migrations on startup (the upgrade model on this page is identical), the `backend_data` volume still needs its own backup (file attachments and extensions don't live in PostgreSQL), and `SECRET_KEY` custody is still yours. The bundled image ships PostgreSQL 18 — any recent major version your provider offers works.

### Check the connection limit

The one setting worth confirming before you switch is the connection limit. The backend runs a single process and opens **up to `DB_POOL_SIZE + DB_MAX_OVERFLOW` connections — 30 by default**. The bundled `db` container allows 100, so this never surfaces on the default stack; entry-level managed plans frequently cap the database lower, and Postgres then answers `too many connections for database "turboea"`.

```sql
SELECT datname, datconnlimit FROM pg_database WHERE datname = 'turboea';
SELECT rolname, rolconnlimit FROM pg_roles    WHERE rolname = 'turboea';
SHOW max_connections;
```

`-1` means "no specific limit". If the effective cap is below 30, either raise it or shrink the pool in `.env` and leave a few connections spare for backups and administrative sessions:

```dotenv
DB_POOL_SIZE=8
DB_MAX_OVERFLOW=2
DB_POOL_TIMEOUT=30
```

To see what is actually connected at any moment:

```sql
SELECT state, count(*) FROM pg_stat_activity WHERE datname = 'turboea' GROUP BY state;
```

## How upgrades work: Alembic migrations

Database schema compatibility is handled automatically via [Alembic](https://alembic.sqlalchemy.org/). On startup, the backend runs `alembic upgrade head`, so every pending migration between your current schema and the new version is applied — in order — before the app serves traffic.

Migrations are sequentially numbered and cumulative, which means version jumps are safe: if you upgrade from, say, 2.10 to 2.23, every intermediate migration runs in sequence. You do not need to step through each minor release.

A few behaviors worth knowing:

| Situation | What happens on startup |
|---|---|
| Fresh database | Tables are created directly and the database is stamped at head — no migration replay. |
| Existing database | Pending migrations run automatically before the API comes up. |
| `RESET_DB=true` | All tables are dropped, recreated, and re-seeded. Never set this in production. |

Within a major version line, migrations stay additive and backwards-compatible-on-upgrade — see the [Compatibility policy](../reference/compatibility.md) for the full contract.

!!! warning "Never run an older backend against a newer schema"
    Alembic only migrates forward on startup. Old code against a newer schema is undefined behavior — this is the key rollback constraint (see below).

## The upgrade procedure

1. **Read the changelog.** Review the `CHANGELOG.md` entries between your current version and the target. Breaking changes bump the major version.
2. **Back up** the database and data volume (see below).
3. **Bump the tag and pull:**

    ```bash
    TURBO_EA_TAG=2.24.0 docker compose pull
    docker compose up -d
    ```

4. **Watch the startup logs** and confirm migrations complete cleanly before the API starts serving:

    ```bash
    docker compose logs -f backend
    ```

!!! note "Maintenance windows"
    Migrations are usually fast, but on large inventories some data migrations can take a few minutes, during which the backend isn't serving. Schedule upgrades in a maintenance window.

### Knowing when an upgrade is available

Rather than watching the repository, let the instance tell you: Turbo EA checks daily for a newer release and notifies administrators in the notification bell, with the version number and the release notes. It never downloads or installs anything — step 1 above still begins with reading the changelog. The check is on by default and can be switched off under [Admin → Settings → General](settings.md#update-notifications), which also stops the outbound request on air-gapped installs. Once the upgrade lands, every user is told in the notification bell that the app was updated and can read the changelog for the versions it crossed. Each notification keeps showing the release it announced — the notes come from the changelog bundled in the image — so an old notice is never answered with the newest release's notes.

## Backups

Take a backup **before every upgrade**, and automate a nightly one regardless:

```bash
docker compose exec db pg_dump -U turboea turboea > backup-$(date +%F).sql
```

Adjust the user and database name if you changed `POSTGRES_USER` / `POSTGRES_DB`. Snapshotting the `postgres_data` volume is an equivalent alternative. On a [managed PostgreSQL service](#managed-postgresql), prefer the provider's automated backups and point-in-time recovery over hand-rolled dumps — keeping an occasional `pg_dump` as a portable, provider-independent copy is still worthwhile.

Also back up the **`backend_data`** volume — it holds file attachments, installed extensions, and workspace-transfer bundles that don't live in PostgreSQL.

Two more points on recovery posture:

- **Test your restores periodically.** A backup that has never been restored is a hope, not a plan.
- **Archived cards are soft-deleted** with a 30-day window before permanent purge — that's your safety net for data mistakes, distinct from infrastructure recovery.

## Rollback and recovery

Schema migrations are effectively **forward-only in production**: while Alembic technically supports downgrades, data-bearing migrations can't always be reversed losslessly, and the app never runs downgrades automatically. The reliable rollback strategy is:

1. Stop the stack.
2. Restore the database backup taken before the upgrade (on managed PostgreSQL: point-in-time restore to just before the upgrade).
3. Set `TURBO_EA_TAG` back to the previous version.
4. `docker compose up -d` — the restored database matches the old code's schema, so everything is consistent.

!!! warning "Never roll back the image alone"
    Rolling back the image while keeping the migrated database is the one combination the automatic migration system cannot protect you from. Database backup and image tag move together.

## Recovering administrator access { #recovering-administrator-access }

Turbo EA refuses the two changes that most often lock an administrator out: you cannot change your own role away from Administrator, and you cannot deactivate your own account (see [Users & Roles](users.md)). What remains is the ordinary case — a forgotten password, or an instance whose only administrator has left the company. Work down this list; only the last step touches the database.

1. **Ask another administrator.** **Admin → Users → edit icon → Password** sets a new password on any local account. This is the normal path and needs no server access.
2. **Use the self-service reset.** The **Forgot password** link on the sign-in page emails a reset link. It works only for local accounts, and only when [SMTP is configured](settings.md) — an instance with no mail server has no self-service reset. SSO accounts have no password to reset; fix those at the identity provider.
3. **Reset it in the database.** Only when nobody can sign in as an administrator at all.

### Resetting a password directly in the database

Generate the hash with the application's own hashing function, so the stored value is exactly what the sign-in check expects. Do not hand-roll one with `htpasswd` or `openssl`:

```bash
docker compose exec -it backend python -c \
  "from app.core.security import hash_password; print(hash_password(input('New password: ')))"
```

Typing the password at the prompt keeps it out of your shell history. Copy the `$2b$…` line it prints, then:

```bash
docker compose exec -T db psql -v ON_ERROR_STOP=1 -U turboea -d turboea -c \
  "UPDATE users
      SET password_hash = '<paste the hash here>',
          auth_provider = 'local',
          is_active = true,
          password_setup_token = NULL,
          sessions_valid_after = now()
    WHERE lower(email) = lower('admin@example.com');"
```

Every clause earns its place, because sign-in checks all of them:

| Clause | Why it is there |
|---|---|
| `password_hash` | The new credential. Keep it single-quoted — bcrypt hashes contain `$`, which the shell would otherwise expand. |
| `auth_provider = 'local'` | A password never authenticates an account marked as SSO. |
| `is_active = true` | An inactive account is refused *after* the password check, which looks exactly like a wrong password. |
| `password_setup_token = NULL` | Retires any outstanding invitation link, so it cannot later overwrite the password you just set. |
| `sessions_valid_after = now()` | Signs the account out everywhere: a session that started before this moment is refused. |

If the account was also demoted, restore the role in the same statement by adding `role = 'admin'`.

Expect `UPDATE 1`. `UPDATE 0` means no row matched — email addresses are stored as they were entered, and the `lower()` on both sides is what makes the comparison case-insensitive. To find the right row first:

```bash
docker compose exec -T db psql -U turboea -d turboea -c \
  "SELECT email, role, is_active, auth_provider FROM users ORDER BY email;"
```

Two more things worth knowing:

- **Adjust the connection.** Use your own `POSTGRES_USER` / `POSTGRES_DB` if you changed them. On a managed PostgreSQL service there is no `db` container — connect with `psql` directly instead.
- **AI tools stay connected.** The statement above ends the account's browser sessions, not its AI tools' connections, which renew themselves. If the account may have been misused, revoke those under [Active connections](mcp.md#active-connections). A password changed in the application ends both on its own (see [How long a session lasts](#how-long-a-session-lasts)).

!!! note "The sanctioned exception to «don't edit the database»"
    Editing the database directly is otherwise a pitfall, and for good reason. This procedure is safe because it updates a few columns on a single `users` row: it changes no schema, so it cannot collide with a future migration, and it is the one state the UI and the API cannot repair by definition — you need access in order to restore access.

## How long a session lasts

A session token is valid for 24 hours (`ACCESS_TOKEN_EXPIRE_MINUTES`). The web app renews it while it is in use, for at most **30 days** after the sign-in (`SESSION_MAX_AGE_DAYS`, at least 1); then the person signs in again. An AI tool's connection has [limits of its own](mcp.md#connection-lifetime).

A session ends before that when:

- the account's **password** is changed or reset, by its owner or by an administrator;
- the account's **sign-in method** is changed between Local and SSO;
- the account is **deactivated**, or its time-limited access ends.

The person is then signed out in every browser, and the first three also disconnect their AI tools. The browser in which someone changes their own password stays signed in.

## Logging and the audit stream

Every Turbo EA container logs to standard output and writes no log files of its own, so `docker compose logs <service>` — or `kubectl logs`, or your platform's log viewer — is where to look. Three streams matter:

| Stream | Container | What it carries |
|--------|-----------|-----------------|
| **Application log** | `backend` | Startup, migrations, background jobs, warnings and errors. Outside development (`ENVIRONMENT` set to anything but `development`) each line is a JSON object with `timestamp`, `level`, `logger` and `message`, ready for a log aggregator; in development the lines are human-readable. The backend does not log every request — the edge nginx does |
| **Audit stream** | `backend` | Every entry of the [Audit log](audit-log.md)'s **Security & admin** tab, written as one JSON line on the logger `turbo_ea.audit` at the moment it is stored. Filter on that logger name to separate it from the rest |
| **Access log** | `nginx` | One line per HTTP request in nginx's standard `combined` format — client address, time, request line, status, response size, referrer and user agent — plus nginx's error log |

```bash
docker compose logs -f backend | grep turbo_ea.audit   # the audit stream only
docker compose logs -f nginx                            # every HTTP request
```

### Shipping logs to a SIEM

Turbo EA has no built-in SIEM connector, and does not need one: collect its container output the way you collect any other workload's, and filter or route the `turbo_ea.audit` lines on the receiving side.

- **Docker Compose.** Run the collector your SIEM ships (Fluent Bit, Vector, or the Elastic, Splunk or Datadog agent) against the Docker log files, or give the `backend` and `nginx` services a [logging driver](https://docs.docker.com/engine/logging/configure/) in a compose override:

    ```yaml
    services:
      backend:
        logging:
          driver: syslog
          options:
            syslog-address: "tcp://siem.example.internal:514"
            tag: "turbo-ea-backend"
    ```

- **Kubernetes.** The cluster's log collector (a DaemonSet such as Fluent Bit) already reads pod output; no change to the [Helm chart](kubernetes.md) is needed.
- **Managed container services.** Azure Container Apps sends container output to Log Analytics, Cloud Run to Cloud Logging and ECS on Fargate to CloudWatch Logs (see [Managed container services](managed-containers.md)); forward from there.

Docker's default `json-file` driver keeps a container's logs only until they are rotated or the container is removed, so the copy in your SIEM is the durable one. The database keeps its own copy of the audit entries for the [retention window](audit-log.md#retention) (365 days by default).

## Environments and release governance

For most organizations, **two environments** (Staging + Production) are enough, because upgrades are vendor-released images, not custom builds — you're validating, not developing. A full Dev/SIT/UAT/Prod chain adds value mainly if you build custom extensions or heavy integrations.

| Environment | Purpose | Notes |
|---|---|---|
| Dev / sandbox (optional) | Trial metamodel changes, demos | `SEED_DEMO=true` for the demo dataset; `RESET_DB=true` gives a clean slate. |
| Staging | Validate new versions first | Production-like data; first to receive new tags. |
| Production | Pinned tag, backups, maintenance-window upgrades | Never `latest`, never `RESET_DB`. |

Two good ways to get realistic data into staging:

- **[Workspace Transfer](workspace-transfer.md)**: export the production workspace as a `.zip` bundle and import it into staging. Staging keeps its own sign-in (SSO), AI provider and e-mail settings: they, and every password and key, are never part of a bundle.
- **Database restore**: restore a production `pg_dump` into the staging database (on a managed service, a clone or point-in-time restore of the production instance works well). Encrypted secrets in the database are derived from `SECRET_KEY`, so staging either needs the same `SECRET_KEY` or you re-enter integration credentials there.

Governance-wise:

- Treat the `.env` file and pinned `TURBO_EA_TAG` as configuration-as-code — keep them in your internal Git, and make upgrades a reviewed change (a pull request bumping the tag).
- Because staging and production pull the same pinned GHCR tag, you validate the byte-identical artifact you'll promote.
- Upgrade staging → soak for a few days → promote the same tag to production.

## Common pitfalls

1. **Running unpinned `latest`** — a routine `docker compose pull` becomes an unplanned upgrade with unplanned migrations, on the release schedule rather than yours.
2. **Upgrading without a backup** — migrations are forward-only; the backup *is* your rollback.
3. **Losing or changing `SECRET_KEY`** — it signs JWTs *and* derives the encryption key for stored secrets (SMTP, SSO, ServiceNow credentials). Changing it makes stored secrets undecryptable, and extension publishers trusted on the Extensions page must be trusted again (see [Where the list of trusted publishers is kept](extensions.md#where-the-list-of-trusted-publishers-is-kept)). Treat it like a database credential: vaulted, stable, backed up.
4. **`RESET_DB=true` left in an env file** — it does exactly what it says, on every startup.
5. **Editing the database directly** — schema state is owned by Alembic, and manual DDL will collide with future migrations. The same goes for data: use the API or UI so permissions, audit events, and data-quality recalculation stay correct. The one sanctioned exception is [recovering administrator access](#recovering-administrator-access), for the case where nobody can sign in to use the API or UI at all.
6. **Not persisting the volumes** — `postgres_data` and `backend_data` must survive container recreation; check that your snapshot and backup tooling covers both.
7. **Rolling back the image without restoring the database** — see [Rollback and recovery](#rollback-and-recovery).
8. **Pointing at a managed PostgreSQL without checking its connection limit** — the backend needs up to 30 connections by default. A lower cap surfaces as `too many connections for database "turboea"` under normal use; see [Check the connection limit](#check-the-connection-limit).
