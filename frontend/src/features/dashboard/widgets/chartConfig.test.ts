import { describe, expect, it } from "vitest";
import type { CardType } from "@/types";
import {
  CHART_KINDS,
  VALUE_LABEL_KINDS,
  CALENDAR_DAYS,
  CHART_KINDS,
  DEFAULT_POINTS_TOP,
  MAX_POINTS_TOP,
  OPTIONAL_SECOND_DIMENSION_KINDS,
  TREND_KINDS,
  TWO_DIMENSION_KINDS,
  chartPath,
  chartTop,
  isKpiHistory,
  isPercentMeasure,
  normalizeChartResult,
  normalizePlacesResult,
  normalizePointsResult,
  pointsTop,
  readChartConfig,
  readThresholds,
  usesCardKeys,
} from "./chartConfig";

describe("readChartConfig", () => {
  it("reads a stored config", () => {
    expect(
      readChartConfig({ query: { group_by: "type" }, chart: "donut", drill: true, max: 5, series: "kpi_history" }),
    ).toEqual({
      query: { group_by: "type" },
      chart: "donut",
      drill: true,
      showValues: false,
      max: 5,
      series: "kpi_history",
    });
  });

  it("defaults anything missing or malformed", () => {
    expect(readChartConfig(undefined)).toEqual({
      query: {},
      chart: "bar",
      drill: false,
      showValues: false,
      max: undefined,
      series: undefined,
      yField: undefined,
      sizeField: undefined,
    });
    expect(
      readChartConfig({ chart: "spider", drill: "yes", max: -1, query: "x", series: 3, y_field: 4, size_field: "  " }),
    ).toEqual({
      query: {},
      chart: "bar",
      drill: false,
      showValues: false,
      max: undefined,
      series: undefined,
      yField: undefined,
      sizeField: undefined,
    });
  });
});

describe("show values", () => {
  it("reads show_values only when it is literally true", () => {
    expect(readChartConfig({ chart: "treemap", show_values: true }).showValues).toBe(true);
    expect(readChartConfig({ chart: "treemap", show_values: "true" }).showValues).toBe(false);
    expect(readChartConfig({ chart: "treemap", show_values: 1 }).showValues).toBe(false);
    expect(readChartConfig({ chart: "treemap" }).showValues).toBe(false);
  });

  it("offers value labels on bars, columns, stacked columns and bars, treemaps and heatmaps only", () => {
    expect(CHART_KINDS.filter((kind) => VALUE_LABEL_KINDS.has(kind))).toEqual([
      "bar",
      "column",
      "heatmap",
      "treemap",
      "stacked_column",
      "stacked_bar",
    ]);
  });
});

describe("gauge bands", () => {
  it("reads thresholds and the good direction of a stored gauge", () => {
    const cfg = readChartConfig({ chart: "gauge", query: {}, thresholds: [40, 70], good_direction: "down" });
    expect(cfg.thresholds).toEqual([40, 70]);
    expect(cfg.goodDirection).toBe("down");
    expect(readChartConfig({ good_direction: "up" }).goodDirection).toBe("up");
    expect(readChartConfig({ good_direction: "sideways" }).goodDirection).toBeUndefined();
    expect(readChartConfig({}).thresholds).toBeUndefined();
  });

  it("accepts only two finite ascending numbers", () => {
    expect(readThresholds([0, 100])).toEqual([0, 100]);
    expect(readThresholds([50, 50])).toBeUndefined();
    expect(readThresholds([80, 50])).toBeUndefined();
    expect(readThresholds([50])).toBeUndefined();
    expect(readThresholds([10, 20, 30])).toBeUndefined();
    expect(readThresholds(["10", 20])).toBeUndefined();
    expect(readThresholds([10, "20"])).toBeUndefined();
    expect(readThresholds([10, Number.POSITIVE_INFINITY])).toBeUndefined();
    expect(readThresholds("10,20")).toBeUndefined();
  });
});

