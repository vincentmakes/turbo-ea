/**
 * DiagramEditor — relation lines in ArchiMate notation. Same harness as
 * `DiagramEditor.notation.test.tsx`: every `drawio-shapes` helper is a spy and
 * each test drives the editor through the callbacks DrawIO and the dialogs
 * would. The conversion test runs the REAL `applyDiagramNotation` with the
 * edge seam the editor handed over, on an `mxGraphFake` canvas.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import type { CardType } from "@/types";

vi.mock("@/api/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/api/client")>()),
  api: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}));

const { TYPES, REL_TYPES } = vi.hoisted(() => ({
  TYPES: [
    { key: "Application", label: "Application", icon: "apps", color: "#0f7eb5", sort_order: 1, fields_schema: [], archimate_element: "application-component" },
    { key: "ITComponent", label: "IT Component", icon: "dns", color: "#d29270", sort_order: 2, fields_schema: [], archimate_element: "node" },
    { key: "Interface", label: "Interface", icon: "api", color: "#02afa4", sort_order: 3, fields_schema: [], archimate_element: "application-interface" },
    // Loaded, with no ArchiMate element.
    { key: "Organization", label: "Organization", icon: "corporate_fare", color: "#2889ff", sort_order: 4, fields_schema: [], archimate_element: null },
  ],
  REL_TYPES: [
    // Mapped, ArchiMate source is the relation's target (the IT Component serves the Application).
    { key: "relAppToITC", label: "uses", source_type_key: "Application", target_type_key: "ITComponent", archimate_relationship: "serving", archimate_inverse: true, attributes_schema: [] },
    // Mapped to flow; the arrow follows flowDirection.
    { key: "relAppToInterface", label: "provides / consumes", source_type_key: "Application", target_type_key: "Interface", archimate_relationship: "flow", archimate_inverse: false, attributes_schema: [{ key: "flowDirection", type: "single_select" }] },
    // No mapping: the standard line, even on an ArchiMate diagram.
    { key: "relUnmapped", label: "relates to", source_type_key: "Application", target_type_key: "ITComponent", archimate_relationship: null, archimate_inverse: false, attributes_schema: [] },
  ],
}));
/** What the metamodel hook answers; a test can hold the relation types back. */
const { META } = vi.hoisted(() => ({ META: { relationTypes: null as unknown[] | null } }));
vi.mock("@/hooks/useMetamodel", () => ({
  useMetamodel: () => ({
    types: TYPES,
    relationTypes: META.relationTypes ?? REL_TYPES,
    // Loaded: an empty list here is a workspace whose relation types are all hidden.
    loading: false,
  }),
}));

vi.mock("./drawio-shapes", async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();
  return Object.fromEntries(
    Object.entries(actual).map(([k, v]) => [k, typeof v === "function" ? vi.fn() : v]),
  );
});
vi.mock("./cardLogoImage", () => ({ composeCardLogoImage: vi.fn(async () => undefined) }));

const { stub } = vi.hoisted(() => ({
  stub: (name: string) => ({ default: () => <div data-testid={name} /> }),
}));
vi.mock("@/components/CardDetailSidePanel", () => stub("side"));
vi.mock("./ColorBySelector", () => stub("color-by"));
vi.mock("@/components/cardDisplay/ShowOnCardSelector", () => stub("show-on-card"));
vi.mock("./CreateOnDiagramDialog", () => stub("create"));
vi.mock("./RelationPickerDialog", () => ({
  default: ({ onSelect }: { onSelect: (rt: unknown, dir: string, attrs?: unknown) => void }) => (
    <>
      <button onClick={() => onSelect(REL_TYPES[0], "reversed")}>pick-serving</button>
      <button onClick={() => onSelect(REL_TYPES[2], "as-is")}>pick-unmapped</button>
    </>
  ),
}));
vi.mock("./DiagramSyncPanel", () => ({
  default: (p: {
    onSyncRel: (id: string) => void;
    onCheckUpdates: () => void;
    onAcceptStaleFlow: (id: string) => void;
    staleItems: unknown[];
  }) => (
    <>
      <button onClick={() => p.onSyncRel("e-pend")}>sync-rel</button>
      <button onClick={() => p.onCheckUpdates()}>check-updates</button>
      <button onClick={() => p.onAcceptStaleFlow("e-flow")}>accept-flow</button>
      <span data-testid="stale-count">{p.staleItems.length}</span>
    </>
  ),
}));
vi.mock("./InsertCardsDialog", () => ({
  default: ({ onInsert }: { onInsert: (cards: unknown[], types: Map<string, CardType>) => void }) => (
    <button
      onClick={() =>
        onInsert(
          [{ id: "app-1", name: "CRM", type: "Application" }],
          new Map([["app-1", TYPES[0] as unknown as CardType]]),
        )
      }
    >
      insert-cards
    </button>
  ),
}));
vi.mock("./ExpandMenu", () => ({
  default: ({ target, onPick }: { target: unknown; onPick: (p: unknown, t: unknown) => void }) =>
    target ? (
      <button
        onClick={() =>
          onPick(
            {
              mode: "show",
              entries: [
                { relation_type_key: "relAppToITC", direction: "outgoing" },
                { relation_type_key: "relUnmapped", direction: "outgoing" },
              ],
            },
            target,
          )
        }
      >
        pick-show
      </button>
    ) : null,
}));

import { api } from "@/api/client";
import { AuthProvider } from "@/hooks/AuthContext";
import type { User } from "@/types";
import {
  cardCell,
  edgeCell,
  fakeIframe,
  FakeGeometry,
  FakePoint,
  styleTokens,
  type FakeCell,
} from "@/test/mxGraphFake";
import * as shapes from "./drawio-shapes";
import type { RelationEdgeStyleOptions } from "./drawio-shapes";
import { archimateCellLook } from "./notation";
import DiagramEditor from "./DiagramEditor";

const actual = await vi.importActual<typeof import("./drawio-shapes")>("./drawio-shapes");

const SERVING = { relationship: "serving", inverse: true } as const;
const parts = (style: string) => style.split(";").filter(Boolean);
/** A line drawn as an ArchiMate relationship (it carries the stamp) and a standard one. */
const STAMPED = actual.relationEdgeStyle({ archimate: SERVING, hideLabel: true });
const UNSTAMPED = actual.relationEdgeStyle({});
type Decide = (type: string, style: string) => boolean;
const FLOW = { relationship: "flow", inverse: false } as const;

const admin = {
  id: "u1",
  email: "a@x",
  display_name: "Admin",
  permissions: { "*": true },
  ui_preferences: { diagram_libraries: ["general"] },
} as unknown as User;

const rel = (id: string, type: string, src: [string, string], tgt: [string, string], attributes = {}) => ({
  id,
  type,
  source_id: src[0],
  target_id: tgt[0],
  source: { id: src[0], name: src[0], type: src[1] },
  target: { id: tgt[0], name: tgt[0], type: tgt[1] },
  attributes,
});

let stored: Record<string, unknown> = {};
let relations: ReturnType<typeof rel>[] = [];
let relationsFail = false;

const editorTree = () => (
  <MemoryRouter initialEntries={["/diagrams/d1/edit"]}>
    <AuthProvider user={admin} refreshUser={async () => {}}>
      <Routes>
        <Route path="/diagrams/:id/edit" element={<DiagramEditor />} />
      </Routes>
    </AuthProvider>
  </MemoryRouter>
);
let view: ReturnType<typeof render>;

function renderEditor() {
  view = render(editorTree());
  return view;
}

/** What DrawIO posts: from its own frame, on its own origin — anything else is ignored. */
function fromDrawio(msg: Record<string, unknown>): MessageEvent {
  return new MessageEvent("message", {
    data: JSON.stringify(msg),
    source: document.querySelector("iframe")!.contentWindow,
    origin: window.location.origin,
  });
}

function post(msg: Record<string, unknown>) {
  act(() => {
    window.dispatchEvent(fromDrawio(msg));
  });
}

async function saveAndReadPayload() {
  post({ event: "save", xml: "<mxGraphModel/>" });
  post({ event: "export", data: "data:image/svg+xml;base64,AAA" });
  await waitFor(() => expect(api.patch).toHaveBeenCalledWith("/diagrams/d1", expect.anything()));
  const call = vi.mocked(api.patch).mock.calls.find((c) => c[0] === "/diagrams/d1")!;
  return (call[1] as { data: Record<string, unknown> }).data;
}

async function openMoreMenu() {
  fireEvent.click(screen.getByRole("button", { name: "More actions" }));
  return screen.findByRole("menu");
}

