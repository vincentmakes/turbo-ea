/**
 * The Layered Dependency View's own contract: what it does with a click in
 * each interaction mode, what it posts when a diagram is created from it,
 * what it shows when there is nothing to draw, and which settings its View
 * options switches write.
 *
 * React Flow is NOT mounted. It cannot lay out under jsdom (no
 * `SVGPathElement.getTotalLength`, no `CSS.escape`, no `ResizeObserver`,
 * every rect 0x0), and a broad stand-in would make the view "render" while
 * every assertion checked the stand-in. The fake below is deliberately thin:
 * `<ReactFlow>` renders each node's registered component and remembers the
 * node list it was handed — which, on a controlled flow, is exactly what the
 * real `getNodes()` reads back and what "Create diagram" exports — and the
 * store-bound pieces (`Controls`, `Background`, `Handle`, `useReactFlow`) are
 * no-ops. Everything plain stays real: `ControlButton` is a `<button>`,
 * `useNodesState` is `useState`, the layout (`buildLdvFlow`, dagre) runs for
 * real. Nothing asserted below comes from the fake — only callbacks the view
 * calls, requests it makes, text it renders and settings it writes.
 *
 * Left to the browser suite on purpose: edge geometry, image export,
 * fit / zoom / fullscreen, drag preservation and hover dimming.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, within, waitFor, act } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router";
import type { ComponentProps, ComponentType, ReactNode } from "react";
import type { Node } from "@xyflow/react";
import * as rf from "@xyflow/react";

import LayeredDependencyView from "./LayeredDependencyView";
import { LDV_NODE_W, type GNode, type GEdge } from "./layeredDependencyLayout";
import { LANE_INSETS } from "./ldvLaneSizing";
import {
  LDV_DEFAULT_SETTINGS,
  getLdvSettings,
  setLdvSettings,
  toCardLabels,
} from "./ldvDisplaySettings";
import { mockApi } from "@/test/apiMock";
import { withMetamodel } from "@/test/hooks";
import { CARD_TYPES, RELATION_TYPES } from "@/test/fixtures/metamodel";
import { createTheme } from "@mui/material/styles";
import { archimateCellLook } from "@/features/diagrams/notation";

vi.mock("@/api/client", () => import("@/test/apiMock").then((m) => m.apiClientModule()));
vi.mock("@/hooks/useMetamodel", () => import("@/test/hooks").then((m) => m.useMetamodelModule()));
vi.mock("html-to-image", () => ({ toBlob: vi.fn(), toSvg: vi.fn() }));
vi.mock("file-saver", () => ({ saveAs: vi.fn() }));

/** The props each `<Background>` render received, newest last. */
const backgroundProps = vi.hoisted(() => [] as Array<{ variant?: string; color?: string }>);

const updateNodeInternals = vi.hoisted(() => vi.fn());

vi.mock("@xyflow/react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@xyflow/react")>();
  // The nodes the view last handed `<ReactFlow>`. A controlled flow's
  // `getNodes()` returns precisely this list, so the Create-diagram path
  // exports what the view built, not something the fake invented.
  const live: { nodes: Node[]; props?: ComponentProps<typeof actual.ReactFlow> } = {
    nodes: [],
  };
  const instance = {
    fitView: vi.fn(),
    zoomIn: vi.fn(),
    zoomOut: vi.fn(),
    setViewport: vi.fn(),
    getNodes: () => live.nodes,
  };
  type NodeComponent = ComponentType<{ id: string; data: unknown }>;
  const ReactFlow = (props: ComponentProps<typeof actual.ReactFlow>) => {
    live.nodes = (props.nodes ?? []) as Node[];
    live.props = props;
    return (
      <div data-testid="rf">
        {live.nodes.map((n) => {
          const Comp = props.nodeTypes?.[n.type ?? ""] as NodeComponent | undefined;
          return (
            <div
              key={n.id}
              className={`react-flow__node react-flow__node-${n.type}`}
              data-id={n.id}
            >
              {Comp ? <Comp id={n.id} data={n.data} /> : null}
            </div>
          );
        })}
        {props.children}
      </div>
    );
  };
  return {
    ...actual,
    ReactFlowProvider: ({ children }: { children?: ReactNode }) => <>{children}</>,
    ReactFlow,
    Controls: ({ children }: { children?: ReactNode }) => (
      <div data-testid="rf-controls">{children}</div>
    ),
    Background: (props: { variant?: string; color?: string }) => {
      backgroundProps.push(props);
      return null;
    },
    Handle: () => null,
    useReactFlow: () => instance,
    useUpdateNodeInternals: () => updateNodeInternals,
    __live: live,
  };
});

/* ---- Fixtures: one card per layer, two relations off the centre ---- */

const APP: GNode = {
  id: "app-1",
  name: "NexaCore ERP",
  type: "Application",
  subtype: "microservice",
  lifecycle: { active: "2020-01-01" },
  parent_id: null,
};
const ITC: GNode = { id: "itc-1", name: "PostgreSQL", type: "ITComponent" };
const BC: GNode = { id: "bc-1", name: "Billing", type: "BusinessCapability", hasChildren: true };
const NODES: GNode[] = [APP, ITC, BC];
const EDGES: GEdge[] = [
  {
    source: "app-1",
    target: "itc-1",
    type: "relAppToITC",
    label: "uses",
    reverse_label: "is used by",
  },
  {
    source: "app-1",
    target: "bc-1",
    type: "relAppToBC",
    label: "supports",
    reverse_label: "is supported by",
  },
];

// reports.json, dependency.*
const T = {
  noData:
    "No dependency data. Adjust the card type or relation type filters, or create relations between cards.",
  showAll: "Show all",
  highlight: "Highlight mode: click a card to highlight its connections",
  expand: "Expand mode: click a card to reveal all its relations",
  parents: "Reveal-parent mode: click a card to add its hierarchy parent",
  children: "Reveal-children mode: click a card to add its direct children",
  createDiagram: "Create diagram",
  standardNotation: "Standard notation",
  archimateNotation: "ArchiMate notation",
  hint: "Creates an editable diagram in the Diagram module. Each shape stays linked to its inventory card.",
  hintArchimate:
    "Creates an editable diagram in ArchiMate notation in the Diagram module. Each shape stays linked to its inventory card; cards and relations with no ArchiMate mapping keep the standard look.",
  diagramName: "Diagram name",
  createSubmit: "Create",
  createError: "Could not create the diagram. Please try again.",
  aggregatedTitle: "Create diagram from a grouped view",
  aggregatedContinue: "Continue",
  viewOptions: "View options",
  showHierarchyMarkers: "Show hierarchy markers",
  showRelationLabels: "Show relationship labels",
  showEndOfLife: "Show end-of-life cards",
  showRelationValues: "Show relationship values",
};

// The button carries a MaterialSymbol glyph, whose ligature text ("filter_alt_off")
// joins its accessible name — so match the label at the end, not the whole name.
const SHOW_ALL = new RegExp(`${T.showAll}$`);
// Same for the Create-diagram menu's entries, which carry a glyph too.
const STANDARD_ITEM = new RegExp(`${T.standardNotation}$`);
const ARCHIMATE_ITEM = new RegExp(`${T.archimateNotation}$`);

function LocationProbe() {
  const { pathname } = useLocation();
  return <output data-testid="location">{pathname}</output>;
}

type ViewProps = ComponentProps<typeof LayeredDependencyView>;

function renderView(overrides: Partial<ViewProps> = {}) {
  const handlers = {
    onNodeClick: vi.fn(),
    onNodeShiftClick: vi.fn(),
    onNodeExpand: vi.fn(),
    onExpandReset: vi.fn(),
    onNodeReveal: vi.fn(),
    onReset: vi.fn(),
    onHome: vi.fn(),
  };
  const utils = render(
    <MemoryRouter initialEntries={["/reports/dependencies"]}>
      <LocationProbe />
      <LayeredDependencyView
        nodes={NODES}
        edges={EDGES}
        types={CARD_TYPES}
        centerId="app-1"
        centerName="NexaCore ERP"
        {...handlers}
        {...overrides}
      />
    </MemoryRouter>,
  );
  return { ...handlers, ...utils };
}

