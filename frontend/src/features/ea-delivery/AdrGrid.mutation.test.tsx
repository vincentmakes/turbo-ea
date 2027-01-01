/**
 * Mutation-hardening tests for AdrGrid: every column's header, field and flags,
 * the cell renderers' tooltips and colours, the extension-column helpers, the
 * group-by axis, the controlled freeze/order wiring, and the persisted
 * layout/filter restore — including the guards that stop a restore's own grid
 * events from overwriting what was saved.
 *
 * The grid is the shared `@/test/agGridStub`, wrapped so a test can (a) record
 * every `applyColumnState` call, (b) make the api fire its grid events
 * synchronously and drop filters for absent columns, as AG Grid does
 * (`harness.realistic`), and (c) render before the grid has an api
 * (`harness.noApi`).
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactElement, ReactNode } from "react";

const harness = vi.hoisted(() => ({
  realistic: false,
  noApi: false,
  applied: [] as Array<Record<string, unknown>>,
}));

vi.mock("ag-grid-react", () =>
  import("@/test/agGridStub").then((m) => ({
    AgGridReact: vi.fn((props: any) => {
      const out = m.AgGridReactStub(props);
      const ref = props.ref as { current: { api?: any } | null } | undefined;
      const api = ref?.current?.api;
      if (api) {
        const apply = api.applyColumnState;
        api.applyColumnState = (params: any) => {
          harness.applied.push(params);
          const result = apply(params);
          if (harness.realistic && (params?.state ?? []).some((s: any) => s.sort !== undefined)) {
            props.onSortChanged?.({ api });
          }
          return result;
        };
        const setModel = api.setFilterModel;
        api.setFilterModel = (model: Record<string, unknown> | null) => {
          if (!harness.realistic) return setModel(model);
          // AG Grid silently drops filters for columns it does not have.
          const ids = new Set((props.columnDefs ?? []).map((c: any) => c.colId ?? c.field));
          const kept = model
            ? Object.fromEntries(Object.entries(model).filter(([k]) => ids.has(k)))
            : null;
          setModel(kept);
          props.onFilterChanged?.({ api });
        };
      }
      if (harness.noApi && ref) ref.current = { api: undefined };
      return out;
    }),
  })),
);
vi.mock("@/hooks/useThemeMode", () => import("@/test/hooks").then((m) => m.useThemeModeModule()));
vi.mock("@/hooks/useDateFormat", () => import("@/test/hooks").then((m) => m.useDateFormatModule()));
vi.mock("@/hooks/useIsRtl", () => import("@/test/hooks").then((m) => m.useIsRtlModule()));

import { createTheme } from "@mui/material/styles";
import AdrGrid from "./AdrGrid";
import { ADR_GRID_LS_KEY, loadAdrGridPrefs } from "./adrGridPrefs";
import { gridStub } from "@/test/agGridStub";
import { hookState } from "@/test/hooks";
import { renderWithProviders, wrapWithProviders } from "@/test/render";
import { registerExtension, resetExtensionHost, UI_SDK_VERSION } from "@/lib/extensionHost";
import i18n from "@/i18n";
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
const TWO_EACH = adr({
  id: "adr-3",
  linked_cards: [
    { id: "c1", name: "SAP S/4HANA", type: "Application" },
    { id: "c2", name: "Mainframe", type: "ITComponent" },
  ],
  signatories: [
    { user_id: "u1", display_name: "Alice", email: "a@x", status: "signed", signed_at: "2026-03-01" },
    { user_id: "u2", display_name: "Bob", email: "b@x", status: "signed", signed_at: "2026-03-01" },
  ],
});
const THREE_SIGNED = adr({
  id: "adr-4",
  status: "signed",
  signatories: [
    { user_id: "u1", display_name: "Alice", email: "a@x", status: "signed", signed_at: "2026-03-01" },
    { user_id: "u2", display_name: "Bob", email: "b@x", status: "signed", signed_at: "2026-03-01" },
    { user_id: "u3", display_name: "Carol", email: "c@x", status: "signed", signed_at: "2026-03-01" },
  ],
});

const TYPES = [
  { key: "Application", color: "#0f7eb5" },
  { key: "ITComponent", color: "#d29270" },
] as unknown as CardType[];

/** The fifteen built-in columns, in their natural order. */
const NATURAL = [
  "reference",
  "status",
  "standing",
  "title",
  "decision",
  "linkedCards",
  "createdBy",
  "created",
  "lastModified",
  "signed",
  "signedBy",
  "decidedOn",
  "effectiveFrom",
  "validUntil",
  "decisionMakers",
];

