/**
 * `useColumnWidths` without a grid: which resize events it records, reset and
 * `hasCustomWidths`. The real-grid round trips are in
 * `useColumnWidths.integration.test.tsx`.
 */
import { describe, it, expect, vi } from "vitest";
import { renderHook, act } from "@testing-library/react";
import type { Column, ColumnResizedEvent, GridApi } from "ag-grid-community";
import { isUserResize, useColumnWidths } from "./useColumnWidths";
import type { ColumnWidths } from "./columnWidths";

function column(colId: string, width: number): Column {
  return { getColId: () => colId, getActualWidth: () => width } as unknown as Column;
}

function resized(
  columns: Column[] | null,
  source: string,
  finished = true,
  single: Column | null = null,
): ColumnResizedEvent {
  return { columns, column: single, source, finished } as unknown as ColumnResizedEvent;
}

function setup(widths: ColumnWidths = {}, api: Partial<GridApi> | null = null) {
  const onWidthsChange = vi.fn();
  const gridRef = { current: api as GridApi | null };
  const hook = renderHook(
    ({ w }) => useColumnWidths(gridRef, { widths: w, onWidthsChange }),
    { initialProps: { w: widths } },
  );
  return { hook, onWidthsChange };
}

describe("isUserResize", () => {
  it.each([
    ["uiColumnResized", true, true],
    ["autosizeColumns", true, true],
    ["uiColumnResized", false, false],
    ["flex", true, false],
    ["sizeColumnsToFit", true, false],
    ["api", true, false],
    ["gridOptionsChanged", true, false],
  ])("%s finished=%s → %s", (source, finished, expected) => {
    expect(isUserResize({ source, finished } as ColumnResizedEvent)).toBe(expected);
  });
});

describe("useColumnWidths", () => {
  it("records a finished user resize on top of the stored widths", () => {
    const { hook, onWidthsChange } = setup({ owner: 100 });
    act(() => hook.result.current.onColumnResized(resized([column("cost", 250)], "uiColumnResized")));
    expect(onWidthsChange).toHaveBeenCalledTimes(1);
    expect(onWidthsChange).toHaveBeenCalledWith({ owner: 100, cost: 250 });
  });

  it("records an auto-size", () => {
    const { hook, onWidthsChange } = setup();
    act(() => hook.result.current.onColumnResized(resized([column("cost", 88)], "autosizeColumns")));
    expect(onWidthsChange).toHaveBeenCalledWith({ cost: 88 });
  });

  it("falls back to the event's single column", () => {
    const { hook, onWidthsChange } = setup();
    act(() =>
      hook.result.current.onColumnResized(
        resized(null, "uiColumnResized", true, column("cost", 140)),
      ),
    );
    expect(onWidthsChange).toHaveBeenCalledWith({ cost: 140 });
  });

  it("ignores an unfinished drag and every non-user source", () => {
    const { hook, onWidthsChange } = setup();
    const r = hook.result.current;
    act(() => {
      r.onColumnResized(resized([column("a", 200)], "uiColumnResized", false));
      r.onColumnResized(resized([column("a", 200)], "flex"));
      r.onColumnResized(resized([column("a", 200)], "sizeColumnsToFit"));
      r.onColumnResized(resized([column("a", 200)], "api"));
    });
    expect(onWidthsChange).not.toHaveBeenCalled();
  });

  it("skips AG Grid's own columns and widths it would not store", () => {
    const { hook, onWidthsChange } = setup();
    act(() =>
      hook.result.current.onColumnResized(
        resized(
          [column("ag-Grid-SelectionColumn", 60), column("zero", 0), column("cost", 120)],
          "uiColumnResized",
        ),
      ),
    );
    expect(onWidthsChange).toHaveBeenCalledWith({ cost: 120 });
  });

  it("publishes nothing when the width is already stored", () => {
    const { hook, onWidthsChange } = setup({ cost: 120 });
    act(() => hook.result.current.onColumnResized(resized([column("cost", 120)], "uiColumnResized")));
    expect(onWidthsChange).not.toHaveBeenCalled();
  });

  it("keeps two resizes made before a re-render", () => {
    const { hook, onWidthsChange } = setup();
    act(() => {
      hook.result.current.onColumnResized(resized([column("a", 150)], "uiColumnResized"));
      hook.result.current.onColumnResized(resized([column("b", 160)], "uiColumnResized"));
    });
    expect(onWidthsChange).toHaveBeenLastCalledWith({ a: 150, b: 160 });
  });

  it("hasCustomWidths follows the stored map", () => {
    const { hook } = setup();
    expect(hook.result.current.hasCustomWidths).toBe(false);
    hook.rerender({ w: { a: 100 } });
    expect(hook.result.current.hasCustomWidths).toBe(true);
  });

  it("applyWidths stamps the current map", () => {
    const { hook } = setup({ a: 150 });
    expect(hook.result.current.applyWidths([{ colId: "a", width: 90 }])[0].width).toBe(150);
    hook.rerender({ w: {} });
    expect(hook.result.current.applyWidths([{ colId: "a", width: 90 }])[0].width).toBe(90);
  });

  it("keeps a stable identity while the map's contents are unchanged", () => {
    const { hook } = setup({ a: 150 });
    const first = hook.result.current;
    hook.rerender({ w: { a: 150 } });
    expect(hook.result.current).toBe(first);
  });

  it("reset clears the map and puts stored columns back to their own colDef", () => {
    const applyColumnState = vi.fn();
    const api = {
      getColumn: (id: string) => (id === "gone" ? null : ({} as Column)),
      getGridOption: () => ({ width: 180 }),
      applyColumnState,
    } as unknown as GridApi;
    const { hook, onWidthsChange } = setup({ a: 300, b: 310, c: 320, gone: 50 }, api);
    // What the page's colDefs carry before the stored widths are stamped on.
    hook.result.current.applyWidths([
      { colId: "a", width: 90 },
      { colId: "b", flex: 1 },
      { colId: "c" },
    ]);
    act(() => hook.result.current.resetWidths());
    expect(onWidthsChange).toHaveBeenCalledWith({});
    expect(applyColumnState).toHaveBeenCalledWith({
      state: [
        { colId: "a", width: 90, flex: null },
        { colId: "b", width: 180, flex: 1 },
        { colId: "c", width: 180, flex: null },
      ],
      applyOrder: false,
    });
  });

  it("reset falls back to AG Grid's 200px default and tolerates no grid", () => {
    const applyColumnState = vi.fn();
    const api = {
      getColumn: () => ({}) as Column,
      getGridOption: () => undefined,
      applyColumnState,
    } as unknown as GridApi;
    const { hook } = setup({ c: 320 }, api);
    act(() => hook.result.current.resetWidths());
    expect(applyColumnState).toHaveBeenCalledWith({
      state: [{ colId: "c", width: 200, flex: null }],
      applyOrder: false,
    });

    const noGrid = setup({ c: 320 });
    act(() => noGrid.hook.result.current.resetWidths());
    expect(noGrid.onWidthsChange).toHaveBeenCalledWith({});
  });

  it("reset with nothing stored makes no grid call", () => {
    const applyColumnState = vi.fn();
    const api = { getColumn: () => null, applyColumnState } as unknown as GridApi;
    const { hook } = setup({}, api);
    act(() => hook.result.current.resetWidths());
    expect(applyColumnState).not.toHaveBeenCalled();
  });
});
