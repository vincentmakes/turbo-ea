/**
 * Contract tests against the *real* AG Grid: focus a cell, drag the fill
 * handle, and drive the confirmation — the same wiring every page uses.
 *
 * jsdom reports every rect as zero, so these assert on behaviour (which cells
 * are tinted, what the dialog says, what `onFill` receives) rather than on
 * pixel positions.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor, fireEvent, act } from "@testing-library/react";
import { useRef } from "react";
import { AgGridReact } from "ag-grid-react";
import type { ColDef, GridApi } from "ag-grid-community";
import { useDragFill } from "./useDragFill";
import type { FillOutcome, FillRequest, UseDragFillOptions } from "./useDragFill";
import { hookState } from "@/test/hooks";
import { FILL_HANDLE_CLASS, FILL_MARQUEE_CLASS, FILL_PREVIEW_CLASS } from "./dragFill";

vi.mock("@/hooks/useIsRtl", () => import("@/test/hooks").then((m) => m.useIsRtlModule()));

interface Row {
  id: string;
  name: string;
  value: string;
  locked: string;
  group?: boolean;
}

const ROWS: Row[] = [
  { id: "a", name: "Alpha", value: "one", locked: "x" },
  { id: "b", name: "Beta", value: "two", locked: "x" },
  { id: "c", name: "Gamma", value: "three", locked: "x" },
  { id: "d", name: "Delta", value: "four", locked: "x" },
  { id: "e", name: "Epsilon", value: "five", locked: "x" },
];

let gridApi: GridApi<Row> | null = null;
const wrapperPointerDown = vi.fn();

type Options = Omit<UseDragFillOptions<Row>, "containerRef">;

const COLUMNS: ColDef<Row>[] = [
  { field: "name", editable: true },
  { field: "value", editable: true },
  { field: "locked", editable: false },
];

function TestGrid({
  options,
  rows = ROWS,
  columnDefs = COLUMNS,
  mount = 0,
}: {
  options: Options;
  rows?: Row[];
  columnDefs?: ColDef<Row>[];
  /** Another number gives the page a new grid, and so a new api. */
  mount?: number;
}) {
  const gridRef = useRef<AgGridReact<Row>>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const dragFill = useDragFill<Row>(gridRef, { ...options, containerRef });
  return (
    <div>
      <div
        ref={containerRef}
        // Stands in for `useCellContextMenu.containerProps`: the handle must
        // never let a pointerdown reach the wrapper, or the cell menu's
        // long-press would arm underneath the drag.
        onPointerDown={wrapperPointerDown}
        className="ag-theme-quartz"
        style={{ height: 400, width: 800, position: "relative" }}
      >
        <AgGridReact<Row>
          // Every page remounts its grid on a writing-direction flip.
          key={`${hookState.isRtl ? "rtl" : "ltr"}-${mount}`}
          enableRtl={hookState.isRtl}
          ref={gridRef}
          rowData={rows}
          getRowId={(p) => p.data.id}
          onGridReady={(e) => {
            gridApi = e.api;
          }}
          columnDefs={columnDefs}
          defaultColDef={{ sortable: true, resizable: true }}
          {...dragFill.gridProps}
        />
        {dragFill.overlay}
      </div>
      {dragFill.dialog}
    </div>
  );
}

async function renderGrid(
  options: Partial<Options> = {},
  rows?: Row[],
  columnDefs?: ColDef<Row>[],
) {
  const onFill = options.onFill ?? vi.fn(async () => ({ succeeded: 0, failures: [] }));
  const utils = render(
    <TestGrid options={{ onFill, ...options }} rows={rows} columnDefs={columnDefs} />,
  );
  await rowsDrawn(utils.container);
  /** Give the page a new grid: another writing direction, or just another mount. */
  const remount = async ({ isRtl = hookState.isRtl, mount = 0 }) => {
    const gone = gridApi!;
    hookState.isRtl = isRtl;
    utils.rerender(
      <TestGrid options={{ onFill, ...options }} rows={rows} columnDefs={columnDefs} mount={mount} />,
    );
    await waitFor(() => expect(gridApi).not.toBe(gone));
    await rowsDrawn(utils.container);
  };
  return { ...utils, onFill, remount };
}

/**
 * Every row, not the first: AG Grid fills them over several frames, and a
 * preview painted in between finds no cell to tint in the later ones.
 */
async function rowsDrawn(container: HTMLElement) {
  await waitFor(() => {
    const cells = container.querySelectorAll('.ag-cell[col-id="value"]');
    expect(cells.length).toBeGreaterThan(0);
    expect(cells).toHaveLength(gridApi!.getDisplayedRowCount());
  });
}

/**
 * The handle element. Queried by class rather than by role because a hidden
 * handle is `display: none`, which puts it outside the accessibility tree —
 * `getByRole` cannot see it, and "it is hidden" is exactly what several of
 * these assert. Its accessible name is asserted separately once it is visible.
 */
function handleOf(): HTMLElement {
  const el = document.querySelector<HTMLElement>(`.${FILL_HANDLE_CLASS}`);
  expect(el).not.toBeNull();
  return el as HTMLElement;
}

/**
 * Wait for the handle to be shown. `focusCell` lets exactly ONE animation
 * frame run, which is enough locally but not always on a loaded CI runner —
 * the handle is positioned in a rAF, so a slow frame left it `display: none`
 * and `getByRole` could not see it (it is outside the accessibility tree while
 * hidden). Only the tests asserting the handle APPEARS need this; the ones
 * asserting it stays hidden must not wait for it.
 */
