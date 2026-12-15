/**
 * CardDetail and the approval requirements (#1494): what blocks approval is
 * asked of the server when the approval menu opens (and again on every open),
 * shown as reasons that jump to where each one is fixed, and never carried
 * over to another card. A loading or failed check leaves Approve enabled: the
 * server stays the authority, and a refused approve lists every reason kind.
 *
 * The real `ApprovalStatusBadge` is used; `CardDetailContent` is stubbed down
 * to the jump target it is handed, and the breakdown host to a marker.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { Link } from "react-router";

vi.mock("@/api/client", () => import("@/test/apiMock").then((m) => m.apiClientModule()));
vi.mock("@/hooks/useMetamodel", () => import("@/test/hooks").then((m) => m.useMetamodelModule()));
vi.mock("@/hooks/useAiStatus", async () => {
  const actual = await vi.importActual<typeof import("@/hooks/useAiStatus")>("@/hooks/useAiStatus");
  return {
    ...actual,
    useAiStatus: () => ({
      aiStatus: { enabled: false, configured: false, enabled_types: [], running_models: [] },
      aiStatusLoaded: true,
    }),
  };
});
vi.mock("@/hooks/useArchiveRetentionDays", () => ({
  useArchiveRetentionDays: () => ({ archiveRetentionDays: 30, loaded: true }),
}));
vi.mock("@/features/cards/sections", () => ({
  CardIdPill: ({ reference }: { reference: string }) => <span>{reference}</span>,
  DataQualityPill: ({ value }: { value: number }) => <span data-testid="dq">{value}%</span>,
}));
vi.mock("@/features/cards/sections/DataQualityBreakdownHost", () => ({
  DataQualityBreakdownHost: ({ cardId }: { cardId: string }) => (
    <div data-testid="breakdown" data-card={cardId} />
  ),
}));
vi.mock("@/features/cards/CardDetailContent", () => ({
  default: (props: {
    card: { name: string };
    beforeTabs?: ReactNode;
    focusTarget?: { target: unknown; nonce: number } | null;
  }) => (
    <div>
      {props.beforeTabs}
      <div
        data-testid="content"
        data-name={props.card.name}
        data-focus={props.focusTarget ? JSON.stringify(props.focusTarget.target) : ""}
      />
    </div>
  ),
}));
vi.mock("@/features/cards/ArchiveDeleteDialog", () => ({ default: () => null }));
vi.mock("@/features/cards/RestoreDialog", () => ({ default: () => null }));
vi.mock("@/components/CardLogoMenu", () => ({ default: () => null }));

import CardDetail from "./CardDetail";
import { DATA_QUALITY_PANEL_KEY } from "@/lib/dataQualityPanel";
import { ApiError } from "@/api/client";
import { mockApi } from "@/test/apiMock";
import { hookState, withMetamodel } from "@/test/hooks";
import {
  makeCardType,
  makeField,
  makeRelationType,
  makeSection,
} from "@/test/fixtures/metamodel";
import { renderWithProviders } from "@/test/render";
import type { ApprovalBlockers, Card } from "@/types";

const APP = makeCardType({
  key: "Application",
  label: "Application",
  fields_schema: [
    makeSection({
      section: "Ownership",
      fields: [makeField({ key: "owner", label: "Business Owner", required: true })],
    }),
  ],
});
const ITC = makeCardType({ key: "ITComponent", label: "IT Component" });
const RUNS_ON = makeRelationType({
  key: "relAppToITC",
  label: "runs on",
  reverse_label: "hosts",
  source_type_key: "Application",
  target_type_key: "ITComponent",
});

const PERMS = {
  can_view: true,
  can_edit: true,
  can_archive: true,
  can_delete: true,
  can_approval_status: true,
  can_manage_stakeholders: true,
  can_manage_relations: true,
  can_manage_documents: true,
  can_manage_comments: true,
  can_create_comments: true,
  can_bpm_edit: true,
  can_bpm_manage_drafts: true,
  can_bpm_approve: true,
  can_manage_adr_links: true,
  can_manage_diagram_links: true,
  can_view_costs: true,
};

const CARD = {
  id: "c1",
  name: "CRM",
  type: "Application",
  status: "ACTIVE",
  approval_status: "DRAFT",
  data_quality: 33,
  lifecycle: {},
  attributes: {},
} as unknown as Card;
const C2 = { ...CARD, id: "c2", name: "ERP" } as unknown as Card;

const NONE: ApprovalBlockers = {
  missing_relations: [],
  missing_tag_groups: [],
  missing_required_fields: [],
  data_quality: null,
};
const ALL: ApprovalBlockers = {
  missing_required_fields: [{ key: "owner", label: "owner (backend)", section: "Ownership" }],
  missing_relations: [
    { key: "relAppToITC", label: "runs on", side: "source", other_type_key: "ITComponent" },
  ],
  missing_tag_groups: [{ id: "g1", name: "Criticality" }],
  data_quality: { score: 33, minimum: 70 },
};

const FIELD = "Required field: Business Owner";
const RELATION = "Relation: runs on (IT Component)";
const TAG = "Tag group: Criticality";
const SCORE = "Data quality 33%, minimum 70%";

function renderPage() {
  return renderWithProviders(
    <>
      <CardDetail />
      <Link to="/cards/c2">go-c2</Link>
    </>,
    { route: "/cards/c1", routes: [{ path: "/cards/:id" }] },
  );
}

function readinessCalls(id = "c1") {
  return mockApi.callsOf("get", `/cards/${id}/approval-readiness`);
}

async function openMenu(user: ReturnType<typeof renderPage>["user"]) {
  await user.click(await screen.findByText("Draft"));
  return screen.findByRole("menu");
}

function approveItem() {
  return screen.getByText("Approve").closest("li") as HTMLElement;
}

beforeEach(() => {
  hookState.reset();
  mockApi.reset();
  withMetamodel([APP, ITC], [RUNS_ON]);
  for (const c of [CARD, C2]) {
    mockApi.on("get", `/cards/${c.id}`, c);
    mockApi.on("get", `/cards/${c.id}/my-permissions`, { effective: PERMS });
    mockApi.on("get", `/cards/${c.id}/me/observe`, {
      is_observer: false,
      observer_role_available: false,
    });
  }
  mockApi.on("get", "/favorites", []);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("CardDetail — approval readiness in the menu", () => {
  it("asks nothing until the menu opens, then asks again on every open", async () => {
    mockApi.on("get", "/cards/c1/approval-readiness", {
      can_approve: true,
      code: null,
      blockers: NONE,
    });
    const { user } = renderPage();
    await screen.findByText("Draft");
    expect(readinessCalls()).toHaveLength(0);

    await openMenu(user);
    await waitFor(() => expect(readinessCalls()).toHaveLength(1));
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument());

    await openMenu(user);
    await waitFor(() => expect(readinessCalls()).toHaveLength(2));
    // Nothing blocks: Approve stays enabled, no reasons.
    expect(approveItem()).not.toHaveAttribute("aria-disabled");
    expect(screen.queryByText("Approval needs")).not.toBeInTheDocument();
  });

  it("never asks on an approved card: it stays approved, with no reasons listed", async () => {
    mockApi.on("get", "/cards/c1", { ...CARD, approval_status: "APPROVED" });
    mockApi.on("get", "/cards/c1/approval-readiness", {
      can_approve: false,
      code: "approval_blocked_policy",
      blockers: ALL,
    });
    const { user } = renderPage();
    await user.click(await screen.findByText("Approved"));
    const menu = await screen.findByRole("menu");
    expect(await within(menu).findByText("Reset to Draft")).toBeInTheDocument();
    // Approve is disabled only because the card is already approved.
    expect(approveItem()).toHaveAttribute("aria-disabled", "true");
    expect(within(menu).queryByText("Approval needs")).not.toBeInTheDocument();
    expect(within(menu).queryByText(SCORE)).not.toBeInTheDocument();
    expect(readinessCalls()).toHaveLength(0);
  });

  it("asks on a broken card and lists what blocks re-approval", async () => {
    mockApi.on("get", "/cards/c1", { ...CARD, approval_status: "BROKEN" });
    mockApi.on("get", "/cards/c1/approval-readiness", {
      can_approve: false,
      code: "approval_blocked_policy",
      blockers: { ...NONE, data_quality: { score: 33, minimum: 70 } },
    });
    const { user } = renderPage();
    await user.click(await screen.findByText("Broken"));
    const menu = await screen.findByRole("menu");
    expect(await within(menu).findByText(SCORE)).toBeInTheDocument();
    expect(within(menu).getByText("Approval needs")).toBeInTheDocument();
    expect(approveItem()).toHaveAttribute("aria-disabled", "true");
    expect(readinessCalls()).toHaveLength(1);
  });

  it("does not ask when the user may not change the approval status", async () => {
    mockApi.on("get", "/cards/c1/my-permissions", {
      effective: { ...PERMS, can_approval_status: false },
    });
    const { user } = renderPage();
    await waitFor(() => expect(mockApi.callsOf("get", "/cards/c1/my-permissions")).toHaveLength(1));
    // Not interactive: clicking the chip opens nothing and asks nothing.
    await user.click(await screen.findByText("Draft"));
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(readinessCalls()).toHaveLength(0);
  });

  it("disables Approve and lists every reason kind on a definite no", async () => {
    mockApi.on("get", "/cards/c1/approval-readiness", {
      can_approve: false,
      code: "approval_blocked_mandatory_missing",
      blockers: ALL,
    });
    const { user } = renderPage();
    const menu = await openMenu(user);
    expect(await within(menu).findByText(FIELD)).toBeInTheDocument();
    expect(within(menu).getByText(RELATION)).toBeInTheDocument();
    expect(within(menu).getByText(TAG)).toBeInTheDocument();
    expect(within(menu).getByText(SCORE)).toBeInTheDocument();
    expect(within(menu).getByText("Approval needs")).toBeInTheDocument();
    expect(approveItem()).toHaveAttribute("aria-disabled", "true");
    // In the server's order: fields, relations, tag groups, then the score.
    const labels = within(menu)
      .getAllByRole("menuitem")
      .map((i) => i.textContent ?? "")
      .filter((s) => [FIELD, RELATION, TAG, SCORE].some((l) => s.includes(l)));
    expect(labels.map((s) => s.replace("error_outline", ""))).toEqual([FIELD, RELATION, TAG, SCORE]);
  });

  it("names a field the metamodel does not know by the backend's label", async () => {
    mockApi.on("get", "/cards/c1/approval-readiness", {
      can_approve: false,
      code: "approval_blocked_policy",
      blockers: {
        ...NONE,
        missing_required_fields: [{ key: "gone", label: "Gone Field", section: null }],
      },
    });
    const { user } = renderPage();
    const menu = await openMenu(user);
    expect(await within(menu).findByText("Required field: Gone Field")).toBeInTheDocument();
  });

  it("keeps Approve enabled while the check is in flight", async () => {
    let release: (v: unknown) => void = () => {};
    mockApi.on(
      "get",
      "/cards/c1/approval-readiness",
      () => new Promise((resolve) => (release = resolve)),
    );
    const { user } = renderPage();
    await openMenu(user);
    await waitFor(() => expect(readinessCalls()).toHaveLength(1));
    expect(approveItem()).not.toHaveAttribute("aria-disabled");
    release({ can_approve: false, code: "approval_blocked_policy", blockers: ALL });
    await waitFor(() => expect(approveItem()).toHaveAttribute("aria-disabled", "true"));
  });

  it("keeps Approve enabled when the check fails", async () => {
    mockApi.fail("get", "/cards/c1/approval-readiness", 500);
    mockApi.on("post", /^\/cards\/c1\/approval-status/, {});
    const { user } = renderPage();
    await openMenu(user);
    await waitFor(() => expect(readinessCalls()).toHaveLength(1));
    expect(approveItem()).not.toHaveAttribute("aria-disabled");
    expect(screen.queryByText("Approval needs")).not.toBeInTheDocument();
    await user.click(approveItem());
    expect(await screen.findByText("Approved")).toBeInTheDocument();
  });

  it("a stale answer from the previous open does not survive a failed re-check", async () => {
    let calls = 0;
    mockApi.on("get", "/cards/c1/approval-readiness", () => {
      calls += 1;
      if (calls === 1) return { can_approve: false, code: "approval_blocked_policy", blockers: ALL };
      throw new ApiError("down", 503, null);
    });
    const { user } = renderPage();
    let menu = await openMenu(user);
    expect(await within(menu).findByText(SCORE)).toBeInTheDocument();
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument());

    menu = await openMenu(user);
    await waitFor(() => expect(readinessCalls()).toHaveLength(2));
    await waitFor(() => expect(within(menu).queryByText(SCORE)).not.toBeInTheDocument());
    expect(approveItem()).not.toHaveAttribute("aria-disabled");
  });

  it("jumps to the field, relation and tag group, and opens the breakdown for the score", async () => {
    mockApi.on("get", "/cards/c1/approval-readiness", {
      can_approve: false,
      code: "approval_blocked_mandatory_missing",
      blockers: ALL,
    });
    const { user } = renderPage();
    const focus = () => JSON.parse(screen.getByTestId("content").dataset.focus || "null");

    let menu = await openMenu(user);
    await user.click(await within(menu).findByText(FIELD));
    await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument());
    await waitFor(() =>
      expect(focus()).toEqual({
        tab: "card",
        anchor: "card-section-custom-ownership",
        sectionAnchor: "card-section-custom-ownership",
        fieldKey: "owner",
      }),
    );

    menu = await openMenu(user);
    await user.click(await within(menu).findByText(RELATION));
    await waitFor(() =>
      expect(focus()).toEqual({
        tab: "card",
        anchor: "card-relation-relAppToITC-source",
        sectionAnchor: "card-section-relations",
        relation: { type: "relAppToITC", side: "source" },
      }),
    );

    menu = await openMenu(user);
    await user.click(await within(menu).findByText(TAG));
    await waitFor(() =>
      expect(focus()).toEqual({
        tab: "card",
        anchor: "card-section-tags",
        sectionAnchor: "card-section-tags",
        tagGroupId: "g1",
      }),
    );

    expect(screen.queryByTestId("breakdown")).not.toBeInTheDocument();
    menu = await openMenu(user);
    await user.click(await within(menu).findByText(SCORE));
    expect(await screen.findByTestId("breakdown")).toHaveAttribute("data-card", "c1");
  });

  it("names the mandatory built-ins and required roles and jumps to each; Subtype only closes the menu (#1527)", async () => {
    // An earlier test left the breakdown open (it is remembered per browser).
    window.localStorage.removeItem(DATA_QUALITY_PANEL_KEY);
    mockApi.on("get", "/cards/c1/approval-readiness", {
      can_approve: false,
      code: "approval_blocked_policy",
      blockers: {
        ...NONE,
        missing_required_fields: [
          { key: "description", label: "Description", section: null, kind: "builtin" },
          { key: "subtype", label: "Subtype", section: null, kind: "builtin" },
          {
            key: "sponsor",
            label: "Sponsor",
            section: null,
            kind: "stakeholder_role",
            translations: {},
          },
        ],
      },
    });
    const { user } = renderPage();
    const focus = () => JSON.parse(screen.getByTestId("content").dataset.focus || "null");

    let menu = await openMenu(user);
    await user.click(await within(menu).findByText("Required field: Description"));
    await waitFor(() =>
      expect(focus()).toEqual({
        tab: "card",
        anchor: "card-section-description",
        sectionAnchor: "card-section-description",
      }),
    );

    menu = await openMenu(user);
    await user.click(await within(menu).findByText("Required stakeholder role: Sponsor"));
    await waitFor(() => expect(focus()).toEqual({ tab: "stakeholders" }));

    menu = await openMenu(user);
    await user.click(await within(menu).findByText("Required field: Subtype"));
    await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument());
    // Nowhere to go: no new jump, and not the breakdown either.
    expect(focus()).toEqual({ tab: "stakeholders" });
    expect(screen.queryByTestId("breakdown")).not.toBeInTheDocument();
  });

  it("shows the full list in the warning from the 'more' item", async () => {
    mockApi.on("get", "/cards/c1/approval-readiness", {
      can_approve: false,
      code: "approval_blocked_policy",
      blockers: {
        ...ALL,
        missing_tag_groups: [1, 2, 3, 4].map((i) => ({ id: `g${i}`, name: `Group ${i}` })),
      },
    });
    const { user } = renderPage();
    const menu = await openMenu(user);
    // 1 field + 1 relation + 4 groups shown, the score is the 7th.
    await user.click(await within(menu).findByText("1 more"));
    const alert = (await screen.findByText("Cannot approve yet")).closest(
      "[role=alert]",
    ) as HTMLElement;
    expect(within(alert).getByText(SCORE)).toBeInTheDocument();
    expect(within(alert).getByText("Tag group: Group 4")).toBeInTheDocument();
  });

  it("never shows the previous card's reasons on the next card", async () => {
    mockApi.on("get", "/cards/c1/approval-readiness", {
      can_approve: false,
      code: "approval_blocked_policy",
      blockers: ALL,
    });
    let releaseC2: (v: unknown) => void = () => {};
    mockApi.on(
      "get",
      "/cards/c2/approval-readiness",
      () => new Promise((resolve) => (releaseC2 = resolve)),
    );
    const { user } = renderPage();
    const menu = await openMenu(user);
    expect(await within(menu).findByText(SCORE)).toBeInTheDocument();
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument());

    await user.click(screen.getByRole("link", { name: "go-c2" }));
    await waitFor(() => expect(screen.getByTestId("content")).toHaveAttribute("data-name", "ERP"));
    await openMenu(user);
    await waitFor(() => expect(readinessCalls("c2")).toHaveLength(1));
    expect(screen.queryByText(SCORE)).not.toBeInTheDocument();
    expect(approveItem()).not.toHaveAttribute("aria-disabled");
    releaseC2({ can_approve: true, code: null, blockers: NONE });
    await waitFor(() => expect(readinessCalls("c2")).toHaveLength(1));
    expect(screen.queryByText(SCORE)).not.toBeInTheDocument();
  });
});

describe("CardDetail — a refused approve lists every reason", () => {
  it.each([
    ["approval_blocked_mandatory_missing"],
    ["approval_blocked_policy"],
  ])("fills the warning for %s", async (code) => {
    mockApi.fail("get", "/cards/c1/approval-readiness", 500);
    mockApi.on("post", /^\/cards\/c1\/approval-status/, () => {
      throw new ApiError("blocked", 400, { code, ...ALL });
    });
    const { user } = renderPage();
    await openMenu(user);
    await user.click(approveItem());
    const alert = (await screen.findByText("Cannot approve yet")).closest(
      "[role=alert]",
    ) as HTMLElement;
    expect(within(alert).getByText(FIELD)).toBeInTheDocument();
    expect(within(alert).getByText(RELATION)).toBeInTheDocument();
    expect(within(alert).getByText(TAG)).toBeInTheDocument();
    expect(within(alert).getByText(SCORE)).toBeInTheDocument();
    expect(screen.getByText("Draft")).toBeInTheDocument();
  });

  it("treats any other 400 as a plain error", async () => {
    mockApi.fail("get", "/cards/c1/approval-readiness", 500);
    mockApi.fail("post", /^\/cards\/c1\/approval-status/, 400, {
      code: "something_else",
      ...ALL,
    });
    const { user } = renderPage();
    await openMenu(user);
    await user.click(approveItem());
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "POST /cards/c1/approval-status?action=approve failed",
    );
    expect(screen.queryByText("Cannot approve yet")).not.toBeInTheDocument();
  });

  it("clears the warning and asks afresh after a successful approve", async () => {
    let posts = 0;
    mockApi.on("post", /^\/cards\/c1\/approval-status/, () => {
      posts += 1;
      if (posts === 1) {
        throw new ApiError("blocked", 400, { code: "approval_blocked_policy", ...ALL });
      }
      return {};
    });
    mockApi.fail("get", "/cards/c1/approval-readiness", 500);
    const { user } = renderPage();
    await openMenu(user);
    await user.click(approveItem());
    expect(await screen.findByText("Cannot approve yet")).toBeInTheDocument();
    await openMenu(user);
    await user.click(approveItem());
    expect(await screen.findByText("Approved")).toBeInTheDocument();
    expect(screen.queryByText("Cannot approve yet")).not.toBeInTheDocument();
  });
});
