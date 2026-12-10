import { describe, expect, it } from "vitest";
import { CHART_CATEGORICAL, CHART_MAP } from "@/theme/tokens";
import type { DashboardPlaceRow, DashboardQueryRow } from "@/types";
import { buildEChartsChrome } from "@/components/charts/echartsTheme";
import { WORLD_MAP } from "@/components/charts/worldMap";
import {
  MAP_DOT_FIXED,
  MAP_DOT_MAX,
  MAP_DOT_MIN,
  MAP_MIN_SPAN,
  MAP_PADDING,
  MAP_TOOLTIP_NAMES,
  MAP_WORLD,
  buildOption,
  hasDrawableRows,
  isCellRow,
  isPlaceRow,
  isPointRow,
  mapDotSize,
  mapView,
  type BuildContext,
} from "./buildOption";

/* eslint-disable @typescript-eslint/no-explicit-any -- option trees are plain JSON here */

const palette = (mode: "light" | "dark") =>
  buildEChartsChrome({
    mode,
    text: { primary: "#111111", secondary: "#555555" },
    divider: "#dddddd",
    background: { paper: "#ffffff" },
    action: { hover: "#eeeeee" },
  });

function place(over: Partial<DashboardPlaceRow> = {}): DashboardPlaceRow {
  return {
    place: "city:1",
    name: "Munich",
    country: "DE",
    lat: 48.1,
    lng: 11.6,
    precision: "city",
    value: 1,
    count: 1,
    cards: [{ id: "c1", name: "Eng" }],
    ...over,
  };
}

const MUNICH = place({ place: "city:1", value: 300, count: 2, cards: [{ id: "c1", name: "Eng" }, { id: "c2", name: "Ops" }] });
const BERLIN = place({ place: "city:2", name: "Berlin", lat: 52.5, lng: 13.4, value: 100, cards: [{ id: "c3", name: "R&D <lab>" }] });
const FRANCE = place({ place: "country:FR", name: "France", country: "FR", lat: 46.6, lng: 2.4, precision: "country", value: 50, cards: [{ id: "c4", name: "Paris" }] });

function ctx(over: Partial<BuildContext> = {}): BuildContext {
  return {
    labels: (k) => k,
    colors: () => "#000000",
    theme: palette("light"),
    isRtl: false,
    map: {
      cards: "Cards",
      size: "Head count",
      more: (n) => `and ${n} more`,
      region: (iso) => ({ DE: "Germany", FR: "France" })[iso] ?? iso,
    },
    ...over,
  };
}

const map = (rows: DashboardQueryRow[] = [MUNICH, BERLIN, FRANCE], c: Partial<BuildContext> = {}) =>
  buildOption("map", rows, ctx(c)) as any;

const tip = (o: any, placeKey: string): string => o.tooltip.formatter({ data: { place: placeKey } });

describe("row guards", () => {
  it("tells a place from every other row", () => {
    expect(isPlaceRow(MUNICH)).toBe(true);
    expect(isPointRow(MUNICH)).toBe(false);
    expect(isCellRow(MUNICH)).toBe(false);
    expect(isPlaceRow({ key: "a", value: 1 })).toBe(false);
    expect(isPlaceRow({ card: "c", x: 1, y: 2, size: null, color: null })).toBe(false);
    // `place` alone is not a place: it needs its coordinates.
    expect(isPlaceRow({ place: "x", lat: 1 } as unknown as DashboardQueryRow)).toBe(false);
    expect(isPlaceRow({ place: "x", lng: 1 } as unknown as DashboardQueryRow)).toBe(false);
  });

  it("draws only when a place is there", () => {
    expect(hasDrawableRows("map", [MUNICH])).toBe(true);
    expect(hasDrawableRows("map", [])).toBe(false);
    expect(hasDrawableRows("map", [{ key: "a", value: 1 }])).toBe(false);
  });
});

describe("mapDotSize", () => {
  it("is the fixed size when every dot weighs the same", () => {
    expect(mapDotSize(1, 1, 1)).toBe(MAP_DOT_FIXED);
    expect(mapDotSize(5, 5, 5)).toBe(MAP_DOT_FIXED);
  });

  it("puts a dot's area in proportion to its share of the largest", () => {
    expect(mapDotSize(100, 1, 100)).toBe(MAP_DOT_MAX);
    expect(mapDotSize(25, 1, 100)).toBeCloseTo(MAP_DOT_MIN + (MAP_DOT_MAX - MAP_DOT_MIN) * 0.5);
    // Never past the largest.
    expect(mapDotSize(400, 1, 100)).toBe(MAP_DOT_MAX);
  });

  it("is the smallest for nothing, a negative or a missing value", () => {
    expect(mapDotSize(0, 0, 10)).toBe(MAP_DOT_MIN);
    expect(mapDotSize(-3, -3, 10)).toBe(MAP_DOT_MIN);
    expect(mapDotSize(Number.NaN, 1, 10)).toBe(MAP_DOT_MIN);
    expect(mapDotSize(3, 0, 0)).toBe(MAP_DOT_MIN);
    expect(mapDotSize(3, -5, -1)).toBe(MAP_DOT_MIN);
  });
});

