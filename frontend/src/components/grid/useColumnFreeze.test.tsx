import { describe, it, expect, vi } from "vitest";
import { render } from "@testing-library/react";
import { useRef } from "react";
import type { ColDef, GridApi } from "ag-grid-community";
import {
  buildFreezeHeaderTemplate,
  storedColumnState,
  useColumnFreeze,
  type ColumnFreeze,
} from "./useColumnFreeze";

// ---------------------------------------------------------------------------
// Fake grid — a header row built from the real template, driven by a stub API
// ---------------------------------------------------------------------------

interface FakeColumn {
  colId: string;
  pinned: "left" | "right" | null;
  lockPinned?: boolean;
}

function makeApi(columns: FakeColumn[]) {
  const setColumnsPinned = vi.fn((keys: string[], pinned: "left" | "right" | null) => {
    for (const key of keys) {
      const col = columns.find((c) => c.colId === key);
      if (col) col.pinned = pinned;
    }
  });
  const api = {
    setColumnsPinned,
    getColumn: (id: string) => {
      const col = columns.find((c) => c.colId === id);
      if (!col) return null;
      return {
        getPinned: () => col.pinned,
        getColDef: () => ({ lockPinned: col.lockPinned }),
      };
    },
    getColumnState: () => columns.map((c) => ({ colId: c.colId, pinned: c.pinned })),
  };
  return { api: api as unknown as GridApi, setColumnsPinned };
}

/**
 * Renders a stand-in for AG Grid's header row: its pinned section holds the
 * frozen columns, its scrolling section the rest, and each header cell's
 * innerHTML is the very template the hook feeds the grid.
 */
function Harness({
  api,
  columns,
  onFrozenChange,
  onCellClick,
  freezeRef,
  enableRtl,
}: {
  api: GridApi;
  columns: FakeColumn[];
  onFrozenChange?: (frozen: string[]) => void;
  onCellClick?: (colId: string) => void;
  freezeRef?: { current: ColumnFreeze | null };
  enableRtl?: boolean;
}) {
  const leading = enableRtl ? "right" : "left";
  const gridRef = useRef<GridApi | null>(api);
  const freeze = useColumnFreeze(gridRef, {
    frozen: onFrozenChange ? columns.filter((c) => c.pinned === leading).map((c) => c.colId) : undefined,
    onFrozenChange,
    enableRtl,
  });
  if (freezeRef) freezeRef.current = freeze;
  const template = freeze.headerComponentParams.template;
  const cells = (pinned: boolean) =>
    columns
      .filter((c) => (c.pinned === leading) === pinned)
      .map((c) => (
        <div
          key={c.colId}
          className="ag-header-cell"
          col-id={c.colId}
          data-testid={`cell-${c.colId}`}
          onClick={() => onCellClick?.(c.colId)}
          dangerouslySetInnerHTML={{ __html: template }}
        />
      ));
  return (
    <div ref={freeze.containerRef}>
      <div className="ag-header">
        <div className="ag-header-row">
          <div className={`ag-grid-pinned-${leading}-cells`}>{cells(true)}</div>
          <div className="ag-grid-scrolling-cells">{cells(false)}</div>
        </div>
      </div>
    </div>
  );
}

function clickPin(container: HTMLElement, colId: string) {
  const cell = container.querySelector(`[col-id="${colId}"]`)!;
  const pin = cell.querySelector(".tea-freeze")!;
  pin.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true }));
  pin.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
}

// ---------------------------------------------------------------------------

describe("buildFreezeHeaderTemplate", () => {
  it("keeps every AG Grid ref the stock header component wires up", () => {
    const tpl = buildFreezeHeaderTemplate("Freeze", "Unfreeze");
    for (const ref of ["eMenu", "eFilterButton", "eLabel", "eText", "eFilter", "eSortIndicator"]) {
      expect(tpl).toContain(`data-ref="${ref}"`);
    }
    expect(tpl).toContain("<ag-sort-indicator");
  });

  it("escapes the translated labels so a quote cannot break out of the attribute", () => {
    const tpl = buildFreezeHeaderTemplate('Fix "column"', "Libérer <col>");
    expect(tpl).toContain("&quot;column&quot;");
    expect(tpl).toContain("&lt;col&gt;");
    expect(tpl).not.toContain('title="Fix "');
  });
});

