/**
 * Contract test against the *real* AG Grid for `displayColumns` — the
 * regression test for #1470. The page tests run on a grid stub that neither
 * filters nor sorts, so only this file can show that a header filter typed
 * with the text a cell shows keeps the row, and that the grid's own machinery
 * (data-type inference, the quick filter, re-filtering when the column defs
 * change) leaves the mapper's work standing.
 */
import { describe, it, expect } from "vitest";
import { act, render, waitFor } from "@testing-library/react";
import { AgGridReact } from "ag-grid-react";
import type { ColDef, GridApi } from "ag-grid-community";
import { gridThemeLight } from "@/lib/agGridSetup";
import { displayColumns } from "./displayColumns";

interface Row {
  id: string;
  created_by: string | null;
  kind: string;
  quality: number;
  seen: string;
  tags: string[];
}

const ROWS: Row[] = [
  { id: "r1", created_by: "u-9", kind: "b_app", quality: 84.6, seen: "2026-03-01", tags: ["x", "y"] },
  { id: "r2", created_by: "u-1", kind: "a_svc", quality: 20.2, seen: "2026-01-15", tags: ["y"] },
  { id: "r3", created_by: null, kind: "c_job", quality: 9.4, seen: "2026-02-10", tags: [] },
];

// Ids and labels deliberately sort in opposite orders.
const USERS: Record<string, string> = { "u-1": "Zoe Adams", "u-9": "Jane Doe" };
const KINDS: Record<string, string> = { a_svc: "Service", b_app: "Business Application", c_job: "Batch Job" };
const TAGS: Record<string, string> = { x: "Critical", y: "Internal" };

function columns(users: Record<string, string>): ColDef<Row>[] {
  return [
    {
      colId: "created_by",
      field: "created_by",
      valueFormatter: (p) => (p.value ? (users[p.value as string] ?? (p.value as string)) : ""),
    },
    { colId: "kind", field: "kind", valueFormatter: (p) => KINDS[p.value as string] ?? "" },
    {
      colId: "tags",
      field: "tags",
      valueFormatter: (p) => ((p.value as string[]) ?? []).map((k) => TAGS[k]).join(", "),
    },
    {
      colId: "quality",
      field: "quality",
      filter: "agNumberColumnFilter",
      filterValueGetter: (p) => Math.round(p.data?.quality ?? 0),
      valueFormatter: (p) => `${Math.round(p.value as number)}%`,
    },
    {
      colId: "seen",
      field: "seen",
      filter: "agDateColumnFilter",
      valueFormatter: (p) => `seen ${(p.value as string).slice(8, 10)}.${(p.value as string).slice(5, 7)}.`,
    },
  ];
}

function Grid({
  users,
  mapped,
  quick,
  onApi,
}: {
  users: Record<string, string>;
  mapped: boolean;
  quick?: string;
  onApi: (a: GridApi<Row>) => void;
}) {
  const defs = columns(users);
  return (
    <div style={{ height: 400, width: 800 }}>
      <AgGridReact<Row>
        theme={gridThemeLight}
        rowData={ROWS}
        columnDefs={mapped ? displayColumns(defs) : defs}
        defaultColDef={{ filter: true, sortable: true }}
        getRowId={(p) => p.data.id}
        quickFilterText={quick}
        onGridReady={(e) => onApi(e.api)}
      />
    </div>
  );
}

async function renderGrid(
  props: { users?: Record<string, string>; mapped?: boolean; quick?: string } = {},
) {
  let api: GridApi<Row> | null = null;
  const element = (next: typeof props) => (
    <Grid
      users={next.users ?? USERS}
      mapped={next.mapped ?? true}
      quick={next.quick}
      onApi={(a) => (api = a)}
    />
  );
  const view = render(element(props));
  await waitFor(() => expect(api).not.toBeNull());
  const grid = api as unknown as GridApi<Row>;
  // Counted before filtering: a test may mount with the quick filter set.
  await waitFor(() => {
    let loaded = 0;
    grid.forEachNode(() => (loaded += 1));
    expect(loaded).toBe(3);
  });
  return { api: grid, rerender: (next: typeof props) => view.rerender(element(next)) };
}

function shown(api: GridApi<Row>): string[] {
  const out: string[] = [];
  api.forEachNodeAfterFilterAndSort((n) => {
    if (n.data) out.push(n.data.id);
  });
  return out;
}

async function filter(api: GridApi<Row>, model: Record<string, unknown> | null) {
  await act(async () => {
    api.setFilterModel(model);
  });
}