async function applyNotation(label: "Apply ArchiMate notation" | "Apply standard notation") {
  fireEvent.click(within(await openMoreMenu()).getByText(label));
  fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Apply" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
}

beforeEach(() => {
  META.relationTypes = null;
  stored = { xml: "" };
  relations = [];
  relationsFail = false;
  vi.mocked(api.get).mockImplementation(async (path: string) => {
    if (path === "/diagrams/d1") return { id: "d1", name: "Landscape", type: "free", data: stored };
    if (path.startsWith("/cards?ids=")) {
      return {
        items: [
          { id: "app-1", name: "CRM", type: "Application", subtype: null },
          { id: "itc-1", name: "Server", type: "ITComponent", subtype: null },
          { id: "int-1", name: "API", type: "Interface", subtype: null },
        ],
      };
    }
    if (path.startsWith("/relations?")) {
      if (relationsFail) throw new Error("boom");
      return relations;
    }
    return [];
  });
  vi.mocked(api.patch).mockResolvedValue({});
  vi.mocked(api.post).mockResolvedValue({ id: "rel-new" });
  vi.mocked(shapes.scanDiagramItems).mockReturnValue({
    pendingCards: [],
    pendingRels: [
      {
        edgeCellId: "e-pend",
        relationType: "relAppToITC",
        relationLabel: "uses",
        sourceCardId: "app-1",
        targetCardId: "itc-1",
        sourceName: "CRM",
        targetName: "Server",
        reversed: true,
      },
    ],
    syncedFS: [
      { cellId: "a-cell", cardId: "app-1", type: "Application", name: "CRM" },
      { cellId: "k-cell", cardId: "itc-1", type: "ITComponent", name: "Server" },
    ],
    syncedChildren: [],
  } as never);
  vi.mocked(shapes.scanSyncedRelationEdges).mockReturnValue([]);
  vi.mocked(shapes.describeEdgeEndpoints).mockReturnValue({
    sourceCellId: "a-cell",
    targetCellId: "k-cell",
    style: "",
    label: "",
  } as never);
  vi.mocked(shapes.applyViewToGraph).mockReturnValue({ restored: 0, painted: 0 } as never);
  vi.mocked(shapes.readCardCellBoxes).mockReturnValue([]);
  vi.mocked(shapes.applyDiagramNotation).mockReturnValue({ converted: 0, unchanged: 0, skipped: 0, edges: 0 });
  vi.mocked(shapes.insertCardIntoGraph).mockReturnValue(true);
  vi.mocked(shapes.buildCardCellData).mockImplementation((o) => ({ ...o, cellId: `cell-${o.cardId}` }) as never);
  vi.mocked(shapes.expandCardGroupAt).mockReturnValue([]);
  vi.mocked(shapes.restyleRelationEdge).mockImplementation(actual.restyleRelationEdge);
  vi.mocked(shapes.readFlowDirection).mockImplementation(actual.readFlowDirection);
  vi.mocked(shapes.edgeDirectionFromMarkers).mockImplementation(actual.edgeDirectionFromMarkers);
  vi.mocked(shapes.withRelationLabelHidden).mockImplementation(actual.withRelationLabelHidden);
  vi.mocked(shapes.readEdgeArchimate).mockImplementation(actual.readEdgeArchimate);
});
afterEach(() => vi.clearAllMocks());

describe("relation lines on an ArchiMate diagram", () => {
  it("draws a picked relation as its mapped relationship, verb hidden", async () => {
    stored = { xml: "", notation: "archimate" };
    renderEditor();
    await screen.findByText("Landscape");
    post({ event: "edgeConnected", edgeCellId: "e1", sourceType: "Application", targetType: "ITComponent" });
    fireEvent.click(screen.getByText("pick-serving"));
    const call = vi.mocked(shapes.stampEdgeAsRelation).mock.calls[0];
    // (frame, edge, type, verb, reversed, pending, hideLabel, flow, archimate)
    expect(call.slice(1, 7)).toEqual(["e1", "relAppToITC", "uses", true, true, true]);
    expect(call[8]).toEqual(SERVING);
  });

  it.each([false, true])(
    "draws an unmapped relation type as the standard line with its verb, unless the diagram hides verbs (%s)",
    async (hidden) => {
      stored = { xml: "", notation: "archimate", hideRelationLabels: hidden };
      renderEditor();
      await screen.findByText("Landscape");
      post({ event: "edgeConnected", edgeCellId: "e1", sourceType: "Application", targetType: "ITComponent" });
      fireEvent.click(screen.getByText("pick-unmapped"));
      const call = vi.mocked(shapes.stampEdgeAsRelation).mock.calls[0];
      expect(call[6]).toBe(hidden);
      expect(call[8]).toBeUndefined();
    },
  );

  it("keeps the standard line and the verb on a standard diagram", async () => {
    renderEditor();
    await screen.findByText("Landscape");
    post({ event: "edgeConnected", edgeCellId: "e1", sourceType: "Application", targetType: "ITComponent" });
    fireEvent.click(screen.getByText("pick-serving"));
    const call = vi.mocked(shapes.stampEdgeAsRelation).mock.calls[0];
    expect(call[6]).toBe(false);
    expect(call[8]).toBeUndefined();
  });

  it("keeps the mapped line when a pending relation is synced", async () => {
    stored = { xml: "", notation: "archimate" };
    renderEditor();
    await screen.findByText("Landscape");
    fireEvent.click(screen.getByText("sync-rel"));
    await waitFor(() => expect(shapes.markEdgeSynced).toHaveBeenCalledTimes(1));
    const call = vi.mocked(shapes.markEdgeSynced).mock.calls[0];
    // (frame, edge, incoming, relationId, hideLabel, archimate)
    expect(call.slice(1)).toEqual(["e-pend", true, "rel-new", true, SERVING]);
  });

  it.each([false, true])(
    "keeps an unmapped relation's verb when it is synced, unless the diagram hides verbs (%s)",
    async (hidden) => {
      stored = { xml: "", notation: "archimate", hideRelationLabels: hidden };
      vi.mocked(shapes.scanDiagramItems).mockReturnValue({
        pendingCards: [],
        pendingRels: [
          {
            edgeCellId: "e-pend",
            relationType: "relUnmapped",
            relationLabel: "relates to",
            sourceCardId: "app-1",
            targetCardId: "itc-1",
            sourceName: "CRM",
            targetName: "Server",
            reversed: false,
          },
        ],
        syncedFS: [],
        syncedChildren: [],
      } as never);
      renderEditor();
      await screen.findByText("Landscape");
      fireEvent.click(screen.getByText("sync-rel"));
      await waitFor(() => expect(shapes.markEdgeSynced).toHaveBeenCalledTimes(1));
      expect(vi.mocked(shapes.markEdgeSynced).mock.calls[0].slice(1)).toEqual([
        "e-pend",
        false,
        "rel-new",
        hidden,
        undefined,
      ]);
    },
  );

  it("draws expanded relations as their mapped relationships, the unmapped one as standard", async () => {
    stored = { xml: "", notation: "archimate" };
    relations = [
      rel("r1", "relAppToITC", ["app-1", "Application"], ["itc-9", "ITComponent"]),
      rel("r2", "relUnmapped", ["app-1", "Application"], ["itc-8", "ITComponent"]),
    ];
    renderEditor();
    await screen.findByText("Landscape");
    fireEvent.click(screen.getByText("insert-cards"));
    const chevron = vi.mocked(shapes.addChevronOverlay).mock.calls[0][2];
    act(() => chevron({ x: 0, y: 0 }));
    fireEvent.click(await screen.findByText("pick-show"));
    await waitFor(() => expect(shapes.expandCardGroupAt).toHaveBeenCalledTimes(1));
    const [, , children, , hideLabels] = vi.mocked(shapes.expandCardGroupAt).mock.calls[0];
    // The diagram's own choice; each mapped line hides its verb in the builder
    // (`insertRelationEdges`, pinned in drawio-shapes.archimateLines.test.ts).
    expect(hideLabels).toBe(false);
    const byRel = new Map(children.map((c) => [c.relationId, c.relationArchimate]));
    expect(byRel.get("r1")).toEqual(SERVING);
    expect(byRel.get("r2")).toBeUndefined();
  });

  it("keeps the ArchiMate line when the stale check moves a flow arrow", async () => {
    stored = { xml: "", notation: "archimate" };
    relations = [
      rel("r-flow", "relAppToInterface", ["app-1", "Application"], ["int-1", "Interface"], {
        flowDirection: "reverse",
      }),
    ];
    vi.mocked(shapes.scanSyncedRelationEdges).mockReturnValue([
      {
        edgeCellId: "e-flow",
        relationId: "r-flow",
        relationType: "relAppToInterface",
        edgeLabel: "",
        sourceCardId: "app-1",
        targetCardId: "int-1",
        sourceName: "CRM",
        targetName: "API",
        flowDirection: "forward",
      },
    ]);
    renderEditor();
    await screen.findByText("Landscape");
    fireEvent.click(screen.getByText("check-updates"));
    await waitFor(() => expect(screen.getByTestId("stale-count")).toHaveTextContent("1"));
    fireEvent.click(screen.getByText("accept-flow"));
    const call = vi.mocked(shapes.applyEdgeFlowDirection).mock.calls[0];
    // (frame, edge, flow, incoming, hideLabel, archimate)
    expect(call.slice(1)).toEqual(["e-flow", "reverse", false, true, FLOW]);
  });
});