describe("isPercentMeasure", () => {
  const types = [
    {
      key: "Application",
      fields_schema: [
        {
          section: "s",
          fields: [
            { key: "coverage", type: "percentage" },
            { key: "users", type: "number" },
          ],
        },
      ],
    },
  ] as unknown as CardType[];
  const q = (query: Record<string, unknown>) => ({ query });

  it("is a share, the average data quality, the average of a percentage field, or a module score", () => {
    expect(isPercentMeasure(q({ metric: "share", approval_status: "APPROVED" }), types)).toBe(true);
    expect(isPercentMeasure(q({ metric: "avg", metric_field: "@data_quality" }), types)).toBe(true);
    expect(isPercentMeasure(q({ card_type: "Application", metric: "avg", metric_field: "coverage" }), types)).toBe(true);
    expect(isPercentMeasure({ query: {}, source: "compliance_overview", series: "score_avg" }, types)).toBe(true);
  });

  it("is not a count, a sum, an average of another field or another module series", () => {
    expect(isPercentMeasure(q({}), types)).toBe(false);
    expect(isPercentMeasure(q({ metric: "sum", metric_field: "coverage", card_type: "Application" }), types)).toBe(false);
    expect(isPercentMeasure(q({ metric: "avg", metric_field: "users", card_type: "Application" }), types)).toBe(false);
    expect(isPercentMeasure(q({ metric: "avg", metric_field: "@age_days" }), types)).toBe(false);
    expect(isPercentMeasure(q({ metric: "avg" }), types)).toBe(false);
    expect(isPercentMeasure({ query: {}, source: "risks_metrics", series: "open" }, types)).toBe(false);
    expect(isPercentMeasure({ query: {}, source: "risks_metrics" }, types)).toBe(false);
  });
});

describe("chartPath", () => {
  it("reads the query endpoint, or the KPI history for a KPI line", () => {
    const base = { query: { group_by: "type" }, chart: "bar" as const, drill: false };
    expect(chartPath(base)).toBe("/dashboards/query?group_by=type");
    expect(chartPath({ ...base, chart: "line", series: "kpi_history" })).toBe(
      "/dashboards/kpi-history?group_by=type&days=90",
    );
    expect(chartPath({ ...base, chart: "bar", series: "kpi_history" })).toBe("/dashboards/query?group_by=type");
    expect(chartPath({ ...base, query: {} })).toBe("/dashboards/query");
  });
});

describe("module sources", () => {
  it("reads a known source series and never fetches the query endpoint for it", () => {
    const cfg = readChartConfig({ source: "risks_metrics", series: "by_level", chart: "donut" });
    expect(cfg.source).toBe("risks_metrics");
    expect(cfg.series).toBe("by_level");
    expect(chartPath(cfg)).toBeNull();
  });

  it("ignores an unknown source or a series the source does not have", () => {
    expect(readChartConfig({ source: "nope", series: "by_level" }).source).toBeUndefined();
    expect(readChartConfig({ source: "risks_metrics", series: "scores" }).source).toBeUndefined();
    expect(readChartConfig({ source: "risks_metrics" }).source).toBeUndefined();
  });

  it("knows stacked columns", () => {
    expect(CHART_KINDS).toContain("stacked_column");
    expect(readChartConfig({ chart: "stacked_column" }).chart).toBe("stacked_column");
  });
});

describe("top", () => {
  const base = { chart: "bar" as const, drill: false };

  it("is appended only for a card-keyed grouping, never stored in the query", () => {
    const related = { ...base, query: { card_type: "Application", group_by: "related:relAppToITC" } };
    expect(usesCardKeys(related)).toBe(true);
    expect(chartPath(related)).toBe("/dashboards/query?card_type=Application&group_by=related%3ArelAppToITC&top=20");
    expect(related.query).not.toHaveProperty("top");
    const sankey = { ...base, chart: "sankey" as const, query: { relation_type: "r", group_by_2: "card" } };
    expect(chartPath(sankey)).toBe("/dashboards/query?group_by_2=card&relation_type=r&top=20");
    const plain = { ...base, query: { group_by: "type" } };
    expect(usesCardKeys(plain)).toBe(false);
    expect(chartPath(plain)).toBe("/dashboards/query?group_by=type");
  });

  it("is sent for each card of an ordinary query, at the widget's maximum", () => {
    const cost = {
      chart: "treemap" as const,
      drill: true,
      max: 30,
      query: { card_type: "Application", group_by: "card", metric: "sum" as const, metric_field: "costTotalAnnual" },
    };
    expect(usesCardKeys(cost)).toBe(true);
    expect(chartPath(cost)).toBe(
      "/dashboards/query?card_type=Application&group_by=card&metric=sum&metric_field=costTotalAnnual&top=30",
    );
    expect(cost.query).not.toHaveProperty("top");
    expect(chartPath({ ...base, query: { card_type: "Application", group_by: "card" } })).toBe(
      "/dashboards/query?card_type=Application&group_by=card&top=20",
    );
  });

  it("follows the widget's maximum, within 1–200", () => {
    expect(chartTop({ ...base, query: {}, max: 8 })).toBe(8);
    expect(chartTop({ ...base, query: {} })).toBe(20);
    expect(chartTop({ ...base, query: {}, max: 900 })).toBe(200);
    expect(chartTop({ ...base, query: {}, max: 0.2 })).toBe(1);
    expect(chartPath({ ...base, query: { card_type: "A", group_by: "related:r" }, max: 5 })).toContain("&top=5");
  });
});

