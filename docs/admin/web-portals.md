# Web Portals

The **Web Portals** feature (**Admin > Settings > Web Portals**) lets you create **public, read-only views** of selected card data — accessible without authentication via a unique URL.

![Web Portals Administration](../assets/img/en/30_admin_settings_web_portals.png)

## Use Case

Web portals are useful for sharing architecture information with stakeholders who don't have a Turbo EA account:

- **Technology catalog** — Share the application landscape with business users
- **Service directory** — Publish IT services and their owners
- **Capability map** — Provide a public view of business capabilities

## Portal Type

Each portal publishes one of three things, chosen with **Portal type**:

| Type | What visitors see |
|------|-------------------|
| **Card list** | A searchable, filterable grid of cards — the classic portal, configured with the properties below. |
| **PPM portfolio board** | The read-only [PPM portfolio board](../guide/ppm.md) — timeline, health indicators and budget-versus-actual for every active initiative. |
| **Process navigator** | The read-only [Process House](../guide/bpm.md) — your business process hierarchy, and each process's published BPMN flow. |

### PPM portfolio portals

Selecting **PPM portfolio board** turns the portal into an executive view of your
project portfolio, available on a public link with **no account, no licence and no
login**. It exists for the common case where leadership wants portfolio visibility
but will not maintain another set of credentials.

The board is always scoped to **Initiative** cards, so the card-type picker is
locked. The **subtypes** and **tags** filters still apply, which is how you publish
a single programme rather than the whole portfolio.

Visitors get the same board your team uses inside Turbo EA: the quarterly
timeline, the schedule/cost/scope indicators, the CapEx and OpEx bars (when you publish
them), grouping by any related card type, and the status-report overview that appears when you hover
the **Last Report** date. Clicking an initiative leads into Turbo EA behind the
normal sign-in — after signing in you land on the initiative you clicked.

Three switches control what the published board reveals:

| Switch | Default | Publishes |
|--------|---------|-----------|
| **Show budget and actual spend** | **Off** | The CapEx and OpEx bars and the total-budget figure. Off by default because the board is open to anyone with the link |
| **Show status report commentary** | On | Summary, accomplishments and next steps in the hover overview. The report date and health indicators are always shown |
| **Show project manager names** | **Off** | The names of project managers and report authors. Off by default because names are personal data |

!!! warning "Portals saved before 2.249.1"
    The budget switch used to be on by default. A portal saved with it on keeps
    publishing CapEx, OpEx and the total budget: open the portal here and switch it
    off if that was not intended. A portal created through the API without this
    setting stops showing budgets after the upgrade.

The board also opens on a grouping and subtype of your choosing:

| Setting | Default | Effect |
|---------|---------|--------|
| **Opens grouped by** | Organization | Which grouping the board shows first |
| **Opens showing subtype** | All | Which subtype is selected first |

**Opens grouped by** also accepts an Initiative subtype, which opens the board with one group per initiative of that subtype (see [Project Portfolio Management](../guide/ppm.md)). A subtype that the portal's own subtype filter excludes is not offered: the portal would publish none of those initiatives, so every row would land under Ungrouped.

Both are only a starting point — a visitor can change either control, and nothing
is remembered, so reopening the portal returns to what you configured here. This
is separate from the **subtype filter** above, which decides which initiatives
are published at all.

!!! note
    Some things are never published, whatever you choose: cost fields stored on the
    Initiative card itself, user email addresses, and everything on the initiative
    detail page — work packages, milestones, risks, tasks and report history all
    stay behind the login.

A portfolio portal can be SSO-gated like any other portal. Turning the PPM module
off in **Admin > Settings** takes every portfolio portal dark immediately; you do
not have to unpublish them one by one.

### Process navigator portals

Selecting **Process navigator** turns the portal into a read-only view of your
**Process House**, available on a public link with **no account, no licence and no
login**. It exists for the people who most need to read how the organisation
works and are least likely to have a seat: new joiners, auditors, front-line
staff and external partners.

The board is always scoped to **Business Process** cards, so the card-type picker
is locked. The **subtypes** and **tags** filters still apply, which is how you
publish one branch of the house rather than all of it.

Visitors get the same house your team uses inside Turbo EA: the process hierarchy
grouped into rows by process type, the level slider, zoom and breadcrumbs, search,
the colour overlays, the organization filter and the column-count control. Opening
a process shows its overview, its steps, and its **published BPMN flow** — full
screen, pan and zoom, exactly as your team sees it.

Two switches and two opening settings control the published house:

| Setting | Default | Effect |
|---------|---------|--------|
| **Show linked systems on each step** | **Off** | The names of the applications, data objects, IT components and organizations linked to each process step. Off by default because it reveals which systems run your processes |
| **Opens at level** | 2 | How deep the hierarchy is shown first |
| **Opens coloured by** | Process type | Which attribute colours the boxes first |

The last two are only a starting point — a visitor can change either control, and
nothing is remembered, so reopening the portal returns to what you configured here.

