/**
 * ProcessFlowTab and BPMN pools / lanes: the rows arrive in the same payload
 * as the steps, but they are containers — they get their own Pools and lanes
 * table (Organizations only), never a row in the steps table, while the viewer
 * is still handed every row so it can draw their link dots. A step shows the
 * organisations it inherits from its lane, read-only.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";

const viewerElements = vi.fn();

vi.mock("@/api/client", () => import("@/test/apiMock").then((m) => m.apiClientModule()));
vi.mock("@/hooks/useMetamodel", () => import("@/test/hooks").then((m) => m.useMetamodelModule()));
vi.mock("@/hooks/useDateFormat", () => import("@/test/hooks").then((m) => m.useDateFormatModule()));
vi.mock("./BpmnViewer", () => ({
  default: ({ bpmnXml, elements }: { bpmnXml: string; elements?: unknown[] }) => {
    viewerElements(elements);
    return <div data-testid="bpmn-viewer">{bpmnXml ? `BPMN:${bpmnXml}` : ""}</div>;
  },
}));
vi.mock("./BpmnTemplateChooser", () => ({ default: () => null }));
vi.mock("./MessageFlowsTable", () => ({ default: () => null }));

import ProcessFlowTab from "./ProcessFlowTab";
import { mockApi } from "@/test/apiMock";
import { hookState, withMetamodel } from "@/test/hooks";
import { makeCardType } from "@/test/fixtures/metamodel";

const BASE = "/bpm/processes/proc-1";
const PERMS = { can_view_drafts: true, can_edit_draft: true, can_approve: true, can_withdraw: true };
const PUBLISHED = {
  id: "v1",
  revision: 3,
  status: "published",
  bpmn_xml: "<xml>bpmn</xml>",
  approved_by_name: "Admin User",
  approved_at: "2025-06-01T10:00:00Z",
};
const DRAFTS = [
  { id: "d1", revision: 4, status: "draft", bpmn_xml: "", svg_thumbnail: "", created_by_name: "Dev" },
];

function row(over: Record<string, unknown>) {
  return {
    process_id: "proc-1",
    is_automated: false,
    custom_fields: {},
    organizations: [],
    inherited_organizations: [],
    lane_element_id: null,
    ...over,
  };
}

const ROWS = [
  row({
    id: "el1",
    bpmn_element_id: "task_1",
    name: "Create Order",
    element_type: "userTask",
    lane_name: "Sales",
    lane_element_id: "lane_sales",
    sequence_order: 1,
    inherited_organizations: [
      {
        id: "org-sales",
        name: "Sales Dept",
        from_element_id: "lane_sales",
        from_type: "lane",
        from_name: "Sales",
      },
    ],
  }),
  row({
    id: "el2",
    bpmn_element_id: "task_2",
    name: "Ship Order",
    element_type: "task",
    lane_name: "Logistics",
    lane_element_id: "lane_log",
    sequence_order: 2,
    organizations: [{ id: "org-own", name: "Warehouse" }],
  }),
  row({
    id: "pool-row",
    bpmn_element_id: "pool_1",
    name: "Order Company",
    element_type: "participant",
    sequence_order: 3,
  }),
  row({
    id: "lane-row",
    bpmn_element_id: "lane_sales",
    name: "Sales",
    element_type: "lane",
    lane_element_id: "pool_1",
    sequence_order: 4,
    organizations: [{ id: "org-sales", name: "Sales Dept" }],
  }),
  row({
    id: "lane-row-2",
    bpmn_element_id: "lane_log",
    name: null,
    element_type: "lane",
    lane_element_id: "pool_1",
    sequence_order: 5,
  }),
];

function script(elements: unknown[] = ROWS) {
  mockApi.on("get", `${BASE}/flow/permissions`, PERMS);
  mockApi.on("get", `${BASE}/flow/published`, PUBLISHED);
  mockApi.on("get", `${BASE}/elements`, elements);
  mockApi.on("get", `${BASE}/flow/drafts`, DRAFTS);
  mockApi.on("get", `${BASE}/flow/archived`, []);
  mockApi.on("get", /^\/cards\?/, {
    items: [{ id: "org-9", name: "Finance Org", type: "Organization" }],
    total: 1,
  });
  mockApi.on("put", /\/elements\//, { status: "updated" });
  mockApi.on("put", /\/draft-elements\//, { status: "updated" });
  mockApi.on("post", /.*/, {});
  mockApi.on("delete", /.*/, {});
}

function renderTab(props: Record<string, unknown> = {}) {
  const user = userEvent.setup();
  render(
    <MemoryRouter>
      <ProcessFlowTab processId="proc-1" processName="Order Process" {...props} />
    </MemoryRouter>,
  );
  return user;
}

function lanesTable() {
  return within(screen.getByTestId("pools-and-lanes-table"));
}

function stepsTable(): HTMLElement {
  return screen.getByText("Process Steps & Elements").parentElement as HTMLElement;
}

beforeEach(() => {
  mockApi.reset();
  hookState.reset();
  viewerElements.mockReset();
  withMetamodel([makeCardType({ key: "Organization", label: "Organization" })]);
  script();
});