describe("useColumnFreeze", () => {
  it("installs the plain-cell hover titles on its wrapper, and removes them on unmount", () => {
    const columns: FakeColumn[] = [{ colId: "name", pinned: null }];
    const { api } = makeApi(columns);
    const { container, unmount } = render(<Harness api={api} columns={columns} />);
    const wrapper = container.firstElementChild as HTMLElement;
    const cell = document.createElement("div");
    cell.className = "ag-cell ag-cell-value";
    cell.textContent = "A name too long for its column";
    Object.defineProperty(cell, "scrollWidth", { configurable: true, value: 300 });
    Object.defineProperty(cell, "clientWidth", { configurable: true, value: 100 });
    wrapper.appendChild(cell);
    cell.dispatchEvent(new MouseEvent("mouseover", { bubbles: true }));
    expect(cell.title).toBe("A name too long for its column");

    unmount();
    cell.removeAttribute("title");
    wrapper.appendChild(cell);
    cell.dispatchEvent(new MouseEvent("mouseover", { bubbles: true }));
    expect(cell.hasAttribute("title")).toBe(false);
  });

  it("freezes an unfrozen column and reports the new frozen set", () => {
    const columns: FakeColumn[] = [
      { colId: "name", pinned: null },
      { colId: "type", pinned: null },
    ];
    const { api, setColumnsPinned } = makeApi(columns);
    const onFrozenChange = vi.fn();
    const { container } = render(
      <Harness api={api} columns={columns} onFrozenChange={onFrozenChange} />,
    );

    clickPin(container, "name");

    expect(setColumnsPinned).toHaveBeenCalledWith(["name"], "left");
    expect(onFrozenChange).toHaveBeenCalledWith(["name"]);
  });

  it("unfreezes a column that is already frozen", () => {
    const columns: FakeColumn[] = [
      { colId: "name", pinned: "left" },
      { colId: "type", pinned: null },
    ];
    const { api, setColumnsPinned } = makeApi(columns);
    const onFrozenChange = vi.fn();
    const { container } = render(
      <Harness api={api} columns={columns} onFrozenChange={onFrozenChange} />,
    );

    clickPin(container, "name");

    expect(setColumnsPinned).toHaveBeenCalledWith(["name"], null);
    expect(onFrozenChange).toHaveBeenCalledWith([]);
  });

  it("does not let the click reach the header cell (which would sort it)", () => {
    const columns: FakeColumn[] = [{ colId: "name", pinned: null }];
    const { api } = makeApi(columns);
    const onCellClick = vi.fn();
    const { container } = render(
      <Harness api={api} columns={columns} onCellClick={onCellClick} onFrozenChange={vi.fn()} />,
    );

    clickPin(container, "name");
    expect(onCellClick).not.toHaveBeenCalled();

    // A click anywhere else in the header still sorts as usual.
    container.querySelector('[col-id="name"] .ag-header-cell-text')!.dispatchEvent(
      new MouseEvent("click", { bubbles: true, cancelable: true }),
    );
    expect(onCellClick).toHaveBeenCalledTimes(1);
  });

  it("ignores columns the grid marks as lockPinned", () => {
    const columns: FakeColumn[] = [{ colId: "actions", pinned: null, lockPinned: true }];
    const { api, setColumnsPinned } = makeApi(columns);
    const onFrozenChange = vi.fn();
    const { container } = render(
      <Harness api={api} columns={columns} onFrozenChange={onFrozenChange} />,
    );

    clickPin(container, "actions");

    expect(setColumnsPinned).not.toHaveBeenCalled();
    expect(onFrozenChange).not.toHaveBeenCalled();
  });

  it("applyFrozen stamps pinned onto the frozen columns and clears the rest", () => {
    const columns: FakeColumn[] = [
      { colId: "name", pinned: "left" },
      { colId: "type", pinned: null },
    ];
    const { api } = makeApi(columns);
    const freezeRef = { current: null as ColumnFreeze | null };
    render(
      <Harness
        api={api}
        columns={columns}
        onFrozenChange={vi.fn()}
        freezeRef={freezeRef}
      />,
    );

    const cols: ColDef[] = [{ colId: "name" }, { field: "type" }, { colId: "cost" }];
    const applied = freezeRef.current!.applyFrozen(cols);
    expect(applied.map((c) => c.pinned)).toEqual(["left", null, null]);
    // The originals are untouched — the grids memoise on them.
    expect(cols.every((c) => c.pinned === undefined)).toBe(true);
  });

  it("exposes the frozen set and a toggle for the sidebar's Columns tab", () => {
    const columns: FakeColumn[] = [
      { colId: "name", pinned: "left" },
      { colId: "type", pinned: null },
    ];
    const { api, setColumnsPinned } = makeApi(columns);
    const onFrozenChange = vi.fn();
    const freezeRef = { current: null as ColumnFreeze | null };
    render(
      <Harness
        api={api}
        columns={columns}
        onFrozenChange={onFrozenChange}
        freezeRef={freezeRef}
      />,
    );

    expect([...freezeRef.current!.frozenColumns]).toEqual(["name"]);

    // The sidebar pin runs the exact code path the header pin does.
    freezeRef.current!.toggleFrozen("type");
    expect(setColumnsPinned).toHaveBeenCalledWith(["type"], "left");
    expect(onFrozenChange).toHaveBeenCalledWith(["name", "type"]);
  });

  // AG Grid Community also lets a user *drag* a column into the pinned region,
  // which never passes through `toggleFrozen`. Nothing captured that, so the
  // next `applyFrozen()` rebuild stamped `pinned: null` back over it.
  it("syncFrozenFromGrid publishes a column the user dragged into the pinned region", () => {
    const columns: FakeColumn[] = [
      { colId: "name", pinned: null },
      { colId: "type", pinned: null },
    ];
    const { api } = makeApi(columns);
    const onFrozenChange = vi.fn();
    const freezeRef = { current: null as ColumnFreeze | null };
    render(
      <Harness
        api={api}
        columns={columns}
        onFrozenChange={onFrozenChange}
        freezeRef={freezeRef}
      />,
    );

    // The drag lands in the grid without the hook being told.
    columns[1].pinned = "left";
    freezeRef.current!.syncFrozenFromGrid();
    expect(onFrozenChange).toHaveBeenCalledWith(["type"]);
  });

  it("syncFrozenFromGrid no-ops when nothing changed", () => {
    const columns: FakeColumn[] = [{ colId: "name", pinned: "left" }];
    const { api } = makeApi(columns);
    const onFrozenChange = vi.fn();
    const freezeRef = { current: null as ColumnFreeze | null };
    render(
      <Harness
        api={api}
        columns={columns}
        onFrozenChange={onFrozenChange}
        freezeRef={freezeRef}
      />,
    );

    // `onDragStopped` fires for resizes too — no write when the set is the same.
    freezeRef.current!.syncFrozenFromGrid();
    expect(onFrozenChange).not.toHaveBeenCalled();
  });

  it("leaves column defs alone when the grid persists AG Grid's own state", () => {
    const columns: FakeColumn[] = [{ colId: "name", pinned: null }];
    const { api } = makeApi(columns);
    const freezeRef = { current: null as ColumnFreeze | null };
    // No `onFrozenChange` → uncontrolled mode (Inventory / ADR).
    render(<Harness api={api} columns={columns} freezeRef={freezeRef} />);

    const cols: ColDef[] = [{ colId: "name", pinned: "left" }];
    expect(freezeRef.current!.applyFrozen(cols)).toBe(cols);
  });
});

