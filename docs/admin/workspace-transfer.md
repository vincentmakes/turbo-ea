# Workspace Transfer

Workspace Transfer (**Admin → Settings → Migration → Workspace Transfer**) moves an entire Turbo EA workspace from one instance to another as a single, self-contained bundle. The driving use case: you build out a workspace on a **local** instance and need to promote everything to **Production**.

![Workspace Transfer](../assets/img/en/58_workspace_transfer.png)

## What's included

The export captures the full workspace as a `.zip` bundle containing one Excel workbook (all structured data, one sheet per domain) and, where relevant, an `assets/` folder for unstructured files:

- **Metamodel** — card types and relation types, including all custom fields, subtypes, sections, and translations.
- **Configuration** — roles, per-type stakeholder roles, tag groups and tags, calculated fields, EA principles, and compliance regulations.
- **Settings** — currency, date format, feature flags, login branding, enabled locales, retention periods, which card types offer AI suggestions, and the other workspace preferences. Not the settings that connect an instance to the outside: see [What's never included](#whats-never-included).
- **Users** — email, display name, role, and active flag (used to re-link ownership and assignments on the target). No passwords or SSO identities.
- **Inventory** — every card (with its hierarchy, lifecycle, and attributes), card tags, and relations.
- **Card context** — stakeholders, document links, comments, todos, and file attachments.
- **Module data** — BPM (process diagrams, elements, flow versions, assessments), PPM (status reports, costs, budgets, risks, tasks, WBS, dependencies), the GRC risk register (risks, mitigation tasks and occurrences, card links), GRC compliance findings (with the analysis runs they reference), architecture decisions (with their links to free-draw diagrams) and Statements of Architecture Work (with the pictures in their text), free-draw diagrams, saved reports, bookmarks (saved inventory views, including their shares), web portals, and surveys.
- **Assets** — binary file attachments, pictures in decision and SoAW text, diagram and BPMN XML, and the logo/favicon travel as separate files inside the bundle's `assets/` folder.

## What's never included

**How an instance signs people in, reaches its AI provider and sends mail belongs to that instance.** None of it is written into a bundle, and an import never changes it on the target:

- **Single sign-on** — the whole configuration: provider, client ID, tenant or domain, the OIDC endpoints, whether SSO is on, and the directory role mapping.
- **AI provider** — whether AI is on, the provider, its URL, the model and the API version. (Which card types offer suggestions, and the portfolio insights switch, are workspace preferences and do travel.)
- **E-mail** — the whole configuration: delivery method, SMTP host, port, user and sender, the OAuth tenant and client, and the **public base URL** used in the links Turbo EA sends.
- **Access switches** — self-registration and the MCP integration switch.
- **Every password and key** — the SMTP password, the SSO client secret, the AI provider API key, mail OAuth secrets and extension secrets.
- **ServiceNow** — connections, credentials and mappings.

So a production instance keeps signing in against its own identity provider and sending mail through its own server after you import a bundle from a test instance, and a bundle says nothing about where the source signs in. A new target is configured by hand under **Admin → Settings**; passwords and keys could not be carried in any case, because encrypted values are tied to the source instance's `SECRET_KEY`.

!!! note "Bundles from 2.239.0 or earlier"
    A bundle exported before 2.239.1 still contains the source's SSO, AI and e-mail settings (without passwords and keys). Importing it on 2.239.1 or later ignores them. To keep them out of the file itself, export again from an upgraded source.

A few other things stay behind by design:

- **Notice state** — what the instance last checked and announced for updates and new extensions.
- **TurboLens analysis results** (vendor analysis, duplicate clusters, modernization assessments, saved architecture assessments) and the dashboard's KPI history are instance-local — re-run the analyses on the target. Compliance findings are the exception and do transfer.
- **Diagram version history.** Each diagram travels as it is now; its earlier versions stay on the source, since they would make the bundle up to twenty times larger per diagram. On the target the history starts with the diagram's next save.
- **Installed extensions and the extension license.** What an extension added to your workspace does travel — its fields and sections on card types, the values on cards and its calculations — but the installed extension itself does not. Install it again on the target from **Admin → Extensions**, and for a paid extension paste the license again; the instance ID travels with the bundle, so the license stays valid. The import preview and its result list every extension the workspace uses that is not installed on the target, with a link to **Admin → Extensions**.
- **Browser-local state** never transfers: the inventory grid's ad-hoc column ordering lives in your browser's local storage, not in the database. Column layout that you saved **inside a Saved View** does transfer with the view.

## Exporting

1. Open **Admin → Settings → Migration → Workspace Transfer**.
2. (Optional) tick **Include archived cards** to add archived inventory to the bundle.
3. Click **Export bundle**. Your browser downloads `workspace_export_<timestamp>.zip`.

## Importing

1. On the **target** instance, open **Admin → Settings → Migration → Workspace Transfer**.
2. Under **Import workspace**, click **Choose bundle…** and select the `.zip` you exported.
3. Turbo EA parses the bundle and shows a **dry-run preview** — a per-section table of how many entities would be created, updated, skipped, or are in conflict. Nothing is written yet.
4. Review the preview, then click **Apply import**.

Import is **idempotent**: metamodel and configuration are matched by key, cards by external id or by type + hierarchy path, and users by email. Re-importing the same bundle is safe — already-present entities are skipped rather than duplicated. Existing built-in metamodel types keep their identity; only their editable schema is merged. This also holds for archived cards included in the bundle: they are recognised rather than created again.

### Reading the preview

- **Skipped means "already present — no action needed."** On a fresh install you will typically see skips for content that ships with Turbo EA (stakeholder roles, resource types, default settings) because the bundle's copy is identical to what the target already has. Expand a section row (the arrow on the left) to see the per-reason breakdown and any conflict or failure messages.
- **Left out for lack of a permission.** Roles, permissions, new users, stakeholder assignments and web portals need [further permissions](#permissions). What you may not import is counted as a conflict, with a message saying which permission is missing; the rest of the bundle is imported.
- **Pictures are checked.** A logo, favicon or card logo that is not really a PNG, JPEG, GIF or WebP image is left out and reported.
- **Version advisory.** The preview shows which Turbo EA version the bundle was exported from and warns when it differs from the importing instance. The warning is advisory — the import still runs — but exporting and importing on the same version is the safest path.
- **References follow the cards.** Cards, relations and tags get new internal ids on the target. Everything that refers to them — the cards and relations drawn on a diagram, a process flow's linked cards and called processes, a saved report's scope and filters, a survey's targets and answers, the tag filter of a portal or saved view, a to-do's link — is translated to the target's ids. Expand a section to see its **References** breakdown. An entry counted as *not in the bundle* points at a card that was archived or deleted on the source, and is left as it was; tick **Include archived cards** when exporting to bring archived cards and everything linked to them along.
- **Bundles from an earlier version.** A bundle exported before Turbo EA 2.158.13 does not carry internal ids. Its diagrams are relinked by card type and name, using the cards each diagram is linked to to tell apart two cards with the same name; a shape that still matches several cards is left unchanged and named in the messages. The other references in such a bundle cannot be translated, so re-export from the source on 2.158.13 or later if you can.
- **Repairing an earlier import.** If you imported a bundle with an earlier version and its diagrams now show their cards as deleted, import the same bundle again. Rows still exactly as the first import left them are repaired and counted as *Rows from an earlier import repaired*; anything edited since is left alone.

## After importing

- On a **new** target, set up single sign-on, the AI provider and e-mail under their settings tabs, and decide whether self-registration and MCP are on. A target that already had them keeps them; there is nothing to re-enter.
- Users the target does not have yet are created **deactivated**, because passwords are never transferred. The preview and the import result say how many; activate them under **Admin → Users** as needed.
- **User-owned data follows the user, matched by email.** Todos, saved views, favorites, and other personal data belong to the account whose email matches the one in the bundle. If you log into the target with a different email than you used on the source, your personal items will appear to be missing — they are attached to the (possibly deactivated) matching account. Log in with the same email, or activate the matched account under **Admin → Users**.
- Private saved views are visible only to their owner; shared and public views follow their visibility settings.

## Starting over

There is no built-in "undo import." To reset a target instance and re-import from scratch, restart it once with `RESET_DB=true` (drops and re-creates all tables, then re-seeds), then set it back to `RESET_DB=false` **before** the next restart so you don't wipe the freshly imported data.

## Permissions

Workspace Transfer is gated by two dedicated permissions, both granted to administrators:

- `admin.export_workspace` — export the bundle.
- `admin.import_workspace` — preview and apply an import.

An import does nothing its importer could not do in the app: what decides who may do what, or who may read the workspace, needs the permission of the page where that is set. Only the rights held before the import count, not those the bundle brings. Administrators hold all of them; for a custom role that can import:

| Part of the bundle | Also needs | Without it |
|--------------------|------------|------------|
| Roles | `admin.roles` | No role is created or changed |
| Per-role permissions on card types, permissions of stakeholder roles | `admin.metamodel` | They stay as they are on the target. A new card type has no overrides, a new stakeholder role grants nothing, and an archived stakeholder role stays archived |
| Users the target does not have | `admin.users` | They are not created. Existing users are still matched |
| Stakeholders on cards | `stakeholders.manage`, or a stakeholder role on that card that may manage its stakeholders | The assignment is skipped |
| Assignments to an archived or unknown stakeholder role | `admin.metamodel` | The assignment is skipped |
| New web portals | `web_portals.manage` | They arrive as closed drafts, see below |
| The stakeholder filters of a new web portal | `stakeholders.view` on the portal's card type | The portal arrives without its stakeholder preset and without the stakeholder filter for visitors, and unpublished if the preset limited the cards it shows |

A **closed draft** is not published, asks visitors to sign in, and has the budget, the people, the links of process elements and the stakeholder filter for visitors switched off. Before you publish one, open it under [Web Portals](web-portals.md) and review what it shows: its fields, stakeholders and relations.

Whoever runs it, an import never:

- gives or removes full administrative access;
- changes the role of a user who already exists;
- changes or removes a stakeholder assignment that is already there;
- changes whether an existing portal is published, who may open it or what it shows.