describe("ProcessFlowTab — pools and lanes (published)", () => {
  it("lists pools and lanes in their own table, never among the steps", async () => {
    renderTab();
    expect(await screen.findByText("Pools and lanes")).toBeInTheDocument();
    const lanes = lanesTable();
    expect(lanes.getByText("Order Company")).toBeInTheDocument();
    expect(lanes.getByText("Pool")).toBeInTheDocument();
    expect(lanes.getAllByText("Lane")).toHaveLength(2);
    // An unnamed lane gets a translated placeholder, not a blank cell.
    expect(lanes.getByText("Unnamed lane")).toBeInTheDocument();
    expect(lanes.getByText("Sales Dept")).toBeInTheDocument();

    const steps = within(stepsTable());
    expect(steps.getByText("Create Order")).toBeInTheDocument();
    expect(steps.getByText("Ship Order")).toBeInTheDocument();
    expect(steps.queryByText("Order Company")).toBeNull();
    // Numbered as steps only: the containers take no position.
    const numbers = Array.from(stepsTable().querySelectorAll("tbody tr")).map(
      (tr) => tr.querySelector("td")?.textContent,
    );
    expect(numbers).toEqual(["1", "2"]);
  });

  it("hands the viewer every row, pools and lanes included, for their dots", async () => {
    renderTab();
    await screen.findByText("Pools and lanes");
    const last = viewerElements.mock.calls.at(-1)?.[0] as { bpmn_element_id: string }[];
    expect(last.map((e) => e.bpmn_element_id)).toEqual([
      "task_1",
      "task_2",
      "pool_1",
      "lane_sales",
      "lane_log",
    ]);
  });

  it("shows a step's inherited organisation beside its own, with no delete", async () => {
    renderTab();
    await screen.findByText("Pools and lanes");
    const steps = within(stepsTable());
    const inherited = steps.getByTestId("inherited-org-chip");
    expect(inherited).toHaveTextContent("Sales Dept");
    expect(inherited.querySelector(".MuiChip-deleteIcon")).toBeNull();
    // The step's own organisation keeps its delete affordance.
    const own = steps.getByText("Warehouse").closest(".MuiChip-root") as HTMLElement;
    expect(own.querySelector(".MuiChip-deleteIcon")).not.toBeNull();
  });

  it("links an organisation to a pool through the published element PUT, and refreshes", async () => {
    const user = renderTab();
    await screen.findByText("Pools and lanes");
    const poolRow = lanesTable().getByText("Order Company").closest("tr") as HTMLElement;
    await user.click(within(poolRow).getByText("Link Organization"));
    await user.click(await screen.findByRole("option", { name: /Finance Org/ }));
    await waitFor(() =>
      expect(mockApi.callsOf("put", `${BASE}/elements/pool-row`)[0].body).toEqual({
        organization_ids: ["org-9"],
      }),
    );
    // The handler re-reads the rows, so the steps' inherited chips follow.
    await waitFor(() => expect(mockApi.callsOf("get", `${BASE}/elements`)).toHaveLength(2));
    expect(await screen.findByText("Element updated")).toBeInTheDocument();
  });

  it("unlinks a lane's organisation, keeping the rest", async () => {
    const user = renderTab();
    await screen.findByText("Pools and lanes");
    const chip = lanesTable().getByText("Sales Dept").closest(".MuiChip-root") as HTMLElement;
    await user.click(chip.querySelector(".MuiChip-deleteIcon")!);
    await waitFor(() =>
      expect(mockApi.callsOf("put", `${BASE}/elements/lane-row`)[0].body).toEqual({
        organization_ids: [],
      }),
    );
  });

  it("renders no pools-and-lanes table for a diagram without them", async () => {
    script(ROWS.slice(0, 2));
    renderTab();
    await screen.findByText("Create Order");
    expect(screen.queryByText("Pools and lanes")).toBeNull();
    expect(screen.queryByTestId("pools-and-lanes-table")).toBeNull();
  });

  it("shows the pools-and-lanes table even when no step is named", async () => {
    script(ROWS.slice(2));
    renderTab();
    expect(await screen.findByText("Pools and lanes")).toBeInTheDocument();
    expect(screen.queryByText("Process Steps & Elements")).toBeNull();
  });
});

describe("ProcessFlowTab — pools and lanes (draft pre-link)", () => {
  it("links and unlinks a lane through the draft element PUT, keyed by BPMN id", async () => {
    mockApi.on("get", `${BASE}/flow/versions/d1`, { ...DRAFTS[0], bpmn_xml: "" });
    mockApi.on("get", `${BASE}/flow/versions/d1/draft-elements`, ROWS.map((r) => ({ ...r, id: undefined })));
    const user = renderTab({ initialSubTab: 1 });
    await user.click(await screen.findByText("Revision 4"));
    expect(await screen.findByText("Pre-link Elements")).toBeInTheDocument();
    const lanes = lanesTable();
    expect(lanes.getByText("Order Company")).toBeInTheDocument();

    const poolRow = lanes.getByText("Order Company").closest("tr") as HTMLElement;
    await user.click(within(poolRow).getByText("Link Organization"));
    await user.click(await screen.findByRole("option", { name: /Finance Org/ }));
    await waitFor(() =>
      expect(
        mockApi.callsOf("put", `${BASE}/flow/versions/d1/draft-elements/pool_1`)[0].body,
      ).toEqual({ organization_ids: ["org-9"] }),
    );
    // Re-read so the steps' inherited chips follow the lane.
    await waitFor(() =>
      expect(mockApi.callsOf("get", `${BASE}/flow/versions/d1/draft-elements`)).toHaveLength(2),
    );

    const chip = lanesTable().getByText("Sales Dept").closest(".MuiChip-root") as HTMLElement;
    await user.click(chip.querySelector(".MuiChip-deleteIcon")!);
    await waitFor(() =>
      expect(
        mockApi.callsOf("put", `${BASE}/flow/versions/d1/draft-elements/lane_sales`)[0].body,
      ).toEqual({ organization_ids: [] }),
    );
    expect(await screen.findAllByText("Draft element link updated")).not.toHaveLength(0);
  });
});
