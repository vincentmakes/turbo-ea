/**
 * DiagramEditor — the editor's own writes to the DrawIO model are not the
 * user's changes. The display passes (view colours, card label rows, logos,
 * the relation-verb self-heal; on load and on every page switch) go through
 * `editorOwnedWrite`, which keeps DrawIO's `editor.modified` as it was, so
 * opening a diagram writes no local draft and offers no restore. Writes that
 * come from the user's own action in our UI (hiding relation labels from the
 * More menu) stay outside it, and a view or card-label change made in our
 * toolbar tells DrawIO the diagram has unsaved changes itself.
 *
 * Same harness as `DiagramEditor.pages.test.tsx`: every `drawio-shapes`
 * helper is a spy; `editorOwnedWrite` is a spy that records which helper
 * calls ran inside it.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";

vi.mock("@/api/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/api/client")>()),
  api: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}));

vi.mock("@/hooks/useMetamodel", () => ({
  useMetamodel: () => ({
    types: [{ key: "Application", label: "Application", icon: "apps", color: "#0f7eb5", sort_order: 1, fields_schema: [] }],
    relationTypes: [],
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

/** How deep the current call sits inside `editorOwnedWrite`. */
const { owned } = vi.hoisted(() => ({ owned: { depth: 0 } }));
vi.mock("./editorOwnedWrite", () => ({
  editorOwnedWrite: vi.fn((_frame: unknown, write: () => unknown) => {
    owned.depth += 1;
    try {
      return write();
    } finally {
      owned.depth -= 1;
    }
  }),
}));

const { stub } = vi.hoisted(() => ({
  stub: (name: string) => ({ default: () => <div data-testid={name} /> }),
}));
vi.mock("./InsertCardsDialog", () => stub("insert"));
vi.mock("@/components/CardDetailSidePanel", () => stub("side"));
vi.mock("./ColorBySelector", () => ({
  default: ({ onChange }: { onChange: (v: unknown) => void }) => (
    <button onClick={() => onChange({ kind: "approval_status" })}>pick-approval-view</button>
  ),
}));
vi.mock("@/components/cardDisplay/ShowOnCardSelector", () => ({
  default: ({
    onChange,
    extraLines = [],
  }: {
    onChange: (v: unknown) => void;
    extraLines?: Array<{ key: string; checked: boolean; onSet: (checked: boolean) => void }>;
  }) => (
    <>
      <button onClick={() => onChange({ fields: [], showLogos: false })}>pick-labels</button>
      <button onClick={() => onChange({ fields: ["description"], showType: true })}>pick-description-row</button>
      {extraLines.map((line) => (
        <button key={line.key} onClick={() => line.onSet(!line.checked)}>
          {`toggle-${line.key}`}
        </button>
      ))}
    </>
  ),
}));
vi.mock("./CreateOnDiagramDialog", () => stub("create"));
vi.mock("./RelationPickerDialog", () => stub("rel-picker"));
vi.mock("./DiagramSyncPanel", () => stub("sync"));
vi.mock("./ExpandMenu", () => stub("expand"));

import { api } from "@/api/client";
import { AuthProvider } from "@/hooks/AuthContext";
import type { User } from "@/types";
import * as shapes from "./drawio-shapes";
import type { CellLifecycleHandlers } from "./drawio-shapes";
import DiagramEditor from "./DiagramEditor";
import { composeCardLogoImage } from "./cardLogoImage";

const admin = { id: "u1", email: "a@x", display_name: "Admin", permissions: { "*": true } } as unknown as User;

const SCAN = {
  pendingCards: [],
  pendingRels: [],
  syncedFS: [{ cellId: "c1", cardId: "card-1", name: "CRM", type: "Application" }],
  syncedChildren: [],
};

/** Each spied helper call, and whether it ran inside `editorOwnedWrite`. */
let calls: Array<[string, boolean]> = [];
const record = (name: string) => () => {
  calls.push([name, owned.depth > 0]);
};
const callsOf = (name: string) => calls.filter(([n]) => n === name);

