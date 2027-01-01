/**
 * Column freeze (a.k.a. pinning) for every AG Grid in the app.
 *
 * AG Grid *renders* pinned columns in Community (`colDef.pinned`), but the UI
 * that lets a user pin one — the column menu's "Pin column" submenu — is an
 * Enterprise feature. This module supplies that missing affordance in a way
 * that works on any of our grids:
 *
 *   1. `headerComponentParams` feeds the stock header component a custom
 *      *template*. That keeps every default behaviour intact (sorting, the
 *      sort indicator, the filter button and its active state, the menu
 *      button, keyboard nav) and only adds two extra elements: a "freeze"
 *      pin shown while hovering an unfrozen column, and an "unfreeze" pin
 *      shown permanently on a frozen one. Which of the two is visible is
 *      decided purely in CSS by whether the header cell sits inside the
 *      header row's pinned section (`PINNED_LEFT_HEADER` below), so there is
 *      no state to keep in sync with the grid.
 *   2. A capture-phase click listener on the grid's wrapper element turns a
 *      click on either pin into `setColumnsPinned()`. Capture phase (plus
 *      swallowing the preceding `mousedown`) is what stops the same click
 *      from also sorting the column or starting a column drag.
 *
 * "Frozen" always means the edge a row starts at: the left, and the right in a
 * right-to-left grid (`leadingEdge`). AG Grid keeps a `pinned: "left"` at the
 * physical left in both directions, so a grid passes the direction it runs in
 * as `enableRtl`, the same value it gives AG Grid. Only column ids are ever
 * stored, never a side, so a preference holds in both directions.
 *
 * The same toggle is offered a second way — a pin on every row of the grid's
 * Columns tab (`ColumnFreezeToggle`), fed by the `frozenColumns` /
 * `toggleFrozen` members returned here — so the feature is findable without
 * hovering a header.
 *
 * Persistence is the caller's, in one of two shapes:
 *
 *   - **The page already persists a full `getColumnState()` snapshot**
 *     (Inventory). `pinned` rides along in it, so pass `frozen` derived from
 *     that snapshot, omit `onFrozenChange`, and do NOT call `applyFrozen()` —
 *     the page's existing `onColumnPinned` capture closes the loop.
 *   - **The page persists only a slice of prefs** (Risk, Compliance, Users,
 *     Resources, Audit log, ADR). Pass `frozen` + `onFrozenChange` and run the
 *     column defs through `applyFrozen()`, which stamps `pinned` from `frozen`.
 *
 * Column *order* is the sibling feature, owned the same way — see
 * `useColumnOrder` / `columnOrder.ts`. Wire both syncs on one `onDragStopped`.
 */
import { useCallback, useEffect, useMemo, useRef } from "react";
import type { RefObject } from "react";
import type { ColDef, ColumnState, GridApi } from "ag-grid-community";
import type { AgGridReact } from "ag-grid-react";
import type { SxProps, Theme } from "@mui/material";
import { useTranslation } from "react-i18next";
import { colIdOf, isInternalColId, sameOrder } from "./columnOrder";
import { installCellHoverTitles } from "./cellHoverTitle";

/** Marker class on both pins — the click delegate keys on it. */
export const FREEZE_TOGGLE_CLASS = "tea-freeze";
/**
 * AG Grid's auto-generated row-selection column — colId prefix
 * `ag-Grid-SelectionColumn` since v33 (`ag-Grid-ControlsColumn` in v32,
 * kept as a fallback). AG Grid locks it in first position, which only orders
 * it within its own region — so as soon as the user freezes a column, the
 * checkboxes end up *after* the pinned region. Pinning it too keeps it
 * genuinely first; see `selectionColumnDef` below.
 */
const CONTROLS_COLUMN_SELECTOR =
  '[col-id^="ag-Grid-SelectionColumn"], [col-id^="ag-Grid-ControlsColumn"]';

