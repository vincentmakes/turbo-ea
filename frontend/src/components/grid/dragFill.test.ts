import { describe, it, expect, vi, afterEach } from "vitest";
import type { GridApi, IRowNode } from "ag-grid-community";
import {
  autoScrollStep,
  cloneFillValue,
  fillDirection,
  fillRowIndices,
  findCellElement,
  gridViewportOf,
  isCellEditableAt,
  rowIndexAtPoint,
  runWithConcurrency,
  isRowRendered,
  visibleBodyBand,
  visibleColumnBand,
} from "./dragFill";

// ---------------------------------------------------------------------------
// fillRowIndices / fillDirection
// ---------------------------------------------------------------------------

describe("fillRowIndices", () => {
  it("excludes the anchor and runs downward", () => {
    expect(fillRowIndices(2, 5, 10)).toEqual([3, 4, 5]);
  });

  it("excludes the anchor and returns display order when dragging upward", () => {
    expect(fillRowIndices(5, 2, 10)).toEqual([2, 3, 4]);
  });

  it("is empty when the drag returns to the anchor row", () => {
    expect(fillRowIndices(3, 3, 10)).toEqual([]);
  });

  it("clamps to the row model instead of emitting unresolvable indices", () => {
    expect(fillRowIndices(7, 99, 10)).toEqual([8, 9]);
    expect(fillRowIndices(2, -99, 10)).toEqual([0, 1]);
  });

  it("is empty for an empty grid", () => {
    expect(fillRowIndices(0, 4, 0)).toEqual([]);
  });

  it("clamps an anchor past the last row to the last row", () => {
    expect(fillRowIndices(10, 0, 5)).toEqual([0, 1, 2, 3]);
    expect(fillRowIndices(-3, 2, 5)).toEqual([1, 2]);
  });
});

describe("fillDirection", () => {
  it("reports the drag direction", () => {
    expect(fillDirection(2, 9)).toBe("down");
    expect(fillDirection(9, 2)).toBe("up");
    expect(fillDirection(4, 4)).toBe("down");
  });
});

// ---------------------------------------------------------------------------
// findCellElement
// ---------------------------------------------------------------------------