/** The card for a node id: the node's own button, found through its wrapper. */
function card(id: string): HTMLElement {
  const wrap = document.querySelector(`[data-id="${id}"]`);
  if (!wrap) throw new Error(`no node ${id} on the canvas`);
  return within(wrap as HTMLElement).getByRole("button");
}

// jsdom has no PointerEvent; React dispatches on the type and the node reads
// MouseEvent fields only (see LdvNode.test.tsx).
function press(el: Element, type: "pointerdown" | "pointerup", shift: boolean) {
  fireEvent(
    el,
    new MouseEvent(type, {
      bubbles: true,
      cancelable: true,
      clientX: 10,
      clientY: 10,
      shiftKey: shift,
      button: 0,
    }),
  );
}
function clickCard(id: string, shift = false) {
  const el = card(id);
  press(el, "pointerdown", shift);
  press(el, "pointerup", shift);
}

const highlighted = () => document.querySelector(".ldv-hover-active");
const nothingCalled = (h: ReturnType<typeof renderView>) => {
  for (const fn of [h.onNodeClick, h.onNodeShiftClick, h.onNodeExpand, h.onNodeReveal]) {
    expect(fn).not.toHaveBeenCalled();
  }
};

beforeEach(() => {
  mockApi.reset();
  withMetamodel(CARD_TYPES, RELATION_TYPES);
  localStorage.clear();
  setLdvSettings({ ...LDV_DEFAULT_SETTINGS, hiddenTypeKeys: [], extraFields: [] });
});

/* ------------------------------------------------------------------ */
/*  The nodes the view builds                                          */
/* ------------------------------------------------------------------ */

describe("LayeredDependencyView nodes", () => {
  type Live = { nodes: Node[] };
  const liveNodes = () => (rf as unknown as { __live: Live }).__live.nodes;
  const ofType = (type: string) => liveNodes().filter((n) => n.type === type);

  it("lets the reader drag every card and every layer lane, and gives only cards the card callbacks", () => {
    renderView();
    const cards = ofType("ldvNode");
    const lanes = ofType("ldvGroup");
    expect(cards.map((n) => n.id).sort()).toEqual(["app-1", "bc-1", "itc-1"]);
    expect(lanes.length).toBeGreaterThan(0);
    expect(liveNodes()).toHaveLength(cards.length + lanes.length);
    for (const n of [...cards, ...lanes]) expect([n.id, n.draggable]).toEqual([n.id, true]);
    for (const n of cards) expect(typeof n.data.onClick).toBe("function");
    for (const n of lanes) {
      expect(n.data).not.toHaveProperty("onClick");
      expect(n.data).not.toHaveProperty("nodeId");
    }
  });

  it("lets the reader drag an aggregate box as a whole", () => {
    setLdvSettings({ aggregateBy: "type" });
    renderView();
    const boxes = ofType("ldvCluster");
    expect(boxes.length).toBeGreaterThan(0);
    for (const n of boxes) {
      expect([n.id, n.draggable]).toEqual([n.id, true]);
      expect(n.data).not.toHaveProperty("onClick");
    }
  });

  it("offers a long press on a card only when the consumer handles a shift-click", () => {
    renderView();
    for (const n of ofType("ldvNode")) expect(typeof n.data.onLongPress).toBe("function");
  });

  it("offers no long press when the consumer has no shift-click handler", () => {
    renderView({ onNodeShiftClick: undefined });
    for (const n of ofType("ldvNode")) expect(n.data).not.toHaveProperty("onLongPress");
  });
});

/* ------------------------------------------------------------------ */
/*  a) Click dispatch by interaction mode                              */
/* ------------------------------------------------------------------ */

describe("LayeredDependencyView click dispatch", () => {
  it("draws one card per node and hands a plain click to onNodeClick", () => {
    const h = renderView();
    for (const n of NODES) expect(card(n.id)).toHaveAccessibleName(new RegExp(`^${n.name}`));
    expect(screen.getByText("3 nodes · 2 relations")).toBeInTheDocument();

    clickCard("itc-1");
    expect(h.onNodeClick).toHaveBeenCalledWith("itc-1");
    expect(h.onNodeShiftClick).not.toHaveBeenCalled();
    expect(h.onNodeExpand).not.toHaveBeenCalled();
    expect(h.onNodeReveal).not.toHaveBeenCalled();
  });

  it("hands a shift-click to onNodeShiftClick", () => {
    const h = renderView();
    clickCard("bc-1", true);
    expect(h.onNodeShiftClick).toHaveBeenCalledWith("bc-1");
    expect(h.onNodeClick).not.toHaveBeenCalled();
  });

  it("falls back to a plain click when the consumer offers no shift handler", () => {
    const h = renderView({ onNodeShiftClick: undefined });
    clickCard("bc-1", true);
    expect(h.onNodeClick).toHaveBeenCalledWith("bc-1");
  });

  it("routes clicks to onNodeExpand in expand mode, and leaving it resets", () => {
    const h = renderView();
    const tool = screen.getByTitle(T.expand);
    fireEvent.click(tool);
    clickCard("itc-1");
    expect(h.onNodeExpand).toHaveBeenCalledWith("itc-1");
    expect(h.onNodeClick).not.toHaveBeenCalled();

    fireEvent.click(tool);
    expect(h.onExpandReset).toHaveBeenCalledTimes(1);
    clickCard("itc-1");
    expect(h.onNodeClick).toHaveBeenCalledWith("itc-1");
    expect(h.onNodeExpand).toHaveBeenCalledTimes(1);
  });

  it("routes clicks to onNodeReveal with the kind of the active reveal mode", () => {
    const h = renderView();
    fireEvent.click(screen.getByTitle(T.parents));
    clickCard("bc-1");
    expect(h.onNodeReveal).toHaveBeenLastCalledWith("bc-1", "parents");

    // The two reveal tools swap directly; no detour through normal mode.
    fireEvent.click(screen.getByTitle(T.children));
    clickCard("bc-1");
    expect(h.onNodeReveal).toHaveBeenLastCalledWith("bc-1", "children");
    expect(h.onNodeReveal).toHaveBeenCalledTimes(2);
    expect(h.onNodeClick).not.toHaveBeenCalled();

    // Toggling the tool off returns to plain clicks.
    fireEvent.click(screen.getByTitle(T.children));
    clickCard("bc-1");
    expect(h.onNodeClick).toHaveBeenCalledWith("bc-1");
  });

  it("offers no reveal tools to a consumer that wires none", () => {
    renderView({ onNodeReveal: undefined });
    expect(screen.queryByTitle(T.parents)).toBeNull();
    expect(screen.queryByTitle(T.children)).toBeNull();
    // The other exploration tools stay.
    expect(screen.getByTitle(T.expand)).toBeInTheDocument();
    expect(screen.getByTitle(T.highlight)).toBeInTheDocument();
  });

  it("toggles a sticky highlight in highlight mode instead of calling anything", () => {
    const h = renderView();
    fireEvent.click(screen.getByTitle(T.highlight));
    expect(highlighted()).toBeNull();

    clickCard("app-1");
    expect(highlighted()).not.toBeNull();
    nothingCalled(h);

    // Clicking the same card again clears it; another card moves it.
    clickCard("app-1");
    expect(highlighted()).toBeNull();
    clickCard("itc-1");
    expect(highlighted()).not.toBeNull();
    nothingCalled(h);

    // Leaving the mode drops the highlight with it.
    fireEvent.click(screen.getByTitle(T.highlight));
    expect(highlighted()).toBeNull();
  });
});

/* ------------------------------------------------------------------ */
/*  b) Create diagram                                                  */
/* ------------------------------------------------------------------ */

