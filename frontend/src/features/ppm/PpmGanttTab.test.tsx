/**
 * PpmGanttTab: the initiative's Gantt. The chart library is replaced by a
 * fake that records the props it is given, so these tests check what the tab
 * hands the chart (rows, scale, column width) and what each of the chart's
 * callbacks does — the dates a drag writes, the progress a drag sets, the
 * dependency a handle-to-handle drag creates and the "Align start" that
 * follows it, the move a row dropped in the task list saves — and what a
 * click on a column header does to the rows' order.
 * Bar geometry and arrows need a real layout and are covered by the browser
 * suite.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { Column, ColumnProps, Task, TaskOrEmpty } from "@wamra/gantt-task-react";

vi.mock("@/api/client", () => import("@/test/apiMock").then((m) => m.apiClientModule()));

interface GanttProps {
  tasks: TaskOrEmpty[];
  columns: Column[];
  viewMode: string;
  distances: { columnWidth: number };
  onDateChange: (task: TaskOrEmpty) => Promise<void>;
  onProgressChange: (task: Task) => Promise<void>;
  onRelationChange: (
    from: [Task, string, boolean],
    to: [Task, string, boolean],
    isOneDescendant: boolean,
  ) => Promise<void>;
  onChangeExpandState: (task: Task) => void;
  onDoubleClick: (task: Task) => void;
  onMoveTaskBefore: (target: TaskOrEmpty, moved: TaskOrEmpty) => Promise<void>;
  onMoveTaskAfter: (target: TaskOrEmpty, moved: TaskOrEmpty) => Promise<void>;
  onMoveTaskInside: (parent: Task, childs: readonly TaskOrEmpty[]) => void;
}
const gantt: { props: GanttProps | null } = { props: null };

vi.mock("@wamra/gantt-task-react", async (importOriginal) => {
  // The package resolves to its UMD build here, so its named exports sit on
  // the CommonJS default rather than on the namespace itself.
  const actual = await importOriginal<Record<string, unknown>>();
  return {
    ...(actual.default as Record<string, unknown>),
    ...actual,
    Gantt: (props: GanttProps) => {
      gantt.props = props;
      return (
        <>
          <div role="row">
            {props.columns.map((c) => (
              <div key={c.id} role="columnheader">
                {c.title}
              </div>
            ))}
          </div>
          <div data-testid="gantt">{props.tasks.map((t) => t.name).join("|")}</div>
        </>
      );
    },
  };
});
vi.mock("./PpmWbsDialog", () => ({ default: () => <div data-testid="wbs-dialog" /> }));
vi.mock("./PpmTaskDialog", () => ({ default: () => <div data-testid="task-dialog" /> }));
vi.mock("./GanttAddItemMenu", () => ({ default: () => null }));

import { mockApi } from "@/test/apiMock";
import { installResizeObserver } from "@/test/dom";
import { setViewportWidth } from "@/test/matchMedia";
import type { PpmDependency, PpmTask, PpmWbs } from "@/types";
import PpmGanttTab from "./PpmGanttTab";
import { ThemeProvider, alpha, createTheme } from "@mui/material/styles";

const INIT = "init-1";
const base = `/ppm/initiatives/${INIT}`;

function wbs(id: string, over: Partial<PpmWbs> = {}): PpmWbs {
  return {
    id,
    initiative_id: INIT,
    parent_id: null,
    title: `WBS ${id}`,
    description: null,
    start_date: "2026-03-01",
    end_date: "2026-03-31",
    sort_order: 0,
    is_milestone: false,
    completion: 0,
    assignee_id: null,
    assignee_name: null,
    progress: 0,
    task_count: 0,
    created_at: "2026-01-01",
    updated_at: "2026-01-01",
    ...over,
  };
}

function task(id: string, over: Partial<PpmTask> = {}): PpmTask {
  return {
    id,
    initiative_id: INIT,
    title: `Task ${id}`,
    description: null,
    status: "todo",
    priority: "medium",
    assignee_id: null,
    assignee_name: null,
    start_date: "2026-03-02",
    due_date: "2026-03-06",
    sort_order: 0,
    tags: [],
    wbs_id: null,
    comment_count: 0,
    created_at: "2026-01-01",
    updated_at: "2026-01-01",
    ...over,
  };
}

const DEPS: PpmDependency[] = [
  {
    id: "d1",
    initiative_id: INIT,
    pred_kind: "task",
    pred_id: "t1",
    succ_kind: "wbs",
    succ_id: "w2",
    kind: "FS",
    created_at: "2026-01-01",
  },
];

function serve(wbsList: PpmWbs[], tasks: PpmTask[], deps: PpmDependency[] = []) {
  mockApi.on("get", `${base}/wbs`, wbsList);
  mockApi.on("get", `${base}/tasks`, tasks);
  mockApi.on("get", `${base}/dependencies`, deps);
}

async function renderTab() {
  const user = userEvent.setup();
  render(<PpmGanttTab initiativeId={INIT} />);
  await screen.findByTestId("gantt");
  return user;
}

/** The zoom buttons' label sits on the Tooltip's span, not on the button inside it. */
const zoom = (label: "Zoom in" | "Zoom out") =>
  within(screen.getByLabelText(label)).getByRole("button");
