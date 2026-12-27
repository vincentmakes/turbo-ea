/**
 * PpmProjectDetail for a reader who may not see the initiative's costs: the
 * backend refuses the budget and cost lines, and the page shows the rest
 * without its Budget & Costs tab.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router";
import type { PpmBudgetLine, PpmCostLine } from "@/types";

vi.mock("@/api/client", () => import("@/test/apiMock").then((m) => m.apiClientModule()));

vi.mock("./PpmOverviewTab", () => ({
  default: (p: { costLines: PpmCostLine[] | null; budgetLines: PpmBudgetLine[] | null }) => (
    <div data-testid="overview-tab">
      {JSON.stringify([p.costLines, p.budgetLines])}
    </div>
  ),
}));
vi.mock("./PpmReportsTab", () => ({ default: () => <div data-testid="reports-tab" /> }));
vi.mock("./PpmCostTab", () => ({
  default: (p: { costLines: PpmCostLine[] }) => (
    <div data-testid="cost-tab">{p.costLines.length}</div>
  ),
}));
vi.mock("./PpmRiskTab", () => ({ default: () => <div data-testid="risk-tab" /> }));
vi.mock("./PpmTaskBoard", () => ({ default: () => <div data-testid="task-tab" /> }));
vi.mock("./PpmGanttTab", () => ({
  default: (p: { card?: { id: string } }) => <div data-testid="gantt-tab">{p.card?.id}</div>,
}));
vi.mock("@/features/cards/CardDetailContent", () => ({
  default: (p: { autoFieldKeys: string[] }) => (
    <div data-testid="details-tab">{p.autoFieldKeys.join(",")}</div>
  ),
}));
vi.mock("@/hooks/useCardSubtypeLabel", () => ({
  useCardSubtypeLabel: () => (_type: string, subtype: string) => subtype,
}));

import { mockApi } from "@/test/apiMock";
import { resetPageTitle, usePageTitleSlots } from "@/hooks/usePageTitle";
import PpmProjectDetail from "./PpmProjectDetail";

const BASE = "/ppm/initiatives/i1";
const ALL_TABS = [
  "Overview",
  "Status Reports",
  "Budget & Costs",
  "Risk Management",
  "Tasks",
  "Gantt",
  "Card Details",
];

function TitleProbe() {
  return <div data-testid="section">{usePageTitleSlots().section?.text}</div>;
}

async function open(search = "") {
  render(
    <MemoryRouter initialEntries={[`/ppm/i1${search}`]}>
      <TitleProbe />
      <Routes>
        <Route path="/ppm/:id" element={<PpmProjectDetail />} />
      </Routes>
    </MemoryRouter>,
  );
  await screen.findByText("ERP Migration");
}

const tabNames = () => screen.getAllByRole("tab").map((tab) => tab.textContent);
/** The tab contents on screen, by their stub's test id. */
const contents = () => screen.getAllByTestId(/-tab$/).map((el) => el.dataset.testid);
const selected = () => screen.getByRole("tab", { selected: true }).textContent;

beforeEach(() => {
  mockApi.reset();
  resetPageTitle();
  mockApi.on("get", "/cards/i1", { id: "i1", type: "Initiative", name: "ERP Migration" });
  mockApi.on("get", "/cards/i1/my-permissions", { effective: { can_view: true } });
  mockApi.on("get", `${BASE}/reports`, []);
  mockApi.on("get", `${BASE}/risks`, []);
  mockApi.on("get", `${BASE}/rollup`, null);
  mockApi.on("get", `${BASE}/costs`, [{ id: "c1" }]);
  mockApi.on("get", `${BASE}/budgets`, [{ id: "b1" }]);
});

