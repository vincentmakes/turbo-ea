/**
 * `useColumnWidths` without a grid: which resize events it records, reset and
 * `hasCustomWidths`. The real-grid round trips are in
 * `useColumnWidths.integration.test.tsx`.
 */
import { describe, it, expect, vi } from "vitest";
import { render, renderHook, act, screen } from "@testing-library/react";
import { Suspense, startTransition, useRef, useState } from "react";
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
  flexColumns: Column[] | null = null,
): ColumnResizedEvent {
  return { columns, column: single, source, finished, flexColumns } as unknown as ColumnResizedEvent;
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

  it("never records a flexing neighbour the event also lists in columns", () => {
    // A keyboard resize (Alt+←/→ on a header) carries `finished: true` on the
    // call that changes the width, and AG Grid then lists the flex columns it
    // reflowed in `columns` as well as in `flexColumns`.
    const { hook, onWidthsChange } = setup();
    const a = column("a", 150);
    const b = column("b", 640);
    act(() =>
      hook.result.current.onColumnResized(resized([a, b], "uiColumnResized", true, null, [b])),
    );
    expect(onWidthsChange).toHaveBeenCalledTimes(1);
    expect(onWidthsChange).toHaveBeenCalledWith({ a: 150 });
  });

  it("records nothing when every listed column is a flexing one", () => {
    const { hook, onWidthsChange } = setup();
    const b = column("b", 640);
    act(() => hook.result.current.onColumnResized(resized([b], "uiColumnResized", true, null, [b])));
    expect(onWidthsChange).not.toHaveBeenCalled();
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
      // Only the defaultColDef option carries the width.
      getGridOption: (key: string) => (key === "defaultColDef" ? { width: 180 } : undefined),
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

  it("records nothing from an event that names no column at all", () => {
    const { hook, onWidthsChange } = setup({ a: 100 });
    act(() => hook.result.current.onColumnResized(resized(null, "uiColumnResized")));
    expect(onWidthsChange).not.toHaveBeenCalled();
  });

  it("reset reads the grid the caller's current ref points at", () => {
    const first = vi.fn();
    const second = vi.fn();
    const gridOf = (applyColumnState: () => void) => ({
      current: {
        getColumn: () => ({}) as Column,
        getGridOption: () => undefined,
        applyColumnState,
      } as unknown as GridApi,
    });
    const hook = renderHook(
      ({ ref }) => useColumnWidths(ref, { widths: { c: 320 }, onWidthsChange: () => {} }),
      { initialProps: { ref: gridOf(first) } },
    );
    hook.rerender({ ref: gridOf(second) });
    act(() => hook.result.current.resetWidths());
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
  });

  it("a read-only caller (no callbacks) can prune, decide offers and reset", () => {
    // No onWidthsChange / onOffersChange: the hook only stamps.
    const hook = renderHook(() => {
      const control = useColumnWidths({ current: null }, {
        widths: { owner: 120 },
        offers: { cost: 300, later: 50 },
      });
      return { control, shown: control.applyWidths([OWNER, COST]) };
    });
    expect(hook.result.current.shown.map((c) => c.width)).toEqual([120, 300]);
    expect(() => act(() => hook.result.current.control.resetWidths())).not.toThrow();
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
  setOffers: (offers: ColumnWidths) => void;
  resize: (colId: string, width: number) => void;
  reset: () => void;
  setSuspend: (suspend: boolean) => void;
} = {
  setCols: () => {},
  setWidths: () => {},
  setOffers: () => {},
  resize: () => {},
  reset: () => {},
  setSuspend: () => {},
};

/** Never resolves: a render that reaches a suspending child is never committed. */
const NEVER = new Promise<never>(() => {});
function Suspender({ suspend }: { suspend: boolean }) {
  if (suspend) throw NEVER;
  return null;
}

function PageHarness({
  initialCols,
  initialWidths,
  onPublish,
  adopt = true,
  initialOffers = {},
  onOffersPublish = () => {},
  adoptOffers = true,
  transform = (next) => next,
}: {
  initialCols: ColDef[];
  initialWidths: ColumnWidths;
  onPublish: (widths: ColumnWidths) => void;
  /** false: a caller that ignores what the hook publishes. */
  adopt?: boolean;
  initialOffers?: ColumnWidths;
  onOffersPublish?: (offers: ColumnWidths) => void;
  /** false: a caller that ignores the offers the hook hands back. */
  adoptOffers?: boolean;
  /** How the caller rewrites a published map on the way in. */
  transform?: (next: ColumnWidths) => ColumnWidths;
}) {
  const gridRef = useRef(null);
  const [cols, setCols] = useState(initialCols);
  const [widths, setWidths] = useState(initialWidths);
  const [offers, setOffers] = useState(initialOffers);
  const [suspend, setSuspend] = useState(false);
  page.setSuspend = setSuspend;
  page.setCols = setCols;
  page.setWidths = setWidths;
  page.setOffers = setOffers;
  const control = useColumnWidths(gridRef, {
    widths,
    onWidthsChange: (next) => {
      onPublish(next);
      if (adopt) setWidths(transform(next));
    },
    offers,
    onOffersChange: (next) => {
      onOffersPublish(next);
      if (adoptOffers) setOffers(next);
    },
  });
  page.resize = (colId, width) =>
    control.onColumnResized(resized([column(colId, width)], "uiColumnResized"));
  page.reset = control.resetWidths;
  // Twice per render, like Inventory (its columns, then the matched-cards ones).
  const shown = [...control.applyWidths(cols.slice(0, 1)), ...control.applyWidths(cols.slice(1))];
  return (
    <>
      <div data-testid="widths">{JSON.stringify(widths)}</div>
      <div data-testid="offers">{JSON.stringify(offers)}</div>
      <div data-testid="custom">{String(control.hasCustomWidths)}</div>
      <div data-testid="shown">{shown.map((c) => `${c.colId}:${c.width}`).join(",")}</div>
      <Suspender suspend={suspend} />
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

const json = (id: string) => JSON.parse(text(id)!) as ColumnWidths;

describe("useColumnWidths — the publish guard", () => {
  it("re-sends a map the caller transformed on the way in", () => {
    // The caller rewrites the first prune (as Inventory's legacy-id
    // migration can, in the same batch). The guard must not keep the first
    // key: a later prune that lands on that same map still goes out.
    const onPublish = vi.fn();
    let first = true;
    render(
      <PageHarness
        initialCols={[OWNER]}
        initialWidths={{ owner: 120 }}
        onPublish={onPublish}
        transform={(next) => {
          if (!first) return next;
          first = false;
          return { ...next, extra: 50 };
        }}
      />,
    );
    expect(onPublish).toHaveBeenCalledTimes(1);
    expect(json("widths")).toEqual({ extra: 50 });
    act(() => page.setWidths({ owner: 120 }));
    expect(onPublish).toHaveBeenCalledTimes(2);
    expect(onPublish).toHaveBeenLastCalledWith({});
    expect(json("widths")).toEqual({});
  });
});

describe("useColumnWidths — offered widths (a saved view's)", () => {
  it("adopts an offer that differs from the column's default, over the user's own", () => {
    const onPublish = vi.fn();
    const onOffersPublish = vi.fn();
    render(
      <PageHarness
        initialCols={[OWNER, COST]}
        initialWidths={{ owner: 250 }}
        initialOffers={{ owner: 180 }}
        onPublish={onPublish}
        onOffersPublish={onOffersPublish}
      />,
    );
    expect(onPublish).toHaveBeenCalledTimes(1);
    expect(onPublish).toHaveBeenCalledWith({ owner: 180 });
    expect(onOffersPublish).toHaveBeenCalledTimes(1);
    expect(onOffersPublish).toHaveBeenCalledWith({});
    expect(text("shown")).toBe("owner:180,cost:90");
  });

  it("discards an offer equal to the column's default, keeping the user's own width", () => {
    const onPublish = vi.fn();
    render(
      <PageHarness
        initialCols={[OWNER, COST]}
        initialWidths={{ owner: 250 }}
        initialOffers={{ owner: 120, cost: 90 }}
        onPublish={onPublish}
      />,
    );
    expect(onPublish).not.toHaveBeenCalled();
    expect(json("widths")).toEqual({ owner: 250 });
    expect(json("offers")).toEqual({});
    expect(text("shown")).toBe("owner:250,cost:90");
  });

  it("always adopts an offer for a flex column", () => {
    const onPublish = vi.fn();
    render(
      <PageHarness initialCols={[NAME]} initialWidths={{}} initialOffers={{ name: 200 }} onPublish={onPublish} />,
    );
    expect(onPublish).toHaveBeenCalledWith({ name: 200 });
    expect(json("offers")).toEqual({});
  });

  it("keeps an offer pending until its column appears, then decides it", () => {
    const onPublish = vi.fn();
    render(
      <PageHarness
        initialCols={[OWNER]}
        initialWidths={{ cost: 150 }}
        initialOffers={{ cost: 90, later: 300 }}
        onPublish={onPublish}
      />,
    );
    // Neither column is on screen yet: nothing decided, nothing published.
    expect(onPublish).not.toHaveBeenCalled();
    expect(json("offers")).toEqual({ cost: 90, later: 300 });
    act(() => page.setCols([OWNER, COST]));
    // 90 is COST's default: discarded, the user's 150 stays.
    expect(json("offers")).toEqual({ later: 300 });
    expect(json("widths")).toEqual({ cost: 150 });
    expect(onPublish).not.toHaveBeenCalled();
    act(() => page.setCols([OWNER, COST, { colId: "later", width: 100 }]));
    expect(json("offers")).toEqual({});
    expect(json("widths")).toEqual({ cost: 150, later: 300 });
  });

  it("a later offer replaces the pending one", () => {
    render(
      <PageHarness
        initialCols={[OWNER]}
        initialWidths={{}}
        initialOffers={{ cost: 300 }}
        onPublish={() => {}}
      />,
    );
    act(() => page.setOffers({ cost: 210 }));
    act(() => page.setCols([OWNER, COST]));
    expect(json("widths")).toEqual({ cost: 210 });
  });

  it("a user resize of a column drops its pending offer", () => {
    // An offer for a column on screen is decided on the first render, so only
    // a pending one can meet a resize: the grid reports the column before the
    // page's column defs carry it.
    const onOffersPublish = vi.fn();
    render(
      <PageHarness
        initialCols={[COST]}
        initialWidths={{}}
        initialOffers={{ owner: 300, later: 200 }}
        onPublish={() => {}}
        onOffersPublish={onOffersPublish}
      />,
    );
    act(() => page.resize("owner", 150));
    expect(onOffersPublish).toHaveBeenCalledTimes(1);
    expect(onOffersPublish).toHaveBeenCalledWith({ later: 200 });
    act(() => page.setCols([COST, OWNER]));
    // The user's 150 stands; the view's 300 is gone.
    expect(json("widths")).toEqual({ owner: 150 });
    expect(text("shown")).toBe("cost:90,owner:150");
  });

  it("a resize of a column with no offer leaves the offers alone", () => {
    const onOffersPublish = vi.fn();
    render(
      <PageHarness
        initialCols={[OWNER]}
        initialWidths={{}}
        initialOffers={{ cost: 200 }}
        onPublish={() => {}}
        onOffersPublish={onOffersPublish}
      />,
    );
    act(() => page.resize("owner", 150));
    expect(onOffersPublish).not.toHaveBeenCalled();
    expect(json("offers")).toEqual({ cost: 200 });
  });

  it("does not loop, nor re-send, to a caller that ignores the decisions", () => {
    const onPublish = vi.fn();
    const onOffersPublish = vi.fn();
    render(
      <PageHarness
        initialCols={[OWNER, COST]}
        initialWidths={{}}
        initialOffers={{ owner: 180, cost: 90 }}
        onPublish={onPublish}
        onOffersPublish={onOffersPublish}
        adopt={false}
        adoptOffers={false}
      />,
    );
    act(() => page.setCols([COST, OWNER]));
    act(() => page.setCols([OWNER, COST]));
    expect(onPublish).toHaveBeenCalledTimes(1);
    expect(onPublish).toHaveBeenCalledWith({ owner: 180 });
    expect(onOffersPublish).toHaveBeenCalledTimes(1);
    expect(onOffersPublish).toHaveBeenCalledWith({});
  });

  it("settles when the caller takes the widths but ignores the offers", () => {
    const onPublish = vi.fn();
    const onOffersPublish = vi.fn();
    render(
      <PageHarness
        initialCols={[OWNER]}
        initialWidths={{}}
        initialOffers={{ owner: 180 }}
        onPublish={onPublish}
        onOffersPublish={onOffersPublish}
        adoptOffers={false}
      />,
    );
    act(() => page.setCols([OWNER]));
    expect(onPublish).toHaveBeenCalledTimes(1);
    expect(onOffersPublish).toHaveBeenCalledTimes(1);
    expect(json("widths")).toEqual({ owner: 180 });
  });

  it("ignores a decision from a render React threw away once the offer is withdrawn", () => {
    // The render that decides owner:180 belongs to a transition that suspends,
    // so it is never committed; an urgent update then withdraws the offer and
    // commits. Its layout effect must not apply the thrown-away decision.
    const onPublish = vi.fn();
    const onOffersPublish = vi.fn();
    render(
      <Suspense fallback={<div data-testid="fallback" />}>
        <PageHarness
          initialCols={[OWNER]}
          initialWidths={{ owner: 250 }}
          onPublish={onPublish}
          onOffersPublish={onOffersPublish}
        />
      </Suspense>,
    );
    act(() =>
      startTransition(() => {
        page.setOffers({ owner: 180 });
        page.setSuspend(true);
      }),
    );
    // The transition is held: the committed page still shows the old state.
    expect(json("offers")).toEqual({});
    act(() => page.setOffers({}));
    expect(json("offers")).toEqual({});
    expect(json("widths")).toEqual({ owner: 250 });
    expect(text("shown")).toBe("owner:250");
    expect(onPublish).not.toHaveBeenCalled();
    expect(onOffersPublish).not.toHaveBeenCalled();
  });

  it("reset with no offer pending publishes no offers", () => {
    const onOffersPublish = vi.fn();
    render(
      <PageHarness
        initialCols={[OWNER]}
        initialWidths={{ owner: 250 }}
        onPublish={() => {}}
        onOffersPublish={onOffersPublish}
      />,
    );
    act(() => page.reset());
    expect(json("widths")).toEqual({});
    expect(onOffersPublish).not.toHaveBeenCalled();
  });

  it("decides a view again when the same view is applied again", () => {
    render(
      <PageHarness
        initialCols={[OWNER]}
        initialWidths={{}}
        initialOffers={{ owner: 180, cost: 300 }}
        onPublish={() => {}}
      />,
    );
    expect(json("widths")).toEqual({ owner: 180 });
    expect(json("offers")).toEqual({ cost: 300 });
    // The user widens the column, then re-opens the same view.
    act(() => page.resize("owner", 250));
    act(() => page.setOffers({ owner: 180, cost: 300 }));
    // The view's 180 applies again, and only cost stays pending.
    expect(json("widths")).toEqual({ owner: 180 });
    expect(json("offers")).toEqual({ cost: 300 });
    // So a later resize of owner is the user's and stays.
    act(() => page.resize("owner", 260));
    expect(json("widths")).toEqual({ owner: 260 });
    expect(json("offers")).toEqual({ cost: 300 });
  });

  it("reset is final: a pending offer does not bring a width back", () => {
    const onPublish = vi.fn();
    const onOffersPublish = vi.fn();
    render(
      <PageHarness
        initialCols={[OWNER]}
        initialWidths={{ owner: 250 }}
        initialOffers={{ cost: 300 }}
        onPublish={onPublish}
        onOffersPublish={onOffersPublish}
      />,
    );
    act(() => page.reset());
    expect(onPublish).toHaveBeenCalledWith({});
    expect(onOffersPublish).toHaveBeenCalledWith({});
    expect(json("widths")).toEqual({});
    expect(json("offers")).toEqual({});
    act(() => page.setCols([OWNER, COST]));
    expect(json("widths")).toEqual({});
    expect(text("custom")).toBe("false");
    expect(text("shown")).toBe("owner:120,cost:90");
  });
});