describe("LayeredDependencyView create diagram", () => {
  /** The toolbar button, then the Standard notation entry of its menu. */
  const openCreate = () => {
    fireEvent.click(screen.getByRole("button", { name: T.createDiagram }));
    fireEvent.click(screen.getByRole("menuitem", { name: STANDARD_ITEM }));
  };
  const nameField = () => screen.getByLabelText(T.diagramName) as HTMLInputElement;
  const location = () => screen.getByTestId("location").textContent;

  it("is offered only to a consumer whose cards are real inventory cards", () => {
    const { unmount } = renderView();
    expect(screen.queryByRole("button", { name: T.createDiagram })).toBeNull();
    unmount();
    renderView({ canCreateDiagram: true });
    expect(screen.getByRole("button", { name: T.createDiagram })).toBeInTheDocument();
  });

  it("opens a name prompt pre-filled from the centred card, posting nothing yet", () => {
    renderView({ canCreateDiagram: true });
    openCreate();
    expect(nameField().value).toBe("NexaCore ERP dependencies");
    expect(mockApi.callsOf("post")).toHaveLength(0);
  });

  it("names the diagram after the report when there is no centred card", () => {
    renderView({ canCreateDiagram: true, centerName: undefined });
    openCreate();
    expect(nameField().value).toBe("Dependencies dependencies");
  });

  it("posts nothing for a blank name, by Enter or by button", () => {
    renderView({ canCreateDiagram: true });
    openCreate();
    fireEvent.change(nameField(), { target: { value: "   " } });
    fireEvent.keyDown(nameField(), { key: "Enter" });
    expect(screen.getByRole("button", { name: T.createSubmit })).toBeDisabled();
    expect(mockApi.callsOf("post")).toHaveLength(0);
    expect(nameField()).toBeInTheDocument();
  });

  it("Enter posts the diagram with its XML and card labels, then opens the editor", async () => {
    mockApi.on("post", "/diagrams", { id: "diag-9" });
    renderView({ canCreateDiagram: true });
    openCreate();
    fireEvent.change(nameField(), { target: { value: "My landscape" } });
    fireEvent.keyDown(nameField(), { key: "Enter" });

    await waitFor(() => expect(location()).toBe("/diagrams/diag-9/edit"));

    const posts = mockApi.callsOf("post", "/diagrams");
    expect(posts).toHaveLength(1);
    const body = posts[0].body as { name: string; data: { xml: string; cardLabels: unknown } };
    expect(body.name).toBe("My landscape");
    expect(typeof body.data.xml).toBe("string");
    // Every card on the canvas is a live shape in the diagram, by its own id.
    for (const n of NODES) expect(body.data.xml).toContain(`cardId="${n.id}"`);
    // The diagram opens showing the rows that were on screen.
    expect(body.data.cardLabels).toEqual(toCardLabels(getLdvSettings()));
  });

  it("stamps the exported diagram as standard notation", async () => {
    mockApi.on("post", "/diagrams", { id: "diag-9" });
    renderView({ canCreateDiagram: true });
    // The Standard choice of the Create-diagram menu (openCreate picks it).
    openCreate();
    fireEvent.change(nameField(), { target: { value: "Export" } });
    fireEvent.keyDown(nameField(), { key: "Enter" });
    await waitFor(() => expect(mockApi.callsOf("post", "/diagrams")).toHaveLength(1));
    const body = mockApi.callsOf("post", "/diagrams")[0].body as { data: { notation?: string } };
    expect(body.data.notation).toBe("standard");
  });

  it("keeps the dialog open with the error when the request fails", async () => {
    mockApi.fail("post", "/diagrams", 500);
    renderView({ canCreateDiagram: true });
    openCreate();
    fireEvent.click(screen.getByRole("button", { name: T.createSubmit }));

    expect(await screen.findByText(T.createError)).toBeInTheDocument();
    expect(nameField()).toBeInTheDocument();
    expect(nameField().value).toBe("NexaCore ERP dependencies");
    expect(location()).toBe("/reports/dependencies");
  });

  it("closes the menu on a choice and explains the standard diagram it will make", async () => {
    renderView({ canCreateDiagram: true });
    openCreate();
    expect(screen.getByText(T.hint)).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("menu", { hidden: true })).toBeNull());
  });

  it("asks for confirmation when the view was aggregated after it was opened", () => {
    renderView({ canCreateDiagram: true });
    act(() => {
      setLdvSettings({ aggregateBy: "type" });
    });
    openCreate();
    expect(screen.getByText(T.aggregatedTitle)).toBeInTheDocument();
    expect(screen.queryByLabelText(T.diagramName)).toBeNull();
  });

  it("asks for confirmation first when the view is aggregated", () => {
    setLdvSettings({ aggregateBy: "type" });
    renderView({ canCreateDiagram: true });
    openCreate();
    expect(screen.getByText(T.aggregatedTitle)).toBeInTheDocument();
    expect(screen.queryByLabelText(T.diagramName)).toBeNull();
    expect(mockApi.callsOf("post")).toHaveLength(0);

    fireEvent.click(screen.getByRole("button", { name: T.aggregatedContinue }));
    expect(nameField().value).toBe("NexaCore ERP dependencies");
  });
});

/* ------------------------------------------------------------------ */
/*  b2) Create diagram — standard or ArchiMate notation                */
/* ------------------------------------------------------------------ */

