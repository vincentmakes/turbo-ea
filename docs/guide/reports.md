# Reports

Turbo EA includes a powerful **visual reporting** module that allows analyzing the enterprise architecture from different perspectives. All reports can be [saved for reuse](saved-reports.md) with their current filters and display settings.

![Available Reports Menu](../assets/img/en/09_reports_menu.png)

## Costs in Reports { #costs-in-reports }

A report shows a card's costs only to people who may see them on the card itself: users whose role holds `costs.view`, and the holders of a [stakeholder role](../admin/metamodel.md) that shows costs. For everyone else the cost fields of cards and relations are left out of the Dependencies and Matrix reports, the capability heatmap, the Process Map and the BPM matrices; a total counts only the costs you may see, and filtering by a cost has no effect.

## Portfolio Report

![Portfolio Report](../assets/img/en/10_report_portfolio.png)

The **Portfolio Report** (**Reports → Application Portfolio**) shows your applications as coloured chips, grouped into boxes. Two choices in the toolbar drive it:

- **Group by** — any single-select or yes/no field of the card type (e.g. Business Criticality, TIME Model), or a related card type (e.g. Organization, Business Capability). Each value becomes a box with a count and a bar showing its colour mix; applications with no value land in a *Not assigned to any …* box.
- **Color apps by** — any select, multi-select or yes/no field (e.g. TIME Model), or *No color*.

Next to them sit a **Search** box, the collapsible filters (**Related By**, **Tags**, **Fields**, **Relation Subtypes**), the column picker and the **Chart view** / **Table view** toggle, which lists the same cards as a sortable table.

