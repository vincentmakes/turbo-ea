# Metamodel

The **Metamodel** defines your platform's entire data structure — what types of cards exist, what fields they have, how they relate to each other, and how card detail pages are laid out. Everything is **data-driven**: you configure the metamodel through the admin UI, not by changing code.

![Metamodel Configuration](../assets/img/en/20_admin_metamodel.png)

Navigate to **Admin > Metamodel** to access the metamodel editor. It has eight tabs: **Card Types**, **Relation Types**, **Calculations**, **Tags**, **Metamodel Graph**, **EA Principles**, **Compliance Regulations**, and **Resources**.

## Card Types

The Card Types tab lists all types in the system. Turbo EA ships with 14 built-in types across four architecture layers:

| Layer | Types |
|-------|-------|
| **Strategy & Transformation** | Objective, Platform, Initiative |
| **Business Architecture** | Organization, Business Capability, Business Context, Business Process |
| **Application & Data** | Application, Interface, Data Object |
| **Technical Architecture** | IT Component, Tech Category, Provider, System |

### Categories (architecture layers)

Every card type sits in a **category** — the architecture layer it is grouped under. The category order is the order of the layers wherever they are drawn: the Inventory's type filter, the **Metamodel Graph** and the swim lanes of the Layered Dependency View, each shown in the category's color and in the reader's language.

- **The four built-in layers are locked.** Strategy & Transformation, Business Architecture, Application & Data and Technical Architecture cannot be renamed, recolored or deleted, and are translated into every supported language.
- **Create your own.** In the **Category** field of the type editor or of **+ New Type**, type a name that does not exist yet and choose **Create category "…"**. Pick a color, optionally add translations, and the type moves into the new category.
- **Move any type.** Built-in types can be moved too — for example, put Interface into a custom *Integration* layer.
- **Manage categories.** The **Manage categories** button next to **+ New Type** lists every category with its color and the number of card types that use it. Use the arrows to change the layer order (a custom layer can sit between two built-in ones), the pencil to rename, recolor or translate a custom category, and the bin to delete one. A category still used by a card type cannot be deleted — move its types to another category first.

![Manage categories](../assets/img/en/100_admin_metamodel_categories.png)

### Creating a Custom Type

Click **+ New Type** to create a custom card type. Configure:

