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
import CalendarSection from "./CalendarSection";

const QUERY: DashboardQuery = {};
const CHART = "calendar";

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

function renderSection(initial: ConfigDraft = base) {
  const setQuery = vi.fn();
  function Harness() {
    const [draft, setDraft] = useState(initial);
    return (
      <CalendarSection
        draft={draft}
        setQuery={(patch) => {
          setQuery(patch);
          setDraft((d) => ({ ...d, query: { ...d.query, ...patch } }));
        }}
        cardTypes={[APPLICATION_TYPE, IT_COMPONENT_TYPE]}
      />
    );
  }
  return { ...renderWithProviders(<Harness />), setQuery };
}

describe("CalendarSection", () => {
  it("offers every card type, or all of them, with its help text", async () => {
    const { user } = renderSection();
    expect(screen.getByText(tc("dashboard.config.calendarHelp"))).toBeInTheDocument();
    expect(screen.getByTestId("config-card-type")).toBeInTheDocument();
    expect(screen.getByTestId("config-card-type")).toHaveValue("");
    expect(screen.getByTestId("config-card-type")).not.toBeRequired();
    expect(await options(user, tc("dashboard.config.cardType"))).toEqual([
      tc("dashboard.config.allCardTypes"),
      "Application",
      "IT Component",
    ]);
    // It is the whole query: nothing else to choose.
    expect(screen.getAllByRole("combobox")).toHaveLength(1);
  });

  it("sets the card type, and clears it for all card types", async () => {
    const { user, setQuery } = renderSection();
    await choose(user, tc("dashboard.config.cardType"), "Application");
    expect(setQuery).toHaveBeenLastCalledWith({ card_type: "Application" });
    expect(await screen.findByRole("combobox", { name: new RegExp(`^${tc("dashboard.config.cardType")}`) })).toHaveTextContent(
      "Application",
    );
    await choose(user, tc("dashboard.config.cardType"), tc("dashboard.config.allCardTypes"));
    expect(setQuery).toHaveBeenLastCalledWith({ card_type: null });
  });
});
