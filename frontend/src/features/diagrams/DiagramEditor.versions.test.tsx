/**
 * DiagramEditor — the version history entry in the More menu and what a
 * restore does to the editor: drop the local draft, reload the diagram through
 * the normal load path, say so. DrawIO never loads in jsdom, so the graph
 * helpers are spies and the dialog is a stub driving the editor's callbacks.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useNavigate } from "react-router";

vi.mock("@/api/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/api/client")>()),
  api: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}));
vi.mock("@/hooks/useMetamodel", () => ({
  useMetamodel: () => ({
    types: [{ key: "Application", label: "Application", icon: "apps", color: "#0f7eb5", fields_schema: [] }],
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

const { stub } = vi.hoisted(() => ({
  stub: (name: string) => ({ default: () => <div data-testid={name} /> }),
}));
vi.mock("@/components/CardDetailSidePanel", () => stub("side"));
vi.mock("./ColorBySelector", () => stub("color-by"));
vi.mock("@/components/cardDisplay/ShowOnCardSelector", () => stub("show-on-card"));
vi.mock("./RelationPickerDialog", () => stub("rel-picker"));
vi.mock("./DiagramSyncPanel", () => stub("sync"));
vi.mock("./InsertCardsDialog", () => stub("insert"));
vi.mock("./CreateOnDiagramDialog", () => stub("create"));
vi.mock("./ExpandMenu", () => stub("expand"));
/** The last `onRestored` the editor handed the dialog, for calls outside React's event batching. */
const { dialogProps } = vi.hoisted(() => ({
  dialogProps: { onRestored: null as null | ((result: unknown, version: number) => void) },
}));
vi.mock("./DiagramVersionsDialog", () => ({
  default: ({
    open,
    diagramId,
    unsavedChanges,
    onClose,
    onRestored,
  }: {
    open: boolean;
    diagramId: string;
    unsavedChanges?: boolean;
    onClose: () => void;
    onRestored: (result: unknown, version: number) => void;
  }) => {
    dialogProps.onRestored = onRestored;
    return open ? (
      <div data-testid="versions-dialog" data-diagram={diagramId} data-unsaved={String(unsavedChanges)}>
        <button onClick={() => onRestored({ id: diagramId, version_no: 5 }, 2)}>restore-v2</button>
        <button onClick={onClose}>close-versions</button>
      </div>
    ) : null;
  },
}));

import i18n from "@/i18n";
import { api } from "@/api/client";
import { AuthProvider } from "@/hooks/AuthContext";
import type { User } from "@/types";
import * as shapes from "./drawio-shapes";
import DiagramEditor from "./DiagramEditor";

const admin = {
  id: "u1",
  email: "a@x",
  display_name: "Admin",
  permissions: { "*": true },
  ui_preferences: {},
} as unknown as User;

const viewerOnly = {
  ...admin,
  permissions: { "diagrams.view": true },
} as unknown as User;

const DRAFT_KEY = "turbo-ea-diagram-draft-d1";
const twoPages = (label: string) =>
  `<mxfile><diagram id="p1" name="Page-1"><mxGraphModel><root><mxCell id="0"/>` +
  `<mxCell id="s" value="${label}"/></root></mxGraphModel></diagram>` +
  `<diagram id="p2" name="Page-2"><mxGraphModel><root><mxCell id="0"/></root></mxGraphModel></diagram></mxfile>`;

let stored: Record<string, unknown> = {};

function renderEditor(user: User = admin) {
  return render(
    <MemoryRouter initialEntries={["/diagrams/d1/edit"]}>
      <AuthProvider user={user} refreshUser={async () => {}}>
        <Routes>
          <Route path="/diagrams/:id/edit" element={<DiagramEditor />} />
          <Route path="/diagrams/:id" element={<div data-testid="viewer-route" />} />
        </Routes>
      </AuthProvider>
    </MemoryRouter>,
  );
}

async function openVersionsFromMenu() {
  fireEvent.click(screen.getByRole("button", { name: "More actions" }));
  const menu = await screen.findByRole("menu");
  fireEvent.click(within(menu).getByRole("menuitem", { name: /Version history/ }));
  return screen.findByTestId("versions-dialog");
}

const diagramLoads = () => vi.mocked(api.get).mock.calls.filter(([p]) => p === "/diagrams/d1").length;

