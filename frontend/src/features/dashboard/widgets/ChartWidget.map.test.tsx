import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useState } from "react";
import { act, screen, waitFor } from "@testing-library/react";
import i18n from "@/i18n";
import type { CardType, DashboardWidget } from "@/types";

/* eslint-disable @typescript-eslint/no-explicit-any -- option trees are plain JSON here */

vi.mock("@/api/client", () => import("@/test/apiMock").then((m) => m.apiClientModule()));
vi.mock("@/hooks/useMetamodel", () => import("@/test/hooks").then((m) => m.useMetamodelModule()));
vi.mock("@/hooks/useIsRtl", () => import("@/test/hooks").then((m) => m.useIsRtlModule()));

const echart = vi.hoisted(() => ({ last: null as null | { option: any; onClick?: (p: unknown) => void; ariaLabel?: string } }));
vi.mock("@/components/charts/EChart", () => ({
  default: (props: { option: any; onClick?: (p: unknown) => void; ariaLabel?: string }) => {
    echart.last = props;
    return <div data-testid="echart" aria-label={props.ariaLabel} />;
  },
}));

// The world outline is loaded lazily in the app; here its readiness is the test's to set.
const world = vi.hoisted(() => ({ ready: true, error: false }));
vi.mock("@/components/charts/worldMap", () => ({
  WORLD_MAP: "test-world",
  useWorldMap: () => ({ ready: world.ready, error: world.error }),
}));

import { mockApi } from "@/test/apiMock";
import { CARD_TYPES, makeCardType, makeField, makeSection } from "@/test/fixtures/metamodel";
import { hookState, withMetamodel } from "@/test/hooks";
import { renderWithProviders } from "@/test/render";
import { MAP_TOOLTIP_NAMES } from "../charts/buildOption";
import ChartWidget from "./ChartWidget";

const tc = (k: string, o?: Record<string, unknown>) => i18n.t(`common:${k}`, o) as string;

const ORGANIZATION: CardType = makeCardType({
  key: "Organization",
  label: "Organization",
  color: "#335577",
  fields_schema: [
    makeSection({
      fields: [
        makeField({ key: "location", label: "Location", type: "text" }),
        makeField({ key: "headCount", label: "Head Count", type: "number" }),
      ],
    }),
  ],
});

const QUERY = { card_type: "Organization", group_by: "card" };
const PATH = "/dashboards/places?card_type=Organization&group_by=card&location=location";
const SIZED_PATH = `${PATH}&size=headCount&beneath=Group+%2F+Sales`;

function chart(over: Record<string, unknown> = {}): DashboardWidget {
  return {
    id: "m1",
    type: "chart",
    title: "Where we are",
    config: { chart: "map", query: QUERY, location_field: "location", drill: true, ...over },
    layout: { x: 0, y: 0, w: 6, h: 5 },
  };
}

function renderChart(widget: DashboardWidget) {
  return renderWithProviders(<ChartWidget widget={widget} />, {
    routes: [{ path: "/" }, { path: "/cards/:id", element: <div>card page</div> }],
  });
}

const PLACES = {
  places: [
    {
      key: "city:1",
      name: "Chicago",
      country: "US",
      lat: 41.9,
      lng: -87.6,
      precision: "city",
      value: 100,
      count: 1,
      cards: [{ id: "c-us", name: "Sales US" }],
    },
    {
      key: "city:2",
      name: "Shanghai",
      country: "CN",
      lat: 31.2,
      lng: 121.5,
      precision: "city",
      value: 50,
      count: 2,
      cards: [
        { id: "c-cn", name: "Sales CN" },
        { id: "c-cn2", name: "Sales CN 2" },
      ],
    },
  ],
  unplaced: { count: 2, samples: ["Atlantis", "Mordor"] },
  no_location: 1,
  total: 5,
};

const series = () => echart.last!.option.series[0];
// A click's navigation is a state update: let it land before reading the page.
const click = (data: unknown) => act(async () => echart.last!.onClick?.({ data }));

beforeEach(() => {
  mockApi.reset();
  hookState.reset();
  withMetamodel([...CARD_TYPES, ORGANIZATION]);
  echart.last = null;
  world.ready = true;
  world.error = false;
});

afterEach(async () => {
  vi.restoreAllMocks();
  if (i18n.language !== "en") await i18n.changeLanguage("en");
});

