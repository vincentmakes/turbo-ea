# Building your own extension

This guide is for an engineer who builds an extension for their own organisation's Turbo EA instance. It covers the signing key, the source layout, the manifest, the backend and UI SDKs, the local test loop, updating, and what to do when an install is refused.

What an administrator needs to know to enable and install a self-built extension is on the [Extension Store](extensions.md#self-built-extensions) page. A complete, small sample lives in the repository at [`examples/extensions/local-hello`](https://github.com/vincentmakes/turbo-ea/tree/main/examples/extensions/local-hello): one card field, one page and one API route. Copying it is the fastest start.

To share what you built with other Turbo EA users, see [Publishing to the community library](#publishing-to-the-community-library).

## When to build one, and what "at your own risk" means

Build an extension when you need something Turbo EA does not do and that belongs to your organisation only: an integration with an internal system, a report on your own data, extra fields on a card type, a scheduled job. If the need is general, an issue or discussion on the Turbo EA repository may get it into the product instead.

A self-built extension is not a plugin in a sandbox:

- **Backend code is imported into the Turbo EA backend process.** It has the same reach as Turbo EA's own code: the database, the instance's secrets and the network.
- **UI code runs in every signed-in user's browser session**, with that user's access.
- **"Use only the SDK" is a convention.** `teax lint` reports a backend import of Turbo EA internals other than the SDK module, but nothing at runtime enforces it.
- **Turbo EA does not review, support or warrant self-built extensions.** The SDK is the versioned contract: additions arrive in minor versions, removals only in a new major version. Code that reaches past it can break with any Turbo EA release.

The person who registers your signing key on the server is trusting your code with the whole instance. Write it accordingly.

## Set up a signing key

The `teax` tool is a single Python file in the repository, `scripts/extension-tools/teax.py`. It needs Python 3.11 or later and the `cryptography` package.

```bash
python scripts/extension-tools/teax.py keygen
```

It prints two lines:

- `TEAX_PRIVATE_KEY=…` signs your bundles. Keep it out of source control; store it where your build runs (a file, or a CI secret). `teax pack` reads it from `--key-file <file>`, `--key <value>` or the `TEAX_SIGNING_KEY` environment variable.
- `TEAX_PUBLIC_KEY=…` goes into the backend environment variable `EXTENSION_LOCAL_PUBLIC_KEYS` on every instance that should accept your bundles. Several keys are separated by commas or spaces. The backend reads the variable at start, so restart it after a change.

A key in `EXTENSION_LOCAL_PUBLIC_KEYS` verifies extension bundles only. It is never used to verify a license, and it cannot sign a Store extension.

## The extension key

Every extension has a key: 2 to 64 lowercase letters, digits and hyphens. **A self-built extension's key must start with `local-`**, for example `local-hello`. Turbo EA refuses a bundle signed with one of your keys whose extension key lacks the prefix, and refuses the prefix on a vendor-signed bundle. It checks this at install and again at every backend start.

The key names everything the extension owns:

| What | Name |
|---|---|
| Permissions | `ext.<key>.<name>`, for example `ext.local-hello.view` |
| Database tables | `ext_<key>_<name>` |
| API routes | `/api/v1/ext/<key>/…` |
| UI pages | `/ext/<key>/…` |
| Custom field types | `ext.<key>.<name>` |
| Notification types | `ext.<key>.<name>` |
| Settings and secrets | stored under `ext.<key>.` |

## Source layout

```
local-hello/
  extension.json        # the manifest you write (pack adds schema and files)
  logo.svg              # optional logo (.png, .svg, .webp, .jpg, .jpeg; at most 512 KB)
  CHANGELOG.md          # optional release notes, shown when an update is installed
  backend/              # source of the backend Python package (optional)
  wheels/*.whl          # the built backend wheel(s)
  frontend/*.js         # the UI bundle (optional)
  content/*.json        # content-pack data (optional)
```

`teax pack` puts every file of the folder into the bundle except dot-files, `__pycache__`, `*.egg-info` and `backend/build/`. Each file's SHA-256 is recorded in the signed manifest, and Turbo EA re-checks every hash at every backend start.

A `CHANGELOG.md` at the root, in [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) format, is what Turbo EA shows under **what is in the release** when someone installs an update.

## The manifest (`extension.json`)

This is the sample's manifest:

```json
{
  "key": "local-hello",
  "name": "Hello (self-built sample)",
  "version": "1.0.0",
  "vendor": "Your organisation",
  "description": "The smallest self-built extension: one card field, one page, one API route.",
  "logo": "logo.svg",
  "core": { "min": "2.244.0" },
  "sdk_version": "1.23",
  "capabilities": ["backend", "frontend", "metamodel"],
  "backend": {
    "entrypoint": "turbo_ext_local_hello:extension",
    "wheels": ["wheels/turbo_ext_local_hello-1.0.0-py3-none-any.whl"]
  },
  "frontend": { "entry": "frontend/entry.js" },
  "permissions": { "ext.local-hello.view": "View the Hello sample page" },
  "metamodel": {
    "field_sections": [
      {
        "card_type": "Application",
        "section": "Hello sample",
        "placement": "before:relations",
        "fields": [{ "key": "helloNote", "label": "Hello note", "type": "text" }]
      }
    ]
  }
}
```

| Field | Required | What it does |
|---|---|---|
| `key` | yes | The extension key, starting with `local-`. |
| `name` | yes | Display name on the Installed tab and in notifications. |
| `version` | yes | Your release number. A bundle older than the installed one asks for confirmation before it is applied. |
| `vendor`, `description` | no | Shown with the extension. |
| `logo` | no | Path of a logo file inside the folder. `teax lint` warns when there is none; a generated tile is shown instead. |
| `core.min` | yes | The oldest Turbo EA version the extension runs on. A self-built bundle needs at least `2.244.0`, the first version that accepts one. An older instance refuses the bundle. |
| `core.max_exclusive` | no | The first Turbo EA version it no longer runs on. `teax lint` warns about it: the extension then stops on that release even if nothing it uses changed. Set it only for a known incompatibility. |
| `sdk_version` | no | The backend SDK line you wrote against, as `major.minor`. `teax lint` uses it to warn when a grant needs a newer SDK. `teax pack` sets `1.6` when it is missing. |
| `capabilities` | yes | One or more of `content`, `metamodel`, `backend`, `frontend` (below). |
| `backend.entrypoint` | with `backend` | `"module:attribute"` naming the extension object in your package. |
| `backend.wheels` | with `backend` | Wheel files in the folder. If omitted, every file under `wheels/` is used. Only pure-Python `py3-none-any` wheels are accepted. |
| `frontend.entry` | with `frontend` | The UI module, a file under `frontend/`. If omitted and `frontend/` holds exactly one `.js` file, that one is used. |
| `content` | no | Content files. If omitted, every file under `content/` is used. |
| `permissions` | no | `{ "ext.<key>.<name>": "description" }`. `teax lint` refuses a key outside the extension's namespace. The backend registers the permissions the extension's code returns from `get_permissions()`, so list the same ones in both places. |
| `grants` | no | Access to Turbo EA data and features beyond the extension's own (see [Grants](#grants)). An unknown grant is an error. |
| `metamodel` | with `metamodel` | Field sections and subtypes added to existing card types. |
| `notifications.types` | no | Up to five notification types of the extension's own. Needs the `core.notifications.send` grant. |
| `free` | no | Marks a sold extension as free. It changes nothing for a `local-` extension, which never needs a license. |

`teax pack` adds `schema`, `files` and an `entitlement_key` (equal to the key) itself. It does not add a `key_id` to a `local-` bundle unless you pass `--key-id`; Turbo EA tries every key in `EXTENSION_LOCAL_PUBLIC_KEYS`.

### Field sections and subtypes

A field section adds a block of fields to an existing card type:

- `card_type` and `section` (the section's name) are required.
- `fields` is a non-empty list of `{ "key", "label", "type" }` plus the options a field of that type takes in the metamodel. `type` is a built-in field type (`text`, `multiline_text`, `number`, `cost`, `boolean`, `date`, `url`, `single_select`, `multiple_select`, `percentage`) or a custom type named `ext.<key>.<name>` whose editor the extension's UI provides.
- `placement` says where the section goes in the card layout: `start`, `end`, `before:<section>` or `after:<section>`, where `<section>` is one of `description`, `eol`, `lifecycle`, `hierarchy`, `successors`, `tags`, `relations`. The default is `before:relations`. A section an administrator has already moved is never moved again.

`subtypes` adds subtypes to an existing card type: `[{ "card_type": "Application", "subtypes": [{ "key", "label" }] }]`.

Turbo EA merges these into the card type when the extension is installed, updated or enabled. It never overwrites a field an administrator owns. Disabling or uninstalling the extension removes the section from the card type, but every value stays on the cards and comes back when the extension is enabled again. While the extension is disabled, its fields are read-only.

### Notification types

```json
"grants": ["core.notifications.send"],
"notifications": {
  "types": [
    { "key": "ext.local-hello.digest", "label": "Hello digest", "in_app_default": true, "email_default": false }
  ]
}
```

Each type gets its own row in every person's notification preferences. The key must be `ext.<key>.<name>` (with `<name>` in lowercase letters, digits and underscores, the whole key at most 50 characters); the label is at most 80 characters. `translations` maps a locale code to a translated label.

## Capabilities

| Capability | What it can do | Takes effect |
|---|---|---|
| `content` | Card types, relation types, stakeholder roles, calculations, tag groups and tags, cards, relations and other content, applied through the same engine as [Workspace Transfer](workspace-transfer.md), with a dry-run preview at install. Surveys arrive as drafts. | At once |
| `metamodel` | Field sections and subtypes on existing card types. | At once |
| `frontend` | Pages, card tabs, admin panels, custom field types and more in the web app. | On each user's next page load |
| `backend` | API routes, permissions, its own database tables, scheduled jobs, event handlers, and access to Turbo EA data through the SDK bridges. | After a backend restart |

A content file is a JSON object mapping a sheet name to its rows. The sheets `teax lint` accepts are `CardTypeCategories`, `CardTypes`, `RelationTypes`, `StakeholderRoles`, `Calculations`, `Principles`, `ComplianceRegs`, `ResourceTypes`, `TagGroups`, `Tags`, `Cards`, `CardTags`, `Relations` and `Surveys`. A `CardTypes` row replaces the type's whole field list, so use it for card types the extension brings, and a `metamodel` field section to add fields to an existing type.

## The backend

### The SDK is the only import

Backend code imports Turbo EA through one module, `app.services.extensions.sdk`. Everything else under `app` is internal and can change in any release. `teax lint` lists every other `app.*` import it finds as a problem; your own tests (files under `tests/`, `test_*.py`, `conftest.py`) are not scanned.

The backend SDK version is `SDK_VERSION` in that module (1.23 at the time of writing). The extension object declares the version it was built for; Turbo EA refuses a different major version and logs a warning for a newer minor one.

### The extension object

`backend.entrypoint` names a module-level object that satisfies the SDK's `TurboExtension` protocol:

```python
from fastapi import APIRouter, Depends

from app.services.extensions.sdk import (
    ExtensionContext,
    ExtensionJob,
    ExtensionMigration,
    get_current_user,
    require_permission,
)

KEY = "local-hello"
VIEW = f"ext.{KEY}.view"

router = APIRouter()


@router.get("/hello", dependencies=[Depends(require_permission(VIEW))])
async def hello(user=Depends(get_current_user)) -> dict[str, str]:
    return {"message": f"Hello, {user.display_name}!"}


class HelloExtension:
    key = KEY
    sdk_version = "1.23"

    def get_router(self) -> APIRouter:
        return router

    def get_permissions(self) -> dict[str, str]:
        return {VIEW: "View the Hello sample page"}

    def get_migrations(self) -> list[ExtensionMigration]:
        return []

    def get_jobs(self) -> list[ExtensionJob]:
        return []

    async def on_startup(self, ctx: ExtensionContext) -> None:
        return None


extension = HelloExtension()
```

| Member | Purpose |
|---|---|
| `key` | Must equal the manifest key. |
| `sdk_version` | The SDK version the code was written against. |
| `get_router()` | A FastAPI `APIRouter`, mounted under `/api/v1/ext/<key>/`, or `None`. Every route answers 404 while the extension is not installed and 403 while it is disabled or failed to load, before your handler runs. |
| `get_permissions()` | `{ "ext.<key>.<name>": "description" }`. A key outside the namespace is skipped with an error in the log. The permissions appear in **Admin → Users & Roles** under Extensions. |
| `get_migrations()` | Ordered `ExtensionMigration(version, name, upgrade)` steps for the extension's own tables. |
| `get_jobs()` | `ExtensionJob(name, interval_seconds, run, cron=None)` background jobs. |
| `on_startup(ctx)` | Runs once after the migrations, before the jobs start. |

Optional hooks, read when present: `get_event_handlers()` (core events), `get_notification_channels()` (deliver notifications on a channel of your own) and `get_agent_tools()` (offer operations to AI assistants through the [MCP server](mcp.md)). Each needs its grant.

### Routes

Route handlers use the dependencies the SDK re-exports:

- `get_db`: a request-scoped database session. Use it on your own `ext_<key>_*` tables only; Turbo EA data goes through the bridges below.
- `get_current_user`: the signed-in user. The supported attributes are `id`, `email`, `display_name` and `role`.
- `require_permission("ext.<key>.<name>")`: a dependency that answers 403 unless the user's role grants the permission. It also takes Turbo EA's own permission keys.
- `check_card_permission(db, user, app_permission, card_id, card_permission)` and `require_card_permission(...)`: "may this user do this to this one card", including stakeholder roles on the card. Use `("inventory.view", "card.view")` before showing anything about a card.

### Your own tables

Migrations run at backend start, each in its own transaction, in `version` order starting at 1. Applied versions are recorded by Turbo EA, so each step runs once. `upgrade` receives an `AsyncConnection`:

```python
from sqlalchemy import text

async def create_notes(conn):
    await conn.execute(text(
        "CREATE TABLE IF NOT EXISTS ext_local_hello_notes ("
        " id uuid PRIMARY KEY, body text NOT NULL)"
    ))

ExtensionMigration(version=1, name="create notes", upgrade=create_notes)
```

Name every table `ext_<key>_*`; an unquoted SQL name cannot contain a hyphen, so write the key's hyphens as underscores. Turbo EA cannot inspect your SQL, so this is a convention you keep. A failing migration marks the extension as failed and stops its migrations; Turbo EA itself keeps starting. Extension tables are not part of a workspace transfer, and they are kept when the extension is uninstalled.

### Jobs

An `ExtensionJob` sets exactly one of `interval_seconds` (runs every N seconds, first after one interval) or `cron` (a five-field cron expression in UTC, for example `"0 3 * * *"`). `run(ctx)` receives the context. Jobs pause while the extension is disabled and resume without a restart.

### The context and its bridges

`on_startup`, jobs and event handlers receive an `ExtensionContext` (`ctx`):

| Member | What it is | Needs |
|---|---|---|
| `ctx.key`, `ctx.logger`, `ctx.session_factory` | The extension key, a logger, and a session factory for your own tables. | |
| `ctx.get_setting(name)`, `ctx.set_setting(name, value)`, `ctx.get_settings(names)`, `ctx.set_settings(values)` | Settings stored under `ext.<key>.`. | |
| `ctx.get_secret(name)`, `ctx.set_secret(name, value)` | Credentials, encrypted with the instance's `SECRET_KEY` and left out of workspace transfer. A rotated `SECRET_KEY` makes `get_secret` return an empty string: ask for the credential again. | |
| `ctx.data` | Cards, relations, tags, stakeholders and the metamodel. | `core.cards.read` / `core.cards.write` (plus `core.stakeholders.write`, `core.cards.maintain_lifecycle` for those writes) |
| `ctx.todos` | Todos. | `core.todos.read` / `core.todos.write` |
| `ctx.users` | The user directory: id, email, display name and active flag only. | `core.users.read` |
| `ctx.decisions` | Architecture decisions: read, and file drafts. | `core.adr.read` / `core.adr.write` |
| `ctx.risks` | The risk register: read, raise, update the risks you raised. | `core.risks.read` / `core.risks.write` |
| `ctx.surveys` | Read surveys and send data-maintenance surveys. | `core.surveys.read` / `core.surveys.write` |
| `ctx.notify` | Send notifications to named people. | `core.notifications.send` |
| `ctx.batch(label)` | Groups the writes made inside it into one Audit log entry with one Rollback. | any write grant |
| `ctx.on_behalf_of(user)` | Records the writes made inside it as made for that signed-in person. | |

Grants are checked on every call: a bridge call without its grant raises `ExtensionPermissionError`, and a call refused on the data itself raises `ExtensionDataError`. Every write an extension makes is recorded in **Admin → Audit log** under the Extension origin and can be rolled back there. An operator can pause all extension writes with `EXTENSION_WRITES_ENABLED=false`.

The docstrings in `app/services/extensions/sdk.py` describe each bridge method and its limits. Read them before you use one.

### Grants

A grant is a switch in the signed manifest that opens one domain of Turbo EA data or one feature to the extension. The administrator sees the list before installing.

| Grant | What it allows |
|---|---|
| `core.cards.read` | Read cards, relations, tags and the metamodel through `ctx.data`. |
| `core.cards.write` | Create, update, archive and restore cards, add and remove relations and set tags, with the app's own validation. Implies read. No permanent delete. |
| `core.cards.maintain_lifecycle` | Set chosen lifecycle phases of cards and lock them against manual edits while the extension is active. Use with `core.cards.write`. |
| `core.stakeholders.write` | Assign and remove stakeholder roles on cards. |
| `core.events.card` | Receive card and relation change events (`card.*`, `relation.*`). |
| `core.todos.read` | Read todos. |
| `core.todos.write` | Create and update todos. Implies read. System todos accept only an external reference. |
| `core.events.todo` | Receive todo change events (`todo.*`). |
| `core.users.read` | Look up users: id, email, display name, active flag. |
| `core.adr.read` | Read architecture decisions. |
| `core.adr.write` | File draft decisions and link them to cards. Implies read. Never signs or changes a status. |
| `core.risks.read` | Read the risk register. |
| `core.risks.write` | Raise risks and update the risks the extension raised. Implies read. Never changes a status. |
| `core.surveys.read` | Read surveys and their unanswered requests. |
| `core.surveys.write` | Send a data-maintenance survey. Implies read. Never closes one or applies answers. |
| `core.notifications.send` | Send notifications to named people, and declare notification types. |
| `core.notifications.channel` | Deliver the notifications people opt in to on a channel of the extension's own. |
| `core.agent.tools` | Offer the extension's own operations to AI assistants through the MCP server. |
| `metamodel.custom_field_types` | Lets administrators use the extension's custom field types in the metamodel field editor. |
| `metamodel.field_help` | No effect since Turbo EA 2.174.0, when field help text became a core feature. Still accepted. |

[Data access grants](extensions.md#data-access-grants) on the Extension Store page describes each one as an administrator sees it.

### Events

`get_event_handlers()` returns `EventSubscription(prefix, handler, include_self=False)` rows. `prefix` matches event types (`"card."`, `"relation."`, `"todo."`) and needs the matching `core.events.*` grant, or the subscription is skipped with a warning. `handler(ctx, message)` receives the event as a dict with `event`, `data`, `card_id`, `user_id`, `batch_id` and `timestamp`, runs with a 30-second timeout, and a crash is logged, never fatal. Events caused by the extension's own writes are not delivered unless `include_self=True`, which keeps a sync from feeding itself.

### Building the wheel

The bundle installs wheels, not source. Give the package a `pyproject.toml` and build it into `wheels/`:

```bash
pip wheel --no-deps -w my-extension/wheels my-extension/backend
```

Only pure-Python `py3-none-any` wheels are accepted. The backend already provides FastAPI and SQLAlchemy; do not list them as dependencies. A third-party library the extension needs must also be a pure-Python wheel listed in `backend.wheels`. At every start, Turbo EA extracts the wheels again from the verified bundle and imports the entrypoint.

## The UI

### Registering

The `frontend.entry` file is an ES module. Turbo EA loads it after sign-in for every user while the extension is enabled, and the module must call `window.TurboEA.register(key, plugin)`:

```js
const { React, mui, api } = window.TurboEA.sdk;
const h = React.createElement;

function HelloPage() {
  const [message, setMessage] = React.useState(null);
  React.useEffect(() => {
    let current = true;
    api.get("/ext/local-hello/hello").then((res) => current && setMessage(res.message));
    return () => { current = false; };
  }, []);
  return h(mui.Box, { sx: { p: 3 } }, h(mui.Typography, null, message ?? "Loading…"));
}

window.TurboEA.register("local-hello", {
  key: "local-hello",
  sdkVersion: "1.49",
  routes: [
    {
      id: "hello",
      path: "/ext/local-hello/hello",
      label: "Hello",
      icon: "waving_hand",
      permission: "ext.local-hello.view",
      component: HelloPage,
    },
  ],
});
```

`api` is the app's own API client: paths are relative to `/api/v1` and the user's session goes with each request.

Files under `frontend/` are served without authentication, so anyone who can reach the instance can download them. Put nothing secret in UI code.

### What the plugin can contribute

| Property | What it adds |
|---|---|
| `routes` | Pages at `/ext/<key>/…`, with a menu entry (`label`, `icon` as a Material Symbols name, optional `permission`). `navGroup` (`reports`, `grc` or `admin`) places the entry in that menu; `navPlacement` (`start`, `end`, `before:<item>`, `after:<item>`) places a top-level entry. |
| `cardTabs` | Tabs on the card page, after the built-in ones: `{ id, label, permission?, appliesTo?, component }`. `appliesTo` lists card-type keys; the component receives `cardId` and `cardType`. |
| `adminPanels` | Panels on Admin → Extensions. |
| `integrationPanels` | Sub-tabs of Admin → Settings → Integrations. |
| `fieldTypes` | Display and editor components for a custom field type `ext.<key>.<name>`. |
| `surveyTemplates` | **New from template** entries on the Surveys admin page. |
| `adrPanels`, `adrExportSections`, `adrGridColumns` | Content on architecture decisions, in their Word export and in the decisions grid. |
| `fieldVisibility` | A component that hides chosen fields of the extension's own on a card. |
| `slots` | Contributions to the named places below. |

### Slots

A slot contribution is `{ slot, id, component | build, permission?, appliesTo?, order? }`. A component slot renders your component with the slot's context as props; a data slot calls `build(context)` and renders what it returns. The slots that exist today:

| Slot | Kind | Where |
|---|---|---|
| `card.detail.header` | component | The header row of the card page. |
| `risk.detail.panel` | component | The risk detail page. |
| `adr.header` | component | The action row of an architecture decision. |
| `adr.signature.footer` | component | Below the signatures of an architecture decision. |
| `notification.preferences.channels` | data | A column for a notification channel the backend delivers. |
| `notification.preferences.footer` | component | Below the notification preferences table. |
| `notification.detail` | component | The notification details dialog, for notifications the extension sent. |

Every extension component renders inside an error boundary: a component that throws shows a small error chip and never breaks the page.

### What `window.TurboEA.sdk` provides

Use these instead of bundling your own copies, so your UI shares the app's single React instance, its theme and its behaviour:

- **Libraries:** `React`, `ReactDOM`, `mui` (all of `@mui/material`), `api`, `useTranslation`, `useNavigate`, `MaterialSymbol`, `tokens` (the design tokens), `uiSdkVersion`.
- **Labels and metamodel:** `useMetamodel`, `useTypeLabel` / `typeLabel`, `useRelationLabel` / `relationLabel`, `useSubtypeLabel` / `subtypeLabel`, `useFieldLabel` / `fieldLabel`, `useOptionLabel` / `optionLabel`, `OptionChip`, `SELECT_CHIP_BASE`, `chipWidthForField`, `readableTextColor`, `isAliveAtDate`, `todayLifecycleMs`, `isPpmCostField`.
- **Dates and text:** `useDateFormat`, `DateField`, `LifecycleSection`, `PHASES`, `getPhaseLabels`, `LinkifiedText`, `sanitizeRichHtml`, `useCurrency`.
- **Cards:** `CardPicker`, `CardMultiPicker`, `CardScopeDialog`, `CardScopeFilter`, `useCardScope`, `applyScope`, `dedupeScopeRoots`, `CardDetailSidePanel`, `CreateCardDialog`.
- **Card fields:** `FieldValue` and `FieldEditor` (one card field shown and edited as on the card page), and the rules a form checks around them: `isWriteLockedField`, `isEnforcedRequiredField`, `isEmptyAttrValue`, `requiredFieldState`, `missingRequiredFields`, `isValidUrl`.
- **Reports:** `ReportShell`, `useSavedReport`, `SaveReportDialog`, `FilterSelect`, `MetricCard`, `ReportLegend`, `UserMultiSelect`, `useThumbnailCapture`, `FilterSectionHeader`, `FilterCheckboxList`, `ColumnFreezeToggle`, `ColumnsResetMenu`, `buildGanttArrowPath`.
- **Loaded on demand** (each returns a promise): `loadAgGrid` (the data grid, AG Grid 37, with the app's grid hooks; do not style or query AG Grid's own `.ag-*` containers, their names change between versions; a grid that sets `enableRtl` passes the same value to `useColumnFreeze`, so that frozen columns sit at the right in Arabic; AG Grid's own texts (filter menus, overlays, screen-reader labels) follow the interface language in an extension's grid too, unless the grid passes its own `getLocaleText`, and with core's grid themes its tooltips wrap at 300px and render `"\n"` as a line break), `loadECharts` (charts), `loadTimeline` (the time-travel slider and its helpers), `loadDependencyView` (the Layered Dependency View), `loadReportExport` (Excel and PowerPoint report export), `loadSpreadsheet` (Excel read and write).

The comments above `initExtensionHost` in `frontend/src/lib/extensionHost.tsx` describe each entry and the version that added it.

### The UI SDK version

`sdkVersion` in the plugin is the UI SDK version you built against (`1.49` at the time of writing; the app's value is `uiSdkVersion` on the SDK object). Only the major version is checked: a plugin with a different major version is not registered, so none of its pages or panels appear. Minor versions only add things; check that an entry exists before using one that is newer than the oldest Turbo EA you support.

### Two ways to write the UI

**No build step.** Write a plain ES module that takes React from `window.TurboEA.sdk` and calls `React.createElement`, like the sample. Nothing to install, nothing to configure.

**With Vite.** For JSX and several source files, build a single ES module with Vite's library mode and point `react` at the host's instance instead of bundling it. One way to do that is a small module that re-exports the host's React, used through an alias:

```js
// src/host-react.js
const React = window.TurboEA.sdk.React;
export default React;
export const { useState, useEffect, useMemo, useCallback, useRef, Fragment, createElement } = React;
```

```js
// vite.config.js
import { defineConfig } from "vite";
import { fileURLToPath } from "node:url";

export default defineConfig({
  resolve: {
    alias: { react: fileURLToPath(new URL("./src/host-react.js", import.meta.url)) },
  },
  esbuild: {
    jsx: "transform",
    jsxFactory: "React.createElement",
    jsxFragment: "React.Fragment",
    jsxInject: 'import React from "react"',
  },
  build: {
    lib: { entry: "src/index.jsx", formats: ["es"], fileName: () => "entry.js" },
    outDir: "../frontend",
    emptyOutDir: true,
  },
});
```

Take MUI components from `window.TurboEA.sdk.mui` the same way rather than importing `@mui/material`. Never ship a second copy of React: hooks break when two copies meet.

## The local test loop

1. **Lint**: `python scripts/extension-tools/teax.py lint my-extension`. It prints problems (fix them; `pack` refuses to run while there are any), warnings, and for a `local-` key a note to sign with a key listed in `EXTENSION_LOCAL_PUBLIC_KEYS`.
2. **Build the wheel**: `pip wheel --no-deps -w my-extension/wheels my-extension/backend`.
3. **Pack and sign**: `python scripts/extension-tools/teax.py pack my-extension --key-file my-signing.key --out local-hello-1.0.0.teax`. It prints the public key that matches the signature; it must be in `EXTENSION_LOCAL_PUBLIC_KEYS`. `teax verify <bundle> --pubkey <public key>` checks a bundle offline.
4. **Upload**: on **Admin → Extensions → Installed**, press **Install from file…** and choose the `.teax`. Turbo EA verifies the signature and shows a preview.
5. **Apply**: press **Install extension** in the dialog.
6. **Restart** the backend if the extension has backend code (`docker compose restart backend`). Turbo EA shows a banner when this is needed. UI, content and metamodel changes need no restart; reload the page to load new UI.
7. **Grant the permission**: give `ext.<key>.<name>` to the roles that should use the extension in **Admin → Users & Roles**. The Admin role has every permission already.

When the backend could not load the extension (a failed import, a failed migration), the extension's row on the Installed tab shows the error, and the backend log has the details. UI errors are in the browser console.

## Updating and uninstalling

To release a new version, raise `version` in `extension.json` (and in the wheel's `pyproject.toml` and the wheel file name in `backend.wheels`, if the backend changed), add a `CHANGELOG.md` entry, then lint, build, pack and upload again. Applying a bundle with a lower version than the installed one asks for confirmation first, because a downgrade may not understand data a newer version wrote.

**Uninstall** on the Installed tab removes the extension's files and the sections and subtypes it added to card types, and hides the card types its content brought. Its tables, its settings, the values in card fields and the cards it created are kept; installing it again brings everything back. Backend code stays loaded until the next restart.

## Publishing to the community library

An extension you built can be shared with other Turbo EA users through the community library, the public repository [vincentmakes/turbo-ea-community-extensions](https://github.com/vincentmakes/turbo-ea-community-extensions). Its extensions appear in the **Community** section of every instance's Store tab, marked as not built or reviewed by Turbo EA. How administrators install them is described under [Community library](extensions.md#community-library).

The submission steps, the checks a submission must pass and the review rules are in the library's own `CONTRIBUTING.md`, in that repository. This section covers what Turbo EA itself requires.

### The two kinds, and how to choose

| | Adds data only | Full extension |
|---|---|---|
| Extension key | `community-<login>--<name>` | `local-<login>--<name>` |
| What it may contain | Content and metamodel additions, within the limits below | Everything this guide describes |
| Who signs it | The library, automatically, with its own key | You, with your own key |
| Where it installs | On every instance whose Turbo EA release carries the library's key, after a preview and a risk confirmation | Only on instances whose operator has trusted your key |

`<login>` is your GitHub login in lowercase. `<name>` is lowercase letters and digits, in words joined by single hyphens. The whole key is at most 64 characters. A GitHub login never holds two hyphens in a row, so `--` always marks where the login ends.

Choose **adds data only** when what you share is reference data: card types, tags, cards and relations of a framework or a catalogue, or extra fields on existing card types. Administrators can install it without any server change. Choose a **full extension** when you need anything beyond the limits below: backend or UI code, grants, calculations, surveys, a logo, a custom field type, or content that updates what already exists. A full extension may also hold content only; it is the kind for anything a data pack cannot do.

### What a data pack may contain

Turbo EA holds a `community-*` bundle to these allow-lists at install and at every backend start. Anything not listed is refused, including things Turbo EA adds in a later release.

- **Manifest keys**: `schema`, `key`, `key_id`, `name`, `version`, `vendor`, `description`, `homepage`, `license`, `changelog`, `core`, `sdk_version`, `entitlement_key`, `capabilities`, `content`, `metamodel`, `files`. Any other key, such as `backend`, `frontend`, `grants`, `permissions`, `notifications`, `logo` or `free`, refuses the bundle.
- **Capabilities**: `content`, `metamodel` or both, and nothing else.
- **Files**: the manifest and its signature, the content files (JSON under `content/`), and optionally `CHANGELOG.md`, `README.md` and `LICENSE` at the root. No other file, and no logo or image.
- **Content sheets**: `CardTypeCategories`, `CardTypes`, `RelationTypes`, `StakeholderRoles`, `Principles`, `ComplianceRegs`, `ResourceTypes`, `TagGroups`, `Tags`, `Cards`, `CardTags` and `Relations`. `Calculations` and `Surveys` are not allowed: a calculation rewrites values on existing cards, and a survey addresses people.
- **Manifest text**: `version` is `MAJOR.MINOR.PATCH` (for example `1.0.0`), `name` is at most 100 characters and `description` at most 2000, both plain single-line text with no control, bidi or zero-width characters. `vendor` and `license` are such text of at most 100 characters, `homepage` an `https://` URL, `entitlement_key` absent or equal to the key, `key_id` a community key id such as `community-1`, and `core` holds only `min` and `max_exclusive`.
- **Field sections**: built-in field types only (`text`, `multiline_text`, `number`, `cost`, `boolean`, `date`, `url`, `single_select`, `multiple_select`, `percentage`). Every field key starts with `comm_` (for example `comm_iso_control`): that prefix is reserved for community data packs, so a pack never takes a key that Turbo EA or a vendor extension adopts later. A field is never `required` and its `weight` is absent or `0`, so it never lowers the data quality of existing cards; Turbo EA also stores it that way whatever the manifest says. A section has no `placement`: Turbo EA places it above Relations. A subtype is not added to a card type that has no subtypes yet but lists Subtype among its required attributes, since the first subtype would make Subtype required on every card of that type. Section names, field labels, option labels, subtype labels, groups, badges and their translations are plain text of at most 80 characters (help texts 200) with no link (`://` or `www.`); `options`, `columns`, `column`, `config` and `translations` are checked for type and size.
- **Subtypes** are allowed, with the same limits on their keys and labels.
- **Content rows**: at most 5000 rows in all, and the files of the pack at most 8 MiB once unpacked. A row may not set a flag whose effect reaches beyond the row: `built_in` (on `CardTypes`, `RelationTypes`, `CardTypeCategories`, `ComplianceRegs`, `ResourceTypes`), `role_permissions` on `CardTypes`, `source_mandatory` or `target_mandatory` on `RelationTypes`, `mandatory` on `TagGroups`, `required` on `StakeholderRoles`, and an `approval_status` other than `DRAFT` on `Cards`. A principle is always installed inactive and a compliance regulation disabled, whatever the pack says, and an administrator may switch them on. `created_via` is ignored.
- **Links stay inside the pack**: a `Relations` or `CardTags` row may only name cards of the pack's own `Cards` sheet, `Tags` and `CardTags` rows only tag groups of its own `TagGroups` sheet, a card with a `parent_path` only a parent card of the same type that the pack also ships, and a `StakeholderRoles` row only a card type the pack ships.

On top of these, **a data pack only adds**. The install preview and the install itself are refused, with nothing written, when any row would update or conflict with something that already exists on the instance, or when a row the pack creates would attach to something the same install did not create: a relation, card tag or child card to an existing card, a tag to an existing tag group, a stakeholder role to an existing card type. Turbo EA checks this on the rows as it resolved them, so a name that matches an existing card in another letter case counts as that existing card. New cards of an existing card type, and relations of an existing relation type, are fine. A row identical to the existing one is accepted, so a re-install changes nothing. Three consequences for you as author:

- **A new version can add, never change.** A row an earlier version installed cannot be corrected by a later one; it would be refused as a change. Get names, labels and field lists right before you publish.
- **A new version cannot link to what an earlier one installed.** A relation, tag or child card added in a later version must attach to rows that version also creates, not to cards or tag groups an earlier version created.
- **A key someone already uses blocks the install.** A card type or tag group whose key exists on the instance with different content refuses the whole pack. Choose keys that are unlikely to exist already.

Disabling or uninstalling a data pack does not hide the card types its content brought, so what an administrator installs stays until they delete it.

### A full extension

A full extension keeps everything in this guide: every capability, grant, SDK bridge, UI contribution and content sheet, with the normal content behaviour (rows are created or updated). Nothing in Turbo EA or in `teax lint` limits which parts of the SDK it uses. Only its key differs: `local-<login>--<name>`, for example `local-alice--risk-sync`.

Sign it with your own key ([Set up a signing key](#set-up-a-signing-key)); the library never signs a full extension. A key of the shape `local-<login>--<name>` is reserved for the publisher `<login>` on every instance, whether or not that publisher is trusted there: an operator's own unnamed key never signs it, and `teax lint` warns about the shape for that reason. An instance installs your extension only once your public key is trusted there: an administrator trusts it with **Trust publisher…** in the Community section, or the operator adds `<login>=<key>` to `EXTENSION_LOCAL_PUBLIC_KEYS` (see [Trusting a publisher](extensions.md#trusting-a-publisher)). On their instance that key then signs only extensions named `local-<login>--…`, and only it can: their own keys cannot sign one of yours. Keep the private key safe: whoever holds it can sign a version that every instance trusting you will install. If you replace your key, instances that trust the old one show **Key does not match** for your extensions until the old key is removed there and the new one trusted.

### Checking with `teax lint`

For a `community-*` key, `teax lint` checks every limit in [What a data pack may contain](#what-a-data-pack-may-contain) and reports each breach as a problem, which also stops `teax pack`. It prints the note that only the community library's key (`community-1`) can sign the pack and that Turbo EA applies it append-only, and it does not warn about a missing logo. The append-only rule depends on the instance a pack is installed on, so lint cannot check it: install the pack on a test instance and read the preview.

For a `local-<login>--<name>` key, lint behaves as for any self-built extension.

### Waiting time, updates and withdrawal

- A new extension or a new version becomes installable 48 hours after it is merged into the library.
- An extension belongs to the GitHub account that first published it. Only that account can publish a new version, by raising `version` in the same folder; a published version is never replaced.
- The library can withdraw an extension, some of its versions or all of a publisher's extensions. A withdrawn extension can no longer be installed or updated from the library, nor a withdrawn data pack uploaded by hand; where it is installed, administrators see a notice and a notification. A full extension may still be uploaded by hand where its publisher is trusted, since each instance decides which publishers it trusts. It is never disabled automatically.
- Users are not notified when a data pack is updated, and only administrators read its changelog.

## Troubleshooting

| What you see | Cause |
|---|---|
| *Bundle signature verification failed — this extension was not signed by a trusted vendor key, nor by an operator key listed in EXTENSION_LOCAL_PUBLIC_KEYS (a self-built bundle needs its public key there, and a key starting with 'local-'), nor by a community publisher trusted here (a publisher can be trusted from the Community section of the Store tab)* | The public key matching your private key is not in `EXTENSION_LOCAL_PUBLIC_KEYS`, the backend was not restarted after you set it, or the bundle was changed after signing. An entry that is not a valid key is ignored; the backend log says so. |
| *Bundle 'my-ext' is signed with a key from EXTENSION_LOCAL_PUBLIC_KEYS, so its extension key must start with 'local-'* | Rename the extension to `local-…` in `extension.json` and in the code's `key`. |
| *Extensions whose key starts with 'local-' are self-built and never come from the store — upload the bundle on the Installed tab instead* | A `local-` key was requested from the Store. Upload the file instead. |
| *Extension requires Turbo EA >= x (this instance runs y)* | `core.min` is newer than the instance. |
| *Extension key mismatch: manifest says 'a', code says 'b'* | The `key` attribute of the extension object differs from the manifest. |
| *Extension was built for SDK x, this core provides SDK y — rebuild the extension against a compatible SDK* | The backend SDK major version differs. |
| *Entrypoint '…' does not satisfy the TurboExtension protocol* | The object named by `backend.entrypoint` lacks one of the members listed above. |
| The extension is installed and enabled, but none of its pages or panels appear | The UI SDK major version in `sdkVersion` differs from the app's, or the key passed to `register` differs from the manifest key. Reload the page after installing. |
| After a restart the extension is failed with *Installed extension failed signature re-verification — refusing to load: …* | Its signing key is no longer in `EXTENSION_LOCAL_PUBLIC_KEYS` or, for an extension from the community library, its publisher is no longer trusted. The extension is quarantined: not loaded, data kept. Put the key back, or trust the publisher again, and restart the backend. |
