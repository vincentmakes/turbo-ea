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
const relationWrite = vi.hoisted(() => ({ resolve: null as null | ((v: unknown) => void) }));
vi.mock("@/features/cards/sections", async () => {
  const React = await import("react");
  const { useTrackOwnCardWrite } = await import("@/features/cards/ownCardWrite");
  const { relationListSignature, useReportLiveList } = await import(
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
    }: {
      expandOn?: number;
      onEditingChange?: (editing: boolean) => void;
    }) => {
      if (onEditingChange) editingCbs[name] = onEditingChange;
      return <div id={id} data-testid={name} data-expand={expandOn ?? ""} />;
    };
  return {
    DescriptionSection: anchored("description", "card-section-description"),
    LifecycleSection: anchored("lifecycle", "card-section-lifecycle"),
    HierarchySection: anchored("hierarchy", "card-section-hierarchy"),
    SuccessorsSection: stub,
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
    // Like the real one: loads its list on every refresh key and reports it;
    // a pick writes a relation through the own-write tracker.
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
      React.useEffect(() => {
        void api.get<never[]>(`/relations?card_id=${fsId}`).then((rows) => {
          report("relations", relationListSignature(rows));
        });
      }, [fsId, refreshKey, report]);
      return (
        <div id="card-section-relations" data-testid="relations" data-expand={expandOn ?? ""}>
          <button
            onClick={() =>
              void trackOwnWrite(() => new Promise((r) => (relationWrite.resolve = r)))
            }
          >
            pick relation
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
import type { Card, Relation } from "@/types";
import CardDetailContent, { LIVE_LIST_WATCH_MS, LIVE_TOAST_HIDE_MS } from "./CardDetailContent";

const APP_TYPE = {
  key: "Application",
  label: "Application",
  icon: "apps",
  color: "#0f7eb5",
  has_hierarchy: true,
  has_successors: false,
  subtypes: [],
  fields_schema: [
    {
      section: "Cost & Ownership",
      fields: [{ key: "owner", label: "Owner", type: "text" }],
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

beforeEach(() => {
  vi.useFakeTimers();
  hookState.reset();
  resetCardWatch();
  for (const k of Object.keys(editingCbs)) delete editingCbs[k];
  relationWrite.resolve = null;
  scrolled.length = 0;
  Element.prototype.scrollIntoView = function (this: Element) {
    scrolled.push(this.id);
  };
  cardOnServer = card;
  relationsOnServer = [];
  vi.mocked(api.get).mockReset();
  vi.mocked(api.get).mockImplementation(async (path: string) => {
    if (path === "/cards/card-1") return { ...cardOnServer };
    if (path === "/relations?card_id=card-1") return [...relationsOnServer];
    return [];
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
    await advance(LIVE_LIST_WATCH_MS);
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
    await advance(LIVE_LIST_WATCH_MS);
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
    expect(message()).toBe("Jane Doe updated Lifecycle and Cost & Ownership");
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
    expect(message()).toBe("Jane Doe updated Lifecycle and Cost & Ownership");
  });

  it("stays quiet on the first catch-up read when nothing differs", async () => {
    renderHost();
    hello();
    await advance(0);
    await advance(400);
    expect(cardReads()).toBe(1);
    await advance(LIVE_LIST_WATCH_MS);
    expect(toast()).toBeNull();
  });

  it("speaks on the first catch-up read when the card on screen was stale", async () => {
    cardOnServer = byJane;
    renderHost();
    hello();
    await advance(0);
    await advance(400);
    expect(cardReads()).toBe(1);
    expect(message()).toBe("Jane Doe updated Lifecycle and Cost & Ownership");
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
    await advance(LIVE_LIST_WATCH_MS);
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

  it("says nothing of an unchanged list, or of one that changed long after", async () => {
    relationsOnServer = [rel("r1")];
    renderHost();
    await watching();
    await changeAndPing({ ...card });
    await advance(LIVE_LIST_WATCH_MS);
    expect(toast()).toBeNull();
    expect(LIVE_LIST_WATCH_MS).toBe(5000);

    // A list that reloads after the window says nothing either.
    let answer: (rows: Relation[]) => void = () => {};
    vi.mocked(api.get).mockImplementation((path: string) => {
      if (path === "/cards/card-1") return Promise.resolve({ ...card }) as never;
      return new Promise((r) => (answer = r)) as never;
    });
    await changeAndPing({ ...card });
    await advance(LIVE_LIST_WATCH_MS + 1);
    await act(async () => answer([rel("r1"), rel("r2")]));
    expect(toast()).toBeNull();
  });

  it("names the changed area, not the relations, when the card itself changed too", async () => {
    renderHost();
    await watching();
    relationsOnServer = [rel("r9")];
    await changeAndPing(byJane);
    expect(message()).toBe("Jane Doe updated Lifecycle and Cost & Ownership");
    await advance(LIVE_LIST_WATCH_MS);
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