/**
 * Where AG Grid 37 draws pinned columns. There is one row element per row
 * (header row included), and inside it the pinned cells sit in their own
 * sticky section, `.ag-grid-pinned-left-cells` / `-right-cells`, beside the
 * `.ag-grid-scrolling-cells`. The separate pinned header and body containers
 * of AG Grid 35 and earlier (`.ag-pinned-left-header`,
 * `.ag-pinned-left-cols-container`) no longer exist, so the same class names
 * the section in the header and in every body row: `.ag-header` / `.ag-row`
 * is what tells the two apart.
 */
export const PINNED_LEFT_HEADER = ".ag-header .ag-grid-pinned-left-cells";
export const PINNED_RIGHT_HEADER = ".ag-header .ag-grid-pinned-right-cells";
export const PINNED_LEFT_ROW_CELLS = ".ag-row .ag-grid-pinned-left-cells";
export const PINNED_RIGHT_ROW_CELLS = ".ag-row .ag-grid-pinned-right-cells";
/** The pinned cell of a body row that draws the section's divider, per side. */
export const LEFT_DIVIDER_CELL = ".ag-cell-last-left-pinned";
export const RIGHT_DIVIDER_CELL = ".ag-cell-first-right-pinned";
/** The box inside a pinned section; in the header it draws the divider. */
export const PINNED_SECTION_WRAPPER = ".ag-grid-container-wrapper";

/** The header's filter button, named by our own header template. */
export const HEADER_FILTER_BUTTON = ".ag-header-cell-filter-button";

/** The physical side a row starts at, which is where frozen columns go. */
export function leadingEdge(enableRtl: boolean): "left" | "right" {
  return enableRtl ? "right" : "left";
}

/**
 * A `getColumnState()` snapshot with `pinned` naming the reading direction, not
 * the screen: `"left"` is the leading edge in every language. That is how a
 * layout is stored (browser prefs, saved views), so a view saved in Arabic
 * opens with the same columns frozen in English, and the other way round.
 */
export function storedColumnState<S extends Pick<ColumnState, "pinned">>(
  state: S[],
  enableRtl: boolean,
): S[] {
  if (!enableRtl) return state;
  return state.map((col) =>
    col.pinned ? { ...col, pinned: col.pinned === "right" ? "left" : "right" } : col,
  );
}

/** Shown on hover over a column that is not frozen. */
const FREEZE_ACTION_CLASS = "tea-freeze-do";
/** Shown permanently on a frozen column. */
const UNFREEZE_ACTION_CLASS = "tea-freeze-undo";

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/**
 * The stock AG Grid header template (every `data-ref` preserved, so the
 * default header component wires up exactly as it normally would) plus the
 * two pin toggles. They are the *first* children of the label container,
 * which is `flex-direction: row-reverse`, so the pin renders at the outer
 * edge of the header cell rather than inside the ellipsised label.
 */
export function buildFreezeHeaderTemplate(freezeLabel: string, unfreezeLabel: string): string {
  const freeze = escapeHtml(freezeLabel);
  const unfreeze = escapeHtml(unfreezeLabel);
  return (
    `<div class="ag-cell-label-container" role="presentation">` +
    `<span class="material-symbols-outlined ${FREEZE_TOGGLE_CLASS} ${FREEZE_ACTION_CLASS}" role="button" tabindex="-1" title="${freeze}" aria-label="${freeze}">push_pin</span>` +
    `<span class="material-symbols-outlined ${FREEZE_TOGGLE_CLASS} ${UNFREEZE_ACTION_CLASS}" role="button" tabindex="-1" title="${unfreeze}" aria-label="${unfreeze}">push_pin</span>` +
    `<span data-ref="eMenu" class="ag-header-icon ag-header-cell-menu-button" aria-hidden="true"></span>` +
    `<span data-ref="eFilterButton" class="ag-header-icon ag-header-cell-filter-button" aria-hidden="true"></span>` +
    `<div data-ref="eLabel" class="ag-header-cell-label" role="presentation">` +
    `<span data-ref="eText" class="ag-header-cell-text"></span>` +
    `<span data-ref="eFilter" class="ag-header-icon ag-header-label-icon ag-filter-icon" aria-hidden="true"></span>` +
    `<ag-sort-indicator data-ref="eSortIndicator"></ag-sort-indicator>` +
    `</div>` +
    `</div>`
  );
}

