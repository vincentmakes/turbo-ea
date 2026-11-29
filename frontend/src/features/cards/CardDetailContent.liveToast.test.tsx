/**
 * The live-update toast: when a live re-read changes what is on screen, the
 * card page says who changed what, with a Show action that jumps there — and
 * stays quiet for the viewer's own writes, for re-reads that change nothing
 * visible, and while the tab is hidden.
 */
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import React from "react";
import Drawer from "@mui/material/Drawer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/api/client", () => {
  class ApiError extends Error {
    status: number;
    constructor(message: string, status: number) {
      super(message);
      this.status = status;
    }
  }
  return {
    api: { get: vi.fn(), put: vi.fn(), patch: vi.fn(), post: vi.fn(), delete: vi.fn() },
    ApiError,
    isAbortError: (e: unknown) => e instanceof Error && e.name === "AbortError",
    isAuthenticated: () => true,
  };
});
const toastFailure = vi.hoisted(() => ({ armed: false }));
vi.mock("./liveChangeSummary", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./liveChangeSummary")>();
  return {
    ...actual,
    liveChangeAreas: (...args: Parameters<typeof actual.liveChangeAreas>) => {
      if (toastFailure.armed) throw new TypeError("a malformed section");
      return actual.liveChangeAreas(...args);
    },
  };
});
vi.mock("@/hooks/useEventStream", () => import("@/test/hooks").then((m) => m.useEventStreamModule()));
vi.mock("@/hooks/useMetamodel", () => ({ useMetamodel: vi.fn() }));
vi.mock("@/hooks/useCalculatedFields", () => ({
  useCalculatedFields: () => ({ calculatedFields: {}, isCalculated: () => false, loading: false }),
}));
vi.mock("@/hooks/useCurrency", () => ({
  useCurrency: () => ({ fmt: (v: number) => `$${v}`, fmtShort: (v: number) => `$${v}`, symbol: "$" }),
}));
vi.mock("@/hooks/usePpmEnabled", () => ({ usePpmEnabled: () => ({ ppmEnabled: false }) }));
vi.mock("@/hooks/useGrcEnabled", () => ({ useGrcEnabled: () => ({ grcEnabled: false }) }));
vi.mock("@/hooks/useCardTabActivity", () => ({
  useCardTabActivity: () => ({ hasUpdates: () => false, noteVisit: () => {} }),
}));
vi.mock("@/hooks/AuthContext", () => ({
  useOptionalAuthUser: () => null,
  useAuthContext: () => ({ user: { id: "u1", permissions: { "*": true } } }),
}));
vi.mock("@/hooks/usePermissions", () => ({ usePermissions: () => ({ can: () => true }) }));

vi.mock("@/components/EolLinkSection", () => ({ default: () => null }));
vi.mock("@/features/bpm/ProcessFlowTab", () => ({ default: () => null }));
vi.mock("@/features/bpm/ProcessAssessmentPanel", () => ({ default: () => null }));
vi.mock("@/features/cards/sections/SoAWTab", () => ({ default: () => null }));
vi.mock("@/features/cards/sections/RelationLifecyclesPanel", () => ({ default: () => null }));

