import { beforeEach, describe, expect, it, vi } from "vitest";
import { useState } from "react";
import { act, screen, waitFor, within } from "@testing-library/react";
import i18n from "@/i18n";
import type { CardType, DashboardQuery } from "@/types";
import { measureGroup, type ConfigDraft } from "../widgetConfigModel";

vi.mock("@/api/client", () => import("@/test/apiMock").then((m) => m.apiClientModule()));
vi.mock("@/hooks/useMetamodel", () => import("@/test/hooks").then((m) => m.useMetamodelModule()));
// A CardPicker stand-in: two buttons that each pick a fixed card, so the test
// drives a pick without the search autocomplete. It echoes the type it was
// narrowed to and whether it is switched off.
vi.mock("@/components/CardPicker", () => ({
  default: ({
    onChange,
    types,
    disabled,
    label,
    placeholder,
    hierarchy,
  }: {
    onChange: (v: { id: string; name: string; type: string } | null) => void;
    types?: string;
    disabled?: boolean;
    label?: string;
    placeholder?: string;
    hierarchy?: boolean;
  }) => (
    <div
      data-testid="card-picker"
      data-types={types ?? ""}
      data-disabled={String(Boolean(disabled))}
      data-label={label ?? ""}
      data-placeholder={placeholder ?? ""}
      data-hierarchy={String(Boolean(hierarchy))}
    >
      <button onClick={() => onChange({ id: "c-sales", name: "Sales", type: "Organization" })}>pick-sales</button>
      <button onClick={() => onChange({ id: "c-slash", name: "R/D", type: "Organization" })}>pick-slash</button>
      <button onClick={() => onChange(null)}>pick-none</button>
    </div>
  ),
}));

import { makeCardType, makeField, makeSection } from "@/test/fixtures/metamodel";
import { APPLICATION_TYPE, CARD_TYPES, IT_COMPONENT_TYPE, RELATION_TYPES } from "@/test/fixtures/metamodel";
import { mockApi } from "@/test/apiMock";
import { hookState, withMetamodel } from "@/test/hooks";
import { renderWithProviders } from "@/test/render";
import MapSection, { defaultLocationField, namePathOf } from "./MapSection";

const ORGANIZATION: CardType = makeCardType({
  key: "Organization",
  label: "Organization",
  fields_schema: [
    makeSection({
      fields: [
        makeField({ key: "location", label: "Location", type: "text" }),
        makeField({ key: "headCount", label: "Head Count", type: "number" }),
      ],
    }),
  ],
});
// Two text fields, neither keyed `location`: nothing to prefer.
const SITE: CardType = makeCardType({
  key: "Site",
  label: "Site",
  fields_schema: [
    makeSection({
      fields: [
        makeField({ key: "address", label: "Address", type: "text" }),
        makeField({ key: "city", label: "City", type: "text" }),
      ],
    }),
  ],
});
// A type with no text field at all cannot be mapped.
const NO_TEXT: CardType = makeCardType({
  key: "Metric",
  label: "Metric",
  fields_schema: [makeSection({ fields: [makeField({ key: "weight", label: "Weight", type: "number" })] })],
});

const QUERY: DashboardQuery = { card_type: "Organization", group_by: "card" };

const tc = (k: string, o?: Record<string, unknown>) => i18n.t(`common:${k}`, o) as string;

const base = {
  title: "",
  query: QUERY,
  chart: "map",
  drill: true,
  showValues: false,
  max: "",
  goodDirection: "up",
  thresholdWarn: "",
  thresholdGood: "",
  format: "number",
  maxRows: "12",
  activityFilter: "all",
  viewsFilter: "all",
  viewsQueryOnly: false,
  rankBy: "average_quality",
  minCards: "3",
  leaderboardTypes: [],
  leaderboardRoles: [],
  countingRolesOnly: true,
  flags: [],
  relationPresence: { rt: null, has: true },
  sparkline: false,
  secondary: "",
  yField: "",
  sizeField: "",
  locationField: "location",
  beneath: "",
} as ConfigDraft;