describe("normalizeChartResult", () => {
  const cfg = readChartConfig({ query: { group_by: "type", group_by_2: "subtype" } });

  it("takes the dimensions from the answer, falling back to the query", () => {
    expect(normalizeChartResult({ dimension: "type", dimension_2: null, rows: [{ key: "a", value: 1 }], total: 1 }, cfg)).toEqual({
      dimension: "type",
      dimension2: "subtype",
      rows: [{ key: "a", value: 1 }],
      total: 1,
      labels: {},
      fiscalYear: null,
      fiscalYearStart: null,
      folded: null,
    });
    const empty = { rows: [], total: 0, labels: {}, fiscalYear: null, fiscalYearStart: null, folded: null };
    expect(normalizeChartResult({}, cfg)).toEqual({ dimension: "type", dimension2: "subtype", ...empty });
    expect(normalizeChartResult({}, readChartConfig({}))).toEqual({ dimension: null, dimension2: null, ...empty });
  });

  it("keeps the card labels and the fiscal year of the answer", () => {
    const out = normalizeChartResult(
      {
        dimension: "related:relAppToITC",
        dimension_2: null,
        rows: [{ key: "c1", value: 2 }],
        total: 2,
        labels: { c1: "Postgres" },
        fiscal_year: 2026,
        fiscal_year_start: 10,
      },
      cfg,
    );
    expect(out?.labels).toEqual({ c1: "Postgres" });
    expect(out?.fiscalYear).toBe(2026);
    expect(out?.fiscalYearStart).toBe(10);
    expect(normalizeChartResult({ labels: "x", fiscal_year: "2026" }, cfg)).toMatchObject({
      labels: {},
      fiscalYear: null,
      fiscalYearStart: null,
    });
  });

  it("turns KPI history points into dated rows", () => {
    const line = readChartConfig({ chart: "line", series: "kpi_history" });
    expect(normalizeChartResult({ points: [{ date: "2026-10-01", value: 2 }, { date: "2026-10-02", value: 4 }] }, line)).toEqual({
      dimension: "date",
      dimension2: null,
      rows: [
        { key: "2026-10-01", value: 2 },
        { key: "2026-10-02", value: 4 },
      ],
      total: 4,
      labels: {},
      fiscalYear: null,
      fiscalYearStart: null,
      folded: null,
    });
    expect(normalizeChartResult([{ date: "2026-10-01", value: 2 }], line)?.rows).toHaveLength(1);
    expect(normalizeChartResult({}, line)?.total).toBe(0);
  });

  it("carries how many cards the server folded, and nothing malformed", () => {
    const keyed = readChartConfig({ query: { group_by: "card" } });
    expect(normalizeChartResult({ rows: [], total: 0, folded: { top: 20, cards: 5 } }, keyed)?.folded).toEqual({
      top: 20,
      cards: 5,
    });
    expect(normalizeChartResult({ rows: [], total: 0 }, keyed)?.folded).toBeNull();
    expect(normalizeChartResult({ folded: { top: "20", cards: 5 } }, keyed)?.folded).toBeNull();
    expect(normalizeChartResult({ folded: { top: 20, cards: "5" } }, keyed)?.folded).toBeNull();
  });

  it("is null before data arrives", () => {
    expect(normalizeChartResult(undefined, cfg)).toBeNull();
    expect(normalizeChartResult(null, cfg)).toBeNull();
  });
});

