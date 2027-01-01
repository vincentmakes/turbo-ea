# Turbo EA — UI Guidelines

> Codified rules for the Turbo EA frontend. The aim is **consistency**, not change — every value in this doc matches what the running app already uses.

These guidelines are influenced by [Material Design 3](https://m3.material.io/), [Atlassian Design System](https://atlassian.design/), and [Shopify Polaris](https://polaris.shopify.com/) — semantic naming, predictable patterns, accessibility-first.

---

## 1. Principles

1. **MUI 6 first.** Use the component, prop, and `sx` system that ships with MUI. Don't introduce other UI libraries.
2. **Semantic naming.** A token name says what something *is*, not what it *looks like*. Use `STATUS_COLORS.success`, never `green`.
3. **Single source of truth.** All design values live in `src/theme/tokens.ts`. No raw hex codes in feature components.
4. **Accessibility.** WCAG AA contrast in **both themes** (§3.18). Always provide visible focus states. Translate every user-visible string.
5. **Don't reinvent.** If a pattern exists (`MetricCard`, `ApprovalStatusBadge`, `LifecycleBadge`, `ReportShell`), use it.

---

## 2. Design Tokens

All tokens are exported from [`src/theme/tokens.ts`](./src/theme/tokens.ts) and re-exported from `src/theme/index.ts`.

```ts
import { STATUS_COLORS, SEVERITY_COLORS, APPROVAL_STATUS_COLORS,
         LAYER_COLORS, CARD_TYPE_COLORS, brand, iconSize } from "@/theme/tokens";
```

### 2.1 Brand & Surface

| Token | Hex | Use |
| --- | --- | --- |
| `brand.primary` | `#1976d2` | The light theme's `primary.main`: primary action color, focus rings, active links. Also the mode-independent brand blue (print, icons, chart tokens) |
| `brand.primaryLight` | `#90caf9` | The dark theme's `primary.main` (§3.18): the brand blue is 3.6:1 on the dark paper, this step is 9.5:1 |
| `surface.light.default` | `#fafbfc` | Page background (light mode) |
| `surface.light.paper` | `#ffffff` | Surface background (light mode) |
| `surface.dark.default` | `#121212` | Page background (dark mode) |
| `surface.dark.paper` | `#1e1e1e` | Surface background (dark mode) |

### 2.2 Status

The four MUI status hues. Wired into `palette.success/warning/error/info`, so `<Chip color="success">`, `<Alert severity="error">`, `<Button color="warning">` etc. resolve to these values.

| Token | Hex | Use |
| --- | --- | --- |
| `STATUS_COLORS.success` | `#4caf50` | Approved, healthy, completed, low risk |
| `STATUS_COLORS.warning` | `#ff9800` | Broken, at risk, in progress, action needed |
| `STATUS_COLORS.error` | `#f44336` | Rejected, blocked, failed, high risk |
| `STATUS_COLORS.info` | `#2196f3` | Informational, neutral feedback |
| `STATUS_COLORS.neutral` | `#9e9e9e` | Draft, not set, archived |

`WARNING_STRONG_COLOR` (`#ed6c02`, orange 800 — MUI's *default* `warning.main`, not wired into the app theme) is the warning drawn as a small icon or dot: a pending signature, an invited user, an at-risk project, a medium TurboLens finding. `STATUS_COLORS.warning` is too faint on white for a glyph (2.2:1); `RAG_COLORS.amber` (`#f57c00`) is the status-report amber, a different role.

### 2.3 Approval Status

| Token | Hex |
| --- | --- |
| `APPROVAL_STATUS_COLORS.DRAFT` | `#9e9e9e` |
| `APPROVAL_STATUS_COLORS.APPROVED` | `#4caf50` |
| `APPROVAL_STATUS_COLORS.BROKEN` | `#ff9800` |
| `APPROVAL_STATUS_COLORS.REJECTED` | `#f44336` |

Use `ApprovalStatusBadge` rather than reading the map directly when you can.

### 2.4 Severity & Priority (4-step scale)

Same scale used for: PPM task priority, TurboLens findings, risk severity.

| Token | Hex |
| --- | --- |
| `SEVERITY_COLORS.critical` | `#d32f2f` |
| `SEVERITY_COLORS.high` | `#f57c00` |
| `SEVERITY_COLORS.medium` | `#fbc02d` |
| `SEVERITY_COLORS.low` | `#66bb6a` |

`PRIORITY_COLORS` is an alias for `SEVERITY_COLORS`.

### 2.5 Health & RAG

| Token | Hex | Use |
| --- | --- | --- |
| `HEALTH_COLORS.good` | `#4caf50` | On track |
| `HEALTH_COLORS.warn` | `#ff9800` | At risk |
| `HEALTH_COLORS.bad` | `#f44336` | Off track |
| `RAG_COLORS.green` | `#2e7d32` | Status report — green |
| `RAG_COLORS.amber` | `#f57c00` | Status report — amber |
| `RAG_COLORS.red` | `#d32f2f` | Status report — red |

### 2.6 Card Types (14 — fallbacks)

Runtime-canonical values come from the per-type metamodel config (admin-editable). These are **fallbacks** for static contexts (legend keys, code that runs before the metamodel loads).

| Type | Hex | Type | Hex |
| --- | --- | --- | --- |
| `Objective` | `#c7527d` | `Application` | `#0f7eb5` |
| `Platform` | `#027446` | `Interface` | `#02afa4` |
| `Initiative` | `#33cc58` | `DataObject` | `#774fcc` |
| `Organization` | `#2889ff` | `ITComponent` | `#d29270` |
| `BusinessCapability` | `#003399` | `TechCategory` | `#a6566d` |
| `BusinessContext` | `#fe6690` | `Provider` | `#ffa31f` |
| `BusinessProcess` | `#028f00` | `System` | `#5B738B` |

In components, prefer `useMetamodel().getType(typeKey)?.color` for runtime accuracy.

### 2.7 EA Layers (4)

| Layer | Hex |
| --- | --- |
| Strategy & Transformation | `#33cc58` |
| Business Architecture | `#2889ff` |
| Application & Data | `#0f7eb5` |
| Technical Architecture | `#d29270` |

### 2.8 Spacing, Radius, Icons

| Token | Value | Notes |
| --- | --- | --- |
| MUI spacing unit | 8 px | `sx={{ p: 2 }}` = 16 px. Never use `gap: "4px"` — use `gap: 0.5`. |
| `spacing.xs` … `xl` | 0.5 / 1 / 1.5 / 2 / 3 | Aliases for the scale below |
| `radius.sm` / `md` / `lg` | 4 / 8 / 12 px | Border radius |
| `iconSize.xs` … `xl` | 16 / 18 / 20 / 24 / 32 px | `<MaterialSymbol size={iconSize.md}/>` |

Section spacing is `mb: 2`. Inline element gap is `gap: 1` or `gap: 1.5`.

### 2.9 Typography

| Token | Size / Weight | Use |
| --- | --- | --- |
| `typography.fontFamily` | `'Inter', sans-serif` | All text |
| `typography.h1` | 2 rem / 600 | Page title (rare; usually h5/h6 is enough) |
| `typography.h2` | 1.5 rem / 600 | Major section header |
| `typography.h3` | 1.25 rem / 600 | Subsection |

Default page header is `<Typography variant="h5">`. Use `variant="h6"` for in-card headers, `variant="subtitle2"` for tile labels.

### 2.10 Lifecycle Phases

One palette wherever a phase is drawn as a colour (card Lifecycle section, LDV phase dot, Lifecycle report, inventory phase filter and group-by, web portal lifecycle bar). Darker Material steps so a phase told apart by colour alone clears 3:1 on both papers.

| Token | Hex |
| --- | --- |
| `LIFECYCLE_PHASE_COLORS.plan` | `#9e9e9e` |
| `LIFECYCLE_PHASE_COLORS.phaseIn` | `#1976d2` |
| `LIFECYCLE_PHASE_COLORS.active` | `#2e7d32` |
| `LIFECYCLE_PHASE_COLORS.phaseOut` | `#ed6c02` |
| `LIFECYCLE_PHASE_COLORS.endOfLife` | `#d32f2f` |

### 2.11 Feature Palettes

| Token | Use |
| --- | --- |
| `STATUS_CHIP_COLORS.{success,warning,error}` | A soft status chip: `fill` (Material 50) + `text` (800–900) — portal approval and data-quality chips |
| `ROLE_COLOR_PRESETS` | The twelve swatches the role editor offers; `[0]` is a new role's colour |
| `FIELD_TYPE_COLORS` | The field-type chip in the card-layout editor; `other` for a type without its own hue |
| `PPM_GANTT_COLORS.{status}` | PPM Gantt bars per task status: `bar`, `progress`, `barSelected`, `progressSelected` |
| `PPM_COST_COLORS.{light,dark}.{capex,opex}` | The PPM spend charts' two cost categories (cumulative line and dashed budget line), on screen and in the initiative PDF (always `light`): the brand blue, and MUI's default secondary purple (500 light, 200 dark) |
| `HEATMAP_RAMP.{light,dark}` | Ten discrete steps for a grid of counts (Matrix report). Continuous heatmaps use `CHART_SEQUENTIAL` |
| `HEAT_SCALES.{light,dark}.{amount,risk,better}` (`features/reports/heatScale.ts`) | The continuous scales a heat **cell with text on it** is painted with (Capability Map, Process Map), built from tokens. The dark scales stay dark from end to end, navy or the dark paper up to the brand blue / critical red / RAG green, so white reads on every step; `CHART_SEQUENTIAL.dark` ends on a pale blue and is for charts with no text on the mark |
| `SURFACE_SHADOW.sticky` / `.hover` | Hairline under a pinned bar; lift of a clickable card under the pointer |
| `THIRD_PARTY_BRAND.{microsoft,google,okta}` | The SSO providers' logo colours on the login page's sign-in button. The colour is the brand (data, like `ROLE_COLOR_PRESETS`): never re-tuned, never reused for anything else |
| `MEDAL_COLORS.{gold,silver,bronze}` | Ranking tiers in TurboLens (gap-analysis product ranks, Dashboard quality tiers): `fill` for the medal (border, bar, icon), `text` for its label. The colours are the convention, like a brand: never re-tuned, never reused for a status |
| `DELIVERABLE_COLORS.{soaw,adr,diagram}` | The accent per EA Delivery deliverable kind (initiative deliverable sections, New-artefact menu, SoAW header). Role aliases: orange 900, the info blue, the Application type colour |

### 2.12 Role Aliases

A screen whose meaning is not another feature's does not borrow that feature's token, even when the value matches: it takes a **role alias**, a named token that references the source and adds no colour. Each is pinned equal to its source in `tokens.test.ts`.

| Token | Source | Use |
| --- | --- | --- |
| `REPORT_ICON_COLORS.{dataQuality,costDriver,privateReport}` | `FIELD_TYPE_COLORS.{percentage,cost,other}` | Report icon accents: the Data Quality report tile, the Cost report's top-cost-driver KPI, a private saved report's lock |
| `FAVORITE_COLOR` | `DASHBOARD_KPI_COLORS.favorites` | A favourite: the star on a card, an initiative or a diagram, the favourites-only filter, the My Favourites section |
| `UNSET_VALUE_COLOR` | `BPM_UNSET_COLOR` | "No value" on any colour-by screen: a diagram card with no value, a PPM project with no RAG yet, a Lifecycle bar in no bucket |
| `SCREEN_INK.{onLightFill,onDark,secondary,muted,rule,ruleDark,paper}` | `PRINT_COLORS.{text,control,inkSecondary,muted,control,subheading,paper}` | Fixed on-screen inks set by the fill, not the theme: `onLightFill` is the ink of a **light fill**, never of a theme surface and never chosen by hand on a heat step (`inkOn`, §3.18); text on a light card-type fill (capability map and portfolio chips, matrix counts), Layered Dependency View lines, labels and arrowheads |
| `MATRIX_DIAGONAL_COLOR` | `FIELD_TYPE_COLORS.multiple_select` (deep purple 800) | The Matrix report's hovered diagonal, as a wash: `alpha(…, 0.1)` light, `alpha(…, 0.18)` dark |

---

## 3. Layout Patterns

### 3.1 Page

```
┌────────────────────────────────────┐
│ Page header  (h5)         ⟨actions⟩│
├────────────────────────────────────┤
│ ⟨optional Tabs⟩                    │
├────────────────────────────────────┤
│ Section A                          │
│   ⟨content⟩                  mb: 2 │
│ Section B                          │
│   ⟨content⟩                        │
└────────────────────────────────────┘
```

- Outer container: `<Box>` or `<Container>` with default page padding.
- Section spacing: `mb: 2` (16 px).
- Tabs: `<Tabs variant="scrollable" scrollButtons="auto" sx={{ borderBottom: 1, borderColor: "divider", mb: 3 }}>`.

### 3.2 Cards (UI surfaces)

| Use | Component |
| --- | --- |
| KPI / metric tile | `<MetricCard/>` (already a styled `Paper variant="outlined"`) |
| Generic surface | `<Card>` (configured to default to `variant="outlined"`) |
| Drag-and-drop card | `<Paper elevation={1}>` with hover elevation. An **outlined** `<Card>` that becomes movable in an arrange mode (the homepage dashboards' customize mode) keeps its border and takes the `CARD_SHADOW` tokens instead: `soft` at rest (it can be picked up), `lifted` while dragged (it is in hand) |

Do **not** mix `<Paper elevation={…}>` and `<Card>` in the same surface family — pick one.

### 3.3 Buttons

| Variant | Use | Example |
| --- | --- | --- |
| `contained` | The single primary action on a surface | Save, Create, Apply |
| `outlined` | Secondary action | Cancel (in dialogs), Export |
| `text` | Tertiary or in-row action | Reset, Edit (in tables) |

Always include `startIcon={<MaterialSymbol icon="…" size={iconSize.sm} />}` rather than using a raw SVG. One contained button per surface.

### 3.4 Dialogs

```tsx
<Dialog open={open} onClose={onClose} maxWidth="sm" fullWidth>
  <DialogTitle>{t("…")}</DialogTitle>
  <DialogContent>{/* default padding */}</DialogContent>
  <DialogActions>
    <Button onClick={onClose}>{t("common:actions.cancel")}</Button>
    <Button variant="contained" onClick={onSave}>{t("common:actions.save")}</Button>
  </DialogActions>
</Dialog>
```

- Use the default `DialogContent` padding. The only documented exception is `SearchDialog` (a command palette).
- Nested dialogs must use `disableRestoreFocus` to avoid `aria-hidden` focus warnings.

### 3.5 Forms

- `<TextField>`, `<Select>`, `<Autocomplete>` are full-width inside dialogs and detail panels.
- `size="small"` is reserved for **dense toolbars** and inline cell editors — not for dialog forms.
- Stack fields with `<Stack spacing={2}>` or `<Box display="flex" flexDirection="column" gap={2}>`.

**Field labels are static.** The theme (`buildTheme`, `src/theme/index.ts`) floats every `InputLabel`
(`shrink`) and keeps every outlined notch open (`OutlinedInput.notched`), so a label always sits on the
field's border — empty or filled, focused or not — and the outline never has to re-open after mount.
The rules that follow from that, each of which shipped as a bug before it was written down:

- **Never pin `shrink` / `notched` per field**, and never derive a label position from field state
  (`shrink={value !== ""}`). The theme is the single owner; `src/theme/staticLabels.test.tsx` fails the
  build on any per-field pin. The one sanctioned opt-out is a literal `slotProps={{ inputLabel: { shrink: false } }}`
  with a comment saying why.
- **A hand-composed `<FormControl><InputLabel>…<Select>` / `<OutlinedInput>` still passes `label`** — the
  outline's `<legend>` is sized by that text, so a missing `label` draws the border through the floated label.
- **`placeholder` is the affordance for "what goes here"**, not the label: with static labels the placeholder
  is visible on an empty field, so write it as a hint (`e.g. acme/platform`), never as a repeat of the label.
- `displayEmpty` on a `Select` is fine on its own now — the "All / None" placeholder renders under a label
  that is already on the border.

Why: MUI opens the notch by switching the `<legend>` from `max-width: 0.01px` to `100%`, and WebKit
(Safari, iOS) does not re-lay out a percentage `max-width` on a legend inside a fieldset in some flex
layouts — the multiline input root and a `Stack` parent. Any label that floated *after* mount (a value
arriving from the server, the first keystroke, a focus) therefore rendered with the border through it
([mui/material-ui#44988](https://github.com/mui/material-ui/issues/44988),
[#46891](https://github.com/mui/material-ui/issues/46891); fix PR #48566 unmerged). With nothing left to
transition, the bug has nothing to act on. Extensions inherit this through core's `ThemeProvider`.

**Mandatory (required) metamodel fields** follow one pattern everywhere (reference: card detail + Create Card dialog):

- **Edit contexts** mark them with MUI's own asterisk via the `required` prop on the control (`TextField required`, `FormControl required`) — never a hand-rolled `*` string inside an input label.
- **Read contexts** pair a `error.main`-colored asterisk next to the field label with a `Tooltip` carrying `common:labels.required` (state is never color alone — §5), and an *empty* mandatory value renders as an outlined `Chip color="warning"` labeled with the same key instead of the em-dash.
- **Enforcement** is edit-time, not create-time: creation may leave mandatory fields empty; saving a section is blocked (`validation:requiredEmpty` as the field's `error`/`helperText`, Save disabled) while a visible mandatory field in it is empty. The backend independently rejects clearing a filled required field, so surface `err.message` from a failed write rather than duplicating the rule client-side.
- Boolean and read-only (calculated) fields are exempt — use `isEnforcedRequiredField` / `isEmptyAttrValue` / `missingRequiredFields` from `cardDetailUtils.tsx`, never a local re-implementation, so all surfaces (and the backend's data-quality zero-gate) agree on what counts as empty.

### 3.6 Tables & Grids

| Use | Component |
| --- | --- |
| Inventory, large data tables, sort/filter | AG Grid (`gridThemeLight` / `gridThemeDark` from `lib/agGridSetup.ts`) |
| Small lists (≤ 30 rows), simple layouts | MUI `<Table>` |

For MUI tables, table headers use `bgcolor: "action.hover"` for subtle distinction.

**A long list of line items is grouped, subtotalled and totalled in the same
table.** When a MUI table lists financial or similar lines that belong to
periods or categories (the PPM Budget & Costs tab is the reference,
`features/ppm/PpmCostTab.tsx`), use one level of grouping and no more: a header
row per group on `bgcolor: "action.hover"` carrying a toggle `IconButton` with
`aria-expanded` and a translated `aria-label`, the group label, a line count and
the group's subtotals in `fontWeight: 700`; the lines beneath it rendered only
while the group is open (a conditional render, not `Collapse` inside a table,
which needs a `colSpan` wrapper and breaks column alignment); and a single
grand-total row in a `TableFooter` on `bgcolor: "action.selected"`. Put each
category in its own column (CapEx | OpEx | Total) rather than one Amount column
plus a category chip, so the category is read by position and each column sums
vertically. Numbers are right-aligned with `fontVariantNumeric: "tabular-nums"`.
Open only the group the reader needs first (the current fiscal year) and open the
group a saved line lands in, or the result of the save is hidden. Do not add a
second level of subtotals inside a group, and do not make the footer sticky on a
container that has no height limit, where `position: sticky` does nothing.

**Every AG Grid gets column freeze.** Users must be able to pin a column to the
leading edge so it stays readable while scrolling sideways. AG Grid Community
renders pinned columns but ships no UI to pin one, so the affordance lives in
`useColumnFreeze` (`src/components/grid/useColumnFreeze.ts`) and is wired into
each grid in three lines:

```tsx
const columnFreeze = useColumnFreeze(gridRef, { frozen, onFrozenChange, enableRtl: isRtl });
const defaultColDef = useMemo(() => ({ …, headerComponentParams: columnFreeze.headerComponentParams }), [columnFreeze.headerComponentParams]);
<Box ref={columnFreeze.containerRef} sx={{ …, ...columnFreeze.sx }}>
  <AgGridReact … enableRtl={isRtl} selectionColumnDef={columnFreeze.selectionColumnDef} />   // grids with row selection
```

`selectionColumnDef` pins the checkbox column. Without it a frozen column renders *before* the checkboxes — AG Grid draws the entire pinned region ahead of everything unpinned, and the selection column's own `lockPosition` only orders it within its region.

The leading edge is the side a row starts at: the left, and the **right in
Arabic**. AG Grid pins to a physical side, so the hook needs the grid's
direction (`enableRtl`, the same value the grid gets). From the edge inwards the
order is always checkboxes, frozen columns, the rest. A stored preference holds
column ids and never a side; a saved `getColumnState()` snapshot goes through
`storedColumnState(state, isRtl)`, where `"left"` stands for the leading edge.

A selector that reaches into AG Grid's own elements is never written in a page:
the names are private, a major version renames them without an error, and the
grid hooks export the ones they depend on (`.claude/rules/frontend-grids.md`).
On a grid that groups rows *and* has row selection, hand
`grouping.isRowSelectable` to the `rowSelection` object, so "select all" passes
the group headers over.

The hook feeds the *stock* header component a template with two extra pins
(freeze on hover, unfreeze while frozen) — never hand-roll a `headerComponent`
for this, as that loses sorting, the sort indicator, and the filter button.
Persist the frozen colIds as **their own pref** and stamp them on with
`applyFrozen()` — on every grid, including one that also stores a full
`getColumnState()` snapshot. A snapshot is the wrong owner: its restore stops
re-applying once the user drags or resizes a column, so a freeze made after
that is saved and never restored. Strip `pinned` from the restored snapshot so
the two can't fight. A frozen column is a per-user preference and must survive
a reload like column visibility and width do. The same `frozenColumns` / `toggleFrozen` feed the
per-row pin in the page's Columns tab (§3.11).

**Every AG Grid gets column reordering.** Order is a per-user preference too,
and dragging a column header is not a discoverable or touch-usable way to set
it. It lives in `useColumnOrder` (`src/components/grid/useColumnOrder.ts`) and
flows through **colDef array order**, exactly the way `pinned` flows through
`applyFrozen()`:

```tsx
const columnOrder = useColumnOrder(gridRef, { order, onOrderChange });
const cols = useMemo(() => columnOrder.applyOrder(columnFreeze.applyFrozen(withHide)), [...]);
<AgGridReact onDragStopped={() => { columnOrder.syncFromGrid(); columnFreeze.syncFrozenFromGrid(); }} />
```

`applyOrder()` is the **single owner** of order. Never set `maintainColumnOrder`
— it makes AG Grid ignore a colDefs order, which masks the preference entirely.
If the page also persists a `getColumnState()` snapshot, restore it with
`applyOrder: false`: that snapshot owns sort only, the same way it stopped
owning `hide`, `pinned` and width. Persist the colIds as their own
`columnOrder` pref beside `frozenColumns`, and seed it from the snapshot's
positions so an existing user's arrangement carries over.

A stored id is never pruned just because its column is off screen — a page
whose columns arrive late (Inventory's attribute and relation columns land only
once the metamodel resolves) would otherwise lose every position on mount.
`suppressMovable` / `lockPosition` columns keep their natural index and never
join the permutation: those flags stop the *user* dragging a column, not a
colDefs reorder from moving it. Pair `syncFromGrid` with
`columnFreeze.syncFrozenFromGrid` on one `onDragStopped` — the same drag can
move a column *and* pin it, and `onDragStopped` also fires for resizes, so both
syncs no-op when nothing changed.

**A column width the user sets is a preference, owned like freeze and order.**
AG Grid re-applies a colDef's `width` / `flex` on every `columnDefs` update, and
a snapshot's restore ends at the user's first drag, so a width kept only in the
snapshot snapped back on the next rebuild (#1514). Keep a `colId → px` map as
its own pref through `useColumnWidths` (`src/components/grid/useColumnWidths.ts`)
and stamp it on before the freeze —
`applyOrder(applyFrozen(applyWidths(displayColumns(cols))))`, or on the raw
defs before `displayColumns` (`columnWidths.applyWidths(rawColumnDefs)`: audit
log, security log, risk register, EOL products; neither step touches what the
other writes) — with
`onColumnResized={columnWidths.onColumnResized}`. It records only a finished
user resize (`uiColumnResized` drag, `autosizeColumns` double-click), and
`applyWidths` writes `flex: null` on a sized column: `undefined` leaves a
flexing column flexing. A column in the event's `flexColumns` is never
recorded (a keyboard resize lists reflowed flex neighbours in `columns` too).
A stored width equal to the column's own colDef width is not a choice and is
pruned. Strip `width` and `flex` from a restored snapshot. A saved view stores
only explicit widths (`layoutWithExplicitWidths`); applied, its widths are
handed to the hook as `offers` (`widthsFromLayout`), and `applyWidths` adopts
an offer only where it differs from the column's own default, deciding once
the column is on screen — a view saved with an earlier version lists
every width, defaults included, and must not undo the user's.

**Text a narrow column cuts short shows in full on hover, on every grid.** A
cell a renderer draws wraps its text in `TruncatedText` (or, for an element
that draws its own ellipsis such as a link, `titleWhenTruncated`). A plain cell
needs nothing: the wrapper delegate `installCellHoverTitles`
(`src/components/grid/cellHoverTitle.ts`), installed by `useColumnFreeze`, sets
a native `title` on its value element. Both set the title only while the text
is actually cut (`isCutOff`), so wrapped text never gets one. Never add an
always-on `title`, a `tooltipValueGetter` or a `tooltipField` for text the cell
already shows.

**Every AG Grid filters and sorts on the text its cells show.** Typing what a
cell displays into its header filter must find the row, and sorting a column
must follow what it displays. AG Grid does neither by itself: its text filter,
its quick filter and its sort all read the column's *raw* value (`field` /
`valueGetter`) and never the `valueFormatter` or the `cellRenderer`, so a column
that holds a user id, a type key or an option key and shows a name or a label
filters on text the user cannot see (#1470: "Created by contains Jane" matched
nothing, on about 35 columns across six grids). One mapper fixes it for every
column, `displayColumns` (`src/components/grid/displayColumns.ts`), and it sits
innermost in the column pipeline:

```tsx
const cols = useMemo(
  () => columnOrder.applyOrder(columnFreeze.applyFrozen(displayColumns(withHide))),
  [...],
);
// Resources, whose rows the server pages and orders:
displayColumns(cols, { serverSorted: true });   // no client comparator
```

A column's **`valueFormatter` is its display text**; the mapper points the
header filter (`filterValueGetter`), the quick filter and the sort (a
locale-aware `comparator`) at it. The **`cellRenderer` is presentation only** —
chips, icons, bars, links around that same text. A label never lives only in a
renderer: if the renderer turns a key into words, the formatter must say the
same words, or the column filters on the key again. A column with a number or
date filter (Data quality, percentages, dates) keeps its raw value for the
filter — "equals 85" finds the cell reading 85% — and gets the formatted text
for the quick filter only.

A column may still declare three things itself, and what it declares always
wins:

- `filterValueGetter` — when the filter text is *more* than the cell text
  (stakeholders: names and emails, so either finds the row);
- `comparator` — when the order is a rank or a separate sort key rather than
  the text: lifecycle phases, severities, a custom EOL product's status, an
  extension column's `sortValue` (use the exported `compareSortKeys`);
- `getQuickFilterText` — when the full-text search should see something other
  than the cell text.

**Never name an Enterprise filter.** Only the Community modules are registered
(`lib/agGridSetup.ts`), so `filter: "agSetColumnFilter"` or
`"agMultiColumnFilter"` does not degrade to a text filter — it errors when the
filter is opened. Use `true` / `"agTextColumnFilter"`, or a number / date filter.

**A sidebar facet holds keys; a column filter holds labels.** The cell menu's
`CellMenuContext` carries both: `filterValue` (the text shown — what Show
matching / Filter out write into the column filter) and `rawValue` (the stored
key). Every facet binding derives its value from `rawValue`
(`nonBlankFacetValue` in `facetColumnSync.ts` is the default), never from
`filterValue`. A binding on a column whose label is translated is
**facet-only** (`columnFilter: false`): Show matching selects the value in the
panel and writes no column filter, because a mirrored label filter saved into a
shared view would match nothing for a colleague using another language. That is
the one honest limit of this rule: a column filter matches displayed text, so it
is language-dependent; the sidebar filters hold keys and are not. Column filters
stored before the rule existed (raw keys in preferences and saved views) are
translated to labels when loaded, from an explicit key → label vocabulary
(`features/inventory/filterModelDisplay.ts`) — never by running a formatter
over stored text, and never over a filter the user has edited: a model the user
has edited is stored with the reserved key `__displayText`, which is stripped
when the model is loaded and switches the translation off for it.

Three guards hold it: `displayColumns.sourceScan.test.ts` fails a file that
renders `<AgGridReact>` without calling `displayColumns`, and any Enterprise
filter name in the source; `expectDisplayTextContract(gridStub.colDefs(),
gridStub.rows(), { skip, decorated, extraRows })`
(`src/test/displayTextContract.tsx`), called once from each grid's page test,
renders every cell and fails a column whose cell does not show exactly its
filter text — the check that catches a label living only in a renderer. A cell
that deliberately shows more (a status chip beside a name) is named in
`decorated` with the reason, a column that cannot be held to the rule in
`skip`, and an entry that no longer applies fails the test; and
`displayColumns.integration.test.tsx` is the #1470 regression test against the
real AG Grid.

**Grid edit mode gets a drag-fill handle.** Setting the same value on twenty
rows must not be twenty double-click-type-tab cycles. AG Grid ships the
gesture as `enableFillHandle`, but that lives in the Enterprise Range Selection
module, so it is re-implemented in `useDragFill`
(`src/components/grid/useDragFill.tsx`) — the same posture as column freeze.
Wiring is three lines plus two render slots:

```tsx
const dragFill = useDragFill(gridRef, {
  containerRef: columnFreeze.containerRef,   // borrowed, never minted here
  enabled: () => gridEditMode,
  isFillable: pageIsFillable,
  onFill: handleGridFill,
});
<Box ref={columnFreeze.containerRef} sx={{ …, ...dragFill.sx }}>
  <AgGridReact … {...dragFill.gridProps} />
  {dragFill.overlay}                          // inside the wrapper
</Box>
{dragFill.dialog}                             // after it
```

Unlike freeze and reorder this is **edit-mode**-scoped, not grid-scoped: a grid
with no editable cells shows no handle, so today only Inventory wires it. Four
rules the module exists to hold, each of which has a cheap way to get wrong:

- **One wrapper ref, minted by `useColumnFreeze`.** `useCellContextMenu` adds
  React pointer handlers to that same element; `useDragFill` adds *none* — every
  handler lives on the handle it renders, and the handle's `pointerdown`
  `stopPropagation()`s so the cell menu's long-press never even arms. Hooks stay
  clear of each other by construction, not by spread order.
- **A hook never claims a `gridProps` key another hook already owns.**
  `useRowGrouping`'s `gridProps` own `postSortRows`, `isFullWidthRow`,
  `fullWidthCellRenderer` and `context`, and its
  `handleModelUpdated` / `handleFilterChanged` are chained by each page inside
  its own `onModelUpdated` / `onFilterChanged`; a second hook returning one of
  those keys would silently win in a later spread and break grouping.
  `useDragFill` returns `onCellFocused` alone and subscribes to everything else
  through `api.addEventListener`, which is additive.
- **The grouping tree layer ("Indent children under parents") never clones a
  leaf row.** Depth, ancestor crumb and collapse state live in a side map the
  hook exposes as `context.getTreeInfo(id)`, and the hook forces
  `refreshCells` on the tree's columns whenever that map changes, because AG
  Grid does not re-render a row whose object is unchanged. A clone rebuilt
  from `data` would revert a Name edit that mutated the row in place.
- **The fill is write-then-reload, never optimistic.** It persists each row and
  re-reads once at the end — it must not call `node.setDataValue()`, which would
  re-fire `onCellValueChanged` and write every row twice, and it never touches a
  `valueSetter`, which is what keeps it clear of the in-place-mutation stale-value
  trap.
- **Fill-down skips a row whose cell is not editable for that row** — in the
  preview, the count and the write alike. A column whose `editable` is a
  per-row predicate (the Inventory's union stakeholder column: a card whose type
  lacks the role) leaves the refused rows untinted, uncounted (the live count
  during the drag and the confirmation's count) and out of `onFill`'s targets,
  as `suppressForRow` does for group headers; a boolean `editable: true` keeps
  every row. Extension grids get the same behaviour through the SDK's
  `useDragFill` (since UI SDK 1.44).
- **Position is measured and written to `.style`, never React state** —
  repositioning runs on every scroll frame. Use plain `left`/`top` from
  `getBoundingClientRect()` deltas: AG Grid's `enableRtl` already mirrors the
  rects, so a logical inset would mirror a second time (same trap §3.11 records
  for drag handles).

The anchor is the **focused** cell, not a hovered one, so the affordance is
reachable by tap on touch; the handle is `role="button"` with a translated
`aria-label` and a keyboard path (Enter/arrows/Enter) per §5, and its hit area
grows under `@media (pointer: coarse)` while the dot stays small.

### 3.7 Status Representation

Always render status through one of these:

| Pattern | Use |
| --- | --- |
| `<ApprovalStatusBadge/>` | `approval_status` on cards |
| `<LifecycleBadge/>` | Lifecycle phase |
| `<Chip color="success" \| "warning" \| "error" \| "info">` | Generic status |
| `<Chip sx={{ bgcolor: TOKEN }}>` | Custom hue from a token (last resort) |

**Never** redeclare status colors inline. If a new status family is needed, add it to `tokens.ts`.

### 3.8 Loading, Empty, Error

| State | Component |
| --- | --- |
| Page-level load | `<CircularProgress/>` centered in a `min-height` Box |
| Inline / top-of-section progress | `<LinearProgress/>` |
| A value out of 100 (a `percentage` field, the data-quality score) | `<PercentBar/>` (`components/PercentBar.tsx`) — the bar + `NN%` pair; pass `color` only when the number is a verdict (data quality's band colour), never for a plain quantity |
| Editing a value out of 100 | `<PercentageInput/>` (`components/PercentageInput.tsx`) — 5 % slider beside a free number box, 0–100 |
| Empty list | Centered `<Typography variant="body2" color="text.secondary">` |
| Recoverable error | `<Alert severity="error">` |

Skeleton loaders are not used today — that's a deliberate choice. If introduced, add a section here.

**Control-driven surfaces** (a grid or chart whose data reloads when a picker, tab or search box changes) have three additional rules — see the request-hook conventions in `CLAUDE.md` for the mechanics:

- **The loading indicator starts when the control changes, not when the request does.** If the input is debounced, the debounce window is part of the loading state. A surface that looks settled while it is still showing the previous query's rows reads as a wrong answer, not a pending one.
- **A failed fetch renders an `<Alert severity="error">`, never an endless spinner.** Keep the previous data behind the alert where there is any; blanking the view loses the user's context for no benefit.
- **Don't blank to a spinner on every picker change when the previous render is still meaningful.** The exception is a view whose labels are drawn from the *current* selection while the body comes from the response — a matrix, a cross-tab — where showing the previous payload under the new headers is worse than a spinner, because nothing on screen signals the mismatch.

### 3.9 Icons

- Use `<MaterialSymbol icon="..." size={...} color={...}/>` — never raw SVG.
- Sizes come from `iconSize` (16 / 18 / 20 / 24 / 32). Pick the closest existing size; don't introduce new ones.
- Pass `color` from a token or theme palette key (e.g. `color="action.active"`), not a hex.

### 3.10 Layered Dependency View

The **Layered Dependency View (LDV)** shows dependencies between cards, drawn by default in Turbo EA's house notation (everything below), with ArchiMate notation as a per-user View option (see *ArchiMate notation (View option)*). It is used in:

- The **Dependencies Report** (`/reports/dependencies`)
- The **Card Detail** dependency section (the immediate neighbourhood of one card)
- The **TurboLens Architect** target architecture (existing + proposed cards)

It is implemented by `LayeredDependencyView` and `layeredDependencyLayout` (card-detail wrapper: `LayeredDependencySection`). The one remaining `c4` identifier is the toggle-button / saved-report `chartMode` value `"c4"`, kept so existing saved reports keep resolving — leave it alone, and don't reintroduce `C4*` names elsewhere.

**Grouping — the four EA layers, fixed order**

Cards are grouped into swim-lane boundaries representing the four metamodel layers:

1. **Strategy & Transformation** — Objective, Platform, Initiative
2. **Business Architecture** — Organization, Business Capability, Business Context, Business Process
3. **Application & Data** — Application, Interface, Data Object
4. **Technical Architecture** — IT Component, Tech Category, Provider

Layer order is invariant. Layer color = `LAYER_COLORS[layer]` from `theme/tokens.ts`.

**A lane (and an aggregate box) fits its cards** (#1295). On every drag move the view's `onNodeDrag` runs `fitParentForDrag` (`ldvLaneSizing.ts`), which refits the box to the union of its laid-out rectangle and the bounding box of **all** its cards plus the box's inset (`LANE_INSETS` / `CLUSTER_INSETS`). So it grows as a card is dragged past an edge, shrinks back as the card is moved back, and never goes below its laid-out size, which keeps the `DRAG_ROOM` a tight fit would take away. The laid-out rectangle lives on the box as `data.fitBase`, relative to the box's own origin, because a box can be dragged and its layout coordinates stop meaning anything once it has moved; a re-layout or Reset view rebuilds the nodes and drops it. Moving the origin (past the left or top edge, or back) moves the box and shifts its children the other way, so nothing moves on screen but the border. **The card being dragged is not one of those children**: `onNodeDragStart` takes every dragged card out of its box (`detachForDrag`: page position, no `parentId`, no `extent`, the box kept in `data.dragBoxId`) and `onNodeDragStop` puts it back (`reattachAfterDrag`, which refits once more). React Flow keeps its own copy of a dragged node's position relative to its parent, emits a move only when that copy changes, and writes it back on release, so shifting the card under it made the copy stale: a card pressed against the left edge read relative x 0 on every move, the box stopped growing and the card jumped on release. Never move a dragged node's parent origin mid-drag without taking the node out first; `e2e/dependency-view.spec.ts` drives a real drag to guard it, since jsdom never runs React Flow's drag code. The new size goes on `width`/`height` *and* `measured` *and* `style`, so React Flow's next move sees it and every reader agrees; read a box's live size through `boxSize`, never `style.width` alone. There is deliberately **no manual resize handle**: a size the user drags by hand would last only until the view is re-laid out, like a card position, and the handles were chrome on every lane. Create diagram takes the live size.

**Nodes**

| Property | Convention |
| --- | --- |
| Shape | Rounded rectangle, 200 × 80 px (`LDV_NODE_W`, `LDV_NODE_H` in `ldvHandles.ts`) |
| Color | Card type color from the metamodel (`CARD_TYPE_COLORS` / type record) |
| Label | Card name (top, semibold) + card-type label (bottom, italic) |
| Type icon | The metamodel icon, 16 px in the type color, top-left — moved beside the lifecycle dot when a logo takes that corner. Class `ldv-type-icon`, which image export strips (the glyph is a font ligature `html-to-image` cannot embed) |
| Border — existing | 1.5 px solid, type color |
| Border — proposed | 2 px dashed, type color, plus a green **NEW** badge top-left |
| Hover | Connected nodes stay full opacity; unconnected nodes dim to 0.35 |

**Edges**

| Property | Convention |
| --- | --- |
| Routing | Smooth-step (curved, orthogonal) |
| Direction | Always source → target as defined in the metamodel `relation_type` |
| Label | Forward label of the relation type (e.g. *uses*, *supports*, *runs on*). A label longer than one 34-character line wraps rather than being cut — the verb on the first line, the bracketed values below, at most three lines — through `wrapEdgeLabel` (`ldvEdgeLabel.ts`), which the edge router's label estimate reads too |
| Style — idle | 1.2 px, dash pattern from the **Line style** view option — solid, dotted (`1 4`, round cap), dashed (`5 3`, the default) or long dash (`12 5`). Presets only: line style is meaningful vocabulary in ArchiMate/UML/C4, so the set stays short and named. See `ldvLineStyle.ts` |
| Style — hovered | 2 px solid, label background gains opacity — solid whichever idle style is set, so the highlight reads the same |
| Style — severed | 2 px error colour, `3 3` dashed. A *state* (an endpoint retires at the viewed date), so it overrides both hover and the chosen idle style |
| Cross-layer | Mirrored top/bottom handles so the line stays orthogonal |

**Layout**

- Within each layer: Dagre graph layout for connected nodes; grid layout (max 3 columns) for disconnected nodes.
- Between layers: vertical stacking with a 72 px gap, in the fixed order above.

**Interaction & toolbar** (`LayeredDependencyView.tsx`)

The view ships with a top-bar toolbar and is directly manipulable:

- **Drag** any card to rearrange it; **Reset layout** restores the automatic Dagre arrangement and re-fits. Manual positions are session-only and reset when the underlying graph changes (navigation / new data).
- **Fullscreen** uses the browser Fullscreen API on the view container. MUI overlays (settings popover, export menu) are portalled into the container while fullscreen so they remain visible.
- **Export** renders the whole graph (not just the visible viewport) to **PNG** or **SVG** via `html-to-image` + `getViewportForBounds`.
- **Background** cycles dots → grid → none. Default is **dots**.
- **Card display** menu: toggle the type label, toggle a lifecycle-status dot (`getCurrentPhase`), toggle **hierarchy markers** (a small chevron on a card that has a parent / children not currently on the diagram — purely informational, computed from `parent_id` + a consumer-supplied `hasChildren` flag, and disappears once the parent/child is revealed), and pick extra attribute fields. The first two chosen fields render on the card body; the full set (plus type and lifecycle) appears in the card's hover tooltip. Settings persist to `localStorage` (`tea.ldv.display.*`). Note the split of concerns: the **top-bar Card display menu controls what's drawn on cards**; the **bottom-left toolbar controls exploration** (Highlight / Expand / Reveal parent / Reveal children).
- **Filter** menu (`LdvScopeFilter`, the `filter_alt` funnel, left of Card display; tooltip and aria-label *Filter the view*): which card types and relation types the view draws at all — scope, as distinct from what a card *says* (Card display) and how things are *drawn* (View options). Hiding a relation type is the same scope question asked of lines, so it is a second section of the same menu, not a second button. One menu on a pointer device, one full-screen sheet on a phone, holding a **Card types** section and, below it, a **Relation types** section, each with its own `MenuSectionHeader` carrying that section's hidden count, its own hint caption and its own **Show all** that resets only that section (a plain `Button`, never a `MenuItem`). A section with no rows is not rendered — a view with no lines has no Relation types section — and a `Divider` separates the two when both are there. The rows are one flat array, never Fragments, because MUI clones a menu's top-level children. Each section's list is built from the graph **before its own filter**, so a hidden entry stays listed with the count ticking it would restore, and the button's badge is the sum of hidden card types actually present and hidden relation types actually present — a key left over from another diagram counts nowhere.
  - **Card types**: one row per type ON the canvas, in metamodel order, each with the type's own glyph in its own colour and its card count; untick to hide. The centred card is never hidden, whatever its type (`filterHiddenTypes`). Persisted as `hiddenTypeKeys`.
  - **Relation types**: one row per relation type ON the canvas, in `(sort_order, key)` order, named by its forward verb (§3.13, `useRelationLabel()`) followed by ` · <Source type> → <Target type>` so two types sharing a verb stay distinguishable, with its line count; an end missing from the view's `types` is named from the whole metamodel, then by its raw key; a key the metamodel does not know (an ad-hoc TurboLens edge) falls back to the line's own `label || type` and sorts last. The rows come from `relationFilterRows` (`ldvViewModel.ts`). The synthetic hierarchy line of the Reveal tools (`HIERARCHY_EDGE_TYPE`, exported by `layeredDependencyLayout.ts` and the only spelling of `"hierarchy"` its producers and the menu helpers use) is not a relation type: never listed, never hidden. `filterHiddenRelationTypes` drops the hidden lines, then **only** the cards those lines disconnected: with a centre, a card goes when it was reachable from the centre (over the lines, either direction) before the filter and is not after it — so it reaches past the first hop — and the centred card itself is never removed; without one (TurboLens), a card goes when it had a line before and has none after. A card that already had no path to the centre (the Card types and end-of-life filters upstream strand cards by design) stays exactly as it was, so its presence never hinges on an unrelated toggle. When lines go but no card does, `nodes` keeps its identity for the layout memos. Lines are keyed by relation type, so a card joined through two types stays while either is visible. Persisted as `hiddenRelationTypeKeys`.
  - Counting order: Card types on the end-of-life output, Relation types on the Card types output, so a count can exceed what is drawn: the relation filter can still remove cards the Card types section counted, and lines of a kept relation type that lost a card in that pass.
  - The empty state carries its own **Show all** — the toolbar is not rendered there, so without it a reader who hid everything would have no way back. It appears when either section hid something present and resets both. The Dependencies report's tree and table are not filtered by this menu.
- **Aggregate relations** (View options, first row of the Relations group): a *level*, not a switch — **Off / By layer / By card type / By subtype** ([#1117](https://github.com/vincentmakes/turbo-ea/discussions/1117) asks for "card domain, card type, subtype etc."). Above Off, the cards are clustered into **`ldvCluster`** boxes headed with the group's glyph, label and count, and **two boxes are joined by exactly ONE line**, merged on the unordered pair of endpoints and carrying `data.count`. Six rules are load-bearing:
  - **The four layer lanes are dropped while aggregating** — the one place in the view where they are not drawn. A lane fixes a box's row from its cards' layer, before anything is known about what the box connects to, so boxes that talk to each other land at opposite ends and their connectors run the height of the canvas and back; the same 17 lines then read as a thicket. Freed, one `layoutGroup` pass over the virtual graph puts connected boxes side by side (measured on the demo landscape: total line length down ~21%). Layer identity is not lost — it is what **By layer** groups on, and every box carries its card type's colour and glyph. This is the documented exception to "don't reorder the four layers" below, and it applies to aggregate mode only.
  - **The centred card is never clustered** — it is the subject of the diagram, and boxing it would merge away the very lines the reader came for. TurboLens passes no `centerId`, so everything is clustered there.
  - **Relations between two cards of one box stay individual lines** inside it; merging them would draw a connector from a box to itself.
  - **One line per pair, whatever the types or directions** — a pair joined by three verbs drawn as three lines is the dense picture the reader turned this on to escape ([#1117](https://github.com/vincentmakes/turbo-ea/discussions/1117)). The verb survives on the line only while it stands for a single relation type (naming one of several would be a claim about the others); the count is always there, the tooltip names every verb behind it, and relations running both ways get an arrowhead at each end.
  - **A connector must read as ONE line, or the merge is invisible.** The data rule above held on the demo landscape from the first cut and the screenshot still showed bundles, because four rendering choices each turned one line into what looks like several: (1) dagre was fed the pairs alphabetically (`lo → hi`), so the centred card had nine connectors on one side and two of them shared a handle slot — two lines leaving the same point of a card *is* a duplicate to the eye; the virtual edges are now oriented the way they are drawn (`forward`), so what points into the centre ranks above it and what it points to ranks below, and `spreadOverflow` moves the sixth-plus connector on a side to the left/right handles before staggering `pathOffset`; (2) a 1.2 px dotted idle stroke is what the eye reads as "several thin lines", so a connector is always **solid** with a width of `1.6 + min(2.8, log2(count))` px; (3) the count was 10 px text in the verb's bracket, so it is now a filled **pill** in the line's colour, with the verb beside it only while the line stands for a single relation type; (4) the card router's 12 px clearance and 12 px corridor separation are right for 1 px lines between cards and wrong beside a 400 px box, where two connectors 12 px apart along its edge read as one bundle — `routeLdvEdges` takes a `ChannelSpacing` (`ldvChannels.ts`) and aggregate mode passes `CONNECTOR_CLEARANCE` / `CONNECTOR_SEP` (28 / 22), with dagre's `ranksep` / `nodesep` derived from the same two numbers so a gap has room for the lines that will run through it. Boxes and the centred card stay obstacles: routing "around nothing" was tried and put lines straight through the centre card, which read as two lines between the boxes either side of it. `ldvAggregate.test.ts` runs every level over the demo fixture and pins pair uniqueness, conservation (`Σ count` + inside lines = relations) and that no two connectors of one node share both a handle and a `pathOffset`.
  - **A box is laid out and routed as a virtual card** — `layoutGroup` inside a lane, `alignLanesX` across lanes, `routeLdvEdges` for every line. Those engines take a `SizeLookup` (`ldvHandles.ts`) and ask each node how big it is instead of assuming 200×80; omit it and every node is a card, exactly as before. A second router was tried first and is the thing to avoid: it meant a second set of rules for ports, obstruction and label placement, and two sets drift. Two size-dependent traps the card case hid, both of which shipped as overlapping boxes: `transposeRow` swaps two x positions outright, which only preserves separation between equally wide nodes, and `alignLanesX` bucketed rows by top-edge y, which puts two boxes of different heights on one rank into different rows and so never keeps them apart.
  The count rides on `data.count`, never inside `relLabel` — the label's three-line cap would eat it, and hiding the verbs must still leave the count. **A box drags like a lane**: `buildDisplayNodes` flips `draggable` on for `ldvCluster` exactly as for `ldvGroup`, its cards ride along as its React Flow children (clamped by `extent: "parent"`), the connectors degrade to smoothstep when their stored bends go stale, and positions are not persisted — the same bargain the lanes strike. **Create diagram works while aggregating, with a caveat said first** (`LdvExportAggregatedDialog`, shown before the name prompt): the export (`collectDiagramInputs`, `ldvDiagramExport.ts`, a pure function over the LIVE nodes so a dragged box exports where it was put) turns each box into a DrawIO swimlane container (`DiagramGroupInput`) with its cards as real mxGraph children at their RELATIVE positions, stamped `groupChild="1"` — the third container-child marker `isContainerChild` accepts, so the editor's fixed-height, capped-detail-rows, never-a-paste and detach rules all apply to them and the cards stay fully live (`cardId` on every one; perspectives, logos and sync walk the flat cell map). Each merged connector becomes a **decoration** edge (`DiagramConnectorInput`): a bare `<mxCell>` with no `<object>`, no `relationType`, no `relationId`, no `pending`, so `scanDiagramItems` falls through every branch, the stale check never sees it and deleting it asks nothing; its label carries the count and `relationEdgeStyle({ weight })` thickens the stroke and boxes the label. Lines drawn inside a box export as ordinary relation lines. A line standing for N relations cannot be re-linked later, which is exactly what the dialog says. Anything resolving a node's absolute position must walk the whole parent chain (`absolutePosition`), not one level.
- **Bottom-left `Controls` are split into two groups** by a divider rule: a **view group** (**Fullscreen**, then zoom +/-, **Re-center**, **Reset view**) and an **exploration group** (Highlight / Expand / Reveal parent / Reveal children). Reset and Fullscreen live here, not in the top bar. The whole panel is hand-ordered: default zoom + fitView are disabled (`showZoom={false} showFitView={false}`) and every button is a custom `ControlButton`, so Fullscreen can sit first and the fitView frame icon (too like Fullscreen) is swapped for a map-pin. The divider is a full-width inline-styled `<div>` — a filled light-grey band with thin top/bottom rules (an earlier bare 1px line with margins let the canvas show through and read as a glitch).
  - **Fullscreen** (`fullscreen` / `fullscreen_exit`, first button): toggles fullscreen on the view container.
  - **Re-center** (`location_on` map-pin): custom `fitView()` button — the stock frame icon read too much like the Fullscreen button.
  - **Reset view** (`restart_alt`): a *full* reset, not just a layout reset — it undoes manual drags **and** calls the consumer's `onReset` to clear all exploration (expand + reveals) and navigation history, returning to the base centre.
- **Interaction / exploration modes** (mutually exclusive, click again to turn off): **Highlight** (`highlight`) sticky-highlights a card's connections on click; **Expand** (`alt_route`) reveals *all* of a clicked card's neighbours; **Reveal parent** (`move_up`) and **Reveal children** (`move_down`) reveal only the clicked card's hierarchy parent / direct children (targeted, `parent_id`-based). All three delegate to the consumer (which holds the full graph) via `onNodeExpand` / `onNodeReveal`. Turning a Reveal tool off only stops click-to-reveal — the surfaced cards **persist so parent and child reveals can be layered in one view**, and clear only on re-center or Reset view (the consumer clears its reveal sets on `center` change / `onReset`). The Reveal tools appear only when the consumer passes `onNodeReveal` — the static TurboLens consumers omit them.

These are presentation/interaction concerns layered in the component — they do **not** change the layout-geometry engine (`layeredDependencyLayout.ts`), so every consumer of the view gets them for free.

**What the view is — and isn't**

- It **is** an opinionated, layered EA dependency view, inspired by ArchiMate's layering principle and the C4 Model's "good defaults, fewer choices" philosophy.
- It **is not** the [C4 Model](https://c4model.com) (Context / Container / Component / Code zoom levels of one system).
- In its default house notation it **is not** ArchiMate — no fixed stencils, formal relationship semantics, or viewpoints; element vocabulary is driven by the admin-configurable metamodel. The **Notation** View option draws it in ArchiMate instead, for whatever the metamodel maps (below); it still has no viewpoints.

DrawIO diagrams can be drawn in ArchiMate notation (a per-diagram setting, see `.claude/rules/diagrams.md`), using ArchiMate 4 stencils mapped from the metamodel; the layer colours for that live in `ARCHIMATE_LAYER_FILL` (the library fills used inside ArchiMate diagrams) and `ARCHIMATE_LAYER_ACCENT` (the readable mid-tones the "Apply ArchiMate colours" preset writes to card types) in `frontend/src/theme/tokens.ts`.
- It **is not** UML, BPMN, or a deployment diagram.

**ArchiMate notation (View option)**

View options → **Notation**: *Standard notation* (default) or *ArchiMate notation* (`LdvNotationSelect`, first control in the popover; `settings.notation`, per user in `localStorage` with the other view options, never in a saved report). It applies wherever the LDV is mounted. The rules (`.claude/rules/diagrams.md` has the invariants and guard tests):

| Element | In ArchiMate notation |
| --- | --- |
| Mapped card (type or subtype has an element) | Drawn as that ArchiMate 4 element at 200 × 80, in its layer fill (`ARCHIMATE_LAYER_FILL`) — the shape and colour a DrawIO ArchiMate diagram uses, generated from the pinned DrawIO into `lib/archimateNodeShapes.ts`. Name + text rows, element glyph top-right, lifecycle dot top-left — physically, under RTL too (inline style: the stencil is not mirrored); **no logo, no type icon, no handle dots** (the markers are the line ends; a dot sat on every arrow tip): every line that ends on a stencil is drawn on to its outline instead, marker or not (`extendPathToOutline`), without moving its route or its label. The stencil sits behind the content at `z-index: -1` inside the card's own stacking context (`isolation: isolate`), so the text block stays unpositioned and never covers the connection icons. Light fill with dark ink in the dark theme too |
| Card state | The element's own outline takes the state: arriving solid, planned / retired long-dashed in the state colour, proposed long-dashed ink. Badges and fade unchanged |
| Mapped relation | The relationship's own line ends and dash, each marker's foremost point on the card outline (Assignment's ball, centred on its terminal, is drawn its radius back so none of it hides under the card); **no verb on the line** (it is in the hover tooltip, with the flow direction in the metamodel's words when the relationship is not *Flow*). The relationship dash always wins over Line style and over state dashes; planned / ended / severed show through colour and opacity. A type mapped to *Flow* follows the relation's flow direction |
| Unmapped card or relation, parent/child lines, lanes, aggregate boxes, merged connectors | Exactly as in house notation, verbs included. Line style applies to unmapped lines only |

Create diagram offers both notations whatever is on screen. Don't hand-draw a shape, marker or dash, and don't put a colour into the generated geometry: it names paint roles, filled from tokens at render time.

**Rosetta stone**

| Layered Dependency View layer | Closest ArchiMate layer |
| --- | --- |
| Strategy & Transformation | Strategy + Motivation + Implementation & Migration |
| Business Architecture | Business |
| Application & Data | Application |
| Technical Architecture | Technology + Physical |

**Do's and don'ts (specific to this view)**

✅ Do
- Use the same view component everywhere a dependency graph is shown — consistency across Card Detail, Reports, and TurboLens is the whole point.
- Mark proposed/uncommitted cards with the dashed border + **NEW** badge so users can distinguish them at a glance.
- Use the relation type's `forward_label` for edges. If the relation has no label, fall back to the type key. This is §3.13's rule applied to an edge — the verb, always.

❌ Don't
- Don't introduce a fifth layer or reorder the four. Layer identity is part of the standard. The single exception is aggregate mode, which drops the lanes entirely so the boxes can be placed by what they connect to (see **Aggregate relations** above); it is not a licence to reorder them anywhere else.
- Don't reuse this view for runtime / deployment / sequence diagrams — it is a *dependency* view of the EA metamodel, not a behavioural diagram.
- Don't substitute another graph library (vis.js, Cytoscape, mermaid) for the Layered Dependency View. Mermaid is still fine for one-off illustrative diagrams (e.g. ArchitectureDiagram in TurboLens reports), but the canonical interactive dependency view is React Flow + `layeredDependencyLayout`.

### 3.11 Grid Filter Sidebar

> For the collapsible filter block in a *report toolbar* (rather than a grid sidebar), see §3.12 — it mirrors this section's header vocabulary.

Every AG Grid page that filters server-side uses the same left-hand sidebar. The reference implementation is the **Inventory** sidebar (`features/inventory/InventoryFilterSidebar.tsx`); `AuditLogFilterSidebar`, `RiskFilterSidebar` and `ResourcesFilterSidebar` follow it. Reuse the shape — a sidebar that only *works* like the inventory but doesn't *look* like it is a bug.

**Structure** — collapsed rail (44 px, chevron + active-filter count chip) · tabbed header (**Filters** / **Columns**, each with an 8 px primary dot when it has changes) · scrollable body of collapsible sections · 4 px drag resize handle (`MIN_WIDTH` 220 / `MAX_WIDTH` 480).

**Every section header carries a glyph, a count and a clear button.** Never a bare label, and never a local copy of the header — use the shared `FilterSectionHeader` (`src/components/FilterSidebarSection.tsx`):

```tsx
<FilterSectionHeader
  label={t("filter.types")}
  icon="category"          // section glyph, size 16 — required
  expanded={expandedSections.types}
  onToggle={() => toggleSection("types")}
  count={filters.types.length}   // primary Chip, height 18, hidden when 0
  onClear={() => clearKeys("types")}   // per-section clear, shown only while count > 0
/>
```

- **The count is what the clear button hangs on.** Count the section's active values (a search box or a date pair counts 1 per filled field; a "keep these" list counts the values left out). A section without a count can never show its clear button.
- **`onClear` resets exactly that section, through the sidebar's own `onFiltersChange`.** `resetFilterKeys(filters, EMPTY_…, keys)` (`src/lib/filterSections.ts`) puts the named keys back to their empty value and leaves every other key alone. When clearing a section must drag dependent facets with it, reuse the sidebar's existing transition instead of re-implementing it — Inventory's Types clear goes through `filtersWithTypes(filters, [])`, the same reset unticking the last type applies.
- **The clear button is a sibling of the toggle, never inside it** (same reasoning as §3.12's clear-all chip and the freeze pin below): a small `IconButton` with a `filter_alt_off` glyph and the translated label `common:filter.clearSection` ("Clear {{section}} filters"), its own tab stop, and a click on it never folds or unfolds the section. The toggle itself is a keyboard-operable `role="button"` with `aria-expanded` (Enter / Space) and carries `data-section-icon` for tests.
- The panel-wide **Clear all** stays at the top of the Filters tab; the per-section buttons are in addition to it. The Columns tab's headers take no `onClear`.

**Options are never plain checkbox rows.** Each row must carry the visual identity the entity has everywhere else in the app:

| Option kind | Rendering |
| --- | --- |
| Card type | Checkbox + `<MaterialSymbol icon={type.icon} size={16} color={type.color}/>` + label resolved via `useTypeLabel()` |
| Resource type / tag / other icon-bearing metamodel entity | Checkbox + its own `icon` (fall back to a sensible default, never nothing) |
| Select option with a colour but no icon | Checkbox + a 10 px `borderRadius: "50%"` dot in that colour |
| Mutually-exclusive state (approval, lifecycle, archived, severity) | A wrapped row of selectable `<Chip>`s — filled `bgcolor: color, color: "#fff"` when selected, outlined `borderColor/color: color` when not |
| "No value" / empty | Italic `EmptyChip` (`text.secondary`, `fontStyle: "italic"`) |

Take colours from `theme/tokens.ts` (`STATUS_COLORS`, `SEVERITY_COLORS`, `LAYER_COLORS`, …) or the entity's own `color` — never a fresh hex.

**Search fields** get a `search` start adornment and, once non-empty, a `close` end-adornment button that clears them.

**The Columns tab** mirrors the Filters tab, plus:

- **A "Column order" section at the very top, collapsed by default** — `<ColumnOrderSection>` (`src/components/grid/ColumnOrderSection.tsx`), fed by the page's `columnOrder.orderedIds` / `applyOrder` (§3.6). It lists only the **visible** columns, and frozen ones first in their own `role="group"` block: pinning does not move a column in the grid's logical order, but AG Grid draws the whole pinned region ahead of everything unpinned, so a single flat list would disagree with the table and dragging a frozen row would produce no visible change at all. A drop across that boundary is a no-op — the freeze pin on each row is the way out, which is why the row is `[drag handle][label][ColumnFreezeToggle]` as flex siblings. Build the `items` from the **page's own column defs**, never from a static catalogue: that is what stops the id spaces drifting (Users stores visibility under `key` but the grid uses `colId`) and what covers columns no catalogue lists (Inventory's `core_status` exists only while archived cards are shown). The section deliberately does **not** participate in the tab's search box — reordering a filtered list by index is not sound.
- The handle carries `{...attributes} {...listeners}` and **`touchAction: "none"`** — without it the browser claims a touch drag as a scroll and cancels it, so the feature is dead on a phone. Put the drag transform in an inline `style`, never `sx`: `stylis-plugin-rtl` flips X translations in emotion-processed CSS. Pass translated `accessibility.announcements` (dnd-kit's defaults are hardcoded English) and an `accessibility.container` inside the section, because the mobile filter Drawer is a MUI `Modal` and `aria-hidden`s the rest of `document.body` where dnd-kit would otherwise put its live region.
- One `<MaterialSymbol>` per column in a second `<ListItemIcon>` (`minWidth: 24`) — the column picker is a list of glyph + label, not bare text.
- An italic **Select all** row with an `indeterminate` checkbox.
- A selected-count caption and a **Reset** that is `<ColumnsResetMenu>` (`src/components/grid/ColumnsResetMenu.tsx`): a text button styled like the sidebar's old Reset (its own label, `restart_alt` via `iconSize`, its `sx`), no wider, that opens a menu of **Reset columns** (`canResetColumns` / `onResetColumns` — the sidebar's old Reset rule) and **Reset widths** (`hasCustomWidths` / `onResetWidths` = `useColumnWidths().resetWidths`, or the page clearing its own widths map — the decisions grid). The button shows while either has something to reset; an item with nothing to reset is listed disabled. Never add a second control to the caption row.
- Locked columns render checked + `disabled`, wrapped in a `<Tooltip placement="right">` explaining why, with `"&.Mui-disabled": { opacity: 0.7 }` so they stay readable.
- **A freeze pin on every row** — `<ColumnFreezeToggle frozen onToggle/>` (`src/components/grid/ColumnFreezeToggle.tsx`), fed by the page's `columnFreeze.frozenColumns` / `toggleFrozen` (§3.6). It is the discoverable twin of the pin on the column header, and it must be a **sibling** of the `ListItemButton` inside a `Box sx={{ display: "flex" }}` — never a child, because a locked row disables its button and would swallow the pin's click, and a locked column is exactly the one worth freezing. Rows built with the shared `FilterCheckboxList` get it by passing `frozen` / `onToggleFrozen` on the item.

**Filter/column state is persisted** under a `turboea.<page>.prefs` localStorage key through a defensive loader that validates every field and falls back to defaults — a malformed or stale entry must never break the page. Column visibility, `frozenColumns` and `columnOrder` each get their own field.

✅ Do
- Give each new section a glyph, a count and an `onClear`, even when the section holds a single control.
- Keep the sidebar fully controlled: it receives `filters` / `visibleColumns` / `frozenColumns` and their setters, plus pre-built option lists. It fetches nothing itself.

❌ Don't
- Don't ship a section header without an icon, or an option row that is just a checkbox and text.
- Don't filter client-side over the fetched page when the grid pages server-side — that narrows one page, not the result set.

---

### 3.12 Report Toolbar Filters

A report's filter block is the tallest thing in its toolbar, so it collapses. Use
`features/reports/ReportFilterSection.tsx` — never hand-roll the header again (Portfolio
and Capability Map had duplicated it near-verbatim before it was extracted).

✅ Do
- Render it inside the report's existing `toolbar={<>…</>}` fragment, so the block stays
  inside `.report-toolbar` — print CSS hides that class wholesale, which is what keeps
  filter controls out of every PDF. Filter *information* reaches print through
  `printParams`, not the DOM.
- Keep it **expanded by default** and persist the collapse as `filtersCollapsed` in the
  report's saved-report config (the five-edit convention: `useState(false)` → restore with
  `if (cfg.filtersCollapsed != null)` → `getConfig()` → persist dep array → `handleReset`).
  The `!= null` guard is what lets a stored `false` survive.
- The one deliberate exception is a board whose content is the point rather than a report:
  the PPM portfolio (`features/ppm/PpmPortfolio.tsx`) starts its Filters section **folded**
  by default and remembers the fold, with the rest of the board's state, in
  `turboea.ppm.portfolio.prefs` (`features/ppm/ppmBoardPrefs.ts` — it has no saved-report
  config); the count chip on the folded header says filters are on. Reports stay expanded by
  default.
- Pass `count` — the **same integer the report puts in its print params** (both reports
  already compute `activeFilterCount`), so a collapsed section on screen and the printed
  header can never disagree. It counts what the section *contains*; a search box that lives
  in another toolbar row is not part of it.
- Let the header be a real button. The component gives you `aria-expanded`, `aria-controls`,
  a `role="region"` body and a focus ring for free — the vocabulary of §3.11's
  `FilterSectionHeader` (chevron → glyph → label → primary count chip) in report-toolbar
  typography.

**The Fields row** (the card's own fields) is one catalog and one row component, never a
hand-rolled list of `FilterSelect`s:

- The catalog is `buildFilterCatalog` (`src/lib/fieldFilters.ts`): every filterable field of
  the type's `fields_schema`, by section, each with its kind and whether it is shown by
  default. A field is shown by default when it is a facet field (`isFacetField`) of a section
  the admin did not switch off with **Hidden from filters** (`SectionDef.hideInFilters`). The
  module is a leaf (no API client, no metamodel hook, no feature import) so the account-less
  portal viewer can use it; labels come in through `sectionLabel` / `resolveField`.
- The row is `FieldFilters` (`src/components/filters/`): leading controls (the subtype
  select) first, then the fields shown by default in schema order, then the block's
  `fixed` filters (the portal's relation and tag filters), then the fields the person
  added in the order they added them (`filterFields`, then any other field holding a
  value — `rowsToRender`), and **last** the dashed **Add filter** chip (`AddFilterMenu`),
  rendered **only when something is addable**: what the chip adds appears just before it. An added row has a remove
  button that also clears its value (`removeFilterField`).
- `filterFields` is display state: never counted, described or matched. **Clear all** clears
  values and keeps it (`clearCardFilterValues`); a report Reset and a card-type change empty
  it. It is persisted with the five-edit convention above, travels last in the PPM link
  (`encodeCardFilters`) and is stripped from a portal preset before it is sent.
- The section switch shapes the rows only. Colour, grouping and matching keep reading every
  facet field (`pickFacetFields` / `useCardFilterOptions().facetFields`), so a value held by
  a field of a hidden section still applies — and its row is shown.
- Kinds (`filterKindOf`): `facet` (a `FilterSelect`), `text` (`text`, `multiline_text`,
  `url`: a "contains" box), `number` (`number`, `percentage`, `cost`: a from and a to box),
  `date` (two `DateField`s). Only facets are ever shown by default; the others are added.
  Their values live in `attrConditions` (`{contains}` / `{min, max}` / `{from, to}`),
  separate from `attrFilters`, and follow the same rules: values, so **Clear all**, Reset and
  a type change clear them; persisted with the five-edit convention; encoded in the PPM link
  before `filterFields`; sent canonical in a portal preset.
- **A condition applies only when its field is in the reader's catalog** with the kind its
  shape names (`matchesConditions(attrs, conditions, kindByKey)`, `kindByKey` from
  `catalogKinds(catalog)` or `useCardFilterOptions().kindByKey`). The catalog leaves a `cost`
  field out unless `canViewCosts` (required — a report passes
  `usePermissions(user).canViewCostsGlobally`, the portal dialog `false`), so a saved report
  or link carrying a cost condition never narrows invisibly. Match, count
  (`countActiveFilters(v, kindByKey)`) and print (`describeActiveFilters({…, conditions})`)
  take the same `kindByKey`, which is what keeps the header count equal to the print lines.
- The text and number boxes report every keystroke; the report filters the cards it holds at
  once (no debounce). A surface that sends the value to a server debounces what it sends, never
  the control.

❌ Don't
- Don't nest the clear-all chip inside the toggle button. It is a **sibling** — a deletable
  chip inside a `<button>` is a second tab stop inside the first and needs `stopPropagation`
  on click *and* keydown to avoid toggling the section. Same reasoning as the freeze pin in
  §3.11's `FilterCheckboxList`.
- Don't add `unmountOnExit`: MUI's `Collapse` already applies `visibility: hidden`, so hidden
  controls leave the tab order, and `aria-controls` must keep resolving.
- Don't drop `width: "100%"` from the wrapper — it is what keeps the block on its own line in
  the wrapping flex toolbar, so collapsing never reflows the rows above it.
- Don't force-expand when a conditionally-rendered block reappears. A stored collapse is the
  user's preference; an effect there fights it on every toggle.

---

## 4. Internationalization

Every user-visible string must use a translation key. See `CLAUDE.md` for the full i18n contract (12 namespaces × 8 locales). Token names live in code; **labels** live in `src/i18n/locales/{lang}/{namespace}.json`.

---

## 5. Accessibility

- WCAG AA color contrast in the light **and** the dark theme: text 4.5:1, large text and meaningful marks 3:1. Who decides a text colour, and with which helper, is §3.18. If you add a token, check it against both papers (§7).
- Visible focus on every interactive element. Don't override the MUI focus ring without replacing it with something equally visible.
- Provide `aria-label` (translated) on icon-only buttons and `aria-labelledby` for chart regions.
- Don't communicate state with color alone — pair with an icon, a label, or text.

---

## 6. Do's and Don'ts

✅ Do
- Import status / severity / health / layer / card-type colors from `@/theme/tokens`.
- Use the MUI numeric spacing scale (`p: 2`, `gap: 1.5`).
- Reuse `MetricCard`, `ApprovalStatusBadge`, `LifecycleBadge`, `ReportShell`.
- Translate every user-visible string.
- Look at every UI change in both themes before calling it done (§3.18).

❌ Don't
- Put a fixed ink on a theme surface, inherited text on a fill you painted, or white on a `primary.main` fill (§3.18).
- Hardcode hex codes (`#4caf50`, `#1976d2`) in feature components.
- Use pixel literals in `sx` for spacing (`gap: "4px"` ❌, `gap: 0.5` ✅).
- Re-declare local copies of `APPROVAL_STATUS_COLORS`, `PRIORITY_COLORS`, etc.
- Introduce new icon sizes outside the `iconSize` scale.
- Add new card types or fields in code — they live in the metamodel (admin UI / seed data).

---

## 7. Adding a New Token

1. Decide the **semantic** name. Status? Severity? Layer? Card type?
2. **Reuse before you add — the palette does not grow.** A value within CIEDE2000 ΔE 5 of an existing token with the same kind of role *is* that token: reference it, or add a role alias (§2.12) when the meaning differs. A new hex value is only for a role nothing in the palette can carry, and two members of one scale or categorical group that must be told apart (severity steps, lifecycle phases, chart series, ramps) stay distinct. Brand marks and medal metals are never merged.
3. Add it to `src/theme/tokens.ts`. Use `as const`.
4. Add a row to the table in this doc (sec. 2).
5. If it's a status hue, also wire it into the MUI palette in `src/theme/index.ts`.
6. Confirm WCAG AA contrast against `#ffffff` and the dark `#1e1e1e` paper, for the role the token plays: 4.5:1 if it is ever text, 3:1 if it is only a mark or a fill. A hue that fails on one paper as text is a fill there, and goes through `readableTypeColor` when it must be text (§3.18).

### 3.13 Naming a Relation Type in the UI

A relation type is named by its **verb**, read from the side under view —
`useRelationLabel()` / `relationLabel(rt, locale, reverse)` (`hooks/useResolveLabel.ts`),
with `reverse=true` when the card under view sits at the target end. That holds anywhere the
type appears **alongside other relation types**: the inventory's filter facets and mass-edit
picker, `RelationCellPopover` sections, card detail's Relations groups, the Survey Builder's
relation list and the survey forms downstream of it, portals (admin and viewer), the
calculation token catalogue, the Portfolio / Capability Map / Matrix report facets and
legends, the diagram relation picker, and §3.10's edge labels.

The reason is **parallel structure**, not taste: those lists are heterogeneous, and a verb is
the only part of speech every relation type has. Swap one row to a noun and it reads as a
different kind of thing than its neighbours — you cannot turn *uses* into a noun to match it.
The model is Jira's inward/outward link labels, which our `label` / `reverse_label` pair
mirrors exactly.

**The one sanctioned exception is card detail's Lineage section**
(`features/cards/sections/SuccessorsSection.tsx`), which heads its two sub-lists
**Predecessors** and **Successors** (`cards:successors.*`). It earns the nouns because it is
a *dedicated* section holding one relation type: there is nothing to be non-parallel with, the
headings name two collections of cards rather than enumerating types, and the nouns are the
domain vocabulary EA practitioners bring from LeanIX. Lineage is excluded from six lists so it
cannot appear twice — card-detail Relations, Add Relations dialog, Descendant relations
drawer, Metamodel admin Relations tab, Metamodel graph, Type detail drawer
(`lib/successorRelation.ts`). It is **not** excluded anywhere else, which is exactly why the
verb has to work in a mixed list.

✅ Do
- Resolve the verb per **row/side**, never from the type's static `source_type_key ===
  cardTypeKey` test — that is true at both ends of a self-referencing type.
- Lead with the related **card type** and use the verb as a disambiguator where the surface
  already does (inventory facets: `Application · succeeds`).

❌ Don't
- Don't map a relation type to a noun in a list of relation types, however well the noun reads
  on its own. A survey row labelled *Successors* beside one labelled *uses* was #1091's
  second-guess fix and was reverted for this reason.
- Don't invent a second name for a relation type in one surface. If a verb reads badly, fix it
  in the metamodel — the verb is admin-editable and there is one definition.

### 3.14 Free Text and Links

A description, a comment, a note, a status report, a survey message — anything a person
typed — is rendered read-only through **`LinkifiedText`** (`components/LinkifiedText.tsx`),
which turns every `http://` / `https://` address into an MUI `Link` that opens in a new tab
(`target="_blank" rel="noopener noreferrer"`, `underline="hover"`, `wordBreak: "break-all"`).
It renders a **fragment** — text nodes and links, never a wrapper — so the call site keeps
its own `Typography` / `<li>` / `Alert` (variant, colour, `pre-wrap`, `noWrap`) and the swap
is one line: `{text}` → `<LinkifiedText text={text} />`. The tokenizer is the pure
`splitLinks` in `lib/linkify.ts`; it never produces HTML, so there is no injection surface.

Stored **rich text** (ADR and SoAW sections, a portal's card description) goes through
**`sanitizeRichHtml`** (`lib/richHtml.ts`) — never a bare `DOMPurify.sanitize`, which drops
`target` and leaves every anchor same-tab. The wrapper autolinks bare URLs in text nodes,
sanitises last so stored and generated anchors share one policy, stamps `target`/`rel` on
every anchor whose href is `http`, `https` or `mailto`, and strips any other href. It runs on
a private DOMPurify instance so the SVG-thumbnail sanitisers never inherit the hook. It also
removes what the editor never writes (`<style>`, forms, media, SVG, URL-taking attributes)
and keeps an inline `style` only as a table's or column's pixel width or a cell's
`text-align`, so a surface that renders stored HTML styles it with classes, never inline.

Detection in prose is **`http(s)://` only** — no bare `www.`, no bare e-mails — the same
allowlist the `url` field type enforces, chosen for zero false positives. `mailto:` is
accepted as an *href* (a `url`-typed value, a stored anchor) but never detected in text.

✅ Do
- Route every read-only rendering of user text through `LinkifiedText`, including AG Grid
  cells (`InventoryPage`'s `linkifiedCell`) and `ListItemText` primaries.
- Render a `url`-typed value as ONE whole link (its scheme may be `mailto:`), not through the
  tokenizer.
- Guard a native row-click handler with `closest("a")`: AG Grid's `onRowClicked` fires before
  React's `stopPropagation` can run, and `preventDefault` would cancel the link itself.

❌ Don't
- Don't linkify a truncated or line-clamped preview (a 100-character notification teaser, a
  nowrap grid summary): a cut URL is a broken link. The full text is one click away.
- Don't linkify model-generated text (TurboLens summaries): a URL the model emitted is not one
  the user chose to share.
- Don't pin `underline` or `color` on a `MuiLink` theme default to get this look — the
  component carries its own; ~30 unrelated bare `<Link>`s would change.

### 3.15 A Clickable Card Name in a List Row

A card name that opens the card — card detail's Hierarchy children, Relations rows and
Lineage lists — renders through **`ClickableCardName`** (`components/ClickableCardName.tsx`).
It draws the type icon (or a type-colour dot) as a **sibling** of the name and puts the
hover underline on the name span alone, so the icon and the gap are never underlined. The
whole row stays the click target. Pass **`to`** (`/cards/<id>`) and the row is a real router
link — an `<a href>` — so middle-click, Ctrl/Cmd-click and the browser's "Open in new tab"
work, while a plain left click still navigates in-app; `onClick` is then only a side effect
(close a drawer) and is skipped on modified clicks (`isModifiedClick`, `lib/modifiedClick.ts`).
Without `to`, `onClick` is the whole action. Each of the three sections used
to carry its own wrapper `Box` with `"&:hover": { textDecoration: "underline" }` holding
icon and name together — that is the drift this exists to end.

✅ Do
- Reach for `ClickableCardName` for any new list row whose name opens a card; pass `icon`
  + `iconColor` for a typed row, `dotColor` where the row is a relation.
- Open a card through a link (`to`, or `Chip component={RouterLink} to=… clickable`), never
  through `onClick={() => navigate(…)}` alone: a `div` with a click handler cannot be
  middle-clicked or opened in a new tab (#1335). A link's side effect skips modified clicks.

❌ Don't
- Don't put a hover underline on a flex wrapper that also holds an icon or a chip.
- Don't nest a link inside a link, or a button inside one: an `<a>` may not hold another
  `<a>`, and a chip inside a row link is a second control a keyboard user cannot tell from
  the row. Where a row also opens other cards (the sub-items drawer's `via` chips), the name
  is one link and each chip is its own link beside it (`Chip component={RouterLink}`), on a
  plain `ListItem` rather than a whole-row button.
- Don't swap it for a whole-row `ListItemButton` to "fix" the underline: the background wash
  is for rows that are entirely the control (search results), not for a row that also
  carries an unlink button, a link-type chip or links of its own.

### 3.16 Motion

Motion is feedback, never decoration, and nothing may depend on it to be understood. The
reference implementation is TurboRPG mode, gamified data quality
(`features/cards/gamification/`), which an administrator turns on in Settings → General →
Modules. The data quality ring (`DataQualityPill`) and the sticky score bar's figure — a
small outlined chip-button with a trailing chevron, tooltip **Raise score** — open one
breakdown; the docked side panel and its small-screen drawer
(`DataQualityBreakdownHost`) both show the one `DataQualityBreakdownContent` over
`useDataQualityBreakdown`; never fork a second copy.

A breakdown row jumps to where its slot is filled and asks that section to **open for
editing** (`CardDetailContent`'s `editOn(anchor)`, the Stakeholders tab's `addOn`): one
request object per jump, carrying its nonce and what to edit (`fieldKey`, `tagGroupId`,
`relation`). A section acts on it through `useEditRequest(request, canAct, act)`
(`hooks/useEditRequest.ts`): once per request, never again after a remount (a Card-tab
section remounts when the user returns to the tab), and **deferred until `canAct`** — the
user's edit rights plus whatever loads after mount (the tag groups, the relation list and
types). A field is focused through its edit wrapper's `data-field-key`
(`focusFieldControl`). No request, or no edit rights, leaves the jump an expand-and-scroll.

- **Durations** (Material 3 range): 100–200 ms for state changes (a pop is 300 ms with its
  overshoot, the impact flash 180 ms), **500 ms** for fills (`FILL_MS`), **650 ms** for a
  flight (`FLIGHT_MS`), and at most **1.2 s** for a celebration (`CONFETTI_MS`). The
  constants live in `gamification/scoreGain.ts`; reuse them.
- **Easing tokens**: `EASE_DECELERATE` (`cubic-bezier(0, 0, 0, 1)`) for fills and anything
  that arrives; `EASE_OVERSHOOT` (`cubic-bezier(0.34, 1.56, 0.64, 1)`) for a pop only —
  never on a bar or a number, which must land exactly on the value.
- **Animate `transform` and `opacity` only.** A bar grows with `transform: scaleX(...)` from
  its start edge, a ring pulses with `scale` + `opacity`; never `width`, `height`, `top`,
  `left` or `box-shadow`, which relayout or repaint every frame.
- **Glow rule**: a glow is a **static** `box-shadow` on its own element whose `opacity` is
  what animates (`dq-impact-glow`) — the shadow is painted once and the fade stays on the
  compositor. Never animate the shadow itself.
- **Flights** (something travelling from where the user acted to where the value lives, as
  `GainFlight` carries a gain from the saved section to the score): portal a
  `position: fixed`, `pointer-events: none` element into `document.body`, measure both ends
  once on mount with `getBoundingClientRect()`, and move it with the **Web Animations API**
  (`el.animate(keyframes, { duration, easing, fill: "forwards" })`) along a quadratic arc
  sampled into keyframes (`flightKeyframes`), `transform` + `opacity` only. Keep the duration
  **fixed** (`FLIGHT_MS`) — the arc and the distance scale, the timing does not — and let the
  landing (`onfinish`) be the moment the destination reacts, so the effect reads as cause
  and impact. Guard for a missing `Element.prototype.animate` with a timer of the same
  length, and skip the flight (react at once) when either end is missing or motion is
  reduced. A destination that is itself in transition must not be measured mid-way: a
  `Slide`-in bar hands its box over from `onEntered` and takes it back on `onExit`
  (`StickyScoreBar`'s `onFigureRef`), and the flight waits a short, fixed `TARGET_WAIT_MS`
  for a box that is not there yet before it gives up. Trailing copies run the same
  keyframes with a delay and `fill: "both"`.
- **Keyframes are a CSS string injected once** into a `<style>` element (`DQ_MOTION_CSS` /
  `injectDqMotionStyles`, the pattern of `TIMELINE_PULSE_KEYFRAMES`), and run through class
  names (`dq-pop`, `dq-float`, …). To replay a CSS animation without remounting, alternate
  two identical keyframes (`dq-pop` / `dq-pop-alt`).
- **Every animation respects `prefers-reduced-motion`**: the keyframes and the classes that
  play them sit inside `@media (prefers-reduced-motion: no-preference)`, a
  `@media (prefers-reduced-motion: reduce)` block switches them off, and components read
  `useReducedMotion()` to render the static fallback (instant values, a static chip, no
  particles).
- **Announce, don't only show**: a change that animates is also told once through an
  `aria-live="polite"` region.

✅ Do
- Celebrate gains only. A loss caused by the user's own edit may be shown as its toned-down
  mirror (points leaving: a drain, a count-down, a brief dim, an error-coloured "−X%"),
  never with a flash, a pop, particles or a caption; a reset or a failed save updates the
  value without movement.
- Keep celebrations rare and earned (milestones), behind the admin toggle, and remove their
  DOM when they finish (`setTimeout` cleared on unmount).
- Share the moving part between the places that show the same value (`ScoreBar` in the pill
  and the sticky bar), so they always move the same way.

❌ Don't
- Don't add a motion library; CSS keyframes and transitions cover it.
- Don't hardcode colours in keyframes or particles — take them from `@/theme/tokens`
  (`STATUS_COLORS`, `brand`) or the band colour (`bandColor`).
- Don't loop an animation or start one the user did not cause.

---

### 3.17 Help Text: One Shape

Admin-written help (a field's help text, a stakeholder role's description, a
lifecycle phase's help) has one shape, **`HelpTip`** (`src/components/HelpTip.tsx`):
a small `help` icon that shows the text in a tooltip on hover, keyboard focus
or tap. It renders nothing for empty text, so pass whatever the resolver returns.
The icon opens on a tap or click as well as on hover and focus (a second tap, a
tap elsewhere or Escape closes it), and its click is prevented, so inside a
control's `<label>` it never activates or focuses the field.

- **Read mode**: the icon sits beside the label, inside the label's `Typography`.
- **Edit mode**: the icon sits inside the control's floating label, after the
  label text, at `HELP_TIP_IN_LABEL_SIZE` (18 px, which the label's 0.75 scale
  renders level with the label text). Build the label with
  `labelWithHelp(text, help)`, which returns `{ label, notch }`: `label` goes to
  the visible label (`TextField label`, `InputLabel` children) and `notch` to
  the outline's notch label (`slotProps.input.label` on a `TextField`, `Select
  label`). A component that owns its label (`BooleanField`, `PercentageInput`)
  takes the icon as `labelAdornment` and builds the pair itself. `FieldEditor`
  (`features/cards/sections/cardDetailUtils.tsx`) does this for every core
  control type, so a form built on `FieldEditor` needs nothing more; an
  extension's own editor takes a string label, so its icon stays beside the
  control. Where a read-mode icon stays on screen while editing (the Lifecycle
  timeline above its date fields), the edit row gets none.
- **The notch gets the spacer, never the icon.** MUI renders an outlined
  control's label twice: the visible label and an invisible copy in the
  border's `<legend>` that only sizes the gap in the border line. An icon in
  both would leave a focusable, invisible duplicate tab stop in the legend, so
  the notch carries `HelpTipNotchSpacer`, the icon's width and nothing else. On
  a required field MUI appends the asterisk after the label's children, so it
  reads "Label (i) *".
- **Grids** use AG Grid's native `headerTooltip` on the column with the same text.
  A grid tooltip wraps at 300px (MUI's tooltip width) and renders `"\n"` as a
  line break, so join the parts of a tooltip with `"\n"`. Both come from the
  grid themes; do not style `.ag-tooltip` in a page.
- **Help beside a control and notes beside a value** (a report toolbar's question
  mark, a mark on a table row) are `HelpTip`s too; a note mark passes `icon`
  (`"info"`, `"link"`) and keeps its own `testId`. `HelpTip` stops the click, so
  a tap on a mark inside a clickable row shows the note and does not open the
  row. Never a hover-only `Tooltip` for information a touch user needs: MUI's
  tooltip opens on touch only after a long press, so on an iPad it never opens.

✅ Do
- Resolve the text with its localizing resolver (`useFieldHelp`,
  `useTypeDescription`, `useLifecyclePhaseHelp`) — never show the English
  column directly.
- Put the icon after the label text, in read mode and in the floating label in
  edit mode.

❌ Don't
- Don't hand-roll a `Tooltip` + icon for help text or a note (the Cost report's
  question marks did, and did nothing on a tap), don't add a second shape
  (a collapsible, an always-visible caption), and don't show the same help twice.
- Don't pass the icon to the notch label, and don't pin `shrink` / `notched` to
  make room for it (§3.5): the spacer sizes the gap.

---

### 3.18 Colour in Both Themes

The dark theme is not the light theme with a dark page: a colour that reads on
white can vanish on `#1e1e1e`, and the reverse. Until 2.243.0 nothing said who
decides a text colour, so the Process Map wrote dark ink on a dark header (1.1:1)
and white chip text on a white wash (1.05:1) ([#1522](https://github.com/vincentmakes/turbo-ea/issues/1522)).
These rules are the contract; the helpers are in `src/lib/color.ts`.

**The bar.** Text reaches **4.5:1** on what it sits on; large text (24 px, or
18.66 px bold) and a meaningful mark (an icon, a line, a chart shape) reach
**3:1**. In the light theme and in the dark one.

| # | Rule | How |
| --- | --- | --- |
| 1 | **The surface decides the ink.** | Text on a **theme surface** (`background.*`, `action.*`, a Paper, a Card) uses a theme text colour: `text.primary`, `text.secondary`, `<color>.contrastText`. Never a fixed ink there: `SCREEN_INK.onLightFill` on a surface that turns dark is dark on dark |
| 2 | **A fill you paint decides its own ink.** | Text on a token hue or a heat step takes `inkOn(fill)`: the soft dark ink where it reaches 4.5:1, white where that does, black or white on the mid-tones neither clears. Never the inherited text colour (white in the dark theme) and never a threshold on the value behind the fill |
| 3 | **A translucent wash is not a fill.** | `alpha(hue, 0.1)` shows the surface under it, so its text belongs to that surface (rule 1). `inkOn` answers `"inherit"` for anything that is not an opaque `#rrggbb` |
| 4 | **A chip on a painted fill moves away from the ink.** | Background `washOn(fill)` (a white wash under dark ink, a black one under white ink), text `inkOn(fill)`: the chip then contrasts at least as much as the text beside it. Never `alpha(white, …)` with inherited text |
| 5 | **A hue used as text, icon or line on paper is checked against that paper.** | `useReadableColor()` (`src/hooks/useReadableColor.ts`) gives `readable(hue)`, which is `readableTypeColor(hue, isDark)`: it lightens a dark hue on the dark paper and darkens a pale one on white. The deep tokens (`SEVERITY_COLORS.critical`, `RAG_COLORS.green`, `brand.primary`) are 3.3 to 3.6:1 on the dark paper: fine as a fill or an icon, not as text. A tinted chip (`alpha(hue, 0.12)` with the hue as text) and an outlined chip written in its hue take their text colour the same way. A filter sidebar's state chip takes both of its looks from `useStateChipSx()` (`src/components/filters/stateChipSx.ts`). A caption in a **palette** colour takes `paletteInk("success")` (`lib/color.ts`), the `dark` step on the light paper and the `light` step on the dark one, never `"success.dark"`: that step is darker than `main` and sinks into the dark paper |
| 6 | **Primary is per theme.** | `primary.main` is `brand.primary` in the light theme and `brand.primaryLight` in the dark one, so links, tabs and text buttons read on both papers. Blue **text** is `primary.main` (or `color="primary"`), never `brand.primary`. Text on a primary fill is `primary.contrastText`, never white: white on the dark theme's light blue is 1.75:1. `brand.primary` stays for what does not follow the theme (print, a chart token, a default colour stored as data) and for icons, where 3:1 is enough |
| 7 | **A scale is a pair.** | A ramp or a categorical palette is a `{ light, dark }` token pair picked with `theme.palette.mode` (`CHART_SEQUENTIAL`, `HEATMAP_RAMP`, `HEAT_SCALES`). A dark scale that carries text stays dark enough for white on every step |
| 8 | **A highlight is a wash of the theme.** | A selected, hovered or drop-target background is `action.selected` / `action.hover` or `alpha(theme.palette.primary.main, …)`. `"primary.50"`, `"grey.50"` and the like are either not in the palette (they render nothing) or a fixed light fill under light text |
| 9 | **A third-party canvas is themed through its own tokens.** | bpmn-js (`bpmnStyles.ts`, the `--bio-*` variables), DrawIO, ECharts (`echartsTheme.ts`), AG Grid, React Flow, TipTap. A surface that stays light in the dark theme on purpose (an ArchiMate stencil, §3.10) sets its own dark ink |

**Printing is unchanged**: a report prints on white, a card prints its own
surface, and `print.css` re-inks the text a dark-theme report sets directly on
the page.

**The one exception: admin-chosen colours keep `readableTextColor`.** A card
type's, tag's or option's colour is data, and `readableTextColor` is biased to
white on purpose so the seeded palette keeps the look it has always had; white
on Provider orange is 2:1 in both themes. That is a decision about the default
palette, not a dark-theme defect, and `inkOn` is not a drop-in replacement for
it.

✅ Do
- Reach for `inkOn` / `washOn` whenever a component sets a `bgcolor` that is not
  a theme token and puts text on it.
- Pass the theme's mode to anything that picks a shade (`heatShade(scale, ratio, mode)`).
- Write with a hue through `useReadableColor()`, and with a palette colour
  through `paletteInk()`.
- Open the screen in the dark theme (profile menu) before you call a UI change done.

❌ Don't
- Don't write `color: SCREEN_INK.onLightFill` (or `grey[900]`, or `common.black`)
  on a surface the theme paints.
- Don't write `color: "common.white"` on a fill whose colour you do not control:
  a primary fill, a severity hue, a heat step.
- Don't pick an ink from the data (`value > max * 0.65 ? white : dark`): two
  scales with different ends need two thresholds, and both were wrong.
- Don't write `color: hue` beside `bgcolor: alpha(hue, …)` or `borderColor: hue`:
  the hue was tuned for white paper. Don't write `color: "primary.dark"` (or any
  `.dark` step) as text.
- Don't lay a white wash (`alpha(common.white, 0.85)`) under a control that
  inherits the theme's text colour; wash with `background.paper`.

Guard tests: `lib/color.test.ts` (`inkOn` reaches 4.5:1 on every grey),
`features/reports/heatScale.test.ts` (every 5 % step of every scale in both
themes), `theme/buildTheme.test.ts` (primary per theme),
`hooks/useReadableColor.test.tsx`, `components/filters/stateChipSx.test.ts`, and the dark-theme
cases in `ProcessMapReport.mutation.test.tsx` and
`CapabilityMapReport.fixes.test.tsx`.

---

## 8. Related Files

- [`src/theme/tokens.ts`](./src/theme/tokens.ts) — design tokens
- [`src/theme/index.ts`](./src/theme/index.ts) — `buildTheme()` and re-exports
- [`src/lib/color.ts`](./src/lib/color.ts) — `inkOn`, `washOn`, `readableTypeColor`, `readableTextColor`, `contrastRatio` (§3.18)
- [`src/components/LinkifiedText.tsx`](./src/components/LinkifiedText.tsx) — free text with clickable addresses (§3.14)
- [`src/lib/richHtml.ts`](./src/lib/richHtml.ts) — the one sanitiser for stored rich text (§3.14)
- [`src/components/MaterialSymbol.tsx`](./src/components/MaterialSymbol.tsx)
- [`src/features/reports/MetricCard.tsx`](./src/features/reports/MetricCard.tsx)
- [`src/features/reports/ReportShell.tsx`](./src/features/reports/ReportShell.tsx)
- [`src/components/ApprovalStatusBadge.tsx`](./src/components/ApprovalStatusBadge.tsx)
- [`src/components/LifecycleBadge.tsx`](./src/components/LifecycleBadge.tsx)
- Project conventions: [`../CLAUDE.md`](../CLAUDE.md), [`../CONTRIBUTING.md`](../CONTRIBUTING.md)
