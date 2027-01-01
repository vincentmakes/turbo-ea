/**
 * Branch coverage for AdrGrid against the shared AG Grid stub: the cell
 * renderers and formatters, the persisted layout / filter restore, the
 * toolbar actions (clear filters, export selection, group-by), row-click
 * navigation and the cell context menu's ADR actions.
 *
 * `AdrGrid.test.tsx` keeps its own prop-capturing mock for the column-def
 * contract; this file uses `@/test/agGridStub` because the stub hands the page
 * a working `ref.current.api`, which every handler here reads.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useState } from "react";
import type { ReactElement, ReactNode } from "react";

vi.mock("ag-grid-react", () => import("@/test/agGridStub").then((m) => m.agGridReactModule()));
vi.mock("@/hooks/useThemeMode", () => import("@/test/hooks").then((m) => m.useThemeModeModule()));
vi.mock("@/hooks/useDateFormat", () => import("@/test/hooks").then((m) => m.useDateFormatModule()));
vi.mock("@/hooks/useIsRtl", () => import("@/test/hooks").then((m) => m.useIsRtlModule()));

import i18n from "@/i18n";
import AdrGrid from "./AdrGrid";
import { ADR_GRID_LS_KEY, loadAdrGridPrefs, updateAdrGridPrefs } from "./adrGridPrefs";
import { gridStub } from "@/test/agGridStub";
import { expectDisplayTextContract } from "@/test/displayTextContract";
import { hookState } from "@/test/hooks";
import { renderWithProviders, wrapWithProviders } from "@/test/render";
import { gridThemeDark, gridThemeLight } from "@/lib/agGridSetup";
import { registerExtension, resetExtensionHost, UI_SDK_VERSION } from "@/lib/extensionHost";
import type { ArchitectureDecision, CardType } from "@/types";

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

function adr(overrides: Partial<ArchitectureDecision> = {}): ArchitectureDecision {
  return {
    id: "adr-1",
    reference_number: "ADR-001",
    title: "Adopt PostgreSQL",
    status: "draft",
    context: null,
    decision: "<p>Use <b>PostgreSQL</b></p>",
    consequences: null,
    alternatives_considered: null,
    related_decisions: [],
    attributes: {},
    created_by: null,
    creator_name: "Ada",
    signatories: [],
    signed_at: null,
    revision_number: 1,
    parent_id: null,
    linked_cards: [],
    created_at: "2026-01-15T10:00:00Z",
    updated_at: "2026-02-01T10:00:00Z",
    ...overrides,
  };
}

const DRAFT = adr();
const SIGNED = adr({
  id: "adr-2",
  reference_number: "ADR-002",
  title: "Retire the mainframe",
  status: "signed",
  signed_at: "2026-03-01T10:00:00Z",
  linked_cards: [
    { id: "c1", name: "SAP S/4HANA", type: "Application" },
    { id: "c2", name: "Mainframe", type: "ITComponent" },
    { id: "c3", name: "Billing", type: "Unknown" },
  ],
  signatories: [
    { user_id: "u1", display_name: "Alice", email: "a@x", status: "signed", signed_at: "2026-03-01" },
    { user_id: "u2", display_name: "Bob", email: "b@x", status: "signed", signed_at: "2026-03-01" },
    { user_id: "u3", display_name: "Carol", email: "c@x", status: "pending", signed_at: null },
  ],
});

const TYPES = [
  { key: "Application", color: "#0f7eb5" },
  { key: "ITComponent", color: "#d29270" },
] as unknown as CardType[];

interface Handlers {
  onEdit: ReturnType<typeof vi.fn>;
  onPreview: ReturnType<typeof vi.fn>;
  onDuplicate: ReturnType<typeof vi.fn>;
  onDelete: ReturnType<typeof vi.fn>;
  onExport: ReturnType<typeof vi.fn>;
  onFrozenColumnsChange: ReturnType<typeof vi.fn>;
}

function renderGrid(
  props: Partial<React.ComponentProps<typeof AdrGrid>> = {},
): Handlers & ReturnType<typeof renderWithProviders> & { renderAgain: () => void } {
  const handlers: Handlers = {
    onEdit: vi.fn(),
    onPreview: vi.fn(),
    onDuplicate: vi.fn(),
    onDelete: vi.fn(),
    onExport: vi.fn(),
    onFrozenColumnsChange: vi.fn(),
  };
  const ui = () => (
    <AdrGrid
      adrs={[DRAFT, SIGNED]}
      metamodelTypes={TYPES}
      loading={false}
      quickFilterText=""
      onQuickFilterChange={vi.fn()}
      hiddenColumns={new Set()}
      {...handlers}
      {...props}
    />
  );
  const providers = {
    route: "/grc",
    routes: [
      { path: "/grc" },
      { path: "/ea-delivery/adr/:id", element: <div data-testid="adr-page" /> },
    ],
  };
  const result = renderWithProviders(ui(), providers);
  const renderAgain = () => result.rerender(wrapWithProviders(ui(), providers));
  return { ...handlers, ...result, renderAgain };
}

/** Render whatever a column's `cellRenderer` returns for one row. */
function renderCell(colId: string, data: ArchitectureDecision | undefined) {
  const def = gridStub.colDef(colId);
  const out = def.cellRenderer({ data }) as ReactNode;
  if (out === null) return null;
  return render(out as ReactElement);
}

