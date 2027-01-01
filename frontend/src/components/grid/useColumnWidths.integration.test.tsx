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
import { useCallback, useRef, useState } from "react";
import { AgGridReact } from "ag-grid-react";
import type { ColDef, ColumnResizedEvent, GridApi } from "ag-grid-community";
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

/** What one render of the fixture handed AG Grid: a fresh object per render. */
interface Build {
  nonce: number;
  widths: ColumnWidths;
}

interface Handle {
  api: GridApi<Row>;
  /** A fresh `columnDefs` array — what any page-level rebuild hands AG Grid. */
  rebuild: () => void;
  widths: () => ColumnWidths;
  /** Hand the hook a map from outside — a saved view being applied. */
  setWidths: (widths: ColumnWidths) => void;
  reset: () => void;
  /** The latest render's build, stamped on each of its column defs as `context`. */
  rendered: () => Build;
  /** Every `columnResized` event AG Grid delivered to the page, in order. */
  resized: () => ColumnResizedEvent[];
  /** Every map `useColumnWidths` handed to `onWidthsChange`, in order. */
  published: () => ColumnWidths[];
}

interface GridProps {
  withHook: boolean;
  /** Columns pinned the way `useColumnFreeze`'s `applyFrozen` pins them. */
  frozen?: string[];
  onReady: (h: Handle) => void;
}

function Grid({ withHook, frozen = [], onReady }: GridProps) {
  const gridRef = useRef<AgGridReact<Row>>(null);
  const [nonce, setNonce] = useState(0);
  const [widths, setWidths] = useState<ColumnWidths>({});
  const widthsRef = useRef(widths);
  widthsRef.current = widths;
  const publishedRef = useRef<ColumnWidths[]>([]);
  const resizedRef = useRef<ColumnResizedEvent[]>([]);
  const columnWidths = useColumnWidths<Row>(gridRef, {
    widths,
    onWidthsChange: (next) => {
      publishedRef.current.push(next);
      setWidths(next);
    },
  });
  const resetRef = useRef(columnWidths.resetWidths);
  resetRef.current = columnWidths.resetWidths;
  const hookOnResized = columnWidths.onColumnResized;
  const onColumnResized = useCallback(
    (event: ColumnResizedEvent) => {
      resizedRef.current.push(event);
      hookOnResized(event);
    },
    [hookOnResized],
  );
  // AgGridReact hands new column defs to the grid in a passive effect, after
  // the commit: `landed` waits until the grid holds this render's `build`.
  const build: Build = { nonce, widths };
  const renderedRef = useRef(build);
  renderedRef.current = build;
  // `nonce` only forces a new array identity, like an unrelated dependency.
  const cols = COLS.map((c) => ({
    ...c,
    headerName: `${c.colId}${nonce % 1}`,
    context: build,
    pinned: frozen.includes(c.colId!) ? ("left" as const) : null,
  }));
  return (
    <div className="ag-theme-quartz" style={{ height: 300, width: 800 }}>
      <AgGridReact<Row>
        ref={gridRef}
        rowData={ROWS}
        columnDefs={withHook ? columnWidths.applyWidths(cols) : cols}
        defaultColDef={{ resizable: true }}
        onColumnResized={onColumnResized}
        onGridReady={({ api }) =>
          onReady({
            api,
            rebuild: () => setNonce((n) => n + 1),
            widths: () => widthsRef.current,
            setWidths,
            reset: () => resetRef.current(),
            rendered: () => renderedRef.current,
            resized: () => resizedRef.current,
            published: () => publishedRef.current,
          })
        }
        getRowId={(p) => p.data.name}
      />
    </div>
  );
}

async function mount(
  withHook: boolean,
  props: Pick<GridProps, "frozen"> = {},
): Promise<Handle & { container: HTMLElement }> {
  let handle: Handle | null = null;
  const { container } = render(<Grid withHook={withHook} {...props} onReady={(h) => (handle = h)} />);
  await waitFor(() => expect(handle).not.toBeNull());
  return { ...handle!, container };
}

const widthOf = (api: GridApi<Row>, colId: string) => api.getColumn(colId)!.getActualWidth();

/**
 * Wait until AG Grid holds the column defs of the fixture's latest render.
 * A state change (a rebuild, a recorded width) is rendered first and reaches
 * the grid later, in AgGridReact's passive effect: a grid read taken before
 * that reads the previous column defs, so it proves nothing about this one.
 */
