/**
 * A chart widget's configuration, read defensively from the stored JSON, and
 * the shape its endpoint answers in. Pure — `ChartWidget` and the
 * configuration dialog share it.
 *
 * A chart reads either a `DashboardQuery` (`GET /dashboards/query`, a KPI's
 * history, for a bubble chart `GET /dashboards/points`, for a calendar
 * heatmap `GET /dashboards/calendar`, for a map `GET /dashboards/places`) or one series of a
 * module's shared report (`source` + `series`, `sourceSeries.ts`) — never both.
 */
import type {
  CardType,
  DashboardChartKind,
  DashboardKpiHistory,
  DashboardPlaceRow,
  DashboardPlacesResult,
  DashboardPointRow,
  DashboardPointsResult,
  DashboardQuery,
  DashboardQueryResult,
  DashboardQueryRow,
} from "@/types";
import { findField } from "../charts/dimensions";
import { isCardKeyed, withQuery } from "../dashboardQuery";
import { isSourceSeries, type ModuleSourceName } from "./sourceSeries";

export const CHART_KINDS: DashboardChartKind[] = [
  "bar",
  "column",
  "line",
  "pie",
  "donut",
  "gauge",
  "heatmap",
  "treemap",
  "sankey",
  "stacked_column",
  "stacked_bar",
  "area",
  "radar",
  "bubble",
  "calendar",
  "map",
];

/** Kinds that give every category its own hue — capped at the palette. */
export const PART_TO_WHOLE: DashboardChartKind[] = ["pie", "donut", "treemap"];

/** Kinds that read two dimensions (`group_by` + `group_by_2`). */
export const TWO_DIMENSION_KINDS: DashboardChartKind[] = ["heatmap", "stacked_column", "stacked_bar"];

/**
 * Kinds that read one dimension or two: a radar draws one polygon over the
 * first dimension's keys, or one per second-dimension key.
 */
export const OPTIONAL_SECOND_DIMENSION_KINDS: DashboardChartKind[] = ["radar"];

/** Kinds that draw a series over time — the ones a KPI's history is drawn as. */
export const TREND_KINDS: DashboardChartKind[] = ["line", "area"];

/**
 * Kinds that can print each mark's figure on the chart (`show_values`). Pie
 * and donut label their slices with the value already, a gauge *is* its
 * value, and a line or a sankey has no single mark per figure to carry one
 * (a point per day, a flow between two ends), so the switch is not offered
 * there and a stored `show_values` is dropped on save.
 */
export const VALUE_LABEL_KINDS: ReadonlySet<DashboardChartKind> = new Set<DashboardChartKind>([
  "bar",
  "column",
  "stacked_column",
  "stacked_bar",
  "treemap",
  "heatmap",
]);

/** Server-side fold of a card-keyed dimension: the default and bounds of `top`. */
export const DEFAULT_TOP = 20;
export const MAX_TOP = 200;

/** How many days back a calendar heatmap reads (about three months). */
export const CALENDAR_DAYS = 92;

/** How many cards a bubble chart asks for: the default and bounds of its `top`. */
export const DEFAULT_POINTS_TOP = 100;
export const MAX_POINTS_TOP = 500;

export interface ChartConfig {
  query: DashboardQuery;
  chart: DashboardChartKind;
  drill: boolean;
  /** Print each bar's, column's, tile's or cell's figure (`VALUE_LABEL_KINDS`). */
  showValues: boolean;
  max?: number;
  /** `kpi_history` on a query chart; a source series on a source chart. */
  series?: string;
  /** Set on a chart that draws a module's shared report. */
  source?: ModuleSourceName;
  /** A gauge's band edges `[warn, good]` (two ascending numbers). */
  thresholds?: [number, number];
  /** A gauge's reading direction: whether a rise is good. */
  goodDirection?: "up" | "down";
  /** A bubble chart's Y measure (its X measure is the query's `metric_field`). */
  yField?: string;
  /**
   * A bubble chart's size measure; none draws every bubble at one size. On a
   * map, the measure a dot's size sums; none sizes it by its card count.
   */
  sizeField?: string;
  /** A map's location field: a text field of the card type holding "City, Country". */
  locationField?: string;
  /**
   * A map's subtree: the parent card by name or name path ("Group / Sales"),
   * never by id. The map keeps that card and everything beneath it.
   */
  beneath?: string;
}