beforeEach(() => {
  gridStub.reset();
  hookState.reset();
  resetExtensionHost();
  localStorage.clear();
});

// ---------------------------------------------------------------------------
// Cell renderers + formatters
// ---------------------------------------------------------------------------

describe("AdrGrid cell renderers", () => {
  it("renders the reference with a status dot, and nothing for a group-less row", () => {
    renderGrid();
    expect(renderCell("reference", undefined)).toBeNull();
    const { container } = renderCell("reference", SIGNED)!;
    expect(container).toHaveTextContent("ADR-002");
    // The dot's tooltip names the translated status.
    expect(container.querySelector("[aria-label='Signed']")).not.toBeNull();
  });

  it("reads an unknown status as the vocabulary's draft", () => {
    renderGrid();
    const odd = adr({ status: "archived" as ArchitectureDecision["status"] });
    const { container } = renderCell("reference", odd)!;
    expect(container.querySelector("[aria-label='Draft']")).not.toBeNull();
    const statusGetter = gridStub.colDef("status").valueGetter;
    expect(statusGetter({ data: odd })).toBe("Draft");
    expect(statusGetter({ data: undefined })).toBe("");
    const { getByText } = renderCell("status", odd)!;
    expect(getByText("Draft")).toBeInTheDocument();
  });

  it("reads a recorded decision's status as Recorded", () => {
    renderGrid();
    const recorded = adr({ status: "signed", recorded_at: "2026-03-01T10:00:00Z" });
    expect(gridStub.colDef("status").valueGetter({ data: recorded })).toBe("Recorded");
    const { getByText } = renderCell("status", recorded)!;
    expect(getByText("Recorded")).toBeInTheDocument();
  });

  it("renders a translated status chip and nothing without data", () => {
    renderGrid();
    expect(renderCell("status", undefined)).toBeNull();
    const { getByText } = renderCell("status", SIGNED)!;
    expect(getByText("Signed")).toBeInTheDocument();
  });

  it("renders linked cards as chips coloured by card type", () => {
    renderGrid();
    expect(renderCell("linkedCards", DRAFT)).toBeNull();
    const { getByText } = renderCell("linkedCards", SIGNED)!;
    expect(getByText("SAP S/4HANA")).toBeInTheDocument();
    expect(getByText("Mainframe")).toBeInTheDocument();
    expect(getByText("Billing")).toBeInTheDocument();
    expect(gridStub.cellValue("linkedCards", SIGNED)).toBe("SAP S/4HANA, Mainframe, Billing");
    expect(gridStub.colDef("linkedCards").valueGetter({ data: undefined })).toBe("");
  });

  it("lists only the signatories who signed", () => {
    renderGrid();
    expect(renderCell("signedBy", DRAFT)).toBeNull();
    expect(renderCell("signedBy", undefined)).toBeNull();
    const { getByText, queryByText } = renderCell("signedBy", SIGNED)!;
    expect(getByText("Alice")).toBeInTheDocument();
    expect(getByText("Bob")).toBeInTheDocument();
    expect(queryByText("Carol")).toBeNull();
    expect(gridStub.cellValue("signedBy", SIGNED)).toBe("Alice, Bob");
    expect(gridStub.colDef("signedBy").valueGetter({ data: undefined })).toBe("");
  });

  it("formats the decision as plain text and the dates through the date format", () => {
    hookState.dateFormat = "DD/MM/YYYY";
    renderGrid();
    expect(gridStub.cellValue("decision", DRAFT, { formatted: true })).toBe("Use PostgreSQL");
    expect(gridStub.colDef("decision").valueFormatter({ value: null })).toBe("");
    expect(gridStub.colDef("decision").getQuickFilterText({ data: DRAFT })).toBe("Use PostgreSQL");
    expect(gridStub.cellValue("created", DRAFT, { formatted: true })).toBe("15/01/2026");
    expect(gridStub.cellValue("lastModified", DRAFT, { formatted: true })).toBe("01/02/2026");
    expect(gridStub.cellValue("signed", SIGNED, { formatted: true })).toBe("01/03/2026");
  });
});