describe("LayeredDependencyView create diagram — notation choice", () => {
  // The metamodel with an ArchiMate mapping: Application is a component and
  // its "microservice" subtype a service, Business Capability a capability;
  // IT Component is unmapped. "supports" is realization, inverse; "uses" is
  // unmapped.
  const MAPPED_TYPES = CARD_TYPES.map((tp) =>
    tp.key === "Application"
      ? {
          ...tp,
          archimate_element: "application-component",
          subtypes: (tp.subtypes ?? []).map((st) =>
            st.key === "microservice" ? { ...st, archimate_element: "application-service" } : st,
          ),
        }
      : tp.key === "BusinessCapability"
        ? { ...tp, archimate_element: "capability" }
        : tp,
  );
  const MAPPED_RELS = RELATION_TYPES.map((rt) =>
    rt.key === "relAppToBC"
      ? { ...rt, archimate_relationship: "realization", archimate_inverse: true }
      : rt,
  );

  beforeEach(() => {
    withMetamodel(MAPPED_TYPES, MAPPED_RELS);
  });

  const createButton = () => screen.getByRole("button", { name: T.createDiagram });
  const nameField = () => screen.getByLabelText(T.diagramName) as HTMLInputElement;
  const choose = (name: RegExp) => {
    fireEvent.click(createButton());
    fireEvent.click(screen.getByRole("menuitem", { name }));
  };
  const submit = async (name: string) => {
    fireEvent.change(nameField(), { target: { value: name } });
    fireEvent.keyDown(nameField(), { key: "Enter" });
    await waitFor(() => expect(mockApi.callsOf("post", "/diagrams")).toHaveLength(1));
    return mockApi.callsOf("post", "/diagrams")[0].body as {
      data: { xml: string; notation: string };
    };
  };
  const doc = (xml: string) => new DOMParser().parseFromString(xml, "text/xml");
  const cardStyle = (xml: string, id: string) =>
    doc(xml).querySelector(`object[cardId="${id}"] > mxCell`)!.getAttribute("style")!;
  const edgeOf = (xml: string, type: string) =>
    doc(xml).querySelector(`object[relationType="${type}"]`)!;
  const edgeStyleOf = (xml: string, type: string) =>
    edgeOf(xml, type).querySelector("mxCell")!.getAttribute("style")!;

  it("opens a menu with exactly the two notations, every direct child a menu item", () => {
    renderView({ canCreateDiagram: true, types: MAPPED_TYPES });
    fireEvent.click(createButton());
    const menu = screen.getByRole("menu");
    const items = within(menu).getAllByRole("menuitem");
    expect(items.map((i) => i.textContent)).toEqual([
      expect.stringContaining(T.standardNotation),
      expect.stringContaining(T.archimateNotation),
    ]);
    for (const child of Array.from(menu.children)) expect(child.tagName).toBe("LI");
    // Nothing opened or posted yet.
    expect(screen.queryByLabelText(T.diagramName)).toBeNull();
    expect(mockApi.callsOf("post")).toHaveLength(0);
  });

  it("is driven from the keyboard: first item focused, arrow moves, Enter chooses", async () => {
    renderView({ canCreateDiagram: true, types: MAPPED_TYPES });
    fireEvent.click(createButton());
    const [standard, archimate] = within(screen.getByRole("menu")).getAllByRole("menuitem");
    await waitFor(() => expect(standard).toHaveFocus());
    fireEvent.keyDown(standard, { key: "ArrowDown" });
    expect(archimate).toHaveFocus();
    fireEvent.keyDown(archimate, { key: "Enter" });
    expect(await screen.findByText(T.hintArchimate)).toBeInTheDocument();
    expect(nameField().value).toBe("NexaCore ERP dependencies");
  });

  it("posts nothing when the menu is dismissed", async () => {
    renderView({ canCreateDiagram: true, types: MAPPED_TYPES });
    fireEvent.click(createButton());
    fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
    expect(screen.queryByLabelText(T.diagramName)).toBeNull();
    expect(mockApi.callsOf("post")).toHaveLength(0);
  });

  it("Standard posts standard notation and a diagram with no stencil and no relationship record", async () => {
    mockApi.on("post", "/diagrams", { id: "diag-s" });
    renderView({ canCreateDiagram: true, types: MAPPED_TYPES });
    choose(STANDARD_ITEM);
    expect(screen.queryByText(T.hintArchimate)).toBeNull();
    const body = await submit("Standard");
    expect(body.data.notation).toBe("standard");
    expect(body.data.xml).not.toContain("mxgraph.archimate4");
    expect(body.data.xml).not.toContain("turboArchimate");
    expect(body.data.xml).not.toContain("noLabel");
  });

  it("ArchiMate posts archimate notation: mapped cards are stencils, mapped lines relationships", async () => {
    mockApi.on("post", "/diagrams", { id: "diag-a" });
    renderView({ canCreateDiagram: true, types: MAPPED_TYPES });
    choose(ARCHIMATE_ITEM);
    expect(screen.getByText(T.hintArchimate)).toBeInTheDocument();
    const body = await submit("ArchiMate");
    expect(body.data.notation).toBe("archimate");
    const xml = body.data.xml;

    // The subtype's own element wins over the type's.
    const service = archimateCellLook("application-service")!;
    expect(cardStyle(xml, "app-1")).toContain(service.style.split(";")[0]);
    expect(cardStyle(xml, "app-1")).toContain(service.style);
    expect(cardStyle(xml, "bc-1")).toContain(archimateCellLook("capability")!.style);
    // An unmapped card keeps the standard box with its type icon.
    expect(cardStyle(xml, "itc-1")).not.toContain("mxgraph.archimate4");
    expect(cardStyle(xml, "itc-1")).toContain("rounded=1");

    // A mapped line: the relationship, its record, no verb shown (kept as value).
    const supports = edgeStyleOf(xml, "relAppToBC");
    expect(supports).toContain("turboArchimate=realization");
    expect(supports).toContain("turboArchimateInverse=1");
    expect(supports).toContain("noLabel=1");
    expect(edgeOf(xml, "relAppToBC").getAttribute("label")).toBe("supports");
    // An unmapped line: the standard arrow and its verb.
    const uses = edgeStyleOf(xml, "relAppToITC");
    expect(uses).not.toContain("turboArchimate");
    expect(uses).not.toContain("noLabel");
    expect(edgeOf(xml, "relAppToITC").getAttribute("label")).toBe("uses");
    await waitFor(() =>
      expect(screen.getByTestId("location").textContent).toBe("/diagrams/diag-a/edit"),
    );
  });

  it("keeps the choice through the aggregated-view caveat", async () => {
    mockApi.on("post", "/diagrams", { id: "diag-g" });
    setLdvSettings({ aggregateBy: "type" });
    renderView({ canCreateDiagram: true, types: MAPPED_TYPES });
    choose(ARCHIMATE_ITEM);
    expect(screen.getByText(T.aggregatedTitle)).toBeInTheDocument();
    expect(screen.queryByLabelText(T.diagramName)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: T.aggregatedContinue }));
    expect(screen.getByText(T.hintArchimate)).toBeInTheDocument();
    const body = await submit("Grouped");
    expect(body.data.notation).toBe("archimate");
    expect(body.data.xml).toContain("mxgraph.archimate4");
  });

  it("keeps the ArchiMate dialog open with the error when the request fails", async () => {
    mockApi.fail("post", "/diagrams", 500);
    renderView({ canCreateDiagram: true, types: MAPPED_TYPES });
    choose(ARCHIMATE_ITEM);
    fireEvent.click(screen.getByRole("button", { name: T.createSubmit }));
    expect(await screen.findByText(T.createError)).toBeInTheDocument();
    expect(screen.getByText(T.hintArchimate)).toBeInTheDocument();
    expect(nameField().value).toBe("NexaCore ERP dependencies");
    expect(screen.getByTestId("location").textContent).toBe("/reports/dependencies");
  });
});

/* ------------------------------------------------------------------ */
/*  c) Empty state                                                     */
/* ------------------------------------------------------------------ */

describe("LayeredDependencyView empty state", () => {
  it("says there is nothing to draw, with no filter to undo", () => {
    renderView({ nodes: [], edges: [] });
    expect(screen.getByText(T.noData)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: SHOW_ALL })).toBeNull();
    expect(screen.queryByTestId("rf")).toBeNull();
  });

  it("offers to show all types when the type filter is what emptied the view", () => {
    setLdvSettings({ hiddenTypeKeys: ["Application", "ITComponent", "BusinessCapability"] });
    // No centre: the centred card is always kept, whatever its type.
    renderView({ centerId: undefined });
    expect(screen.getByText(T.noData)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: SHOW_ALL }));
    expect(getLdvSettings().hiddenTypeKeys).toEqual([]);
    // …and the cards come back, through the store the view subscribes to.
    for (const n of NODES) expect(card(n.id)).toBeInTheDocument();
    expect(screen.queryByText(T.noData)).toBeNull();
  });

  it("offers to show all when the relation type filter is what emptied the view", () => {
    // No centre (as in TurboLens): every card had a line, every line is hidden.
    setLdvSettings({
      hiddenTypeKeys: ["Provider"],
      hiddenRelationTypeKeys: ["relAppToITC", "relAppToBC"],
    });
    renderView({ centerId: undefined });
    expect(screen.getByText(T.noData)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: SHOW_ALL }));
    // Both filters are reset, whichever one hid the cards.
    expect(getLdvSettings().hiddenRelationTypeKeys).toEqual([]);
    expect(getLdvSettings().hiddenTypeKeys).toEqual([]);
    for (const n of NODES) expect(card(n.id)).toBeInTheDocument();
    expect(screen.queryByText(T.noData)).toBeNull();
  });

  it("keeps the centred card when every relation type is hidden", () => {
    setLdvSettings({ hiddenRelationTypeKeys: ["relAppToITC", "relAppToBC"] });
    renderView();
    expect(card("app-1")).toBeInTheDocument();
    expect(document.querySelector('[data-id="itc-1"]')).toBeNull();
    expect(document.querySelector('[data-id="bc-1"]')).toBeNull();
    expect(screen.queryByText(T.noData)).toBeNull();
  });

  it("draws only the cards a visible relation type still reaches", () => {
    setLdvSettings({ hiddenRelationTypeKeys: ["relAppToBC"] });
    renderView();
    expect(card("app-1")).toBeInTheDocument();
    expect(card("itc-1")).toBeInTheDocument();
    expect(document.querySelector('[data-id="bc-1"]')).toBeNull();
  });

  it("does not blame the relation filter for relation types that were never drawn", () => {
    setLdvSettings({ hiddenRelationTypeKeys: ["relProviderToITC"] });
    renderView({ nodes: [], edges: [] });
    expect(screen.getByText(T.noData)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: SHOW_ALL })).toBeNull();
  });

  it("does not blame the filter for types that were never on the canvas", () => {
    // A key left over from another diagram hid nothing here, so there is
    // nothing to offer.
    setLdvSettings({ hiddenTypeKeys: ["Provider"] });
    renderView({ nodes: [], edges: [] });
    expect(screen.getByText(T.noData)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: SHOW_ALL })).toBeNull();
  });
});

