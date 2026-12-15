/**
 * The card page's warning banner names the type's mandatory built-in
 * attributes still empty (#1527), from the server's
 * `blocked_by_required_builtins`, after the client-computed required fields.
 * No request for a type that marks none; a fresh one whenever the card is
 * reloaded — the Stakeholders tab's reload after an assignment included.
 */
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/api/client", () => ({
  api: { get: vi.fn(), patch: vi.fn(), post: vi.fn(), delete: vi.fn() },
  ApiError: class extends Error {},
  isAbortError: () => false,
}));

vi.mock("@/hooks/useMetamodel", () => ({ useMetamodel: vi.fn() }));
vi.mock("@/hooks/useCalculatedFields", () => ({
  useCalculatedFields: () => ({ calculatedFields: {}, isCalculated: () => false, loading: false }),
}));
vi.mock("@/hooks/useCurrency", () => ({
  useCurrency: () => ({ fmt: (v: number) => String(v), fmtShort: (v: number) => String(v), symbol: "" }),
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
vi.mock("@/hooks/usePermissions", () => ({ usePermissions: () => ({ can: () => false }) }));

vi.mock("@/components/EolLinkSection", () => ({ default: () => null }));
vi.mock("@/features/bpm/ProcessFlowTab", () => ({ default: () => null }));
vi.mock("@/features/bpm/ProcessAssessmentPanel", () => ({ default: () => null }));
vi.mock("@/features/cards/sections/SoAWTab", () => ({ default: () => null }));
vi.mock("@/features/cards/sections/RelationLifecyclesPanel", () => ({ default: () => null }));

vi.mock("@/features/cards/sections", () => {
  const stub = () => null;
  return {
    AttributeSection: stub,
    DescriptionSection: stub,
    LifecycleSection: stub,
    HierarchySection: stub,
    SuccessorsSection: stub,
    RelationsSection: stub,
    LayeredDependencySection: stub,
    CommentsTab: stub,
    TodosTab: stub,
    // Stands in for an assignment: the real tab calls onRefresh once it saved.
    StakeholdersTab: ({ onRefresh }: { onRefresh: () => void }) => (
      <button type="button" onClick={onRefresh}>
        assign
      </button>
    ),
    ResourcesTab: stub,
    AdrsTab: stub,
    HistoryTab: stub,
    RisksTab: stub,
    ComplianceTab: stub,
    TagsSection: stub,
    DataQualityPill: stub,
  };
});

import { api } from "@/api/client";
import { useMetamodel } from "@/hooks/useMetamodel";
import type { Card, CardType, DataQualityBreakdown } from "@/types";
import CardDetailContent from "./CardDetailContent";

function makeType(sectionConfig: Record<string, unknown>): CardType {
  return {
    key: "Application",
    label: "Application",
    icon: "apps",
    color: "#0f7eb5",
    has_hierarchy: false,
    has_successors: false,
    subtypes: [],
    fields_schema: [
      {
        section: "Ownership",
        fields: [{ key: "owner", label: "Owner", type: "text", required: true }],
      },
    ],
    section_config: sectionConfig,
  } as unknown as CardType;
}

const CARD = {
  id: "card-1",
  name: "My App",
  type: "Application",
  description: "",
  status: "ACTIVE",
  approval_status: "DRAFT",
  data_quality: 0,
  lifecycle: {},
  attributes: {},
  tags: [],
  stakeholders: [],
} as unknown as Card;

const perms = {
  can_view: true,
  can_edit: true,
  can_view_costs: true,
  can_manage_stakeholders: true,
} as unknown as Parameters<typeof CardDetailContent>[0]["perms"];

function breakdown(builtins?: string[]): DataQualityBreakdown {
  return {
    score: 0,
    ungated_score: 40,
    total_weight: 3,
    filled_weight: 1,
    blocked_by_required: ["owner"],
    ...(builtins ? { blocked_by_required_builtins: builtins } : {}),
    factors: [],
  };
}

const DQ = "/cards/card-1/data-quality";
const dqCalls = () => vi.mocked(api.get).mock.calls.filter(([path]) => path === DQ).length;
const banner = (names: string) =>
  `Mandatory fields must be filled in: ${names}. The data-quality score stays at 0 until they are.`;

function useType(type: CardType) {
  vi.mocked(useMetamodel).mockReturnValue({
    types: [type],
    relationTypes: [],
    loading: false,
    getType: (k: string) => (k === "Application" ? type : undefined),
    getRelationsForType: () => [],
    invalidateCache: vi.fn(),
  } as unknown as ReturnType<typeof useMetamodel>);
}

/** The page's own state: `onCardUpdate` replaces the card, as CardDetail does. */
function Page({ initialTab, onUpdate }: { initialTab?: string; onUpdate?: (c: Card) => void }) {
  const [card, setCard] = useState(CARD);
  return (
    <MemoryRouter>
      <CardDetailContent
        card={card}
        perms={perms}
        onCardUpdate={(c) => {
          onUpdate?.(c);
          setCard(c);
        }}
        showLdvSection={false}
        initialTab={initialTab}
      />
    </MemoryRouter>
  );
}

function answer(builtins?: string[]) {
  vi.mocked(api.get).mockImplementation(async (path: string) => {
    if (path === DQ) return breakdown(builtins);
    if (path === "/cards/card-1") return { ...CARD };
    return [];
  });
}

beforeEach(() => {
  vi.mocked(api.get).mockReset();
  answer(["description", "stakeholders"]);
});

describe("CardDetailContent — mandatory built-ins in the warning banner", () => {
  it("sends no request and names only the fields on a type that requires no built-in", async () => {
    useType(makeType({}));
    render(<Page />);
    expect(await screen.findByText(banner("Owner"))).toBeInTheDocument();
    expect(dqCalls()).toBe(0);
  });

  it("ignores a malformed list: no request", async () => {
    useType(makeType({ __required: "description" }));
    render(<Page />);
    expect(await screen.findByText(banner("Owner"))).toBeInTheDocument();
    expect(dqCalls()).toBe(0);
  });

  it("sends no request when every listed built-in can never apply on the type", async () => {
    // Description's section is hidden and the type has no subtypes.
    useType(makeType({ __required: ["description", "subtype"], description: { hidden: true } }));
    render(<Page />);
    expect(await screen.findByText(banner("Owner"))).toBeInTheDocument();
    expect(dqCalls()).toBe(0);
  });

  it("names the blocked built-ins from the server's answer, after the fields", async () => {
    useType(makeType({ __required: ["description", "stakeholders", "subtype"] }));
    render(<Page />);
    expect(
      await screen.findByText(banner("Owner, Description, Stakeholders")),
    ).toBeInTheDocument();
    expect(dqCalls()).toBe(1);
  });

  it("shows the banner for blocked built-ins alone", async () => {
    const type = makeType({ __required: ["lifecycle"] });
    type.fields_schema = [];
    useType(type);
    answer(["lifecycle"]);
    render(<Page />);
    expect(await screen.findByText(banner("Lifecycle"))).toBeInTheDocument();
  });

  it("adds nothing when an older backend sends no such key", async () => {
    const type = makeType({ __required: ["lifecycle"] });
    type.fields_schema = [];
    useType(type);
    answer(undefined);
    render(<Page />);
    await waitFor(() => expect(dqCalls()).toBe(1));
    await screen.findByRole("tab", { name: "Card" });
    expect(screen.queryByText(/Mandatory fields must be filled in/)).toBeNull();
  });

  it("asks again after the Stakeholders tab reloads the card, and follows the answer", async () => {
    useType(makeType({ __required: ["description", "stakeholders"] }));
    const user = userEvent.setup();
    const onUpdate = vi.fn();
    render(<Page initialTab="stakeholders" onUpdate={onUpdate} />);
    await waitFor(() => expect(dqCalls()).toBe(1));

    // A stakeholder who counts was assigned: only Description is left.
    answer(["description"]);
    await user.click(screen.getByRole("button", { name: "assign" }));
    await waitFor(() => expect(onUpdate).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(dqCalls()).toBe(2));

    await user.click(screen.getByRole("tab", { name: "Card" }));
    expect(await screen.findByText(banner("Owner, Description"))).toBeInTheDocument();
    expect(screen.queryByText(banner("Owner, Description, Stakeholders"))).toBeNull();
  });
});