type GridProps = React.ComponentProps<typeof AdrGrid>;

function renderGrid(props: Partial<GridProps> = {}) {
  const handlers = {
    onEdit: vi.fn(),
    onPreview: vi.fn(),
    onDuplicate: vi.fn(),
    onDelete: vi.fn(),
    onExport: vi.fn(),
  };
  const make = (extra: Partial<GridProps> = {}) => (
    <AdrGrid
      adrs={[DRAFT, SIGNED]}
      metamodelTypes={TYPES}
      loading={false}
      quickFilterText=""
      onQuickFilterChange={vi.fn()}
      hiddenColumns={new Set()}
      {...handlers}
      {...props}
      {...extra}
    />
  );
  const opts = {
    route: "/grc",
    routes: [
      { path: "/grc" },
      { path: "/ea-delivery/adr/:id", element: <div data-testid="adr-page" /> },
    ],
  };
  const result = renderWithProviders(make(), opts);
  const rerenderWith = (extra: Partial<GridProps>) => result.rerender(wrapWithProviders(make(extra), opts));
  return { ...handlers, ...result, rerenderWith };
}

/** Render whatever a column's `cellRenderer` returns for one row. */
function renderCell(colId: string, data: ArchitectureDecision | undefined) {
  const out = gridStub.colDef(colId).cellRenderer({ data }) as ReactNode;
  if (out === null) return null;
  return render(out as ReactElement);
}

const ids = () => gridStub.colDefs().map((c: any) => c.colId ?? c.field);

/** Collect errors thrown inside event handlers and effects. */
function collectErrors() {
  const errors: unknown[] = [];
  const onError = (e: ErrorEvent) => {
    errors.push(e.error);
    e.preventDefault();
  };
  window.addEventListener("error", onError);
  return { errors, stop: () => window.removeEventListener("error", onError) };
}

beforeEach(() => {
  gridStub.reset();
  hookState.reset();
  resetExtensionHost();
  localStorage.clear();
  harness.realistic = false;
  harness.noApi = false;
  harness.applied = [];
});

// ---------------------------------------------------------------------------
// Column definitions
// ---------------------------------------------------------------------------

describe("AdrGrid columns", () => {
  it("names every column with its translated header", () => {
    renderGrid();
    const headers = Object.fromEntries(
      gridStub.colDefs().map((c: any) => [c.colId, c.headerName]),
    );
    expect(headers).toEqual({
      reference: "Reference",
      status: "Status",
      title: "Title",
      decision: "Decision",
      linkedCards: "Linked Cards",
      createdBy: "Created By",
      created: "Created",
      lastModified: "Last Modified",
      signed: "Signed",
      signedBy: "Signed By",
      standing: "Standing",
      decidedOn: "Decided on",
      effectiveFrom: "Effective from",
      validUntil: "Valid until",
      decisionMakers: "Decision makers",
    });
  });

  it("reads the reference, title and creator straight off the decision", () => {
    renderGrid();
    expect(gridStub.cellValue("reference", SIGNED)).toBe("ADR-002");
    expect(gridStub.cellValue("title", SIGNED)).toBe("Retire the mainframe");
    expect(gridStub.cellValue("createdBy", DRAFT)).toBe("Ada");
  });

  it("marks a decision an AI agent created beside its author, and a web one not at all", () => {
    renderGrid();
    const agent = renderCell("createdBy", { ...DRAFT, created_via: "mcp" })!;
    expect(agent.getByText("Ada")).toBeInTheDocument();
    expect(agent.getByText("MCP").closest("[data-origin]")).toHaveAttribute("data-origin", "mcp");
    agent.unmount();

    const web = renderCell("createdBy", { ...DRAFT, created_via: "web" })!;
    expect(web.getByText("Ada")).toBeInTheDocument();
    expect(web.container.querySelector("[data-origin]")).toBeNull();
    web.unmount();

    expect(gridStub.colDef("createdBy").cellRenderer({ data: undefined })).toBeNull();
  });

  it("shows only the channel when the author is unknown", () => {
    renderGrid();
    const orphan = renderCell("createdBy", { ...DRAFT, creator_name: null, created_via: "mcp" })!;
    expect(orphan.container.textContent).toBe("smart_toyMCP");
  });

  it("hides every hideable column the chooser lists", () => {
    const hideable = NATURAL.filter((id) => id !== "reference" && id !== "title");
    renderGrid({ hiddenColumns: new Set(hideable) });
    for (const id of hideable) expect(gridStub.colDef(id).hide).toBe(true);
  });

  it("re-hides columns when the chooser changes", () => {
    const { rerenderWith } = renderGrid();
    expect(gridStub.colDef("status").hide).toBe(false);
    rerenderWith({ hiddenColumns: new Set(["status", "signedBy"]) });
    expect(gridStub.colDef("status").hide).toBe(true);
    expect(gridStub.colDef("signedBy").hide).toBe(true);
    expect(gridStub.colDef("decision").hide).toBe(false);
  });

  it("makes every column sortable and resizable except the chip lists", () => {
    renderGrid();
    const props = gridStub.lastProps();
    expect(props.defaultColDef).toMatchObject({ sortable: true, resizable: true, filter: true });
    expect(gridStub.colDef("linkedCards").sortable).toBe(false);
    expect(gridStub.colDef("linkedCards").autoHeight).toBe(true);
    expect(gridStub.colDef("signedBy").sortable).toBe(false);
    expect(props.animateRows).toBe(false);
  });

  it("truncates the decision text with an ellipsis", () => {
    renderGrid();
    expect(gridStub.colDef("decision").cellStyle).toEqual({
      overflow: "hidden",
      textOverflow: "ellipsis",
      whiteSpace: "nowrap",
    });
  });

  it("strips surrounding whitespace from the decision text and tolerates a row without data", () => {
    renderGrid();
    const def = gridStub.colDef("decision");
    expect(def.valueFormatter({ value: "\n  <p>  Use <b>Kafka</b>  </p>\n" })).toBe("Use Kafka");
    expect(def.filterValueGetter({ data: undefined })).toBe("");
    expect(def.getQuickFilterText({ data: undefined })).toBe("");
  });

  it("identifies data rows by the decision id", () => {
    renderGrid();
    expect(gridStub.lastProps().getRowId({ data: SIGNED })).toBe("adr-2");
  });

  it("shows a search icon in the quick-filter box", () => {
    renderGrid();
    const root = screen.getByPlaceholderText("Search decisions...").closest(".MuiInputBase-root");
    expect(root).toHaveTextContent("search");
  });
});

