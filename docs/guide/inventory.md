# Inventory

The **Inventory** is the heart of Turbo EA. Here all **cards** (components) of the enterprise architecture are listed: applications, processes, business capabilities, organizations, providers, interfaces, and more.

![Inventory View with Filter Panel](../assets/img/en/23_inventory_filters.png)

## Inventory Screen Structure

### Left Filter Panel

The left sidebar panel allows you to **filter** cards by different criteria:

- **Search** — Free text search across card names, from the very first letter. Best matches come first: exact names, then names starting with what you typed, then names where it starts a word, then the rest. Every search box in Turbo EA orders results this way — the global search (**Ctrl+K** / **⌘K** — except inside decision or SoAW text you are editing, where the shortcut opens the [link dialog](grc.md#decision-text-links)), each card picker, the Risk Register, Decisions and published portals — unless you have chosen a sort of your own, which always wins. A card's **alias** and its description are matched too, so a card is found by the name your organisation actually uses for it — and an alias that matches exactly ranks as highly as a name that does
- **Types** — Filter by one or more card types, grouped by the architecture layer each type belongs to: Strategy & Transformation (Objective, Platform, Initiative), Business Architecture (Organization, Business Capability, Business Context, Business Process), Application & Data (Application, Interface, Data Object) and Technical Architecture (IT Component, Tech Category, Provider). A type your administrator places in a layer of its own gets its own heading after those four, and any type with no layer set is listed last under **Uncategorized**
- **Subtypes** — When a type is selected, filter further by subtype (e.g., Application → Business Application, Microservice, AI Agent, Deployment)
- **Approval Status** — Draft, Approved, Broken, or Rejected
- **Origin** — The channel each card was created through: **Web UI**, **MCP** (an AI assistant connected through the [MCP server](../admin/mcp.md)), **API** (a script or integration), **Extension** or **System** (a background job). Pick **MCP** to review everything an agent added. Cards created before Turbo EA recorded the channel match none of the options
- **Lifecycle** — Filter by lifecycle phase: Plan, Phase In, Active, Phase Out, End of Life
- **Data Quality** — Band filtering (multi-select): Complete (≥80%), Partial (40–79%), Minimal (below 40%). Same bands the [Data Quality report](reports.md#data-quality-report) charts, so clicking a bar segment there lands here.
- **Orphaned** — Only cards with no relation in either direction. Evaluated server-side, so it works with no card type selected.
- **Stale** — Only cards not updated in the last 90 days. Both mirror the [Data Quality report](reports.md#data-quality-report)'s KPI tiles, so clicking a tile there lands here.
- **End of life** — For the card types that track End of Life (Applications and IT Components by default; see [End of Life on other card types](../admin/eol.md#end-of-life-on-other-card-types)), filter by the support status Turbo EA resolves from the [EOL link](../admin/eol.md) on each card: End of Life, Approaching, Supported or Unknown. **(empty)** lists the cards with nothing recorded at all. The matching **End of life** column shows the date beside a status dot, and sorts and exports as a date.
- **Link type** — When a single hierarchical card type is selected and an administrator has defined [link types](../admin/metamodel.md) for it, filter by the type of link each card has to its parent — for example the subsidiaries that are *commercial* rather than *sales*. **(empty)** lists the cards whose link carries no type, and the top-level cards, since neither has one recorded. The matching **Link type** column shows the value as a coloured chip and is editable in grid edit mode.
- **Tags** — Filter by tags from any tag group
- **Stakeholders** — Keep the cards where a stakeholder role is held by one of the people you pick: one list per role, offering the people who hold that role on the cards of the selected card types (all loaded cards when no type is selected). Picks within one role match any of those people; picks in several roles must all match. **(empty)** lists the cards where nobody holds the role. With one card type selected you get that type's roles; with several types, or none, you get every role those types define, and a pick only ever lists cards of the types that have the role — "no Executive Sponsor" never lists the card types that have no such role, and neither does a person still recorded on a role their card's type no longer has. Changing the card type selection clears this filter, because each type has its own roles. A pick on a role the card types shown do not have — or any pick when the roles could not be loaded — stays listed as **not applied**, with a button to remove it; changing the card type selection clears it too. The filter is saved with a view
- **Relations** — Filter by related cards across relation types
- **Custom attributes** — Filter by values in custom fields (text search, select options)
- **Show archived only** — Toggle to view archived (soft-deleted) cards
- **Clear all** — Reset all active filters at once. To reset just one group, use the clear button that appears beside the group's count once something in it is selected — clearing **Types** also resets the filters that only apply to the selected type (subtypes, link types, end of life, attributes, relations and stakeholders).

> **Find cards with no value.** The Subtype, Lifecycle, Tags, Stakeholders, Relations, and single/multi-select custom attribute filters each include an **(empty)** option. Select it to list only the cards that have *no* value for that field — for example, every card with no lifecycle set. It can be combined with normal values (matching either) and across filters (matching all).

An **active filter count** badge shows how many filters are currently applied.

### Cell Actions

Right-click any cell in the grid (long-press on a touch device) to open a context menu of quick actions on whatever is under the cursor, similar to ServiceNow:

- **Preview card** — open the card the cell names in the side panel, without leaving the grid; the panel leaves the grid usable, so you can keep scrolling, filtering and clicking other rows while it is open, and close it with its close button; if a section holds edits you have not saved, the panel asks before discarding them when you preview another card, close the panel or leave the page
- **Show matching** — keep only the rows whose value equals the clicked cell's
- **Filter out** — hide the rows whose value equals the clicked cell's
- **Copy value** — copy the cell text to the clipboard
- **Clear column filter** — remove that column's filter (shown only while one is active)

On a multi-valued cell (tags, relations, stakeholders, multi-select attributes) the menu first lists the individual values, so you can filter on one of them or on the entire cell. **Preview card** appears on every cell that names a card — the **Name** column (the row's own card), the **Parent** column, and the relation columns — and when the cell names several cards it lists them the same way, so you pick the one to open. These filters land in the grid's own column filters and use the text the cell shows — the person's name in **Created by**, the label of a select field, the lifecycle phase as you read it: they combine with the sidebar filters, count into the **Clear filters** toolbar button, and persist with your view. The same menu is available on every grid in Turbo EA — Decisions, Risk Register, Compliance, and the admin grids. On the Resources grid, where filtering happens on the server, **Show matching** drives the sidebar filters directly, so it narrows the whole result set rather than just the page you are looking at. When the column has a matching filter in the left panel — card type, subtype, lifecycle, approval status, data quality, or a single-select or Yes/No attribute — **Show matching** selects that value in the panel instead of adding a column filter (for data quality, the band the score falls in), and **Clear column filter** clears it there. A panel filter works the same for everyone who opens your view, whatever their language. **Filter out** on those columns still adds a column filter.

![Inventory cell context menu](../assets/img/en/62_inventory_cell_menu.png)

### Columns Tab

The **Columns** tab in the side panel lets you choose which additional columns to display in the grid. Available columns change dynamically based on the selected card types:

- **Single type selected** — All attribute fields defined for that type are available, plus relation columns and metadata columns
- **Multiple types selected** — Only fields that are **common across all selected types** are available
- **No type selected** — The default, metadata and stakeholder columns are available; a hint says to select a single card type for its fields and relations

Columns are grouped into five categories:

| Category | Description |
|----------|-------------|
| **Default columns** | Always-on columns: Type, Name, Path, Description, Subtype, Lifecycle, Approval Status, Data Quality. Untick any of these to hide them from the grid — useful when tightening a saved view to just the columns you actually use. |
| **Metadata** | Created, Modified, Created by, Modified by, Created via, Modified via. **Modified** is when the card's content last changed — by a person or an integration, never when the system last recomputed a score — so you can filter it by date to find cards due for an owner review. **Created via** and **Modified via** show the channel behind the create and the last change: a chip for MCP, API, Extension and System, and the plain text *Web UI* for the web interface. A cell stays empty only for a change made before the channel was recorded. |
| **Attributes** | Custom fields defined in the metamodel (text, number, cost, date, select, etc.) |
| **Relations** | One column per relationship, named by its verb and the related card type — for example *uses IT Component* or *is supported by Application*. When two relation types connect the same card types, each gets its own column, and a relation type between cards of the same type (an Application that *sends data to* another) gets one column for each direction. Search the list by the verb or by the card type. |
| **Stakeholders** | One column per stakeholder role (e.g. *Stakeholders: Responsible*), showing the assigned users as chips. With one card type selected these are that type's roles; with several types selected, or none, there is one column per role any of those types defines, and its header tooltip names the card types that have it. A card whose type has no such role shows an empty cell that cannot be edited. In grid edit mode, double-click a cell to assign or remove users for that role directly from the grid (requires the *manage stakeholders* permission). Columns for several types are never switched on by default; a stakeholder column you tick is remembered across type selections, like every other column choice. |

The **Parent** column shows just the card directly above it in the hierarchy, where **Path** shows the whole chain. In grid edit mode, double-click a Parent cell to move the card somewhere else, or clear the field to move it to the top level. The column is editable only when the grid is filtered to a single card type that supports hierarchy. If a move is refused — because it would create a loop, collide with a same-named card under the target, or exceed the maximum capability depth — the reason appears at the bottom of the screen and the cell reverts.

The **Path** column shows the card's hierarchy breadcrumb (e.g. `North America / Sales / Inside Sales`) without including the card's own name, so you can keep both Name and Path on screen at once.

The **Logo** column shows each card's own logo, or its type icon where none has been set, so a landscape can be scanned by product mark rather than by name. It is offered only for card types that allow logos (out of the box, Application and IT Component), is switched off by default, and makes the rows taller while it is shown so the marks stay legible. If you may edit the card, hover its logo cell and click to upload, replace, choose a brand icon or remove the logo without leaving the grid — the same menu as on the card page. Logos are deliberately excluded from fill-down and Mass Edit: one mark per card, set on purpose.

The **Alias** column shows a card's other name — the internal one your organisation calls it by. It is switched off by default, since most landscapes carry none: turn it on in the **Columns** tab. It edits inline in grid edit mode and fills down like any other text column, and it travels with Excel export and import, so a list of aliases can be loaded in one pass.

Each category has a **Select all** checkbox to quickly toggle all columns in that group. A search field at the top lets you find specific columns by name. The badge on each section header shows how many columns from that group are currently visible.

When a card type is first selected, **all attribute, relation and stakeholder columns are enabled by default**. You can then uncheck columns you don't need. A **Reset** button at the bottom of the Columns tab restores the default column selection.

A **change indicator dot** appears on the Columns tab header when the column selection differs from the defaults. The same indicator appears on the **Filters** tab when any filters are active, making it easy to see at a glance which settings have been modified.

Your column selection, **column layout** (left-to-right order, widths, and pinned columns), active filters, and sort order are **automatically persisted** in your browser. When you return to the inventory page, your previous configuration is restored. Saved views (bookmarks) preserve this full layout too, so switching between views restores exactly the columns you had configured — and in the same arrangement, which matters when sharing an organized view with stakeholders.

**Column widths** are remembered per column. Drag a header's right edge to widen or narrow a column, or double-click that edge to fit the column to its content; the width then stays put when you switch card type, show or hide columns, turn on grid edit mode, reorder or freeze columns, and when you come back later. A saved view stores only the widths its author changed from a column's default: opening it applies those and leaves every other column at your own width. A view saved with an earlier version lists every column's width; opening it applies only the ones that differ from a column's default. **Reset** → **Reset widths** in the **Columns** tab (available once you have sized a column) returns every column to its default width.

### Main Table

The inventory uses an **AG Grid** data table with powerful features:

| Column | Description |
|--------|-------------|
| **Type** | Card type with color-coded icon |
| **Name** | Component name (click to open card detail). Each name cell has a 👁 eye icon — click it to open the card detail in a side panel without leaving the grid. Ctrl/Cmd-click the name to open the card in a new browser tab. |
| **Logo** | The card's own logo, or its type icon when it has none. Off by default — switch it on in the Columns tab; click a cell to change the logo |
| **Alias** | The card's other name. Off by default — switch it on in the Columns tab; matched by every search box |
| **Path** | Hierarchy breadcrumb up to the card's parent — empty for root cards |
| **Description** | Brief description — a web address in it is a clickable link |
| **Lifecycle** | Current lifecycle state |
| **Approval Status** | Review status badge |
| **Data Quality** | Completeness percentage with visual ring |
| **Relations** | One column per relationship, headed by its verb and the related card type (e.g. *uses IT Component*): the names of the cards linked through that relationship, listed alphabetically, with a clickable popover to add or remove relations of that relationship — cards already linked are hidden from its picker, except on a hierarchical type, where the picker shows the whole hierarchy as an indented tree and leaves those cards greyed out in place. The cell, and the relation filters and their counts, show only the relations in effect today by their own [lifecycle dates](card-details.md#when-a-relation-applies); the popover lists every relation of the cell, with a chip such as *Planned · from …* or *Ended …* on one that is not in effect, so a relation that merely ended is not added again. When the relation type tracks lifecycle, each relation in the popover also carries the clock that sets or edits its [dates](card-details.md#when-a-relation-applies). Saved views and column layouts from before relation columns were split by relationship open with the new columns in place of the old one |

**Table features:**

- **Sorting** — Click any column header to sort ascending/descending. A column sorts by the text it shows; **Lifecycle** sorts in phase order (Plan, Phase In, Active, Phase Out, End of Life)
- **Column filters** — Every column header has a filter, and it matches the text shown in the cell — names and labels, never internal codes — in every column, so typing a person's name into **Created by** finds the cards they created. **Data Quality** and percentage columns filter as numbers, on the figure shown. A column filter matches the text in your display language, so one saved in a shared view applies as typed: a colleague using another language may need to retype it, while the left panel's filters work in every language
- **Inline editing** — In grid edit mode, edit field values directly in the table
- **Fill down a column** — In grid edit mode, click a cell and drag the small square at its corner up or down to copy that value into every row you cover. Before anything is saved a confirmation tells you which column, which value and how many rows; if the server refuses a row, it is listed with the reason and a link, and the rows that did succeed stay saved. The gesture works with a finger as well as a mouse, and with the keyboard — focus the square, extend with the arrow keys, confirm with Enter. Only the rows currently on screen after your filters and sorting are filled — a row whose cell cannot be edited, such as a stakeholder column on a card whose type has no such role, is skipped and not counted — and the Name column is deliberately excluded so cards cannot end up sharing a name.
- **Multi-select** — Select multiple rows for bulk operations
- **Quick preview** — Use the eye icon next to any name to open the card detail in a side panel
- **Open in new tab** — Ctrl/Cmd-click a name to open the card in a new browser tab; main-nav links also support this
- **Column configuration** — Show, hide, and reorder columns (including the always-on default columns)
- **See the full text** — When a column is too narrow for a name, path, alias, description or other text value, hover the cell to see the whole of it in a tooltip. Widen the column if you need it on screen: its width is remembered (see above)
- **Freeze a column** — Hover a column header and click the pin icon to freeze that column to the left edge (the right edge in Arabic), so it stays in view while you scroll sideways. Click the pin again to release it. Every column also carries a pin in the **Columns** tab of the filter panel, so you can freeze one without hunting for its header. Your frozen columns are remembered per table, and the same control is available on every data table in Turbo EA (Risk Register, Decisions, Compliance findings, Users, Resources, Audit log, PPM Risk Management). Remembered column widths, **Reset** → **Reset widths** and the full text on hover work the same way on every data table too.
- **Reorder columns** — Drag a column header to move it, or open the **Column order** section at the top of the **Columns** tab and drag a row by its handle. That list *is* the table's order, so the two always agree, and frozen columns are grouped first because they always render at the leading edge — release a column's pin there if you want to move it out of that group. The handle also works with the keyboard (Space to pick a column up, arrow keys to move it, Space to drop it) and by touch, so the order can be changed on a phone. Your column order is remembered per table, on every data table in Turbo EA.

### Toolbar

- **Grid Edit** — Toggle inline editing mode to edit multiple cards in the table
- **Export** — Download data as an Excel (.xlsx) file
- **Import** — Bulk upload data from Excel files
- **+ Create** — Create a new card

![Create Card Dialog](../assets/img/en/22_create_card.png)

## How to Create a New Card

1. Click the **+ Create** button (blue, top right corner)
2. In the dialog that appears:
   - Select the **Type** of card (Application, Process, Objective, etc.)
   - Enter the **Name** of the component
   - Optionally, add a **Description**
3. Optionally, click **Suggest with AI** to generate a description automatically (see [AI Description Suggestions](#ai-description-suggestions) below)
4. Click **CREATE**

## Mass Edit { #mass-edit }

Tick two or more rows using the checkboxes in the first column, then click **Mass Edit** in the selection toolbar. The dialog applies a single change to every selected card.

The **Field** dropdown groups what you can change:

- **General** — approval status, subtype, tags, and parent
- **Attributes** — any editable field defined for the selected card type
- **Relations** — one entry per relation type and direction (for example *runs on → IT Component*)

![Mass Edit dialog](../assets/img/en/98_inventory_mass_edit.png)

Tags, relations and parent each offer an **add / remove** toggle, so you extend or trim existing values instead of replacing them.

When you **Add link** for a relation type that carries details — the flow direction between two applications, how an organization uses an application, the create / read / update / delete flags on a data object — the dialog also shows those fields. What you set is saved on every link added. Cards already linked to a chosen target get the details too, so running **Add link** again is how you update the details of existing links; a detail you leave empty is not changed.

The value control matches the field's type: a multi-select shows its options with checkboxes, a yes/no field a Yes / No list, a date field a date picker. Leaving the value empty — **None** on a yes/no field — clears the field on every selected card. Fields calculated by a formula, and cost fields you do not have permission to view, are not offered.

Setting the approval status to **Approved** applies the same checks as approving a single card (see [What can block approval](card-details.md#what-can-block-approval)). The cards that meet them are approved. For each card that does not, the dialog stays open and lists what blocked it: missing relations, missing tag groups, empty required fields or required built-in attributes, required stakeholder roles nobody holds, or a data quality score below the card type's minimum.

### Restructuring the hierarchy { #mass-edit-parent }

The **Parent** field appears once you have filtered the grid to a single card type that supports hierarchy. A card has exactly one parent, so this single field covers both directions of a restructuring:

- **Set parent** — choose a card of the same type; every selected card moves underneath it. This is how you make many cards the children of one parent.
- **Clear parent** — every selected card moves back to the top level.

Cards are moved one at a time, so a move that is not allowed blocks only that card. The dialog stays open and lists which cards were blocked and why. The usual reasons are:

- A card with the same name already sits under the target parent.
- The chosen parent is a descendant of one of the cards being moved, which would create a loop.
- The move would push a Business Capability beyond the maximum of five levels.

A card takes its own children with it when it moves, and approved cards drop back to **Broken** so the change is reviewed again.

## Grouping the Inventory { #group-by }

Click **Group by** in the toolbar (next to the item count) to organise the grid into collapsible groups. Lifecycle phase and approval status are always available; filtering the grid to a single card type also unlocks its subtype and every single-select attribute.

![Inventory grouped by TIME Model](../assets/img/en/98a_inventory_group_by.png)

- Cards without a value on the chosen field land in a **Not set** group at the top — the natural triage bucket for unclassified cards.
- Click a group header to collapse or expand it. The header shows the group's card count.
- Scroll into a long group and its header stays pinned just below the column headers, so you always know which group you are reading; the next group's header slides it aside as it arrives. It is the whole header, tick box included, so you can select a long group without scrolling back to its start.
- The header checkbox selects every card in the group, so reclassifying a batch is: expand **Not set**, tick the header, then [Mass Edit](#mass-edit) the value. There is deliberately no drag and drop — select and set works the same on desktop, tablet, and phone.
- Sorting applies within each group, and the grouping is remembered across reloads, stored in saved views, and shareable via the `group_by` URL parameter.

### Indenting children under parents { #group-by-parents }

Tick **Parent** at the top of the **Group by** menu to show cards as a tree: each parent first, its children indented beneath it. It works on its own (the whole grid becomes one tree) or on top of any grouping (each group becomes its own tree). The menu stays open when you tick it, so you can pick a grouping straight after.

![Inventory indented under parents](../assets/img/en/98c_inventory_group_by_parents.png)

- A card never leaves its own group. A child whose parent sits in another group, is hidden by a column filter, or is not loaded starts its own branch, with its missing ancestors shown in grey before its name (for example *SAP S/4HANA / SAP FI /* before the module's name). Group counts, the header checkbox and Mass Edit therefore always match what the group holds.
- Click the chevron before a parent's name to hide or show its branch. A collapsed parent still counts its hidden cards in the item count and the group header. Branches you collapse with the chevron are not remembered, and changing a column filter opens them all again; clearing the last column filter returns to the level you chose with the stepper.
- While the parent layer is on, a **−** / **+** pair next to the Group by button closes or opens the whole tree one level at a time. The level you choose is remembered across reloads, stored in saved views and shareable with `group_tree_level=<n>`; the level shown also follows what you open and close by hand.
- Sorting applies among siblings: parents are sorted, and each parent's children are sorted beneath it.
- The option is offered only when a card type in view has a hierarchy. It is remembered across reloads, stored in saved views, and can be shared with the `group_tree=1` URL parameter.
- **Export** follows the tree order and leaves out the cards inside collapsed branches, as it does for collapsed groups.

## AI Description Suggestions { #ai-description-suggestions }

Turbo EA can use **AI to generate a description** for any card. This works on both the Create Card dialog and existing card detail pages.

**How it works:**

1. Enter a card name and select a type
2. Click the **sparkle icon** in the card header, or the **Suggest with AI** button in the Create Card dialog
3. The system performs a **web search** for the item name (using type-aware context — e.g., "SAP S/4HANA software application"), then sends the results to an **LLM** to generate a concise, factual description
4. A suggestion panel appears with:
   - **Editable description** — review and modify the text before applying
   - **Confidence score** — indicates how certain the AI is (High / Medium / Low)
   - **Clickable source links** — the web pages the description was derived from
   - **Model name** — which LLM generated the suggestion
5. Click **Apply description** to save, or **Dismiss** to discard

**Key characteristics:**

- **Type-aware**: The AI understands the card type context. An "Application" search adds "software application", a "Provider" search adds "technology vendor", etc.
- **Privacy-first**: When using Ollama, the LLM runs locally — your data never leaves your infrastructure. Commercial providers (OpenAI, Google Gemini, Anthropic Claude, etc.) are also supported
- **Admin-controlled**: AI suggestions must be enabled by an administrator in [Settings > AI Suggestions](../admin/ai.md). Admins choose which card types show the suggestion button, configure the LLM provider, and select the web search provider
- **Permission-based**: Only users with the `ai.suggest` permission can use this feature (enabled by default for Admin, BPM Admin, and Member roles)

## Saved Views (Bookmarks)

You can save your current filter, column, and sort configuration as a **named view** for quick reuse.

### Creating a Saved View

1. Configure the inventory with your desired filters, columns, and sorting
2. Click the **bookmark** icon in the filter panel
3. Enter a **name** for the view
4. Choose the **visibility**:
   - **Private** — Only you can see it
   - **Shared** — Visible to specific users (with optional edit permissions)
   - **Public** — Visible to all users

### Using Saved Views

Saved views appear in the filter panel sidebar. Click any view to instantly apply its configuration. Views are organized into:

- **My Views** — Views you created
- **Shared with Me** — Views others shared with you
- **Public Views** — Views available to everyone

### Query views { #query-views }
<a id="mcp-views"></a>

A **query view** is a saved view whose filters are a **multi-hop query** — a chain of relations with conditions at each step, such as *Organizations that use an active Application which an Initiative with status On Track affects*. Several such queries can be stacked in one view and combined with **AND** and **OR** (see below). The view stores the query, not its results: it runs again every time the view is opened, so the list always reflects the current landscape.

![A query view in the inventory](../assets/img/en/98d_inventory_mcp_view.png)

**Building a query view.** In the **Views** tab of the filter sidebar, click **New query view** next to *Save current* (shown to anyone who may manage views). If any filter is active, the selected card type included, a confirmation asks before clearing them; **Cancel** on the draft puts them back. The strip above the grid opens as a query builder:

1. Click the start chip (*Choose a type*) and pick the card type the query starts from — the type it lists.
2. Click **+ relation** after the last card to add a hop. The menu lists each relation verb with the card type it leads to; a relation between cards of the same type is offered in both directions. Each query line is a single chain of up to three hops.
3. Click **+ condition** under any card to narrow it down: **Lifecycle**, **Subtype**, **Approval status**, **Data quality** (*Complete*, *Partial* or *Minimal*, the same bands as the sidebar filter), **End of life** (see below), **Tags**, **Specific cards**, or a select or yes/no field of that card type. For tags, a card matches when it has any of the chosen tags of a group, and it must match every group you add; only tag groups that apply to that card type are offered. **Specific cards** opens the card picker for cards of that type, and the step then matches only the cards you picked; for a hierarchical card type an **Include sub-cards** switch also matches the cards beneath each pick. A picked card you cannot see shows as *(hidden card)*.
4. Click **Save**. The usual save-view dialog opens for the name, visibility, sharing and OData setting. **Cancel** discards the query.

![Building a query view](../assets/img/en/98e_inventory_query_builder.png)

While you build, the grid filters live and the toolbar count shows how many cards match, so you can see the effect of each hop and condition before saving.

**Filtering on end of life.** The **End of life** condition is offered on a card type that tracks end of life — by default Application and IT Component; it follows the type's End of Life section in the metamodel. Its values are **End of Life**, **Approaching EOL**, **Supported**, **Unknown** and *(empty)* for cards with no end-of-life data. The status is the one the inventory's **End of life** column shows: it comes from the linked endoflife.date product or custom EOL product, or from an end-of-life date entered by hand, and it is independent of the card's lifecycle phase. The condition works on the start card and at any relation step, in AND and OR lines alike — for example *Applications that use an IT Component at End of Life*. While a query filters on it at the start card, the grid shows the End of life column so you can see why each card matched; the columns you chose are not changed. If endoflife.date cannot be reached and nothing is cached, linked cards read as *Unknown*, as they do in the End of life column.

The condition needs the permission to view end-of-life data (**View EOL data**, `eol.view`). Without it the condition is not offered, and opening, previewing or saving a view that uses it is refused with *This view filters on end-of-life status, which your role cannot see.*

**Filtering on a cost.** A condition on a cost field counts only for people whose role may see costs on that card type. For anyone else it narrows nothing, and the rest of the query still applies.

**Changing hops and conditions.** Click a hop's verb chip for its menu: **has no** turns the hop into a requirement that the card has **no** such relation, and **Remove this hop** removes it together with every hop after it. Click a condition chip to change its values, or its **×** to remove it.

**Combining queries with AND and OR.** A view can hold several query lines stacked on top of each other. Each line is a complete query — start card, relations and conditions — built exactly like the single query above. Lines are grouped:

- **AND** adds a line to the same group: a card is listed only when it matches **every** line of the group. An AND line starts from the same card type as its group, shown as a fixed chip, and the group's first line cannot change its card type while it has AND lines.
- **OR** starts a new group below an **OR** divider: its results are **added** to the list. A new group may start from another card type, so one view can list, for example, Applications and Organizations together. When a view lists several card types, the grid shows the columns those types have in common.

In edit mode a circled **plus** under each group asks **AND** or **OR**: AND adds a line to that group, OR opens a new group after it. The **×** at the end of a line removes it; it is shown when the view has more than one line.

For example, the demo view *Active apps on aging tech, and the organizations using apps* has an Application group of two lines — an active Application that uses an IT Component in phase-out or end of life, **AND** an Application that is affected by an Initiative — **OR** an Organization that uses an Application. The list shows the Applications that meet both lines, together with every Organization that uses an Application.

![Combining queries with AND and OR](../assets/img/en/98f_inventory_query_stack.png)

A view holds at most **six** query lines, **twelve** relations over all its lines, and **three** relations in depth on each line. The lines of an AND group meet on their start card only: the IT Component of one line and the Initiative of the other can be different cards. Two requirements on the **same** card in the middle of a line — say, the same IT Component must be offered by a Provider **and** belong to a Tech Category — cannot be built in the query builder; an AI assistant can write such a query through the [MCP server](../admin/mcp.md#multi-hop-card-queries), and the strip then shows it.

**Editing a saved query view.** When a query view is open, the strip shows its path: the card types as chips, joined by the relation verb that links each step (for example *Organization → uses Application → is affected by Initiative*), with each card's conditions underneath. A view with several lines shows the same stack, with its AND markers and OR dividers, without the editing controls. If you own the view or have edit rights on it, a **pencil** in the strip switches it to the same builder; **Save** updates the view. The **×** button (*Leave this view*) returns to the normal inventory. **Save Current View** while a query view is open saves a new query view with the same query.

**Folding the strip.** The chevron at the start of the strip folds the query lines into its title row, which then shows only the view's name and how many lines it has, leaving more room for the grid; click it again to unfold them. The inventory remembers your choice for the next view you open. A view with many lines, in the strip or in the builder, keeps them in an area of limited height that scrolls on its own, so the grid below always keeps its room and the pencil, **×**, **Save** and **Cancel** stay in reach.

#### Seeing the cards behind a match { #query-view-matches }

A query view lists only the first card of its query. To see which cards further along the chain made a row match, click their card type in the query string. In *Organizations that use an Application that uses an IT Component at or near end of life*, click **Application** and a column lists, for each Organization, the Applications through which it matches; click **IT Component** and another column lists the qualifying IT Components. Click the card type again to remove its column.

![A query view with its matched columns](../assets/img/en/98g_inventory_query_matches.png)

- **How a switch looks.** A card type you can click shows a pointer and the tooltip *Show these in a column*. Once its column is on, the chip is filled in the card type's colour and carries a small column icon; its tooltip reads *Hide the column*.
- **Which card types are switches.** Every card type after the first of its line. The first card type of a line is not one, because its cards are the rows, and neither is a card type behind **has no**, which stands for a missing relation. In a view with several lines, the card types of every line are switches; with **OR**, a row shows cards only for the lines it matches. The switches are not available while you edit the query, and the columns are hidden until you save or cancel.
- **Where the column appears.** Right after **Name**, titled with the card type and *matched* — for example *Application · matched* — so it is not mistaken for a relation column such as *uses Application*, which lists every Application related that way. When two steps have the same card type, the titles are numbered. Hover the title to see the path the column follows.
- **What a cell shows.** The names of the matching cards, separated by semicolons; hover the cell for the full list. A cell lists at most **100** names; a longer list ends with *…* and its tooltip says that the first 100 are shown. You can sort and filter the column like a text column, and **Export current view** includes it.
- **Every card along the chain, not who leads to whom.** A row lists every matching card at that step: all the qualifying Applications of the Organization and all the qualifying IT Components of those Applications. It does not show which IT Component belongs to which Application. To list the IT Components themselves, one per row, write the query starting from IT Component instead.
- **Saved with the view.** The columns you switch on are saved with the view (the **pencil** in the Views list, then **Update**), so they are back when you open it again. Editing the query keeps a column while its step is still there, and removes it when you remove that step or change its card type.

You only see cards you are allowed to see: a card hidden from you is never named in a cell, and a row that matches only through hidden cards is not listed.

The demo view *Organizations on applications with components at or near end of life* opens with both columns on.

**Views created by an AI assistant.** An assistant connected through the [MCP server](../admin/mcp.md) can create query views too. Such a view shows an **MCP** chip and a *Created via MCP* note in its strip, and a robot badge in the Views list; it is edited like any other query view. In the Views list every query view carries a small query-view badge (a cube; the robot badge when an assistant created it) and its compact path (*Organization › uses Application › is affected by Initiative*) as its second line; a stacked view reads *… AND … OR …*. When the view has conditions, their number follows the path (*… › is affected by Initiative · 2 conditions*).

**Opening a view by link.** When an assistant saves a view it returns a link of the form `/inventory?view=<view id>`; opening it applies the saved view directly. The same link works for any saved view you can see.

**OData.** A query view's OData feed returns the same cards as the inventory: the query is applied to the feed as well. The feed is ordered by the view's sort when that is a built-in column (such as name, type or last change), and by name otherwise.

For the query grammar, its limits and the MCP tools (`query_cards`, `list_inventory_views`, `save_inventory_view`, `list_tag_groups`), see [Multi-hop card queries](../admin/mcp.md#multi-hop-card-queries).

## Excel Import / Export { #excel-import }

Inventory exports and imports use a **multi-sheet Excel workbook** that round-trips your landscape — cards across any number of types plus the relations between them — without ever requiring you to copy a UUID.

### Workbook layout

A single export produces:

- **One sheet per card type** present in the export (Application, Business Capability, IT Component, …). Each sheet carries the type's core columns, its custom `attr_<field_key>` columns, its lifecycle columns, its `rel:<relation_type_key>` relation columns, and its `stakeholder:<role_key>` stakeholder columns.
- **A `Relations` sheet** carrying the **values** relations hold — one row per relation whose type has values to set.

The division is simple, and it has no exceptions: **a card sheet says which cards are linked; the `Relations` sheet says what those links hold.** Every relation type gets a `rel:` column on the card sheet of the type it starts from, whether or not it carries values.
- **A `_Meta` sheet** carrying the workbook format version. The importer reads it to detect older formats and prints a banner.

### Identifying cards (no GUIDs needed)

Cards are matched by **name** when unambiguous within their type, otherwise by their full **`parent_path`**. A relation cell can list `NexaCore ERP` directly when only one Application has that name; if two do, the cell needs `Sales / Customer Mgmt / CRM` (the same path format the `parent_path` column uses on the card sheets, with `\` and `/` escapes for names that contain those characters).

The same precedence drives card-update matching: rows with a UUID in the `id` column update that card; rows without an `id` are matched by `(type, parent_path, name)`; rows that don't match anything become new cards.

The import compares the file with the whole inventory, not with what the grid shows, so the grid's filter, search or view does not change which cards are detected as existing. An archived card is matched by its `id` like any other and stays archived; the preview warns when the file changes one.

#### Sibling-name uniqueness

Because cards are identified by name + path, **two cards of the same type cannot share both a parent and a name**. New cards that would create such a collision are rejected at creation time (in the Create Card dialog, in the inline rename, and during spreadsheet import). Cards already in the database that share a name with a sibling — from earlier seed data or imports — are left untouched; you can edit any of their fields, but renaming one back into the collision (or creating a third) is blocked. The check is case- and whitespace-insensitive to match the importer's resolver. When the Create Card dialog rejects a duplicate, the warning names the existing card and includes a **View existing card** link that takes you straight to it.

### Inline relation cells

On every card sheet, `rel:<relation_type_key>` columns let you express outgoing relations as **semicolon-separated** target references:

```text
rel:supports     →  NexaCore ERP; BillingApp; Salesforce
rel:depends_on   →  Sales / Customer Mgmt / CRM
```

Semicolons (not commas) separate targets because card names commonly contain `,` (e.g. `Acme, Inc.`). Inside a name, `/` and `\` must be escaped as `\/` and `\\`, and a `;` as `\;` — the importer reads the cell with the same rules as `parent_path`, so a name like `SAP S/4HANA` is written as `SAP S\/4HANA`. The exporter does this for you automatically, and an escaped reference is always exact. A hand-typed cell may leave the `/` unescaped: `SAP S/4HANA` is first read as a path (a card *4HANA* under *SAP S*), and when no card sits at that path it is read as one name, which resolves when exactly one card of the type has it.

There is one column per relation type that starts from the sheet's card type — **all of them**, including types that carry values. Targets are listed alphabetically, so re-exporting an unchanged landscape gives you a byte-identical file and a real edit is the only thing that shows up in a diff.

Cells are **declarative**: the set of targets in the cell becomes the complete set of outgoing relations of that type from that source after import. **Removing a target from the list drops that relation**; emptying the cell drops them all. Omitting the column entirely (no `rel:supports` column at all) leaves existing relations untouched — so deleting columns you don't care about before re-importing is safe.

A comma is never a separator in a workbook exported by Turbo EA (it carries a `_Meta` sheet), so a cell holding one target such as `This is X, it does Y` stays one target. A sheet without `_Meta` (built by hand, or exported before 1.23) may still separate targets with commas: a cell containing any `;` is semicolon-separated, and a cell without one is read as a single target when the whole cell names a card, and as comma-separated otherwise.

The `tags` column follows the same rule: `Group: Tag` entries separated by `; ` (for example `Vendor: Acme, Inc.; Region: EU`), with a `;` inside a tag name written as `\;`. Workbooks exported before 2.156.1 separated tags with commas and still import as before.

#### Finding a relation type's key

The name after `rel:` is the relation type's **key**, not its verb. You can read it in **Admin > Metamodel > Relations**: open the relation type's edit dialog, which shows the key under its two card types. The `rel:` column headers of any export list the keys too. A custom relation type works exactly like a built-in one.

Links are created and removed only in the `rel:` column on the sheet of the card type the relation **starts from**. A `rel:` column placed on the sheet of the card type it points to is ignored, and the import preview names the sheet it belongs on. A relation type without values has no rows on the `Relations` sheet, since there is nothing to fill in there. Where the `Relations` sheet does need a `relation_type`, enter the key; if you type a verb instead, the preview tells you the key to use.

### Stakeholder cells

On every card sheet, `stakeholder:<role_key>` columns carry the users assigned to each stakeholder role, as **semicolon-separated email addresses** (the same convention as LeanIX's `subscriptions:<RoleType>` export columns):

```text
stakeholder:responsible  →  ada@corp.com; bob@corp.com
stakeholder:observer     →  carol@corp.com
```

!!! note "Sheets exported before role keys became camelCase"
    Stakeholder role keys use the same camelCase convention as every other metamodel key. A sheet exported before that change carries headers such as `stakeholder:technical_application_owner`; those still import — the header is matched to its camelCase role when no role matches literally. Newly exported sheets use the camelCase form.


The **email address is the only accepted user reference** — display names can collide, so they are never used for matching. A `Name <email>` entry is tolerated in hand-authored files (the bracketed email is used); a bare display name produces a warning and is skipped.

Like relation cells, stakeholder cells are **declarative per role**: the users listed in the cell become the complete assignment set for that role after import. Removing a user from the list unassigns them; emptying the cell clears the role; omitting the column entirely leaves that role's assignments untouched. Entries that don't match any user produce a warning and are skipped — they never block the import.

**Lifecycle date cells** — the `lifecycle_<phase>` columns (`lifecycle_plan`, `lifecycle_phaseIn`, `lifecycle_active`, `lifecycle_phaseOut`, `lifecycle_endOfLife`) follow the same rule, one date per column: **emptying a cell removes that date** from the card, and omitting the column entirely leaves that date untouched. Plain value cells work the other way round: an empty description, subtype, alias, external ID, parent label or attribute (`attr_<field>`) cell leaves the stored value unchanged; clear those on the card or in the Inventory grid instead.

### Relations sheet

A relation can carry values of its own — a *Usage Type* on an `Organization` → `Application` link, an annual cost on an `Application` → `IT Component` link, or a free-text description. A `rel:` cell on a card sheet is a list of card names with nowhere to put them, so those values live on the `Relations` sheet, one row per relation:

| relation_type | source_type | source_ref | target_type | target_ref | attr_usageType | description |
|---------------|-------------|------------|-------------|------------|----------------|-------------|
| relOrgToApp   | Organization | EMEA Sales | Application | Salesforce | user  | |
| relOrgToApp   | Organization | Sales & Marketing | Application | Salesforce | owner | Primary tenant |

The sheet holds the relations whose type actually has values to set — the others have nothing to fill in and live entirely on the card sheets. Relations pointing *at* an exported card are included, so an Application export can still edit the *Usage Type* on the organizations using it; `source_ref` and `target_ref` say which way round each row goes. The `attr_<field>` columns are those of the relation types in this workbook, not every one defined in the instance. Rows are sorted by source card, then relation type, then target.

**This sheet only sets values. It never creates or removes a relation** — that is the card sheet's job:

- **Deleting a row deletes nothing.** Trim the sheet down to the rows you care about and import it; the relations you removed from the file are untouched.
- Editing a row's values replaces what that relation holds.
- A row naming two cards that aren't linked has no values to set, so it's reported in the preview and skipped. Link them in the `rel:` column on the card sheet — you can do both in the same import, and the relation is created with its values in one go.

!!! note "Workbooks exported before this change"
    Older workbooks carry an `action` column. It is no longer needed and is ignored; a row with `action = delete` is reported and skipped rather than appearing to work. The import banner tells you when a file predates the current format.

If a card sheet and the `Relations` sheet contradict each other — a card removed from a `rel:` cell while its values row is left in place — the **removal wins**, and the import preview says so.

### Importing

Click **Import** in the toolbar, drop the workbook, and review the preview before applying. The preview shows:

![Import Cards dialog](../assets/img/en/98b_inventory_import.png)

- **Cards to create / update** — same as before
- **Relations to add / remove** — every relation operation queued by the workbook
- **Errors and warnings** — including ambiguous relation targets (with candidate paths so you can disambiguate)

Errors block the apply. Warnings (e.g. unknown tag, format version mismatch) don't.

### Exporting

Click **Export** in the toolbar and choose one of two options:

- **Export all fields** — the full, re-importable workbook described below. The current grid filter determines the contents:
    - **Single-type filter active** → one card sheet for that type, plus the `Relations` sheet, plus `_Meta`.
    - **No filter or multi-type filter** → one sheet per type present, plus the `Relations` sheet, plus `_Meta`. The workbook is fully editable and can be re-imported without losing per-type attributes.
- **Export current view** — a flat, single-sheet snapshot that mirrors exactly what's on screen: only the **visible columns**, in their current **left-to-right order**, with the displayed column headers, for the **filtered rows**. Use this to share an organized view with stakeholders. This format carries no card IDs and only the columns you chose, so it is **not suitable for re-import** — use *Export all fields* when you intend to edit and re-import. If relation columns are still loading, the export waits for them, so they can never come out blank.

An Excel cell holds at most 32,767 characters. When a value is longer — a very long description, or one card with around a thousand relations of one type — the export stops and names the card and the column instead of writing a broken file.

### Round-trip tips

- Edit the workbook in Excel, save as `.xlsx`, re-import. Cards land via `(type, parent_path, name)` matching even if you didn't keep the `id` column.
- Renaming a card breaks the name-based match. Keep the `id` column populated when you plan to rename and re-import in the same workbook.
- New cards that reference each other (parent-child or relation source-target) work in either order — the server topologically sorts before applying.
- **Only `name` and `type` are required to create a card.** Fields marked *required* in the metamodel (including on Provider or any other type) don't block the import — the card is still created, and any gaps are reflected in its data-quality score rather than causing a silent skip.
- **A `/` in a card's own `name` column needs no escaping.** Escaping (`\/` for a slash, `\\` for a backslash) is only needed when you *reference* that card from a `parent_path`, `rel:<key>`, `source_ref`, or `target_ref` cell, where `/` is the path separator — and even there an unescaped `/` is read as part of the name when no card sits at the path it spells.