describe("LayeredDependencyView filter menu", () => {
  // The funnel's menu is a component of its own (LdvScopeFilter.test.tsx);
  // what is pinned here is the wiring: each section writes its own setting,
  // and the canvas follows it.
  it("hides a relation type from the funnel's Relation types section, and the card it alone connected", async () => {
    renderView();
    fireEvent.click(screen.getByRole("button", { name: "Filter the view" }));
    const menu = screen.getByRole("menu");
    expect(within(menu).getByText("Card types")).toBeInTheDocument();
    expect(within(menu).getByText("Relation types")).toBeInTheDocument();

    fireEvent.click(within(menu).getByText("supports · Application → Business Capability"));
    expect(getLdvSettings().hiddenRelationTypeKeys).toEqual(["relAppToBC"]);
    expect(getLdvSettings().hiddenTypeKeys).toEqual([]);
    // An open MUI menu hides the canvas from role queries — look nodes up directly.
    await waitFor(() => expect(document.querySelector('[data-id="bc-1"]')).toBeNull());
    expect(document.querySelector('[data-id="app-1"]')).not.toBeNull();
    expect(document.querySelector('[data-id="itc-1"]')).not.toBeNull();
  });

  it("hides a card type from the funnel's Card types section", async () => {
    renderView();
    fireEvent.click(screen.getByRole("button", { name: "Filter the view" }));
    const menu = screen.getByRole("menu");
    fireEvent.click(within(menu).getByText("IT Component"));
    expect(getLdvSettings().hiddenTypeKeys).toEqual(["ITComponent"]);
    expect(getLdvSettings().hiddenRelationTypeKeys).toEqual([]);
    await waitFor(() => expect(document.querySelector('[data-id="itc-1"]')).toBeNull());
    expect(document.querySelector('[data-id="bc-1"]')).not.toBeNull();
  });
});

/* ------------------------------------------------------------------ */
/*  d) View options                                                    */
/* ------------------------------------------------------------------ */

describe("LayeredDependencyView view options", () => {
  const openOptions = () => fireEvent.click(screen.getByRole("button", { name: T.viewOptions }));
  const toggle = (label: string) => screen.getByLabelText(label) as HTMLInputElement;

  it("writes each switch through the shared store and leaves the rest alone", () => {
    renderView();
    openOptions();
    expect(toggle(T.showHierarchyMarkers).checked).toBe(true);
    expect(toggle(T.showRelationLabels).checked).toBe(true);

    fireEvent.click(toggle(T.showHierarchyMarkers));
    expect(getLdvSettings().showHierarchyMarkers).toBe(false);
    expect(getLdvSettings().showRelationLabels).toBe(true);

    fireEvent.click(toggle(T.showRelationLabels));
    expect(getLdvSettings().showRelationLabels).toBe(false);
    expect(getLdvSettings().showHierarchyMarkers).toBe(false);
    expect(getLdvSettings().showCardLogos).toBe(LDV_DEFAULT_SETTINGS.showCardLogos);

    // The switches read back what was written.
    expect(toggle(T.showHierarchyMarkers).checked).toBe(false);
    expect(toggle(T.showRelationLabels).checked).toBe(false);
    // Switching back on round-trips too.
    fireEvent.click(toggle(T.showRelationLabels));
    expect(getLdvSettings().showRelationLabels).toBe(true);
  });

  it("applies a card option changed right after one that only relaid the view", async () => {
    type Live = { nodes: Node[] };
    const showTypeOf = (id: string) =>
      (rf as unknown as { __live: Live }).__live.nodes.find((n) => n.id === id)!.data.showType;
    renderView();
    expect(showTypeOf("app-1")).toBe(true);
    act(() => {
      setLdvSettings({ showRelationValues: false });
    });
    act(() => {
      setLdvSettings({ showType: false });
    });
    await waitFor(() => expect(showTypeOf("app-1")).toBe(false));
    expect(showTypeOf("bc-1")).toBe(false);
    // And no patch is lost the other way round: a rebuild still carries the
    // option as it stands.
    act(() => {
      setLdvSettings({ showRelationValues: true });
    });
    expect(showTypeOf("itc-1")).toBe(false);
  });

  it("follows a change made elsewhere — the card-detail section shares the store", () => {
    renderView();
    openOptions();
    expect(toggle(T.showEndOfLife).checked).toBe(false);
    act(() => {
      setLdvSettings({ showEndOfLife: true });
    });
    expect(toggle(T.showEndOfLife).checked).toBe(true);
  });
});