describe("relation verbs in ArchiMate notation", () => {
  it("keeps the show / hide labels control for unmapped relations, saying mapped ones never show a verb", async () => {
    stored = { xml: "", notation: "archimate" };
    renderEditor();
    await screen.findByText("Landscape");
    const menu = await openMoreMenu();
    const item = within(menu).getByText("Hide relation labels").closest("li")!;
    expect(item).not.toHaveAttribute("aria-disabled");
    // Explained inside the item, not by a tooltip wrapped around it (keyboard focus).
    expect(item).toHaveTextContent(
      "In ArchiMate notation this applies to the lines that are not drawn as ArchiMate relationships",
    );
    fireEvent.click(item);
    // One bulk pass, decided per edge from how it is drawn.
    const [, hidden] = vi.mocked(shapes.setRelationLabelsHidden).mock.calls[0];
    const decide = hidden as Decide;
    expect(decide("relAppToITC", STAMPED)).toBe(true);
    expect(decide("relUnmapped", UNSTAMPED)).toBe(true);
    expect(await saveAndReadPayload()).toMatchObject({ hideRelationLabels: true });
  });

  it("showing labels again on an ArchiMate diagram leaves lines drawn as ArchiMate without a verb", async () => {
    stored = { xml: "", notation: "archimate", hideRelationLabels: true };
    renderEditor();
    await screen.findByText("Landscape");
    fireEvent.click(within(await openMoreMenu()).getByText("Show relation labels"));
    const decide = vi.mocked(shapes.setRelationLabelsHidden).mock.calls[0][1] as Decide;
    // How the line is drawn decides, not the type's current mapping.
    expect(decide("relUnmapped", STAMPED)).toBe(true);
    expect(decide("relAppToITC", UNSTAMPED)).toBe(false);
  });

  it("keeps the control in standard notation", async () => {
    renderEditor();
    await screen.findByText("Landscape");
    const menu = await openMoreMenu();
    expect(within(menu).getByText("Hide relation labels").closest("li")).not.toHaveAttribute("aria-disabled");
    fireEvent.click(within(menu).getByText("Hide relation labels"));
    const decide = vi.mocked(shapes.setRelationLabelsHidden).mock.calls[0][1] as Decide;
    expect(decide("relAppToITC", UNSTAMPED)).toBe(true);
    expect(decide("relUnmapped", UNSTAMPED)).toBe(true);
  });

  async function bootDrawio() {
    vi.mocked(shapes.collectExistingCardCellIds).mockReturnValue([]);
    vi.mocked(shapes.collectExistingEdgeRelations).mockReturnValue([]);
    renderEditor();
    await screen.findByText("Landscape");
    const frame = document.querySelector("iframe")!;
    Object.defineProperty(frame, "contentWindow", {
      value: { Draw: { loadPlugin: vi.fn() }, postMessage: vi.fn() },
      configurable: true,
    });
    vi.useFakeTimers();
    try {
      post({ event: "init" });
      await act(async () => {
        vi.advanceTimersByTime(300);
      });
    } finally {
      vi.useRealTimers();
    }
    return frame;
  }

  it.each([
    ["archimate", false, { stamped: true, unstamped: false }],
    ["archimate", true, { stamped: true, unstamped: true }],
    ["standard", true, { stamped: true, unstamped: true }],
  ] as const)("re-asserts verb visibility per edge on load (%s, hideRelationLabels %s)", async (notation, hidden, want) => {
    stored = { xml: "", notation, hideRelationLabels: hidden };
    const frame = await bootDrawio();
    const call = vi.mocked(shapes.setRelationLabelsHidden).mock.calls[0];
    expect(call[0]).toBe(frame);
    const decide = call[1] as Decide;
    expect({ stamped: decide("relUnmapped", STAMPED), unstamped: decide("relAppToITC", UNSTAMPED) }).toEqual(want);
  });

  it.each([
    ["before the metamodel arrives", false],
    ["when the metamodel never loads", true],
  ])("leaves every line's verb as saved %s: it decides from how each line is drawn", async (_when, never) => {
    stored = { xml: "", notation: "archimate", hideRelationLabels: false };
    META.relationTypes = [];
    const frame = await bootDrawio();
    // Runs at once, without the metamodel: the stamp says how each line is drawn.
    expect(shapes.setRelationLabelsHidden).toHaveBeenCalledTimes(1);
    const [target, decide] = vi.mocked(shapes.setRelationLabelsHidden).mock.calls[0];
    expect(target).toBe(frame);
    const d = decide as Decide;
    expect(d("relAppToITC", STAMPED)).toBe(true);
    expect(d("relAppToITC", UNSTAMPED)).toBe(false);
    if (!never) {
      // Once per load: the metamodel arriving later does not re-run it.
      META.relationTypes = REL_TYPES;
      view.rerender(editorTree());
      expect(shapes.setRelationLabelsHidden).toHaveBeenCalledTimes(1);
    }
  });

  it("still hides every verb at once on a diagram that hides them, metamodel or not", async () => {
    stored = { xml: "", notation: "archimate", hideRelationLabels: true };
    META.relationTypes = [];
    await bootDrawio();
    const decide = vi.mocked(shapes.setRelationLabelsHidden).mock.calls[0][1] as Decide;
    expect([decide("relAppToITC", STAMPED), decide("relUnmapped", UNSTAMPED)]).toEqual([true, true]);
  });

  it("leaves a standard diagram that shows its verbs alone on load", async () => {
    await bootDrawio();
    expect(shapes.setRelationLabelsHidden).not.toHaveBeenCalled();
  });

  it.each([false, true])(
    "keeps the diagram's own hideRelationLabels (%s) through ArchiMate and back",
    async (hidden) => {
      stored = { xml: "", hideRelationLabels: hidden };
      renderEditor();
      await screen.findByText("Landscape");
      await applyNotation("Apply ArchiMate notation");
      await waitFor(() => expect(shapes.applyDiagramNotation).toHaveBeenCalledTimes(1));
      expect(await saveAndReadPayload()).toMatchObject({ notation: "archimate", hideRelationLabels: hidden });
      vi.mocked(api.patch).mockClear();
      await applyNotation("Apply standard notation");
      await waitFor(() => expect(shapes.applyDiagramNotation).toHaveBeenCalledTimes(2));
      expect(await saveAndReadPayload()).toMatchObject({ notation: "standard", hideRelationLabels: hidden });
      // And the seam drew the verbs accordingly: always hidden in ArchiMate, the user's choice back in standard.
      const seams = vi.mocked(shapes.applyDiagramNotation).mock.calls.map((c) => c[3]!.edgeStyle!);
      // A `reversed` stamp says which way each runs: an edge with no direction
      // at all (and no marker) is left alone, which is not what this checks.
      const attrs = (type: string) => (k: string) => ({ relationType: type, reversed: "1" })[k] ?? null;
      const edge = { value: { getAttribute: attrs("relAppToITC") }, id: "x" };
      const unmapped = { value: { getAttribute: attrs("relUnmapped") }, id: "y" };
      const hides = (seam: (typeof seams)[number], cell: typeof edge) =>
        seam({ cell, style: "" })!.split(";").includes("noLabel=1");
      // Mapped: always hidden in ArchiMate. Unmapped: the diagram's choice in both notations.
      expect(hides(seams[0], edge)).toBe(true);
      expect(hides(seams[0], unmapped)).toBe(hidden);
      expect(hides(seams[1], edge)).toBe(hidden);
      expect(hides(seams[1], unmapped)).toBe(hidden);
    },
  );

  it("says in the confirm dialog that lines are redrawn and verbs are not shown", async () => {
    renderEditor();
    await screen.findByText("Landscape");
    fireEvent.click(within(await openMoreMenu()).getByText("Apply ArchiMate notation"));
    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent("Relation lines are redrawn as ArchiMate relationships");
    expect(dialog).toHaveTextContent("those lines show no relation verb; other relation lines keep theirs");
  });
});