describe("AdrGrid display-text contract", () => {
  it("sorts text in the UI language, re-collating when the language changes", async () => {
    renderGrid();
    // Danish sorts "Å" after "Z"; German files it with "A".
    try {
      await act(async () => {
        await i18n.changeLanguage("da");
      });
      expect(gridStub.colDef("decision").comparator("Åse", "Zed")).toBe(1);
      await act(async () => {
        await i18n.changeLanguage("de");
      });
      expect(gridStub.colDef("decision").comparator("Åse", "Zed")).toBe(-1);
    } finally {
      await act(async () => {
        await i18n.changeLanguage("en");
      });
    }
  });

  it("filters every text column on what its cell shows", () => {
    renderGrid();
    expectDisplayTextContract(gridStub.colDefs(), gridStub.rows(), {
      decorated: {
        // Left out of the filter text on purpose: a stored `equals "<name>"`
        // filter must keep matching the decisions that person wrote.
        createdBy: "the creator's name carries an origin chip (MCP, API, extension) beside it",
      },
      // Neither fixture decision carries a standing or an origin; these do.
      extraRows: [
        { ...SIGNED, standing: "in_force" },
        { ...DRAFT, created_via: "mcp" },
      ],
    });
  });

  it("sorts the decision on its plain text, not on its markup", () => {
    renderGrid();
    const compare = gridStub.colDef("decision").comparator;
    // By markup "<p>Beta" sorts before "<ul><li>Alpha"; by text Alpha comes first.
    const alpha = "<ul><li>Alpha</li></ul>";
    const beta = "<p>Beta</p>";
    expect(compare(alpha, beta, { data: adr({ decision: alpha }) }, { data: adr({ decision: beta }) })).toBeLessThan(0);
    expect(compare(beta, alpha, { data: adr({ decision: beta }) }, { data: adr({ decision: alpha }) })).toBeGreaterThan(0);
    // Its filter still reads the stripped text.
    expect(gridStub.colDef("decision").filterValueGetter({ data: adr({ decision: alpha }) })).toBe("Alpha");
  });
});

// ---------------------------------------------------------------------------
// Theme, RTL, autoHeight
// ---------------------------------------------------------------------------

