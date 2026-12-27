/**
 * DiagramEditor — per-diagram notation. DrawIO never loads in jsdom, so every
 * `drawio-shapes` helper is a spy (as in `DiagramEditor.colours.test.tsx`) and
 * each test drives the editor through the callbacks DrawIO and the dialogs
 * would, asserting what reached the graph helpers and the API.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useNavigate } from "react-router";
import type { CardType } from "@/types";

vi.mock("@/api/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/api/client")>()),
  api: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}));

const { TYPES } = vi.hoisted(() => ({
  TYPES: [
    {
      key: "Application",
      label: "Application",
      icon: "apps",
      color: "#0f7eb5",
      sort_order: 1,
      fields_schema: [],
      archimate_element: "application-component",
    },
    {
      key: "ITComponent",
      label: "IT Component",
      icon: "dns",
      color: "#d29270",
      sort_order: 2,
      fields_schema: [],
      archimate_element: "node",
      subtypes: [{ key: "saas", label: "SaaS", archimate_element: "technology-service" }],
    },
    { key: "Provider", label: "Provider", icon: "store", color: "#666666", sort_order: 3, fields_schema: [] },
  ],
}));
/** What the metamodel hook holds; a test can leave either list empty
 *  (still loading, or its fetch failed — the editor cannot tell, and need not). */
const { MM, REL_TYPES } = vi.hoisted(() => ({
  MM: { noTypes: false, noRelationTypes: false, loading: false },
  REL_TYPES: [
    { key: "relAppToITC", label: "uses", source_type_key: "Application", target_type_key: "ITComponent", attributes_schema: [] },
  ],
}));
vi.mock("@/hooks/useMetamodel", () => ({
  useMetamodel: () => ({
    types: MM.noTypes ? [] : TYPES,
    relationTypes: MM.noRelationTypes ? [] : REL_TYPES,
    loading: MM.loading,
  }),
}));

vi.mock("./drawio-shapes", async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();
  return Object.fromEntries(
    Object.entries(actual).map(([k, v]) => [k, typeof v === "function" ? vi.fn() : v]),
  );
});
vi.mock("./cardLogoImage", () => ({ composeCardLogoImage: vi.fn(async () => undefined) }));
vi.mock("./groupMemory", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./groupMemory")>();
  return { ...actual, forgetChildStyles: vi.fn(actual.forgetChildStyles), applyMemory: vi.fn(actual.applyMemory) };
});

const { stub } = vi.hoisted(() => ({
  stub: (name: string) => ({ default: () => <div data-testid={name} /> }),
}));
vi.mock("@/components/CardDetailSidePanel", () => stub("side"));
vi.mock("./ColorBySelector", () => stub("color-by"));
vi.mock("@/components/cardDisplay/ShowOnCardSelector", () => stub("show-on-card"));
vi.mock("./RelationPickerDialog", () => stub("rel-picker"));
vi.mock("./DiagramSyncPanel", () => ({
  default: ({ onSyncFS }: { onSyncFS: (cellId: string) => void }) => (
    <div data-testid="sync">
      <button onClick={() => onSyncFS("p-cell")}>sync-fs</button>
    </div>
  ),
}));
vi.mock("./InsertCardsDialog", () => ({
  default: ({ onInsert }: { onInsert: (cards: unknown[], types: Map<string, CardType>) => void }) => (
    <button
      onClick={() =>
        onInsert(
          [
            { id: "itc-1", name: "Salesforce", type: "ITComponent", subtype: "saas" },
            { id: "itc-2", name: "Server", type: "ITComponent", subtype: null },
            { id: "prov-1", name: "Acme", type: "Provider" },
          ],
          new Map([
            ["itc-1", TYPES[1] as unknown as CardType],
            ["itc-2", TYPES[1] as unknown as CardType],
            ["prov-1", TYPES[2] as unknown as CardType],
          ]),
        )
      }
    >
      insert-cards
    </button>
  ),
}));
vi.mock("./CreateOnDiagramDialog", () => ({
  default: ({ onCreate }: { onCreate: (d: { type: string; name: string }) => void }) => (
    <button onClick={() => onCreate({ type: "Application", name: "New app" })}>create-app</button>
  ),
}));
vi.mock("./ExpandMenu", () => ({
  default: ({ target, onPick }: { target: unknown; onPick: (p: unknown, t: unknown) => void }) =>
    target ? (
      <>
        <button
          onClick={() =>
            onPick({ mode: "show", entries: [{ relation_type_key: "rel", direction: "outgoing" }] }, target)
          }
        >
          pick-show
        </button>
        <button
          onClick={() =>
            onPick(
              { mode: "drill_down", children: [{ id: "itc-7", name: "Child", type: "ITComponent" }] },
              target,
            )
          }
        >
          pick-drill
        </button>
      </>
    ) : null,
}));

import { api } from "@/api/client";
import { AuthProvider } from "@/hooks/AuthContext";
import type { User } from "@/types";
import * as shapes from "./drawio-shapes";
import { applyMemory, forgetChildStyles } from "./groupMemory";
import { archimateCellLook } from "./notation";
import DiagramEditor from "./DiagramEditor";

const admin = {
  id: "u1",
  email: "a@x",
  display_name: "Admin",
  permissions: { "*": true },
  ui_preferences: { diagram_libraries: ["general", "uml"] },
} as unknown as User;

const SCAN = {
  pendingCards: [],
  pendingRels: [],
  syncedFS: [
    { cellId: "k-cell", cardId: "itc-1", type: "ITComponent", name: "Salesforce" },
    { cellId: "a-cell", cardId: "app-1", type: "Application", name: "CRM" },
  ],
  syncedChildren: [],
};

let stored: Record<string, unknown> = {};

/** A one-page diagram file as DrawIO saves it, with one labelled shape. */
const filePage = (label: string) =>
  `<mxfile><diagram id="p1" name="Page-1"><mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/>` +
  `<mxCell id="s" value="${label}" vertex="1" parent="1"/></root></mxGraphModel></diagram></mxfile>`;

function editorTreeForRerender() {
  return (
    <MemoryRouter initialEntries={["/diagrams/d1/edit"]}>
      <AuthProvider user={admin} refreshUser={async () => {}}>
        <Routes>
          <Route path="/diagrams/:id/edit" element={<DiagramEditor />} />
        </Routes>
      </AuthProvider>
    </MemoryRouter>
  );
}