/** The dividers of a pinned section, left or right, holding only the checkboxes. */
const CHECKBOXES_ONLY_DIVIDERS = [
  ...[PINNED_LEFT_HEADER, PINNED_RIGHT_HEADER].map(
    (section) =>
      `& ${section}:not(:has(.ag-header-cell:not(${CONTROLS_COLUMN_SELECTOR}))) ${PINNED_SECTION_WRAPPER}`,
  ),
  ...(
    [
      [PINNED_LEFT_ROW_CELLS, LEFT_DIVIDER_CELL],
      [PINNED_RIGHT_ROW_CELLS, RIGHT_DIVIDER_CELL],
    ] as const
  ).map(
    ([section, dividerCell]) =>
      `& ${section}:not(:has(.ag-cell:not(${CONTROLS_COLUMN_SELECTOR}))) .ag-cell${dividerCell}`,
  ),
].join(", ");

/**
 * Styles for the grid wrapper. Spread into the wrapper's `sx` alongside
 * whatever the page already sets.
 *
 * Visibility rules, in order:
 *  - both pins hidden by default;
 *  - hovering a header cell reveals the "freeze" pin;
 *  - a header cell inside the pinned section always shows the "unfreeze"
 *    pin (filled, in the primary colour) and never the "freeze" one — the
 *    hover rule is out-specificity'd rather than `!important`-ed;
 *  - without hover (touch), the pin is always visible.
 */
export const columnFreezeSx: SxProps<Theme> = {
  [`& .${FREEZE_TOGGLE_CLASS}`]: {
    display: "none",
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
    cursor: "pointer",
    fontSize: 16,
    lineHeight: 1,
    marginInlineStart: "2px",
    marginInlineEnd: "2px",
    color: "text.secondary",
    opacity: 0.6,
    "&:hover": { opacity: 1, color: "primary.main" },
  },
  [`& .${UNFREEZE_ACTION_CLASS}`]: {
    fontVariationSettings: "'FILL' 1",
    color: "primary.main",
    opacity: 0.85,
  },
  [`& .ag-header-cell:hover .${FREEZE_ACTION_CLASS}`]: { display: "inline-flex" },
  [`& ${PINNED_LEFT_HEADER} .${UNFREEZE_ACTION_CLASS}, & ${PINNED_RIGHT_HEADER} .${UNFREEZE_ACTION_CLASS}`]:
    { display: "inline-flex" },
  [`& ${PINNED_LEFT_HEADER} .ag-header-cell:hover .${FREEZE_ACTION_CLASS}, & ${PINNED_RIGHT_HEADER} .ag-header-cell:hover .${FREEZE_ACTION_CLASS}`]:
    { display: "none" },
  "@media (hover: none)": {
    [`& .ag-header-cell .${FREEZE_ACTION_CLASS}`]: { display: "inline-flex" },
    [`& ${PINNED_LEFT_HEADER} .ag-header-cell .${FREEZE_ACTION_CLASS}, & ${PINNED_RIGHT_HEADER} .ag-header-cell .${FREEZE_ACTION_CLASS}`]:
      { display: "none" },
  },
  // Touch: a 16px glyph with 2px margins is far below the ~44px target Apple
  // recommends, and it sits right next to the filter button — tapping the pin
  // on an iPad took several tries and often hit the filter instead. Grow the
  // hit area with padding (the click delegate keys on the element, so padding
  // counts) and push the pin away from its neighbours. Negative block margin
  // keeps the taller box from stretching the header row.
  "@media (pointer: coarse)": {
    [`& .${FREEZE_TOGGLE_CLASS}`]: {
      padding: "10px 8px",
      marginBlock: "-10px",
      marginInlineStart: "6px",
      marginInlineEnd: "2px",
      opacity: 0.8,
    },
  },
  // The pins are an on-screen affordance only.
  "@media print": {
    [`& .${FREEZE_TOGGLE_CLASS}`]: { display: "none" },
  },
  // Since v37 AG Grid keeps 8px between a column's name and its filter button,
  // which cut names that fitted at our columns' default widths ("Reference",
  // "Events", "Last modified"). Back to none, as up to v36.
  [`& ${HEADER_FILTER_BUTTON}`]: { marginInline: 0 },
  // The row-selection column is pinned permanently (see `selectionColumnDef`)
  // so a frozen column can never come before it. On a grid where the user has
  // frozen nothing that would still draw AG Grid's pinned-region divider after
  // the checkboxes, which reads as a frozen column that isn't one — so drop the
  // divider while the pinned region holds nothing else. AG Grid 37 draws it
  // twice: on the section's inner wrapper in the header, and on one pinned cell
  // of each body row; as a `border-right` for the left section and a
  // `border-left` for the right one (the leading side right to left). The rules
  // ask whether the section holds any other column, never whether the checkbox
  // cell is the one drawing the divider: that depends on the direction too.
  // `borderInline` and not a physical side, which the app's RTL stylesheet
  // would mirror to the side that has no divider.
  [CHECKBOXES_ONLY_DIVIDERS]: { borderInline: "none" },
};

