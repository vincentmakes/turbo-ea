import { beforeEach, describe, expect, it, vi } from "vitest";
import { useState } from "react";
import { screen, waitFor, within } from "@testing-library/react";
import i18n from "@/i18n";
import type { DashboardQuery } from "@/types";
import type { ConfigDraft } from "../widgetConfigModel";

vi.mock("@/hooks/useMetamodel", () => import("@/test/hooks").then((m) => m.useMetamodelModule()));

import { APPLICATION_TYPE, CARD_TYPES, IT_COMPONENT_TYPE, RELATION_TYPES } from "@/test/fixtures/metamodel";
import { hookState, withMetamodel } from "@/test/hooks";
import { renderWithProviders } from "@/test/render";
import BubbleSection from "./BubbleSection";

const QUERY: DashboardQuery = { card_type: "Application", group_by: "card", metric: "sum" };
const CHART = "bubble";

const tc = (k: string, o?: Record<string, unknown>) => i18n.t(`common:${k}`, o) as string;

const base: ConfigDraft = {
  title: "",
  query: QUERY,
  chart: CHART,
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
};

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
  withMetamodel(CARD_TYPES, RELATION_TYPES);
});

const MEASURES = ["costTotalAnnual", "@data_quality"];
const COLOURS = ["lifecycle_phase", "approval_status"];

function renderSection(initial: ConfigDraft = base) {
  const set = vi.fn();
  const setQuery = vi.fn();
  function Harness() {
    const [draft, setDraft] = useState(initial);
    return (
      <BubbleSection
        draft={draft}
        set={(key, value) => {
          set(key, value);
          setDraft((d) => ({ ...d, [key]: value }));
        }}
        setQuery={(patch) => {
          setQuery(patch);
          setDraft((d) => ({ ...d, query: { ...d.query, ...patch } }));
        }}
        cardTypes={[APPLICATION_TYPE, IT_COMPONENT_TYPE]}
        measures={MEASURES}
        colorDimensions={COLOURS}
      />
    );
  }
  return { ...renderWithProviders(<Harness />), set, setQuery };
}

describe("BubbleSection", () => {
  it("asks for a card type, the two measures, and an optional size and colour", async () => {
    const { user } = renderSection();
    expect(screen.getByTestId("config-bubble")).toBeInTheDocument();
    expect(screen.getByText(tc("dashboard.config.bubbleCardTypeHelp"))).toBeInTheDocument();
    expect(screen.getByText(tc("dashboard.config.sizeMeasureHelp"))).toBeInTheDocument();
    expect(screen.getByText(tc("dashboard.config.colorByHelp"))).toBeInTheDocument();
    // Every bubble is a card of one type: no "all card types".
    expect(await options(user, tc("dashboard.config.cardType"))).toEqual(["Application", "IT Component"]);
    // The axes are required; size and colour start at None.
    expect(screen.getByTestId("config-x-measure")).toBeRequired();
    expect(screen.getByTestId("config-y-measure")).toBeRequired();
    expect(screen.getByTestId("config-card-type")).toBeRequired();
    expect(screen.getByTestId("config-size-measure")).not.toBeRequired();
    expect(screen.getByTestId("config-color-by")).not.toBeRequired();
    const sizes = await options(user, tc("dashboard.config.sizeMeasure"));
    expect(sizes[0]).toBe(tc("dashboard.config.optionNone"));
    expect(sizes).toContain("Total Annual Cost");
    expect(sizes).toContain(tc("dashboard.query.measure.data_quality"));
    const colours = await options(user, tc("dashboard.config.colorBy"));
    expect(colours[0]).toBe(tc("dashboard.config.optionNone"));
    expect(colours).toContain(tc("dashboard.query.dimension.lifecycle_phase"));
    expect(colours).toContain(tc("dashboard.query.dimension.approval_status"));
    expect(colours).not.toContain(tc("dashboard.query.dimension.type"));
  });

  it("stores X as the metric field, Y and size beside the query, colour as the second grouping", async () => {
    const { user, set, setQuery } = renderSection();
    await choose(user, tc("dashboard.config.xMeasure"), "Total Annual Cost");
    expect(setQuery).toHaveBeenLastCalledWith({ metric_field: "costTotalAnnual" });
    await choose(user, tc("dashboard.config.yMeasure"), tc("dashboard.query.measure.data_quality"));
    expect(set).toHaveBeenLastCalledWith("yField", "@data_quality");
    await choose(user, tc("dashboard.config.sizeMeasure"), "Total Annual Cost");
    expect(set).toHaveBeenLastCalledWith("sizeField", "costTotalAnnual");
    await choose(user, tc("dashboard.config.colorBy"), tc("dashboard.query.dimension.lifecycle_phase"));
    expect(setQuery).toHaveBeenLastCalledWith({ group_by_2: "lifecycle_phase" });
    // Back to None clears the colour and the size.
    await choose(user, tc("dashboard.config.colorBy"), tc("dashboard.config.optionNone"));
    expect(setQuery).toHaveBeenLastCalledWith({ group_by_2: null });
    await choose(user, tc("dashboard.config.sizeMeasure"), tc("dashboard.config.optionNone"));
    expect(set).toHaveBeenLastCalledWith("sizeField", "");
    await choose(user, tc("dashboard.config.cardType"), "IT Component");
    expect(setQuery).toHaveBeenLastCalledWith({ card_type: "ITComponent" });
  });

  it("shows the stored choices", async () => {
    renderSection({
      ...base,
      query: { ...QUERY, metric_field: "costTotalAnnual", group_by_2: "approval_status" },
      yField: "@data_quality",
    });
    expect(combo(tc("dashboard.config.xMeasure"))).toHaveTextContent("Total Annual Cost");
    expect(combo(tc("dashboard.config.yMeasure"))).toHaveTextContent(tc("dashboard.query.measure.data_quality"));
    expect(combo(tc("dashboard.config.colorBy"))).toHaveTextContent(tc("dashboard.query.dimension.approval_status"));
    expect(combo(tc("dashboard.config.cardType"))).toHaveTextContent("Application");
  });
});