describe("mapView", () => {
  it("shows the whole world with no place", () => {
    expect(mapView([])).toEqual({ zoom: 1 });
  });

  it("centres on the places and zooms to their padded box", () => {
    const view = mapView([
      { lat: 40, lng: 0 },
      { lat: 50, lng: 40 },
    ]);
    expect(view.center).toEqual([20, 45]);
    const spanLng = 40 * (1 + 2 * MAP_PADDING);
    const spanLat = 10 * (1 + 2 * MAP_PADDING);
    expect(view.zoom).toBeCloseTo(
      Math.min((MAP_WORLD.east - MAP_WORLD.west) / spanLng, (MAP_WORLD.north - MAP_WORLD.south) / spanLat),
    );
  });

  it("never zooms closer than the minimum span", () => {
    const view = mapView([{ lat: 48, lng: 11 }]);
    expect(view.center).toEqual([11, 48]);
    expect(view.zoom).toBeCloseTo(
      Math.min(
        (MAP_WORLD.east - MAP_WORLD.west) / MAP_MIN_SPAN.lng,
        (MAP_WORLD.north - MAP_WORLD.south) / MAP_MIN_SPAN.lat,
      ),
    );
  });

  it("pads the north-south span like the east-west one", () => {
    // Same longitude, 50° apart: 50 × (1 + 2 × padding) = 70° of the world's 140°.
    const view = mapView([
      { lat: 0, lng: 10 },
      { lat: 50, lng: 10 },
    ]);
    expect(view.zoom).toBeCloseTo((MAP_WORLD.north - MAP_WORLD.south) / (50 * (1 + 2 * MAP_PADDING)));
    expect(view.zoom).toBeCloseTo(2);
    expect(view.center).toEqual([10, 25]);
  });

  it("shows the whole world, uncentred, when the padded box is exactly the world", () => {
    // 100° north to south, padded to 140°: zoom 1 on the nose.
    expect(
      mapView([
        { lat: -30, lng: 0 },
        { lat: 70, lng: 0 },
      ]),
    ).toEqual({ zoom: 1 });
  });

  it("shows the whole world when the places span it", () => {
    expect(
      mapView([
        { lat: 49.3, lng: -123.1 },
        { lat: 31.2, lng: 121.5 },
        { lat: -33.9, lng: 151.2 },
      ]),
    ).toEqual({ zoom: 1 });
  });
});