!!! note
    Some things are never published, whatever you choose: the applications, data
    objects and costs behind a process, the Process × Application matrix and the
    dependency view, and any BPMN that has not been **published** — drafts,
    pending, archived and withdrawn revisions all stay behind the login.

Unlike a portfolio portal, whose rows lead into Turbo EA behind the normal
sign-in, a process navigator portal **links nowhere**. It is a dead end by
design: a house published for readers without accounts should answer "how do we
do this" without presenting a door they cannot open.

A process navigator portal can be SSO-gated like any other portal. Turning the BPM
module off in **Admin > Settings** takes every process portal dark immediately; you
do not have to unpublish them one by one.

## Creating a Portal

1. Navigate to **Admin > Settings > Web Portals**
2. Click **+ New Portal**
3. Configure the portal:

| Field | Description |
|-------|-------------|
| **Name** | Display name for the portal |
| **Slug** | URL-friendly identifier (auto-generated from name, editable). The portal will be accessible at `/portal/{slug}` |
| **Portal Type** | Card list, or the read-only PPM portfolio board (see [Portal Type](#portal-type)) |
| **Card Type** | Which card type to display (locked to Initiative for a portfolio portal) |
| **Subtypes** | Optionally restrict to specific subtypes |
| **Who can view this portal** | Access mode — **Anyone with the link** or **Sign in with SSO** (see [Access Protection](#access-protection)) |
| **Show Logo** | Whether to display the platform logo on the portal |

### Card filters

On a **Card list** portal, the **Card filters** section narrows the portal to the cards that match. It is the same filter set as the [Application Portfolio report](../guide/reports.md):

![Card filters in the portal dialog](../assets/img/en/102_admin_web_portal_card_filters.png)

| Row | Shows only cards… |
|-----|-------------------|
| **Related By** | related to one of the picked cards — one control per related card type, plus one per relation where several relations reach the same type. **Include sub-cards** also counts a card related to anything beneath a pick |
| **Tags** | carrying a picked tag: any tag within one group, and one from every group you pick from |
| **Fields** | with a picked subtype, or a picked value in one of the card's select or yes/no fields. Text, number and date fields can be added through **Add filter**: a text field keeps the cards whose value contains what you type (ignoring case), a number or percentage field the cards between a minimum and a maximum, a date field the cards between two days |
| **Relation Subtypes** | with a relation whose attribute (for example *Usage Type*) holds a picked value |
| **Stakeholders** | where one of the picked people holds the role — one control per stakeholder role of the card type, offering the people who hold that role on its cards. Picks within a role are alternatives; picks in two roles must both hold. **(empty)** keeps the cards where nobody holds the role |

Every select control also offers **(empty)**, for cards with no value, no relation or no subtype; a text, number or date filter keeps only cards that hold a value. A portal never filters on cost fields: the dialog does not offer them, whatever your own permissions. Visitors only ever see the matching cards: the filters they choose on the portal narrow the list further, never wider, and the filter settings themselves are never sent to the visitor's browser.

!!! note
    A portal created before version 2.178.0 keeps its subtype and tag filters exactly as they were until you next save it. After that, tags picked from two different tag groups must both be on a card, as in the portfolio report.

The **Stakeholders** row is shown only to an administrator who may see who is assigned to cards of the portal's type (**View stakeholders**). An administrator without that permission can still edit the portal, and a stakeholder filter someone else set stays exactly as it was when they save, but they cannot set, change or remove it: sending a stakeholder filter, or changing the view or the card type of a portal that has one, is refused. They can still unpublish or delete the portal. The dialog tells them when such a filter applies and how many roles it covers, without showing who it picks, and on such a portal it locks the **Portal Type** and the card type.

When a stakeholder filter picks people for a role that is no longer active on the card type, the published page keeps applying it. The dialog says so above the filter rows and, for an administrator with **View stakeholders**, offers **Remove** to drop those picks; **Clear all** leaves them in place.

!!! warning
    Anyone who can view a card can make themselves its **Observer**. A filter that picks people for the Observer role therefore lets those people add cards to the published page, and the dialog says so.

The PPM portfolio and process navigator portals keep their own **Subtypes** and **Tags** pickers.

## Configuring Visibility

For each portal, you control exactly which information is visible.

The display table lists the rows in groups: **General** (the built-in properties), then each section of the card type's layout with its fields, under **Custom fields**, then **Related items**. Each group's header row has a checkbox in every column that ticks or unticks all of the group's rows at once; it is half-filled while only some are ticked. The arrow at the start of a header row folds the group away, and its checkboxes keep working while it is folded, so a long section such as one an extension adds can be switched on or off without opening it.

There are two contexts:

### List View Properties

What columns/properties appear in the card list:

- **Built-in properties**: description, lifecycle, tags, data quality, approval status
- **Custom fields**: Each field from the card type's schema, grouped by section, can be toggled one by one or a whole section at a time

The **data quality** bar is the card's completeness score — how many of its fields are filled
in — not project progress. To publish an Initiative's real progress, add a **Percentage** field
to the Initiative type, fill it with a calculation over `ppm.completion`, and tick that field
here; the recipe is in [Calculations](calculations.md#show-initiative-progress-on-a-card-or-a-portal).

### Detail View Properties

What information appears when a visitor clicks on a card:

- Same toggle controls as the list view, but for the expanded detail panel

### Visitor filters

On a **Card list** portal, the display table has a third column, **Visitor filter**. A ticked row is shown in the visitors' filter bar:

- **Subtype** (a row of its own, when the card type has subtypes), **Tags**, each **relation type**, and each field that can be filtered: select and yes/no fields (pick values, **(empty)** included), text fields ("contains"), number and percentage fields (a range) and date fields (a range).
- **A filter needs the property to be shown.** A row shown neither on the summary card nor in the expanded detail has its filter checkbox greyed out: a visitor can never filter on something the portal does not publish.
- **Cost fields are never filterable on a portal**, and have no checkbox.
- **Stakeholders** (the row in **General**) gives visitors one filter per stakeholder role, listing the names of the people who hold that role on the cards the portal shows. It is offered only while the portal shows stakeholders, it is never ticked by default, and visitors cannot add it through **Add filter**: until you tick it, the portal ignores any stakeholder filter it is sent. Visitors filter by display name: two people with the same name are one choice. Only an administrator with **View stakeholders** on the portal's card type can tick it; one without it can leave it ticked or untick it, never tick it on a portal where it is off, nor keep it ticked while changing the card type.

Until you change the column, it follows the default: the subtype, the tags, every shown select field with options and every shown relation type — the filter bar portals always had — minus the fields of a section marked **Hidden from filters** in the card layout. While the column stays at its default, nothing is stored, so a field added to the card type later follows the same rule.

Below the table, **Visitors can add more filters** (on by default) lets visitors add any other shown field through an **Add filter** chip in their filter bar. Their browser remembers the fields they added, never the values. Subtype, tags and relation filters are not offered there: they appear only when ticked. Switch it off and visitors get exactly the ticked filters, and the portal ignores any other filter it is sent.

Visitor filters always narrow the cards the portal's own card filters keep, never widen them. A tag filter matches like the reports: any tag within one group, and one from every group picked from.

## Access Protection

Each portal has an **access mode** that controls who can open it:

| Mode | Behaviour |
|------|-----------|
| **Anyone with the link** | The portal is world-readable once published — anyone who knows the URL can view it. This is the default and the historical behaviour. |
| **Sign in with SSO** | Visitors must authenticate with your organization's identity provider before any portal data is shown. |

**SSO mode** reuses the single sign-on you've already configured under **Admin > Settings > Authentication**. It is designed for protecting portals **without** managing extra users:

- Visitors sign in through your identity provider, but are **never provisioned as Turbo EA users** — no account is created, no role is assigned, and no license is consumed.
- **Transparent sign-in.** A visitor who already has an active session with your identity provider is signed in **automatically, with no prompt** — they just see the portal. Only when interaction is required (no active session yet) do they get a one-click **Sign in** button.
- The visitor gets a short-lived, per-portal session: 8 hours by default, set in minutes with the `PORTAL_TOKEN_EXPIRE_MINUTES` environment variable of the backend. Nothing is shown until sign-in completes.
- Optionally set an **Allowed email domains** list to restrict access to specific domains (e.g. `company.com`). Leave it empty to allow any user your identity provider authenticates.

!!! note
    **Sign in with SSO** is only selectable once single sign-on is configured. It reuses the **same identity-provider redirect URI as normal login** (`/auth/callback`), so **no extra provider configuration is needed** — if login works, portal SSO works.

Unpublishing a portal immediately revokes access in every mode.

### Best practice: limit who can reach a portal

A portal publishes data from your architecture repository, so decide who can reach it the same way as for Turbo EA itself (see [Network exposure](../getting-started/setup.md#network-exposure)).

- **Keep a portal with internal content on your internal network.** Let only approved corporate devices reach it, through your VPN or a zero-trust access gateway, with network rules in front of Turbo EA.
- **Choose Sign in with SSO for anything that is not meant for everyone.** Network rules and SSO add to each other; neither replaces the other.
- **Open a portal to the internet in Anyone with the link mode only for content you would publish on your website.** In that mode the link is the only protection: whoever has it can read the portal.

## Portal Access

Portals are accessed at:

```
https://your-turbo-ea-domain/portal/{slug}
```

For a **public** portal no login is required. For an **SSO-gated** portal, visitors are prompted to sign in first. In both cases visitors can browse the card list, search, and view card details — but only the properties you've enabled are shown.

On a **Card list** portal, the search box looks in the card name, and in the description while the **Description** row is switched on for the portal. A card's alias is not searched on a portal.

!!! note
    Portals are read-only. Visitors cannot edit, comment, or interact with cards. Comments and history are never exposed on portals. Stakeholders are shown only while the **Stakeholders** row is switched on, and then only as a role and a display name — never a user's id or email address.