describe("PpmProjectDetail — costs the reader may not see", () => {
  it("has every tab, the costs included, for a reader who may", async () => {
    await open("?tab=cost");
    expect(tabNames()).toEqual(ALL_TABS);
    expect(selected()).toBe("Budget & Costs");
    expect(screen.getByTestId("cost-tab")).toHaveTextContent("1");
    expect(screen.getByTestId("section")).toHaveTextContent("Budget & Costs");
  });

  it("keeps the tab for an initiative without lines", async () => {
    mockApi.on("get", `${BASE}/costs`, []);
    mockApi.on("get", `${BASE}/budgets`, []);
    await open();
    expect(tabNames()).toEqual(ALL_TABS);
  });

  it.each([["costs"], ["budgets"]])("leaves the tab out when the %s are refused", async (kind) => {
    mockApi.fail("get", `${BASE}/${kind}`, 403);
    await open();
    expect(tabNames()).toEqual(ALL_TABS.filter((name) => name !== "Budget & Costs"));
    expect(screen.getByTestId("overview-tab")).toHaveTextContent(
      kind === "costs" ? '[null,[{"id":"b1"}]]' : '[[{"id":"c1"}],null]',
    );
  });

  it("opens the overview from a link to the tab that is not there", async () => {
    mockApi.fail("get", `${BASE}/costs`, 403);
    mockApi.fail("get", `${BASE}/budgets`, 403);
    await open("?tab=cost");
    expect(selected()).toBe("Overview");
    expect(screen.getByTestId("overview-tab")).toHaveTextContent("[null,null]");
    expect(screen.queryByTestId("cost-tab")).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId("section")).toHaveTextContent("Overview"));
  });

  it("opens the tab clicked, with the costs gone from the row", async () => {
    mockApi.fail("get", `${BASE}/costs`, 403);
    mockApi.fail("get", `${BASE}/budgets`, 403);
    const user = userEvent.setup();
    await open();
    for (const [name, testId] of [
      ["Risk Management", "risk-tab"],
      ["Tasks", "task-tab"],
      ["Gantt", "gantt-tab"],
      ["Card Details", "details-tab"],
      ["Status Reports", "reports-tab"],
    ]) {
      await user.click(screen.getByRole("tab", { name }));
      expect(await screen.findByTestId(testId)).toBeInTheDocument();
      expect(contents()).toEqual([testId]);
      expect(selected()).toBe(name);
    }
  });

  it("shows only the overview, or only the costs, when that is the tab open", async () => {
    const user = userEvent.setup();
    await open();
    expect(contents()).toEqual(["overview-tab"]);
    await user.click(screen.getByRole("tab", { name: "Budget & Costs" }));
    expect(await screen.findByTestId("cost-tab")).toBeInTheDocument();
    expect(contents()).toEqual(["cost-tab"]);
  });

  it("hands the initiative to the Gantt, whose range follows its dates", async () => {
    await open("?tab=gantt");
    expect(screen.getByTestId("gantt-tab")).toHaveTextContent(/^i1$/);
  });

  it.each([
    ["both cost fields", [{ id: "b1" }], [{ id: "c1" }], "costBudget,costActual"],
    ["only the budget", [{ id: "b1" }], [], "costBudget"],
    ["only the actual cost", [], [{ id: "c1" }], "costActual"],
    ["neither cost field", [], [], ""],
  ])("marks %s of the card as fed by the lines there are", async (_what, budgets, costs, keys) => {
    mockApi.on("get", `${BASE}/budgets`, budgets);
    mockApi.on("get", `${BASE}/costs`, costs);
    await open("?tab=details");
    expect(screen.getByTestId("details-tab").textContent).toBe(keys);
  });

  it("marks no cost field of the card as fed by lines nobody showed", async () => {
    mockApi.fail("get", `${BASE}/costs`, 403);
    mockApi.fail("get", `${BASE}/budgets`, 403);
    await open("?tab=details");
    expect(screen.getByTestId("details-tab")).toHaveTextContent(/^$/);
  });

  it("still fails as a whole on any other error of those reads", async () => {
    mockApi.fail("get", `${BASE}/costs`, 500, "boom");
    render(
      <MemoryRouter initialEntries={["/ppm/i1"]}>
        <Routes>
          <Route path="/ppm/:id" element={<PpmProjectDetail />} />
        </Routes>
      </MemoryRouter>,
    );
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(screen.queryByRole("tab")).not.toBeInTheDocument();
  });
});