/** A stored measure key: a non-empty string, else none. */
function readMeasure(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() !== "" ? value : undefined;
}

/** `[warn, good]` when the value is two finite, ascending numbers. */
export function readThresholds(value: unknown): [number, number] | undefined {
  if (!Array.isArray(value) || value.length !== 2) return undefined;
  const [warn, good] = value;
  if (typeof warn !== "number" || typeof good !== "number") return undefined;
  if (!Number.isFinite(warn) || !Number.isFinite(good) || !(warn < good)) return undefined;
  return [warn, good];
}

/** The module series that is a rate on a 0–100 scale (the mean regulation score). */
export const PERCENT_SERIES: ReadonlySet<string> = new Set(["score_avg"]);

/**
 * Whether a chart measures a rate on a fixed 0–100 scale — a share, the
 * average data quality, the average of a percentage field, or a module score
 * — so a gauge of it reads in `%` against 0–100 rather than against a target.
 */
export function isPercentMeasure(
  config: Pick<ChartConfig, "query" | "source" | "series">,
  types: CardType[],
): boolean {
  if (config.source) return PERCENT_SERIES.has(config.series ?? "");
  const q = config.query;
  if (q.metric === "share") return true;
  if (q.metric !== "avg" || !q.metric_field) return false;
  if (q.metric_field === "@data_quality") return true;
  if (q.metric_field.startsWith("@")) return false;
  return findField(types, q.card_type, q.metric_field)?.type === "percentage";
}

export function readChartConfig(config: Record<string, unknown> | undefined): ChartConfig {
  const c = config ?? {};
  const chart = CHART_KINDS.includes(c.chart as DashboardChartKind) ? (c.chart as DashboardChartKind) : "bar";
  const max = typeof c.max === "number" && c.max > 0 ? c.max : undefined;
  const series = typeof c.series === "string" ? c.series : undefined;
  const source =
    typeof c.source === "string" && series !== undefined && isSourceSeries(c.source, series)
      ? (c.source as ModuleSourceName)
      : undefined;
  return {
    query: c.query && typeof c.query === "object" ? (c.query as DashboardQuery) : {},
    chart,
    drill: c.drill === true,
    showValues: c.show_values === true,
    max,
    series,
    source,
    thresholds: readThresholds(c.thresholds),
    goodDirection: c.good_direction === "down" ? "down" : c.good_direction === "up" ? "up" : undefined,
    yField: readMeasure(c.y_field),
    sizeField: readMeasure(c.size_field),
    locationField: readMeasure(c.location_field),
    beneath: readMeasure(c.beneath),
  };
}

/** Whether a chart draws a KPI's history (a line or area with `series: kpi_history`). */
export function isKpiHistory(config: Pick<ChartConfig, "chart" | "series">): boolean {
  return TREND_KINDS.includes(config.chart) && config.series === "kpi_history";
}

/** Whether the chart groups by a dimension whose keys are card ids. */
export function usesCardKeys(config: ChartConfig): boolean {
  return isCardKeyed(config.query.group_by) || isCardKeyed(config.query.group_by_2);
}

/** The `top` a card-keyed chart asks the server to fold at. */
export function chartTop(config: ChartConfig): number {
  const top = config.max ?? DEFAULT_TOP;
  return Math.min(Math.max(Math.round(top), 1), MAX_TOP);
}

/** The `top` a bubble chart asks the points endpoint for: its `max`, default 100, within 1–500. */
export function pointsTop(config: Pick<ChartConfig, "max">): number {
  const top = config.max ?? DEFAULT_POINTS_TOP;
  return Math.min(Math.max(Math.round(top), 1), MAX_POINTS_TOP);
}

