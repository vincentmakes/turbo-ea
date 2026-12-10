/**
 * `useColumnWidths` without a grid: which resize events it records, reset and
 * `hasCustomWidths`. The real-grid round trips are in
 * `useColumnWidths.integration.test.tsx`.
 */
import { describe, it, expect, vi } from "vitest";
import { render, renderHook, act, screen } from "@testing-library/react";
import { useRef, useState } from "react";
import type { ColDef, Column, ColumnResizedEvent, GridApi } from "ag-grid-community";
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

/**
 * A page in miniature: column defs run through `applyWidths` during render,
 * as Inventory's `columnDefs` memo does, with the widths held in state.
 */
const page: {
  setCols: (cols: ColDef[]) => void;
  setWidths: (widths: ColumnWidths) => void;
  resize: (colId: string, width: number) => void;
} = { setCols: () => {}, setWidths: () => {}, resize: () => {} };

function PageHarness({
  initialCols,
  initialWidths,
  onPublish,
  adopt = true,
}: {
  initialCols: ColDef[];
  initialWidths: ColumnWidths;
  onPublish: (widths: ColumnWidths) => void;
  /** false: a caller that ignores what the hook publishes. */
  adopt?: boolean;
}) {
  const gridRef = useRef(null);
  const [cols, setCols] = useState(initialCols);
  const [widths, setWidths] = useState(initialWidths);
  page.setCols = setCols;
  page.setWidths = setWidths;
  const control = useColumnWidths(gridRef, {
    widths,
    onWidthsChange: (next) => {
      onPublish(next);
      if (adopt) setWidths(next);
    },
  });
  page.resize = (colId, width) =>
    control.onColumnResized(resized([column(colId, width)], "uiColumnResized"));
  // Twice per render, like Inventory (its columns, then the matched-cards ones).
  const shown = [...control.applyWidths(cols.slice(0, 1)), ...control.applyWidths(cols.slice(1))];
  return (
    <>
      <div data-testid="widths">{JSON.stringify(widths)}</div>
      <div data-testid="custom">{String(control.hasCustomWidths)}</div>
      <div data-testid="shown">{shown.map((c) => `${c.colId}:${c.width}`).join(",")}</div>
    </>
  );
}

const OWNER: ColDef = { colId: "owner", width: 120 };
const COST: ColDef = { colId: "cost", width: 90 };
const NAME: ColDef = { colId: "name", width: 200, flex: 1 };
const text = (id: string) => screen.getByTestId(id).textContent;

describe("useColumnWidths — a stored width that is only the column's own default", () => {
  it("is pruned once, keeping custom widths and columns not on screen", () => {
    const onPublish = vi.fn();
    render(
      <PageHarness
        initialCols={[OWNER, COST, NAME]}
        initialWidths={{ owner: 120, cost: 150, name: 200, later: 300 }}
        onPublish={onPublish}
      />,
    );
    expect(onPublish).toHaveBeenCalledTimes(1);
    expect(onPublish).toHaveBeenCalledWith({ cost: 150, name: 200, later: 300 });
    expect(JSON.parse(text("widths")!)).toEqual({ cost: 150, name: 200, later: 300 });
    // A flex column with a stored width is always custom: it stops flexing.
    expect(text("shown")).toBe("owner:120,cost:150,name:200");
    expect(text("custom")).toBe("true");
  });

  it("leaves no custom width when every stored one was a default", () => {
    const onPublish = vi.fn();
    render(
      <PageHarness
        initialCols={[OWNER, COST]}
        initialWidths={{ owner: 120, cost: 90 }}
        onPublish={onPublish}
      />,
    );
    expect(onPublish).toHaveBeenCalledWith({});
    expect(text("custom")).toBe("false");
  });

  it("prunes an entry from the second applyWidths call of a render too", () => {
    const onPublish = vi.fn();
    render(
      <PageHarness initialCols={[OWNER, COST]} initialWidths={{ cost: 90 }} onPublish={onPublish} />,
    );
    expect(onPublish).toHaveBeenCalledWith({});
  });

  it("keeps an off-screen entry until its column appears, then prunes it", () => {
    const onPublish = vi.fn();
    render(
      <PageHarness initialCols={[OWNER]} initialWidths={{ cost: 90 }} onPublish={onPublish} />,
    );
    expect(onPublish).not.toHaveBeenCalled();
    expect(text("custom")).toBe("true");
    act(() => page.setCols([OWNER, COST]));
    expect(onPublish).toHaveBeenCalledTimes(1);
    expect(onPublish).toHaveBeenCalledWith({});
    expect(text("custom")).toBe("false");
  });

  it("does not loop, nor re-send, to a caller that ignores the prune", () => {
    const onPublish = vi.fn();
    render(
      <PageHarness
        initialCols={[OWNER, COST]}
        initialWidths={{ owner: 120, cost: 150 }}
        onPublish={onPublish}
        adopt={false}
      />,
    );
    act(() => page.setCols([OWNER, COST]));
    act(() => page.setCols([COST, OWNER]));
    expect(onPublish).toHaveBeenCalledTimes(1);
    expect(onPublish).toHaveBeenCalledWith({ cost: 150 });
  });

  it("prunes again after a resize lands back on the default", () => {
    const onPublish = vi.fn();
    render(
      <PageHarness initialCols={[OWNER]} initialWidths={{ owner: 120 }} onPublish={onPublish} />,
    );
    expect(onPublish).toHaveBeenLastCalledWith({});
    act(() => page.resize("owner", 300));
    expect(JSON.parse(text("widths")!)).toEqual({ owner: 300 });
    expect(text("shown")).toBe("owner:300");
    // Dragged back to exactly its default: the same `{}` outcome as before
    // must still go out.
    act(() => page.resize("owner", 120));
    expect(onPublish).toHaveBeenLastCalledWith({});
    expect(JSON.parse(text("widths")!)).toEqual({});
    expect(text("custom")).toBe("false");
  });

  it("a resize before the caller re-renders builds on the pruned map", () => {
    const onPublish = vi.fn();
    render(
      <PageHarness
        initialCols={[OWNER, COST]}
        initialWidths={{ owner: 120, cost: 150 }}
        onPublish={onPublish}
        adopt={false}
      />,
    );
    expect(onPublish).toHaveBeenLastCalledWith({ cost: 150 });
    act(() => page.resize("cost", 160));
    // The default the prune dropped does not come back with the resize.
    expect(onPublish).toHaveBeenLastCalledWith({ cost: 160 });
  });

  it("publishes nothing while every stored width is custom", () => {
    const onPublish = vi.fn();
    render(
      <PageHarness
        initialCols={[OWNER, NAME]}
        initialWidths={{ owner: 121, name: 200 }}
        onPublish={onPublish}
      />,
    );
    act(() => page.setCols([NAME, OWNER]));
    expect(onPublish).not.toHaveBeenCalled();
    expect(text("custom")).toBe("true");
  });
});