describe("new chart kinds", () => {
  it("knows the four new kinds and their dimension rules", () => {
    for (const kind of ["radar", "stacked_bar", "area", "bubble"] as const) expect(CHART_KINDS).toContain(kind);
    expect(TWO_DIMENSION_KINDS).toEqual(["heatmap", "stacked_column", "stacked_bar"]);
    expect(OPTIONAL_SECOND_DIMENSION_KINDS).toEqual(["radar"]);
    expect(TREND_KINDS).toEqual(["line", "area"]);
    expect(readChartConfig({ chart: "radar" }).chart).toBe("radar");
    expect(readChartConfig({ chart: "bubble" }).chart).toBe("bubble");
  });

  it("draws a KPI's history as a line or an area, never as anything else", () => {
    expect(isKpiHistory({ chart: "line", series: "kpi_history" })).toBe(true);
    expect(isKpiHistory({ chart: "area", series: "kpi_history" })).toBe(true);
    expect(isKpiHistory({ chart: "bar", series: "kpi_history" })).toBe(false);
    expect(isKpiHistory({ chart: "area", series: undefined })).toBe(false);
    const area = readChartConfig({ chart: "area", series: "kpi_history", query: { group_by: "type" } });
    expect(chartPath(area)).toBe("/dashboards/kpi-history?group_by=type&days=90");
    expect(normalizeChartResult({ points: [{ date: "2026-10-01", value: 3 }] }, area)).toMatchObject({
      dimension: "date",
      rows: [{ key: "2026-10-01", value: 3 }],
      total: 3,
    });
  });

  it("reads a bubble's Y and size measures", () => {
    const c = readChartConfig({ chart: "bubble", y_field: "@data_quality", size_field: "costTotalAnnual" });
    expect(c.yField).toBe("@data_quality");
    expect(c.sizeField).toBe("costTotalAnnual");
    expect(readChartConfig({ chart: "bubble", y_field: "", size_field: 3 })).toMatchObject({
      yField: undefined,
      sizeField: undefined,
    });
  });
});

describe("bubble path", () => {
  const bubble = (over: Record<string, unknown> = {}) =>
    readChartConfig({
      chart: "bubble",
      query: { card_type: "Application", group_by: "card", metric: "sum", metric_field: "costTotalAnnual" },
      y_field: "@data_quality",
      ...over,
    });

  it("asks the points endpoint for the stored query plus the measures and top, never in the query", () => {
    expect(chartPath(bubble())).toBe(
      "/dashboards/points?card_type=Application&group_by=card&metric=sum&metric_field=costTotalAnnual" +
        "&y=%40data_quality&top=100",
    );
    expect(chartPath(bubble({ size_field: "userCount", max: 25 }))).toBe(
      "/dashboards/points?card_type=Application&group_by=card&metric=sum&metric_field=costTotalAnnual" +
        "&y=%40data_quality&size=userCount&top=25",
    );
    expect(chartPath(bubble({ query: { card_type: "A", group_by: "card", metric: "sum", metric_field: "f", group_by_2: "lifecycle_phase" } }))).toBe(
      "/dashboards/points?card_type=A&group_by=card&group_by_2=lifecycle_phase&metric=sum&metric_field=f&y=%40data_quality&top=100",
    );
  });

  it("asks for nothing without a Y measure", () => {
    expect(chartPath(bubble({ y_field: undefined }))).toBeNull();
  });

  it("keeps top within 1–500, 100 by default", () => {
    expect([DEFAULT_POINTS_TOP, MAX_POINTS_TOP]).toEqual([100, 500]);
    expect(pointsTop({})).toBe(100);
    expect(pointsTop({ max: 1 })).toBe(1);
    expect(pointsTop({ max: 0.4 })).toBe(1);
    expect(pointsTop({ max: 12.6 })).toBe(13);
    expect(pointsTop({ max: 500 })).toBe(500);
    expect(pointsTop({ max: 501 })).toBe(500);
    expect(chartPath(bubble({ max: 9000 }))).toContain("&top=500");
  });
});

