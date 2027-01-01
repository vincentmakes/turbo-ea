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
 * Everything else is ignored: `flex`, `sizeColumnsToFit`, and `api` /
 * `gridOptionsChanged` — which is what our own restore and `applyWidths`
 * rebuilds fire, so recording never loops. A column the event lists in
 * `flexColumns` is never recorded either: when the width change lands in the
 * same call that carries `finished: true` (a keyboard resize, Alt+←/→ on a
 * focused header) AG Grid lists the flexing neighbours it reflowed in
 * `columns` too, and storing them would stop them flexing. AG Grid's own
 * columns (the selection checkbox column) are never stored.
 *
 * **Offers** are widths that come from somewhere other than the user's own
 * hand — a saved view being applied. A view saved before widths had their own
 * pref lists every column's width, defaults included, so an offer only
 * replaces the user's width when it differs from that column's own default
 * (`isOwnDefaultWidth`). That default is known only once the column is on
 * screen, which after a card-type switch can be later than the view was
 * applied, so offers are held as a separate controlled map and decided by
 * `applyWidths`: an offer for a present column is adopted into the stored map
 * (it differs from the default) or discarded (it equals it — the user's own
 * width stays); an offer for a column not on screen waits. A user resize of
 * a column drops its offer. Decisions are published from the same layout
 * effect as the prune.
 */
import { useCallback, useLayoutEffect, useMemo, useRef } from "react";
import type { RefObject } from "react";
import type { ColDef, ColumnResizedEvent, ColumnState } from "ag-grid-community";
import { colIdOf, isInternalColId } from "./columnOrder";
import {
  applyWidths as stampWidths,
  defaultWidthIds,
  isOwnDefaultWidth,
  isStorableWidth,
} from "./columnWidths";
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

function hasOwn(map: Readonly<ColumnWidths>, colId: string): boolean {
  return Object.prototype.hasOwnProperty.call(map, colId);
}

/** `map` less the entries named in `ids`. */
function without(map: Readonly<ColumnWidths>, ids: ReadonlySet<string>): ColumnWidths {
  const out: ColumnWidths = {};
  for (const [colId, width] of Object.entries(map)) {
    if (!ids.has(colId)) out[colId] = width;
  }
  return out;
}

/** Is this a finished resize the user made (see the module docblock)? */
export function isUserResize(event: Pick<ColumnResizedEvent, "finished" | "source">): boolean {
  return event.finished && USER_RESIZE_SOURCES.has(event.source);
}

export interface UseColumnWidthsOptions {
  /** Persisted widths, colId → px. May name columns not currently on screen. */
  widths?: ColumnWidths;
  /** Called with the new map after a user resize, a prune, an adopted offer or a reset. */
  onWidthsChange?: (widths: ColumnWidths) => void;
  /**
   * Pending offered widths, colId → px — a saved view's widths. Replace the
   * whole map to make a new offer (a later view replaces an earlier one's
   * pending offers). Not a preference: need not survive a reload.
   */
  offers?: ColumnWidths;
  /** Called with the offers still pending once some are decided or dropped. */
  onOffersChange?: (offers: ColumnWidths) => void;
}

export interface ColumnWidthsControl {
  /** Stamps the stored widths onto column defs (see `columnWidths.applyWidths`). */
  applyWidths: <T extends ColDef>(cols: T[]) => T[];
  /** Wire to `<AgGridReact onColumnResized=…>`. */
  onColumnResized: (event: ColumnResizedEvent) => void;
  /** Drop every stored width and put the grid's columns back to their colDefs. */
  resetWidths: () => void;
  /**
   * Whether any width the user chose is stored — the Columns tab shows Reset
   * widths on it. An entry that is only a column's own default does not count
   * once `applyWidths` has seen that column (it is pruned).
   */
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
  const onOffersChangeRef = useRef(options.onOffersChange);
  onOffersChangeRef.current = options.onOffersChange;
  const offersKey = JSON.stringify(options.offers ?? {});
  const offers = useMemo(() => JSON.parse(offersKey) as ColumnWidths, [offersKey]);
  const offersRef = useRef(offers);
  offersRef.current = offers;

