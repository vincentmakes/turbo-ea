/**
 * The pools-and-lanes table: one row per container, its type, and the shared
 * Organizations cell writing through the host's handler on the row's key.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";

vi.mock("@/api/client", () => import("@/test/apiMock").then((m) => m.apiClientModule()));
vi.mock("@/hooks/useMetamodel", () => import("@/test/hooks").then((m) => m.useMetamodelModule()));

import PoolsAndLanesTable from "./PoolsAndLanesTable";
import type { EditingCell } from "./PoolsAndLanesTable";
import { mockApi } from "@/test/apiMock";
import { hookState, withMetamodel } from "@/test/hooks";
import { makeCardType } from "@/test/fixtures/metamodel";
import type { ProcessElement } from "@/types";

function lane(over: Partial<ProcessElement>): ProcessElement {
  return {
    id: "x",
    process_id: "p",
    bpmn_element_id: "x",
    element_type: "lane",
    is_automated: false,
    sequence_order: 0,
    organizations: [],
    ...over,
  };
}

const LANES = [
  lane({ id: "r-pool", bpmn_element_id: "Pool_1", element_type: "participant", name: "Acme" }),
  lane({
    id: "r-sales",
    bpmn_element_id: "Lane_Sales",
    name: "Sales",
    organizations: [{ id: "org-1", name: "Sales Dept" }],
  }),
  lane({ id: "r-anon", bpmn_element_id: "Lane_2", name: undefined }),
  lane({ id: "r-anon-pool", bpmn_element_id: "Pool_2", element_type: "participant" }),
];

function Host({
  idField,
  onUpdate,
  lanes = LANES,
}: {
  idField: "id" | "bpmn_element_id";
  onUpdate: (id: string, u: Record<string, unknown>) => void;
  lanes?: ProcessElement[];
}) {
  const [editingCell, setEditingCell] = useState<EditingCell | null>(null);
  return (
    <PoolsAndLanesTable
      lanes={lanes}
      idField={idField}
      onUpdate={onUpdate}
      editingCell={editingCell}
      setEditingCell={setEditingCell}
    />
  );
}

function rowOf(text: string) {
  return screen.getByText(text).closest("tr") as HTMLElement;
}

beforeEach(() => {
  mockApi.reset();
  hookState.reset();
  withMetamodel([makeCardType({ key: "Organization", label: "Organization" })]);
  mockApi.on("get", /^\/cards\?/, {
    items: [{ id: "org-9", name: "Finance Org", type: "Organization" }],
    total: 1,
  });
});

describe("PoolsAndLanesTable", () => {
  it("renders nothing when the diagram has no pools or lanes", () => {
    const { container } = render(<Host idField="id" onUpdate={vi.fn()} lanes={[]} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("lists every pool and lane with its translated type and organisations", () => {
    render(<Host idField="id" onUpdate={vi.fn()} />);
    expect(screen.getByText("Pools and lanes")).toBeInTheDocument();
    expect(
      screen.getAllByRole("columnheader").map((h) => h.textContent),
    ).toEqual(["Name", "Type", "Organization"]);
    expect(screen.getByRole("columnheader", { name: "Name" })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Type" })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Organization" })).toBeInTheDocument();
    expect(
      screen.getByText(/Every step inside inherits them on top of its own/),
    ).toBeInTheDocument();
    expect(within(rowOf("Acme")).getByText("Pool")).toBeInTheDocument();
    expect(within(rowOf("Sales")).getByText("Lane")).toBeInTheDocument();
    expect(within(rowOf("Sales")).getByText("Sales Dept")).toBeInTheDocument();
    // Never the raw element type.
    expect(screen.queryByText("participant")).toBeNull();
    expect(screen.queryByText("lane")).toBeNull();
  });

  it("gives an unnamed pool or lane a placeholder", () => {
    render(<Host idField="id" onUpdate={vi.fn()} />);
    expect(within(rowOf("Unnamed lane")).getByText("Lane")).toBeInTheDocument();
    expect(within(rowOf("Unnamed pool")).getByText("Pool")).toBeInTheDocument();
  });

  it("links an organisation through the handler, keyed by the row id (published)", async () => {
    const user = userEvent.setup();
    const onUpdate = vi.fn();
    render(<Host idField="id" onUpdate={onUpdate} />);
    await user.click(within(rowOf("Acme")).getByText("Link Organization"));
    await user.click(await screen.findByRole("option", { name: /Finance Org/ }));
    expect(onUpdate).toHaveBeenCalledWith("r-pool", { organization_ids: ["org-9"] });
  });

  it("unlinks through the handler, keyed by the BPMN id (draft)", async () => {
    const user = userEvent.setup();
    const onUpdate = vi.fn();
    render(<Host idField="bpmn_element_id" onUpdate={onUpdate} />);
    const chip = within(rowOf("Sales")).getByText("Sales Dept").closest(".MuiChip-root") as HTMLElement;
    await user.click(chip.querySelector(".MuiChip-deleteIcon")!);
    expect(onUpdate).toHaveBeenCalledWith("Lane_Sales", { organization_ids: [] });
  });

  it("opens one row's picker at a time", async () => {
    const user = userEvent.setup();
    render(<Host idField="id" onUpdate={vi.fn()} />);
    await user.click(within(rowOf("Acme")).getByText("Link Organization"));
    expect(screen.getAllByPlaceholderText("Search Organization...")).toHaveLength(1);
    expect(within(rowOf("Acme")).getByPlaceholderText("Search Organization...")).toBeInTheDocument();
  });

  it("closes the open picker when it loses focus", async () => {
    const user = userEvent.setup();
    render(
      <>
        <Host idField="id" onUpdate={vi.fn()} />
        <button>elsewhere</button>
      </>,
    );
    await user.click(within(rowOf("Acme")).getByText("Link Organization"));
    expect(screen.getByPlaceholderText("Search Organization...")).toBeInTheDocument();
    await user.click(screen.getByText("elsewhere"));
    await waitFor(() => expect(screen.queryByPlaceholderText("Search Organization...")).toBeNull());
  });
});