describe("normalizePointsResult", () => {
  const cfg = readChartConfig({ chart: "bubble", query: { group_by_2: "subtype" }, y_field: "y" });

  it("reads the points as rows, the colour dimension, the names and the cards left out", () => {
    const out = normalizeChartResult(
      {
        dimension_2: "lifecycle_phase",
        points: [
          { card: "c1", x: 1, y: 2, size: 3, color: "active" },
          { card: "c2", x: 4, y: 5 },
        ],
        labels: { c1: "One", c2: "Two" },
        total: 7,
        folded: { top: 2, cards: 5 },
        fiscal_year: 2026,
        fiscal_year_start: 4,
      },
      cfg,
    );
    expect(out).toEqual({
      dimension: "card",
      dimension2: "lifecycle_phase",
      rows: [
        { card: "c1", x: 1, y: 2, size: 3, color: "active" },
        { card: "c2", x: 4, y: 5, size: null, color: null },
      ],
      total: 7,
      labels: { c1: "One", c2: "Two" },
      fiscalYear: 2026,
      fiscalYearStart: 4,
      folded: { top: 2, cards: 5 },
    });
  });

  it("drops a malformed point and defaults what is missing", () => {
    const out = normalizePointsResult(
      {
        points: [
          { card: "ok", x: 1, y: 2, size: null, color: null },
          { card: 3, x: 1, y: 2 },
          { card: "a", x: "1", y: 2 },
          { card: "b", x: 1, y: "2" },
          { card: "c", x: 1, y: 2, size: "big" },
          { card: "d", x: 1, y: 2, color: 4 },
          null,
          "x",
        ],
        labels: "nope",
        folded: { top: "2", cards: 1 },
        fiscal_year: "2026",
      },
      cfg,
    );
    expect(out).toEqual({
      dimension: "card",
      dimension2: "subtype",
      rows: [{ card: "ok", x: 1, y: 2, size: null, color: null }],
      total: 1,
      labels: {},
      fiscalYear: null,
      fiscalYearStart: null,
      folded: null,
    });
    expect(normalizePointsResult({ points: "x" }, readChartConfig({ chart: "bubble" }))).toMatchObject({
      rows: [],
      total: 0,
      dimension2: null,
    });
    expect(normalizePointsResult({ folded: { top: 2, cards: "1" } }, cfg)?.folded).toBeNull();
    expect(normalizePointsResult(null, cfg)).toBeNull();
    expect(normalizePointsResult("x", cfg)).toBeNull();
  });
});

describe("calendar path", () => {
  it("asks the calendar endpoint for about three months, of one type or all", () => {
    expect(CALENDAR_DAYS).toBe(92);
    expect(CHART_KINDS).toContain("calendar");
    expect(chartPath(readChartConfig({ chart: "calendar", query: {} }))).toBe("/dashboards/calendar?days=92");
    expect(chartPath(readChartConfig({ chart: "calendar", query: { card_type: "Application" } }))).toBe(
      "/dashboards/calendar?card_type=Application&days=92",
    );
    // Only the card type is ever sent.
    expect(
      chartPath(readChartConfig({ chart: "calendar", query: { card_type: "A", group_by: "type", flags: "stale" } })),
    ).toBe("/dashboards/calendar?card_type=A&days=92");
  });

  it("reads the days as keyed rows", () => {
    const cfg = readChartConfig({ chart: "calendar", query: {} });
    expect(
      normalizeChartResult(
        { dimension: "date", dimension_2: null, rows: [{ key: "2026-10-01", value: 2 }], total: 5, days: 92 },
        cfg,
      ),
    ).toMatchObject({ dimension: "date", rows: [{ key: "2026-10-01", value: 2 }], total: 5 });
  });
});

describe("map path", () => {
  const map = (over: Record<string, unknown> = {}) =>
    readChartConfig({
      chart: "map",
      query: { card_type: "Organization", group_by: "card" },
      location_field: "location",
      ...over,
    });

  it("reads the location, size and subtree beside the query", () => {
    const c = map({ size_field: "headCount", beneath: "Group / Sales" });
    expect(c.chart).toBe("map");
    expect(c.locationField).toBe("location");
    expect(c.sizeField).toBe("headCount");
    expect(c.beneath).toBe("Group / Sales");
    expect(map({ location_field: "  ", beneath: 7 }).locationField).toBeUndefined();
    expect(map({ beneath: 7 }).beneath).toBeUndefined();
    expect(map({ beneath: "" }).beneath).toBeUndefined();
  });

  it("asks the places endpoint for the stored query plus location, size and subtree, never in the query", () => {
    expect(chartPath(map())).toBe("/dashboards/places?card_type=Organization&group_by=card&location=location");
    expect(chartPath(map({ size_field: "headCount", beneath: "Group / R&D" }))).toBe(
      "/dashboards/places?card_type=Organization&group_by=card" +
        "&location=location&size=headCount&beneath=Group+%2F+R%26D",
    );
  });

  it("asks for nothing without a location field", () => {
    expect(chartPath(map({ location_field: undefined }))).toBeNull();
  });
});