let stored: Record<string, unknown> = {};
let postMessage = vi.fn();
const posted = () => postMessage.mock.calls.map((c) => JSON.parse(c[0] as string) as Record<string, unknown>);

/** What DrawIO posts: from its own frame, on its own origin — anything else is ignored. */
function fromDrawio(msg: Record<string, unknown>): MessageEvent {
  return new MessageEvent("message", {
    data: JSON.stringify(msg),
    source: document.querySelector("iframe")!.contentWindow,
    origin: window.location.origin,
  });
}

async function boot(): Promise<CellLifecycleHandlers> {
  render(
    <MemoryRouter initialEntries={["/diagrams/d1/edit"]}>
      <AuthProvider user={admin} refreshUser={async () => {}}>
        <Routes>
          <Route path="/diagrams/:id/edit" element={<DiagramEditor />} />
        </Routes>
      </AuthProvider>
    </MemoryRouter>,
  );
  await screen.findByText("Landscape");
  postMessage = vi.fn();
  Object.defineProperty(document.querySelector("iframe")!, "contentWindow", {
    value: { Draw: { loadPlugin: vi.fn() }, postMessage },
    configurable: true,
  });
  vi.useFakeTimers();
  act(() => {
    window.dispatchEvent(fromDrawio({ event: "init" }));
  });
  await act(async () => {
    vi.advanceTimersByTime(1000);
  });
  expect(shapes.attachCellLifecycleListeners).toHaveBeenCalledTimes(1);
  return vi.mocked(shapes.attachCellLifecycleListeners).mock.calls[0][1];
}

/** Lets the async display passes (fetch → paint → logo compose) settle. */
async function settle() {
  for (let i = 0; i < 5; i += 1) {
    await act(async () => {
      await Promise.resolve();
    });
  }
}

