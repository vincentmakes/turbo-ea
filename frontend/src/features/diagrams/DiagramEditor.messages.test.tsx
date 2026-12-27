/**
 * DiagramEditor — whose window messages it acts on. Any page holding a
 * reference to the tab can `postMessage` to it, so a message counts only from
 * the DrawIO frame on DrawIO's origin, or from this window itself: the code
 * the editor plugs into the frame belongs to this page, and the browser then
 * reports this page as the sender of what it posts to `win.parent`.
 *
 * Same harness as `DiagramEditor.pages.test.tsx`: every `drawio-shapes`
 * helper is a spy, except the two the menu needs to read a cell.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";

vi.mock("@/api/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/api/client")>()),
  api: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}));
vi.mock("@/hooks/useMetamodel", () => ({
  useMetamodel: () => ({ types: [], relationTypes: [], loading: false }),
}));
vi.mock("./drawio-shapes", async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();
  const real = ["resolveMenuCardCell", "readCardName"];
  return Object.fromEntries(
    Object.entries(actual).map(([k, v]) => [k, typeof v === "function" && !real.includes(k) ? vi.fn() : v]),
  );
});
vi.mock("./cardLogoImage", () => ({ composeCardLogoImage: vi.fn(async () => undefined) }));

const { openStub } = vi.hoisted(() => ({
  openStub: (name: string) => ({
    default: ({ open }: { open?: boolean }) => (open ? <div data-testid={name} /> : null),
  }),
}));
vi.mock("./InsertCardsDialog", () => openStub("insert"));
vi.mock("./CreateOnDiagramDialog", () => openStub("create"));
vi.mock("./RelationPickerDialog", () => openStub("rel-picker"));
vi.mock("@/components/CardDetailSidePanel", () => ({
  default: ({ cardId }: { cardId: string | null }) => <div data-testid="side">{cardId}</div>,
}));
vi.mock("./ColorBySelector", () => ({ default: () => null }));
vi.mock("@/components/cardDisplay/ShowOnCardSelector", () => ({ default: () => null }));
vi.mock("./DiagramSyncPanel", () => ({ default: () => null }));
vi.mock("./ExpandMenu", () => ({ default: () => null }));

import { api } from "@/api/client";
import { AuthProvider } from "@/hooks/AuthContext";
import type { User } from "@/types";
import * as shapes from "./drawio-shapes";
import DiagramEditor from "./DiagramEditor";

const admin = { id: "u1", email: "a@x", display_name: "Admin", permissions: { "*": true } } as unknown as User;
const OWN = window.location.origin;
const XML = "<mxGraphModel/>";
const THUMB = "data:image/svg+xml;base64,AAA";

/** The frame's window, put in place of jsdom's empty one. */
let frameWindow: Record<string, unknown>;
let framePost: ReturnType<typeof vi.fn>;

const frameSource = () => document.querySelector("iframe")!.contentWindow;

function send(msg: unknown, source: unknown, origin: string) {
  const event = new MessageEvent("message", {
    data: typeof msg === "string" ? msg : JSON.stringify(msg),
    source: source as Window | null,
    origin,
  });
  act(() => {
    window.dispatchEvent(event);
  });
}
const fromFrame = (msg: unknown) => send(msg, frameSource(), OWN);
const fromOwnWindow = (msg: unknown) => send(msg, window, OWN);

async function openEditor(win: Record<string, unknown> = {}) {
  render(
    <MemoryRouter initialEntries={["/diagrams/d1/edit"]}>
      <AuthProvider user={admin} refreshUser={async () => {}}>
        <Routes>
          <Route path="/diagrams/:id/edit" element={<DiagramEditor />} />
          <Route path="/diagrams/:id" element={<div>viewer page</div>} />
        </Routes>
      </AuthProvider>
    </MemoryRouter>,
  );
  await screen.findByText("Landscape");
  framePost = vi.fn();
  frameWindow = { postMessage: framePost, ...win };
  Object.defineProperty(document.querySelector("iframe")!, "contentWindow", {
    value: frameWindow,
    configurable: true,
  });
}

/** Lets anything a handled message would have started reach its request. */
const settle = () =>
  act(async () => {
    for (let i = 0; i < 5; i += 1) await Promise.resolve();
  });