function renderEditor() {
  return render(editorTreeForRerender());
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

/** DrawIO's save: `save` with the XML, then the SVG `export` that carries the thumbnail. */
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

beforeEach(() => {
  MM.noTypes = false;
  MM.noRelationTypes = false;
  MM.loading = false;
  stored = { xml: "" };
  vi.mocked(api.get).mockImplementation(async (path: string) => {
    if (path === "/diagrams/d1") return { id: "d1", name: "Landscape", type: "free", data: stored };
    if (path.startsWith("/cards?ids=")) {
      return {
        items: [
          { id: "itc-1", name: "Salesforce", type: "ITComponent", subtype: "saas" },
          { id: "app-1", name: "CRM", type: "Application", subtype: null },
        ],
      };
    }
    if (path.startsWith("/relations?")) return [];
    return [];
  });
  vi.mocked(api.patch).mockResolvedValue({});
  vi.mocked(shapes.scanDiagramItems).mockReturnValue(SCAN as never);
  // The apply action reads the synced relation edges too (relation lines).
  vi.mocked(shapes.scanSyncedRelationEdges).mockReturnValue([]);
  vi.mocked(shapes.applyViewToGraph).mockReturnValue({ restored: 0, painted: 0 } as never);
  vi.mocked(shapes.readCardCellBoxes).mockReturnValue([]);
  vi.mocked(shapes.applyDiagramNotation).mockReturnValue({ converted: 2, unchanged: 0, skipped: 0, edges: 0 });
  vi.mocked(shapes.insertCardIntoGraph).mockReturnValue(true);
  vi.mocked(shapes.buildCardCellData).mockImplementation((o) => ({ ...o, cellId: `cell-${o.cardId}` }) as never);
});
afterEach(() => vi.clearAllMocks());

describe("DiagramEditor notation", () => {
  it("reads a diagram without a stored notation as standard", async () => {
    renderEditor();
    await screen.findByText("Landscape");
    fireEvent.click(screen.getByText("create-app"));
    const opts = vi.mocked(shapes.insertPendingCard).mock.calls[0][1];
    expect(opts.archimate).toBeUndefined();
    expect(opts.color).toBe("#0f7eb5");
    expect(await saveAndReadPayload()).toMatchObject({ notation: "standard" });
  });

  it("loads ArchiMate notation from the diagram and saves it back", async () => {
    stored = { xml: "", notation: "archimate", view: { kind: "card_type" } };
    renderEditor();
    await screen.findByText("Landscape");
    fireEvent.click(screen.getByText("create-app"));
    expect(vi.mocked(shapes.insertPendingCard).mock.calls[0][1].archimate).toEqual(
      archimateCellLook("application-component"),
    );
    expect(await saveAndReadPayload()).toMatchObject({ notation: "archimate" });
  });

  it("inserts picked cards as their element, a subtype's own element first, unmapped types as today", async () => {
    stored = { xml: "", notation: "archimate" };
    renderEditor();
    await screen.findByText("Landscape");
    fireEvent.click(screen.getByText("insert-cards"));
    const calls = vi.mocked(shapes.buildCardCellData).mock.calls.map((c) => c[0]);
    expect(calls.map((o) => [o.cardId, o.archimate])).toEqual([
      ["itc-1", archimateCellLook("technology-service")],
      ["itc-2", archimateCellLook("node")],
      ["prov-1", undefined],
    ]);
    // The unmapped Provider keeps its house colour and icon.
    expect(calls[2]).toMatchObject({ color: "#666666", icon: "store" });
  });

  it("asks before applying ArchiMate notation and does nothing on cancel", async () => {
    renderEditor();
    await screen.findByText("Landscape");
    fireEvent.click(within(await openMoreMenu()).getByText("Apply ArchiMate notation"));
    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent("Fills chosen by hand on those cards and card logos are replaced");
    expect(dialog).toHaveTextContent("undo this in one step");
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(shapes.applyDiagramNotation).not.toHaveBeenCalled();
    expect(await saveAndReadPayload()).toMatchObject({ notation: "standard" });
  });

  it("applies ArchiMate notation with each card's subtype, forgets remembered child styles and saves the notation", async () => {
    vi.mocked(shapes.expandCardGroupAt).mockReturnValue([]);
    vi.mocked(api.get).mockImplementation(async (path: string) => {
      if (path === "/diagrams/d1") return { id: "d1", name: "Landscape", type: "free", data: stored };
      if (path.startsWith("/cards?ids=")) {
        return { items: [{ id: "itc-1", name: "Salesforce", type: "ITComponent", subtype: "saas" }] };
      }
      if (path.startsWith("/relations?")) {
        return [
          {
            id: "r1",
            type: "rel",
            source_id: "itc-1",
            target_id: "x1",
            source: { id: "itc-1", name: "Salesforce", type: "ITComponent" },
            target: { id: "x1", name: "X", type: "Application" },
          },
        ];
      }
      return [];
    });
    renderEditor();
    await screen.findByText("Landscape");

    // An expansion gives the group a memory.
    fireEvent.click(screen.getByText("insert-cards"));
    const chevron = vi.mocked(shapes.addChevronOverlay).mock.calls[0][2];
    act(() => chevron({ x: 0, y: 0 }));
    fireEvent.click(await screen.findByText("pick-show"));
    await waitFor(() => expect(shapes.expandCardGroupAt).toHaveBeenCalledTimes(1));

    fireEvent.click(within(await openMoreMenu()).getByText("Apply ArchiMate notation"));
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Apply" }));
    await waitFor(() => expect(shapes.applyDiagramNotation).toHaveBeenCalledTimes(1));
    const [, target, resolve] = vi.mocked(shapes.applyDiagramNotation).mock.calls[0];
    expect(target).toBe("archimate");
    expect(resolve({ cardId: "itc-1", cardType: "ITComponent" }).archimate).toEqual(
      archimateCellLook("technology-service"),
    );
    expect(resolve({ cardId: "other", cardType: "ITComponent" }).archimate).toEqual(archimateCellLook("node"));
    expect(resolve({ cardId: "p", cardType: "Provider" })).toEqual({ color: "#666666", icon: "store" });
    expect(
      await screen.findByText("ArchiMate notation applied. Cards redrawn: 2 · Lines redrawn: 0."),
    ).toBeInTheDocument();

    // The group's remembered child styles are dropped, and the next expansion uses that memory.
    expect(forgetChildStyles).toHaveBeenCalledTimes(1);
    const forgotten = vi.mocked(forgetChildStyles).mock.results[0].value;
    fireEvent.click(screen.getByText("pick-show"));
    await waitFor(() => expect(shapes.expandCardGroupAt).toHaveBeenCalledTimes(2));
    expect(vi.mocked(applyMemory).mock.calls.at(-1)![1]).toBe(forgotten);
    // …and the children of that next expansion are drawn as elements.
    const children = vi.mocked(shapes.expandCardGroupAt).mock.calls[1][2];
    expect(children[0].archimate).toEqual(archimateCellLook("application-component"));

    expect(await saveAndReadPayload()).toMatchObject({ notation: "archimate" });
  });

  it("changes nothing when the cards cannot be read", async () => {
    vi.mocked(api.get).mockImplementation(async (path: string) => {
      if (path === "/diagrams/d1") return { id: "d1", name: "Landscape", type: "free", data: stored };
      if (path.startsWith("/cards?ids=")) throw new Error("boom");
      return [];
    });
    renderEditor();
    await screen.findByText("Landscape");
    fireEvent.click(within(await openMoreMenu()).getByText("Apply ArchiMate notation"));
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Apply" }));
    expect(await screen.findByText("Could not load the cards on this diagram. Nothing was changed.")).toBeInTheDocument();
    expect(shapes.applyDiagramNotation).not.toHaveBeenCalled();
  });

  it("offers standard notation back on an ArchiMate diagram and disables card-type icons there", async () => {
    stored = { xml: "", notation: "archimate" };
    renderEditor();
    await screen.findByText("Landscape");
    const menu = await openMoreMenu();
    expect(within(menu).getByText("Apply card-type icons").closest("li")).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(within(menu).getByText("Apply standard notation"));
    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent("Apply standard notation?");
    fireEvent.click(within(dialog).getByRole("button", { name: "Apply" }));
    await waitFor(() => expect(shapes.applyDiagramNotation).toHaveBeenCalledTimes(1));
    expect(vi.mocked(shapes.applyDiagramNotation).mock.calls[0][1]).toBe("standard");
    expect(
      await screen.findByText("Standard notation applied. Cards redrawn: 2 · Lines redrawn: 0."),
    ).toBeInTheDocument();
    expect(await saveAndReadPayload()).toMatchObject({ notation: "standard" });
  });

  it("re-applies ArchiMate notation on an ArchiMate diagram, with a confirm that fits a re-apply", async () => {
    stored = { xml: "", notation: "archimate" };
    // An update that only redrew lines must say so.
    vi.mocked(shapes.applyDiagramNotation).mockReturnValue({ converted: 0, unchanged: 2, skipped: 0, edges: 12 });
    renderEditor();
    await screen.findByText("Landscape");
    fireEvent.click(within(await openMoreMenu()).getByText("Update ArchiMate shapes and lines"));
    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent("Update ArchiMate shapes and lines?");
    expect(dialog).toHaveTextContent("current ArchiMate® mapping");
    fireEvent.click(within(dialog).getByRole("button", { name: "Update" }));
    await waitFor(() => expect(shapes.applyDiagramNotation).toHaveBeenCalledTimes(1));
    expect(vi.mocked(shapes.applyDiagramNotation).mock.calls[0][1]).toBe("archimate");
    expect(
      await screen.findByText("ArchiMate shapes and lines updated. Cards redrawn: 0 · Lines redrawn: 12."),
    ).toBeInTheDocument();
    expect(await saveAndReadPayload()).toMatchObject({ notation: "archimate" });
  });

  it("does not offer the ArchiMate update on a standard diagram", async () => {
    renderEditor();
    await screen.findByText("Landscape");
    expect(within(await openMoreMenu()).queryByText("Update ArchiMate shapes and lines")).toBeNull();
  });

  describe("the More actions menu works from the keyboard", () => {
    const items = (menu: HTMLElement) => Array.from(menu.children) as HTMLElement[];

    it("has only menu items as direct children, in both notations", async () => {
      for (const notation of ["standard", "archimate"]) {
        stored = { xml: "", notation };
        const view = renderEditor();
        await screen.findByText("Landscape");
        const menu = await openMoreMenu();
        for (const child of items(menu)) {
          expect(child.tagName).toBe("LI");
          expect(child).toHaveAttribute("role", "menuitem");
        }
        view.unmount();
      }
    });

    it("focuses the first item on open, moves with the arrows and activates with Enter (standard)", async () => {
      renderEditor();
      await screen.findByText("Landscape");
      const menu = await openMoreMenu();
      const [icons, applyArchimate] = items(menu);
      await waitFor(() => expect(document.activeElement).toBe(icons));
      expect(icons).toHaveTextContent("Apply card-type icons");
      fireEvent.keyDown(icons, { key: "ArrowDown" });
      expect(document.activeElement).toBe(applyArchimate);
      fireEvent.keyDown(applyArchimate, { key: "ArrowUp" });
      expect(document.activeElement).toBe(icons);
      fireEvent.keyDown(icons, { key: "Enter" });
      expect(shapes.applyCardTypeIcons).toHaveBeenCalledTimes(1);
    });

    it("skips the disabled icons item and explains it inside the item (ArchiMate)", async () => {
      stored = { xml: "", notation: "archimate" };
      renderEditor();
      await screen.findByText("Landscape");
      const menu = await openMoreMenu();
      const [icons, update] = items(menu);
      expect(icons).toHaveAttribute("aria-disabled", "true");
      expect(icons).toHaveTextContent("the element shape says what each card is");
      await waitFor(() => expect(document.activeElement).toBe(update));
      const labels = items(menu).at(-1)!;
      expect(labels).toHaveTextContent("applies to the lines that are not drawn as ArchiMate relationships");
      fireEvent.keyDown(update, { key: "Enter" });
      expect(await screen.findByRole("dialog")).toHaveTextContent("Update ArchiMate shapes and lines?");
    });
  });

  it("keeps card-type icons available in standard notation", async () => {
    renderEditor();
    await screen.findByText("Landscape");
    const menu = await openMoreMenu();
    expect(within(menu).getByText("Apply card-type icons").closest("li")).not.toHaveAttribute("aria-disabled");
    expect(within(menu).getByText("Apply ArchiMate notation")).toBeInTheDocument();
  });
});

describe("DiagramEditor notation actions need the metamodel", () => {
  const item = (menu: HTMLElement, text: string) => within(menu).getByText(text).closest("li")!;

  const LOADING = "Available once the card and relation types have loaded.";
  const FAILED = "The card and relation types could not be loaded. Reload the page to try again.";
  it.each([
    ["while it loads", { loading: true, noTypes: true, noRelationTypes: true }, LOADING],
    ["once a load ended with no card types (it failed)", { loading: false, noTypes: true, noRelationTypes: true }, FAILED],
  ])("disables every notation entry %s, and says why", async (_when, state, hint) => {
    for (const notation of ["standard", "archimate"]) {
      Object.assign(MM, state);
      stored = { xml: "", notation };
      const view = renderEditor();
      await screen.findByText("Landscape");
      const menu = await openMoreMenu();
      const entries =
        notation === "archimate"
          ? ["Update ArchiMate shapes and lines", "Apply standard notation"]
          : ["Apply ArchiMate notation"];
      for (const text of entries) {
        expect(item(menu, text)).toHaveAttribute("aria-disabled", "true");
        expect(item(menu, text)).toHaveTextContent(hint);
      }
      for (const child of Array.from(menu.children)) expect(child.tagName).toBe("LI");
      view.unmount();
    }
  });

  it("does not need relation types: with every one hidden the entries stay available", async () => {
    MM.noRelationTypes = true;
    stored = { xml: "", notation: "archimate" };
    renderEditor();
    await screen.findByText("Landscape");
    const menu = await openMoreMenu();
    for (const text of ["Update ArchiMate shapes and lines", "Apply standard notation"]) {
      expect(item(menu, text)).not.toHaveAttribute("aria-disabled");
      expect(item(menu, text)).not.toHaveTextContent(LOADING);
    }
  });

  it("enables them once both lists are there", async () => {
    stored = { xml: "", notation: "archimate" };
    renderEditor();
    await screen.findByText("Landscape");
    const menu = await openMoreMenu();
    for (const text of ["Update ArchiMate shapes and lines", "Apply standard notation"]) {
      expect(item(menu, text)).not.toHaveAttribute("aria-disabled");
    }
  });

  it("refuses to redraw anything when the metamodel is gone by the time the user confirms", async () => {
    stored = { xml: "", notation: "archimate" };
    const view = renderEditor();
    await screen.findByText("Landscape");
    fireEvent.click(within(await openMoreMenu()).getByText("Update ArchiMate shapes and lines"));
    const dialog = await screen.findByRole("dialog");
    MM.noTypes = true;
    view.rerender(editorTreeForRerender());
    fireEvent.click(within(dialog).getByRole("button", { name: "Update" }));
    expect(
      await screen.findByText("The card and relation types are not loaded. Nothing was changed."),
    ).toBeInTheDocument();
    expect(shapes.applyDiagramNotation).not.toHaveBeenCalled();
    expect(await saveAndReadPayload()).toMatchObject({ notation: "archimate" });
  });
});

describe("DiagramEditor local draft keeps its notation", () => {
  const KEY = "turbo-ea-diagram-draft-d1";
  beforeEach(() => {
    for (const fn of [
      shapes.extractCardCellIdsFromXml,
      shapes.extractEdgeRelationsFromXml,
      shapes.collectExistingCardCellIds,
      shapes.collectExistingEdgeRelations,
    ]) {
      vi.mocked(fn).mockReturnValue([] as never);
    }
  });
  afterEach(() => {
    localStorage.removeItem(KEY);
    vi.useRealTimers();
  });

  async function restoreDraft(draft: Record<string, unknown>) {
    localStorage.setItem(KEY, JSON.stringify({ xml: filePage("draft"), savedAt: "2026-11-30T10:00:00Z", ...draft }));
    renderEditor();
    fireEvent.click(await screen.findByRole("button", { name: "Restore" }));
    expect(await screen.findByText("Unsaved draft restored")).toBeInTheDocument();
  }

  it("writes the diagram's notation into the autosaved draft", async () => {
    stored = { xml: "", notation: "archimate" };
    vi.useFakeTimers({ shouldAdvanceTime: true });
    renderEditor();
    await screen.findByText("Landscape");
    const frame = document.querySelector("iframe")!;
    Object.defineProperty(frame, "contentWindow", {
      value: {
        __turboUi: { editor: { modified: true }, getFileData: () => filePage("canvas") },
        postMessage: vi.fn(),
      },
      configurable: true,
    });
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(JSON.parse(localStorage.getItem(KEY)!)).toMatchObject({ xml: filePage("canvas"), notation: "archimate" });
  });

  it("restores a draft's notation with its XML: new cards and the save follow it", async () => {
    stored = { xml: filePage("server") };
    await restoreDraft({ notation: "archimate" });
    fireEvent.click(screen.getByText("create-app"));
    expect(vi.mocked(shapes.insertPendingCard).mock.calls[0][1].archimate).toEqual(
      archimateCellLook("application-component"),
    );
    expect(await saveAndReadPayload()).toMatchObject({ notation: "archimate" });
  });

  it("restores a draft taken back to standard on an ArchiMate diagram", async () => {
    stored = { xml: filePage("server"), notation: "archimate" };
    await restoreDraft({ notation: "standard" });
    expect(await saveAndReadPayload()).toMatchObject({ notation: "standard" });
  });

  it("restores an older draft without a notation as before: the diagram's own", async () => {
    stored = { xml: filePage("server"), notation: "archimate" };
    await restoreDraft({});
    expect(await saveAndReadPayload()).toMatchObject({ notation: "archimate" });
  });

  it("offers a draft whose only change is the notation", async () => {
    stored = { xml: filePage("same") };
    await restoreDraft({ xml: filePage("same"), notation: "archimate" });
    expect(await saveAndReadPayload()).toMatchObject({ notation: "archimate" });
  });
});

describe("DiagramEditor libraries", () => {
  const libsOf = () => new URLSearchParams(document.querySelector("iframe")!.getAttribute("src")!.split("?")[1]).get("libs");

  it("opens an ArchiMate diagram with the ArchiMate 4 library added", async () => {
    stored = { xml: "", notation: "archimate" };
    renderEditor();
    await screen.findByText("Landscape");
    expect(libsOf()).toBe("general;uml;archimate4");
  });

  it("opens a standard diagram with the user's own libraries", async () => {
    renderEditor();
    await screen.findByText("Landscape");
    expect(libsOf()).toBe("general;uml");
  });

  it("never saves the added library into the user's preference", async () => {
    stored = { xml: "", notation: "archimate" };
    renderEditor();
    await screen.findByText("Landscape");
    // DrawIO reporting the set it opened with is not a change the user made.
    post({ event: "librariesChanged", libraries: "general;uml;archimate4" });
    expect(api.patch).not.toHaveBeenCalledWith("/users/me/ui-preferences", expect.anything());
    // A library the user adds is saved, without the one the notation added.
    post({ event: "librariesChanged", libraries: "general;uml;archimate4;c4" });
    await waitFor(() =>
      expect(api.patch).toHaveBeenCalledWith("/users/me/ui-preferences", { diagram_libraries: ["general", "uml", "c4"] }),
    );
  });
});

/* ------------------------------------------------------------------ */
/*  Guards, requests and dialogs of the notation action                */
/* ------------------------------------------------------------------ */

describe("DiagramEditor notation action — guards, requests and dialogs", () => {
  // Only the notation action reads relations: the view's card lookups do not.
  const relationRequests = () =>
    vi.mocked(api.get).mock.calls.map((c) => String(c[0])).filter((p) => p.startsWith("/relations?card_ids="));
  const requestedIds = () =>
    relationRequests().flatMap((p) => decodeURIComponent(p.slice("/relations?card_ids=".length)).split(","));

  function deferredCards() {
    let resolve!: (v: unknown) => void;
    const promise = new Promise((res) => {
      resolve = res;
    });
    vi.mocked(api.get).mockImplementation(async (path: string) => {
      if (path === "/diagrams/d1") return { id: "d1", name: "Landscape", type: "free", data: stored };
      if (path.startsWith("/cards?ids=")) return promise;
      return [];
    });
    return () => act(async () => resolve({ items: [] }));
  }

  async function chooseApply(entry: string, button = "Apply") {
    fireEvent.click(within(await openMoreMenu()).getByText(entry));
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: button }));
  }

  it("titles the ArchiMate confirm as an apply, and explains the standard one", async () => {
    const view = renderEditor();
    await screen.findByText("Landscape");
    fireEvent.click(within(await openMoreMenu()).getByText("Apply ArchiMate notation"));
    expect(await screen.findByRole("heading", { name: "Apply ArchiMate notation?" })).toBeInTheDocument();
    view.unmount();

    stored = { xml: "", notation: "archimate" };
    renderEditor();
    await screen.findByText("Landscape");
    fireEvent.click(within(await openMoreMenu()).getByText("Apply standard notation"));
    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent("are redrawn as standard cards, in their card-type colour and icon");
    expect(dialog).not.toHaveTextContent("current ArchiMate® mapping");
  });

  it("closes the confirm on Escape and changes nothing", async () => {
    renderEditor();
    await screen.findByText("Landscape");
    fireEvent.click(within(await openMoreMenu()).getByText("Apply ArchiMate notation"));
    fireEvent.keyDown(await screen.findByRole("dialog"), { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(shapes.applyDiagramNotation).not.toHaveBeenCalled();
  });

  it("applies once when Apply is clicked twice before the dialog has gone", async () => {
    renderEditor();
    await screen.findByText("Landscape");
    fireEvent.click(within(await openMoreMenu()).getByText("Apply ArchiMate notation"));
    const apply = within(await screen.findByRole("dialog")).getByRole("button", { name: "Apply" });
    fireEvent.click(apply);
    fireEvent.click(apply);
    await waitFor(() => expect(shapes.applyDiagramNotation).toHaveBeenCalledTimes(1));
    expect(
      await screen.findByText("ArchiMate notation applied. Cards redrawn: 2 · Lines redrawn: 0."),
    ).toBeInTheDocument();
    expect(shapes.applyDiagramNotation).toHaveBeenCalledTimes(1);
    expect(vi.mocked(shapes.applyDiagramNotation).mock.calls[0][1]).toBe("archimate");
  });

  it("explains neither the icons nor the labels entry in standard notation", async () => {
    renderEditor();
    await screen.findByText("Landscape");
    const menu = await openMoreMenu();
    expect(within(menu).getByText("Apply card-type icons").closest("li")).toHaveTextContent(
      /^emoji_symbolsApply card-type icons$/,
    );
    expect(within(menu).getByText("Hide relation labels").closest("li")).not.toHaveTextContent(
      "In ArchiMate notation",
    );
  });

  it("asks the inventory for nothing when the metamodel is gone at confirm", async () => {
    stored = { xml: "", notation: "archimate" };
    const view = renderEditor();
    await screen.findByText("Landscape");
    fireEvent.click(within(await openMoreMenu()).getByText("Update ArchiMate shapes and lines"));
    const dialog = await screen.findByRole("dialog");
    MM.noTypes = true;
    view.rerender(editorTreeForRerender());
    fireEvent.click(within(dialog).getByRole("button", { name: "Update" }));
    expect(
      await screen.findByText("The card and relation types are not loaded. Nothing was changed."),
    ).toBeInTheDocument();
    expect(relationRequests()).toEqual([]);
  });

  it("refuses when the metamodel goes away while the cards are being read", async () => {
    const resolve = deferredCards();
    const view = renderEditor();
    await screen.findByText("Landscape");
    await chooseApply("Apply ArchiMate notation");
    await waitFor(() => expect(relationRequests()).toHaveLength(1));
    MM.noTypes = true;
    view.rerender(editorTreeForRerender());
    await resolve();
    expect(
      await screen.findByText("The card and relation types are not loaded. Nothing was changed."),
    ).toBeInTheDocument();
    expect(shapes.applyDiagramNotation).not.toHaveBeenCalled();
  });

  it("changes nothing when the editor is closed while the cards are being read", async () => {
    const resolve = deferredCards();
    const view = renderEditor();
    await screen.findByText("Landscape");
    await chooseApply("Apply ArchiMate notation");
    await waitFor(() => expect(relationRequests()).toHaveLength(1));
    view.unmount();
    await resolve();
    expect(shapes.applyDiagramNotation).not.toHaveBeenCalled();
  });

  it("reads the cards on the canvas and at both ends of every synced line", async () => {
    vi.mocked(shapes.scanSyncedRelationEdges).mockReturnValue([
      { edgeCellId: "e1", relationId: "r1", relationType: "relAppToITC", edgeLabel: "", sourceCardId: "app-1", targetCardId: "x-9", sourceName: "CRM", targetName: "X" },
    ] as never);
    renderEditor();
    await screen.findByText("Landscape");
    await chooseApply("Apply ArchiMate notation");
    await waitFor(() => expect(shapes.applyDiagramNotation).toHaveBeenCalledTimes(1));
    expect(new Set(requestedIds())).toEqual(new Set(["itc-1", "app-1", "x-9"]));
  });

  it("going back to standard with no relation lines reads nothing from the inventory", async () => {
    stored = { xml: "", notation: "archimate" };
    renderEditor();
    await screen.findByText("Landscape");
    await chooseApply("Apply standard notation");
    await waitFor(() => expect(shapes.applyDiagramNotation).toHaveBeenCalledTimes(1));
    expect(relationRequests()).toEqual([]);
    expect(
      await screen.findByText("Standard notation applied. Cards redrawn: 2 · Lines redrawn: 0."),
    ).toBeInTheDocument();
  });

  it("marks the diagram modified in DrawIO and re-applies the view after a change", async () => {
    renderEditor();
    await screen.findByText("Landscape");
    const postMessage = vi.fn();
    Object.defineProperty(document.querySelector("iframe")!, "contentWindow", {
      value: { postMessage },
      configurable: true,
    });
    const viewsBefore = vi.mocked(shapes.applyViewToGraph).mock.calls.length;
    await chooseApply("Apply ArchiMate notation");
    await waitFor(() => expect(shapes.applyDiagramNotation).toHaveBeenCalledTimes(1));
    expect(postMessage).toHaveBeenCalledWith(JSON.stringify({ action: "status", modified: true }), window.location.origin);
    await waitFor(() =>
      expect(vi.mocked(shapes.applyViewToGraph).mock.calls.length).toBeGreaterThan(viewsBefore),
    );
  });
});