  // The colDef's own sizing for every column `applyWidths` has seen,
  // so `resetWidths` can put a stored one back: by the time it runs, the
  // grid's colDef is still the stamped one. (A colDef with neither `colId`
  // nor `field` lands under `""`, which no stored width names.)
  const ownSizingRef = useRef(new Map<string, Pick<ColDef, "width" | "flex" | "minWidth">>());

  // Entries `applyWidths` found to be only their column's own default during
  // this render; the layout effect below prunes them. A page may call
  // `applyWidths` more than once per render (Inventory: its columns, then
  // the matched-cards ones), so this accumulates until the effect drains it.
  const defaultIdsRef = useRef(new Set<string>());
  // Offers `applyWidths` decided this render: every offered colId it saw, and
  // the ones it adopted (the rest were only the column's default).
  const decidedOffersRef = useRef(new Set<string>());
  const adoptedOffersRef = useRef(new Map<string, number>());
  // The map we last handed to `onWidthsChange`, so the same map is never
  // re-sent while it round-trips (or ever, to a caller that ignores it).
  // Cleared as soon as the caller's map changes at all — adopted as sent, or
  // transformed on the way (Inventory's legacy-id migration may rewrite it in
  // the same batch) — so a later publish that lands on the same map, the user
  // dragging a column back to exactly its default, still goes out.
  const publishedRef = useRef<string | null>(null);
  const seenWidthsKeyRef = useRef(widthsKey);
  if (seenWidthsKeyRef.current !== widthsKey) {
    seenWidthsKeyRef.current = widthsKey;
    publishedRef.current = null;
  }
  // Same guard for the offers map.
  const publishedOffersRef = useRef<string | null>(null);
  const seenOffersKeyRef = useRef(offersKey);
  if (seenOffersKeyRef.current !== offersKey) {
    seenOffersKeyRef.current = offersKey;
    publishedOffersRef.current = null;
  }

  const applyWidths = useCallback(
    <T extends ColDef>(cols: T[]): T[] => {
      // Decide the offers for the columns present, and stamp an adopted one
      // straight away so the grid does not show the old width for a render.
      const effective: ColumnWidths = { ...widths };
      for (const col of cols) {
        const colId = colIdOf(col);
        if (!colId || !hasOwn(offers, colId)) continue;
        decidedOffersRef.current.add(colId);
        if (isOwnDefaultWidth(col, offers[colId])) continue;
        adoptedOffersRef.current.set(colId, offers[colId]);
        effective[colId] = offers[colId];
      }
      for (const id of defaultWidthIds(cols, effective)) defaultIdsRef.current.add(id);
      for (const col of cols) {
        const { width, flex, minWidth } = col;
        ownSizingRef.current.set(colIdOf(col), { width, flex, minWidth });
      }
      return stampWidths(cols, effective);
    },
    [widths, offers],
  );