/**
 * Spread into `<AgGridReact selectionColumnDef=…>` on any grid with row
 * selection. Pinning the checkbox column is what keeps it outermost once the
 * user freezes something: pinned columns render in their own region, ahead of
 * everything unpinned, so an unpinned checkbox column would sit *after* the
 * frozen columns. `lockPosition` (AG Grid sets it on this column itself: `"left"`,
 * or `"right"` under `enableRtl`) then holds it at the outer edge of the pinned
 * region.
 *
 * `lockPinned` is what stops AG Grid taking the checkboxes away again. Since
 * v33 the grid auto-unpins columns whenever the pinned region would leave the
 * centre viewport under 50px, and it walks the pinned columns from index 0 —
 * where this 50px column always sits — so the checkboxes are the *first* thing
 * it sacrifices, after which they scroll away with the content. There is a
 * global veto for that (`keepSelectionColumnPinned`, registered in
 * `lib/agGridSetup.ts`), but `processUnpinnedColumns` is an *initial* grid
 * option, so any grid constructed without that module in its import graph has
 * no veto at all. `lockPinned` needs no such registration:
 * `getPinnedColumnsOverflowingViewport` skips a locked column outright, before
 * the veto is ever consulted. It also blocks the drag-to-unpin paths, and
 * `toggleFrozen` below already refuses to act on a locked column — so the user
 * cannot release it from the header pin or the sidebar either. It does not
 * affect `colDef.pinned` at column creation, nor the `setColumnsPinned` API.
 *
 * Static rather than derived from the frozen set: there is nothing per-page to
 * vary, and a stable object identity avoids churning AG Grid's managed
 * `selectionColumnDef` property listener on every render.
 */
export const freezeSelectionColumnDef: ColDef = { pinned: "left", lockPinned: true };
/** The same column in a grid that runs right to left. */
export const freezeSelectionColumnDefRtl: ColDef = { pinned: "right", lockPinned: true };

export interface UseColumnFreezeOptions {
  /**
   * colIds currently frozen to the leading edge. Feeds `frozenColumns` (which
   * the sidebar's pins render from) and `applyFrozen`.
   */
  frozen?: string[];
  /**
   * Called with the new frozen list after a toggle. Omit when the page
   * persists AG Grid's own column state — its `onColumnPinned` capture
   * already records `pinned`, and a second writer would fight it.
   */
  onFrozenChange?: (frozen: string[]) => void;
  /**
   * The direction the grid runs in: the value it passes to
   * `<AgGridReact enableRtl>`. Frozen columns and the checkboxes then sit at
   * the edge a row starts at. Not read from the interface language, because a
   * grid that does not set `enableRtl` is laid out left to right in Arabic too
   * and would get them at the far end. Omitted, that is what it is taken for.
   */
  enableRtl?: boolean;
}

