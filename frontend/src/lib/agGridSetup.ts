/**
 * AG Grid module registration + shared themes — import this from every page
 * that renders an <AgGridReact>.
 *
 * Since AG Grid 33 module registration is mandatory. We register
 * AllCommunityModule (tree-shaking individual feature modules is not worth
 * the churn for seven grids that collectively use most of Community).
 *
 * AG Grid 37 draws the grid with ONE native scroll container
 * (`.ag-grid-viewport`, header inside it) and one element per row, pinned
 * cells being a sticky section of that row. Our Community re-implementations
 * in src/components/grid/ hang off those elements: PINNED_LEFT_HEADER and its
 * siblings in useColumnFreeze, STICKY_HOST_PARENT / STICKY_BAR_TOP in
 * useRowGrouping, GRID_VIEWPORT_SELECTOR in dragFill. None of it is public
 * API, and v36 replaced all of it once already. Before a major bump, check
 * each in a real browser; `agGridInternals.sourceScan.test.ts` says which
 * names are gone, never whether the ones that stayed still mean the same.
 *
 * Theming uses the Theming API (default since v33; the legacy CSS themes
 * are deprecated). themeQuartz is the same Quartz design the app used via
 * the legacy ag-theme-quartz.css; colorSchemeDark matches the old
 * ag-theme-quartz-dark. The Theming API still emits the --ag-* CSS custom
 * properties (e.g. --ag-background-color, --ag-row-hover-color,
 * --ag-row-border) that the shared grid hooks read.
 *
 * Deliberately NOT imported from main.tsx: all grid pages are React.lazy,
 * and an eager import here would pull AG Grid into the main bundle.
 */
import {
  AllCommunityModule,
  ModuleRegistry,
  colorSchemeDark,
  enableDevValidations,
  provideGlobalGridOptions,
  themeQuartz,
} from "ag-grid-community";
import type { FilterOpenedEvent } from "ag-grid-community";

ModuleRegistry.registerModules([AllCommunityModule]);

// Since v36 AllCommunityModule no longer validates: an unknown or conflicting
// grid option is ignored without a word, and every other message shrinks to an
// error number. Under `npm run dev` and Vitest we ask for the full checks back
// (the production build drops the branch). On the console only: by default they
// also open a panel over the grid's rows, which hides the page being worked on
// and would put AG Grid's own text into what a test reads from the DOM.
if (import.meta.env.DEV) enableDevValidations({ showOverlayOn: [] });

/**
 * Veto for AG Grid's viewport guard. Since v33 the grid auto-unpins columns
 * whenever the pinned region would leave the centre viewport under 50px
 * (`keepPinnedColumnsNarrowerThanViewport`) — and it sacrifices the 50px
 * auto row-selection column first, permanently: once stripped, neither
 * `setColumnsPinned` nor `applyColumnState` will re-pin it. On an iPad with
 * the filter sidebar open, freezing one column was enough to trigger it and
 * the checkboxes jumped to the first unpinned slot. This callback is AG
 * Grid's sanctioned escape hatch: it receives the columns the guard wants
 * to unpin and returns the ones actually allowed — everything except the
 * selection column. Frozen DATA columns may still be relieved; the freeze
 * hook's `syncFrozenFromGrid` picks that up and updates the saved prefs.
 */
export function keepSelectionColumnPinned<T extends { getColId(): string }>(params: {
  columns: T[];
}): T[] {
  return params.columns.filter((col) => !col.getColId().startsWith("ag-Grid-"));
}

/**
 * Put the caret in the value box when a column filter opens.
 *
 * Until v36 a text or number filter opened with its value input focused, so
 * "click the filter button, type" filtered the column. v37 focuses the first
 * control instead, which is the operator dropdown ("Contains"), and typing
 * there picks another operator. There is no option for it, so the focus is
 * moved on `filterOpened` — one frame later, because AG Grid sets its own
 * focus after it has announced the event.
 *
 * Only the first condition's input is looked for: a filter without one (a
 * custom filter), or whose operator takes no value (Blank), keeps the focus
 * AG Grid gave it.
 */
export function focusFilterValueInput({ eGui }: Pick<FilterOpenedEvent, "eGui">): void {
  requestAnimationFrame(() => {
    const input = eGui.querySelector<HTMLInputElement>(".ag-filter-from input");
    if (input && !input.closest(".ag-hidden")) input.focus({ preventScroll: true });
  });
}

// Popups (column filter menu, …) render into <body> instead of the grid
// root. Inside the grid they carry no z-index of their own and rely on DOM
// tree order to paint above the rows — which WebKit gets wrong once the
// sticky group headers (position: sticky lives in the grid's scrolled
// content, see useRowGrouping) are promoted to their own compositing
// layers: on iPadOS the filter menu opened invisible (its input still took
// focus and popped the keyboard) or under a pinned group bar. In <body> the
// popup is outside the grid's stacking and compositing world entirely; the
// Theming API styles it there via the popup's own theme wrapper.
//
// One call for all global options — repeated calls may replace rather than
// merge.
provideGlobalGridOptions({
  popupParent: typeof document === "undefined" ? undefined : document.body,
  processUnpinnedColumns: keepSelectionColumnPinned,
  // A grid that passes its own `onFilterOpened` replaces this one.
  onFilterOpened: focusFilterValueInput,
});

export const gridThemeLight = themeQuartz;
export const gridThemeDark = themeQuartz.withPart(colorSchemeDark);