async function waitForHandle(): Promise<HTMLElement> {
  await waitFor(() => {
    expect(handleOf().style.display).toBe("block");
  });
  return handleOf();
}

/** The dialog's primary action. Its name carries the MaterialSymbol glyph text. */
function fillButton(count: number): HTMLElement {
  return screen.getByRole("button", { name: new RegExp(`Fill ${count} rows?$`) });
}

/**
 * Focus a cell the way a click does, then let the rAF reposition run. AG Grid
 * announces the focus on a timer of its own, which on a busy machine fires
 * after the next frame: a press before that finds no cell to fill from.
 */
async function focusCell(rowIndex: number, colId: string) {
  const api = gridApi!;
  await act(async () => {
    const announced = new Promise<void>((resolve) => {
      const heard = () => {
        api.removeEventListener("cellFocused", heard);
        resolve();
      };
      api.addEventListener("cellFocused", heard);
    });
    api.setFocusedCell(rowIndex, colId);
    await announced;
  });
  await act(async () => {
    await new Promise((resolve) => requestAnimationFrame(() => resolve(null)));
  });
}

/**
 * Point `document.elementFromPoint` at a given row, the way a real pointer
 * over the grid would. jsdom does not implement it at all, so it is installed
 * rather than spied.
 */
function pointAtRow(container: HTMLElement, rowIndex: number | null) {
  const target =
    rowIndex === null
      ? document.createElement("div")
      : container.querySelector(`.ag-row[row-index="${rowIndex}"] .ag-cell`);
  Object.defineProperty(document, "elementFromPoint", {
    configurable: true,
    writable: true,
    value: vi.fn(() => target ?? null),
  });
}

/** Full press → move → release over the handle. */
async function dragTo(container: HTMLElement, rowIndex: number) {
  const handle = handleOf();
  await act(async () => {
    fireEvent.pointerDown(handle, { pointerId: 1, clientX: 10, clientY: 10 });
  });
  pointAtRow(container, rowIndex);
  await act(async () => {
    fireEvent.pointerMove(handle, { pointerId: 1, clientX: 10, clientY: 100 });
  });
  await act(async () => {
    fireEvent.pointerUp(handle, { pointerId: 1, clientX: 10, clientY: 100 });
  });
}

function previewedCells(container: HTMLElement): string[] {
  return Array.from(container.querySelectorAll(`.${FILL_PREVIEW_CLASS}`)).map((el) => {
    const row = el.closest("[row-index]")?.getAttribute("row-index");
    return `${row}:${el.getAttribute("col-id")}`;
  });
}

beforeEach(() => {
  hookState.isRtl = false;
  gridApi = null;
  wrapperPointerDown.mockClear();
});

afterEach(() => {
  delete (document as unknown as Record<string, unknown>).elementFromPoint;
});

// ---------------------------------------------------------------------------
// Visibility
// ---------------------------------------------------------------------------

describe("handle visibility", () => {
  it("is hidden until a cell is focused", async () => {
    await renderGrid();
    expect(handleOf().style.display).toBe("none");
  });

  it("appears on a fillable focused cell", async () => {
    await renderGrid();
    await focusCell(0, "value");
    await waitForHandle();
  });

  it("exposes a focusable, translated control once visible (§5)", async () => {
    await renderGrid();
    await focusCell(0, "value");
    await waitForHandle();
    const handle = screen.getByRole("button", { name: "Fill cells from here" });
    expect(handle).toBe(handleOf());
    expect(handle.getAttribute("tabindex")).toBe("0");
  });

  it("stays hidden while `enabled` is false", async () => {
    await renderGrid({ enabled: () => false });
    await focusCell(0, "value");
    expect(handleOf().style.display).toBe("none");
  });

  it("stays hidden on a non-editable column", async () => {
    await renderGrid();
    await focusCell(0, "locked");
    expect(handleOf().style.display).toBe("none");
  });

  it("stays hidden on a column the page vetoes", async () => {
    await renderGrid({ isFillable: (colId) => colId !== "name" });
    await focusCell(0, "name");
    expect(handleOf().style.display).toBe("none");
    await focusCell(0, "value");
    await waitForHandle();
  });

  it("stays hidden on a suppressed row", async () => {
    const rows = [{ ...ROWS[0], group: true }, ...ROWS.slice(1)];
    await renderGrid({ suppressForRow: (row) => !!row.group }, rows);
    await focusCell(0, "value");
    expect(handleOf().style.display).toBe("none");
    await focusCell(1, "value");
    await waitForHandle();
  });
});

// ---------------------------------------------------------------------------
// Composition with the wrapper's other pointer consumers
// ---------------------------------------------------------------------------