/* ------------------------------------------------------------------ */
/*  The edge half of the conversion, end to end                        */
/* ------------------------------------------------------------------ */

describe("apply notation converts relation lines", () => {
  type Kind = { id: string; opts: RelationEdgeStyleOptions; archimate?: typeof SERVING | typeof FLOW };

  function canvas(hide: boolean) {
    const app = cardCell("a-cell", { cardId: "app-1", cardType: "Application", name: "CRM" });
    const itc = cardCell("k-cell", { cardId: "itc-1", cardType: "ITComponent", name: "Server" });
    const itf = cardCell("i-cell", { cardId: "int-1", cardType: "Interface", name: "API" });
    const kinds: Kind[] = [
      { id: "synced", opts: {}, archimate: SERVING },
      { id: "incoming", opts: { incoming: true }, archimate: SERVING },
      { id: "pending", opts: { pending: true, incoming: true }, archimate: SERVING },
      { id: "flow", opts: { flow: "reverse" }, archimate: FLOW },
      { id: "anchored", opts: { exit: { x: 1, y: 0.5 }, entry: { x: 0, y: 0.5 } }, archimate: SERVING },
      { id: "unmapped", opts: {} },
    ];
    const style = (k: Kind) => actual.relationEdgeStyle({ ...k.opts, hideLabel: hide });
    const cells: FakeCell[] = [
      app,
      itc,
      itf,
      edgeCell("synced", app, itc, { relationType: "relAppToITC", relationId: "r-synced", style: style(kinds[0]) }),
      // Drawn ITC → App (an expansion from the IT Component) for an App → ITC relation.
      edgeCell("incoming", itc, app, { relationType: "relAppToITC", relationId: "r-incoming", style: style(kinds[1]) }),
      edgeCell("pending", app, itc, { relationType: "relAppToITC", pending: true, reversed: true, style: style(kinds[2]) }),
      edgeCell("flow", app, itf, { relationType: "relAppToInterface", relationId: "r-flow", flowDirection: "reverse", style: style(kinds[3]) }),
      edgeCell("anchored", app, itc, {
        relationType: "relAppToITC",
        relationId: "r-anchored",
        style: style(kinds[4]),
        geometry: Object.assign(new FakeGeometry(0, 0, 0, 0), { points: [new FakePoint(40, 80)] }),
      }),
      edgeCell("unmapped", app, itc, { relationType: "relUnmapped", relationId: "r-unmapped", style: style(kinds[5]) }),
      edgeCell("connector", app, itc, { style: "endArrow=classic;dashed=1;" }),
    ];
    relations = [
      rel("r-synced", "relAppToITC", ["app-1", "Application"], ["itc-1", "ITComponent"]),
      rel("r-incoming", "relAppToITC", ["app-1", "Application"], ["itc-1", "ITComponent"]),
      rel("r-flow", "relAppToInterface", ["app-1", "Application"], ["int-1", "Interface"], { flowDirection: "reverse" }),
      rel("r-anchored", "relAppToITC", ["app-1", "Application"], ["itc-1", "ITComponent"]),
      rel("r-unmapped", "relUnmapped", ["app-1", "Application"], ["itc-1", "ITComponent"]),
    ];
    const f = fakeIframe({ cells });
    vi.mocked(shapes.scanSyncedRelationEdges).mockReturnValue(
      cells
        .filter((c) => c.edge && c.value?.getAttribute?.("relationId"))
        .map((c) => ({
          edgeCellId: c.id,
          relationId: c.value.getAttribute("relationId"),
          relationType: c.value.getAttribute("relationType"),
          edgeLabel: "",
          sourceCardId: c.source!.value.getAttribute("cardId"),
          targetCardId: c.target!.value.getAttribute("cardId"),
          sourceName: "?",
          targetName: "?",
          flowDirection: actual.readFlowDirection(c.value.getAttribute("flowDirection")),
        })),
    );
    return { f, kinds };
  }

  /** Make the editor's own call run the real conversion on `f`, so what it
   *  reports afterwards (the message) sees what the conversion did. */
  function convertFor(f: ReturnType<typeof fakeIframe>) {
    vi.mocked(shapes.applyDiagramNotation).mockImplementation((_frame, target, resolve, opts) =>
      actual.applyDiagramNotation(f.iframe, target, resolve, opts),
    );
    return () => vi.mocked(shapes.applyDiagramNotation).mock.results.at(-1)!.value;
  }

  /** Run the seam the editor handed over through the real conversion. */
  function runCall(f: ReturnType<typeof fakeIframe>, n: number) {
    const [, target, resolve, opts] = vi.mocked(shapes.applyDiagramNotation).mock.calls[n];
    return actual.applyDiagramNotation(f.iframe, target, resolve, opts);
  }

  it.each([false, true])("converts every kind of relation edge and back (labels hidden: %s)", async (hide) => {
    stored = { xml: "", hideRelationLabels: hide };
    const { f, kinds } = canvas(hide);
    const before = Object.fromEntries(Object.values(f.cells).map((c) => [c.id, c.style]));
    renderEditor();
    await screen.findByText("Landscape");

    await applyNotation("Apply ArchiMate notation");
    await waitFor(() => expect(shapes.applyDiagramNotation).toHaveBeenCalledTimes(1));
    const toAm = runCall(f, 0);
    // An unmapped line keeps the standard line and the diagram's verb setting: nothing to change.
    expect(toAm.edges).toBe(kinds.length - 1);
    for (const k of kinds) {
      const want = actual.relationEdgeStyle({ ...k.opts, hideLabel: k.archimate ? true : hide, archimate: k.archimate });
      // Anchors are the edge's own keys: kept, after the notation's parts.
      if (k.id === "anchored") expect(styleTokens(f.cells[k.id].style)).toEqual(styleTokens(want));
      else expect(f.cells[k.id].style).toBe(want);
    }
    expect(f.cells.connector.style).toBe(before.connector);
    expect(f.cells.anchored.geometry!.points).toEqual([new FakePoint(40, 80)]);
    // Idempotent.
    expect(runCall(f, 0).edges).toBe(0);

    await applyNotation("Apply standard notation");
    await waitFor(() => expect(shapes.applyDiagramNotation).toHaveBeenCalledTimes(2));
    runCall(f, 1);
    for (const k of kinds) {
      if (k.id === "anchored") expect(styleTokens(f.cells[k.id].style)).toEqual(styleTokens(before[k.id]));
      else expect(f.cells[k.id].style).toBe(before[k.id]);
    }
    expect(f.cells.connector.style).toBe(before.connector);
  });

  it("keeps every arrowhead on its end for lines that carry no direction stamp, there and back", async () => {
    const app = cardCell("a-cell", { cardId: "app-1", cardType: "Application", name: "CRM" });
    const itc = cardCell("k-cell", { cardId: "itc-1", cardType: "ITComponent", name: "Server" });
    const itf = cardCell("i-cell", { cardId: "int-1", cardType: "Interface", name: "API" });
    // What the Dependencies report's "Create diagram" writes: no relationId, no stamps.
    const ldv = (flow?: "reverse" | "bidirectional") => `${actual.relationEdgeStyle({ flow, orthogonal: true })}html=1;`;
    const handSet = "edgeStyle=entityRelationEdgeStyle;strokeColor=#4a4a4a;startArrow=diamond;endArrow=classic;";
    const cells: FakeCell[] = [
      app,
      itc,
      itf,
      edgeCell("consumes", app, itf, { relationType: "relAppToInterface", style: ldv("reverse") }),
      edgeCell("both", app, itf, { relationType: "relAppToInterface", style: ldv("bidirectional") }),
      edgeCell("uses", app, itc, { relationType: "relAppToITC", style: ldv() }),
      // An expansion from the IT Component whose relation is no longer in the inventory.
      edgeCell("gone", itc, app, { relationType: "relAppToITC", relationId: "r-gone", style: actual.relationEdgeStyle({ incoming: true }) }),
      edgeCell("hand", app, itc, { relationType: "relUnmapped", style: handSet }),
    ];
    relations = [];
    const f = fakeIframe({ cells });
    vi.mocked(shapes.scanSyncedRelationEdges).mockReturnValue([
      { edgeCellId: "gone", relationId: "r-gone", relationType: "relAppToITC", edgeLabel: "", sourceCardId: "itc-1", targetCardId: "app-1", sourceName: "?", targetName: "?" },
    ] as never);
    const before = Object.fromEntries(Object.values(f.cells).map((c) => [c.id, c.style]));
    renderEditor();
    await screen.findByText("Landscape");

    await applyNotation("Apply ArchiMate notation");
    await waitFor(() => expect(shapes.applyDiagramNotation).toHaveBeenCalledTimes(1));
    runCall(f, 0);
    const ends = (id: string) => {
      const t = styleTokens(f.cells[id].style);
      return [t.startArrow, t.endArrow];
    };
    // The consumer's marker stays at the provider (start) end; bidirectional keeps both.
    expect(ends("consumes")).toEqual(["block", "none"]);
    expect(styleTokens(f.cells.consumes.style).dashPattern).toBe("6 4");
    expect(ends("both")).toEqual(["block", "block"]);
    expect(f.cells.uses.style).toBe(actual.restyleRelationEdge(before.uses, { archimate: SERVING, hideLabel: true }));
    expect(f.cells.gone.style).toBe(actual.restyleRelationEdge(before.gone, { incoming: true, archimate: SERVING, hideLabel: true }));
    // An unmapped type keeps its hand-set markers.
    expect(f.cells.hand.style).toBe(before.hand);

    await applyNotation("Apply standard notation");
    await waitFor(() => expect(shapes.applyDiagramNotation).toHaveBeenCalledTimes(2));
    runCall(f, 1);
    for (const id of ["consumes", "both", "uses", "gone"]) {
      expect(styleTokens(f.cells[id].style)).toEqual(styleTokens(before[id]));
    }
  });

  /** Run a More-menu notation action through its confirm dialog. */
  async function runAction(entry: string, button: "Apply" | "Update") {
    fireEvent.click(within(await openMoreMenu()).getByText(entry));
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: button }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  }
  /** Change relAppToITC's mapping the way an admin would, mid-session. */
  function remap(relationship: string | null, inverse = false) {
    META.relationTypes = REL_TYPES.map((rt) =>
      rt.key === "relAppToITC" ? { ...rt, archimate_relationship: relationship, archimate_inverse: inverse } : rt,
    );
    view.rerender(editorTree());
  }

  it("repaints a line with no direction stamp after its relation type is remapped, re-inverted or cleared", async () => {
    const app = cardCell("a-cell", { cardId: "app-1", cardType: "Application", name: "CRM" });
    const itc = cardCell("k-cell", { cardId: "itc-1", cardType: "ITComponent", name: "Server" });
    // A Dependencies-report export: no relationId, no stamps.
    const before = `${actual.relationEdgeStyle({ orthogonal: true })}html=1;`;
    const line = edgeCell("ldv", app, itc, { relationType: "relAppToITC", style: before });
    const f = fakeIframe({ cells: [app, itc, line] });
    renderEditor();
    await screen.findByText("Landscape");
    let n = 0;
    const run = async (entry: string, button: "Apply" | "Update") => {
      await runAction(entry, button);
      await waitFor(() => expect(shapes.applyDiagramNotation).toHaveBeenCalledTimes(n + 1));
      runCall(f, n++);
    };
    const drawnLike = (opts: RelationEdgeStyleOptions) =>
      expect(styleTokens(line.style)).toEqual(styleTokens(actual.restyleRelationEdge(before, opts)));

    await run("Apply ArchiMate notation", "Apply");
    drawnLike({ archimate: SERVING, hideLabel: true });

    remap("composition");
    await run("Update ArchiMate shapes and lines", "Update");
    drawnLike({ archimate: { relationship: "composition", inverse: false }, hideLabel: true });

    remap("composition", true);
    await run("Update ArchiMate shapes and lines", "Update");
    drawnLike({ archimate: { relationship: "composition", inverse: true }, hideLabel: true });

    // Mapping cleared: back to the standard arrow, verb shown.
    remap(null);
    await run("Update ArchiMate shapes and lines", "Update");
    expect(styleTokens(line.style)).toEqual(styleTokens(before));
  });

  it("takes a line whose mapping was cleared back to the standard arrow and verb when converting to standard", async () => {
    stored = { xml: "", notation: "archimate" };
    const app = cardCell("a-cell", { cardId: "app-1", cardType: "Application", name: "CRM" });
    const itc = cardCell("k-cell", { cardId: "itc-1", cardType: "ITComponent", name: "Server" });
    const standard = `${actual.relationEdgeStyle({ orthogonal: true })}html=1;`;
    const line = edgeCell("ldv", app, itc, {
      relationType: "relAppToITC",
      style: actual.restyleRelationEdge(standard, { archimate: SERVING, hideLabel: true }),
    });
    const f = fakeIframe({ cells: [app, itc, line] });
    // The admin has cleared the mapping since the line was drawn.
    META.relationTypes = REL_TYPES.map((rt) =>
      rt.key === "relAppToITC" ? { ...rt, archimate_relationship: null } : rt,
    );
    renderEditor();
    await screen.findByText("Landscape");
    await runAction("Apply standard notation", "Apply");
    await waitFor(() => expect(shapes.applyDiagramNotation).toHaveBeenCalledTimes(1));
    runCall(f, 0);
    expect(styleTokens(line.style)).toEqual(styleTokens(standard));
  });

  it("a line it leaves alone shows its verb as drawn: a standard arrow keeps it on an ArchiMate diagram, a left-over ArchiMate line gets it back on a standard one", async () => {
    const app = cardCell("a-cell", { cardId: "app-1", cardType: "Application", name: "CRM" });
    const itc = cardCell("k-cell", { cardId: "itc-1", cardType: "ITComponent", name: "Server" });
    const ASSOCIATION = { relationship: "association", inverse: false } as const;
    // Its relation is gone and an association line cannot say which way it ran.
    const assoc = edgeCell("assoc", app, itc, {
      relationType: "relAppToITC",
      relationId: "r-gone",
      style: actual.relationEdgeStyle({ archimate: ASSOCIATION, hideLabel: true }),
    });
    stored = { xml: "", notation: "archimate" };
    relations = [];
    const f = fakeIframe({ cells: [app, itc, assoc] });
    renderEditor();
    await screen.findByText("Landscape");
    await runAction("Apply standard notation", "Apply");
    await waitFor(() => expect(shapes.applyDiagramNotation).toHaveBeenCalledTimes(1));
    runCall(f, 0);
    // Left as the association it is, but a standard diagram shows its verb.
    expect(actual.readEdgeArchimate(assoc.style)).toEqual({ relationship: "association" });
    expect(parts(assoc.style)).not.toContain("noLabel=1");
  });

  it("a standard arrow it cannot turn into an association keeps its verb on the ArchiMate diagram", async () => {
    const app = cardCell("a-cell", { cardId: "app-1", cardType: "Application", name: "CRM" });
    const itc = cardCell("k-cell", { cardId: "itc-1", cardType: "ITComponent", name: "Server" });
    const before = actual.relationEdgeStyle({ incoming: true });
    const line = edgeCell("ldv", app, itc, { relationType: "relAppToITC", style: before });
    META.relationTypes = REL_TYPES.map((rt) =>
      rt.key === "relAppToITC" ? { ...rt, archimate_relationship: "association" } : rt,
    );
    const f = fakeIframe({ cells: [app, itc, line] });
    renderEditor();
    await screen.findByText("Landscape");
    await runAction("Apply ArchiMate notation", "Apply");
    await waitFor(() => expect(shapes.applyDiagramNotation).toHaveBeenCalledTimes(1));
    runCall(f, 0);
    // Left as drawn (an association could not say which way it runs), verb kept.
    expect(line.style).toBe(before);
  });

  it("leaves a hand-styled line of an unmapped relation type alone in every direction, Update included", async () => {
    const app = cardCell("a-cell", { cardId: "app-1", cardType: "Application", name: "CRM" });
    const itc = cardCell("k-cell", { cardId: "itc-1", cardType: "ITComponent", name: "Server" });
    const hand = "edgeStyle=entityRelationEdgeStyle;strokeColor=#4a4a4a;endArrow=classic;startArrow=none;dashed=1;opacity=40;";
    const line = edgeCell("hand", app, itc, { relationType: "relUnmapped", relationId: "r-unmapped", style: hand });
    relations = [rel("r-unmapped", "relUnmapped", ["app-1", "Application"], ["itc-1", "ITComponent"])];
    stored = { xml: "", notation: "archimate" };
    const f = fakeIframe({ cells: [app, itc, line] });
    vi.mocked(shapes.scanSyncedRelationEdges).mockReturnValue([
      { edgeCellId: "hand", relationId: "r-unmapped", relationType: "relUnmapped", edgeLabel: "", sourceCardId: "app-1", targetCardId: "itc-1", sourceName: "?", targetName: "?" },
    ] as never);
    renderEditor();
    await screen.findByText("Landscape");
    await runAction("Update ArchiMate shapes and lines", "Update");
    await waitFor(() => expect(shapes.applyDiagramNotation).toHaveBeenCalledTimes(1));
    runCall(f, 0);
    expect(line.style).toBe(hand);
    await runAction("Apply standard notation", "Apply");
    await waitFor(() => expect(shapes.applyDiagramNotation).toHaveBeenCalledTimes(2));
    runCall(f, 1);
    expect(line.style).toBe(hand);
  });

  it("Update leaves cards and lines whose type is not in the loaded metamodel exactly as drawn", async () => {
    stored = { xml: "", notation: "archimate" };
    const stencil = (look: string) =>
      actual.buildCardCellData({ cardId: "x", cardType: "x", name: "x", color: "#0f7eb5", archimate: archimateCellLook(look), x: 0, y: 0 }).style;
    const app = cardCell("a-cell", { cardId: "app-1", cardType: "Application", name: "CRM", style: stencil("application-component") });
    // A Provider stencil: the Provider type is hidden, so the editor never loaded it.
    const hiddenCard = cardCell("p-cell", { cardId: "prov-1", cardType: "Provider", name: "Acme", style: stencil("business-actor") });
    // Loaded but mapped to nothing: goes back to the standard card, as before.
    const unmappedCard = cardCell("o-cell", { cardId: "org-1", cardType: "Organization", name: "HQ", style: stencil("business-actor") });
    const hiddenLine = edgeCell("hidden", app, hiddenCard, {
      relationType: "relHidden",
      relationId: "r-hidden",
      style: actual.relationEdgeStyle({ archimate: SERVING, hideLabel: true }),
    });
    // Drawn as serving earlier; its loaded type has no relationship now.
    const knownLine = edgeCell("known", app, unmappedCard, {
      relationType: "relUnmapped",
      relationId: "r-known",
      style: actual.relationEdgeStyle({ archimate: SERVING, hideLabel: true }),
    });
    relations = [
      rel("r-hidden", "relHidden", ["app-1", "Application"], ["prov-1", "Provider"]),
      rel("r-known", "relUnmapped", ["app-1", "Application"], ["org-1", "Organization"]),
    ];
    const f = fakeIframe({ cells: [app, hiddenCard, unmappedCard, hiddenLine, knownLine] });
    vi.mocked(shapes.scanSyncedRelationEdges).mockReturnValue(
      [hiddenLine, knownLine].map((c) => ({
        edgeCellId: c.id,
        relationId: c.value.getAttribute("relationId"),
        relationType: c.value.getAttribute("relationType"),
        edgeLabel: "",
        sourceCardId: c.source!.value.getAttribute("cardId"),
        targetCardId: c.target!.value.getAttribute("cardId"),
        sourceName: "?",
        targetName: "?",
      })) as never,
    );
    const before = { card: hiddenCard.style, line: hiddenLine.style };
    const lastResult = convertFor(f);
    renderEditor();
    await screen.findByText("Landscape");
    await runAction("Update ArchiMate shapes and lines", "Update");
    await waitFor(() => expect(shapes.applyDiagramNotation).toHaveBeenCalledTimes(1));
    const result = lastResult();
    expect(hiddenCard.style).toBe(before.card);
    expect(hiddenLine.style).toBe(before.line);
    // The known ones still convert in the same run, and only they are counted.
    expect(actual.isArchimateStyle(unmappedCard.style)).toBe(false);
    expect(actual.readEdgeArchimate(knownLine.style)).toBeUndefined();
    expect(result).toMatchObject({ converted: 1, edges: 1 });
    // The user is told what was left and why: the hidden-type card (whether it
    // needed redrawing cannot be told); the hidden-type line is already an
    // ArchiMate line on an ArchiMate diagram, so it is not "left".
    expect(
      await screen.findByText(
        "ArchiMate shapes and lines updated. Cards redrawn: 1 · Lines redrawn: 1. Left as drawn, because their type is hidden or their direction cannot be read: 1.",
      ),
    ).toBeInTheDocument();
  });

  it("to standard, redraws a line of a type the metamodel did not load from its own stamp; what it cannot read is left and counted", async () => {
    stored = { xml: "", notation: "archimate", hideRelationLabels: false };
    const stencil = (look: string) =>
      actual.buildCardCellData({ cardId: "x", cardType: "x", name: "x", color: "#0f7eb5", archimate: archimateCellLook(look), x: 0, y: 0 }).style;
    const app = cardCell("a-cell", { cardId: "app-1", cardType: "Application", name: "CRM" });
    const hiddenCard = cardCell("p-cell", { cardId: "prov-1", cardType: "Provider", name: "Acme", style: stencil("business-actor") });
    // Already a standard box: nothing would have been redrawn, so not counted.
    const hiddenBox = cardCell("q-cell", { cardId: "prov-2", cardType: "Provider", name: "Beta", style: "rounded=1;fillColor=#666666;" });
    const standard = actual.relationEdgeStyle({ incoming: true });
    // Synced, but GET /relations withholds a relation touching a hidden card
    // type, and no `reversed` stamp: only the stamp and the markers say how
    // it runs — serving has distinct ends, so that is enough.
    const synced = edgeCell("synced", hiddenCard, app, {
      relationType: "relHidden",
      relationId: "r-hidden",
      style: actual.restyleRelationEdge(standard, { incoming: true, archimate: SERVING, hideLabel: true }),
    });
    // An association says nothing about which way it runs: left. A Flow line's
    // marker sits where the standard arrow would, flow or direction alike.
    const assoc = edgeCell("assoc", app, hiddenCard, {
      relationType: "relHidden",
      relationId: "r-assoc",
      style: actual.relationEdgeStyle({ archimate: { relationship: "association" }, hideLabel: true }),
    });
    const flowLine = edgeCell("flowline", app, hiddenCard, {
      relationType: "relHidden",
      style: actual.relationEdgeStyle({ archimate: { relationship: "flow" }, hideLabel: true }),
    });
    relations = [];
    const f = fakeIframe({ cells: [app, hiddenCard, hiddenBox, synced, assoc, flowLine] });
    vi.mocked(shapes.scanSyncedRelationEdges).mockReturnValue([
      { edgeCellId: "synced", relationId: "r-hidden", relationType: "relHidden", edgeLabel: "", sourceCardId: "prov-1", targetCardId: "app-1", sourceName: "?", targetName: "?" },
      { edgeCellId: "assoc", relationId: "r-assoc", relationType: "relHidden", edgeLabel: "", sourceCardId: "app-1", targetCardId: "prov-1", sourceName: "?", targetName: "?" },
    ] as never);
    const before = { card: hiddenCard.style, box: hiddenBox.style, assoc: assoc.style, flow: flowLine.style };
    const lastResult = convertFor(f);
    renderEditor();
    await screen.findByText("Landscape");
    await runAction("Apply standard notation", "Apply");
    await waitFor(() => expect(shapes.applyDiagramNotation).toHaveBeenCalledTimes(1));
    const result = lastResult();
    // The standard arrow, its verb shown as this diagram shows verbs.
    expect(synced.style).toBe(standard);
    expect(flowLine.style).toBe(actual.restyleRelationEdge(before.flow, {}));
    expect(assoc.style).toBe(actual.withRelationLabelHidden(before.assoc, false));
    expect(hiddenCard.style).toBe(before.card);
    expect(hiddenBox.style).toBe(before.box);
    expect(result).toMatchObject({ converted: 0, edges: 2 });
    // The stencil card and the association.
    expect(
      await screen.findByText(
        "Standard notation applied. Cards redrawn: 0 · Lines redrawn: 2. Left as drawn, because their type is hidden or their direction cannot be read: 2.",
      ),
    ).toBeInTheDocument();
  });

  const endsOf = (style: string) => {
    const t = styleTokens(style);
    return [t.startArrow, t.endArrow];
  };

  it("to standard, redraws stamped Flow lines of a type the metamodel did not load with their heads where they were", async () => {
    stored = { xml: "", notation: "archimate", hideRelationLabels: false };
    const app = cardCell("a-cell", { cardId: "app-1", cardType: "Application", name: "CRM" });
    const itf = cardCell("i-cell", { cardId: "int-1", cardType: "Interface", name: "API" });
    const FLOW_AM = { relationship: "flow" } as const;
    const flows = (["forward", "reverse", "bidirectional"] as const).map((flow) =>
      edgeCell(`f-${flow}`, app, itf, {
        relationType: "relHidden",
        style: actual.relationEdgeStyle({ flow, archimate: FLOW_AM, hideLabel: true }),
      }),
    );
    relations = [];
    const f = fakeIframe({ cells: [app, itf, ...flows] });
    const lastResult = convertFor(f);
    renderEditor();
    await screen.findByText("Landscape");
    await runAction("Apply standard notation", "Apply");
    await waitFor(() => expect(shapes.applyDiagramNotation).toHaveBeenCalledTimes(1));
    expect(flows.map((c) => endsOf(c.style))).toEqual([
      ["none", "block"],
      ["block", "none"],
      ["block", "block"],
    ]);
    for (const c of flows) expect(actual.readEdgeArchimate(c.style)).toBeUndefined();
    expect(lastResult()).toMatchObject({ edges: 3 });
    expect(
      await screen.findByText("Standard notation applied. Cards redrawn: 0 · Lines redrawn: 3."),
    ).toBeInTheDocument();
  });

  it("goes back to standard with no relation types loaded at all (every one hidden)", async () => {
    stored = { xml: "", notation: "archimate", hideRelationLabels: false };
    META.relationTypes = [];
    const stencil = actual.buildCardCellData({ cardId: "x", cardType: "x", name: "x", color: "#0f7eb5", archimate: archimateCellLook("application-component"), x: 0, y: 0 }).style;
    const app = cardCell("a-cell", { cardId: "app-1", cardType: "Application", name: "CRM", style: stencil });
    const itc = cardCell("k-cell", { cardId: "itc-1", cardType: "ITComponent", name: "Server" });
    const line = edgeCell("served", app, itc, {
      relationType: "relAppToITC",
      style: actual.relationEdgeStyle({ incoming: true, archimate: SERVING, hideLabel: true }),
    });
    relations = [];
    const f = fakeIframe({ cells: [app, itc, line] });
    const lastResult = convertFor(f);
    renderEditor();
    await screen.findByText("Landscape");
    await runAction("Apply standard notation", "Apply");
    await waitFor(() => expect(shapes.applyDiagramNotation).toHaveBeenCalledTimes(1));
    expect(actual.isArchimateStyle(app.style)).toBe(false);
    expect(line.style).toBe(actual.relationEdgeStyle({ incoming: true }));
    expect(lastResult()).toMatchObject({ converted: 1, edges: 1 });
  });

  it("Update counts a stamped line it should have redrawn but whose direction it cannot read", async () => {
    stored = { xml: "", notation: "archimate" };
    const app = cardCell("a-cell", { cardId: "app-1", cardType: "Application", name: "CRM" });
    const itc = cardCell("k-cell", { cardId: "itc-1", cardType: "ITComponent", name: "Server" });
    // Drawn as an association; its type is mapped to serving now; no relation, no stamp of its way.
    const before = actual.relationEdgeStyle({ archimate: { relationship: "association" }, hideLabel: true });
    const line = edgeCell("assoc", app, itc, { relationType: "relAppToITC", style: before });
    relations = [];
    const f = fakeIframe({ cells: [app, itc, line] });
    convertFor(f);
    renderEditor();
    await screen.findByText("Landscape");
    await runAction("Update ArchiMate shapes and lines", "Update");
    await waitFor(() => expect(shapes.applyDiagramNotation).toHaveBeenCalledTimes(1));
    expect(line.style).toBe(before);
    expect(
      await screen.findByText(
        "ArchiMate shapes and lines updated. Cards redrawn: 2 · Lines redrawn: 0. Left as drawn, because their type is hidden or their direction cannot be read: 1.",
      ),
    ).toBeInTheDocument();
  });

  it("Apply ArchiMate counts the lines it leaves and says so", async () => {
    stored = { xml: "", notation: "standard" };
    const app = cardCell("a-cell", { cardId: "app-1", cardType: "Application", name: "CRM", style: actual.buildCardCellData({ cardId: "x", cardType: "x", name: "x", color: "#0f7eb5", x: 0, y: 0 }).style });
    const itc = cardCell("k-cell", { cardId: "itc-1", cardType: "ITComponent", name: "Server" });
    // A relation type the metamodel did not load: nothing to draw it as.
    const hidden = edgeCell("hidden", app, itc, { relationType: "relHidden", style: actual.relationEdgeStyle({}) });
    // Mapped to association, its way known only from its arrowhead: kept so it is not lost.
    META.relationTypes = REL_TYPES.map((rt) =>
      rt.key === "relAppToITC" ? { ...rt, archimate_relationship: "association" } : rt,
    );
    const unread = edgeCell("unread", app, itc, { relationType: "relAppToITC", style: actual.relationEdgeStyle({ incoming: true }) });
    relations = [];
    const before = { hidden: hidden.style, unread: unread.style };
    const f = fakeIframe({ cells: [app, itc, hidden, unread] });
    convertFor(f);
    renderEditor();
    await screen.findByText("Landscape");
    await runAction("Apply ArchiMate notation", "Apply");
    await waitFor(() => expect(shapes.applyDiagramNotation).toHaveBeenCalledTimes(1));
    expect(hidden.style).toBe(before.hidden);
    expect(unread.style).toBe(before.unread);
    expect(
      await screen.findByText(
        "ArchiMate notation applied. Cards redrawn: 2 · Lines redrawn: 0. Left as drawn, because their type is hidden or their direction cannot be read: 2.",
      ),
    ).toBeInTheDocument();
  });

  it("changes nothing and says so when the relations cannot be read", async () => {
    stored = { xml: "", notation: "archimate" };
    canvas(false);
    relationsFail = true;
    renderEditor();
    await screen.findByText("Landscape");
    await applyNotation("Apply standard notation");
    expect(
      await screen.findByText("Could not load the cards on this diagram. Nothing was changed."),
    ).toBeInTheDocument();
    expect(shapes.applyDiagramNotation).not.toHaveBeenCalled();
    expect(await saveAndReadPayload()).toMatchObject({ notation: "archimate" });
  });
});

