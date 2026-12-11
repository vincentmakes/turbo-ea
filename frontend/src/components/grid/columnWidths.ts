/**
 * Column widths for every AG Grid in the app — the pure half.
 *
 * Width is a per-user preference, owned the same way freeze (`applyFrozen`)
 * and order (`sortColumnsByOrder`) are: a plain `colId → px` map that the page
 * persists and stamps back onto its column defs. It used to ride only in a
 * `getColumnState()` snapshot, and that loses it: AG Grid re-applies a
 * colDef's `width` / `flex` on every `columnDefs` update (they are *stateful*
 * attributes — a defined value is re-applied, `undefined` leaves the grid's
 * state alone, `null` clears it), while the snapshot's restore stops at the
 * user's first drag. So after one resize, any rebuild — a card-type switch, a
 * column toggle, grid edit mode, a reorder, a freeze — put every column back
 * to its colDef default (#1514). A colDef that carries the stored width has no
 * restore window to miss.
 *
 * Only widths the user set are stored. A column without one keeps whatever
 * its colDef says, `flex` included, so an untouched Name column still fills
 * the spare room.
 */
import type { ColDef } from "ag-grid-community";
import type { ColumnLayoutItem } from "@/types";
import { colIdOf, isInternalColId } from "./columnOrder";

/** Stored widths: colId → width in px. */
export type ColumnWidths = Record<string, number>;

function hasWidth(widths: Readonly<ColumnWidths>, colId: string): boolean {
  return Object.prototype.hasOwnProperty.call(widths, colId);
}

/** A width worth storing: a finite number of pixels above zero. */
export function isStorableWidth(width: unknown): width is number {
  // `Number.isFinite` is already false for anything that is not a number.
  return Number.isFinite(width) && (width as number) > 0;
}

/**
 * The valid entries of a persisted widths map, or `undefined` when there is
 * no map at all. Prefs are hand-editable localStorage: anything that is not a
 * positive finite number, or that names one of AG Grid's own columns, is
 * dropped rather than handed to the grid.
 */
export function sanitizeWidths(raw: unknown): ColumnWidths | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const out: ColumnWidths = {};
  for (const [colId, width] of Object.entries(raw as Record<string, unknown>)) {
    if (!colId || isInternalColId(colId) || !isStorableWidth(width)) continue;
    out[colId] = width;
  }
  return out;
}

/**
 * The width a non-flexing column renders at by its colDef alone: its `width`
 * clamped to its own `minWidth` / `maxWidth`, as AG Grid clamps it. NaN for a
 * column with no `width` of its own — NaN equals no stored width, so such a
 * column never has a default to match.
 */
function renderedOwnWidth(col: ColDef): number {
  let width = col.width ?? NaN;
  if (col.maxWidth != null) width = Math.min(width, col.maxWidth);
  if (col.minWidth != null) width = Math.max(width, col.minWidth);
  return width;
}

/**
 * Is `stored` just this column's own default — a non-flexing column that
 * renders at that same number by its colDef alone (`width`, clamped to
 * `minWidth` / `maxWidth`)? Such an entry is not a width the user chose: a
 * layout snapshot saved before widths had their own pref lists every column's
 * width, defaults included — and holds the clamped number where a column's
 * `minWidth` is above its `width`. A flex column with a stored width is
 * always custom (the user stopped it flexing).
 */
export function isOwnDefaultWidth(col: ColDef, stored: number): boolean {
  if ((col.flex ?? 0) > 0) return false;
  // The unclamped number too: stamped, it renders clamped, i.e. as the default.
  return col.width === stored || renderedOwnWidth(col) === stored;
}

/**
 * The colIds among `cols` whose stored width is only their own default
 * (`isOwnDefaultWidth`) — the entries a page should prune from its map.
 * Columns not in `cols` are never named: their entries wait until the column
 * appears.
 */
export function defaultWidthIds(cols: readonly ColDef[], widths: Readonly<ColumnWidths>): string[] {
  const ids: string[] = [];
  for (const col of cols) {
    const colId = colIdOf(col);
    if (colId && hasWidth(widths, colId) && isOwnDefaultWidth(col, widths[colId])) ids.push(colId);
  }
  return ids;
}

/**
 * Stamp stored widths onto column defs. A column with a stored width gets
 * `width` (never below its colDef's `minWidth`) and `flex: null` — `null`, not
 * `undefined` and not `0`: AG Grid leaves an `undefined` stateful attribute
 * alone, so a column that flexed on its first render would keep flexing and
 * ignore the width (`useColumnWidths.integration.test.tsx`). Every other
 * column — including one whose stored width is only its own default
 * (`isOwnDefaultWidth`) — comes back as the same object.
 */
export function applyWidths<T extends ColDef>(cols: T[], widths: Readonly<ColumnWidths>): T[] {
  return cols.map((col) => {
    const colId = colIdOf(col);
    if (!colId || !hasWidth(widths, colId)) return col;
    const stored = widths[colId];
    if (isOwnDefaultWidth(col, stored)) return col;
    const width = col.minWidth != null ? Math.max(stored, col.minWidth) : stored;
    return { ...col, width, flex: null } as T;
  });
}

/**
 * The explicit widths in a saved layout: an item with a storable `width` and
 * no positive `flex` (a flexing column's `width` is only what the flex
 * happened to give it). AG Grid's own columns are skipped.
 */
export function widthsFromLayout(
  layout: readonly ColumnLayoutItem[] | null | undefined,
): ColumnWidths {
  const out: ColumnWidths = {};
  if (!layout) return out;
  for (const item of layout) {
    if (!item.colId || isInternalColId(item.colId)) continue;
    if ((item.flex ?? 0) > 0) continue;
    if (!isStorableWidth(item.width)) continue;
    out[item.colId] = item.width;
  }
  return out;
}

/**
 * A layout to save into a view: an item whose colId has a stored width
 * carries that width (and no `flex`); every other item loses its `width`, so
 * a view stores only the widths its author actually set, and applying it
 * later overrides nobody else's.
 */
export function layoutWithExplicitWidths(
  layout: ColumnLayoutItem[] | undefined,
  widths: Readonly<ColumnWidths>,
): ColumnLayoutItem[] | undefined {
  if (!layout) return layout;
  return layout.map((item) => {
    const next: ColumnLayoutItem = { ...item };
    delete next.width;
    if (!hasWidth(widths, item.colId)) return next;
    delete next.flex;
    return { ...next, width: widths[item.colId] };
  });
}