// ---------------------------------------------------------------------------
// Cell renderers
// ---------------------------------------------------------------------------

describe("AdrGrid cell renderers", () => {
  it("colours the reference's status dot by status, grey for an unknown one", () => {
    renderGrid();
    const signed = renderCell("reference", SIGNED)!;
    expect(signed.container.querySelector("[aria-label='Signed']")).toHaveStyle({
      backgroundColor: "#4caf50",
    });
    signed.unmount();
    const review = renderCell("reference", adr({ status: "in_review" }))!;
    expect(review.container.querySelector("[aria-label='In Review']")).toHaveStyle({
      backgroundColor: "#ff9800",
    });
    review.unmount();
    // A recorded decision reads "Recorded", in the signed hue.
    const recorded = renderCell(
      "reference",
      adr({ status: "signed", recorded_at: "2026-03-01T10:00:00Z" }),
    )!;
    expect(recorded.container.querySelector("[aria-label='Recorded']")).toHaveStyle({
      backgroundColor: "#4caf50",
    });
    recorded.unmount();
    // An unknown status falls back to the vocabulary's draft style.
    const odd = renderCell("reference", adr({ status: "archived" as ArchitectureDecision["status"] }))!;
    expect(odd.container.querySelector("[aria-label='Draft']")).toHaveStyle({
      backgroundColor: "#9e9e9e",
    });
  });

  it("renders nothing for a linked-cards cell without data", () => {
    renderGrid();
    expect(renderCell("linkedCards", undefined)).toBeNull();
  });

  it("names every linked card in the chip list's tooltip", () => {
    renderGrid();
    const { container } = renderCell("linkedCards", SIGNED)!;
    expect(
      container.querySelector("[aria-label='SAP S/4HANA, Mainframe, Billing']"),
    ).not.toBeNull();
  });

  it("names every signer in the signed-by tooltip", () => {
    renderGrid();
    const { container } = renderCell("signedBy", THREE_SIGNED)!;
    expect(container.querySelector("[aria-label='Alice, Bob, Carol']")).not.toBeNull();
  });

  it("colours linked-card chips by the card type, following metamodel updates", () => {
    const { rerenderWith } = renderGrid({ metamodelTypes: [] });
    rerenderWith({ metamodelTypes: TYPES });
    renderCell("linkedCards", SIGNED);
    expect(screen.getByText("SAP S/4HANA").closest(".MuiChip-root")).toHaveStyle({
      backgroundColor: "#0f7eb5",
    });
    expect(screen.getByText("Billing").closest(".MuiChip-root")).toHaveStyle({
      backgroundColor: "#9e9e9e",
    });
  });

  it("writes linked-card chip labels in white", () => {
    renderGrid({ metamodelTypes: TYPES });
    renderCell("linkedCards", SIGNED);
    expect(screen.getByText("SAP S/4HANA").closest(".MuiChip-root")).toHaveStyle({
      color: createTheme().palette.common.white,
    });
  });
});