const row = (id: string) => gantt.props!.tasks.find((t) => t.id === id) as Task;
const reloads = () => mockApi.callsOf("get", `${base}/wbs`).length;

let restoreResize: () => void;

beforeEach(() => {
  mockApi.reset();
  gantt.props = null;
  localStorage.clear();
  restoreResize = installResizeObserver();
});

afterEach(() => {
  restoreResize();
  localStorage.clear();
});

describe("PpmGanttTab", () => {
  it("hands the chart the initiative's WBS items and tasks, then an empty row", async () => {
    serve(
      [wbs("w1"), wbs("w2", { parent_id: "w1" })],
      [task("t1", { wbs_id: "w2", status: "done" })],
      DEPS,
    );
    await renderTab();
    expect(gantt.props!.tasks.map((t) => t.id)).toEqual([
      "wbs-w1",
      "wbs-w2",
      "task-t1",
      "__empty__",
    ]);
    expect(row("wbs-w2")).toMatchObject({ type: "project", parent: "wbs-w1" });
    expect(row("wbs-w2").dependencies).toEqual([
      { sourceId: "task-t1", sourceTarget: "endOfTask", ownTarget: "startOfTask" },
    ]);
    expect(row("task-t1")).toMatchObject({ type: "task", parent: "wbs-w2", progress: 100 });
  });

  it("opens on Week with Week's column width, and zooms along the scale", async () => {
    serve([], []);
    const user = await renderTab();
    expect(gantt.props!.viewMode).toBe("Week");
    expect(gantt.props!.distances.columnWidth).toBe(200);
    await user.click(zoom("Zoom out"));
    expect(gantt.props!.viewMode).toBe("Month");
    expect(gantt.props!.distances.columnWidth).toBe(300);
    expect(localStorage.getItem("ppm.gantt.viewMode")).toBe("Month");
    await user.click(zoom("Zoom in"));
    await user.click(zoom("Zoom in"));
    expect(gantt.props!.viewMode).toBe("Day");
    expect(zoom("Zoom in")).toBeDisabled();
  });

  it("opens on the scale the user last chose", async () => {
    localStorage.setItem("ppm.gantt.viewMode", "Year");
    serve([], []);
    await renderTab();
    expect(gantt.props!.viewMode).toBe("Year");
    expect(zoom("Zoom out")).toBeDisabled();
  });

  it("writes a dragged task's or WBS item's new dates", async () => {
    serve([wbs("w1")], [task("t1")]);
    mockApi.on("patch", "/ppm/tasks/t1", {});
    mockApi.on("patch", "/ppm/wbs/w1", {});
    await renderTab();
    await act(() =>
      gantt.props!.onDateChange({
        ...row("task-t1"),
        start: new Date(2026, 3, 1),
        end: new Date(2026, 3, 4, 23, 59),
      }),
    );
    expect(mockApi.callsOf("patch", "/ppm/tasks/t1")[0].body).toEqual({
      start_date: "2026-04-01",
      due_date: "2026-04-04",
    });
    await act(() =>
      gantt.props!.onDateChange({
        ...row("wbs-w1"),
        start: new Date(2026, 4, 1),
        end: new Date(2026, 4, 9),
      }),
    );
    expect(mockApi.callsOf("patch", "/ppm/wbs/w1")[0].body).toEqual({
      start_date: "2026-05-01",
      end_date: "2026-05-09",
    });
    await waitFor(() => expect(reloads()).toBe(3));
  });

  it("ignores a date change on the empty row", async () => {
    serve([], []);
    await renderTab();
    await act(() => gantt.props!.onDateChange({ id: "__empty__", type: "empty", name: "" }));
    expect(mockApi.callsOf("patch")).toEqual([]);
  });

  it("sets a leaf WBS item's completion, and leaves a rolled-up one alone", async () => {
    serve([wbs("w1"), wbs("w2", { parent_id: "w1" })], []);
    mockApi.on("patch", "/ppm/wbs/w2", {});
    await renderTab();
    await act(() => gantt.props!.onProgressChange({ ...row("wbs-w1"), progress: 40 }));
    expect(mockApi.callsOf("patch")).toEqual([]);
    await act(() => gantt.props!.onProgressChange({ ...row("wbs-w2"), progress: 42.6 }));
    expect(mockApi.callsOf("patch", "/ppm/wbs/w2")[0].body).toEqual({ completion: 43 });
  });

  it("moves a task to the status a dragged fill means, and reloads either way", async () => {
    serve([], [task("t1"), task("t2", { status: "done" })]);
    mockApi.on("patch", "/ppm/tasks/t1", {});
    await renderTab();
    await act(() => gantt.props!.onProgressChange({ ...row("task-t1"), progress: 100 }));
    expect(mockApi.callsOf("patch", "/ppm/tasks/t1")[0].body).toEqual({ status: "done" });
    const before = reloads();
    await act(() => gantt.props!.onProgressChange({ ...row("task-t2"), progress: 100 }));
    expect(mockApi.callsOf("patch", "/ppm/tasks/t2")).toEqual([]);
    expect(reloads()).toBe(before + 1);
  });

  it("creates a finish-to-start dependency and offers to align the successor", async () => {
    serve(
      [wbs("w1", { start_date: "2026-03-01", end_date: "2026-03-31" })],
      [task("t1", { start_date: "2026-03-02", due_date: "2026-03-06" })],
    );
    mockApi.on("post", `${base}/dependencies`, {});
    mockApi.on("patch", "/ppm/wbs/w1", {});
    const user = await renderTab();
    await act(() =>
      gantt.props!.onRelationChange(
        [row("task-t1"), "endOfTask", false],
        [row("wbs-w1"), "startOfTask", false],
        false,
      ),
    );
    expect(mockApi.callsOf("post", `${base}/dependencies`)[0].body).toEqual({
      pred_kind: "task",
      pred_id: "t1",
      succ_kind: "wbs",
      succ_id: "w1",
    });
    expect(await screen.findByText("Dependency created")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Align start" }));
    // The day after the task ends, the work package's month kept whole.
    await waitFor(() =>
      expect(mockApi.callsOf("patch", "/ppm/wbs/w1")[0]?.body).toEqual({
        start_date: "2026-03-07",
        end_date: "2026-04-06",
      }),
    );
  });

  it("reads a drag that starts on a start handle the other way round", async () => {
    serve([], [task("t1"), task("t2", { due_date: null })]);
    mockApi.on("post", `${base}/dependencies`, {});
    await renderTab();
    await act(() =>
      gantt.props!.onRelationChange(
        [row("task-t1"), "startOfTask", false],
        [row("task-t2"), "endOfTask", false],
        false,
      ),
    );
    expect(mockApi.callsOf("post", `${base}/dependencies`)[0].body).toMatchObject({
      pred_id: "t2",
      succ_id: "t1",
    });
    // The predecessor has no end date, so there is nothing to align to.
    expect(await screen.findByText("Dependency created")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Align start" })).not.toBeInTheDocument();
  });

  it("refuses a dependency between an item and its own descendant", async () => {
    serve([wbs("w1"), wbs("w2", { parent_id: "w1" })], []);
    await renderTab();
    await act(() =>
      gantt.props!.onRelationChange(
        [row("wbs-w1"), "endOfTask", false],
        [row("wbs-w2"), "startOfTask", false],
        true,
      ),
    );
    expect(mockApi.callsOf("post")).toEqual([]);
    expect(await screen.findByText("This dependency would create a cycle")).toBeInTheDocument();
  });

  it.each([
    [409, "This dependency already exists"],
    [422, "This dependency would create a cycle"],
  ])("says why the server refused a dependency (%i)", async (status, message) => {
    serve([], [task("t1"), task("t2")]);
    mockApi.fail("post", `${base}/dependencies`, status);
    await renderTab();
    await act(() =>
      gantt.props!.onRelationChange(
        [row("task-t1"), "endOfTask", false],
        [row("task-t2"), "startOfTask", false],
        false,
      ),
    );
    expect(await screen.findByText(message)).toBeInTheDocument();
  });

  it("folds a work package's children away and back", async () => {
    serve([wbs("w1"), wbs("w2", { parent_id: "w1" })], []);
    await renderTab();
    expect(row("wbs-w1")).toMatchObject({ hideChildren: false });
    act(() => gantt.props!.onChangeExpandState(row("wbs-w1")));
    expect(row("wbs-w1")).toMatchObject({ hideChildren: true });
    act(() => gantt.props!.onChangeExpandState(row("wbs-w1")));
    expect(row("wbs-w1")).toMatchObject({ hideChildren: false });
  });
});

describe("PpmGanttTab — sorting the task list", () => {
  /** Two work packages and a task under the first, each starting on its own day. */
  const plan = () =>
    serve(
      [
        wbs("w1", { title: "Design", start_date: "2026-03-10", assignee_name: "Zoe" }),
        wbs("w2", { title: "Build", start_date: "2026-03-01", assignee_name: "Al" }),
      ],
      [task("t1", { wbs_id: "w1", title: "Sketch", start_date: "2026-03-20" })],
    );
  const ids = () => gantt.props!.tasks.map((t) => t.id);
  const header = (name: string) => screen.getByRole("button", { name });
  const columnTitles = () => screen.getAllByRole("columnheader").map((h) => h.textContent);

  it("sorts by a header ascending, then descending, then back to the planned order", async () => {
    plan();
    const user = await renderTab();
    expect(columnTitles()).toEqual([
      "Title",
      "%",
      "Responsible",
      "Start Date",
      "End Date",
      "Reference",
    ]);
    expect(ids()).toEqual(["wbs-w1", "wbs-w2", "task-t1", "__empty__"]);
    expect(localStorage.getItem("ppm.gantt.sort")).toBeNull();
    const columns = gantt.props!.columns;

    await user.click(header("Start Date"));
    expect(ids()).toEqual(["wbs-w2", "wbs-w1", "task-t1", "__empty__"]);
    expect(header("Start Date")).toHaveClass("Mui-active", "MuiTableSortLabel-directionAsc");
    expect(header("Title")).not.toHaveClass("Mui-active");
    expect(localStorage.getItem("ppm.gantt.sort")).toBe("start:asc");
    // A sort click must not hand the chart new columns: it would reset their widths.
    expect(gantt.props!.columns).toBe(columns);

    await user.click(header("Start Date"));
    expect(ids()).toEqual(["task-t1", "wbs-w1", "wbs-w2", "__empty__"]);
    expect(header("Start Date")).toHaveClass("Mui-active", "MuiTableSortLabel-directionDesc");
    expect(header("Title")).toHaveClass("MuiTableSortLabel-directionAsc");
    expect(localStorage.getItem("ppm.gantt.sort")).toBe("start:desc");

    await user.click(header("Start Date"));
    expect(ids()).toEqual(["wbs-w1", "wbs-w2", "task-t1", "__empty__"]);
    expect(header("Start Date")).not.toHaveClass("Mui-active");
    expect(localStorage.getItem("ppm.gantt.sort")).toBeNull();
  });

  it("sorts by another column from ascending", async () => {
    plan();
    const user = await renderTab();
    await user.click(header("Start Date"));
    await user.click(header("Responsible"));
    expect(ids()).toEqual(["wbs-w2", "wbs-w1", "task-t1", "__empty__"]);
    expect(header("Responsible")).toHaveClass("Mui-active", "MuiTableSortLabel-directionAsc");
    expect(header("Start Date")).not.toHaveClass("Mui-active");
    await user.click(header("Title"));
    expect(ids()).toEqual(["wbs-w2", "wbs-w1", "task-t1", "__empty__"]);
    await user.click(header("Title"));
    expect(ids()).toEqual(["task-t1", "wbs-w1", "wbs-w2", "__empty__"]);
  });

  it("hands the chart its columns, the resizable ones marked, fewer on a phone", async () => {
    plan();
    const layout = () => gantt.props!.columns.map(({ id, width, canResize }) => [id, width, canResize]);
    await renderTab();
    expect(layout()).toEqual([
      ["title", 200, true],
      ["completion", 64, false],
      ["assignee", 110, true],
      ["start", 100, true],
      ["end", 100, true],
      ["reference", 100, true],
    ]);
    act(() => setViewportWidth(600));
    await waitFor(() =>
      expect(layout()).toEqual([
        ["title", 150, true],
        ["completion", 56, false],
      ]),
    );
  });

  it("opens on the sort the user last chose", async () => {
    localStorage.setItem("ppm.gantt.sort", "title:asc");
    plan();
    await renderTab();
    expect(ids()).toEqual(["wbs-w2", "wbs-w1", "task-t1", "__empty__"]);
    expect(header("Title")).toHaveClass("Mui-active", "MuiTableSortLabel-directionAsc");
  });

  it("ignores a remembered sort on a column a phone does not show", async () => {
    setViewportWidth(600);
    localStorage.setItem("ppm.gantt.sort", "start:asc");
    plan();
    const user = await renderTab();
    expect(columnTitles()).toEqual(["Title", "%"]);
    expect(ids()).toEqual(["wbs-w1", "wbs-w2", "task-t1", "__empty__"]);
    await user.click(header("Title"));
    expect(ids()).toEqual(["wbs-w2", "wbs-w1", "task-t1", "__empty__"]);
    expect(localStorage.getItem("ppm.gantt.sort")).toBe("title:asc");
  });
});

describe("PpmGanttTab — the Reference column", () => {
  const JIRA = "https://jira.example.com/browse/ERP-142";
  const plan = () =>
    serve(
      [
        wbs("w1", { title: "Design", external_url: JIRA, external_ref: "ERP-142" }),
        wbs("w2", { title: "Build" }),
      ],
      [
        task("t1", { wbs_id: "w1", title: "Sketch", external_url: "https://planner.example.com/t1" }),
        task("t2", { title: "Unsafe", external_url: "javascript:alert(1)", external_ref: "X" }),
      ],
    );
  const ids = () => gantt.props!.tasks.map((t) => t.id);
  const referenceCell = () => gantt.props!.columns.find((c) => c.id === "reference")!.Cell;
  const cellData = (id: string) => ({ task: row(id) }) as unknown as ColumnProps["data"];

  it("shows a work package's display name and a task's link icon, as new-tab links", async () => {
    plan();
    await renderTab();
    const Cell = referenceCell();
    const named = render(<Cell data={cellData("wbs-w1")} />);
    const link = within(named.container).getByRole("link", { name: "ERP-142" });
    expect(link).toHaveAttribute("href", JIRA);
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
    named.unmount();

    const icon = render(<Cell data={cellData("task-t1")} />);
    expect(
      within(icon.container).getByRole("link", {
        name: "Open external link https://planner.example.com/t1",
      }),
    ).toHaveAttribute("href", "https://planner.example.com/t1");
    icon.unmount();

    for (const id of ["wbs-w2", "task-t2", "__empty__"]) {
      const empty = render(<Cell data={cellData(id)} />);
      expect(empty.container).toBeEmptyDOMElement();
      empty.unmount();
    }
  });

  it("centres the link in the row's full height and cuts what overflows the column", async () => {
    plan();
    await renderTab();
    const Cell = referenceCell();
    const { container } = render(<Cell data={cellData("wbs-w1")} />);
    const cell = container.firstElementChild as HTMLElement;
    expect(cell).toContainElement(within(cell).getByRole("link", { name: "ERP-142" }));
    expect(cell).toHaveStyle({
      display: "flex",
      alignItems: "center",
      height: "100%",
      overflow: "hidden",
    });
  });

  it("opens no dialog when the link is clicked, while the title still does", async () => {
    plan();
    const user = await renderTab();
    const Cell = referenceCell();
    const cell = render(<Cell data={cellData("wbs-w1")} />);
    const link = within(cell.container).getByRole("link", { name: "ERP-142" });
    link.addEventListener("click", (e) => e.preventDefault());
    await user.click(link);
    expect(screen.queryByTestId("wbs-dialog")).not.toBeInTheDocument();
    cell.unmount();

    const Title = gantt.props!.columns[0].Cell;
    const title = render(
      <Title
        data={
          {
            task: row("wbs-w1"),
            depth: 0,
            hasChildren: false,
            isClosed: false,
            onExpanderClick: vi.fn(),
            distances: { expandIconWidth: 20, nestedTaskNameOffset: 20 },
          } as unknown as ColumnProps["data"]
        }
      />,
    );
    await user.click(within(title.container).getByText("Design"));
    expect(await screen.findByTestId("wbs-dialog")).toBeInTheDocument();
  });

  it("sorts by the reference, rows without one last, and keeps the columns", async () => {
    plan();
    const user = await renderTab();
    const columns = gantt.props!.columns;
    await user.click(screen.getByRole("button", { name: "Reference" }));
    expect(ids()).toEqual(["wbs-w1", "task-t1", "wbs-w2", "task-t2", "__empty__"]);
    expect(localStorage.getItem("ppm.gantt.sort")).toBe("reference:asc");
    expect(gantt.props!.columns).toBe(columns);
    await user.click(screen.getByRole("button", { name: "Reference" }));
    expect(ids()).toEqual(["task-t1", "wbs-w1", "wbs-w2", "task-t2", "__empty__"]);
    expect(gantt.props!.columns).toBe(columns);
  });

  it("has no Reference column on a phone, and ignores a remembered sort on it", async () => {
    setViewportWidth(600);
    localStorage.setItem("ppm.gantt.sort", "reference:desc");
    plan();
    await renderTab();
    expect(gantt.props!.columns.map((c) => c.id)).toEqual(["title", "completion"]);
    expect(ids()).toEqual(["wbs-w1", "wbs-w2", "task-t1", "task-t2", "__empty__"]);
  });
});

describe("PpmGanttTab — the title cell's expander", () => {
  /** The library hands each cell far more than the title cell reads; only its inputs are real. */
  const cellData = (over: Partial<ColumnProps["data"]>): ColumnProps["data"] =>
    ({
      depth: 0,
      hasChildren: false,
      isClosed: false,
      onExpanderClick: vi.fn(),
      distances: { expandIconWidth: 20, nestedTaskNameOffset: 20 },
      ...over,
    }) as unknown as ColumnProps["data"];

  it("draws a Material symbol, never the text triangle iOS shows as an emoji", async () => {
    serve([wbs("w1"), wbs("w2", { parent_id: "w1" })], []);
    const user = await renderTab();
    const Cell = gantt.props!.columns[0].Cell;
    const task = row("wbs-w1");
    const onExpanderClick = vi.fn();

    const view = render(
      <Cell data={cellData({ task, hasChildren: true, isClosed: true, onExpanderClick })} />,
    );
    expect(view.container).toHaveTextContent("arrow_right");
    expect(view.container.querySelector(".material-symbols-outlined")).not.toBeNull();
    expect(document.body.textContent).not.toMatch(/[▶▼]/);
    await user.click(view.container.querySelector(".material-symbols-outlined")!);
    expect(onExpanderClick).toHaveBeenCalledWith(task);

    view.rerender(<Cell data={cellData({ task, hasChildren: true, isClosed: false })} />);
    expect(view.container).toHaveTextContent("arrow_drop_down");
    expect(view.container).not.toHaveTextContent("arrow_right");

    view.rerender(<Cell data={cellData({ task, hasChildren: false, isClosed: true })} />);
    expect(view.container.querySelector(".material-symbols-outlined")).toBeNull();
    expect(view.container).toHaveTextContent("WBS w1");
  });
});

describe("PpmGanttTab — chart colours", () => {
  // The chart is a third-party SVG styled through class-name selectors, so
  // the rules themselves are what the theme decides: read the emotion rules
  // scoped to the chart box's own class.
  const rulesOf = (el: HTMLElement) => {
    const cls = Array.from(el.classList).find((c) => c.startsWith("css-"));
    return Array.from(document.querySelectorAll("style"))
      .map((s) => s.textContent ?? "")
      .join("")
      .split("}")
      .filter((r) => r.startsWith(`.${cls} `))
      .join("}\n");
  };

  it.each(["light", "dark"] as const)("paints the %s theme's bands and labels", async (mode) => {
    const theme = createTheme({ palette: { mode } });
    const { palette } = theme;
    serve([], []);
    render(
      <ThemeProvider theme={theme}>
        <PpmGanttTab initiativeId={INIT} />
      </ThemeProvider>,
    );
    const rules = rulesOf((await screen.findByTestId("gantt")).parentElement!);
    expect(rules).toContain(`[class*='barLabel_']{fill:${palette.common.white}!important;`);
    const band = mode === "dark" ? palette.background.paper : palette.grey[100];
    expect(rules).toContain(`transparent 40px, ${band} 40px)`);
    const thumb = `::-webkit-scrollbar-thumb{background:${alpha(palette.common.white, 0.2)}!important;`;
    if (mode === "dark") expect(rules).toContain(thumb);
    else expect(rules).not.toContain("scrollbar-thumb");
  });
});

describe("PpmGanttTab — dragging a row in the task list", () => {
  const plan = () =>
    serve(
      [wbs("w1"), wbs("w2")],
      [task("t1", { wbs_id: "w1" }), task("t2", { wbs_id: "w1" }), task("t3")],
    );
  const moves = () => mockApi.callsOf("post", `${base}/gantt/move`);

  it("saves a row dropped after a sibling and reloads the rows", async () => {
    plan();
    mockApi.on("post", `${base}/gantt/move`, null);
    await renderTab();
    const before = reloads();
    await act(() => gantt.props!.onMoveTaskAfter(row("task-t2"), row("task-t1")));
    expect(moves().map((c) => c.body)).toEqual([
      { kind: "task", id: "t1", parent_wbs_id: "w1", position: 1 },
    ]);
    expect(reloads()).toBe(before + 1);
  });

  it("saves a row dropped before a row under another parent", async () => {
    plan();
    mockApi.on("post", `${base}/gantt/move`, null);
    await renderTab();
    await act(() => gantt.props!.onMoveTaskBefore(row("task-t1"), row("task-t3")));
    expect(moves()[0].body).toEqual({
      kind: "task",
      id: "t3",
      parent_wbs_id: "w1",
      position: 0,
    });
  });

  it("saves a row dropped inside a work package", async () => {
    plan();
    mockApi.on("post", `${base}/gantt/move`, null);
    await renderTab();
    await act(async () => gantt.props!.onMoveTaskInside(row("wbs-w1"), [row("wbs-w2")]));
    await waitFor(() =>
      expect(moves().map((c) => c.body)).toEqual([
        { kind: "wbs", id: "w2", parent_wbs_id: "w1", position: 0 },
      ]),
    );
  });

  it("places a row dropped onto a task after that task", async () => {
    plan();
    mockApi.on("post", `${base}/gantt/move`, null);
    await renderTab();
    await act(async () => gantt.props!.onMoveTaskInside(row("task-t1"), [row("task-t3")]));
    await waitFor(() =>
      expect(moves().map((c) => c.body)).toEqual([
        { kind: "task", id: "t3", parent_wbs_id: "w1", position: 1 },
      ]),
    );
  });

  it("places a row dropped below an open work package first inside it, beside it once folded", async () => {
    plan();
    mockApi.on("post", `${base}/gantt/move`, null);
    await renderTab();
    await act(() => gantt.props!.onMoveTaskAfter(row("wbs-w1"), row("task-t3")));
    expect(moves()[0].body).toEqual({ kind: "task", id: "t3", parent_wbs_id: "w1", position: 0 });
    act(() => gantt.props!.onChangeExpandState(row("wbs-w1")));
    await act(() => gantt.props!.onMoveTaskAfter(row("wbs-w1"), row("wbs-w2")));
    expect(moves()).toHaveLength(1);
  });

  it("saves nothing for a drop that leaves the row in place", async () => {
    plan();
    await renderTab();
    const before = reloads();
    await act(() => gantt.props!.onMoveTaskBefore(row("task-t2"), row("task-t1")));
    expect(moves()).toEqual([]);
    expect(reloads()).toBe(before);
  });

  it("saves nothing while a column sort is on, and says why", async () => {
    localStorage.setItem("ppm.gantt.sort", "title:asc");
    plan();
    await renderTab();
    await act(() => gantt.props!.onMoveTaskAfter(row("task-t2"), row("task-t1")));
    expect(await screen.findByText("Clear the column sort to reorder items.")).toBeInTheDocument();
    expect(moves()).toEqual([]);
  });

  it("says when the move failed and reloads the stored order", async () => {
    plan();
    mockApi.fail("post", `${base}/gantt/move`, 400);
    await renderTab();
    const before = reloads();
    await act(() => gantt.props!.onMoveTaskAfter(row("task-t2"), row("task-t1")));
    expect(await screen.findByText("The item could not be moved")).toBeInTheDocument();
    expect(reloads()).toBe(before + 1);
  });
});