describe("AdrGrid grid options", () => {
  it("uses the light theme and a fixed-height layout by default", () => {
    renderGrid();
    const props = gridStub.lastProps();
    expect(props.theme).toBe(gridThemeLight);
    expect(props.enableRtl).toBe(false);
    expect(props.domLayout).toBeUndefined();
  });

  it("switches to the dark theme, RTL and the auto-height layout", () => {
    hookState.themeMode = "dark";
    hookState.isRtl = true;
    renderGrid({ autoHeight: true, loading: true });
    const props = gridStub.lastProps();
    expect(props.theme).toBe(gridThemeDark);
    expect(props.enableRtl).toBe(true);
    expect(props.domLayout).toBe("autoHeight");
    expect(screen.getByTestId("ag-grid")).toHaveAttribute("data-loading", "true");
  });

  it("forwards quick-filter typing to the parent", async () => {
    const onQuickFilterChange = vi.fn();
    const { user } = renderGrid({ onQuickFilterChange });
    await user.type(screen.getByPlaceholderText("Search decisions..."), "p");
    expect(onQuickFilterChange).toHaveBeenCalledWith("p");
  });
});

// ---------------------------------------------------------------------------
// Persistence: layout, filters, sort, group-by
// ---------------------------------------------------------------------------

describe("AdrGrid persisted layout and filters", () => {
  // #1514: the snapshot owns sort only. Width and flex have their own pref
  // (`columnWidths`, through `useColumnWidths`); a width restored from here
  // lasted only until the first drag ended the restore window.
  it("restores only the saved sort — no hide, pinned, width or flex — and re-applies the filter model", () => {
    localStorage.setItem(
      ADR_GRID_LS_KEY,
      JSON.stringify({
        columnState: [
          { colId: "title", width: 300, flex: 2, hide: true, pinned: "left", sort: "asc", sortIndex: 0 },
        ],
        columnFilterModel: { title: { filterType: "text", type: "contains", filter: "post" } },
      }),
    );
    renderGrid();
    // A saved model shows the clear button before the grid is even ready.
    expect(screen.getByRole("button", { name: /clear column filters/i })).toBeInTheDocument();

    act(() => {
      gridStub.fire("gridReady");
    });
    const api = gridStub.api();
    expect(api.getColumnState()).toEqual([{ colId: "title", sort: "asc", sortIndex: 0 }]);
    expect(api.getFilterModel()).toEqual({
      title: { filterType: "text", type: "contains", filter: "post" },
    });
  });

  it("does nothing on grid-ready when no layout or filter was saved", () => {
    renderGrid();
    act(() => {
      gridStub.fire("gridReady");
    });
    expect(screen.queryByRole("button", { name: /clear column filters/i })).toBeNull();
    expect(gridStub.api().getFilterModel()).toEqual({});
  });

  it("persists a column filter, then clears it from the toolbar", async () => {
    const { user } = renderGrid();
    act(() => {
      gridStub.fire("gridReady");
    });
    act(() => {
      gridStub.api().setFilterModel({ status: { filter: "Draft" } });
      gridStub.fire("filterChanged");
    });
    expect(loadAdrGridPrefs()?.columnFilterModel).toEqual({ status: { filter: "Draft" } });

    await user.click(screen.getByRole("button", { name: /clear column filters/i }));
    expect(gridStub.api().getFilterModel()).toEqual({});
    act(() => {
      gridStub.fire("filterChanged");
    });
    expect(loadAdrGridPrefs()?.columnFilterModel).toEqual({});
    expect(screen.queryByRole("button", { name: /clear column filters/i })).toBeNull();
  });

  it("persists the column state on a drag and on a sort change", () => {
    renderGrid();
    act(() => {
      gridStub.fire("gridReady");
    });
    act(() => {
      gridStub.api().applyColumnState({ state: [{ colId: "title", width: 222 }] });
      gridStub.fire("dragStopped");
    });
    expect(loadAdrGridPrefs()?.columnState).toEqual([{ colId: "title", width: 222 }]);

    act(() => {
      gridStub.api().applyColumnState({ state: [{ colId: "title", sort: "desc" }] });
      gridStub.fire("sortChanged");
    });
    expect(loadAdrGridPrefs()?.columnState).toEqual([{ colId: "title", sort: "desc" }]);
  });

  it("stores a freeze made right to left like any other, on a drag and on a sort", () => {
    hookState.isRtl = true;
    renderGrid();
    act(() => {
      gridStub.fire("gridReady");
    });
    for (const event of ["dragStopped", "sortChanged"]) {
      updateAdrGridPrefs({ columnState: [] });
      act(() => {
        gridStub.api().applyColumnState({ state: [{ colId: "title", pinned: "right" }] });
        gridStub.fire(event);
      });
      expect(loadAdrGridPrefs()?.columnState).toEqual([{ colId: "title", pinned: "left" }]);
    }
  });

  it("does so too once the interface turns right to left with the grid open", () => {
    const { renderAgain } = renderGrid();
    act(() => {
      gridStub.fire("gridReady");
    });
    hookState.isRtl = true;
    renderAgain();
    expect(gridStub.lastProps().enableRtl).toBe(true);
    for (const event of ["dragStopped", "sortChanged"]) {
      updateAdrGridPrefs({ columnState: [] });
      act(() => {
        gridStub.api().applyColumnState({ state: [{ colId: "title", pinned: "right" }] });
        gridStub.fire(event);
      });
      expect(loadAdrGridPrefs()?.columnState).toEqual([{ colId: "title", pinned: "left" }]);
    }
  });

  it("picks a group-by axis, persists it, and groups the rows", async () => {
    const { user } = renderGrid();
    await user.click(screen.getByRole("button", { name: /group by/i }));
    await user.click(await screen.findByRole("menuitem", { name: "Status" }));
    expect(loadAdrGridPrefs()?.groupBy).toBe("status");
    // Group header rows join the data rows.
    expect(gridStub.rows().length).toBeGreaterThan(2);
    expect(screen.getByRole("button", { name: /group by: status/i })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /group by: status/i }));
    await user.click(await screen.findByRole("menuitem", { name: "No grouping" }));
    expect(loadAdrGridPrefs()?.groupBy).toBeNull();
    expect(gridStub.rows()).toHaveLength(2);
  });

  it("starts grouped when a group-by was saved", () => {
    localStorage.setItem(ADR_GRID_LS_KEY, JSON.stringify({ groupBy: "status" }));
    renderGrid();
    expect(screen.getByRole("button", { name: /group by: status/i })).toBeInTheDocument();
  });
});