const editingCbs = vi.hoisted(() => ({}) as Record<string, (editing: boolean) => void>);
const saves = vi.hoisted(
  () => ({}) as Record<string, (updates: Record<string, unknown>) => Promise<void>>,
);
const relationWrite = vi.hoisted(() => ({ resolve: null as null | ((v: unknown) => void) }));
vi.mock("@/features/cards/sections", async () => {
  const React = await import("react");
  const { useTrackOwnCardWrite } = await import("@/features/cards/ownCardWrite");
  const { hierarchyChildrenSignature, relationListSignature, useReportLiveList } = await import(
    "@/features/cards/liveListChange"
  );
  const { customSectionAnchor } = await import("@/features/cards/dataQualityJump");
  const { api } = await import("@/api/client");
  const stub = () => null;
  /** A section root as the real ones render it: its anchor id, and the
   *  `expandOn` it was last handed. */
  const anchored =
    (name: string, id: string) =>
    ({
      expandOn,
      onEditingChange,
      onSave,
    }: {
      expandOn?: number;
      onEditingChange?: (editing: boolean) => void;
      onSave?: (updates: Record<string, unknown>) => Promise<void>;
    }) => {
      if (onEditingChange) editingCbs[name] = onEditingChange;
      if (onSave) saves[name] = onSave;
      return <div id={id} data-testid={name} data-expand={expandOn ?? ""} />;
    };
  /** Like the real list sections: the refresh effect's load reports with the
   *  refresh key it was started for. */
  const listSection =
    (key: "hierarchy" | "successors", id: string, path: string) =>
    function ListStub({ refreshKey, expandOn }: { refreshKey?: number; expandOn?: number }) {
      const report = useReportLiveList();
      React.useEffect(() => {
        void api.get<unknown>(path).then((data) => {
          report(
            key,
            key === "hierarchy"
              ? hierarchyChildrenSignature(data as never)
              : relationListSignature(data as never),
            refreshKey,
          );
        });
      }, [refreshKey, report]);
      return <div id={id} data-testid={key} data-expand={expandOn ?? ""} />;
    };
  return {
    DescriptionSection: anchored("description", "card-section-description"),
    LifecycleSection: anchored("lifecycle", "card-section-lifecycle"),
    HierarchySection: listSection(
      "hierarchy",
      "card-section-hierarchy",
      "/cards/card-1/hierarchy",
    ),
    SuccessorsSection: listSection(
      "successors",
      "card-section-successors",
      "/relations?card_id=card-1&type=succeeds",
    ),
    TagsSection: anchored("tags", "card-section-tags"),
    AttributeSection: ({
      section,
      expandOn,
      onEditingChange,
    }: {
      section: { section: string };
      expandOn?: number;
      onEditingChange?: (editing: boolean) => void;
    }) => {
      if (onEditingChange) editingCbs.attribute = onEditingChange;
      return (
        <div
          id={customSectionAnchor(section.section)}
          data-testid={`attr-${section.section}`}
          data-expand={expandOn ?? ""}
        />
      );
    },
    // Like the real one: loads its list on every refresh key and reports it
    // with that key; a pick writes a relation through the own-write tracker,
    // a delete writes and reloads (no key), an edit in place reports the list
    // it now shows (no key).
    RelationsSection: function RelationsStub({
      fsId,
      refreshKey,
      expandOn,
    }: {
      fsId: string;
      refreshKey?: number;
      expandOn?: number;
    }) {
      const report = useReportLiveList();
      const trackOwnWrite = useTrackOwnCardWrite();
      const rowsRef = React.useRef<never[]>([]);
      const load = React.useCallback(
        (trigger?: number) =>
          api.get<never[]>(`/relations?card_id=${fsId}`).then((rows) => {
            rowsRef.current = rows;
            report("relations", relationListSignature(rows), trigger);
          }),
        [fsId, report],
      );
      React.useEffect(() => {
        void load(refreshKey);
      }, [load, refreshKey]);
      return (
        <div id="card-section-relations" data-testid="relations" data-expand={expandOn ?? ""}>
          <button
            onClick={() =>
              void trackOwnWrite(() => new Promise((r) => (relationWrite.resolve = r)))
            }
          >
            pick relation
          </button>
          <button
            onClick={() =>
              void trackOwnWrite(() => api.delete("/relations/r1")).then(() => load())
            }
          >
            delete relation
          </button>
          <button
            onClick={() => {
              const edited = rowsRef.current.map((r: { id: string }) => ({
                ...r,
                description: "edited",
              }));
              report("relations", relationListSignature(edited as never));
            }}
          >
            edit relation in place
          </button>
        </div>
      );
    },
    LayeredDependencySection: stub,
    CommentsTab: stub,
    TodosTab: stub,
    StakeholdersTab: stub,
    ResourcesTab: stub,
    AdrsTab: stub,
    HistoryTab: () => <div data-testid="history-tab" />,
    RisksTab: stub,
    ComplianceTab: stub,
    DataQualityPill: stub,
  };
});

import { ApiError, api } from "@/api/client";
import { useMetamodel } from "@/hooks/useMetamodel";
import { resetCardWatch } from "@/hooks/useCardWatch";
import { emitEvent, hookState } from "@/test/hooks";
import { OWN_WRITE_GRACE_MS } from "./useLiveCardUpdates";
import type { Card, Relation } from "@/types";
import CardDetailContent, { LIVE_TOAST_HIDE_MS } from "./CardDetailContent";

/** Longer than any reload a live re-read starts: what lands later is not one. */
const SETTLE_MS = 5000;

const APP_TYPE = {
  key: "Application",
  label: "Application",
  icon: "apps",
  color: "#0f7eb5",
  has_hierarchy: true,
  has_successors: true,
  subtypes: [],
  fields_schema: [
    {
      section: "Cost & Ownership",
      fields: [
        { key: "owner", label: "Owner", type: "text" },
        { key: "budget", label: "Budget", type: "cost" },
      ],
    },
  ],
  section_config: {},
};

const T0 = "2026-11-01T10:00:00Z";
const T1 = "2026-11-01T10:05:00Z";
const card = {
  id: "card-1",
  name: "My App",
  type: "Application",
  description: "",
  status: "ACTIVE",
  approval_status: "DRAFT",
  data_quality: 50,
  lifecycle: { active: "2024-01-01" },
  attributes: { owner: "Ann" },
  tags: [],
  stakeholders: [],
  updated_at: T0,
  updated_by: "u-2",
  updated_by_name: "Old Editor",
  updated_via: "web",
} as unknown as Card;

const perms = {
  can_view: true,
  can_edit: true,
  can_manage_relations: true,
  can_view_costs: true,
} as unknown as Parameters<typeof CardDetailContent>[0]["perms"];

/** Jane moved the active date and the owner. */
const byJane = {
  ...card,
  lifecycle: { active: "2025-02-01" },
  attributes: { owner: "Bob" },
  data_quality: 70,
  updated_at: T1,
  updated_by: "u-9",
  updated_by_name: "Jane Doe",
} as unknown as Card;