describe("map", () => {
  it("draws a geo component on the registered world, recessive and silent", () => {
    const o = map();
    expect(o.geo).toMatchObject({
      map: WORLD_MAP,
      // Dragging pans; the wheel is left to the page.
      roam: "move",
      label: { show: false },
      itemStyle: { areaColor: CHART_MAP.light.land, borderColor: CHART_MAP.light.border, borderWidth: 0.5 },
      emphasis: { disabled: true },
      select: { disabled: true },
      silent: true,
    });
    // Never switched off on the geo: a dot's tooltip is read through it.
    expect(o.geo.tooltip).toBeUndefined();
    expect(o.geo.zoom).toBeGreaterThan(1);
    expect(o.geo.center).toHaveLength(2);
  });

  it("takes the dark ground in dark mode", () => {
    const o = map(undefined, { theme: palette("dark") });
    expect(o.geo.itemStyle).toMatchObject({ areaColor: CHART_MAP.dark.land, borderColor: CHART_MAP.dark.border });
  });

  it("draws one dot per place, largest first, sized by value, in the series colour", () => {
    const o = map([FRANCE, BERLIN, MUNICH], { seriesColor: "#123456", cursor: "pointer" });
    expect(o.series).toHaveLength(1);
    const s = o.series[0];
    expect(s).toMatchObject({
      type: "scatter",
      coordinateSystem: "geo",
      cursor: "pointer",
      itemStyle: { color: "#123456", opacity: 0.8 },
    });
    expect(s.data.map((d: any) => d.place)).toEqual(["city:1", "city:2", "country:FR"]);
    expect(s.data[0].value).toEqual([11.6, 48.1, 300]);
    expect(s.data[0].symbolSize).toBe(MAP_DOT_MAX);
    expect(s.data[2].symbolSize).toBeCloseTo(mapDotSize(50, 50, 300));
    expect(s.data[0].name).toBe("Munich, Germany");
    expect(s.data[2].name).toBe("France");
  });

  it("gives every dot the fixed size when all weigh the same, and grows one on hover", () => {
    const s = map([place({ value: 5 }), place({ place: "city:2", value: 5 })]).series[0];
    expect(s.data.map((d: any) => d.symbolSize)).toEqual([MAP_DOT_FIXED, MAP_DOT_FIXED]);
    expect(s.emphasis).toEqual({ scale: 1.15, itemStyle: { opacity: 1 } });
  });

  it("defaults to the first categorical hue and a plain cursor", () => {
    const s = map().series[0];
    expect(s.itemStyle.color).toBe(CHART_CATEGORICAL.light[0]);
    expect(s.cursor).toBe("default");
  });

  it("carries the card of a dot holding exactly one card, and none otherwise", () => {
    const data = map().series[0].data;
    expect(data.find((d: any) => d.place === "city:2").card).toBe("c3");
    expect(data.find((d: any) => d.place === "city:1")).not.toHaveProperty("card");
    // A dot counting more cards than it names opens none.
    const partial = place({ count: 3, cards: [{ id: "x", name: "X" }] });
    expect(map([partial]).series[0].data[0]).not.toHaveProperty("card");
    // Nor does one that names no card at all.
    expect(map([place({ count: 1, cards: [] })]).series[0].data[0]).not.toHaveProperty("card");
  });

  it("draws a country's label point fainter than a city", () => {
    const data = map().series[0].data;
    expect(data.find((d: any) => d.place === "country:FR").itemStyle).toEqual({ opacity: 0.5 });
    expect(data.find((d: any) => d.place === "city:2")).not.toHaveProperty("itemStyle");
  });

  it("names the series after the size, else the cards, unless the widget names it", () => {
    expect(map().series[0].name).toBe("Head count");
    expect(map(undefined, { map: { cards: "Cards", more: () => "" } }).series[0].name).toBe("Cards");
    expect(map(undefined, { seriesName: "Mine" }).series[0].name).toBe("Mine");
  });

  it("is never mirrored in RTL", () => {
    expect(map(undefined, { isRtl: true }).geo).toEqual(map().geo);
  });

  it("explains a dot in its tooltip: place, size, cards and their names, escaped", () => {
    const o = map();
    expect(tip(o, "city:2")).toBe(
      ["<b>Berlin, Germany</b>", "Head count: 100", "Cards: 1", "• R&amp;D &lt;lab&gt;"].join("<br/>"),
    );
    expect(tip(o, "country:FR")).toContain("<b>France</b>");
    expect(tip(o, "nowhere")).toBe("");
    expect(o.tooltip.formatter({})).toBe("");
  });

  it("leaves the size out when the dots count cards, and cuts a long list short", () => {
    const names = Array.from({ length: 12 }, (_, i) => ({ id: `c${i}`, name: `Org ${i}` }));
    const crowded = place({ count: 15, cards: names });
    const o = map([crowded], { map: { cards: "Cards", more: (n) => `and ${n} more` } });
    const text = tip(o, "city:1");
    expect(text).not.toContain("Head count");
    expect(text).toContain("Cards: 15");
    expect(text.split("• ")).toHaveLength(MAP_TOOLTIP_NAMES + 1);
    expect(text.endsWith(`and ${15 - MAP_TOOLTIP_NAMES} more`)).toBe(true);
  });

  it("still explains a dot when the widget hands it no labels", () => {
    const names = Array.from({ length: 12 }, (_, i) => ({ id: `c${i}`, name: `Org ${i}` }));
    const o = map([place({ count: 12, cards: names })], { map: undefined });
    const lines = tip(o, "city:1").split("<br/>");
    expect(lines[0]).toBe("<b>Munich, DE</b>");
    expect(lines[1]).toBe(": 12");
    expect(lines.at(-1)).toBe("+2");
  });

  it("falls back to the ISO code, then to the server's name, without a region namer", () => {
    const bare = { cards: "Cards", more: () => "" };
    expect(map([BERLIN], { map: bare }).series[0].data[0].name).toBe("Berlin, DE");
    expect(map([FRANCE], { map: bare }).series[0].data[0].name).toBe("FR");
    const nowhere = place({ country: "", precision: "country", name: "Atlantis" });
    expect(map([nowhere]).series[0].data[0].name).toBe("Atlantis");
    expect(map([place({ country: "" })]).series[0].data[0].name).toBe("Munich");
  });

  it("draws nothing but the world from rows that are not places", () => {
    const o = map([{ key: "a", value: 1 }]);
    expect(o.series[0].data).toEqual([]);
    expect(o.geo.zoom).toBe(1);
  });
});