describe("ChartWidget — map", () => {
  it("draws one dot per place in the type's colour, named by country, with the size measure", async () => {
    mockApi.on("get", SIZED_PATH, PLACES);
    renderChart(chart({ size_field: "headCount", beneath: "Group / Sales" }));
    expect(await screen.findByTestId("echart")).toHaveAttribute("aria-label", "Where we are");
    const o = echart.last!.option;
    expect(o.geo.map).toBe("test-world");
    expect(series().itemStyle.color).toBe("#335577");
    expect(series().cursor).toBe("pointer");
    expect(series().name).toBe("Head Count");
    expect(series().data.map((d: any) => d.place)).toEqual(["city:1", "city:2"]);
    // The country is named in the reader's language.
    expect(series().data.map((d: any) => d.name)).toEqual(["Chicago, United States", "Shanghai, China"]);
    const tip = o.tooltip.formatter({ data: { place: "city:2" } });
    expect(tip).toContain(`${tc("labels.cards")}: 2`);
    expect(tip).toContain("Head Count: 50");
  });

  it("counts the cards it could not place, and lists the texts on hover", async () => {
    mockApi.on("get", PATH, PLACES);
    const { user } = renderChart(chart());
    const footer = await screen.findByTestId("map-unplaced");
    expect(footer).toHaveTextContent(tc("dashboard.chart.notPlaced", { count: 2 }));
    expect(footer).toHaveTextContent(tc("dashboard.chart.noLocation", { count: 1 }));
    await user.hover(screen.getByText(tc("dashboard.chart.notPlaced", { count: 2 })));
    expect(await screen.findByText("• Atlantis")).toBeInTheDocument();
    expect(screen.getByRole("tooltip")).toHaveTextContent(tc("dashboard.chart.notPlacedHelp"));
    expect(screen.getByText("• Mordor")).toBeInTheDocument();
    // Without a size the dots count cards.
    expect(series().name).toBe(tc("labels.cards"));
  });

  it("shows only what applies in the footnote, and none when every card was placed", async () => {
    mockApi.on("get", PATH, { ...PLACES, unplaced: { count: 0, samples: [] }, no_location: 2 });
    const { unmount } = renderChart(chart());
    const footer = await screen.findByTestId("map-unplaced");
    expect(footer).toHaveTextContent(tc("dashboard.chart.noLocation", { count: 2 }));
    expect(footer).not.toHaveTextContent(tc("dashboard.chart.notPlaced", { count: 0 }));
    unmount();
    mockApi.on("get", PATH, { ...PLACES, unplaced: { count: 0, samples: [] }, no_location: 0 });
    renderChart(chart());
    await screen.findByTestId("echart");
    expect(screen.queryByTestId("map-unplaced")).not.toBeInTheDocument();
  });

  it("opens the card a dot holds when it holds one, and nothing otherwise", async () => {
    mockApi.on("get", PATH, PLACES);
    renderChart(chart());
    await screen.findByTestId("echart");
    await click({ place: "city:2" });
    await click(undefined);
    // Only a card id opens a card.
    await click({ place: "city:1", card: 7 });
    await click({ place: "city:1", card: "" });
    expect(screen.queryByText("card page")).not.toBeInTheDocument();
    await click({ place: "city:1", card: "c-us" });
    expect(await screen.findByText("card page")).toBeInTheDocument();
  });

  it("opens nothing when drilling is off", async () => {
    mockApi.on("get", PATH, PLACES);
    renderChart(chart({ drill: false }));
    await screen.findByTestId("echart");
    expect(series().cursor).toBe("default");
    await click({ place: "city:1", card: "c-us" });
    expect(screen.queryByText("card page")).not.toBeInTheDocument();
  });

  it("follows the widget when its size and its drilling change", async () => {
    mockApi.on("get", PATH, PLACES);
    mockApi.on("get", `${PATH}&size=headCount`, PLACES);
    function Editing() {
      const [widget, setWidget] = useState(chart({ drill: false }));
      return (
        <>
          <button onClick={() => setWidget(chart({ drill: true, size_field: "headCount" }))}>edit</button>
          <ChartWidget widget={widget} />
        </>
      );
    }
    const { user } = renderWithProviders(<Editing />, {
      routes: [{ path: "/" }, { path: "/cards/:id", element: <div>card page</div> }],
    });
    await screen.findByTestId("echart");
    expect(series().name).toBe(tc("labels.cards"));
    await user.click(screen.getByRole("button", { name: "edit" }));
    await waitFor(() => expect(series().name).toBe("Head Count"));
    await click({ place: "city:1", card: "c-us" });
    expect(await screen.findByText("card page")).toBeInTheDocument();
  });

  it("says how many more cards a dot holds than its hover lists", async () => {
    const cards = Array.from({ length: MAP_TOOLTIP_NAMES + 3 }, (_, i) => ({ id: `c${i}`, name: `Team ${i}` }));
    mockApi.on("get", PATH, {
      ...PLACES,
      places: [{ ...PLACES.places[0], count: cards.length, cards }],
    });
    renderChart(chart());
    await screen.findByTestId("echart");
    const tip = echart.last!.option.tooltip.formatter({ data: { place: "city:1" } });
    expect(tip).toContain(tc("dashboard.chart.moreCards", { count: 3 }));
  });

  it("names a country in the reader's language, and by its code where it has no name", async () => {
    await i18n.changeLanguage("de");
    mockApi.on("get", PATH, {
      ...PLACES,
      places: [PLACES.places[0], { ...PLACES.places[1], country: "?" }],
    });
    renderChart(chart());
    await screen.findByTestId("echart");
    // A code the browser refuses is shown as it came.
    expect(series().data.map((d: any) => d.name)).toEqual(["Chicago, Vereinigte Staaten", "Shanghai, ?"]);
  });

  it("names a country by its code in a browser without region names", async () => {
    vi.spyOn(Intl, "DisplayNames").mockImplementation(() => {
      throw new RangeError("no region names");
    });
    mockApi.on("get", PATH, PLACES);
    renderChart(chart());
    await screen.findByTestId("echart");
    expect(series().data[0].name).toBe("Chicago, US");
  });

  it("draws a card type it does not know in the default colour", async () => {
    mockApi.on("get", "/dashboards/places?card_type=Ghost&group_by=card&location=location", PLACES);
    renderChart(chart({ query: { card_type: "Ghost", group_by: "card" } }));
    await screen.findByTestId("echart");
    expect(series().itemStyle.color).not.toBe("#335577");
    expect(series().data).toHaveLength(2);
  });

  it("says so when no card could be placed, and still counts the rest", async () => {
    mockApi.on("get", PATH, { places: [], unplaced: { count: 3, samples: ["x"] }, no_location: 0, total: 3 });
    renderChart(chart());
    expect(await screen.findByText(tc("dashboard.chart.noPlaces"))).toBeInTheDocument();
    expect(screen.getByTestId("map-unplaced")).toHaveTextContent(tc("dashboard.chart.notPlaced", { count: 3 }));
    expect(screen.getByTestId("map-unplaced")).not.toHaveTextContent(tc("dashboard.chart.noLocation", { count: 0 }));
    expect(screen.queryByTestId("echart")).not.toBeInTheDocument();
  });

  it("names the fiscal year of a cost size", async () => {
    mockApi.on("get", PATH, { ...PLACES, fiscal_year: 2026, fiscal_year_start: 1 });
    const { unmount } = renderChart(chart());
    expect(await screen.findByTestId("chart-caption")).toHaveTextContent(tc("fiscalYear.single", { year: 2026 }));
    unmount();
    // A fiscal year that starts in April spans two calendar years.
    mockApi.on("get", PATH, { ...PLACES, fiscal_year: 2026, fiscal_year_start: 4 });
    renderChart(chart());
    expect(await screen.findByTestId("chart-caption")).toHaveTextContent(
      tc("fiscalYear.span", { from: 2025, to: 2026 }),
    );
  });

  it("shows progress until the first answer, with the outline already there", async () => {
    let answer: (places: unknown) => void = () => {};
    mockApi.on("get", PATH, () => new Promise((resolve) => (answer = resolve)));
    renderChart(chart());
    expect(await screen.findByRole("progressbar")).toBeInTheDocument();
    expect(screen.queryByText(tc("dashboard.chart.noPlaces"))).not.toBeInTheDocument();
    await act(async () => answer(PLACES));
    expect(await screen.findByTestId("echart")).toBeInTheDocument();
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
  });

  it("waits for the world outline, and says when it would not load", async () => {
    let answer: (places: unknown) => void = () => {};
    mockApi.on("get", PATH, () => new Promise((resolve) => (answer = resolve)));
    world.ready = false;
    const { unmount } = renderChart(chart());
    expect(await screen.findByRole("progressbar")).toBeInTheDocument();
    // The places are in; without the outline there is still nothing to draw them on.
    await act(async () => answer(PLACES));
    expect(screen.getByRole("progressbar")).toBeInTheDocument();
    expect(screen.queryByTestId("echart")).not.toBeInTheDocument();
    unmount();
    world.error = true;
    renderChart(chart());
    expect(await screen.findByText(tc("dashboard.chart.mapLoadFailed"))).toBeInTheDocument();
  });

  it("shows the server's reason for a map it refuses", async () => {
    mockApi.on("get", PATH, () => Promise.reject(new Error("places_parent_not_found")));
    renderChart(chart());
    expect(await screen.findByText(tc("dashboard.config.problem.placesParentNotFound"))).toBeInTheDocument();
  });

  it("replaces the map with the server's reason when a later answer is a refusal", async () => {
    const NARROWED = `${PATH}&beneath=Twins`;
    mockApi.on("get", PATH, PLACES);
    mockApi.on("get", NARROWED, () => Promise.reject(new Error("places_parent_ambiguous")));
    function Narrowing() {
      const [widget, setWidget] = useState(chart());
      return (
        <>
          <button onClick={() => setWidget(chart({ beneath: "Twins" }))}>narrow</button>
          <ChartWidget widget={widget} />
        </>
      );
    }
    const { user } = renderWithProviders(<Narrowing />);
    expect(await screen.findByTestId("echart")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "narrow" }));
    expect(await screen.findByText(tc("dashboard.config.problem.placesParentAmbiguous"))).toBeInTheDocument();
    expect(screen.queryByTestId("echart")).not.toBeInTheDocument();
  });

  it("asks for nothing without a location field", async () => {
    renderChart(chart({ location_field: undefined }));
    expect(await screen.findByText(tc("dashboard.chart.noPlaces"))).toBeInTheDocument();
    expect(mockApi.callsOf("get")).toEqual([]);
  });
});