/**
 * The endpoint a chart config reads, or null for a source chart (the shared
 * payload), a bubble chart without its Y measure or a map without its
 * location field. A bubble's measures and `top` — like a map's location,
 * size and parent — are parameters of their endpoint, never part of the
 * stored query.
 */
export function chartPath(config: ChartConfig): string | null {
  if (config.source) return null;
  if (isKpiHistory(config)) {
    return withQuery("/dashboards/kpi-history", config.query, "days=90");
  }
  if (config.chart === "calendar") {
    // The calendar's query holds the card type alone.
    const query = config.query.card_type ? { card_type: config.query.card_type } : {};
    return withQuery("/dashboards/calendar", query, `days=${CALENDAR_DAYS}`);
  }
  if (config.chart === "bubble") {
    if (!config.yField) return null;
    const params = new URLSearchParams({ y: config.yField });
    if (config.sizeField) params.set("size", config.sizeField);
    params.set("top", String(pointsTop(config)));
    return withQuery("/dashboards/points", config.query, params.toString());
  }
  if (config.chart === "map") {
    if (!config.locationField) return null;
    const params = new URLSearchParams({ location: config.locationField });
    if (config.sizeField) params.set("size", config.sizeField);
    if (config.beneath) params.set("beneath", config.beneath);
    return withQuery("/dashboards/places", config.query, params.toString());
  }
  // `top` is a parameter of the endpoint, never part of the stored query.
  return withQuery("/dashboards/query", config.query, usesCardKeys(config) ? `top=${chartTop(config)}` : undefined);
}

export interface NormalizedChartResult {
  dimension: string | null;
  dimension2: string | null;
  rows: DashboardQueryRow[];
  total: number;
  /** Card names of card-keyed rows. */
  labels: Record<string, string>;
  fiscalYear: number | null;
  fiscalYearStart: number | null;
  /** Set when the server kept only the `top` largest cards of a card-keyed result. */
  folded: { top: number; cards: number } | null;
}

export function normalizeChartResult(raw: unknown, config: ChartConfig): NormalizedChartResult | null {
  if (!raw || typeof raw !== "object") return null;
  if (config.chart === "bubble") return normalizePointsResult(raw, config);
  if (config.chart === "map") return normalizePlacesResult(raw);
  if (isKpiHistory(config)) {
    const points = Array.isArray(raw) ? raw : (raw as DashboardKpiHistory).points ?? [];
    const rows = (points as { date: string; value: number }[]).map((p) => ({ key: p.date, value: p.value }));
    return {
      dimension: "date",
      dimension2: null,
      rows,
      total: rows.length ? rows[rows.length - 1].value : 0,
      labels: {},
      fiscalYear: null,
      fiscalYearStart: null,
      folded: null,
    };
  }
  const r = raw as DashboardQueryResult;
  return {
    dimension: r.dimension ?? config.query.group_by ?? null,
    dimension2: r.dimension_2 ?? config.query.group_by_2 ?? null,
    rows: Array.isArray(r.rows) ? r.rows : [],
    total: typeof r.total === "number" ? r.total : 0,
    labels: r.labels && typeof r.labels === "object" ? r.labels : {},
    fiscalYear: typeof r.fiscal_year === "number" ? r.fiscal_year : null,
    fiscalYearStart: typeof r.fiscal_year_start === "number" ? r.fiscal_year_start : null,
    folded:
      r.folded && typeof r.folded.top === "number" && typeof r.folded.cards === "number"
        ? { top: r.folded.top, cards: r.folded.cards }
        : null,
  };
}

const isPoint = (p: unknown): p is DashboardPointRow => {
  if (!p || typeof p !== "object") return false;
  const r = p as Record<string, unknown>;
  return (
    typeof r.card === "string" &&
    typeof r.x === "number" &&
    typeof r.y === "number" &&
    (r.size === null || r.size === undefined || typeof r.size === "number") &&
    (r.color === null || r.color === undefined || typeof r.color === "string")
  );
};