describe("useColumnFreeze in a right-to-left grid", () => {
  function renderRtl(columns: FakeColumn[], enableRtl = true) {
    const { api, setColumnsPinned } = makeApi(columns);
    const onFrozenChange = vi.fn();
    const freezeRef = { current: null as ColumnFreeze | null };
    const ui = (rtl: boolean) => (
      <Harness
        api={api}
        columns={columns}
        onFrozenChange={onFrozenChange}
        freezeRef={freezeRef}
        enableRtl={rtl}
      />
    );
    const { container, rerender } = render(ui(enableRtl));
    return {
      container,
      setColumnsPinned,
      onFrozenChange,
      freeze: () => freezeRef.current!,
      flip: (rtl: boolean) => rerender(ui(rtl)),
    };
  }

  it("freezes to the right, where a row starts, and releases from there", () => {
    const columns: FakeColumn[] = [
      { colId: "name", pinned: null },
      { colId: "type", pinned: null },
    ];
    const { container, setColumnsPinned, onFrozenChange } = renderRtl(columns);
    clickPin(container, "name");
    expect(setColumnsPinned).toHaveBeenLastCalledWith(["name"], "right");
    // The stored list names the column, never the side.
    expect(onFrozenChange).toHaveBeenLastCalledWith(["name"]);
    clickPin(container, "name");
    expect(setColumnsPinned).toHaveBeenLastCalledWith(["name"], null);
    expect(onFrozenChange).toHaveBeenLastCalledWith([]);
  });

  it("reads a column dragged to the right edge as frozen, and one at the left as not", () => {
    const columns: FakeColumn[] = [
      { colId: "name", pinned: null },
      { colId: "type", pinned: null },
    ];
    const { onFrozenChange, freeze } = renderRtl(columns);
    columns[0].pinned = "left";
    columns[1].pinned = "right";
    freeze().syncFrozenFromGrid();
    expect(onFrozenChange).toHaveBeenCalledExactlyOnceWith(["type"]);
  });

  it("moves the same frozen list, and the checkboxes, when the direction flips", () => {
    const columns: FakeColumn[] = [{ colId: "name", pinned: "left" }];
    const { freeze, flip, onFrozenChange } = renderRtl(columns, false);
    const cols: ColDef[] = [{ colId: "name" }, { colId: "type" }];
    expect(freeze().applyFrozen(cols).map((c) => c.pinned)).toEqual(["left", null]);
    expect(freeze().selectionColumnDef).toEqual({ pinned: "left", lockPinned: true });

    columns[0].pinned = "right"; // the remounted grid
    flip(true);
    expect(freeze().applyFrozen(cols).map((c) => c.pinned)).toEqual(["right", null]);
    expect(freeze().selectionColumnDef).toEqual({ pinned: "right", lockPinned: true });
    freeze().syncFrozenFromGrid();
    expect(onFrozenChange).not.toHaveBeenCalled();
  });
});