const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const combo = (label: string) => screen.getByRole("combobox", { name: new RegExp(`^${escapeRegExp(label)}`) });

async function options(user: ReturnType<typeof renderWithProviders>["user"], label: string): Promise<string[]> {
  await user.click(combo(label));
  const listbox = await screen.findByRole("listbox");
  const out = within(listbox).getAllByRole("option").map((o) => o.textContent ?? "");
  await user.keyboard("{Escape}");
  await waitFor(() => expect(screen.queryByRole("listbox")).not.toBeInTheDocument());
  return out;
}

async function choose(user: ReturnType<typeof renderWithProviders>["user"], label: string, option: string) {
  await user.click(combo(label));
  const listbox = await screen.findByRole("listbox");
  await user.click(within(listbox).getByRole("option", { name: option }));
  await waitFor(() => expect(screen.queryByRole("listbox")).not.toBeInTheDocument());
}

beforeEach(() => {
  hookState.reset();
  mockApi.reset();
  withMetamodel([...CARD_TYPES, ORGANIZATION, NO_TEXT], RELATION_TYPES);
});

function renderSection(initial: ConfigDraft = base, extraTypes: CardType[] = []) {
  const set = vi.fn();
  const setQuery = vi.fn();
  function Harness() {
    const [draft, setDraft] = useState(initial);
    return (
      <MapSection
        draft={draft}
        set={(key, value) => {
          set(key, value);
          setDraft((d) => ({ ...d, [key]: value }));
        }}
        setQuery={(patch) => {
          setQuery(patch);
          setDraft((d) => ({ ...d, query: { ...d.query, ...patch } }));
        }}
        cardTypes={[APPLICATION_TYPE, IT_COMPONENT_TYPE, ORGANIZATION, NO_TEXT, ...extraTypes]}
        measures={["headCount"]}
      />
    );
  }
  return { ...renderWithProviders(<Harness />), set, setQuery };
}

describe("defaultLocationField", () => {
  it("prefers a field keyed location, then a type's only text field, else none", () => {
    expect(defaultLocationField(ORGANIZATION)).toBe("location");
    // IT Component has one text field, `version`.
    expect(defaultLocationField(IT_COMPONENT_TYPE)).toBe("version");
    const two = makeCardType({
      key: "Two",
      fields_schema: [makeSection({ fields: [makeField({ key: "a" }), makeField({ key: "b" })] })],
    });
    expect(defaultLocationField(two)).toBe("");
    expect(defaultLocationField(SITE)).toBe("");
    // Among several text fields, the one keyed `location` — wherever it sits.
    const hq = makeCardType({
      key: "Hq",
      fields_schema: [
        makeSection({
          fields: [makeField({ key: "address", type: "text" }), makeField({ key: "location", type: "text" })],
        }),
      ],
    });
    expect(defaultLocationField(hq)).toBe("location");
    expect(defaultLocationField(NO_TEXT)).toBe("");
    expect(defaultLocationField(undefined)).toBe("");
  });
});

describe("namePathOf", () => {
  it("builds the path from the hierarchy's ancestors, root first, escaping slashes", async () => {
    mockApi.on("get", "/cards/c-slash/hierarchy", {
      ancestors: [{ name: "Group" }, { name: "" }, { name: "   " }, { name: 7 }, { name: "A/B" }],
    });
    expect(await namePathOf({ id: "c-slash", name: "R/D", type: "Organization" })).toBe("Group / A\\/B / R\\/D");
  });

  it("is the bare name for a root card", async () => {
    mockApi.on("get", "/cards/c-sales/hierarchy", {});
    expect(await namePathOf({ id: "c-sales", name: "Sales", type: "Organization" })).toBe("Sales");
    // An empty answer is a root too.
    mockApi.on("get", "/cards/c-slash/hierarchy", null);
    expect(await namePathOf({ id: "c-slash", name: "R/D", type: "Organization" })).toBe("R\\/D");
  });
});