beforeEach(() => {
  localStorage.clear();
  stored = { xml: twoPages("current") };
  vi.mocked(api.get).mockImplementation(async (path: string) => {
    if (path === "/diagrams/d1") return { id: "d1", name: "Landscape", type: "free", data: stored };
    return [];
  });
  vi.mocked(shapes.scanDiagramItems).mockReturnValue({
    pendingCards: [],
    pendingRels: [],
    syncedFS: [],
    syncedChildren: [],
  } as never);
  vi.mocked(shapes.scanSyncedRelationEdges).mockReturnValue([]);
  vi.mocked(shapes.applyViewToGraph).mockReturnValue({ restored: 0, painted: 0 } as never);
  vi.mocked(shapes.readCardCellBoxes).mockReturnValue([]);
});
afterEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
});

describe("DiagramEditor version history", () => {
  it("offers Version history in the More menu, as a MenuItem, and opens the dialog for this diagram", async () => {
    renderEditor();
    await screen.findByText("Landscape");
    expect(screen.queryByTestId("versions-dialog")).toBeNull();

    const dialog = await openVersionsFromMenu();
    expect(dialog.dataset.diagram).toBe("d1");
    expect(dialog.dataset.unsaved).toBe("false");
    // The menu closed behind it.
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());

    fireEvent.click(within(dialog).getByText("close-versions"));
    await waitFor(() => expect(screen.queryByTestId("versions-dialog")).toBeNull());
  });

  it("tells the dialog when DrawIO holds unsaved changes", async () => {
    renderEditor();
    await screen.findByText("Landscape");
    const frame = document.querySelector("iframe")!;
    (frame.contentWindow as unknown as { __turboUi: unknown }).__turboUi = { editor: { modified: true } };

    const dialog = await openVersionsFromMenu();
    expect(dialog.dataset.unsaved).toBe("true");
  });

  it("after a restore drops the local draft, reloads the diagram and says which version came back", async () => {
    renderEditor();
    await screen.findByText("Landscape");
    expect(diagramLoads()).toBe(1);
    const dialog = await openVersionsFromMenu();

    // What the server now holds, and a draft of the replaced canvas.
    stored = { xml: twoPages("restored") };
    localStorage.setItem(
      DRAFT_KEY,
      JSON.stringify({ xml: twoPages("unsaved edit"), savedAt: new Date().toISOString() }),
    );
    fireEvent.click(within(dialog).getByText("restore-v2"));

    expect(await screen.findByText("Version 2 restored.")).toBeInTheDocument();
    await waitFor(() => expect(diagramLoads()).toBe(2));
    expect(localStorage.getItem(DRAFT_KEY)).toBeNull();
    await screen.findByText("Landscape");
    // No draft banner fighting the restored file, and the dialog is gone.
    expect(screen.queryByText(/were found locally/)).toBeNull();
    expect(screen.queryByTestId("versions-dialog")).toBeNull();
  });

  it("is not reachable without diagrams.manage: the editor sends the reader to the viewer", async () => {
    renderEditor(viewerOnly);
    expect(await screen.findByTestId("viewer-route")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "More actions" })).toBeNull();
    expect(screen.queryByText("Version history")).toBeNull();
  });

  it("reloads the editor on every restore, not only the first", async () => {
    renderEditor();
    await screen.findByText("Landscape");
    for (const n of [2, 3]) {
      const dialog = await openVersionsFromMenu();
      fireEvent.click(within(dialog).getByText("restore-v2"));
      await waitFor(() => expect(diagramLoads()).toBe(n));
      await screen.findByText("Landscape");
      await waitFor(() => expect(screen.queryByTestId("versions-dialog")).toBeNull());
    }
  });

  it("lets the reader dismiss the restore notice", async () => {
    renderEditor();
    await screen.findByText("Landscape");
    const dialog = await openVersionsFromMenu();
    fireEvent.click(within(dialog).getByText("restore-v2"));
    expect(await screen.findByRole("alert")).toHaveTextContent("Version 2 restored.");
    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
  });

  it("words the restore notice in the language the reader has switched to", async () => {
    renderEditor();
    await screen.findByText("Landscape");
    const dialog = await openVersionsFromMenu();
    try {
      await act(async () => {
        await i18n.changeLanguage("de");
      });
      fireEvent.click(within(dialog).getByText("restore-v2"));
      const notice = i18n.t("versions.restored", { ns: "diagrams", lng: "de", version: 2 });
      expect(notice).not.toBe("Version 2 restored.");
      expect(await screen.findByRole("alert")).toHaveTextContent(notice);
    } finally {
      await act(async () => {
        await i18n.changeLanguage("en");
      });
    }
  });

  it("opens another diagram's editor afresh, offering that diagram's own local draft", async () => {
    vi.mocked(api.get).mockImplementation(async (path: string) => {
      if (path === "/diagrams/d1") return { id: "d1", name: "Landscape", type: "free", data: stored };
      if (path === "/diagrams/d2") return { id: "d2", name: "Other", type: "free", data: { xml: twoPages("server") } };
      return [];
    });
    localStorage.setItem(
      "turbo-ea-diagram-draft-d2",
      JSON.stringify({ xml: twoPages("unsaved edit"), savedAt: new Date().toISOString() }),
    );
    function OpenOther() {
      const navigate = useNavigate();
      return <button onClick={() => navigate("/diagrams/d2/edit")}>open-d2</button>;
    }
    render(
      <MemoryRouter initialEntries={["/diagrams/d1/edit"]}>
        <AuthProvider user={admin} refreshUser={async () => {}}>
          <Routes>
            <Route
              path="/diagrams/:id/edit"
              element={
                <>
                  <OpenOther />
                  <DiagramEditor />
                </>
              }
            />
          </Routes>
        </AuthProvider>
      </MemoryRouter>,
    );
    await screen.findByText("Landscape");
    expect(screen.queryByText(/were found locally/)).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "open-d2" }));
    expect(await screen.findByText("Other")).toBeInTheDocument();
    expect(await screen.findByText(/were found locally/)).toBeInTheDocument();
  });

  it("tells the dialog there is unsaved work while cards or relations wait to be synced", async () => {
    vi.mocked(shapes.scanDiagramItems).mockReturnValue({
      pendingCards: [{ cellId: "c1", tempId: "p1", type: "Application", name: "New app" }],
      pendingRels: [],
      syncedFS: [],
      syncedChildren: [],
    } as never);
    renderEditor();
    await screen.findByText("Landscape");
    // DrawIO itself reports nothing unsaved.
    (document.querySelector("iframe")!.contentWindow as unknown as { __turboUi: unknown }).__turboUi = {
      editor: { modified: false },
    };
    // Opening the sync panel scans the canvas: one card waits to be synced.
    fireEvent.click(screen.getByLabelText("Synchronise diagram with inventory").querySelector("button")!);
    expect(await screen.findByLabelText("1 unsynced change — click to review")).toBeInTheDocument();

    const dialog = await openVersionsFromMenu();
    expect(dialog.dataset.unsaved).toBe("true");
  });

  it("tells the dialog nothing is unsaved when the DrawIO frame cannot be read", async () => {
    renderEditor();
    await screen.findByText("Landscape");
    Object.defineProperty(document.querySelector("iframe")!, "contentWindow", {
      get() {
        throw new Error("frame not ready");
      },
      configurable: true,
    });
    const dialog = await openVersionsFromMenu();
    expect(dialog.dataset.unsaved).toBe("false");
  });

  it("writes no draft of the replaced canvas once a restore is accepted, even before the reload", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      renderEditor();
      await screen.findByText("Landscape");
      await openVersionsFromMenu();
      (document.querySelector("iframe")!.contentWindow as unknown as { __turboUi: unknown }).__turboUi = {
        editor: { modified: true },
        getFileData: () => twoPages("unsaved edit"),
      };
      // The dialog reports the restore from its awaited request, outside any
      // event handler, so React reloads the editor on a later task; the 5 s
      // autosave can tick in between.
      dialogProps.onRestored!({ id: "d1", version_no: 5 }, 2);
      vi.advanceTimersByTime(5000);
      expect(localStorage.getItem(DRAFT_KEY)).toBeNull();

      expect(await screen.findByText("Version 2 restored.")).toBeInTheDocument();
      await waitFor(() => expect(diagramLoads()).toBe(2));
      await screen.findByText("Landscape");
      expect(screen.queryByText(/were found locally/)).toBeNull();
    } finally {
      await act(async () => {});
      vi.useRealTimers();
    }
  });
});