describe("AdrGrid chip-list tooltips", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  function hoverAndWait(el: Element) {
    fireEvent.mouseOver(el);
    act(() => {
      vi.advanceTimersByTime(1000);
    });
  }

  it("lists all linked cards on hover once there are more than two", () => {
    renderGrid();
    const { container } = renderCell("linkedCards", SIGNED)!;
    hoverAndWait(container.querySelector("[aria-label='SAP S/4HANA, Mainframe, Billing']")!);
    expect(screen.getByRole("tooltip")).toHaveTextContent("SAP S/4HANA, Mainframe, Billing");
  });

  it("shows no tooltip for two linked cards, which fit in the cell", () => {
    renderGrid();
    const { container } = renderCell("linkedCards", TWO_EACH)!;
    hoverAndWait(container.querySelector("[aria-label='SAP S/4HANA, Mainframe']")!);
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
  });

  it("lists all signers on hover once there are more than two", () => {
    renderGrid();
    const { container } = renderCell("signedBy", THREE_SIGNED)!;
    hoverAndWait(container.querySelector("[aria-label='Alice, Bob, Carol']")!);
    expect(screen.getByRole("tooltip")).toHaveTextContent("Alice, Bob, Carol");
  });

  it("shows no tooltip for two signers", () => {
    renderGrid();
    const { container } = renderCell("signedBy", TWO_EACH)!;
    hoverAndWait(container.querySelector("[aria-label='Alice, Bob']")!);
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
  });
});

// ---------------------------------------------------------------------------
// Extension columns
// ---------------------------------------------------------------------------

describe("AdrGrid extension column helpers", () => {
  beforeEach(() => {
    registerExtension("vs", {
      key: "vs",
      sdkVersion: UI_SDK_VERSION,
      adrGridColumns: [
        { id: "always", label: "Always", value: () => "x" },
        { id: "empty", label: "Empty", value: () => null },
      ],
    });
  });

  it("sorts on the display text when no sort value is given", () => {
    renderGrid();
    const def = gridStub.colDef("ext-vs-always");
    expect(def.valueGetter({ data: DRAFT })).toBe("x");
    expect(def.valueFormatter({ data: DRAFT })).toBe("x");
    expect(def.getQuickFilterText({ data: DRAFT })).toBe("x");
    expect(def.type).toBeUndefined();
  });

  it("asks the extension nothing for a row without data", () => {
    renderGrid();
    const def = gridStub.colDef("ext-vs-always");
    expect(def.valueGetter({ data: undefined })).toBeNull();
    expect(def.valueFormatter({ data: undefined })).toBe("");
  });

  it("turns a null value into an empty cell and a null sort value", () => {
    renderGrid();
    const def = gridStub.colDef("ext-vs-empty");
    expect(def.valueFormatter({ data: DRAFT })).toBe("");
    expect(def.filterValueGetter({ data: DRAFT })).toBe("");
    expect(def.valueGetter({ data: DRAFT })).toBeNull();
  });
});

describe("AdrGrid extension column sort", () => {
  beforeEach(() => {
    registerExtension("vs", {
      key: "vs",
      sdkVersion: UI_SDK_VERSION,
      adrGridColumns: [
        {
          id: "savings",
          label: "Savings",
          value: (a) => (a.id === "adr-1" ? "9 k€" : "10 k€"),
          sortValue: (a) => (a.id === "adr-1" ? 9 : 10),
        },
        {
          id: "tier",
          label: "Tier",
          // The text orders the other way round from the declared sort key.
          value: (a) => (a.id === "adr-1" ? "Zeta" : "Alpha"),
          sortValue: (a) => (a.id === "adr-1" ? "a" : "b"),
        },
      ],
    });
  });

  it("sorts on the extension's sort value, numbers numerically and blanks first", () => {
    renderGrid();
    const def = gridStub.colDef("ext-vs-savings");
    expect(def.valueGetter({ data: DRAFT })).toBe(9);
    expect(def.filterValueGetter({ data: DRAFT })).toBe("9 k€");
    const compare = def.comparator;
    // As text "10 k€" sorts before "9 k€"; by the sort value 9 comes first.
    expect(compare(9, 10)).toBeLessThan(0);
    expect(compare(10, 9)).toBeGreaterThan(0);
    expect(compare(10, 10)).toBe(0);
    expect(compare(null, 9)).toBeLessThan(0);
    expect(compare(9, null)).toBeGreaterThan(0);
    expect(compare("", "a")).toBeLessThan(0);
    expect(compare("b", "a")).toBeGreaterThan(0);
  });

  it("sorts on a string sort value, not on the text the cell shows", () => {
    renderGrid();
    const def = gridStub.colDef("ext-vs-tier");
    const other = adr({ id: "adr-9" });
    expect(def.valueGetter({ data: DRAFT })).toBe("a");
    expect(def.valueFormatter({ data: DRAFT })).toBe("Zeta");
    expect(def.valueFormatter({ data: other })).toBe("Alpha");
    // "Zeta" > "Alpha" as text, but the sort keys say DRAFT first.
    expect(def.comparator("a", "b", { data: DRAFT }, { data: other })).toBeLessThan(0);
    expect(def.comparator("b", "a", { data: other }, { data: DRAFT })).toBeGreaterThan(0);
  });
});