/* ------------------------------------------------------------------ */
/*  Which way a line runs, and which lines are counted as left         */
/* ------------------------------------------------------------------ */

describe("apply notation — how each line's direction is read", () => {
  const app = () => cardCell("a-cell", { cardId: "app-1", cardType: "Application", name: "CRM" });
  const itc = () => cardCell("k-cell", { cardId: "itc-1", cardType: "ITComponent", name: "Server" });
  const SERVING_F = { relationship: "serving", inverse: false } as const;

  /** Run a More-menu notation action, with the REAL conversion on `f`. */
  async function run(f: ReturnType<typeof fakeIframe>, entry: string, button: "Apply" | "Update") {
    vi.mocked(shapes.applyDiagramNotation).mockImplementation((_frame, target, resolve, opts) =>
      actual.applyDiagramNotation(f.iframe, target, resolve, opts),
    );
    renderEditor();
    await screen.findByText("Landscape");
    fireEvent.click(within(await openMoreMenu()).getByText(entry));
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: button }));
    await waitFor(() => expect(shapes.applyDiagramNotation).toHaveBeenCalledTimes(1));
  }
  const synced = (c: FakeCell) => ({
    edgeCellId: c.id,
    relationId: c.value.getAttribute("relationId"),
    relationType: c.value.getAttribute("relationType"),
    edgeLabel: "",
    sourceCardId: c.source!.value.getAttribute("cardId"),
    targetCardId: c.target!.value.getAttribute("cardId"),
    sourceName: "?",
    targetName: "?",
  });
  const withMarker = (style: string, key: "startArrow" | "endArrow") =>
    style.replace(new RegExp(`${key}=[^;]*`), `${key}=oval`);

  it("Update counts a line it cannot read only when the drawing it wants differs from the one it has", async () => {
    stored = { xml: "", notation: "archimate" };
    META.relationTypes = REL_TYPES.map((rt) =>
      rt.key === "relAppToITC" ? { ...rt, archimate_relationship: "serving", archimate_inverse: false } : rt,
    );
    const a = app();
    const k = itc();
    // Drawn as the mapping wants, its arrowhead changed by hand: not counted.
    const same = edgeCell("same", a, k, {
      relationType: "relAppToITC",
      style: withMarker(actual.relationEdgeStyle({ archimate: SERVING_F, hideLabel: true }), "endArrow"),
    });
    // The same, its other arrowhead changed: not counted either.
    const same2 = edgeCell("same2", a, k, {
      relationType: "relAppToITC",
      style: withMarker(actual.relationEdgeStyle({ archimate: SERVING_F, hideLabel: true }), "startArrow"),
    });
    // Drawn inverse; the mapping is no longer inverse: counted.
    const inverse = edgeCell("inverse", a, k, {
      relationType: "relAppToITC",
      style: withMarker(actual.relationEdgeStyle({ archimate: SERVING, hideLabel: true }), "startArrow"),
    });
    // Drawn as another relationship (with the same inverse flag): counted.
    const other = edgeCell("other", a, k, {
      relationType: "relAppToITC",
      style: actual.relationEdgeStyle({ archimate: { relationship: "association" }, hideLabel: true }),
    });
    const before = [same.style, same2.style, inverse.style, other.style];
    const f = fakeIframe({ cells: [a, k, same, same2, inverse, other] });
    await run(f, "Update ArchiMate shapes and lines", "Update");
    expect([same.style, same2.style, inverse.style, other.style]).toEqual(before);
    expect(
      await screen.findByText(
        "ArchiMate shapes and lines updated. Cards redrawn: 2 · Lines redrawn: 0. Left as drawn, because their type is hidden or their direction cannot be read: 2.",
      ),
    ).toBeInTheDocument();
  });

  it("reads a lone arrowhead as a possible flow only for a relation type that declares one", async () => {
    META.relationTypes = REL_TYPES.map((rt) =>
      rt.key === "relAppToInterface"
        ? // Keeps its flowDirection attribute, now drawn as serving.
          { ...rt, archimate_relationship: "serving", archimate_inverse: false }
        : rt.key === "relAppToITC"
          ? { ...rt, attributes_schema: [{ key: "criticality", type: "single_select" }] }
          : rt,
    );
    const a = app();
    const k = itc();
    const i = cardCell("i-cell", { cardId: "int-1", cardType: "Interface", name: "API" });
    const ldv = `${actual.relationEdgeStyle({ orthogonal: true })}html=1;`;
    const flowTyped = edgeCell("flowTyped", a, i, { relationType: "relAppToInterface", style: ldv });
    const plain = edgeCell("plain", a, k, { relationType: "relAppToITC", style: ldv });
    const f = fakeIframe({ cells: [a, k, i, flowTyped, plain] });
    await run(f, "Apply ArchiMate notation", "Apply");
    // A consumer drawn forward or a relation drawn against the line: cannot tell.
    expect(flowTyped.style).toBe(ldv);
    // An attribute that is not a flow says nothing about the arrowhead.
    expect(plain.style).toBe(actual.restyleRelationEdge(ldv, { incoming: false, archimate: SERVING, hideLabel: true }));
    expect(
      await screen.findByText(
        "ArchiMate notation applied. Cards redrawn: 3 · Lines redrawn: 1. Left as drawn, because their type is hidden or their direction cannot be read: 1.",
      ),
    ).toBeInTheDocument();
  });

  it("draws a pending line that runs the relation's own way with the target at its end", async () => {
    const a = app();
    const k = itc();
    const line = edgeCell("p", a, k, { relationType: "relAppToITC", pending: true, style: actual.relationEdgeStyle({ pending: true }) });
    const f = fakeIframe({ cells: [a, k, line] });
    await run(f, "Apply ArchiMate notation", "Apply");
    expect(line.style).toBe(actual.relationEdgeStyle({ pending: true, archimate: SERVING, hideLabel: true }));
  });

  it("reads a synced line whose relation is gone from its reversed stamp", async () => {
    const a = app();
    const k = itc();
    const before = "edgeStyle=entityRelationEdgeStyle;strokeColor=#4a4a4a;startArrow=none;endArrow=none;";
    const line = edgeCell("g", a, k, { relationType: "relAppToITC", relationId: "r-gone", reversed: true, style: before });
    vi.mocked(shapes.scanSyncedRelationEdges).mockReturnValue([synced(line)] as never);
    relations = [];
    const f = fakeIframe({ cells: [a, k, line] });
    await run(f, "Apply ArchiMate notation", "Apply");
    expect(line.style).toBe(actual.restyleRelationEdge(before, { incoming: true, archimate: SERVING, hideLabel: true }));
  });

  it("reads a synced line's direction from its relation, on the relation type's axis", async () => {
    // Listed after another type, so only a lookup by key finds it.
    META.relationTypes = [REL_TYPES[1], REL_TYPES[0], REL_TYPES[2]];
    const a = app();
    const k = itc();
    // No arrowhead to read: only the relation can say.
    const before = "edgeStyle=entityRelationEdgeStyle;strokeColor=#4a4a4a;startArrow=none;endArrow=none;";
    const line = edgeCell("s", a, k, { relationType: "relAppToITC", relationId: "r1", style: before });
    vi.mocked(shapes.scanSyncedRelationEdges).mockReturnValue([synced(line)] as never);
    // Stored against its type (IT Component → Application): drawn App → ITC it runs the type's way.
    relations = [rel("r1", "relAppToITC", ["itc-1", "ITComponent"], ["app-1", "Application"])];
    const f = fakeIframe({ cells: [a, k, line] });
    await run(f, "Apply ArchiMate notation", "Apply");
    expect(line.style).toBe(actual.restyleRelationEdge(before, { incoming: false, archimate: SERVING, hideLabel: true }));
    expect(
      await screen.findByText("ArchiMate notation applied. Cards redrawn: 2 · Lines redrawn: 1."),
    ).toBeInTheDocument();
  });

  it("reads a relation that comes back without its endpoint cards", async () => {
    const a = app();
    const k = itc();
    const before = "edgeStyle=entityRelationEdgeStyle;strokeColor=#4a4a4a;startArrow=none;endArrow=none;";
    const line = edgeCell("s", a, k, { relationType: "relAppToITC", relationId: "r1", style: before });
    vi.mocked(shapes.scanSyncedRelationEdges).mockReturnValue([synced(line)] as never);
    relations = [{ id: "r1", type: "relAppToITC", source_id: "itc-1", target_id: "app-1" }] as never;
    const f = fakeIframe({ cells: [a, k, line] });
    await run(f, "Apply ArchiMate notation", "Apply");
    // Without the endpoint types it is read on the relation's own axis: drawn against it.
    expect(line.style).toBe(actual.restyleRelationEdge(before, { incoming: true, archimate: SERVING, hideLabel: true }));
  });
});

