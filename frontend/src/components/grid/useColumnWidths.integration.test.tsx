/**
 * "Does a widened column keep its width?" — against the real AG Grid (#1514).
 *
 * A real header-edge drag is not simulatable in jsdom (AG Grid's drag service
 * needs layout), so the tests resize through `api.setColumnWidths(…, true,
 * "uiColumnResized")`: the same call, with the same source and `finished`
 * flag, that the header's resize bar makes when the drag ends.
 *
 * The first test is the defect itself, with no width preference: AG Grid
 * re-applies a colDef's `width` on every `columnDefs` update, so the next
 * rebuild (a card-type switch, a column toggle, a freeze…) throws the user's
 * width away. The rest prove `useColumnWidths` closes it.
 */
import { describe, it, expect } from "vitest";
import { render, waitFor, act } from "@testing-library/react";
import { useRef, useState } from "react";
import { AgGridReact } from "ag-grid-react";
import type { ColDef, GridApi } from "ag-grid-community";
import { useColumnWidths } from "./useColumnWidths";
import type { ColumnWidths } from "./columnWidths";

interface Row {
  name: string;
  owner: string;
  note: string;
}

const ROWS: Row[] = [{ name: "NexaCore ERP", owner: "Dana", note: "Core" }];

const COLS: ColDef[] = [
  { colId: "name", field: "name", flex: 1, minWidth: 220 },
  { colId: "owner", field: "owner", width: 120 },
  // No width of its own: AG Grid gives it the default 200.
  { colId: "note", field: "note" },
];

interface Handle {
  api: GridApi<Row>;
  /** A fresh `columnDefs` array — what any page-level rebuild hands AG Grid. */
  rebuild: () => void;
  widths: () => ColumnWidths;
  /** Hand the hook a map from outside — a saved view being applied. */
  setWidths: (widths: ColumnWidths) => void;
  reset: () => void;
}

function Grid({ withHook, onReady }: { withHook: boolean; onReady: (h: Handle) => void }) {
  const gridRef = useRef<AgGridReact<Row>>(null);
  const [nonce, setNonce] = useState(0);
  const [widths, setWidths] = useState<ColumnWidths>({});
  const widthsRef = useRef(widths);
  widthsRef.current = widths;
  const columnWidths = useColumnWidths<Row>(gridRef, { widths, onWidthsChange: setWidths });
  const resetRef = useRef(columnWidths.resetWidths);
  resetRef.current = columnWidths.resetWidths;
  // `nonce` only forces a new array identity, like an unrelated dependency.
  const cols = COLS.map((c) => ({ ...c, headerName: `${c.colId}${nonce % 1}` }));
  return (
    <div className="ag-theme-quartz" style={{ height: 300, width: 800 }}>
      <AgGridReact<Row>
        ref={gridRef}
        rowData={ROWS}
        columnDefs={withHook ? columnWidths.applyWidths(cols) : cols}
        defaultColDef={{ resizable: true }}
        onColumnResized={columnWidths.onColumnResized}
        onGridReady={({ api }) =>
          onReady({
            api,
            rebuild: () => setNonce((n) => n + 1),
            widths: () => widthsRef.current,
            setWidths,
            reset: () => resetRef.current(),
          })
        }
        getRowId={(p) => p.data.name}
      />
    </div>
  );
}

async function mount(withHook: boolean): Promise<Handle & { container: HTMLElement }> {
  let handle: Handle | null = null;
  const { container } = render(<Grid withHook={withHook} onReady={(h) => (handle = h)} />);
  await waitFor(() => expect(handle).not.toBeNull());
  return { ...handle!, container };
}

const widthOf = (api: GridApi<Row>, colId: string) => api.getColumn(colId)!.getActualWidth();