describe("DiagramEditor builds cards in the diagram's notation on every path", () => {
  it("syncs a pending card as its type's element, read from the cell, with the subtype the server gave it", async () => {
    stored = { xml: "", notation: "archimate" };
    const pending = (type: string) => ({
      ...SCAN,
      pendingCards: [{ cellId: "p-cell", tempId: "pending-1", type, name: "New", description: "" }],
    });
    vi.mocked(shapes.scanDiagramItems).mockReturnValue(pending("Application") as never);
    vi.mocked(api.post).mockResolvedValue({ id: "itc-9", subtype: "saas" });
    vi.mocked(shapes.insertPendingCard).mockReturnValue("new-cell");
    renderEditor();
    await screen.findByText("Landscape");
    // A canvas refresh puts the pending card in the panel (as an Application).
    fireEvent.click(screen.getByText("create-app"));
    // The cell has since become an IT Component: the cell is the authority.
    vi.mocked(shapes.scanDiagramItems).mockReturnValue(pending("ITComponent") as never);
    fireEvent.click(screen.getByText("sync-fs"));
    await waitFor(() => expect(shapes.markCellSynced).toHaveBeenCalledTimes(1));
    const call = vi.mocked(shapes.markCellSynced).mock.calls[0];
    expect(call.slice(1, 3)).toEqual(["p-cell", "itc-9"]);
    expect(call[4]).toEqual(archimateCellLook("technology-service"));
  });

  it("falls back to the panel's own type when the cell is gone", async () => {
    stored = { xml: "", notation: "archimate" };
    vi.mocked(shapes.scanDiagramItems).mockReturnValue({
      ...SCAN,
      pendingCards: [{ cellId: "p-cell", tempId: "pending-1", type: "ITComponent", name: "New", description: "" }],
    } as never);
    vi.mocked(api.post).mockResolvedValue({ id: "itc-9", subtype: null });
    vi.mocked(shapes.insertPendingCard).mockReturnValue("new-cell");
    renderEditor();
    await screen.findByText("Landscape");
    fireEvent.click(screen.getByText("create-app"));
    vi.mocked(shapes.scanDiagramItems).mockReturnValue(SCAN as never);
    fireEvent.click(screen.getByText("sync-fs"));
    await waitFor(() => expect(shapes.markCellSynced).toHaveBeenCalledTimes(1));
    expect(vi.mocked(shapes.markCellSynced).mock.calls[0][4]).toEqual(archimateCellLook("node"));
  });

  it("relinks the cell DrawIO asked about, drawn as the picked card's element", async () => {
    stored = { xml: "", notation: "archimate" };
    renderEditor();
    await screen.findByText("Landscape");
    post({ event: "relinkCell", cellId: "c9" });
    fireEvent.click(screen.getByText("insert-cards"));
    expect(shapes.relinkCell).toHaveBeenCalledTimes(1);
    const [, cellId, opts] = vi.mocked(shapes.relinkCell).mock.calls[0];
    expect(cellId).toBe("c9");
    expect(opts).toMatchObject({ cardId: "itc-1", archimate: archimateCellLook("technology-service") });
    expect(shapes.buildCardCellData).not.toHaveBeenCalled();
  });

  it("converts the shape DrawIO asked about into a pending card drawn as its element", async () => {
    stored = { xml: "", notation: "archimate" };
    renderEditor();
    await screen.findByText("Landscape");
    post({ event: "convertCell", cellId: "s9" });
    fireEvent.click(screen.getByText("create-app"));
    expect(shapes.convertShapeToPendingCard).toHaveBeenCalledTimes(1);
    const [, cellId, opts] = vi.mocked(shapes.convertShapeToPendingCard).mock.calls[0];
    expect(cellId).toBe("s9");
    expect(opts.archimate).toEqual(archimateCellLook("application-component"));
    expect(shapes.insertPendingCard).not.toHaveBeenCalled();
  });

  it("gives a drill-down container and a containerised card their card type's colour", async () => {
    stored = { xml: "", notation: "archimate" };
    vi.mocked(shapes.drillDownInto).mockReturnValue([]);
    vi.mocked(shapes.convertShapeToContainer).mockReturnValue(true);
    renderEditor();
    await screen.findByText("Landscape");
    fireEvent.click(screen.getByText("insert-cards"));
    const chevron = vi.mocked(shapes.addChevronOverlay).mock.calls[0][2];
    act(() => chevron({ x: 0, y: 0 }));
    fireEvent.click(await screen.findByText("pick-drill"));
    await waitFor(() => expect(shapes.drillDownInto).toHaveBeenCalledTimes(1));
    const drillColour = vi.mocked(shapes.drillDownInto).mock.calls[0][3]!;
    expect(drillColour("ITComponent")).toBe("#d29270");

    post({ event: "containerizeCell", cellId: "c1" });
    expect(shapes.convertShapeToContainer).toHaveBeenCalledTimes(1);
    const containerColour = vi.mocked(shapes.convertShapeToContainer).mock.calls[0][3]!;
    expect(containerColour("Application")).toBe("#0f7eb5");
  });
});

