# Changelog

All notable changes to Turbo EA are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/).

## [2.251.0] - 2027-01-02

### Added
- On a card's Resources tab, document links and file attachments are grouped by link type or category, in the order set by your administrator.
- A sort menu for document links and one for file attachments (name, newest first, oldest first); your browser remembers each choice.
- Each document link shows its site, the date it was added and who added it; each file now also shows the date it was uploaded.

### Fixed
- Document links on a card keep a stable order instead of sometimes moving after an edit.

## [2.250.4] - 2027-01-01

### Changed
- Upgraded the data grid component (AG Grid) from v35 to v37.
- Tooltips in tables, such as a column's help text, have a new look: they point at the column they describe and stay open while the pointer rests on them.
- In tables where clicking a row opens it, the Space key selects the row only from its checkbox cell.

### Fixed
- "Select all" in a grouped table of architecture decisions no longer counts and exports the first decision of each group twice.
- The fill handle in the Inventory's grid edit mode stays on its cell while you scroll, instead of floating over other rows or the header.
- Names in relation columns and chips in tag columns of the Inventory are centred in their row instead of sitting at its top edge.
- "Reset widths" also resets a frozen Name column in the tables where that column fills the spare room.
- The first time you open a card type in the Inventory, all its field, relation and stakeholder columns now show. Before, only the basic columns sometimes appeared, and the Inventory then remembered that; stakeholder columns were always left out.
- In Arabic, frozen columns and the selection checkboxes now stay at the right edge of a table, where a row starts, instead of the left.
- The filter menus, "no rows" messages and screen-reader labels inside every table now appear in your language, including languages added by an administrator, and follow a language switch without a reload.
- Long help texts on table column headers wrap into a readable box instead of stretching over the page's toolbar, and tooltips with several parts show each part on its own line.

## [2.250.3] - 2027-01-01

### Changed
- Upgraded the bundled DrawIO editor from v32.7.10 to v33.0.9.

## [2.250.2] - 2026-12-31

### Security
- The glob-matching library used by the frontend's development tooling (`minimatch`) is updated to a version that fixes a slow-matching denial of service (GHSA published 2026-12-30). Only people who build or lint the frontend are concerned; it is not part of the running application or its images.

## [2.250.1] - 2026-12-27

### Fixed
- Recurring to-dos, risk mitigation tasks, the year in a TurboLens modernization assessment and the file name of the cards CSV export now use the UTC date, like the rest of the application. Only servers whose time zone is not UTC are concerned: around midnight these were off by one day.
- The field rows of a ServiceNow mapping come back, and are applied, in the order they were saved. Only instances that sync with ServiceNow are concerned: the order could change between two reads, and when two rows filled the same card field, which one won could change with it.

## [2.250.0] - 2026-12-27

### Added
- **Require a verified email address**, a new switch under **Admin > Settings > Authentication**. Only instances that use single sign-on or sign-in through a reverse proxy are concerned. It is off by default. Switched on, a first sign-in is refused when the identity provider reports the email address as not verified; people who have already signed in keep access, except behind a sign-in proxy whose tokens are not verified. It also covers web portals and published diagrams that require SSO. Changing it needs the permission to manage users, and `TURBO_EA_SSO_REQUIRE_VERIFIED_EMAIL=true` still forces it on.

### Security
- **Switching MCP off now stops AI tools.** Only instances that run the MCP server with single sign-on, and have the switch in **Settings > AI** off or never set it, are concerned. Before this, the switch was stored and shown but had no effect, so AI tools could still connect and work. Each person still had to sign in through SSO and reached only what their own permissions allow.

### Changed
- **Switching MCP off pauses the AI tool connections and does not end them.** When it is switched on again they resume, and nobody has to sign in again. A connection still ends after its usual time without use (30 days by default) or at its maximum age (180 days by default), also while it is paused.
- While MCP is off, a person who connects an AI tool sees a page saying that an administrator switched it off, and a connected tool is told that its connection is paused.
- MCP can be switched off even when single sign-on is not configured; switching it on still needs it. A text under the switch says what off does, and **Active connections** shows when the connections are paused. They can still be revoked.
- **After upgrading, check the switch in Settings > AI.** The upgrade switches MCP on where the switch was never set and at least one AI tool connection is active; switch it off if that is not intended. A saved setting stays as it is, so AI tools stop working where it was saved as off. A switch that was never set stays off, and has to be switched on by hand if AI tools should work, when the MCP server runs without the backend's `SECRET_KEY`, when you upgrade from a version before 2.219.0, or when every connection had ended before the upgrade.

### Fixed
- **Docker Compose now passes on every setting the manual documents.** Only instances run with Docker Compose are concerned. Until now `docker-compose.yml` did not hand these to the containers, so setting them in `.env` did nothing: `MCP_WRITES_ENABLED=false` (a read-only MCP server), the MCP per-call limits, `EXTENSION_WRITES_ENABLED` and its limits, `MUTATION_BATCH_RETENTION_DAYS`, `PORTAL_TOKEN_EXPIRE_MINUTES`, `OPS_PUBLIC_KEY`, `CAPABILITY_CATALOGUE_PYPI_URL`, the mail settings `EMAIL_*` and the `NGINX_*_UPSTREAM` addresses. Take the new `docker-compose.yml` to get this.
- **When upgrading with Docker Compose, check your `.env`.** Values already there for the settings above start to apply, including `EMAIL_METHOD`, `EMAIL_OAUTH_*`, `EMAIL_GRAPH_SENDER` and `EMAIL_SERVICE_ACCOUNT_JSON`. A mail setting saved in **Settings > Email** still wins.
- A sign-in whose provider sends the email verification as the text `false` instead of a true/false value is now treated as not verified when a verified address is required.
- The MCP text in **Settings > AI** and the manual said AI tools only query data. They can also create and maintain it, within each person's permissions. Extension writes switched off with `EXTENSION_WRITES_ENABLED=false` need a backend restart, which the manual now says.
- The unused `NVD_API_KEY` setting is removed from `docker-compose.yml` and the Helm chart notes; nothing read it.

## [2.249.3] - 2026-12-27

### Fixed
- Editing a ServiceNow connection accepts only Basic or OAuth 2.0 as the sign-in method, as creating one already did. Only scripts that call the API are concerned: another value was saved, and the connection then stopped signing in; it is now refused with 422.
- When a tab of the ServiceNow settings cannot load, administrators see only the error; **Connections**, **Mappings** and **Sync Dashboard** no longer claim that there are no connections, active mappings or sync runs.
- The user manual no longer calls the MCP server read-only: AI tools can also create and maintain data, within each user's permissions.

## [2.249.2] - 2026-12-27

### Fixed
- **SSO sign-in works again with authentik, Keycloak and other providers that report email addresses as not verified.** Only instances with such a provider are concerned: 2.249.1 refused every one of these sign-ins. They are accepted again, and now also on SSO-protected portals and published diagrams and in reverse-proxy sign-in, which refused them before 2.249.1 too. To refuse an address reported as not verified, set `TURBO_EA_SSO_REQUIRE_VERIFIED_EMAIL=true`; an identity already linked to an account still signs in.

## [2.249.1] - 2026-12-26

### Security
- **The link in a password email no longer follows the address a request was sent to.** Only instances that send email, have **App Base URL** (Settings > Email) empty, and can be reached under a host name of the sender's choosing are concerned; the bundled nginx accepts any host name. Before this, someone without an account could ask for a reset or set-password email for a known address of a local account and have its link point at a site of their own, so that a click on it gave them the token. The link now comes from **App Base URL**, or else from the address the instance was deployed with (`TURBO_EA_PUBLIC_URL`, which the backend now receives in Docker Compose, the Helm chart and the managed-container templates; without it, the single `ALLOWED_ORIGINS` address). Reported by wei-303bc1.
- After upgrading, check that **App Base URL** or `TURBO_EA_PUBLIC_URL` holds the address people open: an install with neither gets `http://localhost:8920` links in its emails.
- **Sign-in through a reverse proxy chooses the account by email address only**, unless an identity token was verified. Concerned are instances with proxy sign-in in `header` mode, or on Azure without token verification, whose proxy passes a subject header from the browser through unchanged: a person who could sign in there could reach another person's account. The proxy must also set or remove the email and role headers itself, because a client can send them.
- **An SSO account opens only for the identity it is linked to.** Only instances with SSO are concerned. Before this, a different identity with the same email address, for example after an address was reassigned, took the account over. An email address the provider reports as not verified is now refused.
- **Changing a password now ends the account's sessions.** So does resetting it, changing the sign-in method or deactivating the account, and connected AI tools are disconnected too. Before this, a session that was already open kept working after a password change and could be renewed without end; it now lasts 30 days at most.
- **Invitation links no longer work forever.** They expire after 7 days, and stop working when the account's email address changes, the account moves to SSO or it is deactivated.
- **Forgot password** no longer sends a reset link to an account that was switched to single sign-on, and a reset link can no longer set a password on such an account.
- **View as role… no longer gives more rights than the person's own role.** Only instances with a custom role that holds this permission are concerned. It also ends as soon as that role changes or loses the permission.
- Live updates stop within about three minutes when an account is deactivated or loses the right to them; an open connection used to continue.
- **Costs stay hidden wherever a card's cost fields are hidden.** This concerns every instance with users who may not see costs, the default Viewer role included. The Dependencies and Matrix reports, the capability heatmap, the Process Map and the BPM matrices returned cost fields to them, and PPM a project's budget and spend. Filtering by a cost (Matrix report, query views) or sorting an OData feed by one could also reveal amounts.
- TurboLens no longer shows cost totals to a custom role that can open it without the right to see costs, and the Cost report leaves out cards whose costs the reader may not see. The latter only changes something for a role that is denied **View** on a card type and reaches single cards of it through a stakeholder role.
- **TurboLens and Compliance keep cards of a hidden type hidden.** Only instances where a role is denied **View** on a card type are concerned. For users with such a role, the dashboard counts, compliance scores and duplicate clusters no longer include or name cards of that type, and a duplicate cluster they cannot see can no longer be changed. Architecture AI runs and saved assessments are not listed, other runs and compliance scans show only their status and times, and AI texts written from hidden cards, a duplicate cluster's title included, are left out.
- To-dos no longer name a card the reader may not see, and cannot be created on one. The PPM portfolio board, public portals included, no longer shows archived cards or cards of a hidden type as group headings.
- **Listing everyone's to-dos needs the permission to manage other users' to-dos.** Before this, any signed-in user could request them through the API.
- **Archiving and restoring a card always needs the archive permission.** Before this, someone who could only edit a card could change its status through the API.
- **Applying survey answers needs the right to make the same change on the card.** Only instances with a custom role that manages surveys are concerned; administrators are not affected.
- **Mail delivery, the identity provider and self-registration can only be changed by someone who may also manage users**, because they decide who can sign in. Only instances with a custom role that holds the settings permission but not the users permission are concerned.
- **A stored key or password no longer follows a changed address.** Someone who could edit the AI provider, SSO, mail or ServiceNow settings could have a stored secret sent to another server without knowing it.
- **A workspace import no longer decides who may do what on its own.** Only instances with a custom role that can import are concerned: a bundle could change roles and permissions, create users, put someone, the importer included, into a stakeholder role on a card, and publish a portal to people without an account. An import never gives or removes full administrative access.
- Logos and favicons, uploaded or imported, are checked by their content: a file that is not a picture was accepted when it was declared as one, and served to visitors.
- The diagram editor and viewer accept messages only from their own drawing frame, and other websites can no longer show the diagram editor inside a frame. Published diagram embeds work as before.
- CSV exports of compliance findings, cards (API) and migration errors write text that a spreadsheet would run as a formula as plain text, with a leading apostrophe.
- The AI assistant (MCP) tools refuse a malformed id before contacting Turbo EA. Before this, it could turn a call into a different one, within the user's own permissions.

### Changed
- Notification emails use the same address as password emails: with **App Base URL** empty they link to the deployment address instead of `http://localhost:8920`.
- **A card's status changes only by archiving or restoring it.** `PATCH /cards/{id}` and the bulk update answer 422 to a different `status`: scripts that archived cards that way must use `POST /cards/{id}/archive` and `/restore`. The AI assistant already does.
- **People sign in again at least every 30 days.** A session used to renew itself for as long as it was used. `SESSION_MAX_AGE_DAYS` sets the number of days. AI tool connections keep their own limits.
- **Invitation links expire after 7 days.** Links sent before the upgrade work for 7 more days. Sending an invitation again creates a new link and ends the previous one.
- **SSO accounts are no longer re-linked by email address on their own.** An administrator resets one account by switching its sign-in method to Local and back to SSO. Before a change of identity provider, set `TURBO_EA_SSO_ALLOW_RELINK=true`, and switch it off once everyone has signed in; each re-link is recorded in the Security & admin log.
- With proxy sign-in in `header` mode, `TURBO_EA_PROXY_AUTH_SUBJECT_HEADER` no longer selects the account and only appears in the log.
- Moving the AI provider, SSO provider, mail server or a ServiceNow connection to another host asks for its key or password again.
- A custom role that manages settings needs the permission to manage users as well to change mail delivery (except the From address), the identity provider or self-registration.
- **PPM budget and costs follow the cost permission**, for viewing and for editing. The default Viewer role no longer sees them, and a custom role with **Manage PPM** but without **View costs** can no longer edit budget and cost lines; Member and BPM Admin are unaffected. In the API, the budget and cost routes answer 403 and money fields can be `null`.
- TurboLens shows cost totals only to people who may see costs, and saved assessments only to people who can view every card type.
- **"Show budget and actual spend" is off for a new PPM portfolio portal.** A portal saved in the admin page keeps its stored setting. If the switch was on, which was the default until now, it still publishes CapEx, OpEx and the total budget: open each portfolio portal under **Admin → Settings → Web Portals** and switch it off if that was not intended. A portal created through the API without this setting stops showing budgets after the upgrade, while timeline, dates and health stay; switch the option on to publish them again.
- **A workspace import by a custom role** applies roles only with the permission to manage roles, permissions on card types and stakeholder roles only with the permission to manage the metamodel, and creates users only with the permission to manage users. It assigns stakeholders only on cards where the importer could do so in the app, and without the permission to manage web portals a new portal arrives as an unpublished draft that shows no budget and no people. The preview and the result list what was left out.
- Applying a survey answer you could not enter on the card yourself is reported as an error for that response; someone with the right can apply it later.
- AI assistant: tools take UUIDs only, so `get_risk` no longer claims to accept a reference such as R-000123. `transition_card_lifecycle` archives and restores a card and no longer offers phasing in, phasing out or end of life as a status (they are lifecycle phases), and `update_cards_bulk` no longer takes `status`.
- The cost treemap's API answer carries only the fields the report can group by (single-select and yes/no fields) instead of every attribute of a card; the AI assistant's `get_cost_treemap` returns the same.
- A logo or favicon must be a PNG, JPEG, WebP or GIF picture; the file picker no longer offers SVG.

### Fixed
- Clearing **App Base URL** takes effect when the settings are saved, no longer only after a restart.
- The AI assistant (MCP) no longer reports a missing permission or a missing logo when a different error occurs on a card or decision whose id happens to contain "403" or "404".
- The AI settings no longer show a stored API key after a switch to a provider that made Turbo EA forget it.
- The suggestions in the formula editor for calculated fields follow a change of language straight away.
- Links in the user manual that point to a section open that section, in every language, and the API page explains correctly how a script gets a token, also when single sign-on is used.

## [2.249.0] - 2026-12-24

### Added
- **Trust publisher…** in the Community section of **Admin → Extensions** now trusts the publisher and installs the extension from the page: check the key fingerprint, press **Trust and install**, and review the preview. Editing the server settings and restarting the backend is no longer needed to trust a publisher.
- **Trusted publishers** on the Installed tab lists the publishers your instance trusts, with the extensions installed from each, and removes the ones trusted on the page.
- The new permission **Trust extension publishers** decides who can trust or remove a publisher. The Admin role has it; a custom role that can manage extensions needs it granted.
- The `EXTENSION_IN_APP_PUBLISHER_TRUST` setting, on by default, switches trusting on the page off, for deployments where administrators must not be able to add code publishers. `EXTENSION_LOCAL_PUBLIC_KEYS` keeps working either way.

### Fixed
- In a right-to-left language such as Arabic, the server-settings entry to copy from the **Trust publisher…** dialog (`<publisher>=<key>`, for `EXTENSION_LOCAL_PUBLIC_KEYS`) was laid out right to left; it now always reads left to right.

## [2.248.2] - 2026-12-23

### Changed
- The **Metamodel Graph** draws its relation lines with the routing of the Layered Dependency View: neighbouring card types of a layer are joined by a short straight line, every label sits on its own line, lines no longer run on top of each other, and the space between layers grows with the number of lines. The graph is somewhat larger as a result.

### Fixed
- The **Metamodel Graph** makes room for the relations between card types of the same layer: with four or more of them in the top layer, the lines and their labels ran off the top of the graph while the extra space was added at the bottom, and in a lower layer they could run into the layer above ([#1556](https://github.com/vincentmakes/turbo-ea/issues/1556)).

## [2.248.1] - 2026-12-23

### Security
- **A PPM portfolio or process navigator portal now answers only its own board's requests.** Only instances with such a portal published are concerned. Before this, the card-list address of such a portal also answered and returned the cards behind the board with properties the board does not publish: the names of the people responsible (although **Show project manager names** is off by default), tags, approval status, data quality, other fields and, on a portfolio portal, the description. Cost fields were not included. While its module is switched off, a board portal now serves no data. Reported by John Lee (johnax0).
- **The search box of a card-list portal now searches only what the portal shows**: the card name, and the description while it is switched on. Before this, a search also matched a description the portal hides and the card's alias, so the number of results could reveal that text to a visitor. A portal no longer finds a card by its alias; search inside Turbo EA is unchanged. Reported by John Lee (johnax0).

## [2.248.0] - 2026-12-22

### Added
- **Update all** on **Admin → Extensions** updates every extension with a newer Store version from one review of their release notes, one after another, and ends with a summary of what was updated, failed or skipped.

## [2.247.2] - 2026-12-22

### Security
- **Connecting an AI tool now asks for your approval first.** Only instances that run the optional MCP service with SSO are concerned. Before the sign-in goes to your identity provider, the browser shows a Turbo EA page with the tool's name and the address that will receive access, and nothing is connected until you click **Allow**. The page follows the browser's language. The sign-in can only be finished in the browser that approved it. Before this, a person who opened a crafted link while signed in at the identity provider could connect someone else's tool to their own account. Reported by John Lee (johnax0), whose proposed design the fix follows (GHSA-wmfg-mcm9-w52p).
- As a precaution, you can check **Settings > AI > Active connections** after upgrading: a connection made earlier stays valid until it is revoked or expires.

## [2.247.1] - 2026-12-17

### Changed
- Deactivating a user is refused when it would leave no active administrator, from the user's row as from the bulk action.

### Fixed
- A deactivated administrator can be deleted, or given another role, while another administrator is active ([#1543](https://github.com/vincentmakes/turbo-ea/issues/1543)).

## [2.247.0] - 2026-12-16

### Added
- Self-built extensions: an operator can build an extension for their own instance, sign it with their own key registered in the new `EXTENSION_LOCAL_PUBLIC_KEYS` setting, and upload it on **Admin → Extensions → Installed**. Its key must start with `local-`, it needs no license, it is marked **Self-built**, and it runs at the operator's own risk.
- An extension authoring guide in the user manual, and a small sample extension (`examples/extensions/local-hello`) to start from.
- `teax lint` reports any backend import of Turbo EA internals other than the extension SDK.
- A **Community** section on the Extensions Store tab lists extensions shared by other Turbo EA users through the community library, marked as not built or reviewed by Turbo EA; installing one asks you to confirm the risk and always stops on the preview.
- Data-only packs from the community library install from the Community section out of the box: they add card types, fields, tags, cards and other data, and never change what is already in your workspace.
- Full extensions from the community library install once the operator trusts their publisher by adding `<publisher>=<key>` to `EXTENSION_LOCAL_PUBLIC_KEYS`; **Trust publisher…** shows the entry to add and the key's fingerprint.
- Installed extensions from the community library carry a **Community** or **Third-party** chip naming their publisher, and one withdrawn from the library shows a notice and sends administrators a notification; it keeps running until you disable or uninstall it.
- The `EXTENSION_COMMUNITY_URL` setting points the Community section at the library, or switches it off when empty.
- `teax lint` checks a `community-` pack against the limits of a data-only community extension.
- The authoring guide explains how to publish an extension to the community library.

### Changed
- The Extensions page shows license notices and purchase hints only when something on the instance needs a license; otherwise **Enter license…** is a plain button.
- The Extensions page shows the **Free** label, and the price of a free listing, only when something on the instance or in the Store needs a license.
- The documentation now states that the Store's extensions are free, each from a named release.
- The note at the top of the Extensions page is shorter and no longer carries a link.

### Security
- Installing from the Store refuses a bundle whose extension key is not the one its listing names.
- Each extension key shape is accepted only from its own signer: a publisher's key signs only that publisher's extensions, and the community library's key signs only data-only packs and never a license.
- A data-only community pack is held to an allow-list of contents at install and at every start, and is applied append-only.
- An install from the community library is checked against the size and checksum the library lists before its signature is verified.
- A data-only community pack's new rows may only link to rows the same install creates, checked on the rows as the importer resolved them, and its flags that reach beyond its own rows are never applied.
- A data-only community pack's fields on existing card types are never required and never count toward data quality, and its manifest text is limited to short plain text.
- Every extension bundle's unpacked size is checked before any of its files is read, and a data-only community pack has its own size and row limits.
- An extension key of the form `local-<publisher>--<name>` is reserved for that publisher on every instance.
- A withdrawal in the community library refuses a library install of any extension and a file upload of a data-only pack; an operator's file upload of a full extension is not refused.
- A data-only community pack's update sends no notification, and its release notes are readable by administrators only.
- Uploading an extension bundle is rate-limited.
- A refused content-pack install no longer announces cards that were never created.

## [2.246.0] - 2026-12-16

### Added
- UI SDK 1.48 for extensions: an extension form can show and edit a card field with the same value display and input the card page uses for that field's type, and check whether a field is locked, required or a valid link with the rules the card page applies.

### Fixed
- **Last Login** in Users & Roles, and the admin dashboard's **Active users** and **Idle users**, now follow a person who stays signed in: the time moves when their session is used, not only when they sign in again ([#1537](https://github.com/vincentmakes/turbo-ea/issues/1537)).

### Security
- Updated the semver library used by the process-flow (BPMN) editor to a version that fixes a denial-of-service weakness in version-range parsing (GHSA-rfgr-cjwv-66j6).

## [2.245.0] - 2026-12-15

### Added
- A card type can make Description, Lifecycle and Subtype required from each one's row in the card-type editor, and mark each of its stakeholder roles **Required**: like a required field, an empty attribute or a required role nobody holds is named in the card's warning, holds the data quality score at 0 and blocks approval when **Required fields must be filled** is on ([#1527](https://github.com/vincentmakes/turbo-ea/discussions/1527)).

### Fixed
- Deleting a user, and a platform migration import that assigns stakeholders, now record the stakeholder change on each card's history and recalculate the data quality of the cards concerned.

## [2.244.2] - 2026-12-15

### Fixed
- On a process's **Process Flow** tab, the coloured dots that mark a step's linked cards now also show in **View Full Size** (and in a draft's preview and full-size view) and on the **Print / PDF** page, which adds a legend naming the card type behind each colour ([#1530](https://github.com/vincentmakes/turbo-ea/issues/1530)).

## [2.244.1] - 2026-12-15

### Changed
- A relation that has not started yet now satisfies a mandatory relation — for approval, the data quality score and the card's required hint. An ended relation does so only on a card that has itself reached its End of Life; on a card still in use it is flagged as missing, as before. Data quality scores are recalculated once on the first startup after upgrading ([#1429](https://github.com/vincentmakes/turbo-ea/discussions/1429)).

## [2.244.0] - 2026-12-15

### Added
- Diagram version history: every save of a diagram keeps a version, the last 20 per diagram with all their pages. **Version history**, in the diagram editor's More menu and in the diagram viewer, lists them with date, person and page count, previews a version and restores it; a restore is itself a new version, so it can be undone. It needs the permission to manage diagrams ([#1526](https://github.com/vincentmakes/turbo-ea/discussions/1526)).
- PPM: a work package or a task can carry an external reference, a link to the item in another tool such as Jira, Planner or Azure DevOps with an optional display name, shown as a link in the new **Reference** column of the Gantt and on the task's card on the board. It is a link only: nothing is synchronised. The AI assistant (MCP) can read and set it through its PPM tools ([#1525](https://github.com/vincentmakes/turbo-ea/discussions/1525)).

### Fixed
- Restoring unsaved changes in the diagram editor brings back every page of a multi-page diagram instead of replacing it with the page that was on screen; the offer to restore appears only when there are changes that were not saved, and no longer right after a save ([#1526](https://github.com/vincentmakes/turbo-ea/discussions/1526)).
- In a multi-page diagram, cards on a page other than the first are no longer unlinked into grey placeholder shapes when you switch to that page or duplicate a page.
- **Save & Exit** in the diagram editor (Ctrl+S) now stays in the editor when the save fails, instead of leaving it with the changes unsaved.

### Security
- The frontend and edge nginx images now run **nginx 1.30.9**, which fixes six medium-severity nginx CVEs. CVE-2026-141128 (a worker crash on TLS 1.3 keep-alive connections) can be reached only when the built-in TLS is switched on (`TURBO_EA_TLS_ENABLED=true`); the other five (CVE-2026-137663, CVE-2026-141132, CVE-2026-141133, CVE-2026-141135, CVE-2026-141138) concern features Turbo EA's nginx configuration does not use (the mp4 module, HTTP/3 with OCSP, `underscores_in_headers` with FastCGI, SCGI or uwsgi, a variable `root` or `alias`, subrequests). Pull the new images to pick up the fix.

## [2.243.0] - 2026-12-11

### Changed
- Dark mode uses a lighter blue for links, tabs, buttons and selected controls, so blue text is readable on the dark background.

### Fixed
- The Process Map and Capability Map are readable in dark mode: card headers are shaded on a dark scale with light text, a process with no value no longer has a dark title on a dark header, and the chips on a header are no longer white on white.
- On the Process Map and Capability Map, a card title keeps a readable colour on every shade, in light mode too.
- In dark mode, coloured labels and chips are readable across the app: a card's type under its title, the process bands of the Process Navigator, role, status and category chips, the End-of-Life report's figures, countdowns and bar labels, saved-report and web-portal chips, change highlights in the History tab and in document version comparisons.
- The level chips of a card's hierarchy keep a readable text colour on every level, and the path chips no longer fade out on deep levels.
- The selected icon in the icon picker, drop targets in the card layout editor and the recommended option in TurboLens Architect are highlighted again.

## [2.242.1] - 2026-12-11

### Fixed
- Clicking a diagram change in **Recent activity** opens the diagram instead of a "Card not found" page; diagram changes have their own icon and wording, and are listed only for people who can view diagrams.

## [2.242.0] - 2026-12-10

### Added
- A cell whose text is cut off shows its full text on hover, in every table ([#1514](https://github.com/vincentmakes/turbo-ea/discussions/1514)).
- **Reset** in the Columns tab of every table offers **Reset columns** and **Reset widths**; **Reset widths** returns all columns to their default width once one has been resized ([#1514](https://github.com/vincentmakes/turbo-ea/discussions/1514)).
- A workspace import lists the extensions the imported workspace uses that are not installed here, with a link to **Admin → Extensions**: what an extension added to cards travels with the transfer, the extension itself does not.

### Changed
- The Store tile of an installed extension that has a newer version shows the installed version next to "update available".

### Fixed
- A column width you set in any table, by dragging or double-clicking the header's edge, no longer snaps back: it is remembered per column and stays when you sort, page, filter, change columns, switch card type or open a saved view ([#1514](https://github.com/vincentmakes/turbo-ea/discussions/1514)).
- In the Resources, Audit log and Security & admin log tables, the default newest-first sort no longer replaces a sort you have chosen.

## [2.241.2] - 2026-12-10

### Changed
- A card type's approval requirements are now set at the top of the **Data quality** tab of the card-type editor, and each change is saved as soon as it is made.

## [2.241.1] - 2026-12-10

### Changed
- On a dashboard **Map**, the mouse wheel scrolls the dashboard again instead of zooming the map; drag still pans.
- A map location whose place is not in the city list and whose last part is a two- or three-letter code (`Satigny, GE`, `Smalltown, US`) is now counted as not placed instead of landing on the country the code names. Write the country out (`Satigny, Switzerland`) to place the card on it.
- The map editor's **Only beneath** picker lists cards as an indented hierarchy.
- The third-party notices, including the credit for the map's GeoNames city list, now ship inside the backend and frontend images and the guide names the source.

## [2.241.0] - 2026-12-10

### Added
- Approval requirements per card type: administrators can require every required field to be filled and a minimum data quality score before a card can be approved; both are off by default ([#1494](https://github.com/vincentmakes/turbo-ea/discussions/1494)).
- The Approve action is disabled while a card is not ready for approval, and its menu lists what is missing, each entry leading to where it is filled ([#1494](https://github.com/vincentmakes/turbo-ea/discussions/1494)).
- The data quality breakdown shows how many points a card still needs to reach its card type's minimum for approval ([#1494](https://github.com/vincentmakes/turbo-ea/discussions/1494)).
- The AI assistant (MCP) previews an approval the card is not ready for and reports what blocks it instead of failing ([#1494](https://github.com/vincentmakes/turbo-ea/discussions/1494)).

### Security
- Creating cards in bulk through the API with an approval status now needs the approval permission and passes the same checks as the Approve action; otherwise the card is created as a draft and the result says why ([#1494](https://github.com/vincentmakes/turbo-ea/discussions/1494)).

## [2.240.0] - 2026-12-09

### Added
- A **Map** chart on dashboards places cards on a world map from a location text field ("City, Country" or a country alone), one dot per place, sized by a number field summed over the cards with nothing else placed beneath them (so a division's head count is not counted twice) or by the number of cards. **Only beneath** narrows it to one card and its hierarchy, so two maps can show two divisions side by side. Locations are matched offline against a bundled list of cities and countries; the cards that could not be placed are counted under the map. A ready-made **Organizations on a map** chart sits in the catalogue.

## [2.239.1] - 2026-12-09

### Fixed
- A workspace bundle no longer carries an instance's single sign-on configuration (client ID, endpoints, role mapping), AI provider connection, e-mail settings (including the public base URL used in e-mailed links), self-registration switch, MCP switch or update-notice state, and an import no longer overwrites them on the target, including from a bundle exported by an earlier version. The target keeps its own, and a new instance is configured by hand. Which card types offer AI suggestions still travels ([#1507](https://github.com/vincentmakes/turbo-ea/issues/1507)).
- Previewing a workspace import no longer switches the running e-mail server and public base URL to the ones in the bundle.

### Changed
- The export from the operations API (`GET /api/v1/ops/export`) follows the same rule: a backup taken through it no longer contains the SSO, AI provider and e-mail settings.
## [2.239.0] - 2026-12-09

### Added
- UI SDK 1.46 for extensions: an extension report can leave an opened saved report and return to the viewer's own layout, as core reports do, without discarding that layout.

## [2.238.0] - 2026-12-09

### Added
- UI SDK 1.45 for extensions: an extension page can read the metamodel through the shared hook, name card types, relation types and subtypes with the same translated labels core shows, and apply the rule core uses to decide whether a card or relation is in effect on a date.

## [2.237.0] - 2026-12-09

### Added
- Uploaded files can be previewed without downloading them: pictures, PDFs, text files (TXT, Markdown, JSON, XML) and spreadsheets (CSV, XLSX, XLS, ODS) open in a dialog from a card's Resources tab, the Resources page in Admin → Settings and a decision's Files section. Click the file's name or its eye icon; other formats download as before.

### Changed
- On the Resources page in Admin → Settings, clicking the name of a file that can be previewed now opens the preview instead of downloading it. The download button in the Actions column is unchanged.

## [2.236.0] - 2026-12-09

### Added
- AI tools connected through the MCP server can read the files uploaded to Turbo EA: list a card's files, read the text of a PDF, Word, PowerPoint, Excel, OpenDocument or text file on a card or a decision page by page, and view uploaded pictures and the pictures in decision and SoAW text, within each user's own permissions (`MCP_FILE_CONTENT_ENABLED=false` turns it off).

### Changed
- The MCP server's default memory limit is now 768 Mi in the Helm chart and 768M in Docker Compose (`MCP_MEMORY_LIMIT`), to leave room for reading uploaded files.

## [2.235.0] - 2026-12-08

### Added
- The dependency view can be shown in ArchiMate® notation from View options: cards and relations whose types have an ArchiMate mapping are drawn as ArchiMate elements and relationships, and everything else stays as it is.

### Fixed
- In the dependency view, a View option changed right after another one (for example Notation right after Show relationship values) could leave the cards showing the old setting until the page was reloaded.

## [2.234.0] - 2026-12-08

### Added
- Duplicate a Statement of Architecture Work from its menu on the EA Delivery tab: the copy is a new draft with the same initiative, sections and document information, ready to be renamed.

### Fixed
- The SoAW menu on the EA Delivery tab opened in the top-left corner of the screen instead of next to its button.

## [2.233.0] - 2026-12-08

### Added
- Card types and their subtypes can be mapped to ArchiMate® 4 elements, and relation types to ArchiMate relationships, in the metamodel admin; the built-in types come mapped.
- An ArchiMate element can be assigned when creating a card type and when adding a subtype, and the element picker shows a small drawing of each element.
- An "Apply ArchiMate colours" action in the metamodel admin's More actions menu recolours mapped card types by ArchiMate layer, optionally in shades per type, and "Restore default colours" puts the built-in types back.
- Diagrams can be drawn in ArchiMate notation, chosen per diagram when it is created (including from the dependency view's Create diagram): cards as ArchiMate 4 shapes filled in their ArchiMate layer's colour and relations as ArchiMate relationship lines.
- The diagram editor's More actions menu converts an existing diagram to ArchiMate notation or back to standard notation in one undoable step, and "Update ArchiMate shapes and lines" redraws an ArchiMate diagram after its mapping changes.

### Fixed
- Initiative icons and the selection bar in EA Delivery, the Apps and Data tabs of the Process Navigator drawer, the card icon on the survey response page and the uncoloured cards in the Portfolio report now use the card type's configured colour instead of the default palette.
- Updating a diagram's drawing through the MCP server no longer deletes the diagram's other settings (colour view, card labels, hidden relation labels and thumbnail).

## [2.232.0] - 2026-12-08

### Added
- **New chart kinds on homepage dashboards**: Radar (one shape per grouping, or one per value of an optional second grouping), Stacked bars (the horizontal form of stacked columns, for long names such as organizations) and Area (a line with its area filled, also for a KPI's history).
- **Bubble charts** place the cards of one type on two measures, with an optional third for the bubble size and an optional grouping for the colour; dashed lines split the chart into quadrants and clicking a bubble opens the card. A cost measure needs the permission to view costs and counts the current fiscal year.
- **Calendar heatmaps** show how many cards were changed on each day of the last three months, counted from the change history and limited to the cards you may see, optionally for one card type.
- **Ready-made widgets** in **Add widget**: Applications by TIME model, Functional vs technical fit (offered when the Application type has those fields), Data quality by card type and Cards updated per day.
- **The default Overview dashboard shows Data quality by card type and Applications by TIME model** next to the Data quality leaderboard. Existing dashboards keep their layout: add the two tiles from **Add widget** or use **Reset to default**, which leaves out a default tile whose card type or field no longer exists.

## [2.231.0] - 2026-12-04

### Added
- **Licensed extensions that mirror an outside system can undo their own changes**: an extension may now bring back a card it archived and remove a relation it created, through the same rules, history entries and audit batches as the web app; both are reversed by the batch's **Rollback**.
- **Rollback puts a deleted relation back**: rolling back a batch that deleted a relation recreates it with its attributes, description and dates. A relation deleted before this version, in bulk (a spreadsheet import, an AI assistant) or by a survey, is still listed as not reversible.

## [2.230.3] - 2026-12-04

### Fixed
- **An extension you hold a directly issued license for can now be bought from the Store tab.** Buy was offered only when the instance held no license for the extension, so the holder of an evaluation or offline license could not subscribe — not before its end date, not during the grace window, and not after it. Buy now shows whenever no subscription renews the extension, and the Installed tab's **Renew** offers it too when the store has no newer license.
- **A purchase whose license would replace one covering other extensions** now asks for confirmation, listing them, instead of waiting ten minutes and reporting that no payment confirmation was received.

## [2.230.2] - 2026-12-04

### Fixed
- Importing an Excel workbook no longer lists existing cards as new when the inventory is filtered, searched or showing another view than the one it was exported from: the import now compares the file with the whole inventory, and matches an archived card by its id ([#1488](https://github.com/vincentmakes/turbo-ea/issues/1488)).

## [2.230.1] - 2026-12-04

### Fixed
- **Recalculating a calculation that is not active** no longer reports a successful run: the Recalculate button is unavailable on an inactive calculation's row with a hint to switch it on, and a run that computed nothing says so instead of showing "0 succeeded, 0 failed" in green ([#1487](https://github.com/vincentmakes/turbo-ea/issues/1487)). The manual now lists which field types a calculation can target.

### Security
- **DOMPurify updated to 3.5.1**, which closes two advisories about its `SAFE_FOR_TEMPLATES` option (GHSA-hrxw-jjj6-2g2j, GHSA-qm7q-q8h9-jg8q). Turbo EA does not use that option, so no stored content was exposed.

## [2.230.0] - 2026-12-03

### Added
- **Stakeholders filter** in the Portfolio, Flexible Portfolio and Lifecycle reports and on the PPM portfolio board: keep the cards where a stakeholder role is held by one of the people you pick, or by nobody ([#1481](https://github.com/vincentmakes/turbo-ea/discussions/1481)).
- **Stakeholders in the inventory across card types**: a Stakeholders filter in the inventory's left panel keeps the cards where a role is held by the people you pick (or by nobody), with one card type, several or all of them, and is saved with a view; stakeholder role columns are now offered with several card types or none selected, and the Portfolio report's "View in inventory" link carries its Stakeholders filter. A pick only matches card types that have the role, and a pick that cannot be applied stays listed as not applied ([#1481](https://github.com/vincentmakes/turbo-ea/discussions/1481)).
- **Stakeholders filter on card-list web portals**: an administrator who may see stakeholders can narrow a portal to the cards where a role is held by the people they pick, and can offer visitors a Stakeholders filter that lists people by name while the portal shows stakeholders; visitors can filter by stakeholders only where it is offered. An administrator without that permission keeps such a filter unchanged when saving, and cannot change it, change the view or card type of a portal that has one, or switch on the visitors' Stakeholders filter ([#1481](https://github.com/vincentmakes/turbo-ea/discussions/1481)).

### Changed
- Web portals name custom stakeholder roles by their label instead of their key.
- A stakeholder role column you ticked in the inventory with one card type selected now also shows when no type, or several, are selected.
- Filling a value down a column skips the rows whose cell cannot be edited, in the inventory and in extension grids, and no longer counts them.

### Fixed
- Filling a value down a stakeholder column no longer reports a card the server refused as saved: the row is listed as failed, with the reason.

## [2.229.0] - 2026-12-02

### Added
- **Pools and lanes of a process flow can be linked to Organization cards**, in the editor while a draft is open (**Linked cards** / **Link cards** on the selected pool or lane) and in the new **Pools and lanes** table above the steps table ([#1478](https://github.com/vincentmakes/turbo-ea/discussions/1478)).
- **Steps inherit the Organizations of the lane or pool they sit in**, shown as dashed chips in the step tables, the viewer, the process navigator and web portals, and counted in the Process × Organization report, where inherited entries are marked ([#1478](https://github.com/vincentmakes/turbo-ea/discussions/1478)).
- The MCP tools `get_process_flow_elements` and `link_process_flow_elements` now cover pools and lanes, so an AI assistant can link a draft's pools and lanes to Organizations.

### Changed
- `GET /bpm/processes/{id}/elements` and the draft-elements endpoint now also return pool and lane rows (`element_type` `participant` / `lane`), and every row carries two new fields, `lane_element_id` and `inherited_organizations`.
- A step inside a sub-process now reports the lane its sub-process sits in, instead of no lane.

## [2.228.0] - 2026-12-01

### Added
- Calculations can work with dates: `TODAY()` returns today's date, `DAYS_BETWEEN(start, end)` the days between two dates, and `YEAR(date)`, `MONTH(date)` and `DAY(date)` one part of a date, so a field can show the days left until an end date or whether it falls in the current year.
- A calculation can be set to **Recalculate every night**, so a value that depends on today's date stays current without anyone saving the card. It is off by default and set per calculation.
- A calculation that uses `TODAY()` without the nightly switch shows a warning in the calculations list.
- Calculations can read the lifecycle dates of related cards, child cards and the parent card, and the dates a relation itself carries; `EARLIEST(list)` and `LATEST(list)` return the first and last date of a list, for example the first end of life among an application's IT components.
- The formula editor lists a card's lifecycle dates under Available Fields and suggests them after `data.lifecycle.`.

### Changed
- Validating a formula now uses real dates for date fields and lifecycle dates, so a date formula previews a result, and arithmetic on a date (which fails on every card) is reported when you validate instead of at the first run.

### Fixed
- A calculation's **Treat blank numbers as zero** setting was not carried by workspace export and import, nor by content packs.

## [2.227.1] - 2026-12-01

### Fixed
- The `frontend` container of 2.227.0 did not start, and 2.227.0 was published without its `nginx` image and without its Helm chart: an Alpine package update on 1 December replaced the official nginx inside both images while they were built. Both images are built on the official nginx again, and their build now fails if any other nginx ends up in them. If you pulled `latest` or `2.227.0` on 1 December, pull again.

## [2.227.0] - 2026-12-01

### Added
- UI SDK 1.43 for extensions: an extension's grid can filter and sort on the text its cells show, with the same helper the built-in grids use; a custom field type can say how its value reads as text, which the Inventory grid then filters, sorts and exports; and the cell menu's actions receive the cell's stored value as well as the text shown.

### Changed
- Upgraded the bundled DrawIO editor from v32.6.9 to v32.7.10.
- Upgraded `bpmn-js` from 18.31.1 to 18.33.1.
- **Show matching** on a column backed by a left-panel filter now selects the value in the panel only, without also adding a column filter, so the filter survives a change of language and a saved view works for colleagues in any language: in the Inventory (card type, subtype, lifecycle, approval status, data quality, a single-select or Yes/No field), the Risk Register (category, status, source), Compliance (severity, status, decision), Users (status, sign-in method) and an initiative's risks (status).
- The Inventory's **Created via** / **Modified via** columns, and the Risk Register's origin column, now read "Web UI" for a change made in the web interface, instead of an empty cell.
- The Inventory's Data quality and percentage columns now filter as numbers, on the figure shown, so "greater than 80" works.
- The Inventory's Lifecycle column sorts in phase order (Plan to End of Life), and severities sort by rank (Compliance severity, custom end-of-life product status), instead of alphabetically.

### Fixed
- A column filter now matches the text shown in the cell, in every grid ([#1470](https://github.com/vincentmakes/turbo-ea/issues/1470)): in the Inventory, Type, Subtype, Lifecycle, select and Yes/No fields, Created by / Modified by and Created via / Modified via; the Role, Auth and Status columns of Users; Compliance severity, status and decision; and the Security & admin log. In the Risk Register and the audit log's Changes tab, eight column filters that failed to open now work.
- Sorting those columns follows the text shown, not stored codes or ids (#1470).
- **Show matching** and **Filter out** in the cell menu filter on the text shown (#1470).
- Saved views and remembered column filters from earlier versions keep working: filters saved with stored codes are read as the labels they stand for (#1470).
- In Compliance, **Clear filter** in a cell's menu no longer hides every finding: it selects every severity, status or decision again, as the filter panel's own clear does.

### Security
- The routing library (React Router) is updated to 8.5.3, which fixes three advisories (GHSA-2rq8-3rm6-2w8f, GHSA-qhgm-jj2j-75wj, GHSA-mjj8-rxh9-q8f5). They affect its server-rendering modes, which Turbo EA does not use, so no installation was exposed; the normal upgrade is enough.

## [2.226.0] - 2026-11-29

### Changed
- The web app's live connection now carries only the events addressed to the signed-in user, which lets many more people work at once.
- The event stream API (`GET /api/v1/events/stream`) takes a `scope` parameter: `self` sends only your own events; `all`, the default, is unchanged.
- The message shown when a card you have open is changed by someone else no longer lists Approval Status; a change of the approval status alone shows no message.
- The server now gives up on an event stream client that stops reading for a minute, instead of holding its stream open indefinitely.

### Fixed
- A browser tab that fell behind on the live connection stopped receiving notifications until it was reloaded; it now reconnects by itself.

## [2.225.0] - 2026-11-28

### Added
- When another user, an integration or an automation changes a card you have open, a short message now says what changed — and who, when it can tell — with a Show button that jumps to it.

## [2.224.0] - 2026-11-28

### Added
- An open card now updates by itself when someone else, an integration or an automation changes it — its fields and its Relations, Hierarchy and Lineage sections, with no refresh needed; a section you are editing is left alone until you finish.

### Fixed
- Notifications, badges and open cards keep updating after the server restarts — the live connection now reconnects by itself instead of stopping until the page is reloaded.

## [2.223.0] - 2026-11-28

### Added
- An installed extension can keep chosen lifecycle dates of a card up to date automatically. Those dates show as set automatically and cannot be edited by hand — in the card, bulk edit, imports or through an AI assistant — while the extension is active; disabling or uninstalling it, or a lapsed licence, makes them editable again, and the dates are kept.
- Survey apply, ServiceNow sync and platform-migration imports skip a lifecycle date an installed extension maintains, keep the stored date and report the skip; rolling back a change restores the other dates and reports the ones it kept.
- The survey results page warns when an applied answer was skipped because its lifecycle date is maintained by an installed extension.
- A card's History shows a "Dates set automatically" entry when an installed extension starts or stops maintaining its lifecycle dates.
- The Excel import warns, row by row, that the sheet's values for lifecycle dates an installed extension maintains are ignored.

## [2.222.1] - 2026-11-27

### Fixed
- In the **@** mention list of a decision or SoAW, the row picked with the arrow keys is scrolled into view even when the key is pressed just as the results appear, instead of the first card row.
- In a process's **Process Flow** element tables (published and draft), a cell opened while another cell's change is still saving stays open when that save finishes.
- Applying a saved inventory view keeps the view's column order when it is applied while the card type's fields are still loading.
- The **Stakeholder Roles** tab of a card type no longer reloads, and briefly hides the role being edited, each time the drawer around it updates, for example to show a failed save's error.

## [2.222.0] - 2026-11-27

### Added
- **PPM through an AI assistant**: the MCP server reads a project's plan (work packages, milestones, tasks and dependencies), status reports, project risks and task comments, creates and updates work packages, milestones, tasks, status reports and risks, comments on a task, and adds or removes dependency links — each change previewed first, and only while the PPM module is switched on ([#1457](https://github.com/vincentmakes/turbo-ea/discussions/1457)).
- An MCP server setting, `MCP_MAX_PPM_ROWS_PER_CALL` (default 200), caps how many PPM rows or dependency links one AI assistant call may change (#1457).

### Changed
- The Description field of a PPM task, and the other long text fields in the PPM dialogs, grow with their content instead of showing a fixed few lines (#1457).

### Fixed
- A PPM task can no longer be placed in a work package of another project through the API.
- An unknown assignee or risk owner sent to the PPM API is refused with a clear message instead of a server error.
- Rolling back an AI assistant's change no longer resets a project's calculated fields (its budget, actual costs and calculated progress fields) while its PPM rows stay as they are.

## [2.221.0] - 2026-11-27

### Added
- Decisions and Statements of Architecture Work record how a review ended without a signature — **Changes requested**, **Rejected** or **Withdrawn** — with who, when and why, shown on the status chip, in a banner on the document, on its History timeline, in the exports and as an **Outcome** filter and group in the decisions register.
- A pending signatory can **Request changes**, which sends the document back to an editable draft, besides **Sign** and **Reject**.
- **Withdraw** closes a saved draft or a document in review with a reason, cancelling its pending signature requests, and **Reopen** turns a rejected or withdrawn document back into a plain draft.
- The decisions register hides rejected and withdrawn decisions until **Show closed** is switched on.
- Extension SDK 1.21: decisions read through the decisions bridge carry their review outcome; UI SDK 1.40: decision panels receive the outcome and are read-only on a rejected or withdrawn decision.

### Changed
- **Reject** now closes the decision or SoAW (locked and kept on record until reopened) instead of returning it to draft; returning it to draft is the new **Request changes**, and `POST /adr/{id}/reject` and `POST /soaw/{id}/reject` changed meaning accordingly (the former behaviour is `POST /{id}/request-changes`). Drafts whose last review was rejected before this version read **Changes requested**.

## [2.220.0] - 2026-11-27

### Added
- The **Lifecycle report** lists each card's dated relations beneath it as foldable rows, each led by the other card's name and drawn as its own phase bar on the report's time axis — in *All types* as well as for one card type, in the table view with their state and dates, and in exports; a card with no dates of its own is listed when it has dated relations.
- A card's **Lifecycle** section shows its dated relations on one time axis with the card itself — grouped by verb, with a Today line, their phase chips and the clock to edit them — and flags a relation still in effect after the card's own End of Life.
- The **Add relation** dialog takes relation dates for a relation type that tracks lifecycle, applied to every card added and to those already added.
- The inventory's relation cell popover carries the clock that sets or edits a relation's dates.
- The NexaTech demo data includes dated relations in every state, with Track lifecycle switched on for their relation types.

### Changed
- **Track lifecycle** is switched on and off right in the relation list (the Relations tab and a card type's own Relations tab), in place of the read-only Lifecycle chip.
- The Excel export of a report's table leaves icon names out of its headers and cells.
- Right to left, the Lifecycle report's timeline opens on the last five years instead of the oldest dates.

## [2.219.2] - 2026-11-27

### Fixed
- The PPM portfolio board, grouped by a related card type, lists an initiative under every card it is related to — an initiative related to two Applications appears in both groups, matching the Applications' own Relations — where it showed under only one ([#1452](https://github.com/vincentmakes/turbo-ea/issues/1452)).

## [2.219.1] - 2026-11-27

### Fixed
- A card section with several empty required fields can be saved after filling only some of them: a required field that is still empty now carries a note instead of blocking Save, and only emptying a required field that already has a value is refused ([#1451](https://github.com/vincentmakes/turbo-ea/issues/1451)).

## [2.219.0] - 2026-11-27

### Added
- **Active connections** in Admin → Settings → AI → MCP Integration lists every AI tool signed in to the MCP server, with its person and when it connected, was last used and ends, and lets an administrator revoke any of them ([#1449](https://github.com/vincentmakes/turbo-ea/issues/1449)).
- Two backend settings, `MCP_SESSION_IDLE_DAYS` (default 30) and `MCP_SESSION_MAX_DAYS` (default 180, `0` = no limit), set how long an AI tool's connection may stay unused and how long it may last at most (#1449).
- The Security & admin log records an AI tool connecting, a connection being revoked, and a reused MCP refresh token (#1449).

### Changed
- AI tool connections to the MCP server, Copilot Studio and Claude included, now survive MCP container restarts and upgrades and renew themselves while they are used at least once every 30 days, instead of having to be recreated (#1449).
- **After upgrading, reconnect each existing AI tool connection once** (in Copilot Studio, recreate the connection); connections made from this version on are kept (#1449).

### Security
- MCP refresh tokens are rotated on every use, and a replaced refresh token that is presented again ends the connection at once and is logged (#1449).
- An AI tool's access stops at once when its connection is revoked or the person's account is disabled or expires (#1449).

## [2.218.0] - 2026-11-26

### Added
- **Native SSO sign-in can take each user's role from the identity provider's groups or app roles**: set a claim name, an ordered list of directory values and the roles they grant, and any additional scopes in Admin → Settings → Authentication ([#1446](https://github.com/vincentmakes/turbo-ea/discussions/1446)).

### Changed
- A directory role map, for SSO or reverse-proxy sign-in, never demotes the last active administrator.
- While a role map is in force, the role of an SSO user is locked in Admin → Users, instead of being silently replaced at the next sign-in; a bulk role change skips those accounts and an Excel import leaves their role as it is, and both say so.
- The MCP server's sign-in requests the scopes configured for SSO.

### Fixed
- A reverse-proxy sign-in that is refused (disabled or expired account) no longer changes that account's role first.

## [2.217.1] - 2026-11-26

### Fixed
- Inventory **Export → All fields**, and other requests that send a long list of cards, no longer fail behind a sign-in proxy that adds large headers, such as Azure App Service authentication (#1445).
- An Inventory export that fails now says why, instead of producing no file and no message (#1445).
- An Inventory export that cannot be written because one value is longer than an Excel cell allows (32,767 characters) now names the card and the column (#1445).
- The MCP server accepts the large request headers a sign-in proxy adds, instead of answering 400 (#1445).

## [2.217.0] - 2026-11-26

### Added
- Relations can carry their own lifecycle dates — the five card phases — to record when a relation is planned, in effect and ended, for example one application adopted by several organisations at different times.
- A **Track lifecycle** switch on each relation type (Admin → Metamodel, built-in types included) gives relations of that type their own lifecycle; a clock on each relation in a card's Relations section sets or clears its dates, and relation types that track it show a Lifecycle chip in the list.
- A relation row shows a chip when its dates say something — *Planned · from …*, *Until …* or *Ended …* — and ended relations are tucked behind a **Show ended** toggle in each group.
- The LeanIX import keeps a relation's active-from and active-until dates.
- Workspace transfer exports and imports relation dates and the Track lifecycle switch.

### Changed
- A relation that is planned or has ended no longer counts in reports, dashboards, the orphaned flag, calculated fields or the data-quality score; a mandatory relation met only by planned or ended relations is flagged as missing. Cards are refreshed overnight when a relation's start or end date arrives.
- A card's History shows a change to a relation's dates or attributes under the relation it belongs to.
- Expanding a card on a diagram draws only the relations in effect today, matching the counts in the expand menu.
- Time travel follows a relation's own dates: in the Dependencies report a card reached from the centred card only through relations not in effect at the selected date is treated as a planned or retired card — hidden, or ghosted and badged when **Preview planned cards** or **Persist retired cards** is on — the Portfolio report groups and filters applications by the relations in effect at that date, and the Capability Map places an application under a capability only while their link is in effect and matches its relation filters through the relations in effect at that date.
- The time-travel slider marks the dates on which relations start or end: in the Dependencies report a relation that brings a card into the centred view, or takes the last one away, is marked and named as that card going live or retiring, and only a link starting or ending between two cards that both stay shows a gained or lost connection.
- The Layered Dependency View draws a relation that has not started or has ended in a faded style of its own and names its dates on hover; a card's Dependencies section shows only the relations in effect today.
- The inventory's relation cells and relation filters show only relations in effect today; a cell's edit popover still lists every relation, with its phase.
- The PPM board's and the Lifecycle report's filters, the MCP impact analysis and the capability heatmap's counts and costs for AI assistants follow only the relations in effect today. "Today" is the UTC day everywhere, in the browser as on the server.

## [2.216.0] - 2026-11-26

### Added
- Stakeholder roles can be reordered with up and down arrows in the card type editor; a card's Stakeholders tab and the role picker follow that order.
- On a card's Stakeholders tab, roles that don't count toward data quality (Observer by default) now come last under **Following this card**, apart from the card's owners.

### Fixed
- Adding a stakeholder role to a card type you created no longer hides its **Responsible** and **Observer** roles and the people assigned to them; on upgrade, the roles and assignments that had disappeared come back.
- A **Responsible** or **Observer** on a card of a type you created now gets that role's permissions, as on the built-in types.

## [2.215.2] - 2026-11-26

### Fixed
- Workspace import no longer fails when the bundle holds a cost line, to-do, comment or other item saved with an empty text field, such as a cost line without a description (#1435).

### Changed
- The workspace import preview and result now say how many users will be (or were) created deactivated, and where to activate them.

## [2.215.1] - 2026-11-26

### Security
- The frontend and edge nginx images now run **nginx 1.30.8**, which fixes CVE-2026-132779 (excessive CPU usage in TLS 1.3 when `ssl_early_data` is on). Turbo EA's nginx configuration does not switch that setting on, so no installation was exposed; the normal upgrade is enough.

## [2.215.0] - 2026-11-26

### Added
- Custom languages: a **Community languages** block lists the language packs of the community library, with each one's coverage and the version it was made for, and installs or updates one in a click — checked like an imported file, added switched off, marked as community-provided and not reviewed.
- An update from the community library keeps the strings you corrected by hand, unless you choose to replace them; the review table now shows where each translation came from.
- `LANGUAGE_CATALOGUE_URL` (Helm `customLanguages.catalogueUrl`) sets the community library's address; empty switches the feature off.
- MCP: `start_ai_translation` and `stop_ai_translation` run the server's AI translation job for a whole custom language in one call.
- MCP: a custom language's English text that appears in many places is listed once by `get_untranslated_strings`, and one translation from `submit_translations` fills every untranslated string with the same English (never one already translated; `fill_identical=false` turns it off).

### Changed
- MCP: `start_ai_translation` is marked destructive and, for a job above the confirmation threshold, needs the preview's `confirm_token` to start; the token is valid only for the language and mode that were previewed.
- MCP: `submit_translations` saves on its first call with no preview or confirm token, takes up to 2000 strings per call (`MCP_MAX_TRANSLATIONS_PER_CALL`), attaches the source hashes itself and answers with counts per section instead of every key.

### Fixed
- Importing a language pack the browser cannot read now says so, instead of reporting invalid JSON.

## [2.214.0] - 2026-11-25

### Added
- Custom languages: administrators can add a language that does not ship with Turbo EA under **Settings → General** — in any script, right-to-left included — translate it, review and correct its strings, and offer it to users once it is ready.
- A custom language also translates the names of card types, fields and their options, relations, stakeholder roles and the other labels stored in the metamodel.
- Custom languages can be exported as a language-pack file (new and changed strings, all strings, the current translations, or a share pack without anything specific to your installation) and imported back after translating it anywhere; each string is checked and a report lists what was applied or rejected.
- **Translate with AI** fills a custom language with the configured AI provider — only the new and changed strings by default, keeping manual corrections — so after an upgrade only what changed needs translating.
- MCP: `list_custom_languages`, `get_untranslated_strings` and `submit_translations` let an AI assistant translate a custom language (cap `MCP_MAX_TRANSLATIONS_PER_CALL`, default 200).

## [2.213.0] - 2026-11-24

### Added
- Card Layout editor: a **Hidden from filters** switch on a section keeps its fields out of the report, PPM board and portal filter rows by default, without removing them.
- An **Add filter** chip at the end of a filter block's Fields row lists the fields not shown yet, searchable by field or section name, in the Portfolio, Flexible Portfolio, Capability Map and Lifecycle reports, the PPM board and the web portal filter dialog.
- Added filter fields are remembered with each report and saved report (and in the PPM board's link), and **Clear all** keeps them while it clears their values.
- **Add filter** also offers text, number and date fields: a text field filters on "contains", a number or percentage field on a min–max range and a date field on a from–to range, in the reports, the PPM board and the web portal filter dialog.
- Cost fields can be added as number filters only by people who may see costs; a saved report or shared link carrying a cost filter narrows nothing for anyone else, and a web portal never filters on costs.
- **View in inventory** from the Portfolio report does not carry text, number or date filters, which the inventory has no equivalent for.
- Web portals: a **Visitor filter** column in the portal's display table chooses which filters visitors see, including the subtype, tags, relations and any shown field.
- Web portal visitors can add more filters through **Add filter** (unless the portal switches it off), and their browser remembers the fields they added.
- Web portal visitors can filter on text, number and date fields: "contains", a min–max range and a from–to range.

### Changed
- Web portal filters now take several values each and offer "(empty)" for cards with no value.
- In a web portal's filter bar, tags picked from different tag groups must all match; tags from one group still match any of them.
- The web portal editor's display table groups the fields under their card-layout sections, each with a checkbox per column that ticks or unticks the whole section; a section can be folded away.

### Fixed
- A web portal filter on a multiple-select field never matched any card.
- A malformed tag or card id in a web portal filter returned an error instead of the cards.

### Security
- A web portal that hides tags no longer publishes the tag names nor accepts a tag filter.
- The public card list of a web portal is rate limited.

## [2.212.0] - 2026-11-23

### Added
- AI description suggestions are written in the language you use Turbo EA in.

### Fixed
- Applying an AI suggestion saves the description even when a suggested Hosting Type or other value no longer exists on the card type, and a save that fails is now shown instead of doing nothing.

### Security
- The translation library (i18next) is updated to a version that fixes a denial-of-service advisory (GHSA-6jcc-5g8w-32mx); Turbo EA did not use the affected function.

## [2.211.0] - 2026-11-23

### Added
- The Layered Dependency View's filter menu lists relation types below card types: untick a relation type to take its lines off the view, along with the cards only those lines kept on it.
- A card comment can be deleted from the Comments tab by its author and by anyone allowed to manage comments; its replies, its in-app notifications and its text in the history go with it, and the history records the deletion.

### Fixed
- Editing, deleting or posting a comment on a card you cannot see, or with a malformed id, now answers "not found" instead of an error or a refusal that confirmed the comment exists; a reply can no longer be attached to a comment on another card.
- A card whose comments hold a reply thread four or more levels deep lists its comments again instead of showing none.

## [2.210.0] - 2026-11-22

### Added
- An extension page can open a card in the side panel directly on the field, section or relation group to fill, as the data-quality score already does on the card page (UI SDK 1.37).

## [2.209.0] - 2026-11-22

### Added
- A change an extension makes for a signed-in person can be recorded under that person's name, so the card history shows who applied it; changes an extension makes on its own keep showing System.

### Security
- Rolling back a change set that has no author, such as one an extension made, now needs the audit-log permission, as reading it already did.

## [2.208.1] - 2026-11-21

### Fixed
- Going back from the EA Delivery tab to the Portfolio tab on the PPM page left the page link pointing at EA Delivery, so a reload or a shared link opened the wrong tab.

## [2.208.0] - 2026-11-21

### Added
- A **Filters** section on the PPM portfolio narrows the board by related cards (with their sub-cards), tags and the initiatives' own fields; it starts folded, and the active filters are kept in the page link and listed in print and export headers.
- The PPM portfolio now remembers its search, grouping, subtype, hierarchy and filters between visits, like the reports, and offers a Reset button to return to the defaults.

### Changed
- The PPM portfolio's tiles (initiatives, budget, schedule health) now follow the search, the subtype pick and the filters, on public portfolio portals too, so a portal set to a default subtype opens with the tiles for that subtype.

## [2.207.1] - 2026-11-20

### Fixed
- Fields and subtypes an extension adds to a card type are no longer lost when that card type is saved in the metamodel editor or overwritten by a workspace import, and are restored automatically at startup if they were.

## [2.207.0] - 2026-11-20

### Added
- AI assistants connected through the MCP server can use the operations of installed, licensed extensions (`list_extension_tools`, `call_extension_read`, `call_extension_write`), within the user's permissions. Extension configuration is not exposed.
- MCP tools to create tags and tag groups (`create_tag_groups`) and to add, remove or replace the tags on cards (`set_card_tags`).
- A clear button on each section of the grid filter panels.
- The query strip above the Inventory can be folded.

### Fixed
- Fields an extension adds to card types could still be edited while that extension was disabled or unlicensed; they are now read-only until it is active again.
- A query view with several lines no longer squeezes the Inventory grid to a single row.
- Creating a tag group or tag through the API with an unknown group, mode or card type now returns 404 / 422 instead of a server error.

## [2.206.0] - 2026-11-19

### Security
- **Making yourself an Observer no longer reveals a card's costs.** Cost fields on cards and relations were shown to anyone holding *any* stakeholder role on the card, even without the `costs.view` permission — and since anyone who can view a card can make themselves its Observer with one click, every user could reveal the costs of any card they could open ([#1412](https://github.com/vincentmakes/turbo-ea/issues/1412)). A stakeholder role now shows costs only when it is allowed to (see below), and the built-in **Observer** role is not.
- **Cost values no longer reach a reader through a card's history or an activity feed.** A card's **History** tab, the dashboard's recent activity, the admin summary, **My Workspace** and a change batch read by its own author (including its rollback preview) all returned the old and new cost values of an edit to users who could not see them on the card itself.
- **The Portfolio and Lifecycle reports no longer return cost fields** of cards and relations to users who may not see them on the card.
- **Cost values can no longer be overwritten or wiped by a user who cannot see them** by adding the same relation again, through a bulk relation import (Excel, MCP) or with a bulk card edit that sends empty attributes; a bulk edit's preview no longer shows them either.
- **A role denied View on a card type no longer gets that type's costs through `costs.view`** on the cards it still opens through a stakeholder role; the card already said it could not.

### Added
- **A stakeholder role's cost access is now a permission of the role.** Each role under **Admin → Metamodel → [card type] → Stakeholder Roles** has a new **card.view_costs** checkbox: holders see (and, with edit rights, change) the cost fields of their own cards without the app-level `costs.view` permission. On upgrade every existing role keeps showing costs, except Observer; a role you create afterwards starts without it. The editor warns on the Observer role that whatever it allows is open to everyone who can view the card.

### Changed
- **Check who may assign stakeholder roles.** A user who can manage stakeholders (`stakeholders.manage`, which Member has by default) can assign a role that shows costs to anyone, themselves included. Where costs must stay closed to them, remove that permission or untick **card.view_costs** on the roles they can assign.
- A stakeholder whose role has no definition for its card type — the default Responsible / Observer of a custom card type whose roles were never set up — no longer sees that card's costs. Define the role under **Stakeholder Roles** and tick **card.view_costs**, or grant the user's role `costs.view`.
- A workspace bundle exported before this release keeps the cost access its stakeholder roles had when it is imported (Observer excepted).

## [2.205.3] - 2026-11-18

### Security
- The frontend and edge nginx images now run **nginx 1.30.7**, fixing the "nginx2root" vulnerabilities (CVE-2026-123007, CVE-2026-123633, CVE-2026-123634, CVE-2026-121810, CVE-2026-113425) and CVE-2026-118899, CVE-2026-125283, CVE-2026-120967 and CVE-2026-123640. Installs that use the built-in TLS (`TURBO_EA_TLS_ENABLED=true`) serve HTTP/2 and were exposed to the critical HTTP/2 remote code execution: run `docker compose pull && docker compose up -d` (or upgrade the Helm release) now. Reloading nginx is not enough.
- The Azure Container Apps, Cloud Run, ECS Fargate and Terraform deployment examples now default to this release instead of 2.141.0, whose nginx is affected. Raise `ImageTag` / `image_tag` / `chart_version` on an existing deployment made from them.

## [2.205.2] - 2026-11-17

### Fixed
- **A relation type's key is now shown in its edit dialog**, with a note that it is the `rel:` column name and the `relation_type` value in Excel exports and imports, so the key of a custom relation type can be found after it is created ([#1406](https://github.com/vincentmakes/turbo-ea/discussions/1406)).
- **An Excel import no longer calls a relation type "unknown" when its `rel:` column is on the wrong sheet**: the preview now names the card type whose sheet the column belongs on ([#1406](https://github.com/vincentmakes/turbo-ea/discussions/1406)).
- **A relation type's verb typed in the `Relations` sheet's `relation_type` column** is now reported with the key to enter instead ([#1406](https://github.com/vincentmakes/turbo-ea/discussions/1406)).

## [2.205.1] - 2026-11-17

### Fixed
- Dragging a row in the project Gantt's task list now saves it: reorder work packages and tasks among their siblings, or move them into another work package or to the top level.

## [2.205.0] - 2026-11-15

### Added
- Pictures in decision and SoAW sections: insert one with the toolbar button, by pasting or by drag-and-drop, then resize it and align it left, centre or right. Pictures show in the preview, the printed copy and PDF, the Word export and the history, and travel with a workspace transfer.
- Links on selected text in decision and SoAW sections and in discussion comments: the Link button or Ctrl/Cmd+K sets, edits or removes a link to a web or e-mail address.
- Inline code button in decision and SoAW sections and in comments; code block and sub-heading buttons in sections.
- Tables in decision and SoAW sections: insert, select, add, move and delete rows and columns, header row, merge and split cells, and resizable columns, from the toolbar, a right-click menu in the table or the row and column handles beside it.
- Diagrams on a decision: attach existing diagrams from a searchable picker; each shows its thumbnail and name, always as the diagram is now, and can change while the decision is a draft or in review.

### Changed
- The Word export of decisions and SoAWs keeps formatting and clickable links in lists, quotes and headings too, keeps code in a monospace font and writes tables as Word tables.
- While editing decision or SoAW text, a click on a link places the caret; Ctrl/Cmd+click opens it.
- Extension UI SDK 1.35: `sanitizeRichHtml` keeps a picture only when it is one stored in Turbo EA for a decision or a SoAW, and removes style tags, forms, media and every inline style other than a table's column widths and a cell's alignment.

### Fixed
- In the Word export, a nested list's text is no longer repeated in its parent item, a numbered list no longer counts nested items, and line breaks and code blocks keep their lines.
- A web address pasted without a scheme (`www.…`) is linked with https, as a typed one is.

### Security
- Decision and SoAW text keeps only pictures stored in Turbo EA: a picture from any other address is removed when the text is saved and is never displayed.
- Stored rich text keeps only the markup the editor writes: style tags, forms, media, address-taking attributes other than a link's or a stored picture's, and inline styles other than table widths and cell alignment are removed when it is displayed.

## [2.204.0] - 2026-11-13

### Added
- **Initiative Report**: a **Report** button on a PPM initiative opens a report page of its overview, status reports, budget and costs, risks and schedule, with a toggle for each section (Risk Management alone gives a risk report), that prints or saves as PDF like the other reports ([#1398](https://github.com/vincentmakes/turbo-ea/discussions/1398)).
- The Initiative Report exports to PowerPoint: a title slide with the initiative's details, then each section shown on its own slides, as it looks on the page.
- The PPM Risk Management tab exports the risks shown to Excel and imports them back: a row with a Risk ID updates that risk, a row without one creates a risk, nothing is ever deleted, and a preview shows every row before anything is written ([#1398](https://github.com/vincentmakes/turbo-ea/discussions/1398)).
- The PPM Risk Management tab has a filter panel (search, status, score band, owner), grouping by status, owner or score band, and columns you can freeze, reorder, show and hide, remembered in your browser.

### Changed
- A report export shows a spinner while it is built and a message if it fails.
- The PPM Risk Management tab shows each risk's description and mitigation in full, wrapping long text instead of cutting it, with clickable web addresses ([#1398](https://github.com/vincentmakes/turbo-ea/discussions/1398)).

### Fixed
- Charts in a report printed or saved as PDF no longer show as white boxes in Apple Preview and on iPhone and iPad, and are no longer cut off.
- The report **Print / Save as PDF** button now opens the print sheet in Safari on iPhone, iPad and Mac.
- The PPM Budget & Costs charts no longer draw the labels of two nearly equal budget lines on top of each other.
- A report printed in the dark theme now shows its title, print parameters and the Initiative Report's section headings and their icons, which printed light on the white page and could not be seen.
- PowerPoint exports of reports with charts (Cost Analysis, Data Quality, the Initiative Report) made in Safari now include the charts, which came out blank.

## [2.203.4] - 2026-11-13

### Fixed
- An Initiative card no longer shows the SoAW tab to a role that cannot view SoAW documents, and the tab's New SoAW and delete actions follow the SoAW permission instead of the right to edit the card ([#1400](https://github.com/vincentmakes/turbo-ea/issues/1400)).
- EA Delivery opens for a role that can view architecture decisions but not SoAWs, lists only the kinds of artefact the role may view, and offers to create only the kinds it may create; its tab in PPM follows the same rule instead of opening onto a failed page.

## [2.203.3] - 2026-11-13

### Fixed
- The card preview panel asks before discarding unsaved edits when you preview another card, close the panel or leave the page ([#1397](https://github.com/vincentmakes/turbo-ea/issues/1397)).

## [2.203.2] - 2026-11-12

### Fixed
- The Cost report counts an Initiative's Budget and Actual Cost for the current fiscal year only — its PPM budget lines for that year and its cost lines dated in it — instead of the total across all years, and dashboard tiles summing an Initiative's Budget or Actual Cost now show the year's figure too ([#1362](https://github.com/vincentmakes/turbo-ea/discussions/1362)).
- The Cost report's help icons open on a tap, so they work on an iPad and other touch screens, and tapping a note beside a card's name shows the note instead of opening the card.
- With the PPM module on, the Cost report marks an Initiative whose Budget or Actual Cost is a figure typed on the card (it has no PPM lines) and therefore counts in full; a calculated figure is taken as it is.
- With the PPM module on, the Cost report labels an Initiative's Budget and Actual Cost "(PPM)" where a cost field or cost source is picked.
- Dashboard trends of tiles summing or averaging an Initiative's Budget or Actual Cost restart once, instead of showing a drop that never happened.

## [2.203.1] - 2026-11-12

### Fixed
- Excel import clears a lifecycle date whose cell was emptied, even when the row is left with no lifecycle date at all, and leaves a date untouched when the sheet omits its `lifecycle_` column instead of clearing it ([#1393](https://github.com/vincentmakes/turbo-ea/issues/1393)).

## [2.203.0] - 2026-11-12

### Added
- **MCP step links on process flows**: two new tools let an AI assistant read the steps of a draft process flow with their linked cards (`get_process_flow_elements`) and link them to Applications, Data Objects, IT Components, Organizations and called Business Processes (`link_process_flow_elements`), with the usual dry-run preview ([#1390](https://github.com/vincentmakes/turbo-ea/discussions/1390)).

### Changed
- MCP tools refuse an argument they do not take, naming it and listing the valid ones, instead of silently ignoring it.

### Fixed
- Links returned by MCP tools open the address the instance is reached at when `MCP_PUBLIC_URL` names it and `TURBO_EA_PUBLIC_URL` is unset or left at a local address such as the `http://localhost` that `.env.example` ships, instead of pointing at localhost.
- Linking a step of a draft process flow refuses a card of the wrong type for that link (an IT Component as the step's Application, for example), a value that is not a card id, and an archived card, instead of storing them; such a link could make approving the draft fail. A draft that already links a card archived since stays editable and approvable.

## [2.202.0] - 2026-11-12

### Changed
- **MCP BPMN import saves a draft**: `import_bpmn` no longer submits and publishes the diagram it imports; it saves it as a draft, based on the published flow when there is one, and returns the draft's revision and a link that opens it in the editor ([#1390](https://github.com/vincentmakes/turbo-ea/discussions/1390)).

### Added
- **MCP process-flow tools**: `import_bpmn` can update an existing draft in place (`draft_version_id`) or start a new draft from a chosen version (`based_on_version_id`), and four new tools list and read a process's flow versions (`list_process_flow_versions`, `get_process_flow_version`) and submit or approve a draft as separate steps (`submit_process_flow`, `approve_process_flow`) under the usual BPM permissions.

### Fixed
- Notifications and to-dos about a process flow being submitted, approved, rejected or withdrawn open the card's Process Flow tab on the Drafts or Published sub-tab instead of the Card tab.

## [2.201.2] - 2026-11-11

### Fixed
- The role marked as default in Users & Roles is now applied when a user is created from the application: the Create user dialog opens with it selected, and a user invited from a card's Stakeholders tab receives it instead of always becoming a Member ([#1388](https://github.com/vincentmakes/turbo-ea/issues/1388)).

## [2.201.1] - 2026-11-11

### Fixed
- Azure Hosted OpenAI works with the endpoint the Azure portal shows for newer deployments, the one ending in `/openai/v1/`: Test Connection, AI suggestions and TurboLens no longer fail with 404, and the API Version field is switched off for it because that endpoint takes none ([#1386](https://github.com/vincentmakes/turbo-ea/issues/1386)).
- A Provider URL pasted with a trailing `/openai` or as a deployment's full target URI is accepted.
- An Azure 404 in Test Connection says what to check — the Provider URL and whether API Version holds an API version rather than the model's version — instead of always reporting a missing deployment.

## [2.201.0] - 2026-11-11

### Changed
- **History of decisions and SoAWs** opens from a **History** button at the top of the page, in one view with the timeline and the selected version (or what changed in it) side by side; the side panel now holds the discussion only.
- **Mentions**: the **@** list shows each card's type, icon, subtype and parent and each decision's reference, title and standing, lists the decision's linked cards and the document's signatories, decision makers and participants first, and a **Browse…** entry and a **Mention…** toolbar button open the standard pickers to insert several mentions at once.
- **Discussion sections**: a thread is tagged to a section with a chip instead of the *About* dropdown, and chips at the top of the discussion, each with its thread count, filter the threads by section; every section shows a chat icon beside its heading (its open-thread count, or muted once all are resolved) that opens the discussion on it with the section already selected for a new comment.
- **Deleted comments** in the discussion of decisions and SoAWs shrink to one small line with their author and date, and a thread whose first comment is deleted can no longer be replied to, resolved or reopened; the replies already there stay.

## [2.200.1] - 2026-11-11

### Fixed
- A card whose children are all archived can be archived or deleted again: the dialog no longer asks for a child strategy it does not offer. Archived children stay under an archived parent, so restoring both brings the hierarchy back, and are detached — never deleted — when the parent is deleted ([#1382](https://github.com/vincentmakes/turbo-ea/issues/1382)).
- When a card has children the dialog cannot list, such as cards of a type you may not view, the archive and delete dialog now shows the child strategy choices instead of only an error.

## [2.200.0] - 2026-11-10

### Added
- **Discussion on decisions and SoAWs** ([#1376](https://github.com/vincentmakes/turbo-ea/discussions/1376)): threads with replies, tagged to a section, resolved and reopened in a panel beside the document; the discussion stays open in review and after signing, and requesting signatures, signing or rejecting warns about open threads.
- **Mentions**: type **@** in a decision or SoAW to mention a card or another decision, and in a comment to mention a colleague; a card the reader may not see reads *Restricted card* everywhere.
- **Mentioned in** lists, on a card's ADRs tab and on a decision's preview, the decisions and SoAWs that mention them; the decision editor offers **Link this card** for a mentioned card that is not linked.
- **History** of decisions and SoAWs: a timeline of everything that happened to the document, a version each time a draft is saved with changes, word-by-word comparison of two versions, and restoring an earlier version onto a draft.
- Two notification types: **Comments on decisions and SoAWs** and **Mentions in discussions**.
- Permissions `adr.comment` and `soaw.comment` (on for members and admins, off for viewers); a document's signatories can always comment on it.
- MCP: `get_document_discussion`, `get_document_history` and `add_document_comment` read and post the discussion and read the timeline of a decision or SoAW.
- The demo dataset (`SEED_DEMO=true`) shows open, resolved and rejection threads, mentions and three versions of a draft on its decisions, and an open thread on a SoAW; an existing demo install gets them once on its next start.

### Changed
- Review events of decisions and SoAWs (sent for review, signed, recalled, rejected) are now kept, and recent activity shows them to readers who may open the document.
- A rejection reason opens a thread in the discussion and a signing note becomes a comment, so neither is lost when signatures are recalled; signing a SoAW can now carry a note.
- Any signatory holding the sign permission may reject a SoAW, as for decisions.
- The decision editor links cards through the standard card picker.

### Fixed
- Review events of decisions and SoAWs were shown live but never stored.
- A signer's note was wiped when signatures were recalled.

## [2.199.0] - 2026-11-10

### Added
- **The decision register shows what is in force** ([#1376](https://github.com/vincentmakes/turbo-ea/discussions/1376)): every signed decision has a standing — Scheduled, In force, In force (amended), Superseded, Revoked or Expired — worked out from its dates, its revisions and the decisions that act on it, never set by hand; the register gains a Standing column, filter and grouping, and an **In force** preset.
- Decisions link to each other by kind — **Replaces**, **Amends**, **Revokes** or **Relates to**, with an optional note for partial cases — shown on both decisions and taking effect once the acting decision is signed and effective.
- A signed decision is revoked or replaced through a new signed decision: **Revise → Replace with a new decision** or **Revoke** opens a pre-filled draft.
- An amended decision offers **Create consolidated revision**, a revision that folds the amendment in, names the amending decision and carries a change summary.
- Decisions carry a **Decided on**, an **Effective from** and an optional **Valid until** date: a decision not yet effective is Scheduled, one past its date is Expired.
- Decisions record their **decision makers** and **participants**, as users or plain names, separately from the signatories; **Add decision makers** adds them as signatories in one click.
- Files can be attached to a draft decision, with the same formats and 20 MB limit as card attachments; they lock with the decision and carry into its revisions.
- **Record as decided** enters a decision taken outside Turbo EA without signatures, labelled Recorded; it needs the new `adr.record` permission (Admin role by default) and is logged in the Security & admin log.
- The author of a decision is notified when a signed decision replaces, amends or revokes it (**ADR Standing Changed**).
- The register has Decided on, Effective from, Valid until and Decision makers columns, and a **Show earlier revisions** switch.
- The decisions spreadsheet export adds the standing, the three dates, decision makers, participants and the replaces / amends / revokes / consolidates links; the Word and PDF exports show the dates, people, linked decisions, file names and the recorded line.
- Statements of Architecture Work follow the same revision rules as decisions: one open revision at a time, a banner on an earlier revision pointing to the current one, and a revisions strip.
- MCP: a `revise_adr` tool starts the next revision of a signed decision; `list_adrs` filters by standing; `create_adr` and `update_adr` take typed links, dates, decision makers and participants.
- Extension SDK 1.17: decisions read through the decisions bridge carry their standing, whether they are the current revision, their decided-on / effective-from / valid-until dates and whether they were recorded rather than signed.
- UI SDK 1.34: decision panels and the `adr.header` slot receive the decision's standing and whether it is the current revision.

### Changed
- A revision keeps its decision's number, shown as *ADR-012 · Rev 2*; decisions revised earlier keep the numbers they were issued and read as one decision.
- The register, a card's ADRs tab and the initiative views list the current revision of each decision (and a revision being drafted); earlier revisions show a banner pointing to the current one.
- A decision or SoAW sent for review can no longer be edited: recall the signatures first. Only its linked cards (a SoAW's initiative) can still change.
- Extension panels on a decision are read-only whenever it is not a draft (UI SDK 1.34).
- Signatures can only be requested from a draft decision, and from a draft or approved SoAW.
- A rejection returns a decision or SoAW to draft without changing its revision number.
- Only draft SoAWs can be deleted.
- MCP `list_adrs` and `list_soaws` hide earlier revisions by default (`include_earlier` adds them).
- Related decisions on a decision are shown as **Relates to** links; TurboLens assessment references on decisions are no longer stored.

### Fixed
- A signed decision or SoAW could be revised twice in parallel, after which its revision list failed to load.
- Related decisions were stored but never shown.
- Signing, recalling or rejecting one decision or SoAW could close the signature to-dos of another with the same name or reference.

## [2.198.2] - 2026-11-10

### Fixed
- AI suggestions work with OpenAI-compatible servers that refuse JSON mode or a custom temperature — LM Studio, and gateways in front of it such as Bionic — whatever form their error takes: the request is sent again without the refused parameter, with no setting to change ([#1372](https://github.com/vincentmakes/turbo-ea/discussions/1372)).
- **Test Connection** for OpenAI-compatible and Azure OpenAI providers sends the same request a suggestion does, so it no longer passes while every suggestion is refused, and it names any parameter the provider does not accept.
- An AI answer that wraps its JSON in a sentence or in the model's reasoning is read correctly instead of producing an empty suggestion.

## [2.198.1] - 2026-11-10

### Fixed
- In the Layered Dependency View, a card keeps its type line when another **Show on card** option such as Alias is ticked beside it: the type is the first of the card's two lines instead of disappearing as soon as anything else is shown (#1377).

## [2.198.0] - 2026-11-10

### Changed
- Inventory relation columns are now one per relationship, headed by its verb and card type (*uses IT Component*), so two relation types between the same card types, or the two directions of a self-referencing one, each get their own column; saved views and layouts keep their relation columns.

## [2.197.0] - 2026-11-10

### Added
- In a query view, click a card type in the query string to add a column after Name listing, for each row, the cards at that step that made it match — such as the Applications and the end-of-life IT Components behind each Organization; click it again to remove the column, and the choice is saved with the view.

## [2.196.0] - 2026-11-10

### Added
- Query views can combine several query lines — AND within a group, OR between groups — so one view can list several card types, such as Applications and Organizations together; add a line with the plus in the inventory query builder, or through the MCP server with `all_of` / `any_of`.
- Query views can filter on end-of-life status — End of Life, Approaching EOL, Supported, Unknown or none — at the start card or at any relation step, such as *Applications that use an IT Component at End of Life*; the Views list shows how many conditions a query view has.
- An **Inventory views** dashboard widget lists your saved inventory views — all you can open, your own or those shared with you, optionally query views only — and opens one in a click.

## [2.195.0] - 2026-11-09

### Added
- **Multi-hop query views in the inventory**: a saved view can carry a chain of relations with lifecycle, subtype, field-value, approval-status, data-quality band, tag and specific-card conditions (with an *Include sub-cards* switch) at each step — such as *Organizations that use an active Application which an On Track Initiative affects* — re-run every time the view opens; build or edit one with the query builder above the grid (**New query view** in the Views tab), or have an assistant create it through the MCP server ([#1366](https://github.com/vincentmakes/turbo-ea/discussions/1366)).
- Four MCP tools, `query_cards`, `list_inventory_views`, `save_inventory_view` and `list_tag_groups`, answer multi-hop questions in one call and save the query as an inventory view.
- A `/inventory?view=<id>` link opens a saved inventory view directly.

### Fixed
- A saved view's OData feed now returns only the cards its query selects.

## [2.194.0] - 2026-11-08

### Added
- **Layer boxes in the Layered Dependency View follow their cards**: a layer box (and a box of grouped relations) grows by itself as you drag a card against its edge, so cards can be moved beyond where the box first ended, and shrinks back as you move the card back, never below its original size; Create diagram keeps the size ([#1295](https://github.com/vincentmakes/turbo-ea/issues/1295)).

### Changed
- **Relation values include yes/no details**: with "Show relationship values" on, the Layered Dependency View lists every ticked yes/no detail after the verb, so a CRUD relation reads *CRUD [Create · Read]* instead of a bare *CRUD* ([#1285](https://github.com/vincentmakes/turbo-ea/issues/1285)).
- **Long relation labels wrap instead of being cut off** in the Layered Dependency View: a label too long for one line continues on a second line, the values below the verb, so *is supported by [Create · Read · Update · Delete]* reads in full.

## [2.193.0] - 2026-11-06

### Added
- Inventory: **Parent** in the Group by menu shows cards as a tree, alone or within any grouping; a child whose parent is elsewhere shows its ancestors before its name.
- Inventory: a level stepper next to Group by expands or collapses the parent tree one level at a time.

## [2.192.0] - 2026-11-06

### Added
- Cost Report and Capability Map: an **Attribution** choice (Full or Split equally) decides how a related card linked to several cards is counted; shared sources are marked, and the choice is saved with the report ([#1362](https://github.com/vincentmakes/turbo-ea/discussions/1362)).
- The `get_cost_treemap` and `get_capability_heatmap` MCP tools take the same `attribution` option.

### Fixed
- The Cost Report's Total Cost no longer adds a related card once per card it links to; it counts each related card once.
- Grouping the cost treemap by a related type lists a card under every group it links to, in a fixed order, instead of one arbitrary group.

## [2.191.0] - 2026-11-05

### Added
- The six built-in stakeholder roles now come with a default description in every language, filled in on existing workspaces wherever the role has none.

### Fixed
- The card type drawer's Save button now also saves a stakeholder role being edited on the Stakeholder roles tab.
- Clearing a stakeholder role's description and saving now removes it, instead of keeping the old text.
- A translation you entered for a built-in stakeholder role's name or description is no longer overwritten when the server restarts.

## [2.190.0] - 2026-11-05

### Added
- A field's help text is now shown while a card is read, as an info icon beside the field's label, and as a tooltip on the field's column header in the Inventory.
- Stakeholder role descriptions are shown to users: as an info icon beside the role on a card's Stakeholders tab, under the role's name in the role picker, on the role's Inventory column header, in My roles and in the stakeholder directory; descriptions can be translated per language ([#1351](https://github.com/vincentmakes/turbo-ea/discussions/1351)).
- Admin → Metamodel → Lifecycle phases lets administrators explain what each lifecycle phase means in their organisation, per language; the text appears as an info icon beside the phase on every card's Lifecycle section ([#1351](https://github.com/vincentmakes/turbo-ea/discussions/1351)).
- Each lifecycle phase comes with a default explanation in every language; administrators can edit or clear it under Admin → Metamodel → Lifecycle phases.

### Changed
- The collapsible **Help** note under a field while editing a card or answering a survey is replaced by the same info icon shown beside the field when reading, so help looks and works the same in both modes.

### Fixed
- Role names in My roles, the stakeholder hover card and the stakeholder directory now follow the user's language.

## [2.189.0] - 2026-11-05

### Added
- The task list in an initiative's Gantt tab can be sorted by title, completion, responsible, start date or end date by clicking a column header; nested work packages and tasks stay under their parent.

### Fixed
- The expand/collapse arrow in the Gantt task list no longer shows as an emoji play button on iOS Safari.

## [2.188.0] - 2026-11-04

### Added
- Custom EOL products: when endoflife.date has no entry for a product, define it yourself with its release cycles and link cards to it like any endoflife.date product. Its status shows on the card, in the inventory's End of life column, in the EOL report and in the data quality figures.
- Define a custom EOL product straight from a card's End of Life section, through a quiet link under the product search that opens the form with the card's name (or what you typed) filled in, and add a missing cycle from the cycle list.
- Settings → EOL → Custom products: one row per product with its cycle count, latest cycle and version, worst status and linked cards, with filters, column freeze and reorder. Click a product to open a side panel where its details and release cycles are edited in place. A product or a cycle that cards still link cannot be deleted; rename the cycle instead, and its cards move with it.
- The product panel's Contribute tab drafts the product's endoflife.date file, with a readiness checklist, the category and a release policy summary saved on the product, and opens it on GitHub so you can contribute the product from your own account.
- "Switch to endoflife.date product…" moves a custom product's cards onto endoflife.date once it tracks the product, cycle by cycle; the grid points out custom products that endoflife.date now appears to cover.
- The EOL report's Source filter and badges distinguish custom products from endoflife.date and from dates entered by hand.
- A custom EOL product's description can be suggested by AI, like a card's, when AI suggestions are enabled.
- End of Life can be tracked on any card type, custom ones included: turn on the End of Life section in the type's card layout and the type joins the card section, the EOL report, coverage figures, dashboards, the inventory column, bulk linking and the extension SDK's EOL status. It stays on by default for Applications and IT Components only.

### Changed
- The data quality and dashboard end-of-life coverage label "Linked to endoflife.date" now reads "Linked to an EOL product", since a link to a custom product counts too.
- A card's End of Life status chip follows the same rule as the EOL report, the inventory column and the dashboards: Supported, Approaching EOL (within six months of the EOL date, or once active support has ended) or End of Life. The card no longer shows a "Security fixes only" status of its own.
- A cycle whose active support is marked as already ended counts as Approaching EOL until its end of life, as endoflife.date treats it, on custom and endoflife.date products alike.
- Every custom EOL cycle now needs an End of life value: a date, No end of life announced, or Already ended. Active support may stay unknown.
- The card's End of Life section only offers Link, Change and Unlink to users who may edit the card.

### Fixed
- The card layout's End of Life switch showed the section as visible on card types where it never appeared; it now shows the section's real state.

## [2.187.0] - 2026-11-04

### Added
- EA principles can be exported to Excel and imported back from Admin → Metamodel → EA Principles: a re-import updates the principles you edited, skips the unchanged ones and creates the new ones, with a preview of every change before anything is saved.
- Every EA principle now has a reference number (P-001, P-002, …), shown next to its title; existing principles are numbered on upgrade.
- Architecture decisions can be exported to Excel and imported from GRC → Governance → Decisions: the export follows the current filters, and the import creates a draft decision per row, linking cards by name and related decisions by reference, while skipping decisions that already exist.

## [2.186.7] - 2026-11-04

### Fixed
- AI suggestions and portfolio insights work again with Anthropic Claude models that no longer accept a custom temperature, and Test Connection now fails or passes the same way a real suggestion does.
- When the AI provider refuses a request, the error now says so and gives the provider's reason instead of reporting the provider as unreachable.

## [2.186.6] - 2026-11-02

### Changed
- The dashboard's to-do, active-user and data-quality tiles use the same green as every other success indicator; it was a near-identical shade of its own.
- A few near-identical shades were merged into the palette colour they stood next to: the matrix report's diagonal highlight in light mode, the extension-update notification orange, the timeline's reset mark, the ink, rules and secondary text of printed reports, the approved-signature fill, and the BPMN properties panel's dark surface. None of them differs by more than a barely perceptible step.

## [2.186.5] - 2026-11-02

### Fixed
- Expanding a card's relations again on a diagram no longer brings back the related cards or relation lines you had removed from the canvas while the group was expanded; an orange `!` on the card restores them when you want them back.
- Collapsing and re-expanding a card's relations on a diagram puts the related cards back where you had arranged them, as the collapse confirmation always said it would.

### Security
- Extension licence files are now stored encrypted at rest. Existing licences are encrypted on upgrade. **Upgrade note:** rotating `SECRET_KEY`, or restoring a database onto a host with a different one, now disables paid extensions until each licence file is pasted again under Admin → Extensions; nothing else is affected.
- ServiceNow connection credentials are stored through the same encryption helper as every other secret, so they are redacted wherever other secrets are.

## [2.186.4] - 2026-11-02

### Changed
- Lifecycle phase colours are the same on every screen: the Lifecycle report, the inventory's phase filter chips and group headers, the web portal's lifecycle bar and the Layered Dependency View now use the card page's set (grey plan, blue phase-in, green active, orange phase-out, red end of life).
- Risk levels use one severity scale everywhere: the risk matrix and a card's history tab show "low" in the same green as the risk badges.
- The capability, process and value-stream catalogues highlight the selected item in the brand blue rather than magenta.
- Secondary and disabled icon greys follow the theme, so they dim correctly in dark mode instead of staying a fixed light-mode grey.
- In dark mode, a hovered edge in the TurboLens architecture diagram uses the same light-blue highlight as the Layered Dependency View.

### Security
- Updated the frontend build's transitive development dependency `minimatch` to 11.0.4 to clear the open Dependabot advisory (GHSA-g3hv-75wg-m249, pattern amplification in glob matching); it does not ship in the application images.

## [2.186.3] - 2026-11-02

### Security
- Confirmation dialogs (restore, archive and delete a card; archive a role; delete a field, section or stakeholder role) now escape the names they quote, so a card or label named with HTML can no longer inject markup into the page.

### Fixed
- The stakeholder-roles list endpoint now requires a signed-in user instead of answering anonymous requests.

## [2.186.2] - 2026-11-01

### Changed
- Upgraded the bundled DrawIO editor from v31.5.3 to v32.6.9.
- Upgraded `bpmn-js` from 18.31.0 to 18.31.1.

## [2.186.1] - 2026-10-31

### Fixed
- The Description, Lifecycle and attribute section headers on a card, and the permission group headers in role management, are no longer a button nested in a button, which browsers flagged and screen readers announced twice.
- Saving a report thumbnail or exporting a report no longer logs three font-stylesheet errors in the browser console.

## [2.186.0] - 2026-10-31

### Changed
- UI SDK 1.33: extension charts can now draw scatter plots and shaded reference areas through the shared chart loader (`loadECharts`); the deprecated `loadRecharts` and `useChartTheme` entries are removed and the Recharts library is no longer shipped.

## [2.185.0] - 2026-10-31

### Added
- A **Data quality leaderboard** dashboard widget ranks the people who hold stakeholder roles by the average data quality of their cards, or by how many cards they hold, from a minimum number of cards; it can be narrowed to some card types or roles, counts only the roles that count for data quality by default, never counts a card the reader cannot see, and ships on the Overview dashboard of new installations (existing ones add it from **Add widget** or get it with **Reset to default**).

## [2.184.1] - 2026-10-31

### Fixed
- The Business Process card type's fallback colour (shown where the metamodel defines none, such as the compliance filter chips) was an older palette's orange instead of the seeded green every other BPM surface uses.

### Security
- Updated the frontend build's transitive development dependencies `qs` (to 6.17.1), `fast-uri` (to 3.1.9) and `zod` (to 4.6.7) to clear the open Dependabot and `npm audit` advisories; none of them ships in the application images.
- Two dashboard test helpers built a regular expression from a label without escaping every metacharacter (CodeQL "Incomplete string escaping"); they now escape all of them.

## [2.184.0] - 2026-10-30

### Added
- A card's data quality score now says what to fill: hovering it lists the three things that would raise it most and how many points each would add; clicking it opens the full breakdown as a side panel that stays open while you edit, with what already counts and, while empty required fields hold the score at 0%, which fields those are and what the score would be without them; each item is a link that opens the section where it is filled in edit mode, on that field (or the add dialog for a relation, the tag editor, or the add-stakeholder form).
- TurboRPG mode (gamified data quality), an option administrators can turn on in Settings → General: saving a change that raises a card's data quality sends a glowing +X% flying from the section you saved to the score, which flashes and glows on impact and fills up like a health bar; a slim score bar follows you down the card page — click its score to open the breakdown; reaching the green band or 100% earns a short burst of confetti, and clearing data makes the points fly off the bar back to the section. Off by default; users with reduced motion turned on see the change without animation.

### Fixed
- A yes/no field set to **No** now counts as filled for the data quality score, like any other maintained value; it used to score as empty, so the breakdown promised a gain that choosing No never delivered. Scores are recomputed when the server starts.

### Changed
- Related cards on a card's page are real links: middle-click, Ctrl/Cmd-click or right-click → *Open in new tab* on a relation, a hierarchy parent, child or breadcrumb, a Lineage predecessor or successor, a row of the **+N in sub-items** list, a stakeholder's hover card or a BPM step's linked process now opens it in a new browser tab, while a plain click still opens it in place.

## [2.183.0] - 2026-10-30

### Changed
- The BPM dashboard's process-type, maturity and automation charts, the process assessment trend and the PPM cumulative cost charts are drawn with the same ECharts engine as the dashboards and reports; Recharts is no longer used by the application (the extension SDK keeps `loadRecharts` until UI SDK 2.0).

### Fixed
- BPM maturity and automation charts showed raw option keys (`fullyAutomated`, `defined`, …) instead of the translated option labels and dropped every other axis label; the maturity and risk chips in the top-risk table showed raw keys too.
- The PPM cost charts lost their value-axis labels and clipped the budget-line labels in right-to-left locales.
- Dates formatted by the workspace date format used the browser's language for the month name, so an Arabic (or German, …) interface showed English months and right-to-left pages read them in the wrong order; the month now follows the interface language.
- The PPM cumulative cost charts labelled only every other month in right-to-left locales; every month is labelled.
- The BPM dashboard's risk and maturity chips always used white text, unreadable on the yellow "Defined" maturity; the text colour now follows the chip's fill.
- The BPM dashboard's risk chips fall back to the same severity scale as the Process Navigator when a risk level option has no colour (they previously used their own red/orange/green scale), and show the translated option label instead of the raw key. Process cards and drawers whose type or overlay colour is pale now show dark text and controls on the header instead of white.

## [2.182.0] - 2026-10-30

### Added
- UI SDK 1.32: `loadECharts` resolves the ECharts wrapper, the theme-aware chart chrome and the option helpers core's dashboards and reports draw with; `loadRecharts` and `useChartTheme` are deprecated and will be removed at UI SDK 2.0.

### Changed
- The Cost report treemap and the Data Quality report's completeness and end-of-life coverage charts are drawn with the same ECharts engine as the homepage dashboards: one look in light and dark mode, mirrored correctly in right-to-left locales, and crisp in PowerPoint exports.

### Fixed
- Counts in Arabic and Russian fell back to English for most numbers (for example "58 total items" in a Data Quality tooltip) because the plural forms for the few, many, two and zero categories were missing; every plural string now carries the full set for both languages.

## [2.181.0] - 2026-10-28

### Added
- **Editable homepage dashboards**: administrators can click **Customize** on the homepage to drag, resize and remove widgets on a 12-column grid, then **Save** or **Discard** the changes. A widget resizes from its right or bottom edge, by mouse or by touch, and the widget beside it adjusts as you drag: it narrows when its neighbour grows and widens back when it shrinks. A widget snaps to the grid as you resize it, the landing area is marked in blue, and the page keeps room under the last row so it can be dragged taller. On a narrower window the widgets reflow to six columns, and on a phone to one, instead of piling up. **Undo** and **Redo** step through the changes made since Customize was opened (Ctrl+Z / Ctrl+Shift+Z). A new permission, **Manage homepage dashboards** (`admin.dashboards`), granted to the Admin role by default, controls who may do this.
- **Add widget** catalogue, grouped as KPIs, Charts, Overview, My Workspace and Admin: any built-in widget can be placed on any dashboard, and a widget removed by mistake, such as Recent activity, is restored by adding it again.
- **KPI tiles** of your own: count cards of a type (optionally by subtype, approval status or lifecycle phase), or sum or average a number, cost or percentage field. Each tile keeps a trend arrow, which starts the day after the tile is saved.
- **Chart widgets** drawn as bar, column, stacked column, line, pie, donut, a banded gauge (a share, a score or a count against a target, with warn and good thresholds), heatmap (two dimensions), treemap or sankey (a relation type, with a dimension of your choice at each end, down to the cards themselves), grouping cards by type, subtype, approval status, lifecycle phase, data quality, month created, a single-select or yes/no field, a related card (Applications per Organization), each card of a type (a treemap of cost per application), EOL coverage, or go-live and end-of-life month. Four ready-made charts — applications per organization, end-of-life calendar, stale cards by type, Organization → Application — sit in the catalogue. A click on a bar, slice or card node opens the inventory, report or card behind it, **Show values on the chart** prints the figures on bars, columns, tiles and cells, and a chart keyed by card says under the chart when only its largest cards are shown.
- **Measures, filters and shares** on charts and KPI tiles: sum or average the relations of a type per card or data quality; narrow to orphaned, stale, without stakeholders, missing an end-of-life, or cards that have or lack a relation of a type; show a share of the unfiltered count. KPI tiles can show a 30-day sparkline and an "of N" or share figure. Cost sums count only the cards live in the current fiscal year, like the Cost report, and name the year.
- **Module tiles**: risks by level and status, open and overdue risks, compliance scores by regulation, PPM schedule health and initiatives at risk, BPM maturity and processes without a diagram, offered when the module is on and you hold its permission.
- New dashboards, **Duplicate** of an existing one, and **Access** by role: each dashboard can be limited to chosen roles, or left open to everyone; the Admin dashboard ships with Access set to the roles that may manage users, and the settings name the permissions its widgets need.
- **Hide**, reorder and **Reset to default** for dashboards: a built-in dashboard can always be restored to the widgets Turbo EA ships with, and a custom one can be deleted. Every dashboard change is recorded in the Security & admin audit log, and dashboards travel with a workspace transfer.

### Changed
- The homepage tabs Overview, My Workspace and Admin are now dashboards built from widgets; they look as before until an administrator changes them, and upgrades never overwrite a customized dashboard.
- The trend caption under the KPI tiles now shows the comparison window actually used, instead of always saying 30 days while the history is shorter.

## [2.180.3] - 2026-10-28

### Fixed
- Roles with keys longer than 20 characters can now be assigned to users, used in SSO invitations and set as the default sign-up role; saving such a user used to fail with a server error ([#1330](https://github.com/vincentmakes/turbo-ea/issues/1330)).


## [2.180.2] - 2026-10-28

### Changed
- Maintenance of extension license handling.

## [2.180.1] - 2026-10-28

### Fixed
- **Manage relation values** on Business Process → Application saves again: hiding a built-in Usage value or adding a value was always refused with "cannot be edited" ([#1327](https://github.com/vincentmakes/turbo-ea/issues/1327)).
- When **Manage relation values** refuses a change to a built-in type or value, the message is now in the user's language and names the value by its label.
- Relation attributes are translated in every language: the Usage values of Business Process → Application (Creates, Reads, Updates, Deletes, Orchestrates), Usage Type, Support Type, the Create / Read / Update / Delete flags and Annual Cost. Existing installations receive them on the next restart.
- Arabic: four relation verbs showed the name of an attribute (“usage type”, “support type”, “usage”) instead of the verb; they now read *uses*, *supports* and *is supported by*.

## [2.180.0] - 2026-10-28

### Added
- Every record an AI tool creates through the MCP server now says so: cards, diagrams, risks, decisions (ADRs), statements of architecture work, comments and process-flow versions carry the channel that made them (**web**, **MCP**, API, extension or system) next to the person who made them. The card header, the inventory (two optional columns and an **Origin** filter), a card's History tab, the diagrams gallery and each module's created-by column show a **via MCP** marker; nothing is shown for records made in the web UI.
- Creating or editing a diagram from an AI tool now has a real dry run: the backend checks the permission, the card links and what the user may read, then rolls everything back and returns the verified preview, including which card links an edit would add or remove.

### Changed
- Every call an AI tool makes through the MCP server, previews included, is now one mutation batch in **Admin → Audit log → Changes**. A preview shows as a *Dry run* batch, so an administrator can see what an agent proposed as well as what it committed. Previously the diagram, BPMN import, comment, ADR signing and lifecycle tools recorded nothing on preview, and three of them recorded nothing on commit either.
- Diagram creation, edits and deletion are now recorded in the Changes audit log — from the web UI as well as from an AI tool. Rolling back a batch deletes a diagram it created, unless the diagram has been published since; a diagram edit is reported as not reversible, because the previous canvas is not kept.

### Fixed
- The MCP `create_diagram` tool's preview no longer skips the backend: card links are verified before anything is committed, instead of being rejected only on commit.

## [2.179.0] - 2026-10-26

### Added
- MCP: `MCP_ALLOWED_HOSTS` lists extra host names the MCP endpoint accepts, for a proxy that forwards a host name other than the public one, such as Azure Front Door in front of an Azure Container Apps route. Without it, those connections fail with *421 Misdirected Request* ([#1323](https://github.com/vincentmakes/turbo-ea/discussions/1323)).

### Fixed
- MCP: with Docker Compose, `MCP_ALLOWED_ORIGINS` and `MCP_OAUTH_ALLOWED_REDIRECT_URIS` set in `.env` now reach the MCP server; they were previously ignored.

## [2.178.0] - 2026-10-23

### Added
- A card-list web portal can now be narrowed with the same filters as the Application Portfolio report: related cards (optionally including their sub-cards), tags, the card's subtype and select or yes/no fields, and relation subtypes. Visitors only ever see the matching cards, and the filter settings are never sent to the visitor's browser.

### Changed
- On a card-list portal, tags picked from two different tag groups must both be on a card, as in the portfolio report. A portal created before this version keeps its previous subtype and tag filters exactly as they were until it is next saved; the portal dialog warns before that save changes which cards it shows, and the Security log records the change.

### Fixed
- Saving a web portal in the settings dialog no longer drops an approval-status filter set through the API or the demo data.
- AI suggestions and TurboLens work again with OpenAI's GPT-6 models, on OpenAI and Azure Hosted OpenAI alike, which refuse the custom temperature and the older `max_tokens` setting that Turbo EA used to send. When a model refuses a setting, the request is retried without it ([#1319](https://github.com/vincentmakes/turbo-ea/discussions/1319)).
- **Test Connection** for OpenAI now sends a short request to the configured model. A model your OpenAI project may not use fails the test with OpenAI's own reason, instead of passing the test and failing every real request with an unexplained 403.

## [2.177.1] - 2026-10-23

### Security
- The frontend and edge nginx images now run **nginx 1.30.6** (on Alpine 3.24.3), fixing CVE-2026-15176, CVE-2026-93479 and CVE-2026-97205 in nginx's core HTTP module.
- **DOMPurify** is updated to 3.4.17, which fixes three sanitizer bypasses (GHSA-cg2g-xh64-v4q7, GHSA-mrv2-3pqr-j5jr, GHSA-c6gr-qvv4-5v3f). Turbo EA does not use any of the affected options.

## [2.177.0] - 2026-10-22

### Added
- **Kazakhstan Tenge (KZT, ₸)** is available in the currency selector under Admin → Settings → General, and cost values show the ₸ sign.

### Fixed
- The **TIME Model** example in the calculation editor's **Formula Reference** now uses the built-in **Functional Suitability** and **Technical Suitability** fields, so it can be copied into a calculation on Application and saved as-is. It used to read two fields no built-in type has, which the editor refused to save ([#1310](https://github.com/vincentmakes/turbo-ea/discussions/1310)).

## [2.176.0] - 2026-10-22

### Added
- **Lifecycle report filters**: once a card type is picked, the Lifecycle report offers the same filters as the Flexible Portfolio (related cards, tags, subtype, select fields, relation subtypes) plus a search box. A caption shows how many cards match, and the filters are saved with the report and listed in the header of a print or export ([#1305](https://github.com/vincentmakes/turbo-ea/discussions/1305)).
- **Lifecycle report sorting**: a **Sort by** menu orders the timeline and the table by name, type, subtype, current phase, any phase date or a select field such as Business Criticality (in the order of its options), ascending or descending ([#1305](https://github.com/vincentmakes/turbo-ea/discussions/1305)).
- **Include sub-cards**: in the Portfolio, Flexible Portfolio and Lifecycle reports, picking a related card such as a parent capability can also match the cards linked to anything beneath it ([#1305](https://github.com/vincentmakes/turbo-ea/discussions/1305)).

### Changed
- Lifecycle report: cards without a value for the sorted column now come last in both directions, and the timeline rows follow the same order as the table instead of the order the server returned them in.

## [2.175.2] - 2026-10-22

### Fixed
- MCP: a connection made through Microsoft Copilot Studio (or any client that registers once and keeps its client id) keeps working after the MCP server restarts or is upgraded; it used to fail at sign-in with *redirect_uri is not registered for this client* until the tool was recreated. Tools created before this version need recreating once ([#1307](https://github.com/vincentmakes/turbo-ea/discussions/1307)).
- MCP: a request with an expired or unknown access token now gets a `401` that tells the client to refresh or sign in again, instead of reaching the tools and answering *Not authenticated* ([#1307](https://github.com/vincentmakes/turbo-ea/discussions/1307)).
- MCP: a Turbo EA backend that is restarting or unreachable no longer signs every MCP user out; the session is kept, and the client is told to retry.
- MCP: the OpenID discovery address `/.well-known/openid-configuration/mcp`, which some clients probe, now reaches the MCP server instead of returning the web app's page; token requests sent as JSON are accepted, and token responses are marked as not cacheable.

### Added
- `MCP_ALLOWED_ORIGINS` lists extra browser origins the MCP endpoint accepts. The MCP admin guide has a Microsoft Copilot Studio section.

## [2.175.1] - 2026-10-21

### Fixed
- MCP: previewing a bulk write of more than 20 rows (`update_cards_bulk`, `create_cards_bulk`, `archive_cards`) no longer fails with *Missing or invalid confirm_token*; the preview comes back with the `confirm_token` the commit needs ([#1302](https://github.com/vincentmakes/turbo-ea/issues/1302)).
- MCP: `upsert_relations_bulk`, `assign_stakeholders`, `create_risks`, `update_risks`, `set_card_logos` and `clear_card_logos` now follow the same preview → confirm cycle, so a commit above 20 rows can be confirmed, and every one of their previews and relation writes appears in the audit log with its own batch ([#1302](https://github.com/vincentmakes/turbo-ea/issues/1302)).
- The audit log shows a finished MCP preview as *Dry run* rather than *Committed*.

### Security
- MCP: a commit above 20 rows is now accepted only with the `confirm_token` of a preview of the same tool, made by the same user within the last 15 minutes, and each token confirms a single commit; any other value used to be accepted. The backend enforces this limit whatever `MCP_BATCH_CONFIRMATION_THRESHOLD` or `MCP_REQUIRE_DRYRUN_FIRST` are set to, so those settings can only tighten it ([#1302](https://github.com/vincentmakes/turbo-ea/issues/1302)).

## [2.175.0] - 2026-10-21

### Added
- **Relation details in Mass Edit**: adding links in bulk for a relation type that carries details (flow direction, usage type, the create/read/update/delete flags…) sets them on every link, and re-running **Add link** over cards already linked updates their details without clearing the ones left empty ([#1293](https://github.com/vincentmakes/turbo-ea/issues/1293)).
- **Mandatory relations scoped per subtype**: the subtype template dialog lists the card type's mandatory relations under **Relations not required for this subtype**, and a ticked one no longer blocks approval, lowers data quality or shows as **Required** for cards of that subtype; saving re-scores the type's cards at once ([#1296](https://github.com/vincentmakes/turbo-ea/issues/1296)).

### Fixed
- Changing which fields a subtype hides now re-scores the type's existing cards straight away, instead of leaving their data quality stale until each one is next edited.
- Saving a subtype template, a field, a section, the card layout or the data-quality weights in the card-type editor now shows that it is saving and cannot be sent twice (the subtype template dialog used to need two clicks to close), a failed save is reported where you made it, and re-scoring a type's cards after such a change is much faster on large landscapes.

## [2.174.0] - 2026-10-21

### Added
- **Rename a subtype**: a pencil beside each subtype chip in the card-type editor edits its label in place (Enter or clicking away saves, Escape cancels); the key cards store and the subtype's translations stay as they are ([#1291](https://github.com/vincentmakes/turbo-ea/issues/1291)).
- **Reorder select options**: up and down arrows beside each option in the field editor change the order every menu and filter lists them in, and the chips of a multi-select value on cards and in the Inventory now follow that order ([#1292](https://github.com/vincentmakes/turbo-ea/issues/1292)).
- **Take a field out of its group** in the card layout editor by dropping it on the "Drop here to take a field out of its group" zone at the bottom of any column that holds a group ([#1286](https://github.com/vincentmakes/turbo-ea/issues/1286)).

### Changed
- **Field help text needs no extension**: every metamodel admin can now write a field's help text in the field editor; only custom field types still come from an extension ([#1297](https://github.com/vincentmakes/turbo-ea/issues/1297)).
- **Help text is translated with the rest of the card type**: once a field has help text, the Translations dialog lists it under the field for every language, and an English edit there also updates the field's default help ([#1297](https://github.com/vincentmakes/turbo-ea/issues/1297)).

## [2.173.0] - 2026-10-21

### Added
- **Subtype filter on the Application and Flexible Portfolio reports**: the Fields filter row now starts with a Subtype filter for card types that have subtypes, including an *(empty)* choice; it is saved with the report and carried into **View in inventory** ([#1294](https://github.com/vincentmakes/turbo-ea/issues/1294)).
- The Inventory's card preview panel no longer blocks the page: the grid and the filter sidebar stay scrollable and clickable while a card is previewed, so you can open the next row without closing the panel first ([#1289](https://github.com/vincentmakes/turbo-ea/issues/1289)).

### Fixed
- Going Back from a card to the Inventory keeps the search you had typed, instead of clearing it while every other filter was restored ([#1287](https://github.com/vincentmakes/turbo-ea/issues/1287)).
- The empty choice of a yes/no field's editor now reads "Not set" instead of "None" ([#1266](https://github.com/vincentmakes/turbo-ea/issues/1266)).

## [2.172.1] - 2026-10-21

### Security
- The backend and MCP server images require certifi 2026.10.19 or later, which drops the compromised emSign root certificates that 2026.10.18 still trusted (GHSA-6q48-6c7w-9gw2). A release build now re-resolves the backend's Python dependencies instead of reusing the cached layer, so a fix to a transitive dependency reaches the tagged images without a change to the dependency list.

## [2.172.0] - 2026-10-20

### Added
- **Derived budget and costs on a PPM initiative's own pages**: when an initiative has no budget lines of its own, its **Overview** (total budget, budget bars, variance) and its **Budget & Costs** tab (summary bar and budget table) show the budget of the initiatives beneath it — in italic with a "from beneath" mark and a tooltip, and in the table as one read-only row per fiscal year under a caption. Actuals do the same from cost lines, with an **Undated** row for cost lines without a date. Recording a line of its own switches that side back; nothing is stored or added to the initiative's own figures, and only initiatives the reader can see count.
- **Group the PPM portfolio by an Initiative subtype**: the **Group by** menu gains a second section listing the Initiative subtypes. Choosing one — say Program — shows one group per program, headed by the program and holding every initiative beneath it at any depth; the group's bottom line shows the program's own budget, actuals and dates, or the ones derived from beneath it, and initiatives with no program above them are Ungrouped. The Excel export lists the program first in its group, and a portfolio portal can open grouped by a subtype it publishes (`group_by=subtype:<key>`).
- `GET /ppm/initiatives/{id}/rollup` now says whether the initiative has budget lines and cost lines of its own and splits the figures beneath it by fiscal year, and the calculated-field context gains `ppm.unscheduledCapexActual` / `ppm.unscheduledOpexActual`.

### Changed
- A parent on the PPM portfolio now derives its budget and its actuals separately: a program that holds the budget while its projects record the spend shows its own budget against their actuals. The tooltip names which half comes from beneath, and the Excel export gains a **Budget from** column beside **Costs from** and **Dates from**.
- The Total Budget / Total Actual / Variance figures on an initiative's Overview and Budget & Costs summary bar now read in thousands or millions ("1.2 kCHF", "5.7 MCHF"), the unit the budget bars already use, so a figure with the "from beneath" mark no longer wraps; figures below a thousand and every table cell stay exact.

### Fixed
- The PPM portfolio's cost bars read both figures in one scale with a unit that matches it ("1.5/2.1 MCHF"), where a figure past a million used to render as "1.5M/2.1M kCHF" or "773/1.4M kCHF". The board's Total Budget KPI and the cost chart axes now abbreviate millions ("CHF12.0M") instead of "CHF12000k".

## [2.171.0] - 2026-10-20

### Added
- **Derived costs and dates on PPM parent initiatives**: on the PPM portfolio, a parent initiative with no budget or cost lines of its own shows the total of the initiatives beneath it, drawn as outlined bars with italic figures, and one with neither a start nor an end date spans the initiatives beneath it as a dashed Gantt bar with italic quarters; a tooltip on each says how many initiatives it covers. A parent's own lines or dates always win, the two are decided separately, only initiatives the reader can see (or the portal publishes) count, and the group totals and KPI bar still count each recorded line once. Published portfolio portals show the same, with the derived costs following the portal's cost setting, and the Excel export gains **Costs from** and **Dates from** columns.
- The initiative **Overview** tab names, under the budget bars, how many initiatives sit beneath it, their summed budget and actual spend and their date span, read live through the new `GET /ppm/initiatives/{id}/rollup`.

## [2.170.0] - 2026-10-20

### Added
- **Show hierarchy on the PPM portfolio** ([#1254](https://github.com/vincentmakes/turbo-ea/discussions/1254)): when some initiatives have their parent initiative on the board, a **Show hierarchy** switch nests each group's initiatives under their parent, indented, with a chevron to fold a parent's subtree, the subtype shown on every row and a **Display depth** selector (*Level 1*, *Level 2*, … *All levels*). The tree is built inside each group, and the filters narrow the board first: a child whose parent is in another group or filtered out is shown at the top level.
- **Sub-group by subtype** on the PPM portfolio splits every group into one sub-group per subtype, in the order the Initiative type defines them, each with its own header, collapse and totals row. It is unavailable while the hierarchy is shown.
- Both switches and the display depth are kept in the URL and printed in the parameter line; the Excel export lists the initiatives in the order shown, with a **Parent** column while the hierarchy is shown. Published portfolio portals offer the same hierarchy for the initiatives they publish.

### Changed
- A change to an initiative's budget lines, cost lines, work packages, tasks, risks or status reports now also re-runs the calculations of every initiative above it in the hierarchy, nearest parent first, so a calculated field that totals PPM figures up the hierarchy updates straight away (see the new example on the Calculations page).
- Running a calculation manually now processes the cards of a hierarchical type deepest first, so a total built from the children's calculated values is correct after a single run.

### Fixed
- The PPM portfolio no longer sends the id of an initiative's parent when that parent is archived or hidden from the viewer by a per-type View permission.

## [2.169.1] - 2026-10-19

### Fixed
- Importing a relation, `parent_path`, `source_ref` or `target_ref` that names a card containing `/` without escaping it (for example `SAP S/4HANA` or `CI / CD`) now finds that card instead of reporting that it matches no card: when no card sits at the path the slash spells, the reference is read as one name. Two references that differed only by escaping (`A\/B` and `A / B`) are no longer treated as the same card ([#1278](https://github.com/vincentmakes/turbo-ea/issues/1278)).

### Security
- The frontend and edge nginx images no longer ship nginx's optional modules (image filter, XSLT, GeoIP, njs, ACME) or curl, removing about 40 packages Turbo EA never used and that produced the recurring libtiff, libexpat and libX11 image findings.

## [2.169.0] - 2026-10-19

### Added
- **Custom card type categories**: an admin can now create their own architecture layers next to the four built-in ones (Strategy & Transformation, Business Architecture, Application & Data, Technical Architecture) and move any card type — built-in types included — into any category. The **Category** field of the type editor and of **+ New Type** is now a picker over the existing categories that can create a new one on the spot ("Create category “…”"), so a typo no longer silently invents a layer.
- **Manage categories** on Admin → Metamodel → Card Types: lists every category with its colour and how many card types use it, lets you reorder the layers (a custom layer may sit between two built-in ones), rename, recolour and translate your own categories, and delete one no type uses. The four built-in layers are locked: they cannot be renamed, recoloured or deleted.
- **Translated layer names**: the four built-in layers now show in the reader's language in the inventory's type filter, the metamodel graph and the Layered Dependency View's lanes, and a custom category can carry its own translations. Creating, editing, reordering and deleting categories is recorded in the Security & admin log.

### Changed
- A custom category now gets its own lane in the Layered Dependency View, in its own colour, and its own layer in the metamodel graph instead of being folded into "Other"; card types with no category share a last, translated "Uncategorized" lane, kept apart from any category an admin names "Other"; the layer order follows the category order everywhere.
- The card type API refuses a category that does not exist (`400 unknown_category`); create the category first. Workspace imports, content packs and the platform-migration importer add any category they carry that the instance does not have yet, and a workspace export now includes the categories (a `CardTypeCategories` sheet; an import never renames, recolours or retranslates a built-in category, though it does carry over where it sits in the layer order).
## [2.168.0] - 2026-10-19

### Changed
- **Budget & Costs tables grouped by fiscal year**: on an initiative's **Budget & Costs** tab, planned budget lines and cost items are now grouped under collapsible fiscal-year rows that show each year's CapEx, OpEx and total, with separate CapEx and OpEx columns and a totals row for all years under each table. Only the current fiscal year is open when the tab loads, a **+** on a budget year adds a line for that year, cost items are listed by date within their year, and those without a date are gathered in an **Undated** group at the end.

## [2.167.0] - 2026-10-19

### Added
- **Describe a planned budget line**: on an initiative's **Budget & Costs** tab, a planned budget line can now carry an optional description, just as cost items do, shown in its own column of the budget table. A fiscal year's CapEx or OpEx can be split into several named lines — licences, implementation partner, hardware — and the totals still add them all up. The demo initiatives show a few split lines.

## [2.166.0] - 2026-10-19

### Added
- **Permanently delete a custom card type**: an admin can now delete a card type they created, from the **Delete type** button in the type editor's header. Before anything is removed, Turbo EA lists what goes with the type — its cards (with their relations, stakeholders, comments and attachments), the relation types that connect it to other types, the calculations that target it and its stakeholder roles — and asks for the type's key to be typed in. Built-in types keep their lock: they can only be hidden, never deleted. Every deleted card is recorded in the Security & admin log and the event history.

### Changed
- `DELETE /metamodel/types/{key}` on a custom type that still has cards now answers **409** with the card count instead of 400, and removes the cards too when called with `delete_cards=true` (which also requires the permission to delete cards). `GET /metamodel/types/{key}/delete-impact` returns what the deletion would remove.

## [2.165.0] - 2026-10-16

### Added
- **Group a card's children by subtype** ([#1269](https://github.com/vincentmakes/turbo-ea/discussions/1269)): on card details, the Hierarchy section now groups the child cards into collapsible subtype sections, each with a count and a trailing **No subtype** section, the same way the Relations section groups related cards. Grouping turns on by itself when there are many children of several subtypes, and a toggle next to the **Children** count switches between the grouped and flat lists.

### Changed
- Hovering a card name in the Hierarchy, Relations and Lineage sections of card details now underlines the name only, not the type icon or colour dot beside it.

## [2.164.2] - 2026-10-16

### Fixed
- **Yes/no fields can be left unset** ([#1266](https://github.com/vincentmakes/turbo-ea/issues/1266)): everywhere a yes/no field is edited — card details, Create card, Mass Edit, surveys and AI suggestions — it is now chosen from a Yes / No list like any other select field, with **None** to clear it, instead of an on/off switch, so an unset field no longer looks like No and No takes one click. Card details and portals show the value as a green *Yes* or blue *No* pill (the same blue as in the reports), or — when unset; the Inventory grid shows the same pill, leaves an unset cell blank, and edits the value with the same list. A survey no longer shows an unanswered yes/no field as No. A yes/no field now only accepts true, false or no value; text such as "yes" sent through the API is refused.

## [2.164.1] - 2026-10-15

### Fixed
- When a report, the Inventory or a diagram is coloured by a yes/no field, *No* is now blue so it can no longer be mistaken for *Not set* or *Multiple*.

### Security
- Applying survey responses no longer shows internal error details when a response fails unexpectedly; the details are written to the server log instead.

## [2.164.0] - 2026-10-15

### Added
- **Yes/no and multi-select fields in reports and diagrams** ([#1256](https://github.com/vincentmakes/turbo-ea/issues/1256)): every yes/no and multi-select field (such as *Has AI Features*) can now colour and filter the Portfolio, Flexible Portfolio, Capability Map and Lifecycle reports and colour a diagram, and a yes/no field can group the Portfolio, the Cost Report table and the Inventory. A yes/no field shows as Yes / No, and a card with several values of a multi-select field is shown as Multiple.

### Changed
- A select option an administrator left without a colour now gets its own colour and a row in the legend, instead of looking like *Not set*.

### Fixed
- Sorting a report table by a yes/no column no longer fails.

## [2.163.0] - 2026-10-15

### Added
- **Surveys**: a survey can ask about a card's lifecycle dates (Plan, Phase In, Active, Phase Out, End of Life) and about who holds each stakeholder role; applying an answer updates the dates and adds or removes the people in the role ([#1257](https://github.com/vincentmakes/turbo-ea/discussions/1257)).
- **Surveys**: the card's name on the response form opens the card in a side panel, so a respondent can check it before answering without leaving the form.
- **Surveys**: surveys of any status can be deleted from the survey list, the builder or the results page; the confirmation shows the pending requests that will be withdrawn and the answers that will be lost.
- **Card history**: changes made by applying a survey answer carry a "via survey" marker naming the survey and, on hover, who answered; a survey's send now appears in the history under its own label.

### Fixed
- **Surveys**: applying an answer now goes through the same validation, calculated fields, data-quality score, approval break and notifications as an edit on the card; an answer the card refuses is reported for that response without blocking the others, whatever went wrong, and the subscriber notifications are sent after the apply has been saved rather than one by one during it.
- **Surveys**: a stakeholder-role answer is applied as the respondent's additions and removals, so two people's answers about the same role combine instead of the last one winning, and a person assigned after the answer is kept. Applying it requires the stakeholder permission the card's Stakeholders tab asks for, and a malformed answer, or one naming a person this instance does not know, is refused instead of emptying the role.
- **Surveys**: applying a single response from its detail dialog now shows why it was refused instead of closing silently; a lifecycle date proposed on the response form is checked for order against the card's other phases, not only the surveyed ones; deleting a closed survey no longer says its unanswered requests will be withdrawn.
- **Audit log**: rolling back a batch that applied survey answers restores the card's attributes, including answers applied before this release.

## [2.162.0] - 2026-10-15

### Added
- **Extension SDK 1.16**: an extension holding the survey read grant can list surveys by status and card type, and read which requests of a survey are still waiting for an answer, so it can follow up on surveys whoever sent them. Requests about archived cards are left out.

## [2.161.1] - 2026-10-15

### Fixed
- **Security & admin log**: a card type's section layout changes named the wrong section (the Description pseudo-section was counted), the first Card Layout save reported a spurious “expanded” change for every section, a subtype's hidden fields were listed by key instead of label, and re-saving a portal, role, stakeholder role, calculation or ServiceNow mapping without changing anything wrote an empty entry. A portal entry names the portal's slug and published state again, and an extension installed from the store keeps the reference to its upload like a manual install.
- **Security & admin log**: only the SSO `token_endpoint` and the e-mail `oauth_token_endpoint` are exempt from credential masking; any other key containing “token”, “secret” or “password” is still masked whatever its suffix.
- **`NGINX_TRUSTED_PROXIES`** accepts IPv4-mapped IPv6 addresses and ranges (`::ffff:10.244.0.0/112`), the form some Kubernetes networks report.

### Changed
- The administration manual explains what the per-client sign-in limit assumes: the backend is reached only through the edge nginx, as the bundled Compose file and the Helm chart arrange; an operator who exposes the backend turns `TRUST_PROXY_HEADERS` off.

## [2.161.0] - 2026-10-15

### Added
- **Data exports in the Security & admin log** ([#1185](https://github.com/vincentmakes/turbo-ea/discussions/1185)): card CSV and JSON exports, workspace exports (from the admin page or the operations API) and exports for another EA platform are now recorded, with who exported, the format and how much left the instance.
- **`NGINX_TRUSTED_PROXIES`** for the bundled nginx: list the load balancer, ingress or CDN in front of it and the Security & admin log records each user's real address instead of the load balancer's. Available in Docker Compose, the Helm chart (`nginx.trustedProxies`), the Azure Container Apps, Cloud Run and ECS templates, and the Terraform modules.

### Changed
- The sign-in rate limit is counted per client address, instead of in one bucket shared by everyone behind the proxy, for sign-ins that reach the backend through the edge nginx, so one person's failed attempts no longer slow down other users; the MCP server's own sign-in calls still share the MCP container's address.
- The Security & admin log describes every change in plain language — fields, sections, options, permissions, settings and portals named by their labels, with values shown as Yes / No, dates, colours and sizes — instead of counts, fingerprints and raw keys; entries written before this version keep showing their recorded details.

## [2.160.0] - 2026-10-14

### Added
- **Administrative actions in the Security & admin log** ([#1185](https://github.com/vincentmakes/turbo-ea/discussions/1185)): changes to users, roles, stakeholder roles, every setting (with secrets masked), the metamodel, tags, calculations, extensions, workspace transfer, platform migration, ServiceNow, web portals, diagram publishing, surveys and operator rescue access are now recorded, with who made them and the old and new values.
- **Locked indicator and Unlock action** on the Users page: an account locked by repeated failed sign-ins shows a Locked chip with the time the lock ends, and an administrator can unlock it at once.

## [2.159.0] - 2026-10-14

### Added
- **Security & admin audit log** ([#1185](https://github.com/vincentmakes/turbo-ea/discussions/1185)): a new tab under Admin → Settings → Audit log records every sign-in and sign-out, failed sign-in attempt with the reason it failed, account lockout, SSO and reverse-proxy session, registration, password set, reset and change, and role impersonation, with the user, the account targeted and the client IP address; entries can be filtered, opened for their details and exported to CSV, and cannot be edited or deleted.
- **Security log retention** setting under Admin → Settings → General → Data management: entries are kept 365 days by default, up to 3650, or forever with 0.
- **JSON audit stream**: every security log entry is also written as one JSON line on the backend's `turbo_ea.audit` logger, so `docker compose logs`, Kubernetes log collection or a SIEM shipper picks it up with no extra configuration.
- The security log records the real client IP address behind the bundled nginx instead of the proxy's.

### Fixed
- The dashboard's Recent Activity no longer lists system events that are not about a card.

## [2.158.13] - 2026-10-14

### Fixed
- **Diagrams imported through Workspace Transfer show their cards again** ([#1246](https://github.com/vincentmakes/turbo-ea/issues/1246)). Cards, relations and tags land on the target instance under new internal ids, but a diagram kept the source's ids, so every card on it read as deleted and hovering a card found nothing. Every reference is now translated on import: the cards and relations drawn on a diagram, a process flow's linked cards and called processes, draft flows, saved-report scopes and filters, survey targets and answers, portal and saved-view tag filters, to-do links and compliance findings, which now keep their review decisions on the next scan. The import preview shows what was translated per section. A bundle exported by an earlier version relinks its diagrams by card type and name, and importing the same bundle again repairs an instance that imported before this fix.
- **Re-importing a bundle that includes archived cards no longer duplicates them**, and relations, comments, stakeholders and other links on archived cards now transfer instead of being reported as conflicts.

## [2.158.12] - 2026-10-10

### Changed
- Internal clean-up of the Layered Dependency View (the Dependencies report, a card's dependency section and TurboLens assessments): the rules that decide how its cards and lines look and behave moved into a module with tests of its own, and its two layouts now build arrowheads and line routing with one shared helper; nothing a user sees changes.

## [2.158.11] - 2026-10-10

### Fixed
- Admin → Resources: the link from a file or link to its card opens the card's **Resources** tab; it opened the Card tab.
- Card detail: the open tab stays open when a tab before it (ADRs, Risks, Compliance) appears or disappears as its count loads; the selection used to move to the neighbouring tab.
- Reference catalogues: imported cards now record their creation in History, get their level in your hierarchy, a reference number when the type uses automatic references and a data-quality score; an entry whose name another card already uses at the same level is reported instead of creating a duplicate, and the capability level of a card imported without its parent follows your hierarchy.
- Reference catalogues: checking for or fetching a catalogue update no longer keeps a database connection out of the pool while PyPI answers.
- Reference catalogues: a catalogue update from the online store reports a release published without a wheel as such instead of failing with a generic fetch error.
- Value Stream Catalogue: the import is gated by the Create permission on Business Context cards, the type it creates.

### Changed
- Internal clean-up of card detail and its History tab: the rules that decide the tab strip, the section order and the history rows moved into modules with tests of their own, and the Card Layout editor takes its section order from the same function as the card.

## [2.158.10] - 2026-10-10

### Fixed
- Reference catalogues: an entry whose name another entry of the same catalogue shares (a stage that appears in two value streams, a capability or process repeated in two branches) is no longer taken for the card already imported under that name. Importing the second branch used to skip the entry and move the existing card under the new branch.
- Reference catalogues: re-parenting an existing card during a catalogue import is now recorded on the card's History tab.
- Capability Catalogue: an outdated cached catalogue no longer lends its macro capabilities to the newer catalogue bundled with Turbo EA, and the update check reports the bundled catalogue as the active source when the cached one is older.
- Extensions: a scheduled job whose cron expression can never fire (such as 31 February), or whose interval is zero or negative, is skipped at startup with an error instead of retrying without pause and filling the log.

### Changed
- Internal clean-up of the three reference catalogues and the extension job scheduler: duplicated import code moved into shared, tested helpers.

## [2.158.9] - 2026-10-10

### Changed
- Internal clean-up of the PPM portfolio board, in the app and on a web portal: the rules that decide what it shows moved into a module with tests of its own; nothing a user sees changes.

## [2.158.8] - 2026-10-10

### Fixed
- Admin dashboard: **Approval pipeline by type** and **Stakeholder coverage by type** name each card type in the user's language, as the rest of the app does; they showed the English name whatever the language.
- Workspace dashboard: when **My Open Todos**, **My Pending Surveys** or **Recent activity on my cards** cannot load, the section shows its empty state instead of leaving an unhandled error behind in the browser.

## [2.158.7] - 2026-10-10

### Fixed
- MCP server: a sign-in whose PKCE code verifier contains a character outside the RFC 7636 alphabet — a non-ASCII one among them — is refused with the standard `invalid_grant` answer; a non-ASCII verifier used to end in a server error.

### Changed
- MCP server: an unused internal helper is removed and the stdio mode starts its token refresh more simply; nothing a user sees changes.

## [2.158.6] - 2026-10-09

### Changed
- The three reference catalogues (capabilities, processes, value streams) now choose between the bundled and the downloaded catalogue in one shared place, so they cannot drift apart again.
- Surveys: a **not equals** attribute filter now also reaches cards where that field is empty, so "Risk not equals Low" means every card whose risk is not Low. It used to leave out cards with no value at all.

### Fixed
- Value Stream Catalogue: after the catalogue is updated from the online store, a catalogue fetched before translations were cached with it is shown in your language again, as the Capability and Process catalogues already were, instead of in English.
- Workspace transfer: a card's reference number (such as `APP-0042`) now travels with it. The export left the column empty, so cards imported into another instance arrived without their original reference.
- API: saving a bookmark's sharing through `PATCH /bookmarks/{id}` returns the share list it just saved. The response repeated the previous list; the app itself reloads the list, so the screen was always right.

## [2.158.5] - 2026-10-09

### Changed
- TurboLens Architecture AI: an older, unused way of generating the target architecture was removed; the wizard already used the capability-mapping step.

### Fixed
- TurboLens Architecture AI: when the model gave a proposed card the id of an existing card, the relations of a different proposal could be moved onto the wrong existing card in the target architecture. Each relation now stays on the card it was drawn to.
- Bundled Ollama (`AI_AUTO_CONFIGURE=true`): the configured model is now downloaded at startup even when another size of the same model is installed. With `gemma3:27b` present, `gemma3:4b` was taken as already available and never pulled, so AI suggestions failed until it was pulled by hand.
- The **Compliance scan finished** notification opens GRC → Compliance, where the findings are. It still pointed at a TurboLens tab that no longer exists and opened the TurboLens dashboard.

## [2.158.4] - 2026-10-09

### Changed
- Workspace import, platform migration, audit-log rollback, file uploads, card writes, process step ordering, extension job schedules, fiscal years, card health flags and relation direction: unreachable branches and duplicated checks removed, with no change to what any of them does.
- Bulk relation changes (the spreadsheet import's relations, the MCP relation tool) now find, create and update a relation through the same code as a single relation edit, so the two cannot drift apart.
- Internal clean-up of the link, rich-text, route-permission, drag-fill and portfolio-report helpers: checks that could never change an answer are gone; nothing a user sees changes.
- Internal clean-up of the Process Navigator, the Matrix report, the project Gantt and the public portal: the rules that decide what each one shows moved into modules with tests of their own; nothing a user sees changes.

## [2.158.3] - 2026-10-09

### Changed
- Sign-in, single sign-on, trusted-proxy sign-in and published-resource access: redundant checks removed and one cookie definition shared by setting and clearing the session cookie, with no change to who can sign in or what they reach. An identity provider's error details are now read from any JSON object it returns, whatever content type it declares.

## [2.158.2] - 2026-10-09

### Changed
- Calculated fields, permission checks and the card read scope: unreachable branches and unused parameters removed, with no change to what a formula computes or what a role may see or do.

## [2.158.1] - 2026-10-09

### Fixed
- A page that finished loading just after the card types arrived for another part of the screen could show no card types until it was reloaded — most visibly an empty Type list in the diagram editor's **Create New Card**. Every part of the page now gets the types however the loading interleaves.

## [2.158.0] - 2026-10-09

### Added
- Diagrams and Dependencies report: **Show on card** can now show each card's alias as an "Alias" line under its name — on DrawIO card shapes, on Layered Dependency View nodes and in their tooltip — and the choice travels with **Create diagram**. Cards without an alias look exactly as before.

### Fixed
- Diagram editor: the description typed when creating a new card on the canvas is saved with the card when it is pushed to the inventory, by **Sync** and **Sync all** alike; it used to be dropped (#1210).

## [2.157.11] - 2026-10-09

### Security
- A very long numeric-looking value in a cost or number field no longer stalls the server or a report. Checking such a value took time that grew with the square of its length, so one save carrying tens of thousands of digits could hold up every other request for a minute; the check now takes time in proportion to the length and accepts exactly the same values.

## [2.157.10] - 2026-10-09

### Fixed
- PPM: a failed save keeps its dialog open with the reason, saves send one request however fast they are clicked, and a failed load or delete says so. An initiative with no work packages shows "No work packages yet" on its Overview tab again instead of a 0% ring.
- PPM: switching initiatives never shows the previous initiative's budget lines, budget figures read "—" rather than $0 while they load, and the spend charts wait for the budget.
- PPM: the Description label is translated, and the edit and delete buttons and the Category and Status pickers have names.
- Process flow and process navigator: failed loads show their error instead of an empty state (a failed reload of the process map keeps the map on screen and says so above it), the error re-words itself on a language switch without fetching again, and an `?open=` link opens its process once the map has loaded.
- Public portals: counts read "12 Application" and the filter's first option "All Application" — the type's own label, never a guessed plural ("Business Capabilitys") — and changing a portal's slug no longer runs the old slug's sign-in. A search or filter answered out of order can no longer put the previous query's cards or error on screen.
- Dashboard: a failed favourites or overview load shows its error, and a failed removal no longer dismisses the Undo of another removed card.
- Diagram expand menu: switching to another card starts with no ticks and none of the previous card's children, and an empty child list says so instead of spinning.
- App layout: a nav group stays highlighted on a sub-page of one of its entries, and the extension-license banner disappears when the user loses the permission.
- Principles catalogue: no "0 of 0" caption before the catalogue loads, and a failed first load no longer reads "No principles match your search".
- Excel import: an attribute whose key starts with "lifecycle_" or "stakeholder_" is no longer relabelled as a lifecycle or stakeholder column.
- Process flow: a failed load of the published flow's or a draft's elements says so instead of leaving out the elements table or saying the draft has none, a draft link that saved but could not be re-read keeps its table and says the refresh failed, and an action that fails without a message says so in the user's language.
- Process navigator: the process drawer names the approval status and the lifecycle phases in the user's language and shows lifecycle dates in the workspace date format, a failed steps load is reported in the user's language, and the flow viewer picks up recoloured card types once the metamodel has loaded.
- Public portals: a relation filter whose options fail to load is simply left out, instead of raising an unhandled error in the page.
- PPM: the status reports' edit and delete buttons have names, and a failed report delete says why instead of failing silently.
- PPM: switching initiatives no longer shows the previous initiative's name, status reports, costs and risks while the next one loads, and neither a late reply for the previous initiative nor a refresh it started (such as a report delete that answers after the switch) can replace the new one's.
- PPM: switching initiatives closes an open budget or cost dialog, so its save can no longer land on the other initiative, and clears a failed delete's message.

### Changed
- PPM: the health and risk-band colours come from the shared RAG palette, so amber and neutral are a shade different from before and match the rest of the app.

## [2.157.9] - 2026-10-09

### Fixed
- Reports: a failed load shows an error instead of a spinner that never ends, on the capability map, matrix and EOL reports.
- Portfolio report: grouping by a relation type lists each card only under the cards it reaches through that type, AI insights read lifecycle phases at the travelled date, and a saved relation-subtype filter survives opening the report.
- Capability map: a restored metric the map no longer offers falls back to the application count, a heatmap of all-negative values is scaled from its real range, and the relation filter only matches the card type picked.
- Matrix report: a saved report opens with its sorts, depths, filters and scopes, and Transpose keeps both scopes.
- Lifecycle report: a saved date range is restored, and the Type column shows and sorts by the type's label. Dates in the table and bar tooltips now show the full date in the workspace format (they showed month and year), and the phases sort in lifecycle order rather than alphabetically.
- EOL report: a card without EOL data is named by itself, never "null null", and dates follow the workspace date format.
- Cost report: a saved cost field and cost sources are restored, and the tooltip shows its "% of total" figure again.
- Cost report, cost treemap, capability heatmap and process map: a cost stored as text (an Excel import, an integration, an older client) no longer makes the report fail to load; numeric text counts as the number it spells and anything else counts as nothing, and the process map's own roll-up reads it the same way. Processes in a looping parent chain stay on the map.
- Cards: a cost or number field refuses a value that is not a number (text that is not a number, true/false) with a validation error instead of storing it, and numeric text such as "1200" is stored as the number.
- Dependency report: the tree-card tooltip counts its connections with correct plurals, and a retired or upcoming card keeps its outline.
- EOL report: the countdown beside an end-of-life date ("40 days ago", "3 months", "2.2 years") is in the UI language with its correct plural forms, not English abbreviations.
- Cost and Lifecycle reports: a saved report that names another card type now opens with its scope, as the Matrix does.

### Changed
- Portfolio report: the Group by menu offers one entry per relation type, so a card can be grouped by the cards it reaches through a specific relationship; a saved report that already named one shows it in the select.

## [2.157.8] - 2026-10-09

### Fixed
- Mitigation tasks, decisions and SoAWs: a failed save keeps its dialog open with the reason and what was typed, instead of closing as if it had saved.
- Decisions and SoAWs: clicking Save, Sign, Duplicate, New revision or Enter twice no longer sends the request twice (the action buttons are disabled while one runs), and a failed card link no longer creates a second decision.
- Decisions: the From / To date filters follow the day a decision is shown under (the local calendar day), so both ends include the whole day whatever offset the stored timestamp carries, and a missing decision says so rather than "SoAW not found".
- Initiative tree: it is a tree for assistive tech — one tab stop, the arrow keys move between rows, Left and Right fold and unfold a branch, Home and End jump to the ends and Shift+F marks a favourite — instead of a column of buttons with buttons inside them; a custom status shows its own label and colour, with readable text on the status chip whatever colour the option carries.
- EA Delivery: a new SoAW or diagram is never tied to an initiative id that matches no initiative.
- Todos: two quick toggles no longer undo each other, and a list that is loading or failed to load shows a spinner or the error instead of "No todos found".
- French: linked cards are « fiches », not « cartes ».
- Mitigation tasks: pressing Escape or clicking outside while a task or a cycle is still saving no longer closes the dialog, so a failed save is shown instead of being lost.
- Mitigation tasks: the Complete / Skip cycle dialog shows the due date in the workspace date format instead of a raw ISO date.

## [2.157.7] - 2026-10-09

### Fixed
- Card detail: a failed load of todos, lineage, hierarchy or relations now says what failed instead of showing an empty list or a progress bar that never ends, with a Retry button, and a failed delete, unlink, EOL link or Provider link says so.
- Card detail: approve, reject or reset failing for a reason other than missing mandatory items now says why, and deleting a card with unsaved edits leaves the page instead of stranding you on a deleted card.
- Card detail: a supported EOL cycle no longer reads "Yes (EOL)" in red, and the approval-blocked list names relation types by their verb, from the side the card is on.
- Card detail: a failed logo or subtype save shows its error beside the card instead of replacing the whole page.
- Card detail: a reload of the todos, hierarchy, relations, lineage or Provider that lands after a newer one no longer overwrites the newer list, and the approval details of the card shown before never carry over to the next card.
- Create card: what was typed stays while the dialog closes, a failed or not-yet-run EOL search no longer reads "No EOL matches found", and an AI suggestion asked for an earlier type or session no longer lands in the form.
- Provider field: relinking a card to another Provider keeps its current Provider if the new link fails.
- Metamodel translation dialog: it edits the language its selected tab shows, even when the enabled languages arrive after it opened.
- Card logo: a brand icon that cannot be set closes the icon picker, so its error is no longer hidden behind it.
- Provider field: when linking another Provider fails, the vendor text goes back to what it said instead of naming a Provider the card did not get.
- Provider field: when the new Provider is linked but the old one cannot be unlinked, the field says so and shows the new Provider, and the card's relations are refreshed to show both.
- Create card: an AI suggestion asked for an earlier name or subtype no longer lands in the form.
- Create card: screen readers announce the Type, Subtype and required select pickers by their labels.
- Card detail: the Lineage section shows its progress bar while it loads, instead of "No predecessors." and "No successors.", when the metamodel arrives after the card.
- Card detail: the Relations header shows no count until the relations have loaded, instead of 0.

## [2.157.6] - 2026-10-09

### Fixed
- TurboLens: a failed load of vendors, resolution or duplicates shows the error instead of "Run an analysis".
- TurboLens: an integration drawn right to left within one layer is now drawn at all, and one drawn bottom-to-top or right-to-left keeps its arrowhead on its real target instead of pointing at the wrong component. (An integration the AI marks bidirectional would get arrowheads at both ends; the analysis prompt does not currently emit that value.)
- TurboLens: every counted modernization opportunity is listed, and the "unknown" type filter shows the untyped entries.
- TurboLens Architect: a question with no usable options can be answered in free text, so the round can always be submitted, and an assessment resumed by link reads as saved.
- TurboLens: the diagram badges, counts and assessment viewer messages are translated, with plurals.
- TurboLens: a duplicate cluster's status and a modernization opportunity's priority and effort are shown in the user's language instead of as raw values, and an opportunity without a priority shows the priority of the group it is listed under.
- TurboLens Resolution: the vendor type filter lists its types in the alphabetical order of the names shown, not of the internal keys.
- TurboLens Resolution: "Products / Modules" counts only products and modules, no longer platforms and untyped entries.
- TurboLens: opening another assessment no longer keeps showing the previous one's title in the browser tab while it loads or when it cannot be loaded.
- TurboLens Architect: a proposed relation missing an end is no longer listed under the name of an unrelated proposed card; like the diagram, the list leaves it out.
- TurboLens Architect: the Create Initiative dialog no longer lists, counts or sends a proposed relation missing an end, so it shows the same relations as the target architecture, and it no longer fails to open when the AI proposes a new card without an id.
- TurboLens Architect: the integration effort of a recommended product or dependency option is shown in the user's language instead of as the raw value.
- TurboLens Architect: the Create Initiative dialog names each new card's type by its label instead of its internal key.
- TurboLens Architect: committing an assessment no longer fails when the AI proposed a card without an id, and a relation with an unset end is never attached to an existing card whose id came back empty.

## [2.157.5] - 2026-10-09

### Fixed
- Admin pages (tags, regulations, resource types, EOL mass linking, extensions, Survey Builder): a failed save, toggle or load is shown instead of silently dropped.
- Admin pages: clicking Save, Create or Next twice no longer sends the request twice, so Survey Builder can no longer create a second survey or skip a step.
- Tags: group and tag names and descriptions are saved trimmed.
- Extensions: the license dialog opens empty each time, a discarded install stays discarded, and a purchase confirmed past the apply gate applies the license it was blocked on.
- Survey Builder: a reopened draft keeps its "Via relation" narrowing, and a draft whose card type was removed says so instead of showing a blank select.
- EOL mass linking: the version picker never offers the previous product's cycles.
- Relation-type values: a stored custom value without a label no longer crashes the dialog. A custom value that has a translation in the current language but no label takes that translation as its label when the dialog opens, so it can be saved; switching the interface language while the dialog is open keeps the edits made in it.
- Survey Builder: Back is disabled while Next is saving, so a Back click can no longer be undone by the save landing a moment later.
- Survey Builder: after switching the interface language, a failed save, preview or load reports its error in the new language rather than the previous one, and opening another survey from the one on screen never shows the first survey's fields when its reply lands late.
- Relation-type values: clicking Save twice quickly sends the change once.

### Changed
- Extensions: the page intro now describes the in-product Store alongside the file-based install flow, in every language.

## [2.157.4] - 2026-10-08

### Security
- A public web portal now sends visitors only what its page shows. A field or built-in property (description, lifecycle, tags, stakeholders, data quality, approval status) switched off in both the list and the detail view, and a relation type that is not switched on, no longer reach the visitor's browser, and filtering or sorting on them is ignored.
- A public web portal no longer publishes the names of archived cards a portal card is related to.
- A portal's relation filter lists only cards reachable through the relation types the portal shows.
- Printing a process flow escapes the process and approver names, and sanitises the stored diagram image it falls back to, so markup in them can no longer run in the print window.

### Fixed
- Saving a new decision, duplicating one or creating a new revision shows its confirmation once and right away, instead of showing it, losing it while the new decision loads and showing it again.

## [2.157.3] - 2026-10-08

### Security
- A workspace import no longer writes credentials a hand-edited bundle carries — an SSO client secret, AI API key, mail credential, extension secret or encrypted value from another instance; the target instance keeps its own.

### Fixed
- A card a workspace import refuses for exceeding the hierarchy depth limit is no longer imported anyway, and a row the database rejects no longer makes the rest of the import fail with it.
- Creating, editing, bulk-editing or filtering cards with a malformed parent id now returns a validation error instead of a server error, and an empty parent id on an edit clears the parent.
- The plain-text version of the password reset and account setup emails greets the user by their name as written, instead of with HTML escapes such as `&#x27;`.

## [2.157.2] - 2026-10-05

### Fixed
- The NexaTech demo data no longer shows the Partner Extranet application phasing out after its end-of-life date when the demo is seeded between October and December.

## [2.157.1] - 2026-10-03

### Changed
- Upgraded the bundled DrawIO editor from v31.4.1 to v31.5.3.
- Upgraded `bpmn-js` from 18.27.0 to 18.31.0.

## [2.157.0] - 2026-10-03

### Added

- **A Source column on the Risk Register** shows whether a risk was entered by hand, promoted from a compliance finding or filed by an extension. It can be hidden from the Columns tab, follows the sidebar's Source filter, and lands in the Excel export.

### Changed

- **Automated test coverage now stands at 93% of the backend and 70% of the frontend.**

### Fixed
- A change in the card layout editor that the server rejects now shows an error at the top of the editor instead of failing silently and leaving the stale layout on screen.
- Pressing Escape to dismiss the formula editor's suggestion list no longer closes the whole calculation dialog and discards the form.
- Typing `.` right after accepting a formula suggestion (for example `data`) now opens the field list at once instead of swallowing the keystroke.

- **A risk filed by an extension shows its source as *Extension* on its detail page, in its PDF, under the register's Source filter and in the new Source column.** The API coerced every source outside `manual` / `compliance` to `manual`, so such a risk read as hand-entered and the filter's *Extension* option never matched it.
- **Re-importing an updated platform export no longer duplicates documents and comments.** The migration importer inserted every staged document and comment unconditionally, so each re-import of a LeanIX export added another copy of every link and every comment on the cards it refreshed. Both are now matched on the source's own id (and on the card plus URL, or the author plus text, when the identity map was wiped) and updated or skipped instead; a renamed document keeps its one entry.
- **A platform migration no longer creates a user from a malformed email address.** A subscription whose address the preview had already flagged as malformed (an unsplit `a@x.com;b@x.com` cell, a display name) was still turned into a deactivated user at apply time; the row is now counted as a conflict and skipped, as the preview says.
- **Archived entities imported with *Also import archived entities* land archived.** They were created as live cards whatever the source said; they now carry the archived status, and an existing card is never archived by a re-import.
- **A migrated custom field whose key already exists on the target card type is not added again.** The *Imported from* section only checked itself for duplicates, so a custom field sharing a key with a field in another section gave the type two fields reading one value.
- **ServiceNow sync runs record their counts.** The created / updated / skipped / deleted / error counts of a pull and every count of a push were kept in memory only, so the Sync runs list showed `fetched` alone for a pull and zeros for a push, however much had been synced.
- **Editing a ServiceNow mapping's field list returns the list just saved.** The response to the save, and the dialog it refreshed, still showed the rows it had just replaced until the page was reloaded.
- **A TurboLens vendor analysis no longer fails when the model's answer is cut off.** A truncated batch whose only complete entry was the first one was read as a single object instead of a list and the run ended with an error; the parser now follows the shape the answer opened with, and both the vendor analysis and the vendor resolution read an answer that is a single object as one entry instead of failing.
- **The Architecture AI no longer proposes a capability link twice.** When the model had already linked a new application to one of the capabilities chosen in the Business Requirements step, the guardrail that makes every new application support a capability added the same link again, and committing the proposal created the relation twice.
- **A compliance scan keeps a card the user marked as not AI-bearing out of scope.** The EU AI Act detector accepted any card id in the model's answer, so a card deliberately left out of the question could be put back in scope by the model naming it anyway, and a made-up id could fail the whole scan; it now only takes answers about the cards it asked about.
- **Removing a line the diagram's stale check flagged no longer asks whether to delete its relation.** The relation had already been deleted in the inventory; the editor consumed its own suppression on the first report of the removal and DrawIO's change diff reported the same removal a second time, so the *delete this relation?* confirmation came up for a relation that no longer existed. Every removal is now reported once. The re-parent check the editor schedules after a drag also no longer runs once the editor has been closed.
- **A custom Statement of Architecture Work section placed after a hidden or empty template section is no longer dropped from the preview, the PDF and the Word export.** The editor listed it under its anchor while the exports skipped the anchor and the section with it; it now prints at the anchor's position whether or not the template section does. The preview's signature cards also fall back to the document's approval date when a signatory row carries none, as the PDF footer already did.
- **Starting a new TurboLens analysis or compliance scan while an earlier run's status request was still in flight no longer stops the new run's progress polling.** A late reply for the superseded run is ignored instead of ending the loop and reporting the new run as finished.
- **The compliance regulations list survives a failed refresh.** Saving a regulation re-fetches the list; when that request failed, the page showed no regulations at all until it was reloaded instead of keeping the ones it had.
- **Extension-granted metamodel authoring no longer stays hidden for the whole session after one failed status read.** A transient error on the extension status request at boot was remembered as *no grants*; the next page that needs the answer now asks again.
- **The two messages shown when a TurboLens analysis or compliance scan fails, or its status cannot be fetched, are translated.** They were English in every language.
- **Importing an Excel sheet whose card ids are written in upper case updates the cards instead of creating copies.** A UUID is case-insensitive, but the importer matched ids character for character, so a workbook edited in a tool that upper-cases them reported every card as unknown and created a duplicate of each.
- **The Excel importer rejects a row whose parent path is its own card, and a row with an invalid lifecycle date no longer counts as a card to create.** The self-parent check compared two paths that could never be equal, so such a row went through as an update that would have made the card its own parent; the date error was reported but the row stayed in the preview's create count.
- **A report export to Excel no longer hangs when two tables share a heading of 31 characters or more.** Excel caps a sheet name at 31 characters; the second sheet's name was suffixed and cut back to the same 31 characters, forever. The name is now shortened to make room for the suffix.
- **Numbers in a report export are read the way the page shows them.** A right-aligned cell holding `n/a` exported as 0, an accounting negative `(500)` lost its sign, and a thousands separator or decimal comma written by a German or French locale was mis-read; the exporter now parses with the locale's own separators and keeps text that holds no number as text.
- **A paginated PowerPoint export falls back to one slide when the browser offers no 2D canvas, instead of failing.**
- **The Risk Register and a risk's detail page match the viewer's rights.** A user holding only `risks.view` saw Create and Import on the register and an enabled Delete button, editable fields and the workflow buttons on a risk, and only the server's refusal stopped the write; those controls are now hidden or disabled without `risks.manage`, while an assignee can still complete their own mitigation occurrence. The compliance scanner likewise hands its grid the viewer's `compliance.manage` right instead of assuming it, so a viewer no longer sees Create, Delete, the bulk decisions or an enabled scan button.
- **The Risk Register's search box no longer re-queries on every keystroke, and a reply for an earlier search can no longer overwrite the current one.** The search is sent after a short pause, and a late reply for a superseded filter set is dropped.
- **The Risk Register's *Average level* tile is translated.** It showed the level's key (`critical`) instead of its label.
- **A risk that cannot be read, and a status change the workflow refuses, are reported in the user's language.** Both messages were English in every language; the compliance findings' CSV export headers and its Yes / No cells are translated too.
- **A survey's number or cost box stays empty after it is cleared.** Clearing it stored *no value*, which the box read as *untouched* and filled back with the current value, so the next digit typed was appended to the old number.
- **Opening a survey response the server has nothing for shows *not found* instead of a raw error.**
- **A new Statement of Architecture Work shows its Preview and Request-signatures buttons as soon as it is saved.** The editor only rewrote the address bar, so the page kept its new-document header and the two buttons stayed hidden until a reload.
- **A ServiceNow field mapping typed as a Turbo EA field path is saved as that path.** Once the typed text matched a known field, the row's picker rewrote its text to `path — Label` and that label was saved as the path, so an `attributes.*` mapping pointed at an attribute that does not exist; picking from the list was unaffected.
- **A reference-catalogue import that fails part-way reports what landed.** When a later batch failed, the error replaced the summary of the batches already created, and the catalogue was not reloaded, so the created cards still read as missing until the page was refreshed.
- **Clearing a card type's description in the metamodel admin saves the empty value.** The save sent nothing for an emptied description, so the previous text came back.
- **A survey's results page shows the server's error when the survey cannot be loaded** instead of reporting it as not found.
- **The Resources and Audit log admin pages drop a reply that arrives for a filter you have since changed**, so a slow page of results can no longer replace the page you asked for last.

## [2.156.1] - 2026-10-01

### Fixed

- **A card whose name contains a comma survives an Excel export and re-import as a relation target.** A relation cell holding a single target such as `This is X, it does Y` was read as two targets, `This is X` and `it does Y`, so the import stopped with two "doesn't match any card" errors; a comma is now never a separator in an exported workbook, a `;` inside a card name is escaped, and the `tags` column uses `; ` too so a tag named `Acme, Inc.` round-trips. Older workbooks and hand-built sheets still import ([#1171](https://github.com/vincentmakes/turbo-ea/issues/1171)).

## [2.156.0] - 2026-10-01

### Added

- **Document links on a card's Resources tab can be edited.** A pencil icon next to each link opens the same dialog used to add one, with the name, URL and link type pre-filled; the change is recorded in the card's History tab and the dashboard activity feed, and a save that changes nothing records nothing ([#1166](https://github.com/vincentmakes/turbo-ea/issues/1166)).
- **A file attachment can be replaced in place, renamed and re-categorised.** The replace icon next to a file uploads a new version into the same entry under the same checks as an upload (and is unavailable while uploads are switched off); the entry is then dated and attributed to the person who replaced it, and the version it superseded survives only in the card's History. The pencil icon changes the file's name — the extension must stay the same — or its category. Both are recorded in History and the dashboard activity feed ([#1166](https://github.com/vincentmakes/turbo-ea/issues/1166)).

### Fixed

- **Adding a document link no longer fails with a bare "Failed to link".** A URL without `http://`, `https://` or `mailto:` is flagged under the field as you type, with Add disabled until it is fixed, and a rejection the server does return is shown inside the dialog with its reason rather than behind it ([#1166](https://github.com/vincentmakes/turbo-ea/issues/1166)). The report blamed a preceding delete; the delete was innocent.
- **An empty or whitespace-only URL on a document link is stored as no URL** instead of being refused.
- **Unlinking a diagram from a card's Resources tab no longer opens that diagram**, including when the confirmation is cancelled ([#1166](https://github.com/vincentmakes/turbo-ea/issues/1166)).

## [2.155.1] - 2026-09-30

### Added

- **A Code Scanning Retire workflow** deletes one scan configuration (tool + category) from the Actions tab so GitHub closes the alerts nothing will ever clear again, such as the 75 filed by the ollama image before 2.155.0 stopped publishing it. It refuses a category a workflow still produces and asks for the category typed twice.

## [2.155.0] - 2026-09-30

### Removed

- **The `ollama` image is no longer published.** `docker-compose.yml` pulls upstream's own `ollama/ollama` image, pinned to a release tag that Dependabot keeps current. Models already pulled stay where they are (`ollama_models` volume, same path). Turbo EA published a patched copy for 2.154.0 to 2.154.2 only: it added nothing but a non-root user, and in exchange the project was signing, gating and re-scanning a binary it cannot rebuild, which filled the Security tab with 75 upstream-toolchain findings on its first day.

### Changed

- **The bundled Ollama container runs as upstream ships it.** Root inside the container, because upstream's image has no models directory for Docker to seed a volume from; capabilities are still dropped, no host port is published and only the backend talks to it.

### Security

- **Frontend dependencies moved past four advisories**: DOMPurify 3.4.16 (GHSA-p98j-92pf-mc4p), js-yaml 5.4.2 (GHSA-r3ph-w7gj-g6xm) and both copies of brace-expansion (GHSA-q2hr-2g5m-vwhr, GHSA-qhr7-859c-m2p7, GHSA-6j4f-fj2g-mc7p).

### Fixed

- **The backend dependency audit carried a stale ignore** for a PyJWT advisory that stopped applying five releases ago; it is removed, so the audit runs with no exceptions.
- **The Code Scanning Report also lists recent analyses** (tool, category, results, processing errors), the data behind the Security tab's tool-status page, so a configuration reported as failed can be read from a run.

## [2.154.2] - 2026-09-30

### Fixed

- **The weekly dynamic scan records its verdict.** The ZAP exit code was lost to the shell's exit-on-error mode, which skipped the signed-in pass and reported both passes as missing. The one remaining CSP finding is accepted with its reasons (`img-src https:` for Extension Store logos, `style-src 'unsafe-inline'` for MUI), and the policy's script directives are now pinned by a test so that acceptance cannot hide a real regression.
- **Dependabot keeps the Python base image on its 3.12 line.** A Python "minor" (3.12 → 3.14) is a new interpreter, and CI tests on 3.12, so it is a migration to decide on rather than a weekly bump; patch releases still come through, as they do for nginx.

## [2.154.1] - 2026-09-30

### Security

- **The `Server` header no longer reveals the nginx version**, on the edge and on the frontend server.
- **Every Content-Security-Policy now names `frame-ancestors`.** The app and API policies say `'self'`, matching the existing frame protection; the embed paths keep the operator's allowlist.

### Fixed

- **The weekly dynamic scan can go green.** It now runs ZAP from its container directly: both passes always run, the reports are uploaded as artifacts and shown in the run summary, and one verdict step fails the job on an unaccepted alert. The scan can also be dispatched against the `main` tag to check a fix before it is released. The five alerts the first run raised by design are accepted in the rules file with their reasons.
- **The edge nginx no longer executes words from its own comments at start-up.** Backticks inside the generated configuration ran as commands and printed `add_header: not found` in the boot log.
- **Dependabot opens its pull requests again.** The configuration named labels the repository does not have, and Dependabot refuses a PR whose label is missing. Base-image bumps are also limited to minor and patch versions, and nginx to patches so it stays on its stable line; a new major of Python or Node is a migration to decide on, not a weekly bump.

## [2.154.0] - 2026-09-30

### Security

- **A vulnerable dependency now blocks a pull request.** The two dependency audits (pip-audit for the backend, audit-ci for the frontend) used to run as informational checks; they fail the PR now, and an advisory with no upstream fix is accepted only with a written, dated reason.
- **Every commit is scanned for leaked credentials.** A gitleaks job runs on every pull request and push, with the same release as a pre-commit hook, and a finding lands in the repository's Security tab.
- **The bundled Ollama image is now built, signed, attested and scanned like the other five.** It joins the publish matrix, is pinned to an Ollama release instead of `latest`, is verified with cosign, Trivy-gated on publish and rescanned daily, and runs with the same dropped capabilities as every other service in the compose file.
- **The published stack is probed weekly with OWASP ZAP.** The signed images are booted with demo data and scanned passively, anonymously and as an administrator, for header, cookie and content-security-policy weaknesses; accepted alerts are listed with a reason and anything else fails the run.
- **The example `SECRET_KEY` shipped in `.env.example` is refused outside development**, like the two code defaults it sat next to, so a copied-but-unedited file can no longer start a production instance with a well-known signing key.

### Changed

- **Dependabot opens base-image bump PRs.** Pinned Docker bases (nginx, PostgreSQL, Python, Node, Ollama) get one grouped weekly pull request when a newer tag exists; the docker entry had been configured for security-only updates, which do not exist for container images, so it never opened anything.

### Fixed

- **`docker compose --profile ai` works with a pinned `TURBO_EA_TAG`.** The `ollama:<version>` tag the compose file asks for is now published with every release; only `latest` existed before.

## [2.153.0] - 2026-09-30

### Added

- **Print or export a single decision, risk or compliance finding.** The same **PDF** and **Word** buttons the Statement of Architecture Work has: an Architecture Decision Record's preview has **PDF**, its editor has **PDF** and, until the decision is signed, **Word**; a risk's detail page and the compliance finding drawer each have **PDF**. The PDF opens the SoAW's print-ready pop-up — the document type over the record's name, a Document Information table, the record's sections and linked cards, and for a signed decision the signature block with the approver and print date in the footer — ready for the browser's *Save as PDF*. A single decision's Word file now opens like the SoAW's, with the decision named under the title instead of a "1 decision" count and a generation date.

## [2.152.0] - 2026-09-29

### Added

- **Export the workspace to SAP LeanIX.** Admin → Settings → Migration → Platform migration has an **Export workspace** button that downloads the whole inventory as a LeanIX **Integration API bundle**: a `.zip` with the data in LeanIX's LDIF format, the processor configuration that imports it, and a README with the steps for Administration → Integration API. LeanIX cannot import its own snapshot workbook, so this is the format a LeanIX administrator can load alone. Cards become fact sheets named the LeanIX way (*Process*, *Project*, *UserGroup*, …) with their subtype, lifecycle, attributes, tags, stakeholders as subscriptions and document links; relations use LeanIX's relation names, hierarchy becomes `relToParent`, lineage links are written in LeanIX's direction, and the card id is kept as the fact sheet's external id so a second run updates instead of duplicating. Archived cards can be included on request. Gated by the workspace-export permission.

### Fixed

- **LeanIX imports now map data-object lineage.** `dataObjectSuccessorRelation` rows landed as conflicts because the relation was missing from the import mapping; they now create *succeeds* links between Data Objects like the other lineage relations.

## [2.151.0] - 2026-09-28

### Added

- **Card types can be hidden from a role.** The Permissions tab of a card type (Admin → Metamodel) has a fifth action, **View**. Denying it makes that type's cards disappear for the role everywhere — inventory, search, counts, exports, relations and hierarchy on other cards, every report and chart, the dashboard, and the lists in BPM, PPM, GRC, decisions, diagrams and TurboLens — and opening one from a link shows *not found*. Allowing it lets a role that cannot browse the inventory see the cards of that one type. People still see the individual cards they hold a stakeholder role on.
- **A View deny also denies creating, editing, archiving and deleting cards of that type.** The panel shows those cells locked while View is denied, and keeps their settings for when it is not.
- **Editing the cards linked to a decision, a diagram or a process step leaves links to cards you cannot see in place**, so someone a type is hidden from cannot remove those links by accident.
- **The TurboLens Architecture AI needs to see the whole landscape**, so it is unavailable to a role from which a card type is hidden.

### Security

- **The per-role permission matrix of each card type is now returned to metamodel administrators only.** Other users no longer receive it with the card type list.

## [2.150.0] - 2026-09-24

### Added

- **The Cost report says which fiscal year its figures are for.** A chip in the toolbar reads, for example, *Current fiscal year: FY 2026* (or *FY 2025–2026* when your fiscal year does not start in January), and the same line appears in the printed and exported header. Costs are annual and a card carries a single annual figure, so the report shows the current fiscal year only. Fiscal years start in the month set under Settings → General.

### Changed

- **Fiscal years in the PPM cost charts are named in your language** — for example *GJ 2026* in German — instead of always *FY 2026*.

### Fixed

- **The Cost report no longer counts cards whose End of Life is already past.** A card retired in an earlier fiscal year still added its full annual cost to the totals, including when costs were rolled up from related cards. A card now counts, at its full annual cost, when it is live in the current fiscal year — from the year it goes Active through the year of its End of Life, never pro-rated. The same fix applies to the cost figures AI assistants read through the MCP server.

## [2.149.3] - 2026-09-24

### Fixed

- **Arrows between an application and an interface follow the flow direction set on the link.** In the Layered Dependency View, in a diagram created from it and when expanding a card on a diagram, a link could point the wrong way: an application marked as the interface's *Provider* was drawn with the arrow pointing at the application, so the provider read as a consumer ([#1140](https://github.com/vincentmakes/turbo-ea/discussions/1140)). This happened to links that had been saved the other way round (the interface recorded as the start of the link), for example by an older version of the diagram editor, a spreadsheet import or an integration. Every arrow now follows the Provider / Consumer / Bidirectional choice. A diagram that was already created from the view keeps its old arrows — create it again to pick up the fix.
- **Links saved the wrong way round are repaired on upgrade.** Such a link was listed on neither card's Relations section, so it could not be seen or edited there and was sometimes added a second time. Upgrading turns every one of them the right way round, keeping its Provider / Consumer setting, and merges it with any copy added since.
- **New links are always saved the right way round**, whichever card you start from and whether they come from the app, a spreadsheet import, the API, the MCP server, an extension, a workspace import, a survey answer, TurboLens or a platform migration.
- **Diagram "Sync all" keeps the flow direction chosen while drawing a link.** Syncing one edge already saved the Provider / Consumer you picked; syncing everything at once dropped it.

## [2.149.2] - 2026-09-24

### Added

- **The user manual now shows fourteen screens it used to describe only in words**, in all ten languages: the Extensions store and the Installed tab with your instance ID, starting a LeanIX migration, the module switches, e-mail sending methods and MCP section in Settings, the Save report dialog, a risk's mitigation tasks with their cycle history, inventory mass edit, grouping and import, and the diagram editor, its sync drawer and the colour legend in view mode.

### Changed

- **The user manual's screenshots were retaken from the current release in every language**, so they match what you see today — the always-visible field labels, the call-activity link panel and link dots in BPM, the newer reference-catalogue versions, the 20 MB attachment hint, and a fresh AI description suggestion among them. The manual's step for saving a report now names the **Save report** icon it actually is.

### Fixed

- **Danish card types, sections, fields and relations show their own names again.** In Danish, Application appeared as «Produktnavn», Organisation as «Lokation», Data Object as «Indeholder personoplysninger» and most other card types under the name of one of their own fields; several section headings, select fields and relation verbs did the same (the Application → Data Object relation read «Slet», "delete"). All 42 labels now read correctly — Applikation, Organisation, Dataobjekt, Forretningskompetence and so on — on new installs and, after the upgrade, on existing ones. A Danish label an administrator already changed by hand is kept as it is.

## [2.149.1] - 2026-09-23

### Added

- **Lifecycle dates out of phase order are flagged.** When a phase is dated after a phase that should follow it — for example Phase Out after End of Life — the card's lifecycle timeline shows a warning next to that date, and the same warning appears under the field while editing. It is advisory only: the dates can still be saved as entered.

### Fixed

- **Date fields in Safari now use one consistent, readable calendar — on Mac, iPhone and iPad.** Safari's own date control filled every empty field with today's date, opened a tiny system calendar that ignored the app's theme, and could lose a picked or typed date. In Safari, date fields are now the app's own: an empty field shows a grey day/month/year placeholder (for example `dd.mm.yyyy`, in your region's order), and clicking or tapping anywhere on the field — or on its calendar icon — opens the same calendar in the app's style (light or dark, weeks starting on your region's first day), with Today and Clear. On a Mac you can also type a date in your region's format; anything that is not a real date is flagged in red and the last good date is kept. On iPhone and iPad a tap opens the calendar without the keyboard. Chrome and Firefox keep their own native date fields exactly as before. Applies to every date field in the app — card lifecycle phases, risk and mitigation dates, PPM dialogs and custom date attributes ([#1142](https://github.com/vincentmakes/turbo-ea/issues/1142)).

## [2.149.0] - 2026-09-23

### Added

- **The diagram colour legend now also appears in view mode and on published and embedded diagram links.** When a diagram is coloured by approval status or by a card field, opening it read-only — in the app, from its public link or embedded in another site — shows the same legend as the editor, so readers can tell what each colour means. The published legend carries only the labels, colours and counts it displays, never the cards behind them.

### Fixed

- **Right-clicking inside a drilled-down card on a diagram shows the card actions again.** Once a card had been drilled down into a container, right-clicking the open area inside it offered only the canvas menu; *View Card Details…*, *Change Linked Card…* and the other card actions are back.
- **The diagram editor's right-click menu fits the screen on tablets.** On an iPad in landscape the menu ran off the bottom, hiding the card actions; it now stays within the visible screen, can be scrolled with a finger (a swipe no longer triggers an item or slides the page), and the colour legend steps aside while it is open.

## [2.148.0] - 2026-09-22

### Added

- **Card attachments accept far more kinds of file, and up to 20 MB.** Archives (ZIP, GZ, TAR, 7Z), OpenDocument files (ODT, ODS, ODP, ODG), older Office formats (DOC, XLS, PPT), Outlook and e-mail messages (MSG, EML), CSV, Markdown, JSON, XML, GIF and WebP can now be attached to a card, alongside everything that was already allowed. Every upload is checked against its own contents rather than the type the browser claims, so a file renamed to get past the old list is refused with a message that says exactly that — and an Outlook message, which browsers describe as an anonymous binary, is finally recognised for what it is.

### Changed

- **Workspace transfer imports bundles up to 2 GB, without loading them into memory.** The upload is written to disk as it arrives and the bundle is read piece by piece during the import, so the size of a workspace no longer has to fit in the backend's memory. The Kubernetes chart, its examples and the Terraform module raise their ingress limits to match; on hosts that cap requests below that — Cloud Run's 32 MiB limit, an Azure WAF policy — the platform's limit still applies, and the deployment pages say so.

### Fixed

- **An attachment between 5 and 10 MB no longer fails with an unreadable error.** The bundled nginx capped request bodies at 5 MB while the rest of the product promised 10 MB, so files in between were rejected at the edge with a raw *413 / client intended to send too large body* before the application ever saw them. The limits are now declared once and checked against each other automatically, and a file that really is too large is refused by the application with a message naming the limit.

## [2.147.3] - 2026-09-22

### Fixed

- **`cosign verify` on a published image or chart no longer fails with *no signatures found* on an up-to-date client — and the documentation now says which client that is.** Every image since 1.37.0 and every Helm chart is signed, but in the Sigstore *bundle* format that cosign 3 writes (the publish workflow moved to cosign 3 with a routine installer update in June); cosign 2.5 and older cannot see that format and reported the images as unsigned, while nothing in the manual mentioned a minimum version. The Supply Chain page and the release checklist now state the floor — **cosign 2.6 or newer, or any 3.x** — explain the format and show how to inspect what is attached to an image, and the Supply Chain page is available in all ten languages. Every publish additionally verifies its own signature with cosign 2.6 before it is reported green, so a future change of format fails the build rather than an operator's deployment. ([#1136](https://github.com/vincentmakes/turbo-ea/issues/1136))
- **Helm chart 2.141.0 is signed.** The first chart release was pushed and then failed at the signing step, and was the very example the Kubernetes guide used for `cosign verify`. The chart workflow can now sign an already-published version on request, the guide's example names no particular version, and 2.141.0 is signed from `main` (its certificate identity is the branch, not the tag; the documented `--certificate-identity-regexp` accepts both).

## [2.147.2] - 2026-09-21

### Fixed

- **Publishing a process whose diagram has message flows no longer fails with *Internal Server Error*.** On an instance upgraded to 2.146.0 or later, approving a draft — or saving the diagram through the older save route — crashed as soon as the diagram carried a message flow between two pools, with the database refusing the row for lack of a creation timestamp. The table the upgrade created was missing the default the application relies on; a fresh install was never affected. The default is added automatically at the next start, and every migration is now checked for the same omission. ([#1133](https://github.com/vincentmakes/turbo-ea/issues/1133))

## [2.147.1] - 2026-09-19

### Fixed

- **The Inventory's card type filter is now grouped by architecture layer.** The list only looked layered: it came back in the order the types were created, which matches the layers for the types Turbo EA ships and not at all for one you add yourself — a custom Business Architecture type sat at the very bottom of the list, under Technical Architecture, with no way to move it. The filter now draws the types under a small heading per layer — Strategy & Transformation, Business Architecture, Application & Data, Technical Architecture — with each type in its own layer wherever it was created and the shipped order kept inside each one. A layer of your own naming keeps its name and follows the four, types with no layer set are listed last under **Uncategorized**, and on an instance whose types all sit in one layer the headings stay out of the way.

## [2.147.0] - 2026-09-18

### Added

- **Extension UI SDK 1.30: an extension grid can offer the Inventory's fill-down.** `loadAgGrid` now also resolves the shared drag-fill hook, so an extension page with editable cells gets the same Excel-style fill handle, range outline and confirmation dialog the Inventory has, instead of a lookalike.
- **Extension UI SDK 1.30: an extension grid can export what is on screen and read a workbook back.** A new `loadSpreadsheet` loader resolves core's current-view Excel export and its workbook readers (plus the vendored spreadsheet library itself), so an extension can offer an export / edit-in-Excel / import round-trip without bundling a spreadsheet library of its own.

## [2.146.1] - 2026-09-18

### Fixed

- **An SSO-gated published diagram can now be signed into from inside an embed.** Embedding a diagram published as *Only people who sign in* in Confluence (or any other site) failed at the sign-in step: the frame sent itself to the identity provider, which refuses to be displayed inside another site — Firefox showed *"login.microsoftonline.com will not allow Firefox to display the page if another site has embedded it"* and every reload did it again, so the **Sign in** button never appeared. The frame now shows the sign-in gate straight away, the sign-in runs in a small pop-up window, and the session it creates is one the embedded frame can actually use (a cross-site, partitioned cookie — which is why this needs Turbo EA served over HTTPS; over plain HTTP the link keeps working in its own tab). If the browser blocks the pop-up, the gate offers to open the diagram in a new tab instead. The Share dialog says so when that mode is chosen. ([#1126](https://github.com/vincentmakes/turbo-ea/issues/1126))

## [2.146.0] - 2026-09-18

### Added

- **Every BPMN element is now one click away in the process flow editor.** The palette showed seven element types and nothing else: a message start event, a timer, an error boundary event or a transaction could only be reached by placing a plain shape first and knowing to hit the wrench icon to morph it. The **…** entry at the bottom of the palette now opens a searchable **Create element** menu covering the whole BPMN 2.0 notation — message, timer, signal, error and escalation events, transactions, event sub-processes, call activities, send and receive tasks, data objects and data stores — and the **+** entry on a selected shape opens the matching **Append element** menu. Both are keyboard-reachable (`N` and `A`).
- **A properties panel, so the things a shape cannot show are finally editable.** The new panel on the right of the editor (toggle it with the sliders button) edits an element's name and **documentation**, the **Message**, **Signal**, **Error** or **Escalation** an event refers to, a sequence flow's condition, and multi-instance markers. Documentation typed here shows up in the process navigator and the read-only viewer — until now the system read that field but nothing in the app could write it. The panel follows light and dark mode.
- **Pools, message flows and a Collaboration template.** A process that spans a customer and the company, two departments or a partner system is modelled as a collaboration: one pool per party, connected by message flows. A seventh starter template, **Collaboration**, ships that shape ready to edit. The message flows of a published diagram are listed under the process steps, showing what each connects at either end, and each one can be linked to the **Interface** card that carries it — informative, like organization links on a step, so no relation is created between cards.
- **A step can now link to the Business Process it hands over to — picked, never typed.** Beside the Application, Data Object and IT Component links a step already had, there is now a **Business Process** column: any task, sub-process, event or gateway can point at the process it hands over to. The properties panel shows it on every step in the **Linked cards** group with **Open** and **Clear**, the context pad of a selected step reaches it through **Link cards**, and the steps table of a published flow (and the pre-link table of a draft) offers the same picker over the inventory's Business Processes. Call activities are the case BPMN has a construct for, so they get one extra courtesy: placing one asks which process it calls straight away, and its link is stored in BPMN's own called element, which other tools read. Every rendering of the link — the table chip, the dot on the diagram, the chip in the process navigator — drills down into the linked process's flow, and publishing creates a new built-in **calls** / *is called by* relation between the two processes, so the call graph shows in the Dependencies view. A diagram imported from another tool keeps that tool's process reference as a hint until the matching process is picked. The demo Order-to-Cash flow now calls its Credit Check process and hands its invoicing step over to the Invoicing process.
- **Every step link can now be made in the editor, not just in the table.** The Application, Data Object, IT Component and Organizations links a step carries were only editable in the steps table below the diagram; they now sit beside the Business Process link in the editor's **Linked cards** group, one labelled row each with **Open**, **Choose** and **Clear**, and the context pad's **Link cards** entry opens a menu of the same five. A data object or data store drawn on the diagram offers the Data Object row alone, exactly as its table row does. Picks are saved onto the draft as you make them and applied to the process when the flow is published, so nothing is lost by closing the editor. Without a draft open — looking at a published flow — only the Business Process link is offered, since the others have nowhere to be saved.
- **Process steps now say what kind of event they are.** The steps table, the process navigator, the diagram viewer and the Element × Application report used to print the raw BPMN type (`startEvent`, `userTask`). They now show a translated label with the element's own icon, and an event carries its kind and the message it refers to — "Start event · Message: Customer Order". Send and receive tasks carry their message too. Data objects and data stores drawn on a diagram are extracted as well: they appear at the end of the steps table with only the Data Object link offered, since a data artefact has no lane, no automation and no supporting application.

### Changed

- **Linked cards show on the diagram as colour dots, not names.** A step used to wear its linked Application and Business Process as text badges, which made a linked diagram hard to read. It now shows **one small dot per linked card type** centred under its name — in the card type's colour, so an admin's recolouring shows — in the editor while a draft is open and in the read-only viewer alike. The names are in the click popover (and in the editor's Linked cards panel), and hovering a dot shows them too.
- **The steps table reads Organization before Application, and Business Process last.** The link columns now run Organization, Application, Data Object, IT Component, Business Process — the process a step hands over to reads at the end of the row, in the published table and the draft's pre-link table alike.
- **The Simple / Full BPMN toggle has been removed.** It hid six palette entries with a stylesheet, which stopped meaning anything once the Create element menu could reach every element regardless. The palette is the same for everyone, with everything else one click away behind the menu.

### Fixed

- **The editor and the steps table now show one set of links.** A link made in a table was invisible in the editor, which read only the diagram's own reference — so a process linked on a step in the steps table simply did not appear when the flow was opened for editing. Both now show what the flow is actually linked to, and inside a draft what you set there wins over any reference the diagram carries. A published flow stays approved while its links are edited in its elements table, and a draft created from it starts from those links.
- **Clearing a step's organizations in a draft now sticks.** Removing every organization from a step in a draft's pre-link table left the old ones in place when the flow was published, because an emptied list was stored as "nothing was said" rather than as a deliberate clear.

## [2.145.0] - 2026-09-18

### Added

- **Amazon Bedrock is now an AI provider in its own right.** Running Turbo EA on AWS meant putting a translation proxy such as LiteLLM in front of Bedrock, because the AI settings only spoke to HTTP endpoints — an extra container to run, patch and watch, purely to reshape a request ([#1120](https://github.com/vincentmakes/turbo-ea/issues/1120), reported with a working implementation by a customer running on ECS Fargate). **Settings → AI** now offers **Amazon Bedrock** directly. It asks for an AWS region rather than a URL, and for nothing else: authentication uses the IAM role the container already runs under, so there is no API key to store, rotate or leak, and inference happens inside your own AWS account where your service control policies govern it. Outside AWS, an access key pair can be entered instead and is encrypted like any other provider key. **Test Connection** lists every text model the region offers **and** its inference profiles, which matters because newer models — Claude Sonnet 4 among them — can only be called through a regional profile ID and would otherwise be reported as missing; profile IDs are listed first for that reason. Both halves of the AI surface are covered: card description suggestions, portfolio insights, and every TurboLens analysis, so the module appears as configured rather than staying dark.

## [2.144.0] - 2026-09-17

### Added

- **Aggregate relations on the Layered Dependency View — see the shape of the landscape, not every line.** On a busy diagram each relation drawn separately hides the very thing the reader is looking for ([#1117](https://github.com/vincentmakes/turbo-ea/discussions/1117)). **View options → Aggregate relations** now groups the related cards into boxes and draws a single connector between any two boxes — one line whatever the relation types or directions behind it, with the count in a pill on the line and the line drawn heavier the more relations it carries. You choose what the boxes are: **by layer**, **by card type** — one box per type, headed *Applications (8)* — or **by subtype**. The card you are centered on stays on its own, so a single card's place in the landscape reads at a glance; the four layer lanes are set aside while aggregating so the boxes can be placed by what they connect to, which keeps the connectors short instead of running them the height of the diagram; relations between two cards of the same box stay drawn inside it; and hovering a connector lists every relation it merged, with its verb, while hovering a card lights up only its own. Available everywhere the view is — the Dependencies report, a card's Dependencies section and the TurboLens architect — and remembered between visits. The boxes can be dragged like the layer lanes, their cards moving with them. **Create diagram** works on a grouped view too: each box becomes a DrawIO container with its cards inside, still linked to the inventory, while the connectors between boxes are drawn as decoration carrying today's counts — a dialog says so before the diagram is created, since those lines cannot be synced or flagged the way a relation line is.
- **Choose which card types a dependency diagram shows.** A new **Card types** button in the view's toolbar lists every card type on the diagram with its own icon and how many cards of it are there; untick one to take its cards, and every relation touching them, off the view. Reading how applications depend on IT components no longer means reading past the capabilities that come with them. A badge counts what is hidden, a hidden type stays in the list so it can be brought back, **Show all** restores everything at once, and the card you are centered on is always shown whatever its type.

### Fixed

- **A relation's description now shows when you hover its line** on the Layered Dependency View. It was stored and never displayed.

## [2.143.0] - 2026-09-17

### Added

- **Web addresses in free text are now links.** People paste a Confluence page, a Jira ticket or a vendor's documentation into a card's description, a comment, a to-do, a text or multi-line attribute, a principle's rationale, a risk's notes or a finding's remediation, a PPM status report, a BPM element's documentation, a survey message, a portal's description — and until now every one of them rendered as inert text that had to be copied out by hand. Any `http://` or `https://` address in those fields is now a link that opens in a new tab, on card detail, in the Inventory grid (where `url`-typed attributes are links too, as they already were on the card), in published portals and in the notification detail dialog. Links in an ADR or a Statement of Architecture Work open in a new tab as well, a URL typed or pasted into their editor becomes a link as you type, and a bare address in a document written before this change is linked when it is displayed. Detection is deliberately limited to `http` and `https`, so `e.g.`, file names and the like are never mistaken for a link, and a `javascript:` address can never become one.


### Added

- **A `percentage` field type, and PPM progress that reaches cards and portals.** A card and a published portal only ever show a card's *attributes*, so an initiative's real progress — the number on its PPM Overview tab — had nowhere to appear on either ([#1111](https://github.com/vincentmakes/turbo-ea/discussions/1111)). Two pieces close that gap. The metamodel gains a **Percentage** field type: a number from 0 to 100, drawn as a small progress bar on card detail, in the Inventory grid and in portals, edited with a slider in 5 % steps beside a box that takes an exact value, validated on every write path, importable from Excel, and eligible as a calculation target. And the calculation engine's `ppm` root, which carried only money, now carries the initiative's delivery figures too: `ppm.completion` (exactly the Overview tab's number), work-package and milestone counts, task counts by status and `ppm.tasksOverdue`, PPM risk counts and the highest score, and the latest status report's date and schedule / cost / scope health. Add a Percentage field to Initiative, give it the formula `ppm.completion`, tick it in a portal, and progress shows up everywhere the card does. Any change to a task, work package, risk or status report now re-runs the initiative's calculations the way a budget or cost line always has, and records the change on the card's History tab.
- **The Tasks tab, grouped by work package, lists every work package.** A package with no tasks yet used to be skipped entirely, so anything created on the Gantt tab was invisible here. It now appears as a group with a hint and an **Add Task** button that opens the task dialog with that package preselected. Milestones appear once they hold a task.
- **The Gantt's `+` row asks what to create.** It opened the work-package dialog outright, so a task typed there became a work package. It now offers a work package, a milestone or a task — the same three the toolbar does.

### Fixed

- **A portal said "71% complete" when it meant data quality.** A card-list portal renders each card's data-quality score — how many of its fields are filled in — and labelled it as a bare percentage on the card and *"N% complete"* on the detail chip, which an Initiative's readers took for project completion ([#1111](https://github.com/vincentmakes/turbo-ea/discussions/1111)). The bar and the chip now say *data quality*, as the admin toggle always has, and the card-detail score's tooltip says the same.
- **A task's completion is legible.** A task's fill has always followed its status (To Do 0 %, In Progress 50 %, Done 100 %), but nothing said so: the Gantt's percentage slider offered three unlabelled stops, dragging a task bar's fill was silently ignored, and the task dialog gave no hint. The slider's stops now carry the status names with a note that the percentage follows the status, dragging a task's fill sets the status, the task dialog shows the derived percentage beside the Status field, and a work package that holds tasks shows the same read-only completion its parents do — its slider used to accept a value the next task edit overwrote. Closing the slider on a *Blocked* task no longer flips it to *To Do*. The guide now describes the duration-weighted roll-up as it has worked since 0.65.0.
- **A field a calculation writes is read-only the moment the calculation exists — on card detail and in the inventory grid.** The list of calculated fields was fetched once per browser session, so a calculation added in Admin → Calculations left its target editable on every card until a hard reload, and a value typed there was silently overwritten by the calculation on save. The admin page now refreshes that list after every change, every card opened re-checks it in the background, and the inventory grid's edit mode and mass edit apply the same lock the card detail does. The lock also reaches a field placed in the card layout's Description section, which had its own editor path and ignored it.
- **The percentage editor is a compact control.** It stretched across the whole section as a bare line with the number box detached at the far end. It is now a bounded control: the exact-value box carrying the field label, and beside it a slider with marks at 0, 25, 50, 75 and 100 and a value label, writing straight through so what it shows is always what will be saved. The control fills its row up to 560px with a 6px track, so the slider is neither short nor a hairline.
- **A published portal shows every field you ticked, says "data quality" on the card, and never prints `__DESCRIPTION`.** The card row rendered only the first three ticked fields, so a fourth was silently dropped; its data-quality bar carried a bare percentage with the wording only in a tooltip; and fields placed in the Description section of the card layout appeared under a raw `__DESCRIPTION` heading in the detail dialog. The row now renders every ticked field, the bar reads *N% data quality*, and those fields sit under **Description**, as they do on the card itself.
- **Deleting a work package recomputes its parents' completion.** Its tasks fall back to no package, and every ancestor's roll-up (and the initiative's overall progress) is recalculated without them instead of keeping stale work in the tree.

## [2.141.0] - 2026-09-17

### Added

- **A published Helm chart, so a Kubernetes install is one command.** Every release now ships `oci://ghcr.io/vincentmakes/turbo-ea/charts/turbo-ea` — chart version and image tag are the same number as the release — signed with cosign like the images. The chart deploys the backend, frontend and edge nginx (plus the optional MCP server) against a PostgreSQL server you provide, with `existingSecret` support for External Secrets or Sealed Secrets, a persistent volume for installed extensions and uploads, a hardened pod security context (read-only root filesystem, no capabilities), optional NetworkPolicies, HPAs and PodDisruptionBudgets, and a JSON schema that fails early on a missing `publicUrl` or database. The backend is pinned to one replica by design (in-process event stream, boot-time migrations, ReadWriteOnce data); the chart refuses a `backend.replicaCount`. CI lints the chart, renders every fixture through kubeconform and installs it on a kind cluster on every change under `charts/`.
- **Kubernetes & Cloud guide** (Admin → Kubernetes & Cloud) with walkthroughs for **AWS** (EKS + RDS + AWS Load Balancer Controller), **Azure** (AKS + Azure Database for PostgreSQL + application routing) and **Google Cloud** (GKE + Cloud SQL + GCE Ingress), each with a ready-to-edit values file under `charts/turbo-ea/examples/`, plus what to expect from the managed-container services (Container Apps, ECS, Cloud Run).
- **Managed container services without Kubernetes.** A new guide (Admin → Managed Container Services) plus ready-to-edit templates under `deploy/`: Bicep for Azure Container Apps + Azure Database for PostgreSQL, a Cloud Run service manifest for Cloud Run + Cloud SQL + Filestore, and CloudFormation for ECS Fargate + RDS + EFS. Each runs the edge nginx, frontend, backend and optional MCP server as sidecars in one container group with one public URL, and the guide says plainly what each platform cannot do (Cloud Run caps HTTP/1 uploads at 32 MiB, Container Apps cuts the event stream every four minutes). CI builds and lints all three on every change under `deploy/`.
- **Terraform modules.** `deploy/terraform/` ships four root modules — `ecs-fargate`, `azure-container-apps`, `cloud-run` and `kubernetes` (a `helm_release` of the published chart). The three cloud modules build the same container group as the templates, create the managed PostgreSQL by default with a bring-your-own switch, take existing network ids as inputs, own the secret-store objects and require an explicit `image_tag`. Each ships mock-provider tests that run without cloud credentials; CI runs them with `terraform validate` and `tflint` on every change, and checks that every release pin under `deploy/` names the same version. Guide: Admin → Terraform.
- **`NGINX_HTTP_PORT`** on the edge nginx image chooses the port its HTTP server listens on (default 8080, unchanged). A sidecar layout where the frontend image already owns 8080 moves the edge to 8920.
- **`NGINX_BACKEND_UPSTREAM` / `NGINX_FRONTEND_UPSTREAM` / `NGINX_MCP_UPSTREAM`** on the edge nginx image override the addresses it proxies to. Defaults are the compose service names, so existing installs are unchanged; the chart passes fully-qualified Service names because nginx's own resolver ignores the pod's DNS search list.

### Changed

- **The backend takes a PostgreSQL advisory lock around boot-time migrations and seeding.** Container Apps and Cloud Run keep the old instance serving until the new one is ready, so two backends run side by side for a moment on every deploy; the second now waits for the first to finish, finds the schema at head and continues, instead of both migrating at once. Compose and the Helm chart never overlap instances, so nothing changes there.

### Fixed

- **A database password containing `@`, `/`, `:`, `#`, `?` or `%` no longer breaks the backend's connection string.** Managed-database consoles generate such passwords routinely; the credentials are now percent-encoded when the DSN is built.

## [2.140.0] - 2026-09-16

### Added

- **A card's alias is now a field you can see, edit and search for.** `Alias` has always been a real column — the Excel export wrote it for every card type, the importer read it back, workspace transfer carried it between instances, and changing it broke a card's approval and appeared on its History tab. What it never had was a place in the product: nothing displayed it, nothing could set it, and no search box matched it, so an alias you imported was visible only in the next export ([#1108](https://github.com/vincentmakes/turbo-ea/issues/1108)). It now sits on the **card header**, under the name, and the pencil that renames a card edits the name and the alias together — one save, one history entry, one approval break, because renaming a card and correcting the name it is known by are not two separate decisions. An emptied box clears it. Every free-text card search matches it too: the global search (**Ctrl+K**), the Inventory search box, every card picker, published portals, a saved view's OData feed, the TurboLens Architect pickers and the extension data bridge — one definition, so none of them can drift again — and an alias that matches exactly ranks as highly as a name that does, rather than being buried under every card whose name merely contains the term. The search palette shows the alias on the row, so it is clear why a card matched. The Inventory gains an **Alias** column, switched off by default since most landscapes carry none: turn it on in the Columns tab, where it filters, edits inline in grid edit mode and fills down like any other text column.

### Fixed

- **The Dependencies report's *Center on* list is alphabetical.** It listed cards in the order the server happened to return them, which is no order at all — the endpoint builds its node list from a set — so finding an application meant typing its name and hoping ([#1107](https://github.com/vincentmakes/turbo-ea/issues/1107)). The drop-down now lists cards A–Z for every card type, and what you type is ranked the way every other search box in Turbo EA ranks it: exact names first, then names starting with what you typed, then names where it starts a word. The full-page picker you see before choosing a centre still leads with each type's best-connected cards — there, you are asking which card is worth centring on, not looking for one you can already name. The drop-down is also wider, and its list now sizes itself to the names it holds rather than to the box above it: a card called *SmartSense S200 Environmental Sensor* reads in full instead of being cut off after a few characters. A name longer still wraps onto a second line rather than being clipped, and on a phone the list stays within the screen.

## [2.139.0] - 2026-09-15

### Added

- **A parent-child link can carry a link type.** Two cards already in a hierarchy could not say what *kind* of link they had, so an Organization tree had no way to record that one subsidiary is commercial and another is sales ([#1100](https://github.com/vincentmakes/turbo-ea/discussions/1100)). An administrator now defines a short vocabulary of link types per hierarchical card type — key, name, colour, translated like any other metamodel label — under **Hierarchy link types** on the Relation Types tab, and on a card type's own Relations tab. Editors then label each link on the card's Hierarchy section, where the parent shows a label beside every child and the child shows its own beside its parent, or in the Inventory's new **Link type** column, which supports inline editing and drag-fill and has a matching filter in the left panel. The label belongs to the child, so moving a card to the top level clears it; every change is recorded on the card's History tab and can be rolled back. Labels are carried by Excel export/import and by workspace transfer. A card type with no configured vocabulary is unchanged — the feature appears nowhere until someone opts in.

### Changed

- **The Relation Types tab and a card type's own Relations tab are now the same editor.** They had drifted: only the landscape-wide tab could edit a relation's verbs or cardinality, manage its relation values, delete or restore it, or mark it hidden, while only the card type's tab could set the per-side **Visible** and **Mandatory** switches. Both tabs now render one panel, so every one of those actions is available in both places — the card-type tab filtered to that type and reading each relation from its own side, the landscape tab showing both ends of every relation with a labelled pair of switches for each. Hidden relation types no longer render silently on a card type's tab; they appear with the **Hidden** badge when **Show hidden** is on, exactly as on the landscape tab.
- **Manage translations now covers hierarchy link types.** On the landscape-wide Relation Types tab the button has moved to the top, where it governs everything below it, and its dialog leads with a **Hierarchy link types** section listing each hierarchical card type's vocabulary above the relation verbs — the same order the tab itself uses. A card type's own Relations tab has no second button: the Translate button in its header already covers that type's link types along with its name, subtypes, sections, fields and stakeholder roles.
- **A hierarchy link type is edited the same way a relation's details are.** On a card's Hierarchy section the link type was a drop-down that saved on selection, while the relation rows a few centimetres below used a coloured pill plus a small button opening a panel with Save and Cancel. The Hierarchy section now uses that same treatment, so the two read as one feature: the value shows as a pill, an outlined button marks a link with nothing set, and nothing is written until you press Save. The pill and its button sit at the row's right edge, aligned down the list rather than shifting with the length of each card's name, while **Remove from hierarchy** stays next to the card it acts on — the same order the Parent line above already used.
- **Hierarchy link types have their own sub-tab.** Admin → Metamodel's **Relation Types** tab is now called **Relations** and holds two sub-tabs: **Relation types**, the ordinary list, first and selected by default; and **Hierarchy link types** behind it, since most installs never configure one. Each card type there is an outlined row showing how many link types it has as a single count chip with one icon button — the same way a relation row summarises its values, and no longer a chip per value, which grew the row without bound once a vocabulary got long. Hover the chip to read the names; open the editor to change them. On a card type's own **Relations** tab the block is a single line at the top — name, count and button together — instead of a near-empty box. The paragraph of explanation is gone from both, since it already appears inside the editor.

### Fixed

- **A link type whose option was deleted stays visible while you edit it.** The chip on a card's Hierarchy section kept showing the stored value, but opening the editor beside it showed an empty box, so the card looked as though nothing was set. The editor now lists the stored value too, so it can be read and changed rather than silently replaced.
- **Saving hierarchy link types confirms it wherever you do it.** A save from a card type's own Relations tab showed a confirmation; the same save from Admin → Metamodel → Relation Types showed nothing.
- **A relation type whose two ends are the same card type can now be configured on both sides.** Such a type — an Organization that *has site* another Organization — appeared once on the card type's Relations tab, under its forward verb, and the switches there always wrote the outgoing side. The incoming side's **Visible** and **Mandatory** settings were unreachable from anywhere in the product. It now appears as two rows, one per direction, each carrying its own switches.

## [2.138.1] - 2026-09-15

### Fixed

- **The one-click Codespaces demo starts again instead of opening in recovery mode.** Nothing in
  the repository had changed: the devcontainer asked for the floating image tag
  `mcr.microsoft.com/devcontainers/base:ubuntu`, which rolled upstream onto Ubuntu 26.04, and the
  `docker-in-docker` feature refuses to install Docker on that release — so the container build
  failed before the setup script ever ran, and every new codespace came up in recovery mode with
  no demo in it. The base image is now pinned to the current Ubuntu LTS, which that feature
  supports, and CI fails any change that puts a floating or unsupported tag back
  ([#1104](https://github.com/vincentmakes/turbo-ea/issues/1104)).
- **The demo codespace no longer offers a second, dead port.** The stack publishes the optional
  HTTPS port `9443` whether or not TLS is configured, so Codespaces listed it in the Ports panel
  beside `8920` and clicking it led nowhere. Only `8920`, the port the demo actually serves, is
  offered now.

## [2.138.0] - 2026-09-14

### Added

- **A store listing can be sold on two plans, and the Store tab lets you pick.** Where the
  catalogue offers a monthly subscription beside the yearly one, an extension's details
  window shows **Buy monthly** and **Buy yearly** instead of a single Buy, and each opens
  the checkout for that plan. The tile is unchanged — it deliberately shows at most two
  actions, so the choice belongs in the details window — and a listing sold one way keeps
  the plain **Buy** it has always had. The yearly plan stays the default everywhere, so
  nothing changes for a store that offers only one.

## [2.137.0] - 2026-09-13

### Added

- **The Store tab can list services — offerings with nothing to install.** A catalogue item flagged as a service is sold and licensed exactly like an extension (its entitlement rides in the licence, so the tile shows the same *Renews on …* chip once bought), but it carries no bundle: the tile and the details window offer **Buy** only, never Install or Update, show no version, and say plainly that there is nothing to install. Such listings appear under a new **Services** section, which the catalogue shows first, ahead of every extension section, and a service published to the store reaches administrators through the same *new in the store* notification an extension does — worded as a service, never as an extension.

## [2.136.1] - 2026-09-13

### Security

- Updated the frontend test runner (`vitest` and its `@vitest/mocker` module) past a newly published advisory ([GHSA-82fw-gwwq-j7x9](https://github.com/advisories/GHSA-82fw-gwwq-j7x9)): a redirected mock could be pointed at a path outside the project and read arbitrary files from the machine running the tests. This is development-only tooling — it runs the test suite and never ships in the application a browser downloads — so no running Turbo EA instance was exposed and no action is needed beyond taking the next release.

## [2.136.0] - 2026-09-12

### Changed

- **An extension's release notes show the two most recent releases and link to the full changelog.** The store details dialog, the update confirmation and the bell's "what changed" dialog used to list every release between the installed version and the new one, and a first install showed one. They now show the two most recent releases that have something to say, and — when the store answered — a **Full changelog** link to the extension's page on the store, which carries the complete history. Entries a vendor files under an *Internal* category (build, packaging and test notes) are never shown, whether the notes came from the store or from the installed bundle.

## [2.135.0] - 2026-09-11

### Changed

- **The extension store's details view is now a large window built around the screenshots.** Clicking a tile in Admin → Extensions → Store opens a centred dialog with a gallery on one side — one screenshot at a time, arrows, thumbnails, click to view it full size — and the description, tags, licence credits and actions beside it, instead of the narrow panel on the right that stacked the screenshots as a strip. On a phone it fills the screen.

### Added

- **What's new in the store details.** The details dialog shows the extension's published release notes when the store provides them — for the listed version, or everything between your installed version and it when an update is offered — so you can read what a version contains before installing it. An instance that cannot reach the store simply has no such section.

## [2.134.2] - 2026-09-10

### Fixed

- **A diagram with more than about two hundred cards opens again in the read-only viewer instead of saying "Diagram not found".** The viewer asked for every card on the canvas in a single request whose address grew with the diagram, and the bundled reverse proxy refuses an address over 8 KB — which the viewer then reported as a missing diagram, even though the diagram itself had loaded fine and the editor showed it. The lookup (which only decorates the canvas with card logos) is now made in batches, and if it still fails the diagram is shown exactly as stored, without its logos, rather than not at all. The editor made the same single request when applying a view; on a large diagram that silently dropped logos, detail rows and perspective colours and reported that the view could not be applied — it is batched the same way. The MCP server's `set_card_logos` and `clear_card_logos` previews made the same one-shot lookup, so raising `MCP_MAX_LOGOS_PER_CALL` past about two hundred quietly switched the per-type logo check off and reported every card as unknown; they batch the same way now ([#1093](https://github.com/vincentmakes/turbo-ea/issues/1093)).

## [2.134.1] - 2026-09-09

### Fixed

- **The lineage relationship now reads the right way round in both directions.** It shipped with *succeeds* one way and *is preceded by* the other — two phrases that both mean "comes after", so the relationship read the same whichever end you looked from, everywhere a relationship verb appears: the inventory's relationship columns and filters, portals, the calculation builder and the Excel export. The reverse verb is now *is succeeded by*, the Russian pair (which had the two verbs the wrong way round) is corrected, and so is the French, Spanish, Italian, Portuguese and Arabic wording. Verbs you have edited yourself are left exactly as you set them ([#1091](https://github.com/vincentmakes/turbo-ea/issues/1091)).
- **Picking a lineage relationship to survey now offers two rows that read differently.** Both said the same thing before, so there was no way to tell which one collected what a card replaced and which collected what replaced it; they now read *succeeds* and *is succeeded by*, like any other relationship in that list. Surveys you have already built and sent pick the corrected wording up, and a relationship field is now titled in each respondent's own language rather than the survey author's.
- **A relationship side you hid on a card type is no longer offered in the Survey Builder** — it follows the same visibility settings as the card page. A side an existing survey already collects stays editable, so reopening a draft never silently drops a field.

## [2.134.0] - 2026-09-08

### Fixed

- **Every relation type now has a column in the inventory's Excel export, and the `Relations` sheet holds the values.** The workbook used to split relation types on whether they carried a value: a type with one lost its column on the card sheet, and the `Relations` sheet — the only place a value can be read or filled in — listed a relation only if its type *already* had values. So giving a relation type its first value made it disappear from the card sheet and gave its value nowhere to live ([#1089](https://github.com/vincentmakes/turbo-ea/issues/1089)). The rule is now the same for every relation type, cross-type or same-type, valued or not: **the card sheet says which cards are linked, the `Relations` sheet says what those links hold.**

### Changed

- **The `Relations` sheet only sets values — it no longer creates or removes relations, and its `action` column is gone.** Deleting a row deletes nothing, so you can trim the sheet to the rows you care about and re-import it safely; membership is edited in the `rel:` columns on the card sheets. A row naming two cards that aren't linked is reported in the preview and skipped, and you can create a relation on the card sheet and set its values on the same import in one go. Workbooks exported before this keep importing; a row carrying `action = delete` is reported rather than appearing to work.
- **The export is now stably sorted**, so re-exporting an unchanged landscape produces an identical file and a real edit is the only thing that shows in a diff. `Relations` rows are ordered by source card, then relation type, then target; the card names inside a `rel:` cell are alphabetical. Relations pointing *at* an exported card are included on the `Relations` sheet, so an Application export can edit the Usage Type on the organizations using it — previously those rows were dropped entirely. Attribute columns are limited to the relation types actually in the workbook instead of every one defined in the instance.

## [2.133.1] - 2026-09-07

### Fixed

- **Saving any setting no longer takes seconds on an instance that has fetched a reference catalogue.** Every setting in the product — core's and every extension's — lives on one settings row, and the capability, process and value-stream catalogues fetched from PyPI were cached inside that same row. Once one was cached, every settings save anywhere (a general setting, an extension's switch) read and rewrote megabytes of catalogue JSON while reads never noticed: measured at 21 ms → 500 ms per save with the three catalogues cached, and reported at 3.5 s on an instance with every extension installed. The catalogues now have a table of their own; the upgrade moves what is cached today out of the settings row, so an affected instance is fast again on restart.
- **Extension settings are read and written by key.** An extension's settings read now selects only the keys it asks for and a write is a single server-side merge, so no extension save ever depends on the size of what other settings hold — and two extensions writing at the same moment no longer overwrite each other's keys with a stale copy of the row.

## [2.133.0] - 2026-09-07

### Added

- **The browser tab now says which page you are on.** Every tab used to read the same thing — the instance's Application Title — so a row of open Turbo EA tabs was impossible to tell apart. A tab now names its page in front of that title: «SAP S/4HANA | Turbo EA» on a card, «Inventory | Turbo EA» on the inventory, «GRC · Risk | Turbo EA» on a page opened at a particular tab. Diagrams, initiatives, risks, decisions, statements of architecture work, assessments and surveys each name themselves the same way, and renaming a card retitles its tab as you type. The Application Title stays whatever an administrator configured, the home page and the sign-in screen still show it on its own, and a published diagram still carries its own name.

### Fixed

- **Extension chips at the top of a card now sit on the same line as each other, whatever version each extension is.** 2.132.2 put those contributions in one row, but an extension that still spaces its own content — every extension published before that release does — was drawn a few pixels above its neighbours, so the pills looked ragged. The row now sets that spacing itself, so the chips line up without waiting for each extension to be rebuilt.

## [2.132.2] - 2026-09-07

### Fixed

- **Extension content at the top of a card now lines up in one row.** Two extensions each adding a chip above the tabs used to claim a line apiece, pushing the card down; their contributions now sit side by side on a single wrapping row, and a card no extension decorates gains no blank band.

## [2.132.1] - 2026-09-06

### Changed

- **An extension that sent a survey is told how far it reached.** The survey record handed back to an extension now carries how many of the named cards had someone to ask and how many distinct people were asked, beside the request and answer counts it already had — so an extension can report «sent to 4 people about 12 of 15 cards» rather than only the number of requests.

## [2.132.0] - 2026-09-06

### Added

- **Extension SDK 1.14: an extension can send a data-maintenance survey.** A rule that matches many cards used to have one way to ask their owners for something — a todo per card, fifty todos on fifty lists. An extension allowed to (a new `core.surveys.write` grant) can now send one survey about the whole set instead: one notification per person, one response form per card with the fields the card type defines, results reviewed and applied in Admin → Surveys exactly like a survey a person sent. The survey shows no author; closing it and applying its answers stay with people.
- **A card's History tab now records when it was included in a survey**, whether a person or an extension sent it.
- **Rolling back an extension's batch closes the survey it sent** and withdraws the requests nobody had answered yet; answers already given are kept.

## [2.131.0] - 2026-09-06

### Added

- **Extension SDK 1.13: an extension can group everything one sync writes into one Audit Log entry, whatever it writes.** Extensions that change cards could already record a whole run as one entry with one Rollback, but an extension that only creates and updates todos — a tracker connector, say — had no way to do the same, so a single poll that mirrored fifty issues left fifty entries to undo one by one. The batch scope is now open to any extension allowed to write, so one sync is one entry and one Rollback.
- **Rolling back an extension's batch now removes the todos it created.** Todos were always left alone by a rollback, because reopening or deleting a person's request behind their back is not an undo. A todo an extension wrote is different: a rule that fired on fifty cards by mistake left fifty requests nobody asked for. Those are now deleted with the rest of the batch — as long as nobody has completed them; a completed one stays, and so does anyone's own todo.

### Fixed

- **An extension run that changed nothing no longer appears in the Audit Log.** A sync that found nothing to update, or a rule whose only action is a notification, still left an entry with an enabled Rollback that reversed nothing. Such a run now leaves no entry at all.
- **The Audit Log's Events column now shows a count for extension entries** instead of a dash.
- **Release notes shown before an extension update now read properly.** A note wrapped over several lines in the extension's changelog was cut into separate sentences, and bold text that ran across a line break showed its asterisks instead. Wrapped lines are now joined into the sentence they belong to.

## [2.130.0] - 2026-09-05

### Added

- **Extension SDK 1.12: an extension route can now ask whether the person calling it may see a particular card.** Until now the SDK could answer only landscape-wide permission questions — an extension endpoint returning information about one card could check that the caller may use the inventory, but not that they may see *that* card, which is a different question when access comes from a stakeholder role rather than from their role. Extensions that return per-card data can now gate it exactly as Turbo EA's own endpoints do, using the same permission engine, so the two can never disagree. Nothing changes for existing extensions, and no new permission or licence entitlement is involved: the check only ever answers a question about the caller's own access, and can only ever refuse.

## [2.129.0] - 2026-09-05

### Added

- **Updating an extension now shows you what is in the release first.** Clicking Update opens the extension's release notes with Install and Cancel, so the decision is made against what actually changed rather than a version number. Cancelling discards the download and leaves nothing behind. Installing an extension for the first time is unchanged — there is nothing to compare it against — and a manual bundle upload shows the same notes on its preview screen, which for an extension that ships no content was previously blank.
- **People are told when an extension they use has been updated, and can read what changed.** A new *Extension Updated* notification goes to everyone whose role grants one of that extension's permissions, or to everyone when it defines none — a content pack's card types and fields are simply part of the inventory. Clicking it opens the release notes in the app. It is on by default in the notification bell and, like the notification for a Turbo EA upgrade, never sent by email: an extension update reaches enough people that emailing it would be a mass mailing. Mute it per person under notification preferences.

### Changed

- **The Governance & Automation section moved up the Extension Store**, directly below Strategy, Planning & Transformation. Nothing changed about which extensions are in it.

### Fixed

- **The daily extension-store check no longer holds a database connection while it sends email.** Each administrator who had opted into email for store notices cost one mail-server round trip with the connection still checked out, which on a busy instance could starve other requests. The notifications are identical; only the plumbing changed.

## [2.128.1] - 2026-09-05

### Security

- **Published images now pick up base-image security fixes within a day instead of within a week.** The daily scan of the published `db` / `backend` / `frontend` / `nginx` / `mcp-server` images no longer just reports a vulnerability that upstream has already fixed — it republishes the images so the fix actually ships. Previously the `latest` images were only rebuilt on a release or once a week, so a fix published mid-week was reported every morning but not delivered until the following Monday.

### Fixed

- **Stale vulnerability alerts on two images could never be cleared.** The maintenance job that closes vulnerability alerts once an image is patched covered only three of the five published images, so alerts on the `backend` and `mcp-server` images stayed on the list even after the images were fixed. It now covers all five.

## [2.128.0] - 2026-09-05

### Added

- **Notification details in the bell.** An extension can now ask that a notification opens its **details** in the app instead of following its link — the full text, who sent it, and buttons to open the related card or the extension's own page that appear only for people allowed to go there. Useful for a grouped message whose link leads to an admin page most recipients cannot open. The real-time bell entry also carries the notification's full context the moment it arrives.
- **Extension notification types with their own preferences rows** (extension SDK 1.11). An extension that may send notifications can declare up to five types of its own in its manifest, each labelled in your language and shown as its own row in **Notification preferences** (in-app on, email off by default), so you tune them separately from the generic *Extension notice*. If the extension is disabled or its licence lapses the rows disappear until it returns; what you chose is kept.

## [2.127.0] - 2026-09-05

### Added

- **Rollback now covers governance writes.** Rolling back a mutation batch from **Admin → Audit log** (or the `rollback_batch` MCP tool) reverts the risks it raised or edited, the stakeholder roles it assigned, the tags it set and the draft decisions it filed — on top of the card and relation writes it already reverted — so a bulk change, an AI-driven commit or an extension run that went wrong is undone with one click. Todos and notifications are deliberately left in place (a request to a person and a delivered message are not undone by deleting them), and the dry-run plan says so before anything is applied.
- **Automations extension user guide.** The user manual's Extensions section now documents the Automations extension: rules built from dropdowns (when / if / then), the actions they can take, simulate and Run now, how runs land in the Audit log, grouped notifications, templates, settings and demo data.

### Changed

- French UI and user manual now call a card «fiche» throughout; «carte» is kept only for maps (capability map, heat map, process map).
- A risk edit's history entry now records the old and new value of every changed field (it used to list only the field names), and creating a decision record now leaves an `adr.created` entry, which is what makes both reversible.

## [2.126.0] - 2026-09-05

### Added

- **Extension SDK 1.10 — end-of-life status for extensions.** An installed extension holding the inventory read grant can ask for the resolved end-of-life status of cards — the same **EOL** / **Approaching** / **Supported** / **Unknown** classification, dates and endoflife.date product and cycle the EOL report and the inventory's EOL column show, from the same resolver and cache — so an extension acting on a component's remaining support reads exactly what you see.

## [2.125.0] - 2026-09-05

### Added

- **Extension SDK 1.9 — risks, notifications, tags and stakeholders.** An installed extension can now, each behind its own grant shown before you install: raise a risk in the register and link it to cards (`core.risks.write` — its source reads **Extension**, it takes the next reference like any other risk, and the owner gets the usual todo and notification; an extension can never move a risk through its workflow, and can only edit the risks it raised itself), send people a notification (`core.notifications.send` — always the new **Extension notice** type, which every person can route to the bell, email or an extension channel, or switch off, in their notification preferences), set tags on cards (`core.cards.write`, honouring single-choice and type-restricted groups), and assign or remove stakeholder roles (`core.stakeholders.write`, using the roles the card type defines). Every one of these writes is recorded in Admin → Audit log as an extension batch and can be rolled back from there.
- **Governance & Automation** is a fourth section of the extension Store.
- **Extension pages in the Admin menu.** An installed extension can now ask for its page to be listed in the **Admin** section of the user menu (and of the mobile drawer), after Metamodel, Users & Roles, Surveys, Extensions and Settings, instead of taking a spot in the top bar — the right home for a page that configures something. Only people holding the permission the extension declares for the page see the entry (UI SDK 1.28).

### Changed

- The risk register's **Source** filter offers **Extension** next to Manual and Compliance scan.

## [2.124.1] - 2026-09-04

### Fixed

- **Field border no longer strikes through the label on Safari.** On macOS and iOS Safari, an outlined field whose label floated *after* the form appeared — the Description of a role once the role had loaded, a tag description as you started typing, any multiline field on first focus — was drawn with its top border straight through the label. WebKit does not re-open the outline gap when the label moves later, so labels now sit on the border from the start and the gap is always open (a theme default, applied to every field in Turbo EA and in installed extensions).

### Changed

- **Field labels always sit on the field border**, empty or filled, instead of resting inside an empty field and floating up on focus. A field's placeholder (where one is set) is therefore visible while the field is empty.

## [2.124.0] - 2026-09-04

### Added

- **Permissions per card type.** A new **Permissions** tab on each card type in Admin → Metamodel sets, per role, whether cards of that type may be created, edited, archived or deleted. Each cell is *inherit*, *allow* or *deny*, so one type can take a permission away from a role that holds it everywhere else — "anyone may create Applications, only the central team creates Organizations and Initiatives" — or grant one to a role that lacks it. Administrators are never restricted, and a stakeholder's authority over the individual cards they own is untouched. A type a user may not create disappears from the create dialog, the diagram editor, quick-create on relations and hierarchies, and the spreadsheet importer, which now names the sheets it would have to refuse before anything is uploaded.

## [2.123.0] - 2026-09-04

### Fixed

- **You are now told when a card you follow loses its approval.** An approved card drops to **Broken** the moment somebody edits it — that is what the state is for — but nobody was ever informed. The **Approval status changed** notification only ever fired for the explicit Approve / Reject / Reset actions, so stakeholders learned that a card needed re-review by stumbling on it in the Inventory, and the user manual's promise that the notification covers "approved, rejected, broken" was not true. Every path that breaks an approval now notifies the card's stakeholders — a direct edit, a mass edit, and archiving or deleting a parent card in a way that moves an approved child in the hierarchy — with the person who made the change left out, as with every other card notification. Nothing to switch on: it uses the notification type you already have, with the setting you already chose.
- **Breaking an approval is now visible on the card's History tab.** The flip to **Broken** was recorded nowhere, so the history of an edit that invalidated an approval showed the field that changed and nothing about the consequence. Approval status now appears as its own row, in your language rather than as an internal code. Because the change is finally on the record, undoing a batch of changes from the audit log restores the approval status too.
- **Archiving or deleting a card no longer moves its children in silence.** Choosing to disconnect or re-parent the children left their Modified date freshly stamped and their History tab empty — the one thing a card's history exists to prevent. Each moved child now records the change, and says so in its history whether or not its approval was affected.

### Added

- **Mass edit sends notifications.** Editing cards in bulk from the Inventory notified nobody at all. It now tells each stakeholder that their cards need re-approval — **one** summary per person, however many of their cards the edit touched, linking to the Inventory filtered to their broken cards. A single card still links straight to itself.

## [2.122.0] - 2026-09-04

### Added

- **The Inventory can now filter and show End of Life.** Applications and IT Components gain an **End of life** column — the date resolved from the card's endoflife.date link, beside a status dot, sorting and exporting as a date — and a matching filter for End of Life / Approaching / Supported / Unknown. Its **(empty)** option is how you list the components nobody has recorded an end of life for.
- **The EOL report now lists the cards it used to leave out.** Components with neither a link to endoflife.date nor an End of Life date of their own appear with a **No EOL data** status and their own KPI tile, which filters the report to exactly them. A date maintained by hand in the Lifecycle section still counts as coverage.
- **An End-of-life coverage chart** at the foot of the Data Quality report: for applications and IT components, how many have an end of life linked from endoflife.date, entered by hand, or not recorded at all. Clicking a segment lists the cards behind it, and the **Not recorded** panel opens them straight into the Inventory.

### Changed

- **Install from file… now sits on the tab strip** in Admin → Extensions, beside **Store** and **Installed**, instead of in the page header. It is one button, reachable on both tabs and in every store state — including the ones where it is the only way in, whose notices no longer have to describe where it is.

## [2.121.2] - 2026-09-04

### Added

- **User manual: a guide for the published landscape-planning extension.** A new page covers scenarios over the live inventory, transition plateaus, the cost comparison, present mode, and the full governance path — requesting review, the discussion thread, submitting a plan to a review board, how the board votes and decides, and applying an approved plan — in all 10 languages.

## [2.121.1] - 2026-09-03

### Changed

- **Installing an extension now happens in a dialog**, whether the bundle came from the store, from the Installed tab's update chip, or from **Install from file…** in the header. Verification progress, the dry-run preview and the **Install extension** button all live there, with the preview scrolling inside the dialog and the button pinned at its foot — so pressing a button at the top of the page no longer produces the button you have to press next at the very bottom, below the whole catalogue. A finished install is dismissed with **Close**, which keeps its record; only a preview or a rejected bundle is **Discard**ed.

## [2.121.0] - 2026-09-03

### Changed

- **Install from file… now sits at the top of Admin → Extensions**, next to the instance ID, instead of below the whole catalogue at the foot of the Store tab. It is available on both tabs and in every store state, which matters most on an air-gapped instance where it is the only way in — and the hints shown when the store is unreachable now point at it rather than at the wrong tab.
- A Store tile offers **Update** only for an extension already installed on this instance. Anything else offers a plain **Install**, which fetches whatever version the catalogue publishes, and an installed extension with a newer version available now says so on its tile instead of restating the version it is offering to replace.

### Fixed

- The Store's **Install** / **Update** button and the Installed tab's **Update to X** chip now show a spinner and stay disabled for the whole run — download, signature check, preview and apply — instead of going back to their resting state part-way through, which read as though the click had done nothing.
- Install progress now appears on whichever tab you started from. An update launched from the Installed tab reported nothing at all, because the progress panel was rendered on the Store tab only.
- Turning an extension on or off, and confirming an uninstall, now disable their control while the request is in flight, so a double click cannot fire the same change twice.

## [2.120.2] - 2026-09-03

### Fixed

- API errors whose response carries no JSON body — for example when a proxy in front of the instance replaces an error page — now report the HTTP status (`HTTP 502`) instead of an empty message, so a panel that shows the error text no longer displays a bare «ApiError».

## [2.120.1] - 2026-09-03

### Security

- Updated three build- and test-tooling dependencies past newly published advisories: `browserslist` ([GHSA-73wf-gq98-2v4g](https://github.com/advisories/GHSA-73wf-gq98-2v4g), [GHSA-c83g-rgw3-j3cx](https://github.com/advisories/GHSA-c83g-rgw3-j3cx)), `@humanfs/node` ([GHSA-p498-v437-472g](https://github.com/advisories/GHSA-p498-v437-472g)) and `nanoid` ([GHSA-2v37-7h3g-55p8](https://github.com/advisories/GHSA-2v37-7h3g-55p8)). All three are development-only — they run in the build and lint tooling, and none of them ships in the application a browser downloads — so no running Turbo EA instance was exposed and no action is needed beyond taking the next release.

## [2.120.0] - 2026-09-03

### Added

- **The Store tab is organised into sections.** Extensions in Admin → Extensions → Store are now grouped under **Strategy, Planning & Transformation**, **Integrations** and **Regulations**, each with its own heading, so you can see at a glance what kind of extension each one is. Anything the catalogue has not classified appears under **Other**; the tag pills keep filtering within the sections, and a section with no match disappears.

## [2.119.1] - 2026-09-03

### Security

- Updated the rich-text editor library used by the Statement of Architecture Work and Decision Record editors to a patched release ([GHSA-cp6q-959q-f8rh](https://github.com/advisories/GHSA-cp6q-959q-f8rh)). The flaw let a crafted `__proto__` attribute in pasted or imported content turn into a real DOM attribute on the rendered document; no Turbo EA data or setting is affected, and no action is needed beyond upgrading.

## [2.119.0] - 2026-09-02

### Added

- **Extension SDK 1.8 — batch inventory reads.** An extension can now fetch many cards, the relations touching many cards, and the stakeholder assignments on many cards in one call each (`get_cards`, `get_relations_for`, `get_stakeholders_for`, up to 500 ids), with the same archived and hidden-type exclusions as the single-card reads. Stakeholder rows carry the user id and role only; names still come through the user-directory grant.
- **Extension SDK 1.8 — decision-record bridge.** An extension that needs to record a decision (for example a planning extension filing the outcome of an analysis) can create a **draft** architecture decision through `ctx.decisions`, unlocked by the new manifest grants `core.adr.read` / `core.adr.write`. Drafts only: signing, review and status changes stay with people; linked cards must be active; extension data on the record is confined to the extension's own `ext.<key>.*` keys; and every filing appears in Admin → Audit log as an `ext:<key>` batch.
- **Extension SDK 1.8 — batch handle.** `ctx.data.batch(label)` now yields the id of the audit batch it opened, so an extension can record where its writes landed.

### Changed

- Decision-record creation — the REST route, the analysis commit flow and the new bridge — now shares one service for reference-number sequencing and row creation. No behaviour change.

## [2.118.0] - 2026-09-02

### Added

- **Extensions can reuse core's single-card picker (UI SDK 1.27).** `CardPicker` is now on the extension SDK, so an extension dialog that selects one card browses on open, ranks as you type and scrolls in more results exactly like every core dropdown that picks a card, instead of hand-rolling a weaker one.

## [2.117.1] - 2026-09-02

### Fixed

- **A relation type whose two ends are the same card type now shows the right verb at each end.** An Organization → Organization relation *has site* / *is site of* read "has site" on both cards; the target card now reads "is site of", as its own section, and the `+` on that section creates the relation in that direction — which was not possible before. A card linked both ways round is marked with the other verb on each row. The card's roll-up of relations held by its sub-items is also counted per direction.
- Visibility and mandatory settings on the *target* side of such a relation type now take effect on card detail. They were already enforced when approving a card, so a card could be blocked by a required relation the page never displayed.
- The inventory grid showed a self-referencing relation on its source card only; the target card's column was empty. Both cards now show it, the relation editor opens one section per direction, and the filter sidebar offers one filter per verb.
- The Portfolio report and Capability Map dropped a self-referencing relation between two cards of the report's own type, and labelled its filter with the wrong verb. Both directions are now reported, each as its own filter.
- A web portal's relation filter for a self-referencing relation type showed the reverse verb only.

## [2.117.0] - 2026-09-02

### Added

- **An extension can say where its nav entry belongs (UI SDK 1.26).** A top-level route contribution takes an optional `navPlacement` — `start`, `end`, `before:<anchor>` or `after:<anchor>`, anchors being the core nav keys — so a page can sit next to the work it relates to instead of always at the end of the bar. It is the same grammar a manifest field section already uses to place itself on a card type, and it defaults to `end`, so every existing extension keeps the position it has.

### Changed

- A placement naming a nav entry that is not currently shown — one behind a module toggle — falls back to the default rather than dropping the entry, matching how a field-section placement handles an anchor its card type does not carry.

## [2.116.0] - 2026-09-01

### Added

- **Picking a card to link now shows the hierarchy.** When the type on the other end of a relation is hierarchical, the add-relation dialog — and the Inventory grid's relation cell — lists it as an indented tree instead of an alphabetical list, so a sub-capability is found by its branch rather than by remembering its name. Searching keeps a match's parents in view for context, and cards you cannot pick (already linked, just added, or the card itself) stay in place greyed out so the levels around them still read correctly.

## [2.115.0] - 2026-09-01

### Added

- **The card-detail lifecycle line and the gantt's dependency-arrow routing are now on the extension UI SDK (1.25).** An extension can render a card's five lifecycle phases exactly as core does — including the edit mode, committing through its own writer via `onSave` — and can draw a finish-to-start arrow with the same three-case routing the project gantt uses, rather than a second convention that drifts. `LifecycleSection` gains an optional `phaseAnnotation` prop so a caller that knows something the component cannot (that a date differs from a baseline it tracks, say) can mark a phase and hang its own control under it.

### Changed

- Gantt dependency-arrow routing moved out of the project-gantt component into a pure module, and now has unit tests covering all three routings and the click-safe hit path it produces. No visual change to the project gantt.
- `PHASES` and `getPhaseLabels` moved to a leaf module; `cardDetailUtils` re-exports them, so every existing import is unchanged.

## [2.114.0] - 2026-09-01

### Added

- **You can now create several relation types between the same two card types.** An Organization that *owns* an application and one that *uses* it can be modelled as two relations with their own verbs, attributes and filters, instead of being squeezed into a single relation qualified by an attribute. Attributes are still the better fit for variants of one relationship, and the create dialog now says so — as a hint, not a refusal — when the pair you picked is already connected.

### Fixed

- The Landscape report listed a card twice in a group when it was related through more than one relation type.
- The Dependencies report dropped an edge when two cards were connected by more than one relation type. Each relation now gets its own labelled line in the diagram view and on diagrams you build from it, so "owns" and "uses" are visibly two relationships. The tree view still shows the combined verbs (for example "owns / uses"), because it draws one branch per related card.
- The TurboLens architect built its dependency graph — and the prompt derived from it — with the same collapse, silently losing one of the relationships.
- Vendor analysis counted an application, and its annual cost, once per relation instead of once per vendor, so app counts and total spend were overstated wherever a vendor was linked through more than one relation type.
- The End-of-Life report listed an affected application once per relation, so an item's "affected applications" count disagreed with the summary above it.
- The JSON export used by integrations repeated a provider name per relation.
- A card type with lineage enabled could fail to save when more than one successor relation existed for it.
- The Process Map ignored any Process → Application, Data Object, Organization or Business Context relation beyond the built-in one.
- A second self-referencing relation type whose key ended in "Successor" was invisible everywhere — it could not be seen, edited or deleted from the card, the metamodel tab or the relation graph.
- The inventory relation cell could show a related card it would not let you edit or remove. The cell has always merged every relation type reaching that card type; the editor now opens a section per relation type instead of only reaching the first, and the filter sidebar offers a row per relation type rather than hiding all but one.
- Opening the inventory from a report's relation grouping filtered by only one relation type when several connect that pair of card types; the link now means "related to this card type at all".
- Expanding a card on a diagram drew a single line to a neighbour connected by more than one relation type, showing one verb and omitting the other relations. Each relation now gets its own labelled edge on that neighbour, and deleting one still removes the relation it stands for. The lines are held apart over the middle of the run rather than meeting again right at each card, so a pair is visible at a glance, and the separation now works for cards stacked vertically as well as side by side.
- The Capability Map counted an application twice under a capability, and listed a related card twice in its filters, when the link existed through more than one relation type.
- Grouping the PPM portfolio by a card type connected through more than one relation type no longer places initiatives unpredictably.
- The vendor field and the Provider link created with a new card now pick the same relation type consistently when several connect Provider to that card type.
- A web portal showed two identically-labelled filter dropdowns, and repeated a card's chip, when two relation types reached the same card type; its detail sections also merged two relationships that happened to share a verb in the current language.

### Changed

- **Reports, portals and surveys can now target a specific relationship.** The Portfolio report offers a group-by axis and a filter per relation type, the Capability Map adds a filter per relation type, portal filters and relation sections carry their verb, and a survey's "related to" filter gains a **Via relation** picker. Existing saved reports, bookmarks, portals and surveys are unaffected — they keep meaning "related through any of them".
- **A second relation type between two card types gets a usable key.** Its suggested key now builds on the existing relation's key plus the verb you type (`relOrgToApp` + "owns" → `relOrgToAppOwns`), so a pair's keys read as one family; a numeric suffix is only the fallback when no verb has been entered. The key is what appears as an Excel column, a calculation variable and a survey field, so it has to be recognisable. The create dialog also asks for the verbs before the key, so the suggestion is meaningful the first time you see it, and a key you type by hand is no longer wiped if you change a card type afterwards.
- **A card's Relations section groups the relation types that point at the same card type together.** Each relation type still has its own section, headed by its verb, but sections reaching the same card type are now shown side by side rather than wherever the metamodel's ordering happened to put them. A card you have linked through more than one of them is marked "Also …" in each of its sections, so the two rows read as one card rather than two.
- The relation-type key field now says it is generated from the verb and cannot be changed after creation. It stays editable while you create the relation type — that is the only chance to choose it.

## [2.113.0] - 2026-09-01

### Added

- **Extension-created todos can deep-link into the app.** The extension todos bridge (backend SDK 1.7) accepts a `link` on create and update — the relative in-app path the todo's Open button navigates to, validated exactly like a human-created todo's. External-tracker references stay on `external_url`, and system todos keep refusing everything but their mirror fields.

## [2.112.1] - 2026-09-01

### Changed
- Upgraded the bundled DrawIO editor from v31.1.8 to v31.4.1.
- Upgraded `bpmn-js` from 18.25.1 to 18.27.0.

## [2.112.0] - 2026-08-31

### Added

- **Picking cards for a diagram now shows the hierarchy.** Narrow the type filter to a single hierarchical type (Business Capability, Organization, …) and the Insert-Cards dialog lists it as an indented tree instead of a flat list, so you can find a sub-capability by its branch rather than by remembering its name.
- Extension UI SDK 1.24: the shared multi-select card picker is exposed on the SDK surface, so an extension that needs "pick some cards across types" gets the type rail, live counts, hierarchy and subtree semantics core uses rather than a weaker copy.

### Fixed

- **The diagram Insert-Cards dialog no longer loses a selected card.** Ticking a card, then switching the type filter or typing in the search box, silently dropped that card: only what was on screen at the moment you pressed Insert was actually inserted. Every tick now survives filtering and searching, and the selected cards are listed as removable chips so you can see what the basket holds.

### Changed

- The Insert-Cards dialog's **Insert all** button is now **Select all shown**, which fills the basket without inserting; **Insert selected** stays the one button that commits. The old "click again to confirm" step for large batches is gone — the basket itself is the review step, and it can be edited before you commit.

## [2.111.1] - 2026-08-31

### Fixed

- **A role granted PPM view can now open a PPM initiative's detail page.** The page fronts the underlying Initiative card, and reading a card required the separate inventory-view permission — so a role given **PPM → View** could browse the portfolio but clicking any initiative failed with a permission error. PPM view now also grants read access to Initiative cards (including their hierarchy and history), matching what the permission's own description promises; other card types stay behind inventory view. ([#1043](https://github.com/vincentmakes/turbo-ea/issues/1043))
- **The PPM initiative detail page no longer renders a blank page when loading fails.** A permission error, a deleted initiative, or a network failure now shows an error message with a way back to the portfolio instead of an empty screen.

## [2.111.0] - 2026-08-31

### Added

- Extension UI SDK 1.23: the shared `DateField` (commit-on-blur, focus-protected native date input) is exposed on the SDK surface, so extension forms get the same date-entry behaviour as core.

### Fixed

- Report chart capture now neutralises positioning on the capture root, so a chart mounted off-screen for export can no longer rasterise as a blank image.

## [2.110.1] - 2026-08-31

### Fixed

- **An administrator could lock themselves out of administration.** Turbo EA already refused any change that would leave the instance with no administrator, but nothing stopped you from demoting or deactivating *your own* account while other administrators existed — and an administrator who drops their own role loses the administration screens in the same click. Your own row's role dropdown and Deactivate button are now disabled, bulk role changes and bulk deactivations skip your own account, and the API refuses both changes on every path. Another administrator makes the change for you, which is the correct hand-over anyway.

### Added

- **Documentation: recovering administrator access.** Admin → Operations & Upgrades now documents what to do when nobody can sign in as an administrator — ask a second administrator, use the self-service password reset, or, as a last resort, reset the password directly in the database, with the exact commands and the reason each part of them is needed.
## [2.110.0] - 2026-08-31

### Added

- Extension UI SDK 1.22: `loadAgGrid` now also resolves the shared cell context-menu hook (`useCellContextMenu`), so an extension grid gets the same right-click / long-press menu core grids have — filter by cell value, copy, and page-specific row actions — instead of rebuilding its own menu.

## [2.109.0] - 2026-08-31

### Added

- Extension UI SDK 1.21: async loaders for the time-travel timeline slider (with its range/classification helpers), the Layered Dependency View (renderer + layout engine), and the XLSX/PowerPoint report exporters — all resolved from core's code-split chunks — plus the shared grid filter-sidebar primitives (`FilterSectionHeader`, `FilterCheckboxList`, `ColumnFreezeToggle`). Extension timelines, dependency graphs, grid sidebars and exported decks now reuse core's own components instead of rebuilding them.

## [2.108.0] - 2026-08-30

### Fixed

- **The login screenshot in the manual was the English one, in every language.** The capture script wrote the browser's language into `i18nextLng`, which is i18next's default key — but Turbo EA's detector reads `turboea-locale`. Every other page survived that mismatch, because signing in applies the account's language directly; the login page is the one screen with nobody signed in, so it silently fell back to English. All ten manuals shipped the same English picture, six of them under a translated filename, and the Arabic one lost its right-to-left layout with it. The login page is now captured in each language, reading in the right direction.
- **The manual's "AI Suggestion Panel" screenshot did not contain the panel.** The sparkle button only appears once an AI provider is configured, and the instance the screenshots were taken on had none — so the click quietly did nothing and the capture fell through to a plain card, byte-for-byte identical to the card-detail screenshot two pages earlier. The AI settings page documented a panel the reader could never see in it. The screenshot now shows the panel open with a real suggestion.

### Changed

- **Every screenshot in the manual has been retaken, in all ten languages.** The previous set predates card logos, so the inventory and card pages showed a wall of identical type icons where the product now shows real product marks; it also predates the Process Navigator portal and the macro capability tier. Around 700 images across the ten locale manuals were recaptured against the current release.

### Added

- **Seven screens that the manual described but never showed.** TurboLens now has pictures of its dashboard, the Architecture AI wizard and the analysis history; the Risk Register shows its 4x4 matrix; and the notification preferences dialog, the calculation editor and the Tags administration tab are all illustrated for the first time. Each is captured in all ten languages.

## [2.107.0] - 2026-08-29

### Added

- **The demo dataset now arrives with logos on.** Card logos shipped two releases ago, but nothing in the NexaTech demo data ever set one, so anyone evaluating Turbo EA with `SEED_DEMO=true` saw the feature switched on and entirely unused — a wall of identical type icons. Fifty-three of the demo applications and IT components now carry their real product mark, resolved from the brand-icon pack that already ships inside the product, and NexaTech's own software — NexaSCADA, NexaPortal, NexaCloud and the rest of the family — carries a house mark drawn for it. Nothing is downloaded: an air-gapped install gets exactly the same result. About a third of the landscape deliberately keeps its type icon, either because the packs genuinely have no mark for that brand or because the card is an internal service or a shadow-IT spreadsheet that would look wrong wearing one — which is also what a real landscape looks like.
- **A demo instance now has something to publish.** The demo data ships three public web portals — an application catalogue, a delivery portfolio and the Process House — plus one published diagram, so the portal and diagram-sharing features can be opened and read rather than only configured. The process portal publishes the whole process hierarchy and opens the Order to Cash flow full-screen, with the systems behind each step named. Every published diagram gets a fresh unguessable address when it is seeded, so no two installs share a link.
- **The demo diagram gallery is organised, and the dashboard is not empty.** Demo diagrams are now filed into groups and a few are starred, and the demo admin starts with a handful of favourite cards, so **My Workspace** shows what it is for instead of an empty panel.
- **The demo capability map has a top tier.** Six macro capabilities — Design & Engineer, Plan & Source, Make & Deliver, Market & Sell, Serve & Support, Govern & Enable — now sit above the ten level-1 capabilities, so the Macro tier and the capability hierarchy it heads can be seen without importing the catalogue first.

## [2.106.0] - 2026-08-29

### Added

- **Publish the Process Navigator as a web portal.** A portal can now serve the read-only Process House — the process hierarchy with its levels, zoom, search, colour overlays and organization filter — and open each process's **published** BPMN flow full-screen, all without an account. It is aimed at the people who most need to read how the organisation works and are least likely to have a seat: new joiners, auditors, front-line staff and external partners. Pick **Process navigator** as the portal type; the card type is pinned to Business Process, and the subtype and tag filters are how you publish one branch of the house rather than all of it. The portal can be SSO-gated like any other, and switching the BPM module off takes every process portal dark at once. Nothing is published beyond the process itself: the applications, data objects and costs behind it stay behind the login, as do the Process × Application matrix, the dependency view, and every draft, pending, archived or withdrawn BPMN revision. The names of the systems linked to each step are published only if you switch them on, and they are off by default. Unlike a portfolio portal, whose rows lead into Turbo EA, a process portal links nowhere at all — a house published for readers without accounts should not present doors they cannot open.

## [2.105.0] - 2026-08-29

### Added

- **See card logos in the inventory, and set them there.** The Columns tab gains a **Logo** column for card types that allow logos, so a portfolio can be scanned by product mark rather than by name — the thing logos were for, on the screen where the scanning actually happens. Hover a logo cell and click to upload, replace, choose a brand icon or remove it without leaving the grid; it is the same menu as on the card page, so there is one gesture to learn. Cards with no logo show their type icon, so the column reads as one column rather than a ragged mix of images and blanks, and a card whose type does not allow logos leaves the cell empty rather than offering an upload that would be refused. The column is off by default and rows grow taller only while it is shown. Logos are deliberately left out of fill-down and Mass Edit: a mark belongs to one card, and there is no undo for overwriting two hundred of them.

## [2.104.1] - 2026-08-28

### Fixed

- **A role granted cost visibility can now open the Cost report.** The report also demanded the separate EA-dashboard permission, so a role given **Costs → View** — which is described as covering cost reports — saw the menu entry, opened the page, and got nothing but a permission error. Cost visibility is now the only permission the report asks for. No default role changes: Admin, BPM Admin and Member could already open it, and Viewer, which has no cost visibility, still cannot.

## [2.104.0] - 2026-08-28

### Added

- **Give a card its own logo.** An Application for SAP, Kafka or Jira can now show that product's own mark instead of the generic type icon — recognisable logos make an inventory far faster to scan, especially for the business stakeholders and managers who read it rather than maintain it ([#1024](https://github.com/vincentmakes/turbo-ea/discussions/1024)). Hover the icon on a card and click to upload, replace or remove the image. The type icon does not disappear: it moves to a small badge on the corner of the logo, so a reader still sees at a glance what kind of card they are looking at. Logos appear on the card header and on published web portals, where visitors need no account to see them. Administrators decide which card types offer this, under Admin → Meta Model — Application and IT Component are switched on out of the box, everything else is off until you say otherwise. PNG, JPEG, WebP and GIF up to 1 MB are accepted; SVG is refused because it can carry scripts, and every upload is checked against its actual file signature rather than the label the browser puts on it. A card with no logo, or one whose type an administrator later switches off, renders exactly as it always has — nothing is deleted, so switching the type back on brings every image back.
- **Populate logos in bulk from an AI assistant.** The MCP server gains a `set_card_logos` write tool, so an agent holding the artwork can put marks on a whole application portfolio in one reviewed step rather than one card at a time. It previews before it writes like every other MCP write tool, is capped at 50 images per call (`MCP_MAX_LOGOS_PER_CALL`), and reports each rejected image individually instead of abandoning the batch.
- **Set a card's logo from a built-in brand-icon pack.** Turbo EA now ships several thousand brand icons, and an AI assistant connected over MCP can put one on a card by name — `simpleicons:sap` — instead of carrying the image itself. Across a whole application portfolio that was the dominant cost of the job and its dominant risk: every icon meant thousands of characters of base64 transcribed by hand, and one of them arrived corrupted. Nothing is fetched from the internet to do this; the icons are part of the product.
- **Read a logo back, and remove one, over MCP.** `get_card_logo` reports what a card carries — including a checksum, so an assistant can prove the image it sent is the image that landed, without downloading it again. `clear_card_logos` removes one. Previously an assistant that set the wrong logo had no way to inspect or undo its own work and had to send you to the web UI.
- **Pick a card's logo from the built-in brand-icon pack, in the browser.** The logo menu gains **Choose a brand icon…**: search several thousand product marks by name and click one. Nothing is uploaded — the icon is resolved on the server, so setting SAP's logo costs a word rather than hunting down a PNG. Until now the pack was reachable only by an AI assistant over MCP. Two sets ship: full-colour product logos, and single-colour silhouettes with broader coverage — 5,563 marks in total, and the colour one wins where both have a brand.
- **Logos on diagrams and on the dependency view.** A card that has a logo now carries it onto a DrawIO diagram and into the Layered Dependency View, so a landscape reads as the products it is made of rather than as a wall of identical shapes. The card-type icon stays as a small badge in the corner in both places, and logos are included in image exports. On the dependency view a **Show card logos** switch under **View options** turns them off for an unadorned diagram; it is on by default. Cards with no logo, and every card of a type where an administrator has switched logos off, are drawn exactly as before. On a diagram a **Card logos** tick in the **Show on card** menu turns them off per diagram.

### Changed

- **An assistant can now have Turbo EA fetch a logo it cannot reach itself.** Asking an AI assistant to go and find a missing brand's mark turned out to be advice many of them cannot take — they run in a sandbox with no route to the open web — so `set_card_logos` accepts an image URL and the MCP server downloads it on their behalf. Only `https`, only a short list of public icon hosts (`MCP_LOGO_FETCH_HOSTS`), only a public address, at most 1 MB, and the file must genuinely be a PNG, JPEG, WebP or GIF; the image is then stored through exactly the same route as one you upload yourself, so every permission and format check still applies. Deliberately excluded from the default list are the services that look a logo up by company domain: those would tell a third party which products you run. `MCP_LOGO_FETCH_ENABLED=false` switches the whole path off, and an air-gapped instance needs no change — nothing is fetched unless an assistant asks for a specific URL.
- **A brand icon that isn't in the pack no longer stops an assistant.** `set_card_logos` now answers an unknown slug with the next step — supply a URL, or the image itself — instead of a bare error, and a dry run reports both the slugs the packs do not carry and any URL that cannot be fetched, so gaps surface before anything is written rather than at the moment of commit. The packs cover well-known brands, not every product a customer runs, so a miss is an ordinary outcome.
- **The bundled brand-icon pack ships as one file instead of 3,453.** No behaviour change — the same icons resolve by the same slugs. Thousands of tracked files made a code review of the pack impossible to read and silently truncated CI's own changed-file detection.
- **`set_card_logos` reports errors more precisely, and no longer needs `mime`.** The format is read from the image itself and only compared when you supply it. Statuses now name the field to change: a missing format is `missing_mime` rather than `unsupported_mime`, and `content_mime_mismatch` is now `mime_mismatch`. Each row echoes `bytes_received` and a `sha256_received` (previously just `bytes`). The dry run also resolves each card's type, so a card type with logos switched off is reported in the preview instead of only on commit.

### Fixed

- **A card logo on a diagram showed as a broken image.** The composed picture is now handed to the diagram in the same encoding the card-type icons have always used, which is the one this product has proof the embedded editor renders. The card-type mark beside it is now a small white glyph in the band under the logo, rather than a white square sitting over it. A logo drawn in dark ink now sits on a pale wash of the card's own colour, so it stays legible whatever the card type is. Both the logo and the card-type mark are drawn large enough to read, and share a centre line. The card-type mark now sits in its own corner rather than crowding the logo, and the card name is centred on the card instead of on the space beside the image.
- **A logo on a diagram no longer overflows the card it belongs to.** The picture is now built for the size of the cell it lands on, so the card-type mark stays inside the card on a group child, a drilled-down child and a card exported from the dependency view — all of which are smaller or taller than a plain card — and it is rebuilt when you resize a card by hand. The logo itself sits higher, on the same line as the card-type mark, on a backing plate that hugs it instead of framing it — every pixel of plate padding was costing the mark twice its size — and the card name now keeps a visible gap from that plate rather than butting against it. The card-type mark has come in off the rounded corner it used to hug.
- **A long card name in the dependency view is now readable, and no longer runs under the logo.** Two things were wrong: a name was cut short at 26 characters before it was ever drawn, and it was written on one line across the card's full width — so a logo in the corner sat on top of any name long enough to reach it. Names are no longer cut; they wrap onto a second line and are shortened only when they genuinely do not fit. The logo keeps the top-left corner where a card's mark belongs, the card-type mark has moved along the top edge to sit beside the lifecycle dot, and the text starts below them both, using the card's whole width. Cards are taller to hold that second line.
- **A diagram shows its logos when you open it, not only when you edit it.** The read-only diagram view renders the stored drawing directly and never ran the display pass, so logos appeared in the editor and vanished the moment anyone merely looked at the diagram.
- **A logo whose artwork runs to the edge is no longer clipped.** The rounded tile cropped marks that filled their canvas — Apache Kafka's among them. Existing logos are fixed as they are, with no need to upload them again.
- **The row-selection checkboxes stay at the far left of every grid.** Freezing a column on a narrow window could hand the checkbox column back to the scrolling area, so it slid away with the content instead of staying beside the rows it selects.
- **A grid's saved list of frozen columns no longer picks up an internal column id.** It was invisible on screen, but it travelled into saved views as a freeze nobody could release.

## [2.103.0] - 2026-08-28

### Added

- **Dates in an extension's pages now follow your date format.** An extension can read the workspace date format from **Admin → Settings**, so a date it shows is written the same way as everywhere else in Turbo EA rather than in whatever format the extension happened to pick. Extensions can also link into a Turbo EA page — an inventory view, a report — without the full page reload that used to cost.

## [2.102.0] - 2026-08-28

### Added

- **An extension can say where the section it adds to a card type belongs.** Its manifest declares a placement — at the top, at the bottom, or before/after any built-in section — and Turbo EA writes that position into the card type's layout. Turbo EA itself has no opinion beyond a sensible default of "just above Relations": a block of regulatory attributes and a post-decision summary want different homes, and only the extension knows which it is.

### Fixed

- **A section an extension adds to a card type is now given a place in that type's saved layout.** Previously it had no position of its own, so on a card type whose layout had been arranged it rendered at the very bottom — underneath Relations, the longest section on the page — where it was easy to miss. The extension chooses where its section belongs and the position is written into the layout you see in **Admin → Metamodel → Card layout**, so the layout editor and the card always agree on it. Existing installs pick this up the next time the extension is installed, enabled or updated. It is only a starting position: move the section anywhere you like, including below Relations, and it stays where you put it — neither a re-install nor an extension update will move it again.

## [2.101.0] - 2026-08-28

### Added

- **Publish the PPM portfolio board as a web portal.** A web portal now has a **Portal type**: the card list it has always shown, or the read-only **PPM portfolio board** — the same timeline, health indicators, budget-versus-actual bars and hover status-report overview your team sees inside Turbo EA, on a public link that needs no account and no licence. Built for executives who want portfolio visibility but will not maintain another login ([#1019](https://github.com/vincentmakes/turbo-ea/discussions/1019)). Three switches control what the published board reveals — budget and actual spend, status-report commentary, and project-manager names (off by default, since names are personal data). Card cost fields, email addresses and the per-initiative detail are never published, whatever you pick. Clicking an initiative still leads into Turbo EA behind the normal sign-in, and signing in lands you on the initiative you clicked. Portfolio portals honour the same subtype and tag filters as any other portal, so you can publish one programme rather than the whole portfolio, and they can be SSO-gated like any other portal too. Turning the PPM module off takes every portfolio portal dark immediately, without unpublishing anything.

### Changed

- **The portfolio board loads a fixed number of database queries** instead of two more for every initiative on it. A portfolio of 200 initiatives previously issued several hundred extra queries per page load.

### Fixed

- **The portfolio's Group by dropdown shows type names, not internal keys.** It listed the raw type key for any card type the browser had not already loaded into its metamodel cache.

## [2.100.0] - 2026-08-28

### Added

- **The PPM Portfolio view now prints and exports like a report.** The portfolio picks up the reports' title bar: **Print / Save as PDF**, **Export to PowerPoint (.pptx)** and **Export to Excel (.xlsx)**. Printing drops the tabs, filter bar and hover cards, prints the active grouping / subtype / search as a compact parameter line, and unclips the timeline grid so every column fits the page instead of being cut off at the scroll edge. The PowerPoint deck carries the portfolio at presentation quality and continues onto further slides for long portfolios, splitting only between initiatives. The Excel workbook has one row per initiative — group, subtype, project manager, start and end dates, the three health ratings, CapEx / OpEx planned vs. actual, and the latest report date.

## [2.99.0] - 2026-08-28

### Added

- **Signing in with SSO now takes you to the page you asked for.** Opening a link to a specific report, initiative, diagram or card while signed out sends you through your identity provider and brings you back to that exact page instead of the dashboard. If your role cannot open it, you land on the dashboard with a short note explaining why. Signing in with an email and password already worked this way and now has a test guarding it.

### Changed

- **Typing a page's address now respects your permissions.** Every page checks your role before it opens, so a bookmarked or shared link to something your role cannot use shows «Access denied» with a link back to the dashboard, instead of a page that loads and then fails to fetch anything. **If you have a bookmark to a page your role cannot open, you will see this the first time you use it.**
- **Menu entries now match exactly what each page needs.** The Reports menu hides an individual report your role cannot open rather than showing it and failing on click.

### Fixed

- **Adding a milestone to an Initiative's Gantt chart now says «Add Milestone».** The dialog is shared with work packages and kept its «Add Work Package» wording — on the title, the submit button and the delete confirmation — even when the Milestone toggle was on. Every label now follows the toggle. ([#1018](https://github.com/vincentmakes/turbo-ea/discussions/1018))
- **The Reference Catalogue's EA Principles page no longer opens for roles that cannot read it.** It required administrator rights on the server but was reachable by anyone who knew the address, producing an empty page.
- **The dashboard opens on My Workspace for roles without EA-dashboard access.** The Overview tab needs a permission not every role holds, which left those users on an empty landing page.
- **An extension page placed under GRC no longer disappears for a role without GRC access.** It now falls back to a top-level entry, as it already did when the GRC module was switched off.

## [2.98.0] - 2026-08-28

### Added

- **Extension pages can now sit inside the Governance menu.** An installed extension may place its page under **GRC** as well as **Reports**, so a compliance or governance extension lands where its subject already lives instead of adding another top-level icon to the nav bar. The GRC entry keeps its own link as the first item of the menu, and a page whose group is unavailable (module switched off, or the user lacks its permission) falls back to a top-level entry rather than disappearing.
- **Extensions render choice fields with core's own coloured pill.** The select-option chip and the metamodel label resolvers are now part of the extension UI SDK (1.19), so a value shown on an extension page looks exactly like the same value on a card or in the Inventory grid — same colour, same width, same translated label.

### Changed

- **A field section contributed by an extension now appears above Relations on the card**, next to the card's own content, instead of being appended below it. Sections an administrator has since moved are never repositioned, and removing an extension no longer leaves the remaining sections' saved order pointing at the wrong ones.

### Fixed

- **The notification bell and user menu could be pushed off screen.** With enough pages in the top navigation the toolbar overflowed and the bell, search and account menu became unreachable; the navigation now shrinks and scrolls instead.
- **A second navigation menu opened the first menu's contents.** With more than one grouped menu in the nav bar, opening one showed the other's entries (and in the mobile drawer, expanding one expanded them all).

## [2.97.0] - 2026-08-28

### Added

- **Reverse-proxy sign-in can now take the user's role from your directory.** Set `TURBO_EA_PROXY_AUTH_ROLE_MAP` (for example `ADMIN:admin,MANAGER:member,READ-ONLY:viewer`) and the app roles your identity provider already assigns decide the Turbo EA role, instead of everyone landing on the default role for an administrator to promote by hand. The map is re-applied on every sign-in, so removing someone's directory role takes effect; the bootstrap admin address always overrides it. Off unless configured. ([#1006](https://github.com/vincentmakes/turbo-ea/discussions/1006))

### Fixed

- **A user in two Azure app roles had all but the first silently dropped.** When the App Service token store is off, the forwarded identity lists each role as its own entry; only the first was read, so the same person could resolve differently depending on whether token verification was on.

## [2.96.2] - 2026-08-28

### Fixed

- **A role added or edited on the Roles tab now shows up on the Users tab straight away.** Creating, renaming, recolouring, archiving or restoring a role left the Users tab showing the list as it was when the page loaded — the new role was missing from the role dropdown, the bulk-role dialog and the filter sidebar until you reloaded the page. ([#1020](https://github.com/vincentmakes/turbo-ea/issues/1020))

## [2.96.1] - 2026-08-27

### Fixed

- **Dates showed one day early for everyone west of UTC.** A PPM status report saved for 27 August displayed as 26 August in the Americas, and the same shift affected every date-only value in the app — lifecycle dates, task due dates, risk target dates, end-of-life dates — as well as the date filters on the Inventory and Decisions grids. ([#1016](https://github.com/vincentmakes/turbo-ea/issues/1016))
- **"Today" defaults and overdue markers used UTC rather than your own timezone.** From late afternoon in the Americas, new status reports, cost lines and process assessments pre-filled tomorrow's date; the same mismatch flagged mitigation tasks and PPM tasks as overdue a day early, and let a lifecycle phase begin a day before its date.

## [2.96.0] - 2026-08-27

### Added

- **User manual: a guide for every extension published in the Extension Store.** A new **Extensions** section in the manual documents what each published extension does and how to use it — setup, every screen and field, permissions, what happens if a licence lapses, and known limitations — in all 10 languages, alongside the existing Extension Store page that covers installing and licensing. Reachable from Administration → Extension Store and from the relevant feature guides.

### Fixed

- **Reverse proxy authentication: the Azure App Service setup example was incomplete.** The recommended EasyAuth configuration in `.env.example` and the Authentication & SSO guide omitted `TURBO_EA_PROXY_AUTH_TRUST_PLATFORM_HEADERS`, so following it literally made every sign-in fail with *Proxy authentication is enabled but not secured*. That flag is checked before the identity token is parsed, so verifying the token does not substitute for it; it is now shown as a required part of the App Service setup rather than only as a fallback for instances whose token store is disabled.

## [2.95.0] - 2026-08-27

### Added

- **Sign in through an authenticating reverse proxy — no OIDC client needed.** Instances running behind a proxy that already signs users in (Azure App Service's built-in authentication, oauth2-proxy, Authelia, Cloudflare Access) can now accept that identity directly: users land in Turbo EA already signed in, and no identity-provider client registration or client secret is required. Off by default and enabled with environment variables; a shared proxy secret (or, on Azure, verification of the forwarded identity token) keeps a forged header from ever becoming a session, an email-domain allowlist is required, and an unverified identity can only sign in accounts that already exist. Signing out can end the proxy session too via a configurable logout address. See Administration → Authentication & SSO → Reverse proxy authentication. ([#1006](https://github.com/vincentmakes/turbo-ea/discussions/1006))

### Security

- **A role with full administrative access can no longer be made the default role for new accounts.** New accounts created automatically — through SSO or reverse-proxy sign-in — land on the default role, so allowing the admin role there would have turned any newly asserted identity into a site administrator.

## [2.94.0] - 2026-08-27

### Added

- Extension UI SDK 1.18: the `loadAgGrid` loader now also resolves core's grid-template hooks (`useColumnFreeze` / `useColumnOrder`), so an extension grid offers the same column freeze and drag-reorder affordances as the Inventory.
- The inventory grid renders extension-contributed custom field types with the extension's own display component, matching card detail (read-only in the grid; values degrade to plain text when the extension is absent).

## [2.93.0] - 2026-08-27

### Added

- Extension UI SDK 1.17: extensions can render data grids with core's own AG Grid look via a lazy `loadAgGrid` loader, and open core's create-card dialog (`CreateCardDialog`) from their pages.
- The create-card dialog accepts subtype and attribute presets (`initialSubtype` / `initialAttributes`), so callers can open it pre-configured for a specific kind of card.
- Inventory deep links can filter by subtype (`/inventory?type=…&subtype=…`), alongside the existing attribute filters.

## [2.92.0] - 2026-08-27

### Added

- Extensions can now contribute **subtypes to existing card types** through the manifest's `metamodel.subtypes` block — additive and reversible like field-section contributions: contributed subtypes are stamped, never hijack an existing subtype key, are stripped on disable/uninstall while card subtype values survive untouched, and reappear on re-enable. `teax lint` validates the new block.

## [2.91.0] - 2026-08-26

### Added

- **Extensions can now carry their own logo, and the Store shows it.** The Store and Installed tabs rendered the same puzzle-piece glyph for every extension, so scanning the catalogue meant reading names. An extension may now ship artwork inside its signed bundle — so it appears even on an air-gapped instance and even while the extension is disabled — and a listing may carry one for extensions you have not installed yet. Anything without artwork gets a generated tile from its initials, in a colour fixed by its key, so a catalogue never looks half-finished.
- **You can now see when the extension store was last checked, and check it on demand.** Turbo EA reads the store catalogue once a day and notifies administrators about new and updated extensions, but that was the only evidence the check produced: a store that refused the request recorded the reason where nobody could read it, so "I am not being notified" was indistinguishable from "the check never ran", "the fetch has been failing for a fortnight" and "it ran and nothing was new". The Store tab now reports when it last read the catalogue, shows the reason when a read failed, and offers **Check now**, which runs the check immediately and says what it found.

### Changed

- **The Store tab is now a grid of compact tiles with a detail panel.** Two large cards per row meant a lot of scrolling to survey a handful of extensions, and every card had to carry every field it owned. Tiles now fit roughly four to a row on a normal screen — logo, name, licence state, price and the actions you are most likely to want — and clicking one opens a panel on the right with the full description, screenshots, categories and source and licence credits. Each tile carries a small info mark and lifts as you point at it, so it is obvious there is more behind the click, and where an extension offers a free trial the tile shows **Try free** beside **Buy** rather than hiding the trial a click away. The panel keeps the grid in view, so looking through several extensions no longer means opening and closing a dialog each time.

### Fixed

- **An extension could be announced as new over and over on an instance tracking many of them.** The set of catalogue entries already seen was capped by keeping the alphabetically first entries, so once an instance had seen enough extensions, any whose key sorted late fell out of the set on every check and was announced as brand new on the next one — indefinitely. The cap now forgets the oldest entry instead, which is the one that can most afford to be forgotten.
- **Nine of the ten languages showed English on parts of the Extensions page.** The page title, the instance-ID block, the licence-removal dialog and the install gate's licence prompt had never been translated, so they fell back to English everywhere. They are now translated in all supported languages.

## [2.90.0] - 2026-08-26

### Added

- **A "My tasks" shortcut on the PPM task board.** One click narrows an initiative's Kanban board — and its list view — to the tasks assigned to you, with a count on the button so you can see your workload without filtering first. It combines with the Work Package filter and Group by, and the choice is kept in the page address, so a refresh or a shared link keeps the same view.

### Changed

- **Admin → Settings → Integrations now stays on the integration you were configuring.** Refreshing the page, or coming back to Integrations after visiting another Settings tab, used to drop you back on ServiceNow. The selected integration is now remembered, and its address can be shared to open the same one directly.

## [2.89.2] - 2026-08-26

### Fixed

- **You are no longer notified about your own changes.** Editing a card you are a stakeholder on told *you* about the edit, alongside everyone else watching it. The same went for requesting, signing, recalling or rejecting a signature on an Architecture Decision Record or a Statement of Architecture Work. Turbo EA has always meant to leave the person who acted out of it — commenting on your own card already worked that way — but these paths never said who had acted, so the rule had nothing to apply. Everyone else watching is notified exactly as before, and the few types that deliberately do reach you (a task or risk assigned to yourself, a survey you sent, process-flow approvals) are unchanged.

## [2.89.1] - 2026-08-26

### Added

- **Every notification type can now be switched on or off.** Notification preferences listed 12 types while the application actually sent 26 — so ADR signature requests, risk assignments, process-flow approvals and SoAW rejections arrived with no way to change how you received them. All 26 are now in one list, kept in step with what the backend really sends, and 13 of them appear in the preferences dialog for the first time. Nothing you had set changes: the newly listed types keep the behaviour they already had (in the bell, not in your inbox) and simply become switchable.
- **Extensions can deliver notifications on a channel of their own.** An installed, licensed extension can add a third column to the notification preferences dialog — a chat message, a pager, whatever it connects to — and you choose per notification type whether it goes there, exactly as you already do for In-App and Email. Extension channels always start switched **off**, so installing one never begins sending on its own, and a type that is in-app only (like the upgrade announcement that reaches everyone) is never delivered to one. Disabling an extension or letting its licence lapse pauses its channel immediately and keeps every setting you chose, ready for when it comes back.

### Changed

- **Turning off a notification in the bell no longer turns off its email.** The bell used to act as a master switch: muting a type in-app silently stopped its emails too, so wanting something in your inbox but not in the bell got you nothing at all. Each channel now stands on its own. **If you had muted a type in the bell while leaving its email switched on, you will start receiving that email again** — check Notification Preferences if that is not what you want.
- Survey invitations always send an email. The preferences dialog has always shown that switch as fixed on; the API used to accept a request to turn it off anyway.

### Fixed

- **The notification bell now updates itself after an upgrade — and after any interruption.** The «updated to …» notification was created correctly, but the badge kept showing its old count until the page was fully reloaded, so an upgrade looked like it had notified nobody. The announcement is written while the backend is still starting, before any browser is connected to be told about it, and the bell only ever read its count once when the page loaded. It now re-reads whenever the live connection comes back — which also covers a dropped network, a closed laptop lid, or anything else that interrupts the connection: notifications that arrived while you were disconnected are no longer missed until the next reload. The Todos and Surveys counters in the navigation bar were stale for the same reason and are fixed with it, and opening the bell now refreshes the badge too, so it can never disagree with the list underneath it.

## [2.88.2] - 2026-08-26

### Fixed

- **Leftover permission entries are cleaned out of application-wide roles too.** Roles like Member and Viewer carry their own permission list, which went through a rename earlier this year — the same kind of leftover that stopped stakeholder roles saving in 2.88.1. Existing installs were repaired at the time, but importing a workspace from an instance that predates the rename could put the old entries back, and the Roles admin would then refuse to save: the entries are invisible in the permission editor yet sent back with every save. Those entries are now recognised wherever they turn up. **Unlike the stakeholder-role case they are converted, not removed:** each one still corresponds to a permission in use, so a role keeps exactly the access it had, including where the answer was «no».

## [2.88.1] - 2026-08-25

### Fixed

- **Stakeholder roles can be edited again.** On instances upgraded from an early release, some roles carried two leftover permission entries from a rename made several versions ago. They were invisible in the role editor and impossible to remove, yet were sent back every time you pressed Save — so the save was rejected and the colour, label, description and translations you had just changed were quietly discarded. The leftovers are cleaned up on upgrade and ignored from now on, including in workspace bundles imported from an older instance. **No permission anyone actually holds changes:** the entries had granted nothing since the rename, so they are removed rather than converted, and a role that should approve cards or manage stakeholders can now be given those rights by ticking the boxes.
- **A stakeholder role's colour now shows on a card's Stakeholders tab.** Each role group carries the colour set for that role in the metamodel, matching the dashboard's My roles section and the stakeholder hover card. The tab was the one place the colour never appeared.
- **A stakeholder role that fails to save now says why, next to the Save button.** The message previously appeared only at the top of the panel, out of view when editing a role further down the list, which made a rejected save look as though nothing had happened.

## [2.88.0] - 2026-08-25

### Added

- **A survey can target only the cards that have gone stale.** Building a survey, the **Target** step gains a **last update** filter — 30 days, 90 days, 6 months, 1 year, or your own number of days or months — so a data-maintenance survey can go to exactly the cards nobody has looked at, instead of everything of a type. It shows the date it resolves to as you pick, and measures from the card's Modified date, the same one the inventory and the card's History tab show. The window is relative, not a fixed date: a draft parked for a month and sent later still reaches the cards that are stale *then*. It narrows the other filters rather than replacing them, so "related to the Sales unit **and** untouched for six months" is one survey.

### Fixed

- **The survey preview names stakeholder roles instead of showing their internal keys.** On **Preview & send**, each person was listed against the role's internal key rather than its name, and never in the language you were using. Roles now read as their translated names on that step, as they already did earlier in the wizard, and someone matched on more than one role is shown all of them rather than whichever one the database happened to return first.
- **Users to Notify counts people, not cards.** Anyone holding a role on several cards was counted once per card, so a survey reaching three people across twelve cards reported twelve users. The figure is now the number of people who will hear from you, with the number of survey requests it generates shown beneath it — that second number is what lands as todos and notifications, and it matches what Send reports.
- **Reopening a survey draft no longer loses its "cards related to" filter.** The related-cards field came back empty even though the filter was still saved, so touching it cleared the filter for real. The chosen cards are now loaded back into the field with the rest of the draft.
- **The survey preview now says when cards were left out because nobody could be asked.** A survey only reaches a card through someone holding one of the target stakeholder roles on it, so cards with no such stakeholder were dropped from the count with no explanation — a landscape where few cards have owners looked like a filter that was too narrow. The preview now reports how many cards matched alongside how many can actually be surveyed, and says how many were skipped for want of a stakeholder.
- **The last-update window is measured in whole days.** The cut-off carried the current time of day, so a card modified on the boundary date was included in the afternoon and excluded in the morning — the same preview gave different answers as the day went on, and the date shown was wrong for part of it. The window now runs to the start of the day.
- **Previewing a brand-new survey no longer leaves a duplicate draft behind.** Reaching **Preview & send** before saving created the survey twice and previewed the second copy, leaving the first orphaned in the list.
- **Notification emails keep the line breaks of the message they carry.** A message written across several paragraphs arrived as one unbroken run of text.
- **Sending a survey no longer hangs on its notifications.** Send used to deliver every notification before answering — and each emailed one opens its own connection to the mail server, so a survey reaching dozens of stakeholders left the button greyed out for the whole run. The survey is now created and activated immediately, with the notifications and emails delivered in the background right after; the button also shows a progress line while the request is in flight.

### Changed

- **A survey sends one notification per person, not one per card.** Someone holding a stakeholder role on forty applications received forty bell entries and forty emails for a single survey. They now get one, saying how many cards they have been asked about; the email lists those cards by name, each linking straight to its response form, and the notification opens My Surveys when there is more than one. The per-card review requests themselves are unchanged — each card still becomes its own entry under Todos → Surveys.
- **The survey builder's Target step now uses the app's own pickers.** Choosing cards, related cards and tags was done through plain lists built just for that screen: they showed only the first 20 matches with no way to reach the rest, listed bare names with none of the colour coding used everywhere else, and labelled a related card with its internal type key. Cards are now picked with the same picker as the rest of the app — it opens showing the inventory, ranks as you type, and keeps loading as you scroll — and tags with the standard tag picker, so tag groups appear under their headings, a single-choice group replaces rather than accumulates, and groups restricted to other card types stop being offered.
- **Stakeholder roles are shown in the target type's colours, and only that type's roles.** The list offered every role defined anywhere in the instance, including ones the chosen card type does not have, which could never match anything. It now lists only the roles that type defines, each with its colour.
- **Choosing survey fields is done a section at a time.** The Fields step listed every field of the card type in one flat run with its section repeated in a column beside it, so a type with several sections was a wall of repetition and setting maintain or confirm meant visiting each row. Fields are now grouped under their section, and each section heading has its own tickbox that takes the whole section and its own maintain/confirm that applies to all of it — with any single field still free to differ, in which case the heading says so rather than claiming an answer its fields don't share. Selecting or clearing a whole section goes through its tickbox alone, so a stray click on the heading never silently changes it.
- **Fields and relationships the card type requires are marked.** A survey author can now see at a glance which of them the metamodel treats as mandatory — the ones a data-maintenance survey most wants answered.

## [2.87.1] - 2026-08-25

### Fixed

- **A card archived by a ServiceNow sync is now kept for the retention window, then purged like any other.** The sync marked the card archived but never stamped when — and the clean-up job only considers cards carrying that stamp, so those cards sat in the archive forever instead of being permanently deleted after the retention period. They also recorded nobody as having made the change. Cards already stranded this way are picked up on upgrade: their retention clock starts at the upgrade, so you get a full window to spot and restore anything that should not have been archived before it is removed.

## [2.87.0] - 2026-08-25

### Fixed

- **The Modified date now means somebody changed the card.** An import, a ServiceNow sync, a tag change or a bulk edit could re-date a card that showed nothing at all in its History tab — so filtering the inventory by **Modified** to find cards nobody had reviewed returned the whole landscape. Every one of those paths now records what it changed on the card: applying a platform migration, a ServiceNow pull, an EOL mass-link and a PPM budget or cost edit each write a history entry, and re-applying an import that changes nothing leaves the card completely alone.
- **A bulk edit no longer re-dates the cards it left untouched.** Selecting fifty cards and setting a field that forty of them already had marked all fifty as just modified. Only the cards that actually changed are touched now.
- **Re-linking a card to the same End-of-Life product is a no-op.** The mass-link tool rewrote every card it visited whether or not the product and cycle differed; it now reports, and touches, only the ones it actually changed.

### Changed

- **Housekeeping no longer counts as a change.** Recalculating data-quality scores after a field-weight change, re-running calculated fields across a type, and backfilling hierarchy levels or card IDs all leave each card's **Modified** date where it was. The date answers "when did the content last change", which is what you filter it by.

### Added

- **Tags appear on a card's History tab.** Adding or removing a tag is recorded with who did it and when, so tags synced by an Excel import are as traceable as any other edit.
- **A re-parent is recorded on the cards it moves.** Moving a card in the hierarchy rewrites the level of everything beneath it; those descendants now each get a history entry instead of silently changing.

## [2.86.0] - 2026-08-25

### Changed

- **A diagram card shows every field you tick, and grows to fit.** **Show on card** used to draw only the first two picks, because a card shape was a fixed size and anything longer spilled outside its border. A third field is now drawn rather than silently dropped: the shape grows by a row per selection past the two it already had room for, and shrinks back when you untick one, so an existing diagram opens exactly as it did. A card you resized by hand keeps your height — it only gains or gives back the room a row needs. Cards tiled inside a **Drill-Down** or **Roll-Up** container still stop at what fits in their slot, and the Dependencies report still shows two lines per node (both are laid out in fixed positions) — but a diagram generated from that report opens with all of them.
- **A container's title bar grows for its rows too.** Turning a card into a container — **Drill-Down**, **Roll-Up** or **Convert to Container** — put its detail rows in a fixed-height title strip, so they spilled over the cards inside; **Convert to Container** avoided that by silently dropping the rows altogether. The strip now sizes itself to what the card is showing, and the container and its contents move down to keep the same room, so a card never loses what it was saying by becoming a container.

### Fixed

- **Cards pulled in by Expand now show the fields you selected.** A card brought onto the canvas with **+** / **Expand**, **Drill-Down** or **Roll-Up** kept a bare name however many fields **Show on card** had ticked, so half a diagram said one thing and half said another. Those cards now carry the same detail rows as any other card — and pick up the active **Color by** perspective too, which they had also been missing. Collapsing and re-expanding a group brings the rows back with it.

## [2.85.0] - 2026-08-25

### Added

- **The card picker marks what has already retired, and can hide it.** A card that reached its End of Life **as of today** now carries a *RETIRED* badge with its end-of-life date, and a **Hide end-of-life** switch beside the type chips filters those cards out. Judged against today, never against the timeline — the picker is reached by a button that hides the slider.

### Fixed

- **Expanding a card on a card page now rings it, as it does in the report.** The card page's dependency section offered Expand mode and pulled the neighbours in, but the expanded card never got the double border in its card type's colour, so your bearings vanished as the diagram grew. The report has always drawn it; the card page simply never passed the expanded cards on to the canvas.
- **Back to card picker shows the whole inventory again.** The picker listed the landscape as of the timeline date, while the slider and its two visibility switches are hidden at that stage — so cards were dropped by controls you could not see, and a card that has not gone live yet never appeared at all, even on today's date. It now lists every card (archived aside) whatever the timeline shows, as does the toolbar's **Center on** picker, which likewise could not reach a retired card. The diagram, tree and table still show the landscape at the selected date.

## [2.84.0] - 2026-08-25

### Added

- **Connection lines have a style option.** **View options** on the Layered Dependency View now offers **Solid**, **Dotted**, **Dashed** (the default, unchanged) and **Long dash**, each shown as a sample of the line itself. Hovering a line still draws it solid and a dependency being severed keeps its own dashes, so the choice never hides what a line is saying.

### Changed

- **Dependency connections take a cleaner path.** Lines in the Layered Dependency View run straight where they can, route around cards instead of over them, and no longer overlap or cross each other at a card's edge — so going around a busy layer costs a turn or two instead of a zigzag.
- **A diagram created from a dependency view keeps its routing.** **Create diagram** used to hand DrawIO bare endpoints and let it re-route everything, so the diagram arrived looking nothing like the report. Lines now carry the bends and the exact attachment points the report worked out, and a relation whose data flows the other way finally exports with its arrow pointing the right way.
- **Cards line up with what they connect to.** Cards linked across layers now stand in the same column, so a dependency reads as a short vertical line rather than a long diagonal — in the Dependencies report, the card page's dependency section and TurboLens target architectures alike.

## [2.83.0] - 2026-08-24

### Changed

- **Picking what a dependency card shows is its own toolbar button, with tickboxes.** In the Layered Dependency View the attribute picker was a chip-and-text field at the bottom of the settings menu — hard to find, and awkward on a tablet. It is now a **Show on card** button of its own in the toolbar, listing the type, the subtype, the lifecycle dot and every attribute in play as tickboxes filed under the card type that owns them, with a badge counting what is shown. It is the same menu the diagram editor uses, so a landscape is dressed the same way in a report and on the diagram exported from it.
- **Show on card has a Clear all action**, so returning a card to just its name is one click instead of hunting down each ticked row. It clears the type, the subtype, the lifecycle line and every picked field in a single step, on both the report and the diagram.
- **The card-display menus are usable on a touch screen.** Rows in the Dependencies and diagram menus are finger-sized on a tablet, and on a phone the list opens as a full-screen sheet instead of a cramped dropdown.
- **The Dependencies report's `tune` menu is now View options**, keeping the hierarchy-marker, end-of-life and relationship-label settings; everything that changes the text printed on a card moved to **Show on card**.

## [2.82.0] - 2026-08-24

### Added

- **A diagram can be coloured by several card types at once.** Under **Color by**, tick a field on each card type you care about — Applications by criticality *and* IT Components by hosting model — and each type takes its own scale, with one legend block per rule. Field rules and **Approval status** remain alternatives rather than layers, and unticking every rule returns the canvas to card colors.
- **Colour and card contents are now two toolbar buttons.** Per-type rules make the colour list long, so **Color by** and **Show on card** each have their own button; neither list has to be scrolled past to reach the other.

### Fixed

- **Colouring by a field no longer greys out every other card type.** Picking, say, *Application · Criticality* painted every card that was not an Application a flat grey, which made the feature unusable on any landscape holding more than one card type. A card type you have given no rule now keeps the colour it already had — including a fill set by hand — and only a card whose own rule finds no value is greyed, with a **No value** swatch in the legend to say so.
- **Two card types coloured by the same field no longer share one palette.** Rules on two types whose fields offer the same option value (`high`, `active`, …) collided, so one type rendered in the other's colours.
- **Switching colour rules is a single undo step**, and the swatch count reports how many cards a rule actually coloured rather than how many were greyed.
- **Rapidly changing the colour rules can no longer leave the canvas mis-painted.** The colour pass now cancels the request it supersedes, and touches the canvas only after the card data has arrived — so a failed or overtaken fetch cannot leave shapes half-reset.
- **Approval-status swatches are translated** instead of showing a capitalised internal key.

## [2.81.0] - 2026-08-24

### Added

- **Diagrams can show more than a card's name.** The **View** dropdown in the diagram toolbar now carries two independent settings: **Color by** picks the one attribute that recolours the shapes, and **Show on card** picks any number of fields to print on them — the card type, the subtype, or any attribute of the card types on the canvas. Fields are listed under the card type they belong to, with any field several of those types share grouped under **Shared**. The first two selections are drawn on the shape — a card is only so big — and the choice is saved with the diagram, so every reader, including anyone opening a published link, sees the same shapes. Expanded child cards keep just their name.
- **A diagram generated from the Dependencies report keeps the report's detail.** The **Create diagram** button used to hand DrawIO nothing but names, so a landscape that read richly in the report went flat on the diagram made from it. The card-display settings and the resolved rows now travel across, and the new diagram opens with its own dropdown pre-set to match.
- **Subtype can be shown on a dependency card.** The Dependencies report's **Card display** menu has a *Show subtype* switch, alongside the existing type and lifecycle toggles.
- **The Dependencies report's Card display menu is grouped.** Its switches sit under **Cards** and **Relations** instead of running together, and the extra-fields picker lists each attribute under the card type that owns it.
- **The colour and the fields on a diagram card are set independently.** Both live in the same **View** dropdown, and neither now depends on the other: the attribute rows are populated whenever the menu is opened rather than as a side effect of applying a colour, and picking a colour no longer dismisses the menu, so both can be set in one visit.
- **A card's detail rows are stored as data rather than re-read from its own markup.** A diagram label is hand-editable, so lifting the rendered rows out of one label and splicing them into another re-emitted whatever markup that label happened to carry. The rows now travel as data on the cell and every re-render goes back through the escaper, and the name is recovered from a hand-edited label with a real HTML parse instead of a strip-tags pattern that a comment or a quoted `>` defeats.

### Fixed

- **The View button in the diagram toolbar no longer cuts off its own label.** With a longer view name selected the palette icon, the chevron and both ends of the text were clipped mid-word, with no ellipsis to show anything was missing. The label now truncates properly and the full text is available on hover.
- **The diagram's colour legend and its View button agree in every language.** The legend printed the untranslated card-type and field names while the button printed the translated ones, so the two disagreed outside English — and an admin-created type showed its internal name in both the menu and the legend.

## [2.80.0] - 2026-08-24

### Added

- **Choose how many columns a report lays its cards out in.** The Capability Map, Process Map, Portfolio, Flexible Portfolio and the BPM Process Navigator all placed their cards in a fixed three-across grid, whatever the screen or the content. Each now has a 1 / 2 / 3 column picker in its toolbar, next to the depth control — three buttons, no dropdown. Wider cards are easier to read at one or two across; a sparse landscape no longer wastes half the page. The choice sticks per report, travels with a saved report, and is used when you print. Narrow screens still reduce to one or two columns on their own, and the Process Navigator never stretches a row across more tracks than it has processes.

### Fixed

- **Card titles no longer vanish in a narrow card.** A card header lays its title and chips out in a row, and the title was allowed to shrink to nothing — so in a narrow card, such as a level-3 process in the Process Map, the name disappeared entirely and the chips beside it were cut off mid-word. The title now keeps a minimum width and ellipsises, and the chips wrap onto a second line instead of running past the card edge.

### Changed

- **The column choice now cascades through the nested levels.** Cards at level 3 were the hardest to read, because every level below the first sized its children off a fixed minimum width that ignored how much room the parent card actually had. The choice you make at the top now sets the levels beneath it, tapering one column per level: pick one column and level 2 sits three across and level 3 two across, pick three and everything below stays stacked and full width. Levels still fold down to fewer columns when a card is genuinely too narrow, and drilling into a card restarts the layout from what you are looking at.
- Two layout rules these reports applied silently are gone, replaced by the picker: they switched to a narrower grid once you drilled past the top level, and widened to four columns on very large monitors.

## [2.79.3] - 2026-08-24

### Fixed

- **Labels that printed their internal name instead of their text.** The Dependencies report showed «dependency.selectHint» under «Select a card to explore», where the subtitle belongs. Twenty-one further labels were broken the same way and in every language, because the name the screen asked for and the name the translation was filed under had drifted apart: in the Dependencies report, the expand hint on a card, the tooltip on a card that appears twice, both empty states under the search box, and the «Center on» line printed onto an exported image; in the Cost report, the «Cost» and «% of Total» table headings, the «None» entry in Group By, and the message shown when there is nothing to chart; the Category and Cardinality pickers on Admin → Metamodel; every error message on Admin → Roles together with its «Key» field label; and the two link errors when attaching a card to a decision record. Each now shows the text it was always meant to show.

## [2.79.2] - 2026-08-23

### Fixed

- **The PPM Initiative page is usable on a phone.** Every tab was built desktop-first and several overflowed the screen. On **Overview**, the Total Budget / Total Actual / Variance figures ran off the right edge instead of wrapping — they now reflow to fit whatever width the card actually has, which also fixes the same clipping on a small laptop, where the card is only half the page wide. The budget bars underneath no longer print a contradictory unit: a 2.5M budget read «1.7M/2.5M kCHF» (million-thousand) and now reads «1.7/2.5 MCHF». «Total Budget» was also printed twice on that card, once as the figure and again on the bar below it; the bars now read Total / CapEx / OpEx.
- **PPM tabs no longer overflow on narrow screens.** The **Risk** and **Status Reports** summary rows wrap instead of pushing content off-screen, and the report actions stay reachable. The wide tables on **Risk**, **Budget & Costs** and the task list scroll sideways within their own panel rather than dragging the whole page with them. Cost charts are shorter on a phone so three of them no longer fill the screen, and a long cost description is truncated with the full text on hover instead of forcing a very wide table.
- **The PPM task board can be used on a phone.** The kanban squeezed all four status columns into the screen width, leaving each about 85px wide. Columns are now full-size and the board scrolls sideways between them; drag-and-drop, including long-press to drag on touch, still works.
- **The PPM Gantt fits a phone screen.** Its task list showed five fixed columns totalling more than a phone's entire width, so the timeline was pushed off-screen entirely; on narrow screens it now shows just the name and completion. A first visit on a phone also starts at a quarterly zoom rather than weekly, where barely one column was visible. An explicitly chosen zoom level is still remembered.
- **PPM dialogs open full-screen on a phone.** Creating or editing a task, work package, status report, risk, budget line or cost line now uses the whole screen instead of a cramped box, paired fields stack instead of being squeezed side by side, and the keyboard no longer springs open the moment a dialog appears.

## [2.79.1] - 2026-08-23

### Added

- Dependencies report: while you stand on a transition marker, the cards that stay put are marked where their connections change — a red broken-link icon where a neighbour retires there, a blue one where a neighbour goes live there, and both when both happen. The card that is itself coming or going carries no icon; it says so by appearing, or by being ghosted. The arrival side is new: until now the timeline marked who lost a dependency but never who gained one.

### Fixed

- Dependencies report: a card retiring at the marker you are standing on now stays on the diagram — ghosted and badged *RETIRED* — even with **Persist retired cards** switched off. Previously the marker's card pills named a card that was nowhere to be seen, because the view is drawn as of the end of the marker's range and the card was already gone by then. It stays for as long as you stand on that marker, however you got there — a click, an arrow step, or a drag that snaps onto it.

### Changed

- Dependencies report: the *IMPACTED* badge is replaced by the connection-change icons above, and it is tied to a marker rather than to a travel window. It used to be scoped to the whole span between today and the date you travelled to, and because that span only ever grows, a badge earned at one retirement was earned again at every later date and never expired. Away from a marker no card is marked, however far forward you travel; at a marker the icons appear whether **Persist retired cards** is on or off, and at markers in the past too, where a retirement is just as real a change.

## [2.79.0] - 2026-08-23

### Added

- Layered Dependency View: the card the diagram is centred on now carries a double border in its own card type's colour, and every card you pull in with the **Expand mode** tool carries a thinner one. Your bearings — what the diagram is built around, and what you dug into — stay visible as the diagram grows. The centre marking also appears on a card's Dependencies section.

### Fixed

- Time Travel slider: a merged marker now means its whole range. Where several transition dates are drawn as one wider marker, standing on it — by click, by arrow, or by a drag that snaps onto it — shows the landscape as of the **end** of that range, and the date beside the slider names the range rather than a single day. Previously it landed on the range's first date, so a card going live later in the same marker was drawn as not-yet-live right beside one that had already arrived, even though the pills below named both.

### Changed

- Time travel now draws a plain future state: a card that is part of the landscape at the date you travelled to renders as an ordinary card, carrying only a purple outline as a quiet cue that it is new. It no longer takes a *PLANNED* badge, a tint or a glow. Badges are reserved for cards shown **despite** not being there at that date — retired ones (*RETIRED*) and, with **Preview planned cards** on, not-yet-live ones (*UPCOMING*). What arrives and leaves is carried by the timeline's markers, its card pills and the arriving/retiring chips. Applies to the diagram, the tree and the table alike.

## [2.78.3] - 2026-08-23

### Fixed

- Time Travel slider: the **Previous change** / **Next change** arrows now treat a merged mark as a single stop. Where transition dates fall close together the timeline draws them as one wider mark, but the arrows stepped through the individual dates behind it — so on a busy stretch two or three presses moved the handle without the highlighted mark, the spotlight or the card pills below ever changing, and the button looked broken. One press now moves clear of everything the mark covers, landing on its earliest date and spotlighting every card it merged, exactly as clicking the mark does.

## [2.78.2] - 2026-08-23

### Fixed

- Time Travel slider: the year labels are now evenly spaced at every window width. The final year was labelled unconditionally, so on a timeline whose labels were thinned to every other year the last two sat one year apart instead of two and overlapped (2033 and 2034 in the reported case). Labels now fall on a single stride chosen from their real on-screen positions, so the spacing guarantee holds however the window is sized; a trailing year that would crowd its neighbour goes unlabelled, and every year still carries its own tick.
- Time Travel slider: the timeline no longer runs years past the last thing that happens on it. Phase-out dates, which no view and no marker reads, used to stretch the axis — a single phase-out date three years out bought three empty labelled years of dead track. The axis is now bounded by the dates that actually change the landscape: go-live and end of life.
- Time Travel slider: a saved report whose stored date falls outside the current timeline — after a lifecycle edit shortens it, say — keeps its handle on the track instead of rendering it past the end. The date shown above the slider is still the one that was saved.

### Changed

- Time travel: a card now enters the landscape on its **Active** date rather than on the earliest of its plan, phase-in and active dates. A card planned for 2027 and going live in 2029 used to appear in 2027 — two years before the go-live marker that announces it, on a date carrying no marker at all. A card with no Active date has not gone live at all, so it now shows only with **Preview planned cards** turned on, badged as upcoming. Cards with no lifecycle dates, and those carrying only phase-out or end-of-life dates, are unaffected and stay visible as before.

## [2.78.1] - 2026-08-23

### Fixed

- Process Flow: the steps in the **Pre-link Elements** and **Elements** tables now read in process order — starting from the start event and following the diagram's sequence and message flows — instead of being grouped by BPMN element type, which listed every user task first and left the start event near the bottom. Steps that sit inside a loop stay together, a sub-process's contents are listed directly beneath it, and the two sides of a cross-pool conversation interleave where the message flows connect them. A diagram with no connections falls back to the order the elements appear in the file. Processes already published on an existing instance are re-ordered on upgrade — no need to re-save or re-approve them ([#978](https://github.com/vincentmakes/turbo-ea/issues/978)).

## [2.78.0] - 2026-08-23

### Added

- Portfolio and Capability Map reports: the timeline instruments introduced on the Dependencies report now work here too. The time-travel slider is marked with every date on which the displayed applications go live (blue) or retire (red), with nearby dates merged into one wider bar; standing on a mark names the changing applications as pills below the track, and clicking a mark — or stepping between marks with the arrow buttons — spotlights the applications that change there, the rest of the view dimming while they pulse. An application already gone at the travelled date is revealed just for the pulse, then hidden again. On the Capability Map with **Show Applications** off, the spotlight falls on the capability boxes the changing applications sit in instead — blue where they only arrive, red where they only retire, purple where both happen. While looking forward, chips beside the date summarise the transformation ("+4 arriving · −7 retiring"), and the summary is included in print and export headers.
- Portfolio, Flexible Portfolio and Capability Map reports: the **Filters** row now collapses. Click its header to fold the filter controls away and reclaim the vertical space they take from the chart; the setting is remembered with the rest of the report's configuration. A collapsed header keeps a count of the active filters beside its label, so a filtered report is never mistaken for an unfiltered one, and **Clear all** stays reachable without expanding first.

## [2.77.0] - 2026-08-23

### Added

- Layered Dependency View: a **Show relationship labels** option in the Card display menu, on by default. Turn it off for a cleaner canvas on a dense landscape — the lines and their arrowheads still carry what connects to what and in which direction.

### Fixed

- Layered Dependency View: cards were translucent in dark mode, so the canvas grid and every edge passing beneath one showed through it. The card-type tint now sits on an opaque background, as it already did in light mode.
- Dependencies report: stepping between transition marks with the arrows beside the time-travel slider now spotlights the cards that change there, the same as clicking the mark — the canvas dims while they pulse, and a retiring card hidden by **Persist retired cards** is revealed for the pulse. The arrows moved the date but animated nothing, so the two ways of reaching the same change behaved differently.
- Dependencies report: transition marks now read at a glance — one bar per mark, blue where cards only arrive, red where they only retire, purple where it does both, drawn wider when it merges several nearby dates and labelled with the span it covers ("1 Apr 2027 – 1 Jul 2027"). A crowded mark used to look exactly like a single-date one, so a change absorbed into it appeared unmarked.
- Dependencies report: a card that goes live and retires within the same mark is now named on both sides of the pill row — once under the **+**, once under the **−** — and each pill spotlights the change it names. It was listed once as a retirement, which contradicted the mark above it, since that counts both.
- Grid drag-fill: a flaky test that assumed one animation frame was enough for the fill handle to appear. No product change — the handle itself is unchanged.
- Demo dataset: lifecycle dates repaired — nothing retires that never went live, phases no longer run backwards, and dates are spread rather than piled onto a handful of days.

## [2.76.0] - 2026-08-21

### Added

- Dependencies report: a **Time Travel** slider, like the Portfolio and Capability Map reports. Drag a date and the graph shows the landscape as it stands then — cards that have not started yet are hidden. Looking forward, cards that arrive in the meantime are outlined and badged **PLANNED** and retired cards are badged **RETIRED**, so a planned transformation reads straight off the diagram instead of having to be inferred by dragging back and forth. The slider applies to the Layered Dependency View, the tree view and the table, each card's lifecycle dot reflects the selected date, and the date is saved with the report.
- Dependencies report: a **Persist retired cards** switch in the report toolbar, on by default, keeps retired cards on the diagram — faded and badged **RETIRED** — at any date after their retirement, so a transformation shows what it removes as well as what it leaves. Turn it off to show only the cards alive on the selected date.
- Demo dataset: a PLM Modernisation transformation story built for the time-travel demo — PTC Windchill (now with a real dependency surface: Engineering, a file-vault server, BOM data and a migration feed into its successor Siemens Teamcenter, linked via the previously unused successor relation) retires ~5 months after seeding, its vault server a month later, while the new PLM Analytics Workbench is planned next month and goes live in ~9. The story's dates are relative to seeding time, so the demo always has a transformation ahead of it. Centre the Dependencies report on Siemens Teamcenter to watch it play out.
- Dependencies report: a **Preview planned cards** switch — the mirror of Persist retired cards — shows cards that have not started yet, ghosted and badged **UPCOMING**, at any date before their start, so even a past or present view can preview what is coming. Off by default.
- Dependencies report: the impact of a retirement is now visible on its dependents — relations into retired cards render as dashed red (the dependencies the transformation severs), and when retired cards are hidden, surviving cards that lose one are badged **IMPACTED**, so the severed dependency is never silently lost. Arriving cards are also easier to spot: a purple glow, tinted background, and the **PLANNED** badge on the card's top edge.
- Dependencies report: while looking forward, chips beside the time-travel date summarise the transformation ("+4 arriving · −7 retiring"), arrow buttons on either side of the track step the slider from one change date to the next, and the summary is included in print and export headers.
- Dependencies report: the timeline is marked with every date on which cards on the displayed diagram go live (blue) or retire (red) — the two moments a transformation actually turns on. Marks aggregate where they crowd together, and render in the same colours whether the change is behind you or ahead. Standing on a mark names the cards it counts as pills below the marks — grouped behind a "+" for the ones going live and a "−" for the ones retiring, each in its card type's colour — so "3 cards retire" becomes three names you can read — click one to spotlight just that card. Clicking a mark jumps the slider to that change and spotlights the cards involved — the canvas dims for a moment while they pulse in the mark's colour — in the tree and table views as well as the Layered Dependency View, which previously was the only one that animated, and a retiring card hidden by **Persist retired cards** is revealed just for the pulse, then hidden again without the toggle changing. The timeline appears once a card is centred (or on the table view), where there is a diagram for it to act on.
- Demo dataset: an **Increase Sales by 25%** objective with the eight-year story of how it gets delivered — the home-grown CRM the company outgrew and retired, the Salesforce era, a B2B commerce portal going live within months of whenever you install, an AI revenue-intelligence agent arriving after it, and the partner extranet and HubSpot Marketing it displaces on the way. Three sales capabilities switch on in different years, and the supporting initiatives, interfaces, IT components, data objects, org and provider links come with them. Centre the Dependencies report on the objective and the canvas rebuilds itself as you move the slider; the dates are relative to install time, so the story never becomes historical.
- A card's **Dependencies** section is no longer a dead end: an open-in-new-tab icon in its toolbar opens the full Dependencies report in a new tab, centred on whatever the view is centred on — the card you navigated to, not necessarily the one you started from. Everything the report adds around the same picture is then to hand: time travel, the transition marks, the table view and saving the view as a report. The report now accepts a `?center=` link generally, so it can be linked to from anywhere.
- Demo dataset: the sales organisation now has an **eighteen-year go-to-market story** rather than a snapshot — spreadsheets on a file server, then a first CRM, then account planning, sales engagement and campaign management, then a customer data platform and omni-channel engagement, and finally marketing automation and AI agents on a shared model estate. Each era brings the capabilities it switches on, the applications and infrastructure that deliver them, the integrations between them and the programme that paid for it, so travelling the Dependencies timeline over a sales capability shows the function being built.
- Demo dataset: **capabilities now work as the hinge between objectives and applications** — the card type the Dependencies report is worth centring on, since nothing else reaches strategy and applications in a single hop. Each objective names the capabilities it actually drives instead of two apiece, every application supports at least one capability, and initiatives and value streams reach the capabilities they change. Two thirds of the dataset also carried no lifecycle at all, so the timeline did nothing from most centres; interfaces now live and die with the applications they connect, initiatives end on their end date, applications flagged for elimination actually retire, and IT components no longer all retire on one hard-coded day.
- Dependencies report: the centre picker lists each type's best-connected cards first, so the cards worth centring on are the ones you see. Name remains the tiebreak, and the search box still finds a card you can name.

### Changed

- Dependencies report: the graph now reflects lifecycle dates at all times, matching the Portfolio and Capability Map reports — cards whose lifecycle only starts in the future no longer appear at today's date.

### Fixed

- A card carrying only end-phase lifecycle dates (e.g. an IT component whose `endOfLife` was set by the End-of-Life mass-link, with no plan/active date) was treated as "born" at its own death — invisible for its entire life in the Portfolio, Capability Map and Dependencies reports. Start phases alone now determine when a card enters the landscape.
- Dependencies report: the tree view fetched a type-filtered graph while the Layered Dependency View fetched everything, so switching views with a type filter active dropped every cross-type neighbour — a card whose relations are all cross-type rendered alone. Both views now share one unfiltered graph; the type filter scopes the card picker instead.
- Dependencies report: the card picker's "All" filter chip showed the raw translation key instead of its label.
- Demo dataset: IT Components carried their end-of-life date under an unrecognised `eol` key instead of `endOfLife`, so no IT Component ever reached end of life — neither in the Lifecycle report nor in the Dependencies report's time travel.

## [2.75.0] - 2026-08-21

### Added

- PPM Budget & Costs: three cumulative spend charts above the budget and cost tables — cumulative CapEx/OpEx for a fiscal year against dotted per-category budget lines, the same year combined into a single total, and a project-to-date view across every month. The fiscal-year selector honours the configured fiscal year start month and offers any year with data plus All fiscal years; the year and expand/collapse choices persist between visits. Lines stop at the current month rather than running flat to year end, and undated cost items are excluded with a note reporting how many.

## [2.74.0] - 2026-08-21

### Added

- My Tasks: the list is now segmented into collapsible per-origin groups (project tasks, risks, ADRs, …) — each header shows the origin icon, count, and a red overdue hint so a collapsed group still signals urgency. A group/flat toggle next to the sort control returns to the flat list for cross-origin due-date triage; the choice and collapsed groups persist.

## [2.73.0] - 2026-08-21

### Added

- My Tasks: quick origin filters — every todo now carries where it came from (project task, risk, ADR, SoAW, process approval, extension, manual) and the list offers one-click filter chips with counts (shown when tasks come from more than one origin), a sort selector (due date, newest, origin), and a free-text search across description, card, assigner and assignee.
- My Tasks: each todo shows who assigned it ("From: …") on the Assigned-to-me tab, and rows carry a colour-coded origin icon and accent stripe for at-a-glance scanning. A task mirrored to an external tracker (Jira, GitLab, …) keeps its real origin and shows the external reference as a small link — completion always happens in Turbo EA.

### Changed

- My Tasks: rows were decluttered for readability — the due date moved to a fixed right-hand column (red when overdue, replacing the separate "Overdue" chip), metadata collapsed into one quiet text line, and the generic "Action required" chip on system todos was replaced by the specific origin indicator.

## [2.72.1] - 2026-08-21

### Fixed

- The app now recovers from a stale cached build on its own: on startup it compares its version with the backend and reloads once when a cache served an outdated page, and a page whose lazy-loaded chunks disappeared after a deploy reloads onto the new build instead of breaking — no more asking users to hard-refresh after an upgrade.

## [2.72.0] - 2026-08-20

### Added

- Extension trials: the Store tab shows a "Start 30-day trial" button on extensions whose catalogue listing offers one, and the Installed tab labels trial entitlements ("Trial until …" / "Trial ended — subscribe to reactivate"). A trial entitlement has no grace window — expiry is a hard stop; data is never deleted and everything comes back on subscribing. The Buy button stays visible during and after a trial, so converting to a subscription is one click in-product. Store cards show the live entitlement — trial countdown and renewal/expiry dates — even while the extension is installed.

### Changed

- In-app Buy and Start-trial open the store's server-created checkout: no more typing the instance ID into the Stripe form — the app passes it along automatically (falling back to the classic payment link when the store or instance ID is unavailable).

### Fixed

- In-app store purchases now confirm automatically: the post-checkout poll sent only part of the checkout reference, so the "Waiting for payment confirmation" state never resolved and the license had to be pasted from the email.

## [2.71.0] - 2026-08-20

### Added
- The extension Store tab now shows category pills (free/commercial plus topical tags like integration or value-creation) on each catalogue item and a click-to-filter bar above the grid — select several tags to narrow the list, «All» resets. Catalogues without tags render exactly as before.

## [2.70.0] - 2026-08-20

### Added
- Admin → Extensions → Installed now shows an "Update to X" chip next to an extension's version whenever the store catalogue carries a newer release — one click starts the same guided install as the Store tab. Air-gapped instances are unaffected (no catalogue, no chip).
- Installing an extension bundle **older** than the currently installed version now requires an explicit confirmation — the dry-run preview flags the downgrade and the apply endpoint refuses it without the confirm flag, on both the store install and manual upload paths.

### Fixed
- Updating a deliberately disabled extension no longer re-enables it: the new version installs with the extension kept disabled (content stays hidden, no field contributions applied) until an admin turns it back on. A disabled backend extension also keeps its restart requirement through the update.

## [2.69.0] - 2026-08-19

### Added
- Monthly automated dependency-bump pull request for the embedded UI engines (DrawIO, AG Grid, bpmn-js): DrawIO always follows the latest upstream release, npm packages get patch/minor updates within their installed major, and newly available majors are flagged in the PR body for a deliberate upgrade. Requires the `DEPENDENCY_BUMP_TOKEN` repository secret (fine-grained PAT).

### Changed
- Upgraded the bundled DrawIO editor from v26.0.9 to v31.1.8 (improved auto-layout for large diagrams, five majors of upstream fixes). The Dockerfile now fails the build loudly if a future DrawIO release reformats `index.html` in a way that defeats the hardening patches.
- Upgraded AG Grid from 32.3 to 35.3 and migrated all grids from the deprecated legacy CSS themes to the AG Grid Theming API — same Quartz design in light and dark mode.
- Upgraded bpmn-js from 18.12 to 18.25.

### Removed
- Unused `bpmn-js-properties-panel` / `@bpmn-io/properties-panel` frontend packages and two dead DrawIO config CSS files.

### Fixed
- DrawIO assets are now served with `no-cache` (ETag revalidation) instead of a 30-day browser cache: DrawIO ships no content-hashed filenames, so the old policy kept serving the previous editor version for up to a month after an upgrade.
- Grid popups (column filter menu) now explicitly stack above the sticky group headers on iPadOS/Safari, and the column freeze pins get larger touch targets on tablets.
- Freezing a column no longer moves the row-selection checkboxes behind it: AG Grid 33+ auto-unpins columns when the pinned region crowds a narrow viewport and sacrificed the selection column first (easily triggered on tablets with the filter sidebar open) — the grids now veto that so the checkboxes always stay leftmost.
- Duplicate sticky group headers can no longer appear during scroll direction changes: the sticky bars fully replace the real group header rows on screen (the rows still print), so a late compositor update shows one header, never two.
- The app's `index.html` is now served with `no-cache` (ETag revalidation): it previously carried no cache header at all, so Safari cached it heuristically and devices could keep loading the previous app version for days after an upgrade.

## [2.68.0] - 2026-08-19

### Added
- **All integrations are now configured in one place: Admin → Settings → Integrations.** The tab hosts the built-in ServiceNow sync as its first sub-tab, and an installed extension that connects Turbo EA to an external system can place its own configuration panel right next to it (UI extension SDK 1.16, `integrationPanels`) — same location, same look, instead of living on the separate Extensions page. Existing links and bookmarks to the ServiceNow tab keep working.

### Changed
- The ServiceNow settings tab is now the first sub-tab of the new Integrations tab; `/admin/settings?tab=servicenow` still resolves there.

## [2.67.1] - 2026-08-18

### Fixed
- **Leaving every card type unchecked under Admin → Settings → AI now really does enable AI description suggestions everywhere, as the page says it does.** The setting has always been a restriction rather than a selection — an empty list means "no per-type restriction", which is exactly how the server treats it — but the card detail page and the card side panel read it as a literal list of permitted types, so an empty one matched nothing and the **Suggest with AI** button vanished from every card. Administrators who followed the on-screen wording were left with a feature that looked configured and did nothing, fixable only by ticking each type by hand. Both surfaces now agree with the server and with the Create card dialog, which was already correct. Reported in [#962](https://github.com/vincentmakes/turbo-ea/issues/962).

### Changed
- The AI administration guide now spells out that unchecking every card type means "no per-type restriction" rather than "off".

## [2.67.0] - 2026-08-18

### Added
- **Extensions can now read your inventory — with your explicit, visible consent.** Backend extension SDK 1.5 adds a typed data bridge to cards, relations, and the metamodel. Like every core capability an extension touches, access is declared in the extension's signed manifest as a grant (`core.cards.read`) that is shown on the Admin → Extensions page, counts only while the extension is enabled and licensed, and revokes the moment either stops being true. Reads return safe copies, never live rows, and archived cards stay out of view unless asked for.
- **Extensions can now write to the inventory — guarded, audited, and reversible.** The same bridge accepts card create/update/archive and relation upserts under a separate `core.cards.write` grant, running through exactly the validation and side effects the app's own editor uses (field validation, hierarchy guards, calculated fields, data-quality scoring). Every write lands in the Admin → Audit log as an `ext:<key>` batch with per-event diffs and one-click rollback; batches are size-capped and rate-limited; updates merge attributes rather than replacing them, so a partial write can never wipe fields it does not carry; and there is no hard delete — archiving, with its restore window, is the only removal. Operators hold a kill switch: `EXTENSION_WRITES_ENABLED=false` pauses all extension writes instantly without touching reads or requiring a restart.
- **Extensions can react to inventory changes.** A new `core.events.card` grant delivers card and relation events to extension event handlers, with an extension's own writes filtered out by default so a sync loop cannot form.
- **Extension background jobs can run on a cron schedule.** Alongside the existing fixed interval, a job may declare a standard 5-field cron expression (evaluated in UTC) — nightly syncs no longer need a self-gating minute tick.
- **Applying a license that would drop active entitlements now asks for confirmation.** An instance holds one license at a time, so applying a new one replaces the previous one — and a manually issued license covering a single extension would silently lapse everything else the old license still covered. The Admin → Extensions page now shows exactly which entitlements the new license does not carry and asks before proceeding (no data is ever deleted either way). Store-issued licenses always contain every purchase for your instance, so this never triggers on a normal purchase or renewal.

### Changed
- Card create, update, and archive logic now lives in one shared service used by every write path (the editor, bulk operations, and the extension bridge), so validation and side effects can never drift between them. No behaviour change.

## [2.66.1] - 2026-08-18

### Fixed
- **An instance that is being blocked from the Extension Store no longer reports itself as air-gapped.** The Store tab has only ever had one thing to say when it could not read the vendor's catalogue — that you might be offline — so an instance whose request was *refused* by something in the middle looked exactly like one with no internet at all. That is the wrong direction to send somebody: the reported case was a cloud-hosted instance with entirely open egress, whose request was turned away by bot protection sitting in front of the store, and the hint had the administrator auditing firewalls and routing for a problem that was never on their side. The tab now distinguishes the two and, when the store answers and refuses, says so and names the status code it got back, so the search starts at the proxy, the firewall or the store rather than at your own network.
- **Turbo EA now identifies itself when it talks to the Extension Store.** Every outbound store request — reading the catalogue, downloading a bundle, claiming a purchase, opening the billing portal, renewing a license — went out with the default identity of the underlying HTTP library, which bot-protection products routinely reject on sight. All of them now carry a stable Turbo EA user agent, which is what lets a store operator or your own outbound proxy recognise and allow these requests instead of blocking them as anonymous automation. Nothing about your instance is disclosed by it, and the store's files remain signature-verified regardless of who serves them.
- **A refused license renewal is no longer silent.** Automatic renewal deliberately says nothing when it cannot reach the store, because air-gapped installs take that path every single day and would otherwise fill the log with noise. But a store that *answers* and refuses is a different situation entirely — a subscription that is paid for is quietly heading toward expiry — and that case was being swallowed at the same debug level, so extensions could soft-disable at the end of the grace period with nothing in the log to explain why. That case is now a warning that says what happened and what it will cost.

## [2.66.0] - 2026-08-17

### Added
- **You are now told when an extension is published or updated, instead of having to go and look.** Turbo EA already announced new releases of itself in the notification bell; the Extension Store had no equivalent, so the only hint that an installed extension had a newer version was a button label on a page somebody had to open first — a security fix could sit there unnoticed for weeks. The instance now reads the store's public catalogue once a day and notifies everyone who can act on it (anyone whose role grants `admin.manage_extensions`) about two things: an extension published to the store that you do not have, and a newer version of one you do. Each change is announced once rather than every day, and a busy release day arrives as one notification per kind — "3 extension updates are available" — not one per extension. Clicking it opens the Store tab inside Turbo EA. Nothing is ever downloaded or installed. The first successful reading of the catalogue deliberately announces no new extensions, so an instance meeting the store for the first time does not report everything in it; updates to extensions you already have are reported straight away. The two notification types can be muted separately in your own notification preferences, and the whole daily check can be switched off under Admin → Settings → Update notifications, which stops the outbound request entirely for air-gapped and egress-restricted installs.

### Fixed
- **The Store tab no longer misjudges versions that carry a suffix.** An extension whose published version read something like `1.2.0-rc1` was compared as though it were older than everything, so a genuine new release could silently fail to offer an **Update** button — and an installed pre-release could make the button appear when it should not. Both the button and the new notification now use one shared comparison that ignores any version string carrying no digits at all, so a rolling tag can neither announce itself as an upgrade nor mask a real one.

## [2.65.0] - 2026-08-16

### Added
- **The Process Map, Matrix, Lifecycle and Cost reports can be scoped to the cards you care about too.** The same picker as the Capability Map, in each report's toolbar. On the Matrix each axis gets its own, so you can ask for *these capabilities × these applications*, and the KPI cards above the grid follow the scope rather than continuing to report whole-axis numbers. On the Process Map, Display Depth counts from what you selected and click-to-zoom now works within the scope. On Lifecycle the chip waits until you have picked a card type, and a scoped parent brings its children into view even when the parent itself carries no lifecycle dates. On Cost the chip steps aside while you are drilled into a rectangle and is still there when you come back out. Every scope is saved with its report and appears in print and Excel/PowerPoint exports.
- **The Capability Map can now be scoped to the capabilities you care about.** Drawing a large landscape meant drawing every capability, with no way to look at one branch — the existing filters all narrow the applications inside the blocks, not the blocks themselves. The toolbar now carries a capability chip: open it, pick one or more capabilities, and the map shows only those and everything beneath them. Sub-capabilities come along automatically, so picking a top-level capability gives you its whole branch, and picking a capability that already sits inside another pick changes nothing. Display Depth counts from what you selected, so *Level 2* keeps meaning two tiers below what you are looking at wherever you scoped. The scope is saved with the report and appears in print and Excel/PowerPoint exports.

### Fixed
- **Card search boxes now filter as you type, best matches first.** In the Add-relations dialog and the diagram Insert-Cards dialog, typing left the list unchanged for a fraction of a second before anything happened — the filter was waiting on the same delay as the server request, even though the results were already loaded and could have been narrowed instantly. They now respond to the first character. The Insert-Cards dialog never narrowed its list at all until the server answered, and never ordered results by relevance; it now does both. Results are ranked the way the rest of the app ranks them: an exact match first, then names starting with what you typed, then names where it starts a word. In the capability scope picker, which shows a tree, a branch is ranked by the best match anywhere inside it, so the branch holding what you are looking for rises to the top even when the parent's own name doesn't match.

## [2.64.0] - 2026-08-16

### Added
- **Drag a cell's corner to fill its value down a column.** Setting the same owner, lifecycle, subtype or cost on twenty rows used to mean twenty separate edits, or leaving the table for the Mass Edit dialog. In grid edit mode every editable cell now carries a small square at its corner: drag it up or down and the rows you cover are outlined with a running count. Nothing is written until you confirm — the confirmation names the column, the value and how many rows — and the fill then applies row by row with a progress bar. If the server refuses a row (a name collision or a depth limit on a re-parent, a cleared required field), that row is listed with the reason and a link to it while the rest stay saved. It works with a finger as well as a mouse, and with the keyboard.

### Fixed
- **Changing a card's subtype directly in the table now saves.** In grid edit mode the Subtype cell accepted a new value and showed it, but the change was never sent to the server and vanished on the next reload.
- **A failed inline edit now tells you why.** Editing a name, description, tag or stakeholder directly in the table and having the server reject it left the cell showing the new value with no message and no revert; only re-parenting and attribute edits reported the reason. All of them now do, and the row reverts.

## [2.63.0] - 2026-08-16

### Added
- **A grouped table now tells you which group you are in while you scroll.** Grouping the Inventory, the Risk Register or the Decisions table by a field put a header above each group, but once you had scrolled a few screens into a long one that header was gone and every row looked alike — the only way to check which group you were reading was to scroll back up. The group's header now stays pinned just below the column headers for as long as you are inside it, and the next group's header slides it aside as it arrives. It is the whole header, not a label: its tick box still selects the group — so you can select a long group and bulk-edit it without scrolling back to the top — and clicking it collapses that group and returns you to its start.

### Changed
- **Every group now shows its name as a coloured pill.** Grouping by a field that carries its own colours — lifecycle, approval status, data quality — always did this, but grouping by subtype, owner, risk status or risk category fell back to plain text. Those now take a stable colour too, so neighbouring groups are told apart at a glance whichever field you group by. A group keeps its colour across reloads and as you filter the table.

## [2.62.0] - 2026-08-16

### Added
- **Columns can now be reordered from the Columns tab, on every table.** Moving a column used to mean dragging its header — undiscoverable, and impossible on a phone, where the drag fights the page scroll. Every table's **Columns** tab now opens with a **Column order** section listing the columns you can see, in the order the table draws them; drag one by its handle to move it. The list and the table are the same thing, so dragging a header updates the list and vice versa, and frozen columns are grouped first because that is where they always render — release a column's pin there to move it out of that group. The handle works with the keyboard (Space to pick a column up, arrow keys to move it, Space to drop it) and by touch, and announces each move to screen readers in your own language.

### Fixed
- **Column order is now remembered on the Risk Register, Compliance, Users, Resources and Audit log tables.** Dragging a column header on any of those five rearranged the table for as long as you stayed on the page and was silently lost on the next reload; the arrangement is now saved per table like column visibility, width and freezing already were.
- **Dragging a column into the frozen area now sticks.** On the tables that store their own column preferences, freezing a column by dragging it (rather than by clicking its pin) was reverted the next time the table rebuilt its columns.

## [2.61.2] - 2026-08-15

### Fixed
- **An old update notification now opens its own release notes, not the newest ones.** Every notice in the bell is a claim about a particular release, but clicking one always showed whatever had shipped most recently — so a "was updated to 2.55.0" notice from months ago read like it announced today's version. Each notification now resolves the versions it actually announced, read from the changelog bundled in the image, so it costs no outbound request and reads the same on an air-gapped install. A notice for a release this instance never installed says so plainly instead of borrowing another release's notes.

### Changed
- **Update notifications use the name configured for the instance.** A renamed deployment announced itself as "Turbo EA" in the notification bell even though the app title was set elsewhere; both the update-available and the post-upgrade notice now use the configured name, as emails already did.

## [2.61.1] - 2026-08-15

### Fixed
- **The lifecycle timeline no longer floats over the card preview panel's header.** Scrolling a card in the side panel dragged the timeline's dots, phase names and dates across the card's name and its quality, lifecycle and approval badges instead of sliding underneath them. The panel's content now scrolls under its header, as every other section already did.
- **Release notes no longer open under the previous release's heading.** Reopening the notes kept the last version's title on screen while the new ones were still loading, so the dialog briefly announced the wrong release.

## [2.61.0] - 2026-08-15

### Added
- **Right-clicking a cell that names a card now offers to preview it.** The Inventory's cell menu already filtered on the value under the cursor; it now also opens that card in the side panel, so looking at a related application no longer costs you your filters, sort and scroll position. It appears on every cell that names a card — the **Name** column for the row's own card, the **Parent** column, and the relation columns — and when a cell names several cards the menu lists them to pick from, exactly the way **Show matching** already works on a multi-valued cell. Each entry carries its card type's icon and colour, and a long-press opens the same menu on touch.

## [2.60.0] - 2026-08-15

### Added
- **Administrators are notified when a new Turbo EA release is available.** The instance checks once a day whether a newer version has been published and drops a notification into the bell for everyone whose role can act on it. Clicking it opens that version's release notes in a dialog without leaving Turbo EA — the notes are cached by the check, so reading them costs no outbound request. Nothing is downloaded or installed: upgrading stays the deliberate, backed-up procedure it always was. The check can be switched off under **Admin → Settings → General**, which also stops the outbound request for air-gapped installs, and individual administrators can mute the new **Update Available** row in their notification preferences.
- **Everyone is told when the instance is upgraded.** The first time Turbo EA starts on a newer version, every user gets a notification saying the app was updated, and opening it shows the changelog for every version the upgrade crossed — so a jump from 2.57.0 to 2.60.0 lists all four releases, not just the last. The notes come from the changelog shipped inside the image, so this works with no network at all. It is announced once per version (a restart or a rollback announces nothing), it is in-app only and never emailed, and administrators can switch it off entirely under **Admin → Settings → General**.

### Fixed
- **Notifications that point at an external page now open it instead of landing on a blank screen.** Every notification link was treated as an in-app route, so an absolute URL resolved to a page that does not exist. External links now open in a new tab.

## [2.59.1] - 2026-08-14

### Fixed
- **The Data Quality report's Completeness by Type chart no longer wastes half the width on an empty margin.** The chart reserved a fixed gap next to the type names *on top of* the space the names themselves already use, so the bars started far to the right. It was easy to miss on a wide screen but squeezed the bars into a narrow strip on a phone. Type names now get more room on desktop and less on mobile, and the bars get the rest.

## [2.59.0] - 2026-08-14

### Changed
- **Stakeholders now count once toward data quality, not once per role.** The Data quality tab shows a single **Stakeholder roles** slider worth one factor, and its Score composition bar drew it as one slice — but the score demanded that *every* role defined for the card type be filled, so a type carrying Responsible and Observer quietly cost two factors and an Interface with an owner named but nobody watching was capped at 90%. A card now earns the full stakeholders factor as soon as anyone is assigned to it. Mandatory relations and mandatory tags are unchanged — each mandatory item genuinely has to be satisfied. **Scores across the whole instance are recalculated once on the first startup after upgrading**, so average completion on the Dashboard and the Data Quality report will move.
- Each stakeholder role now carries a **Counts toward data quality** toggle, off by default for the built-in **Observer** — watching a card never stands in for owning it. Turning it on or off re-scores every card of that type immediately.

### Fixed
- **Data quality now updates when you add a stakeholder, a relation or a tag.** All three feed the completeness score, but only saving the card itself recalculated it, so assigning an owner or drawing a mandatory relation left the score showing the value from the last card edit until someone edited the card again. The score on the card page also refreshes in place after a relation change instead of waiting for a reload.
- **Calculated fields are no longer scored one save behind.** Creating a card, bulk-creating cards, mass-editing and saving a card all computed the data quality score *before* running the card's calculated fields, so a weighted calculated field was always scored on its previous value.

## [2.58.1] - 2026-08-14

### Fixed
- **Card subtypes now show their display name everywhere, not their internal key.** The detail panel of the Flexible Portfolio, Application Portfolio, Data Quality and Process Map reports listed a card's subtype as the raw metamodel key (`businessApplication` instead of "Business Application"), and so did the Portfolio table's Subtype column, the Initiative chips in EA Delivery, the BPM process navigator's application list, the TurboLens proposed-card lists and the card picker in Admin → Calculations. Subtypes an administrator created showed their key with no translation at all. Sorting the Portfolio table by Subtype now orders by the name on screen.

## [2.58.0] - 2026-08-14

### Added
- **Orphaned and Stale are now inventory filters.** The Data Quality report could count cards with no relations, or untouched for 90+ days, but there was no way to go and work through them — its two KPI tiles now carry a **View in inventory** button like every other panel. Both filters are evaluated server-side, so they work with no card type selected.
- **The Capability Map and Process Map detail panels now offer View in inventory too**, listing the applications linked to that capability or process. It appears on the lowest level of the tree, where the panel's list and the inventory filter cover exactly the same cards — a parent node rolls up its whole subtree, which a single relation filter cannot express.
- The inventory grid's cell menu can now **Show matching** on a data-quality cell, selecting that score's band in the sidebar.

### Changed
- **Data quality is coloured the same way everywhere.** The report, the sidebar chips and the group-by axis used the bands (Complete ≥80%, Partial 40–79%, Minimal <40%) while the inventory grid, the card-detail pill and public web portals still cut at 50% — so a card scoring 45% showed orange in one place and red in another. Those three surfaces now use the bands too, which means scores between 40% and 49% turn from red to orange.
- The Portfolio, Capability Map and Process Map detail drawers now share one component with the Data Quality panel, so they behave and look identical.

### Fixed
- Opening a group in the Portfolio report no longer reorders the underlying grouped data as a side effect of sorting the drawer's list.
- The Capability Map and Process Map drawers no longer show an empty-state message *and* a populated list at the same time, which happened on a node whose own apps were filtered out but whose descendants still had some.

## [2.57.0] - 2026-08-14

### Added
- **The Data Quality report is now clickable.** Clicking a segment of a *Completeness by Type* bar opens a side panel listing exactly the cards that segment counted, with a **View in inventory** button — the same drill-down the Flexible Portfolio report offers. The bars in *Average Completion by Type*, the count cells in the table view, and the **Orphaned** and **Stale** tiles all open the same panel; clicking a card in it opens that card's detail panel.
- **View in inventory from a quality band** lands the inventory grouped by data quality, with the band you clicked expanded and the others collapsed beside it, so the rest of the picture stays in view while you fix records.
- The inventory can now group by **Data Quality**, alongside Lifecycle and Approval Status.

### Changed
- **The inventory's Data Quality filter now matches the report's bands.** It was a *minimum threshold* — "Medium (50%+)" also matched everything scoring 80 and above, and "Partial" could not be expressed at all — while the report has always charted Complete (≥80%), Partial (40–79%) and Minimal (<40%). The filter now uses those three bands, and several can be selected at once. Saved views and stored preferences carrying the old threshold are migrated automatically.
- The quality filter is now addressable from the URL (`?dq=partial`), which is what makes the report's deep-links possible.

## [2.56.0] - 2026-08-14

### Fixed
- **Mass-editing a multi-select field now shows its options.** Picking a multi-select attribute in Inventory → Mass Edit rendered a plain text box, so anything typed was saved as a raw value the field could never resolve — the card still showed an unknown chip and its data quality never improved ([issue #940](https://github.com/vincentmakes/turbo-ea/issues/940)). The dialog now uses the same editor as the card detail page, so multi-selects get a checkbox list, booleans a switch, dates a date picker, and URLs and long text their proper inputs.
- **Editing a multi-select cell in Grid Edit mode offers the options too** — it previously fell back to a free-text cell and corrupted the value the same way.
- **A mass edit no longer clears a boolean set to "off" or a number set to 0** — both were treated as "no value" and wiped the field.
- **Multi-select values in the inventory grid now look like tags.** They rendered as full-size chips in a one-line row, so a card with several values wrapped and pushed the row's content out of view. They now use the same compact chips as the tags column, collapsing to a "+N" chip past the third value with the full list on hover. Export, filtering and the cell menu still see every value.
- **An emptied multi-select now counts as unanswered in the data-quality score.** An empty list scored as if the field were filled, which is what let a card look complete while the field was blank.
- Cost fields are no longer offered in Mass Edit to users without permission to view costs, matching the grid columns and the export.

### Changed
- **The API now rejects values that are not declared options** for single- and multi-select fields, so no client can store free text in them. Clearing a field is unaffected, calculated fields are exempt, and cards that already carry a legacy value stay editable — only values that actually change are checked. Bulk ingestion paths (platform migration, ServiceNow sync, workspace transfer) are unchanged.

## [2.55.0] - 2026-08-13

### Added
- **"View in inventory" now mirrors the report.** From a portfolio report grouped by one of the card type's own fields, the link opens the inventory grouped by the same field with the clicked group expanded and every other group collapsed (counts visible), and carries the report's search, attribute, relation, and tag filters along. Reports grouped by a related card type keep the previous behavior of filtering to that card ([discussion #933](https://github.com/vincentmakes/turbo-ea/discussions/933) follow-up).

### Fixed
- **Relation filters carried by "View in inventory" links now actually filter.** The link named relations by their related card type (e.g. Provider) while the inventory keys relation filters by relation type, so a carried Provider filter counted in the badge but matched nothing and showed an empty grid. The keys are now translated when the link lands, and a filter that cannot be resolved is dropped instead of silently emptying the result.
- **"View in inventory" deep-links now highlight the filtered value in the sidebar.** Arriving from a portfolio report group, the attribute filter showed only a badge count — the select dropdown looked unset even though the filter was active. The seeded value now renders as a highlighted chip with its option checked, and is matched by exact option key instead of a loose text match. Deep-links also no longer apply a previously saved inventory grouping on arrival, so the slice you clicked is exactly what you see ([discussion #933](https://github.com/vincentmakes/turbo-ea/discussions/933) follow-up).

## [2.54.0] - 2026-08-13

### Added
- **Filter any grid from a cell, ServiceNow-style.** Right-click a cell (long-press on touch devices) in the Inventory, Decisions, Risk Register, Compliance, Audit log, Resources, or Users grid to **Show matching**, **Filter out**, **Copy value**, or **Clear column filter**. Multi-valued cells (tags, relations, stakeholders, multi-select attributes) first list their individual values so you can filter on one of them or on the entire cell; the filters land in the grid's column filters, so on the Inventory and Decisions grids they persist and travel with saved views.
- **Cell filters and the filter panel stay in sync.** When the clicked column has a matching filter in the sidebar — card type, subtype, lifecycle, approval status and single-select attributes on the Inventory; category, status and owner on the Risk Register; severity, status and decision on Compliance; origin and status on the Audit log; role, status and sign-in method on Users — **Show matching** also selects that value in the panel, and **Clear** clears both. Editing the filter in the panel afterwards takes over cleanly, so a saved view can never carry a sidebar filter and a column filter that disagree. On the Resources grid, where filtering happens on the server, **Show matching** drives the sidebar filters directly so it narrows the whole result set rather than the current page.

### Fixed
- Date-column filters on the Risk Register, Compliance, Audit log, and Users grids now compare dates correctly (they previously could not parse the stored ISO date strings).

## [2.53.0] - 2026-08-13

### Added
- **Group the inventory by any single-select attribute, subtype, lifecycle phase, or approval status.** A new "Group by" picker on the Inventory page shows collapsible group headers with counts; cards without a value land in a "Not set" group at the top, and each header carries a checkbox that selects the whole group for mass edit — reclassifying a batch of cards is now expand, select all, bulk set. The grouping persists across reloads, is stored in saved views, and can be shared via a `?group_by=` URL ([discussion #933](https://github.com/vincentmakes/turbo-ea/discussions/933)).
- **The Risk Register and the Decisions grid can be grouped too.** The same "Group by" control now appears on the Risk Register (group by status, category, initial/residual level, or owner) and on the decisions grid in EA Delivery and GRC → Governance (group by status). The grouping engine is shared across all three grids.
- **Jump from a portfolio report group straight to the matching inventory rows.** The group drawer in the Portfolio and Flexible Portfolio reports has a "View in inventory" button that opens the inventory pre-filtered to that group — including the "not assigned" bucket — so you can spot a misclassification in the report and fix it in the inventory ([discussion #933](https://github.com/vincentmakes/turbo-ea/discussions/933)).

## [2.52.0] - 2026-08-12

### Added
- **Mandatory fields are now enforced when editing a card.** A card section can no longer be saved while a required field in it is empty — each empty mandatory field shows an inline message, and the API rejects clearing a required field that already has a value (structured `required_field_empty` error). Creating cards stays as fast as before: mandatory fields may be left empty at creation and filled in later ([#931](https://github.com/vincentmakes/turbo-ea/issues/931) follow-up).
- **Mandatory fields are clearly marked on the card detail page.** Required fields carry an asterisk in both read and edit mode, an empty mandatory field shows a warning chip instead of a blank value, and a banner above the card's sections lists exactly which mandatory fields still need to be entered.

### Changed
- **Data quality is held at 0 while mandatory fields are empty.** The regular weighted score only applies once every required field on the card is filled; toggling Required in the metamodel re-scores all cards of that type immediately, and a one-shot rescore on the first startup after upgrading backfills the stored score of every existing card. Boolean and read-only (calculated) fields are exempt.

### Fixed
- **Multi-select label no longer overlaps the placeholder.** On the card detail page, an empty multi-select field showed its label and the "Select one or more…" placeholder on top of each other (most visibly on mobile).
- **Corrected the field editor's data-quality hint.** The metamodel field editor said data-quality importance is set "in the Data Quality panel below" — it now correctly points to the Data Quality tab.

## [2.51.1] - 2026-08-12

### Fixed
- **Required multi-select fields can now be filled when creating a card.** A `multiple_select` field marked as Required rendered as a plain text box in the Create Card dialog, with no way to pick an option ([#931](https://github.com/vincentmakes/turbo-ea/issues/931)). It now renders the same checkbox dropdown with colored chips as the card detail page, and required fields in the dialog are marked with an asterisk.

## [2.51.0] - 2026-08-12

### Added
- **Diagrams check for inventory changes automatically when opened.** Opening a diagram now compares the canvas against the inventory in one batched round-trip and flags cards renamed, deleted, or archived since the diagram was saved — plus relations that were deleted while their edge is still drawn, and relations whose flow direction changed so the drawn arrowhead no longer matches. A blue badge on the toolbar Sync button counts the pending changes; the Sync drawer's "Inventory Changed" section offers a matching action per row (accept the rename, remove the stale card or edge, update the arrowhead) and an "Accept all" shortcut. Nothing is applied without confirmation. The manual "Check updates" button now uses the same batched check, so deleted cards are surfaced instead of silently skipped.

## [2.50.0] - 2026-08-11

### Added
- **The duplicate-name warning links to the existing card.** When creating a card whose name already exists at the same level, the Create Card dialog's warning is now shown in your language and includes a "View existing card" link that takes you straight to the existing card (middle-click / Ctrl-click opens it in a new tab), instead of only quoting the card's internal id ([#927](https://github.com/vincentmakes/turbo-ea/discussions/927)).

## [2.49.0] - 2026-08-11

### Added
- **Extension SDK 1.4 adds batch settings.** `ctx.get_settings(names)` and `ctx.set_settings(values)` read or write many namespaced extension settings in a single database transaction, where the per-key calls each pay a full read-modify-write round trip — on instances whose database sits behind meaningful network latency, an extension saving a dozen settings went from seconds to a single transaction. `set_settings` refuses `secret.`-prefixed names, so credentials still flow through the encrypted `set_secret` path. Additive: existing 1.x extensions load and run unchanged.

### Fixed
- **The Extensions page keeps its tab across a refresh.** Reloading Admin → Extensions while on the Installed tab landed back on Store; the active tab is now reflected in the URL (`?tab=installed`) and remembered per browser, so refreshes and shared links open the tab you were on.

## [2.48.0] - 2026-08-11

### Added
- **Extension subscriptions now show whether they auto-renew.** The license chip on Admin → Extensions says what actually happens on the date — "Renews on {date}" for an active subscription, "Expires {date} — will not renew" after a cancellation — instead of the ambiguous "Active until". The status rides inside the signed license file itself, so it is accurate on air-gapped instances too: paste the license from any subscription email and the chip is current.
- **Manage subscription from inside the product.** Store-bought licenses get a "Manage subscription" button next to the licensee name that opens the store's billing portal in a new tab — see the renewal date, cancel or restore auto-renew, update the payment method, and download invoices, with no account needed. The store credential authenticating the request never reaches the browser. Air-gapped instances use the manage link included in every license email instead.

### Changed
- A cancellation or reactivation made in the billing portal now reaches connected instances within a day: the daily license refresh also picks up renewal-status changes, not just extensions, and can never shorten or drop an entitlement while doing so.

## [2.47.0] - 2026-08-10

### Added
- **Connector extensions can now match assignees automatically.** Extension SDK 1.3 adds a read-only users bridge: an extension declaring the new `core.users.read` grant in its signed manifest can look up users — name, email and active flag only, the same least-privilege payload the app's own user pickers use — so a task-tracker connector maps assignees to accounts in the external tool without manual upkeep. No role, login or preference data is exposed, extensions can never change users, and access revokes immediately when the extension is disabled or its license lapses.
- **A sign-off todo can now carry a link to its mirror in an external tracker.** System todos (risk ownership, decision sign requests, project tasks) accept exactly one kind of extension write: the external reference shown as a chip on the Todos page. Completing, editing, reassigning or deleting them through the SDK stays impossible — a sign-off can be referenced in an external tool, never performed from it.

### Changed
- **The `teax` authoring CLI knows the new grant.** `core.users.read` validates in lint/pack, packing defaults `sdk_version` to 1.3, and lint warns when users-bridge grants are declared with an older SDK version.

## [2.46.1] - 2026-08-09

### Security
- **Removed the vulnerable `image-size` package from the dependency tree entirely.** Two denial-of-service advisories against it have no patched version upstream, but the code was never reachable in the first place: pptxgenjs (our PPTX report exporter) excludes `image-size` from browser builds by design, and Turbo EA's frontend ships browser-only. The package is now replaced by a local stub, so `npm audit` reports zero vulnerabilities, the Dependabot alert resolves on its own, and the CI audit allowlist introduced in 2.46.0 is empty again.

## [2.46.0] - 2026-08-09

### Added
- **Extensions can now sync todos with external task trackers** ([#921](https://github.com/vincentmakes/turbo-ea/discussions/921)). Extension SDK 1.2 gives vendor-signed extensions a sanctioned, typed bridge to the todo list — list, create, update, complete and delete — so connectors for Jira, MS Planner, GitHub Projects and the like can mirror todos both ways instead of your team maintaining two lists. Access is opt-in and visible: an extension must declare the `core.todos.read` / `core.todos.write` grants in its signed manifest, disabling the extension or letting its license lapse cuts access immediately, and it can never touch system todos (sign-off requests) or another extension's rows.
- **A todo mirrored from an external tracker shows where it lives.** Todos synced by an extension carry the tracker's reference (for example `PROJ-123`) as a chip on the Todos page and the card's Todos tab — click it to open the item in the external tool. These fields are read-only for the app and the API; only signed extensions can set them, so a todo can never be turned into a link to an arbitrary site.
- **Extensions can react to changes as they happen.** SDK 1.2 adds an event subscription hook (`get_event_handlers`), gated by the `core.events.todo` grant, so a sync connector pushes a completed todo to the tracker seconds later instead of on the next polling cycle. An extension never receives the events its own writes caused, so sync loops are impossible by construction.
- **Todo changes now appear in the audit log and card history.** Creating, editing, completing, promoting or deleting a todo is recorded like every other change — previously todos left no trace. Extension-driven writes are labelled with a new **Extension** origin in Admin → Audit log, filterable like MCP and Web.
- **Extensions can store credentials encrypted.** SDK 1.2 adds `get_secret` / `set_secret` on the extension context: values are encrypted with the instance's secret key and are automatically excluded from workspace-transfer exports, so a connector's API token can never leave the instance in a bundle.

### Changed
- **The `teax` authoring CLI validates manifest grants.** An unknown grant string in `extension.json` is now a lint/pack error (previously it was silently inert), and packing defaults `sdk_version` to 1.2.

### Security
- **Updated two frontend dependencies past freshly published advisories**: DOMPurify to 3.4.13 (XSS via detached subtrees in `IN_PLACE` mode) and the document exporter's nanoid to 5.1.16 (infinite loop on negative sizes).
- **The frontend dependency audit in CI now supports a documented allowlist** (audit-ci with `.github/audit-ci.jsonc`, mirroring the existing Trivy allowlist). First entries: two denial-of-service advisories in `image-size` — a library the PPTX report export uses on app-generated thumbnails only — which have no patched version upstream yet.

## [2.45.0] - 2026-08-07

### Changed
- **Every search box now ranks results the same way, and answers on the first letter.** The relevance ordering added for card pickers in 2.44.0 — exact match, then names starting with what you typed, then names where it starts a word, then the rest — now applies to the global search (⌘K), the Risk Register, Decisions, published web portals and the TurboLens objective and capability pickers. Searches that previously ignored anything shorter than two characters no longer do: the global search, the ADR card picker and both survey card pickers all respond to a single letter, and the survey pickers list cards as soon as they open instead of waiting for you to type. A sort you have chosen yourself always wins over relevance.

### Fixed
- **A search term containing `%` or `_` is matched literally everywhere.** These are wildcards in the underlying query, so searching for `100%` in the Risk Register, Decisions, a web portal or a saved-view data feed matched every row. The card inventory was fixed in 2.44.0; this covers the rest.

## [2.44.0] - 2026-08-07

### Added
- **Adding relations is now a dedicated dialog, and adds as many as you like in one go.** Linking one application to nineteen departments used to mean nineteen rounds of click **+**, search, select, because the picker closed after every single relation ([#918](https://github.com/vincentmakes/turbo-ea/discussions/918)). **+** now opens **Add relations**: the candidate list sits inside the dialog rather than in a dropdown, so it cannot jump above or below the field or be clipped by the section, and it opens full-screen on a phone. Clicking a card links it immediately and it appears as a chip at the top — the way tags are entered — so a batch stays visible and each one can be undone with its **×**. Relation details such as flow direction can be set once and apply to the whole batch — including the cards already added, so setting the value after picking them works as it looks like it should. Relations that have no section of their own are reached from the **Add Relation** button at the bottom.
- **Cards you have already linked no longer appear when adding a relation.** Picking one did nothing at all — the relation already existed — with no hint as to why ([#918](https://github.com/vincentmakes/turbo-ea/discussions/918)). They are now hidden, with a caption saying how many, in the card's Add relations dialog and in the inventory grid's relation editor alike.
- **Card search puts the best matches first.** Typing `w` used to return everything containing a `w` in name order, burying the names that actually start with it. Results are now ranked — exact name, then names starting with what you typed, then names where it starts a word, then the rest — alphabetically within each tier. This applies everywhere cards are searched: every picker, the inventory search box and the diagram card sidebar. No search syntax to learn.

### Changed
- **Relations are listed alphabetically.** A card's Relations section, the inventory grid's relation columns and its relation editor all showed related cards in an arbitrary order that could change between visits. They are now sorted by name.

### Fixed
- **A relation attribute select now announces its own label.** The label and the control were never associated, so screen readers read the field unnamed.
- **Searching for a term containing `%` or `_` now matches literally.** These act as wildcards in the underlying query, so searching for `100%` also matched anything at all.
- **Paging through cards with identical names no longer skips or repeats one.** Results had no stable tiebreaker, so two cards sharing a name could both land on the same page or fall between two.
- **The inventory relation editor no longer resolves the wrong end of a self-referencing relation.** For a relation type whose two ends are the same card type, incoming relations were read as if they were outgoing, so the wrong card name was shown and the wrong card was excluded from the picker.

## [2.43.0] - 2026-08-06

### Added
- **An accidentally approved process flow can now be withdrawn**, instead of deleting the whole business process to get rid of it ([#916](https://github.com/vincentmakes/turbo-ea/discussions/916)). Withdrawing asks for a written reason and only ever moves forwards: the revision becomes **Withdrawn**, it is never deleted and never sent back to draft, the original approval stays on record, and who withdrew it — when, and why — is kept in the version history and shown on the card's **History** tab. Withdrawing also **opens a copy as a new draft** at the next revision number, so you can correct the diagram straight away and put it back through submit → approve; the process has no *approved* flow until that draft is approved, and the extracted process steps and their card links are untouched. Keeping the withdrawn revision and editing a copy is deliberate — the exact diagram an approver signed off stays retrievable. Nobody can withdraw anything out of the box: it needs the new *Withdraw (unpublish) a published BPMN flow version* permission, which no role holds by default — grant it in Admin → Roles, or on the **Process Owner** stakeholder role in Admin → Metamodel.
- **Any archived or withdrawn process flow version can be turned back into a draft.** *Create new draft from this* now appears on every row of the **Archived** tab, not just on the published version, so an older revision can be picked up and re-worked without rebuilding it by hand. The Archived tab also shows a withdrawn revision's original approver alongside the withdrawal, and a draft that came out of a withdrawal is marked as such in the **Drafts** tab.
- **Process flow approvals can require a second person.** A new switch in Admin → Settings → General, inside the BPM module block, stops the person who submitted a revision from also approving it — segregation of duties, as quality systems such as GxP and ISO 9001 expect. Off by default, so nothing changes for a small team where one person drafts and signs off. It only governs *who may approve*: submissions, approvals, rejections and withdrawals are recorded on the card's **History** tab either way.
- **The process-flow approval trail now appears on the card's History tab.** Submissions, approvals, rejections and withdrawals were recorded all along but rendered as raw internal event names, so a process's approval history was effectively unreadable without database access.

### Changed
- **Approving a process flow now requires approval rights, not just edit rights.** Approve and reject are gated on *Approve or reject submitted BPMN flow versions*, or the **Process Owner** stakeholder role on the process — which is what the error message and the shipped roles have always said. Until now the check accepted the general BPM edit permission, so **any member could approve any process flow, including a revision they had submitted themselves seconds earlier** — the most likely way a flow gets approved by accident in the first place. After upgrading, members and the *Responsible* stakeholder role can no longer approve. If people in your instance approve flows today with only BPM edit rights, grant them *Approve or reject submitted BPMN flow versions* in Admin → Roles, or assign them as **Process Owner** on the processes they sign off.

## [2.42.0] - 2026-08-05

### Added
- **Relation verbs can now be translated.** *Manage Translations* at the top of Admin → Metamodel → **Relation Types** translates every relation's forward and reverse verb into each enabled language in one pass, with a per-language counter showing what is still missing. Relation verbs were the only metamodel labels with no translation editor, so a relation you renamed — or created yourself — could never be given wording in any other language. English is not listed there because it is the wording on the relation itself; a verb left untranslated falls back to it.

### Fixed
- **Translations and renames on built-in card types no longer revert when the backend restarts.** Every restart re-applied the shipped defaults over whatever was in the database, so a translation entered in the Translations dialog for a built-in type — and a rename, since translations decide what is displayed — silently went back to the original wording the next time the container came up. Your wording is now kept, and a shipped translation is only ever added for a language a type does not already have.
- **Relation verbs finally arrive in languages added after your install.** Danish and Arabic verbs never reached instances that had been upgraded rather than installed fresh, because existing relations were skipped entirely when defaults were applied. They are filled in on upgrade, without touching any wording you have changed.
- **Clearing every translation on a card type now saves instead of doing nothing.** The dialog sent a value the database rejects and then hid the error, so the Save button appeared to do nothing at all. Failures are now shown.
- **Renaming a relation type now shows up on the cards.** Changing a relation's name or reverse name in **Admin → Metamodel → Relations** updated the metamodel graph and the layered dependency views but nothing else — a card's **Relations** section, the inventory relation columns, the matrix and portfolio reports, portals and diagram edges all kept showing the old wording ([#912](https://github.com/vincentmakes/turbo-ea/issues/912)). The rename now reaches every one of them. Relations you renamed before this release are repaired on upgrade, so there is nothing to re-save. The two fields now show which language you are editing — rename in French and only the French wording changes, leaving the English fallback intact.
- **Editing a relation type you created yourself no longer risks failing to save.** Saving a relation type with no translations could send an empty value the database rejects.

## [2.41.0] - 2026-08-05

### Added
- **A stakeholder role can now be deleted.** Admin → Metamodel → *Stakeholder roles* gains a delete action for a role that nobody holds — the case where you created one, mistyped its key, and were previously stuck with it forever ([#907](https://github.com/vincentmakes/turbo-ea/discussions/907)). Deletion is refused for a role that is actually in use: the confirmation dialog reports how many people hold it on how many cards and offers to archive it instead, so nobody silently loses the card-level permissions the role grants.
- **A stakeholder role's key can now be changed.** As long as nobody holds the role, the key can be corrected in place instead of deleting and re-creating the role — including for a built-in role, a role a survey targets (the survey follows the rename), and a card type's only role.
- **Creating a stakeholder role fills the key in for you.** Typing the label *Business Architect* now proposes the key `businessArchitect`; you can still overwrite it, and it stops following the label as soon as you do.

### Changed
- **Stakeholder role keys are now camelCase**, matching card types, fields, options, relation types and subtypes. The four built-in roles are renamed on upgrade — `process_owner` → `processOwner`, `technical_application_owner` → `technicalApplicationOwner`, `business_application_owner` → `businessApplicationOwner`, `it_project_manager` → `itProjectManager` — along with every stakeholder assignment, survey target and card-type entry that referenced them. Roles you created or renamed yourself are left alone: an existing key keeps working everywhere and is never re-checked — only a new or changed key has to satisfy the convention. Spreadsheets exported before the rename still import too: a legacy `stakeholder:technical_application_owner` column is matched to its camelCase role.

### Fixed
- **The stakeholder role key field no longer rejects what it told you to type.** The key box stripped underscores as you typed while the server demanded them and refused camelCase, so a valid-looking key failed to save with a raw regular expression as the explanation ([#907](https://github.com/vincentmakes/turbo-ea/discussions/907)). Both sides now use one grammar, and the length rule is enforced in the form rather than surfacing as a server error.
- **The impact reported when archiving a stakeholder role is now correct.** The count included every card type that happens to define a role with the same key, so archiving *Responsible* on Application reported every *Responsible* assignment in the instance. It now counts only cards of the type you are editing.
- **The "Show archived" toggle on the stakeholder roles panel now shows archived roles.** They were filtered out before they reached the browser, so the toggle never revealed anything.

## [2.40.0] - 2026-08-05

### Added
- **BPMN elements can be coloured.** Select one or more shapes in the process flow editor and pick a colour from the paint bucket button on the context pad — the same six-swatch palette as bpmn.io ([#910](https://github.com/vincentmakes/turbo-ea/discussions/910)). Colours are written into the BPMN file itself, so they survive a reload, follow the diagram into the read-only viewer, and appear in exports, thumbnails and printouts. Colouring works in both Simple and Full modelling modes.

### Fixed
- **The read-only process flow viewer no longer paints over a colour you chose.** Automated tasks are tinted green to mark them as automated, which overrode any colour set by hand on the same shape. A deliberate colour now wins; automated tasks left uncoloured are tinted as before.

## [2.39.1] - 2026-08-05

### Fixed
- **A relation looks the same on a diagram however it got there.** The same relationship rendered two different ways depending on how it reached the canvas: drawn by hand it was a grey line carrying its verb, while pulled in with the **+** / Expand menu it took the colour of the card at the other end and carried no label at all ([#905](https://github.com/vincentmakes/turbo-ea/discussions/905)). Every relation edge is now drawn the same way — one neutral dark-grey line, dashed until it has been pushed to the inventory — and every path that draws one shares a single renderer, so they cannot drift apart again.
- **Relation edges show their direction.** An arrowhead now marks the relation's target, so which way a relationship runs is readable at a glance without reading the verb. Pulling in a relation that points *at* the card you expanded puts the arrowhead on the other end, and edges retrieved from the inventory finally carry a verb at all.
- **A diagram now shows which application provides an interface and which consumes it.** Every Application–Interface link read *provides / consumes*, so on a diagram there was no way to tell the provider from the consumers without opening each link in turn ([#905](https://github.com/vincentmakes/turbo-ea/discussions/905)). Where a link's flow direction is set, the arrowhead now follows it — pointing at the interface for a provider, back at the application for a consumer, and at both ends when it is bidirectional — matching what the Layered Dependency View already drew. Links whose flow direction was never set are unchanged.
- **A link reads the same whichever card you expanded from.** Expanding an Organization showed its applications as *uses*, but expanding one of those applications showed the organisations coming back as *is used by* — one relationship, two different labels, decided by where you happened to start. Because the arrowhead always marks the relationship's target, the label now always completes the sentence in the arrow's direction, so both readings agree and match the Layered Dependency View and the delete-confirmation dialog.
- **A relation drawn in its reverse direction is no longer saved backwards.** Picking a relation type in the reverse direction — for example drawing from an IT Component to an Application and choosing the Application-to-IT-Component type — created the relationship the wrong way round in the inventory. It is now created with the source and target the right way round, and the arrowhead points at the relationship's target rather than following the stroke of your mouse.

## [2.39.0] - 2026-08-04

### Added
- **Diagrams can be published as a read-only link and embedded in a wiki page.** A new **Share / embed…** action on a diagram publishes a link that opens without signing in, so an architecture diagram can live inside a Confluence page instead of being pasted there as a screenshot that goes stale. Choose between *anyone with the link* and *only people who sign in* (authenticated against your identity provider, optionally limited to named email domains, and creating no Turbo EA account). The published page is pannable and zoomable but shows the picture only — there is no click-through to card details, and the card identifiers behind the shapes are stripped before the diagram leaves the server. Unpublishing takes effect immediately, and re-publishing restores the same link so URLs already pasted into a wiki keep working.
- **Relation labels can be hidden on a diagram.** Every relation edge carries its verb — *provides*, *consumes*, *supports* — which on a dense landscape becomes more noise than information. **Hide relation labels** in the diagram editor's overflow menu turns them off; the relations themselves are untouched, so it is free to undo. The setting is saved with the diagram, so the read-only viewer, a published diagram and PNG/SVG exports all match what you arranged, and edges drawn afterwards follow it. Annotation edges you labelled yourself are left alone.
- **Publishing is its own permission.** *Publish diagrams* is granted separately from *Create, edit, and delete diagrams* — being allowed to draw a diagram no longer implies being allowed to expose one outside the instance. No role receives it by default except Admin.
- **Embedding is off until an administrator allows it.** For security, no other website may place Turbo EA in a frame unless `TURBO_EA_EMBED_ALLOWED_ORIGINS` names it. Published links still work when opened directly. The relaxation applies only to the published-diagram pages; the rest of the application, including the diagram editor, remains un-framable.

### Fixed
- **Demo content no longer comes back after you delete it.** With `SEED_DEMO=true` still set in `.env`, an instance that had imported its own landscape and removed the NexaTech demo cards re-created the three example diagrams — plus the demo saved reports, surveys and bookmarks — on **every restart**, accumulating another copy each time ([#905](https://github.com/vincentmakes/turbo-ea/discussions/905)). Each seeder now records that it has run and never runs again, so `SEED_DEMO` means "populate this instance on first startup" rather than "restore the demo data on every boot". Copies already accumulated are not removed automatically — delete them once and they will stay deleted. A full reset (`RESET_DB=true`) still re-seeds as before.
- **Drawing a link on a diagram between two cards that were already related no longer creates a duplicate relation.** The diagram looked correct while the inventory quietly gained a second, identical relationship. The link now reuses the existing relation — matching how the Excel importer has always behaved — and any attributes set in the relation dialog are applied to it. Duplicates already in the database are merged on upgrade, keeping the oldest relation and folding in any attributes or description the duplicates carried.
- **Card colours set by hand on a diagram survive Save.** Changing a card's fill and clicking **Save** reverted it to the card-type colour, while **Save & Exit** kept it — because saving silently re-applied the active view over the whole canvas. Manual formatting is now left alone, and switching a view off restores exactly the colours each card had before the view was applied.
- **Collapsing an expanded group no longer discards your layout without warning.** The `−` button removed every expanded card, along with any positioning and formatting applied to them, with no confirmation. Turbo EA now asks first when the cards have been moved or restyled, and expanding again puts them back where you left them instead of re-running the default layout.

## [2.38.1] - 2026-08-03

### Fixed
- **Long-running background work no longer holds a database connection for its whole duration.** AI analyses (vendor categorisation and resolution, duplicate detection, modernization assessment) kept one connection open — inside an uncommitted transaction — for every AI round-trip from the start of the run to the end, and workspace imports and platform migrations kept one open while they read and parsed the entire uploaded file. On a large landscape that is minutes at a time. Because those transactions write, they also stopped the database from reclaiming space for as long as they ran. Each of these now releases its connection before the slow part and takes a fresh one for the writes, which the 2.38.0 fix to the live-update stream did for browser tabs.
- **Vendor analysis no longer discards everything it categorised if it fails part-way.** Results were written only at the very end, so a failure on the last batch lost the whole run. Each batch is now saved as it completes; re-running is unchanged and still updates every vendor.
- **Admin → Settings opens quickly again.** Your logo and favicon are stored alongside every other setting, and each setting the page read fetched both images from the database along with it — so opening the General tab, which made fifteen separate requests, downloaded them fifteen times over before showing anything. On an instance with a large logo that was ten seconds or more of spinner. The images are now read only where they are actually displayed, and the tab asks for its settings in a single request instead of fifteen. The AI tab and every other page that reads a setting get the same benefit.

## [2.38.0] - 2026-08-03

### Fixed
- **Every open Turbo EA browser tab was holding a PostgreSQL connection open for as long as it stayed open.** The live-update stream behind the notification bell resolved the signed-in user and their permissions on a database session that the server only releases when the response finishes — and that response finishes when the tab closes. The connection sat idle in an open transaction for the tab's whole lifetime, so a few dozen tabs across a team consumed the backend's entire connection allowance and unrelated requests then stalled for 30 seconds before failing. Instances pointed at a managed PostgreSQL whose plan caps connections saw it sooner, as `too many connections for database «turboea»` ([#901](https://github.com/vincentmakes/turbo-ea/discussions/901)). The stream now releases the connection before it starts streaming, so an open tab costs none. Present since 1.65.4.

### Added
- **The database connection pool can now be sized from the environment.** `DB_POOL_SIZE` (20), `DB_MAX_OVERFLOW` (10) and `DB_POOL_TIMEOUT` (30) were fixed in code, so an instance running against a managed PostgreSQL that allows fewer connections than the backend asks for had no way to fit under its limit. Defaults are unchanged — the bundled database allows well over what the backend requests.

### Changed
- **The connection budget is now documented.** *Use an existing PostgreSQL* and *Managed PostgreSQL* explain how many connections the backend needs, how to check the limit your provider applies, and how to shrink the pool to fit it.

## [2.37.3] - 2026-08-01

### Security
- **Published images can no longer pick up a breaking dependency release on a rebuild.** The backend and MCP server installed their Python dependencies with no upper version bound, so a weekly image rebuild could pull in a new major release of a core library — with no code change and no test run against it — and ship it. Four such libraries are now bounded to the major version the product is tested against. No dependency versions change today; this only prevents an untested future one from arriving unannounced.

## [2.37.2] - 2026-08-01

### Fixed
- **The MCP server no longer fails to start after a fresh build.** Its dependency on the MCP SDK had no upper bound, so new builds picked up the SDK's 2.0 release, which removed the module the server is built on — leaving the container unable to start. The dependency is now capped below 2.0.

## [2.37.1] - 2026-07-30

### Changed
- General maintenance and internal clean-up. No user-facing changes.

## [2.37.0] - 2026-07-30

### Security
- **The published `backend` and `mcp-server` images no longer ship pip.** Neither container ever ran pip — the backend receives its packages at build time and the extension loader imports from disk — but pip carries an inventory of its own bundled dependencies that vulnerability scanners read, so security advisories against those bundled copies were being reported against Turbo EA images that could not execute the affected code. Removing pip retires that entire class of false report. Nothing in the product changes; `python -m ensurepip` restores pip inside a container if it is ever needed for debugging.

## [2.36.0] - 2026-07-29

### Added
- **Any column can now be frozen in place while you scroll sideways.** Hover a column header and click the pin: the column moves to the leading edge and stays there, so a wide table no longer leaves you guessing which row you are reading ([#890](https://github.com/vincentmakes/turbo-ea/discussions/890)). Click the pin again to release it, or use the pin that now sits beside every column in the **Columns** tab of the filter panel. The row-selection checkboxes stay at the far left of the table, ahead of whatever you freeze. Frozen columns are remembered per table in your browser, and on the Inventory grid they also travel with a saved view, like column order and width already do. The control is on every data table in Turbo EA: Inventory, Risk Register, Decisions, Compliance findings, Users, Resources and the Audit log.

### Changed
- **The Card column on Compliance findings and the Name column on Users can now be unfrozen.** Both were permanently pinned; they stay frozen by default and are now releasable like any other column.

## [2.35.0] - 2026-07-29

### Added
- **A manual calculation run now says which cards failed, and why.** Running a calculation from the list used to report only «Processed 22 cards: 1 succeeded, 21 failed», leaving the failures to be found by testing the formula against every card by hand. The result banner now offers **View details**: a breakdown per calculation of how many cards computed and how many failed, and under each one the distinct errors with the number of cards they were raised on and links to those cards. Identical errors are grouped, since one wrong formula is one fix rather than twenty-one; up to ten cards are listed per error with the remainder shown as a count. **Copy report** puts the whole breakdown on the clipboard.

### Fixed
- **The status of a calculation was decided by whichever card happened to be processed last.** A bulk run that failed on twenty-one cards and succeeded on the twenty-second cleared the error and left a green **OK** chip in the calculations list. The chip now reflects the run as a whole: the most common failure when any card failed, and OK only when every card computed.

## [2.34.0] - 2026-07-29

### Added
- **Calculations can read PPM budget and cost data.** A new `ppm` root exposes an Initiative's capex, opex and total figures for budget, planned and actual spend, both as overall totals and broken down per fiscal year (`ppm.byYear`, a list so the existing `FILTER` and `PLUCK` functions work on it). Cost lines are assigned to a fiscal year using the Fiscal Year Start setting, with a year named after the calendar year it ends in. Related Initiatives expose the same data, so a card can sum the capex of every initiative linked to it. Editing a PPM budget or cost line now re-runs the initiative's calculations, so derived fields no longer wait for the card to be saved by hand.
- **A calculation can treat blank numbers as zero.** An opt-in switch per calculation, off by default: empty numeric fields then evaluate as `0` in arithmetic and in `<`/`>` comparisons, while `==`, `!=` and `is None` keep their normal meaning. Intended for cost roll-ups where some inputs are simply not filled in yet.

### Fixed
- **A formula that referenced a field that does not exist used to fail on every card with a bare «Evaluation error».** Saving such a formula is now refused outright, with a message naming the key and suggesting the nearest real one — the most common cause being the field's *label* used where its *key* was needed.
- **Formula errors now say what went wrong.** Undefined names and functions are named, an empty field used in arithmetic is identified by key with a pointer to `COALESCE`, and reading `parent` on a root card suggests the `IF(parent, …)` guard. The Test dialog no longer replaces all of this with «Calculation failed».
- **Reading a related card's field without the `attributes.` prefix now warns.** `SUM(PLUCK(relations.relInitiativeToApp, "CAPEX"))` matches nothing and quietly returns 0 forever; no error is possible on that path, so the calculations list and the formula editor now flag it and suggest the correct key.
- **Formulas are re-evaluated once per card instead of once per calculation.** Relations, children, the parent and the hierarchy level were rebuilt for every calculation on a card, so a type with six calculations issued six copies of the same queries on every save and on every bulk recalculation.
- **The Calculations documentation described a formula language that does not exist.** It referenced card fields as bare `fieldKey` instead of `data.fieldKey`, an array variable `related_{type_key}` that the engine never provided (the real one is `relations.<relationTypeKey>`), `lifecycle_endOfLife` instead of `data.lifecycle.endOfLife`, and `PLUCK` examples missing the `attributes.` prefix needed to reach a related card's own fields — so a formula copied from the page either errored or silently returned `0`. The page now documents the real context variables, explains the shape of a related-card entry, covers `LN`, and adds sections on guarding empty values with `COALESCE`, on what Validate and Test each actually run against, on when calculations are re-evaluated, and on reading PPM budget and cost totals from an Initiative card.

### Security
- **Listing calculations required only a login, not a permission.** Any authenticated user could read every formula and its last error; both now require `admin.metamodel`, in line with the rest of the metamodel configuration. The `calculated-fields` endpoint that non-admin pages depend on stays open.

## [2.33.2] - 2026-07-29

### Fixed
- **«Export current view» wrote internal values instead of what the grid shows.** Parent carried a long record identifier — or nothing at all for a card with no parent — and card type, subtype, lifecycle, approval status, tags and any dropdown or multiple-choice field came out as the codes Turbo EA stores rather than the names on screen. Data quality exported a raw number instead of a percentage. Every column now exports its displayed text, in your language. «Export all fields» was never affected and is unchanged.
- **Grid Edit dropdowns listed internal codes.** Picking a subtype or a single-choice field offered values like `business_app`; they now read as the names shown everywhere else.
- **A card whose only lifecycle date is in the future counted as having no lifecycle.** It showed a «Plan» badge in the grid but the Lifecycle filter listed it as empty, and it sorted and exported as blank. The badge, the filter, the column and the export now agree.

## [2.33.1] - 2026-07-28

### Fixed
- **Relations attached to a card that has children were missing from the Matrix report.** A card with sub-cards was only a heading spanning them, with no row or column of its own, so anything linked to the card itself had nowhere to appear — the card showed on the axis, the intersection stayed blank, and the relation was still counted in the totals. In the demo dataset that hid 17 of the 25 Organization–Application relations. Such a card now gets its own line labelled «(itself)» under its heading, and a collapsed group counts its own relations along with its children's.
- **«Hide unrelated cards» could hide a card that was related.** A card whose own relations were its only ones — none on its sub-cards — was dropped by the very toggle meant to keep it.
- **The Matrix report stopped showing relations whose type is not the one the metamodel declares for those two card types.** Relations left behind by a renamed relation type, brought in by an import, or declared for another pair were silently dropped, and a pair the metamodel says nothing about showed an empty grid. What belongs in the grid is decided by the cards a relation connects, as it was before 2.33.0.

## [2.33.0] - 2026-07-28

### Added
- **The Matrix report can show what a relation means, not just that one exists.** Two new cell displays put the relation's own values in the grid: compact colour-coded letters in the dense view, or the value names in full in a widened one, both with a legend. What appears comes from the attributes your relation types declare, in your language — CRUD flags read C R U D, an ownership relation shows Owner and User, and a value you add in the metamodel appears with no further setup.
- **The Matrix report can be filtered by relation.** A filter bar narrows the grid to a relation type, a direction (whether the row card is the source or the target), or particular attribute values — including relations where a value was never set. Cards that no longer match empty out, so the existing hide-toggle leaves only the ones that do.
- **The Matrix report points at coverage gaps.** Two tiles count the cards on each axis with no relation at all, and a Show-only-gaps view reduces the grid to exactly those — the capabilities nobody supports, the data objects nobody maintains.
- **Matrix report usability.** Find-row and find-column search, a button to swap the two axes, relation details in the cell popover, and tooltips on the column headers.
- **The Matrix report exports to Excel.** Two sheets: the grid as it appears on screen, and one row per relation with its values spread across columns.

### Fixed
- **Boolean attributes on a relation could never be set.** The relation attribute editor only rendered dropdown values, so any flag a relation type declared — the built-in Create / Read / Update / Delete pairs among them — was invisible and unusable. Flags now render as checkboxes and appear as badges on the relation.
- **The Matrix report under-reported its relation count.** Several relations between the same two cards were counted as one, so a cell could never show more than a single link and the totals were low. The count on a same-type matrix also included each card's own diagonal.
- **Three Matrix report labels showed a raw translation key** instead of the translated text.

## [2.32.1] - 2026-07-27

### Fixed
- **Changing an inventory filter while a slower request was still running could leave the grid showing the wrong cards.** Clearing the type filter fetches the whole repository; picking a specific type straight afterwards came back first, and then the slow response landed and overwrote the grid — so the grid listed every card while the sidebar said «Application». Filter-driven requests are now cancelled when a newer one starts, and a superseded response is discarded instead of applied.
- **The Matrix report could draw one pair of card types under the labels of another.** It never cleared the previous data, so after switching an axis the old grid stayed on screen beneath the new row and column headings, with nothing to indicate the two disagreed. Switching axes now shows the loading indicator until the matching data arrives.
- **Typing in the inventory search box fired a full repository request per keystroke.** The search term now settles for a moment before it is sent, and the grid keeps its loading indicator from the very first keystroke, so it never looks finished while it is still showing results for what you typed before. Type, approval and archived toggles stay instant.
- **The same stale-result problem affected the Cost, Dependency, Capability Map and Lifecycle reports, the Todos list and the PPM portfolio.** Every view whose data reloads when you change a picker now discards results for a selection you have moved on from.
- **The portfolio reports could sit on a loading spinner forever.** Switching card type cleared the chart before the new data arrived, and a request that failed left nothing to bring it back. A failure now shows an error message instead.
- **Card pickers could get stuck showing results for a search you had already replaced.** Changing the type filter or search term while a request was in flight dropped the new request outright and never retried it. This affected relation, parent and vendor pickers throughout the app, and the search fields in the survey builder, calculation tester, survey response form and End-of-Life linking.

## [2.32.0] - 2026-07-27

### Added
- **An ADRs tab on every card.** Architecture Decision Records linked to a card now have their own tab, next to Resources, listing each decision's reference, title, status, all of its linked cards and when it was last modified. Click a row to open the decision. Previously ADRs were an accordion buried inside the Resources tab, sharing space with files, links and diagrams — the same visibility Risks already had for the risk register.
- **Link, create and unlink decisions from the card.** The tab offers **Link ADR** to attach an existing decision and **Create ADR** to start a new one pre-linked to the card, plus an unlink action on each row. The tab stays visible on a card with no decisions when you are allowed to manage ADR links, so the first decision is always one click away; users who can only read never see an empty tab.
- **The Link ADR picker lists decisions in reference order with their status.** Click anywhere on a row to link it, then confirm — the prompt names both the decision and the card, so a stray click never attaches anything. The search box gained a clear button, the list scrolls inside the dialog instead of stretching it, and a search that matches nothing now says so rather than claiming there is nothing left to link.
- **ADR links now appear in the card's History tab.** Linking or unlinking a decision is recorded against the affected card, and the ADRs tab carries the same "new activity" dot as Comments, Stakeholders and Risks.

### Changed
- **Architecture Decisions moved out of the Resources tab.** Resources now covers file attachments, document links, diagrams and ServiceNow links only.

### Fixed
- **Long decision titles ran underneath the button in the Link ADR picker, and short references like «ADR-009» wrapped onto two lines.** The row is now laid out so every element stays in flow and the reference can never wrap; the dialog is also wider so full titles fit.
- **The Link ADR picker briefly claimed there were no decisions to link** while it was still loading them.
- **The ADR editor showed raw translation keys** where it should have said "No cards linked to this decision" and "Already linked" — both strings were being looked up in the wrong namespace.
- **`GET /adr/by-card/{id}` returned a server error for a malformed card id** instead of a 400.

## [2.31.0] - 2026-07-27

### Added
- **Repository-wide resource management.** A new **Resources** tab under Admin → Settings lists every file attachment and document link in the workspace in one AG Grid, instead of making you open cards one at a time. Search by file name, card name or URL; filter by kind, card type, category or link type, file type, card, uploader, archived state and date; sort any column across the whole repository. Files download in a click and links open in a new tab.
- **Storage and usage statistics for resources.** The Resources tab reports how many files and links exist, how much database storage the attachments consume, and how many cards carry resources — with breakdowns by category, by card type, and a list of the ten largest files. The figures follow the active filters, so they always describe what you are looking at.
- **Bulk clean-up of resources.** Select any mix of files and links and delete them in one action, with a confirmation showing the count and the storage it frees. Each row is permission-checked individually: resources on cards you may not manage are skipped and listed back to you rather than failing the whole operation, and every deletion is recorded on the affected card's History tab.
- **`GET /resources`, `GET /resources/stats` and `POST /resources/bulk-delete`.** Paginated, filterable, sortable access to the same data. Reading requires `documents.view`; deleting requires `documents.manage` or the card-level `card.manage_documents` — exactly the permissions the per-card endpoints already use, so no new authority is introduced.

- **Demo data now includes file attachments.** `SEED_DEMO=true` seeds eight files across the NexaTech applications, IT components and initiatives, so the Resources tab and its storage statistics have something to show on a demo install. Demo document links also carry a real link type instead of a raw `link` value that rendered as its own key.

### Changed
- **The Settings tab table in the user manual now lists every tab.** Migration and Audit log were missing from it alongside the new Resources entry.
- **Grid filter sidebars are now specified in the design system.** `frontend/UI_GUIDELINES.md` § 3.11 documents the anatomy every AG Grid filter panel must follow — section glyphs and count chips, option rows that carry the entity's own icon and colour, coloured chips for mutually-exclusive states, and the column picker's per-column glyphs, Select all row and locked-column tooltips.

## [2.30.0] - 2026-07-27

### Added
- **A Parent column in the inventory grid, editable inline.** It shows the card directly above in the hierarchy, where the existing Path column shows the whole chain. In Grid Edit mode, double-click a Parent cell to move a single card, or clear it to move the card to the top level — no need to open Mass Edit or the card detail page. Available from the Columns tab; on by default for new column selections.
- **Mass Edit can now restructure the hierarchy.** A new **Parent** field re-parents every selected card in one action, or clears the parent to move them back to the top level. Because a card has exactly one parent, this also covers the other direction — to make fifty applications the children of one card, select the fifty and set their parent. The field appears once the grid is filtered to a single card type that supports hierarchy. Re-parenting no longer requires an Excel import or the API.
- **Mass Edit reports hierarchy problems per card instead of failing the whole batch.** A card whose name collides under the target parent, or a move that would create a loop or exceed the capability depth limit, is listed by name in the dialog while every other card still moves.

### Changed
- **The relation target picker in Mass Edit now browses the inventory instead of demanding a search term.** It opens with a list ready to scroll and pages in more cards as you go, rather than showing nothing until you typed and then capping the results at 20 — matching every other card picker in the app.

### Fixed
- **The Parent column's inline edit silently did nothing.** The cell value was resolved from a memo keyed on the row array while the setter mutated the row in place, so the grid read back the old parent and re-applied the value the card already had. The column now keeps the raw parent id as its cell value.
- **The action buttons in the inventory selection bar lost contrast on hover.** Mass Edit, Archive, Restore and Delete permanently used a translucent hover colour, so the blue bar showed through and the button's own coloured text became unreadable — Mass Edit turned blue-on-blue. The hover shade is now opaque and derived from the surface colour, in light and dark mode alike.
- **Bulk-updating a card's parent skipped every hierarchy safeguard.** `PATCH /cards/bulk` accepted a `parent_id` but applied it without checking depth limits or sibling-name uniqueness, and left `hierarchyLevel` / `capabilityLevel` stale on the moved cards and their descendants. It now runs the same validation and level cascade as a single-card edit. This also affected the `update_cards_bulk` MCP tool.
- **A card could be moved underneath its own descendant**, silently detaching the whole branch into an unreachable loop. Both the single-card and bulk paths now reject the move.
- **Bulk card edits emitted no events**, leaving them invisible in a card's History tab and in the mutation-batch audit ledger used to review and roll back MCP-driven writes.
- **Bulk edits did not reset an approved card to Broken**, so a card could keep its approval after its contents changed.
- **A bulk-edit dry run no longer discards the caller's transaction.** The preview computes its diff without writing, instead of applying the change and rolling back.

## [2.29.0] - 2026-07-26

### Added
- **Filter the Risk Register by the cards a risk affects.** A new **Affected cards** section in the filter sidebar answers the questions the Cards column filter could not: pick specific cards to see every risk affecting any of them ("all risks affecting Applications A, B and C"), or tick whole card types to see every risk touching an Application, an IT Component, and so on. Each list matches any of its own selections and the two combine with "and". Like every other filter, it narrows the KPI tiles, the 4×4 matrix, the grid and both sheets of the `.xlsx` export at once.
- **`GET /risks` and `GET /risks/metrics` accept repeatable `card_id` values and a new `card_type` filter** (also on `GET /risks/mitigation-tasks/export` and the `list_risks` MCP tool). The existing single-value `?card_id=` form is unchanged.

### Changed
- **A risk's affected cards are now grouped by card type**, sorted alphabetically within each group and colour-coded with the card type's colour, instead of a flat row of identical grey chips. The register grid's Cards column follows the same ordering and colours, and its `+N` tooltip lists the remaining cards under type headings.
- **The Affected cards picker on a risk browses the inventory instead of demanding a search term.** It opens with a list ready to scroll, pages in more cards as you go, and hides cards that are already linked — matching every other card picker in the app.

### Fixed
- **Affected-card chips on a risk showed the card type's internal key** (`BusinessCapability`) rather than its display name, and ignored any translation configured for the type.
- **A risk carrying an out-of-vocabulary source value no longer empties the whole Risk Register.** Risks created via the short-lived (pre-release) PPM promotion carried a `ppm` source that the API rejected after the feature's removal, failing the entire list response — the register looked empty although every risk was intact. A migration renormalises those rows to `manual`, and the API now degrades a single unexpected value gracefully instead of failing the list.

## [2.28.1] - 2026-07-26

### Added
- **The Tags section can now be configured in the Card Layout editor**, like every other built-in section — reorder it, collapse it by default, or hide it from card detail.

### Fixed
- **A card section's "collapsed by default" setting is now respected.** The Relations section stayed collapsed no matter what the metamodel said, and on a freshly loaded page every other section ignored the setting in the opposite direction — opening expanded even when configured to start collapsed. Description, Lifecycle, End of Life, Hierarchy, Lineage, Tags, Relations and custom sections all now open in the state the Card Layout editor specifies, on first paint and after a refresh.
- **Card sections in the inventory side panel and the PPM initiative Details tab now reset when you switch cards**, instead of carrying the previously viewed card's expanded/collapsed sections over.
- **The Card Layout editor's "collapsed by default" switch now shows the Relations section's real state.** Relations starts collapsed, but with nothing configured the switch read as "not collapsed" — so it took two clicks to change it, and the first click appeared to do nothing. The switch now matches what the card does, and one click flips it.
- **Custom sections configured before the current layout format are readable again** — a collapse or hide setting saved against the section's name (rather than its position) was shown in the Card Layout editor but ignored on the card itself.

## [2.28.0] - 2026-07-25

### Added
- **See the cards linked to a card's sub-items without maintaining the link twice.** Relation groups on a card with sub-items now show a "+N in sub-items" chip; clicking it opens a drawer listing every card linked further down the hierarchy — an application attached to a sub-capability now shows on the parent capability. Each row names the sub-item that holds the link, and a card reached through several sub-items appears once. The list is grouped into collapsible subtype sections — naming the subtype once per section instead of on every row — with the cards needing attention first (end of life, then phasing out) and each card's lifecycle phase shown as a coloured dot beside its name. The list is read-only (links are still edited on the sub-item that owns them) and counts cards you cannot already see in the group above it.

## [2.27.0] - 2026-07-24

### Changed
- **Relation columns in the inventory load in one request instead of one per relation type.** Selecting a card type used to fire a separate request for every relation type touching it (10+ for Application), each returning every relation of that type in the whole landscape — of which the grid kept only a fraction. It is now a single request scoped server-side to the selected type, and it no longer re-runs every time the card list reloads (searching, filtering or editing a cell used to trigger a full reload of every relation in the instance).
- **Relation cells now show a loading indicator while they load**, so a cell that is still loading is no longer indistinguishable from a card that genuinely has no relations.
- **`GET /relations` gained `card_type`, `types` and `card_ids` filters** so callers can fetch only the edges they need. The endpoint is also substantially faster in its own right: it no longer scans the card table to hide archived and hidden-type rows, and it no longer loads complete card records (custom attributes, lifecycle, description) just to return each endpoint's name.

### Fixed
- **«Export current view» no longer produces empty relation columns** when started before relation data has finished loading. The export now waits for the in-flight request, so the spreadsheet can never silently contain blank relation cells that look like real "no relations" data.

## [2.26.0] - 2026-07-24

### Added
- **Stakeholder columns in the inventory** — the grid now offers one dynamic column per stakeholder role of the selected card type («Stakeholders: Responsible», «Stakeholders: Observer», …), showing the assigned users as chips. The columns are toggled from a new *Stakeholders* section in the sidebar column picker, participate in saved views / persisted layouts like every other column, and are editable in grid edit mode via a user picker (RBAC-enforced: `stakeholders.manage` plus the per-card `card.manage_stakeholders` grant).
- **Stakeholders round-trip through Excel import/export** — full-workbook exports carry one `stakeholder:<role_key>` column per role with semicolon-separated **email addresses** (the same convention as LeanIX's `subscriptions:` columns; emails are the only accepted user reference since display names can collide). The importer previews per-role changes and applies them declaratively (the cell content becomes the role's complete assignment set; absent columns leave assignments untouched). The current-view export and the CSV export include stakeholders too.
- **`POST /stakeholders/bulk`** — batched add/remove of stakeholder role assignments with per-operation results and dry-run support, mirroring `/relations/bulk`. Used by the spreadsheet importer and the grid editor; permission checks (`stakeholders.manage` / `card.manage_stakeholders`) are enforced per referenced card.

## [2.25.1] - 2026-07-24

### Security
- Raised the frontend build-tooling floors for js-yaml (≥ 5.2.2) and postcss (≥ 8.5.18) to clear two high-severity development-scoped advisories (js-yaml flow-collection DoS; PostCSS source-map path traversal). Build tooling only — the shipped application bundle contains neither package.

## [2.25.0] - 2026-07-24

### Changed
- Upgraded the frontend to React 19 and React Router 8. This is a dependency migration with no functional changes — every page, editor, and report behaves exactly as before.

### Security
- Fixed GHSA-qwww-vcr4-c8h2 (high severity) in react-router by moving to the patched 8.x line. `npm audit --omit=dev` now reports zero vulnerabilities.

## [2.24.1] - 2026-07-24

### Fixed
- **Date fields can now be typed with the keyboard again** (#865). On the GRC Risk detail page the "Target resolution date" saved on every keystroke and fed the server response straight back into the input, which reset the control mid-edit and made it impossible to type the year (the calendar picker still worked). All native date inputs across the app now share a common `DateField` component that keeps your in-progress edit while focused and commits once when you leave the field, so this class of bug cannot recur.

## [2.24.0] - 2026-07-22

### Added
- **Process × Organization matrix report** — a new tab in BPM Reports answering «which organizations execute steps in which processes». Built exclusively from the informative step ↔ organization links (card relations are not included): rows are processes, columns are executing organizations, cells show the step count with a tooltip, each row expands to the actual steps per organization, and the matrix is filtered via organization and process multi-select dropdowns plus a step-name text filter (which narrows counts, rows, and columns to matching steps).
- **Organizations can now be linked to process-flow steps** — a new *Organization* column in the flow's step table, right next to the existing Application / Data Object / IT Component linking. Unlike those single-value links, a step can be linked to several organizations (m:n). Step links are informative only: they document which organizations are involved in a step without creating any relation between the Business Process and Organization cards (card relations are managed separately on the Relations tab). The Process Navigator and diagram viewer show the linked organizations as chips, lane names remain plain free text from the diagram, draft flows support organization pre-linking applied on publish, and the step ↔ organization links transfer with workspace export/import.

## [2.23.4] - 2026-07-23

### Fixed
- **SSO login with Okta (and other strict OIDC providers) no longer fails with `invalid_request`** (#860). The login flow now sends the OAuth `state` parameter on the authorize request — Okta mandates it — and the callback validates the echoed value against the one stored before redirecting, adding standard CSRF protection to sign-in. Providers that already worked (Microsoft Entra ID, Google, Authentik, Keycloak, …) are unaffected: echoing `state` is mandatory OAuth 2.0 behavior.

## [2.23.3] - 2026-07-22

### Fixed
- **Renaming a select-field option now takes effect in the admin's current language** (#857 follow-up). The metamodel field editor's option label input is locale-aware: it shows the current locale's translation and writes edits to both the base label and that translation — previously a rename only changed the base label, so seeded options (which ship with a full translations map) kept showing their old translated name in non-English locales. Other locales' translations are preserved and remain editable via the type's Translations dialog.
- **BPM views now reflect customized Process Type labels, translations, and colors** (#857). The BPM Process Navigator (rows, legend, card colors, detail chips), the Process Map report (chips + legend), and the BPM dashboard pie chart resolve the Business Process → Process Type options from the metamodel instead of hardcoded copies — renaming an option (e.g. Management → Strategic) or changing its color now shows up everywhere. Admin-added process types get their own navigator row, and cards whose process type option was deleted stay visible in a neutral row instead of being silently filed under Core. Default installs now show the metamodel's seeded option colors consistently across all BPM views.

## [2.23.2] - 2026-07-20

### Documentation
- **New "Operations & Upgrades" admin guide** (discussion #855). Documents how to run Turbo EA in production: GHCR images and version pinning, a managed-PostgreSQL recommendation for corporate deployments (Azure Database for PostgreSQL, Amazon RDS/Aurora, Google Cloud SQL — with provider backups and point-in-time recovery folded into the backup and rollback guidance), the automatic Alembic migration model (sequential, cumulative, forward-only), the upgrade procedure, backup and restore of `postgres_data` / `backend_data`, the rollback strategy (restore backup + previous tag together), recommended environments (staging seeded via Workspace Transfer or database restore), release governance, and common pitfalls. Available in all 10 documentation languages.

## [2.23.1] - 2026-07-17

### Security
- **Frontend build toolchain upgraded from End-of-Life Node.js 20 to Node.js 24 LTS.** The `frontend-build` Docker stage now uses `node:24-alpine` and the frontend CI jobs run on Node 24. Node.js 20 reached End of Life on April 30, 2026; Node 24 is the Active LTS line, supported until April 2028. Node is build-time only — the shipped frontend image (nginx + static assets) is unchanged. (#853)

## [2.23.0] - 2026-07-17

### Added
- **Card type colors are now fully customizable — including the built-in types** (discussion #740). The metamodel admin's color picker is no longer locked for built-in types, so you can align Turbo EA with TOGAF/ArchiMate visual conventions (business elements in yellow/orange, applications in blue, …). A **reset to default color** button appears whenever a built-in type's color differs from the standard palette, and the picker warns (without blocking) when a chosen color would be nearly invisible against light or dark backgrounds. The API now validates type colors as `#rrggbb` hex values.
- **The type color picker shows a live preview in both themes.** Beside the palette, sample renderings of the type name, chip, card icon, subtype, card ID pill, and a dependency-view node update as you pick — once on a light background and once on a dark one — so you can see exactly how a color will look before saving.
- **Text on colored chips and diagram shapes now picks black or white automatically for readability.** Card-type, tag, select-option, and related-card chips across the inventory, card detail, reports, and filter sidebars — as well as newly inserted DrawIO card shapes — compute their text color from the background instead of always using white, so pale custom colors stay legible in both light and dark mode. Dark mode no longer washes out pale type colors in the dependency views.

### Fixed
- The Compliance filter sidebar, Capability Map, and Process Map now use the metamodel colors for Application, IT Component, Data Object, and Business Capability instead of hardcoded defaults, so admin color customizations show up consistently.
- **The notification bell now inherits the custom navigation bar text color** (#852). With a light custom navbar the bell was hardcoded white and nearly invisible; it now follows the configured text color like every other top-bar icon, while the red unread badge keeps its status color.

## [2.22.4] - 2026-07-17

### Fixed
- **PPM status reports now label each health indicator.** In an Initiative's Status Reports tab, the three colored dots (Schedule, Cost, Scope) now show their dimension name next to each dot, with the RAG status (On Track / At Risk / Off Track) in the tooltip. Previously the indicators relied on color and position alone, which was ambiguous and inaccessible to users with color-vision deficiencies. (#849)

## [2.22.3] - 2026-07-17

### Fixed
- **Email sending now works with SMTP servers that require implicit TLS/SSL on port 465.** Previously the SMTP backends always opened a plain connection (upgraded via STARTTLS), which servers expecting an immediate TLS handshake dropped before authentication ("Connection unexpectedly closed"). Port 465 now connects with implicit TLS automatically — for both the password and OAuth2 SMTP methods; port 587 with STARTTLS is unchanged.

## [2.22.2] - 2026-07-17

### Fixed
- **The Matrix report no longer misaligns rows that have children.** When a card type with a parent/child hierarchy is used for the matrix rows and **Sort Rows** is set to **Hierarchy**, the data cells of the nested child rows now line up correctly under their column headers instead of drifting out of the grid.

## [2.22.1] - 2026-07-17

### Fixed
- **Exporting a dependency diagram (Layered Dependency View) to PNG or SVG no longer shows `expand_less` / `expand_more` as raw text.** The small up/down hierarchy hint chevrons (shown when a card has a hidden parent or hidden children) now render as real chevrons in the exported image instead of leaking through as their icon names.

## [2.22.0] - 2026-07-16

### Fixed
- **Editing several card sections at once no longer loses your work.** When you had the edit pencil open on more than one section of a card and typed into each, saving one section used to silently clear the unsaved text in the others. Each section now keeps its in-progress edits until you save or cancel it. (#843)

### Added
- **Turbo EA now warns you before leaving a card with unsaved edits.** If you try to reload, close the tab, click to another page, or use the browser Back button while a card section (or the card title) is still being edited, you'll be asked to confirm so you don't accidentally lose your changes.

## [2.21.0] - 2026-07-16

### Added
- **Web portals can now be protected with single sign-on.** Each portal now has an access mode: **Anyone with the link** (the previous behaviour) or **Sign in with SSO**. In SSO mode, visitors must authenticate with your organization's identity provider before they can see any portal data — but they are never provisioned as Turbo EA users, so there is no account to manage, no role to assign, and no license consumed. Sign-in is transparent: a visitor already signed in with your identity provider lands on the portal with no prompt, and the flow reuses your existing SSO login configuration, so **no identity-provider changes are needed**. You can optionally restrict an SSO-gated portal to specific email domains. Configure it per portal in Admin → Settings → Web Portals.

### Security
- **Published web portals are no longer unavoidably world-readable.** SSO-gated portals return no card data until the visitor completes sign-in; the visitor session is a short-lived, per-portal, account-less cookie, and unpublishing a portal instantly revokes access in every mode.

## [2.20.0] - 2026-07-15

### Changed
- **The GRC page now remembers your last active tab.** When you reopen GRC, it reopens on the tab you last used — including the Governance sub-tab, so leaving on Governance → Decisions brings you back to Decisions. An explicit link with a tab in its address still takes priority.

## [2.19.0] - 2026-07-15

### Added
- **Extension store listings can now show a Details view.** A store card with extra metadata gains a **Details** button that opens a dialog with a longer description, a screenshot gallery, and source/licence credits. Listings without this metadata are unchanged.

## [2.18.0] - 2026-07-15

### Added
- **Cards can now have a human-readable ID (e.g. `APP-00001`).** Toggle it on per card type — in Admin → Metamodel → the type editor — to give its cards a stable, human-readable ID. The number is always system-generated (configurable start + zero-padding); you only set the prefix (a suggested prefix is pre-filled from the type name and editable). IDs are globally unique, read-only, and never reused or changed once assigned; once a type has any ID, its format (prefix/start/min-digits) is locked so existing IDs can never drift. They appear as a copy-to-clipboard pill (tinted in the card type's color) beside the card's type on the detail page, as an optional sortable/filterable column in the inventory grid, in Excel exports, and are available in calculated-field formulas via `data.reference`. A dedicated **Generate IDs** button assigns IDs to existing cards on demand (the type Save button never backfills). (#811)

## [2.17.1] - 2026-07-15

### Changed
- **Fiscal Year Start setting moved directly below Date Format** in Admin → Settings, grouping the two date-related preferences together.

## [2.17.0] - 2026-07-15

### Added
- **Extensions can now be published as free.** A free extension installs and runs with no license — no purchase, no license file to paste. Free extensions are marked with a **Free** badge in Admin → Extensions and its Store tab, and the Buy/Renew actions are hidden for them. Signature verification is unchanged: a free extension is still vendor-signed. (Paid extensions continue to require a license exactly as before.)

## [2.16.0] - 2026-07-14

### Added
- **Related cards can now be grouped by subtype in the Relations panel.** On a card's detail page, a relation section with many related cards (e.g. an Application used by 20+ Organizations) automatically groups them into collapsible subtype buckets — Business Unit, Region, Team, … — each with a count badge, so long lists become scannable at a glance. Cards without a subtype fall into a trailing "No subtype" bucket that surfaces data-quality gaps. A per-section toggle switches between the grouped and flat views. (#792)

## [2.15.0] - 2026-07-14

### Added
- **Hierarchy Level is now a built-in attribute on every hierarchical card type.** Any card type with parent-child hierarchy enabled (built-in or admin-created) now carries a readonly `Hierarchy Level` number (1 = root), so you can filter, sort, and report by depth directly in the inventory — not just for Business Capabilities. Existing cards are backfilled automatically on upgrade. (#810)
- **Calculated fields can reference the parent card and hierarchy level.** Formulas now expose `parent` (the parent card object, or `None` for a root) and `hierarchy_level` (depth in the tree, 1 = root), alongside the existing `children` / `children_count`. Re-parenting a card recomputes these for its whole subtree. (#812)

### Added
- **Extension ADR grid columns accept width hints.** An `adrGridColumns` contribution may set optional `width` / `minWidth` (px) so a wider header/value isn't clipped; both default to the previous 150 / 120.

### Fixed
- **No empty card is left behind by a self-hiding ADR extension panel.** An `adrPanels` contribution that renders nothing (e.g. a phase-gated panel that hides once the ADR is signed) no longer leaves an empty bordered card — the wrapper collapses when its panel is empty, on both the ADR editor and preview.

### Changed
- **The `adr.header` extension slot renders in the ADR action-button row** (alongside Duplicate / New revision) instead of the title row, so a contributed button sits in line with the built-in actions.

## [2.13.0] - 2026-07-14

### Added
- **Two new generic UI extension slots on Architecture Decision Records.** `adr.header` (in the ADR title/actions row) and `adr.signature.footer` (below the signatories block) let an extension attach header-level affordances and post-decision, below-signature content to ADRs — on both the editor and the read-only preview — without core adding a bespoke extension point. Both are wired through the existing `<ExtensionSlot>` registry and pass `{adrId, status, signed, attributes}` context (the footer also `readOnly`). No behaviour change when no extension contributes.

## [2.12.0] - 2026-07-13

### Added
- **UI extension SDK 1.13 — saved-report localStorage persistence for extension reports.** The `useSavedReport` SDK hook now re-exports the core hook's `consumeConfig` / `persistConfig` / `resetAll` layer, so an extension report page keeps its filters and selection across a browser refresh exactly like a core report (URL saved report > localStorage > defaults).

## [2.11.0] - 2026-07-13

### Added
- **Matrix Report: hide unrelated cards.** A new toggle removes rows and columns for cards that have no relationships, keeping only the cards that participate in at least one relationship — useful for trimming large, sparse matrices down to what matters. The full view showing every card remains the default, and the setting is saved with the report configuration.

### Fixed
- **Matrix Report: translucent frozen first column.** The sticky row-header column (and other frozen header/total cells) were semi-transparent, so the grid showed through them while scrolling. Their backgrounds are now opaque in both light and dark themes.
- **Matrix Report: sort dropdowns showed raw keys.** The "Sort Rows" / "Sort Columns" options displayed their translation keys (e.g. `matrix.sortAlpha`) instead of the labels (A → Z, By count, Hierarchy) due to a key mismatch. They now show the translated labels in every locale.

## [2.8.1] - 2026-07-13

### Fixed
- Removed AG Grid v32 row-selection deprecation warnings from the Users admin and Decisions grids by migrating them to the object-form `rowSelection` API (no change to selection behaviour).

## [2.10.0] - 2026-07-13

### Added
- **UI extension SDK 1.12 — generic slots.** Extensions can attach UI to core-exposed locations through a single generic `slots` contribution rendered by `<ExtensionSlot>`, instead of core adding a bespoke named extension point per location. Component slots render an extension component (isolated by an error boundary, with optional permission/card-type gating); data slots contribute plain data core renders itself. Two locations ship enabled: a card-detail header slot and a risk-detail panel slot. Existing extensions that use named extension points are unaffected and need no rebuild.

## [2.9.0] - 2026-07-13

### Added
- **UI extension SDK 1.11 — `useThumbnailCapture`.** Extension report pages can capture the same PNG preview core reports save with, so their saved-report cards show a thumbnail instead of a generic icon (the capture library loads lazily on first use).

### Fixed
- Saved reports from extensions are now clickable on the Dashboard's Workspace tab and show their extension's icon — previously only the Saved Reports gallery knew how to open them.

## [2.8.0] - 2026-07-13

### Added
- **BPM Process Navigator: view a process flow inline.** The "has process flow" icon on process cards is now a button — click it (or focus it and press Enter) to open the published BPMN diagram full-screen without leaving the navigator. The dialog also links straight to the full flow editor. The icon stays a passive indicator for processes that only have extracted steps but no published flow.
- **Standalone todos.** `POST /todos` creates a todo without a card — assignable to any user, with an optional in-app deep link (relative paths only) so integrations and extensions can point a todo at an ADR, a risk, or one of their own pages. Card todos accept the same `link` field. The assignee is notified as usual.

## [2.7.0] - 2026-07-13

### Added
- **Backend extension SDK 1.1 — route dependencies.** Extension API routes can now authenticate the current user, enforce app-level permissions (including their own `ext.*` keys), and open database sessions through the SDK — the missing pieces for extensions that store and approve their own records server-side.

## [2.6.0] - 2026-07-13

### Added
- **Decisions grid: column chooser.** The filter sidebar on GRC → Governance → Decisions now has a Columns tab (like the Inventory grid) to choose which grid columns are visible — including extension-contributed columns. Reference and Title are always shown; the selection is remembered per browser.
- **Decisions grid: per-column filters.** Every column offers a header filter — text filters on text columns, date filters on Created / Last Modified / Signed — each with its own Reset button, and a "Clear column filters" toolbar button appears whenever any column filter is active (same behaviour as the Inventory grid). Active filters, column order, width, and sorting are remembered per browser.
- **Decisions grid: Status column.** Decision status is now a regular, filterable grid column (coloured chip) in addition to the status dot on the Reference column.

### Fixed
- "Signed by" pills in the decisions grid are no longer cut off at the cell edge — they now wrap onto extra lines, like the Linked Cards column.
- Demo ADR and SoAW signatories now carry distinct per-persona ids instead of a shared placeholder, so the decisions grid's Signed By filter lists each demo signatory separately (and the signer chips no longer share React keys). Demo ADRs also credit the admin user as creator when one exists at seed time, matching the SoAW behaviour.

## [2.5.0] - 2026-07-13

### Added
- **UI extension SDK 1.10 — ADR grid columns.** Extensions can contribute plain-data columns (`adrGridColumns`: label, display text, optional sort value) to the shared decisions grid on EA Delivery and GRC → Governance. Core renders them as native grid columns — same styling, sorting, and quick-filter search as the built-in ones — and a faulty extension column degrades to empty cells instead of breaking the grid.

## [2.4.1] - 2026-07-12

### Added
- **UI extension SDK 1.9 — `useChartTheme`.** Extensions get the exact theme-aware chart styling (grid, axis ticks, tooltip) core reports use, in light and dark mode, from one hook — so extension charts match core's look without reimplementing it.

### Changed
- Installing or updating an extension that carries only UI, content, or metamodel contributions no longer requires a backend restart — it is live immediately, and users see new extension pages and panels on their next page load. Only extensions with backend code still show the restart banner.

## [2.4.0] - 2026-07-12

### Added
- **Admin → Settings: navigation bar colors.** Administrators can now style the top navigation bar for the whole instance — pick one of seven curated presets or set fully custom background and text colors with a live preview and an automatic low-contrast warning. The chosen style applies to every user, on desktop and mobile (including the mobile drawer menu).

## [2.3.1] - 2026-07-12

### Security
- User invitation email failures (create user and resend invitation) no longer include the raw exception text in the API response — details that could reveal SMTP hostnames or connection internals now go only to the server logs, and the response carries a generic message pointing admins there.

## [2.3.0] - 2026-07-12

### Added
- **UI extension SDK 1.8 — dashboard-building kit.** Extensions can now reuse core's currency formatting (`useCurrency`), KPI tiles (`MetricCard`), chart legends (`ReportLegend`), a new shared multi-user picker (`UserMultiSelect`, also available to core features), and load core's charting library on demand (`loadRecharts`) instead of bundling their own — so extension dashboards look and behave exactly like core reports.

## [2.2.0] - 2026-07-10

### Added
- **Admin → Extensions: remove a license, and a smoother file install.** The Installed tab now has a **Remove license** action (soft-disables licensed extensions until a license is re-applied — no data is deleted). Installing an unlicensed extension from a file no longer dead-ends with an error pointing at the Installed tab: the license dialog opens inline and the install continues automatically once the license is applied.
- **Instance-bound extension licensing.** Every installation now mints a unique instance ID (`TEA-XXXX-XXXX-XXXX`, shown on Admin → Extensions with a copy button) that identifies it for licensing: purchases carry it automatically from the in-app Store (and the storefront checkout asks for it), so every extension bought for the instance — by any administrator, under any email — lands in one combined license. Licenses are bound to the ID: one issued for a different instance is refused with a clear message, and a restored/copied database explains itself with a banner instead of silently mis-licensing. The ID identifies only — it is never a credential — and it travels with workspace transfer so host migrations keep licenses working.
- **Admin → Extensions** gains a page title and icon, an intro covering both install models (one-click Store and offline file upload), and a note that extensions are built and signed by Turbo EA (not self-built or third-party) with a link to consulting for a tailored build. Documented in the admin guide across all languages.
- **Extensions can extend Architecture Decision Records.** Two new UI extension points (UI SDK 1.3) let a licensed extension render its own panel on the ADR editor and preview pages, and contribute extra sections to the ADR DOCX export so that data appears in the exported document. ADRs now also carry an `ext.*` attributes bag that extensions write to; it is frozen automatically once the decision is signed and carried into revisions and duplicates, so figures approved by the signatories stay accurate.

### Security
- Installed extensions are now verified byte-for-byte at every startup, not just by their manifest signature: each file is re-hashed against the signed manifest and backend code is re-derived from the verified wheels, so tampering with extension code on the data volume is detected and quarantined instead of loaded.
- The extension license-signing key can no longer be used to sign installable bundles — signing keys are now bound to their artifact type, so a compromised license key cannot forge extension code.
- Automatic license renewal now sends its credential in the request body rather than the URL (keeping it out of server logs), and an uninitialised instance identity no longer fails open when checking whether a license is bound to this instance.

### Fixed
- Removing an extension-contributed field from a card type in the metamodel editor no longer deletes the stored values on existing cards — the data is preserved so re-enabling the extension restores it, matching the disable/uninstall behaviour.
- A failure part-way through installing a content-pack extension can no longer leave card types or cards behind with no governing extension row; the extension is registered before its content is applied.
- Logging out now clears loaded extensions and their capability grants, so a second user signing in on the same browser tab no longer briefly sees the previous user's extension pages and controls.
- Newly installing, enabling, or licensing an extension now reflects its capability grants immediately instead of requiring a page reload.
- Uploading an extension bundle enforces a size limit and rejects bundles with duplicate internal entries.

## [2.1.0] - 2026-07-09

### Added
- **Surveys render extension field types and field help.** When a survey includes a field that uses an extension-contributed custom field type (e.g. a rating widget) or carries collapsible help text, the respondent now sees the same control and guidance as on the card detail instead of a plain text box. The custom type and its config/help are read from the live metamodel, and a field degrades gracefully to a text input when the extension is absent.
- **Extensions can ship ready-made draft surveys.** A content pack may include a `Surveys` sheet; each survey lands as a **draft** with its maintain fields pre-selected, so an admin can review the target and send it — an install can never send a survey or email subscribers on its own. The survey builder now flags a selected field whose custom (`ext.*`) type comes from an extension that isn't currently installed and active.
- **Extensions can add "New from template" survey shortcuts.** A UI plugin may contribute survey templates (UI SDK 1.2) that appear as a **New from template** menu on the Surveys admin page; picking one mints a fresh prefilled **draft** survey and opens it in the builder for the admin to review and send.

### Changed
- The in-product Extension Store now points at the production catalogue at `store.turbo-ea.org`.

## [2.0.0] - 2026-07-09

Turbo EA 2.0 introduces the **Extension Store** — install vendor-signed extensions to add capabilities without changing the core. A full announcement will follow in the GitHub Discussions.

### Added
- **Extension Store (Admin → Extensions).** Browse, install, license, and renew vendor-signed extensions — content packs, backend plugins, and UI plugins — delivered as signed files that also work fully offline/air-gapped. Includes an in-product store with one-click install and automatic license renewal for connected instances, plus a `teax` CLI for building and signing bundles.
- **Extensions can extend the metamodel and UI.** Licensed extensions can add custom field types, collapsible field help text, their own field sections on existing card types (merged additively — admin customisations are never overwritten, and disabling brings the fields down without losing any values), card-detail tabs, admin panels, and their own pages (optionally under the Reports menu) — with signature + license enforcement, a 30-day grace window, and no data ever deleted on lapse.

### Changed
- The backend now mounts a persistent `backend_data` volume at `/app/data` so installed extensions survive upgrades. Existing Docker installs pick this up from the updated `docker-compose.yml`.

## [1.69.5] - 2026-07-12

### Fixed
- **Statements of Architecture Work can now be created through the API/MCP** (#802). The MCP `create_soaw` tool sent a `title` field where the backend requires `name`, and sections as a list where the backend stores a keyed record — every call failed with an unexplained 422. The tool now translates its input onto the real backend payload (each `{heading, body}` entry becomes a custom section rendered alongside the TOGAF template), validates the status up-front against the real workflow states, and its dry-run preview shows the exact payload a commit would send.
- **MCP diagram updates no longer write when previewing.** `update_diagram` forwarded a `dry_run` flag the backend ignored, so the default preview call silently overwrote the diagram. The preview is now a read-only fetch plus change summary; only an explicit `dry_run=false` commit persists.
- **Card comments posted through MCP now work.** `add_card_comment` sent the comment under a field name the backend rejected, failing every call with a 422.
- **Stakeholder assignment through MCP now works.** `assign_stakeholders` passed user and role as URL parameters instead of the JSON body the backend requires, failing every call with a 422; malformed operations are now also rejected in the dry-run preview.
- **Risks created through MCP no longer silently lose their scoring.** `create_risks` documented numeric probability/impact and status fields the backend does not recognise — the values were dropped without error and every risk landed as medium/medium. The tool now maps aliases onto the real fields, validates the 4-point string scales and categories, rejects unknown fields loudly, and links cards in the same request.
- **MCP lifecycle transitions no longer wipe existing phase dates.** `transition_card_lifecycle` replaced the card's whole lifecycle record with a marker nothing reads; it now merges the target phase's date into the existing record (and `plan` is accepted as a phase target).
- **Archive reason is now recorded.** The `reason` passed to the MCP `archive_cards` tool (and `POST /cards/bulk-archive`) used to be accepted and dropped; it now lands on each `card.archived` audit event. Invalid `child_strategy` values are rejected in the preview instead of failing only on commit.
- **ADR signing comments are now stored.** The optional comment on the MCP `sign_adr` tool was posted to an endpoint that ignored it; `POST /adr/{id}/sign` now records it on the signer's signatory entry.
- **MCP tool errors now name the failing field.** Backend validation errors (422s and other 4xx responses) surface their detail through the MCP server instead of a bare status line, so payload problems are diagnosable from the calling agent.
- **Unknown fields on SoAW create/update are rejected** with a validation error instead of being silently ignored — same hardening the ADR endpoints received in 1.69.4.

## [1.69.4] - 2026-07-12

### Fixed
- **ADRs created or updated through the API/MCP now persist their section bodies and card links** (#800). The MCP `create_adr` / `update_adr` tools sent `sections` and `linked_card_ids` in a shape the backend did not recognise, and the unknown fields were silently ignored — only title and status ever persisted. The tools now map section headings (Context, Decision, Consequences, Alternatives Considered) onto the stored ADR fields, reject unknown headings with a clear error instead of dropping them, and the `POST`/`PATCH /adr` endpoints accept a `linked_card_ids` list directly (replace-set semantics on update). Dry-run previews now show the exact payload a commit would send, and unknown request fields are rejected with a validation error instead of being discarded.

## [1.69.3] - 2026-07-10

### Fixed
- **Self-registration and SSO onboarding now honour the admin-configured default role.** New accounts created via self-registration were always assigned the built-in **Member** role, ignoring whichever role an admin had marked as the workspace default; new SSO users were likewise hardcoded to **Viewer**. Both paths now assign the configured default role (falling back to Member only when none is set). The first user still bootstraps as Admin, and explicit SSO invitations still take precedence.

## [1.69.2] - 2026-07-09

### Fixed
- **Edge nginx no longer 502s under Podman.** Since 1.41.4 the reverse proxy resolved backend/frontend service names at request time through a hard-coded `resolver 127.0.0.11`, which is Docker's embedded DNS address. Podman (netavark/aardvark-dns) does not answer there, so every proxied request failed with `502 Bad Gateway` and `resolver: 127.0.0.11:53` connection-refused errors in the logs. The nginx entrypoint now detects the resolver from the container's own `/etc/resolv.conf` at startup (still `127.0.0.11` under Docker, the correct address under Podman) and disables IPv6 upstream lookups, so a single image works on both runtimes with no configuration. An optional `NGINX_RESOLVER` environment variable can override the detected address. **Requires rebuilding/repulling the `nginx` image to take effect.**

## [1.69.1] - 2026-07-08

### Fixed
- **Diagram roll-up "Roll up to parent only" no longer pulls in every sibling.** Rolling a card up with no siblings checked now creates the parent container holding just that card plus any of its siblings already on the diagram (re-parented in place), instead of inserting all of the parent's children as new cells. Checking siblings still adds those as new cells.
- **The "Expand related cards" chevron on diagram cards is easier to click.** It now sits in the upper-right of the card with a larger hit area — clear of the card's connection handle — so clicking it opens the menu instead of starting a connection or selecting the card.
- **Collapsing a diagram container no longer asks to detach its children.** Folding an expanded container and then clicking elsewhere used to pop a "detach child from parent?" prompt for every nested card; the collapse is now correctly recognised as a display action, not a hierarchy change.

## [1.69.0] - 2026-07-07

### Added
- **Nested groups in the portfolio reports.** When the Flexible Portfolio (or Application Portfolio) is grouped by a related card type that supports hierarchy — Business Capability, Organization, etc. — a new **Nested groups** toggle renders the groups as boxes within boxes following that type's parent/child hierarchy, like the Capability Map. A **Display Depth** selector (Level 1…N / All levels) controls how many levels are expanded: each card appears under its deepest visible group, deeper groups roll their cards up into the closest visible ancestor, and empty branches are hidden. All existing features — colour-by bars, relation-subtype colouring and filters, timeline, search, drawer drill-down, export/print, and saved reports — keep working in nested mode.

## [1.68.0] - 2026-07-07

### Changed
- **Compliance findings now require an explicit scope.** When creating or editing a finding you choose whether it applies to **a specific card** or to **the whole landscape** (a systemic, estate-wide gap), instead of leaving the card silently blank. Landscape findings are now shown in green in the Card column so they read as a deliberate choice rather than missing data.

## [1.67.0] - 2026-07-07

### Changed
- **Turbo EA is now licensed under the Functional Source License 1.1 (FSL-1.1-MIT).** Starting with this release, the project is source-available and free for all users — self-host it internally for any purpose (commercial or not), modify it, and provide professional services around it. The only restriction is that you may not resell Turbo EA, or a derivative, as a competing commercial product or hosted/managed service. Every release automatically converts to the MIT license two years after its release date, so the code always returns to fully permissive open source. All releases up to and including v1.66.x were published under MIT and remain MIT forever; this change applies only from v1.67.0 onward.

## [1.66.3] - 2026-07-07

### Fixed
- **Linking a card to an endoflife.date product no longer overwrites its lifecycle dates.** Previously, linking an IT Component to a product (individually, during creation, or via the bulk EOL admin tool) auto-filled the lifecycle **End of Life** date from the vendor's end-of-support date — along with Active and Phase Out. The End of Life phase represents your own decommission date, not the vendor's end of support, so lifecycle dates are now left entirely manual; EOL linking only records the product and version.

## [1.66.2] - 2026-07-07

### Fixed
- **Risk Register export now includes the risk description.** The Excel export of the Risk Register omitted each risk's description; the "Risks" sheet now carries a Description column alongside the reference and title.

## [1.66.1] - 2026-07-07

### Fixed
- **Inventory date columns now filter by date instead of text.** The Created and Updated columns — and any custom date field — offered only a text "contains" filter that compared the raw stored timestamp as a string. They now use a proper date filter with equals / before / after / in-range options. Every column's filter can be cleared with a Reset button in its filter popup or the dedicated "Clear column filters" button at the top (kept separate from the sidebar filters to avoid confusion), the item-count reflects the active column filters, and column filters now persist across reloads and are saved into — and restored from — saved views.

## [1.66.0] - 2026-07-07

### Added
- **Default and constant values in ServiceNow field mappings.** Each field mapping can now carry a default value that is written to the card during a pull. Leave the ServiceNow field blank to set a hardcoded constant on every synced card (e.g. always land CIs with subtype `hardware`), or keep the ServiceNow field to use the default only as a fallback when the source value is empty. The default-value input is type-aware — it offers the field's options as a dropdown for single/multi-select targets and validates by type (no free text for a number field) — and `subtype` is now a mappable target, so a card's subtype can be set from ServiceNow or hardcoded.
- **Link from a card to its ServiceNow record.** Cards synced with ServiceNow now show a read-only ServiceNow section on their Resources tab with a direct link that opens the matching record in your instance. The link is derived automatically from the sync identity map — no manual URL or external-ID entry needed.

## [1.65.5] - 2026-07-07

### Security
- **The user directory no longer exposes account details to non-administrators.** Any signed-in user could previously list every user with their email, role, sign-in provider, whether they had a password set, and last-login time. Non-administrators now receive only the minimal information the owner/stakeholder/assignee pickers need (name, email, active status); the full account record is reserved for administrators and for a user viewing their own profile.
- **The real-time activity stream is now filtered per user.** The live event stream previously delivered every event in the system — including administrative audit and operator break-glass activity — to any signed-in browser. Non-administrators now receive only events addressed to them (such as their own notifications); the full audit stream stays limited to users with audit-log access. Real-time notifications and badge counts are unchanged.
- **Role definitions no longer reveal the full permission matrix to non-administrators.** Listing roles still returns each role's name and colour so role labels render everywhere, but the detailed permission set and per-role user counts are now limited to users who can manage roles.
- **The tag catalogue now requires sign-in.** The tag-groups listing was reachable without authentication; it now requires a valid session like every other data endpoint.
- **Signing a Statement of Architecture Work now uses the dedicated signing permission.** Signatories granted only the SoAW signing permission can now sign, and manage-level users retain the ability.
- **Card detail, hierarchy, history and archive/restore-impact reads now enforce the same view permission as the card list**, closing an inconsistency where those reads skipped the check.

## [1.65.4] - 2026-07-07

### Fixed
- **Azure Hosted OpenAI now works for TurboLens and the GRC Compliance scanner.** Selecting *Azure Hosted OpenAI* as the AI provider previously left TurboLens analyses (vendors, duplicates, modernization, Architecture AI) and the Compliance scanner reporting "AI not configured", even though AI description suggestions worked. These features now recognise the Azure provider and call the deployment endpoint correctly.

## [1.65.3] - 2026-07-06

### Fixed
- **BPMN editor context pad is now clearly visible in dark mode.** When editing a process flow in dark mode, the contextual editing icons that appear next to a selected element (for example a Start Event) rendered white-on-white and were almost impossible to see. Those icons — and the replace/append popup menu — now use a dark, high-contrast color that matches the left-hand palette, in both light and dark mode.

## [1.65.2] - 2026-07-06

### Fixed
- **Importing new cards and linking them in the same workbook now resolves relations to hierarchical targets referenced by name.** Previously, when a relation pointed at a card being created in the same import and that card lives under a parent (e.g. an Application nested beneath a Platform), the browser could not match the bare name to the not-yet-created card and the import failed with "relation target doesn't match any card" errors — most visibly when seeding a fresh instance. The importer now matches a same-batch target by its bare name against the cards staged for creation, so the relation attaches to the correct new card once it is created. Cards are still created first and the relations applied afterwards, so relation foreign keys are always valid.
- **Relations from newly-created cards no longer fail with a foreign-key error when re-importing an export into a different instance.** An exported workbook keeps each card's original UUID in its `id` column. When that workbook was imported into a fresh instance, a card's own outgoing relations were still sourced from that stale UUID — which doesn't exist in the new instance — so every such relation failed with "source_id … is not present in table cards". A card that the import is creating now sources its relations from the card itself (resolved to the new server id), and only cards that already exist in the target are matched by their `id` column.
- **Importing a large workbook no longer fails hundreds of rows once a single row hits a database error.** When one card or relation failed at write time (for example a relation whose card was not created), the shared database transaction was left in a failed state and every following row in the batch reported "transaction has been rolled back due to a previous exception" — turning one real problem into a wall of misleading failures. Each card and each relation is now written inside its own savepoint, so a single bad row fails on its own and the rest of the import still applies.
- **Deeply nested cards created in the same import now find their parent.** Creating a hierarchy three or more levels deep in one import (e.g. `Corporate Finance / Tax Management / Transfer Pricing Management / …`) could fail the deepest rows with "Parent not found", because the child referenced its parent by the full ancestor path while the parent was indexed under its own shorter path, so the two never matched and the child could be processed before its parent existed. The importer now also matches a same-batch parent by name, restoring the correct create order regardless of row order in the sheet.

## [1.65.1] - 2026-07-06

### Fixed
- **Inventory import no longer silently drops cards when a workbook has multiple card-type sheets.** Re-importing an exported inventory (which puts each card type — Application, IT Component, Provider, … — on its own sheet) could quietly skip cards from the second and later sheets, most visibly Providers, with no error shown and any relations to the dropped cards failing as "not found". Each sheet numbered its rows independently, and that per-sheet number was reused as the identifier that ties a row together across the browser and server, so same-numbered rows from different sheets collided and one was lost while the import still reported success. Rows now get a workbook-wide unique identifier, and the server rejects a batch with duplicate identifiers instead of collapsing it. Import error messages still show the per-sheet row number and sheet name.

## [1.65.0] - 2026-07-05

### Added
- **Control-plane ops API for managed deployments.** A new opt-in `/api/v1/ops` surface lets a Turbo EA Cloud control plane manage a hosted instance: health/version info, time-boxed operator ("rescue") admin accounts, and workspace exports. It is disabled (answers 404) unless the `OPS_PUBLIC_KEY` environment variable is set, and every request must carry a valid Ed25519 signature with replay protection. Self-hosted installs are unaffected and remain free of any billing or licensing logic.
- **Transparent operator access.** Every rescue-access grant, revocation, and expiry emits an audit event and notifies all instance admins in-app and by email, including the operator's name, reason, and expiry time. Rescue accounts are automatically rejected and deactivated once `access_expires_at` passes — enforced by the instance itself.

## [1.64.7] - 2026-07-05

### Fixed
- **Self-hosted MCP servers now connect from standard OAuth MCP clients out of the box.** The bundled reverse proxy now routes the OAuth discovery requests (`/.well-known/oauth-authorization-server`, `/.well-known/oauth-protected-resource`) that AI tools like Claude and the MCP Inspector make at the site root to the MCP server, instead of returning the web app's HTML and breaking sign-in discovery. The MCP endpoint is now also reachable at the clean `https://your-domain/mcp` URL — and the Admin → Settings → AI page now shows that clean URL instead of the doubled `…/mcp/mcp` form (which keeps working, so already-configured connectors are unaffected).

## [1.64.6] - 2026-07-05

### Fixed
- **Bulk card edits now refresh the completeness score and calculated fields.** Updating several cards at once (from the inventory grid's bulk edit, or the MCP `update_cards_bulk` tool) now recomputes each card's data-quality score and re-runs its calculated fields, matching what happens when you edit a card one at a time. Previously a bulk edit saved the new values but left the completeness score frozen at its earlier value, so a fully-populated inventory could still report near-zero completeness on the dashboard and grid.

## [1.64.5] - 2026-07-05

### Fixed
- **The BPM Process Navigator now correctly recognises a process's Automation Level.** Processes set to *Partially Automated* or *Fully Automated* were shown as grey "Not Set", were missing the Automation chip in the side summary panel, and only "Manual" appeared in the overlay legend. The classification map used the wrong internal values, so only *Manual* was matched; these processes now colour, chip, and appear in the legend correctly.
- **BPM Process Navigator cards now give the process name room to breathe.** Card headers were cramming the name, the type label, the counts, and the drill button onto one line, so the name was cut off ("New Produ…") and the count badges were clipped at the card edge. The name now spans the full card width on its own line, with the type label, counts, and drill action moved to a tidy row beneath it.

## [1.64.4] - 2026-07-05

### Security
- **Hardened the MCP OAuth sign-in against authorization-code redirection.** The MCP server now records the redirect addresses each connecting tool registers and only ever sends an authorization code to an address that tool actually registered. A sign-in request that names an unknown client or an unregistered redirect address is rejected outright instead of being redirected, and the token exchange additionally checks that the redirect address matches the one the code was issued for. This closes a flaw where a crafted sign-in link could route a signed-in user's authorization code to an attacker-controlled address (CWE-601 / CWE-346). Operators who front the MCP server with a fixed, non-registering integration can allow specific redirect addresses via the new `MCP_OAUTH_ALLOWED_REDIRECT_URIS` environment variable. Reported by [EQSTLab](https://github.com/EQSTLab) (SK Shield) via coordinated disclosure (GHSA-wx5f-576r-gpcx).

## [1.64.3] - 2026-07-04

### Changed
- **The login page hides the email/password fields when every account uses SSO.** When Single Sign-On is enabled and there are no active local accounts left, the sign-in screen shows a streamlined card — a "Sign in to {app}" heading, the SSO button, and a "you'll be redirected" hint — with the (unusable) email and password form hidden. If any active local or invited account still exists, the form stays visible so those users can sign in or set their password. Deactivated local accounts don't count, since they can't sign in anyway.

### Fixed
- **No more flash of the email/password fields on the login page.** The sign-in screen now shows a brief spinner while it checks the SSO configuration, instead of flashing the email/password form and then hiding it. The resolved configuration is cached for the session, so a page refresh renders the correct layout instantly without a repeat round-trip.
- **No more flicker of a customised application name.** The app title is remembered between loads, so screens that show it (the login heading, the browser tab) render your customised name immediately instead of briefly showing the default "Turbo EA" and swapping.
- **The sign-in card is now vertically centred.** For the compact SSO-only card the card sits at the true vertical centre of the screen with the logo above it; when the email/password form is shown, the logo and card are balanced as a group so the taller card doesn't sit too high. On mobile the login screen now centres against the visible viewport height, so the form is no longer pushed down behind the browser's address bar.

## [1.64.2] - 2026-07-04

### Fixed
- **You can now create a non-SSO user without setting a password for them.** Assigning a stakeholder role to a brand-new local user (or creating one from Admin → Users) no longer requires you to invent a password or force an invitation email. Leave the password blank and the account is created in a "Pending Setup" state; the person sets their own password on first login. The invitation email is only sent when you tick the box.
- **Forgot password now works for users who have never set one.** A local account created without a password can use the login page's "Forgot password" link to receive its set-password link, instead of getting nothing — this is how a user created without an invitation email gets in.

## [1.64.1] - 2026-07-03

### Fixed
- **The MCP Server URL shown in admin settings now actually connects.** The Admin → Settings → AI panel displayed `https://your-domain/mcp` as the URL to share with your team, but that path does not reach the MCP protocol endpoint — the correct URL is `https://your-domain/mcp/mcp` (the first `/mcp` is the reverse-proxy path, the second the protocol endpoint). The same fix was applied to the Claude setup step in the MCP admin guide, which already showed the correct URL in its VS Code example.
- **The MCP admin guide caught up with the server it documents.** The guide (all 10 languages) claimed 30 tools (25 read + 5 write), listed only 5 write tools, and stated that archive and bulk-update tools don't exist. It now documents the actual 47 tools (30 read + 17 write, split additive vs destructive), the mutation-batch audit ledger with confirm-token gating, all six guardrail environment variables, and the full set of backend permissions the write tools require.

## [1.64.0] - 2026-07-03

### Added
- **Workspace transfer now moves compliance findings.** GRC compliance findings (and the analysis runs they reference) are included in the export bundle, so the Compliance page is no longer empty after migrating to a new instance. Other TurboLens analysis results (vendors, duplicates, modernization, saved assessments) stay instance-local — re-run the analyses on the target. (discussion #667)
- **Workspace transfer now moves saved-view shares.** A saved inventory view shared with other users keeps its shares (including the can-edit flag) across an export/import.
- **The import preview explains itself.** Each section row in the workspace-import pre-check can be expanded to show *why* items were skipped (already present, identical to the target, duplicate in bundle, …) and any conflict/failure messages — previously the reasons were counted but never shown. A legend clarifies that "Skipped" means no action was needed. (discussion #667)
- **Advisory version check on import.** The pre-check now shows which Turbo EA version the bundle was exported from and warns (without blocking) when it differs from the importing instance. (discussion #667)

### Changed
- **Heads-up: your Average Completion may drop after this upgrade — that is a correction, not data loss.** Some installs carried inflated data-quality scores: the demo seed used an approximation that ignored the relations, tags, and stakeholders buckets, and older workspace imports scored cards before their relations were applied. On the first startup after upgrading, a one-shot background task rescores every card with the canonical scorer, so the Dashboard's Average Completion (and its distribution) may visibly decrease. The new values are the accurate ones — no card data is changed, only the completeness score. (discussion #667)

### Fixed
- **Demo-seeded instances no longer show an inflated Average Completion.** Seeding now finishes with a canonical rescore of every card instead of leaving the insert-time approximation in place until each card is edited. (discussion #667)
- **Data-quality scores and calculated fields now match the source instance after a workspace import.** Cards were scored — and relation-dependent calculated fields evaluated — before their tags, relations, stakeholders, and PPM data were imported, so calculated values were clobbered and the Dashboard's Average Completion drifted lower on the target. Both now run in a final pass over every active card once everything has landed, which also repairs cards mis-scored by earlier imports. (discussion #667)
- **No more stale menus after a workspace import.** Applying an import now refreshes the app's cached feature flags, metamodel, compliance regulations, and other boot-time settings — previously the PPM menu could briefly be replaced by "EA Delivery" and the compliance overview could show an outdated regulation list until a manual browser refresh. (discussion #667)
- **A missing required user no longer aborts a workspace import.** A row whose mandatory owner can't be matched by email (e.g. a saved view) is now reported as a per-row conflict instead of failing the entire import.
- **User-manual screenshots render again on several translated pages.** The Compliance guide (de/es/fr/it/pt/ru/da/ar) and the Russian Diagrams guide referenced screenshots by their English filenames; they now point at the localized captures.

## [1.63.2] - 2026-07-02

### Fixed
- **Draw.io "Remember this setting" now persists your shape libraries.** Selecting shape libraries in the Draw.io **More Shapes** dialog and enabling **Remember this setting** now saves your choice to your user profile and restores it every time you reopen the diagram editor — on any browser or device — instead of resetting to the default set each session.

## [1.63.1] - 2026-07-02

### Fixed
- **Closed surveys no longer clutter the Todos list.** A survey set to the closed state (and its badge count) now disappears from the "My Surveys" list for users who never submitted a response, instead of leaving an un-openable row behind.
- **Business Capability Map app-count chips are now readable in dark mode.** The count chip on each capability box previously rendered white text on a light background in dark mode; its text is now pinned dark so it stays legible in both themes.

## [1.63.0] - 2026-07-02

### Added
- **Modern email sending: OAuth 2.0 and Microsoft Graph.** Email now supports a **sending method** beyond SMTP username/password, so Turbo EA keeps delivering mail after Microsoft 365 and Google Workspace disable basic SMTP authentication. Choose **Microsoft Graph API** (app-only `sendMail`, no stored mailbox password — recommended for Microsoft 365) or **SMTP with OAuth 2.0 (XOAUTH2)** for Microsoft 365 (app-only credentials) and Google Workspace (service account with domain-wide delegation), all configured under **Admin → Settings → Email**. Classic **SMTP (username & password)** remains the default, so existing setups are unchanged. OAuth credentials are stored encrypted and never leave the instance in a Workspace Transfer.

### Fixed
- **OAuth email settings now survive a backend restart.** The startup loader restores the sending method and OAuth/Graph fields from the database, not just the legacy SMTP fields.
- **Partial email-settings updates no longer reset the sending method.** API clients built against the older payload shape can update a single field without blanking the stored OAuth configuration.
- **Graph sends work with the default From address.** The placeholder From is no longer forced as an explicit Graph `from` header (which required a Send-As grant and failed every send); a deliberately configured brand address still applies.
- **Rejected OAuth tokens now surface as clear authentication errors** in the SMTP OAuth method instead of a confusing downstream failure, and the sender mailbox is validated as required before sending.
- **Workspace import never writes email credentials from a bundle.** The importer now refuses all email secret fields (not just the SMTP password), preserving the target instance's own encrypted values.

## [1.62.5] - 2026-07-01

### Fixed
- **Card side-panel now shows the card type's name, not its internal key.** For admin-created custom card types (with an empty translations map) the quick-look side panel leaked the internal slug (e.g. `itAsset`) instead of the display name ("IT Asset"); it now resolves the label the same structural way as the rest of the app.

### Changed
- **ServiceNow read screens no longer require the manage permission.** Listing connections, mappings, sync runs, and staged records now only needs `servicenow.view`; `servicenow.manage` remains required for any change. This lets a read-only role review the integration without being able to modify it. Existing custom roles that hold `servicenow.manage` are automatically granted `servicenow.view` on upgrade, so nobody loses read access they had before.
- **MCP write tools `transition_card_lifecycle`, `add_card_comment`, and `sign_adr` now default to a dry-run preview**, matching every other mutating MCP tool — the agent shows the planned change first and only writes when called again with `dry_run=false`.
- **The Audit Log admin screen is now fully translated** into all supported languages (previously English-only).

### Security
- **Registered the `admin.todos` permission** in the permission catalogue so it can be granted to custom (non-admin) roles; it was enforced in code but missing from the registry, so only the wildcard admin role could ever satisfy it.

## [1.62.4] - 2026-07-01

### Security
- **Bumped the nginx base image to `1.30.3-alpine`** for the frontend and edge-nginx images, clearing the `libexpat` < 2.8.2 CVEs (CVE-2026-50219, CVE-2026-56131/56132, and the CVE-2026-56403–56412 series) surfaced by the daily Trivy image scan. The `db` (`postgres:18-alpine`) and build-stage bases track moving tags and pick up Alpine package fixes on the next no-cache rebuild.

## [1.62.3] - 2026-06-30

### Fixed
- **Custom card and relation types now show their name, not their internal key** (#731). A custom Card Type or Relation Type created in the metamodel (with a key like `itAsset` and a name like "IT Asset") was displayed by its key across the Inventory type list and grid, the Create-Card type picker, diagrams, reports, dashboards, and more. It now shows the configured name everywhere, in every language. Label resolution was made structural so the issue cannot recur.

## [1.62.2] - 2026-06-30

### Fixed
- **Enabling "Supports Lineage" on a card type now shows the lineage section** (#729). Turning on Supports Lineage in the Metamodel for any card type (e.g. Business Context, Objective) previously had no visible effect on the card detail page. The Predecessors/Successors lineage section now appears automatically, and existing installs are backfilled.

## [1.62.1] - 2026-06-30

### Fixed
- **Select-field option colors now save reliably.** The color shown in the option color picker is the default for a new or untouched option, but it was only displayed — not stored — so its color dot never appeared in the card editor or Inventory until the picker was explicitly clicked. Every option now persists the color the picker shows on Save, and upgrading backfills the color on options that were previously saved without one (only where other options in the same field already have colors, so intentionally color-less built-ins are left untouched).
- **Metamodel keys no longer lock when they match an existing key.** When adding a new select-field option (or relation-attribute dimension/value), typing a key that matched an existing one used to lock the new field so it couldn't be edited — and silently hid the collision. New keys now stay editable, and a key that duplicates another in the same list is flagged in red and blocks saving until it's made unique.

## [1.62.0] - 2026-06-30

### Added
- **Saved views now remember column layout and sorting.** A saved Inventory view restores not just which columns are shown and your filters, but also the columns' left-to-right order, widths, pinning, and the sort order — so a view shared with stakeholders reopens exactly as it was arranged. Your personal grid arrangement is also remembered between visits.
- **The Inventory remembers the active view and side-panel tab across refreshes.** After applying a saved view, reloading the page re-renders that same view (still highlighted as active) and keeps the same filter/columns/views tab open.
- **"Export current view" from the Inventory.** The Export button is now a menu with two choices: **Export all fields** (the existing full, re-importable workbook) and **Export current view** — a flat, single-sheet snapshot that mirrors what's on screen (only the visible columns, in their current order, for the filtered rows). The current-view export is meant for sharing and is not suitable for re-import.

### Fixed
- **Inventory column filter on the Tags column now works** (#728). Typing a tag name in the Tags column's header filter returned no rows because the column holds a list of tag objects; it now matches against the tag names as shown.

## [1.61.0] - 2026-06-30

### Added
- **Admins can hide the Sponsor button from the user menu.** A new toggle in **Settings → General → Modules** controls whether the Sponsor button appears in the profile (avatar) menu for all users. The Sponsor button itself is shown in that settings panel too, so sponsorship stays reachable from Settings even when it is hidden from the menu. The panel also notes how sponsoring companies can have their logo featured on turbo-ea.org (contact `sponsorship@turbo-ea.org`).
## [1.60.0] - 2026-06-30

### Added
- **Sponsor Turbo EA from the profile menu.** A purple-to-pink **Sponsor** button now sits next to the version number in the profile menu. Clicking it opens a dialog explaining why sponsorship matters, with a link to the "Why I built Turbo EA" blog post and one-time or monthly options via GitHub Sponsors. The version label is also slightly larger and easier to read.

## [1.59.1] - 2026-06-30

### Fixed
- **Select field options added later now keep their color.** When an admin added a new option to an existing single-select or multi-select field, the new option could be saved without a color even though the picker showed a default — so its color dot was missing in the card editor and Inventory filter. New options now adopt the displayed default color, matching what the picker shows.
- **Select field options now require a key.** The field editor let an option be saved with only a label and no key; on a card such an option appeared in the dropdown but could not be selected, displayed, or saved. The editor now keeps Save disabled until every option has a valid key.

### Changed
- **Empty mandatory fields are highlighted in red across the Metamodel editor.** Required inputs — card-type key/name, field key/label, select-option keys, subtype key/label, relation key/verb, relation-value dimensions and options, and stakeholder-role key/name — now show a red border when left empty, so it's clear what still needs filling in before Save is enabled. A key field turns red once you start filling in its row (i.e. type the matching label/name) while the key is still empty, so a not-yet-started row is never flagged.

## [1.59.0] - 2026-06-30

### Added
- **Edit a compliance finding.** Open any finding and use the new **Edit** button to change its compliance status (e.g. Compliant → Partial), severity, requirement, gap, evidence, remediation, article, or linked card after it was created — previously these could only be set at creation time.

### Fixed
- **Accepting a compliance finding from a card now asks for a rationale.** On a card's Compliance tab, choosing **Accepted** in the lifecycle opens the review-note dialog (the same as in the GRC Compliance module) instead of failing with "review_note is required".
- **The bulk "Update decision" dropdown shows readable labels** (e.g. "In Review") instead of raw keys like `compliance.lifecycle.in_review`.
- **Risk detail page on mobile.** The status-workflow stepper now scrolls within its card instead of stretching the page, so every section renders at the same width; the risk matrix and header also adapt to narrow screens.
- **Card subtype now shows its label, not its key.** The card side panel header displayed the raw subtype key (e.g. `aiModel`) instead of the translated label (e.g. "AI Model").
- **Compliance tab is readable on mobile.** A card's Compliance tab now renders findings as a stacked, tappable list on small screens instead of a cramped six-column table.

## [1.58.0] - 2026-06-29

### Added
- **Admin-configurable link types & file categories.** A new **Resources** tab under **Admin → Metamodel** lets admins curate the two lists shown on every card's Resources tab: the **link types** for document links and the **categories** for file attachments. Add your own entries, rename or reorder the built-ins, pick an icon for link types, translate labels per language, or disable entries you don't use. Built-in entries can be disabled but not deleted; the defaults now include a new **Contract** link type. The lists travel with **Workspace Transfer** between instances.
## [1.57.0] - 2026-06-27

### Added
- **Redesigned Diagrams gallery.** Diagram cards are now more compact, and a left **filter sidebar** narrows the gallery to *All diagrams*, *Created by me*, or your *Favorites*. A **search box** matches a diagram's name, its author, and the names of the cards drawn inside it. Diagrams can be organized into **groups** — shared, workspace-wide labels that a diagram can belong to several of at once — shown as collapsible headings with anything unassigned under *Ungrouped*. Each card has a **favorite** star (per user), and a *Sort* control orders by recently updated, recently created, or name. Diagram groups, their membership, and favorites are included in **Workspace Transfer**, so they clone between instances along with the diagrams.

### Removed
- **Removed the unused Data Flow / Free Draw diagram type.** The distinction was never used by any feature; diagrams are now a single kind.
- **Removed the Diagrams list/table view.** The gallery is now card-only, with grouping, search, and filters.

### Fixed
- **The diagram editor's "Save & Exit" button now works.** Clicking *Save & Exit* in the DrawIO toolbar saves the diagram and returns to the viewer; previously it neither saved nor exited.
- **The Diagrams filter sidebar matches the inventory sidebar and is collapsible.** Same colours and styling; it collapses to a slim rail via a chevron on desktop (width and state remembered, drag-to-resize) and opens as a slide-in panel on mobile.
- **Adding a diagram to a group now updates the gallery instantly** instead of requiring a page refresh.

## [1.56.0] - 2026-06-27

### Added
- **Reveal a card's parent or children on the dependency diagram.** The Layered Dependency View (Dependencies report and the card-detail dependency section) has two new tools in the left toolbar beside Highlight and Expand: **Reveal parent** and **Reveal children**. Turn one on, then click any card to add its hierarchy parent or its direct children to the diagram — a targeted alternative to Expand, which pulls in every neighbour at once. Revealed cards stay on the diagram so you can layer parents and children together in one view; re-centering or **Reset view** clears them.

### Changed
- **The dependency diagram's "Show parent hierarchy" toggle is now "Show hierarchy markers".** Instead of pulling every card's ancestors into the view at once, the **Card display** menu now adds a minimalistic chevron to any card that has a parent or children not currently shown — a subtle hint to use the new Reveal tools — keeping the diagram uncluttered. Bringing parents/children into view is now done deliberately with the Reveal parent / Reveal children tools.
- **The dependency diagram's left toolbar is reorganised into two groups.** View controls (**Fullscreen** at the top, then zoom, re-center, **Reset view**) are separated by a divider line from the exploration tools (Highlight, Expand, Reveal parent, Reveal children). Reset and Fullscreen moved here from the top bar. The re-center button now uses a map-pin icon so it's no longer confused with Fullscreen.
- **"Reset view" now fully resets the diagram.** Besides undoing manual node drags, it clears any parent/children/expand exploration and returns to the starting card — a true clean slate.

## [1.55.0] - 2026-06-27

### Added
- **Turn a dependency diagram into an editable diagram.** The Layered Dependency View (Dependencies report and the card-detail dependency section) has a new **Create diagram** button in its toolbar. It recreates the on-screen graph — cards, relationships, and the four architecture layer lanes — as a new diagram in the Diagram module, where you can keep editing it. Every shape stays linked to its inventory card. You're prompted for a name, then taken straight to the new diagram. The button only appears for users who can create diagrams.

## [1.54.0] - 2026-06-27

### Changed
- **Card pickers now let you browse, not just search.** Every dropdown that links a card — relations (card detail and the inventory grid), parent/child hierarchy, predecessors/successors, the Create card parent, vendor/Provider linking, ADR card links, BPM element linking, and compliance findings — now shows cards immediately when you open it, sorted alphabetically, and loads more as you scroll. The list narrows from the very first character you type. No more guessing an exact name before anything appears.

## [1.53.0] - 2026-06-27

### Added
- **Relationship values now appear in dependency diagrams.** When a relation is qualified with a value (e.g. an application *supports* a capability as *Leading*), the Layered Dependency View (Dependencies report, the card-detail dependency section) shows it in brackets next to the label — *supports [Leading]*. Relations without a value render exactly as before. A new **Show relationship values** toggle in the **Card display** menu (on by default) can hide them.

### Fixed
- **Dependency-diagram image export no longer breaks on direction arrows.** The flow-direction indicators (→ ↔ ←) are now drawn as vector graphics instead of font glyphs, and exports are downloaded as a binary blob. Previously, a diagram containing these arrows would export a blank/invalid image that the browser saved with a `.txt` extension; PNG and SVG exports now save correctly (with the arrows and relationship-value labels visible).
- **Dependency-diagram export now works on iPhone/iPad and stops logging console errors.** Image export no longer attempts to fetch remote web fonts (which the Content Security Policy blocked, spamming the console), and the rendered image is now scaled to stay within WebKit's canvas size/area limit — fixing export on iOS, where it previously failed with a "Load failed" error or produced nothing. Desktop export quality is unchanged.

## [1.52.0] - 2026-06-27

### Changed
- **Dependency view hides end-of-life cards by default.** The Layered Dependency View (Dependencies report, the card-detail dependency section, and TurboLens Architect) no longer shows related cards whose lifecycle has reached End of Life — keeping the graph focused on what still matters. A new **Show end-of-life cards** toggle in the **Card display** menu brings them back. The card you are centered on is always shown, even if it is itself end-of-life.

## [1.51.0] - 2026-06-26

### Added
- **Tags can have a description.** Admin → Metamodel → Tags: each tag now has an optional description (tag groups already had one), shown as a tooltip in the admin and carried through workspace export/import.

## [1.50.1] - 2026-06-26

### Fixed
- **Arabic right-to-left layout now extends to data grids and charts.** With Arabic selected, the Inventory grid and the other data tables (Risk Register, Compliance, ADRs, Users, Audit Log) mirror to right-to-left — column order, header and cell alignment, and horizontal scrolling all follow RTL. Charts across the Dashboard, the Data Quality and Cost reports, and the BPM dashboard/assessment views also flip: axes move to the right and read right-to-left, category labels and axis numbers sit outside the plot, and legends and tooltips are RTL-aligned and spaced.
- **Currency selector is now translated, and Saudi Riyal shows its own symbol.** The currency picker in **Admin → Settings** lists currencies by their localized name in the active language instead of fixed English text. Saudi Riyal now displays the dedicated ⃁ symbol (falling back to "SAR" on platforms whose fonts don't yet include it).

## [1.50.0] - 2026-06-26

### Added
- **Stakeholder roles count toward data quality.** Admin → Metamodel → a card type's **Data quality** panel has a new **Stakeholder roles** contributor alongside Description, Lifecycle, Relations and Tags. Each stakeholder role defined for the type is a completeness slot that's satisfied once someone is assigned to it. Like the other built-in factors it counts at *Normal* weight by default (only for types that actually define roles); set it to *Ignore* to exclude it.

## [1.49.0] - 2026-06-26

### Added
- **Layered Dependency View is now interactive.** The dependency diagram (Dependencies report, the card-detail dependency section, and TurboLens Architect) gained a toolbar: drag cards to rearrange them within their layer — and drag a whole **layer box** to move it with all its cards — with **Reset layout** to restore the automatic arrangement, plus **Fullscreen**, **Export** to PNG or SVG, and a canvas **background** that cycles between grid, dots, and none.
- **Configurable card appearance in the dependency view.** A new **Card display** menu lets you toggle the type label and a lifecycle-status dot, and pick extra attribute fields to show directly on each card — the first two render on the card and the full set appears in the hover tooltip. Choices are remembered between visits.
- **Show parent hierarchy in the dependency view.** A new toggle adds each card's parent card to the diagram and draws the *contains / part of* containment link, so hierarchical context (e.g. a parent Organization) is visible alongside the relationship graph.
- **Card-type icons in the dependency view.** Each card in the Layered Dependency View now shows its metamodel icon in the top-left corner, making card types recognisable at a glance.

## [1.48.0] - 2026-06-26

### Added
- **Surveys can now ask respondents to maintain relationships, not just attributes.** When building a survey, the Fields step has a new **Relations** section listing every relationship the target card type can have (in both directions). Pick any to have respondents review the linked cards — set each to **Maintain** (edit the linked set: add or remove cards via a search picker) or **Confirm** (acknowledge the current links are correct). Applying a response syncs the relations on the card, recorded in its history like a normal relation change.

## [1.47.3] - 2026-06-26

### Fixed
- **Metamodel: custom self-relations are no longer blocked by the built-in "succeeds" relation.** Creating a self-referential relation type (e.g. Data Object → Data Object) failed with "a relation type already exists" for card types that ship a built-in successor relation — most types, including Application, IT Component and Data Object. The hidden successor relation is no longer counted toward the one-relation-per-pair rule, so you can add your own self-relation alongside it.

## [1.47.2] - 2026-06-25

### Fixed
- **Inventory: applying a saved view keeps you on the Views tab.** Clicking a saved view in the sidebar no longer jumps back to the Filters tab, so you can switch between views in quick succession without losing your place.

## [1.47.1] - 2026-06-25

### Fixed
- **Inventory: relationship filters no longer linger after switching card type.** Setting a relationship filter for one card type and then switching to another type left the now-irrelevant filter active in the background, silently emptying the result list. Switching the selected card type now clears the type-specific relationship (and subtype/attribute) filters.

## [1.47.0] - 2026-06-25

### Added
- **Arabic (العربية) language support, with right-to-left layout.** Arabic is now selectable as an interface language in the user menu and in **Admin → Settings → Languages**. The whole UI — navigation, forms, dialogs and menus — mirrors to right-to-left when Arabic is active, and the documentation site gains an Arabic entry in its language switcher.
- **Fully translated Arabic user manual.** Every documentation page is now available in Arabic, with Arabic full-text search enabled.

## [1.46.1] - 2026-06-25

### Changed
- **Stakeholder picker: finish the "Invite" → "Add" wording.** The inline new-user form that opens from the Stakeholders picker now reads **Add new user** with an **Add user** button (previously "Invite new user" / "Invite & add"), and the success/error toasts say "added" instead of "invited" — matching the picker option renamed earlier. The optional "Send invitation email" toggle keeps its wording, since it still controls whether an invitation email is sent.

## [1.46.0] - 2026-06-25

### Added
- **Inventory filters: an "(empty)" option to find cards with no value.** The Subtype, Lifecycle, Tags, Relationships, and single/multi-select custom-attribute filters each now offer an **(empty)** entry. Selecting it lists only the cards that have no value set for that field — for example every card with no lifecycle — without having to positively select every other value. It combines with normal values (matches either) and across filters (matches all).

## [1.45.3] - 2026-06-25

### Fixed
- **Card relations: the attribute ("label") edit icon only shows when a relationship actually has subtypes.** The small edit icon on a relation row — and the inline "Add relation" details box and the diagram relation picker's details box — now appear only when the relation type defines selectable subtype options, instead of for any relation type that merely declares an (empty) attribute. This removes a confusing icon that opened an editor with nothing to choose.

## [1.45.2] - 2026-06-25

### Changed
- **Stakeholder picker: "Add a new user" instead of "Invite".** The card Stakeholders picker's option for a not-yet-existing user now reads "Add a new user" / "Add «email» as a new user" rather than "Invite…", since a user can be added without an invitation email being sent.

## [1.45.1] - 2026-06-24

### Fixed
- **GRC → Compliance: disabled regulations no longer clutter the regulation tabs.** A regulation you disable under Profile → Metamodel → Regulations is now hidden from the Compliance tab's regulation slider when it has no findings. Disabled regulations that still have findings stay visible (muted) so historical data remains auditable.

## [1.45.0] - 2026-06-24

### Added
- **Workspace transfer (Admin → Settings → Workspace Transfer).** Export an entire workspace to a single `.zip` bundle, then import it into another instance to promote a local setup to Prod. The bundle covers the metamodel, all configuration and settings, users, the full card inventory and relations, and module data — stakeholders, comments, documents, todos, file attachments, diagrams, BPM, PPM, the GRC risk register, ADRs/SoAWs, saved views, and surveys. Importing shows a dry-run preview first and then upserts idempotently (re-importing is safe). Secrets (SMTP, SSO, and AI credentials) are never exported and must be re-entered on the target.

## [1.44.6] - 2026-06-24

### Fixed
- **Compliance tab: long requirement text now wraps instead of being cut off.** On a card's Compliance tab, the Requirement column truncated to a single line and pushed the table past the panel edge; requirement text now wraps within the column and stays inside the card.

## [1.44.5] - 2026-06-24

### Fixed
- **Custom subtypes now show their label, not their key, in dropdowns.** Subtype pickers on the Create Card dialog, inventory filters and mass-edit, web portals, and the initiative tree displayed the subtype's internal key for admin-added subtypes; they now show the configured label.

## [1.44.4] - 2026-06-23

### Fixed
- **EA Delivery: the Archived initiative filter no longer traps you on an empty screen.** Selecting the **Archived** status filter when there are no archived initiatives previously replaced the whole page — including the filter controls — with a "No initiatives found" message, leaving no way to switch back to Active (even after a refresh, since the filter is remembered). The status filter now stays visible and simply shows "No initiatives match the current filters", so you can switch back at any time.

## [1.44.3] - 2026-06-22

### Security
- **Updated `pydantic-settings` to 2.14.2** to clear advisory GHSA-4xgf-cpjx-pc3j (symlink traversal outside `secrets_dir`). Turbo EA reads its configuration from environment variables and does not use the affected file-secrets source, so deployed instances were not exposed — but the dependency floor is raised so rebuilt backend images always carry the patched release.

## [1.44.2] - 2026-06-19

### Fixed
- **Data no longer fails to load as easily when several browser tabs are open.** Each tab previously opened two long-lived real-time event connections, which exhausted the browser's per-host connection limit at around three tabs and stalled all further requests until a tab was closed. Each tab now shares a single real-time event connection instead of two, doubling the number of tabs that can stay open (and halving the connection load on the server).

## [1.44.1] - 2026-06-19

### Changed
- **Relation subtypes in portfolios are now scoped to the grouping.** Colouring and filtering by a relation's "type" value (e.g. Usage Type) is offered only while you group by the matching related card type, so irrelevant subtype controls no longer appear. When grouped that way, each card is coloured by — and filtered against — its relation to the specific group it sits under. Filtering "Owner" while grouped by Organization now shows, under each organisation, only the applications it owns (and hides organisations that own none), and an application that is a *User* of one organisation shows as User there instead of being mislabelled "Multiple" because it is owned by another.

## [1.44.0] - 2026-06-19

### Added
- **Color and filter portfolios by relation subtypes.** The Application Portfolio and Flexible Portfolio reports can now use a relation's "type" value (e.g. Usage Type Owner / User / Stakeholder on Organization→Application, or Support Type on Application→Business Capability) to colour the cards and as a filter. These appear under a clearly labelled **Relation Subtypes** group in the *Color by* dropdown and as their own filter row — and only show up when the selected card type actually has relations carrying such values. A card linked through several relations with differing values is shown in a neutral **Multiple** colour.

## [1.43.0] - 2026-06-18

### Added
- **Manage relation "type" values from the metamodel admin.** Admin → Metamodel → Relation Types now has a **Manage relation values** action on every relation. Use it to add your own values to a relation's "type" picker (e.g. add a new Usage Type beyond Owner / User / Stakeholder on Organization→Application), or to add a brand-new type picker to a relation that has none — including built-in relations. Built-in values are locked (they can't be renamed, recoloured, or deleted) but can be **hidden** per install so they no longer appear in the picker, and custom values are fully editable. The relation list shows a small badge with the number of type pickers each relation has.

### Changed
- **Clearer "type" icon on card relations.** A relation that carries a "type" value now shows a consistent tag icon instead of a double-arrow placeholder that looked like a flow-direction indicator. Hidden relation values no longer appear in the picker (an already-set value stays visible).
- **Card relations show all of their type values.** When a relation carries more than one "type" value (e.g. a Business Process → Application relation with both a usage and a criticality), the card now displays a chip for each instead of only the first.

### Removed
- **Removed duplicated assessment attributes from relations.** Functional Suitability (Application → Business Capability), Technical Suitability (Application → IT Component) and Resource Classification (IT Component → Tech Category) were defined both on the card and on the relation; the relation copies have been removed so these assessments live only on the card. They no longer appear as relation "type" values.
- **Removed Criticality from the Business Process → Application relation.** Criticality is a card-level attribute, not a relation type, so it no longer appears as a relation "type" value (the relation keeps its Usage type).

## [1.42.0] - 2026-06-18

### Added
- **Configurable archived-card retention.** Admin → Settings → General now has a **Data management** section where administrators set how long archived cards are kept before they are permanently deleted (previously a fixed 30 days). Setting the value to **0 days** keeps archived cards — and their full history — indefinitely, so phased-out applications can be retained for the record while staying hidden from inventory and reports. The hourly purge job re-reads the setting each cycle (no restart needed), and the archive banners and confirmation dialogs now show the configured period instead of a hardcoded "30 days".

## [1.41.5] - 2026-06-18

### Fixed
- **Organization→Application relations can now be tagged as Owner, User, or Stakeholder.** The built-in "uses" relation between an Organization and an Application has always supported a *Usage Type* attribute, but installs created before it was added kept an empty attribute set, so no picker appeared — and the selected value was never shown even where it did. A migration now backfills the Usage Type options on existing installs (without touching admin customisations), the chosen value is shown as a coloured chip on each relation, and it can be set when adding the relation. This lets you model an application *owned by* one Organization and *used by* others without creating a second relation type.
- **Relation-type creation/editing now reports errors instead of failing silently.** In Admin → Metamodel → Relation Types, a rejected create or edit (e.g. a duplicate key, or a second relation between the same two card types) previously did nothing visible — the dialog stayed open with no feedback. The error message is now shown in the dialog.

## [1.41.4] - 2026-06-17

### Added
- **More display currencies, including the Indonesian Rupiah (IDR).** Expanded the currency picker in Admin → Settings → General with a curated batch of widely-used ISO currencies: IDR, THB, MYR, PHP, VND, NZD, TWD, AED, SAR, ILS, QAR, CZK, HUF, RON, RUB, UAH, ARS, CLP, COP, EGP, NGN, PKR, and BDT. Amounts continue to format with the correct symbol and grouping automatically.

## [1.41.3] - 2026-06-16

### Security
- **Cleared five newly-disclosed frontend dependency advisories so `npm audit` is clean again (0 vulnerabilities).** Bumped `dompurify` to `^3.4.10` (direct dependency) to fix a cluster of XSS advisories affecting `IN_PLACE` / cross-realm sanitization and Trusted Types config (e.g. [GHSA-x4vx-rjvf-j5p4](https://github.com/advisories/GHSA-x4vx-rjvf-j5p4), [GHSA-r47g-fvhr-h676](https://github.com/advisories/GHSA-r47g-fvhr-h676)), and pinned four transitive packages via `overrides`: `markdown-it` ≥ 14.2.0 (quadratic-complexity DoS in the smartquotes rule, [GHSA-6v5v-wf23-fmfq](https://github.com/advisories/GHSA-6v5v-wf23-fmfq); pulled in by TipTap via `prosemirror-markdown`), `form-data` ≥ 4.0.6 (CRLF injection via unescaped multipart field names, [CVE-2025-7783](https://github.com/advisories/GHSA-fjxv-7rqg-78g4); dev-only, via `jsdom`), `js-yaml` ≥ 4.2.0 (quadratic-complexity DoS in merge-key handling; dev-only, via `@eslint/eslintrc`), and `@babel/core` ≥ 7.29.7 (arbitrary file read via `sourceMappingURL` comment, [GHSA-4x5r-pxfx-6jf8](https://github.com/advisories/GHSA-4x5r-pxfx-6jf8); dev-only). `dompurify` and `markdown-it` are used at runtime, so the full frontend build and the 1243-test suite were re-run and pass. Backend `pip-audit` was already clean. All bumps stay within their consumers' semver ranges (no major upgrades).

### Fixed
- **Edge nginx now survives backend/frontend container restarts without a manual `nginx` restart.** The bundled edge nginx proxied `/api/` and the SPA with a literal `proxy_pass http://backend:8000` / `http://frontend:8080`, which nginx resolves to an IP **once at startup** and caches for the life of the process — the `resolver` directive only re-resolves upstreams given as variables. So after `docker compose pull && up -d` recreated `backend`/`frontend` with new Docker IPs while the long-lived `nginx` container kept running, every proxied request returned **502** until nginx was restarted. Symptoms were a forced logout on refresh, a broken login-page logo, and a missing SSO button (all three are `/api` calls). The upstreams are now declared as variables (`set $backend_upstream …` / `set $frontend_upstream …`) and forwarded with `$request_uri`, so the existing `resolver 127.0.0.11 valid=30s` picks up new container IPs within 30 s automatically — the same pattern already used for the `/mcp/` upstream. **Requires rebuilding/repulling the `nginx` image to take effect.**

## [1.41.2] - 2026-06-14

### Security
- **Bumped the bundled `esbuild` to ≥ 0.28.1** to clear two GitHub/Dependabot advisories affecting the build toolchain: missing binary-integrity verification in the Deno module enabling RCE via `NPM_CONFIG_REGISTRY` ([GHSA-gv7w-rqvm-qjhr](https://github.com/advisories/GHSA-gv7w-rqvm-qjhr)) and a dev-server arbitrary file read on Windows ([GHSA-g7r4-m6w7-qqqr](https://github.com/advisories/GHSA-g7r4-m6w7-qqqr)). Both are build/dev-time only and do not affect the production runtime. The patched esbuild is incompatible with Vite 6, so Vite was upgraded to `^7.3.5` (with `@vitejs/plugin-react` `^4.7.0`); `npm audit` is now clean (0 vulnerabilities) and the full frontend build + test suite pass. Note: Vite 7's default build target moves to `baseline-widely-available` (modern evergreen browsers).

### Fixed
- **Custom favicon now applies on iOS.** The Apple touch icon link in the page head was hardcoded to the bundled default `/favicon.png`, so iOS Safari (tab, bookmark, and Home Screen icons) ignored an admin-uploaded custom favicon. It now resolves through the same dynamic `/api/v1/settings/favicon` endpoint as the standard browser-tab favicon. Note: iOS caches the Home Screen icon aggressively, so a site already added to the Home Screen may need to be removed and re-added once to pick up the new icon.

## [1.41.1] - 2026-06-11

### Fixed
- **Manual `workflow_dispatch` republishes of the GHCR images now retag `:latest`.** The `docker-publish.yml` workflow uses `docker/metadata-action`'s `flavor: latest=auto`, which only retags `:latest` on push-to-default-branch and semver-tag events — NOT on `workflow_dispatch`. That meant manual rebuilds triggered to pick up fresh Alpine apk patches (the common pattern for clearing transient base-image OpenSSL CVEs surfaced by the daily Trivy scan) silently published the patched layers under `:main` / `:sha-XXX` while `:latest` — which `docker-compose.yml` and the daily security-scan workflow both consume — kept pointing at the previous unpatched merge. Two `type=raw` entries now additionally tag `:latest` when the workflow fires on `workflow_dispatch` from `main` or on the weekly `schedule`. No effect on regular merges to main (those still tag `:latest` via `latest=auto`).

## [1.41.0] - 2026-06-01

### Added
- **Azure Hosted OpenAI as a first-class AI provider.** Admins can now select **Azure Hosted OpenAI** alongside Ollama, OpenAI-compatible, and Anthropic Claude in `/admin/settings?tab=ai`. Azure's distinctive shape — deployment name embedded in the URL, `api-key` header instead of `Authorization: Bearer`, mandatory `api-version` query parameter — is implemented as a dedicated dispatch branch in `call_llm()` rather than overloaded under the generic OpenAI flag. The payload matches `_call_openai_compatible` exactly (`temperature: 0.1`, `response_format: {"type": "json_object"}`) so suggestion quality stays consistent across providers. A new **API Version** field appears in the admin UI when Azure is selected, defaulting to `2025-01-01`. **Test Connection** does a 1-token probe call against the configured deployment (Azure has no `/models` endpoint) with friendly mapping for 401 (invalid key) and 404 (deployment not found). Strings translated across all 8 locales. Original work contributed by @kanika2885 in [#641](https://github.com/vincentmakes/turbo-ea/pull/641).

## [1.40.0] - 2026-06-09

### Added
- **Card-type icons on diagram shapes.** Cards placed on a DrawIO diagram now show their card-type icon as a small white glyph in the top-left corner of the shape, in addition to the type colour. Following [#638](https://github.com/vincentmakes/turbo-ea/discussions/638), this gives a second, non-colour cue for a card's type — improving accessibility for colour-blind users. The icon is baked into the shape, so dragging, copying, or exporting it moves the icon with it. The icon set matches the metamodel icon picker, so custom card-type icons appear too. The icon is added to cards inserted from now on; cards already on an older diagram can be upgraded in one click with the new **Apply card-type icons** button in the diagram editor toolbar.

## [1.39.1] - 2026-06-03

### Security
- **Updated `react-router-dom` to 7.16.0** to remediate three advisories affecting the bundled 7.13.0: a client-side XSS in the unstable RSC redirect API ([GHSA-8646-j5j9-6r62](https://github.com/advisories/GHSA-8646-j5j9-6r62), CVSS 8.0), an unauthenticated RCE via the vendored turbo-stream deserialiser ([GHSA-49rj-9fvp-4h2h](https://github.com/advisories/GHSA-49rj-9fvp-4h2h)), and a protocol-relative open redirect ([GHSA-2j2x-hqr9-3h42](https://github.com/advisories/GHSA-2j2x-hqr9-3h42)). The bump stays within the v7 line and is API-compatible.
- **Patched transitive dev dependencies** `ws` ([GHSA-58qx-3vcg-4xpx](https://github.com/advisories/GHSA-58qx-3vcg-4xpx), uninitialized memory disclosure) and `brace-expansion` ([GHSA-f886-m6hf-6m8v](https://github.com/advisories/GHSA-f886-m6hf-6m8v), ReDoS), clearing all remaining `npm audit` findings (0 vulnerabilities).

## [1.39.0] - 2026-06-03

### Added
- **Move fields between sections in the card layout editor.** Each field in a card type's layout now has a **move** action (next to edit and delete) that relocates it to any other section in one click, keeping its configuration. Previously fields could only be dragged within their own section, making it tedious to reorganise a type's layout (for example, moving fields into the new Application **Assessment** section).

### Changed
- **Application cards separate facts from assessments.** The Application card's attributes used to mix objective facts and subjective ratings in a single "Application Information" section. Following [#632](https://github.com/vincentmakes/turbo-ea/discussions/632), the four rating fields — Business Criticality, Functional Suitability, Technical Suitability, and TIME Model — now live in a dedicated **Assessment** section, leaving Hosting Type, Commercial Application, and Has AI Features in **Application Information** (Cost & Ownership is unchanged). This mirrors how Business Capability cards already split facts from their assessment. Existing installs are migrated automatically; admin-customised Application layouts are left untouched.

## [1.38.0] - 2026-06-02

### Added
- **Tunable data quality.** The card-type editor is now organised into tabs — Main, Relations, Stakeholder roles, and Data quality (translations remain on the header icon). The new **Data quality** tab puts every factor that feeds the data-quality score in one place: each field plus the four built-in contributors (Description, Lifecycle, mandatory Relations, mandatory Tags). Each one has a simple four-tier importance slider that also shows the underlying number — **Ignore (0)** drops it from the score, **Normal (1)**, **Important (2)**, and **Critical (3)** make it count progressively more — replacing the old unlabeled per-field weight box. A score-composition bar shows each factor's share of the maximum at a glance, and field rows in the layout editor carry a small tier badge. You can, for example, set Lifecycle to *Ignore* so cards that legitimately have no dates aren't penalised. Changing any importance immediately re-scores every existing card of that type — no need to re-save each one.

### Fixed
- **New custom fields no longer silently ignored by data quality.** A field added to a card type used to default to a weight of 0, which quietly excluded it from the completeness score until an admin noticed the obscure weight box and bumped it. New fields now default to "Normal" and count toward data quality as expected.

## [1.37.0] - 2026-06-02

### Added
- **Admin role impersonation.** Admins with the new `admin.impersonate` permission can now temporarily view the app as a different role (member, viewer, bpm_admin, or any custom role). Open the **View as role…** entry in the user menu, pick a role, and the entire UI + backend permission surface immediately behaves as if you had that role — no need to spin up a test account. A persistent yellow banner at the top of every page shows which role you're acting as and offers a one-click **Stop**. The impersonation lives in the JWT only — your real account is never modified — and every event emitted during the session is audit-stamped with your real user id and the impersonated role key, so reviewers can later answer "who, really, performed this action?".

### Fixed
- **Admin menu is now hidden from non-admin users.** Members and viewers were seeing the **Admin** dropdown in the top navigation even though they couldn't actually save changes — the underlying API calls were correctly rejected, but the menu chrome was confusing. The Settings entry was previously visible to anyone holding `eol.manage`, `web_portals.manage`, `servicenow.manage`, or `turbolens.manage`; it now requires `admin.settings` like the other admin entries, so the entire Admin section disappears for users without a genuine `admin.*` permission. Direct `/admin/*` URLs are also gated server-side-style at the route level — typing one into the address bar lands non-permitted users on an **Access denied** page instead of loading the admin screen.

## [1.36.0] - 2026-05-29

### Fixed
- **Filled in missing UI translations across all languages.** A large backlog of interface strings — concentrated in the Card Detail archive/delete/restore dialogs, the Admin settings / SSO / ServiceNow / compliance screens, EA Delivery, reports, and BPM/PPM — had only ever been written in English and fell back to English in German, French, Spanish, Italian, Portuguese, Chinese, Russian, and Danish. All of these are now properly translated (~530 strings), so switching the interface language no longer leaves stray English labels. Brand names, acronyms, and standard/regulation names (e.g. GDPR, ISO 27001) are intentionally left untranslated.

## [1.35.0] - 2026-05-29

### Added
- **Risk Register Excel import.** The Risk Register now has an **Import** button alongside Export. Download a starter `.xlsx` template, fill in one risk per row, and upload it to create risks in bulk. Owners are matched by email and affected cards by exact name on a best-effort basis (unmatched values are skipped with a non-blocking warning), and a server-side dry-run preview shows exactly what will be created — including any per-row errors and how many rows will be skipped — before anything is written. Rows whose reference already matches an existing risk are skipped (the importer never updates existing risks, so re-importing a previously exported register is idempotent); every other row creates a brand-new risk. Fulfills [#586](https://github.com/vincentmakes/turbo-ea/discussions/586).

## [1.34.0] - 2026-05-29

### Added
- **Recurring todos on cards.** When adding a todo to a card you can now switch on "Repeats" and choose a cadence (every N days / weeks / months / years) — ideal for regular activities like "have this card reviewed every 6 months". Completing a recurring todo automatically spawns the next occurrence on the calendar-correct due date. Far-future occurrences stay quietly "scheduled" (hidden from your open list and the nav badge, no notification) until a configurable lead-time window opens, then surface as a normal todo; you can also activate one early. The Tasks page gains an **Upcoming** filter so you can always see your scheduled recurring pipeline. Reuses the recurrence engine built for risk mitigation tasks. Fulfills [#588](https://github.com/vincentmakes/turbo-ea/discussions/588).

### Fixed
- **Todo nav badge now counts only todos assigned to you.** Previously it also counted open todos you created for other people, inflating the number above what your Tasks list actually shows. The badge now matches the dashboard's open-todos list and the "Assigned to me" tab.

## [1.33.0] - 2026-05-28

### Added
- **"New activity" dot on Card Detail tabs.** When you revisit a card, tabs whose data has changed since your first visit now carry a small dot next to the label, so you can tell at a glance whether Comments, Stakeholders, Resources, Risks, or the Card tab itself has anything new. The dot is suppressed on first-ever visits to a card (nothing is "new" if you've never looked before), suppressed for events you authored yourself (your own changes never dot themselves), and stays visible for the entire visit — including on the Card tab you land on — only clearing on the *next* visit after you've actually been there. Fully client-side — a per-card first-visit baseline and per-tab "last seen" timestamps live in `localStorage`, flushed on unmount / `beforeunload`, capped to the 200 most-recently-opened cards via LRU eviction — and re-uses the existing `GET /cards/{id}/history` endpoint without any backend or schema changes. The History tab itself is intentionally never dotted (it's the audit log of everything). Fulfills [#607](https://github.com/vincentmakes/turbo-ea/discussions/607).

## [1.32.0] - 2026-05-28

### Added
- **Admin setting to disable card file uploads.** A new **File uploads** toggle in **Admin → Settings → Modules** lets administrators turn off the binary-file upload feature on cards for tenants that prefer to keep documents in an external DMS (SharePoint, Confluence, …) and link to them by URL. When disabled, the **Upload File** button and dialog disappear from the Card Detail → Resources tab and `POST /cards/{id}/file-attachments` returns HTTP 403; existing attachments stay visible and downloadable so admins can clean up, and URL document links continue to work unchanged. The flag ships **on** for existing installs and is stored in `app_settings.general_settings.fileUploadsEnabled`; exposed via `GET/PATCH /settings/file-uploads-enabled` and `GET /settings/bootstrap`.

## [1.31.0] - 2026-05-28

### Added
- **Danish (Dansk) locale across UI, metamodel, and documentation.** Adds `da` as the ninth supported language. Frontend i18n carries Danish translations for all 14 namespaces (admin, auth, bpm, cards, common, delivery, diagrams, grc, inventory, nav, notifications, ppm, reports, validation); the built-in metamodel seed (`seed.py`) gets Danish strings on every card type, subtype, field, section, option, and relation type / reverse label; the backend's enabled-locales allow-list (`settings.py`) accepts `da`; and the MkDocs user manual builds a full `/da/` site with translated nav, glossary, getting-started, beginners-guide, guide/, admin/, and reference/ pages. Existing installs see Danish appear in the locale picker on next deploy without a backfill migration — the seed-only metamodel translations are additive and fall back to English for any drift. Screenshots remain English in this pass.

## [1.30.6] - 2026-05-28

### Fixed
- **Inventory filter sidebar now shows card types added after the page was loaded.** Importing a snapshot via the migration importer (or any flow that creates a new card / relation type via the admin) landed the new rows in the backend metamodel but the in-memory snapshot cached by `useMetamodel` was never invalidated — so the Inventory page's filter sidebar (and CreateCardDialog, report axes, every other consumer) silently kept showing the old built-in list until the user did a hard browser refresh. `MigrationAdmin` now drops the cached snapshot via a new top-level `invalidateCache()` export on `useMetamodel`, and the hook broadcasts the fresh snapshot to every mounted consumer in the same tick — no remount required. The same broadcast retroactively improves `MetamodelAdmin`'s existing `refresh()` call (manually re-categorizing an imported type to a standard EA layer now also flows live).
- **Migration importer no longer crashes when a source export contains a relation type whose native name exceeds 100 characters.** The bug surfaced as a `StringDataRightTruncationError` against `value too long for type character varying(100)` and aborted the whole import — first in the staging layer, then (once staging was fixed) in the apply layer. Three columns doubled as catch-alls for free-form source-derived type keys but were still sized for short TEA-controlled keys: `staged_records.card_type_key` (migration 097), and `relation_types.key` / `relation_types.label` / `relation_types.reverse_label` / `relations.type` (migration 098). All are now `TEXT`, mirroring the precedent set by migration 095 for `source_id`. Source-agnostic — every current and future migration adapter (LeanIX today; Ardoq, HOPEX, BiZZdesign, Avolution Abacus, …) inherits the headroom without touching adapter code. Card-type-key columns elsewhere stay at `VARCHAR(100)` because adapters always map source card types to short TEA-controlled keys via `TYPE_MAPPING`.

## [1.30.5] - 2026-05-28

### Fixed
- **GRC → Decisions: Title field in the *Add new Decision* dialog no longer clears on every keystroke.** Opening the create-ADR dialog from the GRC Governance panel made it impossible to enter a title — each keystroke was immediately wiped. The dialog's reset-on-open `useEffect` had `preLinkedCards` in its dependency array, and `DecisionsPanel` (the only caller that doesn't pass that prop) hit the default `= []`, which produced a fresh array on every parent render. Each keystroke re-rendered the parent, the new `[]` looked like a changed dep, and the effect re-fired `setTitle("")`. The dep array now reads `[open]` only, so the reset fires once per open-transition as intended. Fixes [#618](https://github.com/vincentmakes/turbo-ea/issues/618).

## [1.30.4] - 2026-05-26

### Changed
- **Migration "Map imported fields" tab now reads the auto-mapped column list from the source adapter.** The info banner at the top of the metamodel-field tab used to enumerate LeanIX-specific column names (`displayName`, `qualitySeal`, …) directly in the React tree. Future Ardoq / HOPEX / BiZZdesign adapters would have had to either ship those LeanIX names or carry a frontend patch. The list now lives on each `MigrationSource` adapter as an `auto_mapped_columns: tuple[tuple[str, str], ...]` table and is returned by `GET /migration/{id}/field-mappings`, so the frontend renders whatever the adapter declares. LeanIX continues to declare the same eight columns as before — no behavioural change for existing users.
- **User-manual migration page brought in sync with the new admin UI.** The "Platform migration" page (`docs/admin/migration.md` plus all 7 locale variants) now documents the per-tab filter pills, the resolved card-name column on the Cards tab, the conflict-reason text in the Note column, the per-field mapping selector (with the four outcomes: new custom field / map to TEA field / map to lifecycle phase / skip), the read-only "auto-mapped core columns" banner, the pre-apply conflict warning + confirmation dialog, the dedicated `conflicts` chip in the post-apply result, and the LeanIX Full Snapshot vs GraphQL CSV email-delimiter behaviour. Text-only update — screenshots stay deferred until the screenshot script is re-run as a batch.

## [1.30.3] - 2026-05-26

### Changed
- **Multi-select fields on Card Detail are now obvious to use.** The previous editor opened a plain dropdown with no indication that multiple values could be chosen, no marker on already-selected options, and chips that couldn't be removed without re-opening the dropdown. Each option in the dropdown now shows a checkbox (so multi-select is visually obvious and currently-picked options are flagged), the selected-value chips on the closed control are coloured per the option's metamodel color and carry a delete (✕) button so a value can be removed in one click without re-opening the menu, and an empty editor shows a "Select one or more…" hint instead of a blank box. New i18n key `common:labels.selectMultiple` added in all 8 supported locales.

## [1.30.2] - 2026-05-26

### Fixed
- **Picking a color in the metamodel field editor no longer locks the main Save button.** When adding a Multiple Select field, clicking **Save** inside the per-option color picker could leave the surrounding "Add field" dialog's main Save button greyed out — making it impossible to commit the new field. The shared `ColorPicker` component's internal Save / Cancel buttons now explicitly carry `type="button"` (pinned against HTML's `type="submit"` default) and the click handlers call `preventDefault()` + `stopPropagation()` before mutating state, so the click is fully scoped to "set the color and close the popover" and cannot leak to the parent dialog. The same isolation also applies to clicks on recent-color swatches and on the trigger swatch itself. Saving a color now does just that — save a color. Fixes the second issue raised on [#611](https://github.com/vincentmakes/turbo-ea/issues/611).

## [1.30.1] - 2026-05-26

### Fixed
- **Custom select-field options now show the label, not the key.** When an admin added a new `single_select` or `multiple_select` field via the metamodel admin UI, the rendered chips on cards, in the inventory grid, in the inventory filter sidebar, on the create-card dialog, on public web portals, and in survey responses all displayed the option's internal `key` instead of the user-entered `label`. The shared `useResolveLabel` helper was being called with `opt.key` as the fallback, but admin-created options carry no `translations` map — so the fallback was always returned. Every render site now uses `opt.label || opt.key` as the fallback. The inventory grid additionally gained a `cellRenderer` for `multiple_select` columns, which used to fall through to the default value-getter and render the raw array of keys. Fixes [#611](https://github.com/vincentmakes/turbo-ea/issues/611).

## [1.30.0] - 2026-05-26

### Added
- **Map imported fields to existing Turbo EA fields during platform migration.** The migration detail dialog now shows a "Map imported fields" panel after parsing a snapshot. For every source-platform custom field, the admin can pick a target Turbo EA built-in field (e.g. route LeanIX's `criticality` onto the `Application` card's `businessCriticality`) — or mark it as "do not import" — instead of always landing the value as a brand-new attribute under the synthetic "Imported from …" section. The dropdown also exposes the five standard **lifecycle phases** (`plan`, `phaseIn`, `active`, `phaseOut`, `endOfLife`) as targets, so a LeanIX custom date column like `lxVendorLifecycle:endOfLife` can be routed onto the card's standard lifecycle slot — with the value auto-coerced to `YYYY-MM-DD` (strips the `T00:00:00` suffix that LeanIX writes for datetime cells; unparseable values are dropped so they don't corrupt the lifecycle map). New `GET`/`PUT /migration/{id}/field-mappings` endpoints back the panel; the apply pipeline rewrites attribute keys per the mapping and skips materialising the metamodel field when an admin remapped it onto an existing target.

### Fixed
- **LeanIX subscriptions now split correctly on the Full Snapshot export.** LeanIX's "Administration → Export → Full Snapshot" delimits emails inside `subscriptions:<RoleType>[:<RoleName>]` cells with `;`, while the GraphQL CSV export uses `,`. The parser only handled `,`, so a cell like `john.doe@example.com;jane.doe@example.com` landed as one bogus user with that combined string as its email. The splitter now accepts either delimiter, and the staging pass refuses to create users whose email is malformed (no `@`, or an unsplit delimiter slipped through) — those rows surface as `conflict` in the preview so the admin can fix the source export instead of getting a broken account.

## [1.29.3] - 2026-05-26

### Fixed
- **Pinning the dashboard's Admin tab now persists.** Clicking the pin icon on the Admin tab used to silently fail with a `422 Unprocessable Entity` because the backend's `PATCH /users/me/ui-preferences` validator only accepted `"overview"` and `"workspace"` — `"admin"` was never added when the Admin tab shipped in [#528](https://github.com/vincentmakes/turbo-ea/pull/528). The frontend swallowed the error in an empty `catch {}`, so the user got no feedback. The validator now accepts all three tabs, and the failure path logs to the console instead of being silent. Fixes [#606](https://github.com/vincentmakes/turbo-ea/issues/606).

### Security
- **Pinned away from `fastapi 0.136.3` (MAL-2026-4750).** Upstream silently added an undocumented `fastar` dependency to fastapi's `[standard]` optional-deps group — a typosquat-shaped namespace-abuse vector that gives whoever controls `fastar` on PyPI code execution at install time on every fresh `pip install "fastapi[standard]"`. Turbo EA's backend uses `fastapi[standard]` indirectly via `uvicorn[standard]` / dev tooling, so the safest move is to cap the dep. `backend/pyproject.toml` now reads `fastapi>=0.115.0,!=0.136.3`; pip resolves to `0.136.1` (last clean release). Will be re-evaluated when a clean upstream version ships.

## [1.29.2] - 2026-05-25

### Fixed
- **LeanIX import no longer fails on large tenant exports.** Composite staging ids built from a fact sheet uuid plus a long role name, email, or document name (subscriptions, documents, tag groups) used to overflow the 255-char `source_id` column and abort the parse job with a `value too long for type character varying(255)` error. The migration staging tables now use `TEXT` columns, so any future source adapter (Ardoq, HOPEX, BiZZdesign, …) inherits the headroom without revisiting the schema. Fixes [#599](https://github.com/vincentmakes/turbo-ea/issues/599).

## [1.29.1] - 2026-05-25

### Security
- **Pinned the `frontend` and `nginx` (edge) images past CVE-2026-42945 ("NGINX Rift").** The previously-unpinned `FROM nginx:alpine` lines in `Dockerfile` resolved to whatever the moving tag pointed at, which today is still nginx 1.30.0 — vulnerable to a critical heap buffer overflow in `ngx_http_rewrite_module` disclosed and actively exploited in May 2026. Both stages now pin to `nginx:1.30.1-alpine`, the upstream stable-branch fix. Turbo EA's stock nginx configs (`nginx/default.conf`, `frontend/nginx.conf`) don't use the `rewrite` / `if` / `set` directives that trigger the bug, so a deployed stock install was not directly exposed — but the vulnerable binary was still shipped, and one config edit away from being reachable. Patch-only, no behavioural change.
- **Closed the detection gap that let "NGINX Rift" slip past CI in the first place.** Three additive changes to the security pipeline:
  - **Dependabot now tracks Docker base images** (`.github/dependabot.yml`). When upstream ships a patched nginx / python / postgres / node / alpine-git tag, Dependabot opens a security PR automatically — same security-only strategy already used for `pip` and `npm`.
  - **Trivy is now blocking on CRITICAL findings** in `.github/workflows/docker-publish.yml`. A new gate step fails the publish on any unallowlisted CRITICAL CVE; the existing HIGH + CRITICAL scan stays as observe-only and continues feeding the Security tab. HIGH will be flipped to blocking once the existing backlog is drained.
  - **New daily scan of published `:latest` manifests** (`.github/workflows/security-scan-published.yml`). Re-scans the live GHCR images every day at 06:00 UTC so CVEs disclosed *after* the last image build no longer go unnoticed during code-quiet weeks. Also surfaces unfixed advisories (`ignore-unfixed: false`) for early warning before upstream patches land.
- **Added Docker Scout as a second-opinion scanner** alongside Trivy in both the publish and daily-scan workflows. Different vuln DB, different blind spots — findings flow to the Security tab under a separate SARIF category so duplicate CVEs are clearly de-duped. Observe-only initially (`exit-code: false`); will be flipped to blocking once the overlap with Trivy is characterised.

## [1.29.0] - 2026-05-23

### Added
- **AI agents can now safely write to your EA inventory at scale, with full undo.** The MCP server gains a complete audit + safety stack so an AI assistant (Claude Desktop, custom connector) can act on the IT landscape without becoming a liability:
  - Every write opens a **mutation batch** — a stable audit handle that ties together every card, relation, comment, diagram, ADR, risk and stakeholder change a single AI call made. Admins (and the agent itself, via the new `get_change_history` tool) can reconstruct the full per-event diff of a commit from one id.
  - Large commits (>20 rows by default) require a **confirmation token** issued by the prior dry-run. The agent must show you the preview, you decide whether to commit, then the token is echoed back. The token expires after 15 minutes so a stale preview cannot be replayed silently hours later.
  - **One-click rollback.** A new `rollback_batch` tool reverses an entire batch — deleted cards come back, updated fields restore their old values, created relations are removed. Refuses if a later batch touched the same entities (with a clear conflict list); admins can `force=true` to override. The rollback is itself audited, so the timeline shows the full causal chain rather than erasing history.
  - **Stricter writes optional.** AI tools can ask the backend to reject unknown attribute keys instead of silently storing them, so an LLM that hallucinates a field name surfaces an actionable error with the valid key list instead of writing data that never renders in the UI.
- **Eleven new things AI assistants can do on your behalf** (all default to a dry-run preview):
  - **Update many cards in one call** with a clear before/after diff per row.
  - **Archive cards (soft delete)** with a per-card cascade preview so you can see the blast radius (orphaned relations, cascaded children) before committing. Hard delete is intentionally not exposed.
  - **Create / update / sign Architecture Decision Records.**
  - **Create / update Risk Register entries**, optionally linking them to the affected cards.
  - **Move a card through approval or lifecycle phase** (Draft → Approved, Active → Phasing Out, etc.).
  - **Post a comment on a card** as a non-destructive way for the agent to leave a reviewable note.
  - **"What breaks if I retire this app?"** — a new impact-analysis tool walks the relation graph up to three hops out and returns the dependent apps, interfaces, data objects and processes grouped by depth.
  - **Create Statement of Architecture Work** documents.
  - **Assign or remove stakeholders** in bulk.
  - **List, view and update DrawIO diagrams.**
- **Graceful "click to finish" workflow for restricted actions.** When an AI assistant tries to sign an ADR, approve a card, or sign a SoAW but the user it's acting as doesn't have permission, the tool no longer errors. Instead it returns a deep-link to the right Turbo EA page (`/ea-delivery/adr/{id}?action=sign`, `/cards/{id}?tab=approval`, `/ea-delivery/soaw/{id}?action=sign`) where a single click opens the matching dialog ready to sign — exactly mirroring the existing draft → submit → approve pattern used for BPMN diagrams.
- **`PATCH /cards/bulk` now supports `dry_run`** and returns a per-row before/after diff (mirrors the existing `POST /cards/bulk-create` behaviour). Used by the new `update_cards_bulk` MCP tool but also available to anyone calling the REST API directly.
- **Admin → Settings → Audit log.** New admin tab renders the mutation-batch ledger: every recent batch with its actor, tool, origin (`mcp` / `web` / `api`), status, and an expandable per-event diff. AI-driven batches are highlighted; web-UI / API batches are listed alongside for context. Each committed batch carries a **Roll back** button that opens a confirm dialog showing the inverse-op plan + any unsupported events; if a later batch touched the same entities, the dialog surfaces the conflict list and offers a `force` toggle. Replaces the previous "query the API directly" workflow for inspecting and reversing MCP-driven writes. **Auto-batches for non-MCP writes**: `event_bus.publish` lazy-creates a mutation batch on the first event of any request that didn't open one (web UI, direct API), so every mutating write — not just MCP — lands in the audit log with the same actor / origin / tool / event metadata. MCP requests are unaffected (their wrapper always opens an explicit batch).
- **Audit trail picks up two new signals.** Every event in the audit log can now be filtered by **batch id** (which call changed this?) and **origin** (`mcp` / `web` / `api`) so admins can see, at a glance, which writes came from an AI agent vs the web UI vs a direct API integration. Available via `GET /api/v1/mutation-batches`. Endpoint paginates with the standard `{items, total, page, page_size}` envelope (default page size 50, max 200).
- **Audit-log retention** keeps the most recent 15 days of mutation batches. An hourly background loop purges anything older — events under purged batches keep their rows (the per-card History tab is unaffected), the batch handle just goes away. Tune via the new `MUTATION_BATCH_RETENTION_DAYS` env var.
- **Audit-log skiplist** keeps the log signal-dense. `notification.*` publishes (which fire once per recipient per relevant write) no longer auto-create batches — the underlying card/relation/ADR write that triggered them is already captured. Reserved `kpi.*` and `event.stream.*` for future per-user UI-state events.
- **Audit-log table** now paginates on the server side with an MUI `Pagination` footer and a Per-page selector (25 / 50 / 100 / 200). Toolbar shows "showing X–Y of Z" and a 15-day retention chip; both surface the new behaviour without admins having to ask.

### Changed
- **MCP tool annotations.** All 47 MCP tools now declare whether they're read-only, destructive, or idempotent. MCP clients (Claude Desktop, Inspector, custom UIs) use these hints to surface destructive actions with appropriate UI treatment.
- **Three new env vars** (all optional, sensible defaults): `MCP_BATCH_CONFIRMATION_THRESHOLD` (default 20), `MCP_REQUIRE_DRYRUN_FIRST` (default true), and the existing `MCP_WRITES_ENABLED` kill switch now disables all 16 write tools (was 5).

## [1.28.0] - 2026-05-23

### Changed
- **Platform-migration importer is now source-pluggable.** The LeanIX-only importer was refactored into a pluggable adapter pattern so additional source platforms (Ardoq, Mega HOPEX, BiZZdesign, Avolution Abacus, …) slot in as self-contained modules without schema churn or pipeline rewrites. The upload dialog now exposes a **Source platform** picker (single option today — SAP LeanIX — populated from a new `GET /api/v1/migration/sources` endpoint). DB tables renamed to source-neutral names (`migrations`, `staged_records`, `migration_identity_map`) with a new `source_type` discriminator column; identity-map uniqueness widened to `(source_id, entity_kind, source_type)` so the same external id can legitimately exist across sources. HTTP routes moved from `/migration/leanix/*` to `/migration/*` with `source_key` carried on the upload form. The `admin.migrate` permission and end-to-end behaviour for LeanIX imports are unchanged. CLAUDE.md documents the adapter contract and the step-by-step "adding a new source platform" recipe under a new **Platform Migration Conventions** section.

## [1.27.0] - 2026-05-23

### Added
- **MCP artifact upload.** The MCP server now ships five write tools so AI agents can turn artifacts they have in context (spreadsheets, BPMN XML, DrawIO XML, freeform documents, images) into Turbo EA cards, relations and diagrams: `create_cards_bulk`, `resolve_card_refs`, `upsert_relations_bulk`, `create_diagram`, and `import_bpmn` (find-or-create the BusinessProcess card, then save the BPMN diagram). Every write tool defaults to `dry_run=True` — the backend runs every validator and resolver, then rolls back so the agent can show the user a preview before committing. Permissions are enforced server-side via the existing JWT pass-through (`inventory.create`, `relations.manage`, `diagrams.manage`, `bpm.edit`).
- **MCP write-tool guardrails.** Defense in depth on top of dry-run. Per-call size caps (`MCP_MAX_CARDS_PER_CALL=200`, `MCP_MAX_RELATIONS_PER_CALL=500` by default) reject oversized batches before they reach the backend. `upsert_relations_bulk` refuses `action: "delete"` ops by default — flip `MCP_ALLOW_RELATION_DELETE=true` to opt in. A `MCP_WRITES_ENABLED=false` kill switch disables all five write tools without a code redeploy. Every MCP-driven backend request carries an `X-Turbo-EA-Origin: mcp` header that is mirrored into the audit-log payload as `origin: "mcp"`, so admins can filter AI-agent writes out of the timeline separately from web-UI actions.

### Changed
- `POST /cards/bulk-create`, `POST /relations/bulk`, and `PUT /bpm/processes/{id}/diagram` accept an optional `dry_run: bool = false` field; when true, the handler validates and reports the would-be outcome, then rolls back. Event-bus publishes are gated on `not dry_run`.

## [1.26.2] - 2026-05-23

### Fixed
- **SSO login no longer blocked by Cloudflare-fronted OIDC providers.** The JWKS fetch used during id_token verification now sends an explicit `User-Agent` header instead of the stdlib `Python-urllib/x.y` default, which was being 403'd by Cloudflare Bot Fight Mode and similar WAFs in front of providers like Authentik. Token exchange succeeded but signature verification failed with `HTTP Error 403: Forbidden` from the JWKS endpoint; sign-in now completes against the same providers.

## [1.26.1] - 2026-05-22

### Added
- **One-click «Observe this card».** A new toggle in the card-detail More Actions (⋮) menu lets any user with view access on a card add themselves as Observer in a single click — no more tab → Add Stakeholder → search-for-yourself. The menu item only appears when the card type defines an active Observer role, and toggling off cleanly removes the stakeholder row. Carved out from the regular create-stakeholder flow so even viewers without `stakeholders.manage` can follow cards (#580).

### Changed
- **«Invite User» button renamed to «Create user».** The button and dialog on Admin → Users & Roles now reflect the primary action — sending an invitation email remains an optional checkbox on the same dialog. Affects all eight supported languages and the user-manual workflow (#585).

## [1.26.0] - 2026-05-22

### Added
- **Multi-line text custom field type.** Card-type fields configured in **Admin → Metamodel → {type} → Fields** now offer a **Multi-line Text** option alongside the existing single-line **Text**. Rendered as an auto-growing text area (3–10 rows) on card edit, preserves newlines in read-only display, and opens in AG Grid's large-text popup editor when edited from the Inventory grid. Matches the long-form input behaviour of the built-in description field for custom narrative attributes (#591).

## [1.25.1] - 2026-05-22

### Fixed
- **User import respects «send invites» checkbox.** Importing users via Admin → Users & Roles with the *send invites* box unchecked no longer flags the new accounts as **Invited** and no longer adds them to the pending invitations list — regardless of whether SSO is enabled. The role is stored on the user row, so SSO sign-in still picks up the right role on first login (#584).
- **User import honours the `auth_provider` column without trafficking in passwords.** The user-import sheet's `auth_provider` column (`local` or `sso`) is now forwarded to the backend, so a row tagged «local» lands as a local account even in SSO-enabled tenants (and a row tagged «sso» lands as SSO regardless). The `password` column is **no longer accepted** from the sheet — local users are created with a single-use setup token, the invite email carries the `/auth/set-password` link, and the user picks their own password. Local rows without an invite email are rejected (the setup link has no channel to travel through). The import dialog flags any password column in the sheet with a clear warning (#584).
- **Application Title applied on public pages.** The browser tab title now shows the admin-configured Application Title on every public route — Web Portals (`/portal/:slug`) and the public auth pages (set-password, forgot/reset-password, SSO callback) — instead of the static «Turbo EA» fallback. Title-sync was hoisted to the App root so the next public page someone adds inherits the same behaviour automatically (#590).

## [1.25.0] - 2026-05-22

### Added
- **Workspace → My roles: look up another user.** The "Cards I Have a Role In" section on the Workspace tab of the home dashboard now offers a small person-search picker (visible to anyone with `stakeholders.view`, which is most roles by default). Pick a user and the section refetches with `GET /cards/my-stakeholder?user_id={id}`, then re-renders in the same role-grouped layout but for that user. Section title flips to "Roles held by {name}"; the close icon reverts to your own roles. Answers "who owns what?" without leaving the dashboard.
- **Admin → Stakeholder directory widget.** A new full-width widget at the bottom of the Admin-dashboard tab lists every card type that has at least one stakeholder, expandable to reveal its roles and the users who hold each role with the number of cards they cover. Each user chip itself is clickable to expand its card list inline (no extra round-trip — the cards ride along in the directory payload). A top-of-widget text filter narrows the tree by stakeholder name or email and auto-expands the matching card types. Backed by a new `GET /reports/stakeholder-directory` endpoint (gated on `admin.users`) that returns the full (card type → role → user → cards) tree in one round-trip.
- **Stakeholder hover popover.** Hovering any stakeholder display in the UI opens a small popover showing that user's role-grouped stakeholder portfolio. Lit up on the Stakeholders tab of every card, on the Risk Register's Owner column, and on the Risk Detail page (owner chip). Fetches once per user per session (module-level cache), reuses the existing `/cards/my-stakeholder?user_id=X` endpoint, and links each card in the popover back to its detail page.

## [1.24.1] - 2026-05-21

### Fixed
- **BPMN templates restored in Docker builds.** Selecting a non-blank starter template (Simple Approval, Order to Cash, Procure to Pay, Hire to Retire, Incident Management) from a Business Process card's **Process Flow → New draft from template** flow now creates the full template content. The `bpmn_templates/` directory was missing from the runtime image, so the backend silently fell back to a blank stub containing only a Start event (#581).

## [1.24.0] - 2026-05-19

New **Platform Migration (LeanIX)** importer turns a complete LeanIX workspace into Turbo EA cards, relations, tags, stakeholders, documents, comments, and a full custom metamodel in one staged, reviewable operation. Accepts the LeanIX **Full Snapshot** xlsx workbook (Administration → Export → Full Snapshot in LeanIX) and lands every tenant customisation (custom card types, fields with full enum lists, relation types, hierarchy, lineage) end-to-end without a manual remap step.

### Added
- **LeanIX importer foundations.** New admin section at **Settings → Migration**, gated by a new `admin.migrate` permission (admin role only by default). Upload a LeanIX snapshot, the parser stages every entity into `leanix_staged_records` for review, and a single click runs the dependency-ordered apply pipeline. Idempotent re-runs via the new `leanix_identity_map`. Surfaces three new tables (`leanix_migrations`, `leanix_staged_records`, `leanix_identity_map`) — Alembic `091_add_leanix_migration` + `092_widen_leanix_id_columns`. Permission, model, schema, service, apply, and HTTP layers split across `app/services/leanix_*` and `app/api/v1/migration.py`.
- **Two snapshot formats, auto-detected.** The importer accepts **(a)** the LeanIX **`.xlsx` Full Export** any user can produce via *Reports → Full Export* (no admin access required) — one sheet per fact-sheet type, one sheet per relation type, plus `TagGroups`, `Tags`, `Documents`, `Comments`, `Types`, and the `ReadMe` reference; and **(b)** the gzipped **JSON Workspace Snapshot** admins produce via *Administration → Workspace → Conduct a Data Snapshot*. `parse_snapshot_path` sniffs the leading bytes (ZIP magic `PK\x03\x04` for xlsx, gzip magic `\x1f\x8b` for JSON) and routes to the right parser regardless of the file extension — a misnamed file still imports.
- **xlsx parser (`leanix_xlsx_parser.py`).** Reads the multi-sheet workbook and emits the same `LeanixSnapshot` dataclass as the JSON parser, so the staging + apply pipeline is unchanged. Relation rows that reference endpoints by `(displayName, factSheetType)` resolve via a per-type lookup built during the fact-sheet pass; `childParentRelation` rows fold into `Card.parent_id`; subscriptions split per-role into `Stakeholder` rows; tag columns formatted as `tags:<GroupName>` resolve back to `Tag` UUIDs via the workbook's `Tags` sheet.
- **ReadMe sheet read as the authoritative field reference.** `_parse_readme()` ingests the workbook's first sheet — LeanIX's per-FS-type field catalogue — and lifts the complete enum constraint (`Possible values: one of A, B, C.`), the LX data type (`String` / `Integer` / `Percent` / `Datetime` / `Boolean` / `String list`), and the mandatory flag for every column. Resolution order in `_synthesize_metamodel`: per-type ReadMe entry → "All Fact Sheet types" ReadMe entry → in-data `Types` sheet enum → text default. Result: fields like `currentMaturity` land as a single-select with all five values (`adHoc, repeatable, defined, managed, optimized`) even when the data only uses one; `lxDoraCyberSecurityMeasures` correctly types as a 12-value multi-select.
- **Relation-type map covers both LeanIX naming conventions.** `LX_TO_TEA_RELATION` carries the concise xlsx form (`applicationITComponentRelation` → `relAppToITC`, `processBusinessCapabilityRelation` → `relProcessToBC`, `projectObjectiveRelation` → `relInitiativeToObjective`, …) alongside the existing `rel*To*` GraphQL form, so both export shapes route to the same Turbo EA relation key. The LeanIX-specific provider/consumer split on interfaces folds into a single Turbo EA edge.
- **Custom card types auto-created end-to-end.** Every LX fact-sheet type not in `LX_TO_TEA_TYPE` (e.g. `ESGCapability`, `Server`, `System`, `TechPlatform`, `TechnicalStack` on the LeanIX shipped sample) is surfaced as a synthetic `metamodel_type`; `stage_cards` routes the affected cards to the about-to-be-created key, and the `metamodel_type` apply pass creates the new `card_types` row first so the card pass actually inserts those cards in the same migration instead of dropping them as `conflict`.
- **Custom relation types auto-created end-to-end.** The xlsx parser records every distinct relation type observed with its endpoint FS types and emits a synthetic `MetamodelRelationType`. `stage_metamodel` filters out names already mapped, translates endpoint LX types through `LX_TO_TEA_TYPE` (`UserGroup → Organization`), and stages a `metamodel_relation_type` row. `stage_relations` routes previously-unmapped LX relation types to the about-to-be-created TEA key, so the `metamodel_relation_type` apply pass creates the new `relation_types` row just-in-time and the relations land in the same migration — no manual remap step required.
- **Tenant card types default to hierarchical + lineage.** New non-built-in card types are created with `has_hierarchy=True` and `has_successors=True`. LeanIX models both natively for every fact sheet (`childParentRelation` and `*SuccessorRelation` edges), so the imported data carries them; without these flags the CardDetail UI hid the hierarchy and lineage sections even though the parent_id and successor relations were correctly populated in the DB.
- **Twelve-pass apply pipeline.** Cards (parent-first topological order), tag groups, tags, card-tag joins, relations, subscriptions (with users auto-created as deactivated `is_active=false`), documents (URL only — binaries aren't in the snapshot), comments (replies flattened to top-level), metamodel types, metamodel fields, and metamodel relation types, each running in its own savepoint so a single failing row doesn't poison the rest of the import. Status moves through `applying → applied` (or `failed` if the error threshold is crossed).
- **Tenant-custom fields land in an "Imported from LeanIX" section** on the target card type's `fields_schema` automatically — Application picks up 92 LeanIX fields, ITComponent 37, Provider 30, and so on. Existing built-in card types are enriched in place; net-new tenant types come with their fields pre-attached.
- **`include_archived` upload toggle** lets admins opt-in to importing LeanIX-archived fact sheets (skipped by default). Archived cards land with Turbo EA `status='ARCHIVED'`.
- **Error report CSV.** `GET /migration/leanix/{id}/errors.csv` returns a flat list of every staged row that failed apply (kind / leanix_id / type / action / error), accessible from a **Download error report** button on the migration detail dialog.
- **Applied migrations are deletable.** `DELETE /migration/leanix/{id}` now accepts `applied` status alongside the existing terminal states — required for the "I deleted the imported cards and want to redo this" workflow, which would otherwise hit the file-hash idempotency lock on re-upload.
- **Full user manual.** New `docs/admin/migration.md` (English) + all seven locale variants (`de`, `es`, `fr`, `it`, `pt`, `zh`, `ru`), wired into the mkdocs nav with translated labels. Covers both export formats, the workflow, the import/skip matrix, the ReadMe sheet's role, what does not get imported, idempotent re-runs, and limitations.

### Fixed
- **Identity-map self-heals on dangling pointers.** `_resolve_existing_card` now drops `leanix_identity_map` rows whose `target_id` no longer matches an existing card, so a manual or bulk card deletion outside the importer no longer leaves ghost mappings that block the next import.
- **Identity-map refresh on `skip` cards.** `_apply_card_pass` upserts the identity-map row even when a card is in `action=skip` (already exists with no diff). Without this, a re-import after an identity-map wipe left every downstream pass (relations, card_tag, subscription) with unresolvable endpoints because the existing card had no LX-id mapping.
- **500 on apply trigger.** `apply_migration_endpoint` now calls `await db.refresh(m)` after `await db.commit()` — previously the commit expired every attribute on the migration row and the trailing `_migration_to_out(m)` triggered a synchronous lazy-load that throws `MissingGreenlet` in the async session.
- **`leanix_id` column too narrow.** Alembic migration `092_widen_leanix_id_columns` raises `leanix_staged_records.leanix_id`, `leanix_staged_records.parent_leanix_id`, and `leanix_identity_map.leanix_id` from `VARCHAR(64)` to `VARCHAR(255)`. The synthetic composite keys the staging code generates for card-tag joins (`{fs_uuid}:{tag_uuid}`), subscriptions (`{fs_uuid}:{role_type}:{role_name}:{email}`), and comments overflowed the original limit.
- **Comment id collisions.** Synthetic xlsx comment ids now use a deterministic MD5(12-hex) hash over `(fs_id, ts, author, sheet_index, reply-flag, body)` instead of a 16-bit hash. The previous truncation gave only 65 536 buckets and Python's process-randomized `str.hash()` made the ids non-stable across runs; two distinct comments at the same `createdAt` second collided.
- **Tenant-custom fields lost after the first one per type.** `_apply_metamodel_field_pass` calls `flag_modified(ct, "fields_schema")` after appending each new field. Without it, SQLAlchemy compared the JSONB column by identity and the in-place dict mutation was invisible — only the first of 92 Application fields ever landed in the `Imported from LeanIX` section.
- **Subscriptions land per typed role + deduped bare aggregate.** Each `subscriptions:<RoleType>:<RoleName>` column produces one `Stakeholder` row; the bare `subscriptions:<RoleType>` aggregate column only emits rows for emails not already covered by typed columns, so importing both flavours doesn't double-stage.
- **Successor / predecessor direction is flipped on import.** LeanIX models `*SuccessorRelation` as "X has successor Y" (`from` = older card); Turbo EA's matching `rel*Successor` edge is the opposite — `source succeeds target` (source = newer card). Importing `from → to` straight into TEA's `source → target` put predecessors under "Successors" on the CardDetail lineage view and vice-versa. The staging service now swaps source/target whenever the LX relation type is in a small `LX_FLIP_DIRECTION` set covering every successor edge (all FS types, both xlsx and GraphQL naming). The apply pass and the frontend stay unchanged — the data lands in the right direction at staging time so the admin preview also shows it correctly.

## [1.23.1] - 2026-05-19

### Added
- **Back-to-top arrow on the Card Detail page.** Long card pages (description + lifecycle + custom sections + hierarchy + relations + stakeholders + comments + todos + history) now show a floating arrow at the bottom-right after scrolling past ~300 px; one click smoothly returns to the top. Matches the existing pattern used on the reference catalogue pages.

### Fixed
- **Custom relation labels now show on card detail.** Creating a custom relation type with a human label (e.g. "manages") used to render the relation **key** (e.g. `myCustomRelation`) on the Card Detail page when the relation had no per-locale translations. The fallback chain now uses the configured `label` / `reverse_label` before falling back to the key, so customs read correctly and built-in relations also resolve correctly in English (the seed only ships German / French / Italian / Spanish / Portuguese / Chinese / Russian translations). [#576]
- **Inventory: Tags column is now editable in grid edit mode and via Mass Edit.** Toggling grid edit mode and clicking a Tags cell opens an inline tag picker (respects per-group single / multi mode and per-type restrictions); changes persist via `POST` / `DELETE /cards/{id}/tags`. The Mass Edit dialog also gains a Tags option with Add / Remove modes for applying or stripping tags across the selection in one go. [#575]

## [1.23.0] - 2026-05-19

LeanIX-style multi-sheet spreadsheet import / export with relations: a single workbook can now round-trip a sub-landscape — cards across any number of types plus the relations between them — without ever exposing UUIDs.

### Added
- **Multi-sheet workbook format.** Inventory exports produce one sheet per card type (Application, Business Capability, IT Component, …), plus an optional `Relations` sheet for relation types that carry attributes (cost, description), plus a `_Meta` sheet with the format version. Mixed-type exports become fully editable in one file.
- **Inline relation columns.** Each card sheet carries a `rel:<relation_type_key>` column for every relation type whose source is that card type. Cell values are **semicolon-separated** target card references — by name when unique, with a `parent_path/name` prefix when needed to disambiguate. Semicolons are used (not commas) because card names commonly contain `,` (e.g. `Acme, Inc.`); the importer accepts the old comma format too for backwards compatibility. Editing a cell in Excel and re-importing creates / deletes the implied relations declaratively.
- **`Relations` sheet for attribute-bearing relations.** Source / target are referenced the same way as inline cells, plus per-attribute `attr_<key>` columns and an `action` column (`upsert` / `delete`) for explicit graph mutations.
- **Bulk endpoints.** `POST /cards/bulk-create` performs server-side topological sort and name-based parent resolution; `POST /cards/resolve-refs` resolves a batch of human-readable references in a single round-trip; `POST /relations/bulk` upserts / deletes relations with cardinality + source/target type validation. Large imports now run in ~N/200 round-trips instead of N.
- **Ambiguity surfaced before any write.** The import preview shows the candidate paths whenever a relation target's bare name matches more than one existing card. Errors block the apply until the user disambiguates by adding the full path.
- **Relation diff chips in the import preview** — "X relations to add", "Y relations to remove" — and matching status chips on the completion screen.

### Changed
- **Sibling-name uniqueness now enforced on every card write.** New cards (single create, bulk-create, rename, reparent) are rejected when they would land at a `(type, parent_id, name)` tuple already occupied by another active card. Matching is case- and whitespace-insensitive to mirror the import resolver. Returns HTTP 409 with a clear detail string; surfaced as a field-level error on the Name input in the Create Card dialog and as an inline error on the card-detail rename path. Application-level only (no DB constraint, no migration) — pre-existing duplicates remain editable on other fields and aren't auto-renamed.
- **`POST /relations/bulk` enforces cardinality.** `1:1` relation types reject a second relation from the same source or to the same target; `1:n` rejects a second relation from the same source. Each row succeeds or fails independently — the rest of the batch is unaffected.
- **Importer matches updates by `(type, parent_path, name)`** when no UUID is supplied, so exports edited in Excel without an `id` column still round-trip cleanly.
- **Exporter sees the full relation graph, not the filtered grid view.** Outgoing relations are now fetched in a single `GET /relations` call and any cross-type target whose card isn't in the export's filtered set is enriched via `GET /cards?ids=` so the `rel:<key>` cells render proper `name` (or `parent_path/name`) references. Workbooks exported under a single-type filter previously came back with every `rel:` cell empty.
- **Importer resolves relation refs server-side.** `validateMultiSheet` now batches every cross-card reference into one `POST /cards/resolve-refs` call, so cards that exist in the database but aren't in the current Inventory filter resolve correctly. Same-batch refs (rows the workbook itself creates) stay client-side as before.

### Fixed
- **`rel:<relation_type_key>` columns on exports no longer come back empty.** A `byId.get(...)` guard in `excelExport.ts` was silently dropping every relation whose target wasn't part of the filtered export set, and a `try { … } catch { return [] }` in the per-source fetch loop was swallowing transient errors. Combined with the new single-call relation fetch, exports are now deterministic and complete.
- **`Relations` sheet rows no longer drop when an endpoint sits outside the export filter.** Same fix applies — endpoints fall back to the embedded `rel.source` / `rel.target` ref when the full card isn't in scope.
- **mypy** no longer reports `Incompatible types in assignment` on `app/api/v1/relations.py` — the inner loop variable was renamed so it doesn't collide with the outer `for rt in rt_by_key.values()` binding.
- **Card names containing `/` round-trip correctly through `rel:<key>` cells.** The exporter used to write unambiguous bare-name refs verbatim, so a name like `SAP S/4HANA` (or `MATLAB/Simulink`, `CI/CD Pipelines`) was emitted as-is and the importer's path decoder split it on `/`. The bare-name path now always runs through `encodePathSegment()` so `/` and `\` survive a round-trip.
- **Importer trusts a valid UUID in the `id` column without requiring the card to be in the loaded grid slice.** Previously, when the Inventory page was filtered to one card type and the user re-imported a multi-sheet workbook, rows in every other sheet failed the `byCardId.has(idCell)` guard and either skipped silently or had their relations queued as "to add" against the wrong source key — producing hundreds of false ops on an unchanged round-trip. Source identification now uses the spreadsheet's UUID as the authoritative key; the grid filter no longer affects which rows the importer can diff.
- **Read-only-field warnings only fire when the user actually changed the value.** Calculated / read-only fields are populated on export, and re-importing them is a no-op against the existing card. The importer no longer emits one "value will be ignored" warning per `(row, calc-field)` on a clean round-trip — only when the supplied value differs from what's already on the card.
- **UUID lookups in the importer are case-insensitive.** Defensive normalisation on every Map key built from a card / relation UUID so a hand-typed or stale uppercase hex character in the spreadsheet can't silently miss the diff.
- **Relations-sheet rows with unchanged attributes are dropped from the diff.** The `Relations` sheet (used for attribute-bearing relations like `relAppToITC` with cost) was queuing every row as `upsert` regardless of whether the live graph already had an identical relation — producing N false "relations to add" on every round-trip of a demo with N such relations. The importer now compares the row's source/target/attributes/description against the existing relation and skips when they match.
- **Import preview no longer flags every existing relation as "to add".** The inline-cell diff used to queue an `upsert` for every target in a cell, including ones that already match a live relation. A no-op round-trip now produces zero ops on the preview; only genuinely new targets count toward "relations to add".
- **`rel:<relation_type_key>` columns no longer raise "unrecognised column" warnings.** The per-sheet legacy validator now skips `rel:` headers (they're handled by the multi-sheet pass) instead of flagging each as unknown — so a workbook with N relation columns no longer spams N warnings per sheet.

## [1.22.2] - 2026-05-18

### Fixed
- **Diagram Insert-Cards dialog no longer truncates the result list.** The dialog and the diagram editor's left card rail used to hard-cap at 200 cards with no way to reach the rest, and selecting two or more card-type chips silently filtered an unfiltered backend page client-side — leaving arbitrary cards inaccessible. Both now use a shared paginated search that talks to the backend with the full type filter and an `IntersectionObserver` sentinel that loads the next page when the user scrolls toward the bottom. ([#569](https://github.com/vincentmakes/turbo-ea/issues/569))

### Changed
- **`GET /cards?type=` accepts a comma-separated list.** Mirrors the existing behaviour of `?status=`. A single value still goes through `==`, multiple values use `IN`. Used by the diagram dialog when more than one card-type chip is selected.

## [1.22.1] - 2026-05-18

### Fixed
- **Custom logo no longer shifts the layout.** A `max-width` is now applied wherever the admin-uploaded logo is rendered — 200 px in the navigation bar (45 px tall) and 280 px on the login page (64 px tall). Very wide images are scaled down instead of pushing surrounding elements off-screen.

### Changed
- **Logo settings — recommended dimensions.** The description under **Admin → Settings → General → Logo** now states the rendered heights and max-width caps, and recommends a ~3:1 horizontal aspect ratio (e.g. 600 × 200 px), translated in all 8 supported languages.

## [1.22.0] - 2026-05-18

Login page customizations: the screen now picks up the uploaded brand logo, admins can override or hide the tagline, add a contact-support help block, and offer a password-reset flow for local accounts.

### Added
- **Login page uses the admin-uploaded logo.** The login screen now reads `/api/v1/settings/logo` (which transparently falls back to the default brand logo when no custom one is uploaded), so the same logo configured in **Admin → Settings → General** appears on the sign-in page.
- **Configurable login tagline.** A new "Login page" section in **Admin → Settings → General** lets admins override the "Enterprise Architecture Management" tagline shown under the logo, or hide it entirely with a toggle.
- **Login help text & contact link.** Admins can add a short plain-text message and an optional contact URL or email below the login form — useful for pointing users at IT support when they can't sign in. Bare email addresses are automatically turned into `mailto:` links.
- **Forgot-password flow for local accounts.** When SMTP is configured, the login page shows a "Forgot password?" link. Users receive an email with a one-hour reset link; the new `/auth/reset-password` page lets them set a new password. The flow is anti-enumeration (the same success screen is shown whether or not the email is registered) and is hidden when SMTP isn't set up. Backed by new `POST /auth/forgot-password`, `GET /auth/validate-reset-token`, and `POST /auth/reset-password` endpoints, all rate-limited to 5 requests/minute.

## [1.21.0] - 2026-05-17

Dashboard "Needs my attention" redesign and a scoped inventory deep-link so the user actually lands on **their** broken cards.

### Added
- **Inventory: "Only cards I'm a stakeholder on" filter** in the filter sidebar, mirrored by a new `mine=stakeholder` query parameter on `GET /cards`. The filter persists with the other inventory filters and is included in saved views.

### Changed
- **Dashboard → Needs my attention** redesigned as a row of compact action cards — severity-coloured icon badge, count, label, and a "Review" affordance per item. Replaces the prior plain Alert + text-link layout.
- **Dashboard → "broken card you're responsible for" link** now deep-links to `/inventory?approval_status=BROKEN&mine=stakeholder` so the inventory matches the dashboard counter. Previously it opened the inventory showing every broken card in the landscape, regardless of ownership.

## [1.20.1] - 2026-05-17

Bug fixes for the Flexible Portfolio report introduced in 1.19.

### Fixed
- **Flexible Portfolio — saving a custom report**: `POST /saved-reports` was rejecting `report_type=flexible-portfolio` with HTTP 400 because the new type was missing from the backend whitelist. Saving now works the same as the Application Portfolio.
- **Flexible Portfolio — losing selections on navigation**: the auto-persist effect on every Portfolio-style report (Application + Flexible) was firing once on mount with the initial defaults — overwriting the user's saved localStorage config in the brief window before the restore effect's state updates flushed. Skip the first run so the saved config is preserved on return.
- **Flexible Portfolio — Group by / Color by not refreshing after picking a new card type post-refresh**: when the user changed the card type after a page refresh, the defaults effect re-ran in the same render cycle with the *previous* card type's data still in state, picking that type's first option for `groupByRaw` / `colorBy`. Once the new fetch resolved, `defaultsApplied` was already `true` so nothing re-corrected it. Now track which card type the loaded `data` belongs to and gate both the defaults- and persist-effects on a match, so they sit out the transition window. The data-fetch effect also gets a cancellation guard so a slow fetch from the previous type can no longer clobber a fresh one.
- **Flexible Portfolio — hardcoded "applications" copy across the view**: the summary stat at the bottom of the chart ("12 applications"), the drawer stats, the drawer list header, the three empty-state messages, and the "Color apps by" toolbar dropdown all said "applications"/"apps" regardless of which card type the user had picked. They now use the resolved type label (e.g. "Business Process", "Initiative") on the Flexible Portfolio while the legacy Application Portfolio keeps its existing localised wording. The "Color apps by" label degrades to a generic "Color by" for non-Application types. The summary stat icon also follows the selected type's icon/colour. Adds `portfolio.noItemsFiltered` / `noItemsEmpty` / `noItemsInGroup` translation keys with a `{{type}}` placeholder across all 8 supported locales.

## [1.20.0] - 2026-05-17

Workspace dashboard and Todos page improvements. Surfaces saved reports inline on the Workspace tab, restructures the Todos page into symmetric "Assigned to me" / "Created by me" scopes, and aligns the workspace counters with the lists rendered under them.

### Added
- **My Saved Reports** widget on the Dashboard → My Workspace tab. Mini preview tiles (thumbnail or type-coloured fallback icon) next to My Favorites; click opens the saved view via `?saved_report_id=`.
- **Todos page**: red **Overdue** pill on past-due open todos; **Assigned to: …** chip on the Created-by-me tab; due date now formatted via the global date-format setting; sorted by due date ascending (overdue and nearest-due at the top).
- **`/todos` page restructured** into two parallel tabs — *Assigned to me* and *Created by me* — each with its own Open / Done / All status toggle that the page remembers independently.
- **`GET /todos`** gains `assigned_only` and `created_only` query flags for strict scoping. Default behaviour (`mine=true` → assigned OR created) is unchanged.

### Changed
- **Workspace grid reordered** to Favorites · Saved reports · Roles · Todos · Pending surveys · Created · Recent activity. Recent activity now sits at the end so the personal-curation widgets group together at the top.
- **Dashboard *My Open Todos*** preview now calls `/todos?status=open&assigned_only=true`, matching the workspace counter so the list and the number always agree.



Adds a **Flexible Portfolio** report alongside the Application Portfolio. Same chart, same grouping/colour/filter controls, same saved-report and AI-insights surface — but with a card-type picker at the top of the toolbar so the report can analyse a portfolio of Business Capabilities, Initiatives, IT Components, or any other visible card type rather than being hardcoded to Applications.

### Added
- **Flexible Portfolio report** at `/reports/flexible-portfolio`. New nav entry under Reports; saves independently of the Application Portfolio (own localStorage bucket, own `flexible-portfolio` saved-report type). The Application Portfolio at `/reports/portfolio` is unchanged.

### Changed
- `GET /reports/app-portfolio` now accepts an optional `?type=<card-type-key>` query parameter. Defaults to `Application` so existing callers (including the legacy Application Portfolio frontend) keep working unchanged. Unknown or hidden types return 404. The handler reuses the same `reports.portfolio` permission.
- `PortfolioReport.tsx` now accepts `initialCardType`, `showTypeSelector`, and `savedReportKey` props so the Application Portfolio and Flexible Portfolio share one component instead of duplicating ~1,800 lines. The Application Portfolio renders with defaults (`Application`, no selector, key `portfolio`); the Flexible Portfolio renders with `showTypeSelector` and key `flexible-portfolio`.

## [1.18.0] - 2026-05-16

Relocates the compliance scanner out of TurboLens AI and into its own home under GRC. The CVE half of the old "Security & Compliance" tab was removed in `1.11.1` (and finished cleaning up in `1.17.1`); what remained was the regulation gap-analysis scanner, which has nothing to do with vendor analysis, duplicate detection, or any of TurboLens's other AI-intelligence features. It's a GRC concern. This release moves it physically (frontend folder, backend service file), structurally (URL paths, permission keys, DB table, type names, i18n keys), and conceptually (the Compliance tab is now reachable without AI configured — only the *scan trigger* is gated).

Breaking changes — all customers will pick these up automatically via the bundled migration, but anyone with external scripts hitting the old paths or filtering by the old enum values will need to update:

### Changed
- **Compliance tab is reachable without AI configured.** The original design — described in `docs/guide/compliance.md` as a "dual-source register" of manual + AI findings — never actually shipped: the GRC consolidation in `0bb8cde` (1.11.0) wrapped the entire tab in an AI-required gate, hiding the overview, the register grid, and the manual-create dialog whenever no AI provider was configured. The gate is now scoped to the scan-trigger card only. Manual entry, the register grid, the overview heatmap, promote-to-risk, and the CSV export all work regardless of AI provider state; admins with no AI configured see an inline "Configure AI" CTA next to the scan-trigger area.
- **Backend routes renamed `/api/v1/turbolens/security/*` → `/api/v1/compliance/*`.** Affects `POST /compliance-scan`, `GET /active-runs`, `GET /overview`, `GET /compliance`, full CRUD on `/compliance-findings`, the bulk endpoints, and the AI-verdict endpoint. Hard cutover — the old paths return 404. Routes are mounted via a new sibling `compliance_router` (prefix `/compliance`, tag `Compliance`) that lives alongside `router` and `cards_router` inside `api/v1/turbolens.py`; handler bodies stay put because they share the analysis-runs background infrastructure with the rest of TurboLens.
- **Permission keys renamed `security_compliance.{view,manage}` → `compliance.{view,manage}`.** Migration 089 rewrites the keys inside every role's `permissions` JSONB column via `jsonb_set + -` so seeded *and* custom roles transition cleanly. Custom integrations that hard-code the old key names need to update.
- **Stored discriminator strings rewritten in-place.** Migration 089 also flips two literal values:
  - `turbolens_analysis_runs.analysis_type`: `'security_compliance'` → `'compliance'` (every compliance scan run row).
  - `risks.source_type`: `'security_compliance'` → `'compliance'` (every risk promoted from a compliance finding).
  Both literals are used as request/filter values by the API — anyone filtering `/risks?source_type=security_compliance` needs to switch to `compliance`.
- **DB table renamed.** `turbolens_compliance_findings` → `compliance_findings`; its six indexes lose the `ix_turbolens_compliance_findings_*` prefix in favour of `ix_compliance_findings_*`. The model's `__tablename__` flips accordingly. Migration 089 does the `ALTER TABLE RENAME` + index renames.
- **MCP tool `get_security_overview` renamed `get_compliance_overview`.** Updates the tool definition, its test, and the table row in `docs/admin/mcp.{md,de,es,fr,it,pt,ru,zh}.md`. The MCP cluster — already renamed from "Security & Compliance" to "Compliance" in 1.17.1 — is now consistent with the tool names inside it.
- **Frontend components relocated out of `features/turbolens/`** (preserving git blame via `git mv`):
  - `features/turbolens/TurboLensSecurity.tsx` → `features/grc/compliance/ComplianceScanner.tsx` (component renamed too)
  - `features/turbolens/SecurityScanCard.tsx` → `features/grc/compliance/ComplianceScanCard.tsx` (component renamed too)
  - `features/turbolens/ComplianceHeatmap.tsx` → `features/grc/compliance/ComplianceHeatmap.tsx`
  - matching test file moves
- **Backend service file renamed.** `services/turbolens_security.py` → `services/compliance_scanner.py` (the name never meant anything: it isn't TurboLens and doesn't do security scanning). Test files renamed in step: `test_compliance_scanner.py`, `test_compliance_scanner_dedup.py`.
- **TypeScript types renamed.** `SecurityScanRun` → `ComplianceScanRun`; `TurboLensSecurityOverview` → `ComplianceOverview`; `SecurityActiveRuns` → `ActiveComplianceRuns`. Pure rename — runtime shape unchanged.
- **i18n keys renamed across 8 locales.** 85 `turbolens_security_*` keys in `admin.json` collapse to `compliance_*` (order-sensitive rename: `turbolens_security_compliance_*` → `compliance_*` first, then `turbolens_security_*` → `compliance_*` for the rest, so e.g. `turbolens_security_compliance_scan_title` → `compliance_scan_title` not `compliance_compliance_scan_title`). Plus the dead `turbolens.security` side-nav label in `nav.json` is dropped — it was already orphaned with no code consumers.
- **AnalysisType.SECURITY_COMPLIANCE → AnalysisType.COMPLIANCE** in the backend enum (and the `SECURITY_SCAN_TYPES` constant follows to `COMPLIANCE_SCAN_TYPES`).

### Migration

Single Alembic migration `089_relocate_compliance_scanner` does all four state changes in lock-step (table rename, two literal rewrites, JSONB permission rename). The downgrade reverses them. Existing data is preserved; nothing is dropped or recreated.

## [1.17.1] - 2026-05-16

Finishes the TurboLens CVE scanner removal that started in `1.11.1`. The CVE feature itself was deleted from the runtime back then (table dropped, model gone, routes gone, frontend gone), but a handful of dead references survived in the docs, schemas, the MCP server tool surface, and one screenshot capture. None of them changed observable behaviour, but every one of them was a small lie about the product's shape.

### Removed
- **`list_cve_findings` MCP tool.** The MCP server kept exposing the tool even though its backing `/turbolens/security/findings` endpoint was removed with the CVE scanner — calling it would 404. Drops the tool definition, its test, and updates the GRC cluster name from "Security & Compliance" to "Compliance" everywhere (server, tests, `docs/admin/mcp.{md,de,es,fr,it,pt,ru,zh}.md` table + tool-count `26 → 25`). The `get_security_overview` docstring is reworded from "KPIs + risk matrix + top critical findings" to a compliance-only description that matches what the endpoint actually returns now.
- **`security_cve` from the Risk `source_type` enum.** The Pydantic `SourceLiteral` in `schemas/risk.py` still listed the dead source variant — meaning `/risks?source_type=security_cve` was still accepted by FastAPI's request validator even though migration 084 had purged every row carrying it. Drops the literal, regenerates `docs/api/openapi.json` to match. The Risk model's docstring loses its "promoted from a TurboLens CVE / compliance finding" line for the same reason.

### Fixed
- **Frontend comments referencing a CVE scan card and CVE gating.** `SecurityScanCard.tsx`'s file header claimed "Used twice on the Security Overview: once for the CVE scan, once for the compliance scan" — there is only one usage now. `ComplianceTab.tsx` had a paragraph explaining why CVE scanning lived behind the AI gate. Both removed.
- **`54_grc_compliance` screenshot was capturing the wrong sub-tab.** PR 558 added a `nth: 5` click into the inner Compliance sub-tab on `/grc?tab=compliance` based on the assumption that the order was `[3 outer GRC tabs, Overview, CVEs, Compliance]`. The CVEs sub-tab no longer exists, so the actual order is `[3 outer, Overview, Compliance]` (index 4). Index 5 silently no-oped via the `try/catch` in `capture.ts`, so every capture since PR 558 has been the Overview pane, not the Compliance register. Corrected to `nth: 4`.

## [1.17.0] - 2026-05-16

Admin user management gains bulk operations: an XLSX export, an Excel import with optional invite-email-on-create, and a multi-select toolbar that batch-changes role, activates / deactivates, and deletes selected users.

### Added
- **Export users to XLSX.** The `/admin/users` toolbar gains an **Export** button that downloads the currently filtered user list as `users_export_YYYY-MM-DD_HHMM.xlsx` (email, display_name, role, is_active, auth_provider, locale, last_login, created_at). Client-side via the bundled `xlsx` library — no new backend endpoint.
- **Import users from XLSX with optional invite.** A new **Import** button opens a four-step wizard (upload → validation report → progress → done) that mirrors the Inventory import dialog. Required columns: `email`, `display_name`. Optional: `role` (defaults to `viewer`), `locale`, `password`, `is_active`. Existing emails are detected as updates (with a per-field diff preview); new emails become creates. A single **Send invite emails to new users** checkbox in the report step controls whether every new row triggers the existing `POST /users` invite-email path.
- **Bulk actions toolbar on the users grid.** Checking rows in the grid reveals a sticky toolbar with **Change role**, **Activate**, **Deactivate**, **Delete** buttons. Role and active-state changes route through a new `PATCH /users/bulk` endpoint; deletes route through `POST /users/bulk-delete`. Both are gated by `admin.users`.
- **Last-admin safeguard on bulk endpoints.** `PATCH /users/bulk` refuses changes that would leave zero active admins; `POST /users/bulk-delete` refuses deletions that would remove the last admin row entirely, and skips active users in the selection with a per-row `{id, reason}` payload so the UI can show what was not deleted (active users must be deactivated first, matching the single-row constraint).

## [1.16.1] - 2026-05-15

Security hygiene pass on the published Docker images. Drops an unused C library that was the sole remaining source of open Trivy alerts on the backend image, and prunes three legacy per-service Dockerfiles that drifted from the canonical multi-stage `Dockerfile`.

### Removed
- **`libpq` from the backend Docker image.** The runtime stage of the backend image had been carrying the PostgreSQL client C library defensively since the project's first Docker setup, but the codebase only uses **`asyncpg`** — a pure-Python driver that doesn't link against libpq. A repository-wide grep confirmed zero references to `psycopg` or `libpq` under `backend/app/`, `backend/alembic/`, or `backend/pyproject.toml`, so the package was dead weight. `libpq-dev` is dropped from the corresponding `backend-build` stage for symmetry. This closes 11 open Trivy alerts on `libpq 18.3-r0` (CVE-2026-6472..6478, CVE-2026-6479, CVE-2026-6575, CVE-2026-6637, CVE-2026-6638) at the root — the surface no longer exists rather than being patched.
- **Orphaned per-service Dockerfiles `backend/Dockerfile`, `frontend/Dockerfile`, `mcp-server/Dockerfile`.** These three files predated the consolidation into a single multi-target root `Dockerfile` and had since drifted out of date (missing the `apk upgrade --no-cache` hardening pass that every target in the root file carries). A grep across the repo confirmed none of them are referenced by any compose file, GitHub Actions workflow, Makefile, script, or documentation page — both the GHCR publish workflow (`.github/workflows/docker-publish.yml`) and the dev compose override (`dev/docker-compose.dev.yml`) build exclusively against `Dockerfile` with `target:` selectors. Deleting them eliminates a confusing parallel source of truth and prevents future contributors from updating the wrong file.

## [1.16.0] - 2026-05-15

The Card Detail → Stakeholders picker is replaced with a searchable Autocomplete that scales to large user bases and lets card owners invite a brand-new user inline, LeanIX-style, without bouncing to the admin area.

### Added
- **Search-by-name-or-email stakeholder picker.** The two `Select` dropdowns on the Stakeholders tab become MUI `Autocomplete`s — typing matches both display name and email substring (case-insensitive), and every option renders the user's email as a muted secondary line so people with similar names can be told apart. Users already assigned to the chosen role are hidden from the list rather than letting the add round-trip 409 on duplicates. The same `/users` endpoint backs the picker, so no extra round-trip is paid at boot.
- **Inline "Invite new user" flow on the stakeholder picker.** When the typed text passes a basic email check, doesn't match any existing user, and the current account holds the new `users.invite` permission, an "Invite «…» as a new user" row is appended to the dropdown. Selecting it reveals a small inline form (display name, editable email, "Send invitation email" checkbox) directly under the picker — clicking **Invite & add** creates the user via `POST /users` and immediately attaches them as a stakeholder in one continuous flow, mirroring LeanIX's invite-from-context UX.
- **New `users.invite` permission.** Delegated form of `admin.users` granted by default to `admin` (via the wildcard) and `bpm_admin`. The backend's `POST /users` endpoint now accepts either `admin.users` or `users.invite`, with a privilege-escalation guard that restricts `users.invite` holders to creating `member` or `viewer` accounts only — elevated roles still require full `admin.users`. Existing seeded `bpm_admin` rows are upgraded via Alembic migration `088_grant_users_invite_to_bpm_admin.py` (drift-aware: only touches rows missing the key, so admin customisations are preserved).

## [1.15.0] - 2026-05-15

The admin user list now reuses the Inventory grid experience — same AG Grid Quartz styling, same resizable filter sidebar, and a column picker. The pending invitations table below the grid is unchanged.

### Added
- **Inventory-style user list at `/admin/users`.** The active/inactive user MUI table is replaced by an AG Grid backed by the Quartz theme so headers, row hover, and grid affordances match the Inventory page exactly. A new `UsersFilterSidebar` mounts to the left of the grid (Drawer on mobile, inline resizable on desktop, 220–500px) with two tabs: **Filters** (search by name/email, multi-select Role chips coloured from each `AppRole`, multi-select Status, multi-select Auth method, plus an "Advanced" section with a "Pending password setup only" toggle) and **Columns** (per-user toggle visibility for Name [locked], Email, Role, Auth, Status, Last login, Created, Locale, Pending setup). Inline role-edit dropdown, edit/activate/delete actions, and the invite & edit dialogs are preserved. Filter values, visible columns, sidebar width, and collapsed state persist per browser via `localStorage` under the `turboea_usersAdmin` key. The pending invitations table below the grid is unchanged.

## [1.14.0] - 2026-05-15

Admins can now toggle the GRC (Governance, Risk, Compliance) module on or off, mirroring the existing BPM, PPM and TurboLens toggles.

### Added
- **GRC module toggle in admin settings.** New switch on Settings → General → Modules enables or disables the entire Governance, Risk and Compliance workspace. When disabled, the GRC top-level navigation item is hidden, the `/grc` and `/grc/risks/:id` routes render the standard "module disabled" placeholder, **and the card-level Risks and Compliance tabs are hidden from Card Detail** so the surface stays consistent across the platform. The toggle's state is primed at boot via `/settings/bootstrap` so there is no flash. The setting is persisted in `app_settings.general_settings.grcEnabled`, defaults to `True` for existing installs, and exposes the same admin-only `GET / PATCH /settings/grc-enabled` endpoints as the other module toggles. The underlying `risks.*`, `security_compliance.*` and `grc.*` permissions are unchanged — disabling the module hides the UI surface without revoking access.

### Changed
- **Card-level Risks and Compliance tabs auto-hide when empty.** Card Detail now fetches the per-card risk list and compliance-finding list on mount and only renders the corresponding tab when the count is greater than zero. Cards with no GRC content no longer carry empty tabs that take up tab-strip space. Manage users who need to seed the first risk on a card can do so from the GRC Risk Register's **+ Create Risk** flow with the card linked.
- **Mitigation tasks panel — one-shot tasks read at a glance.** Four UX fixes to the per-task row on Risk Detail:
  1. A coloured **Done** (green) or **Skipped** (amber) chip is rendered on the task row the moment its single occurrence terminates, replacing the misleading "Inactive" chip that didn't convey what happened.
  2. The meta line now carries the completion timestamp + completer inline (`Completed: 5 Jun 2026, 17:03 · by Vincent Verdet`), so the user no longer has to expand the history to see how a one-shot task closed.
  3. The "Cycle #1" sequence label is suppressed in the expanded history when the task is one-shot — single-occurrence tasks aren't a cycle stream, and the surrounding row already tells the whole story. Recurring tasks keep the cycle labels.
  4. The "One-shot" recurrence chip is dropped from one-shot task rows — once a task is shown as Done / Skipped / Open with a due date, repeating "One-shot" is just noise. Recurring tasks keep their cadence chip ("Every 6 months", etc.).
- **All mitigation-task dates respect the user's date-format preference.** Target dates, completion timestamps, activation dates, and the "Next scheduled" chip are now formatted through the shared `useDateFormat` hook instead of mixing ISO strings (`2026-06-05`) with locale defaults (`15/05/2026, 17:03:38`) on the same row.

## [1.13.2] - 2026-05-15

Lead-time gated recurrence for mitigation tasks. Recurring control reviews stop landing in the assignee's Todo list the moment the previous cycle closes — instead, each new cycle sits in a dormant `scheduled` state until the daily promotion loop activates it close to the due date. Auditors still see the future cycle ("next review: due 2026-11-15"), but the assignee only gets the reminder when it actually matters.

### Added
- **Per-task lead time (`lead_time_days`).** New column on `risk_mitigation_tasks` with smart defaults per recurrence unit — 1 day for daily, 2 days for weekly, 7 days for monthly, 14 days for yearly (capped at half the cycle so the window never overlaps the previous occurrence). Configurable per task in the mitigation task dialog; the field auto-updates as you change unit/interval until you touch it yourself. Migration 087 backfills existing recurring tasks with the smart per-unit default; one-shot tasks stay at 0 (no roll-forward to gate).
- **`scheduled` occurrence status.** A new pre-state in the cycle lifecycle (`scheduled → open → done/skipped`). Scheduled cycles own no Todo and fire no notification — they exist for audit ("Next: due 2026-11-15 · activates 2026-11-01") and are promoted to `open` when `today >= due_date - lead_time_days`. The Risk Detail page renders them as a muted "Next scheduled" chip with a `bolt`-icon **Activate now** action for `risks.manage` holders who want to pull a cycle forward without waiting for the daily loop.
- **Daily promotion loop.** New `_promote_recurring_tasks_loop()` background task in the FastAPI lifespan runs once per UTC day at 03:00, calls `promote_scheduled_occurrences()`, and flips every eligible scheduled cycle to `open` — creating the assignee's system Todo, firing the `task_assigned` notification, and emitting a new `risk_mitigation_task.activated` event onto the per-card history timeline. Promotion is idempotent on already-open cycles, so a transient restart doubling a tick is safe.
- **Manual `Activate now` endpoint.** New `POST /api/v1/mitigation-tasks/{task_id}/occurrences/{occurrence_id}/promote` (permission `risks.manage`) short-circuits the daily wait. Idempotent.
- **`activated_at` audit timestamp.** Stamped on every scheduled→open promotion. Surfaces in the occurrence history list as "Activated on {timestamp}" so auditors can verify the daily loop actually fired on the right day. Pre-feature occurrences stay NULL on purpose — they were never gated.

### Changed
- **PATCH on a mitigation task re-evaluates the active cycle.** Shortening the lead time or pulling the due date forward now promotes a `scheduled` cycle on the spot instead of forcing the user to wait for the next daily run.
- **Demo seed showcases the gated behaviour.** The NIS2 OT tabletop (quarterly) and GDPR re-attest (annual) demo tasks carry explicit `lead_time_days` of 7 and 14 respectively. With due dates 30+ days out, they land as `scheduled` on a fresh `SEED_DEMO=true` install — no spurious Todo on the demo admin's list.
- **Completing or skipping a `scheduled` cycle now returns a clearer 409 error** ("Occurrence is still scheduled — activate it before completing or skipping.") instead of the generic "already scheduled".

### Fixed
- **Completed mitigation cycles now stay visible in the assignee's Done tab.** Previously, marking an occurrence done (or skipping it) hard-deleted the linked system Todo, which made the work vanish from `/todos` entirely. The Todo is now flipped to `status="done"` instead — falls out of the open-todos badge but remains in the user's "Done" tab, matching the lifecycle of a regular manually-completed Todo. Task deletion still wipes every linked Todo (open and done) to avoid stranded references.

### Documentation
- **Risk Register user guide rewritten** for the task-driven mitigation model and the new lead-time gating. The TOGAF alignment table now points to mitigation tasks instead of the dropped free-text plan; a new top-level **Mitigation tasks** section covers one-shot vs. recurring tasks, the `scheduled` / `open` / `done` cycle states, the lead-time window with smart defaults, the daily promotion loop, the manual **Activate now** action, the per-cycle audit history (including `owner_at_completion` and `activated_at`), the permission model, promotion-from-finding seeding, and the two-sheet `.xlsx` export. Mirrored in all 8 supported locales (`en`, `de`, `fr`, `es`, `it`, `pt`, `zh`, `ru`) with explicit `{: #mitigation-tasks }` / `{: #export }` anchors so the cross-page links stay stable regardless of non-ASCII heading slugification.
- **Demo seed showcases all three cycle states.** `seed_demo.py` now plants three recurring control-review tasks across NIS2, GDPR and Jenkins risks: a 3-month OT tabletop with two backfilled completed cycles + a third **scheduled** cycle (audit-trail showcase + the new "scheduled" UI state), an annual GDPR re-attest also **scheduled** (no Todo spam 365 days ahead), and a weekly Jenkins credential audit that lands **open** immediately (Todo on `/todos` from cycle one). The seed loop now optionally backfills `completed_cycles` for any recurring task and creates matching `is_system` Todos (`status="done"` for historical cycles, `status="open"` for the active in-window cycle) so a fresh `SEED_DEMO=true` install lights up every panel — Mitigation tasks list, per-cycle audit history, Done tab on `/todos`.

## [1.13.1] - 2026-05-15

Iteration polish on the task-driven mitigation feature: human-readable task IDs, both target and completion dates visible per cycle, bounded inline history with full-history export, and a true XLSX register export carrying mitigation tasks on a second sheet.

### Added
- **Human-readable mitigation task IDs.** Every `risk_mitigation_tasks` row now carries a `T-NNNNNN` reference paralleling the risk register's `R-NNNNNN` pattern. Migration 086 adds the column, backfills existing rows by `created_at`, and locks in a unique constraint. Rendered as a monospaced chip next to the task title on the Risk Detail page. Format auto-widens past `T-999999` (column is `String(16)`, headroom to 14 digits ≈ 10¹⁴ tasks).
- **Two-line per-cycle history.** Each occurrence in the history list now shows both `Target: {due_date}` and `Completed: {timestamp}` (or `Skipped: {timestamp}`) so auditors can compare scheduled vs. actual at a glance.
- **Bounded inline history + escape hatch.** History renders the latest 5 cycles inline with a `"Show N older cycles"` toggle for the rest. A per-task **Export history (Excel)** button writes a single-sheet workbook (`mitigation-task-T-000042-{timestamp}.xlsx`) carrying every cycle.
- **Register XLSX export with two sheets.** The Risk Register's existing Export button now writes `.xlsx` (was `.csv`). Sheet 1 keeps the existing risk columns; sheet 2 carries one row per mitigation-task occurrence, joined back to the parent risk via `risk_reference`/`task_reference`. New `GET /risks/mitigation-tasks/export` endpoint accepts the same filter shape as `GET /risks` so the workbook always matches what the user has on screen.

### Changed
- **`_load_filtered_risks` → `load_filtered_risks`** in `app/api/v1/risks.py` (public so the mitigation-task export endpoint can reuse the canonical filter pipeline).

## [1.13.0] - 2026-05-14

Mitigation on the EA Risk Register becomes task-driven. The legacy free-text `mitigation` field is replaced with owned, optionally recurring mitigation tasks that surface in the assignee's Todo list and capture per-occurrence completion history (including who owned the task at the time each cycle closed).

### Added
- **Mitigation tasks on every risk.** Each risk can carry multiple mitigation tasks attached via the new `/risks/{id}/mitigation-tasks` endpoint. Tasks are one-shot by default; toggling "Repeats" turns them into recurring control reviews (e.g. "Check access rights every 6 months") with calendar-correct date math — Jan 31 + 1 month → Feb 28. Each task accumulates one `risk_mitigation_task_occurrences` row per cycle, snapshotting both the assigned owner at occurrence open and the owner-at-completion when it closes, so the audit trail survives owner rotation across years. Tasks the user is assigned to land in `/todos` as `is_system` Todos with deep links back to the risk; on completion the Todo closes and (for recurring tasks) the next cycle's Todo opens automatically. Risk owner can complete their own occurrence without `risks.manage`; skip requires the full permission. Risk Detail page shows the new Mitigation tasks panel in place of the old text field, with per-task expandable cycle history and a "X/Y open · Z overdue" chip strip next to the residual block as context (residual stays manually set — ISO 31000-aligned, no auto-scoring). Promoting a TurboLens compliance finding now seeds a one-shot mitigation task from the finding's remediation text instead of writing it into the dropped `mitigation` column.
- **`risk_mitigation_task.*` audit events.** `created`, `updated`, `completed`, `skipped`, and `deleted` events are fanned out to every linked card so the existing card-history timeline picks them up. Each completion event captures `completed_by`, `owner_at_completion`, and any free-text completion notes.

### Removed
- **`risks.mitigation` column.** Migration 085 drops the column outright (clean cut — no data migration). All `RiskCreate` / `RiskUpdate` / `RiskPromoteRequest` / `RiskOut` schemas, `risk_to_dict`, and the corresponding frontend `Risk.mitigation` field, `CreateRiskDialog` TextField, and `RiskDetailPage` TextField are gone. i18n keys `risks.field.mitigation` and `risks.section.mitigation` are removed from all eight locales; the residual section is now keyed as `risks.section.residual`.

## [1.12.0] - 2026-05-14

The TurboLens CVE scanner has been removed. The Security tab is now Compliance-only, and the on-demand regulation gap analysis remains fully intact.

### Removed
- **TurboLens CVE scanner, NVD integration, and CVE findings registry.** The `turbolens_cve_findings` table, the NVD REST client (`services/turbolens_nvd.py`), the CVE scan orchestrator (`run_cve_scan`, AI prioritisation pass, risk-matrix aggregator), and every CVE-related API route (`POST /security/cve-scan`, `GET/PATCH /security/findings`, `GET /security/findings/{id}`, `GET /security/export.csv`) are gone. The CVE → Risk promotion path (`POST /risks/promote/cve/{id}` and the supporting `promote_cve_finding` service helper) is also removed; `RiskSourceType` no longer carries `security_cve`. Migration `084_remove_cve_scanner` drops the table, purges promoted CVE-derived risks (and their card joins + owner Todos), and clears `security_cve` analysis-run history. The `NVD_API_KEY` environment variable is no longer read.
- **CVE UI surface.** The TurboLens Security tab is rebranded to Compliance: the inner CVE sub-tab, the CVE findings table, the clickable 5×5 probability × severity risk matrix, the CVE finding drawer, the "Top critical findings" overview block, and the CSV export button are removed. The Create Risk dialog's CVE-promote branch and the CVE-flavoured i18n keys (severity / priority / probability / status / drawer / patch / matrix labels) are deleted across all 8 locales.
- **CVE demo seed data.** `seed_demo_security.py` no longer ships the 8 fictitious `CVE-2025-9XXXX` rows; only the 12 compliance findings remain. The `seed_demo.py` sample risk with `source_type: "security_cve"` is removed. The matching test suites (`test_turbolens_nvd`, `test_turbolens_security_cve_scan`) are deleted and `test_turbolens_security` / `test_seed_demo_security` keep only the compliance assertions.

### Changed
- **Permission descriptions.** `security_compliance.view` / `security_compliance.manage` keys are kept (the compliance scanner still uses them) but their descriptions now reference compliance only. The permission group label is renamed from "Security & Compliance" to "Compliance".

## [1.11.5] - 2026-05-14

First expansion of the MCP server toolset since its creation. The server now exposes 26 read-only tools (up from 8), covering the major backend modules that have shipped over the last two weeks.

### Added
- **18 new MCP tools across five clusters.** GRC: `list_risks`, `get_risk`, `get_risk_metrics`, `get_card_risks`, `list_cve_findings`, `list_compliance_findings`, `get_security_overview`. Governance & Delivery: `list_principles`, `list_adrs`, `get_adr`, `list_soaws`. Reports: `get_portfolio_report`, `get_cost_treemap`, `get_capability_heatmap`, `get_data_quality_report`. Card context: `get_card_stakeholders`, `get_card_comments`, `get_card_documents`. Every tool is a read-only `GET` shim — the user's JWT is passed straight through to the backend so RBAC is enforced server-side without any per-tool permission checks on the MCP side. The Risk Register filters match the existing UI sidebar; a `_compact()` helper drops `None` / empty filters so URLs stay clean. 20 new unit tests in `mcp-server/tests/test_server.py` (mocked `TurboEAClient.get` + path/params assertions) round out the coverage. Tool reference in `docs/admin/mcp.md` (+ 7 locales) refreshed.

### Fixed
- **MCP HTTP transport now uses Streamable HTTP, served at the right path, and trusts its public hostname.** Six coupled bugs that made the public deployment unreachable from Claude Desktop's custom connector:
  1. The server was wired to `mcp.sse_app()`, the older two-endpoint SSE transport (`GET /sse` stream + `POST /messages/?session_id=…`). Modern MCP clients speak Streamable HTTP — POST JSON-RPC directly to the protocol endpoint with an optional SSE upgrade — so the handshake silently failed. Switched to `mcp.streamable_http_app()`.
  2. The streamable app was mounted inside an outer Starlette at `/mcp`, which pushed the protocol route to `/mcp/mcp` on the upstream and triggered a 307 for clients hitting `/mcp` without a trailing slash. The streamable app is now the top-level ASGI app with the OAuth + well-known + health routes attached directly to it, so nginx's `/mcp/` strip lines up with the upstream's `/mcp`, `/.well-known/*`, and `/oauth/*` routes.
  3. FastMCP's built-in DNS-rebinding protection only accepts `localhost` / `127.0.0.1` by default, so any reverse-proxied request through a real hostname got a `421 Misdirected Request`. We now derive `allowed_hosts` and `allowed_origins` from `MCP_PUBLIC_URL` + `TURBO_EA_PUBLIC_URL` at startup and pass them to `TransportSecuritySettings`, keeping the localhost entries for stdio/local development.
  4. After the handshake worked, every tool call still returned "Not authenticated". Streamable HTTP keeps a long-lived session task that handles tool dispatch, and `contextvars` set in an ASGI middleware on the request task don't propagate into it. Reworked the auth helper to resolve the Bearer JWT on demand from `mcp.server.lowlevel.server.request_ctx` — the low-level MCP server sets that contextvar on the session task right before invoking a handler, with the HTTP `Request` attached, so the Authorization header is always reachable from inside a tool. The old `AuthMiddleware` is gone; tools now `await _get_current_token()` which does a (cached) OAuth resolution per tool call. Stdio mode still short-circuits to the `_stdio_token` global.
  5. Unauth'd MCP requests were silently accepted, so clients never realised they needed to authenticate and just kept sending unauthenticated calls. Added a `RequireBearerForMcp` ASGI middleware that returns `401 + WWW-Authenticate: Bearer resource_metadata="…/oauth-protected-resource"` for any `/mcp*` request without a Bearer header, kicking off the connector's OAuth flow per the MCP spec. The OAuth and well-known routes themselves remain public.
  6. Some MCP connectors probe `/.well-known/openid-configuration` (OIDC discovery) instead of `/.well-known/oauth-authorization-server` (RFC 8414) to find the auth endpoints after reading the protected-resource metadata. Added the OIDC path as an alias serving the same metadata payload so both discovery styles resolve.

## [1.11.4] - 2026-05-14

Small quality-of-life addition for the Card Detail page.

### Added
- **"Open in new tab" and "Copy link" shortcuts in the Card kebab menu.** Both items live above the existing Favorite / Archive / Delete actions (with a divider between the navigation actions and the destructive ones). "Open in new tab" opens `/cards/<id>` in a new browser tab; "Copy link" copies the absolute URL to the clipboard and surfaces a transient confirmation toast. If the Clipboard API is unavailable (older browsers, insecure contexts) the action falls back to a manual-copy `prompt`. Permission-free — both shortcuts are visible on every card. i18n keys added to `common.json` in all 8 locales.

## [1.11.3] - 2026-05-14

A first-time evaluator opening `SEED_DEMO=true` used to land on an empty **GRC → Compliance** tab — the only way to populate it was to configure an LLM provider and trigger a real scan. This release ships a hand-curated set of demo findings so the tab is usable out of the box.

### Added
- **Seeded demo CVE and Compliance findings.** A new `seed_demo_security.py` seeder runs on `SEED_DEMO=true` (or on demand via `SEED_SECURITY=true`) and inserts 8 example CVE findings (across critical / high / medium / low severities and the full `open → acknowledged → in_progress → mitigated → accepted` lifecycle) and 12 Compliance findings (covering all six built-in regulations — EU AI Act, GDPR, NIS2, DORA, SOC 2, ISO 27001 — with a mix of card-scoped and landscape entries spanning every compliance lifecycle state). CVE IDs are deliberately fictitious (`CVE-2025-9XXXX` block) so they cannot collide with real-world advisories; the seeded findings carry the same `(card_id, cve_id)` and `finding_key` natural keys as scanned findings, so a later real scan upserts cleanly without duplication. The seeder is idempotent (skips if any finding row already exists) and silently skips findings whose target card isn't present in the install. A new `test_seed_demo_security.py` validates that every referenced card name exists in `seed_demo.py`, every regulation key is a built-in, and every lifecycle state is valid.

## [1.11.2] - 2026-05-14

Two follow-ups on the Compliance grid: a fix for duplicate findings the LLM was minting on every re-scan, and a new bulk-action toolbar so admins can edit or delete many findings at once.

### Added
- **Multi-select + bulk delete / bulk edit on the Compliance grid.** AG Grid's filter-aware "select all" header checkbox + a sticky toolbar that surfaces when ≥1 row is selected. Two actions: **Edit decision** (bulk-transition every selected row to a single new lifecycle state, with optional review note; required when the target is "accepted") and **Delete**. Backed by new `PATCH` and `DELETE /api/v1/turbolens/security/compliance-findings/bulk` endpoints (gated by `security_compliance.manage`). Partial-success contract — rows where the lifecycle transition is illegal, where an open Risk holds the row at `risk_tracked`, or that no longer exist are reported in a result dialog instead of failing the whole batch. i18n added in all 8 locales.

### Fixed
- **Compliance re-scans no longer mint duplicate findings.** The upsert key used to hash a 200-char prefix of the LLM-emitted `requirement` text — and the LLM rephrases that body on every run, so each re-scan inserted a brand-new row for the same logical finding. The new key is `(scope, card, regulation, normalised article)` only; `requirement` and the rest of the body fields are scanner content, not identity. The article identifier is also normalised so `Art. 6` / `Article 6` / `art 6` / `§ 6` / `§6` all collapse to the same hash. Migration `083_compliance_finding_dedup` rebuilds the key for existing rows and consolidates duplicate groups by keeping the most user-touched row (priority: linked Risk > non-default decision > reviewer > most recent), merging any user state from the losers onto the keeper before deleting them.

## [1.11.1] - 2026-05-14

Follow-up fixes after the GRC module landed in 1.11.0. Addresses two correctness regressions on the security & compliance scanners (CVE re-scans were wiping triaged status and Risk back-links; AI verdict cards weren't sticky on re-scan), one stale link to the dissolved EA Delivery route, two scan-picker edge cases, and the docs the original PR deferred.

### Added
- **`/grc` user manual** (English source + 7 locale variants) covering the Governance / Risk / Compliance tabs, deep-link query params, and permissions. The mkdocs nav now lists "GRC" between "EA Delivery" and "Risk Register" in all 8 navs. The Risk Register and TurboLens Security & Compliance pages now point at the new GRC home.

### Fixed
- **CVE re-scan no longer wipes user state.** `run_cve_scan` used to delete every `TurboLensCveFinding` at the start of every run, resetting user-set status (acknowledged / mitigated / etc.) and severing `risk_id` back-links to promoted Risks. It now upserts by `(card_id, cve_id)`: scanner-side fields refresh from NVD, but `status` and `risk_id` are preserved. Vanished rows are deleted only when untouched (`status="open"` and no Risk).
- **User AI verdict is sticky in both directions across re-scans.** The verdict endpoint (`POST /security/compliance-findings/{id}/ai-verdict`) writes `attributes.hasAiFeatures = true` or `false`. `detect_ai_bearing_cards` previously only consulted the subtype, so verdicts in either direction were silently re-evaluated on the next scan. Now: `=true` cards are always in scope (even if the LLM misses them); `=false` cards are always out of scope (even if their subtype matches `AI_SUBTYPES` and even if the LLM would have flagged them). Cards with no verdict still fall through to subtype + LLM detection as before — that is the whole point of the LLM scan.
- **Card Detail → Risks tab "View Risk Register" button** now navigates to `/grc?tab=risk` instead of the dissolved `/ea-delivery?tab=risks` (which redirected to the EA Delivery report and stripped the query param, landing the user on the wrong page).
- **Compliance scan no longer silently widens to all regulations** when the caller-supplied filter resolves to an empty list (typo, or admin disabled the regulation). It returns a no-op summary tagged with `skipped_reason="no_matching_enabled_regulations"` so the run record completes cleanly without an unintended LLM fanout.
- **`ComplianceFindingOut.decision` Pydantic default** is now `"new"` (the post-migration-081 lifecycle starting state) instead of the legacy `"open"`. The accompanying `ComplianceFindingDecisionUpdate` docstring lists the actual lifecycle states with a pointer to `compliance_lifecycle_allowed`.
- **`GET /security/compliance` hides `auto_resolved=True` rows by default** (mirrors the per-card endpoint). Old rows stuck at `auto_resolved=True` from pre-PR-#536 scans no longer surface as live findings until the next scan clears them. Pass `include_auto_resolved=true` to opt into the audit-trail view.
- **Hardcoded hex literals in newly-introduced GRC and Regulations admin files** replaced with the matching theme tokens (`brand.primary`, `SEVERITY_COLORS.high`, `surface.light.paper`, `CARD_TYPE_COLORS`). Removes the duplicate `CARD_TYPE_HEX` map in `ComplianceFilterSidebar`.

## [1.11.0] - 2026-05-13

The fixed list of 6 compliance regulations is gone. Admins can now CRUD compliance frameworks from a new **Regulations** tab under Admin → Metamodel, enable/disable individual frameworks (defaults can be disabled but not deleted), and add their own (internal control policies, sector regulations like HIPAA, etc.). The Compliance register, manual finding entry, and risk promotion now work even when no AI provider is configured.

### Added
- **`/metamodel/compliance-regulations` CRUD** (GET / POST / PATCH / DELETE). Backed by a new `compliance_regulations` table (key, label, description, is_enabled, built_in, sort_order, translations JSONB). Built-in regulations can be edited and disabled but never hard-deleted; custom regulations can be deleted. Read access is open to any authenticated user; writes require `admin.metamodel`. Migration `082_compliance_regulations` creates the table and seeds the 6 historical defaults (EU AI Act, GDPR, NIS2, DORA, SOC 2, ISO 27001) with `built_in=True`. `seed_metamodel` mirrors the seed for fresh DBs that come up via `create_all`.
- **Regulations tab under Admin → Metamodel.** Card-list UI with create / edit dialog, enable / disable switch, per-locale label translations, and a "built-in" chip on the protected defaults. The description field is the assessment-scope text that the AI scanner consumes — admins never write raw prompts.
- **`useComplianceRegulations` singleton hook** (inflight-promise pattern, mirrors `useBpmEnabled` etc.) with `enabled` / `byKey` selectors and a top-level `invalidateComplianceRegulations` for bootstrap priming.
- **`/settings/bootstrap` now returns `compliance_regulations`** so the Security tab, manual finding dialog, and compliance register get the dynamic list on first paint, with zero extra round-trips.

### Changed
- **Compliance scanner reads from the DB**, not hard-coded constants. `assess_regulation()` builds its prompt from the regulation's label + description, and `run_compliance_scan()` iterates the union of enabled regulations × the optional request filter. Adding a new regulation in the admin UI is enough to include it in the next scan.
- **`GET /security/compliance` rollup is orphan-tolerant.** It now returns one bundle per (enabled regulation ∪ regulations with findings), carrying `label`, `is_enabled`, and `is_known` flags so the frontend can render disabled regulations and orphan findings under muted tabs. Historical findings are never hidden when a regulation gets disabled or deleted.
- **`POST /turbolens/security/compliance-findings` accepts any DB-known regulation** (enabled or disabled), not just the old 6-key tuple. Adding custom regulations now flows through to manual finding entry automatically.
- **TurboLens Security tab gates the scan triggers on AI being configured**, but the compliance register, manual create-finding dialog, risk promotion, and CSV export remain available without AI. The page now shows an inline notice instead of pretending scans are runnable.
- **Compliance heatmap, scan picker, register tabs, manual-create dialog, finding detail drawer, and card-detail Compliance tab** all resolve regulation labels from the singleton hook with i18n fallback for the 6 built-ins, so custom regulations show their admin-set label and any locale translation.
- **Frontend `RegulationKey` is now a free `string`** instead of a 6-key literal union, reflecting the dynamic nature of the list.

### Removed
- `SUPPORTED_REGULATIONS`, `REGULATION_LABELS`, `REGULATION_PROMPTS` constants from `app/services/turbolens_security.py` and `app/schemas/turbolens.py`. The hard-coded `REGULATIONS` array on three frontend files (`TurboLensSecurity.tsx`, `CreateComplianceFindingDialog.tsx`, and the inline tab list) is gone.

### Fixed
- **Re-scan no longer destroys hand-curated state.** `run_compliance_scan` used to (a) overwrite the body of every re-emitted finding with the new AI output and (b) force-transition every finding the new scan didn't re-emit to `decision="verified"` + `auto_resolved=True` — which silently wiped manual findings, acknowledged decisions, severity overrides, and any handwritten gap / evidence / remediation. Re-scans are now minimal-touch: a re-emitted row only updates `last_seen_run_id` / `run_id`; body and decision are never modified. Verifying / closing remains a user decision via the lifecycle workflow.
- **Re-scan no longer hides findings the LLM didn't re-emit this run.** Previously, any finding absent from the new scan got `auto_resolved=True` and disappeared from the default Compliance grid filter — combined with LLM non-determinism, the visible-finding count silently shrank every scan. The auto-resolve transition is now removed entirely. Every existing row in the scanned regulations is explicitly cleared to `auto_resolved=False` on each scan, which also un-sticks rows stuck at `auto_resolved=True` from older scans run against the previous logic.

## [1.10.0] - 2026-05-12

Full introduction of the **GRC** (Governance, Risk and Compliance) module — a new classically-named top-level home that consolidates governance concerns previously scattered across `/ea-delivery` and TurboLens. The same release dissolves the legacy `/ea-delivery` page, lifts SoAW management onto the Initiative card, relocates the Initiatives workspace under **Reports › EA Delivery**, and makes compliance findings **stateful** with a per-finding decision workflow so reviewer decisions and risk-promotion back-links survive re-scans.

### Added
- **New `/grc` top-level module with three tabs: Governance · Risk · Compliance.** Reachable from the main nav. Each tab is URL-driven (`?tab=…`) so deep links and browser back/forward work. Permission-gated on the new `grc.view` key.
- **Governance subtabs** (URL-driven `?sub=…`): **Principles** (read-only render of active EA Principles, pulled from `/metamodel/principles`), **Decisions** (full ADR grid with the «New decision» button, pulled from `/adr`). Both panels lazy-load and share the same suspense fallback.
- **Risk tab** embeds the existing TOGAF Risk Register (`RiskRegisterPage`) unchanged. New route `/grc/risks/:id` replaces `/ea-delivery/risks/:id` for risk detail; legacy URLs redirect.
- **Compliance tab** embeds the existing CVE + Compliance scanner (formerly TurboLens > Security & Compliance). EU AI Act / GDPR / NIS2 / DORA / SOC 2 / ISO 27001 coverage, semantic AI detection, risk-promotion flow — all unchanged, just relocated to the conceptually correct home. The Compliance tab is gated on an AI provider being configured.
- **SoAW tab on the Initiative card.** Visible on every `card.type === "Initiative"` card detail, slotted right after Card (matches the BPM Process Flow tab pattern). Lists this initiative's SoAWs with title, status chip, revision number and updated-at; per-row Open / Preview / Delete actions. The **New SoAW** button reuses the same `CreateSoAWDialog` as the EA Delivery report, pinned to the current initiative.
- **`CreateSoAWDialog` is now a standalone, reusable component** (`features/ea-delivery/CreateSoAWDialog.tsx`). Lifted out of the deleted EADeliveryPage so the same dialog powers the SoAW tab (pinned via `fixedInitiativeId`) and the EA Delivery report (free choice).
- **EA Delivery Report at `/reports/ea-delivery`.** The hierarchical Initiatives + Diagrams + ADRs + SoAWs workspace lives here now, surfaced from the **Reports** dropdown in the top nav. Same data, same `InitiativesTab` component, leaner shell.
- **New permission group `grc`** with two keys: `grc.view` (gate the module, granted to `viewer`, `member`, `bpm_admin`, `admin`) and `grc.manage` (granted to `member`, `bpm_admin`, `admin`). Risk and Compliance subtabs continue to honour the existing `risks.view` / `risks.manage` / `security_compliance.view` / `security_compliance.manage` permissions on top of `grc.view`. Migration `077_grant_grc_default_roles` follows the canonical `069_grant_costs_view_default_roles` pattern: existing role rows get the new keys merged in via `jsonb_build_object`; custom roles untouched.
- **Decision workflow on every compliance finding.** Each row now carries a `decision` value (`open` / `acknowledged` / `accepted` / `risk_tracked` / `auto_resolved`) plus reviewer, timestamp, and rationale fields. Users can **Acknowledge** (reviewed, no action) or **Accept** (explicit decision not to remediate, rationale required) directly from the finding card. Promoting a finding to a Risk automatically transitions it to `risk_tracked`.
- **Findings survive re-scans.** `run_compliance_scan` now upserts by a stable `finding_key` (hash of scope + card + regulation + article + first-200-chars-of-requirement) instead of deleting and re-inserting. Decisions, reviewer metadata, and `risk_id` back-links are preserved. Findings the new scan no longer reports get flagged `auto_resolved=true` (with the original `risk_id` intact) so the audit trail stays coherent.
- **`PATCH /turbolens/security/compliance-findings/{id}`** — sets the decision and optional review note. `accepted` requires a rationale. `risk_tracked` and `auto_resolved` are not user-settable. Guarded by `security_compliance.manage`.
- **`GET /cards/{id}/compliance-findings`** — list compliance findings scoped to a single card, ordered by severity. Supports `?include_auto_resolved=true` to surface historical rows.
- **Filter bar on the GRC Compliance tab** with toggle chips for compliance status, severity, decision; an *AI-detected only* checkbox; and an *Include auto-resolved* checkbox. Defaults show all active findings per regulation subtab. Heatmap drill-through still works as a transient pre-filter that can be cleared inline.
- **Side card panel** opens when you click a card name in a compliance finding — reuses the existing `CardDetailSidePanel` already used by Inventory, Dependencies, BPM, and most reports. No more leaving the Compliance view to inspect a card.
- **New Compliance tab on the Card Detail page** (gated by `security_compliance.view`). Lists every compliance finding linked to that card with regulation, article, status, severity, decision, and the same Acknowledge / Accept / Create risk / Open risk actions as the GRC tab. Mirrors the existing Risks-on-a-card pattern.
- **Migrations** — `077_grant_grc_default_roles` grants the default GRC role permissions; `078_compliance_finding_durability` adds `finding_key`, `decision`, `reviewed_by`, `reviewed_at`, `review_note`, `last_seen_run_id`, and `auto_resolved` columns to `turbolens_compliance_findings`, backfills `finding_key` for every existing row using the same recipe as the runtime upsert, and marks rows already promoted to a Risk as `decision = "risk_tracked"`.
- **i18n** — new `grc` namespace with full translations across all 8 locales (en/de/fr/es/it/pt/zh/ru). New `reports.eaDelivery` and `cards.tabs.soaw` keys added to `nav.json` and `cards.json` for the relocated surfaces. New compliance decision / filter / action labels added to `admin.json` and the new `compliance.cardTab.*` group plus `tabs.compliance` added to `cards.json`, all replicated across the 7 non-English locales.
- **Compliance findings AG Grid.** The GRC Compliance tab now renders findings in a compact AG Grid (severity, status, article, card, requirement, decision, AI flag) with a **Group by card** toggle that sorts adjacent rows by impacted card and renders a divider between clusters. Row click opens a left-anchored Finding details drawer with full body, evidence, gap, remediation, and inline acknowledge / accept / reopen actions. The drawer's «Open impacted card» button swaps the slot to the existing `CardDetailSidePanel` — only one drawer is ever shown at a time (clicking outside closes it).
- **Right-collapsing filter sidebar on the GRC Compliance tab** (`ComplianceFilterSidebar`) follows the same expandable-rail pattern as `InventoryFilterSidebar`. Hosts the status / severity / decision / card-type chip filters plus *AI-detected only* and *Include auto-resolved* toggles. The previous inline filter Paper was retired.
- **`hasAiFeatures` (Yes/No) attribute** on both **Application** and **IT Component** card types, in the *Application Information* / *Component Information* sections respectively. Translated into all 8 locales via `seed.py`. Migration `079_add_has_ai_features_field` appends the field idempotently to existing `card_types.fields_schema` rows so admin customisations are preserved.
- **`POST /turbolens/security/compliance-findings/{id}/ai-verdict`** captures the user's verdict on the scanner's AI detection: **Confirm** writes `hasAiFeatures=true` on the impacted card, **Reject** writes `false`. Both stamp the finding as `acknowledged` with `AI verdict: confirmed|rejected` as the review note. Requires `security_compliance.manage`. Surfaced in the new finding drawer as two prominent buttons that appear only when `ai_detected=true`.
- **Compliance scanner prompt now explicitly enumerates Applications *and* IT Components.** The semantic AI detector previously read App-centric; the rewritten prompt nudges the LLM to assess SaaS / PaaS / IaaS / software / AI Models / hardware equally, with examples covering LLM libraries, inference SaaS, and vector databases. The scan scope already included IT Components — this is a prompt-wording fix that improves recall on hidden AI inside components.
- **`card_type` on `ComplianceFindingOut`.** The server now returns the impacted card's type alongside `card_name`, enabling the new card-type filter and clearer drill-through. Backfilled in `_load_card_meta` (one query, used by every compliance read endpoint).
- **Compliance finding lifecycle.** Replaces the flat `decision` values with a real 5-state main path — `new → in_review → mitigated → verified` — plus side branches `risk_tracked / accepted / not_applicable`. The lifecycle is rendered inline in the Finding Detail drawer as a horizontal phase timeline (mirroring the Card Lifecycle visual in `LifecycleSection.tsx`): current phase haloed, gradient fill flows through every reached phase, side-branch state shown as an overlay badge, `auto_resolved=True` shown as a separate "Re-scan didn't see it" chip. Allowed forward transitions render as inline action buttons under the timeline.
- **`Risk → Finding` back-propagation.** New `app.services.compliance_risk_sync.propagate_risk_to_findings` is called from `PATCH /risks/{id}` (on status change) and `DELETE /risks/{id}`: when a linked Risk moves to `mitigated`/`monitoring`, the finding becomes `mitigated`; `closed` → `verified`; `accepted` → `accepted` (with the Risk's `acceptance_rationale` copied into the finding's `review_note`); deleting the Risk re-opens the finding to `in_review`. Idempotent and respects the existing 409 guard on direct-edits while a Risk is open.
- **Auto-resolved decoupled from lifecycle.** `run_compliance_scan` now treats `auto_resolved` as a pure boolean flag: when a re-scan no longer reports a finding, the row is flagged `auto_resolved=true` and the lifecycle transitions to `verified` (unless `risk_tracked`, in which case the linked Risk owns closure). A re-surfaced auto-resolved finding flips back to `in_review` so a human re-checks.
- **`COMPLIANCE_LIFECYCLE_COLORS`** added to `frontend/src/theme/tokens.ts` alongside `COMPLIANCE_LIFECYCLE_MAIN_PATH` / `_SIDE_BRANCHES` — the lifecycle visual sources colours from tokens, never hex.
- **Compliance grid: group-by-card on by default + per-user persistence** via a new `turboea_grc_compliance_prefs` localStorage key (mirroring the Inventory page's `loadPrefs/savePrefs` pattern). The Card column is pinned left and emphasised on the first row of each cluster.
- **Compliance filter sidebar: checkboxes, not coloured chips.** Status / Severity / Lifecycle / Card-type filters all render as `List + Checkbox` rows with a small coloured dot before the label — the "selected vs unselected" affordance is now obvious, and the Inventory sidebar's pattern is mirrored exactly.
- **Migration 081** rewrites old `decision` values to the new lifecycle: `open → new`, `acknowledged → in_review`, `auto_resolved → verified`. `accepted` and `risk_tracked` keep their meaning. Idempotent.
- **i18n** — new lifecycle labels + help strings + grid/filter labels across all 8 locales; old `_open` / `_acknowledged` / `_auto_resolved` keys removed.
- **AG Grid parity with Inventory (Risk + Compliance).** The two GRC grids now mirror the Inventory grid's configuration exactly: `defaultColDef = { sortable, filter, resizable }`, no pagination, no row/header height overrides, AG Grid's native `loading` overlay (no centred `CircularProgress`), no custom `overlayNoRowsTemplate`, `getRowId` + `getRowStyle` (closed/accepted risks dim, auto-resolved findings dim), per-user `sortModel` persisted to localStorage. The Risk filter sidebar gains the Filters / Columns tabbed header that the Compliance sidebar already has; locked columns (Reference / Title / Initial level for Risk; Card / Severity / Requirement for Compliance) can't be hidden. Per-grid prefs keys: `turboea_grc_risks_prefs`, `turboea_grc_compliance_prefs`.

### Changed
- **TurboLens loses its Security & Compliance tab.** The tab and its label have been removed from `TurboLensPage.tsx`; the component itself (`TurboLensSecurity.tsx`) is untouched and is now consumed by the GRC Compliance tab. Permissions, API routes (`/api/v1/turbolens/security/*`), and CVE / compliance scan history are unchanged. Bookmarks to `/turbolens?tab=security` will silently land on the default Dashboard tab — point users to `/grc?tab=compliance` instead.
- **`/ea-delivery` page dissolved.** The route now `301`-redirects to `/reports/ea-delivery`. EA Delivery is no longer a top-level nav item; it appears as a child entry under the **Reports** dropdown (`reports.eaDelivery` key in `nav.json`). When PPM is disabled, EA Delivery is promoted back to a top-level nav item to preserve discoverability.
- **Risk components physically moved** from `features/ea-delivery/risks/` to `features/grc/risk/` via `git mv` so blame is preserved. All consumer imports (App.tsx, GrcPage.tsx, GrcPage.test.tsx, RisksTab.tsx, TurboLensSecurity.tsx, security.test.ts) updated. `RiskDetailPage`'s back-navigation switches from `/ea-delivery?tab=risks` to `/grc?tab=risk`.
- **Legacy risk routes redirect** to their GRC successors: `/ea-delivery/risks` → `/grc?tab=risk`, `/ea-delivery/risks/:id` → `/grc/risks/:id` (preserving the id via a small wrapper). Existing bookmarks survive transparently.
- **SoAW and ADR editor routes** (`/ea-delivery/soaw/:id`, `/ea-delivery/adr/:id`) are unchanged. The files still live in `features/ea-delivery/` — they're SoAW / ADR editors, not EA Delivery page artefacts. Moving them was out of scope for this release.
- **`promote_compliance_finding`** now stamps `decision="risk_tracked"`, the reviewing user, and the review timestamp on the finding alongside the existing `risk_id` link. Promotion is still idempotent — a re-promote returns the existing Risk.

### Removed
- **`features/ea-delivery/EADeliveryPage.tsx`** (939 lines) and its 23 test cases have been deleted. The tab-switching shell + principles/decisions/ADR-list code paths are no longer needed (those tabs are now in `/grc`). The Initiatives workspace logic was rewritten lean (~330 lines) as `features/reports/EaDeliveryReport.tsx`.

### Notes
- **Docs and screenshots** for the relocated surface (`/reports/ea-delivery` + the SoAW tab on Initiative cards, plus the new `/grc` module) are deferred to a follow-up — the user-visible end state stabilises with this release, so the docs refresh can land in a single docs-only PR without churn.
- **CVE findings still wipe and re-insert on each scan.** They already have an independent `status` workflow, so risk-promotion loop-back is only partially affected. Applying the same `finding_key` upsert pattern is a clean follow-up; flagged for a later PR rather than expanded here to keep the change focused.

## [1.9.1] - 2026-05-12

### Fixed
- **Pending Invitations list now tracks who has actually accepted the invite** (#539). Pre-fix, the row never went away — every install accumulated stale invitations for active users. The new semantics: an invitation is *pending* until the user signs in for the first time (`users.last_login IS NULL`). Three cooperating changes close the gap:
  1. **`GET /users/invitations` filter** uses `last_login IS NULL` as the «pending» criterion. An admin who has set a password on the user's behalf (`PATCH /users/{id}`) has not *accepted* anything — the row stays on the list so admin can still resend. Once the user signs in, the row disappears.
  2. **`POST /auth/login`** marks the user's `last_login` (existing behavior) and now also drops the matching SsoInvitation row on first login.
  3. **`POST /auth/set-password`** (legacy email-link path) now sets `last_login` in addition to deleting the matching SsoInvitation — set-password effectively logs the user in by returning a token. The SSO callback was already deleting on the relevant branches.

### Changed
- **`PATCH /users/{id}` no longer drops the SsoInvitation when admin sets a password.** Admin setting credentials on the user's behalf is *not* acceptance — the user still has to sign in. The endpoint continues to clear `password_setup_token` so the legacy email setup link can no longer overwrite the admin-chosen password.
- **Password is mandatory when creating a local account** (SSO disabled). `POST /users` now returns 400 if `password` is omitted and SSO is not enabled. The old "leave password blank to send a setup link by email" flow was a footgun: it created a User in a pending-setup state with no clean acceptance path. SSO-enabled installs are unaffected — admins can still invite a user without a password and let them sign in via SSO.
- **Login error no longer points to a non-existent email setup link.** When a local account has no `password_hash`, `POST /auth/login` now returns a generic 401 (instead of *"Password not set yet. Check your email for the setup link."*, which referenced a flow that no longer exists for new accounts).
- **Invite email template simplified.** The branch that sent a "click here to set your password" link is removed — when SSO is enabled the email points users to sign in, when SSO is disabled it confirms the password has been set by the admin.
- **Frontend invite dialog requires a password when SSO is disabled** — the password field is marked required, blocks submit on empty, and the help text reflects the new flow in all 8 supported locales.
- **SSO-mode invites without a password now set `auth_provider="sso"` on the new User** (was `"local"` by default). Without this, the SSO callback's "link existing user" branch refused to attach a `sso_subject_id` with the `auth_provider == "local"` guard, so invited users could never actually accept the invitation. Local-mode invites (password supplied) still get `auth_provider="local"` as before.

### Backend
- **Migration `076_purge_stale_sso_invitations`** — one-shot cleanup that deletes `sso_invitations` rows whose email matches a User who has actually signed in at least once (`last_login IS NOT NULL`). Removes the bloat accumulated by every install that ran on the pre-fix code paths, while keeping invitations visible for users whose accounts admin pre-provisioned but who never logged in. Idempotent (re-running drops nothing the second time); downgrade is a no-op since deleted invitations can't be reconstructed.

## [1.9.0] - 2026-05-12

**Provider / Consumer roles on Application↔Interface relations.** An
Interface is a contract between two Applications — a Provider and a
Consumer (with Bidirectional as the peer case). Turbo EA now models
this explicitly without splitting the metamodel.

### Added
- **Application role attribute** on `relAppToInterface`
  (Provider / Consumer / Bidirectional). Stored in
  `relations.attributes.flowDirection` to keep the storage schema
  neutral; surfaced in the UI as canonical EA role terminology.
- **Role-bucketed relation list** on the Interface card detail:
  `relAppToInterface` relations are split into "Provider Applications"
  and "Consumer Applications" sub-sections (Bidirectional apps appear
  in both). The same split applies in reverse on the Application card
  ("Provided Interfaces" / "Consumed Interfaces"). Unspecified
  relations get their own bucket so existing data isn't hidden.
- **Inline editor** on every relation row: a directional Material
  Symbol (`arrow_forward`, `arrow_back`, `sync_alt`) appears once a
  role is set; an unset dashed placeholder invites the user to assign
  one. Click to edit in a popover.
- **Optional details section** in the Add Relation dialog and in the
  diagram-side Relation Picker — appears only when the chosen relation
  type carries a schema, never blocks creation.
- **Dependency diagram (LDV) honours direction**: each
  Application↔Interface edge renders with arrowheads matching the
  Provider / Consumer / Bidirectional role, and the edge label is
  prefixed with `→`, `←`, or `↔` so the meaning is readable on
  monochrome print.

### Changed
- `relInterfaceToDataObj` no longer carries the flow-direction
  attribute. A DataObject is the payload an Interface transfers, not
  a direction-bearing endpoint.

### Backend
- Migration `074_relation_flow_direction.py` seeds the attribute on
  `relAppToInterface` using the guarded-UPDATE pattern, so
  admin-customised relation types are not overwritten.
- Migration `075_drop_flow_direction_from_interface_dataobj.py`
  reverses the equivalent change on `relInterfaceToDataObj`, again
  guarded so admin additions are preserved.
- `/reports/dependencies` edges now include `attributes` so the LDV
  can read `flowDirection` per edge.

## [1.8.0] - 2026-05-12

Diagramming overhaul — LeanIX-inspired UX on top of the embedded DrawIO editor.

### Added
- **Insert Cards dialog** with type chips, counts, search, and multi-select (with *Insert all* confirm past 50 results).
- **Per-relation-type Expand menu** on every card with three sections: *Show Dependency* (multi-select), *Drill-Down*, *Roll-Up*. Counts come from one `GET /cards/{id}/relation-summary` round-trip.
- **Drill-Down** turns a card into a swimlane container holding its picked children.
- **Roll-Up** wraps the current card + selected siblings inside a new parent container.
- **Right-click actions**: *Change Linked Card*, *Unlink Card*, *Link to Existing Card*, *Convert to Card*, *Convert to Container*.
- **View perspective dropdown** that recolors cells by card type (default), approval status, or any single-select field on the types currently on the canvas. Persists in `diagram.data.view` with a floating legend.
- **Hierarchy on canvas**: drag-in/drag-out of a same-type container prompts to attach/detach via `parent_id`; cross-type drops snap back; confirmed moves queue in a *Hierarchy Changes* bucket in the Sync drawer.
- **Robustness**: beforeunload warning when work is unsynced, local autosave every 5 s with restore prompt on reopen, louder "N unsynced" toolbar pill.
- **Edge-delete confirmation dialog** for edges carrying a real `relationId`. *No* re-inserts the edge in place.

### Changed
- **Card removal is visual-only.** Deleting a card from the canvas no longer prompts to archive; the card stays in inventory and its connected relation-edges silently disappear with it. Hand-drawn arrows are never auto-removed.

### Fixed
- Copy/paste of a synced card now deduplicates reliably.
- Edge deletions between expanded cards now open the confirm dialog.
- Restoring an autosaved draft no longer grey-stubs cards or strips chevron overlays.
- Drill-Down / Roll-Up / Show Dependency skip neighbours already on the canvas instead of duplicating them.
- Roll-up / drill-down are blocked when they would create a duplicate parent container.
- Collapse, restore, and container-delete no longer trigger stray "delete this relation?" dialogs.
- *Link to Existing Card* now works on plain DrawIO shapes drawn from the toolbar.
- *View Card Details* is hidden on unsynced cells.

### Backend
- `GET /cards/{id}/relation-summary` — per-relation-type counts + hierarchy block for the Expand menu.
- `GET /cards/counts` — per-card-type ACTIVE counts for the Insert dialog's type chips.
- `GET /cards?ids=…` — batch fetch by UUID list (used by the view-perspective recolor pass).
- Synced relation edges persist `relationId` so canvas-side deletes can issue the right `DELETE /relations/{id}`.

## [1.7.0] - 2026-05-11

### Added
- **Macro Capabilities — a new executive-level tier above L1.** The Capability Catalogue now consumes the `_macro-capabilities` artefact introduced in [`turbo-ea-capabilities` PR #85](https://github.com/vincentmakes/turbo-ea-capabilities/pull/85) (wheel `2026.5.11.505`). Cross-Industry ships 9 macros (MC-10 … MC-90) that partition its 41 L1s; any industry that adds macros later is picked up automatically. Macros render as a top tier above L1 in the catalogue browser, can be imported into the inventory as parent BusinessCapability cards, and their `capability_ids` rewrite the `parent_id` of the L1s they group so the import lands an instant Macro → L1 → L2 → L3 hierarchy. Existing standalone L1 imports are auto-relinked under the new macro on a subsequent macro import — surfaced in the existing `relinked` bucket of the import response.
- **`Macro` option on the BusinessCapability `capabilityLevel` enum**, with translations for all 8 locales. New imports get `capabilityLevel="Macro"`; pre-existing L1s keep `"L1"` even after relink. Migration `073` adds the option to existing installs.

### Changed
- **`BusinessCapability` hierarchy depth limit is now 6 for macro-rooted chains** (Macro → L1 → L2 → L3 → L4 → L5). Non-macro chains keep the prior 5-level cap unchanged. The macro-aware depth math in `cards._sync_capability_level` and `cards._check_hierarchy_depth` subtracts 1 from the chain depth when the root carries `capabilityLevel="Macro"`, so an L1 reparented under a macro stays `"L1"` and a 5-level descendant subtree under a macro still passes the depth gate.
- **Capability catalogue sort is now prefix-family-aware.** `MC-` ids always sort before `BC-` ids inside the catalogue browser; numeric ordering inside each family is unchanged (`BC-1.10` after `BC-1.9`, `MC-90` before `MC-100`). Without this the old comparator NaN-sorted any non-`BC-` id.
- **`CapabilityMapReport` recognises macros as level-0 roots,** so the "Level 1" / "Level 2" dropdown labels each tier correctly when macros are present (without this, every label would silently shift one slot).
- **Pinned `turbo-ea-capabilities>=2026.5.11.505`** in `backend/pyproject.toml` so installs pick up the macro artefact.

## [1.6.3] - 2026-05-10

### Performance
- **Inventory boot is materially faster — second pass.** Real-world HAR capture revealed that even after the 1.6.1 bootstrap work, navigating to `/inventory` still fanned out to ~13 boot-time GETs. Two follow-up fixes close that:
  - **`/ai/status` is now a singleton hook.** Four components (`CardDetailSidePanel`, `CreateCardDialog`, `CardDetail`, `PortfolioReport`) used to each fire their own `api.get("/ai/status")` from a bare `useEffect`; on Inventory all three concurrent mounts produced three duplicate requests per page load. They now share `useAiStatus()` with the same `_cache` + `_inflight` + `_listeners` pattern as the sibling singleton hooks, so all consumers attach to one fetch. Top-level `invalidateAiStatus(value?)` export mirrors the sibling hooks for cache invalidation after admin edits.
  - **`primeBootstrap()` is now awaited** in `useAuth.loadUser` before the authenticated UI mounts. Previously it was fire-and-forget, so every per-hook fallback fetch (`/settings/date-format`, `/settings/app-title`, `/settings/bpm-enabled`, `/settings/ppm-enabled`, `/settings/enabled-locales`, `/settings/currency`) raced bootstrap and fired its own `GET` because the singleton cache was still empty when the component mounted. Awaiting bootstrap adds one round-trip to first paint after login but eliminates seven redundant boot fetches that race on every page navigation. On a slow-DB instance this is a large net win; on a healthy backend it's invisible.

## [1.6.2] - 2026-05-10

This release is a stress-test pass: shaking out a real-world large-dataset workflow (the bundled 9329-entry capability catalogue plus thousands of demo cards on a real Unraid install) surfaced two unrelated UI regressions where bulk frontend operations fanned out an unbounded number of parallel HTTP requests. Both are fixed here, plus a third unrelated regression to the `BusinessProcess` card-type colour spotted along the way.

### Fixed
- **Catalogue imports no longer crash on large selections.** Importing more than 2000 entries from the Capability / Process / Value Stream catalogue used to fail with a 422 (the backend caps `catalogue_ids` at 2000 per request, and the UI sent everything in one shot — selecting all 9329 capabilities reliably blanked the dialog and tripped the React error boundary). The frontend now batches the selection into chunks of 500 and POSTs them sequentially with a per-batch progress bar; partial failures preserve already-committed batches and report how far the import got.
- **Bulk archive / bulk delete no longer trip Chrome's `ERR_INSUFFICIENT_RESOURCES` or report cascade-race responses as failures.** The Inventory used to dispatch one parallel `POST /cards/{id}/archive` (or `DELETE /cards/{id}`) per selected card; with thousands of cards Chrome's per-origin socket pool exhausted before the requests left the browser. Two intermediate frontend workarounds (a 5-worker queue, then a "treat 400/404 as idempotent" adapter) didn't fully solve it because the per-card endpoints aren't designed to compose into a coherent batch. **New approach: server-side `POST /cards/bulk-archive` and `POST /cards/bulk-delete` endpoints** that take the full id list and process it in a single database transaction — no parallel HTTP fan-out, no cascade race (parent + descendant in the same input both end up in the desired state because they're resolved together), no per-card retry logic on the client. The frontend dialog now makes one round-trip per bulk action instead of N. Skipped items (already-archived, missing, etc.) are reported in a structured `skipped` list rather than as errors.

### Added
- **Mass restore from Inventory.** When viewing archived cards (filter "Show archived") and selecting multiple, a *Restore* button now appears alongside *Permanently delete*. Backed by the new `POST /cards/bulk-restore` endpoint, which mirrors `bulk-archive` for the inverse operation: one transaction, structured `skipped` reporting (`already_active` / `not_found`), idempotent semantics. Works with selections of any size — the bulk endpoint caps each request at 10 000 cards.
- **`BusinessProcess` card type built-in colour restored to `#028f00`.** The seed default had drifted to `#e65100` (orange); existing installs on the original colour were unaffected, but any reseed picked up the wrong default. Migration `072` performs a guarded `UPDATE` on the `card_types` row only if its colour still matches the drifted value, so customers with the original colour or with admin-customised colours are left untouched. Hardcoded `#e65100` / `#8e24aa` fallbacks in `ProcessNavigator` and the dashboard activity stream were realigned to the new token, and the `CLAUDE.md` metamodel reference table (which had been wrong since the relationship-rework commit) plus `frontend/UI_GUIDELINES.md` were corrected.

### Changed
- **Built-in metamodel default convention.** `CLAUDE.md` now documents that editing a built-in card type's `color` / `icon` / `label` in `seed.py` has zero effect on existing installs (the seed only inserts missing rows), and that any such change must be paired with a guarded `UPDATE` migration. `072_restore_business_process_color.py` is the canonical pattern.

## [1.6.1] - 2026-05-10

### Performance
- **App boot is materially faster.** Three independent fixes collapse the per-page-navigation chatter that used to dominate boot time on the inventory and dashboard pages.
  - Module-level singleton hooks (`useMetamodel`, `useDateFormat`, `useCurrency`, `useBpmEnabled`, `usePpmEnabled`, `useTurboLensReady`) had a race where multiple components mounting simultaneously each saw an empty cache and fired their own `GET`. They now share a single inflight promise, so concurrent first-callers attach to one fetch instead of N. The pattern is now documented in `CLAUDE.md` under Frontend Conventions so any new singleton hook follows it from the start.
  - **New `GET /api/v1/settings/bootstrap`** returns currency, date format, app title, BPM/PPM/TurboLens toggles, enabled locales, fiscal-year start, BPM row order, and the principles-tab toggle in one round-trip. The frontend calls it once after login (`useAuth.loadUser`) and primes each per-hook singleton cache via top-level `invalidate*` exports so first-mount components skip their own `GET`. Per-endpoint reads remain for selective refresh after admin edits. New boot-time public settings should be added to bootstrap rather than introducing another per-setting endpoint.
  - **Default-logo / default-favicon redirects now carry `Cache-Control: public, max-age=300`,** so browsers stop re-doing the round-trip on every page navigation. The static target was already cached by nginx; only the redirect step was un-cached.

### Security
- **Removed unused `gosu` binary from the bundled `db` image.** The upstream `postgres:18-alpine` image bundles a `gosu` binary built against an older Go stdlib that Trivy flags for 8 CVEs (`CVE-2026-33811`, `-33814`, `-39820`, `-39823`, `-39825`, `-39826`, `-39836`, `-42499`). `gosu` is only invoked by the entrypoint when running as root to drop privileges; our image runs as a fixed non-root UID, so the binary was never invoked at runtime. Deleting it during image build closes all 8 alerts without changing observable behaviour.

## [1.6.0] - 2026-05-09

### Upgrade notes

- **GHCR image users: pull the new `docker-compose.yml` too, not just the image.** The bundled `turbo-ea-capabilities` wheel grew significantly in this release (now 9329 capabilities + 1273 processes + 64 value streams), and the catalogue browsers exercise it on every visit. The default `BACKEND_MEMORY_LIMIT` was bumped from `512M` → `2G` to accommodate this. If you only run `docker compose pull && docker compose up -d` without also pulling the new compose file (or without removing an explicit `BACKEND_MEMORY_LIMIT=512M` from your `.env`), your container keeps the old 512M cap and may OOM-cycle on first hit to a catalogue page or any large `?page_size=` inventory request. The safe upgrade flow is:
  ```bash
  git pull              # picks up the new docker-compose.yml + .env.example
  docker compose pull   # pulls the new images
  docker compose up -d
  ```
  Symptoms of the old cap on the new image: `docker compose ps` shows `Up Xs (healthy)` flickering, `dmesg | grep oom` shows `Memory cgroup out of memory: Killed process … (uvicorn) anon-rss:5XXMB`, and the browser shows a wave of `502` errors on every endpoint. Bumping the cap to `1G` (or removing the `BACKEND_MEMORY_LIMIT` line entirely so the new `2G` default kicks in) resolves it.

### Added
- **Process Catalogue** at `/process-catalogue` — browse the bundled APQC-PCF business-process tree (Category → Process Group → Process → Activity, ~1200 entries) and import selected entries as `BusinessProcess` cards in bulk. Subtypes are derived from the catalogue level; hierarchy is preserved through `parent_id`. On import, `relProcessToBC` (supports) relations are auto-created to every existing `BusinessCapability` whose ID appears in the process's `realizes_capability_ids` (skipped silently when the target card hasn't been imported yet).
- **Value Stream Catalogue** at `/value-stream-catalogue` — browse the bundled value-stream library (Acquire-to-Retire, Order-to-Cash, Hire-to-Retire, …) and import streams + stages as `BusinessContext` cards (subtype Value Stream). Stages land as children of their parent stream; selecting a stage alone automatically pulls in the parent. On import, `relBizCtxToBC` (stage → capability) and `relProcessToBizCtx` (process → stage) relations are auto-created to every existing target.
- **`POST /process-catalogue/import`**, **`POST /value-stream-catalogue/import`**, plus the matching `GET` payloads and admin `update-status` / `update-fetch` endpoints. The wheel ships all three artefact types in a single download, so any one of the three "Fetch update" admin actions hydrates all three caches at the same time.

### Changed
- **Reference Catalogues section in the user menu is now collapsible** (Capability + Process + Value Stream + Principles) and starts collapsed by default to keep the menu compact. Open/closed state is persisted in `localStorage`. The drop-down now shows a chevron next to the section header.
- **Frontend catalogue UI generalised into `frontend/src/features/reference-catalogue/`** — `<CatalogueBrowser>`, `<CataloguePage>`, `IndustryFilter`, the CSS, and the types are shared across all three catalogues. The accent and selection colours are driven by CSS custom properties (`--tcc-accent`, `--tcc-selection`) so each per-catalogue page passes its brand colour without duplicating the stylesheet.
- **`turbo-ea-capabilities` minimum version bumped to `>=2026.5.10.494`** — first the move to `schema_version=2` (which ships `business-processes.json` + `value-streams.json` alongside `capabilities.json`), then the latest content drops. The bundled wheel now carries 9329 capabilities, **1273 processes** (up from 1211), and 64 value streams across all eight supported locales.
- **Backend catalogue services refactored**: cross-cutting concerns (PyPI fetch + wheel extraction, settings cache, locale resolution, BFS ordering, existing-card lookup) extracted to `backend/app/services/catalogue_common.py` so the three per-catalogue services stay focused on their own import semantics.
- **Backend default memory limit raised from 512M → 2G.** The bundled `turbo-ea-capabilities` wheel + the metamodel + optional demo seed sit around 250–500M at idle on x86 hosts, and request-time spikes (e.g. `?page_size=10000` inventory dumps, large bundled catalogue payloads, long-lived SSE connections) regularly cross the previous 1G ceiling, OOM-killing the backend mid-request under cgroup limits. The `BACKEND_MEMORY_LIMIT` env var is unchanged — set it back to 1G if you've disabled SEED_DEMO/SEED_BPM/SEED_PPM and rarely use the catalogue browsers, or 512M for the most aggressive tightening.

## [1.5.1] - 2026-05-08

### Changed
- **Archiving no longer permanently deletes cross-boundary peer relations.** When a card is archived without cascading to a peer, the `relations` row is now kept in the database and simply hidden from active views (the `GET /relations` filter, dependency reports, capability heatmap, RelationsSection, etc.) for as long as either end is archived. Restoring the card automatically re-exposes the row — no more re-linking by hand. Hard-delete and the 30-day auto-purge still clean up referencing rows, so archived-then-purged cards leave nothing behind. The `card.archived.batch` audit event no longer carries `severed_relation_count` since severance no longer happens.

### Fixed
- **iPhone-width layout regressions on the Card Detail side panel and EA Delivery → Initiatives tab.** The Card Detail side panel header now lets the data-quality / lifecycle / approval badges wrap to a second row on `xs` viewports so the title and subtype no longer truncate to "A…" / "p…". The EA Delivery page header wraps the "New artefact" / "New ADR" button to its own line on narrow viewports instead of overlapping the description text. The Initiatives tab swaps its 320 px sticky sidebar for a left-anchored MUI Drawer on `xs` so the workspace can use the full viewport width; the drawer auto-closes when an initiative is selected.
- **Restore dialog warning narrowed.** The cascade warning previously claimed both parent links *and* peer relationships had to be re-linked manually after restore. Peer relationships now come back automatically, so the copy was misleading; it now only mentions parent links severed by the disconnect / reparent strategies. Re-translated into all 8 supported locales (the previous string was English-in-every-file).
- **Inventory column picker — Type and Name are now always-on.** Deselecting the Type or Name columns broke row identification and downstream features in subtle ways. They now render as checked + disabled (greyed out) with an "Always visible" tooltip, and "Clear all" preserves them. Backwards-compatible: any saved column preferences that omitted them get them merged back in on load.
- **Inventory column picker — Tags column is now in the Default columns set.** The Tags column was rendered unconditionally and missing from the picker entirely, so users couldn't toggle it off and a default-column reset wouldn't bring it back if it had ever been hidden by a custom column profile. It is now exposed under Default columns alongside Type / Name / Path / etc., on by default, and a one-time migration adds it to existing users' saved column selection so they don't lose the column visually.
- **Inventory mass-selection toolbar overflowed on iPhone.** The Mass Edit / Archive / Clear Selection buttons sat in a fixed-gap flex row that wrapped text inside each button on narrow viewports ("Mass Edit" rendered as two stacked lines, etc.). The toolbar now wraps to multiple rows with `flexWrap`, the buttons keep their text on a single line via `whiteSpace: nowrap`, and the desktop layout is unchanged.
- **Inventory filter drawer no longer closes on every keystroke on iPhone.** The mobile drawer was wired to dismiss itself on any filter change, including each character typed into the search field. The drawer now stays open while the user filters; it dismisses via the backdrop, swipe, or the explicit collapse button.

## [1.5.0] - 2026-05-08

### Added
- **Archive and delete dialogs now ask what to do with children and related cards.** When archiving or deleting a card that has children (via `parent_id`), a strategy chooser appears with three options: archive/delete all descendants too (cascade), keep children as root cards (disconnect their `parent_id`), or move children up to the grandparent (reparent — hidden when no grandparent exists). When the card has peer relations, the same dialog lists every linked card grouped by relation type with checkboxes so the user can opt to archive/delete those cards in the same operation. Inventory bulk actions reuse the same dialog with a global toggle to also process every selected card's direct relations.
- **`GET /cards/{id}/archive-impact`** endpoint surfaces the children, grandparent, and peer relations the dialog needs in one round-trip. Hidden card-types and already-archived peers are filtered.
- **Restore dialog cascades back the bubble.** Restoring a card now offers a preview of the children and peer cards that were archived together with it (read from the latest `card.archived.batch` audit event). Each passenger has a checkbox; ticked passengers are flipped back to ACTIVE in the same operation. The same dialog also notes that severed parent links and peer relationships do not come back automatically — they have to be re-linked by hand.
- **`GET /cards/{id}/restore-impact`** endpoint lists the still-archived passengers from the latest archive batch.

### Changed
- **`POST /cards/{id}/archive`** and **`DELETE /cards/{id}`** accept an optional JSON body `{child_strategy, related_card_ids, cascade_all_related}`. The endpoints now return a richer response (`primary` + affected ID lists for archive; `deleted_card_ids` + affected ID lists for delete). Callers who omit the body but have direct children get **409 Conflict** with `{"error": "children_present"}` so they make a deliberate choice. Backwards-compatible when the card has no children.
- **`POST /cards/{id}/restore`** accepts an optional `{also_restore_card_ids: [...]}` body and returns `{primary, restored_passenger_ids}`. Existing callers that send no body still get a single-card flip.
- **APPROVED children whose `parent_id` is mutated by `disconnect` or `reparent` become BROKEN** — same rule as the existing manual `parent_id` edit.
- **Archive now severs every relation that crosses out of the archived set.** Peer rows between the archived card and a card that stays active are deleted. Rows between two cards that were archived together (cascade bubble + ticked peers) survive, so they reappear in the active landscape if both ends are later restored. The existing `disconnect`/`reparent` strategies already cleared `parent_id`; the relations table is now treated symmetrically.

### Fixed
- **Auto-purge no longer fails on cards that still have children pointing at them.** The hourly purge loop now disconnects any stranded children (`parent_id = NULL`) before deleting the parent, fixing a latent FK violation that would have hit historical data created before the new strategy chooser shipped.
- **Hard-deleting a card with children no longer fails with an integrity error.** The new cascade/disconnect/reparent flow handles the `cards.parent_id` self-FK properly.
- **`GET /relations` no longer returns rows whose source or target is archived**, mirroring the existing hidden-type filter. Defends against historical or manually-created rows that the new sever-at-archive rule didn't touch.

## [1.4.0] - 2026-05-08

### Added
- **EA Principles Reference Catalogue.** A curated set of 10 industry-standard EA principles (Reuse before Buy before Build, Prefer fully managed Services, Business value-driven Architecture, One capability One solution, Exit Strategy, TCO, Seamless Integration, Technical Debt, Legal & Regulatory Compliance, Security by Design) is now browsable from the user menu. Admins can multi-select entries and import them into the EA principles register; imports are idempotent — re-running an import skips already-imported entries and survives title edits via a sticky `catalogue_id`.
- **Reference Catalogues section in the user menu.** The Capability Catalogue and the new Principles Catalogue are grouped under a `REFERENCE CATALOGUES` section header in the avatar dropdown, mirroring how the `ADMIN` section is rendered.
- **Demo dataset now ships with 5 EA principles pre-seeded.** Running `SEED_DEMO=true` populates the first 5 catalogue principles so the NexaTech demo has a realistic principles landscape; the remaining 5 stay catalogue-only so users can test the import workflow.

### Changed
- **`ea_principles` table gains a `catalogue_id` column** (nullable, indexed) so principles imported from the catalogue carry a stable, locale-agnostic identifier independent of their display title.

## [1.3.0] - 2026-05-07

### Changed
- **EA Delivery — Initiatives tab redesigned as a two-pane workspace.** The previous vertical stack of expandable cards with a 3-column artefact grid is replaced by a left-side initiative tree (search + Status / Subtype / Artefacts filters + favourites, indented hierarchy with tree guide lines, synthetic "Unlinked artefacts" row at the top) and a right-side workspace that shows the selected initiative's deliverables, child initiatives, and details. The selection is URL-backed (`?initiative=<id>`), so refreshes and shared links preserve context. Cards/list view toggle removed in favour of the two-pane layout.

### Added
- **Single primary "+ New artefact" CTA on the EA Delivery page header**, with a dropdown for SoAW / Diagram / ADR. Each option pre-links to the currently selected initiative. Per-section "+ Add" buttons on empty deliverable groups give the same flow inline.
- **Diagram creation from the Initiatives tab.** Diagrams could previously only be linked from this tab, not created. The `+ New artefact ▾` menu now exposes "New Diagram", which opens the existing Diagrams create dialog (extracted to `CreateDiagramDialog` for reuse) pre-linked to the selected initiative and routes to the editor on save.

### Fixed
- **EA Delivery URL params no longer wipe each other.** Switching tabs preserved the `?tab=` param but the underlying setter was destructive — clicking a tab would silently drop any other query string (now used by the new `?initiative=` param). Replaced with a merge-style `updateParams` helper.

## [1.2.2] - 2026-05-07

### Fixed
- **AI description suggest available in card side panel.** The AI suggest icon in the Description section header was only wired into the full-page card view, so opening a card via the inventory eye-icon side panel hid the feature even when AI was enabled. The side panel now fetches AI status, exposes the suggest button under the same gating (AI enabled, edit permission, not archived, no pending suggestion), and renders the `AiSuggestPanel` above the tabs to apply or dismiss results.

## [1.2.1] - 2026-05-07

### Fixed
- **Demo saved views and saved reports.** Demo `BOOKMARK_DEFS` now use the `Filters` shape the inventory page actually reads (`types`, `subtypes`, `lifecyclePhases`, etc.) and column keys with their `core_` / `attr_` prefixes; demo `SAVED_REPORT_DEFS` configs now use the keys each report component's `consumeConfig` effect reads. Previously both loaded as no-ops because the shapes didn't match anything the frontend recognised. Backed by new `test_seed_demo` checks so future drift fails CI.
- **Survey response acceptance now writes a card.updated audit event.** Applying a survey response would silently update card attributes without leaving any trace in the History tab. The `apply_responses` endpoint now publishes a `card.updated` event with the same payload shape as the regular PATCH path plus a `source: "survey_response"` discriminator and the survey/response IDs.
- **History tab attribute changes now show field labels, not raw keys.** Card History was rendering attribute changes by their internal key (e.g. `attr_costTotalAnnual` for survey-driven updates, `costTotalAnnual` for PATCH updates) instead of the metamodel-defined label. `HistoryTab` now resolves attribute keys against the card type's `fields_schema` so users see "Total Annual Cost" — works for both the new `attr_X` survey payload format and the existing PATCH-attribute-snapshot format.

### Changed
- **Demo saved reports refreshed.** Replaced the Technology Lifecycle and Application Dependencies presets (which needed extra clicks to be useful) with two more interesting examples: **Application Portfolio by Organization** (apps grouped by the owning Organization, coloured by time model) and **Cost by Provider (Apps + IT Components)** (annual cost rolled up by vendor across related applications and IT components). Also fixed the existing **Application Portfolio Overview** preset, which used a bare attribute key for grouping (`businessCriticality`) instead of the prefixed form (`attr:businessCriticality`) the report writes when the user clicks Save — the preset now actually applies.
- **Dependencies view dark-mode readability.** Card-type colors used for node borders, type labels, and swim-lane labels are now lightened in dark mode so darker palette entries (BusinessCapability navy, DataObject purple, etc.) read cleanly against the dark paper. Applies to both the Layered Dependency View and the tree view inside the Dependencies report.
- **Dashboard chart tooltip text in dark mode.** Recharts tooltips now also pass `labelStyle` / `itemStyle` through the theme palette — without those, Recharts kept the default near-black text inside the dark-themed tooltip wrapper, so hover labels were unreadable.
- **ADR register row hover affordance.** Rows in `/ea-delivery` ADR list now show a pointer cursor and a stronger hover background, signalling that rows are clickable.
- **Diagram editor / viewer top toolbar hidden on iPad.** The Back / Edit / Sync bar at the top of the diagram pages was hidden / out of reach on iPad Safari while the URL bar was visible — `100vh` reports the larger layout-viewport size, which let the editor extend past the visible area. Switched the page-level height calc to `100dvh` (with a `@supports` fallback to `vh` for older browsers) so the editor tracks the actual visible viewport. Affects both `DiagramEditor` and `DiagramViewer`.

## [1.2.0] - 2026-05-07

### Added
- **Inventory: pop-out card detail side panel.** Each name cell now has an eye icon that opens a right-anchored side panel showing the card's full detail without leaving the inventory grid. Clicking the name itself still navigates to the full card page.
- **Inventory: separate Name and Path columns.** The Name column now shows just the card's own name; a new Path column shows the breadcrumb to the parent and is shown by default. Both columns can be toggled in the column selector.
- **Inventory column selector: Default columns section.** The previously always-visible columns (Type, Name, Path, Description, Subtype, Lifecycle, Approval Status, Data Quality) are now listed at the top of the column selector and can be deselected — useful for tightening a saved view to just the columns you need.
- **Import: read-only field warning.** Importing rows that supply values for read-only or calculated fields (e.g. `attr_capabilityLevel`) now surfaces a warning per row and skips the value rather than silently passing it through. The import still proceeds.

### Changed
- **Top-nav links open in a new tab on Ctrl/Cmd/middle-click.** Inventory, Reports, BPM, PPM, EA Delivery, the Reports submenu, the brand logo, the user-menu admin items, and a card's name in the Inventory grid now render as real anchors. Plain clicks behave as before.
- **Top-nav Create button.** Clicking Create now opens the Create Card dialog over the user's current screen instead of routing them to `/inventory?create=true` first. The previous URL still works for any saved deep links.
- **Export filenames include time.** XLSX/PPTX/DOCX/CSV exports for inventory, reports, SoAW documents, ADRs, and the cards CSV API now use a `YYYY-MM-DD_HHMM` local-time stamp so multiple same-day exports don't collide.

## [1.1.0] - 2026-05-06

### Added
- **Multi-select export of Architecture Decision Records to Word.** The Decisions tab on EA Delivery now has a checkbox column on the ADR grid; selecting one or more rows reveals an "Export to Word" button that generates a single styled `.docx` with a cover page, a table of contents (when more than one decision is selected), and one section per ADR containing reference, title, status, metadata, Context / Decision / Consequences / Alternatives, linked cards, and signatures. Useful for circulating the decisions taken during an architecture review meeting as a single deliverable.

## [1.0.9] - 2026-05-06

### Changed
- **Excel export/import is now portable across instances.** The export sheet replaces the per-instance `parent_id` UUID with a `parent_path` column (a `" / "`-separated chain of ancestor names, with `\` and `/` both escaped), inspired by LeanIX's LDIF approach. Import resolves the parent by walking that path against the target instance's hierarchy and falls back to the legacy `parent_id` column for same-instance round-trips. A source `id` that doesn't match any local card no longer hard-fails the row — it's demoted to a "create" with a warning so a full-dataset export drops cleanly into a fresh tenant. Empty required attributes on a create are also demoted from a blocking error to a warning, since the backend treats required fields as a data-quality signal rather than a hard constraint — incomplete source data now imports and is reflected in the card's quality score instead of stopping the whole migration. Ambiguous parent paths (siblings with identical names) emit a warning and pick the first match; users can still disambiguate by including the GUID column.

## [1.0.8] - 2026-05-06

### Security
- **Upgraded bundled pip in the `mcp-server` image too.** `1.0.7` patched the `backend` image but missed the optional `mcp-server` image, which is built from the same `python:3.12-alpine` base and shipped its own pip 25.0.1 — Trivy kept flagging `CVE-2025-8869`, `CVE-2026-1703`, and `CVE-2026-6357` against the published `mcp-server` image. The mcp-server stage now upgrades pip past `pip>=26.1` before installing the app, with the same rationale (pip is never invoked at runtime; this is purely scan hygiene).

## [1.0.7] - 2026-05-06

### Security
- **Triaged the second wave of Trivy findings: removed dead Java JARs from the drawio webapp, upgraded bundled pip past three CVEs, and extended the gosu allowlist with sixteen new Go stdlib advisories.** The frontend image is `nginx:alpine` (no JRE), so the upstream `WEB-INF/lib/*.jar` payload bundled by `jgraph/drawio` (commons-fileupload, commons-io, commons-lang3) was unreachable dead weight that Trivy kept re-flagging — it is now stripped during the `frontend` build. The backend image's bundled pip is bumped past `pip>=26.1` to clear `CVE-2025-8869`, `CVE-2026-1703`, and `CVE-2026-6357` even though pip is never invoked at runtime. Sixteen additional Go stdlib CVEs in the upstream `gosu` binary shipped by `postgres:18-alpine` (net/http, net/url, net/mail, net/textproto, html/template, encoding/asn1, encoding/pem, crypto/x509, crypto/tls, archive/tar, os.Root) are added to `.github/trivy-allowlist` with the same "gosu only does setuid+exec" rationale as the existing block — they cannot be rebuilt from this repo and land when postgres rebuilds against Go 1.25.9+ / 1.26.2+.

## [1.0.6] - 2026-05-06

### Changed
- **Deleting a user from the Users admin page now actually removes the row.** The delete handler used to flip `is_active = False` (soft delete), which made the user disappear from the table client-side but reappear on refresh because the list call requests `include_inactive=true`. The handler now hard-deletes; a new Alembic migration (`070_user_fk_ondelete_set_null`) adds `ON DELETE SET NULL` to every author / owner / assignee FK that pointed at `users.id` without an `ondelete` clause so the cascade works at the DB layer (and drops `NOT NULL` on `ppm_status_reports.reporter_id` and `process_assessments.assessor_id` so authorship can outlive the author). Tables already configured with `CASCADE` (stakeholders, comments, bookmarks, favorites, saved reports, notifications, survey responses) are unchanged. The "Disable login" action is unchanged — operators who want to retain an audit author can still deactivate instead of delete. The last active admin can no longer be deleted.

### Fixed
- **Invitation and test emails now use the configured installation name and stop naming the SSO provider.** The "You've been invited to …" subject and body, plus the SMTP test email, were hardcoded to "Turbo EA" instead of the admin-configured app title. The SSO variant additionally said "sign in with Microsoft" (or whichever provider was configured), which is misleading when the deployment is rebranded. All three variants now read from the configured app title and the SSO copy is provider-agnostic ("Click the button below to sign in").
- **SMTP failures during invitation send are no longer silent.** `email_service._send_sync` previously logged the SMTP exception and swallowed it, so `POST /users` always returned 201 even when the invitation never left the building (e.g. wrong `SMTP_USER` / `SMTP_PASSWORD` → `SMTPAuthenticationError`). The send helpers now propagate the underlying exception; the user-invite endpoint catches it, keeps the created user (since the row was already committed), and returns the SMTP error message back in the response under `email_error`. The Users admin page renders that as a warning banner so the admin sees "the account was created but the email could not be sent — fix SMTP and re-send" instead of a misleading success. The `POST /settings/email/test` endpoint now also returns the actual SMTP error message in its 502 body and 400s when SMTP isn't configured at all.

## [1.0.5] - 2026-05-06

### Changed
- **Bundled Ollama now exposes an `OLLAMA_KEEP_ALIVE` sample-env setting.** Operators can keep the selected AI model warm between requests by setting `OLLAMA_KEEP_ALIVE` in `.env` (for example `24h` or `-1` to keep it loaded indefinitely), instead of being limited to the upstream 5-minute default.

## [1.0.4] - 2026-05-06

### Fixed
- **Trivy publish workflow now actually runs.** The allowlist file added in `1.0.2` was named `.github/trivy-allowlist.yaml`, but Trivy 0.65+ infers the ignorefile format from the extension — `.yaml` triggers the YAML schema parser, which fails on bare `CVE-XXXX-YYYYY` lines (`yaml decode error: cannot unmarshal !!str into result.IgnoreConfig`). Trivy aborted before producing the SARIF, breaking the publish for all five images. Renamed to `.github/trivy-allowlist` (no extension → plain-text parser) and added an inline note in the file header so future renames don't regress this.

## [1.0.3] - 2026-05-06

### Fixed
- **Surveys can now target a single specific card.** A new "Specific cards" filter in the Survey Builder lets admins pick one or more exact target cards (filtered to the chosen card type), alongside the existing "Cards related to" relation-based filter. Previously the only card picker was the relation filter, so picking a single card silently excluded it (the resolver looked for cards *related to* it, not the card itself), producing zero recipients.
- **Survey response form now shows translated labels instead of raw keys.** The card type chip, subtype chip, section names and select-option values displayed under "Current value" are now resolved through the metamodel's translations. The backend `respond` endpoint enriches the survey snapshot with the live metamodel translations so existing surveys benefit without re-saving.
- **Demo seed surveys now reference fields that exist on their target card type.** The Application survey no longer asks to maintain the removed `vendor` text field (Applications use the Provider relation instead) and the IT Component survey no longer references the non-existent `supportLevel` field. A new `test_survey_field_keys_match_target_type` test in `tests/services/test_seed_demo.py` prevents this drift in the future.
- **Count badges on the My Tasks tabs (Todos / Surveys) no longer get clipped.** The Tab labels positioned the count Badge with `right: -12` but the parent Tabs/Tab containers had `overflow: hidden`, so the floating badge was clipped on the right edge. Added right padding and forced `overflow: visible` on the tab + scroller.
- **Survey Builder now shows localized field-type labels (e.g. "Single Select", "Sélection unique") instead of raw keys** (`single_select`) in the field-list type chip. Reuses the existing `common:fieldTypes.*` translations already used by the metamodel field editor.

## [1.0.2] - 2026-05-06

### Security
- **Triaged the Trivy baseline and added apk patch-upgrade to every runtime image stage.** Each runtime Dockerfile stage (`backend`, `db`, `frontend`, `nginx`, `mcp-server`) now runs `apk upgrade --no-cache` before installing its app payload, so apk-package CVEs in the pinned alpine bases are picked up automatically when fixes ship in the alpine repo. Findings that cannot be fixed from this repo — build-stage-only CVEs in `alpine/git:v2.47.2` (drawio clone) and `node:20-alpine` (npm dev deps), and upstream Go binaries (`gosu` in `postgres:18-alpine`, the `ollama` binary) — are now captured with rationale in `.github/trivy-allowlist.yaml` and re-evaluated quarterly. The Trivy gate stays non-blocking (`exit-code: 0`) for this release; a follow-up will flip it to enforcing once the apk-upgrade chain has drained the backlog.

## [1.0.1] - 2026-05-06

### Fixed
- **Bundled edge nginx now starts on IPv4-only hosts and defaults to standard public ports in the sample env file.** The generated nginx config no longer forces IPv6 `listen [::]` sockets when the container runtime does not support them, but operators can re-enable them with `NGINX_ENABLE_IPV6=true` on dual-stack hosts. The stock root-only `user` directive is stripped from the nginx main config to avoid non-root startup noise, and `.env.example` now defaults to `HOST_PORT=80` / `TLS_HOST_PORT=443` so direct TLS deployments land on the normal public ports without extra edits.

## [1.0.0] - 2026-05-05

`1.0.0` is a stability declaration, not a feature release. The code shipping here is the same code that shipped in `0.71.0`, plus the supply-chain hardening and contributor-flow changes below. What's actually new is the **commitment** that `1.x` will not break operators within a major version line — see [`docs/reference/compatibility.md`](docs/reference/compatibility.md) for the full contract (Alembic migrations stay additive, the seeded metamodel and `/api/v1/` surface stay stable, permission keys stay stable, and removals go through a deprecation cycle).

### Added — Stability commitment
- **Documented backwards-compatibility policy for the `1.x` line.** New `docs/reference/compatibility.md` spells out what's covered (database schema, REST API under `/api/v1/`, permission keys, the seeded built-in metamodel, encrypted-at-rest secret format) and what's not (internal Python module layout, JSONB blob shapes, frontend internals, operator-introduced metamodel customisations). Every covered change goes through a deprecation cycle: marked in minor `N`, kept working in `N+1`, earliest removal in `N+2` or `2.0`. For deprecated REST endpoints, the response now carries `Deprecation: true` and `Sunset` headers per RFC 8594.
- **Pre-release channel documented.** New `docs/reference/releases.md` covers GHCR tag conventions, when an `-rc.N` is required (breaking-layout minors), the 48–72h bake window, and the maintainer release checklist. The publish workflow's existing `flavor: latest=auto` already excludes prereleases from `:latest` / `:X.Y` / `:X`, so RC tags only ship as `:X.Y.0-rc.N`. On the GitHub Release side the prerelease flag is flipped manually for now (`gh release edit vX.Y.0-rc.N --prerelease`); a future minor will automate that.

### Added — Supply chain
- **Container images on GHCR are signed with cosign keyless OIDC.** Every image in the multi-arch matrix (`db`, `backend`, `frontend`, `nginx`, `mcp-server`) is now signed by digest after build-push. There is no shared signing key — the certificate is issued by Sigstore's Fulcio for the workflow identity and recorded in the public Rekor transparency log. Operators can verify before pulling: `cosign verify --certificate-identity-regexp 'https://github.com/vincentmakes/turbo-ea/.+' --certificate-oidc-issuer 'https://token.actions.githubusercontent.com' ghcr.io/vincentmakes/turbo-ea/backend:1.0.0`. The signature applies to the manifest list digest, so one verification covers both `linux/amd64` and `linux/arm64`. Full reference in `docs/admin/supply-chain.md` and the new "Verifying images" subsection of the README Quick Start.
- **Trivy scans every published image for HIGH and CRITICAL CVEs and uploads the result as SARIF to the GitHub Security tab.** The gate is intentionally **non-blocking** at `1.0.0` (`exit-code: 0`) — the alpine bases used by every image carry baseline musl-libc and apk transitive findings that would block all publishes from day one. The scan is informational so findings are visible and triageable; a follow-up release will populate `.github/trivy-allowlist.yaml` with rationale per CVE and flip the gate to enforcing.
- **SBOM generation was already on (`sbom: true` on `docker/build-push-action`)**; this release just makes it discoverable. Buildkit emits an SPDX SBOM as an OCI referrer for every image — pull it with `docker buildx imagetools inspect --format '{{ json .SBOM }}' <image>:<tag>`. Useful as input to operator-side vulnerability scanning or component inventory.

### Changed — CI hardening
- **All GitHub Actions are pinned to 40-character commit SHAs.** Floating major tags like `@v6` silently re-resolve when the upstream maintainer pushes a new release; pinning freezes the action source until Dependabot proposes a deliberate update through the existing monthly `github-actions` ecosystem refresh. The blast radius was largest in `ci.yml`'s `openapi-spec` job, which holds `contents: write` and auto-commits regenerated OpenAPI specs to `main` with `[skip ci]` — pinning closes the path where a compromised upstream account could push to `main` without any diff in this repository. The pin set covers `actions/{checkout,setup-python,setup-node}`, `dorny/paths-filter`, the full `docker/*` stack, and `softprops/action-gh-release` (which previously had a `# TODO: pin to a SHA before merging` comment that is now resolved).

### Added — Contributor flow
- **`SECURITY.md` at the repo root** documents private vulnerability reporting via [GitHub Advisories](https://github.com/vincentmakes/turbo-ea/security/advisories/new) instead of "contact me via my GitHub profile". Includes supported-versions policy (latest minor only), 7-day acknowledgement / 30-day fix-plan SLA, and an explicit out-of-scope list (operator misconfigurations, demo-data deployments, transitive deps without an exploitable path).
- **Issue templates** for bug reports, feature requests, and the SSO / ServiceNow integration-tester volunteer ask. Blank issues are disabled; the chooser routes ideas and questions to Discussions, security reports to the private advisory flow.
- **PR template adds a `Type` checkbox row and a free-text `Test plan` section** above the existing 10-item conventions checklist. The checklist is unchanged — it already covered CLAUDE.md's permission-check, migration, async, i18n, and screenshot requirements.

### Changed
- **Rewrote the user-manual installation guide to match the actual deployment.** `docs/getting-started/setup.md` (and all 7 locale variants) had drifted significantly: it documented installation via a non-existent `docker-compose.db.yml` file and pinned `0.65.3` as the version-pinning example. The page now describes the canonical `docker compose pull && docker compose up -d` flow from GHCR images, the `--profile ai` and `--profile mcp` opt-ins, the `SEED_DEMO` / `SEED_BPM` / `SEED_PPM` / `RESET_DB` seed flow, the 0.71.0 direct-HTTPS env vars, and points readers at `docs/admin/supply-chain.md` for cosign verification. The Quick Reference table is rebuilt around the actual commands (no stray `--build` flags in production rows).
- **Expanded the user-manual first page to cover the platform's actual surface.** The Key Concepts table on `docs/index.md` (and all 7 locale variants) now defines Inventory, Reports, PPM, TurboLens, EA Delivery, ADR, Risk Register, Web Portal, MCP Server, and RBAC alongside the existing Card / Card Type / Relationship / Metamodel / Lifecycle / BPM / SoAW rows. Operators landing on the index page can now see what the project ships without having to discover each feature by clicking through the nav.

### Removed
- Two stale internal planning notes (`plan.md`, `docs-internal-tagging-plan.md`) that pre-date the docs/reference/ home for compatibility and release-channel material.

## [0.71.0] - 2026-05-05

### Added
- **Direct HTTPS support in the official docker-compose deployment.** The bundled edge nginx can now terminate TLS itself with no compose override files: set `TURBO_EA_TLS_ENABLED=true`, point `TLS_CERTS_DIR` at your cert directory (for example `../certbot/certs`), and publish both `HOST_PORT=80` and `TLS_HOST_PORT=443`. The image derives `server_name`, forwarded proto, and certificate paths from `.env`, serves both HTTP and HTTPS, and redirects HTTP traffic to HTTPS automatically.

## [0.70.4] - 2026-05-05

### Changed
- **The card side panel opened from a diagram now shows the Layered Dependency View at the bottom**, matching the full Card Detail page. Previously the LDV section was hidden in the side panel; it is now enabled by default since it renders fine even at narrow widths.
- **CI now skips backend, frontend, and MCP jobs that aren't relevant to the changed paths.** `VERSION` was removed from the backend filter (the OpenAPI spec is version-agnostic, so a bump can't drift it) and `.github/workflows/ci.yml` now triggers a dedicated `ci` filter that fans out only when the workflow itself changes. A frontend-only PR (with VERSION + CHANGELOG bump) no longer runs backend tests.
- **Backend integration tests now run in parallel via `pytest-xdist`.** `pytest -n auto` is enabled in the integration job; the existing `conftest.py` already allocates a per-worker Postgres schema (`test_gw0`, `test_gw1`, ...) so workers don't collide on the savepoint-rollback fixture. Expected to roughly halve the integration job wall-clock on the 4-vCPU GitHub-hosted runner.

## [0.70.3] - 2026-05-05

### Added
- **CI safety check that catches `VERSION` ↔ `CHANGELOG.md` drift at PR time.** A new `version-check.yml` workflow runs on PRs that touch the `VERSION` file and fails if `CHANGELOG.md` is missing a matching `## [<version>]` heading. Without the check, bumping the version without a changelog entry causes the Publish-GitHub-Release workflow to fail at tag time with no easy diagnosis.

## [0.70.2] - 2026-05-05

### Fixed
- **Non-root nginx containers now restart cleanly.** The custom `frontend` and edge `nginx` images now grant uid:gid `1000:1000` ownership of the full runtime pid directory instead of only the pid file, fixing `unlink() "/run/nginx.pid" failed (13: Permission denied)` during `docker compose restart`.
- **Bundled edge nginx now derives its public hostname and forwarded scheme from `.env` without an extra mounted hook/config file.** The image renders its built-in config from `TURBO_EA_PUBLIC_URL` at container start, so normal deployments no longer need to mount a separate `nginx/default.conf` just to set `server_name` and public-proto handling.

## [0.70.1] - 2026-05-05

### Changed
- **CI no longer rebuilds the `ollama` image on every `main` push.** The image is just a thin non-root patch over `ollama/ollama:latest` (mkdir + chown + USER), so rebuilding multi-arch on every commit was wasteful. The Dockerfile target stays so operators can still build it locally; republish to GHCR manually when upstream Ollama changes meaningfully.

## [0.70.0] - 2026-05-05

### Changed
- **Breaking change: the Docker stack now runs as uid:gid `1000:1000` across all compose services, including PostgreSQL, edge nginx, and the optional Ollama + MCP profiles.** The stack now uses custom non-root images published from the root multi-target `Dockerfile` for `db`, `backend`, `frontend`, `nginx`, `ollama`, and `mcp-server`. PostgreSQL was converted from a shell-level probe to a real compose boot test and now starts cleanly as `1000:1000`; Ollama model storage moved from `/root/.ollama` to the configurable `OLLAMA_MODELS` path (default `/models`); and the Ollama healthcheck now uses the built-in `ollama list` CLI instead of `curl`, which the image does not ship.
- **Breaking change: persistent Docker volume names changed to avoid reusing old root-owned data automatically.** The PostgreSQL volume is now `postgres_data` and the Ollama models volume is now `ollama_models`. Upgrades from pre-`0.70.0` releases require a manual data migration if you want to retain existing data.
- **Non-root nginx now binds a high internal port instead of relying on privileged port capabilities.** Both nginx containers listen on `8080` internally, the edge service publishes `${HOST_PORT}:8080`, and the Ollama models path is now fixed to `/models` so the named volume cannot be remapped to an unwritable location by accident.

## [0.65.4] - 2026-05-05

### Changed
- **Production and development Docker Compose are now explicitly separated.** The root `docker-compose.yml` is now production-only and pulls published GHCR images without any `build:` sections, while the new `dev/docker-compose.dev.yml` adds local source builds for `backend`, `frontend`, and `mcp-server` only when developers opt in. The Docker publish workflow now builds all three images from the root multi-target `Dockerfile`, and `latest` tagging is delegated to `docker/metadata-action`'s safe automatic semver handling so older hotfix tags can no longer overwrite the current `latest` image.
- **Docker helper files are now grouped by role.** The test-only PostgreSQL harness moved to `test/docker-compose.test.yml`, and the Makefile now exposes symmetric production shortcuts (`pull-prod`, `up-prod`, `down-prod`) alongside the existing development helpers.

## [0.65.3] - 2026-05-04

### Changed
- **Diagrams open in a read-only viewer by default.** Opening a diagram (`/diagrams/:id`) now lands you on a read-only canvas with the DrawIO chrome stripped away, so you can read and explore without risk of accidental edits. Click any card on the canvas to pop open a right-side panel showing that card's full details (data quality, lifecycle, attributes, relations, comments, stakeholders, history). Users with the `diagrams.manage` permission see an **Edit** button in the toolbar that switches into the existing DrawIO editor at `/diagrams/:id/edit`; viewers without it never see the button, and direct URL access to the editor route redirects back to the viewer. Closing the editor returns to the viewer rather than the gallery.
- **Card details panel reachable from the editor too.** Right-click any card on the canvas in edit mode and choose **View Card Details…** to open the same side panel that the read-only viewer uses, without leaving the editor. The shortcut only appears when the click landed on a card cell.

### Internal
- **Backend CI tests split into unit + integration jobs.** The previous monolithic `backend-test` job ran ~15 min and was the long pole on most PRs. It's now two jobs: **Backend Unit Tests** runs `tests/core/` + `tests/services/` with no Postgres (~2 min, required for merge), and **Backend Integration Tests** runs `tests/api/` against Postgres with coverage (~15 min, informational — `continue-on-error: true`). PRs are mergeable as soon as the unit suite passes. The integration suite still runs and reports failures so regressions are caught quickly post-merge; flip `continue-on-error: false` in `.github/workflows/ci.yml` to make it required again. **Branch protection note**: if `Backend Tests` was a required check, replace it with `Backend Unit Tests` (the integration job intentionally doesn't gate merge anymore).

## [0.65.2] - 2026-05-04

### Added
- **Pre-built Docker images on GitHub Container Registry.** The `backend`, `frontend`, and `mcp-server` images are now published to `ghcr.io/vincentmakes/turbo-ea/*` on every push to `main` and on every `v*.*.*` tag, in both `linux/amd64` and `linux/arm64`. Operators can skip the local build (5–10 minutes on first run) by running `docker compose pull && docker compose up -d` against the standard compose files. Pin a specific version with `TURBO_EA_TAG=0.65.2`. The original `docker compose up --build` flow is unchanged for everyone else.

## [0.65.1] - 2026-05-04

### Fixed
- **Capability reference catalogue — branch selection now respects active filters.** When you applied a filter (industry, level, search, or the deprecated toggle) and then ticked a branch (e.g. an L1 capability) to import its subtree, the import payload silently included every descendant from the unfiltered catalogue — including the capabilities you had just filtered out — so users were creating cards they never saw. Subtree selection now scopes to the currently-visible part of the tree, matching the existing "Select visible" behaviour. Deselecting a branch under an active filter likewise affects only the visible subtree, leaving any previously-selected hidden descendants intact (clear the filter to see and manage them).

### Internal
- **Committed OpenAPI spec is now version-agnostic, so VERSION bumps no longer cause CI drift.** `scripts/dump_openapi.py` normalises `info.version` to the constant `"latest"` before writing `docs/api/openapi.json`. The previous behaviour embedded the real `VERSION` value, so every PR's version bump produced drift unless the contributor had run `pre-commit install` locally — in practice CI failed on most PRs. The `openapi-regenerate-on-version` pre-commit hook is removed (no longer needed). Backend route and request/response schema changes still require a manual `python scripts/dump_openapi.py` run, which the existing PR-time CI check enforces. The live spec served by a running backend at `/api/openapi.json` keeps the real version (it's produced by `app.openapi()` at runtime).

## [0.65.0] - 2026-05-03

### Fixed
- **PPM module on iPad/tablet.** The Tasks Kanban and the Gantt timeline are now usable on touch devices. On the **Tasks** board, long-press (~250 ms) on a task to pick it up and drag it across columns; a quick tap still opens the task dialog and a vertical swipe still scrolls a long column. The previous build was unusable on touch because `PointerSensor` was claiming the gesture before the long-press delay could fire — `PointerSensor` has been replaced with `MouseSensor` so touch goes exclusively through `TouchSensor`. On the **Gantt**, use **two fingers** to pan the timeline horizontally; one-finger swipes scroll the page vertically as normal, and one-finger drags on a bar / handle / milestone still resize and move tasks via the gantt library. Mouse and trackpad behaviour on desktop is unchanged.
- **PPM Gantt — "Align start" preserves task duration.** When you create a finish-to-start dependency and click **Align start** in the snackbar, the successor's whole bar now shifts so it starts the day after its predecessor finishes — its end / due date moves by the same delta as its start. Previously only the start date was patched, which stretched the task instead of moving it.
- **PPM work-package completion now counts in-progress tasks at 50%.** A WBS's rolled-up completion is the duration-weighted average of its tasks where each task contributes `100% × duration` if `done`, `50% × duration` if `in_progress`, and `0%` otherwise — matching the per-task fill the Gantt has always shown. Previously `in_progress` tasks contributed 0 to the parent, so a work package with all in-progress tasks read 0% even though every task underneath visibly read 50%.

### Changed
- **PPM WBS dates auto-track their tasks (bidirectional).** A work package's `start_date` / `end_date` now equal the exact bounds of its tasks: widen when a task moves outside the range, shrink when tasks move inward or are reassigned / deleted. The change cascades up the WBS hierarchy so parents and grandparents also follow their descendants. A WBS with no tasks (and no children with dates) keeps whatever dates you last set.
- **PPM WBS completion is now duration-weighted across the whole subtree.** A 5-day task that's done now contributes 5x more to its work package's completion than a 1-day task that's done, and parent work packages aggregate the durations across all descendants rather than averaging children's percentages — so a child with one short done task and a sibling with one long open task no longer reports 50% complete at the parent. Tasks without dates default to 1 day so they still count, and a WBS whose subtree contains no tasks at all keeps any manually-typed completion value.

### Internal
- Pre-commit hook regenerates `docs/api/openapi.json` whenever `VERSION` is staged, since the spec embeds `info.version` and CI fails PRs whose committed spec drifts. Install once with `pip install pre-commit && pre-commit install` from the repo root.

## [0.64.2] - 2026-05-03

### Security
- **Capability catalogue update-status no longer echoes PyPI exception details into the response.** `GET /capability-catalogue/update-status` previously returned `f"Could not reach PyPI: {exc}"`, mixing the raw exception string from `httpx.HTTPError` / `ValueError` into the JSON payload (CodeQL alert `py/stack-trace-exposure`). The endpoint is admin-only and the captured exceptions are bounded, so practical risk is low — but the response now returns the constant `"Could not reach PyPI"` and logs the full cause server-side via `logger.exception(...)`, matching the pattern already used by the sibling `update-fetch` endpoint.

## [0.64.1] - 2026-05-03

### Fixed
- **Report PPTX export — pagination, capture and slide layout polish.** The PPTX export of large reports now splits charts across multiple slides only where it's safe to do so, and only for reports that opt in: Lifecycle gantt, Capability Map, Portfolio and Data Quality paginate by their card / row containers, while Matrix, Cost treemap, Dependencies and other single-canvas visualizations always stay on a single slide. The boundary detector is column-aware (a horizontal cut is only used at a Y where no card in any column straddles the line), pages smaller than 25% of the slide chart area are merged with their neighbours so the export no longer alternates with near-empty slides, and trailing tiny slices roll back into the previous page. The chart capture now expands all `overflow: auto/scroll/hidden` descendants to `visible` for the duration of the export, so horizontally scrolling timelines like the Lifecycle gantt are captured at their full content width instead of looking "zoomed in" on the slide. Material Symbols icon spans are filtered out of the capture (their font-ligature names no longer leak through as raw text), and PPTX no longer emits redundant data-table slides — the chart image already covers what's on screen, and XLSX remains the path for raw data export.
- **Report XLSX export from chart view no longer crashes with "Workbook is empty".** Charts that don't currently render any `<table>` (most reports in chart mode) used to throw when invoked from the export menu. The menu now hides "Export to Excel" while a report is in chart view and "Export to PowerPoint" while it's in table view, matching each format to the view that produces meaningful output. As a defensive guard the workbook still falls back to a Summary sheet (title, generation timestamp, active filters) when no data tables are detected, so a future caller can never produce an empty file.

## [0.64.0] - 2026-05-02

### Added
- **PowerPoint (.pptx) and Excel (.xlsx) export on every report.** The "⋮" menu on Portfolio, Capability Map, Lifecycle, Dependencies, Cost, Matrix, Data Quality, EOL, and Process Map now offers **Export to Excel** and **Export to PowerPoint** alongside Print and Copy link. The PPTX deck opens with a combined title-and-chart slide (report title, generation timestamp, active filter summary across the top, the live chart underneath at 2× DPI) followed by one or more data-table slides paginated automatically. The XLSX workbook contains one sheet per data table currently rendered, with auto-sized columns and currency / number formatting preserved. Implementation is handled inside `ReportShell` itself — it captures the chart container as a PNG via `html-to-image` and scrapes any `<table>` rendered inside the chart area, so reports get export for free without per-report glue. Translated into all 8 supported UI locales (`en`, `de`, `fr`, `es`, `it`, `pt`, `zh`, `ru`).

## [0.63.0] - 2026-05-02

### Added
- **`costs.view` permission to gate cost field visibility on cards and reports.** Cost-typed fields (e.g. `costTotalAnnual` on Applications, IT Components and the `relAppToITC` relation; `costBudget`/`costActual` on Initiatives) are now hidden from users who lack the new `costs.view` app-level permission. Stakeholders of a card always see costs on that card regardless — assignment to any stakeholder role is the per-card escape hatch. Granted by default to `admin`, `bpm_admin`, and `member` roles; explicitly **off** for `viewer` so read-only users no longer see landscape-wide cost data. Backend redaction is the source of truth: the `/cards` GET/list/CSV-export endpoints, `/cards` PATCH (cost keys are dropped silently if the user can't see them), `/relations` reads, the OData feed (`/bookmarks/{id}/odata`), and unauthenticated public portals (`/web-portals/public/{slug}` — always strips costs) all enforce the rule. Cost reports (`/reports/cost`, `/reports/cost-treemap`) and the `size_field` axis on `/reports/portfolio` require `costs.view` directly. PPM is **unchanged**: anyone with `ppm.view` keeps full access to `PpmCostLine` / `PpmBudgetLine` and the PPM dashboard. Card Detail renders a "Restricted" placeholder with a lock icon for cost fields a user cannot see. Inventory grid hides cost columns and Excel export omits them when the global permission is missing. Translated into all 8 supported UI locales (`en`, `de`, `fr`, `es`, `it`, `pt`, `zh`, `ru`).

### Changed
- **Cost Analysis Report — removed time-travel slider.** The lifecycle-based timeline slider has been removed from the Cost Report. Cost values reflect a card's current state and are updated on a different cadence than its lifecycle phases, so projecting them backwards via lifecycle dates was misleading. The report now always shows current costs; lifecycle-based "time travel" remains available on the Lifecycle and Roadmap reports where it is meaningful.

### Migrations
- `069_grant_costs_view_default_roles.py` — sets `costs.view: true` on the seeded `bpm_admin` and `member` roles and `costs.view: false` on `viewer`. Custom roles are not modified — administrators must grant the new permission explicitly. Admin (wildcard) is unaffected.

## [0.62.1] - 2026-05-02

### Fixed
- **Swagger UI (`/api/docs`) blocked by CSP.** The strict Content-Security-Policy applied by nginx to the SPA was blocking Swagger UI's CSS and JS bundles from `cdn.jsdelivr.net`, leaving the docs page unstyled and non-functional. Added a dedicated `location = /api/docs` block in `nginx.conf` that proxies to the backend with a relaxed CSP whitelisting `https://cdn.jsdelivr.net` for `script-src` and `style-src`. All other security headers (HSTS, X-Frame-Options, etc.) are preserved on the docs page; the strict CSP for the rest of the SPA is unchanged.

## [0.62.0] - 2026-05-02

### Added
- **Cost Analysis Report — drill down into a rectangle.** When at least one aggregate **Cost Source** is active (e.g. `IT Component · Total Annual Cost` rolled into Applications), the treemap rectangles are now clickable: clicking one replaces the chart with a treemap of the related cards contributing to that rectangle's roll-up, sized by their direct cost — so you can answer "what's driving this number?" without leaving the report. With **multiple cost sources** active, the drilled view shows **one treemap per source side-by-side** (e.g. clicking a Provider with both `Application · Annual cost` and `IT Component · Annual cost` selected gives two independent treemaps for that vendor, each on its own scale and with its own per-panel total) — keeping different card types from being squashed into a single chart. A breadcrumb (`All Applications › NexaCore ERP`) appears above the panels; click any segment to walk back up. Existing filters (timeline slider, cost source) are preserved across the drill, and the drilled-in level is included in saved reports so a saved view re-opens at the same depth. With no aggregate active, clicking a rectangle still opens the card side panel as before. Backend: `/reports/cost-treemap` accepts a new optional `parent_card_id=<uuid>` query parameter that restricts the primary card set to those linked (in either direction) to the parent. Translated into all 8 supported UI locales.

### Changed
- **Cost Analysis Report — snappier treemap animation.** The treemap rectangle re-layout animation runs at `animationDuration=300` ms (down from Recharts' default 1500 ms), so drilling in / popping out / changing filters feels responsive instead of sluggish.

## [0.61.0] - 2026-05-02

### Added
- **Cost Analysis Report — aggregate from related cards (multi-source).** A new **Cost Source** multi-select picker appears whenever the selected card type has at least one relation type pointing to a type that owns a cost field. Each option is a `Type · Field` pair — for example, viewing *Provider* now lets you tick `Application · Total Annual Cost` and `IT Component · Total Annual Cost` together to see a vendor's total spend across both kinds of related card in a single roll-up. The picker is metamodel-driven (relation types and cost fields are discovered at render time) and double-counting is prevented by construction: each (type, field) pair is offered once, parallel relations between the same two cards are de-duped server-side, and different types cannot share cards. Selecting nothing keeps today's *Direct* behaviour. Backend: `/reports/cost-treemap` accepts a new repeatable `aggregate=<typeKey>:<fieldKey>` query parameter with full input validation (unknown type, non-cost field, malformed spec, duplicate pair → `400`). Translated into all 8 supported UI locales.

## [0.60.1] - 2026-05-02

### Fixed
- **PPM Gantt — fan-out dependencies now work; relation dots stay grabbable on bars that already have an arrow.** Each rendered arrow has an invisible 12 px wide transparent click stroke for delete-by-click. It was being painted for the full path length — including the segments that hug the source bar's row, where the lib's relation circle handle sits (at `bar.right + 10`). Hovering near a bar that already had an outgoing dependency landed on our click path instead of the bar wrapper, so the lib's `:hover` rule never fired and the dot stayed at `opacity: 0` and ungrabbable — making the Gantt feel one-to-one. The painted (visible) arrow still draws full-length so its chevron tips into the target bar; the click target now uses a routing-aware "clickSafe" path that (a) insets ~18 px at each end for forward / same-row arrows and (b) skips the entire short exit segment for loop-back arrows (where a small inset would still hug the bar's row). Also added belt-and-suspenders `pointer-events: none` on the lib's hidden `<svg class="ArrowClassName">` and parent `<g class="arrows">` wrappers so they can't intercept hover either.

### Changed
- **PPM Gantt — "Align start" now snaps the successor to the day AFTER the predecessor's end date.** Previously the snackbar's *Align start* action set the successor's `start_date` equal to the predecessor's end date, which made the two bars share a calendar day. With finish-to-start the successor should pick up the next working day, so the action now adds one day before patching the successor (tasks: `start_date`; WBS: `start_date`, plus `end_date` rolled forward when the existing end would now precede the new start, milestones still keep `start == end`). The label and translation key are unchanged.

### Added
- **PPM Gantt — explicit one-to-many / many-to-one dependency tests.** Added integration coverage that verifies a single successor can have multiple predecessors (fan-in: A→C and B→C) and that a single predecessor can drive multiple successors (fan-out: A→B and A→C), so the existing Postgres edge-tuple uniqueness and cycle-detection logic stay correct as the dependency graph evolves.

## [0.60.0] - 2026-05-01

### Added
- **PPM Gantt — Linear-style dependency arrows.** Replaces the Gantt library's hardcoded staircase arrows (sharp 90° corners, no override hooks) with a custom SVG overlay that draws clean orthogonal paths with **rounded SVG arc corners** at every elbow. Forward dependencies (predecessor ends before successor starts) collapse to a 3-segment H–V–H with two corners; loop-back dependencies (overlapping bars) route around to the LEFT of both bars with five segments and four corners; same-row dependencies render as a single horizontal segment. Coordinates are read from each bar's `getBoundingClientRect()` and re-measured on scroll, resize, view-mode change, and any subtree mutation, so arrows track the bars perfectly during drag, zoom and scroll. Per-arrow click-to-delete with confirmation. The library's built-in arrows are hidden via CSS; the drag-preview line for creating new dependencies is preserved.
- **PPM Gantt — Quarter and Year view scales plus +/− zoom controls.** The view-mode picker on the PPM initiative Gantt (`/ppm/:id` → Gantt tab) now offers five scales — Day, Week, Month, **Quarter**, **Year** — instead of the previous three, making it possible to take in multi-year programmes without horizontal scrolling. A pair of zoom-in / zoom-out icon buttons sit next to the picker and step through the same scale one notch at a time (disabled at the boundaries); the chosen scale is persisted to `localStorage` per browser so it survives a refresh. Translated into all 8 supported UI locales.
- **PPM Gantt — finish-to-start dependencies between WBS items and tasks.** The relation handles ("dots") on each side of every Gantt bar are now functional: drag from the right-side dot of one row to the left-side dot of another to create a dependency arrow. Dependencies are any-to-any (WBS↔WBS, WBS↔Task, Task↔Task) and persisted in a new `ppm_dependencies` table with polymorphic endpoints (dual nullable FKs + CHECK constraint, CASCADE on every endpoint so arrows disappear automatically when an endpoint is deleted). Backend rejects cycles (BFS check), self-references, cross-initiative endpoints, and duplicates with friendly error toasts. Double-click an arrow to delete it. Demo data adds 3–4 sample arrows on the SAP S/4HANA Migration initiative. The schema reserves a `kind` column for future SS / FF / SF kinds; only FS is exposed today. New endpoints: `GET/POST /ppm/initiatives/{id}/dependencies`, `DELETE /ppm/dependencies/{id}` — all gated on the existing `ppm.view` / `ppm.manage` permissions. Translated into all 8 supported UI locales.

## [0.59.0] - 2026-05-01

### Added
- **Dashboard — new admin-only "Admin" tab.** Users holding the `admin.users` permission now see a third tab on the Dashboard (next to Overview and My Workspace) showing system-wide governance and adoption signals that don't overlap with the existing Data Quality report. Top of the tab is a KPI strip with four tiles: Active users in the last 30 days vs total active accounts, cards without any stakeholder assignment, system-wide overdue todos (with an unassigned-todo subtotal), and stuck approvals — cards in `DRAFT` / `PENDING` whose `updated_at` is older than 30 days, plus a separate count of `BROKEN` approvals. Below the strip are six section cards: Top contributors over the last 30 days (leaderboard ranked by mutating event count), Stakeholder coverage by card type (per-type missing / total ratio with a colour-coded bar), Idle users (active accounts with no login or > 90 days, plus a count of pending SSO invitations whose email hasn't yet redeemed into a User row), Approval pipeline by card type (stacked DRAFT / PENDING / BROKEN bar per type), Recent system activity (last 50 events, reuses the existing `RecentActivity` component), and Oldest overdue todos with the assignee's display name. A new backend endpoint `GET /reports/admin-dashboard` returns all of this in a single payload and is gated on the existing `admin.users` permission, so non-admins receive 403 and the tab is hidden from the UI (a stale `?tab=admin` URL falls back to the user's pinned default tab). Translated into all 8 supported UI locales (en, de, fr, es, it, pt, zh, ru) with `_one` / `_other` plural variants where counts are displayed.

## [0.58.0] - 2026-05-01

### Added
- **Card Detail — subtype is now editable inline.** The subtype shown next to the card type in the header is now a clickable target on any card whose type defines subtypes. Clicking it opens a small dropdown listing every available subtype (with localised labels resolved from the metamodel `translations` map) plus a *None* option, and the change is persisted via `PATCH /cards/{id}` — the backend already accepted `subtype` updates and treats them as approval-breaking. The control respects the existing `card.edit` permission and is hidden on archived cards. Translated into all 8 supported UI locales.

### Changed
- **Card Detail — AI "suggest description" button moved into the Description section.** The sparkle icon previously lived in the page-level header next to the badges and overflow menu, which separated it from the field it was acting on. It is now rendered inline next to the Description section's edit pencil, so the affordance sits exactly where the generated content will land. Behaviour is unchanged — same `aiEnabled` gate, same `POST /ai/suggest` call, same suggestion panel below.

## [0.57.1] - 2026-05-01

### Changed
- **Card Detail header — quality and subtype redesigned for visual consistency.** The data-quality circular wheel is replaced with a pill-shaped progress bar that matches the height of the Lifecycle and Approval Status pills next to it (24px, outlined, color-coded green / orange / red with an internal fill that visualises the percentage). The subtype, which used to render as a small outlined pill displaying the raw subtype key, is now inline text rendered after a middle-dot separator next to the card type label, both colored with the card type's brand color and resolved through the i18n translation map so it displays the localised label instead of the key.

## [0.57.0] - 2026-05-01

### Added
- **Dashboard — new "My Workspace" tab + pinable default tab.** The Dashboard at `/` is now tabbed: the existing KPI / charts view becomes the **Overview** tab (unchanged), and a new **My Workspace** tab gives every user a personal landing page. Top of the tab is a four-tile metric row (My Favorites, Cards I have a role in, Open todos, Pending surveys), followed by a contextual "Needs my attention" banner that aggregates overdue todos plus cards in `BROKEN` approval status that the user is responsible for, and six section cards: My Favorites, Cards I Have a Role In (with role chips), My Open Todos, My Pending Surveys, Recent Activity on My Cards (events on cards I follow or have favorited, reusing the existing `RecentActivity` component), and Cards I Created. Each section lazy-loads its own list independently so the metric row never waits on the slowest query, and every section has a friendly empty state with a link to the relevant feature page. A small `push_pin` icon embedded in each tab label lets the user pin one of the two tabs as their default — the next time they open Turbo EA, that tab loads first. The pinned preference is stored per-user in a new `users.ui_preferences` JSONB column (so it follows the user across devices) via `PATCH /users/me/ui-preferences`, mirrors the existing `notification_preferences` pattern, and is included in the `/auth/me` payload so the Dashboard knows the preferred tab without an extra round-trip. Explicit `?tab=overview` / `?tab=workspace` URLs always win over the pinned default so deep-links are stable. New backend endpoints: `GET /reports/my-workspace` (six per-user counters), `GET /cards/my-stakeholder` (cards I'm assigned to with aggregated role list), `GET /cards/my-created` (uses the existing `Card.created_by` column), `GET /events/my-cards` (recent activity on favorited + stakeholder cards). All endpoints respect hidden card types and exclude archived cards. Translated into all 8 supported UI locales (en, de, fr, es, it, pt, zh, ru) with `_one` / `_other` plural variants for the "Needs my attention" sentence.
- **Card Detail — favorite (★) toggle in the header.** Every card detail page now has a star button next to the approval status badge: clicking it adds or removes the card from the user's favorites via the existing `/favorites` endpoints. The filled gold variant indicates the card is currently favorited, the outlined variant means it isn't. This is the first generic "mark as favorite" UI in the product — favorites previously only existed on the EA Delivery → Initiatives tab — and is what makes the new Dashboard → My Workspace → My Favorites section actually populate.

### Changed
- **`useAuth` hook now exposes `refreshUser()`** so any component can re-fetch `/auth/me` after mutating user-scoped settings (e.g. the dashboard pin toggle). Backed by a small new `AuthContext` provider so `Dashboard` and `CardDetail` can read the current user / refresh function without re-invoking the hook (which would double-fetch on every page).

## [0.56.0] - 2026-04-30

### Added
- **Inventory mass edit — link / unlink related cards across many cards at once.** The mass-edit modal now exposes every relation type valid for the currently-filtered card type as its own field option, listed under a dedicated **Relations** group beneath **General** and **Attributes** (so attributes and relations can never be confused for each other). Picking a relation reveals an Add link / Remove link toggle and a multi-select autocomplete of candidate target cards (typed search against the correct other-end card type, with the type's brand colour rendered next to each option). Hitting **Apply** then iterates the selection: in **Add** mode every selected card is linked to every chosen target — duplicates are detected up-front via a single `GET /relations?type=…` and skipped, so re-running is idempotent and won't create stacked duplicates; in **Remove** mode every matching link between a selected card and a chosen target is deleted. Self-links are blocked, and self-referential relation types appear twice in the dropdown (once per direction with the verb / reverse_label of each side) so the user can pick the semantically correct direction. Per-card failures surface in the existing partial-summary banner ("X updated, Y blocked") with deep-links back to the offending card, and a soft message explains the no-op cases ("Every selected card is already linked …" / "None of the selected cards are linked …") instead of a hard error. Hidden relation types and relations to hidden card types are filtered out so the option list only ever shows links the user could actually create. Translated into all 8 supported UI locales with proper `_one` / `_other` plural variants on the "this will affect N cards" hint.

## [0.55.3] - 2026-04-30

### Fixed
- **Inventory mass edit — partial successes were hidden behind a generic failure.** Mass-approving (or mass-editing attributes on) a selection where any single card failed used to reject the whole `Promise.all`, leaving the dialog stuck on a one-line "Mass edit failed" banner even though the cards that *did* satisfy the rules had already been committed server-side. The flow now uses `Promise.allSettled`, reloads the grid so successful updates are visible, and replaces the banner with a per-card list ("X updated, Y blocked") that names every blocked card and the exact mandatory relations / tag groups it's still missing — pulled straight from the structured `approval_blocked_mandatory_missing` 400 detail. Each blocked card name is a link to its detail page so the user can fix it in one click. Translated into all 8 supported UI locales.
- **Create Card modal — Provider relation was never created.** Selecting an existing Provider or creating a new one in the Provider linker showed an optimistic "linked" chip but the resulting Application / IT Component had no inbound Provider relation; instead the Provider's name was silently saved as a plain-text `vendor` attribute. The picker now stages the picked / created Provider and the dialog posts the `relProviderToApp` / `relProviderToITC` relation immediately after the card is saved, with the correct source/target direction. The orphan `vendor` text attribute is no longer written.

### Changed
- **Create Card modal — Provider linker is now labelled "Provider"** instead of "Vendor" on Application and IT Component (English UI). The picker has always written to the Provider relation; the old "Vendor" label was a leftover from before that relation existed and confused it with the separate `vendor` text attribute. The other 7 supported locales already used their localised "Provider" term and are unchanged.

### Removed
- **Redundant `vendor` text attribute on Application and IT Component card types.** Provider linkage is now exclusively expressed as the `relProviderToApp` / `relProviderToITC` relation that the Create Card modal already manages. On installs where any card has the attribute populated the field is left intact automatically (per-instance migration check), so existing data is never silently dropped.

## [0.55.2] - 2026-04-30

### Added
- **EOL section — one-click product suggestions on Card Detail.** The EOL accordion on the Card Detail page now mirrors the **Suggested matches** pill pattern that already ships in the Create Card flow: as soon as the user expands the accordion on an Application or IT Component, Turbo EA debounce-fuzzy-searches `endoflife.date` using the card's name and renders the top 5 matches as scored pills (gold border + bold for high-confidence matches with score ≥ 0.7, plain outline for weaker matches). One click on a pill selects the product and immediately surfaces the cycle dropdown — no more manual retyping the card name into the search field. The pills only appear while the search is empty and the card isn't already linked, so they stay out of the way once the user starts typing or has confirmed a link. Reuses the existing `/eol/products/fuzzy` endpoint, the existing `EolProductMatch` type, and the existing `eol.searching` / `eol.suggestedMatches` / `eol.noMatches` translations from the Create Card flow — no new translation keys required.

## [0.55.1] - 2026-04-30

### Fixed
- Capability Catalogue now actually follows the active UI language for users who have a **remote-fetched** catalogue cached. Previously, after an admin clicked **Fetch update**, the cached payload was served as canonical English regardless of the requested locale — language switching looked like a no-op even though `turbo-ea-capabilities` ships translations for all 8 locales. The fetch path now extracts and stores the wheel's `data/i18n/<lang>.json` files alongside the catalogue data, and the serve path applies them. Caches stored before this fix continue to work too: they fall back to the bundled package's translations matched by capability id, so no manual re-fetch is needed to get back into sync.
- Dependencies Report: long-pressing a card to re-centre the Layered Dependency View no longer shows an empty graph (the user previously had to refresh the page to see anything). React Flow's `fitView` prop only fits on the initial render; once the parent navigated to a new centre, the new layout was at different coordinates and rendered off-screen. The view now imperatively re-fits whenever the underlying nodes/edges change. As part of the same investigation, long-press also clears the hover-dimming state — previously the `ldv-hover-active` class persisted because long-press fires `onNodeShiftClick` directly from the pointer-down timer, bypassing the click handler that would normally reset it.

### Changed
- **Layered Dependency View** — Turbo EA's dependency-diagram notation is now formally named the **Layered Dependency View (LDV)**: a layered EA dependency view inspired by ArchiMate's layering and the C4 Model's "good defaults" philosophy, but distinct from both. The Dependencies Report toolbar, the Card Detail dependency section, and the TurboLens Architect target architecture all surface the new label across all 8 supported UI locales. The standard is documented in [`frontend/UI_GUIDELINES.md`](frontend/UI_GUIDELINES.md) § 3.10 and the user manual ([Reports → Layered Dependency View](docs/guide/reports.md)). The renderer was also renamed: `C4DiagramView` → `LayeredDependencyView`, `C4DiagramSection` → `LayeredDependencySection`, `c4Layout` → `layeredDependencyLayout`, plus all internal symbols (`buildC4Flow` → `buildLdvFlow`, `C4_NODE_W/H` → `LDV_NODE_W/H`, `C4Node`/`C4Group`/`C4Edge*` → `LdvNode`/`LdvGroup`/`LdvEdge*`, React Flow node-type strings, CSS class `c4-hover-active` → `ldv-hover-active`, keyframe `c4-lp-ring` → `ldv-lp-ring`, i18n keys `dependency.c4*` → `dependency.ldv*`). The toggle-button / saved-report `chartMode` value `"c4"` is intentionally kept for backwards compatibility with existing saved reports.
- Importing a capability from a localized catalogue view now creates the card in that language. A user browsing the catalogue in French and clicking **Create** lands a card whose `name`, `description`, and `aliases` are French — previously every imported card was written in English regardless of which language the user was reading. Card identity stays locale-agnostic via the immutable `catalogueId` attribute, so the green-tick "already exists" check still survives a language switch and there's no risk of duplicate cards across languages. The locale used at import time is recorded under `attributes.catalogueLocale` for auditing.

## [0.55.0] - 2026-04-29

### Added
- **TurboLens enable/disable toggle** under Admin → Settings → TurboLens. Administrators can now turn the module on or off without having to remove the AI provider configuration; when disabled, the TurboLens menu entry and dashboard link are hidden across the app.
- **Standard third-party data-exchange warning** on the AI and TurboLens settings tabs, prompting administrators to confirm that AI processing of card metadata, descriptions, and portfolio data is aligned with the organisation's IT, security, and data-protection policies before enabling. Translated into all 8 supported UI locales.
- **Module access guard** for the optional modules (BPM, PPM, TurboLens). Direct navigation to `/bpm`, `/ppm`, `/turbolens` (and their sub-routes) when the module is disabled now renders a friendly "module is disabled" placeholder with links back to the dashboard and to the relevant admin settings tab, instead of loading an empty page or firing API calls that would fail. Translated into all 8 supported UI locales.

### Changed
- `GET /turbolens/status` now also returns the `enabled` flag and only reports `ready: true` when both AI is configured and the module is enabled. New public `GET /settings/turbolens-enabled` and admin-only `PATCH /settings/turbolens-enabled` endpoints back the toggle.
- `useBpmEnabled`, `usePpmEnabled`, and `useTurboLensReady` hooks now also expose a `loaded` flag so route guards can wait for the first status fetch to resolve before deciding whether to render the page or the disabled placeholder.

## [0.54.0] - 2026-04-29

### Changed
- Inventory **Lifecycle** column now renders the localized phase label with a phase-specific icon (Plan / Phase In / Active / Phase Out / End of Life) instead of the raw phase key.
- Card Detail **Lifecycle** bar redesigned: phase icons replace plain dots, the connecting line is hidden behind the markers, the reached-phase progress is shown as a coloured gradient, and the current phase gets a soft halo so the active step is unmistakable.
- BPM Process Navigator drawer: the **Open Card** action moved out of the Overview body and into the top banner as an icon next to the process name, so it's always visible regardless of the active tab.

### Added
- BPM **Process Assessments** tab now has a **help icon** next to the title that opens a side panel explaining each dimension (Efficiency, Effectiveness, Compliance, Automation, Overall) with definitions, scoring anchors, and references to APQC PCF, CMMI, Lean Six Sigma, BPMN 2.0, COBIT, ISO 9001, and TOGAF Business Architecture, plus general best-practice scoring guidelines. Translated into all 8 supported UI locales.

### Fixed
- BPM Process Assessments trend chart: smaller x-axis font, better tick spacing, and dates now respect the configured **Date Format** general setting (both in the chart and in the assessments table).

## [0.53.0] - 2026-04-29

### Added
- New **Date Format** preference under General Settings, mirroring the existing currency picker. Five formats are offered — `MM/DD/YYYY` (US), `DD/MM/YYYY` (EU), `YYYY-MM-DD` (ISO), `DD MMM YYYY` (default), and `MMM DD, YYYY` — with a live preview against a sample date. Once changed, all displayed dates across the app update without a page refresh: card lifecycle phases, inventory grid columns, ADR/SoAW signed dates, the Risk Register, PPM tasks/reports/costs, BPM process flow versions, comments and history timestamps, dashboard activity, notifications, the public web portal, and admin pages. Backed by a public `GET /settings/date-format` endpoint and admin-only `PATCH /settings/date-format`. Translated into all 8 supported UI locales.

## [0.52.1] - 2026-04-29

### Fixed
- Capability Catalogue's **Check for update** no longer reports "you're on the latest version" right after a new `turbo-ea-capabilities` package is published to PyPI. The check now queries `https://pypi.org/pypi/turbo-ea-capabilities/json` directly — the source of truth at publish time — instead of the docs site at `capabilities.turbo-ea.org`, which only refreshes when the GitHub Pages deploy completes and could lag a successful publish by many minutes. **Fetch update** likewise pulls the wheel artefact from PyPI and extracts the cached payload from inside it, so a successful fetch reliably matches what the check reports and clears the "update available" badge. Override the index URL with `CAPABILITY_CATALOGUE_PYPI_URL` for airgapped or private-mirror deployments (the previous `CAPABILITY_CATALOGUE_URL` env var no longer applies).

## [0.52.0] - 2026-04-28

### Fixed
- Disabled (`is_active=false`) users no longer appear in owner / assignee / stakeholder pickers across the app. `GET /users` now excludes inactive accounts by default; the Users admin page opts back in via `?include_inactive=true` so admins can still see and re-enable disabled users.
- Dashboard Recent Activity no longer leaks raw translation keys (e.g. `dashboard.activity.action.risk.added`) for the new event types. Added action labels for all stakeholder / relation.updated / risk / document / file events in every supported locale, and gave them dedicated icons + colours (group / report / attachment) instead of falling into the generic "other" bucket. The fallback path is now resilient to the i18n config (`returnEmptyString: false` makes missing keys resolve to themselves), so any future backend event type renders as _"performed {{type}}"_ instead of the raw key. Locked in with a regression test.

### Changed
- Capability Catalogue's filter + action bars and the bulk-import bar at the bottom no longer stick on mobile (`xs` breakpoint). They scroll with the page so they don't eat scarce vertical space on small phones; on tablets and desktops they still stick as before.

### Added
- Card history now records changes to **Stakeholders**, **Relations**, **Risks**, and **Resources** (document links + file attachments), in addition to the existing card-level events. New event types: `stakeholder.added`, `stakeholder.role_changed`, `stakeholder.removed`, `relation.updated`, `risk.added`, `risk.updated`, `risk.removed`, `document.added`, `document.removed`, `file.uploaded`, `file.deleted`, plus a label for `comment.created`. Relations now log on both the source and target card so the change shows up wherever you open history. Each new entry shows a one-line summary (peer card name, role, risk reference + level, etc.) below the actor + timestamp. Translated for all 8 supported UI locales.
- Relation entries in card history now show the human-readable relation label from the metamodel (e.g. _supports_ / _supported by_ instead of the raw key), pick the forward or reverse label depending on which side you're viewing from, and link the peer card name (with its type icon) directly to its detail page. Risk entries link the `R-NNNNNN` reference to the risk register and show a coloured level chip (critical / high / medium / low). Document-link events render the document name as a clickable external link.

## [0.51.0] - 2026-04-28

### Changed
- Capability Catalogue's **filter bar** and **action bar** now stick just below the top navigation as you scroll, so the search field, level chips, industry filter, deprecated toggle, match counters, level stepper, and select-visible / clear-selection buttons stay reachable even when you're deep inside an L1 subtree. A subtle drop-shadow (tuned for both light and dark modes) separates the sticky band from the grid content scrolling underneath.
- Capability Catalogue's **L1 grid** is now grouped under industry headings. The pinned **Cross-Industry** group always renders first; other industries follow alphabetically; capabilities with no industry tag fall into a localised **General** bucket pinned to the bottom. Filtering by industry collapses every other group out of the view.

### Added
- Capability Catalogue gained a floating **back-to-top** button (a circular Material `Fab` with an upward arrow) that fades in once you've scrolled 300 px past the header and smoothly scrolls the page back to the top on click. The button auto-slides up to clear the bulk **Create N capabilities** sticky bar whenever capabilities are selected, so it never overlaps the import action. Translated for all 8 supported UI locales (en/de/fr/es/it/pt/zh/ru).

## [0.50.2] - 2026-04-28

### Fixed
- Creating a new relation type from the Metamodel admin no longer leaves the **Create** button silently disabled. The auto-generated key was being prefilled in `source_to_target` (snake_case) form, which the key validator correctly rejects (no underscores), but the validation error stayed hidden until the user touched the field — so the only visible symptom was a greyed-out button with no explanation. The auto-generated key now follows the same `relSourceToTarget` camelCase convention used by all built-in relation types (e.g. `ApplicationToITComponent`), so the prefilled value is valid by default and the dialog works as expected.
- Key-input helper text now matches what the validator actually accepts. The hint previously said "camelCase (e.g. businessFit)", but the validator allows any letters/digits sequence starting with a letter — so PascalCase keys like `BusinessCapability` or `ApplicationToITComponent` (the same convention used by all built-in card types and the auto-prefilled relation key) are equally valid. Hint reworded to "Letters and digits only, no separators (e.g. businessFit or ApplicationToITComponent)" and translated for all 8 supported UI locales (en/de/fr/es/it/pt/zh/ru).
- Removed snake_case examples from key-input labels and placeholders that contradicted the validator. The Metamodel admin's "Key" field used to show `Key (e.g. my_custom_type)` and the new stakeholder role panel showed `e.g. data_steward` — both contained underscores that the validator rejects. Updated to `myCustomType` and `dataSteward` respectively, in all 8 supported UI locales.

## [0.50.1] - 2026-04-28

### Changed
- Capability Catalogue's **Industry filter** restyled to match the public reference catalogue at `https://capabilities.turbo-ea.org/`. The trigger is now a single rounded button with a bold uppercase **INDUSTRY** label baked in alongside the value (`All`, the industry name, or `{n} selected`) and a chevron. The popover pins **Cross-Industry** at the top above a hairline separator, surfaces a magenta `Clear ({{count}})` row whenever any items are selected, and washes selected rows in soft navy with a filled-navy checkbox. The trigger has a fixed width and the menu's anchor is captured on open so the popover no longer drifts when filtering the catalogue resizes the page (scrollbar appearing/disappearing was reflowing the filter row); the menu remains vertically scrollable when the industry list overflows the viewport. Translated for all 8 supported UI locales (en/de/fr/es/it/pt/zh/ru).

## [0.50.0] - 2026-04-27

### Changed
- Dashboard's **Recent Activity** panel redesigned. Each entry is now a timeline row with a category-coloured icon (created / edited / approved / rejected / archived / deleted / relation / comment / process / ADR / SoAW) sitting on a vertical rail that runs below each dot, a natural-language sentence ("Vincent approved **NexaCore ERP**") with the card name as a clickable link to the card detail, and a relative timestamp ("3 minutes ago") that reveals the absolute time on hover. Approvals and edits now always show the affected card by name — `/reports/dashboard` resolves names server-side via a single batch lookup so legacy events whose payload only carries `card_id` (`card.updated`, `card.approval_status.*`, etc.) still link correctly. Entries are grouped under day separators (Today, Yesterday, Mon Apr 27) and consecutive same-user same-card edits collapse into a single row ("Vincent made 4 edits to NexaCore ERP") — for per-field detail, users open the affected card and consult its History tab. New tab filters at the top of the panel — All / Cards / Approvals / Relations / Comments — let users focus on the activity stream they care about. Translated for all 8 supported UI locales (en/de/fr/es/it/pt/zh/ru).

## [0.49.6] - 2026-04-27

### Added
- **UI guidelines and design tokens**. A new `frontend/src/theme/tokens.ts` module is now the single source of truth for color, spacing, radius, icon-size, and typography values used across the frontend — with semantic names (`STATUS_COLORS.success`, `SEVERITY_COLORS.high`, `APPROVAL_STATUS_COLORS.APPROVED`, `LAYER_COLORS["Application & Data"]`, `CARD_TYPE_COLORS.Application`, `VENDOR_ACCENT.fill`, `TIMELINE_COLORS.past`, etc.) instead of raw hex codes. The MUI theme now wires `success`/`warning`/`error`/`info` palette entries to these tokens so existing `<Chip color="…">` and `<Alert severity="…">` consumers automatically resolve to the canonical values, and a new `frontend/UI_GUIDELINES.md` document codifies layout patterns, button/dialog/form/table conventions, status representation, accessibility, and a full color-token reference table — written from what the app already does, so nothing changes visually.

### Changed
- Refactored duplicated color maps to import from the new tokens module: `APPROVAL_STATUS_COLORS` (Inventory + Dashboard), `DATA_QUALITY_COLORS` and lifecycle phase colors (Dashboard), `MATURITY_COLORS` + `RISK_COLORS` + chart palette (BPM Dashboard), `PRIORITY_COLORS` (PPM task card), `LAYER_COLORS` (C4 layout), `VENDOR_ACCENT` (VendorField), `TIMELINE_COLORS` (TimelineSlider), and the AI suggestion confidence colors (AiSuggestPanel). The hardcoded `gap: "4px"` in ColorPicker now uses the MUI scale (`gap: 0.5`). `SearchDialog` keeps its custom `DialogContent` `p: 0` padding but is now annotated as the documented exception.



### Changed
- Card title is now editable directly at title level on the card detail page. Hovering the title reveals an edit pencil; clicking it swaps the heading for an inline text field with Save / Cancel buttons (Enter saves, Escape cancels). The redundant Name field has been removed from the Description panel's edit form, which now only edits description and extra fields. Permission gating (`card.edit`) and archived-card protection match the rest of the page.

## [0.49.4] - 2026-04-27

### Fixed
- Codespaces demo no longer 502s on the forwarded port. Three independent issues compounded into the same symptom: (1) the bundled `db` service in `docker-compose.db.yml` is `postgres:18-alpine`, and pg18 introduced a multi-version on-disk layout — by default data goes to `/var/lib/postgresql/18/docker` and the entrypoint refuses to start if it sees a non-empty `/var/lib/postgresql/data` (which a fresh Docker named-volume mount always presents, since the mount target is created by Docker before pg ever runs). The container restart-looped on every start, the backend and frontend never came up because they `depends_on` a healthy db, and port 8920 had nothing listening — fixed by setting `PGDATA: /var/lib/postgresql/data` on the db service, which tells pg18 to keep using the legacy data path the compose volume already mounts. This keeps existing pg17→pg18 upgrades seamless (the data path is unchanged for everyone) and unblocks fresh installs. (2) The `postCreateCommand` health-check was calling `curl` inside the backend container, but the `python:3.12-alpine` runtime image doesn't ship `curl`, so the wait loop returned a false negative on every iteration and silently exited 0 — the user opened port 8920 before the stack was actually serving. The check now hits `http://localhost:8920/api/health` from the codespace host, which validates the full chain (nginx → backend → db) the user's browser will hit, with a longer 8-minute budget for first-run `SEED_DEMO=true` builds on 2-core machines. (3) The script aborted with a non-zero exit on any `docker compose up` failure (showing a red cross next to the postCreateCommand step) and produced no diagnostics — it now retries the build once on transient network failures, always exits 0, and prints `docker compose ps` plus recent backend/frontend logs whenever the readiness probe times out so the user can see what to fix instead of staring at an opaque 502. A new `postStartCommand` (`.devcontainer/start-demo.sh`) re-runs `docker compose up -d` whenever the codespace is resumed, so containers come back automatically after a stop/start cycle (the dockerd from the docker-in-docker feature boots fresh each time and `restart: unless-stopped` alone wasn't enough). The `POSTGRES_PASSWORD` is now generated with `openssl rand` instead of using the hard-coded `demo-codespaces`, and re-running the setup script preserves the existing `.env` so cached JWTs stay valid.

## [0.49.3] - 2026-04-27

### Added
- Capability Catalogue browser now follows the active UI language. When the user picks any of the 8 supported UI locales (en/de/fr/es/it/pt/zh/ru), the catalogue renders capability names, descriptions, aliases, and scope notes in that language if the bundled `turbo-ea-capabilities>=2026.4.27` package ships translations for it — falling back silently to English per-field when a translation is missing. The integration is fully locale-agnostic: it feature-detects via `available_locales()` at request time, so any future upstream translation drop (DE/ES/IT/PT/ZH/RU) lights up automatically with just a package version bump — no Turbo EA code change. Today the wheel ships English + French, so the other 6 UI locales render English and the response advertises that explicitly via `active_locale: "en"` in the version metadata. BCP-47 regional tags (`fr-FR`, `pt-BR`, etc.) from `navigator.language` are normalized to their primary subtag so first-time visitors who haven't picked a locale from the menu yet still see the correct translations. Existing-card matching, the import path, and the catalogueId hierarchy all stay on canonical English so a user switching languages mid-session never sees a green tick disappear or imports cards under non-English names. The remote-cached catalogue (`https://capabilities.turbo-ea.org`) is unaffected — it serves English only and is reported as `active_locale: "en"`.

## [0.49.2] - 2026-04-26

### Changed
- Capability Catalogue browser: capability text sizes now match the public reference catalogue at `https://capabilities.turbo-ea.org/`. L1 names go from 15px/700 to 14px/600, L2/L3+ row names from 14px/500 to 13px/500, the L-level pill from 10px/700 to 11px/600, and the detail-modal tree name/description from 13/12px to 14/13px. Cap-count and cap-id badges already matched the reference and are unchanged.

## [0.49.1] - 2026-04-26

### Changed
- Capability Catalogue browser: the selected-state ring and row wash now use the magenta `#D63384` accent from the public reference catalogue at `https://capabilities.turbo-ea.org/`, with the matching pink wash on row backgrounds and a magenta-tinted MUI checkbox. The brand navy `#003399` is kept for the L1 type-icon prefix, the L1 name, and hover — so chrome stays navy and selection visibly pops in pink, mirroring the reference site's convention. Dark mode uses the lifted pink `#f472b6` for the same role on `#1e1e1e` paper.

## [0.49.0] - 2026-04-26

### Added
- **Capability Catalogue** browser, accessible from the user menu (top-right profile icon). Browse the bundled Business Capability reference catalogue (filter by level, industry, search), select any combination of capabilities, and **mass-create** them as `BusinessCapability` cards in one action. Existing capabilities (matched by display name, case-insensitive) show a green tick instead of a checkbox and are skipped on import — re-runs are idempotent. Hierarchy from the catalogue is preserved automatically and is repaired in both directions: when both parent and child are in the same batch, or when one side already exists locally as a top-level card, `parent_id` is wired correctly. Manual nestings (an existing card whose `parent_id` is already set) are never overwritten, and the import response includes a `relinked` count alongside `created` and `skipped`. Card creation goes through the regular `inventory.create` permission.
- Each L1 card on the catalogue browser carries a `−` / `+` stepper pill in its header that walks the subtree one level at a time — `+` opens the next level of descendants, `−` closes the deepest open level. The two buttons are always visible (the inactive direction goes disabled), the action is scoped to that one L1 only so other branches stay put, and the global level stepper at the top of the page is unaffected.
- The catalogue browser has been retuned to align with the rest of the app's hierarchy conventions (`HierarchySection`, `CapabilityMapReport.CapabilityCard`, `PpmTaskCard`): depth is now read from indentation and a typography step-down on neutral paper surfaces, with the brand navy `#003399` reserved for the L1 type-icon prefix (`account_tree`), the L1 name, and the selected-state ring. The earlier per-level blue gradient on row backgrounds has been removed so the page no longer reads as wall-to-wall blue; nested levels are signalled by indent + a faint vertical rail. Names wrap onto multiple lines instead of being truncated. Dark mode mirrors the same neutral approach on `#1e1e1e` paper with lifted-lavender text.
- Existing-card detection (the green tick + the import re-link logic) now matches on `attributes.catalogueId` first, falling back to a case-insensitive display-name match. So a card previously imported through the catalogue and then renamed by hand is still recognised as "already exists" — and still gets re-parented under a newly-created catalogue parent in the same import. The relink walk now applies **unconditionally** when the catalogue parent is created in the same import: every matched child has its `parent_id` set to the new parent regardless of any pre-existing value (NULL, archived, or hand-nested under another card). The catalogue hierarchy is the source of truth on import; users who want a different layout can adjust the card's parent afterwards. The write goes through an explicit SQL UPDATE so the new value lands in the row independent of any session-state quirks.
- L1 checkbox semantics: the tick state now reflects only L1's own membership in the selection. Selecting L1 cascades down (so the subtree gets ticked too), but unticking an L2/L3 leaves the L1 checkbox visibly ticked — it's still in the selection. The indeterminate state is reserved for the case where L1 itself isn't selected but some of its descendants are.
- Selection on the catalogue browser cascades down the subtree in both directions, but never touches ancestors: ticking an unselected capability adds it plus every selectable descendant, unticking a selected capability removes it plus every selectable descendant. So unticking a parent collapses the whole subtree, while unticking a single child leaves its parent and siblings selected — making "L1 + a couple of leaves" achievable by selecting the parent and then pruning intermediate L2/L3 you don't want.
- The catalogue itself ships as a bundled Python dependency (`turbo-ea-capabilities` on PyPI), so the page works offline / in airgapped deployments. Admins (`admin.metamodel`) get **Check for update** and **Fetch update** controls that talk to the public catalogue at `https://capabilities.turbo-ea.org` and cache a newer version into `app_settings.general_settings.capability_catalogue` — a server-side override that wins over the bundled package only when its version is strictly greater. The remote URL is configurable via `CAPABILITY_CATALOGUE_URL`.

## [0.48.1] - 2026-04-23

### Changed
- Risk Register detail: the **Affected cards** picker now lives inside the **Identification** section (linking a card is part of identifying what the risk touches), and the inline card search fires on the first character typed instead of waiting for the second.

## [0.48.0] - 2026-04-22

### Added
- Mandatory relations and mandatory tag groups now gate card approval. Marking a `RelationType` as `source_mandatory` / `target_mandatory`, or a `TagGroup` as `mandatory`, blocks the **Approve** action with a clear in-page list of what's missing until the card has at least one matching relation / tag. The `data_quality` score now also reflects mandatory coverage so the indicator drops when a requirement is unmet.
- "Required" visual cues on the Card Detail: relation types render the existing `Required` chip when the corresponding side is mandatory, mandatory tag groups display a red asterisk in the **Tags** section (with a tooltip), and unsatisfied mandatory tag groups now appear as empty-state rows so users can discover the requirement before they hit Approve. The shared TagPicker dropdown group headers also annotate mandatory groups with `*`.
- `restrict_to_types` is now editable on tag groups via `POST /tag-groups` and `PATCH /tag-groups/{id}` (previously only seedable). The PATCH response also surfaces the current value.

### Removed
- Unused `tag_groups.create_mode` column. It was pre-Alembic scaffolding never written or read by anything in the codebase. Migration `065_drop_tag_groups_create_mode` drops the column with a symmetrical downgrade.

## [0.47.0] - 2026-04-22

### Added
- Card tagging: every card now has a **Tags** section on its detail page, sitting just before Relations on all 14 built-in card types. Users can attach tags via a group-aware picker that respects single-vs-multi mode and `restrict_to_types` scoping, and chips render with the tag's configured colour.
- Tags can also be selected at card creation time from the New Card dialog — they're attached to the new card immediately after it's saved.
- Inventory: new **Tags** column rendering up to three coloured chips with a "+N" overflow, plus a **Tags** filter section in the sidebar (one multi-select per applicable tag group, OR-within-group and AND-across-groups semantics, same as relation filters). Selections persist in saved views / bookmarks automatically.
- Excel import/export round-trips tags through a new `Tags` column formatted as `Group: Tag, Group: Tag`. Unknown tag entries surface as per-row warnings rather than blocking errors.
- Web Portal viewer: one select per tag group in the filter panel, sends the selection as `?tag_ids=...` to the existing public backend query.
- Demo seed: the **Business Domain** tag group now covers Organizations, Business Capabilities, Initiatives and the IoT platform as well as Applications; plus three new groups — **Initiative Theme** (Digital / Growth / Cost-Out / Compliance), **Data Sensitivity** (Public / Internal / Confidential, restricted to Data Objects) and **Provider Tier** (Strategic / Preferred / Commodity, restricted to Providers).

### Changed
- `POST /cards/{id}/tags` and `DELETE /cards/{id}/tags/{tag_id}` now accept **either** `tags.manage` (admin) **or** `card.edit` on the target card, so a normal card editor can tag their own card without admin rights. Tag-group / tag CRUD stays `tags.manage`-only.
- `GET /tag-groups` now also returns `restrict_to_types` so the new picker can scope groups per card type.

## [0.46.0] - 2026-04-22

### Added
- Tag Management admin: tag groups and individual tags can now be renamed, recoloured, and deleted — previously only creation was supported. Deleting a tag group removes its tags from every card; deleting an individual tag removes only that tag from the cards it was assigned to.

## [0.45.0] - 2026-04-22

### Added
- General Settings: new **Application Title** setting, in the same spirit as the custom logo and favicon. The configured title propagates to the browser tab, image `alt` text on the navbar and login page, and the header/footer of outgoing notification emails. A public `GET /settings/app-title` endpoint lets unauthenticated surfaces (login page, browser tab) render the customized title.

### Changed
- Risk Register: the matrix on the register and detail pages now uses the same risk-level color palette as the TurboLens Security risk matrix, derived from the probability × impact level (critical / high / medium / low), with a shared color legend rendered below each matrix.
- Risk Register: the matrix axis caption is now read as **Impact → / Probability ↓** so the horizontal axis is announced first.
- TurboLens Security risk matrix now shares the Risk Register color helper and legend, and the same colors appear on both surfaces.

### Removed
- Risk Register: the **Architect AI** risk source has been removed from the source filter. No feature created risks from this source; the option was misleading and was never written to the database.

## [0.44.1] - 2026-04-22

### Fixed
- BPM: Pre-linking elements in a draft process flow now shows the available Application, Data Object, and IT Component cards immediately when a cell is clicked, instead of requiring the user to type before any options appear

## [0.44.0] - 2026-04-21

### Added
- TurboLens Security & Compliance scan — new on-demand tab that queries the NIST NVD for CVEs affecting every Application and IT Component in the landscape, prioritises each finding with AI (business impact, remediation, priority, probability), and produces a CVSS-standard risk report with a 5×5 probability × severity matrix, filterable table, drawer detail, status workflow (open → acknowledged → in progress → mitigated / accepted), and CSV export
- TurboLens compliance gap analysis against EU AI Act, GDPR, NIS2, DORA, SOC 2 and ISO 27001, with a compliance heatmap, per-regulation scores, and links back to the offending cards
- EU AI Act semantic AI detection — cards that embed AI (LLMs, recommendation engines, fraud / credit scoring, chatbots, predictive analytics) are flagged even when their subtype is not `AI Agent` / `AI Model`, with an "AI-detected" badge on the resulting findings
- Optional `NVD_API_KEY` environment variable to raise NVD rate limits from 5 req/30 s to 50 req/30 s

### Changed
- TurboLens Security & Compliance — the single "Run scan" button is split into **two independent scans**: CVE scan and Compliance scan. Each has its own background task, progress bar (phase + current/total), and status card on the Overview tab. The compliance scan lets the user pick which regulations to include via checkboxes, and never wipes CVE findings (and vice versa).
- Security scan progress now streams into the analysis-run row, so the UI shows a phase-aware progress bar (loading cards → querying NVD → AI prioritisation → saving findings, or loading cards → semantic AI detection → per-regulation check). A page refresh no longer interrupts the scan: on mount the tab queries `/turbolens/security/active-runs` and reattaches the poll loop to any scan still in progress.
- TurboLens risk matrix is now **clickable** — click a probability × severity cell to jump to the CVEs tab filtered to that bucket, and clear with the chip that appears above the table.

### Added (EA Risk Register)
- New **Risk Register** under EA Delivery (`/ea-delivery/risks`) aligned to TOGAF ADM Phase G. Captures the full risk lifecycle: identification → analysis → mitigation planning → residual assessment → monitoring → closure (with a separate accepted branch that requires an explicit rationale).
- Risks are **many-to-many** with Cards: one risk can span multiple Applications / IT Components, and each Card detail page has a new **Risks** tab showing every risk linked to it.
- **Promote a finding to a risk** from any TurboLens CVE drawer or compliance finding — one click creates a risk with prefilled title, description, category, probability, impact, mitigation, and the affected card link. Already-promoted findings flip to **Open risk R-000123** so the relationship stays visible and idempotent.
- Risk matrix on the register header is toggleable between **Initial** and **Residual** views so mitigation progress is visible at a glance.
- Seed-demo data ships five demo risks (identified → analysed → in_progress → mitigated → accepted) so a fresh install has content.

### Security
- New `security_compliance.view` and `security_compliance.manage` permissions; granted to admin by default (view also granted to bpm_admin, member and viewer).
- New `risks.view` and `risks.manage` permissions; view granted to admin, bpm_admin, member, viewer; manage granted to admin, bpm_admin, member.

## [0.43.1] - 2026-04-21

### Fixed
- Card archive and delete confirmation dialogs now correctly render the card name in bold instead of showing literal `<strong>` tags

## [0.43.0] - 2026-04-14

### Added
- Dashboard KPI tiles (Total Cards, Avg Completion, Approved, Broken) now show a coloured trend indicator comparing the current value to a snapshot from up to ~30 days ago, including the absolute change (e.g. "+5") and the comparison window ("vs last 30 days"). Backed by a new daily `kpi_snapshots` capture. On fresh installs the indicator falls back to the oldest available snapshot so trends appear from day 2 instead of waiting a full 30 days, and displays a muted "Collecting trend data…" placeholder until the first prior snapshot is recorded (vincentmakes/turbo-ea#418)

## [0.42.5] - 2026-04-07

### Changed
- Consolidated the AI intelligence module under the TurboLens name across the entire codebase (routes, components, database tables, permissions, translations, documentation)

## [0.42.4] - 2026-03-26

### Added
- GitHub Codespaces support for one-click demo — new `.devcontainer/` config auto-builds and starts a fully seeded demo instance in the browser with zero local installs

## [0.42.3] - 2026-03-24

### Changed
- Replaced the top-bar search field with a compact search icon button that opens a modal dialog (Cmd/Ctrl+K shortcut supported)

## [0.42.2] - 2026-03-17

### Added
- Docs: Embedded YouTube overview video in the Architecture AI section of the TurboLens guide (all 8 locales)

## [0.42.1] - 2026-03-17

### Fixed
- TurboLens: Previously selected solution option is now visually highlighted with a border and "Selected" badge when navigating back to the Solution Options step
- TurboLens: Pointer cursor now correctly appears on all reachable stepper steps, including forward steps when navigating back

### Changed
- Docs: Remove screenshot placeholders from the TurboLens guide pages (all 8 locales) and the screenshot automation script
- Docs: Document clickable stepper navigation and selected option highlighting in the Architecture AI section

## [0.42.0] - 2026-03-16

### Added
- Inventory: Dynamic columns tab in the side panel — choose which attribute, relation, and metadata columns to display in the grid
- Inventory: Metadata columns (Created, Modified, Created by, Modified by) available as optional grid columns
- Inventory: When multiple card types are selected, common fields across all types are offered as column options
- Inventory: Column search and select-all/clear-all controls for efficient column management
- TurboLens: Navigate between phases in the Architecture AI wizard by clicking any previously-reached stepper step — viewing previous answers preserves all downstream progress; data is only cleared when re-submitting a phase

## [0.41.0] - 2026-03-16

### Added
- TurboLens: Resume saved assessments — non-committed assessments can be reopened into the interactive Architecture AI wizard with full state restored (answers, selections, options, gap analysis)
- TurboLens: Resume button on the Assessments list and the read-only Assessment Viewer for quick access
- TurboLens: Re-save assessments after changing approach — PATCH updates the existing assessment instead of creating a new one

### Fixed
- TurboLens: Phase transition from Technical Fit to Solution no longer shows stale gap analysis data from a previous assessment stored in the browser session

## [0.40.0] - 2026-03-15

### Added
- TurboLens: Commit & Create Initiative from Phase 5 target architecture assessment — creates Initiative card, new component cards with AI-generated descriptions, relations, and a draft ADR in one action
- TurboLens: Assessment persistence with save/commit workflow and read-only assessment history viewer
- New Assessments tab in TurboLens navigation for browsing saved and committed architecture assessments
- TurboLens: Phase 5 guardrails enforce Application → Business Capability and Business Capability → Objective relations automatically
- TurboLens: Orphan cards with no relations are automatically removed from architecture proposals
- TurboLens: Initiative name defaults to the selected solution option title
- TurboLens: AI disclaimer banner on Architecture AI wizard informing users that output requires professional review

### Fixed
- TurboLens: ADR decision field now correctly captures selected products and recommendations instead of index references
- TurboLens: Initiative description summarizes the full assessment context instead of generic AI-generated text
- TurboLens: Cross-layer edges (e.g., Application → Business Capability) now render correctly in C4 diagrams
- TurboLens: New Business Capabilities appear in the Proposed New Cards list for selection and renaming before commit
- TurboLens: Changing approach properly re-saves the assessment with updated session data

## [0.39.1] - 2026-03-15

### Added
- Comprehensive user documentation for the TurboLens AI Intelligence module covering all features: dashboard, vendor analysis, vendor resolution, duplicate detection, modernization assessment, and the 5-step Architecture AI wizard — in all 8 supported locales
- Expanded CLAUDE.md TurboLens section with full API route table, Architecture AI flow description, and frontend component reference
- Automated screenshot entries for all 6 TurboLens pages in all 8 locales

## [0.39.0] - 2026-03-15

### Added
- Architecture AI Phase 3a now asks users to select Business Objectives and uses AI to map capabilities, propose new cards, and visualize the dependency impact
- Objective search autocomplete with debounced backend search for existing Objective cards
- Capability mapping AI function that analyzes existing dependencies, identifies relevant Business Capabilities, and proposes new cards fitting the metamodel
- Dependency diagram view using the C4DiagramView component to visualize existing and proposed architecture
- Proposed components shown with dashed borders and green "NEW" badge in dependency diagrams
- New backend endpoints: `GET /turbolens/architect/objectives` and updated `POST /turbolens/architect/phase3/options` with objective-based capability mapping
- Full i18n support for capability mapping UI across all 8 locales

### Changed
- Architecture AI Phase 3a flow replaced option cards with objective-driven capability mapping and dependency visualization
- Architecture diagram layout switched from dagre to deterministic grid for consistent cross-layer rendering

## [0.38.0] - 2026-03-14

### Added
- TurboLens AI Intelligence module — AI-powered vendor analysis, duplicate detection, modernization assessment, and 3-phase architecture AI, integrated natively into Turbo EA
- Vendor categorisation across 45+ industry categories with AI-driven sub-category and reasoning
- Vendor resolution that groups aliases and product variants into a canonical vendor hierarchy
- Duplicate detection using union-find clustering to identify functionally overlapping cards
- Modernization assessment that evaluates effort, priority, and recommendations per card type
- 3-phase Architecture AI: business clarification, technical deep-dive, and full architecture generation with Mermaid diagrams and landscape cross-referencing
- Multi-page TurboLens UI: Dashboard, Vendors, Resolution, Duplicates, Architect, and History pages
- TurboLens navigation section with sub-items (visible when AI is configured)
- New permissions: `turbolens.view` (granted to admin, bpm_admin, member) and `turbolens.manage` (admin only)
- Background task execution with polling for long-running AI analyses
- Five new database tables: `turbolens_vendor_analysis`, `turbolens_vendor_hierarchy`, `turbolens_duplicate_clusters`, `turbolens_modernization_assessments`, `turbolens_analysis_runs`
- Full i18n support for TurboLens UI across all 8 supported locales
- User documentation for TurboLens module in all 8 supported locales

## [0.37.2] - 2026-03-13

### Fixed
- Edge labels in C4 diagrams now have a semi-opaque background for better readability
- Overlapping edge label clusters are automatically spread apart vertically
- Edge highlighting responds reliably during fast mouse movement between cards

## [0.37.1] - 2026-03-13

### Added
- Hover highlighting of connected cards and edges in C4 diagram view
- Highlight mode toggle button in C4 diagram controls for touch devices (iPad)

## [0.37.0] - 2026-03-13

### Added
- C4 diagram section on card detail page showing dependency neighborhood centered on the current card
- Section appears at bottom of Card tab for all card types with lazy loading on expand
- Full navigation support: shift+click, long press, back/forward arrows, and home button to re-center on current card
- Section hidden in side panel to avoid recursion when opened from dependency report

## [0.36.1] - 2026-03-13

### Changed
- Optimized Docker build context by excluding docs, marketing-site, and scripts directories (~80 MB reduction)
- Backend Dockerfile uses multi-stage build to exclude gcc/musl-dev build tools from final image

## [0.36.0] - 2026-03-12

### Added
- Expanded demo seed data with comments, stakeholders, history events, diagrams, saved reports, surveys, todos, documents, and bookmarks
- Standalone script (`scripts/seed_extras.py`) to populate extra demo data on existing databases
## [0.35.0] - 2026-03-12

### Added
- Navigation bar in C4 diagram view with home, previous, and next buttons for browsing cards
- Home button in tree view for returning to the card picker
- Hover-only C4 navigation icon on cards in picker and tree view to jump directly to C4 diagram

### Changed
- C4 diagram is now the default view in the Dependency Report (was tree view)
- Removed minimap from C4 diagram view for a cleaner display

## [0.34.2] - 2026-03-12

### Added
- UML, C4, Azure, and SAP shape libraries in the DrawIO diagram editor sidebar

## [0.34.1] - 2026-03-12

### Added
- Installation & Setup guide in the user documentation covering seed demo data (BPM, PPM), Docker Compose options (embedded vs external database), environment configuration, and optional AI/MCP profiles — available in all 8 supported languages

## [0.34.0] - 2026-03-12

### Added
- C4 diagram view toggle in the Dependency Report — switch between the existing tree view and a C4-notation diagram powered by React Flow, with nodes grouped by architectural layer, directional labeled edges, pan/zoom, and minimap

## [0.33.0] - 2026-03-12

### Added
- Signature recall workflow for SoAW and ADR — authors and admins can recall pending signature requests, resetting the document to draft
- Signature rejection workflow for SoAW and ADR — signatories can reject with a comment, resetting the document to draft with an incremented revision number
- Notifications sent to all affected parties on recall and rejection

### Changed
- Status dropdown on SoAW editor no longer shows "In Review" or "Signed" — these states are only reachable via the proper workflow buttons
- Direct status changes to "in_review" or from "in_review" to "draft" via PATCH are now blocked on both SoAW and ADR endpoints

## [0.32.6] - 2026-03-12

### Added
- Demo seed data for 3 SoAW documents and 4 additional ADRs in the EA Delivery module
- Standalone script (`scripts/seed_soaw_adrs.py`) to seed SoAW and ADR demo data on existing databases

### Changed
- Added MCP server conventions, ADR and file attachment routes, and missing env vars to CLAUDE.md
- Added MCP server tests and docs build validation to CI pipeline
- Added version bump, i18n, and docs update reminders to PR template checklist
- Set mkdocs.yml site_url to actual docs domain instead of placeholder
- Updated locale count from seven to eight across all documentation (Russian added in v0.30.0)
- Expanded admin index page from stub to comprehensive overview of all admin pages (all 8 locales)
- Added Fiscal Year Start, PPM Module toggle sections to admin settings docs (all 8 locales)
- Added fiscal year budget grouping reference and WBS completion rollup details to PPM guide (all 8 locales)
- Added metamodel translations section documenting the Translation Dialog (all 8 locales)
- Completed Spanish translation of ServiceNow integration documentation
- Added Fiscal Year, OData Feed, and BPM Row Order terms to glossary (all 8 locales)

## [0.32.5] - 2026-03-11

### Changed
- Renamed navigation label from "Delivery" to "EA Delivery" to distinguish from PPM
- Added page subtitle on the EA Delivery page explaining its TOGAF alignment and purpose

### Fixed
- Stakeholder roles in card details now display translated labels instead of raw keys
- Stakeholder role labels are now included in the metamodel translation management dialog
- Stakeholder role panel in metamodel admin now supports inline label translations

## [0.32.4] - 2026-03-11

### Added
- URL persistence for PPM tab selection, task board filters, and portfolio grouping across page refreshes
- Backend integration tests for all PPM API endpoints (status reports, costs, budgets, risks, tasks, WBS, task comments, completion)
- Backend integration tests for PPM portfolio report endpoints (dashboard, gantt, group-options)
- Frontend unit tests for the `usePpmEnabled` hook
- PPM user guide documentation page in all 8 supported languages
- PPM-related terms added to the glossary in all 8 supported languages
- PPM screenshot definitions added to the automated screenshot capture script

## [0.32.3] - 2026-03-11

### Added
- Gantt table shows start date and end date columns alongside the title for at-a-glance visibility
- Create Task button in Gantt toolbar to add tasks directly from the Gantt view
- Work Package selector now visible when editing tasks from the Gantt tab
- Right-click context menu on Gantt rows for quick edit, add task, mark done, and delete
- Context menu also available on the table list side (right-click on rows)
- Delete confirmation dialogs for both WBS items and tasks to prevent accidental deletion
- Delete button in task edit dialog (previously only available from the Task Board)
- Progress bar dragging on WBS items to adjust completion directly in the Gantt chart
- Task bars use distinct blue color to visually differentiate them from WBS summary bars
- Resizable table columns in Gantt (drag column borders to adjust width)

### Changed
- Gantt bar label text is now white for better contrast on colored bars
- Gantt chart uses full page width for more timeline space
- Date columns use compact format (dd MMM 'yy) to prevent cropping
- Today button in Gantt toolbar now scrolls the chart to the current date
- PPM navigation icon changed to view_kanban

## [0.32.2] - 2026-03-11

### Added
- PPM budget/cost rollup: budget and cost line totals automatically sync to Initiative card attributes (costBudget/costActual)
- Cost fields marked as auto-computed (readonly with badge) in Card Detail when PPM lines exist
- New endpoint `GET /ppm/initiatives/{id}/has-costs` for lightweight PPM cost existence check

### Changed
- Portfolio dashboard group headers use darker background for better visual separation
- Gantt bar resizing no longer jumps to week/month boundaries — custom `roundDate` ensures smooth 1-day snapping

### Fixed
- Gantt bar drag/resize caused bars to snap to week or month boundaries instead of individual days

## [0.32.1] - 2026-03-11

### Changed
- Gantt chart bar resizing is now 1-day granular regardless of zoom level (day/week/month)
- PPM color palette aligned with MUI theme (primary, success, warning, error) across all components
- Financials KPI and Budget/Costs cards merged into a single combined card in project overview
- Card Details tab in PPM project detail now shows full card detail with all tabs (comments, todos, stakeholders, resources, history)

### Removed
- Standalone PpmCardDetailsTab component replaced by reusable CardDetailContent

## [0.32.0] - 2026-03-10

### Added
- Project Portfolio Management (PPM) module with enable/disable toggle in admin settings
- Portfolio dashboard with KPI cards, health pie charts, and status distribution
- Gantt chart with quarterly ticks, timeline bars, RAG health indicators, and budget progress
- Per-initiative detail view with overview, monthly status reports, and task management tabs
- Status reports with RAG health tracking (schedule/cost/scope), cost line items (CapEx/OpEx), and risk register
- AG Grid-based task manager with filter sidebar, inline editing, and assignee management
- New permissions: `ppm.view`, `ppm.manage`, `reports.ppm_dashboard`
- Database tables: `ppm_status_reports`, `ppm_tasks`

## [0.31.0] - 2026-03-10

### Added
- Subtype sub-templates: each subtype can now control field visibility, hiding irrelevant fields from card detail and creation forms
- Hidden fields are excluded from data quality scoring so users are only scored on visible fields
- Subtype template editor in the metamodel admin with per-field visibility toggles
- Last login date/time column on the User Management admin page

## [0.30.0] - 2026-03-10

### Added
- Russian language support for the application and documentation (8th supported locale)

## [0.29.0] - 2026-03-09

### Added
- Artefact filter toggle (with/without artefacts) on Initiatives tab
- Search field in Link Diagrams dialog for quick filtering
- Linked initiative names shown as chips on each diagram in the Link Diagrams dialog

### Changed
- Redesigned Initiatives tab in EA Delivery with cleaner two-row card headers, parent-child hierarchy visualization, and 3-column artefact layout (SoAW / Diagrams / ADRs)
- Streamlined Initiatives list view from 9 columns to 7 with hierarchy indentation and artefact-focused layout
- Decomposed 1750-line EADeliveryPage monolith into 6 focused sub-components for better maintainability
- Responsive artefact grid collapses to single column on narrow screens

## [0.28.0] - 2026-03-09

### Added
- Diagrams section in the Resources tab of card details — link and unlink diagrams from any card type, not just initiatives
- Card-level permission `card.manage_diagram_links` for controlling diagram link management per stakeholder role

### Changed
- Generalized diagram-card linking from initiative-only to all card types (renamed `diagram_initiatives` table to `diagram_cards`)
- API fields renamed from `initiative_ids` to `card_ids` in diagram endpoints

## [0.27.0] - 2026-03-09

### Added
- Architecture Decisions tab now uses AG Grid with a persistent filter sidebar for card types, status, and date ranges
- Link type dropdown (Documentation, Security, Compliance, Architecture, Operations, Support, Other) when adding document links in the Resources tab
- Document category dropdown (Architecture, Security, Compliance, Operations, Meeting Notes, Design, Other) when uploading files in the Resources tab
- Colored pills in ADR listings matching linked card type colors throughout Resources tab and EA Delivery page
- Full-text search and right-click context menu on the ADR grid

### Changed
- Architecture Decisions tab in EA Delivery replaced card-based list with AG Grid table view
- Document link icons now reflect the link type category

## [0.26.2] - 2026-03-08

### Fixed
- ADRs not shown in artifacts column of EA Delivery initiatives table view

## [0.26.1] - 2026-03-08

### Changed
- ADR initiative linking now uses standard card links instead of a dedicated field — initiatives are linked like any other card
- ADR list view now shows all linked cards as chips instead of a single initiative name
- Initiative filter on Decisions tab works via linked cards, supporting ADRs linked to multiple initiatives
- Create ADR and Signature Request dialogs no longer resize when search results appear or disappear

### Removed
- Dedicated initiative dropdown from ADR editor and create dialog (use card linking instead)
- `initiative_id` column from architecture decisions (migrated to card link junction table)

## [0.26.0] - 2026-03-08

### Added
- Architecture Decision Records (ADR) with TOGAF-style approval workflow (draft, in review, signed)
- ADR editor with rich text sections: Context, Decision, Alternatives Considered, Consequences
- ADR reference numbering (ADR-001, ADR-002, ...) with duplication and revision chain support
- Architecture Decisions tab in EA Delivery panel with search, status, and initiative filters
- ADRs linkable to Initiatives in EA Delivery and visible under initiative artefacts
- Resources tab on card detail with three sections: Architecture Decisions, File Attachments, Document Links
- Create ADR with inline card linking from Resources tab, EA Delivery, or initiative context
- Initiative-level create button offers choice between SoAW and ADR
- File attachment uploads (up to 10 MB) stored in database with download support
- Document link management on card detail
- ADR signing workflow reusing SoAW pattern (request signatures, sign, revise)
- Search-based signature request dialog for both SoAW and ADR (replaces flat user list)
- Read-only ADR preview page
- New permissions: adr.view, adr.manage, adr.sign, adr.delete, card.manage_adr_links

## [0.25.2] - 2026-03-04

### Changed
- AI portfolio insights now use an advisory tone — findings are presented as expert EA guidance without severity pills or timeline suggestions
- AI portfolio insights now consider the active grouping and filters displayed in the report
- Insight structure simplified to title, observation, and recommendation

## [0.25.1] - 2026-03-04

### Changed
- EA Principles rationale and implications now render each new line as a bullet point for better readability
- AI portfolio insights now return structured results with title, observation, risk, action, and severity for clearer actionable guidance

### Added
- EA Principles read-only tab in the EA Delivery page showing all active principles to all users

## [0.25.0] - 2026-03-04

### Added
- AI-driven portfolio insights: generate on-demand strategic analysis of the application portfolio using the configured AI provider
- AI provider settings separated from AI description settings — provider configuration is now shared across all AI features
- New `ai.portfolio_insights` permission controlling access to portfolio AI insights
- EA Principles tab in Metamodel Configuration for defining architecture principles (title, statement, rationale, implications)
- Active EA principles are automatically included in AI portfolio insights analysis for principle-compliance evaluation

### Changed
- AI admin settings page reorganised into three sections: Provider Configuration, Description Suggestions, and Portfolio Insights
- AI portfolio insights prompt refined with structured 5-lens EA framework and principle-compliance analysis

## [0.24.0] - 2026-03-03

### Added
- AI suggestions now recommend Commercial Application and Hosting Type fields for Application cards when evidence is found in web search results
- Commercial Application boolean field added to Application card type

## [0.23.3] - 2026-03-03

### Added
- User Manual link in the profile menu that opens the documentation site in a new tab

## [0.23.2] - 2026-02-28

### Added
- MCP Integration admin documentation page with full setup guide, tool reference, security details, and troubleshooting (all 7 locales)
- MCP glossary term added to all 7 locale glossaries
- Navigation entry for MCP Integration in mkdocs.yml with translated labels for all 6 non-English locales

### Fixed
- Frontend nginx crash on startup when MCP server is not running — deferred DNS resolution to request time so missing upstream returns 502 instead of crashing

## [0.23.1] - 2026-02-28

### Fixed
- Backend startup hang caused by nested asyncio event loops during Alembic migrations — now passes the existing engine connection directly to Alembic
- Increased Docker health check start_period from 30s to 60s to accommodate slower first-run migrations

## [0.23.0] - 2026-02-28

### Added
- MCP server for AI tool integration — allows Claude, Copilot, Cursor, and other AI tools to query Turbo EA data with per-user RBAC
- SSO-delegated OAuth 2.1 authentication for MCP — users authenticate via their existing corporate SSO provider (Entra ID, Google, Okta, or generic OIDC)
- Automatic token refresh for MCP sessions — users stay connected without re-authentication
- Admin MCP integration settings with enable/disable toggle and setup instructions
- `admin.mcp` permission key for managing MCP settings

## [0.22.6] - 2026-02-28

### Fixed
- Restored missing diacritical marks (accents) in all French and Italian documentation files
- Fixed English language selector link from `/en/` to `/` (root) since English is the default locale

### Added
- Localized navigation menu labels in mkdocs.yml for all 6 non-English languages (Spanish, German, French, Italian, Portuguese, Chinese)

## [0.22.5] - 2026-02-28

### Added
- User manual translations for 5 new languages: French, German, Italian, Portuguese, and Chinese (125 translated documentation files)
- Enabled French, German, Italian, Portuguese, and Chinese in mkdocs i18n plugin, search, and language selector
- Placeholder screenshot directories for all 5 new locales (using English images as baseline)

## [0.22.4] - 2026-02-28

### Added
- Comprehensive user manual rewrite: expanded 4 stub pages (Diagrams, EA Delivery, Tasks, Metamodel) from placeholders to full documentation
- 8 new admin guide pages: General Settings, Calculations, Tags, End-of-Life, Surveys, Web Portals, ServiceNow Integration, Saved Reports
- 2 new user guide pages: Notifications, Saved Reports
- Integrated the ServiceNow admin guide (previously a standalone root-level file) into the documentation site
- TOGAF reference and description added to the SoAW (Statement of Architecture Work) section
- 17 new terms added to the glossary (Approval Status, BPMN, Calculation, Data Quality, Diagram, DrawIO, EOL, Notification, Relation, Saved Report, Section, Survey, Tag, TOGAF, Web Portal, and more)
- Spanish translations for all new and updated documentation pages

### Changed
- Expanded Inventory guide with saved views/bookmarks, advanced filtering (subtypes, relations, attributes), Excel import/export details, AG Grid features, and the System card type
- Expanded Card Details guide with lifecycle phases, custom attribute sections, hierarchy, relations, tags, documents, EOL section, approval workflow, archiving behavior, and process flow tab
- Expanded Reports guide with detailed descriptions of all 9 report types including configurable axes, heatmap coloring, treemap visualization, and cross-reference grids
- Expanded BPM guide with BPMN editor, starter templates, element extraction, element linking, approval workflow, process assessments, and BPM reports
- Expanded Dashboard guide with recent activity feed and quick navigation
- Updated login page with correct language names (added accents, added Italiano)
- Updated introduction page with new key benefits (diagrams, BPM, ServiceNow integration)
- Updated mkdocs.yml navigation to include all new pages
- Updated glossary from 15 to 32 terms, removed hardcoded version from footer
- Fixed docker compose command in AI admin guide (removed incorrect -f flag)

## [0.22.3] - 2026-02-28

### Security
- Updated rollup from 4.57.1 to 4.59.0 to fix arbitrary file write via path traversal (CVE-2026-27606)
- Updated minimatch to 3.1.5 and 9.0.9 to fix ReDoS via matchOne() combinatorial backtracking (CVE-2026-27903)

## [0.22.2] - 2026-02-28

### Added
- AI Description Suggestions documentation page in the user manual (English and Spanish) covering setup, usage, providers, permissions, and troubleshooting
- AI-related terms (AI Suggestion, LLM, Ollama, Confidence Score) added to the glossary

### Changed
- User manual introduction rewritten for all users (architects, analysts, admins) instead of only executives and decision makers
- Expanded AI-powered descriptions benefit to cover commercial LLM providers and confidence scoring

## [0.22.1] - 2026-02-27

### Fixed
- Auth cookie now detects HTTPS via X-Forwarded-Proto header instead of hardcoding Secure flag based on ENVIRONMENT, fixing login failures on HTTP deployments (e.g. local networks without TLS)

### Added
- Manual OIDC endpoint configuration (authorization, token, JWKS URI) as fallback when the backend cannot reach the provider's discovery document (e.g. Docker networking or self-signed certificates)
- Admin ability to change a user's authentication method (Local / SSO) in the edit dialog, enabling linking of existing local accounts to SSO
- Invitation email now uses the actual configured SSO provider name instead of hardcoded provider references

## [0.22.0] - 2026-02-27

### Added
- Support for multiple SSO identity providers: Google Workspace, Okta, and Generic OIDC, in addition to the existing Microsoft Entra ID
- Dedicated Authentication tab in admin settings for SSO and registration configuration
- Provider-specific login button with appropriate branding on the sign-in page
- Google hosted domain restriction and Okta domain configuration options
- Generic OIDC provider with automatic discovery document support
- Support for commercial LLM providers (OpenAI, Google Gemini, Azure OpenAI, OpenRouter, Anthropic Claude) for AI description suggestions
- Encrypted API key storage for commercial LLM providers
- Provider type selector in AI admin settings with conditional form fields

### Changed
- SSO and self-registration settings moved from the General tab to a new Authentication tab
- SSO login button now shows the configured provider name instead of always displaying Microsoft
- Simplified AI search provider — DuckDuckGo is always used automatically for web context
- AI admin UI now shows provider-specific fields (URL, API key, model placeholders) based on selected provider type

## [0.21.1] - 2026-02-27

### Changed
- AI admin page now uses Ollama-specific terminology instead of generic LLM references, with gemma3:4b recommended as the default model for description generation

## [0.21.0] - 2026-02-26

### Changed
- AI suggestions now generate only a type-aware description instead of populating multiple metadata fields — cleaner, more reliable results
- AI web search queries are type-aware: searches for Applications use "software application", Organizations use "company", Providers use "technology vendor", etc.
- Simplified AI suggestion panel UI to show a single editable description with confidence score and clickable source links

### Removed
- Removed per-field `ai_suggest` flag from the metamodel — no longer needed since only description is suggested

## [0.20.0] - 2026-02-26

### Changed
- AI settings moved to a dedicated tab in the admin settings page, organized under an "AI Cards" section to prepare for additional AI use cases

## [0.19.1] - 2026-02-26

### Added
- Bundled Ollama container as an opt-in Docker Compose profile (`--profile ai`) with a persistent volume for model storage — no model re-download on rebuilds
- AI status endpoint now returns the currently loaded Ollama model, displayed as a chip in the suggestion panel

### Changed
- AI suggestions now skip internal assessment fields (business criticality, technical suitability, costs, maturity, risk level, etc.) that cannot be determined from external sources — only externally verifiable metadata is suggested

## [0.19.0] - 2026-02-26

### Added
- Auto-configuration of AI settings on startup when `AI_AUTO_CONFIGURE=true` is set, so pointing to an external Ollama instance requires only env vars — no manual admin setup
- Background model pull on startup when the configured model is not yet available in Ollama

## [0.18.0] - 2026-02-26

### Added
- AI-powered metadata suggestions for cards: search the web and use a local LLM (Ollama) to propose description, vendor, status, and other field values when creating or editing cards
- Three web search provider options: DuckDuckGo (default, zero-config), Google Custom Search API, and SearXNG (self-hosted)
- Admin settings panel for AI configuration: enable/disable, LLM provider URL, model selection, search provider, and per-card-type enablement
- AI suggest button on card detail page header for populating metadata on existing cards
- New `ai.suggest` permission key for controlling access to AI suggestions

## [0.17.4] - 2026-02-25

### Changed
- Redesigned card detail header badges for a cleaner, more harmonious look: smaller data quality ring, outlined chips with colored dots, and merged approval status badge with action menu into a single interactive chip

## [0.17.3] - 2026-02-25

### Security
- Moved JWT storage from sessionStorage to httpOnly cookies, preventing JavaScript access to authentication tokens (CWE-922)
- Added `POST /auth/logout` endpoint to clear the auth cookie server-side

### Fixed
- Login session no longer lost on page refresh

## [0.17.2] - 2026-02-24

### Security
- Suppressed implicit exception chaining on all ServiceNow endpoint error responses to prevent potential stack trace exposure (CWE-209)

## [0.17.1] - 2026-02-24

### Fixed
- Hidden successor/lineage relation types from admin Card Type drawer, Relation Types tab, and metamodel graph since they are already managed via the Lineage toggle
- Limited the Add Relation dialog on card detail pages to only show relation types not already visible as dedicated sections

## [0.17.0] - 2026-02-24

### Added
- Visible and Mandatory toggles per relation type in the Card Type admin drawer, configurable independently for source and target sides
- Visible/mandatory relation types are always displayed on card detail pages, even when empty
- Inline add button per relation type group on card detail pages for faster relation creation without a generic dialog
- Required badge on mandatory relation types in card detail view

### Changed
- Redesigned Relations section on card detail pages with grouped card-style layout and per-relation-type inline search

## [0.16.2] - 2026-02-24

### Security
- Fixed exception information exposure in ServiceNow integration endpoints — all external service calls now catch exceptions and return sanitized error messages instead of leaking internal details
- Fixed unhandled httpx exception in SSO token exchange that could expose the identity provider URL and tenant ID on network failures

## [0.16.1] - 2026-02-24

### Security
- Fixed remaining information exposure through exceptions in calculation engine, ServiceNow sync, and EOL proxy endpoints — error responses no longer leak internal exception details

## [0.16.0] - 2026-02-24
### Added
- Successor / Predecessor relationships: new `has_successors` toggle on card types enables a dedicated Lineage section on card detail pages
- Built-in successor relation types for Application, IT Component, Initiative, Platform, Business Process, Interface, and Data Object card types
- Admin UI toggle and card layout support for the Lineage section
-
## [0.15.3] - 2026-02-24

### Security
- Fixed incomplete HTML sanitization in PortalViewer and SoAW export — replaced regex-based tag stripping with DOMParser for safe text extraction
- Fixed DOM-based XSS in SoAW PDF export — user-controlled values are now HTML-escaped before interpolation into document.write
- Moved JWT token from sessionStorage to in-memory storage to prevent exfiltration via XSS accessing browser storage APIs
- Fixed ReDoS vulnerability in calculation engine — replaced polynomial regex with string-based assignment parsing
- Fixed path traversal in BPM template endpoint — template keys are now validated and resolved paths are confined to the template directory
- Fixed information exposure in ServiceNow connection test, calculation test, and formula validation endpoints — error responses no longer leak internal exception details

## [0.15.1] - 2026-02-24

### Fixed
- Hardcoded English strings in report filter/legend areas (Portfolio, Capability Map, Lifecycle) now use i18n translation keys
- Report filter dropdowns (group-by, color-by, field filters, option labels, color legends) now resolve metamodel field and option translations for the current locale, falling back to the entity key when no translation exists
- Cost report field and group-by dropdowns now resolve metamodel translations; replaced hardcoded "Unspecified" with localized fallback

## [0.15.0] - 2026-02-24

### Added
- Admin-configurable enabled languages setting under General Settings — controls which locales are available in the language picker and translation dialog
- Alembic migration to backfill English translations from label fields into the translations JSONB
- Seed helper to auto-inject English translations so `en` is treated as a first-class locale

### Changed
- Translation architecture: English is now stored in translations JSONB alongside all other locales, rather than implicitly in the label column
- Metamodel label resolution falls back to the entity key when no translation exists for the current locale, instead of always showing the English label
- TranslationDialog now shows all enabled locales (including English) and uses the entity key as reference instead of the English label
- Metamodel form fields (type label, field label, etc.) now save against the admin's current UI locale
- Removed all inline translation accordions from FieldEditorDialog, CardLayoutEditor, StakeholderRolePanel, and MetamodelAdmin — translations are managed exclusively via the centralized TranslationDialog
- Language picker in the nav bar is filtered to only show admin-enabled locales

### Fixed
- SoAW editor displaying "Part I: Part I: Statement of Architecture Work" — removed duplicate Part prefix from section headers

## [0.14.2] - 2026-02-23

### Added
- Translation checklist in CLAUDE.md to ensure all new content includes i18n translations
- Comprehensive i18n test suites for both frontend (locale file completeness, interpolation, plurals, resolveLabel) and backend (seed data translation coverage for all types, subtypes, sections, fields, options, relations)

### Changed
- Moved "Manage Translations" button to the TypeDetailDrawer header bar for quicker access

### Fixed
- Seed metamodel now merges translations into existing built-in types on upgrade (subtypes, sections, fields, and options were missing translations in pre-existing instances)
- Icon field alignment in TypeDetailDrawer first row

## [0.14.1] - 2026-02-23

### Added
- Dedicated TranslationDialog for managing all metamodel translations (type labels, subtypes, sections, fields, options) in a single focused dialog with locale tabs and completion badges
- Seed translations for all subtypes, section names, field labels, and select option labels across all 6 non-English locales (DE, FR, ES, IT, PT, ZH)

### Changed
- Replaced scattered inline translation accordions in TypeDetailDrawer with a centralized "Manage Translations" button and dialog
- Simplified subtype management UI in TypeDetailDrawer by removing nested translation accordions

### Fixed
- Section names not translated in public web portals (PortalViewer)
- Field and option labels not translated in survey response forms (SurveyRespond)
- Field labels not translated in survey results admin view (SurveyResults)
- Hardcoded English subtype labels in BPM ProcessNavigator replaced with metamodel-driven translation resolution

## [0.14.0] - 2026-02-23

### Added
- Complete translations for all 6 non-English locales (DE, FR, ES, IT, PT, ZH) across all 12 namespaces — 2,014 keys per language, no empty placeholders remaining
- i18n English fallback for missing or empty translations (`returnEmptyString: false`) so untranslated strings show English instead of blank text
- CLAUDE.md documentation for i18n conventions and step-by-step guide for adding new languages

### Fixed
- Invalid JSON in Chinese locale files caused by unescaped double quotes (replaced with CJK corner brackets `「」`)

## [0.13.0] - 2026-02-23

### Added
- Metamodel translation support: card types, relation types, and stakeholder roles now store per-locale translations in a JSONB `translations` column
- Admin UI translation inputs in TypeDetailDrawer, FieldEditorDialog, StakeholderRolePanel, and CardLayoutEditor for managing label translations across all supported locales
- `resolveLabel()` / `useResolveLabel()` / `useResolveMetaLabel()` frontend helpers that resolve translated metamodel labels based on the user's current locale
- All metamodel-driven components (inventory, card detail, reports, diagrams, dashboard, admin) now display type/relation/field/option labels in the user's chosen language
- Seed data includes translations for all 14 built-in card types and 30+ relation types across 6 non-English locales (DE, FR, ES, IT, PT, ZH)

## [0.12.0] - 2026-02-23

### Added
- Full internationalization (i18n) support: all UI strings across the entire frontend are now translatable via react-i18next
- 2,014 translation keys across 12 namespaces covering every page, component, dialog, and error message
- 7 supported locales: English (complete), German, French, Spanish, Italian, Portuguese, Chinese (skeleton files ready for translation)
- Language selector in user menu with server-side locale persistence
- User locale preference stored in the database and synced on login
- All locale skeleton files synchronized with the complete English key set

### Changed
- ErrorBoundary, CardDetailContent, CardDetailSidePanel, EditableTable, FilterSelect, and IconPicker now use translation keys instead of hardcoded strings

## [0.11.0] - 2026-02-23

### Added
- i18n Phase 3: all ~80 feature files now use translation keys via react-i18next
- ~1,900 English translation keys across 12 namespaces (inventory, cards, reports, admin, bpm, diagrams, delivery, common, auth, nav, notifications, validation)
- All inventory pages (grid, filters, import, export, mass edit/archive/delete) fully translatable
- All card detail sections and tabs (description, lifecycle, attributes, hierarchy, relations, stakeholders, comments, todos, history) fully translatable
- All 15 report pages (portfolio, capability map, lifecycle, dependencies, cost, matrix, data quality, EOL, process map, saved reports) fully translatable
- All 18 admin pages (metamodel, roles, users, settings, calculations, tags, card layout, EOL admin, surveys, web portals, ServiceNow) fully translatable
- All 10 BPM pages (dashboard, process flow, assessments, templates, modeler, viewer, element linker, navigator, reports) fully translatable
- All 7 diagram pages (gallery, editor, sync panel, card sidebar/picker, create/relation dialogs) fully translatable
- All other features (EA delivery, SoAW editor/preview/export, todos, surveys, web portals) fully translatable
- German locale skeleton files updated with all 1,983 translation keys (empty values, ready for translation)

## [0.10.0] - 2026-02-23

### Added
- i18n Phase 2: all core UI components now use translation keys (auth pages, dashboard, shared components)
- German (DE) added as the 7th supported locale
- English translation files populated with ~200 keys across 5 namespaces (common, auth, cards, notifications, validation)
- All hardcoded strings in LoginPage, SetPasswordPage, SsoCallback, Dashboard, CreateCardDialog, NotificationBell, NotificationPreferencesDialog, LifecycleBadge, ApprovalStatusBadge, EolLinkSection, VendorField, ColorPicker, KeyInput, and TimelineSlider now use `t()` calls

## [0.9.0] - 2026-02-23

### Added
- Internationalization (i18n) infrastructure: react-i18next with 12 translation namespaces and 7 supported locales (EN, DE, FR, ES, IT, PT, ZH)
- Language switcher in the user menu to change the UI language
- User locale preference stored on the backend and synced on login
- Navigation bar labels, search placeholder, and action buttons now use translation keys

## [0.8.1] - 2026-02-23

### Fixed
- Matrix report dark mode: heatmap cells, dots, highlights, depth controls, and count text now use theme-aware colors instead of hardcoded light-mode values
- Time travel date from a saved report no longer leaks into the regular report view

## [0.8.0] - 2026-02-23

### Added
- All reports and BPM pages now open card details in a right-side panel instead of navigating away, so users can browse cards without losing their current view

### Changed
- Extracted shared card detail rendering into a reusable `CardDetailContent` component used by both the full card page and the new side panel

## [0.7.6] - 2026-02-23

### Fixed
- Portfolio report leaf cards no longer show an incorrect percentage when apps belong to multiple groups

### Changed
- Portfolio report leaf cards now show a 100% stacked bar chart illustrating the color-by distribution instead of a single-color percentage bar
- Version is now only maintained in `/VERSION` — `pyproject.toml` and `package.json` use a static placeholder to avoid triggering unnecessary CI jobs

## [0.7.5] - 2026-02-22

### Changed
- CI workflow now skips backend jobs on frontend-only changes and vice versa, using path-based change detection

## [0.7.4] - 2026-02-22

### Changed
- Settings page tabs now use the standard app tab style (matching Metamodel and other admin pages)
- Settings and Metamodel page tabs are now horizontally scrollable on mobile viewports

## [0.7.3] - 2026-02-22

### Added
- Report filter dropdowns now include an "(empty)" option to filter cards with missing field values or no relations
- Extracted shared FilterSelect component used across Portfolio, Capability Map, and Process Map reports

### Changed
- Filter dropdowns now show all selected values as chips that wrap within the field, expanding downward as needed
- Filter label font reduced for better fit; long labels truncate with ellipsis before the dropdown chevron

## [0.7.2] - 2026-02-22

### Fixed
- CSP inline script violation in BPM process flow print view by replacing inline onclick handlers with addEventListener

## [0.7.1] - 2026-02-22

### Fixed
- Donut chart labels on Dashboard no longer clipped and now show per-segment colors (reverted to Recharts native label positioning)
- BPM Dashboard bar/pie chart hover highlight now adapts to dark mode (aligned with main Dashboard pattern)

## [0.7.0] - 2026-02-22

### Changed
- Settings page now uses a tabbed layout with General, EOL Search, Web Portals, and ServiceNow tabs
- General tab groups existing settings into Appearance, Modules, Authentication, and Email sections
- EOL Search, Web Portals, and ServiceNow admin pages consolidated under Settings
- Old admin routes (/admin/eol, /admin/web-portals, /admin/servicenow) redirect to the new Settings tabs

## [0.6.0] - 2026-02-22

### Added
- Dark theme with toggle in account menu, persisted via localStorage
- Dependabot configuration for pip, npm, and GitHub Actions ecosystems
- Security scanning in CI (pip-audit for Python, npm audit for Node)
- Backend test coverage threshold (40% ratchet — prevents regression)
- Structured JSON logging in production (human-readable in development)
- Python lockfile workflow via pip-compile
- Branch protection recommendations documentation

### Fixed
- Dark theme: replaced all hardcoded light backgrounds, borders, and text colors with theme-aware tokens across 20+ components

### Changed
- CI pipeline now enforces `--cov-fail-under=40` on backend tests

## [0.5.0] - 2025-12-15

### Added
- ServiceNow CMDB bi-directional sync integration
- Web portals with public slug-based URLs
- Survey system for data-maintenance workflows
- Saved report configurations with thumbnails
- End-of-Life (EOL) tracking via endoflife.date proxy
- Notification system with in-app bell and email delivery
- BPM process flow version approval workflow
- Process assessment scoring (efficiency, effectiveness, compliance)
- BPM reports: maturity dashboard, risk overview, automation analysis
- DrawIO diagram sync panel (card-to-diagram linking)
- Statement of Architecture Work (SoAW) editor with DOCX export
- Calculated fields engine with sandboxed formula evaluation
- Multi-level RBAC: app-level roles + per-card stakeholder roles
- AG Grid inventory with Excel import/export
- SSO OAuth support (OIDC)
- Rate limiting on auth endpoints (slowapi)
- Fernet encryption for database-stored secrets
- Docker hardening: non-root users, cap_drop ALL, memory limits

### Security
- JWT tokens now validate issuer and audience claims
- Default SECRET_KEY blocked in non-development environments
- Nginx security headers (CSP, HSTS, X-Frame-Options, etc.)