// ---------------------------------------------------------------------------
// Group by
// ---------------------------------------------------------------------------

describe("AdrGrid group-by", () => {
  const headers = () =>
    gridStub
      .rows()
      .filter((r: any) => r.__group)
      .map((r: any) => ({ key: r.__group.key, label: r.__group.label, color: r.__group.color }));

  it("groups by status under translated, coloured headers", () => {
    localStorage.setItem(ADR_GRID_LS_KEY, JSON.stringify({ groupBy: "status" }));
    renderGrid();
    expect(headers()).toEqual([
      { key: "draft", label: "Draft", color: "#9e9e9e" },
      { key: "signed", label: "Signed", color: "#4caf50" },
    ]);
  });

  it("offers the decisions for selection, and no group header", () => {
    localStorage.setItem(ADR_GRID_LS_KEY, JSON.stringify({ groupBy: "status" }));
    renderGrid();
    // Read off `rowSelection`: AG Grid ignores a grid-level isRowSelectable
    // beside it, and "select all" then put the headers into the export.
    const { isRowSelectable } = gridStub.lastProps().rowSelection;
    const selectable = gridStub.rows().filter((data: any) => isRowSelectable({ data }));
    expect(headers()).toHaveLength(2);
    expect(selectable.map((r: any) => r.reference_number)).toEqual(["ADR-001", "ADR-002"]);
  });

  it("groups a recorded decision under its own Recorded header", () => {
    localStorage.setItem(ADR_GRID_LS_KEY, JSON.stringify({ groupBy: "status" }));
    renderGrid({
      adrs: [DRAFT, SIGNED, adr({ id: "adr-9", status: "signed", recorded_at: "2026-03-01" })],
    });
    expect(headers()).toEqual([
      { key: "draft", label: "Draft", color: "#9e9e9e" },
      { key: "signed", label: "Signed", color: "#4caf50" },
      { key: "recorded", label: "Recorded", color: "#4caf50" },
    ]);
  });

  it("groups by standing, unsigned decisions under 'Not signed yet'", () => {
    localStorage.setItem(ADR_GRID_LS_KEY, JSON.stringify({ groupBy: "standing" }));
    renderGrid({
      adrs: [
        DRAFT,
        adr({ id: "adr-5", status: "signed", standing: "revoked" }),
        adr({ id: "adr-6", status: "signed", standing: "in_force" }),
      ],
    });
    expect(headers()).toEqual([
      { key: "in_force", label: "In force", color: "#4caf50" },
      { key: "revoked", label: "Revoked", color: "#f44336" },
      { key: "none", label: "Not signed yet", color: "#9e9e9e" },
    ]);
  });

  it("ignores a stored group-by the grid does not know", () => {
    localStorage.setItem(ADR_GRID_LS_KEY, JSON.stringify({ groupBy: "owner" }));
    renderGrid();
    expect(gridStub.rows()).toHaveLength(2);
    expect(screen.queryByRole("button", { name: /group by: /i })).toBeNull();
  });

  it("re-expands collapsed groups when a column filter is applied", () => {
    localStorage.setItem(ADR_GRID_LS_KEY, JSON.stringify({ groupBy: "status" }));
    renderGrid();
    act(() => {
      gridStub.lastProps().context.toggleGroupCollapse("draft");
    });
    expect(gridStub.rows().some((r: any) => !r.__group && r.id === "adr-1")).toBe(false);
    act(() => {
      gridStub.api().setFilterModel({ title: { filter: "a" } });
      gridStub.fire("filterChanged");
    });
    expect(gridStub.rows().some((r: any) => !r.__group && r.id === "adr-1")).toBe(true);
  });

  it("follows a language switch in the group headers and the freeze pins", async () => {
    localStorage.setItem(ADR_GRID_LS_KEY, JSON.stringify({ groupBy: "status" }));
    renderGrid();
    try {
      await act(async () => {
        await i18n.changeLanguage("de");
      });
      expect(headers().map((h: { label: string }) => h.label)).toEqual(["Entwurf", "Unterzeichnet"]);
      expect(gridStub.lastProps().defaultColDef.headerComponentParams.template).toContain(
        "Spalte fixieren",
      );
    } finally {
      await act(async () => {
        await i18n.changeLanguage("en");
      });
      localStorage.clear();
    }
  });
});