**Colouring and filtering by yes/no and multi-select fields** — Every select, multi-select and yes/no field of the card type can colour the cards and filter them — here, in the Flexible Portfolio, in the [Capability Map](#capability-map) (*Color Apps By*), in the [Lifecycle Report](#lifecycle-report)'s date-range view and in a diagram's *Color by* menu. A yes/no field shows as **Yes** and **No**, a card carrying several values of a multi-select field is shown as **Multiple**, and an option an administrator left without a colour gets a colour of its own in the legend instead of the grey of *Not set*. Yes/no fields can also group the cards — here, in the [Cost Report](#cost-report)'s table and in the [Inventory](inventory.md); a multi-select field cannot, because a card with two values would belong to two groups.

**Filtering by subtype** — When the card type has subtypes, the **Fields** filter row starts with a **Subtype** filter. Pick one or more subtypes, or *(empty)* for the cards that have none. The filter is saved with the report and carried over by **View in inventory**.

A typical use: group by **Business Criticality** and colour by **TIME Model**. Critical applications marked *Migrate* are your first modernisation priorities, and administrative applications marked *Eliminate* or *Migrate* are your retirement and consolidation candidates. The [EA Beginner's Guide](../beginners-guide/your-first-analysis.md) shows how to derive TIME Model from the suitability ratings with a calculation.

### AI Portfolio Insights

When AI is configured and portfolio insights are enabled by an admin, the portfolio report shows an **AI Insights** button. Clicking it sends a summary of your current view to the AI provider, which returns strategic insights about concentration risks, modernisation opportunities, lifecycle concerns, and portfolio balance. The insights panel is collapsible and can be regenerated after changing filters or grouping.

### From report to inventory

Clicking a group opens a drawer listing that group's cards. Its **View in inventory** button opens the Inventory on that exact slice. When the report is grouped by one of the card type's own fields, the inventory arrives grouped by the same field with the clicked group expanded and every other group collapsed (counts stay visible), and the report's search, subtype, attribute, relation, tag and Stakeholders filters are carried over — ready for a select-all and [mass edit](inventory.md#mass-edit). Relation subtype filters, text, number and date conditions and the timeline date are not carried, and neither is a Stakeholders pick when you may not see who is assigned to cards. When grouping by a related card type (such as Organization), the inventory instead arrives filtered to that related card. The button is hidden while *Nested groups* is active: a rolled-up subtree has no single inventory filter.

### Collapsing the filters

The **Filters** row folds away: click its header to hide the filter controls and give the chart the vertical space back. The setting is remembered with the rest of the report's configuration, so a report reopens the way you left it. While collapsed the header still shows how many filters are active, and **Clear all** stays reachable — a folded section never hides the fact that the data is filtered.

### Filtering by stakeholders {: #stakeholder-filter }

The **Stakeholders** row filters cards by who holds a stakeholder role on them, for example "Executive Sponsor is Anna, Ben or Carla". It has one select per role of the card type (the first two are shown, the rest behind a **+N more** chip); each lists the people who hold that role on at least one card in the report. Pick several people to keep the cards where any of them holds the role, or **(empty)** to keep the cards where nobody holds it. Picks in different roles must all match. The row is only shown to people allowed to see who is assigned to a card, and it always reads today's assignments, also when the Portfolio report is moved back or forward in time with the timeline. A person picked in a saved report who no longer holds the role stays in the select, so the pick can be seen and removed. A saved report's or shared link's Stakeholders filter is ignored for a reader without the permission to see who is assigned to cards; if that reader saves the report, the filter stays in it.

### Adding fields to filter on {: #add-filter }

The **Fields** row shows the card type's select and yes/no fields. An administrator can switch a section of fields off with **Hidden from filters** in the [Card Layout editor](../admin/metamodel.md#card-layout-editor), which is useful when a type has many fields that are rarely filtered on. Those fields are not shown, but they are not gone: the dashed **Add filter** chip at the end of the row opens a list of every field the row does not show yet, grouped by section. Type in its search box to find a field by its own name or by its section's name; the best matches come first. Use the arrow keys and Enter, or click a field, to add it to the row.

- An added field gets a small **×** button. It removes the row and clears the values picked in it.
- **Clear all** clears the values, but keeps the fields you added, so you can pick new values straight away.
- The added fields are remembered with the report: they come back when you reopen it and are stored in a saved report. **Reset to defaults** and picking another card type return the row to the type's default fields.
- A field that holds a value is always shown, even from a hidden section, so a saved report never filters on something you cannot see.
- The chip is only shown when there is a field left to add.

**Add filter** also lists the type's text, number and date fields, which are never shown by default. Each kind gets its own control:

| Field type | Control | Keeps the cards… |
|-----------|---------|------------------|
| Text, multi-line text, URL | a search box | whose value contains what you type, ignoring upper and lower case |
| Number, percentage, cost | a **from** and a **to** box | whose value lies between the two numbers, both included; leave one empty for "at least" or "at most" |
| Date | a **from** and a **to** date | whose date lies between the two days, both included; leave one empty for "on or after" or "on or before" |

A card with no value in that field does not match a text, number or date filter. The report narrows as you type; a date applies once you leave its box. These filters are counted in the header, named in a print or export header (for example *Code: contains "ORG-12"*), cleared by **Clear all** and saved with the report like any other.

Cost fields are offered only to people who may see costs. A saved report or a shared link that carries a cost filter narrows nothing for someone without that permission, and the filter is not shown or counted for them. **View in inventory** in the Portfolio report leaves text, number and date filters out, as it does relation subtypes, because the inventory has no equivalent for them.

The Portfolio, Flexible Portfolio, Capability Map and Lifecycle reports, the [PPM board](ppm.md) and the web portal filter dialog all offer **Add filter**.

### Time travel

The timeline slider carries the same transition instruments as the [Dependencies Report](#dependencies-report): marks on every date an application goes live (blue) or retires (red), pills naming the changing applications while the slider stands on a mark, arrow buttons that step from change to change, and chips summarising the transformation while you look forward ("+4 arriving · −7 retiring" — also included in print and export headers). Clicking a mark or a pill spotlights the applications that change there — the rest of the view dims while they pulse, and an application already gone at the selected date is revealed just for the pulse, then hidden again.

A relation's own [lifecycle dates](card-details.md#when-a-relation-applies) count too. Wherever an application is placed or filtered by a related card — grouping by organisation or capability, relation filters, colour by a relation value, the table's group column — only the relations in effect at the selected date are read. An application an organisation starts using in 2027 sits under that organisation from 2027 onwards, and stays in the report under its other groups before then. While the report is grouped by a related card, the timeline is also marked where those relations start (blue) or end (red), counted as relations rather than as applications.

## Flexible Portfolio

![Flexible Portfolio — Data Object portfolio grouped by Application, coloured by Data Sensitivity](../assets/img/en/57_report_flexible_portfolio.png)

The **Flexible Portfolio** uses the same controls as the Application Portfolio but adds a **Card type** picker at the top of the toolbar. Use it to analyse a portfolio of Business Capabilities, Initiatives, IT Components, or any other visible card type with the same grouping, colouring, and filter experience.

The screenshot above shows a typical use case: pick **Data Object** as the card type, **Group by → Application** to see which apps own which data, and **Color by → Data Sensitivity** to surface where confidential data lives at a glance.

Switching the card type clears the group-by, colour-by, and filter selections (they reference field keys that don't exist on the new type) and the report re-loads with the fields, relations, and tags applicable to the chosen type. The report shares the same permission as the Application Portfolio (`reports.portfolio`) and saves independently of it.

### Relation subtypes

When a card's relations carry a "type" value — for example the **Usage Type** (Owner / User / Stakeholder) on Organization→Application relations, or the **Support Type** on Application→Business Capability relations — you can colour the cards by that value and filter on it. **Group the report by the related card type** to use them (e.g. *Group by → Organization* to unlock *Usage Type*): the subtype then appears under a **Relation Subtypes** group in the *Color by* dropdown and as its own filter row. Because each card is shown under one related card, it is coloured by *that* relation — an application that is a *User* of one organisation shows as User there, even if it is owned by another.

### Including sub-cards

When a related card type has a hierarchy (such as Business Capability or Organization), the **Related By** row carries an **Include sub-cards** switch. Turn it on and a pick also covers everything beneath it: choosing a parent capability then matches the cards linked to any of its sub-capabilities, and parents with no direct link of their own can be picked too. The switch is saved with the report, and the [Lifecycle Report](#lifecycle-report) offers it too. While it widens a pick, the group drawer's **View in inventory** button is hidden, because the inventory filters on direct links only.

### Nested groups

When grouping by a related card type that supports hierarchy (such as Business Capability or Organization), a **Nested groups** toggle appears next to the *Group by* selector. Enable it to render the groups as boxes within boxes following the related type's parent/child hierarchy — like the Capability Map. A **Display Depth** selector controls how many levels are expanded: each card appears under its deepest visible group, and groups below the depth limit roll their cards up into the closest visible ancestor. Branches that contain no cards are hidden.

### Choosing the column count

The card grid in the **Portfolio**, **Flexible Portfolio**, **Capability Map** and **Process Map** reports has a **column picker** in the toolbar — three buttons for one, two or three columns. Pick fewer columns when the cards are dense and you want them wide enough to read; pick three to see more of the landscape at once. The choice is remembered per report, travels with a [saved report](saved-reports.md), and is used when you print or export. Narrow screens still fall back to one or two columns on their own. The choice cascades downward: each level below the first gets one column fewer, so picking one column puts level 2 three across and level 3 two across, while picking three keeps everything below it stacked full width. A level still folds down to fewer columns when a card is genuinely too narrow for them.

## Capability Map

Clicking a capability opens a side panel listing every application in its subtree. On a bottom-level capability the panel offers **View in inventory**, which lands on the applications linked to it.


![Business Capability Map](../assets/img/en/11_capability_map.png)

The **Capability Map** shows a hierarchical **heatmap** of the organization's business capabilities. Each block represents a capability, with:

- **Hierarchy** — Main capabilities contain their sub-capabilities
- **Heatmap coloring** — Blocks are colored based on a selected metric (e.g., number of supporting applications, average data quality, or risk level)
- **Click to explore** — Click any capability to drill down into its details and supporting applications

**Scoping to specific capabilities** — By default the map draws every capability. Use the capability chip in the toolbar to open a picker and select one or more capabilities; the map then shows only those and everything beneath them. Sub-capabilities are included automatically, so picking a top-level capability gives you its whole branch. **Display Depth** counts from the capabilities you selected, so *Level 2* always means two tiers below what you are looking at. The scope is stored with the report, so a saved report reopens on the same branch.

**Time travel** — The timeline slider carries the same transition instruments as the [Dependencies Report](#dependencies-report): marks on every date an application goes live (blue) or retires (red), pills naming the changing applications while the slider stands on a mark, arrow buttons that step from change to change, and chips summarising the transformation while you look forward (also included in print and export headers). Clicking a mark or a pill spotlights the change: with **Show Applications** on, the changing application chips pulse while the rest dim, and an application already gone at the selected date is revealed just for the pulse; with it off, the spotlight falls on the capability boxes containing the changing applications — blue where they only arrive, red where they only retire, purple where both happen. An application sits under a capability only while the relation linking the two is in effect at the selected date, by the relation's own [lifecycle dates](card-details.md#when-a-relation-applies): an application that starts supporting a capability in 2027 appears under it from 2027, and one whose link has ended leaves it, even though the application itself is still live. The counts and costs follow — **Split equally** shares an application's cost only between the capabilities it supports at that date — and a link starting or ending is marked on the timeline as a relation, not as an application.

**Total Cost attribution** — With the **Total Cost** metric, an application supporting several capabilities counts in full on each of them (**Full**) or is divided equally among them (**Split equally**). Sub-capabilities roll up into their parents without counting an application twice. The **Attribution** select appears beside the Heatmap Metric only for Total Cost and is saved with the report.

**Collapsing the filters** — The **Application Filters** row folds away; click its header to reclaim the space. The state is saved with the report, the active-filter count stays visible on the collapsed header, and **Clear all** remains reachable without expanding first.

## Lifecycle Report

![Lifecycle Report](../assets/img/en/12_lifecycle.png)

The **Lifecycle Report** shows a **timeline visualization** of when technology components were introduced and when they are planned to be retired. Critical for:

- **Retirement planning** — See which components are approaching end-of-life
- **Investment planning** — Identify gaps where new technology is needed
- **Migration coordination** — Visualize overlapping phase-in and phase-out periods

Components are displayed as horizontal bars spanning their lifecycle phases: Plan, Phase In, Active, Phase Out, and End of Life.

**Relation lifecycles** — When a card has relations that carry their own dates (see [When a relation applies](card-details.md#when-a-relation-applies)), a chevron and a count appear beside its name. Click the chevron to list those relations beneath the card: each row is led by the other card's name, with the relation's verb under it, and draws the relation's own phases as a slimmer bar on the same time axis — planned relations ahead of today, ended ones greyed out. Clicking a relation row opens the other card. The button in the header of the name column opens or folds every card at once; cards are folded by default, and which ones you opened is saved with the report. This works on *All types* as well as with one card type picked, and a card with no dates of its own is listed when it has dated relations, so you can see, for example, from when each organisation uses an application. In the table view each card with dated relations has the same chevron, and the opened relations appear as rows of their own, with the other card's type, whether the relation is *In effect*, *Planned* or *Ended* today, and its five dates. Prints and slide exports show the rows that are open; the Excel export of the table view lists each one as *other card · verb* under its card. The number beside a card's name counts its dated relations — hover it for the full sentence. Relation rows are not shown in the date-range view. Only relations whose other card you may see are listed.

![Lifecycle report with dated relations listed beneath their cards](../assets/img/en/105_lifecycle_relations.png)

**Scoping to specific cards** — Once you have picked a card type, the chip beside it opens a picker: select one or more cards and the timeline shows only those and everything beneath them in the hierarchy. Sub-cards are included automatically. The chip stays disabled while the type selector is on *All types*, because a scope needs one hierarchy to work from.

**Filtering** — Once a card type is picked, the report offers the same **Filters** row as the [Flexible Portfolio](#flexible-portfolio): related cards (with *Include sub-cards*), [Stakeholders](#stakeholder-filter), tags, the card's subtype and its select fields, and relation subtypes, plus a search box. Different filters combine (a card must match all of them), while the values picked within one filter are alternatives. A caption shows how many cards match, and **Clear all** removes every filter while keeping the fields you [added to the row](#add-filter). The filters are saved with the report and named one by one in the header of a print or export, so the audience knows what the timeline covers. A saved report's or shared link's Stakeholders filter is ignored for a reader without the permission to see who is assigned to cards; if that reader saves the report, the filter stays in it. For example, pick your operational capabilities with *Include sub-cards* on and the tag *Internally Developed* to review only the in-house applications behind core operations — an expense tool such as Concur stays in the inventory but leaves this view. On *All types* the filters are unavailable, because they read one card type's fields, relations and tags.

**Sorting** — The **Sort by** menu orders the timeline and the table alike: by name, type, subtype, current phase, any phase date (Plan, Phase In, Active, Phase Out, End of Life) or one of the card type's single-select fields such as Business Criticality, which follows the order of the field's options rather than the alphabet. In the date-range view it offers the start date, the end date and the colour field instead. The arrow beside it switches between ascending and descending, and cards without a value always come last, whichever the direction. Clicking a column header in the table sorts the same way. The sort is saved with the report, and any sort other than by name appears in the export header.

## Dependencies Report

![Dependencies Report](../assets/img/en/13_dependencies.png)

The **Dependencies Report** visualizes **connections between components** as a network graph. Nodes represent cards and edges represent relations. Features:

- **Depth control** — Limit how many hops from the center node to display (BFS depth limiting)
- **Type filtering** — Show only specific card types, and in the [Layered Dependency View](#layered-dependency-view) hide whole card types or relation types
- **Interactive exploration** — Click any node to recenter the graph on that card
- **Impact analysis** — Understand the blast radius of changes to a specific component
- **Time travel** — Once you have centred on a card (or switched to the table view), drag the timeline slider to see the landscape as it stands on any date. Cards that have not gone live yet are hidden — a card enters the landscape on its **Active** date, so one whose Active date is still ahead, or that has none at all, stays out of the default view. Cards that **arrive** between today and a future date are simply part of the landscape there — they carry a purple outline and no badge, because time travel shows the state as it will be. **Retired** cards stay on the diagram — faded and badged *RETIRED* — at any date after their retirement, so a transformation shows what it removes as well as what it leaves. The **Persist retired cards** switch in the toolbar hides them to show only the cards alive on the selected date. Its mirror, **Preview planned cards**, shows cards that have not started yet — ghosted and badged *UPCOMING* — at any date before their start, so even a past or present view can preview what is coming. The timeline is marked with every date on which cards on the displayed diagram go live (blue) or retire (red); click a mark to jump the slider to that change and spotlight the cards involved — the canvas dims for a moment while they pulse in the mark's colour, and a retiring card hidden by **Persist retired cards** is revealed just for the pulse, then hidden again. You can also step from change to change with the arrows beside the slider — each step spotlights the cards at that change exactly as clicking its mark does. While the slider stands on a mark, the cards it counts are named as pills below the marks, grouped behind a **+** for the ones going live and a **−** for the ones retiring — each pill carries its card type's colour, and clicking one spotlights just that card. Each mark is blue where cards only go live, red where they only retire and purple where it does both. Where changes fall close together the timeline merges them into one mark, drawn wider and labelled with the range it covers; a card that goes live and retires inside that range is named on both sides. The arrows treat a merged mark as a single stop, so one press moves clear of everything it covers rather than stepping through the dates behind it. Standing on a merged mark shows the landscape as of the **end** of its range — everything it covers has happened — and the date beside the slider names that range rather than a single day. While looking forward, chips above the slider summarise the transformation (+4 arriving · −7 retiring). Relations into retired cards render as dashed red — the dependencies the transformation severs — and while you stand on a mark, the cards retiring there stay on the diagram — ghosted and badged *RETIRED* — even with **Persist retired cards** off. The cards that stay put are marked where their connections change: a red broken-link icon where a neighbour retires here, a blue one where a neighbour goes live here, and both when both happen. The mark carries them: step away and they clear, so a single retirement no longer marks its neighbours at every later date. The slider applies to every view, and the date is saved with the report.

    A relation with its own [lifecycle dates](card-details.md#when-a-relation-applies) decides whether the **card** it leads to is part of the view, seen from the card you centred on. A card the view reaches only through relations that are not in effect at the selected date is treated exactly like a card that is itself planned or retired there: reached only through relations that have not started yet (or that have a Plan or Phase In date but no Active date, and so have never started), it is an upcoming card — hidden unless **Preview planned cards** is on, then ghosted and badged *UPCOMING*; reached only through relations that have ended — on or after their End of Life date — it is a retired card, hidden unless **Persist retired cards** is on, then ghosted and badged *RETIRED*. A card reached through at least one relation in effect is simply there, and a relation with no dates is always in effect. The principle is relative to the centred card: an application an organisation will only start using in 2027 is hidden from that organisation's view today, yet stays visible from any card it is related to in effect today. Cards further out — the neighbours of an expanded card — are no more present than the card they are reached through, in both the Layered Dependency View and the tree. The line to a ghosted card is drawn faded, in its own colour (violet for not started yet, grey for ended) and with a dash of its own; hovering it says *Planned · from …* or *Ended …*. On the timeline, a relation that brings a card into the view marks that card **going live** at its start date — named in the mark's pills, *UPCOMING* before it — and the end of the last relation reaching a card marks the card **retiring**; while you stand on that mark the card stays on the diagram, ghosted and badged *RETIRED*, even with **Persist retired cards** off, and leaves when you step away. Only a relation starting or ending between two cards that both stay in the view is counted as a relation rather than a card, and gives those two cards the gained or lost connection icon at that mark.

The card you centre on decides how much you see, so the picker lists each type's best-connected cards first. A capability is usually the most revealing choice: it is the only card type that reaches the objectives above it and the applications below it in a single hop. The picker lists **every card in the inventory** — archived cards aside — whatever date the timeline is standing on: it is where you choose what to look at, and the slider is hidden at this stage, so a card that has already retired, or that has not gone live yet, is still yours to centre on. Cards that have reached **End of Life as of today** (not as of the timeline date) carry a *RETIRED* badge with their end-of-life date; the **Hide end-of-life** switch beside the type chips filters them out. Once you have centred on a card, the toolbar's **Center on** drop-down lets you move to another one: that list is **alphabetical**, because by then you know the card you are after — the two orders differ on purpose.

### Layered Dependency View

![Layered Dependency View](../assets/img/en/13b_dependencies_c4.png)

Toggle to the **Layered Dependency View** using the view-mode buttons in the toolbar. This is Turbo EA's house notation for showing dependencies between cards across the four EA layers — inspired by ArchiMate's layering and the C4 Model's "good defaults" philosophy, but distinct from both. It can also be drawn in [ArchiMate notation](#archimate-notation) from the **View options** menu. The same view is reused on the Card Detail page (showing the card's immediate dependency neighbourhood) and in the [TurboLens Architect](turbolens.md#architecture-ai) wizard, so dependencies look the same everywhere.

**Reading the diagram**

- **Layered swim lanes** — Cards are grouped by architectural layer (Strategy & Transformation, Business Architecture, Application & Data, Technical Architecture) inside dashed boundary rectangles, in fixed order.
- **Type-coloured nodes with icons** — Each node is coloured by its card type and shows the card-type icon in its top-left corner, so types are recognisable at a glance even without colour.
- **Directional labelled edges** — Edges follow the metamodel relation direction (source → target) and carry the relation's forward label (e.g. *uses*, *supports*, *runs on*). When a relation is qualified with a value (such as a Support Type of *Leading*), it appears in brackets after the label — for example *supports [Leading]*.
- **Proposed cards** — In the TurboLens Architect wizard, not-yet-committed cards have a dashed border and a green **NEW** badge.

**Exploring and navigating**

- **Pan, zoom, minimap** — Drag the canvas to pan, scroll to zoom, and use the minimap to navigate large diagrams.
- **Click to inspect** — Click any node to open the card detail side panel.
- **Recenter** — Shift+click or long-press a card to center the diagram on it; the toolbar's **Back to card picker**, **Previous card**, and **Next card** buttons step through your navigation history.
- **Highlight mode** — Hover a card to highlight its connections; on touch devices, turn on **Highlight mode** in the controls panel to tap-highlight instead.
- **Expand mode** — Turn on **Expand mode** in the controls panel, then click a card to reveal all of its relations on demand. The card the diagram is centred on carries a double border in its card type's colour, and each card you expand carries a thinner one, so your bearings stay visible as the diagram grows.
- **Reveal parent / Reveal children** — Two targeted alternatives to Expand mode. Turn on **Reveal parent** (up-arrow) or **Reveal children** (down-arrow) in the controls panel, then click a card to add just its hierarchy parent or its direct children to the diagram. Revealed cards stay on the diagram — so you can layer parents and children together — and clear when you re-center or reset the view.
- **No center card required** — On the Dependencies report the Layered Dependency View shows all cards matching the current type filter, so you don't have to pick a starting card first.

**Customising the view** (from the toolbar)

- **Show on card** — A dedicated toolbar button (the eye glyph) lists everything a card can say as **tickboxes**: the **type** label, the **subtype**, the **alias** (only on cards that have one), a **lifecycle-status dot**, and every **attribute field** in play, each filed under the card type it belongs to. The first two ticked lines render on the card itself, in the order the menu lists them — the type label counts as one of the two — and the full set appears in the hover tooltip. A badge on the button counts what is currently shown. Choices are remembered between visits and travel with **Create diagram**: a DrawIO diagram generated from this report opens showing the same rows, picked from the same menu — all of them there, since a diagram shape grows to fit while a report node cannot. On a phone the list opens as a full-screen sheet. **Clear all** empties every tick at once.
- **Filter the view** — The funnel button opens one menu that decides what the diagram draws at all, in two sections. A badge on the button counts everything currently hidden in both. On a phone the menu opens as a full-screen sheet holding both sections. Choices are remembered between visits.
    - **Card types** lists every card type on the diagram with how many cards of it are there. Untick one to take its cards, and every relation touching them, off the view — useful when you want to read how applications depend on IT components without the capabilities that come with them. The card you are centered on is always shown, whatever its type.
    - **Relation types**, below it, lists every relation type drawn on the diagram, named by its verb and the two card types it joins (for example *uses · Application → IT Component*), with how many lines of it are there. Untick one to take its lines off the view — useful when you want to read only how applications run on IT components, without the capabilities they support. A card that was connected to the card you are centered on only through the lines you hid leaves the view too, together with anything it alone connected; a card still connected to the centred card through relation types you kept stays, and a card that was not connected to it in the first place (for example because the **Card types** section hid the card in between) is left as it is. The card you are centered on is always shown. The section only appears when the diagram has lines on it.

    In both sections a hidden entry stays in the list so you can bring it back, the section header counts what that section hides, and the section's own **Show all** restores everything in that section without touching the other. Each section counts what is on the view before its own filter applies, so a count can be higher than what is drawn — hiding a relation type can take away cards that **Card types** still counts, and a line whose card leaves the view with them is still counted under its relation type. The menu belongs to the Layered Dependency View, so it applies wherever the view appears: this report, the card's Dependencies section, the TurboLens Architect wizard and a saved TurboLens assessment, and any extension page that embeds the view. The tree and table views of this report are not filtered. If the filters leave nothing to draw, the empty view offers **Show all**, which restores every card type and relation type.
- **Notation** — Choose how the view is drawn: **Standard notation** (the default), Turbo EA's own coloured cards and labelled arrows, or **ArchiMate notation**, which draws every card and relation whose type has an ArchiMate® mapping as that ArchiMate element or relationship — see [ArchiMate notation](#archimate-notation) below. The choice sits at the top of the **View options** menu, is remembered in your browser with the other view options, and applies wherever the Layered Dependency View appears: this report, a card's Dependencies section and the TurboLens Architect views. It is not stored in a saved report.
- **Show card logos** — A card that carries its own logo shows it in the top-left corner, with the card-type icon as a small badge over it, so both what the product is and what kind of card it is stay readable. On by default; turn it off in the **View options** menu for an unadorned diagram. Cards with no logo — and every card of a type where an administrator has switched logos off — look exactly as they did before either way. Logos are included in image exports.
- **Show end-of-life cards** — Related cards that have reached End of Life **by the date shown on the timeline** are hidden by default to keep the graph focused; turn this toggle on (in the **View options** menu) to bring them back. The card you are centered on is always shown, even if it is itself end-of-life.
- **Aggregate relations** — On a busy diagram, every line drawn separately can hide the shape of the landscape. Turn this on in the **View options** menu to group the related cards into boxes and draw a single connector between any two boxes, labelled with how many relations it stands for: the count sits in a pill on the line, and the line is drawn heavier the more relations it carries, so the weight of a dependency reads at a glance. Choose what the boxes are: **By layer**, **By card type** (one box per type, as in *Applications (8)*) or **By subtype**. Relations between two cards of the same box stay drawn inside it, and the card you are centered on stays on its own, so you can see at a glance how it relates to each part of the landscape. While relations are aggregated the four layer lanes are set aside and the boxes are placed by what they connect to, which keeps the connectors short instead of running them the height of the diagram; **By layer** is there when you want the layers back. Hover a connector to list the relations it merged, or a card to light up just its own. The boxes can be dragged like the layer lanes, and their cards move with them. **Create diagram** works on a grouped view too, with a caveat it states first — see below.
- **Show relationship labels** — Each relation's verb (*supports*, *uses*, …) is drawn on its line. On by default; turn it off in the **View options** menu for a cleaner canvas on a dense landscape. The lines and their arrowheads still show what connects to what, and in which direction.
- **Show relationship values** — Many relations can be qualified with a value (e.g. an application *supports* a capability as *Leading*, *Supporting* or *No Support*). When on (the default), these values appear in brackets next to the relation label (*supports [Leading]*) and are included in image exports. Turn it off in the **View options** menu for a cleaner view; relations without a value are unchanged either way. Ticked yes/no details are listed too, so a *CRUD* relation reads *CRUD [Create · Read]*, naming only the boxes that are ticked. A label too long for one line continues on a second line, the values below the verb, instead of being cut off.
- **Line style** — Choose how connection lines are drawn when idle: **solid**, **dotted**, **dashed** (the default) or **long dash**, from the **View options** menu. Hovering a line always draws it solid, and a dependency that is being severed keeps its own dashes, so the choice never hides what a line is telling you. In **ArchiMate** notation the line style applies only to relations without an ArchiMate mapping: a line drawn as an ArchiMate relationship always keeps that relationship's own line.
- **Relations not in effect** — A relation can carry its own [lifecycle dates](card-details.md#when-a-relation-applies). At the date the view is drawn as of — the timeline's date on this report, today everywhere else — a relation that is not in effect hides the **card** it leads to, seen from the centred card, unless another relation in effect reaches that card: the card is treated as a planned or retired card. The card's Dependencies section shows the landscape today, so such a card is simply not there; this report shows it ghosted and badged when its **Preview planned cards** or **Persist retired cards** switch keeps it. The line to such a card is drawn faded — in violet with a dash-dot when the relation has not started yet, in grey with fine dots when it has ended — whatever the line style, and hovering it says *Planned · from …* or *Ended …* before its description. **Create diagram** takes the cards and lines that are drawn.
- **Rearrange** — Drag a card to move it within its layer, or drag a whole **layer box** to move it with all its cards. **Reset view** (in the left toolbar) restores the automatic arrangement and clears any exploration. A layer box grows by itself when you drag a card against its edge, so a card can be moved beyond where the box first ended. It shrinks back as you move the card back, never below its original size. The boxes of **Aggregate relations** grow and shrink the same way. **Create diagram** takes every box at its current size, and **Reset view** restores the automatic sizes.
- **Background** — Cycle the canvas background between grid, dots, and none.
- **Export and fullscreen** — Export the diagram to **PNG** or **SVG**, or open it in **fullscreen**.
- **Create diagram** — Turn the current view into a new, editable diagram in the [Diagram module](diagrams.md). It recreates the cards, relationships, and the four architecture layer lanes, and every shape stays linked to its inventory card. The connection routing travels too: lines keep the bends and the attachment points the report worked out, so the diagram opens looking like the report instead of being re-routed from scratch. The button offers two notations. **Standard notation** draws the cards and lines the way the report does. **ArchiMate notation** draws each card whose card type (or subtype) is mapped to an ArchiMate® element as that element's ArchiMate 4 shape in its layer's colour, and each line whose relation type is mapped as that ArchiMate relationship, without the verb; a card or relation type with no mapping keeps the standard look, and the layer lanes, boxes and connectors are the same in both. The choice is independent of the **Notation** shown on screen: either view offers both. You're asked for a name, then taken straight to the new diagram, which opens in the notation you chose. Available to users who can create diagrams. From a view with **Aggregate relations** on, each box becomes a container in the diagram with its cards inside — still linked to the inventory — while the connectors between boxes are drawn as decoration carrying today's counts: they do not follow the inventory, cannot be synced and are not flagged when relations change. A dialog says so before you are asked for the name.

![Relations aggregated by card type](../assets/img/en/13c_dependencies_aggregate.png)

#### ArchiMate notation {: #archimate-notation }

![The Layered Dependency View in ArchiMate notation](../assets/img/en/13d_dependencies_archimate.png)

With **Notation** set to **ArchiMate notation** in the **View options** menu, the Layered Dependency View draws the landscape the way an [ArchiMate® diagram](diagrams.md#archimate-notation) does, wherever the metamodel says how:

- **Cards as ArchiMate elements.** A card whose card type — or subtype — is mapped to an ArchiMate element in the [metamodel](../admin/metamodel.md#archimate-mapping) is drawn as that ArchiMate 4 element in its layer's colour: the same shape and colour an ArchiMate diagram in the Diagram module uses. The card keeps its name and the text rows chosen under **Show on card**, shows the element's symbol in its top-right corner and the lifecycle dot in its top-left corner (in right-to-left languages too, as the shape is not mirrored), and carries no logo or card-type icon — the shape says what kind of thing the card is. The shapes keep their light fills and dark text in the dark theme too.
- **Timeline states on the outline.** On the timeline, the element's own outline takes the state colour: solid for a card going live at the selected mark, long-dashed for a planned or retired one; a proposed card in the TurboLens Architect wizard has a long-dashed outline. The badges (*NEW*, *UPCOMING*, *RETIRED*, …) and the fading stay as in standard notation.
- **Relations as ArchiMate relationships.** A relation whose relation type is mapped to an ArchiMate relationship is drawn with that relationship's line ends and dashes (Serving, Realization, Assignment, Access, Flow, Triggering, …) and shows no verb; hover the line to read it, together with the relation's flow direction when it has one and the relationship is not *Flow*. The relationship's own dashes always win over **Line style** and over the dashes of a relation that is not in effect, so a planned, ended or severed relation still shows through its colour and fading. A relation type mapped to *Flow* points the way the relation's own flow direction runs.
- **Everything else stays as it is.** A card or relation type with no ArchiMate mapping, the parent / child lines, the layer lanes and, with **Aggregate relations** on, the boxes and merged connectors look exactly as in standard notation, verbs included.

An administrator maps card types, subtypes and relation types in the metamodel's [ArchiMate® mapping](../admin/metamodel.md#archimate-mapping). **Create diagram** still offers both notations, whichever one is on screen.

## Cost Report

![Cost Report](../assets/img/en/34_report_cost.png)

The **Cost Report** provides financial analysis of your technology landscape:

- **Treemap view** — Nested rectangles sized by cost, with optional grouping (e.g., by organization or capability)
- **Bar chart view** — Cost comparison across components
- **Card Type** — Pick which card type the report is built around (Application, IT Component, Provider, …).

Only cards whose costs you may see are listed and counted. This matters where your role is denied **View** on a card type and a stakeholder role opens single cards of it: a card whose costs that role does not show is left out of the list, the groups and the totals.

### Fiscal year

Costs are annual, so the report shows them for **the current fiscal year** — a chip in the toolbar names it, for example **Current fiscal year: FY 2026** (or *FY 2025–2026* when your fiscal year does not start in January). A card's annual cost counts **in full** when the current fiscal year falls between the one the card goes **Active** in and the one its **End of Life** falls in, both included. Nothing is pro-rated: an application retiring in November still carries its whole annual cost this year. A card whose End of Life fell in an earlier fiscal year is left out.

Missing lifecycle dates are read as in the time-travel reports:

- **No Active date, but a Plan or Phase In date** — the card is still planned and is not counted.
- **No End of Life date** — the card counts from the year it goes Active.
- **No lifecycle dates at all** — the card counts.

The rule applies to everything on the page — the totals, the treemap, the table, **Cost Source** roll-ups (a retired IT Component stops adding to its Application's total) and drill-downs — and the fiscal year is printed in the report header. There is no picker for other years: a card carries one annual figure, and real costs change from one year to the next, so the same number shown against another year would mislead. An administrator sets the month the fiscal year starts in under [Settings → General](../admin/settings.md#fiscal-year-start).

**Initiatives with PPM budget or cost lines.** An Initiative's **Budget** and **Actual Cost** fields hold the total of its [PPM](ppm.md#budget-costs-tab) lines across all fiscal years, so the report does not read them as one year's cost. When an Initiative has budget lines, its Budget counts only the lines for the current fiscal year; when it has cost lines, its Actual Cost counts only the lines dated in the current fiscal year. A cost line without a date belongs to no fiscal year and is left out. An Initiative with no lines of that kind keeps the figure typed into the field. The rule applies wherever the field is read — the Initiative itself, a **Cost Source** roll-up onto Business Capabilities or Applications, and **Split equally**, which divides the year's figure. When some of its lines fall in other fiscal years, the table and the treemap tooltip add a note — *From PPM lines · counts FY 2026 only · … across all years* — naming the year and the total of all its lines across all years; under **Split equally** in a drill-down that total is shared the same way as the year's figure. An Initiative without lines of that kind counts the figure stored on the card as it is. When the PPM module is on and the figure was typed on the card, a different note says so: it is an all-years figure counted in full, and adding PPM lines would count it per fiscal year. A figure that a calculated field writes gets no note and is taken as it is — it may already be the year's figure, for example a formula over `ppm.byYear` (see [Calculations](../admin/calculations.md)). With the PPM module on, the two fields read **Budget (PPM)** and **Actual Cost (PPM)** in the **Cost Field** and **Cost Source** pickers. Every help icon and note on the page opens on a tap as well as on hover, and a tap on a note beside a card's name does not open the card. The card itself still shows that all-years total. The lifecycle rule above still decides whether an Initiative counts at all.

### Cost Source

When the selected card type has at least one relation type pointing to a type that owns a cost field, a **Cost Source** picker appears next to **Card Type**. It lets you choose where the numbers come from:

- **Direct (this card type)** — default; sums the cost field on the displayed cards themselves. Use this when looking at *Applications* or *IT Components* directly.
- **Aggregate from related cards** — tick one or more `Type · Field` entries (for example `Application · Total Annual Cost`, `IT Component · Total Annual Cost`). Each primary card's number then becomes the sum of that field across its related cards.

The picker is **multi-select**, so a single roll-up can combine several related types in one go. For example, when viewing **Provider** for *Microsoft*, ticking both `Application · Total Annual Cost` and `IT Component · Total Annual Cost` shows the vendor's full footprint — Teams, M365, Azure, and any other Microsoft-supplied components — as one number.

#### Attribution: Full or Split equally

Within one rectangle, nothing is counted twice:

- Each entry is a unique `(target type, cost field)` pair — the dropdown offers each pair exactly once, even when several relation types reach the same target type.
- Within a single pair, a card linked through several relation types still contributes its cost only once.

Across rectangles, a related card can be linked to several of the displayed cards — one initiative improving two capabilities, one IT component serving three applications. The **Attribution** select next to the Cost Source picker decides how such a card is counted:

- **Full** (default) — the related card's whole cost counts on every displayed card it is linked to. This is an impact view: each rectangle shows how much money depends on that card. The **Total Cost** figure still counts every related card once, so it is not the sum of the rectangles; a caption under it says so. A rectangle whose sources are shared with other cards names how many in its tooltip, and the table marks it with a link icon.
- **Split equally** — the related card's cost is divided by the number of live cards of the displayed type it is linked to. An initiative of 50,000 that improves two capabilities adds 25,000 to each, so the rectangles add up to the total.

The share is a property of the landscape, not of the view: narrowing the report to a few cards or drilling into a rectangle does not change it. Cards you are not allowed to see never count, neither as a source of cost nor in the number a cost is split by. The choice is saved with the report.

A small **help icon (?)** next to the picker explains the two attribution choices on hover.

The option list is generated from your metamodel — relation types and cost fields are discovered at render time, so any custom card type or relation you add becomes a valid Cost Source automatically.

### Drill into a rectangle

Whenever at least one Cost Source is active, the treemap rectangles are **clickable**. Clicking one replaces the chart with the breakdown of that rectangle's cost — the related cards that contributed to its roll-up, sized by their direct cost. A breadcrumb appears above the chart, e.g. **All Applications › NexaCore ERP**; click any segment to walk back up.

- **Single Cost Source active** — drill renders one treemap of the related cards (e.g. clicking *NexaCore ERP* with `IT Component · Total Annual Cost` ticked shows the IT Components linked to NexaCore ERP, sized by their annual cost).
- **Multiple Cost Sources active** — drill renders **one treemap per source side-by-side** (1 column on narrow viewports, 2 on wide ones). Each panel has its own header, its own total, and its own per-panel `% of total` in the tooltip — so different card types stay on their own scale instead of being squashed into a single chart.

With **Split equally**, the drilled cards show their share toward the rectangle you clicked, so the panel total equals that rectangle's cost.

The Cost Source selection and other filters are preserved as you drill, and the drilled level is part of the saved-report config — saving a report while drilled in re-opens directly at that level. With **no** Cost Source active, clicking a rectangle opens the card side panel instead (there's nothing to break down).

**Scoping to specific cards** — The chip beside the card-type selector opens a picker: select one or more cards and the treemap, the totals and the table all narrow to those and everything beneath them. The chip is hidden while you are drilled into a rectangle, since a drill has already moved you to a different card type; leave the drill and the scope is still there.

## Matrix Report

![Matrix Report](../assets/img/en/35_report_matrix.png)

The **Matrix Report** creates a **cross-reference grid** between two card types. For example:

- **Rows** — Applications
- **Columns** — Business Capabilities
- **Cells** — Indicate whether a relation exists (and how many)

This is useful for identifying coverage gaps (capabilities with no supporting applications) or redundancies (capabilities supported by too many applications).

Use the **Hide unrelated cards** toggle to hide rows and columns for cards that have no relationships, keeping only the cards that participate in at least one relationship. The full view showing every card remains the default.

### What each cell shows

The **Cell Display** control offers four options:

- **Exists (dot)** — a dot wherever a relation exists.
- **Count (heatmap)** — how many relations there are, shaded by density.
- **Values (codes)** — one colour-coded letter per relation value, with a legend above the grid. Best for a large matrix.
- **Values (labels)** — the value names in full. The columns widen, so this suits a smaller matrix.

The letters and names come from the attributes your relation types declare, in your own language. A CRUD relation reads `C R U D`; an ownership relation reads its own values. Add a value to a relation type in the [metamodel](../admin/metamodel.md) and it shows up here with no further setup. A collapsed group cell always shows a count, because it can span many different values — expand a level to see them.

A card that has children below it in the hierarchy can also carry relations of its own. When it does, it gets a row (or column) of its own labelled **(itself)** directly under its group heading, so those relations have somewhere to appear rather than being lost between the parent and its children. Collapse the level and they are counted in the group's cell along with its children's.

### Filtering by relation

The filter bar above the grid narrows the matrix to the relations you care about:

- **Relation type** — when the two card types are connected in both directions.
- **Direction** — whether the row card is the source or the target of the relation.
- **Values** — one filter per attribute the relation types declare, including «(empty)» for relations where the value was never set.

Filtering empties the cells of the cards that no longer match, so switching on **Hide non-matching cards** leaves only the cards that do. Some examples:

- Application × Data Object, filtered to *Create* — which applications are the system of record for each data object.
- Application × Interface, filtered by direction — who publishes an interface and who consumes it.
- Organization × Application, filtered to *Owner* — the ownership map, without the users cluttering it.

### Finding coverage gaps

Two tiles count the cards on each axis that have no relation at all. **Show only gaps** reduces the grid to exactly those — the capabilities nobody supports, the data objects nobody maintains.

### Finding your way around a large matrix

**Find row** and **Find column** filter the axes by name; a parent stays visible when one of its children matches. The swap button in the title bar exchanges the two axes.

### Exporting

Excel export produces two sheets: the grid as it appears on screen, and one row per relation with its values spread across columns — the sheet to pivot on. PowerPoint export captures the picture.

**Scoping each axis** — Each axis carries its own chip beside its type selector, so you can ask for *these capabilities × these applications*. Select one or more cards and that axis shows only those and everything beneath them. The KPI cards above the grid follow the scope, so the counts always describe what you are looking at. Changing an axis's card type clears that axis's scope; transposing the grid swaps the two scopes along with the axes.

## Data Quality Report

![Data Quality Report](../assets/img/en/33_report_data_quality.png)

The **Data Quality Report** is a **completeness dashboard** that shows how well your architecture data is filled in. Based on the importance weights configured in each card type's **Data quality** tab (each field plus the built-in Description, Lifecycle, mandatory Relations, mandatory Tags and Stakeholders factors):

- **Overall score** — Average data quality across all cards
- **By type** — Breakdown showing which card types have the best/worst completeness
- **Individual cards** — List of cards with the lowest data quality, prioritized for improvement

Cards with an empty **mandatory field** or required built-in attribute, or a required stakeholder role nobody holds, always score **0%** — the weighted calculation only resumes once every required one is filled — so the lowest-scoring list surfaces exactly the cards whose required data is still missing.

### Drilling into a number

Every figure on the report is a way in, not just a readout:

- **Click a bar segment** in *Completeness by Type* — a panel opens on the right listing the cards of that type in that band (Complete, Partial or Minimal).
- **Click a bar** in *Average Completion by Type*, or a row in the table view, to list every card of that type.
- **Click the Orphaned or Stale tile** to list the cards behind that count.

From the panel, click any card to open its detail side panel, or press **View in inventory** to continue in the [Inventory](inventory.md) — which arrives grouped by data quality with the band you clicked expanded and the others collapsed beside it, so you can start fixing records straight away. The Orphaned and Stale panels link into the inventory's matching filter, across every card type.

The report closes with an **End-of-life coverage** chart: for applications and IT components, how many have an end of life linked from endoflife.date, entered by hand, or not recorded at all. Click any segment to list the cards behind it; from the **Not recorded** panel, **View in inventory** opens exactly those components in the [Inventory](inventory.md), where the **End of life** filter lets you work through them.

## End of Life (EOL) Report

![End of Life Report](../assets/img/en/32_report_eol.png)

The **EOL Report** shows the support status of technology products linked via the [EOL Administration](../admin/eol.md) feature:

- **Status distribution** — How many products are Supported, Approaching EOL, or End of Life
- **Timeline** — When products will lose support
- **Risk prioritization** — Focus on mission-critical components approaching EOL
- **Source** — Each item comes from endoflife.date, from one of your [custom EOL products](../admin/eol.md#custom-eol-products) (badged **Custom product**), or from an End of Life date entered by hand (badged **Manual**). The **Source** filter narrows the report to one of them.
- **No EOL data** — Cards of a type that tracks End of Life (Applications and IT Components unless an administrator [changed it](../admin/eol.md#end-of-life-on-other-card-types)) with neither a link to endoflife.date (or a custom EOL product) nor an End of Life date of their own. They are listed with a **No EOL data** status; press the KPI tile of the same name to show only those, and press it again to bring the rest back. A date you maintain by hand in the Lifecycle section counts as coverage, so a component you have already assessed does not reappear here.

## Saved Reports

![Saved Reports Gallery](../assets/img/en/36_saved_reports.png)

Save any report configuration for quick access later. Saved reports include a thumbnail preview and can be shared across the organization.

## Exporting Reports

Every report supports **Export to Excel (.xlsx)** and **Export to PowerPoint (.pptx)** from the **⋮** menu in the title bar (alongside Print and Copy link); the [Initiative Report](ppm.md#initiative-report) offers PowerPoint only.

- **Excel** — Produces one sheet per data table currently rendered, with auto-sized columns and currency / number formatting preserved. Switch to the **Table view** before exporting to capture the underlying rows.
- **PowerPoint** — Generates a deck whose first slide combines the report title, generation timestamp, active filter summary, and the live chart at presentation quality. On reports with long charts (such as the Portfolio, Capability Map, Lifecycle and Data Quality reports) a chart that does not fit continues on further slides, split between rows; the data tables themselves go to the Excel export.

While an export is being built, the **⋮** button shows a spinner; if it fails, a message says so and you can try again.

Active filters and grouping options applied at the moment of export are recorded on the title slide / header row, so exports stay self-explanatory.

## Process Map

The **Process Map** visualizes the organization's business process landscape as a structured map, showing process categories (Management, Core, Support) and their hierarchical relationships.

**Scoping to specific processes** — The chip beside *Display Depth* opens a picker: select one or more processes and the map shows only those and everything beneath them. Sub-processes are included automatically, and **Display Depth** counts from what you selected. Clicking into a process to zoom still works, and now works within the scope. Note this is a different control from the **Scope** row below, which filters by related Organization or Business Context.
