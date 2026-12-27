import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";

/* ── mocks ─────────────────────────────────────────────────────── */

// Keep `isAbortError` / `ApiError` real: `useAbortableEffect` imports the
// former from this module, and these tests exercise the error path.
vi.mock("@/api/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/api/client")>()),
  api: { get: vi.fn(), post: vi.fn() },
}));
vi.mock("@/hooks/useMetamodel", () => ({
  useMetamodel: () => ({
    types: [
      {
        key: "Application",
        label: "Application",
        icon: "apps",
        color: "#0f7eb5",
        fields_schema: [
          {
            section: "Main",
            fields: [
              {
                key: "criticality",
                label: "Criticality",
                type: "single_select",
                options: [
                  { key: "high", label: "Highly critical", color: "#ff0000" },
                  { key: "low", label: "Barely critical", color: "#00ff00" },
                ],
              },
            ],
          },
        ],
      },
    ],
    relationTypes: [],
    loading: false,
  }),
}));
// Drags in the whole cards feature; this shows which card it was opened on.
vi.mock("@/components/CardDetailSidePanel", () => ({
  default: ({ cardId, open }: { cardId: string | null; open: boolean }) =>
    open ? <div data-testid="side-panel">{cardId}</div> : null,
}));
// jsdom never fires `Image.onload`, so the real composer would hang. Partial:
// `drawio-shapes` reads the module's pure helpers when it paints the style.
vi.mock("./cardLogoImage", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./cardLogoImage")>()),
  composeCardLogoImage: vi.fn(async () => "data:image/png;base64,AAA"),
}));

import { api, ApiError } from "@/api/client";
import { AuthProvider } from "@/hooks/AuthContext";
import { CARD_IDS_CHUNK } from "@/api/cardsByIds";
import type { User } from "@/types";
import DiagramViewer from "./DiagramViewer";
import { composeCardLogoImage } from "./cardLogoImage";
import { DEFAULT_LAYER_COLOR } from "@/theme/tokens";
import { relationEdgeStyle } from "./drawio-shapes";

const mockGet = vi.mocked(api.get);

const admin = { id: "u1", email: "a@x", display_name: "Admin", permissions: { "*": true } } as unknown as User;

function cardCell(cardId: string): string {
  return (
    `<object label="${cardId}" cardId="${cardId}" cardType="Application" id="c-${cardId}">` +
    `<mxCell style="rounded=1;fillColor=#0f7eb5" vertex="1" parent="1">` +
    `<mxGeometry x="0" y="0" width="180" height="50" as="geometry"/>` +
    `</mxCell></object>`
  );
}

function diagramXml(cardIds: string[]): string {
  return (
    `<mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/>` +
    cardIds.map(cardCell).join("") +
    `</root></mxGraphModel>`
  );
}

function diagram(cardIds: string[]) {
  return { id: "d1", name: "Big Landscape", type: "free", data: { xml: diagramXml(cardIds) } };
}

function idsOf(path: string): string[] {
  return decodeURIComponent(path.slice("/cards?ids=".length)).split(",");
}

function renderViewer(user: User = admin) {
  return render(
    <AuthProvider user={user} refreshUser={async () => {}}>
      <MemoryRouter initialEntries={["/diagrams/d1"]}>
        <Routes>
          <Route path="/diagrams/:id" element={<DiagramViewer />} />
        </Routes>
      </MemoryRouter>
    </AuthProvider>,
  );
}

const iframe = () => document.querySelector("iframe");

/* ── tests ─────────────────────────────────────────────────────── */