/**
 * A `/dashboards/points` answer in the shape every chart reads: its points
 * as rows (a missing size or colour as null), the colour dimension as the
 * second dimension, the card names, and the cards `top` left out.
 */
export function normalizePointsResult(raw: unknown, config: Pick<ChartConfig, "query">): NormalizedChartResult | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Partial<DashboardPointsResult>;
  const points = Array.isArray(r.points) ? r.points.filter(isPoint) : [];
  return {
    dimension: "card",
    dimension2: r.dimension_2 ?? config.query.group_by_2 ?? null,
    rows: points.map((p) => ({ card: p.card, x: p.x, y: p.y, size: p.size ?? null, color: p.color ?? null })),
    total: typeof r.total === "number" ? r.total : points.length,
    labels: r.labels && typeof r.labels === "object" ? r.labels : {},
    fiscalYear: typeof r.fiscal_year === "number" ? r.fiscal_year : null,
    fiscalYearStart: typeof r.fiscal_year_start === "number" ? r.fiscal_year_start : null,
    folded:
      r.folded && typeof r.folded.top === "number" && typeof r.folded.cards === "number"
        ? { top: r.folded.top, cards: r.folded.cards }
        : null,
  };
}

/** A map's answer: its places as rows, and the cards it could not place. */
export interface NormalizedPlacesResult extends NormalizedChartResult {
  rows: DashboardPlaceRow[];
  /** Cards whose location names no known place, and up to ten of those texts. */
  unplaced: { count: number; samples: string[] };
  /** Cards with no location at all. */
  noLocation: number;
}

/** `Number.isFinite` is already false for anything that is not a number. */
const isFiniteNumber = (v: unknown): v is number => Number.isFinite(v);

/** A place row as the server sends it (`key`), read defensively; else null. */
function readPlace(p: unknown): DashboardPlaceRow | null {
  // A string or a number has no `key` either: the next line turns it away.
  if (!p) return null;
  const r = p as Record<string, unknown>;
  if (typeof r.key !== "string" || typeof r.name !== "string") return null;
  if (!isFiniteNumber(r.lat) || !isFiniteNumber(r.lng) || !isFiniteNumber(r.value)) return null;
  const cards = Array.isArray(r.cards)
    ? (r.cards as ({ id?: unknown; name?: unknown } | null)[]).filter(
        (c): c is { id: string; name: string } => typeof c?.id === "string" && typeof c?.name === "string",
      )
    : [];
  return {
    place: r.key,
    name: r.name,
    country: typeof r.country === "string" ? r.country : "",
    lat: r.lat,
    lng: r.lng,
    precision: r.precision === "country" ? "country" : "city",
    value: r.value,
    count: isFiniteNumber(r.count) ? r.count : cards.length,
    cards,
  };
}

/**
 * A `/dashboards/places` answer in the shape every chart reads: one row per
 * place, renamed from `key` to `place` so no other chart's row guard takes
 * it for a category, plus the cards the map could not place.
 */
export function normalizePlacesResult(raw: unknown): NormalizedPlacesResult | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Partial<DashboardPlacesResult>;
  const rows = Array.isArray(r.places)
    ? r.places.map(readPlace).filter((p): p is DashboardPlaceRow => p !== null)
    : [];
  const unplaced = r.unplaced as { count?: unknown; samples?: unknown } | null | undefined;
  return {
    dimension: "place",
    dimension2: null,
    rows,
    total: isFiniteNumber(r.total) ? r.total : rows.reduce((n, p) => n + p.count, 0),
    labels: {},
    fiscalYear: isFiniteNumber(r.fiscal_year) ? r.fiscal_year : null,
    fiscalYearStart: isFiniteNumber(r.fiscal_year_start) ? r.fiscal_year_start : null,
    folded: null,
    unplaced: {
      count: isFiniteNumber(unplaced?.count) ? unplaced.count : 0,
      samples: Array.isArray(unplaced?.samples)
        ? unplaced.samples.filter((s): s is string => typeof s === "string")
        : [],
    },
    noLocation: isFiniteNumber(r.no_location) ? r.no_location : 0,
  };
}