// ---------------------------------------------------------------------------
// Controlled freeze + column order
// ---------------------------------------------------------------------------

describe("AdrGrid freeze and order", () => {
  it("pins the columns the parent froze, and only those", () => {
    renderGrid({ frozenColumns: ["decision"] });
    expect(gridStub.colDef("decision").pinned).toBe("left");
    expect(gridStub.colDef("title").pinned).toBeNull();
  });

  it("reports a column the user pinned in the grid", () => {
    const onFrozenColumnsChange = vi.fn();
    renderGrid({ frozenColumns: [], onFrozenColumnsChange });
    act(() => {
      gridStub.api().applyColumnState({ state: [{ colId: "title", pinned: "left" }] });
      gridStub.fire("columnPinned");
    });
    expect(onFrozenColumnsChange).toHaveBeenCalledWith(["title"]);
  });

  it("tolerates a pin in the grid when the parent does not listen", () => {
    renderGrid();
    act(() => {
      gridStub.api().applyColumnState({ state: [{ colId: "title", pinned: "left" }] });
    });
    expect(() =>
      act(() => {
        gridStub.fire("columnPinned");
      }),
    ).not.toThrow();
  });

  it("reports nothing after a drag that pinned nothing", () => {
    const onFrozenColumnsChange = vi.fn();
    renderGrid({ onFrozenColumnsChange });
    act(() => {
      gridStub.fire("gridReady");
    });
    act(() => {
      gridStub.fire("dragStopped");
    });
    expect(onFrozenColumnsChange).not.toHaveBeenCalled();
  });

  it("orders the columns as the parent stored them", () => {
    const order = ["title", "reference", ...NATURAL.filter((id) => id !== "title" && id !== "reference")];
    renderGrid({ columnOrder: order });
    expect(ids().slice(0, 3)).toEqual(["title", "reference", "status"]);
  });

  it("seeds the parent's order with the natural column order", () => {
    const onColumnOrderChange = vi.fn();
    renderGrid({ onColumnOrderChange });
    expect(onColumnOrderChange).toHaveBeenCalledWith(NATURAL);
    expect(onColumnOrderChange.mock.calls.every(([o]) => o.length === NATURAL.length)).toBe(true);
  });

  it("reports a column the user dragged to a new position", () => {
    const onColumnOrderChange = vi.fn();
    renderGrid({ onColumnOrderChange, columnOrder: NATURAL });
    onColumnOrderChange.mockClear();
    const moved = ["title", ...NATURAL.filter((id) => id !== "title")];
    act(() => {
      const api = gridStub.api();
      const columns = moved.map((id) => api.getColumn(id));
      api.getAllGridColumns = () => columns;
      gridStub.fire("dragStopped");
    });
    expect(onColumnOrderChange).toHaveBeenLastCalledWith(moved);
  });
});

// ---------------------------------------------------------------------------
// Persisted filters
// ---------------------------------------------------------------------------

describe("AdrGrid persisted filters", () => {
  it("shows no Clear-filters button before the grid is ready when nothing was saved", () => {
    renderGrid();
    expect(screen.queryByRole("button", { name: /clear column filters/i })).toBeNull();
  });

  it("persists a column filter the grid reports, even before grid-ready", () => {
    renderGrid();
    act(() => {
      gridStub.api().setFilterModel({ title: { filter: "post" } });
      gridStub.fire("filterChanged");
    });
    expect(loadAdrGridPrefs()?.columnFilterModel).toEqual({ title: { filter: "post" } });
  });

  it("keeps a saved filter for a column the grid does not have yet", () => {
    const saved = {
      title: { filterType: "text", type: "contains", filter: "post" },
      "ext-vs-savings": { filterType: "text", type: "contains", filter: "1" },
    };
    localStorage.setItem(ADR_GRID_LS_KEY, JSON.stringify({ columnFilterModel: saved }));
    harness.realistic = true;
    renderGrid();
    act(() => {
      gridStub.fire("gridReady");
    });
    expect(gridStub.api().getFilterModel()).toEqual({ title: saved.title });
    expect(loadAdrGridPrefs()?.columnFilterModel).toEqual(saved);
  });

  it("ignores Clear filters clicked before the grid has initialised", async () => {
    localStorage.setItem(
      ADR_GRID_LS_KEY,
      JSON.stringify({ columnFilterModel: { title: { filter: "post" } } }),
    );
    harness.noApi = true;
    const collector = collectErrors();
    try {
      const { user } = renderGrid();
      await user.click(screen.getByRole("button", { name: /clear column filters/i }));
      expect(collector.errors).toEqual([]);
    } finally {
      collector.stop();
    }
  });
});