export interface ColumnFreeze {
  /** Attach to the element wrapping `<AgGridReact>`. */
  containerRef: RefObject<HTMLDivElement | null>;
  /**
   * Pass to `<AgGridReact selectionColumnDef=…>` on grids with row selection,
   * so the checkbox column stays ahead of every frozen column.
   */
  selectionColumnDef: ColDef;
  /** Spread into `defaultColDef`. */
  headerComponentParams: { template: string };
  /** Spread into the wrapper's `sx`. */
  sx: SxProps<Theme>;
  /** Controlled mode: stamps `pinned` onto column defs from `frozen`. */
  applyFrozen: <T extends ColDef>(cols: T[]) => T[];
  /** Currently frozen colIds — feeds the sidebar's Columns tab. */
  frozenColumns: Set<string>;
  /**
   * Freeze / unfreeze one column. The header pin runs through this, and so
   * does the sidebar's per-column pin, so the two can never diverge.
   */
  toggleFrozen: (colId: string) => void;
  /**
   * Re-read the frozen set from the grid. Wire alongside `syncFromGrid` (see
   * `useColumnOrder`) on `onDragStopped`: AG Grid lets a user *drag* a column
   * into the pinned region, which never went through `toggleFrozen`, so the
   * next `applyFrozen()` rebuild would stamp `pinned: null` back over it.
   * No-ops when nothing changed, and when the page persists AG Grid's own
   * column state instead (no `onFrozenChange`).
   */
  syncFrozenFromGrid: () => void;
}

/**
 * Grids hold on to either the `<AgGridReact>` instance or the bare `GridApi`
 * captured in `onGridReady` — accept both rather than forcing a second ref.
 */
export type GridApiSource<TData> = AgGridReact<TData> | GridApi<TData> | null;

export function apiOf<TData>(source: GridApiSource<TData>): GridApi<TData> | null {
  if (!source) return null;
  return "api" in source ? ((source.api as GridApi<TData> | undefined) ?? null) : source;
}

/**
 * The colIds the grid currently has pinned to the leading edge.
 *
 * AG Grid's own generated columns are excluded. The selection column is
 * permanently pinned (see `freezeSelectionColumnDef`), so it turns up in every
 * `getColumnState()` read — and without this filter its id would be published
 * to `onFrozenChange` and persisted into each page's saved freeze list and
 * into saved views, as a phantom nobody can unfreeze. Same guard
 * `useColumnOrder` applies to the stored order.
 */
function frozenIdsFromGrid<TData>(api: GridApi<TData>, edge: "left" | "right"): string[] {
  return api
    .getColumnState()
    .filter((c) => c.pinned === edge && c.colId && !isInternalColId(c.colId))
    .map((c) => c.colId as string);
}