describe("LayeredDependencyView ArchiMate notation", () => {
  // Application is a component and its "microservice" subtype a service,
  // Business Capability a capability; IT Component is unmapped.
  const MAPPED_TYPES = CARD_TYPES.map((tp) =>
    tp.key === "Application"
      ? {
          ...tp,
          archimate_element: "application-component",
          subtypes: (tp.subtypes ?? []).map((st) =>
            st.key === "microservice" ? { ...st, archimate_element: "application-service" } : st,
          ),
        }
      : tp.key === "BusinessCapability"
        ? { ...tp, archimate_element: "capability" }
        : tp,
  );
  // Both an ArchiMate card and an unmapped one carry a logo.
  const LOGO_NODES: GNode[] = [
    { ...APP, logo_updated_at: "2024-01-01T00:00:00Z" },
    { ...ITC, logo_updated_at: "2024-01-01T00:00:00Z" },
    BC,
  ];
  type Live = { nodes: Node[]; props?: ComponentProps<typeof rf.ReactFlow> };
  const live = () => (rf as unknown as { __live: Live }).__live;
  const dataOf = (id: string) => live().nodes.find((n) => n.id === id)!.data;
  const positionOf = (id: string) => live().nodes.find((n) => n.id === id)!.position;
  const stencilOf = (id: string) =>
    document.querySelector(`[data-id="${id}"] svg[data-archimate-element]`);
  const notationButton = (name: string) => screen.getByRole("button", { name });

  beforeEach(() => {
    withMetamodel(MAPPED_TYPES, RELATION_TYPES);
  });

  it("draws every card as before while the notation is standard", () => {
    renderView({ types: MAPPED_TYPES, nodes: LOGO_NODES });
    for (const id of ["app-1", "itc-1", "bc-1"]) {
      expect(dataOf(id).archimateElement).toBeNull();
      expect(stencilOf(id)).toBeNull();
    }
    expect(dataOf("app-1").logoUrl).toBeTruthy();
  });

  it("switches live cards to their elements and back, keeping where they were dragged", async () => {
    renderView({ types: MAPPED_TYPES, nodes: LOGO_NODES });
    // A card the reader moved: a relayout would put it back.
    const moved = { x: positionOf("itc-1").x + 37, y: positionOf("itc-1").y + 11 };
    act(() => {
      live().props!.onNodesChange!([{ id: "itc-1", type: "position", position: moved }]);
    });
    const before = Object.fromEntries(
      ["app-1", "itc-1", "bc-1"].map((id) => [id, positionOf(id)]),
    );
    expect(before["itc-1"]).toEqual(moved);

    fireEvent.click(screen.getByRole("button", { name: T.viewOptions }));
    expect(notationButton(T.standardNotation)).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(notationButton(T.archimateNotation));
    expect(getLdvSettings().notation).toBe("archimate");
    expect(notationButton(T.archimateNotation)).toHaveAttribute("aria-pressed", "true");

    // The subtype's own element wins over the type's.
    await waitFor(() => expect(dataOf("app-1").archimateElement).toBe("application-service"));
    expect(dataOf("bc-1").archimateElement).toBe("capability");
    expect(dataOf("itc-1").archimateElement).toBeNull();
    expect(stencilOf("app-1")?.getAttribute("data-archimate-element")).toBe(
      "application-service",
    );
    expect(stencilOf("itc-1")).toBeNull();
    // A stencil carries no logo; the unmapped card keeps its own.
    expect(dataOf("app-1").logoUrl).toBeNull();
    expect(dataOf("itc-1").logoUrl).toBeTruthy();
    expect(document.querySelector('[data-id="itc-1"] img')).not.toBeNull();
    expect(document.querySelector('[data-id="app-1"] img')).toBeNull();
    for (const id of ["app-1", "itc-1", "bc-1"]) expect(positionOf(id)).toEqual(before[id]);

    fireEvent.click(notationButton(T.standardNotation));
    expect(getLdvSettings().notation).toBe("standard");
    await waitFor(() => expect(dataOf("app-1").archimateElement).toBeNull());
    expect(dataOf("bc-1").archimateElement).toBeNull();
    expect(stencilOf("app-1")).toBeNull();
    expect(dataOf("app-1").logoUrl).toBeTruthy();
    for (const id of ["app-1", "itc-1", "bc-1"]) expect(positionOf(id)).toEqual(before[id]);
  });

  it("redraws the cards in ArchiMate right after an option that only relaid the view", async () => {
    // Show relationship values rebuilds the layout but leaves the cards' own
    // display data alone; the notation change right after it used to be
    // swallowed, leaving every card in the old notation under decorated lines.
    renderView({ types: MAPPED_TYPES, nodes: LOGO_NODES });
    fireEvent.click(screen.getByRole("button", { name: T.viewOptions }));
    fireEvent.click(screen.getByLabelText(T.showRelationValues));
    expect(getLdvSettings().showRelationValues).toBe(false);
    fireEvent.click(notationButton(T.archimateNotation));
    await waitFor(() => expect(dataOf("app-1").archimateElement).toBe("application-service"));
    expect(dataOf("bc-1").archimateElement).toBe("capability");
    expect(stencilOf("bc-1")).not.toBeNull();
  });

  it("re-measures the cards a switch flipped once it has redrawn them, and only then", async () => {
    renderView({ types: MAPPED_TYPES, nodes: LOGO_NODES });
    updateNodeInternals.mockClear();
    fireEvent.click(screen.getByRole("button", { name: T.viewOptions }));
    fireEvent.click(notationButton(T.archimateNotation));
    await waitFor(() => expect(updateNodeInternals).toHaveBeenCalledTimes(1));
    // The unmapped IT Component keeps its house look, so its handles stay put.
    expect(updateNodeInternals).toHaveBeenCalledWith(["bc-1", "app-1"]);
    // Called after the cards carry their elements, not before.
    expect(dataOf("app-1").archimateElement).toBe("application-service");
    // A drag is not a notation change.
    act(() => {
      live().props!.onNodesChange!([
        { id: "itc-1", type: "position", position: { x: 5, y: 5 } },
      ]);
    });
    expect(updateNodeInternals).toHaveBeenCalledTimes(1);
    fireEvent.click(notationButton(T.standardNotation));
    await waitFor(() => expect(updateNodeInternals).toHaveBeenCalledTimes(2));
  });

  /** The view again, in place, with other props: a navigation or a metamodel edit. */
  const viewWith = (overrides: Partial<ViewProps>) => (
    <MemoryRouter initialEntries={["/reports/dependencies"]}>
      <LayeredDependencyView
        nodes={NODES}
        edges={EDGES}
        types={MAPPED_TYPES}
        centerId="app-1"
        centerName="NexaCore ERP"
        onNodeClick={vi.fn()}
        onNodeShiftClick={vi.fn()}
        onNodeExpand={vi.fn()}
        onExpandReset={vi.fn()}
        onNodeReveal={vi.fn()}
        onReset={vi.fn()}
        onHome={vi.fn()}
        {...overrides}
      />
    </MemoryRouter>
  );

  it("re-measures no card when a rebuild in ArchiMate only brings cards and takes them away", async () => {
    setLdvSettings({ notation: "archimate" });
    const { rerender } = render(viewWith({}));
    expect(dataOf("bc-1").archimateElement).toBe("capability");
    updateNodeInternals.mockClear();
    // Navigating: a new mapped card arrives, the IT Component leaves; every
    // card that stays keeps its look, and the new one is measured on mount.
    const BC2: GNode = { id: "bc-2", name: "Invoicing", type: "BusinessCapability" };
    rerender(
      viewWith({
        nodes: [APP, BC, BC2],
        edges: [
          EDGES[1],
          { ...EDGES[1], source: "app-1", target: "bc-2" },
        ],
      }),
    );
    await waitFor(() => expect(dataOf("bc-2").archimateElement).toBe("capability"));
    expect(live().nodes.some((n) => n.id === "itc-1")).toBe(false);
    expect(updateNodeInternals).not.toHaveBeenCalled();
  });

  it("re-measures the card a mapping change flipped, and no other", async () => {
    setLdvSettings({ notation: "archimate" });
    const { rerender } = render(viewWith({}));
    expect(dataOf("bc-1").archimateElement).toBe("capability");
    updateNodeInternals.mockClear();
    const UNMAPPED_BC = MAPPED_TYPES.map((tp) =>
      tp.key === "BusinessCapability" ? { ...tp, archimate_element: null } : tp,
    );
    rerender(viewWith({ types: UNMAPPED_BC }));
    await waitFor(() => expect(dataOf("bc-1").archimateElement).toBeNull());
    await waitFor(() => expect(updateNodeInternals).toHaveBeenCalledTimes(1));
    expect(updateNodeInternals).toHaveBeenCalledWith(["bc-1"]);
  });

  it("leaves the first measurement to the mount", () => {
    updateNodeInternals.mockClear();
    setLdvSettings({ notation: "archimate" });
    renderView({ types: MAPPED_TYPES });
    expect(updateNodeInternals).not.toHaveBeenCalled();
  });

  it("explains the line style for the notation in force", () => {
    renderView({ types: MAPPED_TYPES });
    fireEvent.click(screen.getByRole("button", { name: T.viewOptions }));
    expect(screen.getByText(/^How connection lines are drawn when idle\./)).toBeInTheDocument();
    expect(screen.queryByText(/^In ArchiMate notation this style applies only/)).toBeNull();
    fireEvent.click(notationButton(T.archimateNotation));
    expect(screen.getByText(/^In ArchiMate notation this style applies only/)).toBeInTheDocument();
    expect(screen.queryByText(/^How connection lines are drawn when idle\./)).toBeNull();
  });

  it("opens in ArchiMate when the reader left it there", () => {
    setLdvSettings({ notation: "archimate" });
    renderView({ types: MAPPED_TYPES });
    expect(dataOf("bc-1").archimateElement).toBe("capability");
    expect(dataOf("itc-1").archimateElement).toBeNull();
    expect(stencilOf("bc-1")).not.toBeNull();
  });
});