describe("column widths against the real AG Grid", () => {
  it("baseline: a user's width is lost on the next columnDefs rebuild without applyWidths", async () => {
    const h = await mount(false);
    act(() => h.api.setColumnWidths([{ key: "owner", newWidth: 333 }], true, "uiColumnResized"));
    expect(widthOf(h.api, "owner")).toBe(333);

    act(() => h.rebuild());
    // AG Grid re-applied the colDef's `width: 120` over the user's 333.
    await waitFor(() => expect(widthOf(h.api, "owner")).toBe(120));
  });

  it("records the user's width and keeps it through a rebuild", async () => {
    const h = await mount(true);
    act(() => h.api.setColumnWidths([{ key: "owner", newWidth: 333 }], true, "uiColumnResized"));
    await waitFor(() => expect(h.widths()).toEqual({ owner: 333 }));

    act(() => h.rebuild());
    act(() => h.rebuild());
    expect(widthOf(h.api, "owner")).toBe(333);
  });

  it("records the header-edge double-click auto-size", async () => {
    // AG Grid sizes the column under `uiColumnResized` and announces the
    // finished result once, under `autosizeColumns`.
    const h = await mount(true);
    const edge = h.container.querySelector('[col-id="owner"] .ag-header-cell-resize');
    expect(edge).not.toBeNull();
    act(() => {
      edge!.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
    });
    await waitFor(() => expect(Object.keys(h.widths())).toEqual(["owner"]));
    const autoWidth = widthOf(h.api, "owner");
    expect(autoWidth).not.toBe(120);
    expect(h.widths()).toEqual({ owner: autoWidth });

    act(() => h.rebuild());
    expect(widthOf(h.api, "owner")).toBe(autoWidth);
  });

  it("a width dragged back to the column's own default is pruned and still holds", async () => {
    const h = await mount(true);
    act(() => h.api.setColumnWidths([{ key: "owner", newWidth: 333 }], true, "uiColumnResized"));
    await waitFor(() => expect(h.widths()).toEqual({ owner: 333 }));
    act(() => h.api.setColumnWidths([{ key: "owner", newWidth: 120 }], true, "uiColumnResized"));
    // 120 is the colDef's own width: not a choice, so not stored…
    await waitFor(() => expect(h.widths()).toEqual({}));
    // …and the grid, handed the plain colDef again, keeps it.
    expect(widthOf(h.api, "owner")).toBe(120);
    act(() => h.rebuild());
    expect(widthOf(h.api, "owner")).toBe(120);
  });

  it("a legacy all-default map is pruned on mount without touching the grid", async () => {
    // What a layout snapshot saved before widths had their own pref carries.
    const h = await mount(true);
    act(() => h.setWidths({ owner: 120, note: 280 }));
    await waitFor(() => expect(h.widths()).toEqual({ note: 280 }));
    expect(widthOf(h.api, "owner")).toBe(120);
    expect(widthOf(h.api, "note")).toBe(280);
  });

  it("records a keyboard resize (Alt+→ on a focused header)", async () => {
    // AG Grid resizes from the keyboard in one call that carries
    // `finished: true`. In a browser that call also lists the flexing
    // neighbours it reflowed in `columns` (they sit in `flexColumns` too and
    // are skipped — useColumnWidths.test.tsx); jsdom measures no viewport, so
    // no flex reflow happens here.
    const h = await mount(true);
    const cell = h.container.querySelector<HTMLElement>('.ag-header-cell[col-id="owner"]');
    expect(cell).not.toBeNull();
    act(() => {
      cell!.focus();
      cell!.dispatchEvent(
        new KeyboardEvent("keydown", { key: "ArrowRight", altKey: true, bubbles: true, cancelable: true }),
      );
    });
    await waitFor(() => expect(Object.keys(h.widths())).toEqual(["owner"]));
    const width = widthOf(h.api, "owner");
    expect(width).toBeGreaterThan(120);
    expect(h.widths()).toEqual({ owner: width });
    expect(h.api.getColumn("name")!.getFlex()).toBe(1);
  });

  it("an unfinished drag and an API resize record nothing", async () => {
    const h = await mount(true);
    act(() => h.api.setColumnWidths([{ key: "owner", newWidth: 250 }], false, "uiColumnResized"));
    act(() => h.api.setColumnWidths([{ key: "owner", newWidth: 260 }], true, "api"));
    expect(h.widths()).toEqual({});
  });

  it("a flex column given a stored width stops flexing and holds that width", async () => {
    const h = await mount(true);
    expect(h.api.getColumn("name")!.getFlex()).toBe(1);

    act(() => h.api.setColumnWidths([{ key: "name", newWidth: 410 }], true, "uiColumnResized"));
    await waitFor(() => expect(h.widths()).toEqual({ name: 410 }));

    act(() => h.rebuild());
    const name = h.api.getColumn("name")!;
    // Without `flex: null` the colDef's `flex: 1` is re-applied and the
    // column snaps back to whatever the flex gives it.
    expect(name.getFlex()).toBeNull();
    expect(name.getActualWidth()).toBe(410);
  });

  it("a width arriving from a view stops a column that is still flexing", async () => {
    // The user never dragged Name, so the grid's own state still has it at
    // `flex: 1`. Only `flex: null` clears that: `undefined` leaves it, and
    // `0` is not a "no flex" AG Grid honours here.
    const h = await mount(true);
    expect(h.api.getColumn("name")!.getFlex()).toBe(1);

    act(() => h.setWidths({ name: 455 }));
    await waitFor(() => expect(widthOf(h.api, "name")).toBe(455));
    expect(h.api.getColumn("name")!.getFlex()).toBeNull();
    // An external width is the page's to persist, never echoed back as a resize.
    expect(h.widths()).toEqual({ name: 455 });
  });

  it("a stored width below the colDef's minWidth is raised to it", async () => {
    const h = await mount(true);
    act(() => h.setWidths({ name: 50 }));
    await waitFor(() => expect(h.api.getColumn("name")!.getFlex()).toBeNull());
    expect(widthOf(h.api, "name")).toBe(220);
  });

  it("reset puts every stored column back to its colDef, flex included", async () => {
    const h = await mount(true);
    act(() => h.api.setColumnWidths([{ key: "owner", newWidth: 333 }], true, "uiColumnResized"));
    act(() => h.api.setColumnWidths([{ key: "name", newWidth: 410 }], true, "uiColumnResized"));
    act(() => h.api.setColumnWidths([{ key: "note", newWidth: 280 }], true, "uiColumnResized"));
    await waitFor(() => expect(h.widths()).toEqual({ owner: 333, name: 410, note: 280 }));
    act(() => h.rebuild());

    act(() => h.reset());
    await waitFor(() => expect(h.widths()).toEqual({}));
    expect(widthOf(h.api, "owner")).toBe(120);
    // A rebuild alone would leave this one at 280: its colDef's `width` is
    // `undefined`, which AG Grid does not re-apply.
    expect(widthOf(h.api, "note")).toBe(200);
    expect(h.api.getColumn("name")!.getFlex()).toBe(1);
  });
});