| Field | Description |
|-------|-------------|
| **Key** | Unique identifier: a letter followed by letters and digits, with no spaces or other characters (for example `myCustomType`) — cannot be changed after creation |
| **Label** | Display name shown in the UI |
| **Icon** | Google Material Symbol icon name |
| **Color** | Brand color for the type (used in inventory, reports, and diagrams) |
| **Category** | The architecture layer the type is grouped under — pick an existing category or type a new name to create one (see [Categories](#categories-architecture-layers)) |
| **ArchiMate element** | Optional: the ArchiMate element cards of this type are drawn as on ArchiMate diagrams (see [ArchiMate® mapping](#archimate-mapping)) |
| **Has Hierarchy** | Whether cards of this type can have parent/child relationships |

### Editing a Type

Click any type to open the **Type Detail Drawer**. Here you can configure:

#### Type Color

Every card type — including the built-in ones — has a customizable color used across the inventory, reports, dependency views, and diagrams. This lets you align Turbo EA with your organization's visual conventions. To colour every mapped card type by its ArchiMate® layer in one step, use **Apply ArchiMate colours** (see [ArchiMate colours](#archimate-colours)).

- Pick a color with the color swatch in the drawer. A hint appears when the chosen color has very low contrast against light or dark backgrounds.
- Built-in types show a **reset** button next to the color swatch whenever the color differs from the Turbo EA default, so you can always return to the standard palette.
- Text rendered on top of type colors (chips, diagram shapes) automatically switches between black and white for readability, in both light and dark mode.
- The picker shows a **live preview** beside the palette: the type name, chip, card icon, subtype, card ID pill, and a dependency-view node, rendered once for the light theme and once for the dark theme, updating as you pick.

#### Fields

Fields define the custom attributes available on cards of this type. Each field has:

| Setting | Description |
|---------|-------------|
| **Key** | Unique field identifier |
| **Label** | Display name |
| **Type** | text, multiline_text, number, cost, percentage, boolean, date, url, single_select, or multiple_select. A percentage is a number from 0 to 100, shown as a progress bar and edited with a slider or typed exactly. A boolean is chosen from a Yes / No list, with **None** to clear it, and shows as a green *Yes* or blue *No* pill, or as — when unset, which the Inventory's **(empty)** filter matches |
| **Options** | For select fields: the available choices with labels and optional colors. Reorder them with the up and down arrows beside each option: menus and filters list the options in that order, and the chips of a multi-select value follow it on every card. |
| **Help text** | Optional guidance for the field. While a card is read it appears as an info icon beside the field's label (hover or focus it to read the text) and as a tooltip on the field's column header in the Inventory; while a card is edited the same icon sits beside the field. It is written per language and can be set by any metamodel admin; on a field contributed by an extension it is read-only |
| **Required** | Whether the field is mandatory — see the enforcement rules below |
| **Data quality** | Each field's contribution to the score is managed in the **Data quality** panel — see [Data quality scoring](#data-quality-scoring) below |
| **Read-only** | Prevents manual editing (useful for calculated fields) |

**How Required is enforced.** Creating a card never requires these fields — cards can be created quickly and completed later. While any required field is still empty, the card's data-quality score is pinned to **0** and the card detail page shows a warning banner listing what must be filled. When a card section is edited, a required field that is still empty is marked with a note but does not stop the section from being saved, so a card can be completed one field at a time; emptying a required field that already has a value is refused, both in the editor and by the API. Boolean and read-only (calculated) fields are exempt.

The built-in Description, Lifecycle and Subtype are not fields, but each has a row of its own in the card-type editor with an edit button, where it can be made required (see [Required built-in attributes](#required-built-in-attributes)).

Click **+ Add Field** to create a new field, or click an existing field to edit it in the **Field Editor Dialog**.

#### Sections

Fields are organized into **sections** on the card detail page. You can:

- Create named sections to group related fields
- Set sections to **1-column** or **2-column** layout
- Organize fields into **groups** within a section (rendered as collapsible sub-headers)
- Reorder fields within a section by dragging, and move a field to a different section from its **move** action
- Take a field out of its group by dropping it on the **Drop here to take a field out of its group** zone at the bottom of any column that holds a group — the field lands at the end of that column, ungrouped

The special section name `__description` adds fields to the Description section of the card detail page.

#### Card ID

Toggle **Card ID generation** on to give cards of this type a stable, human-readable ID (for example `APP-00001`). The ID shows as a copy-to-clipboard pill next to the card's type on the detail page, as an optional sortable/filterable column in the inventory, in Excel exports, and in calculated-field formulas (via `data.reference`).

The **number is always generated automatically**; you only control the **prefix**. When you turn the toggle on, a suggested prefix (derived from the type name, e.g. `APP-`) is shown as text — click the pencil to change it. Two settings tune the number:

- **Start at** — the first number in the series (default `1`).
- **Min digits** — zero-padding width (default `5`), so `1` renders as `00001`. It's a minimum; numbers widen once they exceed it. A live **Example** shows the first ID as you type.

IDs are **globally unique, read-only, and never reused or changed** once assigned. The number sequence is tracked **per prefix across the whole workspace**, so two card types that share a prefix form one continuous, collision-free series. **Once any card of the type has an ID, the whole format — prefix, start, and min digits — is locked** (the fields become read-only), so existing IDs can never drift; you can still turn generation off.

**Saving the type never assigns IDs to existing cards** — that bulk action is deliberately separate. New cards get their ID automatically on creation; to fill the existing backlog, use the dedicated **Generate IDs** button in the ID section (it shows how many cards still need one, runs on demand with a progress bar, and confirms when done). It is fill-only and idempotent — it only assigns IDs to cards that don't have one yet, never rewriting an existing ID.

#### Data quality scoring

A card's **data quality** score is a weighted measure of how complete it is. Every contributing factor — each field plus five built-in factors — is managed in one place: the **Data quality** tab of the card-type editor. (The editor is organised into tabs — Main, Relations, Stakeholder roles, and Data quality — with translations available from the icon in the header.)

**Mandatory fields override the score.** While any required field on a card is still empty, its score is pinned to **0** regardless of the weights — the weighted calculation only applies once every required field is filled (boolean and read-only fields are exempt; see the **Required** setting above). The same holds for a [required built-in attribute](#required-built-in-attributes) that is still empty, and for a [required stakeholder role](#required-stakeholder-roles) that nobody holds on the card.

A field counts as filled as soon as it holds a value. For a yes/no field both **Yes** and **No** count — only **None** is empty — and a number field counts when it holds 0.

Each factor has an importance set with a simple slider across four tiers, which also shows the underlying number:

- **Ignore (0)** — excluded from the score entirely.
- **Normal (1)** — counts once (the default).
- **Important (2)** — counts twice as much.
- **Critical (3)** — counts three times as much.

The panel lists the five **built-in factors** — **Description**, **Lifecycle** (whether any lifecycle date is set), **mandatory Relations**, **mandatory Tags**, and **Stakeholder roles** (a single slot, filled as soon as anyone is assigned to the card in a role that counts toward data quality) — followed by every field grouped by its section, each with the same slider. For example, set **Lifecycle** to *Ignore* for a type whose cards legitimately never carry dates, so they are not penalized. An importance of *Ignore* only takes a factor out of the weighted score: if Description or Lifecycle is also a [required built-in attribute](#required-built-in-attributes), an empty one still pins the score to 0, and so does a [required stakeholder role](#required-stakeholder-roles) nobody holds, whatever the importance of **Stakeholder roles**.

A **score composition** bar, below the [approval requirements](#approval-requirements), shows each factor's share of the maximum possible score, so you can see at a glance which factors dominate. In the **Main** tab's card layout, each field — and the built-in Description, Lifecycle and Relations sections — shows a small badge with its current tier number, so you can see the weighting without leaving that tab.

Users see the result factor by factor on the card itself: hovering the data quality ring lists the slots that would raise the score most, and clicking it opens the full breakdown (see [Card Details](../guide/card-details.md#card-header)).

Changing any importance immediately re-scores every existing card of that type. New fields default to *Normal*, so they count toward the score as soon as you add them.

#### Approval requirements

A card can always be approved only once its **mandatory relations** and **mandatory tag groups** are in place. Two further rules can be switched on per card type, in the **Approval requirements** block at the top of the card-type editor's **Data quality** tab. Both are **off by default**. Each change is saved as soon as it is made — a switch when you toggle it, the minimum score when you leave the field or press Enter — so there is no **Save** button to press.

- **Required fields must be filled** — a card cannot be approved while any of its required fields is empty. Required means the field's **Required** setting (see [Fields](#fields)); fields hidden for the card's subtype, yes/no fields and read-only fields never count. The [required built-in attributes](#required-built-in-attributes) and [required stakeholder roles](#required-stakeholder-roles) count too. An empty required field or built-in attribute, or a required role nobody holds, already pins the card's data quality score to **0**, so it also fails any minimum score below.
- **Minimum data quality** — a card cannot be approved while its score is below the percentage you set in **Minimum score** (1–100), the field that appears once the switch is on. The comparison uses the score as users see it on the card, rounded to a whole percentage: with a minimum of 70, a card showing 70% passes and one showing 69% does not.

The rules apply **only at the moment a card is approved**:

- Cards that are already approved stay approved. Switching a rule on, raising the minimum, or a score that later drops does not revoke any approval. Editing an approved card still changes it to **Broken**, as before, and it then has to meet the rules to be approved again.
- **Reject** and **Reset to Draft** are never blocked.
- The same check applies everywhere a card can be approved: the **Approve** action on the card, approving several cards with [Mass Edit](../guide/inventory.md#mass-edit), creating cards in bulk through the API, and the [MCP server](mcp.md). When something is missing, users see the **Approve** action disabled with a list of what is missing, each entry taking them to where it is filled (see [Approval Workflow](../guide/card-details.md#approval-workflow)).

**Choosing between the two rules.** Use **required fields**, [required built-in attributes](#required-built-in-attributes) and [required stakeholder roles](#required-stakeholder-roles) for the few things that must be known before anyone signs off — an owner, a description, a business criticality, a hosting type. Use a **minimum score** when what matters is that the card is complete overall, without insisting on any single field. They can be combined. A minimum only makes sense if every card of the type can reach it: a slot that does not apply to some cards should not count against them. Give it an importance of *Ignore* (see [Data quality scoring](#data-quality-scoring)), hide the field for the subtypes it does not fit, or mark a mandatory relation as not required for a subtype (see [Subtypes](#subtypes-sub-templates)).

!!! warning "Do not make a field required if nobody can fill it by hand"
    A field that is not read-only but is set only by an installed extension or by the PPM module cannot be filled in from the card. If such a field is marked **Required** while **Required fields must be filled** is on, cards whose field is still empty cannot be approved until the extension or PPM fills it. Leave such fields optional.

#### Required built-in attributes { #required-built-in-attributes }

Description, Lifecycle and Subtype are built into every card rather than defined as fields, but the card-type editor shows each of them as a field row, in the same box as a custom field, where that attribute is configured:

| Attribute | Where its row is |
|-----------|------------------|
| **Description** | **Main** tab, card layout, in the **Description** section, under **Name** |
| **Lifecycle** | **Main** tab, card layout, in the **Lifecycle** section |
| **Subtype** | **Main** tab, under the **Subtypes** heading, above the list of subtypes |

A required attribute's row carries the same dot as a required field. Hover the row, or move the keyboard focus onto it, and click its **edit** button to open **Edit built-in attribute**. Like the [Field Editor Dialog](#fields), it shows the attribute's **Key**, **Label** and **Type**, but these are read-only: only **Required** can be changed. Click **Save** to apply the change, or **Cancel** to leave the attribute as it was. All three are off by default.

A required built-in attribute behaves like a required field:

- While it is empty, the card's data quality score is pinned to **0** and the card detail page's warning banner names it, as does the data quality breakdown.
- With **Required fields must be filled** switched on (see [Approval requirements](#approval-requirements)), a card cannot be approved while it is empty, and it is listed among what is missing. A minimum data quality score also fails, since the score is 0.

What counts as filled:

| Attribute | Filled when |
|-----------|-------------|
| **Description** | The description is not blank |
| **Lifecycle** | At least one lifecycle date is set |
| **Subtype** | A subtype is chosen |

Stakeholders are not a built-in attribute: they are required one role at a time, with the **Required** switch of each stakeholder role (see [Required stakeholder roles](#required-stakeholder-roles)).

A requirement that no card could meet does not apply. **Required** cannot be switched on for **Description** or **Lifecycle** while that section is hidden from card detail, nor for **Subtype** on a card type with no subtypes; the dialog says why. A requirement that was already on can always be switched off and saved, so you do not have to show the section again or add a subtype just to clear it. While a section is hidden, its row stays in the card layout for that reason. Setting the matching factor's importance to *Ignore* does not lift a requirement.

Unlike a required field, a required built-in attribute that is already filled can still be emptied — a description cleared, a lifecycle's dates removed. Editing an approved card still changes it to **Broken**, and it then has to meet the rules again to be approved.

Saving a change re-scores the type's existing cards straight away. Cards that are already approved stay approved.

#### Subtypes (Sub-Templates)

Subtypes act as **sub-templates** within a card type. Each subtype can control which fields are visible for cards of that subtype, while all fields remain defined at the card type level.

For example, the Application type has subtypes: Business Application, Microservice, AI Agent, and Deployment. An admin might hide server-related fields for the SaaS subtype since they are not relevant.

**Configuring field visibility per subtype:**

1. Open a card type in the metamodel admin.
2. Click on any subtype chip to open the **Subtype Template** dialog.
3. Toggle field visibility using the switches — fields turned off will be hidden for cards of that subtype.
4. Hidden fields are excluded from the data quality score, so users are not penalized for fields they cannot see.

When no subtype is selected on a card (or the type has no subtypes), all fields are visible. Hidden fields preserve their data — if a card's subtype changes, previously hidden values are retained.

**Renaming a subtype:** click the pencil beside its chip, type the new label and press Enter (or click elsewhere); Escape cancels. Only the label changes: the key, which cards store, stays the same, and the subtype's translations (edited from the translations icon in the header) are left as they are.

**Relations not required for a subtype:**

A relation marked mandatory on the card type applies to every card of that type. When it does not fit one subtype — a SaaS application with no hosting IT component, say — open the **Subtype Template** dialog and tick it under **Relations not required for this subtype**. The list shows only the type's mandatory relations, each named by its verb as read from this card type. For cards of that subtype the relation no longer blocks approval, no longer counts against the data quality score, and card detail stops marking it **Required**; it still shows if the relation type is set to be visible. Cards of other subtypes, and cards with no subtype, still need it. Saving re-scores the type's existing cards straight away.

#### Stakeholder Roles

Define custom roles for this type (e.g., "Application Owner", "Technical Owner"). Each role carries **card-level permissions** that are combined with the user's app-level role when accessing a card. See [Users & Roles](users.md) for more on the permission model.

A type you create starts with two roles, **Responsible** and **Observer**, with the same permissions they have on the built-in types. Edit, archive or delete them like any other role. Adding your own roles keeps them.

Use the **up** and **down** arrows on a role to change its place in the list. A card's **Stakeholders** tab and the role picker show the roles in this order. Roles that don't count toward data quality (see **Counts toward data quality** below) always come last on a card, under **Following this card**, so the people who only follow a card are never mistaken for its owners.

Each role has a **key** (the identifier stored on cards, used by the `stakeholder:<role_key>` import/export columns) and a **label** (what users see). The key follows the same convention as every other metamodel key — letters and digits only, starting with a letter, 3–50 characters, conventionally camelCase such as `businessArchitect`. It is filled in automatically from the label, so you rarely need to type one.

Give a role a **description** to say what it means in your organisation — what a *Contract Owner* signs, what a *Technical Owner* answers for. Users see it as an info icon beside the role on a card's **Stakeholders** tab, under the role's name in the role picker, as a tooltip on the role's column header in the Inventory, in **My roles** on the dashboard and in the stakeholder directory. The description is translated per language like the label: each enabled language has its own description field under **Translations** in the role editor, and the type's **Translation Dialog** lists it too. A language left empty falls back to the English description. The built-in roles (**Responsible**, **Observer**, the two application owners, **IT Project Manager** and **Process Owner**) come with a description in every language that you can edit or clear like any other, and the drawer's **Save** button in the header also saves a role you are editing on this tab.

Each role also carries a **Counts toward data quality** switch. The data-quality score has a single stakeholders slot, and it is filled as soon as anyone is assigned to the card in a role where this is on. Turn it off for purely passive roles — the built-in **Observer** ships with it off, so watching a card never stands in for owning it. A type whose roles all have it off contributes no stakeholders slot at all. Flipping the switch re-scores every card of the type straight away.

A role's permissions also decide whether its holders see a card's **cost fields**. Users whose app-level role holds `costs.view` see costs on every card. For everyone else, tick **card.view_costs** on a stakeholder role: its holders then see the costs of the cards they hold that role on, and can change them when the role can also edit. The built-in roles ship with it on, except **Observer** — anyone who can view a card can make themselves its Observer with **Observe this card**, so whatever the Observer role allows is open to all of them, and the role editor says so on that role. A role you create starts with it off. Keep in mind who can hand a role out: a user who may manage stakeholders (the `stakeholders.manage` permission, or a stakeholder role with **card.manage_stakeholders**) can assign a role that shows costs to anyone, themselves included. Where costs must stay closed to such users, take that permission away from them or untick **card.view_costs** on the roles they can assign. The same rule decides which costs appear in the [reports](../guide/reports.md#costs-in-reports), in [PPM](../guide/ppm.md#permissions) and in the TurboLens figures.

Roles can be removed in two ways:

- **Archive** — the role stays on cards that already use it but can no longer be assigned, and it stops granting its card-level permissions. Archived roles are listed behind the **Show archived** toggle and can be restored at any time. This is the right choice for a role that has been genuinely used.
- **Delete** — permanent, and only offered while the role is unused. Turbo EA refuses to delete a role that anyone holds on a card of this type, that a survey targets, or that is the type's last remaining active role; the confirmation dialog says which of these applies and offers to archive it instead. This is the way to clean up a role that was created by mistake.

A role's key can be corrected as long as **nobody holds the role** — surveys that target it follow the rename automatically, and renaming the type's only role is fine since the role survives it. Once someone holds the role, the key is locked and the field explains why. Roles created before this convention keep the key they already have and go on working; only a new or changed key is checked.

##### Required stakeholder roles { #required-stakeholder-roles }

Each role also carries a **Required** switch, in the role's edit form and in the **New Stakeholder Role** form, below **Counts toward data quality**. It is off by default. Switch it on when every card of the type must have someone in that role — a *Business Application Owner* for each application, say. In the role list, a required role shows a **Required** chip.

A card is missing a required role while nobody holds that role on it. Then, as for an empty required field:

- the card detail page's warning banner names it (for example *Stakeholder: Business Application Owner*), as does the data quality breakdown;
- the card's data quality score is pinned to **0**;
- with **Required fields must be filled** switched on (see [Approval requirements](#approval-requirements)), the card cannot be approved, and the approval menu lists the role; clicking it opens the card's **Stakeholders** tab.

On the card's **Stakeholders** tab a required role is marked with the same red asterisk as a required field, and while nobody holds it, a **Required** chip stands beside *No … assigned*.

**Required** is independent of **Counts toward data quality**: a role can be required without filling the data quality stakeholders slot, and the other way round. Only the role's own holders meet its requirement; someone in another role does not. While a role is archived its requirement does not apply, and its row shows **Archived** rather than **Required**; restoring the role applies it again. Removing the last holder of a required role is allowed; the card is then missing it again. A card that is already approved stays approved. Switching **Required** on or off, archiving, restoring or deleting a required role re-scores every card of the type straight away.

#### Permissions

Card types can restrict what each app-level role may do with their cards. Open the **Permissions** tab in the type drawer for a matrix of roles against the five card actions — **View**, **Create**, **Edit**, **Archive** and **Delete**.

![Card type permissions](../assets/img/en/85_admin_card_type_permissions.png)

Every cell has three states:

- **Inherit** (the default) — the role's landscape-wide permission decides. The icon shows what that currently is, so you can see at a glance what the role would be allowed.
- **Allow** — the role may perform this action on cards of this type, even when it lacks the permission globally.
- **Deny** — the role may not perform this action on cards of this type, even when it holds the permission globally.

This is what lets you say "anyone may create Applications, but only the central team creates Organizations and Initiatives" without inventing a role per card type. Denying **Create** on a type also removes it from the create dialog, the diagram editor and the spreadsheet importer, so users are not offered an action that would only fail.

A few rules are worth knowing:

- **Administrators are never restricted.** The admin row is locked, and an admin keeps full access to every card type.
- **Stakeholder roles still apply.** Denying a role **Edit** on a type removes their landscape-wide ability to edit those cards; it does not remove the authority someone holds as the assigned owner of one particular card. See [Users & Roles](users.md) for how the two levels combine.
- **Bulk edit follows a deny, not an allow.** A type that denies **Edit** also blocks bulk edits of its cards; a type that allows **Edit** does not by itself grant the separate bulk-edit permission.
- Changes take effect for other users the next time they reload the app, the same as an edit to the role itself.

##### Hiding a card type from a role

Denying **View** hides the type from the role entirely. For its users, cards of that type do not exist: they are left out of the inventory, search, counts and exports, out of the relations and hierarchy on other cards, and out of every report, chart, dependency graph and dashboard, as well as the lists in BPM, PPM, GRC, decisions, diagrams and TurboLens. Opening such a card from a link shows **not found** rather than **access denied**, so the page does not even reveal that the card exists.

- **Allowing View works the other way.** A role that cannot browse the inventory at all can be allowed **View** on one type; its users then see the cards of that type, and only that type.
- **Inherit reads two ways for View.** In the inventory, on card pages, in search and in exports, *inherit* follows the role's landscape-wide **View** permission. In modules that have their own permission — reports, BPM, PPM, risks, decisions, diagrams, TurboLens — only an explicit **Deny** hides anything, so a role that may read reports but not browse the inventory keeps its reports.
- **A View deny locks the other actions.** A role that may not see a type cannot create, edit, archive or delete its cards either. The row's other cells show a lock icon and keep their stored values, which apply again once **View** is no longer denied.
- **Stakeholders keep their cards.** Someone assigned to a card through a stakeholder role that grants viewing still sees that card — and only that one — even when their app role may not view its type.
- **A View deny on Initiative applies to PPM too.** The PPM permission does not bring hidden initiatives back; the role sees only the ones it is a stakeholder on.
- **Links you cannot see are kept.** When someone edits the cards linked to a decision, a diagram or a process step, links to cards they cannot see are left in place.
- **Architecture AI needs the whole landscape.** The TurboLens Architecture AI reasons over every card, so it is unavailable to a role from which any card type is hidden.

A few things are deliberately not filtered, because they are publications or administration rather than browsing:

- published web portals and published diagrams;
- the drawing on a diagram and the text written in a decision or a Statement of Architecture Work (the cards linked to them are filtered);
- values computed by calculated fields, which are worked out across the whole landscape;
- the event log and live event stream for administrators, and the workspace export;
- surveys an administrator sent to the user;
- extensions, which act on behalf of the system rather than a user.

#### Translations

Click the **Translate** button in the type drawer toolbar to open the **Translation Dialog**. Here you can provide translations for all metamodel labels in each supported language:

- **Type label** — The display name of the card type
- **Subtypes** — Labels for each subtype
- **Hierarchy link types** — Labels for each hierarchy link type
- **Sections** — Section headings on the card detail page
- **Fields** — Field labels and select option labels
- **Help text** — A field's help text, listed under the field once it has been entered in the field editor. Editing it in English also updates the field's default help
- **Stakeholder Roles** — Role names and descriptions. A role's description is listed under its name once the role has a description in some language; editing it in English also updates the role's default description

Translations are stored alongside each card type and are resolved at render time using the user's selected locale. Untranslated labels fall back to the English default.

### Deleting a Type

- **Built-in types** are soft-deleted (hidden) and can be restored. The delete button in the type editor is locked for them — use **Hide type** instead.
- **Custom types** — the ones you created — can be **permanently deleted**. Open the type, click the **Delete type** button in the header, and Turbo EA shows everything the deletion will take with it: the cards of the type (with their relations, stakeholders, comments and attachments), the relation types that connect it to other types, the calculations that target it and its stakeholder roles. Type the type's key to unlock **Delete permanently**. The deletion cannot be undone; archived cards of the type are deleted too, and every deleted card is recorded in the Security & admin log and in the event history.

## Relation Types

Relation types define the allowed connections between card types. Each relation type specifies:

| Field | Description |
|-------|-------------|
| **Key** | Unique identifier — suggested from your verb, editable while you create the relation type, and fixed once it exists. The relation type's edit dialog shows it, because it is the name Excel uses: the `rel:<key>` column and the `relation_type` value on the `Relations` sheet (see [Excel Import / Export](../guide/inventory.md#excel-import)) |
| **Label** | Forward direction label (e.g., "uses") |
| **Reverse Label** | Backward direction label (e.g., "is used by") |
| **Source Type** | The card type on the "from" side |
| **Target Type** | The card type on the "to" side |
| **Cardinality** | n:m (many-to-many) or 1:n (one-to-many) |

Click **+ New Relation Type** to create a relation, or click an existing one to edit its labels and attributes.

Each relation row also carries **Visible** and **Mandatory** switches for *each* of its two ends, naming the card type they apply to: Visible decides whether the relation shows on that type's card detail page, Mandatory whether it must be filled in. A relation type whose two ends are the same card type gets one pair of switches per direction, so the incoming side can be configured separately from the outgoing one.

Switch on **Track lifecycle** — on the relation type's row in the list, or in its create or edit dialog; built-in types included — to give relations of that type their own lifecycle — the card lifecycle's five phases — so a relation can be planned, active or ended independently of the two cards it connects. On card detail, a clock on each relation of that type sets or clears its dates. This is how you model, for example, the same application used by several organisations from different dates: one relation per organisation, each with its own period. A relation that is planned or has ended no longer counts in reports, flags and calculated fields, but stays listed on the card; a planned relation still meets a mandatory relation (and so counts in the data-quality score), an ended one only once the card itself has reached its End of Life (see [When a relation applies](../guide/card-details.md#when-a-relation-applies)). The switch sits on every row of the relation list — the Relations tab and a card type's own Relations tab — after the Visible and Mandatory switches, so you can see which types track it and change it without opening the dialog. It is one setting for the whole relation type: both rows of a type whose two ends are the same card type show and change the same value. The switch only decides whether the lifecycle can be edited on the card: dates a relation already carries — from an import, the API or an extension — are shown and counted whatever it says, and switching it off deletes no dates. A pair of cards has one relation per relation type, so each relation has a single period. Changing the switch is recorded in the Security & admin log.

![Relation list with the Track lifecycle switch on a relation type](../assets/img/en/104_admin_relation_track_lifecycle.png)

The **Label** and **Reverse Label** fields are written in the language you are currently using — the field caption shows which one (for example *Label (English)*). Renaming a relation updates that language everywhere the verb appears: the **Relations** section on a card, the inventory relation columns, reports, portals and diagrams. Other languages keep their own wording until you translate them.

Use **Manage Translations** at the top of the Relations tab, above its sub-tabs, to translate every relation's verbs into each enabled language in one pass. Pick a language tab, fill in the wording next to the English source, and save — the counter on each tab shows how many verbs that language still needs. English is not listed here because it is the wording on the relation itself; a verb left untranslated falls back to it. The same dialog carries a separate **Hierarchy link types** section listing the vocabulary of every hierarchical card type, so the verbs and the link types are translated in one pass.

### Hierarchy link types

For a card type with hierarchy switched on, you can define **link types** — a short vocabulary that labels each parent-child link. An Organization tree, for example, can mark one subsidiary as *commercial* and another as *sales*, without inventing a second relation type.

1. On the **Relations** tab, open the **Hierarchy link types** sub-tab — every card type with hierarchy switched on is listed there. (The first sub-tab, **Relation types**, is the ordinary relation list.) A card type's own **Relations** tab shows the same thing as a single line at the top, scoped to that type.
2. Click **Edit link types**, then add one entry per label with a key, a name and a colour.
3. Translate the names with the **Translate** button, like any other metamodel label.

Editors then pick a link type on the card's **Hierarchy** section, or in the Inventory's **Link type** column. The label belongs to the child card, so it is cleared automatically when that card is moved to the top level.

Removing a link type does **not** rewrite the cards already using it: they keep the stored value and show it as an unknown link type until someone changes it, so nothing is lost if you remove an entry by mistake. The dialog tells you how many cards are affected before you confirm.

### Relation attributes

Some relations carry extra attributes that you set on each individual link rather than on the relation type. For example, the built-in **Organization → Application** relation ("uses") has a **Usage Type** attribute — set it to **Owner**, **User**, or **Stakeholder** on each link. This lets you model an application that is *owned by* one Organization and *used by* others through a single relation type. The chosen value appears as a coloured chip in the card's **Relations** section; set it when adding the relation, or later via the edit icon on the relation row.

You can also create **several relation types between the same pair of card types** — for example an Organization that *owns* an application alongside one that *uses* it. Prefer an attribute when you are describing variants of a single relationship (it keeps one column in the inventory and one line on a diagram); create a second relation type when the relationships are genuinely different and deserve their own verbs, their own attributes, or their own filters. When a pair carries more than one relation type, the inventory shows one column per relation type, each headed by its verb and the related card type (*owns Application*, *uses Application*). On a card, each relation type keeps its own section: sections pointing at the same card type are shown together, and a card you have linked through more than one of them is marked *Also …* in each of its sections. A relation type whose two ends are the same card type — an Organization that *has site* another Organization — shows *both* verbs on a card, as two sections, and in the inventory as two columns and two filter rows; give such a type a reverse label, or both sections will read alike.

When a pair carries more than one relation type, reports, portals and surveys can target a specific one: the Portfolio report offers a group-by axis and a filter per relationship, the Capability Map adds a filter per relationship, portal filters and relation sections are labelled with their verb, and a survey's **related to** filter gains a **Via relation** picker. Choosing nothing still means “related through any of them”.

### Managing relation values

Click the **Manage relation values** (tag) icon on any relation row to edit the values of its "type" attributes. You can:

- **Add your own values** to an existing picker — for example, a new Usage Type beyond Owner / User / Stakeholder.
- **Add a brand-new type picker** to a relation that has none, using **Add type**, including on built-in relations.

Built-in values (Owner, User, Stakeholder, the flow-direction values, …) are **locked**: they cannot be renamed, recoloured, or deleted. You can, however, **hide** a built-in value so it no longer appears in the picker on cards — an already-set value stays visible. Your own custom values are fully editable and can be removed.

## ArchiMate® mapping

Turbo EA can draw diagrams in [ArchiMate notation](../guide/diagrams.md#archimate-notation), and the dependency view can be shown in [ArchiMate notation](../guide/reports.md#archimate-notation) on screen. What decides how a card or a relation is drawn there is the **mapping** you keep in the metamodel: each card type (and, if you want, each subtype) names the ArchiMate 4 element it is drawn as, and each relation type names the ArchiMate relationship it is drawn as. The built-in types come mapped; every value can be changed or cleared, and custom types can be mapped the same way. A type you leave unmapped keeps Turbo EA's standard shape or arrow on an ArchiMate diagram.

### Card types and subtypes

A card type's element is set inside the card type, in three places, all with the same **ArchiMate element** picker. The list is grouped by ArchiMate layer (Motivation, Strategy, Business, Application, Technology, Implementation and Migration, Common) and can be searched by name; next to each element a small drawing shows how it looks on an ArchiMate diagram, in its layer's colour. Clear the field to leave the type unmapped.

- **When you create the type.** The **Create Card Type** dialog that **+ New Type** opens has an **ArchiMate element** field just below the colour. It is optional: leave it empty and set it later.
- **In the Type Detail Drawer.** Open a card type: the **ArchiMate element** field sits under **Type Properties**, just below the **Color** and above **Supports Hierarchy (Parent / Child)**, and is saved with the rest of the type.
- **Per subtype.** A subtype can be drawn as a different element than its card type — a *Hardware* IT Component as a Device, a *SaaS* one as a Technology Service. When you add a subtype with **Add Subtype** in the drawer, an **ArchiMate element** field under the key and label lets you pick it straight away. For an existing subtype, click its chip to open the **Subtype Template** dialog and pick it in the **ArchiMate element** field at the top. Left empty (the field reads *Same as the card type*), the subtype is drawn as the card type's element.

If a value arrived with an imported workspace that this version of Turbo EA does not know, the field shows it under **Not in this ArchiMate version**; it is treated as unmapped until you pick another element.

### Relation types

The create and edit dialogs of a relation type have an **ArchiMate relationship** select (choose **Not mapped** to clear it) and a **Runs from the target to the source** switch.

An ArchiMate relationship has its own direction, and it is not always the direction your relation's verb reads in. The switch says which way round the two fit: off, the ArchiMate relationship runs from the relation's source card type to its target; on, it runs from the target to the source. The sentence under the switch spells out the result in your own words, so you can check it before saving.

For example, the built-in relation **Organization *uses* Application** is mapped to **Serving** with the switch on: in ArchiMate it is the application that serves the organization, so the line is drawn as *Application serving Organization* — the Serving arrowhead points at the Organization. **Application *supports* Business Capability**, mapped to **Realization** with the switch off, is drawn as *Application realizing Business Capability*.

The switch only means something once a relationship is chosen; clearing the relationship clears it too.

### The default mapping

The built-in card types are mapped as follows. A subtype not listed is drawn as its card type's element.

| Card type | ArchiMate element | Subtypes with their own element |
|-----------|-------------------|---------------------------------|
| Objective | Goal | – |
| Platform | Grouping | – |
| Initiative | Work Package | – |
| Organization | Business Actor | Region → Location |
| Business Capability | Capability | – |
| Business Context | Business Function | Process → Business Process; Value Stream and Customer Journey → Value Stream; Business Product → Product; ESG Capability → Capability |
| Business Process | Business Process | – |
| Application | Application Component | – |
| Interface | Application Interface | – |
| Data Object | Data Object | – |
| IT Component | Node | Software → System Software; Hardware → Device; SaaS, PaaS and Service → Technology Service; AI Model → Artifact |
| Tech Category | Grouping | – |
| Provider | Business Actor | – |

The built-in relation types are mapped too — to Realization, Serving, Access, Assignment, Aggregation, Flow, Triggering, Influence or Association, each with its direction set — and so are the lineage (predecessor / successor) relation types, drawn as Triggering from the predecessor to the successor. Open any relation type to see or change its mapping. Changes to the mapping are recorded in the Security & admin log.

### ArchiMate colours

Two actions in the **More actions** menu (the **⋮** button at the end of the **Card Types** tab's bar, after **+ New Type**) change the colours of card types in one step:

- **Apply ArchiMate colours** gives every card type that is mapped to an ArchiMate element the colour of that element's layer — Business types one colour, Application types another, and so on. Card types with no element keep their colour. Tick **Shade types that share a layer** to give each type in a layer its own lighter or darker shade of the layer colour instead, so that, for example, Organization and Business Process stay distinguishable.
- **Restore default colours** puts every built-in card type back to the colour it shipped with. Custom card types keep their colour; change one back by hand in its drawer if you need to.

Each action first opens a dialog listing every card type that would change, with its current and new colour side by side, and does nothing until you click **Apply to N types** (or **Restore N types**). If every type already has the colour, the dialog says there is nothing to change. Hidden card types are included.

These actions change the **card type colours themselves**, so the new colours appear everywhere a type colour is used — the inventory, reports, the Layered Dependency View and standard-notation diagrams — for every user. The layer colours are separate, darker tones of the same hues as the pale fills ArchiMate diagrams use, so that icons and text stay readable on a white page; diagrams drawn in ArchiMate notation always use the ArchiMate 4 library's own layer fills (the colours DrawIO's ArchiMate 4 library gives each layer), whatever the card type colours are. Every colour change is recorded in the Security & admin log, and a single built-in type can still be reset with the reset button next to its colour swatch.

ArchiMate® is a registered trademark of The Open Group.

## Calculations

Calculated fields use admin-defined formulas to automatically compute values when cards are saved. See [Calculations](calculations.md) for the full guide.

## Tags

Tag groups and tags can be managed from this tab. See [Tags](tags.md) for the full guide.

## EA Principles

The **EA Principles** tab lets you define the architecture principles that govern your organisation's IT landscape. These principles serve as strategic guardrails — for example, "Reuse before Buy before Build" or "If we Buy, we Buy SaaS".

Each principle has four fields:

| Field | Description |
|-------|-------------|
| **Title** | A concise name for the principle |
| **Statement** | What the principle states |
| **Rationale** | Why this principle is important |
| **Implications** | Practical consequences of following the principle |

Principles can be **activated** or **deactivated** individually using the toggle switch on each card.

Every principle carries a **reference number** (`P-001`, `P-002`, …), assigned when it is created and shown next to its title. References are numbered per instance: a principle brought in through [workspace transfer](workspace-transfer.md) takes the next free number on the target.

### Exporting and importing principles {: #principles-import }

**Export** (next to **New Principle**) downloads every principle as an `.xlsx` file with the columns `reference_number`, `title`, `description`, `rationale`, `implications`, `is_active` and `sort_order`. The export is a valid import file, so you can edit principles in Excel and load them back.

**Import** loads principles in bulk from an `.xlsx` file. Click **Download template** for a starter workbook, fill in one principle per row, and upload it. Each row is matched to an existing principle by its `reference_number` first, then by its title (ignoring case):

- A matched principle is **updated** with the values that differ; if nothing differs, the row is **skipped**. The preview lists each updated row with the fields it changes.
- Any other row **creates** a new principle with the next free reference. A reference that does not exist on this instance is not reused; the preview warns about it.
- A row without a reference whose title belongs to two principles is refused as ambiguous: add the reference to say which one you mean.
- A column missing from the sheet leaves that field unchanged. An empty `description`, `rationale` or `implications` cell clears that text; an empty `is_active` or `sort_order` cell leaves the value as it is. `title` is the only required column.
- `is_active` accepts `true` / `false` (also `yes` / `no`, `1` / `0`); `sort_order` must be a whole number. New principles without a `sort_order` are added at the end of the list.
- A title or reference that appears twice in the file, or a rename onto another principle's title, fails that row.

Before anything is written you get a preview of how many rows will be created, updated, skipped and failed, with each error and warning listed by row; nothing changes until you confirm. Importing requires the `admin.metamodel` permission and is recorded in the [Security & admin log](audit-log.md).

### Importing from the Principles Catalogue

Turbo EA ships a **curated reference catalogue of 10 industry-standard EA principles** so you don't have to start from a blank page. Open the avatar menu in the top-right corner and pick **Reference Catalogues → Principles Catalogue**. From there you can:

- Search and browse the bundled principles (title, description, rationale, implications).
- Multi-select the entries you want and click **Import** — selected principles land in the EA Principles tab as standard, fully-editable rows.
- Re-import safely: principles that already exist (matched by their stable catalogue ID) are skipped, even if you've renamed them locally. The catalogue shows a green "Already imported" badge for these.

Use the catalogue as a starting point and then tailor each principle's title, statement, rationale, and implications to your organisation.

### How Principles Influence AI Insights

When you generate **AI Portfolio Insights** on the [Portfolio Report](../guide/reports.md#ai-portfolio-insights), all active principles are included in the analysis. The AI evaluates your portfolio data against each principle and reports:

- Whether the portfolio **aligns with** or **violates** the principle
- Specific data points as evidence
- Recommended corrective actions

For example, a "Buy SaaS" principle would cause the AI to flag on-premise or IaaS-hosted applications and suggest cloud migration priorities.

## Metamodel Graph

![Metamodel Graph Visualization](../assets/img/en/38_metamodel_graph.png)

The **Metamodel Graph** tab shows a visual SVG diagram of all card types and their relation types. This is a read-only visualization that helps you understand the connections in your metamodel at a glance.

## Compliance Regulations

The **Compliance Regulations** tab manages the regulatory frameworks that the [GRC → Compliance scanner](../guide/grc.md#compliance) runs against. Six frameworks ship enabled by default:

| Regulation | Scope |
|------------|-------|
| **EU AI Act** | Requirements for AI / ML systems placed on the EU market |
| **GDPR** | EU General Data Protection Regulation |
| **NIS2** | EU Network and Information Security Directive 2 |
| **DORA** | EU Digital Operational Resilience Act for financial entities |
| **SOC 2** | AICPA Service Organization Controls Trust Services Criteria |
| **ISO/IEC 27001** | Information security management system standard |

For each row you can:

- **Enable / disable** the regulation with the toggle — disabled frameworks are skipped on every subsequent scan and their findings are excluded from the dashboards. Existing findings are preserved (not deleted) in case you re-enable later.
- **Edit** the title, scope description and prompt context used by the LLM.
- **Add a custom regulation** with **+ New Regulation** — for example, HIPAA, internal policies, or sector-specific frameworks. Custom regulations are first-class: they appear in the per-regulation tab, contribute to the overall compliance score, and support all the same finding actions (acknowledge, accept, promote to Risk).
- **Delete** a custom regulation — built-in regulations cannot be deleted, only disabled.

The compliance scanner and risk-promotion flow work **even when no AI provider is configured** — manual finding entry, status transitions and the promotion-to-Risk path all stay available. AI is only required when you actually trigger a new scan.

## Resources

The **Resources** tab manages the two lists offered on every card's **Resources** tab:

- **Link types** — the category of a document link (e.g. *Documentation*, *Contract*, *Security*). Each link type also carries an **icon** shown next to the link.
- **File categories** — the category assigned to an uploaded file attachment.

For each list you can:

- **Add an entry** — give it a key (a lowercase identifier stored on cards, fixed once created), a display label, and — for link types — an icon.
- **Edit** the label, icon, sort order, and per-language translations of any entry, including the built-in ones. The sort order is also the order in which the groups appear on a card's **Resources** tab.
- **Enable / disable** an entry with the toggle — disabled entries disappear from the picker but existing values on cards are preserved.
- **Delete** a custom entry — built-in entries cannot be deleted, only disabled.

A built-in **Contract** link type ships enabled by default. Both lists are included in **Workspace Transfer**, so your customisations clone between instances.

## Lifecycle phases

Every card's **Lifecycle** section walks through five fixed phases: Plan, Phase In, Active, Phase Out and End of Life. What each phase means differs between organisations — whether *Phase Out* still allows new users, say, or when a component counts as *End of Life*. The **Lifecycle phases** tab lets you write that down once for the whole workspace.

The tab shows one text field per phase, and a row of language tabs (English first, then each enabled language). On a new workspace the fields come prefilled with a default explanation of each phase in every language, so the help is there from the start; edit any text to match how your organisation works. A language left empty shows the English text. Leave a phase empty to show no help for it — clearing all five phases and saving removes the help altogether. Click **Save** to apply the texts.

Users see a phase's help as an info icon beside the phase on every card's Lifecycle timeline, which stays on screen while the lifecycle is edited. The texts apply to every card type. Saving is recorded in the **Security & admin log**.

## Card Layout Editor

For each card type, the **Layout** section in the type drawer controls how the card detail page is structured:

- **Section order** — Drag sections (Description, EOL, Lifecycle, Hierarchy, Tags, Relations, and custom sections) to reorder them
- **Visibility** — Hide sections that are not relevant for a type. The **End of Life** section is the exception to "shown unless hidden": it is shown by default on Applications and IT Components only, and hidden on every other type, custom ones included, until you turn it on. Its switch also decides whether the type takes part in End of Life reporting — see [End of Life on other card types](eol.md#end-of-life-on-other-card-types)
- **Default expansion** — Choose whether each section starts expanded or collapsed
- **Hidden from filters** — On a custom section, and on the Description section once it holds fields of its own, this switch keeps the section's fields out of the filter blocks of the reports, the PPM board and the web portal filter dialog. They are not shown by default, but anyone can still add them with **Add filter** (see [Filtering a report's cards](../guide/reports.md#add-filter)). Use it for sections with many fields that are rarely filtered on, such as those an extension contributes. It changes which filter rows are shown, nothing else: the fields can still colour and group a report
- **Column layout** — Set 1 or 2 columns per custom section
- **Move fields between sections** — Use a field's **move** action (next to its edit and delete buttons) to relocate it to another section, keeping its configuration