// ---------------------------------------------------------------------------
// Column widths (#1514): a prop pair owned by the panel
// ---------------------------------------------------------------------------

/** A finished resize the grid reports, from `source`, of one column to `width`. */
function resize(colId: string, width: number, source = "uiColumnResized") {
  act(() => {
    gridStub.fire("columnResized", {
      source,
      finished: true,
      columns: [{ getColId: () => colId, getActualWidth: () => width }],
    });
  });
}

/** The panel's half: the widths held in state and written to the prefs, as DecisionsPanel does. */
function WidthsHost({
  initial = {},
  onChange,
}: {
  initial?: Record<string, number>;
  onChange?: (next: Record<string, number>) => void;
}) {
  const [widths, setWidths] = useState(initial);
  const [hidden, setHidden] = useState(new Set<string>());
  return (
    <>
      <button type="button" data-testid="hide-status" onClick={() => setHidden(new Set(["status"]))} />
      <button type="button" data-testid="drop-widths" onClick={() => setWidths({})} />
      <AdrGrid
        adrs={[DRAFT, SIGNED]}
        metamodelTypes={TYPES}
        loading={false}
        quickFilterText=""
        onQuickFilterChange={vi.fn()}
        hiddenColumns={hidden}
        onEdit={vi.fn()}
        onPreview={vi.fn()}
        onDuplicate={vi.fn()}
        onDelete={vi.fn()}
        onExport={vi.fn()}
        columnWidths={widths}
        onColumnWidthsChange={(next) => {
          onChange?.(next);
          setWidths(next);
        }}
      />
    </>
  );
}

function renderWidths(props: React.ComponentProps<typeof WidthsHost> = {}) {
  return renderWithProviders(<WidthsHost {...props} />, { route: "/grc" });
}

