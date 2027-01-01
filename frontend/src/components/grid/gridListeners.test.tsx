/**
 * Leaving a page with a grouped, editable grid must not call the api of a grid
 * that is already gone. AG Grid answers such a call with a console warning
 * (#26), once per page load, so every hook that listens is mounted here at
 * once: whichever one forgets, this is the file's only chance to hear it.
 */
import { useRef } from "react";
import { render, waitFor } from "@testing-library/react";
import { AgGridReact } from "ag-grid-react";
import type { GridApi } from "ag-grid-community";
import Box from "@mui/material/Box";
import { afterEach, describe, expect, it, vi } from "vitest";
import "@/lib/agGridSetup";
import { removeGridListeners } from "./gridListeners";
import type { GroupAxis } from "./rowGrouping";
import { useDragFill } from "./useDragFill";
import { useRowGrouping } from "./useRowGrouping";

interface Row {
  id: string;
  name: string;
  tier: string;
}

const ROWS: Row[] = [
  { id: "1", name: "Alpha", tier: "gold" },
  { id: "2", name: "Beta", tier: "silver" },
];
const AXES: GroupAxis<Row>[] = [
  {
    key: "tier",
    label: "Tier",
    vocab: [
      { key: "gold", label: "Gold" },
      { key: "silver", label: "Silver" },
    ],
    groupKeyOf: (row) => row.tier,
  },
];

let api: GridApi<Row> | null = null;

function ListeningGrid() {
  const gridRef = useRef<AgGridReact<Row>>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const grouping = useRowGrouping<Row>(gridRef, { rows: ROWS, axes: AXES, groupBy: "tier" });
  const dragFill = useDragFill<Row>(gridRef, {
    containerRef,
    onFill: async () => ({ succeeded: 0, failures: [] }),
  });
  return (
    <Box ref={containerRef} sx={grouping.sx} style={{ height: 400, width: 600 }}>
      <AgGridReact<Row>
        ref={gridRef}
        rowData={grouping.rowData}
        columnDefs={[{ field: "name", editable: true }]}
        getRowId={(p) => grouping.groupRowId(p.data)}
        onGridReady={(e) => {
          api = e.api;
        }}
        onModelUpdated={grouping.handleModelUpdated}
        {...grouping.gridProps}
        {...dragFill.gridProps}
      />
      {grouping.stickyHeader}
      {dragFill.overlay}
    </Box>
  );
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("listeners on a grid that is torn down", () => {
  it("says nothing on the console when the page is left", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { container, unmount } = render(<ListeningGrid />);
    await waitFor(() => expect(container.querySelectorAll(".tea-group-sticky-range")).toHaveLength(2));
    // Only a focused cell brings drag-fill the api it listens on.
    const listens = vi.spyOn(api!, "addEventListener");
    api!.setFocusedCell(1, "name");
    await waitFor(() => expect(listens).toHaveBeenCalledWith("bodyScroll", expect.any(Function)));

    unmount();
    expect(api!.isDestroyed()).toBe(true);
    expect(warn.mock.calls.flat().filter((text) => String(text).includes("destroyed"))).toEqual([]);
  });

  it("takes every listener off a grid that stays", () => {
    const removeEventListener = vi.fn();
    const live = { isDestroyed: () => false, removeEventListener } as unknown as GridApi;
    const a = vi.fn();
    const b = vi.fn();
    removeGridListeners(live, [
      ["modelUpdated", a],
      ["bodyScroll", b],
    ]);
    expect(removeEventListener.mock.calls).toEqual([
      ["modelUpdated", a],
      ["bodyScroll", b],
    ]);
  });

  it("has nothing to do on an api without listeners, as a page test's stand-in may be", () => {
    expect(() => removeGridListeners({} as GridApi, [["modelUpdated", vi.fn()]])).not.toThrow();
  });
});