beforeEach(() => {
  vi.mocked(api.get).mockImplementation(async (path: string) =>
    path === "/diagrams/d1" ? { id: "d1", name: "Landscape", type: "free", data: { xml: "" } } : [],
  );
  vi.mocked(api.patch).mockResolvedValue({} as never);
  vi.mocked(shapes.scanDiagramItems).mockReturnValue({
    pendingCards: [],
    pendingRels: [],
    syncedFS: [],
    syncedChildren: [],
  } as never);
  vi.mocked(shapes.collectExistingCardCellIds).mockReturnValue([]);
  vi.mocked(shapes.collectExistingEdgeRelations).mockReturnValue([]);
});
afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
});

describe("DiagramEditor ignores a message that is not DrawIO's", () => {
  const foreign: Array<[string, () => unknown, string]> = [
    ["another window on another origin", () => ({}), "https://attacker.example"],
    ["another window on this origin", () => ({}), OWN],
    ["the frame's window on another origin", frameSource, "https://attacker.example"],
    ["this window's name on another origin", () => window, "https://attacker.example"],
    ["no window", () => null, ""],
  ];

  it.each(foreign)("saves and leaves nothing for %s", async (_name, source, origin) => {
    await openEditor();
    send({ event: "save", xml: "<forged/>", exit: true }, source(), origin);
    send({ event: "export", data: THUMB }, source(), origin);
    send({ event: "exit", modified: true, xml: "<forged/>" }, source(), origin);
    send({ event: "exit" }, source(), origin);
    send({ event: "librariesChanged", libraries: "uml" }, source(), origin);
    send({ event: "insertCard" }, source(), origin);
    await settle();
    expect(api.patch).not.toHaveBeenCalled();
    expect(framePost).not.toHaveBeenCalled();
    expect(screen.queryByText("viewer page")).toBeNull();
    expect(screen.queryByTestId("insert")).toBeNull();
    expect(screen.getByText("Landscape")).toBeInTheDocument();
  });
});

describe("DiagramEditor acts on DrawIO's own messages", () => {
  it("saves what the frame posts, then leaves on Save & Exit", async () => {
    await openEditor();
    fromFrame({ event: "save", xml: XML, exit: true });
    fromFrame({ event: "export", data: THUMB });
    expect(await screen.findByText("viewer page")).toBeInTheDocument();
    expect(api.patch).toHaveBeenCalledTimes(1);
    expect(api.patch).toHaveBeenCalledWith("/diagrams/d1", {
      data: expect.objectContaining({ xml: XML, thumbnail: THUMB }),
    });
  });

  it("answers the frame on DrawIO's origin, never on any origin", async () => {
    await openEditor();
    fromFrame({ event: "save", xml: XML });
    expect(framePost.mock.calls).toEqual([
      [JSON.stringify({ action: "export", format: "svg", spinKey: "saving" }), OWN],
      [JSON.stringify({ action: "status", messageKey: "allChangesSaved", modified: false }), OWN],
    ]);
  });

  it("still skips text that is not JSON", async () => {
    await openEditor();
    expect(() => fromFrame("not json")).not.toThrow();
    expect(framePost).not.toHaveBeenCalled();
  });

  it("takes the events its own plugged-in code posts, which arrive from this window", async () => {
    await openEditor();
    fromOwnWindow({ event: "insertCard", x: 1, y: 2 });
    expect(await screen.findByTestId("insert")).toBeInTheDocument();
    fromOwnWindow({ event: "cardClicked", cardId: "card-7" });
    await waitFor(() => expect(screen.getByTestId("side")).toHaveTextContent("card-7"));
  });
});

/* ── the code plugged into the frame ─────────────────────────────── */

function cell(id: string, attrs: Record<string, string> | null, parent: unknown = null) {
  return {
    id,
    parent,
    edge: false,
    getId: () => id,
    value: attrs ? { getAttribute: (k: string) => attrs[k] ?? null } : null,
  };
}