describe("accepting a moved flow arrow keeps the right line's look", () => {
  const flowEdge = {
    edgeCellId: "e-flow",
    relationId: "r-flow",
    relationType: "relAppToInterface",
    edgeLabel: "",
    sourceCardId: "app-1",
    targetCardId: "int-1",
    sourceName: "CRM",
    targetName: "API",
    flowDirection: "forward",
  };
  const otherEdge = {
    edgeCellId: "e-other",
    relationId: "r-other",
    relationType: "relUnmapped",
    edgeLabel: "",
    sourceCardId: "app-1",
    targetCardId: "itc-1",
    sourceName: "CRM",
    targetName: "Server",
  };

  async function staleFlow() {
    stored = { xml: "", notation: "archimate" };
    relations = [
      rel("r-flow", "relAppToInterface", ["app-1", "Application"], ["int-1", "Interface"], { flowDirection: "reverse" }),
      rel("r-other", "relUnmapped", ["app-1", "Application"], ["itc-1", "ITComponent"]),
    ];
    vi.mocked(shapes.scanSyncedRelationEdges).mockReturnValue([otherEdge, flowEdge] as never);
    renderEditor();
    await screen.findByText("Landscape");
    fireEvent.click(screen.getByText("check-updates"));
    await waitFor(() => expect(screen.getByTestId("stale-count")).toHaveTextContent("1"));
  }

  it("styles the edge the stale item names, not the first synced edge", async () => {
    await staleFlow();
    fireEvent.click(screen.getByText("accept-flow"));
    const call = vi.mocked(shapes.applyEdgeFlowDirection).mock.calls[0];
    expect(call.slice(1)).toEqual(["e-flow", "reverse", false, true, FLOW]);
  });

  it("moves the arrow as a standard line when the edge has left the canvas scan", async () => {
    await staleFlow();
    vi.mocked(shapes.scanSyncedRelationEdges).mockReturnValue([]);
    fireEvent.click(screen.getByText("accept-flow"));
    const call = vi.mocked(shapes.applyEdgeFlowDirection).mock.calls[0];
    expect(call.slice(1)).toEqual(["e-flow", "reverse", false, false, undefined]);
  });
});