let cardOnServer: Card = card;
let relationsOnServer: Relation[] = [];
let childrenOnServer: { id: string; name: string }[] = [];
let lineageOnServer: Relation[] = [];
const rel = (id: string) =>
  ({ id, type: "uses", source_id: "card-1", target_id: `t-${id}` }) as unknown as Relation;

/** A host shaped like the card page: it stores the card it is handed. */
function Host({ initial = card }: { initial?: Card }) {
  const [shown, setShown] = React.useState<Card>(initial);
  return (
    <CardDetailContent card={shown} perms={perms} onCardUpdate={setShown} showLdvSection={false} />
  );
}
function renderHost(initial?: Card) {
  return render(
    <MemoryRouter>
      <Host initial={initial} />
    </MemoryRouter>,
  );
}

async function advance(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}
function hello() {
  act(() => emitEvent({ event: "event.stream.hello", stream_id: "s-1", watch_ttl_seconds: 300 }));
}
/** Hello, registration and the catch-up read (nothing differs): consumed. */
async function watching() {
  hello();
  await advance(0);
  await advance(400);
  vi.mocked(api.get).mockClear();
}
async function changeAndPing(next: Card) {
  cardOnServer = next;
  act(() => emitEvent({ event: "event.stream.card_changed", card_id: "card-1" }));
  await advance(400);
}
const cardReads = () =>
  vi.mocked(api.get).mock.calls.filter(([path]) => path === "/cards/card-1").length;
const toast = () => screen.queryByTestId("live-update-toast");
/** The toast's sentence, without its action buttons. */
const message = () => toast()?.querySelector(".MuiAlert-message")?.textContent ?? null;
function setHidden(hidden: boolean) {
  Object.defineProperty(document, "hidden", { configurable: true, get: () => hidden });
  act(() => {
    document.dispatchEvent(new Event("visibilitychange"));
  });
}

const scrolled: string[] = [];
const scrollOptions: unknown[] = [];

async function serve(path: string): Promise<unknown> {
  if (path === "/cards/card-1") return { ...cardOnServer };
  if (path === "/relations?card_id=card-1") return [...relationsOnServer];
  if (path === "/cards/card-1/hierarchy") return { children: [...childrenOnServer] };
  if (path === "/relations?card_id=card-1&type=succeeds") return [...lineageOnServer];
  return [];
}

beforeEach(() => {
  vi.useFakeTimers();
  hookState.reset();
  resetCardWatch();
  for (const k of Object.keys(editingCbs)) delete editingCbs[k];
  for (const k of Object.keys(saves)) delete saves[k];
  relationWrite.resolve = null;
  toastFailure.armed = false;
  scrolled.length = 0;
  scrollOptions.length = 0;
  Element.prototype.scrollIntoView = function (this: Element, options?: unknown) {
    scrolled.push(this.id);
    scrollOptions.push(options);
  };
  cardOnServer = card;
  relationsOnServer = [];
  childrenOnServer = [];
  lineageOnServer = [];
  vi.mocked(api.get).mockReset();
  vi.mocked(api.get).mockImplementation(serve);
  vi.mocked(api.delete).mockReset();
  vi.mocked(api.delete).mockResolvedValue(undefined as never);
  vi.mocked(api.patch).mockReset();
  vi.mocked(api.patch).mockImplementation(async (_p: string, body?: unknown) => {
    cardOnServer = { ...cardOnServer, ...(body as object) } as Card;
    return { ...cardOnServer };
  });
  vi.mocked(api.put).mockReset();
  vi.mocked(api.put).mockImplementation(async (_p: string, body?: unknown) => ({
    card_ids: (body as { card_ids: string[] }).card_ids,
    expires_in: 300,
  }));
  vi.mocked(useMetamodel).mockReturnValue({
    types: [APP_TYPE],
    relationTypes: [],
    loading: false,
    getType: (k: string) => (k === "Application" ? APP_TYPE : undefined),
    getRelationsForType: () => [],
    invalidateCache: vi.fn(),
  } as unknown as ReturnType<typeof useMetamodel>);
});

afterEach(() => {
  setHidden(false);
  vi.useRealTimers();
});