describe("findCellElement", () => {
  /** AG Grid 37's rows: one element each, pinned and scrolling sections inside. */
  function buildGrid(): HTMLElement {
    const row = (index: number) => `
      <div class="ag-row" row-index="${index}">
        <div class="ag-grid-pinned-left-cells"><div class="ag-grid-container-wrapper">
          <div class="ag-cell" col-id="core_name"></div>
        </div></div>
        <div class="ag-grid-scrolling-cells"><div class="ag-cell" col-id="attr_cost"></div></div>
      </div>`;
    const container = document.createElement("div");
    container.innerHTML = row(0) + row(1);
    return container;
  }

  it("finds a scrolling cell of the row asked for", () => {
    const cell = findCellElement(buildGrid(), 1, "attr_cost");
    expect(cell).not.toBeNull();
    expect(cell?.getAttribute("col-id")).toBe("attr_cost");
    expect(cell?.closest("[row-index]")?.getAttribute("row-index")).toBe("1");
    expect(cell?.parentElement?.className).toBe("ag-grid-scrolling-cells");
  });

  it("finds a pinned cell", () => {
    const cell = findCellElement(buildGrid(), 0, "core_name");
    expect(cell?.closest("[row-index]")?.getAttribute("row-index")).toBe("0");
    expect(cell?.closest(".ag-grid-pinned-left-cells")).not.toBeNull();
  });

  it("looks past an element that shares the row-index but not the column", () => {
    // What every row was up to AG Grid 35 (one element per region), and what a
    // pinned top row still is beside the body row with the same index.
    const container = document.createElement("div");
    container.innerHTML = `
      <div class="ag-row" row-index="1"><div class="ag-cell" col-id="core_name"></div></div>
      <div class="ag-row" row-index="1"><div class="ag-cell" col-id="attr_cost"></div></div>`;
    expect(findCellElement(container, 1, "attr_cost")).toBe(
      container.querySelector('[col-id="attr_cost"]'),
    );
  });

  it("returns null for a virtualised row", () => {
    expect(findCellElement(buildGrid(), 42, "attr_cost")).toBeNull();
  });

  it("returns null for a column scrolled out of view", () => {
    expect(findCellElement(buildGrid(), 0, "attr_missing")).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// The scroll container and the band the rows show in
// ---------------------------------------------------------------------------

describe("gridViewportOf / visibleBodyBand", () => {
  const rect = (top: number, bottom: number) => () => ({ top, bottom }) as DOMRect;

  /** A 500px viewport at y=100 with a 2px border and a 15px scrollbar below. */
  function buildViewport({ topRows }: { topRows: boolean }) {
    const container = document.createElement("div");
    container.innerHTML = `
      <div class="ag-root"><div class="ag-grid-viewport">
        ${topRows ? '<div class="ag-grid-pinned-top-rows"></div>' : ""}
      </div></div>`;
    const viewport = container.querySelector<HTMLElement>(".ag-grid-viewport")!;
    viewport.getBoundingClientRect = rect(100, 600);
    Object.defineProperty(viewport, "clientTop", { value: 2 });
    Object.defineProperty(viewport, "clientHeight", { value: 481 });
    const top = container.querySelector(".ag-grid-pinned-top-rows");
    if (top) top.getBoundingClientRect = rect(102, 151);
    return { container, viewport };
  }

  it("finds the one element that scrolls, and nothing before the grid is there", () => {
    const { container, viewport } = buildViewport({ topRows: true });
    expect(gridViewportOf(container)).toBe(viewport);
    expect(gridViewportOf(document.createElement("div"))).toBeNull();
    expect(gridViewportOf(null)).toBeNull();
  });

  it("starts under the stuck header and stops above the scrollbar", () => {
    const { viewport } = buildViewport({ topRows: true });
    expect(visibleBodyBand(viewport)).toEqual({ top: 151, bottom: 583 });
  });

  it("starts at the viewport's own inner edge when there is no header", () => {
    const { viewport } = buildViewport({ topRows: false });
    expect(visibleBodyBand(viewport)).toEqual({ top: 102, bottom: 583 });
  });
});

describe("visibleColumnBand", () => {
  const sides = (left: number, right: number) => () =>
    ({ left, right, width: right - left }) as DOMRect;

  /** A viewport 900px wide at x=100, 200px frozen at its left, 80 at its right. */
  function build(pinnedRight = sides(922, 1002)) {
    const viewport = document.createElement("div");
    viewport.innerHTML = `
      <div class="ag-grid-pinned-top-rows">
        <div class="ag-grid-pinned-left-cells"></div>
        <div class="ag-grid-pinned-right-cells"></div>
      </div>
      <div class="ag-row">
        <div class="ag-grid-pinned-left-cells"><div class="ag-cell" id="frozen"></div></div>
        <div class="ag-grid-scrolling-cells"><div class="ag-cell" id="free"></div></div>
      </div>`;
    viewport.getBoundingClientRect = sides(100, 1004);
    Object.defineProperty(viewport, "clientLeft", { value: 2 });
    Object.defineProperty(viewport, "clientWidth", { value: 900 });
    const pin = (side: string) =>
      viewport.querySelector(`.ag-grid-pinned-top-rows .ag-grid-pinned-${side}-cells`)!;
    pin("left").getBoundingClientRect = sides(102, 302);
    pin("right").getBoundingClientRect = pinnedRight;
    const cell = (id: string) => viewport.querySelector<HTMLElement>(`#${id}`)!;
    return { viewport, cell, pin };
  }

  it("ends where the frozen columns begin, for a cell that scrolls under them", () => {
    const { viewport, cell } = build();
    expect(visibleColumnBand(viewport, cell("free"))).toEqual({ left: 302, right: 922 });
  });

  it("is the whole width for a frozen cell", () => {
    const { viewport, cell } = build();
    expect(visibleColumnBand(viewport, cell("frozen"))).toEqual({ left: 102, right: 1002 });
  });

  it("takes no notice of a frozen section that holds nothing, or is not there", () => {
    const empty = build(sides(0, 0));
    empty.pin("left").getBoundingClientRect = sides(0, 0);
    expect(visibleColumnBand(empty.viewport, empty.cell("free"))).toEqual({ left: 102, right: 1002 });
    empty.pin("left").remove();
    empty.pin("right").remove();
    expect(visibleColumnBand(empty.viewport, empty.cell("free"))).toEqual({ left: 102, right: 1002 });
  });
});

describe("isRowRendered", () => {
  it("tells a row in the DOM from one virtualised away, whatever it holds", () => {
    const container = document.createElement("div");
    container.innerHTML = '<div row-index="3"></div>';
    expect(isRowRendered(container, 3)).toBe(true);
    expect(isRowRendered(container, 4)).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// rowIndexAtPoint
// ---------------------------------------------------------------------------

describe("rowIndexAtPoint", () => {
  // jsdom does not implement elementFromPoint at all, so it cannot be spied —
  // it has to be installed. That absence is exactly why the helper
  // optional-chains the call.
  const original = Object.getOwnPropertyDescriptor(Document.prototype, "elementFromPoint");

  function stubHit(result: Element | null) {
    Object.defineProperty(document, "elementFromPoint", {
      configurable: true,
      writable: true,
      value: vi.fn(() => result),
    });
  }

  afterEach(() => {
    delete (document as unknown as Record<string, unknown>).elementFromPoint;
    if (original) Object.defineProperty(Document.prototype, "elementFromPoint", original);
  });

  it("reads the row-index off the nearest row ancestor", () => {
    const row = document.createElement("div");
    row.setAttribute("row-index", "7");
    const cell = document.createElement("div");
    row.appendChild(cell);
    stubHit(cell);
    expect(rowIndexAtPoint(10, 20)).toBe(7);
  });

  it("is null when the point is not over a row", () => {
    stubHit(document.createElement("div"));
    expect(rowIndexAtPoint(10, 20)).toBeNull();
  });

  it("is null when the point hits nothing at all", () => {
    stubHit(null);
    expect(rowIndexAtPoint(10, 20)).toBeNull();
  });

  it("is null in an environment without elementFromPoint (jsdom)", () => {
    expect(document.elementFromPoint).toBeUndefined();
    expect(rowIndexAtPoint(10, 20)).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// autoScrollStep
// ---------------------------------------------------------------------------

describe("autoScrollStep", () => {
  const TOP = 100;
  const BOTTOM = 500;

  it("does not scroll in the middle of the viewport", () => {
    expect(autoScrollStep(300, TOP, BOTTOM, 48, 24)).toBe(0);
  });

  it("scrolls up near the top edge and down near the bottom edge", () => {
    expect(autoScrollStep(TOP + 5, TOP, BOTTOM, 48, 24)).toBeLessThan(0);
    expect(autoScrollStep(BOTTOM - 5, TOP, BOTTOM, 48, 24)).toBeGreaterThan(0);
  });

  it("ramps with how deep into the edge band the pointer sits", () => {
    const shallow = autoScrollStep(BOTTOM - 40, TOP, BOTTOM, 48, 24);
    const deep = autoScrollStep(BOTTOM - 2, TOP, BOTTOM, 48, 24);
    expect(deep).toBeGreaterThan(shallow);
  });

  it("clamps at maxStep even far past the edge", () => {
    expect(autoScrollStep(BOTTOM + 900, TOP, BOTTOM, 48, 24)).toBe(24);
    expect(autoScrollStep(TOP - 900, TOP, BOTTOM, 48, 24)).toBe(-24);
  });

  it("is inert for a zero edge band", () => {
    expect(autoScrollStep(TOP, TOP, BOTTOM, 0, 24)).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// cloneFillValue
// ---------------------------------------------------------------------------

describe("cloneFillValue", () => {
  it("passes primitives and null through", () => {
    expect(cloneFillValue("a")).toBe("a");
    expect(cloneFillValue(3)).toBe(3);
    expect(cloneFillValue(false)).toBe(false);
    expect(cloneFillValue(null)).toBeNull();
    expect(cloneFillValue(undefined)).toBeUndefined();
  });

  it("gives a TagRef[] a fresh array AND fresh elements", () => {
    const tags = [{ id: "t1", name: "Core" }];
    const copy = cloneFillValue(tags);
    expect(copy).toEqual(tags);
    expect(copy).not.toBe(tags);
    expect(copy[0]).not.toBe(tags[0]);
  });

  it("gives a multi-select string[] a fresh array", () => {
    const values = ["a", "b"];
    const copy = cloneFillValue(values);
    expect(copy).toEqual(values);
    expect(copy).not.toBe(values);
  });

  it("copies nested objects", () => {
    const value = { outer: { inner: [1, 2] } };
    const copy = cloneFillValue(value);
    expect(copy).toEqual(value);
    expect(copy.outer).not.toBe(value.outer);
    expect(copy.outer.inner).not.toBe(value.outer.inner);
  });

  it("preserves a Date", () => {
    const date = new Date("2026-01-02T03:04:05Z");
    const copy = cloneFillValue(date);
    expect(copy.getTime()).toBe(date.getTime());
    expect(copy).not.toBe(date);
  });
});

// ---------------------------------------------------------------------------
// isCellEditableAt
// ---------------------------------------------------------------------------

describe("isCellEditableAt", () => {
  const node = { data: {} } as IRowNode;

  function apiWith(column: unknown): GridApi {
    return { getColumn: () => column } as unknown as GridApi;
  }

  it("defers to the grid's own answer when the column exposes one", () => {
    const yes = apiWith({ isCellEditable: () => true });
    const no = apiWith({ isCellEditable: () => false });
    expect(isCellEditableAt(yes, "attr_x", node)).toBe(true);
    expect(isCellEditableAt(no, "attr_x", node)).toBe(false);
  });

  it("falls back to a boolean editable on the colDef", () => {
    expect(isCellEditableAt(apiWith({ getColDef: () => ({ editable: true }) }), "c", node)).toBe(
      true,
    );
    expect(isCellEditableAt(apiWith({ getColDef: () => ({ editable: false }) }), "c", node)).toBe(
      false,
    );
  });

  it("treats a callable editable as editable and lets the grid reject the write", () => {
    const api = apiWith({ getColDef: () => ({ editable: () => false }) });
    expect(isCellEditableAt(api, "c", node)).toBe(true);
  });

  it("is false for an unknown column, and survives a stub api with no getColumn", () => {
    expect(isCellEditableAt(apiWith(undefined), "nope", node)).toBe(false);
    expect(isCellEditableAt({} as GridApi, "nope", node)).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// runWithConcurrency
// ---------------------------------------------------------------------------

describe("runWithConcurrency", () => {
  it("never exceeds the concurrency limit", async () => {
    let inFlight = 0;
    let peak = 0;
    const items = Array.from({ length: 20 }, (_, i) => i);

    await runWithConcurrency(items, 6, async (item) => {
      inFlight++;
      peak = Math.max(peak, inFlight);
      await Promise.resolve();
      await Promise.resolve();
      inFlight--;
      return item;
    });

    expect(peak).toBeLessThanOrEqual(6);
    expect(peak).toBeGreaterThan(1);
  });

  it("keeps input order regardless of completion order", async () => {
    const results = await runWithConcurrency([3, 1, 2], 3, async (item) => {
      // Later items settle first.
      for (let i = 0; i < item; i++) await Promise.resolve();
      return item;
    });
    expect(results.map((r) => (r.status === "fulfilled" ? r.value : null))).toEqual([3, 1, 2]);
  });

  it("records a throwing worker as rejected without rejecting overall", async () => {
    const results = await runWithConcurrency([1, 2, 3], 2, async (item) => {
      if (item === 2) throw new Error("boom");
      return item;
    });
    expect(results[0].status).toBe("fulfilled");
    expect(results[1].status).toBe("rejected");
    expect(results[1].status === "rejected" && (results[1].reason as Error).message).toBe("boom");
    expect(results[2].status).toBe("fulfilled");
  });

  it("reports monotonic progress ending at (n, n)", async () => {
    const seen: number[] = [];
    await runWithConcurrency([1, 2, 3, 4], 2, async (i) => i, (done) => seen.push(done));
    expect(seen).toEqual([1, 2, 3, 4]);
  });

  it("handles an empty list", async () => {
    const onProgress = vi.fn();
    const results = await runWithConcurrency([], 4, async (i) => i, onProgress);
    expect(results).toHaveLength(0);
    expect(onProgress).toHaveBeenCalledWith(0, 0);
  });
});

describe("dragFill edges", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("clamps a drag past the last row onto the last row", () => {
    expect(fillRowIndices(0, 10, 3)).toEqual([1, 2]);
    expect(fillRowIndices(2, -5, 3)).toEqual([0, 1]);
  });

  const pointAt = (el: unknown) => {
    Object.defineProperty(document, "elementFromPoint", {
      configurable: true,
      value: () => el,
    });
  };

  it("reads a row index only from a real, non-negative integer attribute", () => {
    const rowWith = (raw: string | null) => ({
      closest: () => ({ getAttribute: () => raw }),
    });
    pointAt(rowWith("0"));
    expect(rowIndexAtPoint(1, 1)).toBe(0);
    pointAt(rowWith("7"));
    expect(rowIndexAtPoint(1, 1)).toBe(7);
    for (const raw of [null, "-1", "1.5", "abc"]) {
      pointAt(rowWith(raw));
      expect(rowIndexAtPoint(1, 1)).toBeNull();
    }
  });

  it("tolerates a hit that is not an element", () => {
    pointAt({});
    expect(rowIndexAtPoint(1, 1)).toBeNull();
    pointAt(null);
    expect(rowIndexAtPoint(1, 1)).toBeNull();
  });

  it("does not scroll with a zero edge band or a zero step", () => {
    expect(autoScrollStep(-50, 0, 500, 0, 24)).toBe(0);
    expect(autoScrollStep(-50, 0, 500, 48, 0)).toBe(0);
    expect(autoScrollStep(550, 0, 500, -1, 24)).toBe(0);
  });

  it("does not scroll exactly on the edge of the band", () => {
    expect(autoScrollStep(48, 0, 500, 48, 24)).toBe(0);
    expect(autoScrollStep(452, 0, 500, 48, 24)).toBe(0);
    expect(autoScrollStep(47, 0, 500, 48, 24)).toBeLessThan(0);
    expect(autoScrollStep(453, 0, 500, 48, 24)).toBeGreaterThan(0);
  });

  it("runs nothing for no items, with or without a progress callback", async () => {
    const progress = vi.fn();
    expect(await runWithConcurrency([], 3, async () => 1, progress)).toEqual([]);
    expect(progress).toHaveBeenCalledWith(0, 0);
    expect(await runWithConcurrency([], 3, async () => 1)).toEqual([]);
  });

  it("escapes quotes and backslashes in a column id", () => {
    const container = document.createElement("div");
    container.innerHTML = `<div row-index="0"><div col-id='a"b\\c'>cell</div></div>`;
    expect(findCellElement(container, 0, 'a"b\\c')?.textContent).toBe("cell");
  });
});

// Both on a fresh load of the module: its constants are built while the file
// loads, which for the copy imported above happened outside any test. And
// because one test here loads it again, the mutation run tries a changed
// constant against these tests alone, whatever the ones above assert.
describe("class names", () => {
  it("finds AG Grid's scroll container, header and column sections by its own class names", async () => {
    const box = (el: Element, left: number, top: number, right: number, bottom: number) => {
      el.getBoundingClientRect = () =>
        ({ left, top, right, bottom, width: right - left, height: bottom - top }) as DOMRect;
    };
    const container = document.createElement("div");
    container.innerHTML = `
      <div class="ag-grid-viewport">
        <div class="ag-grid-pinned-top-rows">
          <div class="ag-grid-pinned-left-cells"></div>
          <div class="ag-grid-scrolling-cells"></div>
          <div class="ag-grid-pinned-right-cells"></div>
        </div>
        <div class="ag-row">
          <div class="ag-grid-pinned-left-cells"><div class="ag-cell" id="frozen"></div></div>
          <div class="ag-grid-scrolling-cells"><div class="ag-cell" id="free"></div></div>
        </div>
      </div>`;
    const el = (selector: string) => container.querySelector<HTMLElement>(selector)!;
    const viewport = el(".ag-grid-viewport");
    box(viewport, 0, 0, 900, 500);
    Object.defineProperty(viewport, "clientWidth", { value: 900 });
    Object.defineProperty(viewport, "clientHeight", { value: 485 });
    box(el(".ag-grid-pinned-top-rows"), 0, 0, 900, 50);
    box(el(".ag-grid-pinned-top-rows .ag-grid-pinned-left-cells"), 0, 0, 200, 50);
    box(el(".ag-grid-pinned-top-rows .ag-grid-pinned-right-cells"), 820, 0, 900, 50);

    vi.resetModules();
    try {
      const fresh = await import("./dragFill");
      expect(fresh.gridViewportOf(container)).toBe(viewport);
      expect(fresh.visibleBodyBand(viewport)).toEqual({ top: 50, bottom: 485 });
      expect(fresh.visibleColumnBand(viewport, el("#free"))).toEqual({ left: 200, right: 820 });
      expect(fresh.visibleColumnBand(viewport, el("#frozen"))).toEqual({ left: 0, right: 900 });
    } finally {
      vi.resetModules();
    }
  });

  it("are three distinct CSS class names, since they become selectors", async () => {
    vi.resetModules();
    try {
      const fresh = await import("./dragFill");
      const names = [fresh.FILL_PREVIEW_CLASS, fresh.FILL_HANDLE_CLASS, fresh.FILL_MARQUEE_CLASS];
      for (const n of names) expect(n).toMatch(/^[a-z][a-z-]*$/);
      expect(new Set(names).size).toBe(3);
    } finally {
      vi.resetModules();
    }
  });
});
