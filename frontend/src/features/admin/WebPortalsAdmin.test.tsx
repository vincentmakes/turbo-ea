/**
 * Page test for Admin → Settings → Web Portals.
 *
 * The first block is the original process-navigator coverage; the blocks
 * after it walk the portal list's actions, the edit / delete / publish
 * round-trips, the cards-portal display table, SSO domain gating and the
 * PPM board, which is where the page's branches live.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";

import i18n from "@/i18n";
import type { WebPortal } from "@/types";
import { alpha, createTheme } from "@mui/material/styles";

vi.mock("@/api/client", () => import("@/test/apiMock").then((m) => m.apiClientModule()));
vi.mock("@/hooks/useMetamodel", () => import("@/test/hooks").then((m) => m.useMetamodelModule()));
vi.mock("@/hooks/useBpmEnabled", () => import("@/test/hooks").then((m) => m.useBpmEnabledModule()));
vi.mock("@/hooks/usePpmEnabled", () => import("@/test/hooks").then((m) => m.usePpmEnabledModule()));
// The tag picker is a search-as-you-type Autocomplete with its own tests; here
// it is a button that picks one tag, which is all the page needs from it.
vi.mock("@/components/TagPicker", () => ({
  default: ({ value, onChange, label }: { value: string[]; onChange: (v: string[]) => void; label: string }) => (
    <button type="button" data-testid="tag-picker" aria-label={label} onClick={() => onChange([...value, "tag-1"])} />
  ),
}));

import { mockApi } from "@/test/apiMock";
import {
  APPLICATION_TYPE,
  BUSINESS_CAPABILITY_TYPE,
  HOSTING_GROUP,
  RISK_GROUP,
  IT_COMPONENT_TYPE,
  RELATION_TYPES,
  TAG_GROUPS,
  makeCardType,
  makeSubtype,
} from "@/test/fixtures/metamodel";
import { hookState, withMetamodel } from "@/test/hooks";
import { renderWithProviders } from "@/test/render";

import WebPortalsAdmin from "./WebPortalsAdmin";

const t = (key: string, opts?: Record<string, unknown>) => i18n.t(`admin:${key}`, opts) as string;
const tc = (key: string) => i18n.t(`common:${key}`) as string;
const tr = (key: string) => i18n.t(`reports:${key}`) as string;

/** A card-list portal's preset with `picks` set, the shape a save sends. */
const cardFilters = (picks: Record<string, unknown> = {}) => ({
  attrFilters: {},
  attrConditions: {},
  relationFilters: {},
  relSubtypeFilters: {},
  subtypeFilters: [],
  tagFilterIds: [],
  includeDescendants: false,
  stakeholderFilters: {},
  ...picks,
});

/** What `/web-portals/filter-options` offers: one Organization to filter by. */
const FILTER_OPTIONS = {
  relation_types: [
    {
      key: "relOrgToApp",
      label: "owns",
      reverse_label: "is owned by",
      source_type_key: "Organization",
      target_type_key: "Application",
      other_type_key: "Organization",
      attributes_schema: [],
    },
  ],
  groupable_types: { Organization: [{ id: "org-1", name: "Finance Dept", parent_id: null }] },
  tag_groups: TAG_GROUPS,
};

const BUSINESS_PROCESS_TYPE = makeCardType({
  key: "BusinessProcess",
  label: "Business Process",
  icon: "route",
  color: "#028f00",
  category: "Business Architecture",
  subtypes: [makeSubtype({ key: "core", label: "Core" })],
});
const INITIATIVE_TYPE = makeCardType({
  key: "Initiative",
  label: "Initiative",
  icon: "rocket_launch",
  color: "#33cc58",
  category: "Strategy & Transformation",
  subtypes: [makeSubtype({ key: "project", label: "Project" }), makeSubtype({ key: "program", label: "Program" })],
});
const TYPES = [APPLICATION_TYPE, BUSINESS_CAPABILITY_TYPE, IT_COMPONENT_TYPE, BUSINESS_PROCESS_TYPE, INITIATIVE_TYPE];

const CARDS_PORTAL: WebPortal = {
  id: "p1",
  name: "App Catalog",
  slug: "app-catalog",
  description: "Browse apps at https://example.test/more",
  card_type: "Application",
  is_published: true,
  view: "cards",
  access_mode: "sso",
  allowed_email_domains: ["acme.com"],
  filters: { subtypes: ["microservice"], tag_ids: ["tag-9"] },
  card_config: {
    show_logo: false,
    toggles: { description: { card: false, detail: true }, "field:alias": { card: true, detail: false } },
  },
};

const PPM_PORTAL: WebPortal = {
  id: "p2",
  name: "Roadmap",
  slug: "roadmap",
  card_type: "Initiative",
  is_published: false,
  view: "ppm_portfolio",
  access_mode: "public",
  card_config: {
    ppm: {
      show_costs: false,
      show_people: true,
      show_report_narrative: false,
      default_group_by: "BusinessCapability",
      default_subtype: "program",
    },
  },
};

const GROUP_OPTIONS = [
  { type_key: "Organization", type_label: "Organization" },
  { type_key: "BusinessCapability", type_label: "Business Capability" },
];

function scriptLoad(portals: WebPortal[] = [], ssoEnabled = false) {
  mockApi.on("get", "/web-portals", () => portals);
  mockApi.on("get", "/tag-groups", TAG_GROUPS);
  mockApi.on("get", "/reports/ppm/group-options", GROUP_OPTIONS);
  mockApi.on("get", "/auth/sso/config", { enabled: ssoEnabled });
  mockApi.on("get", /^\/web-portals\/filter-options/, FILTER_OPTIONS);
  mockApi.on("post", "/web-portals", { id: "new" });
  mockApi.on("patch", /^\/web-portals\/[^/]+$/, {});
  mockApi.on("delete", /^\/web-portals\/[^/]+$/, {});
}

type User = ReturnType<typeof renderWithProviders>["user"];

/**
 * An option that carries a Material Symbol has the ligature text in front of
 * its label ("apps" + "Application"), so a string option is matched on how
 * the accessible name ends.
 */
const endsWith = (label: string) => new RegExp(`${label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`);

/** Pick an option from a MUI select rendered as a combobox. */
async function selectOption(user: User, labelRe: RegExp | string, option: RegExp | string) {
  await user.click(screen.getByRole("combobox", { name: labelRe }));
  const name = typeof option === "string" ? endsWith(option) : option;
  await user.click(await screen.findByRole("option", { name }));
}

/** Opens the create form from the empty-state call to action. */
async function openNewPortalForm() {
  const result = renderWithProviders(<WebPortalsAdmin />);
  await waitFor(() => expect(mockApi.callsOf("get", "/web-portals")).toHaveLength(1));
  const cta = await screen.findAllByRole("button", { name: /create portal/i });
  await result.user.click(cta[0]);
  await screen.findByRole("combobox", { name: /portal type/i });
  return result;
}

/** The portal list once it has rendered `portals`. */
async function renderList(portals: WebPortal[], ssoEnabled = false) {
  scriptLoad(portals, ssoEnabled);
  const result = renderWithProviders(<WebPortalsAdmin />);
  await screen.findByText(portals[0].name);
  return result;
}

const dialog = () => within(screen.getByRole("dialog"));
const lastBody = (method: "post" | "patch") =>
  mockApi.callsOf(method, /^\/web-portals/).at(-1)!.body as Record<string, unknown>;