// ---------------------------------------------------------------------------
// Persisted layout
// ---------------------------------------------------------------------------

describe("AdrGrid persisted layout", () => {
  const SAVED = [
    { colId: "title", width: 300, flex: 1, hide: true, pinned: "left", sort: "asc" },
  ];

  // #1514: width and flex are stripped as well as hide and pinned — the
  // snapshot owns sort only; widths ride in `columnWidths`.
  it("applies only the saved sort, once the grid is ready, without reordering", () => {
    localStorage.setItem(ADR_GRID_LS_KEY, JSON.stringify({ columnState: SAVED }));
    renderGrid();
    expect(harness.applied).toEqual([]);
    act(() => {
      gridStub.fire("gridReady");
    });
    expect(harness.applied).toEqual([
      { state: [{ colId: "title", sort: "asc" }], applyOrder: false },
    ]);
  });

  it("does nothing on grid-ready when no layout was saved", () => {
    const collector = collectErrors();
    try {
      renderGrid();
      act(() => {
        gridStub.fire("gridReady");
      });
      expect(collector.errors).toEqual([]);
      expect(harness.applied).toEqual([]);
      expect(screen.getByTestId("ag-grid")).toBeInTheDocument();
    } finally {
      collector.stop();
    }
  });

  it("does not rewrite the saved layout while restoring it, but persists the user's next sort", () => {
    localStorage.setItem(ADR_GRID_LS_KEY, JSON.stringify({ columnState: SAVED }));
    harness.realistic = true;
    renderGrid();
    act(() => {
      gridStub.fire("gridReady");
    });
    expect(loadAdrGridPrefs()?.columnState).toEqual(SAVED);

    act(() => {
      gridStub.api().applyColumnState({ state: [{ colId: "title", sort: "desc" }] });
    });
    expect(loadAdrGridPrefs()?.columnState).toEqual([{ colId: "title", sort: "desc" }]);
  });
});

// ---------------------------------------------------------------------------
// Cell context menu
// ---------------------------------------------------------------------------