describe("DiagramViewer", () => {
  beforeEach(() => {
    mockGet.mockReset();
  });

  it("still renders the diagram when the card lookup fails (#1093)", async () => {
    // The lookup only decorates the canvas with logos. A 414 from the proxy on
    // a big diagram used to be reported as a missing diagram.
    const d = diagram(["card-1"]);
    mockGet.mockImplementation(async (path: string) => {
      if (path === "/diagrams/d1") return d;
      if (path.startsWith("/cards?ids=")) throw new ApiError("HTTP 414", 414, null);
      throw new Error(`unexpected path ${path}`);
    });
    renderViewer();
    await waitFor(() => expect(iframe()).not.toBeNull());
    expect(screen.getByText("Big Landscape")).toBeInTheDocument();
    expect(screen.queryByText("Diagram not found")).not.toBeInTheDocument();
    // Exactly the stored document, logos and all left as they were.
    expect(iframe()!.getAttribute("src")).toContain(encodeURIComponent(d.data.xml));
  });

  it("shows not-found only when the diagram itself cannot be loaded", async () => {
    mockGet.mockImplementation(async () => {
      throw new ApiError("HTTP 404", 404, null);
    });
    renderViewer();
    await waitFor(() =>
      expect(screen.getByText("Diagram not found")).toBeInTheDocument(),
    );
    expect(iframe()).toBeNull();
  });

  it("looks the cards up in batches that fit one request line", async () => {
    const ids = Array.from({ length: CARD_IDS_CHUNK + 50 }, (_, i) => `card-${i}`);
    mockGet.mockImplementation(async (path: string) => {
      if (path === "/diagrams/d1") return diagram(ids);
      if (path.startsWith("/cards?ids=")) {
        return { items: idsOf(path).map((id) => ({ id, name: id, type: "Application" })) };
      }
      throw new Error(`unexpected path ${path}`);
    });
    renderViewer();
    await waitFor(() => expect(iframe()).not.toBeNull());
    const cardCalls = mockGet.mock.calls.filter((c) =>
      (c[0] as string).startsWith("/cards?ids="),
    );
    expect(cardCalls).toHaveLength(2);
    for (const c of cardCalls) {
      expect(idsOf(c[0] as string).length).toBeLessThanOrEqual(CARD_IDS_CHUNK);
      expect(c[1]).toHaveProperty("signal");
    }
  });

  it("paints a card's logo into the document it hands DrawIO", async () => {
    const d = diagram(["card-1"]);
    mockGet.mockImplementation(async (path: string) => {
      if (path === "/diagrams/d1") return d;
      if (path.startsWith("/cards?ids=")) {
        return {
          items: [
            { id: "card-1", name: "card-1", type: "Application", logo_updated_at: "2026-01-01" },
          ],
        };
      }
      throw new Error(`unexpected path ${path}`);
    });
    renderViewer();
    await waitFor(() => expect(iframe()).not.toBeNull());
    const src = decodeURIComponent(iframe()!.getAttribute("src")!.split("#R")[1]);
    expect(src).toContain("data:image/png;base64,AAA");
    expect(src).not.toBe(d.data.xml);
  });

  it("hands an ArchiMate-notation diagram to DrawIO untouched, even when its cards have logos", async () => {
    // A stencil cell takes no logo: the viewer's XML pass must leave it as saved.
    const stencil =
      "shape=mxgraph.archimate4.element;appType=comp;archiType=square;archiDomain=application;" +
      "outlineConnect=0;whiteSpace=wrap;html=1;fillColor=#B0D0D9;fontColor=#000000;strokeColor=#000000;fontSize=12;fontStyle=1";
    const xml = diagramXml(["card-1"]).replace("rounded=1;fillColor=#0f7eb5", stencil);
    mockGet.mockImplementation(async (path: string) => {
      if (path === "/diagrams/d1") return { id: "d1", name: "ArchiMate view", type: "free", data: { xml, notation: "archimate" } };
      if (path.startsWith("/cards?ids=")) {
        return { items: [{ id: "card-1", name: "card-1", type: "Application", logo_updated_at: "2026-01-01" }] };
      }
      throw new Error(`unexpected path ${path}`);
    });
    renderViewer();
    await waitFor(() => expect(iframe()).not.toBeNull());
    expect(mockGet.mock.calls.some(([p]) => String(p).startsWith("/cards?ids="))).toBe(true);
    const src = decodeURIComponent(iframe()!.getAttribute("src")!.split("#R")[1]);
    expect(src).toBe(xml);
  });

  it("composes each logo on its type's colour, the default layer colour for an unknown type", async () => {
    vi.mocked(composeCardLogoImage).mockClear();
    mockGet.mockImplementation(async (path: string) => {
      if (path === "/diagrams/d1") return diagram(["card-1", "card-2"]);
      if (path.startsWith("/cards?ids=")) {
        return {
          items: [
            { id: "card-1", name: "A", type: "Application", logo_updated_at: "2026-01-01" },
            { id: "card-2", name: "B", type: "Mystery", logo_updated_at: "2026-01-01" },
          ],
        };
      }
      throw new Error(`unexpected path ${path}`);
    });
    renderViewer();
    await waitFor(() => expect(iframe()).not.toBeNull());
    const calls = vi.mocked(composeCardLogoImage).mock.calls.map((c) => c.slice(1));
    expect(calls).toEqual(
      expect.arrayContaining([
        ["apps", "#0f7eb5", 180, 50],
        [undefined, DEFAULT_LAYER_COLOR, 180, 50],
      ]),
    );
    expect(calls).toHaveLength(2);
  });

  describe("colour legend", () => {
    function mockWithView(view: unknown, items: unknown[]) {
      const d = { ...diagram(["card-1", "card-2"]), data: { ...diagram(["card-1", "card-2"]).data, view } };
      mockGet.mockImplementation(async (path: string) => {
        if (path === "/diagrams/d1") return d;
        if (path.startsWith("/cards?ids=")) return { items };
        throw new Error(`unexpected path ${path}`);
      });
    }

    it("shows the saved colour-by legend, read-only", async () => {
      mockWithView({ kind: "card_fields", fields: { Application: "criticality" } }, [
        { id: "card-1", name: "A", type: "Application", attributes: { criticality: "high" } },
        { id: "card-2", name: "B", type: "Application", attributes: {} },
      ]);
      renderViewer();
      await waitFor(() => expect(screen.getByText("Application · Criticality")).toBeInTheDocument());
      expect(screen.getByText("Highly critical")).toBeInTheDocument();
      expect(screen.getByText("Barely critical")).toBeInTheDocument();
      // card-2 has no value, so the "no value" swatch belongs in the key.
      expect(screen.getByText("No value")).toBeInTheDocument();
      expect(screen.getByText("1 cell colored")).toBeInTheDocument();
      // The viewer cannot change the view, so it offers no reset.
      expect(screen.queryByRole("button", { name: "Reset to card colors" })).toBeNull();
      // One card lookup feeds both the logos and the legend.
      expect(mockGet.mock.calls.filter((c) => (c[0] as string).startsWith("/cards?ids="))).toHaveLength(1);
    });

    it("shows no legend when the diagram is coloured by card type", async () => {
      mockWithView({ kind: "card_type" }, [
        { id: "card-1", name: "A", type: "Application", attributes: { criticality: "high" } },
      ]);
      renderViewer();
      await waitFor(() => expect(iframe()).not.toBeNull());
      expect(screen.queryByText("Highly critical")).toBeNull();
    });
  });
});