describe("DiagramEditor local draft — when it is offered", () => {
  const KEY = "turbo-ea-diagram-draft-d1";
  afterEach(() => localStorage.removeItem(KEY));
  const setDraft = (draft: Record<string, unknown>) =>
    localStorage.setItem(KEY, JSON.stringify({ savedAt: "2026-11-30T10:00:00Z", ...draft }));

  it("drops a draft with no XML, even when its notation differs", async () => {
    setDraft({ xml: "", notation: "archimate" });
    renderEditor();
    await screen.findByText("Landscape");
    expect(screen.queryByRole("button", { name: "Restore" })).toBeNull();
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  it("drops a draft identical to the saved diagram, notation included", async () => {
    stored = { xml: filePage("same") };
    setDraft({ xml: filePage("same"), notation: "standard" });
    renderEditor();
    await screen.findByText("Landscape");
    expect(screen.queryByRole("button", { name: "Restore" })).toBeNull();
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  it("offers a draft for a diagram that has no saved data at all", async () => {
    vi.mocked(api.get).mockImplementation(async (path: string) =>
      path === "/diagrams/d1" ? { id: "d1", name: "Landscape", type: "free" } : [],
    );
    setDraft({ xml: filePage("draft") });
    renderEditor();
    expect(await screen.findByRole("button", { name: "Restore" })).toBeInTheDocument();
  });
});

/** Two pages as DrawIO's Save writes them; page 2 carries a relation edge. */
const TWO_PAGES =
  '<mxfile host="localhost" pages="2"><diagram id="p1" name="Page-1"><mxGraphModel><root>' +
  '<mxCell id="0"/><mxCell id="1" parent="0"/><mxCell id="one" value="On page one" vertex="1" parent="1"/>' +
  '</root></mxGraphModel></diagram><diagram id="p2" name="Page-2"><mxGraphModel><root>' +
  '<mxCell id="0"/><mxCell id="1" parent="0"/><mxCell id="two" value="On page two" vertex="1" parent="1"/>' +
  "</root></mxGraphModel></diagram></mxfile>";
/** A pre-#1526 draft: the model of page 1 only, with an unsaved shape. */
const BARE_PAGE_ONE =
  '<mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/>' +
  '<mxCell id="one" value="On page one" vertex="1" parent="1"/><mxCell id="new" value="New" vertex="1" parent="1"/>' +
  "</root></mxGraphModel>";

describe("DiagramEditor local draft — every page, only while unsaved (#1526)", () => {
  const KEY = "turbo-ea-diagram-draft-d1";
  const setDraft = (draft: Record<string, unknown>) =>
    localStorage.setItem(KEY, JSON.stringify({ savedAt: "2026-11-30T10:00:00Z", ...draft }));
  const readDraftXml = () => {
    const raw = localStorage.getItem(KEY);
    return raw === null ? null : (JSON.parse(raw) as { xml: string }).xml;
  };

  /** A DrawIO window: the editor UI the bootstrap exposes and a postMessage spy. */
  function fakeDrawio(opts: { modified: boolean; file?: string; currentPageId?: string }) {
    const ui = {
      editor: { modified: opts.modified },
      getFileData: vi.fn(() => opts.file ?? TWO_PAGES),
      currentPage: opts.currentPageId ? { getId: () => opts.currentPageId } : null,
    };
    const postMessage = vi.fn();
    // mxGraph's codec too, as the real frame has it: encoding the graph model
    // gives the bare model of the page on screen — never a draft.
    const mxGraphGlobals = {
      __turboGraph: { getModel: () => ({}) },
      mxCodec: class {
        encode() {
          return {};
        }
      },
      mxUtils: { getXml: () => BARE_PAGE_ONE },
    };
    Object.defineProperty(document.querySelector("iframe")!, "contentWindow", {
      value: { __turboUi: ui, postMessage, ...mxGraphGlobals },
      configurable: true,
    });
    const posted = () => postMessage.mock.calls.map((c) => JSON.parse(c[0] as string) as Record<string, unknown>);
    return { ui, posted };
  }

  const tick = () =>
    act(() => {
      vi.advanceTimersByTime(5000);
    });

  beforeEach(() => {
    for (const fn of [
      shapes.extractCardCellIdsFromXml,
      shapes.extractEdgeRelationsFromXml,
      shapes.collectExistingCardCellIds,
      shapes.collectExistingEdgeRelations,
    ]) {
      vi.mocked(fn).mockReturnValue([] as never);
    }
  });
  afterEach(() => {
    localStorage.removeItem(KEY);
    vi.useRealTimers();
  });

  it("discards a draft that holds one page of a two-page diagram and offers nothing", async () => {
    stored = { xml: TWO_PAGES };
    setDraft({ xml: BARE_PAGE_ONE, notation: "archimate" });
    renderEditor();
    await screen.findByText("Landscape");
    expect(screen.queryByRole("button", { name: "Restore" })).toBeNull();
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  it("still offers a one-page draft over a one-page diagram it differs from", async () => {
    stored = { xml: filePage("On page one") };
    setDraft({ xml: BARE_PAGE_ONE });
    renderEditor();
    expect(await screen.findByRole("button", { name: "Restore" })).toBeInTheDocument();
    expect(localStorage.getItem(KEY)).not.toBeNull();
  });

  it("discards a whole-file draft whose pages are the saved ones, however it is written", async () => {
    stored = { xml: TWO_PAGES };
    setDraft({ xml: TWO_PAGES.replace('host="localhost" pages="2"', 'host="Embed" modified="x"') });
    renderEditor();
    await screen.findByText("Landscape");
    expect(screen.queryByRole("button", { name: "Restore" })).toBeNull();
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  it("writes no draft while DrawIO reports no unsaved changes", async () => {
    stored = { xml: TWO_PAGES };
    vi.useFakeTimers({ shouldAdvanceTime: true });
    renderEditor();
    await screen.findByText("Landscape");
    const { ui } = fakeDrawio({ modified: false });
    tick();
    tick();
    expect(localStorage.getItem(KEY)).toBeNull();
    expect(ui.getFileData).not.toHaveBeenCalled();
  });

  it("writes DrawIO's whole file, uncompressed, while there are unsaved changes", async () => {
    stored = { xml: TWO_PAGES };
    vi.useFakeTimers({ shouldAdvanceTime: true });
    renderEditor();
    await screen.findByText("Landscape");
    const edited = TWO_PAGES.replace("On page two", "Edited");
    const { ui } = fakeDrawio({ modified: true, file: edited });
    tick();
    expect(readDraftXml()).toBe(edited);
    // forceXml, …, ignoreSelection, currentPage (false: every page), …, uncompressed.
    expect(ui.getFileData).toHaveBeenCalledWith(true, null, null, null, true, false, null, null, null, true);
  });

  it("drops the draft on a save and writes none again until the next change", async () => {
    stored = { xml: TWO_PAGES };
    vi.useFakeTimers({ shouldAdvanceTime: true });
    renderEditor();
    await screen.findByText("Landscape");
    const { ui } = fakeDrawio({ modified: true });
    tick();
    expect(readDraftXml()).toBe(TWO_PAGES);

    // DrawIO's Save clears its own flag as it posts the file.
    ui.editor.modified = false;
    post({ event: "save", xml: TWO_PAGES });
    post({ event: "export", data: "data:image/svg+xml;base64,AAA" });
    await waitFor(() => expect(localStorage.getItem(KEY)).toBeNull());
    tick();
    tick();
    expect(localStorage.getItem(KEY)).toBeNull();

    ui.editor.modified = true;
    tick();
    expect(readDraftXml()).toBe(TWO_PAGES);
  });

  it("tells DrawIO the change is unsaved again when the save fails", async () => {
    stored = { xml: TWO_PAGES };
    vi.mocked(api.patch).mockRejectedValue(new Error("offline"));
    renderEditor();
    await screen.findByText("Landscape");
    const { posted } = fakeDrawio({ modified: false });
    post({ event: "save", xml: TWO_PAGES });
    expect(posted().at(-1)).toMatchObject({ action: "status", modified: false });
    post({ event: "export", data: "data:image/svg+xml;base64,AAA" });
    expect(await screen.findByText("Save failed")).toBeInTheDocument();
    expect(posted().at(-1)).toEqual({ action: "status", modified: true });
  });

  describe("Save & Exit (Ctrl+S in the embedded editor)", () => {
    /** The editor, with the viewer route it leaves to. */
    function renderWithViewer() {
      return render(
        <MemoryRouter initialEntries={["/diagrams/d1/edit"]}>
          <AuthProvider user={admin} refreshUser={async () => {}}>
            <Routes>
              <Route path="/diagrams/:id/edit" element={<DiagramEditor />} />
              <Route path="/diagrams/:id" element={<div>viewer-page</div>} />
            </Routes>
          </AuthProvider>
        </MemoryRouter>,
      );
    }

    it("stays in the editor when the save fails", async () => {
      stored = { xml: TWO_PAGES };
      vi.mocked(api.patch).mockRejectedValue(new Error("offline"));
      renderWithViewer();
      await screen.findByText("Landscape");
      const { posted } = fakeDrawio({ modified: false });
      post({ event: "save", xml: TWO_PAGES, exit: true });
      post({ event: "export", data: "data:image/svg+xml;base64,AAA" });
      expect(await screen.findByText("Save failed")).toBeInTheDocument();
      expect(posted().at(-1)).toEqual({ action: "status", modified: true });
      // Let any navigation chained on the save run.
      await act(async () => {
        await Promise.resolve();
      });
      expect(screen.queryByText("viewer-page")).toBeNull();
      expect(screen.getByText("Landscape")).toBeInTheDocument();
    });

    it("leaves for the viewer once the save succeeded", async () => {
      stored = { xml: TWO_PAGES };
      renderWithViewer();
      await screen.findByText("Landscape");
      fakeDrawio({ modified: false });
      post({ event: "save", xml: TWO_PAGES, exit: true });
      post({ event: "export", data: "data:image/svg+xml;base64,AAA" });
      expect(await screen.findByText("viewer-page")).toBeInTheDocument();
    });

    it("a plain Save stays in the editor", async () => {
      stored = { xml: TWO_PAGES };
      renderWithViewer();
      await screen.findByText("Landscape");
      fakeDrawio({ modified: false });
      post({ event: "save", xml: TWO_PAGES });
      post({ event: "export", data: "data:image/svg+xml;base64,AAA" });
      await waitFor(() => expect(api.patch).toHaveBeenCalled());
      await act(async () => {
        await Promise.resolve();
      });
      expect(screen.queryByText("viewer-page")).toBeNull();
    });

    it("Exit without saving still leaves", async () => {
      stored = { xml: TWO_PAGES };
      renderWithViewer();
      await screen.findByText("Landscape");
      fakeDrawio({ modified: false });
      post({ event: "exit", modified: false });
      expect(await screen.findByText("viewer-page")).toBeInTheDocument();
      expect(api.patch).not.toHaveBeenCalledWith("/diagrams/d1", expect.anything());
    });

    it("an exit carrying unsaved XML saves it, then leaves for the viewer", async () => {
      stored = { xml: TWO_PAGES };
      vi.mocked(api.patch).mockResolvedValue({} as never);
      renderWithViewer();
      await screen.findByText("Landscape");
      fakeDrawio({ modified: true });
      const edited = TWO_PAGES.replace("On page two", "Edited");
      post({ event: "exit", modified: true, xml: edited });
      expect(await screen.findByText("viewer-page")).toBeInTheDocument();
      expect(api.patch).toHaveBeenCalledWith(
        "/diagrams/d1",
        expect.objectContaining({ data: expect.objectContaining({ xml: edited }) }),
      );
    });

    it("an exit DrawIO posts after the diagram failed to load saves nothing and stays", async () => {
      vi.mocked(api.get).mockImplementation(async (path: string) => {
        if (path === "/diagrams/d1") throw new Error("offline");
        return [];
      });
      renderWithViewer();
      expect(await screen.findByText("Diagram not found")).toBeInTheDocument();
      // No frame is drawn, so only the page itself could still post one.
      act(() => {
        window.dispatchEvent(
          new MessageEvent("message", {
            data: JSON.stringify({ event: "exit", modified: true, xml: TWO_PAGES }),
            source: window,
            origin: window.location.origin,
          }),
        );
      });
      await act(async () => {
        await Promise.resolve();
      });
      expect(api.patch).not.toHaveBeenCalled();
      expect(screen.queryByText("viewer-page")).toBeNull();
      expect(screen.getByText("Diagram not found")).toBeInTheDocument();
    });

    it("an exit carrying unsaved XML stays when that save fails", async () => {
      stored = { xml: TWO_PAGES };
      vi.mocked(api.patch).mockRejectedValue(new Error("offline"));
      renderWithViewer();
      await screen.findByText("Landscape");
      fakeDrawio({ modified: true });
      post({ event: "exit", modified: true, xml: TWO_PAGES });
      expect(await screen.findByText("Save failed")).toBeInTheDocument();
      await act(async () => {
        await Promise.resolve();
      });
      expect(screen.queryByText("viewer-page")).toBeNull();
    });
  });

  it("discards a draft whose XML is not text, and offers nothing", async () => {
    stored = { xml: TWO_PAGES };
    setDraft({ xml: 42, notation: "archimate" });
    renderEditor();
    await screen.findByText("Landscape");
    await waitFor(() => expect(localStorage.getItem(KEY)).toBeNull());
    expect(screen.queryByRole("button", { name: "Restore" })).toBeNull();
  });

  it("writes no draft when DrawIO hands back no file text", async () => {
    stored = { xml: TWO_PAGES };
    vi.useFakeTimers({ shouldAdvanceTime: true });
    renderEditor();
    await screen.findByText("Landscape");
    const { ui } = fakeDrawio({ modified: true, file: "" });
    tick();
    expect(ui.getFileData).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem(KEY)).toBeNull();
    // Something that is not the file's text is not a draft either.
    ui.getFileData.mockReturnValue({ pages: 2 } as never);
    tick();
    expect(ui.getFileData).toHaveBeenCalledTimes(2);
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  it("restores a two-page draft whole, seeding only the page DrawIO keeps on screen", async () => {
    stored = { xml: filePage("On page one") };
    const draft = TWO_PAGES.replace("On page two", "Unsaved on page two");
    setDraft({ xml: draft });
    vi.useFakeTimers({ shouldAdvanceTime: true });
    renderEditor();
    const restore = await screen.findByRole("button", { name: "Restore" });
    const { posted } = fakeDrawio({ modified: false, currentPageId: "p2" });
    fireEvent.click(restore);
    expect(posted()).toContainEqual({ action: "load", xml: draft, autosave: 0 });
    // The seeding reads page 2's model alone, not the whole file.
    const seeded = vi.mocked(shapes.extractEdgeRelationsFromXml).mock.calls[0][0];
    expect(seeded).toContain("Unsaved on page two");
    expect(seeded).not.toContain("On page one");
    expect(seeded.startsWith("<mxGraphModel")).toBe(true);
    expect(vi.mocked(shapes.extractCardCellIdsFromXml).mock.calls[0][0]).toBe(seeded);
    // The draft is kept until a save, and DrawIO is told the file is unsaved.
    expect(posted()).not.toContainEqual({ action: "status", modified: true });
    act(() => {
      vi.advanceTimersByTime(400);
    });
    expect(posted().at(-1)).toEqual({ action: "status", modified: true });
    expect(readDraftXml()).toBe(draft);
  });
});

describe("DiagramEditor follows the route to another diagram", () => {
  it("loads the diagram the route names when it changes", async () => {
    vi.mocked(api.get).mockImplementation(async (path: string) => {
      if (path === "/diagrams/d1") return { id: "d1", name: "Landscape", type: "free", data: { xml: "" } };
      if (path === "/diagrams/d2") return { id: "d2", name: "Second", type: "free", data: { xml: "", notation: "archimate" } };
      return [];
    });
    function GoTo() {
      const navigate = useNavigate();
      return <button onClick={() => navigate("/diagrams/d2/edit")}>go-d2</button>;
    }
    render(
      <MemoryRouter initialEntries={["/diagrams/d1/edit"]}>
        <AuthProvider user={admin} refreshUser={async () => {}}>
          <GoTo />
          <Routes>
            <Route path="/diagrams/:id/edit" element={<DiagramEditor />} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>,
    );
    await screen.findByText("Landscape");
    fireEvent.click(screen.getByText("go-d2"));
    expect(await screen.findByText("Second")).toBeInTheDocument();
  });
});