function sort(api: GridApi<Row>, colId: string, direction: "asc" | "desc") {
  act(() => {
    api.applyColumnState({ state: [{ colId, sort: direction }], defaultState: { sort: null } });
  });
}

const text = (type: string, value: string) => ({ filterType: "text", type, filter: value });

describe("displayColumns + AG Grid", () => {
  it("without the mapper a filter on the name shown finds nothing (the #1470 defect)", async () => {
    const { api } = await renderGrid({ mapped: false });
    await filter(api, { created_by: text("contains", "Jane") });
    await waitFor(() => expect(shown(api)).toEqual([]));
  });

  it("finds a row by the name its id-valued cell shows", async () => {
    const { api } = await renderGrid();
    await filter(api, { created_by: text("contains", "Jane") });
    await waitFor(() => expect(shown(api)).toEqual(["r1"]));
    await filter(api, { created_by: text("equals", "zoe adams") });
    await waitFor(() => expect(shown(api)).toEqual(["r2"]));
  });

  it("no longer matches the id the cell does not show", async () => {
    const { api } = await renderGrid();
    await filter(api, { created_by: text("contains", "u-9") });
    await waitFor(() => expect(shown(api)).toEqual([]));
  });

  it("treats an empty cell as blank", async () => {
    const { api } = await renderGrid();
    await filter(api, { created_by: { filterType: "text", type: "blank" } });
    await waitFor(() => expect(shown(api)).toEqual(["r3"]));
    await filter(api, { created_by: { filterType: "text", type: "notBlank" } });
    await waitFor(() => expect(shown(api)).toEqual(["r1", "r2"]));
  });

  it("filters a key column on its label and a list column on each label", async () => {
    const { api } = await renderGrid();
    await filter(api, { kind: text("equals", "Business Application") });
    await waitFor(() => expect(shown(api)).toEqual(["r1"]));
    await filter(api, { tags: text("contains", "Critical") });
    await waitFor(() => expect(shown(api)).toEqual(["r1"]));
    await filter(api, { tags: text("equals", "Critical, Internal") });
    await waitFor(() => expect(shown(api)).toEqual(["r1"]));
  });

  it("sorts by the label, in both directions, with empty cells first", async () => {
    const { api } = await renderGrid();
    sort(api, "created_by", "asc");
    expect(shown(api)).toEqual(["r3", "r1", "r2"]);
    sort(api, "created_by", "desc");
    expect(shown(api)).toEqual(["r2", "r1", "r3"]);
    sort(api, "kind", "asc");
    // Batch Job, Business Application, Service — the keys run a_svc, b_app, c_job.
    expect(shown(api)).toEqual(["r3", "r1", "r2"]);
  });

  it("leaves a number filter comparing numbers", async () => {
    const { api } = await renderGrid();
    await filter(api, { quality: { filterType: "number", type: "equals", filter: 85 } });
    await waitFor(() => expect(shown(api)).toEqual(["r1"]));
    await filter(api, { quality: { filterType: "number", type: "lessThan", filter: 21 } });
    await waitFor(() => expect(shown(api)).toEqual(["r2", "r3"]));
    sort(api, "quality", "asc");
    expect(shown(api)).toEqual(["r3", "r2"]);
  });

  it("leaves a date filter and a date sort on the dates", async () => {
    const { api } = await renderGrid();
    await filter(api, {
      seen: { filterType: "date", type: "greaterThan", dateFrom: "2026-02-01 00:00:00", dateTo: null },
    });
    await waitFor(() => expect(shown(api)).toEqual(["r1", "r3"]));
    await filter(api, null);
    sort(api, "seen", "asc");
    expect(shown(api)).toEqual(["r2", "r3", "r1"]);
  });

  it("lets the quick filter find a label and a formatted date", async () => {
    const { api, rerender } = await renderGrid({ quick: "business app" });
    await waitFor(() => expect(shown(api)).toEqual(["r1"]));
    rerender({ quick: "seen 15.01." });
    await waitFor(() => expect(shown(api)).toEqual(["r2"]));
    rerender({ quick: "2026-01-15" });
    await waitFor(() => expect(shown(api)).toEqual([]));
  });

  it("re-filters an active filter when the names arrive after the rows", async () => {
    const { api, rerender } = await renderGrid({ users: {} });
    await filter(api, { created_by: text("contains", "Jane") });
    await waitFor(() => expect(shown(api)).toEqual([]));
    rerender({ users: USERS });
    await waitFor(() => expect(shown(api)).toEqual(["r1"]));
  });
});