describe("composition", () => {
  it("does not let a pointerdown on the handle reach the wrapper", async () => {
    await renderGrid();
    await focusCell(0, "value");
    await act(async () => {
      fireEvent.pointerDown(handleOf(), { pointerId: 1, clientX: 10, clientY: 10 });
    });
    expect(wrapperPointerDown).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// Dragging
// ---------------------------------------------------------------------------

describe("drag", () => {
  it("tints the covered cells of the anchor column only, never the anchor", async () => {
    const { container } = await renderGrid();
    await focusCell(0, "value");
    const handle = handleOf();
    await act(async () => {
      fireEvent.pointerDown(handle, { pointerId: 1, clientX: 10, clientY: 10 });
    });
    pointAtRow(container, 3);
    await act(async () => {
      fireEvent.pointerMove(handle, { pointerId: 1, clientX: 10, clientY: 100 });
    });

    expect(previewedCells(container).sort()).toEqual(["1:value", "2:value", "3:value"]);
  });

  it("clears the preview on release", async () => {
    const { container } = await renderGrid();
    await focusCell(0, "value");
    await dragTo(container, 2);
    expect(previewedCells(container)).toEqual([]);
  });

  it("opens the dialog with the covered row count", async () => {
    const { container } = await renderGrid();
    await focusCell(0, "value");
    await dragTo(container, 3);
    expect(await screen.findByRole("dialog")).toBeTruthy();
    expect(screen.getByText(/Copy this value into 3 rows/)).toBeTruthy();
  });

  it("does nothing when the drag never leaves the anchor row", async () => {
    const { container, onFill } = await renderGrid();
    await focusCell(0, "value");
    await dragTo(container, 0);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(onFill).not.toHaveBeenCalled();
  });

  it("fills upward as well as downward", async () => {
    const { container } = await renderGrid();
    await focusCell(4, "value");
    await dragTo(container, 2);
    expect(screen.getByText(/Copy this value into 2 rows/)).toBeTruthy();
  });

  it("excludes suppressed rows from the range and from the count", async () => {
    const rows = [ROWS[0], { ...ROWS[1], group: true }, ROWS[2], ROWS[3]];
    const { container } = await renderGrid({ suppressForRow: (row) => !!row.group }, rows);
    await focusCell(0, "value");
    const handle = handleOf();
    await act(async () => {
      fireEvent.pointerDown(handle, { pointerId: 1, clientX: 10, clientY: 10 });
    });
    pointAtRow(container, 3);
    await act(async () => {
      fireEvent.pointerMove(handle, { pointerId: 1, clientX: 10, clientY: 100 });
    });
    // Row 1 is a group header: never tinted, never counted — the live count
    // shown during the drag reads 2, not 3.
    expect(previewedCells(container).sort()).toEqual(["2:value", "3:value"]);
    expect(screen.getByText("2 rows")).toBeTruthy();
    expect(screen.queryByText("3 rows")).toBeNull();
    await act(async () => {
      fireEvent.pointerUp(handle, { pointerId: 1, clientX: 10, clientY: 100 });
    });
    expect(screen.getByText(/Copy this value into 2 rows/)).toBeTruthy();
  });

  it("leaves out a row whose cell a callable `editable` refuses", async () => {
    // A per-row predicate (the inventory's union stakeholder column: a card
    // whose type lacks the role) — the refused row is never tinted, counted
    // or handed to onFill.
    const columnDefs: ColDef<Row>[] = [
      { field: "name", editable: true },
      { field: "value", editable: (p) => p.data?.id !== "c" },
    ];
    let seen: FillRequest<Row> | null = null;
    const onFill = vi.fn(async (request: FillRequest<Row>): Promise<FillOutcome> => {
      seen = request;
      return { succeeded: request.targets.length, failures: [] };
    });
    const { container } = await renderGrid({ onFill }, undefined, columnDefs);
    await focusCell(0, "value");
    const handle = handleOf();
    await act(async () => {
      fireEvent.pointerDown(handle, { pointerId: 1, clientX: 10, clientY: 10 });
    });
    pointAtRow(container, 3);
    await act(async () => {
      fireEvent.pointerMove(handle, { pointerId: 1, clientX: 10, clientY: 100 });
    });
    expect(previewedCells(container).sort()).toEqual(["1:value", "3:value"]);
    // The live count during the drag leaves the refused row out too.
    expect(screen.getByText("2 rows")).toBeTruthy();
    expect(screen.queryByText("3 rows")).toBeNull();
    await act(async () => {
      fireEvent.pointerUp(handle, { pointerId: 1, clientX: 10, clientY: 100 });
    });
    expect(screen.getByText(/Copy this value into 2 rows/)).toBeTruthy();
    await act(async () => {
      fireEvent.click(fillButton(2));
    });
    const request = seen as unknown as FillRequest<Row>;
    expect(request.targets.map((target) => target.rowId)).toEqual(["b", "d"]);
  });

  it("keeps every row on a column with a boolean `editable`", async () => {
    let seen: FillRequest<Row> | null = null;
    const onFill = vi.fn(async (request: FillRequest<Row>): Promise<FillOutcome> => {
      seen = request;
      return { succeeded: request.targets.length, failures: [] };
    });
    const { container } = await renderGrid({ onFill });
    await focusCell(0, "name");
    await dragTo(container, 4);
    await act(async () => {
      fireEvent.click(fillButton(4));
    });
    const request = seen as unknown as FillRequest<Row>;
    expect(request.targets.map((target) => target.rowId)).toEqual(["b", "c", "d", "e"]);
  });

  it("holds the last row when the pointer leaves the grid", async () => {
    const { container } = await renderGrid();
    await focusCell(0, "value");
    const handle = handleOf();
    await act(async () => {
      fireEvent.pointerDown(handle, { pointerId: 1, clientX: 10, clientY: 10 });
    });
    pointAtRow(container, 2);
    await act(async () => {
      fireEvent.pointerMove(handle, { pointerId: 1, clientX: 10, clientY: 100 });
    });
    pointAtRow(container, null); // over the header / off-grid
    await act(async () => {
      fireEvent.pointerMove(handle, { pointerId: 1, clientX: 10, clientY: 900 });
    });
    expect(previewedCells(container).sort()).toEqual(["1:value", "2:value"]);
  });

  it("clamps a drag to maxRows", async () => {
    const { container } = await renderGrid({ maxRows: 2 });
    await focusCell(0, "value");
    await dragTo(container, 4);
    expect(screen.getByText(/Copy this value into 2 rows/)).toBeTruthy();
  });

  it("aborts without a dialog when the anchor row disappears mid-drag", async () => {
    const { container, onFill } = await renderGrid();
    await focusCell(1, "value");
    const handle = handleOf();
    await act(async () => {
      fireEvent.pointerDown(handle, { pointerId: 1, clientX: 10, clientY: 10 });
    });
    pointAtRow(container, 3);
    await act(async () => {
      fireEvent.pointerMove(handle, { pointerId: 1, clientX: 10, clientY: 100 });
    });
    // A background reload drops the anchor row.
    await act(async () => {
      gridApi!.setGridOption("rowData", ROWS.filter((r) => r.id !== "b"));
    });
    await act(async () => {
      fireEvent.pointerUp(handle, { pointerId: 1, clientX: 10, clientY: 100 });
    });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(onFill).not.toHaveBeenCalled();
    expect(previewedCells(container)).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// Confirmation
// ---------------------------------------------------------------------------

describe("confirmation", () => {
  it("Cancel writes nothing", async () => {
    const { container, onFill } = await renderGrid();
    await focusCell(0, "value");
    await dragTo(container, 2);
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(onFill).not.toHaveBeenCalled();
  });

  it("Fill hands onFill the anchor value and the targets in display order", async () => {
    let seen: FillRequest<Row> | null = null;
    const onFill = vi.fn(async (request: FillRequest<Row>): Promise<FillOutcome> => {
      seen = request;
      return { succeeded: request.targets.length, failures: [] };
    });
    const { container } = await renderGrid({ onFill });
    await focusCell(0, "value");
    await dragTo(container, 3);
    await act(async () => {
      fireEvent.click(fillButton(3));
    });

    expect(onFill).toHaveBeenCalledTimes(1);
    const request = seen as unknown as FillRequest<Row>;
    expect(request.colId).toBe("value");
    expect(request.field).toBe("value");
    expect(request.value).toBe("one");
    expect(request.source.rowId).toBe("a");
    expect(request.targets.map((target) => target.rowId)).toEqual(["b", "c", "d"]);
  });

  it("closes on a clean fill", async () => {
    const onFill = vi.fn(async () => ({ succeeded: 3, failures: [] }));
    const { container } = await renderGrid({ onFill });
    await focusCell(0, "value");
    await dragTo(container, 3);
    await act(async () => {
      fireEvent.click(fillButton(3));
    });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("stays open and lists the failures on a partial fill", async () => {
    const onFill = vi.fn(async () => ({
      succeeded: 1,
      failures: [
        { rowId: "c", label: "Gamma", message: "Name already taken", href: "/cards/c" },
        { rowId: "d", label: "Delta", message: "Would create a loop" },
      ],
    }));
    const { container } = await renderGrid({ onFill });
    await focusCell(0, "value");
    await dragTo(container, 3);
    await act(async () => {
      fireEvent.click(fillButton(3));
    });

    expect(await screen.findByText("1 updated, 2 failed.")).toBeTruthy();
    const link = screen.getByRole("link", { name: "Gamma" });
    expect(link.getAttribute("href")).toBe("/cards/c");
    expect(screen.getByText(/Would create a loop/)).toBeTruthy();
    expect(screen.getByRole("dialog")).toBeTruthy();
  });

  it("reports a thrown onFill instead of freezing the progress bar", async () => {
    const onFill = vi.fn(async () => {
      throw new Error("network down");
    });
    const { container } = await renderGrid({ onFill });
    await focusCell(0, "value");
    await dragTo(container, 2);
    await act(async () => {
      fireEvent.click(fillButton(2));
    });
    expect(await screen.findByText("0 updated, 2 failed.")).toBeTruthy();
    expect(screen.getAllByText(/network down/).length).toBeGreaterThan(0);
  });
});

// ---------------------------------------------------------------------------
// Keyboard
// ---------------------------------------------------------------------------

describe("keyboard", () => {
  it("counts only the rows a fill writes while extending with the keys", async () => {
    const columnDefs: ColDef<Row>[] = [
      { field: "name", editable: true },
      { field: "value", editable: (p) => p.data?.id !== "c" },
    ];
    const { container } = await renderGrid({}, undefined, columnDefs);
    await focusCell(0, "value");
    const handle = handleOf();
    await act(async () => {
      fireEvent.keyDown(handle, { key: "ArrowDown" });
      fireEvent.keyDown(handle, { key: "ArrowDown" });
      fireEvent.keyDown(handle, { key: "ArrowDown" });
    });
    expect(previewedCells(container).sort()).toEqual(["1:value", "3:value"]);
    expect(screen.getByText("2 rows")).toBeTruthy();
    expect(screen.queryByText("3 rows")).toBeNull();
  });

  it("extends with the arrow keys and confirms with Enter", async () => {
    const { container, onFill } = await renderGrid();
    await focusCell(0, "value");
    const handle = handleOf();
    await act(async () => {
      fireEvent.keyDown(handle, { key: "ArrowDown" });
      fireEvent.keyDown(handle, { key: "ArrowDown" });
    });
    expect(previewedCells(container).sort()).toEqual(["1:value", "2:value"]);

    await act(async () => {
      fireEvent.keyDown(handle, { key: "Enter" });
    });
    expect(screen.getByText(/Copy this value into 2 rows/)).toBeTruthy();
    expect(onFill).not.toHaveBeenCalled();
  });

  it("cancels with Escape", async () => {
    const { container } = await renderGrid();
    await focusCell(0, "value");
    const handle = handleOf();
    await act(async () => {
      fireEvent.keyDown(handle, { key: "ArrowDown" });
      fireEvent.keyDown(handle, { key: "Escape" });
    });
    expect(previewedCells(container)).toEqual([]);
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// Geometry
// ---------------------------------------------------------------------------

/** Let AG Grid announce what just happened to it, and our next frame run. */
async function settle() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 60));
  });
}

describe("where the handle, the outline and auto-scroll stop", () => {
  const HEADER_BOTTOM = 50;
  const BODY_BOTTOM = 285;
  const ROW = 40;

  /**
   * jsdom lays nothing out, so the boxes a browser would report are given by
   * hand: a viewport from 0 to 300 whose last 15px are the horizontal
   * scrollbar, the header stuck over its first 50, and row `i` at
   * `firstRowTop + i * 40`, its cells `sideways` px right of 20..120.
   */
  function layOut(container: HTMLElement, firstRowTop: number, sideways = 0): HTMLElement {
    const box = (el: Element, top: number, bottom: number, left = 0, right = 200) => {
      el.getBoundingClientRect = () =>
        ({ top, bottom, left, right, width: right - left, height: bottom - top }) as DOMRect;
    };
    const viewport = container.querySelector<HTMLElement>(".ag-grid-viewport")!;
    box(viewport, 0, 300);
    Object.defineProperty(viewport, "clientTop", { configurable: true, value: 0 });
    Object.defineProperty(viewport, "clientHeight", { configurable: true, value: BODY_BOTTOM });
    Object.defineProperty(viewport, "clientWidth", { configurable: true, value: 200 });
    box(container.querySelector(".ag-grid-pinned-top-rows")!, 0, HEADER_BOTTOM);
    for (const row of container.querySelectorAll(".ag-row")) {
      const top = firstRowTop + Number(row.getAttribute("row-index")) * ROW;
      for (const cell of row.querySelectorAll(".ag-cell")) {
        box(cell, top, top + ROW, 20 + sideways, 120 + sideways);
      }
    }
    return viewport;
  }

  it("sits on the cell's bottom corner while the cell is in view", async () => {
    const { container } = await renderGrid();
    layOut(container, HEADER_BOTTOM);
    await focusCell(1, "value");
    const handle = await waitForHandle();
    // Centred on the corner: a 10px square at (120, 130).
    expect(handle.style.left).toBe("115px");
    expect(handle.style.top).toBe("125px");
  });

  it("sits on the left corner, the trailing one, right to left", async () => {
    hookState.isRtl = true;
    const { container } = await renderGrid();
    layOut(container, HEADER_BOTTOM);
    await focusCell(1, "value");
    const handle = await waitForHandle();
    expect(handle.style.left).toBe("15px");
    expect(handle.style.top).toBe("125px");
  });

  it.each([
    ["under the header", HEADER_BOTTOM - ROW - 1],
    ["level with the header's bottom edge", HEADER_BOTTOM - ROW],
    ["below the last visible line, where the scrollbar is", BODY_BOTTOM + 1],
    ["half past the last visible line, its corner on the scrollbar", BODY_BOTTOM - ROW / 2],
  ])("is hidden once the cell has scrolled %s", async (_where, firstRowTop) => {
    const { container } = await renderGrid();
    layOut(container, HEADER_BOTTOM);
    await focusCell(0, "value");
    await waitForHandle();
    layOut(container, firstRowTop);
    await focusCell(0, "value"); // places the handle again
    await waitFor(() => expect(handleOf().style.display).toBe("none"));
  });

  it("stays on a cell whose bottom edge is the last visible line", async () => {
    const { container } = await renderGrid();
    layOut(container, BODY_BOTTOM - ROW);
    await focusCell(0, "value");
    const handle = await waitForHandle();
    expect(handle.style.top).toBe(`${BODY_BOTTOM - 5}px`);
  });

  it.each([
    ["past the trailing edge", "none", 82],
    ["to the trailing edge exactly", "block", 80],
    ["past the leading edge", "none", -122],
    ["to the leading edge exactly", "block", -120],
  ])("with its corner scrolled %s, the handle is %s", async (_where, display, sideways) => {
    const { container } = await renderGrid();
    layOut(container, HEADER_BOTTOM);
    await focusCell(0, "value");
    await waitForHandle();
    layOut(container, HEADER_BOTTOM, sideways);
    await focusCell(0, "value");
    await waitFor(() => expect(handleOf().style.display).toBe(display));
  });

  // Browsers report fractions of a pixel, so a corner up to one pixel out still
  // counts as on screen; the handle itself stays on the edge.
  it.each([
    ["the scrollbar", BODY_BOTTOM - ROW + 1, 0, { left: "115px", top: `${BODY_BOTTOM - 5}px` }],
    ["the trailing edge", HEADER_BOTTOM, 81, { left: "195px", top: "85px" }],
    ["the leading edge", HEADER_BOTTOM, -121, { left: "-5px", top: "85px" }],
  ])("stays, on the edge, with its corner one pixel past %s", async (_where, top, sideways, at) => {
    const { container } = await renderGrid();
    layOut(container, HEADER_BOTTOM);
    await focusCell(0, "value");
    await waitForHandle();
    layOut(container, top, sideways);
    await focusCell(0, "value");
    await waitFor(() => expect(handleOf().style).toMatchObject({ display: "block", ...at }));
  });

  it("places the handle and the outline from the wrapper's corner, wherever that is", async () => {
    const { container } = await renderGrid();
    layOut(container, HEADER_BOTTOM);
    const wrapper = container.querySelector<HTMLElement>(".ag-theme-quartz")!;
    wrapper.getBoundingClientRect = () => ({ left: 7, top: 30 }) as DOMRect;
    await focusCell(1, "value");
    const handle = await waitForHandle();
    expect(handle.style).toMatchObject({ left: "108px", top: "95px" });
    const outline = await (await hoverFrom(container, 1, 3))(() => {});
    expect(outline).toMatchObject({ left: "13px", width: "100px", top: "60px", height: "120px" });
  });

  /** Every event that can move the anchor cell, or the edges it is cut off at. */
  it.each([
    "modelUpdated",
    "bodyScroll",
    "virtualColumnsChanged",
    "columnResized",
    "columnMoved",
    "columnPinned",
    "gridSizeChanged",
  ])("follows its cell on %s", async (event) => {
    const { container } = await renderGrid();
    layOut(container, HEADER_BOTTOM);
    const listen = vi.spyOn(gridApi!, "addEventListener");
    await focusCell(1, "value");
    await waitForHandle();
    layOut(container, HEADER_BOTTOM + ROW, 30);
    // Sent to its listeners alone: in the real grid these events come in
    // bunches, and one that was forgotten would hide behind its neighbours.
    const listeners = listen.mock.calls.filter(([name]) => name === event);
    act(() => listeners.forEach(([, listener]) => (listener as () => void)()));
    await waitFor(() => expect(handleOf().style).toMatchObject({ left: "145px", top: "165px" }));
  });

  it("follows its cell when the window is resized", async () => {
    const { container } = await renderGrid();
    layOut(container, HEADER_BOTTOM);
    await focusCell(1, "value");
    await waitForHandle();
    layOut(container, HEADER_BOTTOM + ROW, 30);
    fireEvent(window, new Event("resize"));
    await waitFor(() => expect(handleOf().style).toMatchObject({ left: "145px", top: "165px" }));
  });

  // The regression: the subscriptions were made in a mount effect, before the
  // React wrapper had an api, so until a first fill nothing moved the handle.
  it("follows the grid's scroll before any fill was ever made", async () => {
    const { container } = await renderGrid();
    const viewport = layOut(container, HEADER_BOTTOM);
    await focusCell(1, "value");
    const handle = await waitForHandle();
    expect(handle.style.top).toBe("125px");

    layOut(container, HEADER_BOTTOM - 20);
    viewport.scrollTop = 20;
    fireEvent.scroll(viewport);
    await waitFor(() => expect(handleOf().style.top).toBe("105px"));
  });

  it("is out of the way while the cell is being edited, and back after", async () => {
    const { container } = await renderGrid();
    layOut(container, HEADER_BOTTOM);
    await focusCell(1, "value");
    await waitForHandle();
    await act(async () => gridApi!.startEditingCell({ rowIndex: 1, colKey: "value" }));
    await waitFor(() => expect(handleOf().style.display).toBe("none"));
    await act(async () => gridApi!.stopEditing(true));
    layOut(container, HEADER_BOTTOM);
    await waitFor(() => expect(handleOf().style.display).toBe("block"));
  });

  it("stops listening when the page goes away", async () => {
    const { container, unmount } = await renderGrid();
    layOut(container, HEADER_BOTTOM);
    await focusCell(1, "value");
    await waitForHandle();
    const removed = vi.spyOn(window, "removeEventListener");
    unmount();
    expect(removed.mock.calls.map(([type]) => type)).toContain("resize");
    removed.mockRestore();
  });

  it("waits at the edge while a drag has scrolled its cell away", async () => {
    const { container } = await renderGrid();
    const viewport = layOut(container, HEADER_BOTTOM);
    await focusCell(1, "value");
    const handle = await waitForHandle();
    await act(async () => {
      fireEvent.pointerDown(handle, { pointerId: 1, clientX: 10, clientY: 130 });
    });
    // Half the cell is past the right edge, all of it above the body.
    layOut(container, HEADER_BOTTOM - 200, 130);
    viewport.scrollTop = 200;
    fireEvent.scroll(viewport);
    await waitFor(() => expect(handleOf().style.top).toBe(`${HEADER_BOTTOM - 5}px`));
    expect(handleOf().style.left).toBe("195px");
    expect(handleOf().style.display).toBe("block");
    // And there it stays once AG Grid has dropped the row altogether.
    container.querySelector('[row-index="1"]')!.setAttribute("row-index", "gone");
    viewport.scrollTop = 400;
    fireEvent.scroll(viewport);
    await settle();
    expect(handleOf().style.top).toBe(`${HEADER_BOTTOM - 5}px`);
    expect(handleOf().style.display).toBe("block");
    await act(async () => {
      fireEvent.pointerCancel(handleOf(), { pointerId: 1 });
    });
    await waitFor(() => expect(handleOf().style.display).toBe("none"));
  });

  it("hides once its row is virtualised away with no drag going on", async () => {
    const { container } = await renderGrid();
    const viewport = layOut(container, HEADER_BOTTOM);
    await focusCell(1, "value");
    await waitForHandle();
    container.querySelector('[row-index="1"]')!.setAttribute("row-index", "gone");
    viewport.scrollTop = 400;
    fireEvent.scroll(viewport);
    await waitFor(() => expect(handleOf().style.display).toBe("none"));
  });

  /** Press the handle on row `from` and hover row `to`. */
  async function hoverFrom(container: HTMLElement, from: number, to: number) {
    await act(async () => {
      fireEvent.pointerDown(handleOf(), { pointerId: 1, clientX: 10, clientY: 60 });
    });
    return async (arrange: () => void) => {
      arrange();
      pointAtRow(container, to);
      await act(async () => {
        fireEvent.pointerMove(handleOf(), { pointerId: 1, clientX: 10, clientY: 200 });
      });
      const marquee = container.querySelector<HTMLElement>(`.${FILL_MARQUEE_CLASS}`)!;
      const { display, top, height, left, width } = marquee.style;
      await act(async () => {
        fireEvent.pointerCancel(handleOf(), { pointerId: 1 });
      });
      return { from, display, top, height, left, width };
    };
  }

  /** Press the handle and hover `row`, leaving the button down. */
  async function pressAndHover(container: HTMLElement, row: number) {
    await act(async () => {
      fireEvent.pointerDown(handleOf(), { pointerId: 1, clientX: 10, clientY: 60 });
    });
    const hover = async (to: number) => {
      pointAtRow(container, to);
      await act(async () => {
        fireEvent.pointerMove(handleOf(), { pointerId: 1, clientX: 10, clientY: 100 });
      });
    };
    await hover(row);
    const marquee = container.querySelector<HTMLElement>(`.${FILL_MARQUEE_CLASS}`)!;
    expect(marquee.style.display).toBe("block");
    return { marquee, hover };
  }

  it("takes the outline away when the drag comes back to the source row", async () => {
    const { container } = await renderGrid();
    layOut(container, HEADER_BOTTOM);
    await focusCell(1, "value");
    await waitForHandle();
    const { marquee, hover } = await pressAndHover(container, 3);
    await hover(1);
    expect(marquee.style.display).toBe("none");
  });

  it.each([
    ["up against the header", HEADER_BOTTOM - 2 * ROW, 0],
    ["under the header", HEADER_BOTTOM - 3 * ROW, 0],
    ["up against the trailing edge", HEADER_BOTTOM, 180],
  ])("draws no outline for a range scrolled out, %s", async (_where, top, sideways) => {
    const { container } = await renderGrid();
    layOut(container, HEADER_BOTTOM);
    await focusCell(0, "value");
    await waitForHandle();
    const { marquee, hover } = await pressAndHover(container, 1);
    layOut(container, top, sideways);
    await hover(1);
    expect(marquee.style.display).toBe("none");
  });

  it("outlines exactly the source cell and the rows covered", async () => {
    const { container } = await renderGrid();
    layOut(container, HEADER_BOTTOM);
    await focusCell(1, "value");
    await waitForHandle();
    const outline = await (await hoverFrom(container, 1, 3))(() => {});
    expect(outline).toMatchObject({
      display: "block",
      top: "90px",
      height: "120px",
      left: "20px",
      width: "100px",
    });
  });

  it("runs the outline up to the header once the source row is virtualised away", async () => {
    const { container } = await renderGrid();
    layOut(container, HEADER_BOTTOM);
    await focusCell(0, "value");
    await waitForHandle();
    const outline = await (await hoverFrom(container, 0, 3))(() =>
      container.querySelector('[row-index="0"]')!.setAttribute("row-index", "gone"),
    );
    // Row 1 starts at 90; the outline says the range began above it.
    expect(outline).toMatchObject({ display: "block", top: "50px", height: "160px" });
  });

  it("runs the outline down to the scrollbar when the source row is below it", async () => {
    const { container } = await renderGrid();
    layOut(container, HEADER_BOTTOM);
    await focusCell(4, "value");
    await waitForHandle();
    const outline = await (await hoverFrom(container, 4, 2))(() =>
      container.querySelector('[row-index="4"]')!.setAttribute("row-index", "gone"),
    );
    expect(outline).toMatchObject({ display: "block", top: "130px", height: "155px" });
  });

  it("cuts the outline off at the sides the column has scrolled past", async () => {
    const { container } = await renderGrid();
    layOut(container, HEADER_BOTTOM, 70);
    await focusCell(0, "value");
    await act(async () => {
      fireEvent.pointerDown(handleOf(), { pointerId: 1, clientX: 10, clientY: 60 });
    });
    pointAtRow(container, 1);
    await act(async () => {
      fireEvent.pointerMove(handleOf(), { pointerId: 1, clientX: 10, clientY: 100 });
    });
    const marquee = container.querySelector<HTMLElement>(`.${FILL_MARQUEE_CLASS}`)!;
    expect(marquee.style.left).toBe("90px");
    expect(marquee.style.width).toBe("100px");
    layOut(container, HEADER_BOTTOM, 150);
    await act(async () => {
      fireEvent.pointerMove(handleOf(), { pointerId: 1, clientX: 10, clientY: 100 });
    });
    expect(marquee.style.width).toBe("30px");
    layOut(container, HEADER_BOTTOM, 250);
    await act(async () => {
      fireEvent.pointerMove(handleOf(), { pointerId: 1, clientX: 10, clientY: 100 });
    });
    expect(marquee.style.display).toBe("none");
    await act(async () => {
      fireEvent.pointerCancel(handleOf(), { pointerId: 1 });
    });
  });

  it("cuts the outline off at the header and at the scrollbar", async () => {
    const { container } = await renderGrid();
    // Row 0 is half under the header; row 4 (below) runs on past the scrollbar.
    layOut(container, HEADER_BOTTOM - ROW / 2);
    await focusCell(0, "value");
    const handle = await waitForHandle();
    await act(async () => {
      fireEvent.pointerDown(handle, { pointerId: 1, clientX: 10, clientY: 60 });
    });
    for (const cell of container.querySelectorAll('.ag-row[row-index="4"] .ag-cell')) {
      cell.getBoundingClientRect = () =>
        ({ top: 250, bottom: 330, left: 20, right: 120, width: 100, height: 80 }) as DOMRect;
    }
    pointAtRow(container, 4);
    await act(async () => {
      fireEvent.pointerMove(handle, { pointerId: 1, clientX: 10, clientY: 200 });
    });
    const marquee = container.querySelector<HTMLElement>(`.${FILL_MARQUEE_CLASS}`)!;
    expect(marquee.style.display).toBe("block");
    expect(marquee.style.top).toBe(`${HEADER_BOTTOM}px`);
    expect(marquee.style.height).toBe(`${BODY_BOTTOM - HEADER_BOTTOM}px`);
    await act(async () => {
      fireEvent.pointerCancel(handle, { pointerId: 1 });
    });
  });

  it.each([
    ["down at the bottom edge", BODY_BOTTOM - 2, 1],
    ["up just under the header", HEADER_BOTTOM + 2, -1],
  ])("scrolls the grid %s", async (_name, clientY, direction) => {
    const { container } = await renderGrid();
    const viewport = layOut(container, HEADER_BOTTOM);
    await focusCell(1, "value");
    const handle = await waitForHandle();
    viewport.scrollTop = 500;
    pointAtRow(container, 2);
    await act(async () => {
      // This jsdom has no PointerEvent, and the plain Event Testing Library
      // sends in its place drops the coordinates.
      for (const [type, y] of [
        ["pointerdown", 130],
        ["pointermove", clientY],
      ] as const) {
        fireEvent(
          handle,
          new MouseEvent(type, { bubbles: true, cancelable: true, clientX: 10, clientY: y }),
        );
      }
    });
    await waitFor(() => expect(Math.sign(viewport.scrollTop - 500)).toBe(direction));
    await act(async () => {
      fireEvent.pointerCancel(handle, { pointerId: 1 });
    });
  });

  // -------------------------------------------------------------------------
  // A page that swaps its grid for a new one
  // -------------------------------------------------------------------------

  it("drops a running drag when the writing direction flips", async () => {
    const { container, remount } = await renderGrid();
    layOut(container, HEADER_BOTTOM);
    await focusCell(0, "value");
    await waitForHandle();
    const { marquee } = await pressAndHover(container, 2);
    expect(screen.getByText("2 rows")).toBeTruthy();
    await remount({ isRtl: true });
    expect(marquee.style.display).toBe("none");
    expect(screen.queryByText("2 rows")).toBeNull();
  });

  it("uses the new leading side everywhere after the writing direction flips", async () => {
    const { container, remount } = await renderGrid();
    layOut(container, HEADER_BOTTOM);
    await focusCell(1, "value");
    await waitForHandle();
    await remount({ isRtl: true });

    // On focus …
    const viewport = layOut(container, HEADER_BOTTOM);
    await focusCell(1, "value");
    await waitFor(() => expect(handleOf().style).toMatchObject({ left: "15px", top: "125px" }));
    // … on scroll …
    layOut(container, HEADER_BOTTOM - 20);
    viewport.scrollTop = 20;
    fireEvent.scroll(viewport);
    await waitFor(() => expect(handleOf().style.top).toBe("105px"));
    expect(handleOf().style.left).toBe("15px");
    // … and when a drag ends.
    await act(async () => {
      fireEvent.pointerDown(handleOf(), { pointerId: 1, clientX: 10, clientY: 60 });
    });
    layOut(container, HEADER_BOTTOM);
    await act(async () => {
      fireEvent.pointerCancel(handleOf(), { pointerId: 1 });
    });
    await waitFor(() => expect(handleOf().style.top).toBe("125px"));
    expect(handleOf().style.left).toBe("15px");
  });

  it("leaves no listener behind, on a grid that stays or on the window", async () => {
    type Listener = [event: unknown, handler: unknown];
    const left = (added: Listener[], removed: Listener[]) =>
      added.filter(([e, h]) => !removed.some(([re, rh]) => re === e && rh === h));
    const resizes = (calls: unknown[][]) =>
      calls.filter(([type]) => type === "resize").map(([type, handler]) => [type, handler] as Listener);
    const onWindow = vi.spyOn(window, "addEventListener");
    const offWindow = vi.spyOn(window, "removeEventListener");
    try {
      const { remount, unmount } = await renderGrid();
      const first = gridApi!;
      const on = vi.spyOn(first, "addEventListener");
      const off = vi.spyOn(first, "removeEventListener");
      await focusCell(1, "value");
      expect(on).toHaveBeenCalledWith("bodyScroll", expect.any(Function));
      // React may take the page's hooks down before the grid: then it still listens.
      vi.spyOn(first, "isDestroyed").mockReturnValue(false);
      off.mockImplementation(() => {});

      // A new grid in the same writing direction is only noticed on focus.
      await remount({ mount: 1 });
      await focusCell(1, "value");
      await waitFor(() => expect(left(on.mock.calls, off.mock.calls)).toEqual([]));

      unmount();
      const added = resizes(onWindow.mock.calls);
      expect(added.length).toBeGreaterThan(1);
      expect(left(added, resizes(offWindow.mock.calls))).toEqual([]);
    } finally {
      onWindow.mockRestore();
      offWindow.mockRestore();
    }
  });
});
