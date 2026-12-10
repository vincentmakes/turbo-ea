/**
 * Column widths for every AG Grid in the app — the React half.
 *
 * The contract is parallel to `useColumnFreeze` / `useColumnOrder`: the page
 * owns a `colId → px` map as its own preference, hands it in, and runs its
 * column defs through the returned `applyWidths()` — between `displayColumns`
 * and `applyFrozen`. Why the width cannot stay in a `getColumnState()`
 * snapshot is in `columnWidths.ts`: AG Grid re-applies a colDef's `width` /
 * `flex` on every `columnDefs` update, and the snapshot's restore window ends
 * at the user's first drag.
 *
 * Wire `onColumnResized` to `<AgGridReact onColumnResized=…>`. It records a
 * width only when the resize is **finished** and came from the **user**:
 *
 *  - `uiColumnResized` — a header-edge drag (and a shift-drag's neighbour);
 *  - `autosizeColumns` — the header-edge double-click. AG Grid sizes the
 *    column under `uiColumnResized` but announces the finished result under
 *    `autosizeColumns`, the same source `api.autoSizeColumns()` and an
 *    `autoSizeStrategy` use, so a page that calls those itself would record
 *    them too. No page here does.
 *
 * Everything else is ignored: `flex` (the reflow of flexing neighbours, which
 * AG Grid reports in the event's `flexColumns`, never in `columns`),
 * `sizeColumnsToFit`, and `api` / `gridOptionsChanged` — which is what our own
 * restore and `applyWidths` rebuilds fire, so recording never loops. AG Grid's
 * own columns (the selection checkbox column) are never stored.
 */
import { useCallback, useMemo, useRef } from "react";
import type { RefObject } from "react";
import type { ColDef, ColumnResizedEvent, ColumnState } from "ag-grid-community";
import { colIdOf, isInternalColId } from "./columnOrder";
import { applyWidths as stampWidths, isStorableWidth } from "./columnWidths";
import type { ColumnWidths } from "./columnWidths";
import { apiOf } from "./useColumnFreeze";
import type { GridApiSource } from "./useColumnFreeze";

/** `ColumnResizedEvent.source` values that mean the user sized the column. */
export const USER_RESIZE_SOURCES: ReadonlySet<string> = new Set([
  "uiColumnResized",
  "autosizeColumns",
]);

/** AG Grid's own default column width, used when a colDef names none. */
const AG_DEFAULT_WIDTH = 200;

/** Is this a finished resize the user made (see the module docblock)? */
export function isUserResize(event: Pick<ColumnResizedEvent, "finished" | "source">): boolean {
  return event.finished && USER_RESIZE_SOURCES.has(event.source);
}

export interface UseColumnWidthsOptions {
  /** Persisted widths, colId → px. May name columns not currently on screen. */
  widths?: ColumnWidths;
  /** Called with the new map after a user resize or a reset. */
  onWidthsChange?: (widths: ColumnWidths) => void;
}

export interface ColumnWidthsControl {
  /** Stamps the stored widths onto column defs (see `columnWidths.applyWidths`). */
  applyWidths: <T extends ColDef>(cols: T[]) => T[];
  /** Wire to `<AgGridReact onColumnResized=…>`. */
  onColumnResized: (event: ColumnResizedEvent) => void;
  /** Drop every stored width and put the grid's columns back to their colDefs. */
  resetWidths: () => void;
  /** Whether any width is stored — the Columns tab shows Reset widths on it. */
  hasCustomWidths: boolean;
}

export function useColumnWidths<TData = unknown>(
  gridRef: RefObject<GridApiSource<TData>>,
  options: UseColumnWidthsOptions = {},
): ColumnWidthsControl {
  // Read through refs so the callbacks stay stable — pages list this hook's
  // result in their `columnDefs` dependency array.
  const onWidthsChangeRef = useRef(options.onWidthsChange);
  onWidthsChangeRef.current = options.onWidthsChange;

  // Key on the *contents* of `widths`, not the object identity: callers hold
  // it in state and may hand us a fresh object on every render.
  const widthsKey = JSON.stringify(options.widths ?? {});
  const widths = useMemo(() => JSON.parse(widthsKey) as ColumnWidths, [widthsKey]);
  // Latest map, so two resizes before a re-render both land.
  const widthsRef = useRef(widths);
  widthsRef.current = widths;

  // The colDef's own `width` / `flex` for every column `applyWidths` stamped,
  // so `resetWidths` can put them back: by the time it runs, the grid's colDef
  // is still the stamped one.
  const ownSizingRef = useRef(new Map<string, Pick<ColDef, "width" | "flex">>());

  const applyWidths = useCallback(
    <T extends ColDef>(cols: T[]): T[] => {
      for (const col of cols) {
        const colId = colIdOf(col);
        if (colId && Object.prototype.hasOwnProperty.call(widths, colId)) {
          ownSizingRef.current.set(colId, { width: col.width, flex: col.flex });
        }
      }
      return stampWidths(cols, widths);
    },
    [widths],
  );

  const onColumnResized = useCallback((event: ColumnResizedEvent) => {
    const onWidthsChange = onWidthsChangeRef.current;
    if (!onWidthsChange || !isUserResize(event)) return;
    const columns = event.columns ?? (event.column ? [event.column] : []);
    const next: ColumnWidths = { ...widthsRef.current };
    let changed = false;
    for (const column of columns) {
      const colId = column.getColId();
      if (!colId || isInternalColId(colId)) continue;
      const width = column.getActualWidth();
      if (!isStorableWidth(width) || next[colId] === width) continue;
      next[colId] = width;
      changed = true;
    }
    if (!changed) return;
    widthsRef.current = next;
    onWidthsChange(next);
  }, []);

  const resetWidths = useCallback(() => {
    const stored = widthsRef.current;
    widthsRef.current = {};
    onWidthsChangeRef.current?.({});
    // A colDef with no `width` of its own carries `undefined` once the stored
    // one is gone, and AG Grid leaves an `undefined` stateful attribute alone —
    // so the rebuild alone would not shrink that column back. Put each stored
    // column back to its colDef here. Source `api`, which `onColumnResized`
    // ignores.
    const api = apiOf(gridRef.current);
    if (!api) return;
    const state: ColumnState[] = [];
    for (const colId of Object.keys(stored)) {
      if (!api.getColumn(colId)) continue;
      const own = ownSizingRef.current.get(colId);
      state.push({
        colId,
        width: own?.width ?? api.getGridOption("defaultColDef")?.width ?? AG_DEFAULT_WIDTH,
        flex: own?.flex ?? null,
      });
    }
    if (state.length > 0) api.applyColumnState({ state, applyOrder: false });
  }, [gridRef]);

  const hasCustomWidths = Object.keys(widths).length > 0;

  // Stable identity: see the note on the refs above.
  return useMemo(
    () => ({ applyWidths, onColumnResized, resetWidths, hasCustomWidths }),
    [applyWidths, onColumnResized, resetWidths, hasCustomWidths],
  );
}