describe("LayeredDependencyView ArchiMate notation — lines", () => {
  // "supports" (relAppToBC) is realization, inverse; "uses" (relAppToITC) is unmapped.
  const MAPPED_RELS = RELATION_TYPES.map((rt) =>
    rt.key === "relAppToBC"
      ? { ...rt, archimate_relationship: "realization", archimate_inverse: true }
      : rt,
  );
  type Live = { nodes: Node[]; props?: ComponentProps<typeof rf.ReactFlow> };
  const live = () => (rf as unknown as { __live: Live }).__live;
  /** The edges handed to React Flow, by relation type, minus the per-render callbacks. */
  const edgesNow = () =>
    Object.fromEntries(
      (live().props!.edges ?? []).map((e) => {
        const { onHover: _h, onLeave: _l, ...data } = e.data as Record<string, unknown>;
        void _h;
        void _l;
        return [data.relType as string, { ...e, data }];
      }),
    );
  const createDiagramBody = async (name: string) => {
    fireEvent.click(screen.getByRole("button", { name: T.createDiagram }));
    fireEvent.click(screen.getByRole("menuitem", { name: ARCHIMATE_ITEM }));
    const field = screen.getByLabelText(T.diagramName) as HTMLInputElement;
    fireEvent.change(field, { target: { value: name } });
    fireEvent.keyDown(field, { key: "Enter" });
    await waitFor(() => expect(mockApi.callsOf("post", "/diagrams")).toHaveLength(1));
    return mockApi.callsOf("post", "/diagrams")[0].body;
  };

  beforeEach(() => {
    withMetamodel(CARD_TYPES, MAPPED_RELS);
  });

  it("draws a mapped line as its relationship and leaves an unmapped one as it was", () => {
    const { unmount } = renderView();
    const standard = edgesNow();
    expect(standard.relAppToBC.markerEnd).toBeDefined();
    expect(standard.relAppToBC.data.archimate).toBeUndefined();
    expect(standard.relAppToBC.data.relLabel).toBe("supports");
    unmount();

    setLdvSettings({ notation: "archimate" });
    renderView();
    const archimate = edgesNow();
    expect(archimate.relAppToBC.data.archimate).toEqual({
      atStart: { arrow: "block", fill: false },
      atEnd: null,
      line: { dashed: true },
      verb: "supports",
    });
    expect(archimate.relAppToBC.data.relLabel).toBe("");
    expect("markerEnd" in archimate.relAppToBC).toBe(false);
    expect("markerStart" in archimate.relAppToBC).toBe(false);
    // Everything else about the mapped line is as it was.
    const { markerEnd: _m, ...rest } = standard.relAppToBC;
    void _m;
    const { archimate: _a, ...dataLeft } = archimate.relAppToBC.data;
    void _a;
    expect({ ...archimate.relAppToBC, data: { ...dataLeft, relLabel: "supports" } }).toStrictEqual(
      rest,
    );
    // The unmapped line, arrowhead and verb included, is exactly the standard one.
    expect(archimate.relAppToITC).toStrictEqual(standard.relAppToITC);
  });

  it("keeps a non-Flow line's flow direction in its title, in the metamodel's words", () => {
    const FLOW_FIELD = {
      key: "flowDirection",
      label: "Flow direction",
      type: "single_select" as const,
      options: [
        { key: "forward", label: "Source → Target" },
        { key: "reverse", label: "Target → Source", translations: { de: "Ziel → Quelle" } },
      ],
    };
    withMetamodel(
      CARD_TYPES,
      MAPPED_RELS.map((rt) =>
        rt.key === "relAppToBC" ? { ...rt, attributes_schema: [FLOW_FIELD] } : rt,
      ),
    );
    setLdvSettings({ notation: "archimate" });
    renderView({
      edges: EDGES.map((e) =>
        e.type === "relAppToBC" ? { ...e, attributes: { flowDirection: "reverse" } } : e,
      ),
    });
    expect(edgesNow().relAppToBC.data.archimate).toMatchObject({
      verb: "supports",
      flow: "Target → Source",
    });
  });

  it("switching the notation live decorates and restores the lines", async () => {
    renderView();
    const standard = edgesNow();
    fireEvent.click(screen.getByRole("button", { name: T.viewOptions }));
    fireEvent.click(screen.getByRole("button", { name: T.archimateNotation }));
    await waitFor(() => expect(edgesNow().relAppToBC.data.archimate).toBeDefined());
    fireEvent.click(screen.getByRole("button", { name: T.standardNotation }));
    await waitFor(() => expect(edgesNow().relAppToBC.data.archimate).toBeUndefined());
    expect(edgesNow()).toStrictEqual(standard);
  });

  it("posts the same Create-diagram body whichever notation is on screen", async () => {
    mockApi.on("post", "/diagrams", { id: "diag-n" });
    const { unmount } = renderView({ canCreateDiagram: true });
    const fromStandard = await createDiagramBody("Same");
    unmount();
    mockApi.reset();
    mockApi.on("post", "/diagrams", { id: "diag-n" });

    setLdvSettings({ notation: "archimate" });
    renderView({ canCreateDiagram: true });
    expect(edgesNow().relAppToBC.data.archimate).toBeDefined();
    const fromArchimate = await createDiagramBody("Same");
    expect(fromArchimate).toStrictEqual(fromStandard);
    // And the export still drew the mapped line as its relationship.
    expect((fromArchimate as { data: { xml: string } }).data.xml).toContain(
      "turboArchimate=realization",
    );
  });
});

describe("LayeredDependencyView canvas colours", () => {
  const DIVIDER = createTheme().palette.divider;

  it("leaves the dots in React Flow's own colour and draws grid lines in the divider colour", () => {
    renderView();
    expect(backgroundProps[backgroundProps.length - 1]).toMatchObject({ variant: "dots", color: undefined });
    fireEvent.click(screen.getByRole("button", { name: "Background: dots" }));
    expect(backgroundProps[backgroundProps.length - 1]).toMatchObject({ variant: "lines", color: DIVIDER });
  });

  it("rules the band between the control groups in the divider colour", () => {
    renderView();
    const band = within(screen.getByTestId("rf-controls")).getAllByText("", { selector: "div[aria-hidden]" })[0];
    expect(band).toHaveStyle({ borderTop: `1px solid ${DIVIDER}`, borderBottom: `1px solid ${DIVIDER}` });
  });
});

/* ------------------------------------------------------------------ */
/*  e) Lanes grow as a card is dragged against their edge (#1295)       */
/* ------------------------------------------------------------------ */