describe("AdrGrid cell context menu", () => {
  async function rightClick(colId: string, data: ArchitectureDecision) {
    const props = gridStub.lastProps();
    const def = { ...props.defaultColDef, ...gridStub.colDef(colId) };
    const column = { getColId: () => colId, getColDef: () => def };
    await act(async () => {
      props.onCellContextMenu({ column, node: { data }, event: { clientX: 10, clientY: 10 } });
    });
    return screen.findByRole("menu");
  }

  it("filters a title containing a comma directly, without a value pick", async () => {
    const titled = adr({ title: "Postgres, Redis" });
    const { user } = renderGrid({ adrs: [titled] });
    const menu = await rightClick("title", titled);
    await user.click(within(menu).getByText("Show matching"));
    expect(Object.keys(gridStub.api().getFilterModel())).toEqual(["title"]);
    expect(screen.queryByText("Entire cell")).not.toBeInTheDocument();
  });

  it("asks which linked card to match", async () => {
    const { user } = renderGrid();
    const menu = await rightClick("linkedCards", SIGNED);
    await user.click(within(menu).getByText("Show matching"));
    const stage = within(await screen.findByRole("menu"));
    expect(stage.getByText("SAP S/4HANA")).toBeInTheDocument();
    expect(stage.getByText("Billing")).toBeInTheDocument();
    expect(stage.getByText("Entire cell")).toBeInTheDocument();
    expect(gridStub.api().getFilterModel()).toEqual({});
  });

  it("asks which signer to match", async () => {
    const { user } = renderGrid();
    const menu = await rightClick("signedBy", SIGNED);
    await user.click(within(menu).getByText("Show matching"));
    const stage = within(await screen.findByRole("menu"));
    expect(stage.getByText("Alice")).toBeInTheDocument();
    expect(stage.getByText("Bob")).toBeInTheDocument();
    expect(stage.getByText("Entire cell")).toBeInTheDocument();
  });

  it("never offers an empty value to match", async () => {
    const odd = adr({
      linked_cards: [
        { id: "c1", name: "SAP S/4HANA", type: "Application" },
        { id: "c2", name: "", type: "Application" },
      ],
    });
    const { user } = renderGrid({ adrs: [odd] });
    const menu = await rightClick("linkedCards", odd);
    await user.click(within(menu).getByText("Show matching"));
    expect(Object.keys(gridStub.api().getFilterModel())).toEqual(["linkedCards"]);
    expect(screen.queryByText("Entire cell")).not.toBeInTheDocument();
  });

  it("closes once an ADR action was picked", async () => {
    const { user, onEdit } = renderGrid();
    const menu = await rightClick("title", DRAFT);
    await user.click(within(menu).getByText("Edit"));
    expect(onEdit).toHaveBeenCalledWith(DRAFT);
    await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument());
  });

  it("shows nothing but menu items on a signed decision", async () => {
    renderGrid();
    const menu = await rightClick("title", SIGNED);
    const items = within(menu).getAllByRole("menuitem");
    expect(items.map((i) => i.textContent).join("")).toBe(menu.textContent);
    expect(within(menu).queryByText("Delete")).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// Decision register columns (#1376)
// ---------------------------------------------------------------------------

describe("AdrGrid decision register columns", () => {
  const REGISTERED = adr({
    id: "adr-7",
    reference_number: "ADR-012",
    revision_number: 2,
    status: "signed",
    standing: "amended",
    decided_on: "2026-03-01",
    effective_from: "2026-03-02",
    valid_until: "2027-03-01",
    decision_makers: [
      { user_id: "u1", display_name: "Alice" },
      { user_id: null, display_name: "Board" },
    ],
  });

  it("shows the reference with its revision from 2 on", () => {
    renderGrid();
    expect(gridStub.cellValue("reference", REGISTERED)).toBe("ADR-012 · Rev 2");
    expect(gridStub.cellValue("reference", SIGNED)).toBe("ADR-002");
    expect(gridStub.colDef("reference").valueGetter({ data: undefined })).toBe("");
    const { getByText } = renderCell("reference", REGISTERED)!;
    expect(getByText("ADR-012 · Rev 2")).toBeInTheDocument();
  });

  it("shows the standing as a chip, blank for a decision with none", () => {
    renderGrid();
    expect(gridStub.cellValue("standing", REGISTERED)).toBe("In force (amended)");
    expect(gridStub.cellValue("standing", DRAFT)).toBe("");
    expect(gridStub.colDef("standing").valueGetter({ data: undefined })).toBe("");
    expect(renderCell("standing", DRAFT)).toBeNull();
    expect(renderCell("standing", undefined)).toBeNull();
    const { getByText } = renderCell("standing", REGISTERED)!;
    expect(getByText("In force (amended)")).toBeInTheDocument();
  });

  it("reads the three dates off their fields, with the shared date filter", () => {
    renderGrid();
    expect(gridStub.colDef("decidedOn").field).toBe("decided_on");
    expect(gridStub.colDef("effectiveFrom").field).toBe("effective_from");
    expect(gridStub.colDef("validUntil").field).toBe("valid_until");
    for (const id of ["decidedOn", "effectiveFrom", "validUntil"]) {
      expect(gridStub.colDef(id).filter).toBe("agDateColumnFilter");
      expect(gridStub.colDef(id).valueFormatter({ value: null })).toBe("");
    }
    expect(gridStub.colDef("decidedOn").valueFormatter({ value: "2026-03-01" })).not.toBe("");
  });

  it("joins the decision makers' names", () => {
    renderGrid();
    expect(gridStub.cellValue("decisionMakers", REGISTERED)).toBe("Alice, Board");
    expect(gridStub.cellValue("decisionMakers", DRAFT)).toBe("");
    expect(gridStub.colDef("decisionMakers").valueGetter({ data: undefined })).toBe("");
    expect(gridStub.colDef("decisionMakers").sortable).toBe(false);
  });

  it("mutes the row of an earlier revision, and only that row", () => {
    renderGrid();
    const rules = gridStub.lastProps().rowClassRules;
    const rule = rules["adr-row-earlier-revision"];
    expect(rule({ data: adr({ is_earlier_revision: true }) })).toBe(true);
    expect(rule({ data: adr({ is_earlier_revision: false }) })).toBe(false);
    expect(rule({ data: undefined })).toBe(false);
  });
});