describe("CardDetailContent — the live-update toast", () => {
  it("says who changed which sections, politely, once", async () => {
    renderHost();
    await watching();
    expect(toast()).toBeNull();
    await changeAndPing(byJane);
    expect(cardReads()).toBe(1);
    const shown = screen.getByTestId("live-update-toast");
    expect(message()).toBe("Jane Doe updated Lifecycle and Cost & Ownership");
    expect(shown).toHaveAttribute("role", "status");
    expect(shown).toHaveAttribute("aria-live", "polite");
    expect(screen.getAllByTestId("live-update-toast")).toHaveLength(1);
    expect(within(shown).getByRole("button", { name: "Show" })).toBeInTheDocument();
    // Never takes the focus.
    expect(shown.contains(document.activeElement)).toBe(false);
  });

  it("Show opens the Card tab, expands the first changed section, scrolls there and closes", async () => {
    renderHost();
    await watching();
    // The viewer is on another tab.
    fireEvent.click(screen.getByRole("tab", { name: "History" }));
    expect(screen.getByTestId("history-tab")).toBeInTheDocument();
    await changeAndPing(byJane);
    const shown = screen.getByTestId("live-update-toast");
    fireEvent.click(within(shown).getByRole("button", { name: "Show" }));
    expect(toast()).toBeNull();
    expect(screen.getByTestId("lifecycle").getAttribute("data-expand")).toBe("-1");
    expect(screen.getByTestId("attr-Cost & Ownership").getAttribute("data-expand")).toBe("");
    await advance(249);
    expect(scrolled).toEqual([]);
    await advance(1);
    expect(scrolled).toEqual(["card-section-lifecycle"]);
    expect(scrollOptions).toEqual([{ behavior: "smooth", block: "start" }]);
  });

  it("Show never scrolls once the page has gone", async () => {
    const { unmount } = renderHost();
    await watching();
    await changeAndPing(byJane);
    fireEvent.click(within(screen.getByTestId("live-update-toast")).getByRole("button", { name: "Show" }));
    unmount();
    await advance(1000);
    expect(scrolled).toEqual([]);
  });

  it("closes from its close button", async () => {
    renderHost();
    await watching();
    await changeAndPing(byJane);
    fireEvent.click(within(screen.getByTestId("live-update-toast")).getByRole("button", { name: "Close" }));
    expect(toast()).toBeNull();
    expect(scrolled).toEqual([]);
  });

  it("is replaced, not stacked, by a newer change, and hides after 6 s", async () => {
    renderHost();
    await watching();
    await changeAndPing(byJane);
    expect(message()).toBe("Jane Doe updated Lifecycle and Cost & Ownership");
    await advance(3000);
    await changeAndPing({
      ...byJane,
      name: "Renamed",
      updated_at: "2026-11-01T10:09:00Z",
      updated_by_name: "Raj",
    } as Card);
    expect(screen.getAllByTestId("live-update-toast")).toHaveLength(1);
    expect(message()).toBe("Raj updated Name");
    // Name sits in the header: nothing to scroll to.
    expect(within(toast()!).queryByRole("button", { name: "Show" })).toBeNull();
    // The timer restarted with the new toast.
    expect(LIVE_TOAST_HIDE_MS).toBe(6000);
    await advance(LIVE_TOAST_HIDE_MS - 1);
    expect(toast()).not.toBeNull();
    await advance(1);
    expect(toast()).toBeNull();
  });

  it("uses the channel when no person is named, and the neutral form when updated_at stayed", async () => {
    renderHost();
    await watching();
    await changeAndPing({
      ...card,
      tags: [{ id: "t1", name: "Core" }],
      updated_at: T1,
      updated_by_name: null,
      updated_via: "ext",
    } as unknown as Card);
    expect(message()).toBe("An installed extension updated Tags");
    await changeAndPing({
      ...card,
      tags: [{ id: "t1", name: "Core" }],
      lifecycle: { active: "2030-01-01" },
      updated_at: T1,
      updated_by_name: "Jane Doe",
    } as unknown as Card);
    expect(message()).toBe("Lifecycle was updated");
    await changeAndPing({
      ...card,
      description: "new",
      lifecycle: { active: "2031-01-01" },
      tags: [],
      updated_at: T1,
    } as unknown as Card);
    expect(message()).toBe("Description, Lifecycle, and Tags were updated");
    expect(toast()!.textContent).not.toContain("u-");
  });

  it("names at most three areas, then how many more", async () => {
    renderHost();
    await watching();
    await changeAndPing({
      ...byJane,
      name: "N",
      description: "d",
      tags: [{ id: "t1", name: "X" }],
      updated_by_name: "Jane Doe",
    } as Card);
    expect(message()).toBe("Jane Doe updated Name, Description, Lifecycle, and 2 more");
  });

  it("stays quiet for an identical re-read and for a derived-only change", async () => {
    renderHost();
    await watching();
    await changeAndPing({ ...card });
    expect(cardReads()).toBe(1);
    await changeAndPing({ ...card, data_quality: 99, updated_at: T1, updated_by_name: "Jane" } as Card);
    expect(cardReads()).toBe(2);
    await advance(SETTLE_MS);
    expect(toast()).toBeNull();
  });

  it("stays quiet for the viewer's own write, even when the re-read brings more", async () => {
    renderHost();
    await watching();
    fireEvent.click(screen.getByRole("button", { name: "pick relation" }));
    await act(async () => relationWrite.resolve?.({}));
    relationsOnServer = [rel("r1")];
    await changeAndPing(byJane);
    expect(cardReads()).toBe(1);
    await advance(SETTLE_MS);
    expect(toast()).toBeNull();
  });

  it("waits for an open section to close, then shows the toast", async () => {
    renderHost();
    await watching();
    act(() => editingCbs.description(true));
    await changeAndPing(byJane);
    await advance(5000);
    expect(cardReads()).toBe(0);
    expect(toast()).toBeNull();
    act(() => editingCbs.description(false));
    await advance(0);
    expect(cardReads()).toBe(1);
    // Held: the re-read may cover several writes, so it names nobody.
    expect(message()).toBe("Lifecycle and Cost & Ownership were updated");
  });

  it("shows nothing while the tab is hidden, and the toast once it is shown", async () => {
    renderHost();
    await watching();
    setHidden(true);
    await changeAndPing(byJane);
    await advance(5000);
    expect(cardReads()).toBe(0);
    expect(toast()).toBeNull();
    setHidden(false);
    await advance(0);
    expect(cardReads()).toBe(1);
    expect(message()).toBe("Lifecycle and Cost & Ownership were updated");
  });

  it("stays quiet on the first catch-up read when nothing differs", async () => {
    renderHost();
    hello();
    await advance(0);
    await advance(400);
    expect(cardReads()).toBe(1);
    await advance(SETTLE_MS);
    expect(toast()).toBeNull();
  });

  it("speaks on the first catch-up read when the card on screen was stale, naming nobody", async () => {
    cardOnServer = byJane;
    renderHost();
    hello();
    await advance(0);
    await advance(400);
    expect(cardReads()).toBe(1);
    // A catch-up may stand for several writes: the last writer is not "who".
    expect(message()).toBe("Lifecycle and Cost & Ownership were updated");
  });

  it("names nobody for a reconnect's catch-up read", async () => {
    renderHost();
    await watching();
    // A reconnect: the watch registers again and catches up.
    cardOnServer = byJane;
    act(() =>
      emitEvent({
        event: "event.stream.hello",
        stream_id: "s-2",
        watch_ttl_seconds: 300,
      }),
    );
    await advance(2000);
    await advance(400);
    expect(cardReads()).toBe(1);
    expect(message()).toBe("Lifecycle and Cost & Ownership were updated");
  });

  it("shows nothing when the card became unreadable", async () => {
    renderHost();
    await watching();
    vi.mocked(api.get).mockImplementation(async (path: string) => {
      if (path === "/cards/card-1") throw new ApiError("Not found", 404);
      return [];
    });
    await changeAndPing(byJane);
    expect(cardReads()).toBe(1);
    await advance(SETTLE_MS);
    expect(toast()).toBeNull();
  });

  it("says the relations were updated when only a reloaded list changed", async () => {
    relationsOnServer = [rel("r1")];
    renderHost();
    await watching();
    relationsOnServer = [rel("r1"), rel("r2")];
    await changeAndPing({ ...card, data_quality: 60 } as Card);
    const shown = screen.getByTestId("live-update-toast");
    expect(message()).toBe("This card's relations were updated");
    fireEvent.click(within(shown).getByRole("button", { name: "Show" }));
    expect(screen.getByTestId("relations").getAttribute("data-expand")).toBe("-1");
    await advance(250);
    expect(scrolled).toEqual(["card-section-relations"]);
  });

  it("says nothing of an unchanged list, or of a change no live re-read's reload brought", async () => {
    relationsOnServer = [rel("r1")];
    renderHost();
    await watching();
    await changeAndPing({ ...card });
    await advance(SETTLE_MS);
    expect(toast()).toBeNull();
    // Long after (no own write active any more) a reload the section made by
    // itself brings a different list: no live re-read started it.
    relationsOnServer = [rel("r1"), rel("r2")];
    fireEvent.click(screen.getByRole("button", { name: "delete relation" }));
    await advance(OWN_WRITE_GRACE_MS + 1);
    expect(toast()).toBeNull();
  });

  it("still speaks for a live re-read's reload that lands late", async () => {
    relationsOnServer = [rel("r1")];
    renderHost();
    await watching();
    let answer: (rows: Relation[]) => void = () => {};
    vi.mocked(api.get).mockImplementation((path: string) => {
      if (path === "/relations?card_id=card-1") return new Promise((r) => (answer = r)) as never;
      return serve(path) as never;
    });
    await changeAndPing({ ...card });
    await advance(SETTLE_MS + 1);
    await act(async () => answer([rel("r1"), rel("r2")]));
    expect(message()).toBe("This card's relations were updated");
  });

  it("never announces the viewer's own relation delete after a save's follow-up re-read", async () => {
    relationsOnServer = [rel("r1")];
    renderHost();
    await watching();
    // Save Description: the host stores the PATCH result, the server pings.
    await act(async () => saves.description({ description: "mine" }));
    await changeAndPing(cardOnServer);
    expect(cardReads()).toBe(1);
    expect(toast()).toBeNull();
    // Within seconds the viewer deletes a relation; the section reloads.
    relationsOnServer = [];
    fireEvent.click(screen.getByRole("button", { name: "delete relation" }));
    await advance(0);
    // Its own ping re-reads and reloads the lists: still the viewer's own.
    await changeAndPing(cardOnServer);
    await advance(SETTLE_MS);
    expect(toast()).toBeNull();
  });

  it("does not announce the follow-up re-read of the viewer's own save, but a later change", async () => {
    relationsOnServer = [rel("r1")];
    renderHost();
    await watching();
    await act(async () => saves.description({ description: "mine" }));
    // Someone else's relation arrives with the save's own ping: inside the
    // grace window it is the viewer's re-read, and nothing is said.
    relationsOnServer = [rel("r1"), rel("r2")];
    await changeAndPing(cardOnServer);
    expect(toast()).toBeNull();
    // Once the window has passed, another change is announced again.
    await advance(OWN_WRITE_GRACE_MS + 1);
    relationsOnServer = [rel("r1"), rel("r2"), rel("r3")];
    await changeAndPing({ ...cardOnServer });
    expect(message()).toBe("This card's relations were updated");
  });

  it("keeps a relation edited in place as the baseline, never as someone else's change", async () => {
    relationsOnServer = [rel("r1")];
    renderHost();
    await watching();
    // The viewer edits the relation's description in place, long ago.
    fireEvent.click(screen.getByRole("button", { name: "edit relation in place" }));
    relationsOnServer = [{ ...rel("r1"), description: "edited" } as Relation];
    await advance(OWN_WRITE_GRACE_MS + 1);
    // A later live re-read reloads the list: it is what the viewer sees.
    await changeAndPing({ ...card });
    await advance(SETTLE_MS);
    expect(toast()).toBeNull();
  });

  it("names the header areas and the hierarchy by their labels, and Show goes to the first with a place", async () => {
    renderHost();
    await watching();
    await changeAndPing({
      ...card,
      subtype: "SaaS",
      approval_status: "APPROVED",
      parent_id: "p-1",
      parent_label: "Parent",
      updated_at: T1,
      updated_by_name: "Jane Doe",
    } as unknown as Card);
    // The approval status flipped too, and is not named: the header chip shows it.
    expect(message()).toBe("Jane Doe updated Subtype and Hierarchy");
    // The subtype sits in the header; the hierarchy is where Show goes.
    fireEvent.click(within(toast()!).getByRole("button", { name: "Show" }));
    await advance(250);
    expect(scrolled).toEqual(["card-section-hierarchy"]);
  });

  it("names only the edited areas when the edit also flips the approval status", async () => {
    renderHost({ ...card, approval_status: "APPROVED" } as Card);
    await watching();
    await changeAndPing({ ...byJane, approval_status: "BROKEN" } as Card);
    expect(message()).toBe("Jane Doe updated Lifecycle and Cost & Ownership");
  });

  it("shows no toast when only the approval status changed", async () => {
    renderHost();
    await watching();
    await changeAndPing({
      ...card,
      approval_status: "APPROVED",
      updated_at: T1,
      updated_by: "u-9",
      updated_by_name: "Jane Doe",
    } as unknown as Card);
    expect(cardReads()).toBe(1);
    await advance(SETTLE_MS);
    expect(toast()).toBeNull();
  });

  it("counts a cost field the viewer may see", async () => {
    renderHost();
    await watching();
    await changeAndPing({
      ...card,
      attributes: { owner: "Ann", budget: 1000 },
      updated_at: T1,
      updated_by_name: "Jane Doe",
    } as unknown as Card);
    expect(message()).toBe("Jane Doe updated Cost & Ownership");
  });

  it("names the channel for an integration, an AI assistant and an automation", async () => {
    renderHost();
    await watching();
    const via = [
      ["api", "An integration"],
      ["mcp", "An AI assistant"],
      ["system", "An automation"],
    ] as const;
    for (const [i, [channel, words]] of via.entries()) {
      await changeAndPing({
        ...card,
        tags: [{ id: `t${i}`, name: `Tag ${i}` }],
        updated_at: `2026-11-01T11:0${i}:00Z`,
        updated_by_name: null,
        updated_via: channel,
      } as unknown as Card);
      expect(message()).toBe(`${words} updated Tags`);
    }
  });

  it("drops the toast when the page moves to another card", async () => {
    const view = render(
      <MemoryRouter>
        <CardDetailContent card={card} perms={perms} onCardUpdate={() => {}} showLdvSection={false} />
      </MemoryRouter>,
    );
    await watching();
    await changeAndPing(byJane);
    expect(toast()).not.toBeNull();
    view.rerender(
      <MemoryRouter>
        <CardDetailContent
          card={{ ...card, id: "card-2" } as Card}
          perms={perms}
          onCardUpdate={() => {}}
          showLdvSection={false}
        />
      </MemoryRouter>,
    );
    expect(toast()).toBeNull();
  });

  it("compares no list for a re-read applied while another tab is open", async () => {
    relationsOnServer = [rel("r1")];
    renderHost();
    await watching();
    fireEvent.click(screen.getByRole("tab", { name: "History" }));
    // Someone adds a relation; the re-read lands while History is open.
    relationsOnServer = [rel("r1"), rel("r2")];
    await changeAndPing({ ...card });
    expect(cardReads()).toBe(1);
    // Back on the Card tab the sections load what is there now: a baseline.
    fireEvent.click(screen.getByRole("tab", { name: "Card" }));
    await advance(SETTLE_MS);
    expect(screen.getByTestId("relations")).toBeInTheDocument();
    expect(toast()).toBeNull();
  });

  it("warns of empty mandatory fields above the sections, and only then", async () => {
    const required = {
      ...APP_TYPE,
      fields_schema: [
        {
          section: "Cost & Ownership",
          fields: [
            { key: "owner", label: "Owner", type: "text", required: true },
            { key: "steward", label: "Steward", type: "text", required: true },
          ],
        },
      ],
    };
    vi.mocked(useMetamodel).mockReturnValue({
      types: [required],
      relationTypes: [],
      loading: false,
      getType: (k: string) => (k === "Application" ? required : undefined),
      getRelationsForType: () => [],
      invalidateCache: vi.fn(),
    } as unknown as ReturnType<typeof useMetamodel>);
    const view = renderHost({ ...card, attributes: {} } as unknown as Card);
    expect(
      screen.getByText(
        "Mandatory fields must be filled in: Owner, Steward. The data-quality score stays at 0 until they are.",
      ),
    ).toBeInTheDocument();
    view.unmount();
    renderHost({ ...card, attributes: { owner: "Ann", steward: "Sam" } } as unknown as Card);
    expect(screen.queryByText(/Mandatory fields must be filled in/)).toBeNull();
  });

  /** Hold the next relation-list GETs until `answer` is called. */
  function holdRelations() {
    const held: ((rows: Relation[]) => void)[] = [];
    vi.mocked(api.get).mockImplementation((path: string) => {
      if (path === "/relations?card_id=card-1") return new Promise((r) => held.push(r)) as never;
      return serve(path) as never;
    });
    return {
      answer: (rows: Relation[]) => act(async () => held.shift()!(rows)),
      release: () => vi.mocked(api.get).mockImplementation(serve),
    };
  }

  it("a reload abandoned by leaving the Card tab never speaks, and its return is the baseline", async () => {
    relationsOnServer = [rel("r1")];
    renderHost();
    await watching();
    const relations = holdRelations();
    await changeAndPing({ ...card });
    // The viewer opens History before the re-read's relation reload replies.
    fireEvent.click(screen.getByRole("tab", { name: "History" }));
    expect(screen.queryByTestId("relations")).toBeNull();
    await relations.answer([rel("r1"), rel("r2")]);
    expect(toast()).toBeNull();
    // Minutes later they come back: the remount loads with the same refresh key.
    await advance(SETTLE_MS * 20);
    relations.release();
    relationsOnServer = [rel("r1"), rel("r2"), rel("r3")];
    fireEvent.click(screen.getByRole("tab", { name: "Card" }));
    await advance(0);
    expect(screen.getByTestId("relations")).toBeInTheDocument();
    await advance(SETTLE_MS);
    expect(toast()).toBeNull();
    // What came back is the baseline: a re-read bringing the same list is quiet,
    await changeAndPing({ ...card });
    await advance(SETTLE_MS);
    expect(toast()).toBeNull();
    // and one bringing a different list speaks.
    relationsOnServer = [rel("r1")];
    await changeAndPing({ ...card });
    expect(message()).toBe("This card's relations were updated");
  });

  it("a report that supersedes the re-read's reload takes the list in silently", async () => {
    relationsOnServer = [rel("r1")];
    renderHost();
    await watching();
    const relations = holdRelations();
    await changeAndPing({ ...card });
    // The viewer edits a relation in place while that reload is out.
    fireEvent.click(screen.getByRole("button", { name: "edit relation in place" }));
    // The reload then brings someone else's relation: no toast (deliberate).
    await relations.answer([rel("r1"), rel("r2")]);
    await advance(SETTLE_MS);
    expect(toast()).toBeNull();
    // It is the baseline now: the next re-read bringing the same list is quiet.
    relations.release();
    relationsOnServer = [rel("r1"), rel("r2")];
    await changeAndPing({ ...card });
    await advance(SETTLE_MS);
    expect(toast()).toBeNull();
  });

  it("a change landing while the viewer's own write is out is absorbed, unannounced", async () => {
    relationsOnServer = [rel("r1")];
    renderHost();
    await watching();
    const relations = holdRelations();
    await changeAndPing({ ...card });
    // The viewer starts a relation write after the re-read was applied.
    fireEvent.click(screen.getByRole("button", { name: "pick relation" }));
    await relations.answer([rel("r1"), rel("r2")]);
    expect(toast()).toBeNull();
    await act(async () => relationWrite.resolve!(undefined));
    await advance(OWN_WRITE_GRACE_MS + 1);
    // Taken into the baseline: the same list on the next re-read says nothing.
    relations.release();
    relationsOnServer = [rel("r1"), rel("r2")];
    await changeAndPing({ ...card });
    await advance(SETTLE_MS);
    expect(toast()).toBeNull();
  });

  it("a list whose re-read reload already reported does not speak again while another is due", async () => {
    relationsOnServer = [rel("r1")];
    childrenOnServer = [{ id: "c1", name: "Child" }];
    let answerChildren: (h: unknown) => void = () => {};
    renderHost();
    await watching();
    vi.mocked(api.get).mockImplementation((path: string) => {
      if (path === "/cards/card-1/hierarchy") return new Promise((r) => (answerChildren = r)) as never;
      return serve(path) as never;
    });
    await changeAndPing({ ...card });
    // Relations replied (unchanged); the hierarchy reload is still out. An
    // edit in place of a relation is not that re-read's reload.
    fireEvent.click(screen.getByRole("button", { name: "edit relation in place" }));
    await advance(SETTLE_MS);
    expect(toast()).toBeNull();
    await act(async () => answerChildren({ children: [{ id: "c1", name: "Child" }] }));
    expect(toast()).toBeNull();
  });

  it("names the hierarchy or the lineage when that is the list that changed", async () => {
    renderHost();
    await watching();
    childrenOnServer = [{ id: "k1", name: "Kid" }];
    await changeAndPing({ ...card });
    expect(message()).toBe("This card's hierarchy was updated");
    fireEvent.click(within(toast()!).getByRole("button", { name: "Show" }));
    expect(screen.getByTestId("hierarchy").getAttribute("data-expand")).toBe("-1");

    lineageOnServer = [rel("s1")];
    await changeAndPing({ ...card });
    expect(message()).toBe("This card's lineage was updated");
  });

  it("names every list that changed in one re-read", async () => {
    renderHost();
    await watching();
    childrenOnServer = [{ id: "k1", name: "Kid" }];
    lineageOnServer = [rel("s1")];
    relationsOnServer = [rel("r1")];
    await changeAndPing({ ...card });
    expect(screen.getAllByTestId("live-update-toast")).toHaveLength(1);
    expect(message()).toBe("This card's Hierarchy, Lineage, and Relations were updated");
  });

  it("closes on Escape only from its own close button, not from the page", async () => {
    renderHost();
    await watching();
    await changeAndPing(byJane);
    await advance(10);
    // Escape closing a popover elsewhere reaches the document.
    fireEvent.keyDown(document.body, { key: "Escape" });
    await advance(0);
    expect(message()).toBe("Jane Doe updated Lifecycle and Cost & Ownership");
  });

  it("stores the card even when the toast cannot be worded", async () => {
    toastFailure.armed = true;
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    renderHost();
    await watching();
    await changeAndPing(byJane);
    expect(cardReads()).toBe(1);
    // The card on screen is the new one, with no toast and no console noise.
    expect(toast()).toBeNull();
    expect(errors).not.toHaveBeenCalled();
    // Stored, so the read is not taken for a failure and retried.
    await advance(10_000);
    expect(cardReads()).toBe(1);
    toastFailure.armed = false;
    await changeAndPing({
      ...byJane,
      name: "Renamed",
      updated_at: "2026-11-01T10:09:00Z",
    } as Card);
    expect(message()).toBe("Jane Doe updated Name");
    errors.mockRestore();
  });

  it("names the changed area, not the relations, when the card itself changed too", async () => {
    renderHost();
    await watching();
    relationsOnServer = [rel("r9")];
    await changeAndPing(byJane);
    expect(message()).toBe("Jane Doe updated Lifecycle and Cost & Ownership");
    await advance(SETTLE_MS);
    expect(screen.getAllByTestId("live-update-toast")).toHaveLength(1);
    expect(message()).toBe("Jane Doe updated Lifecycle and Cost & Ownership");
  });

  it("stays up on a click elsewhere on the page", async () => {
    renderHost();
    await watching();
    await changeAndPing(byJane);
    expect(message()).toBe("Jane Doe updated Lifecycle and Cost & Ownership");
    // The Snackbar listens for clicks away once it has settled in.
    await advance(10);
    fireEvent.click(screen.getByTestId("lifecycle"));
    await advance(0);
    expect(message()).toBe("Jane Doe updated Lifecycle and Cost & Ownership");
  });

  it("never shows a relation-only toast into a tab hidden meanwhile", async () => {
    relationsOnServer = [rel("r1")];
    renderHost();
    await watching();
    let answer: (rows: Relation[]) => void = () => {};
    vi.mocked(api.get).mockImplementation((path: string) => {
      if (path === "/cards/card-1") return Promise.resolve({ ...card }) as never;
      return new Promise((r) => (answer = r)) as never;
    });
    await changeAndPing({ ...card });
    setHidden(true);
    await act(async () => answer([rel("r1"), rel("r2")]));
    expect(toast()).toBeNull();
  });

  it("works inside a drawer, as in the side panel", async () => {
    render(
      <MemoryRouter>
        <Drawer anchor="right" open>
          <div data-testid="panel">
            <Host />
          </div>
        </Drawer>
      </MemoryRouter>,
    );
    await watching();
    await changeAndPing(byJane);
    const shown = screen.getByTestId("live-update-toast");
    expect(within(screen.getByTestId("panel")).getByTestId("live-update-toast")).toBe(shown);
    expect(message()).toBe("Jane Doe updated Lifecycle and Cost & Ownership");
    fireEvent.click(within(shown).getByRole("button", { name: "Show" }));
    await advance(250);
    expect(scrolled).toEqual(["card-section-lifecycle"]);
  });
});