describe("LayeredDependencyView lane growth", () => {
  type Live = { nodes: Node[]; props?: ComponentProps<typeof rf.ReactFlow> };
  const live = () => (rf as unknown as { __live: Live }).__live;
  const nodeById = (id: string) => live().nodes.find((n) => n.id === id)!;
  const sizeOf = (n: Node) => ({
    w: (n.width ?? (n.style?.width as number)) as number,
    h: (n.height ?? (n.style?.height as number)) as number,
  });

  /** A whole drag, as React Flow runs it: `onNodeDragStart`, then for each
   *  stop on the way a position change and `onNodeDrag`, then the release's
   *  position change and `onNodeDragStop`. Each stop is given relative to the
   *  card's box as it stood when the drag began; React Flow reports a moving
   *  card in page coordinates, because the view takes it out of its box for
   *  the drag. */
  function drag(id: string, stops: { x: number; y: number }[]) {
    const ev = new MouseEvent("mousemove");
    const props = () => live().props!;
    const box = nodeById(nodeById(id).parentId!).position;
    act(() => {
      props().onNodeDragStart!(ev, nodeById(id), [nodeById(id)]);
    });
    let last = nodeById(id).position;
    for (const p of stops) {
      last = { x: box.x + p.x, y: box.y + p.y };
      const at = last;
      act(() => {
        props().onNodesChange!([{ id, type: "position", position: at, dragging: true }]);
      });
      act(() => {
        props().onNodeDrag!(ev, nodeById(id), live().nodes);
      });
    }
    act(() => {
      props().onNodesChange!([{ id, type: "position", position: last, dragging: false }]);
    });
    act(() => {
      props().onNodeDragStop!(ev, nodeById(id), [nodeById(id)]);
    });
  }
  const dragTo = (id: string, position: { x: number; y: number }) => drag(id, [position]);

  it("takes the dragged card out of its lane while it moves and puts it back on release", () => {
    renderView();
    const laneId = nodeById("app-1").parentId!;
    const lane = nodeById(laneId);
    const card = nodeById("app-1");
    act(() => {
      live().props!.onNodeDragStart!(new MouseEvent("mousedown"), card, [card]);
    });
    const out = nodeById("app-1");
    expect(out.parentId).toBeUndefined();
    expect(out.extent).toBeUndefined();
    // Drawn above the cards and lanes it passes over.
    expect(out.zIndex).toBeGreaterThan(1);
    expect(out.position).toEqual({
      x: lane.position.x + card.position.x,
      y: lane.position.y + card.position.y,
    });
    act(() => {
      live().props!.onNodeDragStop!(new MouseEvent("mouseup"), out, [out]);
    });
    const back = nodeById("app-1");
    expect(back.parentId).toBe(laneId);
    expect(back.extent).toBe("parent");
    expect(back.position).toEqual(card.position);
    expect(back.data).not.toHaveProperty("dragBoxId");
    expect(back.zIndex).toBeUndefined();
  });

  it("follows a card out past the left edge and back within one drag", () => {
    renderView();
    const laneId = nodeById("app-1").parentId!;
    const lane0 = nodeById(laneId);
    const card0 = { ...nodeById("app-1").position };
    // Out to 100 units left of the lane, the lane following each step, then home.
    drag("app-1", [
      { x: -40, y: card0.y },
      { x: -100, y: card0.y },
      { x: -40, y: card0.y },
      card0,
    ]);
    const lane1 = nodeById(laneId);
    expect(lane1.position).toEqual(lane0.position);
    expect(sizeOf(lane1)).toEqual(sizeOf(lane0));
    expect(nodeById("app-1").position).toEqual(card0);
  });

  it("keeps the lane's left edge with the card at the far end of the drag", () => {
    renderView();
    const laneId = nodeById("app-1").parentId!;
    const lane0 = nodeById(laneId);
    const card0 = { ...nodeById("app-1").position };
    const ev = new MouseEvent("mousemove");
    act(() => {
      live().props!.onNodeDragStart!(ev, nodeById("app-1"), [nodeById("app-1")]);
    });
    for (const x of [-40, -100]) {
      const at = { x: lane0.position.x + x, y: lane0.position.y + card0.y };
      act(() => {
        live().props!.onNodesChange!([{ id: "app-1", type: "position", position: at, dragging: true }]);
      });
      act(() => {
        live().props!.onNodeDrag!(ev, nodeById("app-1"), live().nodes);
      });
      // The card never moves under the pointer: it is not shifted with the lane.
      expect(nodeById("app-1").position).toEqual(at);
      expect(nodeById(laneId).position.x).toBe(at.x - LANE_INSETS.left);
    }
  });

  it("widens the lane when a card reaches its right edge, leaving the card in place", () => {
    renderView();
    const laneId = nodeById("app-1").parentId!;
    const before = sizeOf(nodeById(laneId));
    // React Flow clamps the card to the lane: it can at most touch the edge.
    const x = before.w - LDV_NODE_W;
    dragTo("app-1", { x, y: nodeById("app-1").position.y });

    const after = sizeOf(nodeById(laneId));
    expect(after.w).toBe(x + LDV_NODE_W + LANE_INSETS.right);
    expect(after.h).toBe(before.h);
    expect(nodeById("app-1").position.x).toBe(x);
  });

  it("grows a lane leftwards by moving it, so nothing on screen moves", () => {
    renderView();
    const laneId = nodeById("app-1").parentId!;
    const lane0 = nodeById(laneId);
    const card0 = nodeById("app-1");
    const absX = lane0.position.x + 0;
    dragTo("app-1", { x: 0, y: card0.position.y });

    const lane1 = nodeById(laneId);
    const card1 = nodeById("app-1");
    expect(lane1.position.x).toBe(lane0.position.x - LANE_INSETS.left);
    expect(card1.position.x).toBe(LANE_INSETS.left);
    // Same absolute place as where React Flow left it.
    expect(lane1.position.x + card1.position.x).toBe(absX);
    expect(sizeOf(lane1).w).toBe(sizeOf(lane0).w + LANE_INSETS.left);
  });

  it("does nothing while the card stays inside the lane", () => {
    renderView();
    const laneId = nodeById("app-1").parentId!;
    const before = nodeById(laneId);
    const { x, y } = nodeById("app-1").position;
    dragTo("app-1", { x, y });
    expect(nodeById(laneId)).toBe(before);
  });

  it("shrinks the lane back to its laid-out width when the card is moved back", () => {
    renderView();
    const laneId = nodeById("app-1").parentId!;
    const before = sizeOf(nodeById(laneId));
    const start = { ...nodeById("app-1").position };
    dragTo("app-1", { x: before.w - LDV_NODE_W, y: start.y });
    expect(sizeOf(nodeById(laneId)).w).toBeGreaterThan(before.w);

    dragTo("app-1", start);
    expect(sizeOf(nodeById(laneId))).toEqual(before);
  });

  it("brings a lane grown leftwards back to where it was, the card staying put on screen", () => {
    renderView();
    const laneId = nodeById("app-1").parentId!;
    const lane0 = nodeById(laneId);
    const size0 = sizeOf(lane0);
    const card0 = { ...nodeById("app-1").position };
    dragTo("app-1", { x: 0, y: card0.y });
    const grown = nodeById(laneId);
    expect(grown.position.x).toBe(lane0.position.x - LANE_INSETS.left);

    // The card's original screen position, relative to the moved lane.
    const absX = lane0.position.x + card0.x;
    dragTo("app-1", { x: absX - grown.position.x, y: card0.y });
    const lane1 = nodeById(laneId);
    expect(lane1.position).toEqual(lane0.position);
    expect(sizeOf(lane1)).toEqual(size0);
    expect(nodeById("app-1").position).toEqual(card0);
  });

  it("hands a lane shrunk back to Create diagram at its laid-out width", async () => {
    mockApi.on("post", "/diagrams", { id: "diag-10" });
    renderView({ canCreateDiagram: true });
    const laneId = nodeById("app-1").parentId!;
    const before = sizeOf(nodeById(laneId));
    const start = { ...nodeById("app-1").position };
    dragTo("app-1", { x: before.w - LDV_NODE_W, y: start.y });
    dragTo("app-1", start);

    fireEvent.click(screen.getByRole("button", { name: T.createDiagram }));
    fireEvent.click(screen.getByRole("menuitem", { name: STANDARD_ITEM }));
    fireEvent.change(screen.getByLabelText(T.diagramName), { target: { value: "Shrunk" } });
    fireEvent.keyDown(screen.getByLabelText(T.diagramName), { key: "Enter" });
    await waitFor(() => expect(mockApi.callsOf("post", "/diagrams")).toHaveLength(1));

    const xml = (mockApi.callsOf("post", "/diagrams")[0].body as { data: { xml: string } }).data
      .xml;
    const laneWidths = [...xml.matchAll(/id="layer-\d+"[^>]*>\s*<mxGeometry[^>]*width="(\d+)"/g)].map(
      (m) => Number(m[1]),
    );
    expect(laneWidths).toContain(before.w);
    expect(laneWidths).not.toContain(before.w + LANE_INSETS.right);
  });

  it("hands the grown lane's size to Create diagram", async () => {
    mockApi.on("post", "/diagrams", { id: "diag-9" });
    renderView({ canCreateDiagram: true });
    const laneId = nodeById("app-1").parentId!;
    const lane = nodeById(laneId);
    const x = sizeOf(lane).w - LDV_NODE_W;
    dragTo("app-1", { x, y: nodeById("app-1").position.y });
    const grownW = x + LDV_NODE_W + LANE_INSETS.right;

    fireEvent.click(screen.getByRole("button", { name: T.createDiagram }));
    fireEvent.click(screen.getByRole("menuitem", { name: STANDARD_ITEM }));
    fireEvent.change(screen.getByLabelText(T.diagramName), { target: { value: "Grown" } });
    fireEvent.keyDown(screen.getByLabelText(T.diagramName), { key: "Enter" });
    await waitFor(() => expect(mockApi.callsOf("post", "/diagrams")).toHaveLength(1));

    const xml = (mockApi.callsOf("post", "/diagrams")[0].body as { data: { xml: string } }).data
      .xml;
    const laneWidths = [...xml.matchAll(/id="layer-\d+"[^>]*>\s*<mxGeometry[^>]*width="(\d+)"/g)].map(
      (m) => Number(m[1]),
    );
    expect(laneWidths).toContain(grownW);
  });
});