describe("AdrGrid column widths", () => {
  it("stamps a user resize onto the colDef and hands it to the owner", async () => {
    const onChange = vi.fn();
    renderWidths({ onChange });
    resize("createdBy", 210);
    await waitFor(() => expect(gridStub.colDef("createdBy").width).toBe(210));
    expect(gridStub.colDef("createdBy").flex).toBeNull();
    expect(onChange).toHaveBeenLastCalledWith({ createdBy: 210 });

    // A flex column stops flexing at the width the user gave it.
    resize("title", 380);
    await waitFor(() => expect(gridStub.colDef("title").width).toBe(380));
    expect(gridStub.colDef("title").flex).toBeNull();
    expect(onChange).toHaveBeenLastCalledWith({ createdBy: 210, title: 380 });
  });

  it.each(["flex", "api"])("records nothing for a %s resize", async (source) => {
    const onChange = vi.fn();
    renderWidths({ onChange });
    resize("title", 380, source);
    await act(async () => {});
    expect(onChange).not.toHaveBeenCalled();
    expect(gridStub.colDef("title").flex).toBe(1);
    expect(gridStub.colDef("title").width).toBeUndefined();
  });

  it("applies the widths it is given on mount, leaving every other column as declared", () => {
    renderWidths({ initial: { title: 333, created: 99 } });
    expect(gridStub.colDef("title").width).toBe(333);
    expect(gridStub.colDef("title").flex).toBeNull();
    expect(gridStub.colDef("created").width).toBe(99);
    expect(gridStub.colDef("decision").flex).toBe(1);
    expect(gridStub.colDef("decision").width).toBeUndefined();
    expect(gridStub.colDef("reference").width).toBe(160);
  });

  it("keeps a width through a column toggle (a colDefs rebuild)", async () => {
    const { user } = renderWidths();
    resize("title", 380);
    await waitFor(() => expect(gridStub.colDef("title").width).toBe(380));
    await user.click(screen.getByTestId("hide-status"));
    await waitFor(() => expect(gridStub.colDef("status").hide).toBe(true));
    expect(gridStub.colDef("title").width).toBe(380);
    expect(gridStub.colDef("title").flex).toBeNull();
  });

  it("puts a column back to its colDef once the owner drops its width", async () => {
    const { user } = renderWidths({ initial: { title: 333 } });
    expect(gridStub.colDef("title").width).toBe(333);
    await user.click(screen.getByTestId("drop-widths"));
    await waitFor(() => expect(gridStub.colDef("title").flex).toBe(1));
    expect(gridStub.colDef("title").width).toBeUndefined();
  });

  // The panel's Reset widths empties the map rather than calling the hook's
  // `resetWidths`: that is enough only because every column declares its own
  // `width` or `flex`, which AG Grid re-applies on the rebuild.
  it("declares a width or a flex on every column, an extension's included", () => {
    registerExtension("vs", {
      key: "vs",
      sdkVersion: UI_SDK_VERSION,
      adrGridColumns: [{ id: "plain", label: "Plain", value: () => "x" }],
    });
    renderGrid();
    expect(gridStub.colDef("ext-vs-plain").width).toBe(150);
    for (const def of gridStub.colDefs()) {
      expect(typeof def.width === "number" || typeof def.flex === "number").toBe(true);
    }
  });

  it("keeps the stored widths when it writes a sort, a drag snapshot or a filter", () => {
    localStorage.setItem(ADR_GRID_LS_KEY, JSON.stringify({ columnWidths: { title: 333 } }));
    renderGrid({ columnWidths: { title: 333 } });
    act(() => {
      gridStub.fire("gridReady");
    });
    act(() => {
      gridStub.api().applyColumnState({ state: [{ colId: "title", sort: "desc" }] });
      gridStub.fire("sortChanged");
    });
    act(() => {
      gridStub.fire("dragStopped");
    });
    act(() => {
      gridStub.api().setFilterModel({ status: { filter: "Draft" } });
      gridStub.fire("filterChanged");
    });
    expect(loadAdrGridPrefs()).toMatchObject({
      columnWidths: { title: 333 },
      columnState: [{ colId: "title", sort: "desc" }],
      columnFilterModel: { status: { filter: "Draft" } },
    });
  });

  it("does not let a width the snapshot still holds beat the width pref", () => {
    localStorage.setItem(
      ADR_GRID_LS_KEY,
      JSON.stringify({ columnState: [{ colId: "title", width: 500, sort: "desc" }] }),
    );
    renderWidths({ initial: { title: 333 } });
    act(() => {
      gridStub.fire("gridReady");
    });
    expect(gridStub.api().getColumnState()).toEqual([{ colId: "title", sort: "desc" }]);
    expect(gridStub.colDef("title").width).toBe(333);
  });
});

