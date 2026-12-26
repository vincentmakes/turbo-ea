/**
 * DiagramEditor — showing another page of a multi-page diagram. DrawIO's live
 * model holds the page on screen only; when it swaps (the lifecycle listener's
 * `onRootChanged`), the editor's tables of known card cells and relation edges
 * are re-seeded from the page now shown, and its overlays, view, stale check
 * and sync panel follow. Before, the tables kept the first page's cells, and
 * the 750 ms scan unlinked every card of any other page as a paste.
 *
 * Same harness as `DiagramEditor.colours.test.tsx`: every `drawio-shapes`
 * helper is a spy, DrawIO's `init` boots the editor, and the test calls the
 * handlers the editor handed the lifecycle listener.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";

vi.mock("@/api/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/api/client")>()),
  api: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}));

vi.mock("@/hooks/useMetamodel", () => ({
  useMetamodel: () => ({
    types: [{ key: "Application", label: "Application", icon: "apps", color: "#0f7eb5", sort_order: 1, fields_schema: [] }],
    relationTypes: [
      {
        key: "relAppToApp",
        label: "feeds",
        reverse_label: "is fed by",
        source_type_key: "Application",
        target_type_key: "Application",
        sort_order: 1,
      },
    ],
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
vi.mock("./InsertCardsDialog", () => stub("insert"));
vi.mock("@/components/CardDetailSidePanel", () => stub("side"));
vi.mock("./ColorBySelector", () => stub("color-by"));
vi.mock("@/components/cardDisplay/ShowOnCardSelector", () => stub("show-on-card"));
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

const admin = { id: "u1", email: "a@x", display_name: "Admin", permissions: { "*": true } } as unknown as User;

const EMPTY_SCAN = { pendingCards: [], pendingRels: [], syncedFS: [], syncedChildren: [] };

/** The page shown at load: card cells `one-a`, `one-b` and the synced edge `one-e`. */
const PAGE_ONE = {
  cards: ["one-a", "one-b"],
  edges: [{ edgeCellId: "one-e", relationId: "r1", relationType: "relAppToApp", relationLabel: "" }],
};
/** The other page: its own card cells and synced edge. */
const PAGE_TWO = {
  cards: ["two-a", "two-c"],
  edges: [{ edgeCellId: "two-e", relationId: "r2", relationType: "relAppToApp", relationLabel: "" }],
};

/** Puts a page "on screen": what the live-model readers answer. */
function show(page: typeof PAGE_ONE) {
  vi.mocked(shapes.collectExistingCardCellIds).mockReturnValue(page.cards);
  vi.mocked(shapes.collectExistingEdgeRelations).mockReturnValue(page.edges);
  vi.mocked(shapes.collectLiveCellIds).mockReturnValue(new Set([...page.cards, ...page.edges.map((e) => e.edgeCellId)]));
  vi.mocked(shapes.collectLiveEdgeCellIds).mockReturnValue(new Set(page.edges.map((e) => e.edgeCellId)));
}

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

/** What DrawIO posts: from its own frame, on its own origin — anything else is ignored. */
function fromDrawio(msg: Record<string, unknown>): MessageEvent {
  return new MessageEvent("message", {
    data: JSON.stringify(msg),
    source: document.querySelector("iframe")!.contentWindow,
    origin: window.location.origin,
  });
}

/** Boots the editor on page one, with the page's clock faked for the 750 ms scan. */
async function boot(): Promise<CellLifecycleHandlers> {
  show(PAGE_ONE);
  renderEditor();
  await screen.findByText("Landscape");
  Object.defineProperty(document.querySelector("iframe")!, "contentWindow", {
    value: { Draw: { loadPlugin: vi.fn() }, postMessage: vi.fn() },
    configurable: true,
  });
  vi.useFakeTimers();
  act(() => {
    window.dispatchEvent(fromDrawio({ event: "init" }));
  });
  await act(async () => {
    vi.advanceTimersByTime(300);
  });
  expect(shapes.attachCellLifecycleListeners).toHaveBeenCalledTimes(1);
  return vi.mocked(shapes.attachCellLifecycleListeners).mock.calls[0][1];
}

/** Runs the periodic scan once; answers the `isRegistered` it handed `scanForDuplicateCells`. */
async function scan(): Promise<(cellId: string) => boolean> {
  vi.mocked(shapes.scanForDuplicateCells).mockClear();
  await act(async () => {
    vi.advanceTimersByTime(750);
  });
  expect(shapes.scanForDuplicateCells).toHaveBeenCalledTimes(1);
  return vi.mocked(shapes.scanForDuplicateCells).mock.calls[0][1];
}

const deletePrompt = () => screen.queryByRole("dialog", { name: "Delete relation?" });