export function useColumnFreeze<TData = unknown>(
  gridRef: RefObject<GridApiSource<TData>>,
  options: UseColumnFreezeOptions = {},
): ColumnFreeze {
  const { t } = useTranslation("common");
  const containerRef = useRef<HTMLDivElement | null>(null);
  const edge = leadingEdge(options.enableRtl ?? false);

  // Read through refs so the listener is installed once and never goes stale.
  const onFrozenChangeRef = useRef(options.onFrozenChange);
  onFrozenChangeRef.current = options.onFrozenChange;
  const frozenRef = useRef(options.frozen);
  frozenRef.current = options.frozen;

  const headerComponentParams = useMemo(
    () => ({ template: buildFreezeHeaderTemplate(t("grid.freezeColumn"), t("grid.unfreezeColumn")) }),
    [t],
  );

  // The one place a column's frozen state flips — the header pin and the
  // sidebar's Columns tab both come through here.
  const toggleFrozen = useCallback(
    (colId: string) => {
      const api = apiOf(gridRef.current);
      if (!colId || !api) return;
      const column = api.getColumn(colId);
      if (!column || column.getColDef().lockPinned) return;

      api.setColumnsPinned([colId], column.getPinned() ? null : edge);

      onFrozenChangeRef.current?.(frozenIdsFromGrid(api, edge));
    },
    [gridRef, edge],
  );

  // A column can also become frozen without passing through `toggleFrozen`:
  // AG Grid Community lets the user drag one into the pinned region. Nothing
  // captured that, so the next `applyFrozen()` rebuild stamped `pinned: null`
  // back over it — invisible while rebuilds were rare, immediate now that a
  // header drag writes a column order and therefore rebuilds every time.
  const syncFrozenFromGrid = useCallback(() => {
    const onFrozenChange = onFrozenChangeRef.current;
    const api = apiOf(gridRef.current);
    if (!api || !onFrozenChange) return;
    const next = frozenIdsFromGrid(api, edge);
    if (sameOrder(next, frozenRef.current ?? [])) return;
    onFrozenChange(next);
  }, [gridRef, edge]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const handler = (event: Event) => {
      const target = event.target as HTMLElement | null;
      if (!target?.closest?.(`.${FREEZE_TOGGLE_CLASS}`)) return;
      // Keep the interaction off AG Grid's own header handlers: `mousedown`
      // would start a column drag, `click` would progress the sort — and on
      // touch devices AG Grid handles the tap through its OWN touch listener
      // (tap-to-sort) and prevents the default, so the synthetic `click`
      // never fires at all: a pin tap on an iPad sorted the column and never
      // froze anything. Capture-phase touch handling stops the tap before it
      // reaches the header cell, and the touchend preventDefault suppresses
      // the synthetic click so the toggle cannot run twice.
      event.preventDefault();
      event.stopPropagation();
      if (event.type !== "click" && event.type !== "touchend") return;

      const colId = target.closest(".ag-header-cell")?.getAttribute("col-id");
      if (colId) toggleFrozen(colId);
    };

    // Touch listeners must be explicitly non-passive to be allowed to call
    // preventDefault.
    el.addEventListener("mousedown", handler, true);
    el.addEventListener("click", handler, true);
    el.addEventListener("touchstart", handler, { capture: true, passive: false });
    el.addEventListener("touchend", handler, { capture: true, passive: false });
    // Full text on hover for plain cells (`cellHoverTitle.ts`), on every grid.
    const uninstallHoverTitles = installCellHoverTitles(el);
    return () => {
      uninstallHoverTitles();
      el.removeEventListener("mousedown", handler, true);
      el.removeEventListener("click", handler, true);
      el.removeEventListener("touchstart", handler, true);
      el.removeEventListener("touchend", handler, true);
    };
  }, [toggleFrozen]);

  // Key on the *contents* of `frozen`, not the array identity — callers hold
  // it in state and would otherwise hand us a fresh array on every render.
  const frozenKey = options.frozen ? JSON.stringify(options.frozen) : null;
  const frozenColumns = useMemo(
    () => new Set<string>(frozenKey === null ? [] : (JSON.parse(frozenKey) as string[])),
    [frozenKey],
  );
  const applyFrozen = useCallback(
    <T extends ColDef>(cols: T[]): T[] => {
      if (frozenKey === null) return cols;
      const frozen = new Set<string>(JSON.parse(frozenKey) as string[]);
      return cols.map((col) => ({ ...col, pinned: frozen.has(colIdOf(col)) ? edge : null }) as T);
    },
    [frozenKey, edge],
  );

  // Stable identity: pages list this in `useMemo` dependency arrays around
  // their column defs, and a new object every render would rebuild — and
  // re-hand AG Grid — the whole column set on each one.
  return useMemo(
    () => ({
      containerRef,
      selectionColumnDef: edge === "right" ? freezeSelectionColumnDefRtl : freezeSelectionColumnDef,
      headerComponentParams,
      sx: columnFreezeSx,
      applyFrozen,
      frozenColumns,
      toggleFrozen,
      syncFrozenFromGrid,
    }),
    [edge, headerComponentParams, applyFrozen, frozenColumns, toggleFrozen, syncFrozenFromGrid],
  );
}