/** A DrawIO window whose `Draw.loadPlugin` hands the plugin a UI, as the real one does. */
function drawioWindow() {
  const parentPost = vi.fn();
  const listeners: Record<string, (sender: unknown, evt: unknown) => void> = {};
  const libraries = { current: "general" };
  const mxSettings = { getLibraries: () => libraries.current, save: () => undefined };
  const popupMenuHandler = { div: null, showMenu: () => "shown", hideMenu: () => "hidden" };
  const ends = { source: null as unknown, target: null as unknown };
  const model = {
    getTerminal: (_edge: unknown, isSource: boolean) => (isSource ? ends.source : ends.target),
    getStyle: (c: { id: string }) => (c.id === "a" ? "rounded=1;fillColor=#111111;" : "fillColor=#222222"),
  };
  const menus = { createPopupMenu: () => undefined };
  const graph = {
    container: { getBoundingClientRect: () => ({ left: 10, top: 20 }), scrollLeft: 0, scrollTop: 0 },
    view: { scale: 1, translate: { x: 0, y: 0 } },
    popupMenuHandler,
    getSwimlaneAt: () => null,
    getDefaultParent: () => null,
    getModel: () => model,
    connectionHandler: {
      addListener: (name: string, fn: (sender: unknown, evt: unknown) => void) => {
        listeners[name] = fn;
      },
    },
  };
  const ui = { editor: { graph }, menus };
  const win = {
    Draw: { loadPlugin: (plugin: (u: unknown) => void) => plugin(ui) },
    document: { querySelector: () => null },
    parent: { postMessage: parentPost },
    mxSettings,
    mxEvent: {
      CONNECT: "connect",
      getClientX: (e: { x: number }) => e.x,
      getClientY: (e: { y: number }) => e.y,
    },
    setInterval: () => 1,
    clearInterval: () => undefined,
    setTimeout: () => 1,
  };
  /** Right-clicks `target` and runs every menu entry the editor added. */
  const runMenu = (target: unknown) => {
    const actions: Array<() => void> = [];
    const menu = {
      addSeparator: () => undefined,
      addItem: (_label: string, _icon: unknown, run: () => void) => actions.push(run),
    };
    (menus.createPopupMenu as (m: unknown, c: unknown, e: unknown) => void)(menu, target, { x: 110, y: 220 });
    actions.forEach((run) => run());
  };
  return { win, parentPost, listeners, ends, libraries, mxSettings, popupMenuHandler, runMenu };
}

describe("DiagramEditor's code inside the frame posts to this page only", () => {
  async function plugIn() {
    const drawio = drawioWindow();
    await openEditor(drawio.win);
    fromFrame({ event: "init" });
    drawio.parentPost.mockClear();
    const posted = () => {
      const calls = drawio.parentPost.mock.calls;
      // Every one of them names this origin as its target.
      expect(calls.map((c) => c[1])).toEqual(calls.map(() => OWN));
      return calls.map((c) => JSON.parse(c[0] as string) as unknown);
    };
    return { ...drawio, posted };
  }

  it("for every entry of a synced card's menu", async () => {
    const { runMenu, posted } = await plugIn();
    runMenu(cell("c1", { cardId: "card-1" }, cell("box", {})));
    expect(posted()).toEqual([
      { event: "cardClicked", cardId: "card-1" },
      { event: "relinkCell", cellId: "c1" },
      { event: "unlinkCell", cellId: "c1" },
      { event: "detachCell", cellId: "c1" },
      { event: "containerizeCell", cellId: "c1" },
      { event: "insertCard", x: 100, y: 200 },
      { event: "createCard", x: 100, y: 200 },
    ]);
  });

  it("for every entry of a plain shape's menu", async () => {
    const { runMenu, posted } = await plugIn();
    runMenu(cell("s1", null));
    expect(posted()).toEqual([
      { event: "relinkCell", cellId: "s1" },
      { event: "convertCell", cellId: "s1" },
      { event: "containerizeCell", cellId: "s1" },
      { event: "insertCard", x: 100, y: 200 },
      { event: "createCard", x: 100, y: 200 },
    ]);
  });

  it("for the menu opening and closing, a library choice and a drawn edge", async () => {
    const { popupMenuHandler, mxSettings, libraries, listeners, ends, posted } = await plugIn();
    expect(popupMenuHandler.showMenu()).toBe("shown");
    expect(popupMenuHandler.hideMenu()).toBe("hidden");
    libraries.current = "general;uml";
    mxSettings.save();
    ends.source = cell("a", { cardId: "card-a", cardType: "Application", label: "A" });
    ends.target = cell("b", { cardId: "card-b", cardType: "Interface", label: "B" });
    listeners.connect(null, { getProperty: () => ({ id: "e1" }) });
    expect(posted()).toEqual([
      { event: "popupMenu", open: true },
      { event: "popupMenu", open: false },
      { event: "librariesChanged", libraries: "general;uml" },
      {
        event: "edgeConnected",
        edgeCellId: "e1",
        sourceCardId: "card-a",
        targetCardId: "card-b",
        sourceType: "Application",
        targetType: "Interface",
        sourceName: "A",
        targetName: "B",
        sourceColor: "#111111",
        targetColor: "#222222",
      },
    ]);
  });
});