beforeEach(() => {
  vi.mocked(shapes.scanDiagramItems).mockReturnValue(EMPTY_SCAN as never);
  vi.mocked(shapes.scanSyncedRelationEdges).mockReturnValue([]);
  vi.mocked(shapes.applyViewToGraph).mockReturnValue({ restored: 0, painted: 0 } as never);
  vi.mocked(shapes.readCardCellBoxes).mockReturnValue([]);
  vi.mocked(api.get).mockImplementation(async (path: string) => {
    if (path === "/diagrams/d1") return { id: "d1", name: "Landscape", type: "free", data: { xml: "" } };
    if (path.startsWith("/cards?")) return { items: [] };
    return [];
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
});

describe("DiagramEditor pages", () => {
  it("re-seeds the known cards and relation edges from the page now on screen", async () => {
    const handlers = await boot();
    let isRegistered = await scan();
    expect(PAGE_ONE.cards.every(isRegistered)).toBe(true);
    expect(handlers.getRelationIdForEdge!("one-e")).toMatchObject({ relationId: "r1", relationLabel: "feeds" });

    show(PAGE_TWO);
    act(() => handlers.onRootChanged!());
    isRegistered = await scan();
    // The second page's cards are known, so the scan leaves them linked …
    expect(isRegistered("two-a")).toBe(true);
    expect(isRegistered("two-c")).toBe(true);
    // … and the first page's are no longer what the tables describe.
    expect(isRegistered("one-a")).toBe(false);
    expect(handlers.getRelationIdForEdge!("two-e")).toMatchObject({ relationId: "r2", relationLabel: "feeds" });
    expect(handlers.getRelationIdForEdge!("one-e")).toBeNull();
    // The first page's edge is not on screen, and that is not a deletion.
    expect(deletePrompt()).toBeNull();

    // Back to the first page: its cards and edge are known again.
    show(PAGE_ONE);
    act(() => handlers.onRootChanged!());
    isRegistered = await scan();
    expect(PAGE_ONE.cards.every(isRegistered)).toBe(true);
    expect(isRegistered("two-a")).toBe(false);
    expect(handlers.getRelationIdForEdge!("one-e")).toMatchObject({ relationId: "r1" });
    expect(deletePrompt()).toBeNull();
  });

  it("still asks before deleting a relation whose edge left the page on screen after a switch", async () => {
    const handlers = await boot();
    await scan();
    show(PAGE_TWO);
    act(() => handlers.onRootChanged!());
    await scan();
    expect(deletePrompt()).toBeNull();

    // The user deletes the second page's synced edge.
    vi.mocked(shapes.collectLiveEdgeCellIds).mockReturnValue(new Set());
    await scan();
    expect(deletePrompt()).not.toBeNull();
    expect(screen.getByText(/Delete the «feeds» relation/)).toBeInTheDocument();
  });

  it("hangs the overlays on the page shown and re-runs the view, the stale check and the sync scan", async () => {
    const handlers = await boot();
    const counts = () => ({
      overlays: vi.mocked(shapes.refreshCardOverlays).mock.calls.length,
      view: vi.mocked(shapes.applyViewToGraph).mock.calls.length,
      scans: vi.mocked(shapes.scanDiagramItems).mock.calls.length,
      staleEdges: vi.mocked(shapes.scanSyncedRelationEdges).mock.calls.length,
    });
    await act(async () => {
      vi.advanceTimersByTime(1000);
    });
    const before = counts();

    show(PAGE_TWO);
    await act(async () => {
      handlers.onRootChanged!();
    });
    const after = counts();
    expect(after.overlays).toBe(before.overlays + 1);
    expect(vi.mocked(shapes.refreshCardOverlays).mock.calls.at(-1)![0]).toBe(document.querySelector("iframe"));
    expect(after.view).toBeGreaterThan(before.view);
    // The sync panel's scan and the stale check's both read the page now shown.
    expect(after.scans).toBeGreaterThanOrEqual(before.scans + 2);
    expect(after.staleEdges).toBe(before.staleEdges + 1);
  });

  it("follows every page switch, not only the first", async () => {
    const handlers = await boot();
    await act(async () => {
      vi.advanceTimersByTime(1000);
    });
    for (const page of [PAGE_TWO, PAGE_ONE, PAGE_TWO]) {
      const overlays = vi.mocked(shapes.refreshCardOverlays).mock.calls.length;
      const staleEdges = vi.mocked(shapes.scanSyncedRelationEdges).mock.calls.length;
      show(page);
      await act(async () => {
        handlers.onRootChanged!();
      });
      expect(vi.mocked(shapes.refreshCardOverlays).mock.calls.length).toBe(overlays + 1);
      expect(vi.mocked(shapes.scanSyncedRelationEdges).mock.calls.length).toBe(staleEdges + 1);
    }
  });

  it("lists the page shown's unsynced cards in the sync panel as soon as it is shown", async () => {
    const handlers = await boot();
    await act(async () => {
      vi.advanceTimersByTime(1000);
    });
    expect(screen.getByLabelText("Synchronise diagram with inventory")).toBeInTheDocument();

    // Page two holds a card that is not in the inventory yet.
    vi.mocked(shapes.scanDiagramItems).mockReturnValue({
      ...EMPTY_SCAN,
      pendingCards: [{ cellId: "two-new", tempId: "p1", type: "Application", name: "New app" }],
    } as never);
    show(PAGE_TWO);
    await act(async () => {
      handlers.onRootChanged!();
    });
    expect(screen.getByLabelText("1 unsynced change — click to review")).toBeInTheDocument();
  });

  describe("a view pass still in flight for the page just left", () => {
    /** Cards the scan reports on the page on screen. */
    const synced = (ids: string[]) => ({
      ...EMPTY_SCAN,
      syncedFS: ids.map((id) => ({ cellId: `cell-${id}`, cardId: id, name: id, type: "Application" })),
    });
    const card = (id: string) => ({ id, name: id, type: "Application", approval_status: "APPROVED" });

    /** Every `/cards?ids=` request naming page one's cards waits on one promise. */
    function holdPageOneCards() {
      let release: () => void = () => {};
      const held = new Promise<void>((resolve) => {
        release = resolve;
      });
      vi.mocked(api.get).mockImplementation(async (path: string) => {
        if (path === "/diagrams/d1")
          return { id: "d1", name: "Landscape", type: "free", data: { xml: "", view: viewOnLoad } };
        if (path.startsWith("/cards?ids=") && path.includes("p1-a")) {
          await held;
          return { items: [card("p1-a"), card("p1-b")] };
        }
        if (path.startsWith("/cards?ids=")) return { items: [card("p2-a")] };
        if (path.startsWith("/cards?")) return { items: [] };
        return [];
      });
      return () => release();
    }
    let viewOnLoad: unknown = undefined;

    it("never paints the page left's colours, legend or count onto an empty page", async () => {
      viewOnLoad = { kind: "approval_status" };
      vi.mocked(shapes.applyViewToGraph).mockReturnValue({ restored: 0, painted: 2 } as never);
      vi.mocked(shapes.scanDiagramItems).mockReturnValue(synced(["p1-a", "p1-b"]) as never);
      const release = holdPageOneCards();
      const handlers = await boot();
      await act(async () => {
        vi.advanceTimersByTime(1000);
      });

      // Page two holds no card: no legend.
      vi.mocked(shapes.scanDiagramItems).mockReturnValue(EMPTY_SCAN as never);
      show(PAGE_TWO);
      await act(async () => {
        handlers.onRootChanged!();
      });
      expect(screen.queryByText(/cells? colored/)).toBeNull();
      const painted = vi.mocked(shapes.applyViewToGraph).mock.calls.length;
      const labelled = vi.mocked(shapes.applyCardLabels).mock.calls.length;

      // Page one's lookup lands late.
      await act(async () => {
        release();
      });
      await act(async () => {
        await Promise.resolve();
      });
      expect(vi.mocked(shapes.applyViewToGraph).mock.calls.length).toBe(painted);
      expect(vi.mocked(shapes.applyCardLabels).mock.calls.length).toBe(labelled);
      expect(screen.queryByText(/cells? colored/)).toBeNull();
      viewOnLoad = undefined;
    });

    it("never writes the page left's labels and logos onto the page shown (card-type view)", async () => {
      viewOnLoad = undefined;
      vi.mocked(shapes.scanDiagramItems).mockReturnValue(synced(["p1-a", "p1-b"]) as never);
      const release = holdPageOneCards();
      const handlers = await boot();
      await act(async () => {
        vi.advanceTimersByTime(1000);
      });

      vi.mocked(shapes.scanDiagramItems).mockReturnValue(synced(["p2-a"]) as never);
      show(PAGE_TWO);
      await act(async () => {
        handlers.onRootChanged!();
      });
      const labelled = vi.mocked(shapes.applyCardLabels).mock.calls.length;
      expect(labelled).toBeGreaterThan(0);
      // Every lookup still in flight for the page left was cancelled.
      const pageOneLookups = vi.mocked(api.get).mock.calls.filter(([p]) => String(p).includes("p1-a"));
      expect(pageOneLookups.length).toBeGreaterThan(0);
      for (const [, opts] of pageOneLookups) {
        expect((opts as { signal?: AbortSignal } | undefined)?.signal?.aborted).toBe(true);
      }

      await act(async () => {
        release();
      });
      await act(async () => {
        await Promise.resolve();
      });
      expect(vi.mocked(shapes.applyCardLabels).mock.calls.length).toBe(labelled);
    });
  });
});