beforeEach(() => {
  mockApi.reset();
  hookState.reset();
  vi.clearAllMocks();
  withMetamodel(TYPES, RELATION_TYPES);
  scriptLoad();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("WebPortalsAdmin — process navigator portal", () => {
  it("offers the process navigator portal type", async () => {
    const { user } = await openNewPortalForm();
    await user.click(screen.getByRole("combobox", { name: /portal type/i }));
    expect(await screen.findByRole("option", { name: /process navigator/i })).toBeInTheDocument();
  });

  it("disables the option when the BPM module is off", async () => {
    hookState.bpm = { bpmEnabled: false, bpmLoaded: true };
    const { user } = await openNewPortalForm();
    await user.click(screen.getByRole("combobox", { name: /portal type/i }));
    const opt = await screen.findByRole("option", { name: /process navigator/i });
    expect(opt).toHaveAttribute("aria-disabled", "true");
    expect(within(opt).getByText(t("webPortals.portalTypeBpmDisabled"))).toBeInTheDocument();
  });

  it("pins the card type and saves the bpm config block", async () => {
    /*
     * `card_config` collapses to null when there is nothing in it, so the bpm
     * block has to count towards "is there anything to save?" — otherwise the
     * switches silently vanish on save. That is the bug the PPM portal commit
     * called out in a comment; this pins it for the second board.
     */
    const { user } = await openNewPortalForm();

    await user.type(screen.getByRole("textbox", { name: /^portal name/i }), "House");
    await selectOption(user, /portal type/i, /process navigator/i);
    await user.click(screen.getByRole("button", { name: /^create$/i }));

    await waitFor(() => expect(mockApi.callsOf("post", "/web-portals")).toHaveLength(1));
    const body = lastBody("post");
    expect(body.view).toBe("process_navigator");
    expect(body.card_type).toBe("BusinessProcess");
    expect(body.card_config).toMatchObject({
      bpm: {
        show_element_links: false,
        default_level: 2,
        default_overlay: "processType",
      },
    });
  });

  it("saves the house's opening level, overlay and link exposure", async () => {
    const { user } = await openNewPortalForm();
    await user.type(screen.getByRole("textbox", { name: /^portal name/i }), "House");
    await selectOption(user, /portal type/i, /process navigator/i);
    // The card type is pinned, with the helper saying so.
    expect(screen.getByRole("combobox", { name: tc("labels.type") })).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByText(t("webPortals.cardTypePinnedBpmHelper"))).toBeInTheDocument();

    await selectOption(user, t("webPortals.bpm.defaultLevel"), "4");
    await selectOption(user, t("webPortals.bpm.defaultOverlay"), t("webPortals.bpm.overlayMaturity"));
    await user.click(screen.getByRole("checkbox", { name: new RegExp(t("webPortals.bpm.showElementLinks")) }));
    await user.click(screen.getByRole("button", { name: /^create$/i }));

    await waitFor(() => expect(mockApi.callsOf("post", "/web-portals")).toHaveLength(1));
    expect(lastBody("post").card_config).toMatchObject({
      bpm: { show_element_links: true, default_level: 4, default_overlay: "maturity" },
      show_logo: true,
    });
  });
});

describe("WebPortalsAdmin — the portal list", () => {
  it("renders each portal with its status, type and link, and the empty state otherwise", async () => {
    scriptLoad();
    renderWithProviders(<WebPortalsAdmin />);
    expect(await screen.findByText(t("webPortals.noPortals"))).toBeInTheDocument();
    expect(mockApi.callsOf("get", "/tag-groups")).toHaveLength(1);
    expect(mockApi.callsOf("get", "/reports/ppm/group-options")).toHaveLength(1);
    expect(mockApi.callsOf("get", "/auth/sso/config")).toHaveLength(1);
  });

  it("lists portals with their chips, slug link and linkified description", async () => {
    await renderList([CARDS_PORTAL, PPM_PORTAL]);
    expect(screen.queryByText(t("webPortals.noPortals"))).toBeNull();

    expect(screen.getByText(tc("status.published"))).toBeInTheDocument();
    expect(screen.getByText(tc("status.draft"))).toBeInTheDocument();
    expect(screen.getByText("Application")).toBeInTheDocument();
    expect(screen.getByText("Initiative")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "/portal/app-catalog" })).toHaveAttribute("href", "/portal/app-catalog");
    // The description's URL became a new-tab link.
    expect(screen.getByRole("link", { name: "https://example.test/more" })).toHaveAttribute("target", "_blank");
    // The open-portal icon buttons are anchors to the public page.
    const opens = screen.getAllByRole("link", { name: t("webPortals.openPortal") });
    expect(opens[0]).toHaveAttribute("href", "/portal/app-catalog");
  });

  it("colours each portal by its card type, dark grey for a type the metamodel lacks", async () => {
    const ghost: WebPortal = { ...PPM_PORTAL, id: "p9", name: "Ghost portal", slug: "ghost", card_type: "Ghost" };
    await renderList([CARDS_PORTAL, ghost]);
    const grey = createTheme().palette.grey[700];
    expect(screen.getByText("Application").closest(".MuiChip-root")).toHaveStyle({ color: APPLICATION_TYPE.color });
    expect(screen.getByText("Ghost").closest(".MuiChip-root")).toHaveStyle({
      color: grey,
      backgroundColor: alpha(grey, 0.094),
    });
    const globe = screen.getAllByText("language");
    expect(globe[0]).toHaveStyle({ color: APPLICATION_TYPE.color });
    expect(globe[1]).toHaveStyle({ color: grey });
  });

  it("flips publication and reloads the list", async () => {
    const { user } = await renderList([CARDS_PORTAL]);
    await user.click(screen.getByRole("button", { name: t("webPortals.unpublish") }));
    await waitFor(() => expect(mockApi.callsOf("patch", "/web-portals/p1")).toHaveLength(1));
    expect(lastBody("patch")).toEqual({ is_published: false });
    await waitFor(() => expect(mockApi.callsOf("get", "/web-portals")).toHaveLength(2));
  });

  it("copies the public URL to the clipboard", async () => {
    // `userEvent.setup()` (inside `renderWithProviders`) installs its own
    // clipboard stub over anything set beforehand, so the write is read back
    // from that stub rather than asserted on a spy.
    const { user } = await renderList([CARDS_PORTAL]);
    await user.click(screen.getByRole("button", { name: t("webPortals.copyUrl") }));
    expect(await navigator.clipboard.readText()).toBe(`${window.location.origin}/portal/app-catalog`);
  });

  it("deletes after confirmation and not on cancel", async () => {
    const { user } = await renderList([CARDS_PORTAL]);
    await user.click(screen.getByRole("button", { name: tc("actions.delete") }));
    expect(dialog().getByText(t("webPortals.deleteConfirm"))).toBeInTheDocument();
    await user.click(dialog().getByRole("button", { name: tc("actions.cancel") }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(mockApi.callsOf("delete")).toHaveLength(0);

    await user.click(screen.getByRole("button", { name: tc("actions.delete") }));
    await user.click(dialog().getByRole("button", { name: tc("actions.delete") }));
    await waitFor(() => expect(mockApi.callsOf("delete", "/web-portals/p1")).toHaveLength(1));
    await waitFor(() => expect(mockApi.callsOf("get", "/web-portals")).toHaveLength(2));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });
});

describe("WebPortalsAdmin — editing", () => {
  it("opens the dialog pre-filled from the stored portal and PATCHes the changes", async () => {
    const { user } = await renderList([CARDS_PORTAL], true);
    await user.click(screen.getByRole("button", { name: t("webPortals.editPortal") }));
    const d = dialog();
    expect(d.getByRole("heading", { name: t("webPortals.editPortal") })).toBeInTheDocument();
    expect(d.getByRole("textbox", { name: /^portal name/i })).toHaveValue("App Catalog");
    expect(d.getByRole("textbox", { name: t("webPortals.urlSlug") })).toHaveValue("app-catalog");
    expect(d.getByRole("textbox", { name: tc("labels.description") })).toHaveValue(CARDS_PORTAL.description);
    expect(d.getByRole("combobox", { name: t("webPortals.access.modeLabel") })).toHaveTextContent(
      t("webPortals.access.modeSso"),
    );
    expect(d.getByText("acme.com")).toBeInTheDocument();
    expect(d.getByRole("combobox", { name: tc("labels.type") })).toHaveTextContent("Application");
    // A portal saved before card filters keeps its subtypes, now in the shared section.
    expect(await d.findByText(t("webPortals.cardFilters"))).toBeInTheDocument();
    await waitFor(() =>
      expect(d.getByRole("combobox", { name: tr("portfolio.filters.subtype") })).toBeInTheDocument(),
    );
    expect(d.getByText("Microservice")).toBeInTheDocument();
    expect(d.getByRole("checkbox", { name: new RegExp(t("webPortals.published")) })).toBeChecked();
    expect(d.getByRole("checkbox", { name: new RegExp(t("webPortals.showLogo")) })).not.toBeChecked();

    // The stored toggles override the defaults, row by row.
    const rows = d.getAllByRole("row");
    const description = rows.find((r) => within(r).queryByText(t("webPortals.builtInProps.description")))!;
    const [descCard, descDetail] = within(description).getAllByRole("checkbox");
    expect(descCard).not.toBeChecked();
    expect(descDetail).toBeChecked();
    const alias = rows.find((r) => within(r).queryByText("Alias"))!;
    const [aliasCard, aliasDetail] = within(alias).getAllByRole("checkbox");
    expect(aliasCard).toBeChecked();
    expect(aliasDetail).not.toBeChecked();

    // Renaming an existing portal keeps its slug: the slug is manual once set.
    const name = d.getByRole("textbox", { name: /^portal name/i });
    await user.clear(name);
    await user.type(name, "Application Catalogue");
    expect(d.getByRole("textbox", { name: t("webPortals.urlSlug") })).toHaveValue("app-catalog");

    await user.click(d.getByRole("button", { name: t("webPortals.saveChanges") }));
    await waitFor(() => expect(mockApi.callsOf("patch", "/web-portals/p1")).toHaveLength(1));
    expect(lastBody("patch")).toMatchObject({
      name: "Application Catalogue",
      slug: "app-catalog",
      card_type: "Application",
      view: "cards",
      is_published: true,
      access_mode: "sso",
      allowed_email_domains: ["acme.com"],
      filters: { card_filters: cardFilters({ subtypeFilters: ["microservice"], tagFilterIds: ["tag-9"] }) },
      card_config: {
        toggles: CARDS_PORTAL.card_config!.toggles,
        show_logo: false,
      },
    });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(mockApi.callsOf("get", "/web-portals")).toHaveLength(2);
  });

  it("restores a PPM board's exposure switches and opening state", async () => {
    const { user } = await renderList([PPM_PORTAL]);
    await user.click(screen.getByRole("button", { name: t("webPortals.editPortal") }));
    const d = dialog();
    expect(d.getByRole("combobox", { name: /portal type/i })).toHaveTextContent(t("webPortals.portalTypePpm"));
    expect(d.getByRole("combobox", { name: t("webPortals.ppm.defaultGroupBy") })).toHaveTextContent(
      "Business Capability",
    );
    expect(d.getByRole("combobox", { name: t("webPortals.ppm.defaultSubtype") })).toHaveTextContent("Program");
    expect(d.getByRole("checkbox", { name: new RegExp(t("webPortals.ppm.showCosts")) })).not.toBeChecked();
    expect(d.getByRole("checkbox", { name: new RegExp(t("webPortals.ppm.showPeople")) })).toBeChecked();
    expect(d.getByRole("checkbox", { name: new RegExp(t("webPortals.ppm.showNarrative")) })).not.toBeChecked();
  });

  it("shows the save error inside the dialog and keeps it open", async () => {
    const { user } = await renderList([CARDS_PORTAL]);
    // Registered after the catch-all PATCH route so it wins (last registered first).
    mockApi.fail("patch", "/web-portals/p1", 409, "slug taken");
    await user.click(screen.getByRole("button", { name: t("webPortals.editPortal") }));
    await user.click(dialog().getByRole("button", { name: t("webPortals.saveChanges") }));
    expect(await dialog().findByRole("alert")).toHaveTextContent("PATCH /web-portals/p1 failed");
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(mockApi.callsOf("get", "/web-portals")).toHaveLength(1);
  });
});

describe("WebPortalsAdmin — card filters", () => {
  it("restores stored card filters and keeps approval statuses it has no control for", async () => {
    const portal: WebPortal = {
      ...CARDS_PORTAL,
      access_mode: "public",
      allowed_email_domains: null,
      filters: {
        approval_statuses: ["APPROVED"],
        card_filters: cardFilters({ relationFilters: { Organization: ["org-1"] } }),
      },
    };
    const { user } = await renderList([portal]);
    await user.click(screen.getByRole("button", { name: t("webPortals.editPortal") }));
    const d = dialog();
    expect(await d.findByText("Finance Dept")).toBeInTheDocument();

    // Clear all keeps nothing but the approval statuses.
    const clearAll = d.getByText(tr("portfolio.clearAll")).closest(".MuiChip-root") as HTMLElement;
    await user.click(within(clearAll).getByTestId("CancelIcon"));
    expect(d.queryByText("Finance Dept")).toBeNull();
    await user.click(d.getByRole("button", { name: t("webPortals.saveChanges") }));
    await waitFor(() => expect(mockApi.callsOf("patch", "/web-portals/p1")).toHaveLength(1));
    expect(lastBody("patch")).toMatchObject({ filters: { approval_statuses: ["APPROVED"] } });
  });

  it("offers a hidden section's field through Add filter and never sends the added rows", async () => {
    // Business Information is switched off for filters (#1425).
    const hiddenApp = {
      ...APPLICATION_TYPE,
      fields_schema: APPLICATION_TYPE.fields_schema.map((sec) =>
        sec.section === "Business Information" ? { ...sec, hideInFilters: true } : sec,
      ),
    };
    withMetamodel([hiddenApp, ...TYPES.filter((tp) => tp.key !== "Application")], RELATION_TYPES);
    const { user } = await renderList([CARDS_PORTAL]);
    await user.click(screen.getByRole("button", { name: t("webPortals.editPortal") }));
    const d = dialog();
    await d.findByRole("combobox", { name: "Organization" });
    expect(d.queryByRole("combobox", { name: "Business Criticality" })).toBeNull();

    await user.click(d.getByText(tc("fieldFilters.add")));
    await user.click(await screen.findByRole("option", { name: "Business Criticality" }));
    await user.click(await d.findByRole("combobox", { name: "Business Criticality" }));
    await user.click(await screen.findByRole("option", { name: "Mission Critical" }));
    await user.keyboard("{Escape}");

    await user.click(d.getByRole("button", { name: t("webPortals.saveChanges") }));
    await waitFor(() => expect(mockApi.callsOf("patch", "/web-portals/p1")).toHaveLength(1));
    const sent = (lastBody("patch").filters as { card_filters: Record<string, unknown> }).card_filters;
    expect(sent).toEqual(
      cardFilters({
        subtypeFilters: ["microservice"],
        tagFilterIds: ["tag-9"],
        attrFilters: { businessCriticality: ["missionCritical"] },
      }),
    );
    expect("filterFields" in sent).toBe(false);
  });

  it("sends a text condition added through Add filter, and never offers a cost field (#1425)", async () => {
    const { user } = await renderList([CARDS_PORTAL]);
    await user.click(screen.getByRole("button", { name: t("webPortals.editPortal") }));
    const d = dialog();
    await d.findByRole("combobox", { name: "Organization" });

    await user.click(d.getByText(tc("fieldFilters.add")));
    // A portal never filters on costs, whoever sets it up.
    expect(screen.queryByRole("option", { name: "Total Annual Cost" })).toBeNull();
    await user.click(await screen.findByRole("option", { name: "Alias" }));
    await user.type(await d.findByRole("textbox", { name: "Alias" }), " ORG-12 ");

    await user.click(d.getByRole("button", { name: t("webPortals.saveChanges") }));
    await waitFor(() => expect(mockApi.callsOf("patch", "/web-portals/p1")).toHaveLength(1));
    const sent = (lastBody("patch").filters as { card_filters: Record<string, unknown> }).card_filters;
    expect(sent.attrConditions).toEqual({ alias: { contains: "ORG-12" } });
    expect("filterFields" in sent).toBe(false);
  });

  it("keeps a reopened condition's row while its box is emptied (#1425)", async () => {
    // The save strips the added rows: the preset comes back with its value only.
    const portal: WebPortal = {
      ...CARDS_PORTAL,
      filters: { card_filters: cardFilters({ attrConditions: { alias: { contains: "ORG-12" } } }) },
    };
    const { user } = await renderList([portal]);
    await user.click(screen.getByRole("button", { name: t("webPortals.editPortal") }));
    const d = dialog();
    const box = await d.findByRole("textbox", { name: "Alias" });
    expect(box).toHaveValue("ORG-12");

    await user.clear(box);
    // The control is still mounted, empty, and the same element keeps focus.
    expect(d.getByRole("textbox", { name: "Alias" })).toBe(box);
    expect(box).toHaveValue("");
    expect(box).toHaveFocus();
  });

  it("warns before a resave changes how tags from several groups match", async () => {
    const portal: WebPortal = {
      ...CARDS_PORTAL,
      access_mode: "public",
      allowed_email_domains: null,
      filters: { tag_ids: [HOSTING_GROUP.tags[0].id, RISK_GROUP.tags[0].id] },
    };
    const { user } = await renderList([portal]);
    await user.click(screen.getByRole("button", { name: t("webPortals.editPortal") }));
    expect(await dialog().findByText(t("webPortals.legacyTagsWarning"))).toBeInTheDocument();

    // Another card type starts from scratch: nothing of the old preset is kept.
    await selectOption(user, tc("labels.type"), "IT Component");
    expect(dialog().queryByText(t("webPortals.legacyTagsWarning"))).toBeNull();
  });

  it("says the filters are loading until their options arrive", async () => {
    let release: (v: unknown) => void = () => {};
    scriptLoad([CARDS_PORTAL]);
    mockApi.on("get", /^\/web-portals\/filter-options/, () => new Promise((r) => (release = r)));
    const { user } = renderWithProviders(<WebPortalsAdmin />);
    await user.click(await screen.findByRole("button", { name: t("webPortals.editPortal") }));
    expect(await dialog().findByText(t("webPortals.cardFiltersLoading"))).toBeInTheDocument();
    release(FILTER_OPTIONS);
    await waitFor(() => expect(dialog().queryByText(t("webPortals.cardFiltersLoading"))).toBeNull());
  });

  it("keeps the subtype and tag pickers on a board portal and asks for no filter options", async () => {
    const { user } = await renderList([PPM_PORTAL]);
    await user.click(screen.getByRole("button", { name: t("webPortals.editPortal") }));
    const d = dialog();
    expect(d.getByRole("combobox", { name: t("webPortals.filterSubtypes") })).toBeInTheDocument();
    expect(d.queryByText(t("webPortals.cardFilters"))).toBeNull();
    expect(mockApi.callsOf("get", /^\/web-portals\/filter-options/)).toHaveLength(0);
  });
});

describe("WebPortalsAdmin — creating a cards portal", () => {
  it("derives the slug from the name until the slug is edited by hand", async () => {
    const { user } = await openNewPortalForm();
    const name = screen.getByRole("textbox", { name: /^portal name/i });
    const slug = screen.getByRole("textbox", { name: t("webPortals.urlSlug") });
    await user.type(name, "My Apps! 2026");
    expect(slug).toHaveValue("my-apps-2026");
    expect(screen.getByText("/portal/my-apps-2026")).toBeInTheDocument();

    await user.clear(slug);
    await user.type(slug, "apps");
    await user.type(name, " more");
    expect(slug).toHaveValue("apps");
  });

  it("keeps Create disabled until name, slug and type are set", async () => {
    const { user } = await openNewPortalForm();
    const create = screen.getByRole("button", { name: /^create$/i });
    expect(create).toBeDisabled();
    await user.type(screen.getByRole("textbox", { name: /^portal name/i }), "Apps");
    expect(create).toBeDisabled();
    await selectOption(user, tc("labels.type"), "Application");
    expect(create).toBeEnabled();
  });

  it("builds the display table for the chosen type and saves the toggles, filters and logo flag", async () => {
    const { user } = await openNewPortalForm();
    await user.type(screen.getByRole("textbox", { name: /^portal name/i }), "Apps");
    await user.type(screen.getByRole("textbox", { name: tc("labels.description") }), "All of them");
    expect(screen.queryByText(t("webPortals.section.displayConfig"))).toBeNull();

    await selectOption(user, tc("labels.type"), "Application");
    expect(screen.getByText(t("webPortals.cardTypeHelper"))).toBeInTheDocument();
    expect(screen.getByText(t("webPortals.section.displayConfig"))).toBeInTheDocument();

    const d = dialog();
    // Built-in rows carry their defaults: approval status is off the summary card.
    const rows = d.getAllByRole("row");
    const row = (label: string) => rows.find((r) => within(r).queryByText(label))!;
    const [approvalCard, approvalDetail] = within(row(t("webPortals.builtInProps.approval_status"))).getAllByRole(
      "checkbox",
    );
    expect(approvalCard).not.toBeChecked();
    expect(approvalDetail).toBeChecked();
    // Custom fields: the first three are on the card by default, the rest only in the detail.
    expect(d.getByText(t("webPortals.customFields"))).toBeInTheDocument();
    expect(within(row("Alias")).getAllByRole("checkbox")[0]).toBeChecked();
    expect(within(row("Go-Live Date")).getAllByRole("checkbox")[0]).not.toBeChecked();
    // Related items: one row per relation type, headed by the other end's type and the verb
    // read from this side — the self-pair included.
    expect(d.getByText(t("webPortals.relatedItems"))).toBeInTheDocument();
    expect(d.getByText("(uses)")).toBeInTheDocument();
    expect(d.getByText("(supports)")).toBeInTheDocument();
    expect(d.getByText("(sends data to)")).toBeInTheDocument();
    const itc = row("IT Component");
    const [relCard, relDetail] = within(itc).getAllByRole("checkbox");
    expect(relCard).not.toBeChecked();
    expect(relDetail).not.toBeChecked();

    await user.click(approvalCard);
    await user.click(within(row("Alias")).getAllByRole("checkbox")[1]);
    await user.click(relDetail);

    // The shared card filters: a subtype, a related card and a tag.
    expect(d.getByText(t("webPortals.cardFiltersHelper"))).toBeInTheDocument();
    await user.click(await d.findByRole("combobox", { name: tr("portfolio.filters.subtype") }));
    await user.click(await screen.findByRole("option", { name: "Microservice" }));
    await user.keyboard("{Escape}");
    await user.click(d.getByRole("combobox", { name: "Organization" }));
    await user.click(await screen.findByRole("option", { name: "Finance Dept" }));
    await user.keyboard("{Escape}");
    await user.click(d.getByTestId("tag-picker"));
    expect(mockApi.callsOf("get", "/web-portals/filter-options?type=Application")).toHaveLength(1);

    await user.click(d.getByRole("checkbox", { name: new RegExp(t("webPortals.showLogo")) }));
    await user.click(d.getByRole("checkbox", { name: new RegExp(t("webPortals.published")) }));
    await user.click(d.getByRole("button", { name: /^create$/i }));

    await waitFor(() => expect(mockApi.callsOf("post", "/web-portals")).toHaveLength(1));
    expect(lastBody("post")).toEqual({
      name: "Apps",
      slug: "apps",
      description: "All of them",
      card_type: "Application",
      view: "cards",
      is_published: true,
      access_mode: "public",
      allowed_email_domains: null,
      display_fields: null,
      filters: {
        card_filters: cardFilters({
          subtypeFilters: ["microservice"],
          relationFilters: { Organization: ["org-1"] },
          tagFilterIds: ["tag-1"],
        }),
      },
      card_config: {
        toggles: {
          approval_status: { card: true, detail: true },
          "field:alias": { card: true, detail: false },
          "rel:relAppToITC": { card: false, detail: true },
        },
        show_logo: false,
      },
    });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("sends null for card_config and filters when nothing was configured", async () => {
    const { user } = await openNewPortalForm();
    await user.type(screen.getByRole("textbox", { name: /^portal name/i }), "Caps");
    await selectOption(user, tc("labels.type"), "Business Capability");
    // A type without subtypes shows no subtype filter.
    expect(await screen.findByText(t("webPortals.cardFilters"))).toBeInTheDocument();
    expect(screen.queryByRole("combobox", { name: tr("portfolio.filters.subtype") })).toBeNull();
    await user.click(screen.getByRole("button", { name: /^create$/i }));
    await waitFor(() => expect(mockApi.callsOf("post", "/web-portals")).toHaveLength(1));
    expect(lastBody("post")).toMatchObject({ card_type: "BusinessCapability", card_config: null, filters: null });
  });

  it("resets the per-type choices when the type changes", async () => {
    const { user } = await openNewPortalForm();
    await selectOption(user, tc("labels.type"), "Application");
    const d = dialog();
    await user.click(await d.findByRole("combobox", { name: tr("portfolio.filters.subtype") }));
    await user.click(await screen.findByRole("option", { name: "Microservice" }));
    await user.keyboard("{Escape}");
    expect(d.getByText("Microservice")).toBeInTheDocument();

    await selectOption(user, tc("labels.type"), "IT Component");
    expect(d.queryByText("Microservice")).toBeNull();
    await waitFor(() =>
      expect(mockApi.callsOf("get", "/web-portals/filter-options?type=ITComponent")).toHaveLength(1),
    );
    // IT Component's relations are read from the target side: the reverse verb.
    expect(d.getByText("(is used by)")).toBeInTheDocument();
    // A relation whose other end is not a type this metamodel carries (Provider is
    // left out of TYPES above) is not offered — the portal could never render it.
    expect(d.queryByText("(is provided by)")).toBeNull();
  });
});

describe("WebPortalsAdmin — visitor filters (#1425)", () => {
  const box = (item: string) =>
    dialog().getByRole("checkbox", { name: t("webPortals.visitorFilterFor", { item }) });
  const queryBox = (item: string) =>
    dialog().queryByRole("checkbox", { name: t("webPortals.visitorFilterFor", { item }) });

  async function newApplicationPortal() {
    const result = await openNewPortalForm();
    await result.user.type(screen.getByRole("textbox", { name: /^portal name/i }), "Apps");
    await selectOption(result.user, tc("labels.type"), "Application");
    return result;
  }

  it("ticks the old bar by default: subtype, tags, the shown selects and shown relations", async () => {
    await newApplicationPortal();
    expect(dialog().getByRole("columnheader", { name: t("webPortals.columns.visitorFilter") })).toBeInTheDocument();
    expect(box(t("webPortals.subtypeFilterRow"))).toBeChecked();
    expect(box(t("webPortals.builtInProps.tags"))).toBeChecked();
    expect(box("Business Criticality")).toBeChecked();
    expect(box("Regions")).toBeChecked();
    // Filterable, but never on by default: a text, a yes/no, a date field.
    expect(box("Alias")).not.toBeChecked();
    expect(box("Cloud Hosted")).not.toBeChecked();
    expect(box("Go-Live Date")).not.toBeChecked();
    // A cost field is never a portal filter; a built-in other than tags has no filter.
    expect(queryBox("Total Annual Cost")).toBeNull();
    expect(queryBox(t("webPortals.builtInProps.description"))).toBeNull();
    // A relation type shown nowhere cannot be a filter yet.
    const itc = box("IT Component (uses)");
    expect(itc).toBeDisabled();
    expect(itc).not.toBeChecked();
    expect(screen.getByRole("checkbox", { name: new RegExp(t("webPortals.visitorCanAddFilters")) })).toBeChecked();
  });

  it("disables a row's filter while the property is shown nowhere, and enables it once shown", async () => {
    const { user } = await newApplicationPortal();
    const rows = dialog().getAllByRole("row");
    const regions = rows.find((r) => within(r).queryByText("Regions"))!;
    const [card, detail] = within(regions).getAllByRole("checkbox");
    // Regions is in the detail panel only (it is not among the first three).
    await user.click(detail);
    expect(card).not.toBeChecked();
    expect(box("Regions")).toBeDisabled();
    expect(box("Regions")).not.toBeChecked();
    await user.click(detail);
    expect(box("Regions")).toBeEnabled();
    expect(box("Regions")).toBeChecked();

    const itc = rows.find((r) => within(r).queryByText("IT Component"))!;
    await user.click(within(itc).getAllByRole("checkbox")[1]);
    expect(box("IT Component (uses)")).toBeEnabled();
    // A shown relation type is on by default, like the old bar.
    expect(box("IT Component (uses)")).toBeChecked();
  });

  it("hides the tags filter with the tags, and offers no subtype row on a type without subtypes", async () => {
    const { user } = await newApplicationPortal();
    const tags = dialog().getAllByRole("row").find((r) =>
      within(r).queryByText(t("webPortals.builtInProps.tags")),
    )!;
    const [card, detail] = within(tags).getAllByRole("checkbox");
    await user.click(card);
    await user.click(detail);
    expect(box(t("webPortals.builtInProps.tags"))).toBeDisabled();

    await selectOption(user, tc("labels.type"), "Business Capability");
    expect(queryBox(t("webPortals.subtypeFilterRow"))).toBeNull();
    // Number fields are filters, but not by default.
    expect(box("Maturity")).not.toBeChecked();
  });

  it("sends no list while the column is at its default", async () => {
    const { user } = await newApplicationPortal();
    // Ticked and unticked again: back at the default.
    await user.click(box("Alias"));
    await user.click(box("Alias"));
    await user.click(dialog().getByRole("button", { name: /^create$/i }));
    await waitFor(() => expect(mockApi.callsOf("post", "/web-portals")).toHaveLength(1));
    expect(lastBody("post").card_config).toBeNull();
  });

  it("groups the fields by section, and a section's box ticks and saves every field in it", async () => {
    const { user } = await newApplicationPortal();
    const d = dialog();
    // The Description section's own field is a group of its own, labelled like card detail.
    expect(
      d.getByRole("checkbox", { name: t("webPortals.groupOnCard", { section: tc("labels.description") }) }),
    ).toBeChecked();
    const sectionCard = d.getByRole("checkbox", {
      name: t("webPortals.groupOnCard", { section: "Business Information" }),
    });
    // Two of its fields are among the first three on the card: the box is half-filled.
    expect(sectionCard).toHaveAttribute("data-indeterminate", "true");
    await user.click(sectionCard);
    expect(sectionCard).toBeChecked();
    expect(d.getByRole("checkbox", { name: t("webPortals.showOnCard", { item: "Notes" }) })).toBeChecked();

    await user.click(d.getByRole("button", { name: /^create$/i }));
    await waitFor(() => expect(mockApi.callsOf("post", "/web-portals")).toHaveLength(1));
    const toggles = (lastBody("post").card_config as { toggles: Record<string, unknown> }).toggles;
    const keys = [
      "businessCriticality",
      "costTotalAnnual",
      "isCloud",
      "goLiveDate",
      "coverage",
      "regions",
      "vendorScore",
      "docsUrl",
      "notes",
    ];
    expect(toggles).toEqual(Object.fromEntries(keys.map((k) => [`field:${k}`, { card: true, detail: true }])));
  });

  it("sends the ticked filters once they differ from the default", async () => {
    const { user } = await newApplicationPortal();
    await user.click(box("Alias"));
    await user.click(box(t("webPortals.subtypeFilterRow")));
    await user.click(dialog().getByRole("button", { name: /^create$/i }));
    await waitFor(() => expect(mockApi.callsOf("post", "/web-portals")).toHaveLength(1));
    expect(lastBody("post").card_config).toEqual({
      visitor_filters: ["tags", "field:alias", "field:businessCriticality", "field:regions"],
      show_logo: true,
    });
  });

  it("sends an empty list when every filter is unticked", async () => {
    const { user } = await newApplicationPortal();
    for (const item of [
      t("webPortals.subtypeFilterRow"),
      t("webPortals.builtInProps.tags"),
      "Business Criticality",
      "Regions",
    ]) {
      await user.click(box(item));
    }
    await user.click(dialog().getByRole("button", { name: /^create$/i }));
    await waitFor(() => expect(mockApi.callsOf("post", "/web-portals")).toHaveLength(1));
    expect(lastBody("post").card_config).toEqual({ visitor_filters: [], show_logo: true });
  });

  it("writes the switch only when visitors may not add filters", async () => {
    const { user } = await newApplicationPortal();
    await user.click(screen.getByRole("checkbox", { name: new RegExp(t("webPortals.visitorCanAddFilters")) }));
    await user.click(dialog().getByRole("button", { name: /^create$/i }));
    await waitFor(() => expect(mockApi.callsOf("post", "/web-portals")).toHaveLength(1));
    // Not dropped by the "nothing configured" collapse.
    expect(lastBody("post").card_config).toEqual({ visitor_can_add_filters: false, show_logo: true });
  });

  it("restores the stored column and switch, and keeps them on save", async () => {
    const stored: WebPortal = {
      ...CARDS_PORTAL,
      card_config: {
        show_logo: false,
        visitor_filters: ["field:alias", 3, "tags"] as unknown as string[],
        visitor_can_add_filters: false,
      },
    };
    const { user } = await renderList([stored], true);
    await user.click(screen.getByRole("button", { name: t("webPortals.editPortal") }));
    expect(box("Alias")).toBeChecked();
    expect(box(t("webPortals.builtInProps.tags"))).toBeChecked();
    expect(box("Business Criticality")).not.toBeChecked();
    expect(box(t("webPortals.subtypeFilterRow"))).not.toBeChecked();
    expect(screen.getByRole("checkbox", { name: new RegExp(t("webPortals.visitorCanAddFilters")) })).not.toBeChecked();
    await user.click(dialog().getByRole("button", { name: t("webPortals.saveChanges") }));
    await waitFor(() => expect(mockApi.callsOf("patch", "/web-portals/p1")).toHaveLength(1));
    expect(lastBody("patch").card_config).toEqual({
      visitor_filters: ["tags", "field:alias"],
      visitor_can_add_filters: false,
      show_logo: false,
    });
  });

  it("resets the column to the default when the card type changes", async () => {
    const { user } = await newApplicationPortal();
    await user.click(box("Alias"));
    await selectOption(user, tc("labels.type"), "Business Capability");
    await selectOption(user, tc("labels.type"), "Application");
    expect(box("Alias")).not.toBeChecked();
  });

  it("resets the column to the default when the portal type changes", async () => {
    const { user } = await newApplicationPortal();
    // A list of the admin's own, without the subtype filter.
    await user.click(box(t("webPortals.subtypeFilterRow")));
    expect(box(t("webPortals.subtypeFilterRow"))).not.toBeChecked();
    await selectOption(user, /portal type/i, t("webPortals.portalTypePpm"));
    await selectOption(user, /portal type/i, t("webPortals.portalTypeCards"));
    // A card list again, now of the pinned Initiatives: the default column, subtype included.
    expect(screen.getByRole("combobox", { name: tc("labels.type") })).toHaveTextContent("Initiative");
    expect(box(t("webPortals.subtypeFilterRow"))).toBeChecked();
  });

  it("opens a portal with no visitor settings with adding allowed, and explains the switch", async () => {
    const bare: WebPortal = { ...CARDS_PORTAL, card_config: undefined };
    const { user } = await renderList([bare], true);
    await user.click(screen.getByRole("button", { name: t("webPortals.editPortal") }));
    expect(screen.getByRole("checkbox", { name: new RegExp(t("webPortals.visitorCanAddFilters")) })).toBeChecked();
    expect(dialog().getByText(t("webPortals.visitorCanAddFiltersHint"))).toBeInTheDocument();
  });
});

describe("WebPortalsAdmin — access protection", () => {
  it("keeps SSO unavailable until single sign-on is configured", async () => {
    const { user } = await openNewPortalForm();
    expect(screen.getByText(t("webPortals.access.ssoNotConfigured"))).toBeInTheDocument();
    expect(screen.getByText(t("webPortals.access.publicHint"))).toBeInTheDocument();
    await user.click(screen.getByRole("combobox", { name: t("webPortals.access.modeLabel") }));
    expect(await screen.findByRole("option", { name: t("webPortals.access.modeSso") })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
  });

  it("collects allowed domains as chips and folds uncommitted text in on save", async () => {
    scriptLoad([], true);
    const { user } = await openNewPortalForm();
    expect(screen.queryByText(t("webPortals.access.ssoNotConfigured"))).toBeNull();
    await selectOption(user, t("webPortals.access.modeLabel"), t("webPortals.access.modeSso"));
    expect(screen.getByText(t("webPortals.access.ssoHint"))).toBeInTheDocument();

    const domains = screen.getByRole("textbox", { name: t("webPortals.access.domainsLabel") });
    await user.type(domains, "Acme.com, beta.org{Enter}");
    expect(screen.getByText("acme.com")).toBeInTheDocument();
    expect(screen.getByText("beta.org")).toBeInTheDocument();
    expect(domains).toHaveValue("");

    // A comma commits too, and a repeat is deduplicated.
    await user.type(domains, "acme.com,");
    expect(screen.getAllByText("acme.com")).toHaveLength(1);

    // Removing a chip.
    const betaChip = screen.getByText("beta.org").closest(".MuiChip-root")!;
    await user.click(within(betaChip as HTMLElement).getByTestId("CancelIcon"));
    expect(screen.queryByText("beta.org")).toBeNull();

    // Text left in the box when saving still counts.
    await user.type(domains, "gamma.io");
    await user.type(screen.getByRole("textbox", { name: /^portal name/i }), "Apps");
    await selectOption(user, tc("labels.type"), "Application");
    await user.click(screen.getByRole("button", { name: /^create$/i }));

    await waitFor(() => expect(mockApi.callsOf("post", "/web-portals")).toHaveLength(1));
    expect(lastBody("post")).toMatchObject({
      access_mode: "sso",
      allowed_email_domains: ["acme.com", "gamma.io"],
    });
  });

  it("commits the domain on blur and sends null when none are listed", async () => {
    scriptLoad([], true);
    const { user } = await openNewPortalForm();
    await selectOption(user, t("webPortals.access.modeLabel"), t("webPortals.access.modeSso"));
    const domains = screen.getByRole("textbox", { name: t("webPortals.access.domainsLabel") });
    await user.type(domains, "  ");
    await user.tab();
    expect(screen.queryByRole("button", { name: /acme/ })).toBeNull();

    await user.type(screen.getByRole("textbox", { name: /^portal name/i }), "Apps");
    await selectOption(user, tc("labels.type"), "Application");
    await user.click(screen.getByRole("button", { name: /^create$/i }));
    await waitFor(() => expect(mockApi.callsOf("post", "/web-portals")).toHaveLength(1));
    expect(lastBody("post")).toMatchObject({ access_mode: "sso", allowed_email_domains: null });
  });
});

describe("WebPortalsAdmin — PPM portfolio board", () => {
  it("is offered only while the PPM module is on", async () => {
    hookState.ppm = { ppmEnabled: false, ppmLoaded: true };
    const { user } = await openNewPortalForm();
    await user.click(screen.getByRole("combobox", { name: /portal type/i }));
    const opt = await screen.findByRole("option", { name: new RegExp(t("webPortals.portalTypePpm")) });
    expect(opt).toHaveAttribute("aria-disabled", "true");
    expect(within(opt).getByText(t("webPortals.portalTypePpmDisabled"))).toBeInTheDocument();
  });

  it("pins Initiative, offers the board's group-by options and saves the ppm block", async () => {
    const { user } = await openNewPortalForm();
    await user.type(screen.getByRole("textbox", { name: /^portal name/i }), "Roadmap");
    await selectOption(user, /portal type/i, t("webPortals.portalTypePpm"));
    expect(screen.getByText(t("webPortals.portalTypePpmHelper"))).toBeInTheDocument();
    expect(screen.getByText(t("webPortals.cardTypePinnedHelper"))).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: tc("labels.type") })).toHaveTextContent("Initiative");
    expect(screen.queryByText(t("webPortals.relatedItems"))).toBeNull();

    await selectOption(user, t("webPortals.ppm.defaultGroupBy"), "Business Capability");
    await selectOption(user, t("webPortals.ppm.defaultSubtype"), "Project");
    await user.click(screen.getByRole("checkbox", { name: new RegExp(t("webPortals.ppm.showPeople")) }));
    await user.click(screen.getByRole("button", { name: /^create$/i }));

    await waitFor(() => expect(mockApi.callsOf("post", "/web-portals")).toHaveLength(1));
    expect(lastBody("post")).toMatchObject({
      card_type: "Initiative",
      view: "ppm_portfolio",
      filters: null,
      card_config: {
        ppm: {
          show_costs: false,
          show_people: true,
          show_report_narrative: true,
          default_group_by: "BusinessCapability",
          default_subtype: "project",
        },
        show_logo: true,
      },
    });
    expect(lastBody("post").card_config).not.toHaveProperty("toggles");
  });

  it("publishes budgets only once the switch is turned on, for each new portal", async () => {
    const { user } = await openNewPortalForm();
    const costs = () => screen.getByRole("checkbox", { name: new RegExp(t("webPortals.ppm.showCosts")) });
    const pickPpm = async (name: string) => {
      await user.type(screen.getByRole("textbox", { name: /^portal name/i }), name);
      await selectOption(user, /portal type/i, t("webPortals.portalTypePpm"));
    };
    await pickPpm("Finance");
    expect(costs()).not.toBeChecked();
    await user.click(costs());
    await user.click(screen.getByRole("button", { name: /^create$/i }));
    await waitFor(() => expect(mockApi.callsOf("post", "/web-portals")).toHaveLength(1));
    expect(lastBody("post")).toMatchObject({ card_config: { ppm: { show_costs: true } } });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

    // The next form does not inherit the choice.
    await user.click((await screen.findAllByRole("button", { name: /create portal/i }))[0]);
    await pickPpm("Everyone");
    expect(costs()).not.toBeChecked();
  });

  it.each([
    ["no stored choice", {}, false],
    ["a stored value that is not true", { show_costs: "true" }, false],
    ["costs switched on", { show_costs: true }, true],
  ])("opens a portal with %s as the public board reads it", async (_label, ppm, on) => {
    const { user } = await renderList([{ ...PPM_PORTAL, card_config: { ppm } }]);
    await user.click(screen.getByRole("button", { name: t("webPortals.editPortal") }));
    const box = await screen.findByRole("checkbox", { name: new RegExp(t("webPortals.ppm.showCosts")) });
    expect((box as HTMLInputElement).checked).toBe(on);
  });

  it("offers the Initiative subtypes as a second section and saves a subtype grouping", async () => {
    const { user } = await openNewPortalForm();
    await user.type(screen.getByRole("textbox", { name: /^portal name/i }), "Programs");
    await selectOption(user, /portal type/i, t("webPortals.portalTypePpm"));

    await user.click(screen.getByRole("combobox", { name: t("webPortals.ppm.defaultGroupBy") }));
    const list = await screen.findByRole("listbox");
    const kind = (li: Element) =>
      li.classList.contains("MuiListSubheader-root") ? "section" : "item";
    expect(Array.from(list.children).map((li) => [kind(li), li.textContent])).toEqual([
      ["section", i18n.t("ppm:groupByRelatedTypes")],
      ["item", "Organization"],
      ["item", "Business Capability"],
      ["section", i18n.t("ppm:groupBySubtypes")],
      ["item", "Project"],
      ["item", "Program"],
    ]);
    await user.click(screen.getByRole("option", { name: "Program" }));
    await user.click(screen.getByRole("button", { name: /^create$/i }));

    await waitFor(() => expect(mockApi.callsOf("post", "/web-portals")).toHaveLength(1));
    expect(lastBody("post")).toMatchObject({
      card_config: { ppm: { default_group_by: "subtype:program" } },
    });
  });

  it("does not offer a subtype grouping the portal's own subtype filter leaves out", async () => {
    const { user } = await openNewPortalForm();
    await selectOption(user, /portal type/i, t("webPortals.portalTypePpm"));
    await selectOption(user, t("webPortals.filterSubtypes"), "Project");
    await user.keyboard("{Escape}");

    await user.click(screen.getByRole("combobox", { name: t("webPortals.ppm.defaultGroupBy") }));
    const program = await screen.findByRole("option", { name: "Program" });
    expect(program).toHaveAttribute("aria-disabled", "true");
    await user.hover(within(program).getByText("Program"));
    expect(await screen.findByRole("tooltip")).toHaveTextContent(t("webPortals.ppm.subtypeNotPublished"));
    const project = screen.getByRole("option", { name: "Project" });
    expect(project).not.toHaveAttribute("aria-disabled");

    // A click on the disabled label picks nothing, and leaves the menu open.
    await user.click(within(program).getByText("Program"));
    expect(screen.getByRole("listbox")).toBeInTheDocument();
    await user.keyboard("{Escape}");
    expect(screen.getByRole("combobox", { name: t("webPortals.ppm.defaultGroupBy") })).toHaveTextContent(
      "Organization",
    );
  });
});


describe("WebPortalsAdmin — stakeholder filters (#1481)", () => {
  /** What filter-options adds for an admin with stakeholders.view. */
  const WITH_STAKEHOLDERS = {
    ...FILTER_OPTIONS,
    stakeholder_roles: [
      { key: "responsible", label: "Responsible" },
      { key: "observer", label: "Observer" },
    ],
    stakeholder_people: [
      { id: "u-anna", display_name: "Anna" },
      { id: "u-ben", display_name: "Ben" },
    ],
    stakeholder_holders: { responsible: ["u-ben"], observer: ["u-anna"] },
  };
  const portalWith = (stakeholderFilters: Record<string, string[]>): WebPortal => ({
    ...CARDS_PORTAL,
    access_mode: "public",
    allowed_email_domains: null,
    filters: { card_filters: cardFilters({ stakeholderFilters }) },
  });
  /** The list with `portal`, filter-options answering `options`, its edit dialog open. */
  async function editWith(portal: WebPortal, options: unknown) {
    scriptLoad([portal]);
    mockApi.on("get", /^\/web-portals\/filter-options/, options);
    const result = renderWithProviders(<WebPortalsAdmin />);
    await result.user.click(await screen.findByRole("button", { name: t("webPortals.editPortal") }));
    return result;
  }

  it("offers one row per role with the people who hold it, and saves the picks", async () => {
    const { user } = await editWith(portalWith({ responsible: ["u-ben"] }), WITH_STAKEHOLDERS);
    const d = dialog();
    expect(await d.findByText(tr("portfolio.stakeholders"))).toBeInTheDocument();
    expect(d.getByRole("combobox", { name: "Responsible" })).toBeInTheDocument();
    expect(d.getByRole("combobox", { name: "Observer" })).toBeInTheDocument();
    expect(d.getByText("Ben")).toBeInTheDocument();
    // No Observer pick: no caution.
    expect(d.queryByText(t("webPortals.observerPresetHint"))).toBeNull();

    await user.click(d.getByRole("combobox", { name: "Observer" }));
    await user.click(await screen.findByRole("option", { name: "Anna" }));
    await user.keyboard("{Escape}");
    expect(await d.findByText(t("webPortals.observerPresetHint"))).toBeInTheDocument();

    await user.click(d.getByRole("button", { name: t("webPortals.saveChanges") }));
    await waitFor(() => expect(mockApi.callsOf("patch", "/web-portals/p1")).toHaveLength(1));
    expect((lastBody("patch").filters as { card_filters: unknown }).card_filters).toEqual(
      cardFilters({ stakeholderFilters: { responsible: ["u-ben"], observer: ["u-anna"] } }),
    );
  });

  it("shows the Observer caution for a stored Observer pick", async () => {
    await editWith(portalWith({ observer: ["__empty__"] }), WITH_STAKEHOLDERS);
    expect(await dialog().findByText(t("webPortals.observerPresetHint"))).toBeInTheDocument();
  });

  /** The card filters' count chip, as its accessible name reads. */
  const countChip = (count: number) =>
    dialog().getByLabelText(i18n.t("reports:common.filtersActive", { count }) as string);

  /**
   * A portal as the server returns it to an admin who may not see who is
   * assigned to its type: the preset left out of `card_filters`, its roles
   * counted.
   */
  const hiddenPreset = (roles: number, cardFiltersPicks: Record<string, unknown> = {}): WebPortal => ({
    ...CARDS_PORTAL,
    access_mode: "public",
    allowed_email_domains: null,
    filters: { card_filters: Object.fromEntries(
      Object.entries(cardFilters(cardFiltersPicks)).filter(([k]) => k !== "stakeholderFilters"),
    ) },
    stakeholder_preset_roles: roles,
  });

  it("tells an admin without the permission that a preset they cannot see applies, and keeps it", async () => {
    // FILTER_OPTIONS has no stakeholder keys: an admin without stakeholders.view.
    const { user } = await editWith(hiddenPreset(2, { subtypeFilters: ["microservice"] }), FILTER_OPTIONS);
    const d = dialog();
    // The notice reads the count of roles from the portal.
    expect(
      await d.findByText(t("webPortals.unshownStakeholdersNoPermission", { count: 2 })),
    ).toBeInTheDocument();
    expect(d.queryByText(tr("portfolio.stakeholders"))).toBeNull();
    // Nothing to remove here: the server would refuse it.
    expect(d.queryByRole("button", { name: t("webPortals.unshownStakeholdersRemove") })).toBeNull();
    // The count does not read zero while the page is narrowed: one subtype,
    // two roles.
    expect(countChip(3)).toBeInTheDocument();
    // Clear all clears the subtype; the preset still counts.
    const clearAll = d.getByText(tr("portfolio.clearAll")).closest(".MuiChip-root") as HTMLElement;
    await user.click(within(clearAll).getByTestId("CancelIcon"));
    expect(await d.findByLabelText(i18n.t("reports:common.filtersActive", { count: 2 }) as string)).toBeInTheDocument();
    await user.click(d.getByRole("button", { name: t("webPortals.saveChanges") }));
    await waitFor(() => expect(mockApi.callsOf("patch", "/web-portals/p1")).toHaveLength(1));
    // No stakeholder preset is sent: the server keeps the stored one.
    expect(lastBody("patch").filters).toBeNull();
  });

  it("sends the other card filters without a stakeholder preset for such an admin", async () => {
    const { user } = await editWith(hiddenPreset(1, { subtypeFilters: ["microservice"] }), FILTER_OPTIONS);
    const d = dialog();
    expect(await d.findByText(t("webPortals.unshownStakeholdersNoPermission", { count: 1 }))).toBeInTheDocument();
    await user.click(d.getByRole("button", { name: t("webPortals.saveChanges") }));
    await waitFor(() => expect(mockApi.callsOf("patch", "/web-portals/p1")).toHaveLength(1));
    const sent = (lastBody("patch").filters as { card_filters: Record<string, unknown> }).card_filters;
    expect(sent).toEqual(
      Object.fromEntries(
        Object.entries(cardFilters({ subtypeFilters: ["microservice"] })).filter(
          ([k]) => k !== "stakeholderFilters",
        ),
      ),
    );
  });

  it("locks the view and card type of a portal whose stakeholder filter the admin may not change", async () => {
    await editWith(hiddenPreset(1), FILTER_OPTIONS);
    const d = dialog();
    const helpers = await d.findAllByText(t("webPortals.stakeholderPresetLocksScope"));
    expect(helpers).toHaveLength(2);
    expect(d.getByRole("combobox", { name: /portal type/i })).toHaveAttribute("aria-disabled", "true");
    expect(d.getByRole("combobox", { name: tc("labels.type") })).toHaveAttribute("aria-disabled", "true");
  });

  it("leaves the view and card type open without a hidden preset", async () => {
    await editWith(hiddenPreset(0), FILTER_OPTIONS);
    const d = dialog();
    expect(await d.findByText(tr("portfolio.fields"))).toBeInTheDocument();
    expect(d.queryByText(t("webPortals.stakeholderPresetLocksScope"))).toBeNull();
    // The portal type says what a card-list portal is, not what a board is.
    expect(d.getByText(t("webPortals.portalTypeCardsHelper"))).toBeInTheDocument();
    expect(d.queryByText(t("webPortals.portalTypePpmHelper"))).toBeNull();
    expect(d.getByRole("combobox", { name: /portal type/i })).not.toHaveAttribute("aria-disabled");
    expect(d.getByRole("combobox", { name: tc("labels.type") })).not.toHaveAttribute("aria-disabled");
  });

  it("shows the notices only once the options have loaded", async () => {
    let answer: (value: unknown) => void = () => {};
    scriptLoad([hiddenPreset(1)]);
    mockApi.on("get", /^\/web-portals\/filter-options/, () => new Promise((r) => (answer = r)));
    const { user } = renderWithProviders(<WebPortalsAdmin />);
    await user.click(await screen.findByRole("button", { name: t("webPortals.editPortal") }));
    const d = dialog();
    expect(await d.findByText(t("webPortals.cardFiltersLoading"))).toBeInTheDocument();
    expect(d.queryByText(t("webPortals.unshownStakeholdersNoPermission", { count: 1 }))).toBeNull();
    answer(FILTER_OPTIONS);
    expect(await d.findByText(t("webPortals.unshownStakeholdersNoPermission", { count: 1 }))).toBeInTheDocument();
  });

  it("says nothing about picks it cannot place while the options load or after they failed", async () => {
    // Before the options arrive no role has a row, so every pick reads as
    // unplaced: no notice may claim a missing permission or an inactive role.
    let answer: (value: unknown) => void = () => {};
    scriptLoad([portalWith({ responsible: ["u-ben"] })]);
    mockApi.on("get", /^\/web-portals\/filter-options/, () => new Promise((r) => (answer = r)));
    const { user } = renderWithProviders(<WebPortalsAdmin />);
    await user.click(await screen.findByRole("button", { name: t("webPortals.editPortal") }));
    const d = dialog();
    expect(await d.findByText(t("webPortals.cardFiltersLoading"))).toBeInTheDocument();
    expect(d.queryByRole("alert")).toBeNull();
    answer(WITH_STAKEHOLDERS);
    expect(await d.findByRole("combobox", { name: "Responsible" })).toBeInTheDocument();
    expect(d.queryByRole("alert")).toBeNull();
  });

  it("says nothing about picks it cannot place when the options failed", async () => {
    scriptLoad([portalWith({ responsible: ["u-ben"] })]);
    mockApi.fail("get", /^\/web-portals\/filter-options/);
    const { user } = renderWithProviders(<WebPortalsAdmin />);
    await user.click(await screen.findByRole("button", { name: t("webPortals.editPortal") }));
    const d = dialog();
    // The failed state has rendered: the visitor stakeholder box says the
    // options could not be loaded.
    await user.hover(stakeholderFilterBox().parentElement!.parentElement!);
    expect(await screen.findByRole("tooltip")).toHaveTextContent(
      t("webPortals.visitorStakeholderFilterUnavailable"),
    );
    expect(d.queryByRole("alert")).toBeNull();
  });

  it("removes only the picks of an inactive role, whatever the roles are called", async () => {
    // A role keyed `constructor` is a shown role here: Remove keeps it.
    const options = {
      ...WITH_STAKEHOLDERS,
      stakeholder_roles: [{ key: "constructor", label: "Builder" }],
      stakeholder_holders: { constructor: ["u-ben"] },
    };
    const { user } = await editWith(portalWith({ constructor: ["u-ben"], retired: ["u-anna"] }), options);
    const d = dialog();
    expect(await d.findByText(t("webPortals.unshownStakeholdersInactive", { count: 1 }))).toBeInTheDocument();
    await user.click(d.getByRole("button", { name: t("webPortals.unshownStakeholdersRemove") }));
    await user.click(d.getByRole("button", { name: t("webPortals.saveChanges") }));
    await waitFor(() => expect(mockApi.callsOf("patch", "/web-portals/p1")).toHaveLength(1));
    expect((lastBody("patch").filters as { card_filters: unknown }).card_filters).toEqual(
      cardFilters({ stakeholderFilters: { constructor: ["u-ben"] } }),
    );
  });

  it("offers to remove the picks of a role that is no longer active", async () => {
    const { user } = await editWith(
      portalWith({ responsible: ["u-ben"], retired: ["u-anna"], gone: ["__empty__"] }),
      WITH_STAKEHOLDERS,
    );
    const d = dialog();
    expect(
      await d.findByText(t("webPortals.unshownStakeholdersInactive", { count: 2 })),
    ).toBeInTheDocument();
    expect(countChip(3)).toBeInTheDocument();
    await user.click(d.getByRole("button", { name: t("webPortals.unshownStakeholdersRemove") }));
    await waitFor(() =>
      expect(d.queryByText(t("webPortals.unshownStakeholdersInactive", { count: 2 }))).toBeNull(),
    );
    expect(countChip(1)).toBeInTheDocument();
    await user.click(d.getByRole("button", { name: t("webPortals.saveChanges") }));
    await waitFor(() => expect(mockApi.callsOf("patch", "/web-portals/p1")).toHaveLength(1));
    expect((lastBody("patch").filters as { card_filters: unknown }).card_filters).toEqual(
      cardFilters({ stakeholderFilters: { responsible: ["u-ben"] } }),
    );
  });

  it("keeps the picks it cannot show on Clear all", async () => {
    const { user } = await editWith(
      portalWith({ responsible: ["u-ben"], retired: ["u-anna"] }),
      WITH_STAKEHOLDERS,
    );
    const d = dialog();
    expect(
      await d.findByText(t("webPortals.unshownStakeholdersInactive", { count: 1 })),
    ).toBeInTheDocument();
    // Clear all is the chip's delete icon.
    const clearAll = d.getByText(tr("portfolio.clearAll")).closest(".MuiChip-root") as HTMLElement;
    await user.click(within(clearAll).getByTestId("CancelIcon"));
    expect(
      await d.findByLabelText(i18n.t("reports:common.filtersActive", { count: 1 }) as string),
    ).toBeInTheDocument();
    expect(d.getByText(t("webPortals.unshownStakeholdersInactive", { count: 1 }))).toBeInTheDocument();
    await user.click(d.getByRole("button", { name: t("webPortals.saveChanges") }));
    await waitFor(() => expect(mockApi.callsOf("patch", "/web-portals/p1")).toHaveLength(1));
    expect((lastBody("patch").filters as { card_filters: unknown }).card_filters).toEqual(
      cardFilters({ stakeholderFilters: { retired: ["u-anna"] } }),
    );
  });

  it("tells an admin without the permission that stored picks they cannot see still apply", async () => {
    // The options carry no stakeholder keys: no role has a row for this admin,
    // so every stored pick is one the dialog cannot show.
    await editWith(portalWith({ responsible: ["u-ben"], observer: ["u-anna"] }), FILTER_OPTIONS);
    const d = dialog();
    expect(
      await d.findByText(t("webPortals.unshownStakeholdersNoPermission", { count: 2 })),
    ).toBeInTheDocument();
    expect(d.queryByText(t("webPortals.unshownStakeholdersInactive", { count: 2 }))).toBeNull();
    // Nothing to remove: the server would refuse it.
    expect(d.queryByRole("button", { name: t("webPortals.unshownStakeholdersRemove") })).toBeNull();
  });

  it("shows no notice when every picked role has a row", async () => {
    await editWith(portalWith({ responsible: ["u-ben"] }), WITH_STAKEHOLDERS);
    const d = dialog();
    expect(await d.findByRole("combobox", { name: "Responsible" })).toBeInTheDocument();
    expect(d.queryByText(t("webPortals.unshownStakeholdersInactive", { count: 1 }))).toBeNull();
    expect(countChip(1)).toBeInTheDocument();
  });

  /** The Stakeholders row's visitor-filter checkbox. */
  const stakeholderFilterBox = () =>
    dialog().getByRole("checkbox", {
      name: t("webPortals.visitorFilterFor", { item: t("webPortals.builtInProps.subscribers") }),
    });

  it("locks the visitor stakeholder filter for an admin without the permission", async () => {
    const { user } = await openNewPortalForm();
    await user.type(screen.getByRole("textbox", { name: /^portal name/i }), "Apps");
    await selectOption(user, tc("labels.type"), "Application");
    // The options (no stakeholder keys) have loaded: the Fields row is there.
    expect(await dialog().findByText(tr("portfolio.fields"))).toBeInTheDocument();
    const box = stakeholderFilterBox();
    expect(box).toBeDisabled();
    expect(box).not.toBeChecked();
    await user.hover(box.parentElement!.parentElement!);
    expect(await screen.findByRole("tooltip")).toHaveTextContent(
      t("webPortals.visitorStakeholderFilterNeedsPermission"),
    );
    // The group's box does not tick it either.
    await user.click(
      dialog().getByRole("checkbox", { name: t("webPortals.groupAsFilter", { section: t("webPortals.generalProperties") }) }),
    );
    expect(stakeholderFilterBox()).not.toBeChecked();
  });

  it("lets an admin without the permission untick a stored visitor stakeholder filter", async () => {
    const stored: WebPortal = {
      ...portalWith({}),
      filters: null,
      card_config: { visitor_filters: ["subtype", "subscribers"] },
    };
    const { user } = await editWith(stored, FILTER_OPTIONS);
    expect(await dialog().findByText(tr("portfolio.fields"))).toBeInTheDocument();
    const box = stakeholderFilterBox();
    expect(box).toBeEnabled();
    expect(box).toBeChecked();
    await user.click(box);
    expect(box).not.toBeChecked();
    await user.click(dialog().getByRole("button", { name: t("webPortals.saveChanges") }));
    await waitFor(() => expect(mockApi.callsOf("patch", "/web-portals/p1")).toHaveLength(1));
    expect((lastBody("patch").card_config as { visitor_filters: string[] }).visitor_filters).toEqual([
      "subtype",
    ]);
  });

  it("lets such an admin tick a stored visitor stakeholder filter again after unticking it", async () => {
    const stored: WebPortal = {
      ...portalWith({}),
      filters: null,
      card_config: { visitor_filters: ["subtype", "subscribers"] },
    };
    const { user } = await editWith(stored, FILTER_OPTIONS);
    expect(await dialog().findByText(tr("portfolio.fields"))).toBeInTheDocument();
    await user.click(stakeholderFilterBox());
    expect(stakeholderFilterBox()).not.toBeChecked();
    expect(stakeholderFilterBox()).toBeEnabled();
    await user.click(stakeholderFilterBox());
    expect(stakeholderFilterBox()).toBeChecked();
  });

  it("treats a stored visitor stakeholder filter as new once the card type changes", async () => {
    const stored: WebPortal = {
      ...portalWith({}),
      filters: null,
      card_config: { visitor_filters: ["subtype", "subscribers"] },
    };
    const { user } = await editWith(stored, FILTER_OPTIONS);
    expect(await dialog().findByText(tr("portfolio.fields"))).toBeInTheDocument();
    await selectOption(user, tc("labels.type"), "IT Component");
    expect(await dialog().findByText(tr("portfolio.fields"))).toBeInTheDocument();
    // The IT Component portal would publish that type's people: locked.
    await waitFor(() => expect(stakeholderFilterBox()).toBeDisabled());
    expect(stakeholderFilterBox()).not.toBeChecked();
    await user.hover(stakeholderFilterBox().parentElement!.parentElement!);
    expect(await screen.findByRole("tooltip")).toHaveTextContent(
      t("webPortals.visitorStakeholderFilterNeedsPermission"),
    );
    // Back on the stored type it is the stored filter again: it may be ticked.
    await selectOption(user, tc("labels.type"), "Application");
    expect(await dialog().findByText(tr("portfolio.fields"))).toBeInTheDocument();
    await waitFor(() => expect(stakeholderFilterBox()).toBeEnabled());
  });

  it("does not claim a missing permission while the options load", async () => {
    let answer: (value: unknown) => void = () => {};
    const { user } = await openNewPortalForm();
    mockApi.on("get", /^\/web-portals\/filter-options/, () => new Promise((r) => (answer = r)));
    await user.type(screen.getByRole("textbox", { name: /^portal name/i }), "Apps");
    await selectOption(user, tc("labels.type"), "Application");
    expect(await dialog().findByText(t("webPortals.cardFiltersLoading"))).toBeInTheDocument();
    expect(stakeholderFilterBox()).toBeDisabled();
    await user.hover(stakeholderFilterBox().parentElement!.parentElement!);
    const tip = await screen.findByRole("tooltip");
    expect(tip).toHaveTextContent(t("webPortals.cardFiltersLoading"));
    expect(tip).not.toHaveTextContent(t("webPortals.visitorStakeholderFilterNeedsPermission"));
    await user.unhover(stakeholderFilterBox().parentElement!.parentElement!);
    // A privileged admin's options arrive: the box opens.
    answer(WITH_STAKEHOLDERS);
    expect(await dialog().findByText(tr("portfolio.stakeholders"))).toBeInTheDocument();
    expect(stakeholderFilterBox()).toBeEnabled();
  });

  it("says the options could not be loaded, not that the permission is missing", async () => {
    const { user } = await openNewPortalForm();
    mockApi.fail("get", /^\/web-portals\/filter-options/);
    await user.type(screen.getByRole("textbox", { name: /^portal name/i }), "Apps");
    await selectOption(user, tc("labels.type"), "Application");
    await waitFor(() => expect(dialog().queryByText(t("webPortals.cardFiltersLoading"))).toBeNull());
    expect(stakeholderFilterBox()).toBeDisabled();
    await user.hover(stakeholderFilterBox().parentElement!.parentElement!);
    expect(await screen.findByRole("tooltip")).toHaveTextContent(
      t("webPortals.visitorStakeholderFilterUnavailable"),
    );
  });

  it("gives the Stakeholders row a visitor-filter box, off by default, that saves the list", async () => {
    const { user } = await openNewPortalForm();
    mockApi.on("get", /^\/web-portals\/filter-options/, WITH_STAKEHOLDERS);
    await user.type(screen.getByRole("textbox", { name: /^portal name/i }), "Apps");
    await selectOption(user, tc("labels.type"), "Application");
    // The options have loaded: the Stakeholders row is there.
    expect(await dialog().findByText(tr("portfolio.stakeholders"))).toBeInTheDocument();
    const box = stakeholderFilterBox();
    expect(box).toBeEnabled();
    expect(box).not.toBeChecked();
    await user.click(box);
    expect(box).toBeChecked();
    await user.click(dialog().getByRole("button", { name: /^create$/i }));
    await waitFor(() => expect(mockApi.callsOf("post", "/web-portals")).toHaveLength(1));
    expect((lastBody("post").card_config as { visitor_filters: string[] }).visitor_filters).toEqual([
      "subtype",
      "tags",
      "field:businessCriticality",
      "field:regions",
      "subscribers",
    ]);
  });
});