describe("DiagramViewer — relation verbs on an ArchiMate diagram", () => {
  // The editor writes the verb's visibility into each relation edge's own
  // style (`noLabel=1`); the viewer must hand that to DrawIO as saved, logo
  // pass included, and the label value (the forward verb) stays on the edge.
  const edgeStyle = relationEdgeStyle({ hideLabel: true, archimate: { relationship: "serving", inverse: true } });
  const edge =
    `<object label="uses" relationType="relAppToITC" relationId="r1" id="e1">` +
    `<mxCell style="${edgeStyle}" edge="1" parent="1" source="c-card-1" target="c-card-2">` +
    `<mxGeometry relative="1" as="geometry"/></mxCell></object>`;
  const xml = diagramXml(["card-1", "card-2"]).replace("</root>", `${edge}</root>`);

  it("keeps every relation edge's hidden verb, through the logo pass too", async () => {
    mockGet.mockImplementation(async (path: string) => {
      if (path === "/diagrams/d1") return { id: "d1", name: "ArchiMate view", type: "free", data: { xml, notation: "archimate" } };
      if (path.startsWith("/cards?ids=")) {
        // A standard card with a logo makes the viewer rewrite the document.
        return { items: [{ id: "card-1", name: "card-1", type: "Application", logo_updated_at: "2026-01-01" }] };
      }
      throw new Error(`unexpected path ${path}`);
    });
    renderViewer();
    await waitFor(() => expect(iframe()).not.toBeNull());
    await waitFor(() =>
      expect(decodeURIComponent(iframe()!.getAttribute("src")!.split("#R")[1])).toContain("data:image/png"),
    );
    const doc = new DOMParser().parseFromString(
      decodeURIComponent(iframe()!.getAttribute("src")!.split("#R")[1]),
      "text/xml",
    );
    const obj = doc.querySelector('object[id="e1"]')!;
    expect(obj.getAttribute("label")).toBe("uses");
    expect(obj.querySelector("mxCell")!.getAttribute("style")).toBe(edgeStyle);
    expect(edgeStyle.split(";")).toContain("noLabel=1");
  });
});