describe("MapSection", () => {
  it("offers only types with a text field, their text fields and the numeric measures", async () => {
    const { user } = renderSection();
    expect(screen.getByTestId("config-map")).toBeInTheDocument();
    expect(screen.getByText(tc("dashboard.config.mapCardTypeHelp"))).toBeInTheDocument();
    expect(screen.getByText(tc("dashboard.config.dotSizeHelp"))).toBeInTheDocument();
    expect(screen.getByText(tc("dashboard.config.beneathHelp"))).toBeInTheDocument();
    expect(screen.getByText(tc("dashboard.config.locationFieldHelp"))).toBeInTheDocument();
    expect(screen.queryByText(tc("errors.generic"))).not.toBeInTheDocument();
    expect(combo(tc("dashboard.config.cardType"))).toHaveTextContent("Organization");
    expect(await options(user, tc("dashboard.config.cardType"))).toEqual(["Application", "IT Component", "Organization"]);
    expect(await options(user, tc("dashboard.config.locationField"))).toEqual(["Location"]);
    expect(screen.getByTestId("config-card-type")).toBeRequired();
    expect(screen.getByTestId("config-location-field")).toBeRequired();
    expect(screen.getByTestId("config-dot-size")).not.toBeRequired();
    const sizes = await options(user, tc("dashboard.config.dotSize"));
    expect(sizes[0]).toBe(tc("dashboard.config.dotSizeCount"));
    expect(sizes).toContain("Head Count");
    // The subtree picker searches the chosen type.
    expect(screen.getByTestId("card-picker")).toHaveAttribute("data-types", "Organization");
    expect(screen.getByTestId("card-picker")).toHaveAttribute("data-disabled", "false");
    expect(screen.getByTestId("card-picker")).toHaveAttribute("data-label", tc("dashboard.config.beneath"));
    // The parent is offered as an indented tree, not a flat list of names.
    expect(screen.getByTestId("card-picker")).toHaveAttribute("data-hierarchy", "true");
    expect(screen.getByTestId("card-picker")).toHaveAttribute(
      "data-placeholder",
      tc("dashboard.config.beneathPlaceholder"),
    );
    // The measures are grouped under their kind.
    await user.click(combo(tc("dashboard.config.dotSize")));
    const listbox = await screen.findByRole("listbox");
    expect(within(listbox).getByText(tc(`dashboard.config.group.${measureGroup("headCount")}`))).toBeInTheDocument();
  });

  it("stores another of the type's text fields as the location", async () => {
    const { user, set } = renderSection(
      { ...base, query: { card_type: "Site", group_by: "card" }, locationField: "address" },
      [SITE],
    );
    expect(await options(user, tc("dashboard.config.locationField"))).toEqual(["Address", "City"]);
    await choose(user, tc("dashboard.config.locationField"), "City");
    expect(set).toHaveBeenLastCalledWith("locationField", "city");
  });

  it("says a picked parent's name is readable by everyone who can open the dashboard", () => {
    const { unmount } = renderSection(base);
    expect(screen.queryByTestId("config-beneath-visible")).not.toBeInTheDocument();
    unmount();
    renderSection({ ...base, beneath: "Group" });
    expect(screen.getByTestId("config-beneath-visible")).toHaveTextContent(tc("dashboard.config.beneathVisible"));
  });

  it("picking another type takes its default location field and drops the subtree", async () => {
    const { user, set, setQuery } = renderSection({ ...base, beneath: "Group" });
    await choose(user, tc("dashboard.config.cardType"), "IT Component");
    expect(setQuery).toHaveBeenLastCalledWith({ card_type: "ITComponent" });
    expect(set).toHaveBeenCalledWith("locationField", "version");
    expect(set).toHaveBeenLastCalledWith("beneath", "");
  });

  it("stores the size measure, and back to card count", async () => {
    const { user, set } = renderSection();
    await choose(user, tc("dashboard.config.dotSize"), "Head Count");
    expect(set).toHaveBeenLastCalledWith("sizeField", "headCount");
    await choose(user, tc("dashboard.config.dotSize"), tc("dashboard.config.dotSizeCount"));
    expect(set).toHaveBeenLastCalledWith("sizeField", "");
  });

  it("stores a picked card as its name path, shows it as a chip and clears it", async () => {
    mockApi.on("get", "/cards/c-sales/hierarchy", { ancestors: [{ name: "Group" }] });
    const { user, set } = renderSection();
    await user.click(screen.getByText("pick-sales"));
    const chip = await screen.findByTestId("config-beneath-chip");
    expect(set).toHaveBeenLastCalledWith("beneath", "Group / Sales");
    expect(chip).toHaveTextContent("Group › Sales");
    expect(chip).toHaveAttribute("title", tc("dashboard.config.beneathClear"));
    expect(within(screen.getByTestId("config-beneath")).getByText(tc("dashboard.config.beneath"))).toBeInTheDocument();
    // A pick that worked leaves no error behind.
    expect(screen.queryByText(tc("errors.generic"))).not.toBeInTheDocument();
    expect(screen.queryByTestId("card-picker")).not.toBeInTheDocument();
    await user.click(within(chip).getByTestId("CancelIcon"));
    expect(set).toHaveBeenLastCalledWith("beneath", "");
    expect(await screen.findByTestId("card-picker")).toBeInTheDocument();
  });

  it("ignores a cleared pick and says so when the path cannot be read", async () => {
    mockApi.on("get", "/cards/c-sales/hierarchy", () => Promise.reject(new Error("boom")));
    const { user, set } = renderSection();
    await user.click(screen.getByText("pick-none"));
    await act(async () => {});
    expect(set).not.toHaveBeenCalled();
    expect(screen.queryByText(tc("errors.generic"))).not.toBeInTheDocument();
    await user.click(screen.getByText("pick-sales"));
    expect(await screen.findByText(tc("errors.generic"))).toBeInTheDocument();
    expect(set).not.toHaveBeenCalledWith("beneath", expect.anything());
  });

  it("keeps the later of two picks when the earlier answer lands last", async () => {
    let release: (v: unknown) => void = () => {};
    mockApi.on("get", "/cards/c-sales/hierarchy", () => new Promise((r) => (release = r)));
    mockApi.on("get", "/cards/c-slash/hierarchy", { ancestors: [] });
    const { user, set } = renderSection();
    await user.click(screen.getByText("pick-sales"));
    await user.click(screen.getByText("pick-slash"));
    await screen.findByTestId("config-beneath-chip");
    release({ ancestors: [{ name: "Group" }] });
    await waitFor(() => expect(set).toHaveBeenCalledWith("beneath", "R\\/D"));
    expect(set).not.toHaveBeenCalledWith("beneath", "Group / Sales");
    expect(screen.getByTestId("config-beneath-chip")).toHaveTextContent("R/D");
  });

  it("drops the failure of an earlier pick that lands after a later one worked", async () => {
    let fail: (reason: Error) => void = () => {};
    mockApi.on("get", "/cards/c-sales/hierarchy", () => new Promise((_resolve, reject) => (fail = reject)));
    mockApi.on("get", "/cards/c-slash/hierarchy", { ancestors: [] });
    const { user } = renderSection();
    await user.click(screen.getByText("pick-sales"));
    await user.click(screen.getByText("pick-slash"));
    await screen.findByTestId("config-beneath-chip");
    await act(async () => fail(new Error("late")));
    expect(screen.queryByText(tc("errors.generic"))).not.toBeInTheDocument();
    expect(screen.getByTestId("config-beneath-chip")).toHaveTextContent("R/D");
  });

  it("switches the picker off until a card type is chosen", () => {
    renderSection({ ...base, query: { group_by: "card" } });
    expect(screen.getByTestId("card-picker")).toHaveAttribute("data-disabled", "true");
    expect(screen.getByTestId("card-picker")).toHaveAttribute("data-types", "");
  });
});
