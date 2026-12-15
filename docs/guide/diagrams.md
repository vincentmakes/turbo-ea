# Diagrams

The **Diagrams** module lets you create **visual architecture diagrams** using an embedded [DrawIO](https://www.drawio.com/) editor — fully integrated with your card inventory. Drag cards onto the canvas, connect them with relations, drill into hierarchies, and recolor by any attribute — the diagram stays in sync with your EA data.

![Diagrams Gallery](../assets/img/en/16_diagrams.png)

## Diagram Gallery

The gallery lists every diagram as a compact card with a thumbnail, name, author, and the number of cards it references. **Create**, **Open**, **Edit details**, organise, or **Delete** any diagram. Deleting a diagram also removes it from every decision it was attached to (see [Linking diagrams to decisions](#linking-diagrams-to-decisions)).

### Finding diagrams

- **Filter sidebar** — the left rail narrows the gallery to **All diagrams**, **Created by me**, or your **Favorites**. Collapse it to a slim rail with the chevron; on small screens the **Filters** button opens it as a slide-in panel.
- **Search** — the search box matches a diagram's name, its author, and the names of the cards drawn inside it, so you can find a diagram by what it contains.
- **Sort** — order by recently updated, recently created, or name.
- **Favorites** — click the star on any card to add it to your personal favorites; the **Favorites** filter then shows them all.

### Groups

Organize related diagrams into **groups** — shared, workspace-wide labels. A diagram can belong to several groups at once. In card view the gallery shows each group as a collapsible heading, with anything unassigned under **Ungrouped**.

- Use **Manage groups** in the sidebar to create, rename, recolour, or delete groups.
- Use **Add to groups…** from a diagram's menu to place it in one or more groups (you can create a new group inline).
- Selecting a group in the sidebar filters the gallery to just that group.


## The Diagram Editor

Opening a diagram launches the full-screen DrawIO editor in a same-origin iframe. The native DrawIO toolbar is available for shapes, connectors, text, and layout — every Turbo EA action is exposed via the right-click context menu, the toolbar Sync button, and the chevron overlay that sits on top of each card.

![Diagram editor with cards coloured by business criticality](../assets/img/en/99_diagram_editor.png)

### Inserting cards

Use the **Insert Cards** dialog (opened from the toolbar or the right-click menu) to add cards to the canvas:

- Type **chips with live counts** on the left rail filter the results.
- Search by name on the right rail; each row carries a checkbox. Narrow the filter to a single hierarchical type and the list becomes an indented tree, so you can find a card by its branch.
- Ticked cards appear as chips above the list and stay picked while you change the filter or the search — remove one with its ×.
- **Select all shown** ticks everything the current filter leaves on screen; **Insert selected** adds the picked cards to the canvas in a grid.

The same dialog opens in single-select mode for **Change Linked Card** and **Link to Existing Card**.

In the standard notation, each card on the canvas shows its **card-type icon** as a small white glyph in the top-left corner, next to the type colour — so a card's type is conveyed by both icon and colour. This matches the icons used across the app and improves readability for colour-blind users. The icon appears on cards inserted from now on. To add icons to cards already on an older diagram, click **Apply card-type icons** in the editor toolbar. A card that carries its own **logo** shows that instead, with the card-type icon kept as a small badge in its corner — so the shape says both which product it is and what kind of card. Logos appear when the diagram opens and refresh when one is changed; a card with no logo, and every card of a type where an administrator has switched logos off, is drawn exactly as before. A **Card logos** tick in the same menu turns them off if you want an unadorned diagram; it is on by default.

### Right-click actions

- **Synced cards**: *Open Card*, *Change Linked Card*, *Unlink Card*, *Remove from diagram*.
- **Plain shapes / unlinked cells**: *Link to Existing Card*, *Convert to Card* (keeps the shape's geometry, turns it into a pending card seeded with the shape's label), *Convert to Container* (turns the shape into a swimlane so other cards can be nested inside).

### The Expand menu

Every synced card carries a small chevron overlay. Clicking it opens a menu with three sections, each populated in one round-trip:

- **Show Dependency** — neighbours via outgoing or incoming relations, grouped by relation type with counts. Each row is a checkbox; commit with **Insert (N)**.
- **Drill-Down** — turns the current card into a swimlane container with its `parent_id` children nested inside. Pick which children to include or *Drill into all*.
- **Roll-Up** — wraps the current card + selected siblings (cards sharing the same `parent_id`) inside a new parent container.

Rows with count = 0 are greyed out, and neighbours / children already on the canvas are skipped automatically.

An expanded card shows a `−` overlay to collapse it again. Collapsing removes the expanded cards from the canvas, so Turbo EA asks for confirmation first if you have moved or restyled any of them; expanding again puts them back exactly where you left them.

A card or relation you remove from the canvas while a card is expanded stays hidden when you expand that card again — until you reload the page. A card that is leaving something out this way shows an orange `!` in its top-left corner: click it to forget what you removed, and the next expansion brings everything back.

### Hierarchy on the canvas

Containers correspond to a card's `parent_id`:

- **Dragging a card into** a same-type container opens *"Add «child» as a child of «parent»?"*. **Yes** queues a hierarchy change; **No** snaps the card back.
- **Dragging a card out** of a container prompts to detach (set `parent_id = null`).
- **Cross-type drops** snap back silently — the hierarchy is restricted to cards of the same type.
- All confirmed moves land in the **Hierarchy Changes** bucket in the Sync drawer with *Apply* and *Discard* actions.

### Removing cards from the diagram

Deleting a card from the canvas is treated as a **visual-only** gesture — *"I don't want to see this here"*. The card stays in inventory; its connected relation-edges silently disappear with it. Hand-drawn arrows that aren't registered EA relations are never auto-removed. **Archival is a job for the Inventory page**, not the diagram.

### Edge deletions

Removing an edge that carries a real relation opens *"Delete the relation between SOURCE and TARGET?"*:

- **Yes** queues the deletion in the Sync drawer; **Sync All** issues the backend `DELETE /relations/{id}`.
- **No** restores the edge in place (style and endpoints preserved).

### View perspectives

The **Color by** dropdown in the toolbar recolors the cards on the canvas:

- **Card colors** (default) — each card uses its card-type color.
- **Approval status** — recolors by `approved` / `pending` / `broken`.
- **Field values** — tick a single-select field under any card type on the canvas. **Several card types can each carry one rule at the same time** — Applications by criticality *and* IT Components by hosting model. A card type you give no rule keeps the colour it already has, including a fill you set by hand; only a card whose own rule finds no value turns grey. Ticking a second field within one card type replaces the first, because a card has one fill.

A floating legend in the bottom-left shows one scale per active rule. Field rules and **Approval status** are alternatives rather than layers: choosing one clears the other. Untick every rule and the canvas returns to card colors. The choice is saved with the diagram. The same legend is shown when the diagram is opened in view mode and on its published or embedded link, so readers can tell what the colours mean.

![Diagram in view mode with its colour legend](../assets/img/en/99b_diagram_viewer_legend.png)

#### Show on card

A second toolbar button, **Show on card**, chooses **what each shape says**. Tick the **card type**, the **subtype**, the **alias** (shown as an *Alias:* line, only on cards that have one), or any attribute from the card types currently on the canvas, and each shape gains small detail lines under its name. Fields are listed under the card type they belong to, with any field several of those types share grouped under **Shared**. It is a separate button from **Color by** so that neither list has to be scrolled past to reach the other. **Clear all** empties every tick at once.

Every selection is drawn on the shape, and the shape **grows to hold it**. Two rows fit in a card as it stands, so nothing moves until you tick a third; from there each card gets a little taller per selection and shrinks back when you untick one. A card you have resized by hand keeps your height: it only gains or gives back the room a row needs.

These lines are saved with the diagram, so every reader — including anyone opening a published link — sees the same shapes. Cards pulled onto the canvas by **Expand** carry the same rows as any other card and grow the same way. Cards tiled inside a **Drill-Down** or **Roll-Up** container show what fits in their slot: growing one would push it over the row beneath. The container's own title bar, though, grows to hold its rows — and its contents move down with it — so turning a card into a container never costs you what it was saying.

The **Create diagram** button on the [Dependencies report](reports.md#dependencies-report) carries its own card-display settings across, so a diagram generated from a report opens showing exactly the rows the report showed — all of them, even the ones the report itself had no room to draw.


### How relation edges are drawn

Every Turbo EA relation looks the same on the canvas however it got there — drawn by hand with the relation picker, or pulled in from the inventory with the **+** / Expand menu:

- **One neutral dark-grey line**, not the colour of the card at the other end. An edge *is* a relation; tinting it by card type only restates what the node already says.
- **An arrowhead on the target end**, so the direction reads at a glance without reading the verb. Pull in a relation that points *at* the card you expanded and the arrowhead sits on the other end.
- **The verb reads in the arrow's direction.** Since the arrowhead marks the relation's target, the label always completes the sentence *tail → verb → head*. That means a link reads the same whichever card you expanded from: expand an Organization and you see *uses*; expand one of its Applications and the organisations coming back still read *uses*, with the arrow pointing the other way.
- **A dashed line** while the relation is still pending, turning solid once it has been pushed to the inventory.

#### Provider and consumer

Some relations carry a **flow direction** — most importantly the link between an Application and an Interface, where one application *provides* the interface and others *consume* it. Set it in the relation dialog when you draw the link (or from the card's Relations section afterwards), and the arrowhead follows the data rather than the relation:

| Flow direction | Arrowhead |
|---|---|
| **Provider** (source → target) | points at the Interface |
| **Consumer** (target → source) | points back at the Application |
| **Bidirectional** | arrowheads at both ends |

This matches what the [Layered Dependency View](reports.md) already draws, so a diagram and a dependency report agree. Links where the flow direction was never set keep the plain relation-direction arrow — the information has to be in the model before a diagram can show it.

### Hiding relation labels

Every relation edge carries its verb — *provides*, *consumes*, *supports*. On a dense landscape that quickly becomes more noise than information, so the **⋮** overflow menu offers **Hide relation labels** (and **Show relation labels** to bring them back).

On a diagram in [ArchiMate notation](#archimate-notation) the setting applies to the relations that are not drawn as ArchiMate relationships; the ones that are never show a verb.

This is display-only: the relation itself is untouched, so hiding is free to undo. The setting is saved with the diagram, so the read-only viewer, any [published diagram](#sharing-a-diagram-outside-turbo-ea) and PNG/SVG exports all match what you arranged. Edges you draw afterwards follow the current setting. Annotation edges you labelled yourself are left alone — only Turbo EA relation edges are affected.

### ArchiMate® notation {: #archimate-notation }

A diagram can be drawn in Turbo EA's **standard** notation — the coloured, iconed cards and grey arrows described above — or in **ArchiMate notation**, where cards are drawn as ArchiMate 4 shapes and relations as ArchiMate relationship lines. The notation belongs to each diagram, so a team can keep both kinds side by side.

**Choosing it.** The **New Diagram** dialog has a **Notation** select (**Standard** or **ArchiMate®**). A new diagram starts in standard notation unless you choose **ArchiMate®**, and the choice is saved with the diagram. The [Layered Dependency View](reports.md#archimate-notation) can also be shown in ArchiMate notation on screen, from its **View options** menu.

**What an ArchiMate-notation diagram draws:**

- **Cards as ArchiMate elements.** Each card is drawn as the element its card type — or its subtype — is mapped to in the [metamodel](../admin/metamodel.md#archimate-mapping): an Application as an Application Component, an Organization as a Business Actor, a Hardware IT Component as a Device, and so on. The card's name, its link to the inventory and its **Show on card** lines work as on any other card.
- **Layer colours.** Each shape is filled with its ArchiMate layer's colour — the colours DrawIO's ArchiMate 4 library uses, so a card matches a shape dragged in from that library — whatever colour the card type has elsewhere in Turbo EA.
- **Relations as ArchiMate relationships.** A relation whose type is mapped is drawn as that relationship, with its own line and arrowhead (Serving, Realization, Assignment, Access, Flow, Triggering, …), pointing the way the ArchiMate relationship runs. A relation whose type is mapped to Flow — Application to Interface, by default — points the way its flow direction says (provider or consumer), as in the standard notation.
- **No verb on ArchiMate lines.** A line drawn as an ArchiMate relationship shows no verb: the line itself says what the relation is. A line that is not drawn as an ArchiMate relationship — usually because its relation type has no ArchiMate mapping — keeps the standard arrow and its verb, and **Hide relation labels** still hides those.
- **Half opacity for what is not yet synced.** Several ArchiMate shapes and lines are dashed by definition, so a card or relation that has not been pushed to the inventory yet is drawn at half opacity instead of dashed.
- **The ArchiMate library in DrawIO.** DrawIO's shape panel also opens its ArchiMate 4 library, so you can drag in elements that have no card type in Turbo EA — a Junction, a Requirement — as plain shapes. This does not change the libraries you have chosen for your other diagrams.

**Converting an existing diagram.** Open the **⋮** (**More actions**) menu in the editor and choose **Apply ArchiMate notation** — or, on an ArchiMate diagram, **Apply standard notation**. A dialog says what will change; nothing happens until you click **Apply**. Turbo EA first loads the cards and relations on the canvas from the inventory; if that fails, it says so and changes nothing. Then, in one step:

- **To ArchiMate notation**, every card whose card type (or subtype) has an element is redrawn as that element. A **fill colour you chose by hand on those cards is replaced** by the layer colour, and **card logos are removed** from them. Relation lines whose type has a relationship are redrawn as that relationship and lose their verb.
- **To standard notation**, every card drawn as an ArchiMate element goes back to a standard card in its card-type colour and icon — again replacing a hand-chosen fill — and card logos come back if the diagram shows them. Relation lines go back to standard arrows, and their verbs come back unless the diagram hides relation labels.
- **Left alone:** containers (they keep their look; the cards inside them are converted), shapes not linked to a card, cards you have turned into another shape (an ellipse, a cloud, …), card positions and sizes, text size and style, the routing and waypoints of lines, relation lines whose type has no ArchiMate relationship (including any arrowheads or dashes you set on them; only their verb follows the diagram's label setting), cards whose type an administrator has hidden, and — when applying or updating ArchiMate notation — lines whose type is hidden. These stay exactly as they are, and the message says how many cards and lines had to be left as they were.

The redrawing is **one undo step**: a single Ctrl+Z (Cmd+Z on a Mac) puts every shape and line back as it was. To switch the diagram itself back to the other notation, run the opposite action from the same menu. A message tells you how many cards and how many relation lines were redrawn. Save the diagram to keep the change.

**Updating an ArchiMate diagram.** On an ArchiMate diagram the same menu also offers **Update ArchiMate shapes and lines**. It redraws the cards and relation lines to the current mapping, in one undo step like the conversion: cards and lines that already match stay exactly as they are, a card whose type has since lost its element goes back to a standard card, and a line whose relation type has lost its relationship goes back to a standard arrow with its verb. As with the conversion, a fill chosen by hand on an ArchiMate card is replaced; everything the notation does not draw is kept.

**Limits:**

- Card logos and card-type icons are not shown on ArchiMate shapes — the shape says what kind of thing the card is — so **Apply card-type icons** is unavailable on an ArchiMate diagram (the menu says why under the entry).
- A card type (or relation type) with no ArchiMate mapping keeps the standard shape (or arrow) on an ArchiMate diagram. An administrator can map it in the metamodel.
- Changing a mapping or a card type colour later does not repaint diagrams that are already drawn. Run **Update ArchiMate shapes and lines** to bring an ArchiMate diagram up to date with the mapping.
- The [Layered Dependency View](reports.md#dependencies-report) and the reports stay in Turbo EA's own notation. A diagram made from the view with its **Create diagram** button can be created in either notation.

ArchiMate® is a registered trademark of The Open Group.

### Sync drawer

The **Sync** button in the toolbar opens the side drawer with everything queued for the next sync:

- **New Cards** — shapes converted to pending cards, ready to be pushed to inventory.
- **New Relations** — edges drawn between cards, ready to be created in inventory.
- **Removed Relations** — relation-edges deleted from the canvas, queued for `DELETE /relations/{id}`. *Keep in inventory* re-inserts the edge.
- **Hierarchy Changes** — confirmed drag-into / drag-out container moves, queued as `parent_id` updates.
- **Inventory Changed** — changes made in the inventory since the diagram was saved, ready to be pulled back into the canvas. Each row offers the matching action, and **Accept all** resolves every row at once:
    - a **renamed** card — *Accept update* rewrites the cell label;
    - a **deleted** or **archived** card — *Remove from diagram* takes the cell (and its edges) off the canvas;
    - a **deleted relation** — *Remove edge from diagram* takes the stale edge off the canvas;
    - a relation whose **flow direction** changed — *Accept update* moves the arrowhead to match the inventory.

![Sync drawer in the diagram editor](../assets/img/en/99a_diagram_sync_drawer.png)

Turbo EA **checks for inventory changes automatically every time you open a diagram** — a blue badge on the toolbar Sync button counts the changes awaiting review. Nothing is applied without your confirmation; the badge only invites you into the drawer. The **Check updates** button in the drawer re-runs the same check on demand.

The toolbar Sync button shows a pulsing "N unsynced" pill whenever pending work exists. Leaving the tab with unsynced changes triggers a browser warning, and the canvas autosaves to local storage every five seconds so an accidental refresh can be restored on reopen.

### Version history {: #version-history }

Every save that changes the canvas is kept as a version of the diagram — the whole file, every page, together with its colour view, the fields shown on cards and its notation. The **last 20 versions** are kept; when a save makes a 21st, the oldest goes. Changing only the name, the description or the linked cards does not make a version. Neither does changing only the colour view or the fields shown on cards, but that state is not lost: the next save or restore first keeps it as a version of its own, with no name next to it. Saves made by an AI assistant through the [MCP server](../admin/mcp.md) are versions too, and show an **MCP** chip.

Open it from **Version history** in the editor's **More actions** (⋮) menu, or from the **Version history** button in the toolbar of the diagram's view mode. Each version shows when it was saved, by whom, how many pages it has, and a marker for the **Current** version (none while the diagram holds a change that is not a version yet, such as a new colour view), a restore (**Restored from version N**) and, for a diagram drawn before version history existed, the canvas as it was then (**Before version history**).

![Version history of a diagram](../assets/img/en/99c_diagram_version_history.png)

- **Preview** opens the version read-only in the same viewer as view mode. Use the page controls at the bottom to move between its pages.
- **Restore** puts the version back, every page included, after you confirm. The canvas you had is not lost: it stays in the list, and the restore is recorded as a new version, so a restore can be undone by restoring the version before it. The diagram's name, description, linked cards and sharing settings are not changed.

When you restore from the editor, the editor reloads with the restored file. Changes you had not saved in the editor are discarded; the confirmation warns you when there are any.

Version history needs the permission to edit diagrams (`diagrams.manage`). A deleted diagram takes its versions with it, and versions are not part of a [workspace transfer](../admin/workspace-transfer.md).

### Linking diagrams to cards

Diagrams can be linked to **any card** from the card's **Resources** tab (see [Card Details](card-details.md#resources-tab)). When linked to an **Initiative** card, the diagram also appears in the [EA Delivery](delivery.md) module alongside SoAW documents.

### Linking diagrams to decisions

A diagram can also be attached to an architecture decision, from the **Diagrams** section of the decision's editor (see [Diagrams on a decision](grc.md#decision-diagrams)). The decision shows the diagram as it is now, so editing the diagram changes what the decision shows, even on a signed decision; deleting the diagram removes it from every decision it was attached to.

## Sharing a diagram outside Turbo EA

A diagram can be published as a **read-only link that opens without signing in**, so it can be embedded in a wiki page such as Confluence.

Open the diagram's **⋮** menu in the gallery and choose **Share / embed…**. Publishing requires the *Publish diagrams* permission, which is separate from the permission to edit them — an administrator grants it deliberately.

The dialog gives you two choices and two strings to copy:

- **Anyone with the link** — no sign-in. Treat the link like a password: anyone it is forwarded to can view the diagram.
- **Only people who sign in** — visitors authenticate with your identity provider, optionally restricted to named email domains. No Turbo EA account is created for them. Inside an embed, the sign-in opens in a small pop-up window, and Turbo EA must be served over HTTPS for the session to hold inside the frame; visitors sign in once per site the diagram is embedded in.

The published page shows the picture only. It is pannable and zoomable, but there is no click-through to card details, and the card identifiers behind the shapes are stripped before the diagram leaves the server. Turning publishing off takes effect immediately, including for anyone already viewing. Re-publishing later restores the same link, so URLs already pasted into a wiki keep working.

!!! warning "Embedding needs one administrator step"
    For security, no other website may place Turbo EA in a frame unless an administrator says so. Set `TURBO_EA_EMBED_ALLOWED_ORIGINS` in `.env` to the sites allowed to embed diagrams and restart the stack:

    ```dotenv
    TURBO_EA_EMBED_ALLOWED_ORIGINS=https://yourcompany.atlassian.net
    ```

    Until that is set, published links still work when opened directly — they just cannot be framed by another site.

### Embedding in Confluence

1. Publish the diagram and copy the **Embed code** from the Share dialog.
2. Ask an administrator to add your Confluence base URL to `TURBO_EA_EMBED_ALLOWED_ORIGINS`.
3. In Confluence, insert an **HTML** macro (or *Iframe* / *HTML include*, depending on what your instance allows) and paste the embed code.

If your Confluence does not allow HTML macros, paste the plain **Link** instead — it opens the same view in a new tab.

!!! note "Sign-in inside an embed"
    A diagram published for *Only people who sign in* shows a **Sign in** button inside the embed. It opens your identity provider in a small pop-up window, and the diagram appears once that window closes. Three things can get in the way: Turbo EA must be served over **HTTPS** (browsers only keep the cross-site session an embed needs on a secure origin); the embedding page must allow pop-ups from its frames (a sandboxed frame without `allow-popups` blocks both the pop-up and the fallback link); and in Safari, use the **Open the diagram in a new tab** link the gate offers. Separately, Chrome refuses to load an embed from a private-network address (an internal IP or hostname) into a public page such as Confluence Cloud — publish the instance on a public HTTPS hostname, or embed it from a wiki on the same network.