describe("storedColumnState", () => {
  const state = [
    { colId: "a", pinned: "right" as const, width: 120 },
    { colId: "b", pinned: "left" as const },
    { colId: "c", pinned: null },
  ];

  it("names the leading edge \"left\" whichever side it is on", () => {
    expect(storedColumnState(state, true)).toEqual([
      { colId: "a", pinned: "left", width: 120 },
      { colId: "b", pinned: "right" },
      { colId: "c", pinned: null },
    ]);
  });

  it("stores a left-to-right grid's state as it is", () => {
    expect(storedColumnState(state, false)).toBe(state);
  });
});

describe("useColumnFreeze and AG Grid's own columns", () => {
  // The selection column is permanently pinned (freezeSelectionColumnDef), so
  // it turns up in every getColumnState() read. Its id must never reach the
  // page's saved freeze list: nothing can unfreeze it, and it travels into
  // saved views.
  const withSelectionColumn = (): FakeColumn[] => [
    { colId: "ag-Grid-SelectionColumn", pinned: "left" },
    { colId: "name", pinned: null },
    { colId: "type", pinned: null },
  ];

  it("does not publish the selection column when a data column is frozen", () => {
    const columns = withSelectionColumn();
    const { api } = makeApi(columns);
    const onFrozenChange = vi.fn();
    const { container } = render(
      <Harness api={api} columns={columns} onFrozenChange={onFrozenChange} />,
    );

    clickPin(container, "name");

    expect(onFrozenChange).toHaveBeenCalledWith(["name"]);
  });

  it("scrubs the selection column out of a page's frozen list on sync", () => {
    const columns = withSelectionColumn();
    const { api } = makeApi(columns);
    const onFrozenChange = vi.fn();
    const freezeRef: { current: ColumnFreeze | null } = { current: null };
    render(
      <Harness
        api={api}
        columns={columns}
        onFrozenChange={onFrozenChange}
        freezeRef={freezeRef}
      />,
    );
    onFrozenChange.mockClear();

    freezeRef.current!.syncFrozenFromGrid();

    // The harness seeded `frozen` from the raw pinned state, phantom included;
    // the sync hands the page back a list with only real columns in it.
    expect(onFrozenChange).toHaveBeenCalledWith([]);
  });
});