beforeEach(() => {
  calls = [];
  owned.depth = 0;
  stored = { xml: "" };
  vi.mocked(api.get).mockImplementation(async (path: string) => {
    if (path === "/diagrams/d1") return { id: "d1", name: "Landscape", type: "free", data: stored };
    if (path.startsWith("/cards?ids=")) {
      return { items: [{ id: "card-1", name: "CRM", type: "Application", approval_status: "APPROVED" }] };
    }
    if (path.startsWith("/cards?")) return { items: [] };
    return [];
  });
  vi.mocked(shapes.scanDiagramItems).mockReturnValue(SCAN as never);
  vi.mocked(shapes.scanSyncedRelationEdges).mockReturnValue([]);
  vi.mocked(shapes.readCardCellBoxes).mockReturnValue([]);
  vi.mocked(shapes.collectExistingCardCellIds).mockReturnValue(["c1"]);
  vi.mocked(shapes.collectExistingEdgeRelations).mockReturnValue([]);
  vi.mocked(shapes.collectLiveCellIds).mockReturnValue(new Set(["c1"]));
  vi.mocked(shapes.collectLiveEdgeCellIds).mockReturnValue(new Set());
  vi.mocked(shapes.applyViewToGraph).mockImplementation(() => {
    record("applyViewToGraph")();
    return { restored: 0, painted: 1 } as never;
  });
  vi.mocked(shapes.applyCardLabels).mockImplementation(record("applyCardLabels") as never);
  vi.mocked(shapes.applyCardLogos).mockImplementation(record("applyCardLogos") as never);
  vi.mocked(shapes.setRelationLabelsHidden).mockImplementation(() => {
    record("setRelationLabelsHidden")();
    return 0;
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
});

describe("DiagramEditor: the editor's own model writes are not unsaved changes", () => {
  it("paints the card-type view, labels and logos on load inside editorOwnedWrite", async () => {
    await boot();
    await settle();
    for (const name of ["applyViewToGraph", "applyCardLabels", "applyCardLogos"]) {
      expect(callsOf(name).length, name).toBeGreaterThan(0);
      expect(callsOf(name).every(([, inside]) => inside), name).toBe(true);
    }
  });

  it("paints a colour-by view on load inside editorOwnedWrite", async () => {
    stored = { xml: "", view: { kind: "approval_status" } };
    await boot();
    await settle();
    expect(callsOf("applyViewToGraph").length).toBeGreaterThan(0);
    expect(callsOf("applyViewToGraph").every(([, inside]) => inside)).toBe(true);
    // The colour-by pass draws the card label rows too, in the same owned write.
    expect(callsOf("applyCardLabels").length).toBeGreaterThan(0);
    expect(callsOf("applyCardLabels").every(([, inside]) => inside)).toBe(true);
  });

  it("repaints the page shown after a switch inside editorOwnedWrite", async () => {
    stored = { xml: "", view: { kind: "approval_status" } };
    const handlers = await boot();
    await settle();
    calls = [];
    await act(async () => {
      handlers.onRootChanged!();
    });
    await settle();
    expect(callsOf("applyViewToGraph").length).toBeGreaterThan(0);
    expect(calls.every(([, inside]) => inside)).toBe(true);
  });

  it("self-heals the relation verbs inside editorOwnedWrite, but hides them for the user outside it", async () => {
    stored = { xml: "", hideRelationLabels: true };
    await boot();
    await settle();
    expect(callsOf("setRelationLabelsHidden")).toEqual([["setRelationLabelsHidden", true]]);

    calls = [];
    vi.useRealTimers();
    fireEvent.click(screen.getByRole("button", { name: "More actions" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: /Show relation labels/ }));
    expect(callsOf("setRelationLabelsHidden")).toEqual([["setRelationLabelsHidden", false]]);
  });

  it("tells DrawIO a view picked in the toolbar is an unsaved change", async () => {
    await boot();
    await settle();
    expect(posted()).not.toContainEqual(expect.objectContaining({ action: "status", modified: true }));
    fireEvent.click(screen.getByRole("button", { name: "pick-approval-view" }));
    expect(posted()).toContainEqual({ action: "status", messageKey: "unsavedChanges", modified: true });
    await settle();
    // The repaint for it is still the editor's own write.
    expect(callsOf("applyViewToGraph").every(([, inside]) => inside)).toBe(true);
  });

  it("tells DrawIO a card-label choice made in the toolbar is an unsaved change", async () => {
    await boot();
    await settle();
    fireEvent.click(screen.getByRole("button", { name: "pick-labels" }));
    expect(posted()).toContainEqual({ action: "status", messageKey: "unsavedChanges", modified: true });
  });

  it("clears the label rows of a page with no synced card inside editorOwnedWrite", async () => {
    vi.mocked(shapes.scanDiagramItems).mockReturnValue({ ...SCAN, syncedFS: [] } as never);
    await boot();
    await settle();
    const cleared = vi.mocked(shapes.applyCardLabels).mock.calls.filter(([, lines]) => (lines as Map<string, unknown>).size === 0);
    expect(cleared.length).toBeGreaterThan(0);
    expect(callsOf("applyCardLabels").every(([, inside]) => inside)).toBe(true);
  });
});

/** DrawIO's save: `save` with the XML, then the SVG `export` that carries the thumbnail; the saved `data`. */
async function save(): Promise<Record<string, unknown>> {
  vi.mocked(api.patch).mockResolvedValue({} as never);
  act(() => {
    window.dispatchEvent(fromDrawio({ event: "save", xml: "<mxGraphModel/>" }));
  });
  act(() => {
    window.dispatchEvent(fromDrawio({ event: "export", data: "data:image/svg+xml;base64,AAA" }));
  });
  await waitFor(() => expect(api.patch).toHaveBeenCalledWith("/diagrams/d1", expect.anything()));
  return (vi.mocked(api.patch).mock.calls.at(-1)![1] as { data: Record<string, unknown> }).data;
}

describe("DiagramEditor: a view or card-label choice made in the toolbar", () => {
  it("is drawn on the canvas and saved with the diagram", async () => {
    await boot();
    await settle();
    fireEvent.click(screen.getByRole("button", { name: "pick-approval-view" }));
    await settle();
    // The canvas is recoloured by approval status: the synced card gets a colour.
    const painted = vi.mocked(shapes.applyViewToGraph).mock.calls.at(-1)![1] as Map<string, string>;
    expect([...painted.keys()]).toEqual(["card-1"]);
    vi.useRealTimers();
    expect((await save()).view).toEqual({ kind: "approval_status" });
  });

  it("goes back to card colours from the legend's reset, and saves that", async () => {
    await boot();
    await settle();
    fireEvent.click(screen.getByRole("button", { name: "pick-approval-view" }));
    await settle();
    vi.useRealTimers();
    postMessage.mockClear();
    fireEvent.click(await screen.findByRole("button", { name: "Reset to card colors" }));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Reset to card colors" })).toBeNull());
    expect(posted()).toContainEqual({ action: "status", messageKey: "unsavedChanges", modified: true });
    expect((await save()).view).toEqual({ kind: "card_type" });
  });

  it("saves the card-label rows picked", async () => {
    await boot();
    await settle();
    fireEvent.click(screen.getByRole("button", { name: "pick-description-row" }));
    vi.useRealTimers();
    expect((await save()).cardLabels).toEqual({ fields: ["description"], showType: true });
  });

  it("takes the logos off the cards when they are switched off, and keeps the rows picked", async () => {
    vi.mocked(api.get).mockImplementation(async (path: string) => {
      if (path === "/diagrams/d1") return { id: "d1", name: "Landscape", type: "free", data: stored };
      if (path.startsWith("/cards?ids=")) {
        return { items: [{ id: "card-1", name: "CRM", type: "Application", logo_updated_at: "2026-12-01T10:00:00Z" }] };
      }
      return [];
    });
    vi.mocked(shapes.readCardCellBoxes).mockReturnValue([{ cardId: "card-1", w: 210, h: 60 }] as never);
    await boot();
    await settle();
    fireEvent.click(screen.getByRole("button", { name: "pick-description-row" }));
    await settle();
    // Logos are on by default: the card's logo is drawn.
    expect(composeCardLogoImage).toHaveBeenCalled();
    vi.mocked(composeCardLogoImage).mockClear();
    const passes = callsOf("applyCardLogos").length;

    fireEvent.click(screen.getByRole("button", { name: "toggle-showLogos" }));
    await settle();
    // Another logo pass ran, and it drew no logo.
    expect(callsOf("applyCardLogos").length).toBeGreaterThan(passes);
    expect(composeCardLogoImage).not.toHaveBeenCalled();
    vi.useRealTimers();
    expect((await save()).cardLabels).toEqual({ fields: ["description"], showType: true, showLogos: false });
  });

  it("takes the logos off the cards when the picked settings say so", async () => {
    vi.mocked(api.get).mockImplementation(async (path: string) => {
      if (path === "/diagrams/d1") return { id: "d1", name: "Landscape", type: "free", data: stored };
      if (path.startsWith("/cards?ids=")) {
        return { items: [{ id: "card-1", name: "CRM", type: "Application", logo_updated_at: "2026-12-01T10:00:00Z" }] };
      }
      return [];
    });
    vi.mocked(shapes.readCardCellBoxes).mockReturnValue([{ cardId: "card-1", w: 210, h: 60 }] as never);
    await boot();
    await settle();
    expect(composeCardLogoImage).toHaveBeenCalled();
    vi.mocked(composeCardLogoImage).mockClear();
    const passes = callsOf("applyCardLogos").length;
    fireEvent.click(screen.getByRole("button", { name: "pick-labels" }));
    await settle();
    expect(callsOf("applyCardLogos").length).toBeGreaterThan(passes);
    expect(composeCardLogoImage).not.toHaveBeenCalled();
  });
});