describe("normalizePlacesResult", () => {
  const PLACE = {
    key: "city:1",
    name: "Munich",
    country: "DE",
    lat: 48.1,
    lng: 11.6,
    precision: "city",
    value: 300,
    count: 2,
    cards: [{ id: "c1", name: "Eng" }, { id: 3 }, null, { id: "c2", name: "Ops" }],
  };

  it("renames each place's key to place, keeps valid cards, and reads what was left out", () => {
    const r = normalizePlacesResult({
      places: [PLACE],
      unplaced: { count: 2, samples: ["Atlantis", 4, "Mordor"] },
      no_location: 3,
      total: 7,
      fiscal_year: 2026,
      fiscal_year_start: 4,
    });
    expect(r).toEqual({
      dimension: "place",
      dimension2: null,
      rows: [
        {
          place: "city:1",
          name: "Munich",
          country: "DE",
          lat: 48.1,
          lng: 11.6,
          precision: "city",
          value: 300,
          count: 2,
          cards: [{ id: "c1", name: "Eng" }, { id: "c2", name: "Ops" }],
        },
      ],
      total: 7,
      labels: {},
      fiscalYear: 2026,
      fiscalYearStart: 4,
      folded: null,
      unplaced: { count: 2, samples: ["Atlantis", "Mordor"] },
      noLocation: 3,
    });
    // The chart dispatcher reads a map's answer the same way.
    expect(normalizeChartResult({ places: [PLACE] }, readChartConfig({ chart: "map" }))?.rows).toHaveLength(1);
  });

  it("drops a place without a key, a name or finite coordinates and value", () => {
    const bad = [
      { ...PLACE, key: 1 },
      { ...PLACE, name: null },
      { ...PLACE, lat: "48" },
      { ...PLACE, lng: Number.NaN },
      { ...PLACE, value: Infinity },
      null,
      "x",
    ];
    expect(normalizePlacesResult({ places: bad })?.rows).toEqual([]);
  });

  it("fills the gaps of a sparse answer", () => {
    const sparse = { key: "country:FR", name: "France", lat: 46, lng: 2, value: 1, precision: "country" };
    const r = normalizePlacesResult({ places: [sparse, { ...sparse, key: "x", precision: "town", cards: "no" }] });
    expect(r?.rows[0]).toMatchObject({ country: "", precision: "country", count: 0, cards: [] });
    expect(r?.rows[1].precision).toBe("city");
    // Without a total, the places' card counts; nothing left out.
    expect(r?.total).toBe(0);
    expect(r?.unplaced).toEqual({ count: 0, samples: [] });
    expect(r?.noLocation).toBe(0);
    expect(r?.fiscalYear).toBeNull();
    expect(r?.fiscalYearStart).toBeNull();
    const counted = normalizePlacesResult({ places: [{ ...sparse, count: 4 }, { ...sparse, key: "y", count: 2 }] });
    expect(counted?.total).toBe(6);
    expect(normalizePlacesResult({ unplaced: "x" })?.unplaced).toEqual({ count: 0, samples: [] });
    expect(normalizePlacesResult({ unplaced: null })?.unplaced).toEqual({ count: 0, samples: [] });
    // Only a card with both an id and a name is listed.
    const full = { id: "a", name: "A" };
    const mixed = normalizePlacesResult({ places: [{ ...sparse, cards: [null, "x", { id: "b" }, { name: "C" }, full] }] });
    expect(mixed?.rows[0].cards).toEqual([full]);
    expect(normalizePlacesResult({ unplaced: { count: "2", samples: "a" } })?.unplaced).toEqual({ count: 0, samples: [] });
  });

  it("reads nothing from a non-object", () => {
    expect(normalizePlacesResult(null)).toBeNull();
    expect(normalizePlacesResult("x")).toBeNull();
    expect(normalizePlacesResult({})?.rows).toEqual([]);
  });
});