describe("DiagramViewer — clicks on a card in the frame", () => {
  const OWN = window.location.origin;
  const click = (source: unknown, origin: string, data: unknown = JSON.stringify({ event: "cardClicked", cardId: "card-7" })) =>
    act(() => {
      window.dispatchEvent(new MessageEvent("message", { data, source: source as Window | null, origin }));
    });

  beforeEach(async () => {
    mockGet.mockReset();
    mockGet.mockResolvedValue(diagram([]));
    renderViewer();
    await screen.findByText("Big Landscape");
  });

  it("opens the card the frame names", async () => {
    click(iframe()!.contentWindow, OWN);
    expect(await screen.findByTestId("side-panel")).toHaveTextContent("card-7");
  });

  it.each([
    ["another window", () => ({}), "https://attacker.example"],
    ["another window on this origin", () => ({}), OWN],
    ["this page's own window", () => window, OWN],
    ["the frame on another origin", () => iframe()!.contentWindow, "https://attacker.example"],
  ])("opens nothing for %s", (_name, source, origin) => {
    click(source(), origin);
    expect(screen.queryByTestId("side-panel")).toBeNull();
  });

  it.each([
    ["text that is not JSON", "not json"],
    ["another event", JSON.stringify({ event: "init", cardId: "card-7" })],
    ["a card id that is not text", JSON.stringify({ event: "cardClicked", cardId: 7 })],
    ["data that is not text", { event: "cardClicked", cardId: "card-7" }],
  ])("opens nothing for %s from the frame", (_name, data) => {
    expect(() => click(iframe()!.contentWindow, OWN, data)).not.toThrow();
    expect(screen.queryByTestId("side-panel")).toBeNull();
  });
});

