# MCP Integration (AI Tool Access)

Turbo EA includes a built-in **MCP server** (Model Context Protocol) that allows AI tools — such as Claude Desktop, GitHub Copilot, Cursor, and VS Code — to query and update your EA data directly. AI tools can also upload artifacts (spreadsheets, BPMN diagrams, DrawIO diagrams, freeform documents) and turn them into cards, relations and diagrams that fit the existing metamodel. Users authenticate through your existing SSO provider, and every action respects their individual permissions.

This feature is **optional** and **does not start automatically**. It requires SSO to be configured, the MCP profile to be activated in Docker Compose, and an admin to toggle it on in the settings UI.

---

## How It Works

```
AI Tool (Claude, Copilot, etc.)
    │
    │  MCP protocol (streamable HTTP)
    ▼
Turbo EA MCP Server (:8001, internal)
    │
    │  OAuth 2.1 with PKCE
    │  delegates to your SSO provider
    ▼
Turbo EA Backend (:8000)
    │
    │  Per-user RBAC
    ▼
PostgreSQL
```

1. A user adds the MCP server URL to their AI tool.
2. On first connection, the AI tool opens a browser window. A Turbo EA **approval page** names the tool and the address that will receive access. The person clicks **Allow** and signs in through SSO; **Cancel** connects nothing. The page is shown in the browser's language when it is one Turbo EA ships with, otherwise in English.
3. After login, the backend opens a durable **connection** for that person and AI tool, and the MCP server hands the AI tool an access token and a refresh token.
4. The AI tool uses the access token for all subsequent requests and renews it automatically with the refresh token. The connection survives MCP container restarts and upgrades; see [How long a connection lasts](#connection-lifetime).
5. Every query goes through the normal Turbo EA permission system — users only see data they have access to.

---

## Prerequisites

Before enabling MCP, you must have:

- **SSO configured and working** — MCP delegates authentication to your SSO provider (Microsoft Entra ID, Google Workspace, Okta, or generic OIDC). See the [Authentication & SSO](sso.md) guide.
- **HTTPS with a public domain** — The OAuth flow requires a stable redirect URI. Deploy behind a TLS-terminating reverse proxy (Caddy, Traefik, Cloudflare Tunnel, etc.).

---

## Setup

### Step 1: Start the MCP service

The MCP server is an opt-in Docker Compose profile. Add `--profile mcp` to your startup command:

```bash
docker compose --profile mcp up --build -d
```

This starts a lightweight Python container (port 8001, internal only) alongside the backend and frontend. Nginx proxies `/mcp/` requests to it automatically.

### Step 2: Configure environment variables

Add these to your `.env` file:

```dotenv
TURBO_EA_PUBLIC_URL=https://your-domain.example.com
MCP_PUBLIC_URL=https://your-domain.example.com/mcp
```

| Variable | Default | Description |
|----------|---------|-------------|
| `TURBO_EA_PUBLIC_URL` | the origin of `MCP_PUBLIC_URL`, else `http://localhost:8920` | The public URL of your Turbo EA instance. Every link an MCP tool returns (a draft in the editor, a saved inventory view) is built on it. Left unset, or set to a local address (`localhost`, `127.0.0.1` or `[::1]`, any port — `.env.example` ships `http://localhost`) while `MCP_PUBLIC_URL` names a real host, the MCP server uses the scheme and host of `MCP_PUBLIC_URL` instead (`https://ea.example.com/mcp` gives `https://ea.example.com`), which is right whenever MCP is served under `/mcp` on the app's own host. A value on a real host is always used; set one when the app lives elsewhere |
| `MCP_PUBLIC_URL` | `http://localhost:8920/mcp` (docker compose) | The public URL of the MCP server (used in OAuth redirect URIs). When running the container standalone, the code default is `http://localhost:8001` |
| `MCP_PORT` | `8001` | Internal port for the MCP container (rarely needs changing) |
| `SECRET_KEY` | *(none)* | Set it to the backend's value. It signs the OAuth client ids and seals the access tokens the MCP server hands out, and proves to the backend that renewals come from this instance's own MCP server. With it, a registered client and a signed-in connection keep working across restarts and renew themselves. Without it, sign-in still works, but the connection gets no refresh token, ends when its access token expires (1 hour) and does not survive a restart; the server logs a warning at startup. Docker compose, the Helm chart and the cloud templates pass it in automatically |
| `MCP_ALLOWED_ORIGINS` | *(empty)* | Comma-separated extra origins whose browser requests the MCP endpoint accepts. Requests without an `Origin` header are always accepted |
| `MCP_OAUTH_ALLOWED_REDIRECT_URIS` | *(empty)* | Comma-separated redirect addresses an OAuth client may use without registering itself first, exact match. Needed only for a client that cannot register; the common AI tools register themselves |
| `MCP_ALLOWED_HOSTS` | *(empty)* | Comma-separated extra host names the MCP endpoint accepts in the `Host` header, beyond the hosts of `TURBO_EA_PUBLIC_URL` and `MCP_PUBLIC_URL`. Needed only when a proxy forwards a different host name; see [Behind a proxy that changes the host name](#proxy-host-name) |

Two settings on the **backend** service (not the MCP container) decide how long a connection lasts. Both are optional; Docker compose passes them through from `.env`:

| Variable | Default | Description |
|----------|---------|-------------|
| `MCP_SESSION_IDLE_DAYS` | `30` | A connection renews itself while it is used at least once in this many days. Left unused for longer, it ends and the person signs in again from the AI tool |
| `MCP_SESSION_MAX_DAYS` | `180` | A connection ends this many days after the sign-in that created it, however often it is used, so the person signs in through SSO again. This is what eventually catches an account removed at the identity provider but still active in Turbo EA. `0` turns this end off (the idle end still applies) |

### Step 3: Add the OAuth redirect URI to your SSO app

In your SSO provider's app registration (the same one you set up for Turbo EA login), add this redirect URI:

```
https://your-domain.example.com/mcp/oauth/callback
```

This is required for the OAuth flow that authenticates users when they connect from their AI tool.

### Step 4: Enable MCP in admin settings

1. Go to **Settings** in the admin area and select the **AI** tab.
2. Scroll to the **MCP Integration (AI Tool Access)** section.
3. Toggle the switch to **enable** MCP and click **Save**.
4. The UI will show the MCP Server URL and setup instructions to share with your team.

![MCP Integration section on the AI settings tab](../assets/img/en/95b_admin_settings_mcp.png)

!!! warning
    MCP cannot be switched on while SSO is not configured. Set up SSO first. It can always be switched off.

### Switching MCP off { #switching-mcp-off }

Turn the switch off and click **Save** to stop all AI tools at once. This **pauses** the connections and does not end them: when MCP is switched on again, the same connections resume and nobody has to sign in again.

While MCP is off:

- **A person who connects an AI tool** sees a page titled *MCP is switched off by an administrator* instead of the approval page.
- **An AI tool that is already connected** gets one sentence in answer to its requests: MCP is switched off by an administrator, and the connection is paused, not ended. Each tool shows this in its own way; some show only a temporary error.
- **The limits of a connection keep running.** A connection still ends after its time without use (`MCP_SESSION_IDLE_DAYS`, 30 days by default) or at its maximum age (`MCP_SESSION_MAX_DAYS`, 180 days by default). A connection cannot renew itself during a pause, so a pause longer than the time without use ends it, and the person signs in again from the AI tool.
- **Active connections** still lists the connections, with a note that they are paused, and you can still revoke them.

People who use Turbo EA in the browser are not affected. Neither is an MCP server that someone runs on their own computer in [stdio mode](#local-testing-stdio-mode): it signs in with that person's email and password and has no connection to pause.

#### Upgrading to 2.250.0 { #mcp-switch-upgrade }

Before 2.250.0 the switch was stored and shown but had no effect, so AI tools worked even with MCP off. The upgrade switches MCP on where the switch was never set and at least one AI tool connection is active at that moment. In all other cases it leaves the switch as it is.

After upgrading, open **Settings > AI** and check that the switch is where you want it. This matters most in these cases:

- **The switch was never set, and MCP should be off.** If a connection was active, the upgrade switched MCP on. Switch it off.
- **The switch was saved as off while AI tools were in use.** It stays off, and those tools are now paused. Switch it on if they should work.
- **The MCP server runs without the backend's `SECRET_KEY`.** Its connections are not recorded in the database, so the upgrade cannot see them. If the switch was never set, MCP stays off until you switch it on.
- **You upgrade from a version before 2.219.0.** Connections were not stored in the database then, so the same applies.
- **Every connection had expired or been revoked before the upgrade.** The same applies.

If the MCP server is upgraded before the backend, AI tools may be told that MCP is switched off until the backend is upgraded too. No connection ends because of this.

### Active connections { #active-connections }

Below the switch, the **Active connections** table lists every AI tool that is signed in to the MCP server, across all users: the person, the AI tool (the name it registered with, for example *Claude* or *Copilot Studio*), when it connected, when it was last used, and when it ends if it is not used again. Only roles with the `admin.mcp` permission see it.

**Revoke** ends a connection at once, after a confirmation: the AI tool's next request is refused, and the person signs in again from the AI tool to reconnect. Use it when a laptop is lost, a person leaves, or a connection should not exist. Connecting, revoking and a detected token replay are recorded in the [Security & admin log](audit-log.md) (category *Authentication*).

---

## Connecting AI Tools

Once MCP is enabled, share the **MCP Server URL** with your team. Each user adds it to their AI tool. Whatever the tool, the browser first shows the Turbo EA approval page: check that the address is the tool you are connecting (tools installed on your own computer show `localhost` or `127.0.0.1`), then click **Allow** to go on to SSO.

### Claude Desktop

1. Open **Settings > Connectors > Add custom connector**.
2. Enter the MCP server URL: `https://your-domain.example.com/mcp`
3. Click **Connect** — a browser window opens with the Turbo EA approval page.
4. Check the address, click **Allow** and sign in through SSO.
5. After authentication, Claude can query your EA data.

### VS Code (GitHub Copilot / Cursor)

Add to your workspace `.vscode/mcp.json`:

```json
{
  "servers": {
    "turbo-ea": {
      "type": "http",
      "url": "https://your-domain.example.com/mcp"
    }
  }
}
```

Use `https://your-domain.example.com/mcp` as the endpoint. The older doubled form `https://your-domain.example.com/mcp/mcp` still works, so existing connectors keep functioning without changes.

### Microsoft Copilot Studio

Copilot Studio connects to MCP servers from Microsoft's cloud, not from the user's machine. The instance must therefore be reachable from the public internet over HTTPS, with a certificate from a public certificate authority. An instance that only answers on an internal network or a VPN works from desktop tools and fails in Copilot Studio.

1. In your agent, open **Tools > Add a tool > New tool > Model Context Protocol**.
2. Enter the server URL `https://your-domain.example.com/mcp`.
3. Under **Authentication**, choose **OAuth 2.0**, then **Dynamic discovery**.
4. Create the connection. When prompted, click **Allow** on the Turbo EA approval page and sign in with your SSO account.

Copilot Studio registers itself once and keeps the client id it receives. That id carries its own redirect URIs, signed with the instance's `SECRET_KEY`, and since 2.219.0 the signed-in connection itself is stored by the backend, so the connection keeps working when the MCP container restarts or is upgraded and renews itself while the agent is used. Changing `SECRET_KEY` invalidates every registered client and every connection: recreate the connection in Copilot Studio afterwards.

### Behind a proxy that changes the host name { #proxy-host-name }

The MCP endpoint protects itself against DNS rebinding by checking the `Host` header of every request. It accepts the host names of `TURBO_EA_PUBLIC_URL` and `MCP_PUBLIC_URL`, plus `localhost` and `127.0.0.1`. The MCP container logs the full list once at startup. Any other host name is refused with `421 Misdirected Request`, and the MCP container logs `Invalid Host header: <name>`.

Some proxies forward a host name other than the public one. Azure Front Door in front of an Azure Container Apps HTTP route, for example, sends the route's own `<route>.<environment>.azurecontainerapps.io` name. Sign-in still works in that case, but every MCP connection fails. List the forwarded name in `MCP_ALLOWED_HOSTS`:

```dotenv
MCP_ALLOWED_HOSTS=my-route.my-environment.westeurope.azurecontainerapps.io
```

Entries are host names alone, comma-separated, without `https://` or a path; the container logs a warning for an entry that can never match. Matching is exact, against the header as the proxy sends it, in lower case. Add `:port` when the proxy sends one, or `:*` to accept any port. Subdomain wildcards are not supported. On Kubernetes, set the variable through `mcp.extraEnv` in the Helm values.

---

## Local Testing (stdio mode)

For local development or testing without SSO/HTTPS, you can run the MCP server in **stdio mode** — Claude Desktop spawns it directly as a local process.

**1. Install the MCP server package:**

```bash
pip install ./mcp-server
```

**2. Add to your Claude Desktop config** (`claude_desktop_config.json`):

```json
{
  "mcpServers": {
    "turbo-ea": {
      "command": "python",
      "args": ["-m", "turbo_ea_mcp", "--stdio"],
      "env": {
        "TURBO_EA_URL": "http://localhost:8000",
        "TURBO_EA_EMAIL": "your@email.com",
        "TURBO_EA_PASSWORD": "your-password"
      }
    }
  }
}
```

In this mode, the server authenticates with email/password and refreshes the token automatically in the background.

---

## Available Capabilities

The MCP server exposes **89 tools** across two groups: **52 read tools** that query EA data, uploaded files included, and **37 write tools** (28 additive, 9 destructive) that create and maintain cards, relations, tags, diagrams, risks, ADRs, saved inventory views, project plans and more — including turning artifacts an AI tool has in its own context (spreadsheets, BPMN XML, DrawIO XML, documents, images) into structured EA data — and that run the operations installed extensions offer (see [Extension operations](#extension-operations)). Every tool carries MCP `ToolAnnotations` (read-only / destructive / idempotent hints) so connectors can surface destructiveness in their UI. Every tool also refuses an argument it does not declare: the call fails with an error that names the unknown argument and lists the valid ones, and nothing is done. (Before 2.203.0 such an argument was silently ignored, so a call could report success while part of what was asked was lost.)

### Dry-run safety on writes

Every write tool defaults to **`dry_run=true`**, and nothing is persisted until the AI tool calls it again with `dry_run=false` — which it should only do after the user has seen the preview and confirmed. This prevents an enthusiastic agent from quietly seeding hundreds of cards on a misinterpreted spreadsheet. The one exception is `submit_translations`, which saves on its first call: it only writes custom-language text, every string is checked on its own and a rejected one is never saved, and a language has thousands of strings, so a preview of each batch would double the work for nothing a person could review. The preview comes in one of two kinds:

- **Verified by the backend.** Where the underlying endpoint supports a dry run, the backend runs every validator and resolver — permissions, card ids, what the user may read — builds the complete result, then **rolls the transaction back**. This covers cards (`create_cards_bulk`, `update_cards_bulk`), relations (`upsert_relations_bulk`), tags (`set_card_tags`, `create_tag_groups`), diagrams (`create_diagram`, `update_diagram`), and the extension operations that declare a dry run of their own (`call_extension_write`, where the extension validates the call and stores nothing). A diagram preview returns the card links the backend accepted, and for an update the exact change: renamed fields, card links added and removed, and whether the canvas changed.
- **Built by the MCP server.** Where the endpoint has no dry run, the tool validates and translates its input and shows the exact payload a commit would send, without calling the write endpoint: `import_bpmn` (which finds the draft a commit would save to, and its flow-node counts are an estimate, so the preview says `verified: false`), `submit_process_flow` and `approve_process_flow` (which read the version and report the status change, or why it is not possible), `link_process_flow_elements` (which reads the version and its steps and reports each link's current and new value, or the steps it does not know and the pool or lane links it refuses), `create_adr`, `update_adr`, `sign_adr`, `revise_adr` (which reads the decision and reports the revision number it would create, or why the backend would refuse), `create_soaw`, `add_card_comment`, `add_document_comment` (which reads the discussion and reports whether you may comment and whether the thread you answer belongs to that document), `transition_card_lifecycle` (which, for an approval, asks Turbo EA whether the card can be approved and reports what is missing, and, for archiving or restoring, shows the impact), `save_inventory_view` (which runs the query and reports how many cards match, with a few sample names), `assign_stakeholders`, `create_risks`, `update_risks`, the PPM tools `save_ppm_work_packages`, `save_ppm_tasks`, `save_ppm_status_reports`, `save_ppm_risks`, `add_ppm_task_comment` and `set_ppm_dependencies` (which read the initiative's current rows and report, per item, whether it would be created, updated — with each changed field's old and new value — or left unchanged, or which ids are not this initiative's), `archive_cards` (which shows each card's archive impact), `set_card_logos` / `clear_card_logos` (which look up each card's type and current logo, and fetch every `image_url`), and `call_extension_write` for an extension operation without a dry run of its own (which sends nothing to the extension and shows the request a commit would make).

Either way, the preview is recorded in the audit log as a dry-run batch, so an administrator can see what an agent proposed as well as what it committed.

### Read tools

The server exposes 52 read tools grouped into thirteen clusters.

**Cards & metamodel**

| Tool | Description |
|------|-------------|
| `search_cards` | Search and filter cards by type, status (`ACTIVE`, `ARCHIVED`), or free text. Lifecycle phases are not statuses: filter on them with `query_cards` |
| `query_cards` | Find cards through a chain of relations with a condition at each hop — see [Multi-hop card queries](#multi-hop-card-queries) |
| `list_inventory_views` | List the saved inventory views you can see, with each view's query and the channel that created it |
| `get_card` | Get full details of a card by UUID |
| `get_card_relations` | Get all relations connected to a card |
| `get_card_hierarchy` | Get ancestors and children of a card |
| `list_card_types` | List all card types in the metamodel; each type's `category` is the key of its category (architecture layer) |
| `get_relation_types` | List relation types, optionally filtered by card type |
| `list_tag_groups` | List the tag groups — description, single or multiple choice, whether mandatory, the card types each applies to — and their tags; the tag ids are what `set_card_tags` puts on cards and what `query_cards` and `save_inventory_view` take under `where.tags` |
| `resolve_card_refs` | Pre-validate name-based card references (name → UUID) before a bulk import — resolves only, never writes |
| `analyze_impact` | Dependency blast-radius analysis for a proposed change to a card |

**Dashboards**

| Tool | Description |
|------|-------------|
| `get_dashboard` | KPI dashboard (counts, data quality, approvals, activity) |
| `get_landscape` | Cards of one type grouped by a related type |

**GRC — Risk Register**

| Tool | Description |
|------|-------------|
| `list_risks` | Paginated, filterable EA risk listing (TOGAF Phase G) |
| `get_risk` | Single risk detail with linked cards + audit trail. Takes the risk's id, not its reference (`R-000123`); `list_risks` gives the id |
| `get_risk_metrics` | KPIs + 4×4 initial / residual probability × impact matrices |
| `get_card_risks` | All risks currently linked to a specific card |

**GRC — Compliance**

| Tool | Description |
|------|-------------|
| `list_compliance_findings` | Compliance findings bundled by regulation |
| `get_compliance_overview` | Compliance scores + per-regulation status matrix + last-scan metadata |

**Governance & Delivery**

| Tool | Description |
|------|-------------|
| `list_principles` | Published EA principles (statement, rationale, implications) |
| `list_adrs` | Architecture Decision Records, filterable by initiative, status, standing and review outcome (`standing="in_force,amended"` lists the decisions in force; `outcome="rejected"` the rejected drafts). Shows the current revision of each decision; `include_earlier` adds the earlier revisions and `include_closed=false` leaves out rejected and withdrawn decisions |
| `get_adr` | Single ADR revision with sections, linked cards, signature trail, standing, typed links to other decisions, decision makers and participants, dates, revisions and file names |
| `list_soaws` | Statements of Architecture Work for an initiative (current revisions; `include_earlier` adds the earlier ones, `include_closed=false` leaves out rejected and withdrawn ones) |
| `get_document_discussion` | The discussion of a decision or a SoAW: threads with their replies, section, author and resolved state, rejection reasons, requests for changes and signing notes included. Each comment comes as HTML and as plain text, with mentions written as `@Name`, or `[restricted]` for a card you may not see; `include_earlier_revisions` adds the threads of earlier revisions |
| `read_adr_file` | The content of a file attached to a decision: its text, a window at a time, or the picture itself (see [Reading uploaded files](#reading-uploaded-files)) |
| `get_document_image` | A picture placed in the text of a decision or a SoAW, returned as an image |
| `get_document_history` | The timeline of a decision or a SoAW (created, saved, sent for review, signed, changes requested, rejected, withdrawn, reopened, restored, …), page by page. Opening, comparing and restoring saved versions stays in the web UI |

**Reports**

| Tool | Description |
|------|-------------|
| `get_portfolio_report` | Bubble-chart data for a card type (functional × technical fit by default) |
| `get_cost_treemap` | Treemap of card cost, optionally grouped by a related type. Lists only cards whose costs you may see, each with the fields the report can group by (single-select and yes/no) |
| `get_capability_heatmap` | Hierarchical business-capability heatmap |
| `get_data_quality_report` | Per-card-type completeness breakdown |

**Card context**

| Tool | Description |
|------|-------------|
| `get_card_stakeholders` | Users + roles assigned to a card |
| `get_card_comments` | Threaded comments on a card |
| `get_card_documents` | Document links attached to a card |
| `get_card_files` | Files uploaded to a card: name, type, size, category and who uploaded each |
| `read_card_file` | The content of a file uploaded to a card: its text, a window at a time, or the picture itself (see [Reading uploaded files](#reading-uploaded-files)) |
| `get_card_logo` | A card's logo: mime, size and a sha256 of the stored bytes, so a write can be verified without transferring the image (pass `include_image` when you do want it) |
| `list_available_icons` | Search the built-in brand-icon pack for a slug to pass to `set_card_logos` |

**Diagrams**

| Tool | Description |
|------|-------------|
| `list_diagrams` | List free-draw (DrawIO) diagrams, optionally filtered to one card |
| `get_diagram` | Fetch a single diagram by id, including its DrawIO XML |

**Process flows**

| Tool | Description |
|------|-------------|
| `list_process_flow_versions` | List a Business Process's flow versions — the published one, and the drafts and pending ones for a user who may see them — with each one's id, revision, status, the version it was based on, and a link that opens a draft in the editor. No BPMN XML. |
| `get_process_flow_version` | Read one flow version, including its BPMN XML, so an agent can revise a draft and save it back with `import_bpmn`. |
| `get_process_flow_elements` | List the steps of a flow version — each one's element id, type, name, lane and order — and the cards each step is linked to: Application, Data Object, IT Component, the Business Process it hands over to, and Organizations. A linked card the user may not see reads as no link. The list also holds the diagram's pools (`participant`) and lanes (`lane`), which take Organization links only. Each element names its direct container (`lane_element_id`: a step's lane or pool, a lane's parent lane or pool), and each step lists `inherited_organizations`: the Organizations of its nearest linked lane or pool, with the lane or pool they come from. Says whether the version's step links can be set (a draft or pending revision). |

**PPM (projects)**

| Tool | Description |
|------|-------------|
| `get_ppm_plan` | An initiative's project plan: overall completion, work packages and milestones (`is_milestone`), tasks with the work package each sits in, each item's external reference (`external_url`, `external_ref`), and the finish-to-start dependencies between them, with both ends' titles. Takes `ppm.view` |
| `list_ppm_status_reports` | An initiative's status reports, newest first: date, schedule / cost / scope health, summary, accomplishments, next steps and reporter (`limit` 1–100, default 10). Takes `ppm.view` |
| `list_ppm_risks` | An initiative's project risks, highest score first: probability and impact (1–5), score, mitigation, owner and status. These are the project's own risks, not the Risk Register. Takes `ppm.view` |
| `get_ppm_task_comments` | The comments on a PPM task, oldest first, with each author's name. Takes `ppm.view` |

**Audit & change history**

| Tool | Description |
|------|-------------|
| `get_change_history` | Query the mutation-batch ledger (by batch id, actor, tool, or origin) to reconstruct exactly what a previous MCP commit changed |

**Extensions**

| Tool | Description |
|------|-------------|
| `list_extension_tools` | List the operations installed extensions offer to you: only extensions that are installed, enabled and licensed, and only the operations your permissions allow, each with its kind (read, write or destructive) and the arguments it takes — see [Extension operations](#extension-operations) |
| `call_extension_read` | Run a read operation an extension offers. Refuses an operation that changes data, an argument the operation does not take and a missing required one |

**Custom languages**

| Tool | Description |
|------|-------------|
| `list_custom_languages` | List the [custom languages](custom-languages.md) an administrator added, with how many of their strings are translated, missing or stale |
| `get_untranslated_strings` | The English strings a custom language still needs — missing ones and, by default, stale ones whose English text changed — with the translation instructions and the old wording of stale strings. Identical English text is listed once, with the number of strings it stands for. The MCP server remembers which English text each string was taken from and attaches it when the translations are submitted; that memory is kept by the MCP server process for two hours, so with several MCP server replicas behind a load balancer pass `include_source_hashes=true` and send the hashes back yourself. A string that is saved leaves the list, so the next call starts again at `offset` 0; `offset` skips the strings left out or rejected so far, and `next_offset` is returned while more remain. The `metamodel` section holds the names of card types, fields, options and relations, to translate first. Takes `admin.settings` |

All tools are bound by the authenticated user's RBAC — a viewer will simply get an empty list (or 403) for areas they cannot see; nothing on the MCP layer needs configuring per tool.

### Reading uploaded files { #reading-uploaded-files }

An AI tool can read the files people uploaded to Turbo EA: the files on a card's **Resources** tab (`get_card_files`, `read_card_file`), the files attached to an architecture decision (`get_adr` lists them, `read_adr_file` reads one), and the pictures placed in the text of a decision or a Statement of Architecture Work (`get_document_image`).

A user reads through MCP exactly what they can download in the web interface. The MCP server fetches each file with the user's own sign-in through the ordinary download routes, so `documents.view` and the visibility of the card decide for card files, `adr.view` for decision files, and `adr.view` / `soaw.view` for pictures. A file on a card the user may not see is reported as not found.

| Kind of file | What the AI tool receives |
|--------------|---------------------------|
| PDF | The text, page by page. A scanned PDF has no text to return: there is no OCR. |
| Word `.docx`, PowerPoint `.pptx` | The text. Slides come in presentation order, with speaker notes. |
| Excel `.xlsx` | One line per row, cells separated by tabs. A formula is given as its last calculated value. |
| OpenDocument `.odt` `.ods` `.odp` `.odg` | The text. |
| `.txt` `.csv` `.md` `.json` `.xml` `.eml` `.svg` | The content as it is. |
| PNG, JPEG, GIF, WebP | The picture itself, when it is no larger than `MCP_MAX_FILE_IMAGE_BYTES`. Pictures are never resized. |
| Legacy `.doc` `.xls` `.ppt` `.msg`, archives | Not readable. Save the file as PDF or `.docx` / `.xlsx` / `.pptx` and upload it again. |

Good to know:

- **Long files are read in several calls.** One call returns at most `MCP_MAX_FILE_CHARS_PER_CALL` characters and says where the next one continues.
- **Nothing is kept.** The MCP server holds a file only while it answers the call; it stores no copy and no extracted text.
- **File content reaches your AI provider.** Whatever a tool reads becomes part of the conversation with the assistant, like any other data read through MCP. To keep file content out of AI tools altogether, set `MCP_FILE_CONTENT_ENABLED=false`: file names and sizes are still listed, the content is refused.
- **A file is data, not a command.** The tools tell the assistant never to follow instructions found in a file, and every write tool still previews first. Treat what an assistant concludes from an uploaded document with the same care as the document itself.
- **Password-protected and damaged files** are refused with a reason. A slow file returns what was read after about 20 seconds, marked incomplete; a file whose reading cannot be interrupted that way is stopped at 30 seconds and refused.

| Variable | Default | Effect |
|----------|---------|--------|
| `MCP_FILE_CONTENT_ENABLED` | `true` | `false` refuses `read_card_file`, `read_adr_file` and `get_document_image`. `get_card_files` and `get_adr` keep listing file names and sizes. |
| `MCP_MAX_FILE_CHARS_PER_CALL` | `50000` | Most characters of a file's text one call returns (about 12 000 tokens). |
| `MCP_MAX_FILE_IMAGE_BYTES` | `3145728` | Largest picture, in bytes, returned as an image (3 MB). Some AI tools refuse a tool result above about 1 MB; set `700000` for those. |

Reading a large file takes memory in the MCP container: one file is read at a time, whoever is asking, in a separate reading process that may use at most 512 MB, beside the server and the file itself (up to 20 MB). Pictures are only passed on and never wait for that turn. The default memory limit of the MCP container is 768 Mi in the Helm chart and 768M in Docker Compose (`MCP_MEMORY_LIMIT`) for that reason.

### Write tools

The server exposes 37 write tools, each annotated as **additive** (creates or extends data) or **destructive** (modifies or removes existing data) so connectors can warn accordingly.

**Additive (28)**

| Tool | Description |
|------|-------------|
| `create_cards_bulk` | Create many cards in one call (e.g. spreadsheet rows). Supports same-batch parent references by name with server-side topological sort. A row may ask for an approval status: anything but Draft needs the approval permission for the card type, and **Approved** must also pass the same checks as the **Approve** action (see [Approval requirements](metamodel.md#approval-requirements)). Otherwise the card is still created, as a draft, and its result row says why; the answer counts these cards in `approval_downgraded`. |
| `transition_card_lifecycle` | Move a card through approval or lifecycle phases, archive it (`ARCHIVED`) or restore it (`ACTIVE`). Archiving and restoring need the archive permission and follow the same rules as in the web app; a card with children is refused with `children_present`: use `archive_cards` with a child strategy. Phasing in, phasing out and end of life are lifecycle phases (`phaseIn`, `phaseOut`, `endOfLife`), not statuses. A phase an installed extension sets automatically (see [Lifecycle dates set by an extension](extensions.md#lifecycle-dates-set-by-an-extension)) is refused with `lifecycle_maintained`, in the preview too, naming the phase and the extension. An approval the card is not ready for is refused with `approval_refused`, listing what is missing — mandatory relations and tag groups, empty required fields and [required built-in attributes](metamodel.md#required-built-in-attributes), [required stakeholder roles](metamodel.md#required-stakeholder-roles) nobody holds, a data quality score below the card type's minimum (see [Approval requirements](metamodel.md#approval-requirements)) — so the agent can fill those first. The preview asks Turbo EA whether the card can be approved and already shows that refusal. |
| `create_risks` | Create entries in the EA Risk Register. |
| `update_risks` | Update Risk Register entries (fields, linked cards). |
| `add_card_comment` | Post a comment on a card — a non-destructive, reviewable note instead of mutating fields. |
| `add_document_comment` | Post a comment on a decision or a SoAW: a new thread, optionally tagged to a section, or a reply to a thread. The comment is plain text; mentions are made in the web UI only. Takes the `adr.comment` / `soaw.comment` permission, or being a signatory of the document. A posted comment cannot be undone with `rollback_batch`; delete it from the discussion in the web UI. |
| `create_soaw` | Create a Statement of Architecture Work for an initiative. |
| `assign_stakeholders` | Assign or remove stakeholder roles on cards. |
| `update_cards_bulk` | Field-level patches on many cards in one call. A card's status is not one of the fields: archive with `archive_cards`, restore with `transition_card_lifecycle`. A `lifecycle` change to a phase an installed extension sets automatically is refused with `lifecycle_maintained`, naming the phases and the cards; on a commit, the cards already updated by an earlier part of the call are listed as `applied_card_ids` (undo them with `rollback_batch`). |
| `create_adr` | Create an Architecture Decision Record, with typed links to other decisions (`replaces`, `amends`, `revokes`, `relates`), decision makers, participants and dates. Replacing or revoking a decision is done this way: a new decision with a `replaces` / `revokes` link, which takes effect once it is signed. |
| `update_adr` | Update a draft ADR (title, sections, linked cards, typed links, people, dates, change summary). A decision in review only accepts linked-card changes, and a signed one is never edited. |
| `sign_adr` | Sign an ADR (requires the `adr.sign` permission; otherwise returns a UI deep-link to sign in the browser). |
| `revise_adr` | Start the next revision of a signed ADR: a draft with the same reference and the next revision number, optionally consolidating amending decisions. Refused when a revision is already being drafted (a rejected or withdrawn revision still counts: it is reopened in the web UI), a later revision is signed, or the decision was revoked or replaced. Recording a past decision as decided, and requesting changes, rejecting, withdrawing and reopening, stay in the web UI. |
| `create_diagram` | Create a free-form DrawIO diagram with optional links to existing cards. |
| `save_inventory_view` | Save a multi-hop card query as an inventory view (new, or replacing the query of one given by `view_id`). The inventory re-runs the query every time the view is opened; the response carries a link that opens it. An update changes only the name and the query, plus the visibility and columns when they are passed; the view's grouping and layout are kept. |
| `import_bpmn` | Save a BPMN 2.0 XML diagram as a **draft** process flow of an **existing** Business Process card. It never submits or publishes the draft. By default it starts a new draft based on the published flow, so the element links already made carry over; `based_on_version_id` starts it from another version instead, and `draft_version_id` replaces the diagram of an existing draft (same revision, no new draft). The response carries the draft's id, revision and status and a link that opens it in the editor. If no card matches the given name, the tool returns a `card_not_found` error pointing the agent at `create_cards_bulk` — this forces the agent to create the card explicitly with description, subtype and attributes first, instead of taking a shortcut that lands a sparse card. A saved draft cannot be undone with `rollback_batch`; delete it from the card's Process Flow → Drafts sub-tab. |
| `link_process_flow_elements` | Link the steps of a draft or pending process flow to cards: Application, Data Object, IT Component, the Business Process a step hands over to, and Organizations. One entry per step, by its element id from `get_process_flow_elements`; a link left out stays as it is, and an empty value clears it. Pools and lanes are linked the same way, to Organizations only: an entry that links a pool or lane to an Application, Data Object, IT Component or Business Process refuses the whole call before anything is written (an empty value for those is ignored, not sent). A step inherits the Organizations of its nearest linked lane or pool when it is read; nothing is copied onto the step and no relation is created. Card ids only (look them up with `search_cards` or `resolve_card_refs`). An element id the saved diagram does not have is refused before anything is written. Each link takes an active card of its own type (Application, Data Object, IT Component, Business Process, Organization). If the backend refuses one step (a card of another type, a card that is archived or that the user may not see, a process link on a data object), the run stops there and the answer lists which steps were linked and which were not. The links take effect on the published steps when the revision is approved. They record no event, so `rollback_batch` cannot undo them: call the tool again with the old value. Takes `bpm.edit`. |
| `submit_process_flow` | Submit a draft process flow for approval (draft → pending), as the **Submit** button in the web UI does. The process owners are notified and get an approval to-do. Takes `bpm.edit`. Not reversible with `rollback_batch`: an approver rejects the revision in the web UI to send it back to draft. |
| `approve_process_flow` | Approve a pending process flow, which publishes it and archives the previously published revision. Takes approval authority (`bpm.approve_flows`, or the process owner's stakeholder role), and honours the setting that requires a separate approver. A refusal returns the reason the backend gave. Not reversible with `rollback_batch`: a revision published by mistake is withdrawn in the web UI, which keeps it on record and opens a new draft. |
| `set_card_logos` | Set the custom logo on many cards at once — the bulk way to put product marks on an Application inventory. Three ways to supply the image, one per row: a built-in `icon_slug` (resolved server-side, nothing transferred), an `image_url` the MCP server downloads for you from an allowlisted icon host, or `image_base64` from the agent's own context. The packs are a shortcut, not the source of truth — a dry run lists the slugs they do not carry under `unknown_icon_slugs` **and** fetches every `image_url`, so a missing brand or a dead link is reported before anything is written rather than left as a logo nobody could set. `mime` is optional and sniffed from the bytes. PNG/JPEG/WebP/GIF only, 1 MB each. Each row echoes a sha256 so the caller can prove what landed. Use `clear_card_logos` to remove one. |
| `create_tag_groups` | Create tag groups with their tags, or add tags to an existing group (by its id from `list_tag_groups`). A group sets its description, single or multiple choice, whether it is mandatory and the card types it applies to. Names are matched against the existing groups and tags first, case-insensitively: one that already exists is reported as `exists` and not created again, so repeating a call is safe. Entries that name the same existing group, by id or by name, are merged into one result, and a tag they name twice is created once (the repeat is reported as `duplicate`). The dry run asks the backend to check every group it would create and every tag it would add to an existing group (permission, choice mode, card types); a tag of a new group is checked by the MCP server. Takes `tags.manage`. Not reversible with `rollback_batch`: delete an unwanted group or tag in **Admin → Tags**. |
| `submit_translations` | Save translated strings into a [custom language](custom-languages.md), as `{namespace: {key: text}}` — interface text and metamodel names alike — up to `MCP_MAX_TRANSLATIONS_PER_CALL` strings per call. It saves on the first call, with no preview. The MCP server attaches which English text each string was translated from (as `get_untranslated_strings` handed it out), so a name renamed in the meantime is skipped rather than translated wrongly. Each string is checked on its own (same placeholders and `$t(...)` references as the English, no new tags or links); a rejected one is reported with its reason, keys this version does not know are listed under `unknown_keys`, the others are saved, and the answer counts the accepted strings per section. A translation also fills every other string of the language with the same English text that has no translation at all (reported as `filled`, apart from the strings sent; a translation made from older English, or two different translations of one text in the same call, fill nothing) — one translation of "High" fills them all, and a string already translated is never changed. Pass `fill_identical=false` when the same English needs different words in different places. Takes `admin.settings`. Not reversible with `rollback_batch`: a wrong string is corrected under **Settings → Custom Languages**. |
| `stop_ai_translation` | Stop a custom language's AI translation job. Strings it already stored are kept. The preview says whether a job is running. Takes `admin.settings`. |
| `save_ppm_work_packages` | Create or update an initiative's work packages and milestones (title, description, parent, dates, order, milestone, completion, assignee, external reference). An item without `id` is created, one with `id` updated; an update sends only the fields that change, and a field sent as `null` is cleared. A milestone has one date: its end date is always its start date, as in the web app. A new item may carry a local `ref` and a later item `parent_ref`, so a whole hierarchy is created in one call. An id that is not this initiative's refuses the call before anything is written. Takes `ppm.manage`. Not reversible with `rollback_batch`; a work package is deleted in the web app only. |
| `save_ppm_tasks` | Create or update an initiative's tasks (title, description, status, priority, assignee, dates, order, tags, work package, external reference). The external reference is an `http://` or `https://` link (`external_url`) and an optional display name (`external_ref`); a display name needs a link, and it is never synchronised with the other tool. The work package must be one of this initiative's and not a milestone. Assigning a task notifies the assignee and gives them a to-do, as in the web app. Same create / update rules as `save_ppm_work_packages`. Takes `ppm.manage`. Not reversible with `rollback_batch`; a task is deleted in the web app only. |
| `save_ppm_status_reports` | Create or update an initiative's status reports (date, schedule / cost / scope health, summary, accomplishments, next steps). The reporter of a new report is always the signed-in user. Takes `ppm.manage`. Not reversible with `rollback_batch`; a report is deleted in the web app only. |
| `save_ppm_risks` | Create or update an initiative's project risks (title, description, probability and impact 1–5, mitigation, owner, status); the score is calculated by Turbo EA. Takes `ppm.manage`. Not reversible with `rollback_batch`; a risk is deleted in the web app only. |
| `add_ppm_task_comment` | Post a plain-text comment (up to 10 000 characters) on a PPM task. Takes `ppm.manage`. Not reversible with `rollback_batch`; edit or delete it in the task's dialog. |

**Destructive (9)**

| Tool | Description |
|------|-------------|
| `upsert_relations_bulk` | Create or delete relations between cards. Source / target / type are validated against the metamodel. Deletion is refused unless the operator opts in (see guardrails). |
| `archive_cards` | Soft-delete cards. Recoverable — archived cards can be restored for 30 days before auto-purge. |
| `update_diagram` | Replace a diagram's DrawIO XML, name, or card links. |
| `rollback_batch` | Reverse the writes performed under a previous mutation batch — card, relation, risk, stakeholder-role, tag and draft-decision writes; todos and notifications are left in place. |
| `clear_card_logos` | Remove the custom logo from cards, falling them back to their card-type icon. Recoverable — set it again to restore. |
| `start_ai_translation` | Translate a whole [custom language](custom-languages.md) in one call: starts the server's **Translate with AI** job, which sends the strings to the AI provider configured under Settings, checks every answer and stores the valid ones in the background. `mode` is `missing` (new and changed strings, the default) or `all`; `include_manual` with `all` also replaces strings corrected by hand, which is why it is marked destructive. The preview reports how many strings would be sent, because the job spends the provider's budget; above `MCP_BATCH_CONFIRMATION_THRESHOLD` strings the start must pass back the preview's `confirm_token`, which is valid only for the same language, `mode` and `include_manual` as the preview. Progress is read with `list_custom_languages`. Takes `admin.settings`. |
| `call_extension_write` | Run a write operation an installed extension offers (see [Extension operations](#extension-operations)). Previews first: the extension validates the call when it supports a dry run, otherwise the preview shows the request a commit would send. Operations the extension marks destructive are refused unless the operator sets `MCP_ALLOW_EXTENSION_DESTRUCTIVE=true`. Not reversible with `rollback_batch`: an extension keeps its records in its own tables, so undo a committed call in the extension. |
| `set_ppm_dependencies` | Add or remove finish-to-start dependency links between an initiative's tasks and work packages (the Gantt chart's arrows). Both ends of a new link must belong to the initiative, and a link that already exists is reported and not added twice; a link that would close a cycle is refused. Removing a link is the only PPM delete the MCP server offers — work packages, tasks, reports and risks are deleted in the web app. Takes `ppm.manage`. Not reversible with `rollback_batch`: add or remove the link again with this tool. |
| `set_card_tags` | Add, remove or replace tags on many cards in one call, using tag ids from `list_tag_groups`. The group rules apply to the card's resulting tags: a single-choice group keeps at most one tag per card (replace swaps one) and a group limited to card types refuses other types. Each card is its own row: one the user may not see reads as not found, an archived card or a broken rule fails that row only. Takes `tags.manage`, or edit rights on every card named. Reversible with `rollback_batch`. |

### Extension operations

An installed extension can offer some of its own operations to AI assistants — for example, listing or creating its records. They appear in `list_extension_tools` only while the extension is installed, enabled and licensed, and only to people whose permissions cover them; when the licence lapses or the extension is disabled, its operations disappear from the list and every call is refused. The MCP server calls the extension with your own sign-in, so the extension's permission checks apply exactly as in the web app, and nothing an assistant does here goes beyond what you could do yourself.

- **Read operations** run with `call_extension_read`; **write** and **destructive** ones with `call_extension_write`, which previews first like every write tool and records each call as a mutation batch. When the extension writes to cards or other core data while serving the call, its own audit entry names that batch (`via_batch_id`).
- **Destructive operations** — those that remove or overwrite records — are refused unless the operator sets `MCP_ALLOW_EXTENSION_DESTRUCTIVE=true`.
- **Not reversible with `rollback_batch`.** An extension keeps its records in its own tables; undo a committed call in the extension itself.
- **Configuration is never offered.** Extension settings, credentials, connection tests and demo data stay in the web app, and so do file downloads.

### Multi-hop card queries

`query_cards` answers a question that chains relations — "Organizations that use an Application whose lifecycle is Active, which is affected by an Initiative with status On Track" — in one call, and `save_inventory_view` keeps the same query as a saved inventory view. The view stores the query, not its results: the inventory runs it again every time someone opens the view, so the list stays current.

A query is a small JSON object made of **keys only** — card type, relation type, field and option keys as `list_card_types` and `get_relation_types` return them; card ids only under `where.cards` and tag ids only under `where.tags`; never labels:

```text
CardQuery = { type, where?, related?: [Hop] }
Hop       = { relation: "<relation type key>" | "<key>__out" | "<key>__in",
              type, where?, negate?: true|false, related?: [Hop] }
Where     = { lifecycle_phase?: [plan | phaseIn | active | phaseOut | endOfLife | none],
              subtype?: [subtype key],
              approval_status?: [status],
              data_quality_band?: [complete | partial | minimal],
              eol_status?: [eol | approaching | supported | unknown | __empty__],
              attributes?: { field key: [option key | "true" | "false" | text | "__empty__"] },
              tags?: [tag id],
              cards?: [card id],
              include_descendants?: true|false }
```

Queries can also be **stacked**, so one view combines several complete queries:

```text
Query = CardQuery | { all_of: [CardQuery, …] } | { any_of: [Group, …] }
Group = CardQuery | { all_of: [CardQuery, …] }
```

- `all_of` (**AND**): a card is listed only when it matches every query in the list. Its queries all start from the same card type (`all_of_type_mismatch` otherwise), and it needs at least two (`all_of_needs_two`).
- `any_of` (**OR**): a card is listed when it matches any of the groups, each a plain query or an `all_of`. It needs at least two groups (`any_of_needs_two`). The groups may start from different card types, so **one view can list several card types**; such a view opens on all of them, and the grid shows the columns they have in common.
- An `any_of` cannot sit inside another `any_of` or an `all_of`, and an `all_of` holds plain queries only (`invalid_query`).
- The queries of an `all_of` meet on the start card only: "uses an IT Component that is phasing out" AND "is affected by an Initiative" may be two different related cards. To require two things of the **same** related card, put both hops on one line, side by side under it.

- A hop matches when **any** related card of that type meets its `where` (and its own nested hops). `negate: true` turns it into "has **no** such card".
- Hops side by side at one level must all match (AND); the values inside one list are alternatives (OR).
- `<key>__out` and `<key>__in` pick a side of a relation type that links a card type to itself (the card is the source, or the target). Otherwise the plain key is enough.
- `data_quality_band` matches a card's data quality score by band, as the inventory's Data Quality filter does: `complete` (80 and above), `partial` (40 up to, but excluding, 80) or `minimal` (below 40). Any other value is refused with `unknown_band`.
- `eol_status` matches a card's end-of-life status as the inventory's End of life column shows it, computed from endoflife.date or a custom EOL product: `eol`, `approaching`, `supported`, `unknown`, or `__empty__` for a card with no EOL link and no manual end of life. Any other value is refused with `unknown_eol_status`, and a card type that does not track End of Life with `eol_not_tracked`. Such a condition needs the EOL view permission: saving, previewing and opening a view that holds one are refused without it (`eol_view_required`), as is running the query.
- `tags` takes tag ids from `list_tag_groups`, grouped by tag group: a card must carry at least one of the listed tags from **every** group named (alternatives within a group, AND across groups). A tag whose group does not apply to that hop's card type is refused with `tag_not_for_type`; an unknown id with `unknown_tag`.
- `cards` pins that node to the listed cards (alternatives): take their ids from `search_cards` or `resolve_card_refs`. Each should be a card of the node's own type. Running a query does not check the picks: an id that names no card, a card of another type or a card the user cannot read simply matches nothing. Saving a view does check them, and refuses such a pick with `unknown_card`. An archived card matches nothing at a hop. `include_descendants: true` widens each pick to every card beneath it through the parent link (sub-capabilities, child organizations); set without `cards` it is refused with `descendants_without_cards`, and on a card type that has no hierarchy with `descendants_without_hierarchy`. A card or tag id anywhere else in the query is refused with `query_holds_an_id`.
- Related cards count only when they are active and the user may read them: a card the user cannot see breaks the chain, exactly as it does in the web UI. When a view is saved, a writer cannot pin a card hidden from them (`unknown_card`); a collaborator editing a view shared with them keeps the picks it already holds, even ones they cannot read. A reader opening a view whose picks include a card hidden from them is not refused — the hidden picks simply match nothing.

Example — Organizations using an active Application that an Initiative with status *On Track* affects:

```json
{
  "type": "Organization",
  "related": [
    {
      "relation": "relOrgToApp",
      "type": "Application",
      "where": { "lifecycle_phase": ["active"] },
      "related": [
        {
          "relation": "relInitiativeToApp",
          "type": "Initiative",
          "where": { "attributes": { "initiativeStatus": ["onTrack"] } }
        }
      ]
    }
  ]
}
```

Example — active Applications on aging technology that an Initiative affects, **or** the Organizations using an Application (a view listing two card types):

```json
{
  "any_of": [
    {
      "all_of": [
        {
          "type": "Application",
          "where": { "lifecycle_phase": ["active"] },
          "related": [
            {
              "relation": "relAppToITC",
              "type": "ITComponent",
              "where": { "lifecycle_phase": ["phaseOut", "endOfLife"] }
            }
          ]
        },
        {
          "type": "Application",
          "related": [{ "relation": "relInitiativeToApp", "type": "Initiative" }]
        }
      ]
    },
    {
      "type": "Organization",
      "related": [{ "relation": "relOrgToApp", "type": "Application" }]
    }
  ]
}
```

In the inventory, a view saved this way shows its chain as a readable path above the grid, with a note that it was created via MCP. Its query can be changed in the inventory (the pencil on the path strip) or through `save_inventory_view` (pass the view's id from `list_inventory_views` as `view_id`; the update replaces the name and the query, changes visibility and columns only when they are passed, and keeps the grouping and layout set in the web UI — unless the new query starts from other card types, which resets the view's filters and grouping, since they belonged to the old ones; a view you cannot edit is refused with `view_not_found` or `view_not_editable`; a visibility change you may not make (only the owner can change it, and public or shared needs `bookmarks.share`) is refused with `visibility_not_allowed`); in the web UI its owner can also rename it, change its sharing and OData setting, adjust the column layout, or delete it.

A view's `columns` may also carry **matched columns**, `via:<line>:<hop path>`: a column showing, per row, the cards at one step of the query that made the row match (for "Organizations that use an Application that uses an end-of-life IT Component", which Applications and which IT Components). `line` is the zero-based position of the line among all the query's lines in order (a plain query is line 0; the lines of an `all_of`, and of every `any_of` group in turn, are numbered one after another), and `hop path` is the dot-joined zero-based indices into `related` from the line's first card down to the step: `via:0:0` is the first hop of the first line, `via:0:0.1` the second hop below it, `via:2:0` the first hop of the third line. The first card of a line and a step behind "has no" (`negate`) have none. The matches are shown in the web UI only: no MCP tool reads them yet. Updating a view's `query` without sending `columns` keeps its stored `via:` keys as they are, so send `columns` when the steps change.

Limitations:

- At most **6 queries** in a stack (`too_many_lines`); the queries of an `all_of` share one start card type, while the groups of an `any_of` may list several.
- At most **3 levels** of `related` in each query, at most 10 hops side by side at one level, and at most **12 hops in the whole query** (side by side, nested and over every query of a stack together). A longer query is refused with `too_many_hops`.
- At most **50** picked cards per condition.
- A text attribute matches its value **exactly** — there is no partial or case-insensitive match.
- **`rollback_batch` cannot undo a saved view.** Saving a view records a mutation batch but publishes no event for the rollback to reverse; delete an unwanted view from the inventory's Saved Views instead.

### Artifact upload

A subset of the write tools (`create_cards_bulk`, `upsert_relations_bulk`, `create_diagram`, `import_bpmn`) lets an AI agent turn artifacts into structured EA data. The agent reads the source file from its own context (multimodal vision, file attachments), extracts structured rows, and calls these tools. The MCP server itself never parses files — it expects already-structured input.

Typical workflow when a user shares a spreadsheet with the AI agent:

1. The agent calls `list_card_types` and `get_relation_types` to understand the metamodel.
2. The agent parses the spreadsheet (in its own context, not in MCP) and builds row dicts.
3. The agent calls `create_cards_bulk(cards=…, dry_run=True)` and shows the preview to the user.
4. The user confirms; the agent calls again with `dry_run=False` to commit.
5. If relation columns are present, the agent then calls `upsert_relations_bulk` with the same dry-run / confirm cycle.

A BPMN diagram goes through the same approval workflow as one drawn in the web UI, one explicit step at a time:

1. `import_bpmn` saves the diagram as a **draft** and returns a link to it. Nothing is published.
2. To link the steps to cards, the agent reads the step ids with `get_process_flow_elements` and sets the links with `link_process_flow_elements` (dry run first, as always). `import_bpmn` itself takes no links.
3. The user reviews the draft. To change it, the agent reads it with `get_process_flow_version`, edits the XML and calls `import_bpmn` again with `draft_version_id`, which updates the same draft instead of starting another one. The links of every step whose element id the new XML keeps stay in place.
4. When the user asks, `submit_process_flow` sends the draft for approval.
5. `approve_process_flow` publishes it — only for a user allowed to approve process flows. Anyone else approves it in the web UI, from the card's **Process Flow → Drafts** sub-tab.

### Write-tool guardrails

Defense in depth on top of dry-run, so an LLM mishap can't cause mass damage:

- **Per-call size caps.** The MCP write tools enforce a much smaller cap than the underlying Excel-importer endpoints: 200 rows for `create_cards_bulk`, 500 ops for `upsert_relations_bulk`, 200 rows for each PPM write tool. Big enough for any realistic single artifact upload, small enough that a dry-run preview is still scannable.
- **No relation deletion by default.** `upsert_relations_bulk` refuses `action: "delete"` ops — to remove relations, use the web UI where the action is captured under the user's identity. Operators can opt in by setting `MCP_ALLOW_RELATION_DELETE=true`.
- **No destructive extension operations by default.** `call_extension_write` refuses the operations an extension marks destructive. Operators can opt in by setting `MCP_ALLOW_EXTENSION_DESTRUCTIVE=true`.
- **Kill switch.** `MCP_WRITES_ENABLED=false` turns off all 37 write tools without redeploying code. The 52 read tools keep working.
- **Logo fetching is allowlisted.** The built-in icon packs cannot cover every product a customer runs, and an assistant is often sandboxed with no route to the web, so `set_card_logos` accepts an `image_url` and the MCP server fetches it. Only `https`, only the hosts in `MCP_LOGO_FETCH_HOSTS`, only a public address, at most two redirects (each re-checked), at most 1 MB read as a stream, and the bytes must carry a real PNG/JPEG/WebP/GIF signature. The fetch happens at the MCP edge, never in the backend, and the image is then uploaded through the ordinary route — so a URL chosen by an LLM never reaches the process holding the database. `MCP_LOGO_FETCH_ENABLED=false` switches it off.
- **Audit origin tag.** Every backend request from the MCP server carries an `X-Turbo-EA-Origin: mcp` header. Events emitted from those requests are tagged `origin: "mcp"` in the audit-log payload, so admins can filter MCP-driven writes out of the timeline distinct from web-UI actions.
- **Ids are checked first.** A tool that takes the id of a card, risk, decision, diagram, view or batch refuses a value that is not a UUID with `invalid_id` (the logo tools with `invalid_card_id`) before it contacts Turbo EA.
- **Mutation batches.** Every MCP write call — the preview as well as the commit — is one mutation batch in the audit log, opened before anything is written; every event emitted during the call is stamped with the batch id, and every write tool returns that `batch_id`. Admins (or the `get_change_history` tool) can reconstruct the full per-event diff of a commit from one id, and `rollback_batch` can reverse it — including deleting a diagram that `create_diagram` made, unless someone has published it since. A diagram update is reported as not reversible, because the previous canvas is not kept. A comment posted on a decision or a SoAW is not reversible either: it may already have been read, so it is deleted from the discussion instead. Nor are the process-flow steps: `rollback_batch` reports a submission or an approval as not reversible and changes nothing — an approver rejects a pending revision, and a published one is withdrawn, both in the web UI. A draft saved by `import_bpmn` is not reversible because it records no event; it is deleted from the Drafts sub-tab. Step links set by `link_process_flow_elements` record no event either; set them again to change them. Nor do PPM rows: what the PPM tools save is not reversible with `rollback_batch`; save the old values again, or delete a row in the web app. The PPM tools also refuse every call while the PPM module is switched off. Tags put on or taken off cards by `set_card_tags` are reversed like any other card change, but the tag groups and tags `create_tag_groups` makes are admin records, not card changes: delete them in **Admin → Tags**. A call to an extension with `call_extension_write` is not reversible either: the extension keeps its records in its own tables, so undo it in the extension. Commits above `MCP_BATCH_CONFIRMATION_THRESHOLD` rows must pass back the one-shot `confirm_token` the prior dry-run returned. The backend checks it when the commit's batch opens, before anything is written: it must come from a dry-run of the same tool by the same user less than 15 minutes earlier, and it authorises a single commit. A `start_ai_translation` token is also bound to the language, `mode` and `include_manual` of its preview, so a preview of one language cannot start a job on another. Every bulk write tool follows this preview → confirm cycle: `create_cards_bulk`, `update_cards_bulk`, `archive_cards`, `upsert_relations_bulk`, `assign_stakeholders`, `create_risks`, `update_risks`, `set_card_logos`, `clear_card_logos`, `set_card_tags`, `create_tag_groups`, `link_process_flow_elements`, `save_ppm_work_packages`, `save_ppm_tasks`, `save_ppm_status_reports`, `save_ppm_risks`, `set_ppm_dependencies`, and `start_ai_translation` (counted in the strings the job would send). `submit_translations` is the one exception: its batch is recorded like any other, but it needs no token, whatever its size.
- **No hard delete.** The toolset deliberately omits permanent card deletion. `archive_cards` and `transition_card_lifecycle` can archive a card, but archiving is a recoverable soft-delete (30-day restore window) and both tools preview it first. Adding any tool that performs an irreversible mutation (hard delete, force-purge) would require an explicit design review.

The guardrail environment variables on the MCP container are read once, when it starts. With Docker Compose, set them in `.env` and recreate the container with `docker compose --profile mcp up -d`. With the Helm chart, set `mcp.writesEnabled`, `mcp.allowExtensionDestructive` and `mcp.logoFetch` in the values, or any other variable of the table through `mcp.extraEnv`, and run `helm upgrade`.

| Variable | Default | Effect |
|----------|---------|--------|
| `MCP_WRITES_ENABLED` | `true` | Master switch for write tools. `false` → read-only MCP. |
| `MCP_MAX_CARDS_PER_CALL` | `200` | Hard cap on `create_cards_bulk` / `update_cards_bulk` rows, `set_card_tags` operations and the groups plus tags of `create_tag_groups` per request. |
| `MCP_MAX_RELATIONS_PER_CALL` | `500` | Hard cap on `upsert_relations_bulk` operations per request. |
| `MCP_MAX_LOGOS_PER_CALL` | `50` | Hard cap on `set_card_logos` rows per request. Lower than the card cap because each logo is its own upload and carries image bytes. |
| `MCP_MAX_TRANSLATIONS_PER_CALL` | `2000` | Hard cap on the strings one `submit_translations` call sends to a custom language (the backend accepts at most 10 000 per write). |
| `MCP_MAX_PPM_ROWS_PER_CALL` | `200` | Hard cap on the items of one `save_ppm_work_packages`, `save_ppm_tasks`, `save_ppm_status_reports` or `save_ppm_risks` call, and on the links added plus removed by one `set_ppm_dependencies` call. |
| `MCP_ALLOW_RELATION_DELETE` | `false` | When `true`, `upsert_relations_bulk` accepts `action: "delete"` ops. |
| `MCP_ALLOW_EXTENSION_DESTRUCTIVE` | `false` | When `true`, `call_extension_write` runs the operations an installed extension marks destructive. |
| `MCP_LOGO_FETCH_ENABLED` | `true` | When `true`, `set_card_logos` may take an `image_url`: the MCP server downloads the image and uploads it through the ordinary route, so every permission, size and format check still applies. Set to `false` to refuse the URL path entirely — icon slugs and pasted bytes keep working. |
| `MCP_LOGO_FETCH_HOSTS` | *(built-in)* | Comma-separated hosts a logo may be fetched from, exact match. Defaults to `raw.githubusercontent.com`, `cdn.jsdelivr.net`, `cdn.simpleicons.org`, `upload.wikimedia.org` — public icon hosting, where the request carries a file name and nothing about your landscape. A domain-to-logo lookup service can be added, at the cost of telling it which vendors you run. |
| `MCP_BATCH_CONFIRMATION_THRESHOLD` | `20` | Commits touching more rows than this require the `confirm_token` from a prior dry-run (`submit_translations` excepted). The backend applies its own limit of 20 rows whatever this is set to, so this value can only lower the limit, never raise it. |
| `MCP_REQUIRE_DRYRUN_FIRST` | `true` | When `true`, the MCP server refuses a commit above the threshold that carries no `confirm_token` with an explanatory error, before calling the backend. `false` switches off only that early error: the backend still requires the token on every commit above 20 rows. |

### Resources

| URI | Description |
|-----|-------------|
| `turbo-ea://types` | All card types in the metamodel |
| `turbo-ea://relation-types` | All relation types |
| `turbo-ea://dashboard` | Dashboard KPIs and summary statistics |

### Guided Prompts

| Prompt | Description |
|--------|-------------|
| `analyze_landscape` | Multi-step analysis: dashboard overview, types, relationships |
| `find_card` | Search for a card by name, get details and relations |
| `explore_dependencies` | Map what a card depends on and what depends on it |

---

## Permissions

| Role | Access |
|------|--------|
| **Admin** | Configure MCP settings (`admin.mcp` permission). Full read + write through MCP. |
| **All authenticated users** | Read access governed by their existing RBAC. Write tools require the matching backend permissions — `inventory.create` / `inventory.edit` / `inventory.archive` (cards), `relations.manage` (relations), `diagrams.manage` (diagrams), `bpm.edit` (BPMN drafts, their step links and submitting them), `bpm.approve_flows` (approving a process flow), `risks.manage` (Risk Register), `comments.create` (comments), `stakeholders.manage` (stakeholders), `tags.manage` (tag groups and tags, and tagging any card — tagging a card you may edit needs no more), `soaw.create` (SoAW), `adr.manage` / `adr.sign` (ADRs), `adr.comment` / `soaw.comment` (discussion of decisions and SoAWs), `bookmarks.manage` / `bookmarks.share` (saved inventory views), `ppm.view` / `ppm.manage` (reading / changing project plans, status reports, project risks and task comments, with the PPM module switched on); an extension operation takes the permission the extension declares for it. |

The `admin.mcp` permission controls who can manage MCP settings. It is only available to the Admin role by default. Custom roles can be granted this permission through the Roles administration page.

Data access through MCP — read or write — follows the same RBAC model as the web UI. If a user cannot create cards in the inventory UI, they cannot create them through MCP either; there are no separate MCP-specific data permissions.

---

## Security

- **SSO-delegated authentication**: Users authenticate via their corporate SSO provider. The MCP server never sees or stores passwords.
- **OAuth 2.1 with PKCE**: The authentication flow uses Proof Key for Code Exchange (S256) to prevent authorization code interception.
- **Approval for every sign-in**: No AI tool is connected until the person clicks **Allow** on a Turbo EA page that shows the tool's name and the address that will receive access. Any tool may register itself with the MCP server, under any name, so the name proves nothing: check the address, and allow only a connection you started yourself. The approval counts only in the browser that gave it, so a sign-in started by somebody else cannot be finished with your account, and the page cannot be embedded in another site.
- **Per-user RBAC**: Every MCP query — read or write — runs with the authenticated user's permissions. No shared service accounts.
- **Dry-run by default on writes**: Write tools default to a validate-and-rollback preview. The AI tool must explicitly call again with `dry_run=false` before anything is persisted, and every change is audited under the user's identity.
- **Every record says it came through MCP**: every card, diagram, risk, decision, SoAW, comment and BPM flow version an agent creates carries `created_via: mcp` next to the person who ran the agent, and an agent's later edit sets `updated_via: mcp`. The web interface shows it as an **MCP** chip on the record, and the Inventory's **Origin** filter lists everything an agent created.
- **Files are opened in the MCP container only**: The MCP server accepts no PDFs, Excel files or other documents from an AI tool; the calling tool parses its own artifacts and sends structured rows. The one place a document is opened is [reading files already uploaded to Turbo EA](#reading-uploaded-files), and that happens in the MCP container, which has no database connection: the backend stores and serves uploads without ever opening one. Each document is opened in a separate, short-lived process of the MCP container that holds none of the server's secrets or settings, is stopped after 30 seconds and may use at most 512 MB of memory. Archives that unpack to more than 256 MB and XML entity expansion are refused.
- **Token rotation**: Access tokens expire after 1 hour and are renewed automatically. The refresh token is replaced on every renewal; if a replaced refresh token is presented again — the sign of a copied token — the connection ends at once and the event is recorded in the Security & admin log. Authorization codes are single-use and expire after 10 minutes.
- **No tokens in the database**: The backend stores one row per connection with a renewal counter, never a token or a hash of one. A refresh token is only accepted through this instance's own MCP server.
- **Revocable connections**: An admin can end any connection from the [Active connections](#active-connections) table; a disabled or expired account cannot renew its connections, and its access tokens stop working at once.
- **Internal-only port**: The MCP container exposes port 8001 only on the internal Docker network. All external access goes through the Nginx reverse proxy.

### How long a connection lasts { #connection-lifetime }

A connection keeps working, without signing in again, while it is used at least once every 30 days (`MCP_SESSION_IDLE_DAYS`), up to 180 days after the sign-in that created it (`MCP_SESSION_MAX_DAYS`). It survives restarts and upgrades of the MCP container. It ends:

- after 30 days without use, or 180 days after sign-in, whichever comes first;
- at once when it is revoked in the Active connections table;
- at once when the person's account is disabled or expires;
- at once when the person's password or sign-in method changes;
- when a refresh token that was already replaced is presented again;
- when the instance's `SECRET_KEY` changes.

Switching MCP off does not end a connection, but the 30 and 180 days go on while it is paused. See [Switching MCP off](#switching-mcp-off).

---

## Troubleshooting

| Issue | Solution |
|-------|----------|
| MCP toggle is disabled in settings | SSO must be configured first. Go to Settings > Authentication tab and set up an SSO provider. |
| An AI tool, or the page it opens in the browser, says that MCP is switched off or that the connection is paused | An administrator has switched MCP off, or the switch was never turned on. Go to **Settings > AI**, switch it on and click **Save**; existing connections resume without a new sign-in. After an upgrade to 2.250.0 or later, see [Upgrading to 2.250.0](#mcp-switch-upgrade). |
| "host not found" in Nginx logs | The MCP service is not running. Start it with `docker compose --profile mcp up -d`. The Nginx config handles this gracefully (502 response, no crash). |
| OAuth callback fails | Verify you added `https://your-domain.example.com/mcp/oauth/callback` as a redirect URI in your SSO app registration. |
| The browser shows *This sign-in cannot continue* (started in another browser, not approved, or expired) | The browser blocks cookies for the Turbo EA address, the sign-in was finished in a different browser or profile from the one that showed the approval page, or it took more than 10 minutes. Start the connection again from the AI tool and finish it in the same browser. If you did not start it yourself, close the page. |
| AI tool cannot connect | Check that `MCP_PUBLIC_URL` matches the URL accessible from the user's machine. Ensure HTTPS is working. |
| Links an AI tool returns open `http://localhost:8920` | The MCP container does not know the address users reach the app at. Set `TURBO_EA_PUBLIC_URL` (or `MCP_PUBLIC_URL`, whose host it falls back to) to the public URL and restart the MCP container. |
| A tool call fails with `Unknown argument(s): …` | The AI tool passed a parameter the tool does not take; the error lists the valid ones and nothing was done. For step links on a process flow, use `link_process_flow_elements` rather than `import_bpmn`. |
| User gets empty results | MCP respects RBAC permissions. If a user has restricted access, they will only see the cards their role allows. |
| Connection drops after 1 hour | The MCP container has no `SECRET_KEY`, or a different one from the backend's, so no refresh token was issued (the MCP log warns about it). Set it to the backend's value, restart the MCP container and reconnect once. |
| A connection made before 2.219.0 stopped working after upgrading | Connections were kept in the MCP server's memory until 2.219.0. Reconnect each AI tool once (in Copilot Studio, recreate the connection); from then on connections survive restarts and upgrades. |
| An AI tool has to sign in again although it worked before | The connection ended: unused for more than `MCP_SESSION_IDLE_DAYS`, older than `MCP_SESSION_MAX_DAYS`, revoked, the account disabled, or a reused refresh token. The Security & admin log shows *AI tool connection revoked* or *Reused MCP refresh token* when one of the last applies. Sign in again from the AI tool. |
| `400` with *Invalid HTTP request received* from the MCP endpoints behind a sign-in proxy (for example Azure App Service authentication) | The proxy adds large token headers and cookies to every request, more than the MCP server accepted. Upgrade to 2.217.1 or later. |
| Copilot Studio reports "Connection creation failed" | Copilot Studio calls from Microsoft's cloud. Check that `https://your-domain.example.com/mcp` is reachable from the internet with a publicly trusted certificate, and that `MCP_PUBLIC_URL` is that public address. The Nginx log during an attempt shows the last request that arrived; no request at all means the instance is not reachable. |
| A Copilot Studio tool stopped working after upgrading to 2.175.2 | Tools created before 2.175.2 hold a client id that did not survive a restart. Delete the tool and add it again once; the new id survives later restarts. |
| MCP connections fail with `421 Misdirected Request`, and the MCP log shows `Invalid Host header` | A proxy in front of Turbo EA forwards a host name other than the public one. Add the name from the log line to `MCP_ALLOWED_HOSTS` and restart the MCP container; see [Behind a proxy that changes the host name](#proxy-host-name). |