  const handlers = useMemo(() => {
    // Hand the caller the offers still pending, at most once per distinct map
    // until it adopts it (the same guard as for the widths). Every caller passes
    // a map with at least one entry fewer than the current one.
    const publishOffers = (remaining: ColumnWidths) => {
      const key = JSON.stringify(remaining);
      if (publishedOffersRef.current === key) return;
      publishedOffersRef.current = key;
      offersRef.current = remaining;
      onOffersChangeRef.current?.(remaining);
    };

    const onColumnResized = (event: ColumnResizedEvent) => {
      const onWidthsChange = onWidthsChangeRef.current;
      if (!onWidthsChange || !isUserResize(event)) return;
      const columns = event.columns ?? (event.column ? [event.column] : []);
      const next: ColumnWidths = { ...widthsRef.current };
      const resized = new Set<string>();
      let changed = false;
      for (const column of columns) {
        const colId = column.getColId();
        // Flexing neighbours a keyboard resize reflowed (see the module docblock).
        if (!colId || isInternalColId(colId) || event.flexColumns?.includes(column)) continue;
        resized.add(colId);
        const width = column.getActualWidth();
        if (!isStorableWidth(width) || next[colId] === width) continue;
        next[colId] = width;
        changed = true;
      }
      // The user's own hand beats a view's pending offer for the same column.
      if (Object.keys(offersRef.current).some((id) => resized.has(id))) {
        publishOffers(without(offersRef.current, resized));
      }
      if (!changed) return;
      widthsRef.current = next;
      onWidthsChange(next);
    };

    const resetWidths = () => {
      const stored = widthsRef.current;
      widthsRef.current = {};
      publishedRef.current = null;
      onWidthsChangeRef.current?.({});
      // Reset is final: a view's offer still waiting for its column must not
      // bring a width back once that column appears.
      if (Object.keys(offersRef.current).length > 0) {
        offersRef.current = {};
        publishedOffersRef.current = null;
        onOffersChangeRef.current?.({});
      }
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
        const width = own?.width ?? api.getGridOption("defaultColDef")?.width ?? AG_DEFAULT_WIDTH;
        state.push({
          colId,
          // AG Grid ignores a width below the column's minimum instead of
          // raising it, and a frozen column does not flex: a flexing Name
          // column, frozen, would keep the width it was being reset from.
          width: Math.max(width, own?.minWidth ?? 0),
          flex: own?.flex ?? null,
        });
      }
      if (state.length > 0) api.applyColumnState({ state, applyOrder: false });
    };

    return { publishOffers, onColumnResized, resetWidths };
  }, [gridRef]);

  // Publish the prune and the offer decisions. A stored width equal to the column's own colDef width
  // is not a choice (a legacy layout snapshot lists every column's width), so
  // it is dropped from the map — otherwise every existing user would see
  // Reset widths at once and every re-saved view would store defaults. From a
  // layout effect, never during render (the same rule `useColumnOrder` keeps
  // for its fold): it converges in one extra render, and `publishedRef`
  // guards the window before the state round-trips.
  useLayoutEffect(() => {
    const defaults = defaultIdsRef.current;
    const seen = decidedOffersRef.current;
    const seenAdopted = adoptedOffersRef.current;
    defaultIdsRef.current = new Set();
    decidedOffersRef.current = new Set();
    adoptedOffersRef.current = new Map();

    // The decisions were made during a render, which React may have thrown
    // away (a transition that suspended) before an urgent update changed or
    // withdrew the offers. Only a decision on an offer still in force counts.
    const inForce = offersRef.current;
    const decided = new Set([...seen].filter((colId) => hasOwn(inForce, colId)));
    const adopted = new Map(
      [...seenAdopted].filter(([colId, width]) => inForce[colId] === width),
    );

    const current = widthsRef.current;
    const next: ColumnWidths = {};
    for (const [colId, width] of Object.entries(current)) {
      if (!defaults.has(colId)) next[colId] = width;
    }
    for (const [colId, width] of adopted) next[colId] = width;
    const key = JSON.stringify(next);
    if (key !== JSON.stringify(current) && publishedRef.current !== key) {
      publishedRef.current = key;
      widthsRef.current = next;
      onWidthsChangeRef.current?.(next);
    }

    if (decided.size > 0) handlers.publishOffers(without(offersRef.current, decided));
  });

  const hasCustomWidths = Object.keys(widths).length > 0;
  const { onColumnResized, resetWidths } = handlers;

  // Stable identity: see the note on the refs above.
  return useMemo(
    () => ({ applyWidths, onColumnResized, resetWidths, hasCustomWidths }),
    [applyWidths, onColumnResized, resetWidths, hasCustomWidths],
  );
}