describe("DiagramViewer — version history", () => {
  const reader = { ...admin, permissions: { "diagrams.view": true } } as unknown as User;
  const versions = [
    { id: "v2", version_no: 2, kind: "save", restored_from: null, created_at: "2026-12-01T10:00:00Z",
      saved_by: { id: "u1", display_name: "Admin" }, saved_via: "web", page_count: 1, xml_chars: 10, is_current: true },
    { id: "v1", version_no: 1, kind: "save", restored_from: null, created_at: "2026-11-01T10:00:00Z",
      saved_by: { id: "u1", display_name: "Admin" }, saved_via: "web", page_count: 1, xml_chars: 10, is_current: false },
  ];

  beforeEach(() => {
    mockGet.mockReset();
    vi.mocked(api.post).mockReset();
  });

  it("is not offered without diagrams.manage", async () => {
    mockGet.mockResolvedValue(diagram([]));
    renderViewer(reader);
    await screen.findByText("Big Landscape");
    expect(screen.queryByText("Version history")).toBeNull();
    expect(screen.queryByRole("button", { name: /earlier versions/ })).toBeNull();
  });

  it("opens the history from the toolbar, and a restore draws the diagram again", async () => {
    let current = diagramXml([]).replace("</root>", '<mxCell id="x" value="before"/></root>');
    mockGet.mockImplementation(async (path: string) => {
      if (path === "/diagrams/d1") return { id: "d1", name: "Big Landscape", type: "free", data: { xml: current } };
      if (path === "/diagrams/d1/versions") return versions;
      throw new Error(`unexpected path ${path}`);
    });
    vi.mocked(api.post).mockImplementation(async () => {
      current = diagramXml([]).replace("</root>", '<mxCell id="x" value="restored"/></root>');
      return { id: "d1", name: "Big Landscape", card_ids: [], version_no: 3 };
    });
    renderViewer();
    await screen.findByText("Big Landscape");
    expect(decodeURIComponent(iframe()!.getAttribute("src")!.split("#R")[1])).toContain("before");

    const open = screen.getByRole("button", { name: "See earlier versions of this diagram and restore one" });
    expect(open).toHaveTextContent("Version history");
    fireEvent.click(open);
    const row = await screen.findByTestId("diagram-version-1");
    fireEvent.click(within(row).getByRole("button", { name: /Restore$/ }));
    const confirm = await screen.findByRole("dialog", { name: "Restore version 1?" });
    fireEvent.click(within(confirm).getByRole("button", { name: /Restore$/ }));

    await waitFor(() =>
      expect(decodeURIComponent(iframe()!.getAttribute("src")!.split("#R")[1])).toContain("restored"),
    );
    expect(api.post).toHaveBeenCalledWith("/diagrams/d1/versions/v1/restore");
    expect(await screen.findByText("Version 1 restored.")).toBeInTheDocument();
    expect(mockGet.mock.calls.filter(([p]) => p === "/diagrams/d1")).toHaveLength(2);
  });

  it("closes the history with Close and leaves the diagram as it is", async () => {
    mockGet.mockImplementation(async (path: string) => {
      if (path === "/diagrams/d1") return diagram([]);
      if (path === "/diagrams/d1/versions") return versions;
      throw new Error(`unexpected path ${path}`);
    });
    renderViewer();
    await screen.findByText("Big Landscape");
    fireEvent.click(screen.getByRole("button", { name: "See earlier versions of this diagram and restore one" }));
    const history = await screen.findByRole("dialog", { name: "Version history" });
    fireEvent.click(within(history).getByRole("button", { name: "Close" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Version history" })).toBeNull());
    expect(api.post).not.toHaveBeenCalled();
    expect(mockGet.mock.calls.filter(([p]) => p === "/diagrams/d1")).toHaveLength(1);
  });

  it("closes the history on each restore, and every restore draws the diagram again", async () => {
    let restores = 0;
    let current = diagramXml([]).replace("</root>", '<mxCell id="x" value="before"/></root>');
    mockGet.mockImplementation(async (path: string) => {
      if (path === "/diagrams/d1") return { id: "d1", name: "Big Landscape", type: "free", data: { xml: current } };
      if (path === "/diagrams/d1/versions") return versions;
      throw new Error(`unexpected path ${path}`);
    });
    vi.mocked(api.post).mockImplementation(async () => {
      restores += 1;
      current = diagramXml([]).replace("</root>", `<mxCell id="x" value="restore-${restores}"/></root>`);
      return { id: "d1", name: "Big Landscape", card_ids: [], version_no: 2 + restores };
    });
    renderViewer();
    await screen.findByText("Big Landscape");

    for (const n of [1, 2]) {
      fireEvent.click(await screen.findByRole("button", { name: "See earlier versions of this diagram and restore one" }));
      const row = await screen.findByTestId("diagram-version-1");
      fireEvent.click(within(row).getByRole("button", { name: /Restore$/ }));
      const confirm = await screen.findByRole("dialog", { name: "Restore version 1?" });
      fireEvent.click(within(confirm).getByRole("button", { name: /Restore$/ }));
      await waitFor(() =>
        expect(decodeURIComponent(iframe()!.getAttribute("src")!.split("#R")[1])).toContain(`restore-${n}`),
      );
      await waitFor(() => expect(screen.queryByRole("dialog", { name: "Version history" })).toBeNull());
    }
    expect(mockGet.mock.calls.filter(([p]) => p === "/diagrams/d1")).toHaveLength(3);
  });

  it("draws Version history in the toolbar like the Edit button beside it", async () => {
    mockGet.mockResolvedValue(diagram([]));
    renderViewer();
    await screen.findByText("Big Landscape");
    const history = getComputedStyle(screen.getByRole("button", { name: "See earlier versions of this diagram and restore one" }));
    const edit = getComputedStyle(screen.getByRole("button", { name: "Open the diagram in the editor" }));
    expect(history.textTransform).toBe(edit.textTransform);
    expect(history.fontSize).toBe(edit.fontSize);
    expect(history.textTransform).toBe("none");
  });
});