describe("AdrGrid cut-off author hover", () => {
  function measure(el: HTMLElement, scrollWidth: number, clientWidth: number) {
    Object.defineProperty(el, "scrollWidth", { configurable: true, value: scrollWidth });
    Object.defineProperty(el, "clientWidth", { configurable: true, value: clientWidth });
  }

  it("titles the author's name only while the column cuts it, and shows the same words", () => {
    renderGrid();
    renderCell("createdBy", DRAFT);
    const name = screen.getByText("Ada");
    expect(name).toHaveTextContent(/^Ada$/);
    expect(name).toHaveStyle({ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" });
    expect(name).not.toHaveAttribute("title");

    measure(name, 60, 60);
    fireEvent.mouseEnter(name);
    expect(name).not.toHaveAttribute("title");

    measure(name, 200, 60);
    fireEvent.mouseEnter(name);
    expect(name).toHaveAttribute("title", "Ada");
  });

  it("sets no title for a decision without an author", () => {
    renderGrid();
    const cell = renderCell("createdBy", adr({ creator_name: null }))!;
    const span = cell.container.querySelector<HTMLElement>("span")!;
    expect(span).toHaveTextContent(/^$/);
    expect(span).toHaveStyle({ textOverflow: "ellipsis" });
    measure(span, 200, 60);
    fireEvent.mouseEnter(span);
    expect(span).not.toHaveAttribute("title");
  });
});

// ---------------------------------------------------------------------------
// Row click, selection + export
// ---------------------------------------------------------------------------

describe("AdrGrid row actions", () => {
  it("opens the ADR on a row click", () => {
    renderGrid();
    act(() => {
      gridStub.fire("rowClicked", { data: SIGNED, event: { target: document.body } });
    });
    expect(screen.getByTestId("adr-page")).toBeInTheDocument();
  });

  it("ignores a click on the selection checkbox and a click without data", () => {
    renderGrid();
    const cell = document.createElement("div");
    cell.className = "ag-selection-checkbox";
    const inner = document.createElement("span");
    cell.appendChild(inner);
    act(() => {
      gridStub.fire("rowClicked", { data: SIGNED, event: { target: inner } });
      gridStub.fire("rowClicked", { data: undefined, event: null });
    });
    expect(screen.queryByTestId("adr-page")).toBeNull();
  });

  it("ignores a click on a group header row", () => {
    localStorage.setItem(ADR_GRID_LS_KEY, JSON.stringify({ groupBy: "status" }));
    renderGrid();
    const header = gridStub.rows().find((r: { __group?: unknown }) => r.__group);
    expect(header).toBeDefined();
    act(() => {
      gridStub.fire("rowClicked", { data: header, event: null });
    });
    expect(screen.queryByTestId("adr-page")).toBeNull();
  });

  it("exports the selected decisions", async () => {
    const { user, onExport } = renderGrid();
    expect(screen.queryByRole("button", { name: /export/i })).toBeNull();
    act(() => {
      gridStub.selectRows([SIGNED]);
    });
    await user.click(screen.getByRole("button", { name: /export 1 to word/i }));
    expect(onExport).toHaveBeenCalledWith([SIGNED]);
  });

  it("drops the export button again when the selection empties", () => {
    renderGrid();
    act(() => {
      gridStub.selectRows([DRAFT, SIGNED]);
    });
    expect(screen.getByRole("button", { name: /export 2 to word/i })).toBeInTheDocument();
    act(() => {
      gridStub.selectRows([]);
    });
    expect(screen.queryByRole("button", { name: /export/i })).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// Cell context menu
// ---------------------------------------------------------------------------

describe("AdrGrid cell context menu", () => {
  async function rightClick(colId: string, data: ArchitectureDecision) {
    const props = gridStub.lastProps();
    // The real grid merges defaultColDef into every column (that is where
    // `filter: true` comes from); the stub's columns do not, so merge here.
    const def = { ...props.defaultColDef, ...gridStub.colDef(colId) };
    const column = { getColId: () => colId, getColDef: () => def };
    await act(async () => {
      props.onCellContextMenu({ column, node: { data }, event: { clientX: 10, clientY: 10 } });
    });
    return within(await screen.findByRole("menu"));
  }

  it("offers Edit, Preview, Duplicate and Delete on a draft", async () => {
    const { user, onEdit, onPreview, onDuplicate, onDelete } = renderGrid();
    let menu = await rightClick("title", DRAFT);
    expect(menu.getByText("Delete")).toBeInTheDocument();
    await user.click(menu.getByText("Edit"));
    expect(onEdit).toHaveBeenCalledWith(DRAFT);

    menu = await rightClick("title", DRAFT);
    await user.click(menu.getByText("Preview"));
    expect(onPreview).toHaveBeenCalledWith(DRAFT);

    menu = await rightClick("title", DRAFT);
    await user.click(menu.getByText("Duplicate"));
    expect(onDuplicate).toHaveBeenCalledWith(DRAFT);

    menu = await rightClick("title", DRAFT);
    await user.click(menu.getByText("Delete"));
    expect(onDelete).toHaveBeenCalledWith(DRAFT);
  });

  it("offers no Delete on a signed decision and splits the linked-card chips", async () => {
    const { user } = renderGrid();
    const menu = await rightClick("linkedCards", SIGNED);
    expect(menu.queryByText("Delete")).toBeNull();
    // A multi-valued cell asks which value to match.
    await user.click(menu.getByText("Show matching"));
    const stage = within(await screen.findByRole("menu"));
    expect(stage.getByText("Mainframe")).toBeInTheDocument();
    expect(stage.getByText("Entire cell")).toBeInTheDocument();
  });

  const CLOSED: ArchitectureDecision = {
    ...DRAFT,
    id: "adr-closed",
    outcome: { kind: "rejected", at: "2026-11-27T10:00:00Z", by: null, note: null },
  };

  it("offers Reopen on a closed decision when the page passes onReopen", async () => {
    const onReopen = vi.fn();
    const { user } = renderGrid({ onReopen, adrs: [DRAFT, CLOSED] });
    let menu = await rightClick("title", CLOSED);
    await user.click(menu.getByText("Reopen"));
    expect(onReopen).toHaveBeenCalledWith(CLOSED);
    // Not on a draft that is not closed.
    menu = await rightClick("title", DRAFT);
    expect(menu.queryByText("Reopen")).toBeNull();
  });

  it("offers no Reopen without onReopen, and Delete on a closed row only with adr.delete", async () => {
    const { unmount } = renderGrid({ adrs: [CLOSED] });
    let menu = await rightClick("title", CLOSED);
    expect(menu.queryByText("Reopen")).toBeNull();
    expect(menu.queryByText("Delete")).toBeNull();
    unmount();

    const { user, onDelete } = renderGrid({ adrs: [CLOSED], canDeleteClosed: true });
    menu = await rightClick("title", CLOSED);
    await user.click(menu.getByText("Delete"));
    expect(onDelete).toHaveBeenCalledWith(CLOSED);
  });

  it("treats a single-valued cell as a direct filter", async () => {
    const { user } = renderGrid();
    const menu = await rightClick("title", SIGNED);
    await user.click(menu.getByText("Show matching"));
    expect(Object.keys(gridStub.api().getFilterModel())).toContain("title");
  });
});