async function landed(h: Handle): Promise<void> {
  await waitFor(() => {
    for (const column of h.api.getColumns()!) {
      expect(column.getUserProvidedColDef()?.context).toBe(h.rendered());
    }
  });
}

/** The header element AG Grid renders for a column, once a later commit has drawn it. */
async function headerPart(container: HTMLElement, selector: string): Promise<HTMLElement> {
  return waitFor(() => {
    const el = container.querySelector<HTMLElement>(selector);
    expect(el).not.toBeNull();
    return el!;
  });
}

/** Rebuild the column defs and wait until the grid holds the rebuilt ones. */
async function rebuildAndLand(h: Handle, times = 1): Promise<void> {
  const nonce = h.rendered().nonce;
  for (let i = 0; i < times; i++) act(() => h.rebuild());
  expect(h.rendered().nonce).toBe(nonce + times);
  await landed(h);
}

describe("column widths against the real AG Grid", () => {
  it("baseline: a user's width is lost on the next columnDefs rebuild without applyWidths", async () => {
    const h = await mount(false);
    act(() => h.api.setColumnWidths([{ key: "owner", newWidth: 333 }], true, "uiColumnResized"));
    expect(widthOf(h.api, "owner")).toBe(333);

    await rebuildAndLand(h);
    // AG Grid re-applied the colDef's `width: 120` over the user's 333.
    expect(widthOf(h.api, "owner")).toBe(120);
  });

  it("records the user's width and keeps it through a rebuild", async () => {
    const h = await mount(true);
    act(() => h.api.setColumnWidths([{ key: "owner", newWidth: 333 }], true, "uiColumnResized"));
    await waitFor(() => expect(h.widths()).toEqual({ owner: 333 }));

    await rebuildAndLand(h, 2);
    expect(widthOf(h.api, "owner")).toBe(333);
  });

  it("records the header-edge double-click auto-size", async () => {
    // AG Grid sizes the column under `uiColumnResized` and announces the
    // finished result once, under `autosizeColumns`.
    const h = await mount(true);
    // The header is drawn by a commit after the grid api exists.
    const edge = await headerPart(h.container, '[col-id="owner"] .ag-header-cell-resize');
    act(() => {
      edge.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
    });
    await waitFor(() => expect(Object.keys(h.widths())).toEqual(["owner"]));
    await landed(h);
    const autoWidth = widthOf(h.api, "owner");
    expect(autoWidth).not.toBe(120);
    expect(h.widths()).toEqual({ owner: autoWidth });

    await rebuildAndLand(h);
    expect(widthOf(h.api, "owner")).toBe(autoWidth);
  });

  it("a width dragged back to the column's own default is pruned and still holds", async () => {
    const h = await mount(true);
    act(() => h.api.setColumnWidths([{ key: "owner", newWidth: 333 }], true, "uiColumnResized"));
    await waitFor(() => expect(h.widths()).toEqual({ owner: 333 }));
    await landed(h);
    act(() => h.api.setColumnWidths([{ key: "owner", newWidth: 120 }], true, "uiColumnResized"));
    // 120 is the colDef's own width: not a choice, so not stored…
    await waitFor(() => expect(h.widths()).toEqual({}));
    // …and the grid, handed the plain colDef again, keeps it.
    await landed(h);
    expect(widthOf(h.api, "owner")).toBe(120);
    await rebuildAndLand(h);
    expect(widthOf(h.api, "owner")).toBe(120);
  });

  it("a legacy all-default map is pruned on mount without touching the grid", async () => {
    // What a layout snapshot saved before widths had their own pref carries.
    const h = await mount(true);
    act(() => h.setWidths({ owner: 120, note: 280 }));
    await waitFor(() => expect(h.widths()).toEqual({ note: 280 }));
    await landed(h);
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
    // The header is drawn by a commit after the grid api exists.
    const cell = await headerPart(h.container, '.ag-header-cell[col-id="owner"]');
    act(() => {
      cell.focus();
      cell.dispatchEvent(
        new KeyboardEvent("keydown", { key: "ArrowRight", altKey: true, bubbles: true, cancelable: true }),
      );
    });
    await waitFor(() => expect(Object.keys(h.widths())).toEqual(["owner"]));
    await landed(h);
    const width = widthOf(h.api, "owner");
    expect(width).toBeGreaterThan(120);
    expect(h.widths()).toEqual({ owner: width });
    expect(h.api.getColumn("name")!.getFlex()).toBe(1);
  });

  it("an unfinished drag and an API resize record nothing", async () => {
    const h = await mount(true);
    act(() => h.api.setColumnWidths([{ key: "owner", newWidth: 250 }], false, "uiColumnResized"));
    act(() => h.api.setColumnWidths([{ key: "owner", newWidth: 260 }], true, "api"));
    // AG Grid hands `onColumnResized` its events on a later timer: wait until
    // both reached the hook before asserting it published nothing.
    await waitFor(() =>
      expect(
        h
          .resized()
          .filter((e) => e.source === "uiColumnResized" || e.source === "api")
          .map((e) => [e.source, e.finished, e.column?.getColId()]),
      ).toEqual([
        ["uiColumnResized", false, "owner"],
        ["api", true, "owner"],
      ]),
    );
    expect(h.published()).toEqual([]);
    expect(h.widths()).toEqual({});
  });

  it("a flex column given a stored width stops flexing and holds that width", async () => {
    const h = await mount(true);
    expect(h.api.getColumn("name")!.getFlex()).toBe(1);

    act(() => h.api.setColumnWidths([{ key: "name", newWidth: 410 }], true, "uiColumnResized"));
    await waitFor(() => expect(h.widths()).toEqual({ name: 410 }));

    await rebuildAndLand(h);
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
    await landed(h);
    expect(h.api.getColumn("name")!.getFlex()).toBeNull();
    // An external width is the page's to persist, never echoed back as a
    // resize: the grid reports it on a later timer, so wait until that report
    // reached the hook before asserting the hook published nothing.
    await waitFor(() =>
      expect(
        h.resized().map((e) => [e.source, e.finished, e.columns?.map((c) => c.getColId())]),
      ).toContainEqual(["gridOptionsChanged", true, ["name"]]),
    );
    expect(h.published()).toEqual([]);
    expect(h.widths()).toEqual({ name: 455 });
  });

  it("a stored width below the colDef's minWidth is raised to it", async () => {
    const h = await mount(true);
    act(() => h.setWidths({ name: 50 }));
    await waitFor(() => expect(h.api.getColumn("name")!.getFlex()).toBeNull());
    await landed(h);
    expect(widthOf(h.api, "name")).toBe(220);
  });

  it("reset puts every stored column back to its colDef, flex included", async () => {
    const h = await mount(true);
    act(() => h.api.setColumnWidths([{ key: "owner", newWidth: 333 }], true, "uiColumnResized"));
    act(() => h.api.setColumnWidths([{ key: "name", newWidth: 410 }], true, "uiColumnResized"));
    act(() => h.api.setColumnWidths([{ key: "note", newWidth: 280 }], true, "uiColumnResized"));
    await waitFor(() => expect(h.widths()).toEqual({ owner: 333, name: 410, note: 280 }));
    // The grid now holds column defs stamped with all three widths.
    await rebuildAndLand(h);

    act(() => h.reset());
    await waitFor(() => expect(h.widths()).toEqual({}));
    await landed(h);
    expect(widthOf(h.api, "owner")).toBe(120);
    // A rebuild alone would leave this one at 280: its colDef's `width` is
    // `undefined`, which AG Grid does not re-apply.
    expect(widthOf(h.api, "note")).toBe(200);
    expect(h.api.getColumn("name")!.getFlex()).toBe(1);
  });

  it.each([false, true])("reset puts a frozen column back too (rebuilt in between: %s)", async (rebuilt) => {
    const h = await mount(true, { frozen: ["owner", "note", "name"] });
    act(() => h.api.setColumnWidths([{ key: "owner", newWidth: 333 }], true, "uiColumnResized"));
    act(() => h.api.setColumnWidths([{ key: "note", newWidth: 280 }], true, "uiColumnResized"));
    act(() => h.api.setColumnWidths([{ key: "name", newWidth: 410 }], true, "uiColumnResized"));
    await waitFor(() => expect(h.widths()).toEqual({ owner: 333, note: 280, name: 410 }));
    // The fixture's state shows the widths before AgGridReact hands the grid the
    // defs stamped with them. Nobody can click Reset in that gap, and defs landing
    // after the reset would put their widths back: wait for the grid to hold them.
    await landed(h);
    if (rebuilt) await rebuildAndLand(h);
    expect(widthOf(h.api, "owner")).toBe(333);

    act(() => h.reset());
    await waitFor(() => expect(h.widths()).toEqual({}));
    await landed(h);
    expect(widthOf(h.api, "owner")).toBe(120);
    expect(widthOf(h.api, "note")).toBe(200);
    // Frozen it cannot flex, so it is back at its minimum, not below.
    expect(widthOf(h.api, "name")).toBe(220);
  });
});
