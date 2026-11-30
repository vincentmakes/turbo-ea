/**
 * DiagramEditor — per-diagram notation. DrawIO never loads in jsdom, so every
 * `drawio-shapes` helper is a spy (as in `DiagramEditor.colours.test.tsx`) and
 * each test drives the editor through the callbacks DrawIO and the dialogs
 * would, asserting what reached the graph helpers and the API.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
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
vi.mock("@/hooks/useMetamodel", () => ({
  useMetamodel: () => ({ types: TYPES, relationTypes: [], loading: false }),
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
vi.mock("./DiagramSyncPanel", () => stub("sync"));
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
      <button
        onClick={() =>
          onPick({ mode: "show", entries: [{ relation_type_key: "rel", direction: "outgoing" }] }, target)
        }
      >
        pick-show
      </button>
    ) : null,
}));

import { api } from "@/api/client";
import { AuthProvider } from "@/hooks/AuthContext";
import { invalidateDiagramNotation } from "@/hooks/useDiagramNotation";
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

function renderEditor() {
  return render(
    <MemoryRouter initialEntries={["/diagrams/d1/edit"]}>
      <AuthProvider user={admin} refreshUser={async () => {}}>
        <Routes>
          <Route path="/diagrams/:id/edit" element={<DiagramEditor />} />
        </Routes>
      </AuthProvider>
    </MemoryRouter>,
  );
}

function post(msg: Record<string, unknown>) {
  act(() => {
    window.dispatchEvent(new MessageEvent("message", { data: JSON.stringify(msg) }));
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
  stored = { xml: "" };
  invalidateDiagramNotation("standard");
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
  it("reads a diagram without a stored notation as standard, even when the admin default is ArchiMate", async () => {
    invalidateDiagramNotation("archimate");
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
    expect(await screen.findByText("ArchiMate notation applied: 2 cards redrawn")).toBeInTheDocument();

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
    expect(await saveAndReadPayload()).toMatchObject({ notation: "standard" });
  });

  it("keeps card-type icons available in standard notation", async () => {
    renderEditor();
    await screen.findByText("Landscape");
    const menu = await openMoreMenu();
    expect(within(menu).getByText("Apply card-type icons").closest("li")).not.toHaveAttribute("aria-disabled");
    expect(within(menu).getByText("Apply ArchiMate notation")).toBeInTheDocument();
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
