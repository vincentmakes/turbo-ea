import { describe, expect, it } from "vitest";
import { CHART_CATEGORICAL, CHART_SEQUENTIAL, STATUS_COLORS } from "@/theme/tokens";
import type { DashboardChartKind, DashboardQueryRow } from "@/types";
import {
  AREA_OPACITY,
  CALENDAR_DAY_LABEL_INSET,
  CALENDAR_DAY_LABEL_GAP,
  CALENDAR_DAY_LABEL_INSET_MAX,
  calendarDayLabelInset,
  calendarMonthOverhang,
  CALENDAR_EDGE_INSET,
  CALENDAR_FIRST_DAY,
  CALENDAR_MONTH_LABEL_INSET,
  CALENDAR_MONTH_NAME_WIDTH,
  CALENDAR_SCALE_INSET,
  BAR_MAX_THICKNESS,
  BUBBLE_FIXED_SIZE,
  BUBBLE_MAX_SIZE,
  BUBBLE_MIN_SIZE,
  BUBBLE_X_NAME_WIDTH,
  BUBBLE_Y_NAME_WIDTH,
  RADAR_MAX_SERIES,
  RADAR_MIN_AXES,
  RADAR_NAME_WIDTH,
  bubbleAxisRange,
  bubbleSize,
  isCellRow,
  isPointRow,
  radarAxes,
  radarScale,
  radarSeries,
  RADAR_MISSING,
  drawnKind,
  truncateName,
  COLUMN_MAX_WIDTH,
  DEFAULT_GAUGE_THRESHOLDS,
  LEGEND_LABEL_WIDTH,
  OTHER_KEY,
  SANKEY_INSET_MAX,
  SANKEY_INSET_MIN,
  VALUE_LABEL_FONT_SIZE,
  bandColor,
  buildOption,
  buildSparkline,
  defaultValueFormatter,
  foldGrid,
  foldModeOf,
  foldRows,
  gaugeBands,
  gaugeScale,
  hasDrawableRows,
  niceMax,
  orderRows,
  sankeyInset,
  valueLabelInset,
  type BuildContext,
} from "./buildOption";
import { buildEChartsChrome } from "@/components/charts/echartsTheme";

/* eslint-disable @typescript-eslint/no-explicit-any -- option trees are plain JSON here */

const chrome = buildEChartsChrome({
  mode: "light",
  text: { primary: "#111111", secondary: "#555555" },
  divider: "#dddddd",
  background: { paper: "#ffffff" },
  action: { hover: "#eeeeee" },
});

const COLORS: Record<string, string> = { A: "#aa0000", B: "#00bb00", C: "#0000cc" };

function ctx(over: Partial<BuildContext> = {}): BuildContext {
  return {
    labels: (k) => `L:${k}`,
    colors: (k, i) => COLORS[k] ?? `slot${i}`,
    theme: chrome,
    isRtl: false,
    ...over,
  };
}

const ROWS: DashboardQueryRow[] = [
  { key: "A", value: 3 },
  { key: "B", value: 0 },
  { key: "C", value: 5 },
];

const opt = (kind: DashboardChartKind, rows: DashboardQueryRow[] = ROWS, c: Partial<BuildContext> = {}) =>
  buildOption(kind, rows, ctx(c)) as any;

/** An option tree with every function replaced by a marker, so two builds compare structurally. */
function shape(value: unknown): unknown {
  if (typeof value === "function") return "[fn]";
  if (Array.isArray(value)) return value.map(shape);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, shape(v)]));
  }
  return value;
}

const CELLS: DashboardQueryRow[] = [
  { x: "A", y: "P", value: 4 },
  { x: "A", y: "Q", value: 0 },
  { x: "B", y: "P", value: 2.5 },
  { x: "B", y: "Q", value: 7 },
];
const ALL_KINDS: DashboardChartKind[] = [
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
];
const DAYS: DashboardQueryRow[] = [
  { key: "2026-10-01", value: 0 },
  { key: "2026-10-02", value: 3 },
  { key: "2026-10-03", value: 7 },
];
const POINTS: DashboardQueryRow[] = [
  { card: "c1", x: 10, y: 80, size: 4, color: "P" },
  { card: "c2", x: 60, y: 20, size: 16, color: "Q" },
  { card: "c3", x: 30, y: 40, size: 0, color: "P" },
];
const rowsOf = (kind: DashboardChartKind): DashboardQueryRow[] =>
  kind === "heatmap" || kind === "stacked_column" || kind === "stacked_bar"
    ? CELLS
    : kind === "sankey"
      ? [{ source: "A", target: "B", value: 2 }]
      : kind === "bubble"
        ? POINTS
        : kind === "calendar"
          ? DAYS
          : ROWS;

describe("show values", () => {
  it("changes nothing on any kind while it is off", () => {
    for (const kind of ALL_KINDS) {
      expect(shape(opt(kind, rowsOf(kind), { showValues: false })), kind).toEqual(shape(opt(kind, rowsOf(kind))));
    }
  });

  it("changes nothing on a line, area, pie, donut, gauge, sankey, radar or bubble", () => {
    for (const kind of ["line", "area", "pie", "donut", "gauge", "sankey", "radar", "bubble", "calendar"] as const) {
      expect(shape(opt(kind, rowsOf(kind), { showValues: true })), kind).toEqual(shape(opt(kind, rowsOf(kind))));
    }
  });

  it("prints each bar's figure past its end, through the formatter, with room kept for the longest", () => {
    const fmt = (v: number) => `${v}€`;
    const o = opt("bar", ROWS, { showValues: true, valueFormatter: fmt });
    const label = o.series[0].label;
    expect(label).toMatchObject({ show: true, position: "right", color: "#555555", fontSize: VALUE_LABEL_FONT_SIZE });
    expect(label.formatter({ value: 3 })).toBe("3€");
    expect(label.formatter({})).toBe("0€");
    expect(o.grid.right).toBe(valueLabelInset([3, 0, 5], fmt));
    expect(o.grid.left).toBe(8);
    const rtl = opt("bar", ROWS, { showValues: true, valueFormatter: fmt, isRtl: true });
    expect(rtl.series[0].label.position).toBe("left");
    expect(rtl.grid.left).toBe(valueLabelInset([3, 0, 5], fmt));
    expect(rtl.grid.right).toBe(8);
    // Off, the grid keeps its plain insets.
    expect(opt("bar").grid).toMatchObject({ left: 8, right: 16 });
    expect(opt("bar", ROWS, { isRtl: true }).grid).toMatchObject({ left: 16, right: 8 });
  });

  it("sizes the bar inset from the longest formatted value, never under the plain inset", () => {
    const pct = (v: number) => `${v.toFixed(1)}%`;
    expect(valueLabelInset([], pct)).toBe(16);
    expect(valueLabelInset([3], String)).toBe(16);
    expect(valueLabelInset([42], String)).toBe(Math.ceil((2 * 6.6 * 11) / 12 + 9));
    expect(valueLabelInset([3, 120, 7], pct)).toBe(Math.ceil((6 * 6.6 * 11) / 12 + 9));
    // The formatted text decides, not the number.
    expect(valueLabelInset([1], () => "x".repeat(10))).toBe(Math.ceil((10 * 6.6 * 11) / 12 + 9));
  });

  it("lets a column or a stacked column grow to the cap, so four of them do not look like sticks", () => {
    expect(COLUMN_MAX_WIDTH).toBeGreaterThanOrEqual(64);
    expect(opt("column", ROWS).series[0].barMaxWidth).toBe(COLUMN_MAX_WIDTH);
    expect(opt("stacked_column", CELLS).series[0].barMaxWidth).toBe(COLUMN_MAX_WIDTH);
    expect(BAR_MAX_THICKNESS).toBeGreaterThanOrEqual(32);
  });

  it("prints each column's figure on top", () => {
    const label = opt("column", ROWS, { showValues: true, valueFormatter: (v) => `${v}%` }).series[0].label;
    expect(label).toMatchObject({ show: true, position: "top", fontSize: VALUE_LABEL_FONT_SIZE, color: "#555555" });
    expect(label.formatter({ value: 5 })).toBe("5%");
  });

  it("prints each stacked segment's figure inside it, and nothing on an empty one", () => {
    const o = opt("stacked_column", CELLS, { showValues: true });
    for (const series of o.series) {
      expect(series.label).toMatchObject({
        show: true,
        position: "inside",
        fontSize: VALUE_LABEL_FONT_SIZE,
        color: chrome.surface,
      });
      expect(series.labelLayout).toEqual({ hideOverlap: true });
    }
    const format = o.series[0].label.formatter;
    expect(format({ value: 0 })).toBe("");
    expect(format({})).toBe("");
    expect(format({ value: 2.5 })).toBe("2.5");
    expect(opt("stacked_column", CELLS, { showValues: true, valueFormatter: (v) => `${v}€` }).series[1].label.formatter({ value: 7 })).toBe(
      "7€",
    );
  });

  it("puts a treemap tile's figure on a second, smaller line under its name", () => {
    const label = opt("treemap", ROWS, { showValues: true, valueFormatter: (v) => `${v}%` }).series[0].label;
    expect(label).toMatchObject({ show: true, color: chrome.surface, fontSize: 12, overflow: "truncate" });
    expect(label.formatter({ name: "L:A", value: 3 })).toBe("L:A\n{value|3%}");
    expect(label.formatter({})).toBe("\n{value|0%}");
    expect(label.rich.value).toEqual({ color: chrome.surface, fontSize: VALUE_LABEL_FONT_SIZE, lineHeight: 16 });
    // Off, the tile shows its name only.
    expect(opt("treemap").series[0].label).toEqual({
      show: true,
      color: chrome.surface,
      fontSize: 12,
      overflow: "truncate",
    });
  });

  it("prints each heatmap cell's figure with a surface halo", () => {
    const label = opt("heatmap", CELLS, { showValues: true, valueFormatter: (v) => `${v}€` }).series[0].label;
    expect(label).toMatchObject({
      show: true,
      color: "#111111",
      textBorderColor: chrome.surface,
      textBorderWidth: 2,
      fontSize: VALUE_LABEL_FONT_SIZE,
    });
    expect(label.formatter({ value: [1, 1, 7] })).toBe("7€");
    expect(label.formatter({})).toBe("0€");
    expect(opt("heatmap", CELLS).series[0].label).toEqual({ show: false });
  });
});

describe("shared chrome", () => {
  it("is transparent, accessible and themed on every kind", () => {
    for (const kind of ALL_KINDS) {
      const o = opt(kind, rowsOf(kind));
      expect(o.backgroundColor).toBe("transparent");
      expect(o.aria).toEqual({ enabled: true });
      expect(o.textStyle.color).toBe("#555555");
      expect(o.tooltip.backgroundColor).toBe("#ffffff");
      expect(o.tooltip.borderColor).toBe("#dddddd");
      expect(o.tooltip.textStyle.color).toBe("#111111");
      expect(o.tooltip.extraCssText).toBe("");
    }
  });

  it("writes the tooltip right-to-left in RTL", () => {
    expect(opt("bar", ROWS, { isRtl: true }).tooltip.extraCssText).toContain("direction: rtl");
  });

  it("formats tooltip values with the given formatter, or the default", () => {
    expect(opt("bar").tooltip.valueFormatter(2.345)).toBe("2.3");
    expect(opt("bar", ROWS, { valueFormatter: (v) => `${v}€` }).tooltip.valueFormatter(4)).toBe("4€");
  });
});

describe("bar (horizontal)", () => {
  it("puts categories down the y axis with entity colours and rounded data ends", () => {
    const o = opt("bar");
    expect(o.yAxis.type).toBe("category");
    expect(o.yAxis.inverse).toBe(true);
    expect(o.yAxis.position).toBe("left");
    expect(o.yAxis.data).toEqual(["L:A", "L:B", "L:C"]);
    expect(o.xAxis.type).toBe("value");
    expect(o.xAxis.inverse).toBe(false);
    expect(o.xAxis.minInterval).toBe(1);
    const s = o.series[0];
    expect(s.type).toBe("bar");
    expect(s.barMaxWidth).toBe(BAR_MAX_THICKNESS);
    expect(s.data.map((d: any) => d.value)).toEqual([3, 0, 5]);
    expect(s.data.map((d: any) => d.key)).toEqual(["A", "B", "C"]);
    expect(s.data.map((d: any) => d.itemStyle.color)).toEqual(["#aa0000", "#00bb00", "#0000cc"]);
    expect(s.data[0].itemStyle.borderRadius).toEqual([0, 4, 4, 0]);
    expect(s.cursor).toBe("default");
    expect(o.legend).toBeUndefined();
  });

  it("mirrors in RTL", () => {
    const o = opt("bar", ROWS, { isRtl: true });
    expect(o.xAxis.inverse).toBe(true);
    expect(o.yAxis.position).toBe("right");
    expect(o.series[0].data[0].itemStyle.borderRadius).toEqual([4, 0, 0, 4]);
  });

  it("draws a dimension without colours of its own in one hue", () => {
    const o = opt("bar", ROWS, { colorByCategory: false, seriesColor: "#123456" });
    expect(o.series[0].data.map((d: any) => d.itemStyle.color)).toEqual(["#123456", "#123456", "#123456"]);
    const d = opt("column", ROWS, { colorByCategory: false });
    expect(d.series[0].data[1].itemStyle.color).toBe(CHART_CATEGORICAL.light[0]);
  });

  it("needs no colour resolver for a one-hue chart, and falls back to the series hue without one", () => {
    const noColors = { ...ctx({ colorByCategory: false, seriesColor: "#123456" }), colors: undefined };
    const column = buildOption("column", ROWS, noColors) as any;
    expect(column.series[0].data.map((d: any) => d.itemStyle.color)).toEqual(["#123456", "#123456", "#123456"]);
    // A kind that colours every slice takes the series hue too, never undefined.
    const pie = buildOption("pie", ROWS, noColors) as any;
    expect(pie.series[0].data.map((d: any) => d.itemStyle.color)).toEqual(["#123456", "#123456"]);
    const plain = { ...ctx(), colors: undefined };
    const firstHue = buildOption("pie", ROWS, plain) as any;
    expect(firstHue.series[0].data[0].itemStyle.color).toBe(CHART_CATEGORICAL.light[0]);
  });

  it("uses the pointer cursor and series name it is given", () => {
    const s = opt("bar", ROWS, { cursor: "pointer", seriesName: "Cards" }).series[0];
    expect(s.cursor).toBe("pointer");
    expect(s.name).toBe("Cards");
  });
});

describe("column (vertical)", () => {
  it("puts categories along the x axis, rounded at the top", () => {
    const o = opt("column");
    expect(o.xAxis.type).toBe("category");
    expect(o.xAxis.data).toEqual(["L:A", "L:B", "L:C"]);
    expect(o.yAxis.type).toBe("value");
    expect(o.yAxis.position).toBe("left");
    expect(o.series[0].data[2].itemStyle).toEqual({ color: "#0000cc", borderRadius: [4, 4, 0, 0] });
  });

  it("mirrors in RTL", () => {
    const o = opt("column", ROWS, { isRtl: true });
    expect(o.xAxis.inverse).toBe(true);
    expect(o.yAxis.position).toBe("right");
  });

  it("keeps the wider side inset on the trailing edge, mirrored in RTL", () => {
    for (const kind of ["bar", "column", "line", "heatmap", "stacked_column"] as const) {
      expect(opt(kind).grid).toMatchObject({ left: 8, right: 16, containLabel: true });
      expect(opt(kind, ROWS, { isRtl: true }).grid).toMatchObject({ left: 16, right: 8, containLabel: true });
    }
    expect(opt("bar").grid).toMatchObject({ top: 8, bottom: 8 });
    expect(opt("column").grid).toMatchObject({ top: 16, bottom: 8 });
    expect(opt("heatmap").grid).toMatchObject({ top: 8, bottom: 48 });
    expect(opt("stacked_column").grid).toMatchObject({ top: 16, bottom: 40 });
  });
});

describe("line", () => {
  it("draws one 2px series in the first hue, no area, no labels", () => {
    const o = opt("line", ROWS, { seriesColor: "#2a78d6" });
    const s = o.series[0];
    expect(s.type).toBe("line");
    expect(s.lineStyle).toEqual({ width: 2, color: "#2a78d6" });
    expect(s.symbolSize).toBe(8);
    expect(s.showSymbol).toBe(true);
    expect(s.areaStyle).toBeUndefined();
    expect(s.label).toBeUndefined();
    expect(s.data).toEqual([
      { value: 3, key: "A" },
      { value: 0, key: "B" },
      { value: 5, key: "C" },
    ]);
    expect(o.xAxis.boundaryGap).toBe(false);
    expect(o.tooltip.trigger).toBe("axis");
  });

  it("hides markers on a dense series and mirrors in RTL", () => {
    const dense = Array.from({ length: 30 }, (_, i) => ({ key: `k${i}`, value: i }));
    expect(opt("line", dense).series[0].showSymbol).toBe(false);
    const o = opt("line", ROWS, { isRtl: true });
    expect(o.xAxis.inverse).toBe(true);
    expect(o.yAxis.position).toBe("right");
  });

  it("ellipsises long category names under the axis", () => {
    expect(opt("line").xAxis.axisLabel).toMatchObject({ hideOverlap: true, width: 96, overflow: "truncate" });
  });
});

describe("pie and donut", () => {
  it("drops empty slices, labels values and shows a legend", () => {
    const o = opt("donut");
    const s = o.series[0];
    expect(s.type).toBe("pie");
    expect(s.radius).toEqual(["38%", "62%"]);
    expect(s.padAngle).toBe(2);
    expect(s.data.map((d: any) => d.key)).toEqual(["A", "C"]);
    expect(s.data.map((d: any) => d.name)).toEqual(["L:A", "L:C"]);
    expect(s.data.map((d: any) => d.itemStyle.color)).toEqual(["#aa0000", "#0000cc"]);
    expect(s.label.show).toBe(true);
    expect(s.label.formatter({ value: 5 })).toBe("5");
    expect(s.labelLine.show).toBe(false);
    expect(s.itemStyle.borderColor).toBe("#ffffff");
    expect(o.legend.data).toEqual(["L:A", "L:C"]);
    expect(o.legend.left).toBe("left");
  });

  it("fills to the centre for a pie", () => {
    const s = opt("pie").series[0];
    expect(s.radius).toEqual([0, "62%"]);
    expect(s.padAngle).toBe(0);
  });

  it("pages a long legend in a bottom band, each name capped and whole on hover", () => {
    const l = opt("pie").legend;
    expect(l.type).toBe("scroll");
    expect(l.orient).toBe("horizontal");
    expect(l.bottom).toBe(0);
    expect(l.textStyle).toEqual({ color: "#111111", fontSize: 12, width: LEGEND_LABEL_WIDTH, overflow: "truncate" });
    expect(LEGEND_LABEL_WIDTH).toBe(120);
    expect(l.tooltip).toEqual({ show: true });
  });

  it("aligns the legend right in RTL", () => {
    const o = opt("pie", ROWS, { isRtl: true });
    expect(o.legend.left).toBe("right");
    expect(o.legend.align).toBe("right");
  });
});

describe("gauge", () => {
  it("shows the first value against the given max, without a needle", () => {
    const o = opt("gauge", [{ key: "total", value: 42 }], { max: 50 });
    const s = o.series[0];
    expect(o.series).toHaveLength(1);
    expect(s.type).toBe("gauge");
    expect(s.max).toBe(50);
    expect(s.radius).toBe("90%");
    expect(s.data).toEqual([{ value: 42, key: "total" }]);
    expect(s.pointer.show).toBe(false);
    expect(s.progress.show).toBe(true);
    expect(s.clockwise).toBe(true);
    expect(s.startAngle).toBe(200);
    expect(s.detail.formatter(42)).toBe("{value|42}");
    expect(s.progress.itemStyle.color).toBe(CHART_CATEGORICAL.light[0]);
    expect(s.detail.rich.value.color).toBe("#111111");
    expect(s.axisLine.lineStyle.color).toEqual([[1, "#dddddd"]]);
  });

  it("rounds the max up to a nice number when none is set, and fills right-to-left in RTL", () => {
    const s = opt("gauge", [{ key: "total", value: 42 }], { isRtl: true }).series[0];
    expect(s.max).toBe(50);
    expect(s.clockwise).toBe(false);
    expect(s.startAngle).toBe(-20);
    expect(opt("gauge", []).series[0].data[0].value).toBe(0);
  });

  it("puts a % measure on a fixed 0–100 scale with the default bands, the value in its band's colour", () => {
    const o = opt("gauge", [{ key: "total", value: 73 }], { unit: "%", max: 500 });
    const [value, ring] = o.series;
    expect(value.max).toBe(100);
    expect(ring.max).toBe(100);
    expect(ring.silent).toBe(true);
    expect(ring.radius).toBe("90%");
    expect(value.radius).toBe("82%");
    expect(ring.axisLine.lineStyle).toEqual({
      width: 4,
      color: [
        [0.5, STATUS_COLORS.error],
        [0.8, STATUS_COLORS.warning],
        [1, STATUS_COLORS.success],
      ],
    });
    expect(value.progress.itemStyle.color).toBe(STATUS_COLORS.warning);
    expect(value.detail.color).toBe("#111111");
    expect(value.detail.rich.value.color).toBe("#111111");
    expect(value.detail.formatter(73)).toBe("{value|73%}");
    expect(o.tooltip.valueFormatter(73)).toBe("73%");
  });

  it("reverses the bands when a rise is bad", () => {
    const o = opt("gauge", [{ key: "total", value: 90 }], { unit: "%", thresholds: [20, 40], goodDirection: "down" });
    expect(o.series[1].axisLine.lineStyle.color).toEqual([
      [0.2, STATUS_COLORS.success],
      [0.4, STATUS_COLORS.warning],
      [1, STATUS_COLORS.error],
    ]);
    expect(o.series[0].progress.itemStyle.color).toBe(STATUS_COLORS.error);
  });

  it("bands a target gauge only when given thresholds, and says what the target is", () => {
    const plain = opt("gauge", [{ key: "total", value: 30 }], { max: 120, targetLabel: "of 120" });
    expect(plain.series).toHaveLength(1);
    expect(plain.series[0].detail.formatter(30)).toBe("{value|30}\n{target|of 120}");
    expect(plain.series[0].detail.rich.target).toEqual({ fontSize: 12, color: "#555555", lineHeight: 16 });
    const banded = opt("gauge", [{ key: "total", value: 100 }], { max: 120, thresholds: [60, 100] });
    expect(banded.series[1].axisLine.lineStyle.color).toEqual([
      [0.5, STATUS_COLORS.error],
      [100 / 120, STATUS_COLORS.warning],
      [1, STATUS_COLORS.success],
    ]);
    // On the good edge: the band above.
    expect(banded.series[0].progress.itemStyle.color).toBe(STATUS_COLORS.success);
  });

  it("never says 'of N' on a % gauge, and lets a formatter carry the unit", () => {
    const s = opt("gauge", [{ key: "total", value: 50 }], {
      unit: "%",
      targetLabel: "of 100",
      valueFormatter: (v) => `${v} pct`,
    }).series[0];
    expect(s.detail.formatter(50)).toBe("{value|50 pct}");
    expect(s.progress.itemStyle.color).toBe(STATUS_COLORS.warning);
  });

  it("scales: 100 for %, else the target, else a nice ceiling", () => {
    expect(gaugeScale(420, { unit: "%", max: 10 })).toBe(100);
    expect(gaugeScale(42, { max: 60 })).toBe(60);
    expect(gaugeScale(42, { max: 0 })).toBe(50);
    expect(gaugeScale(42, {})).toBe(50);
  });

  it("ignores thresholds that are not two ascending numbers within the scale", () => {
    expect(DEFAULT_GAUGE_THRESHOLDS).toEqual([50, 80]);
    expect(gaugeBands(100, {})).toBeNull();
    expect(gaugeBands(100, { unit: "%" })).toHaveLength(3);
    expect(gaugeBands(100, { thresholds: [80, 50] })).toBeNull();
    expect(gaugeBands(100, { thresholds: [50, 50] })).toBeNull();
    expect(gaugeBands(100, { thresholds: [-1, 50] })).toBeNull();
    expect(gaugeBands(100, { thresholds: [50, 101] })).toBeNull();
    expect(gaugeBands(100, { thresholds: [Number.NaN, 50] })).toBeNull();
    expect(gaugeBands(100, { thresholds: [0, 100] })).toEqual([
      [0, STATUS_COLORS.error],
      [100, STATUS_COLORS.warning],
      [100, STATUS_COLORS.success],
    ]);
    expect(gaugeBands(100, { thresholds: [10] as unknown as [number, number] })).toBeNull();
  });

  it("picks the band a value is in, an edge belonging to the band above", () => {
    const bands = gaugeBands(100, { thresholds: [50, 80] })!;
    expect(bandColor(49.9, bands)).toBe(STATUS_COLORS.error);
    expect(bandColor(50, bands)).toBe(STATUS_COLORS.warning);
    expect(bandColor(79, bands)).toBe(STATUS_COLORS.warning);
    expect(bandColor(80, bands)).toBe(STATUS_COLORS.success);
    expect(bandColor(150, bands)).toBe(STATUS_COLORS.success);
  });
});

describe("heatmap", () => {
  const CELLS: DashboardQueryRow[] = [
    { x: "A", y: "p", value: 1 },
    { x: "B", y: "p", value: 4 },
    { x: "A", y: "q", value: 2 },
  ];

  it("indexes cells on two category axes with a sequential ramp", () => {
    const o = opt("heatmap", CELLS, { labels2: (k) => `Y:${k}` });
    expect(o.xAxis.data).toEqual(["L:A", "L:B"]);
    expect(o.yAxis.data).toEqual(["Y:p", "Y:q"]);
    expect(o.series[0].data).toEqual([
      [0, 0, 1],
      [1, 0, 4],
      [0, 1, 2],
    ]);
    expect(o.series[0].label.show).toBe(false);
    expect(o.visualMap.max).toBe(4);
    expect(o.visualMap.inRange.color).toEqual([...CHART_SEQUENTIAL.light]);
    expect(o.tooltip.formatter({ value: [1, 0, 4] })).toBe("L:B · Y:p: 4");
  });

  it("names a cell outside the axes by the empty key", () => {
    const o = opt("heatmap", CELLS, { labels: (k) => `L:${k}<`, labels2: (k) => `Y:${k}<` });
    expect(o.tooltip.formatter({ value: [9, 9, 4] })).toBe("L:&lt; · Y:&lt;: 4");
  });

  it("escapes the axis labels in its HTML tooltip", () => {
    const o = opt("heatmap", CELLS, { labels: (k) => `<b>${k}`, labels2: (k) => `"${k}"&` });
    expect(o.tooltip.formatter({ value: [1, 0, 4] })).toBe("&lt;b&gt;B · &quot;p&quot;&amp;: 4");
  });

  it("keeps a usable scale with no cells", () => {
    const o = opt("heatmap", []);
    expect(o.visualMap.max).toBe(1);
    expect(o.series[0].data).toEqual([]);
  });
});

describe("treemap", () => {
  it("tiles the non-empty categories in their colours", () => {
    const s = opt("treemap").series[0];
    expect(s.type).toBe("treemap");
    expect(s.data).toEqual([
      { value: 3, key: "A", name: "L:A", itemStyle: { color: "#aa0000" } },
      { value: 5, key: "C", name: "L:C", itemStyle: { color: "#0000cc" } },
    ]);
    expect(s.breadcrumb.show).toBe(false);
    expect(s.roam).toBe(false);
  });
});

describe("treemap of cards", () => {
  it("names each tile through the labels — a card's name, not its id — and drills by its key", () => {
    const names: Record<string, string> = { id1: "CRM", id2: "ERP" };
    const o = buildOption(
      "treemap",
      [
        { key: "id1", value: 1200 },
        { key: "id2", value: 800 },
        { key: OTHER_KEY, value: 50 },
      ],
      ctx({ labels: (k) => (k === OTHER_KEY ? "Other" : (names[k] ?? k)), colors: () => "#123456" }),
    ) as any;
    const s = o.series[0];
    expect(s.data.map((d: any) => [d.key, d.name, d.value])).toEqual([
      ["id1", "CRM", 1200],
      ["id2", "ERP", 800],
      [OTHER_KEY, "Other", 50],
    ]);
    expect(s.label.show).toBe(true);
    expect(s.data.every((d: any) => d.itemStyle.color === "#123456")).toBe(true);
  });
});

describe("sankey", () => {
  const FLOWS: DashboardQueryRow[] = [
    { source: "A", target: "B", value: 2 },
    { source: "A", target: "A", value: 1 },
    { source: "C", target: "B", value: 0 },
  ];

  it("keeps sources and targets apart so a self-relation does not loop", () => {
    const o = opt("sankey", FLOWS);
    const s = o.series[0];
    expect(s.data.map((n: any) => n.name)).toEqual(["s:A", "t:B", "t:A"]);
    expect(s.data.map((n: any) => n.itemStyle.color)).toEqual(["#aa0000", "#00bb00", "#aa0000"]);
    expect(s.links).toEqual([
      { source: "s:A", target: "t:B", value: 2 },
      { source: "s:A", target: "t:A", value: 1 },
    ]);
    expect(s.label.formatter({ name: "t:B" })).toBe("L:B");
    expect(o.tooltip.formatter({ dataType: "edge", value: 2, data: { source: "s:A", target: "t:B" } })).toBe(
      "L:A → L:B: 2",
    );
    expect(o.tooltip.formatter({ dataType: "node", name: "s:A", value: 3 })).toBe("L:A: 3");
  });

  it("names an edge or node it does not know by nothing at all", () => {
    const o = opt("sankey", FLOWS);
    expect(o.tooltip.formatter({ dataType: "edge", value: 1, data: {} })).toBe(" → : 1");
    expect(o.tooltip.formatter({ dataType: "edge", value: 1, data: { source: "s:A" } })).toBe("L:A → : 1");
    expect(o.tooltip.formatter({ dataType: "node", value: 3 })).toBe(": 3");
    expect(o.tooltip.formatter({ dataType: "node", name: "x:nope", value: 3 })).toBe(": 3");
  });

  it("escapes the names in its HTML tooltip", () => {
    const o = opt("sankey", FLOWS, { labels: (k) => `<img src=x onerror=${k}>` });
    expect(o.tooltip.formatter({ dataType: "edge", value: 2, data: { source: "s:A", target: "t:B" } })).toBe(
      "&lt;img src=x onerror=A&gt; → &lt;img src=x onerror=B&gt;: 2",
    );
    expect(o.tooltip.formatter({ dataType: "node", name: "t:B", value: 3 })).toBe(
      "&lt;img src=x onerror=B&gt;: 3",
    );
  });

  it("names and colours each side through its own resolver, and tells the sides apart for a click", () => {
    const o = opt("sankey", FLOWS, {
      labels2: (k) => `T:${k}`,
      colors2: (k, i) => `target-${k}-${i}`,
    });
    const s = o.series[0];
    expect(s.data.map((n: any) => n.itemStyle.color)).toEqual(["#aa0000", "target-B-0", "target-A-1"]);
    expect(s.data.map((n: any) => [n.key, n.side])).toEqual([
      ["A", "source"],
      ["B", "target"],
      ["A", "target"],
    ]);
    expect(s.label.formatter({ name: "t:A" })).toBe("T:A");
    expect(s.label.formatter({ name: "s:A" })).toBe("L:A");
  });

  it("keeps room right of the last column for the longest target name, ellipsising past it", () => {
    const o = opt("sankey", FLOWS, { labels2: (k) => (k === "B" ? "x".repeat(20) : "y") });
    const s = o.series[0];
    const inset = 20 * 6.6 + 12;
    expect(s.right).toBeCloseTo(inset);
    expect(s.left).toBe(8);
    const targets = s.data.filter((n: any) => n.side === "target");
    expect(targets.map((n: any) => n.label)).toEqual([
      { width: inset - 10, overflow: "truncate" },
      { width: inset - 10, overflow: "truncate" },
    ]);
    expect(s.data.find((n: any) => n.side === "source").label).toBeUndefined();
  });

  it("sizes the inset from the label length, within its bounds", () => {
    expect(sankeyInset([])).toBe(SANKEY_INSET_MIN);
    expect(sankeyInset(["a"])).toBe(SANKEY_INSET_MIN);
    expect(sankeyInset(["ab"])).toBeCloseTo(2 * 6.6 + 12);
    expect(sankeyInset(["abc", "abcdefghij"])).toBeCloseTo(10 * 6.6 + 12);
    expect(sankeyInset(["x".repeat(26)])).toBe(SANKEY_INSET_MAX);
    expect(sankeyInset(["x".repeat(25)])).toBeCloseTo(25 * 6.6 + 12);
    expect(sankeyInset(["x".repeat(24)])).toBeCloseTo(24 * 6.6 + 12);
    expect(SANKEY_INSET_MIN).toBe(24);
    expect(SANKEY_INSET_MAX).toBe(180);
  });

  it("points the tooltip arrow the reading way in RTL", () => {
    const o = opt("sankey", FLOWS, { isRtl: true });
    expect(o.tooltip.formatter({ dataType: "edge", value: 2, data: { source: "s:A", target: "t:B" } })).toBe(
      "L:A ← L:B: 2",
    );
  });
});

describe("stacked columns", () => {
  const CELLS: DashboardQueryRow[] = [
    { x: "A", y: "active", value: 2 },
    { x: "A", y: "plan", value: 1 },
    { x: "C", y: "active", value: 4 },
  ];
  const stacked = (c: Partial<BuildContext> = {}) =>
    opt("stacked_column", CELLS, { labels2: (k) => `Y:${k}`, colors2: (k) => `c2-${k}`, ...c });

  it("draws one stacked series per second-dimension key over the first dimension's keys, in row order", () => {
    const o = stacked();
    expect(o.xAxis.data).toEqual(["L:A", "L:C"]);
    expect(o.series).toHaveLength(2);
    expect(o.series.map((x: any) => x.name)).toEqual(["Y:active", "Y:plan"]);
    expect(o.series.every((x: any) => x.stack === "total" && x.type === "bar")).toBe(true);
    expect(o.series[0].data.map((d: any) => d.value)).toEqual([2, 4]);
    // A missing cell is a zero, not a gap.
    expect(o.series[1].data.map((d: any) => d.value)).toEqual([1, 0]);
    expect(o.series[0].data[1]).toMatchObject({ key: "C", key2: "active" });
    expect(o.series.map((x: any) => x.itemStyle.color)).toEqual(["c2-active", "c2-plan"]);
    // Only the top segment gets the rounded data end.
    expect(o.series[0].itemStyle.borderRadius).toBe(0);
    expect(o.series[1].itemStyle.borderRadius).toEqual([4, 4, 0, 0]);
  });

  it("carries a legend, since colour names the series", () => {
    const o = stacked();
    expect(o.legend.data).toEqual(["Y:active", "Y:plan"]);
    expect(o.tooltip.trigger).toBe("axis");
  });

  it("mirrors in RTL and falls back to the first resolver", () => {
    const o = opt("stacked_column", CELLS, { isRtl: true });
    expect(o.xAxis.inverse).toBe(true);
    expect(o.yAxis.position).toBe("right");
    expect(o.series[0].name).toBe("L:active");
    expect(o.series[0].itemStyle.color).toBe("slot0");
  });
});

describe("foldGrid", () => {
  const GRID = [
    { x: "a", y: "p", value: 1 },
    { x: "b", y: "p", value: 5 },
    { x: "b", y: "q", value: 1 },
    { x: "c", y: "p", value: 3 },
    { x: "d", y: "q", value: 2 },
  ];

  it("folds the x categories past max into Other, per second key, keeping the largest", () => {
    expect(foldGrid(GRID, 3)).toEqual([
      { x: "b", y: "p", value: 5 },
      { x: "b", y: "q", value: 1 },
      { x: "c", y: "p", value: 3 },
      { x: OTHER_KEY, y: "p", value: 1 },
      { x: OTHER_KEY, y: "q", value: 2 },
    ]);
  });

  it("leaves a grid within max alone and does not mutate its input", () => {
    const copy = structuredClone(GRID);
    expect(foldGrid(GRID, 4)).toBe(GRID);
    expect(foldGrid(GRID)).toBe(GRID);
    expect(foldGrid(GRID, 0)).toBe(GRID);
    foldGrid(GRID, 2);
    expect(GRID).toEqual(copy);
  });

  it("keeps the largest columns whole and drops the rest for averages", () => {
    expect(foldGrid(GRID, 2, "drop")).toEqual([
      { x: "b", y: "p", value: 5 },
      { x: "b", y: "q", value: 1 },
      { x: "c", y: "p", value: 3 },
    ]);
  });

  it("names the folded column Other through the labels", () => {
    const o = opt("stacked_column", foldGrid(GRID, 2), { labels: (k) => (k === OTHER_KEY ? "Other" : k) });
    expect(o.xAxis.data).toEqual(["b", "Other"]);
  });
});

describe("foldRows", () => {
  it("keeps the order and folds the tail, an already-folded row included", () => {
    const rows = [
      { key: "x", value: 1 },
      { key: OTHER_KEY, value: 4 },
      { key: "y", value: 9 },
      { key: "z", value: 2 },
    ];
    expect(foldRows(rows, 3)).toEqual([
      { key: "x", value: 1 },
      { key: OTHER_KEY, value: 15 },
    ]);
    expect(foldRows(rows, 4)).toBe(rows);
    expect(foldRows(rows)).toBe(rows);
  });

  it("drops the tail of averages and shares instead of adding them up", () => {
    const rows = [
      { key: "x", value: 1 },
      { key: "y", value: 9 },
      { key: OTHER_KEY, value: 4 },
      { key: "z", value: 2 },
    ];
    expect(foldRows(rows, 2, "drop")).toEqual([
      { key: "x", value: 1 },
      { key: "y", value: 9 },
    ]);
    expect(foldModeOf("avg")).toBe("drop");
    expect(foldModeOf("share")).toBe("drop");
    expect(foldModeOf("sum")).toBe("sum");
    expect(foldModeOf(undefined)).toBe("sum");
  });

  it("never folds the no-related-card row of a related grouping", () => {
    const rows = [
      { key: "none", value: 1 },
      { key: "c1", value: 9 },
      { key: "c2", value: 5 },
      { key: "c3", value: 2 },
    ];
    expect(orderRows("related:r", rows, 3)).toEqual([
      { key: "c1", value: 9 },
      { key: OTHER_KEY, value: 7 },
      { key: "none", value: 1 },
    ]);
    // Other dimensions fold it like any key.
    expect(orderRows("type", rows, 2).map((r) => r.key)).toEqual(["c1", OTHER_KEY]);
  });
});

describe("sparkline", () => {
  const POINTS = [
    { date: "2026-10-01", value: 3 },
    { date: "2026-10-02", value: 5 },
  ];

  it("is one line with a faint area and nothing else to read", () => {
    const o = buildSparkline(POINTS, { theme: chrome, isRtl: false }) as any;
    // A line needs a cartesian grid; its axes exist only to carry it and are hidden.
    expect(o.xAxis.show).toBe(false);
    expect(o.yAxis.show).toBe(false);
    expect(o.legend).toBeUndefined();
    expect(o.tooltip).toBeUndefined();
    expect(o.series).toHaveLength(1);
    expect(o.series[0]).toMatchObject({ type: "line", symbol: "none", data: [3, 5] });
    expect(o.series[0].lineStyle.color).toBe(CHART_CATEGORICAL.light[0]);
    expect(o.series[0].areaStyle.opacity).toBeLessThan(0.3);
    expect(o.xAxis.data).toEqual(["2026-10-01", "2026-10-02"]);
  });

  it("runs right to left in RTL and takes a series colour", () => {
    const o = buildSparkline(POINTS, { theme: chrome, isRtl: true, seriesColor: "#123456" }) as any;
    expect(o.xAxis.inverse).toBe(true);
    expect(o.series[0].lineStyle.color).toBe("#123456");
  });
});

describe("empty rows", () => {
  it("builds an empty but valid option for every kind", () => {
    for (const kind of ["bar", "column", "line", "pie", "donut", "treemap", "sankey"] as const) {
      const o = opt(kind, []);
      expect(o.series).toHaveLength(1);
      expect(o.series[0].data).toEqual([]);
    }
  });
});

describe("hasDrawableRows", () => {
  it("knows what each kind needs", () => {
    expect(hasDrawableRows("bar", [])).toBe(false);
    expect(hasDrawableRows("column", [{ key: "a", value: 0 }])).toBe(true);
    expect(hasDrawableRows("pie", [{ key: "a", value: 0 }])).toBe(false);
    expect(hasDrawableRows("donut", [{ key: "a", value: 1 }])).toBe(true);
    expect(hasDrawableRows("treemap", [{ key: "a", value: 0 }])).toBe(false);
    expect(hasDrawableRows("gauge", [])).toBe(true);
    expect(hasDrawableRows("heatmap", [])).toBe(false);
    expect(hasDrawableRows("heatmap", [{ x: "a", y: "b", value: 0 }])).toBe(true);
    expect(hasDrawableRows("sankey", [{ source: "a", target: "b", value: 0 }])).toBe(false);
    expect(hasDrawableRows("sankey", [{ source: "a", target: "b", value: 1 }])).toBe(true);
    expect(hasDrawableRows("stacked_column", [{ x: "a", y: "b", value: 0 }])).toBe(false);
    expect(hasDrawableRows("stacked_column", [{ x: "a", y: "b", value: 2 }])).toBe(true);
    expect(hasDrawableRows("stacked_column", [{ key: "a", value: 2 }])).toBe(false);
  });
});

describe("orderRows — new dimensions", () => {
  it("shows the three EOL buckets and both stakeholder answers in a fixed order, zeros included", () => {
    expect(orderRows("eol_coverage", [{ key: "missing", value: 4 }]).map((r) => r.key)).toEqual([
      "linked",
      "manual",
      "missing",
    ]);
    expect(orderRows("stakeholders", [{ key: "false", value: 4 }])).toEqual([
      { key: "true", value: 0 },
      { key: "false", value: 4 },
    ]);
  });

  it("runs lifecycle months oldest first", () => {
    expect(
      orderRows("phase_month:active", [
        { key: "2026-12", value: 1 },
        { key: "2026-01", value: 9 },
      ]).map((r) => r.key),
    ).toEqual(["2026-01", "2026-12"]);
  });

  it("keeps a row the server folded last", () => {
    expect(
      orderRows("related:r", [
        { key: OTHER_KEY, value: 50 },
        { key: "c1", value: 3 },
        { key: "c2", value: 7 },
      ]).map((r) => r.key),
    ).toEqual(["c2", "c1", OTHER_KEY]);
  });
});

describe("orderRows", () => {
  it("shows every lifecycle phase in life order, zeros included", () => {
    expect(orderRows("lifecycle_phase", [{ key: "active", value: 4 }, { key: "plan", value: 1 }])).toEqual([
      { key: "plan", value: 1 },
      { key: "phaseIn", value: 0 },
      { key: "active", value: 4 },
      { key: "phaseOut", value: 0 },
      { key: "endOfLife", value: 0 },
      { key: "none", value: 0 },
    ]);
  });

  it("shows the four completion buckets in order", () => {
    expect(orderRows("data_quality_bucket", [{ key: "75-100", value: 2 }]).map((r) => r.key)).toEqual([
      "0-25",
      "25-50",
      "50-75",
      "75-100",
    ]);
  });

  it("orders approval statuses by workflow without inventing missing ones", () => {
    expect(
      orderRows("approval_status", [
        { key: "REJECTED", value: 1 },
        { key: "CUSTOM", value: 9 },
        { key: "DRAFT", value: 2 },
      ]).map((r) => r.key),
    ).toEqual(["DRAFT", "REJECTED", "CUSTOM"]);
  });

  it("runs months oldest first", () => {
    expect(
      orderRows("created_month", [
        { key: "2026-03", value: 1 },
        { key: "2025-12", value: 1 },
        { key: "2026-01", value: 1 },
      ]).map((r) => r.key),
    ).toEqual(["2025-12", "2026-01", "2026-03"]);
    expect(
      orderRows("date", [
        { key: "2026-10-02", value: 1 },
        { key: "2026-10-01", value: 9 },
      ]).map((r) => r.key),
    ).toEqual(["2026-10-01", "2026-10-02"]);
  });

  it("runs nominal dimensions largest first, ties by key", () => {
    expect(
      orderRows("type", [
        { key: "b", value: 2 },
        { key: "a", value: 2 },
        { key: "c", value: 5 },
      ]).map((r) => r.key),
    ).toEqual(["c", "a", "b"]);
  });

  it("folds the tail into Other past max", () => {
    const rows = [5, 4, 3, 2, 1].map((v, i) => ({ key: `k${i}`, value: v }));
    expect(orderRows("type", rows, 3)).toEqual([
      { key: "k0", value: 5 },
      { key: "k1", value: 4 },
      { key: OTHER_KEY, value: 6 },
    ]);
    expect(orderRows("type", rows, 5)).toHaveLength(5);
    expect(orderRows("type", rows, 0)).toHaveLength(5);
  });
});

describe("helpers", () => {
  it("niceMax rounds up to 1, 2, 2.5, 5 or 10 times a power of ten", () => {
    expect(niceMax(0)).toBe(1);
    expect(niceMax(-3)).toBe(1);
    expect(niceMax(7)).toBe(10);
    expect(niceMax(42)).toBe(50);
    expect(niceMax(120)).toBe(200);
    expect(niceMax(240)).toBe(250);
    expect(niceMax(100)).toBe(100);
  });

  it("defaultValueFormatter prints integers bare and others to one decimal", () => {
    expect(defaultValueFormatter(3)).toBe("3");
    expect(defaultValueFormatter(3.14159)).toBe("3.1");
    expect(defaultValueFormatter(Number.NaN)).toBe("0");
  });

  it("the chrome takes the mode's categorical hues in fixed order", () => {
    expect(chrome.categorical).toBe(CHART_CATEGORICAL.light);
  });
});

describe("column labels", () => {
  it("keeps one line per label by default, truncated at 96 px and thinned where they overlap", () => {
    expect(opt("column").xAxis.axisLabel).toEqual({
      color: chrome.textSecondary,
      fontSize: 12,
      interval: 0,
      hideOverlap: true,
      width: 96,
      overflow: "truncate",
    });
  });

  it("wraps every label at a space within `wrapLabelsAt`, none thinned, the grid as before", () => {
    const o = opt("column", ROWS, { wrapLabelsAt: 64 });
    expect(o.xAxis.axisLabel).toEqual({
      color: chrome.textSecondary,
      fontSize: 12,
      interval: 0,
      hideOverlap: false,
      overflow: "truncate",
      width: 64,
      lineHeight: 14,
      formatter: expect.any(Function),
    });
    expect(o.xAxis.axisLabel.formatter("Partially Automated")).toBe("Partially\nAutomated");
    expect(o.grid).toEqual(opt("column").grid);
  });

  it("wraps column labels only: the other category axes keep their own label rules", () => {
    expect(opt("bar", ROWS, { wrapLabelsAt: 64 }).yAxis.axisLabel).not.toHaveProperty("formatter");
    expect(opt("line", ROWS, { wrapLabelsAt: 64 }).xAxis.axisLabel).not.toHaveProperty("formatter");
  });
});

describe("stacked bars", () => {
  const GRID: DashboardQueryRow[] = [
    { x: "A", y: "active", value: 2 },
    { x: "A", y: "plan", value: 1 },
    { x: "C", y: "active", value: 4 },
  ];
  const stacked = (c: Partial<BuildContext> = {}) =>
    opt("stacked_bar", GRID, { labels2: (k) => `Y:${k}`, colors2: (k) => `c2-${k}`, ...c });

  it("stacks one horizontal series per second-dimension key, categories down the y axis, first at the top", () => {
    const o = stacked();
    expect(o.yAxis).toMatchObject({ type: "category", inverse: true, position: "left", data: ["L:A", "L:C"] });
    expect(o.yAxis.axisLabel).toMatchObject({ width: 150, overflow: "truncate" });
    expect(o.xAxis).toMatchObject({ type: "value", inverse: false, minInterval: 1 });
    expect(o.series.map((x: any) => x.name)).toEqual(["Y:active", "Y:plan"]);
    expect(o.series.every((x: any) => x.stack === "total" && x.type === "bar")).toBe(true);
    expect(o.series[0].barMaxWidth).toBe(BAR_MAX_THICKNESS);
    expect(o.series[0].data.map((d: any) => d.value)).toEqual([2, 4]);
    expect(o.series[1].data.map((d: any) => d.value)).toEqual([1, 0]);
    expect(o.series[1].data[0]).toEqual({ value: 1, key: "A", key2: "plan" });
    expect(o.series.map((x: any) => x.itemStyle.color)).toEqual(["c2-active", "c2-plan"]);
    expect(o.series[0].itemStyle).toMatchObject({ borderColor: chrome.surface, borderWidth: 1, borderRadius: 0 });
    // The last segment ends rounded, on the right.
    expect(o.series[1].itemStyle.borderRadius).toEqual([0, 4, 4, 0]);
    expect(o.legend.data).toEqual(["Y:active", "Y:plan"]);
    expect(o.grid).toMatchObject({ top: 8, bottom: 40 });
    expect(o.tooltip.trigger).toBe("axis");
    expect(o.series[0].cursor).toBe("default");
    expect(stacked({ cursor: "pointer" }).series[0].cursor).toBe("pointer");
  });

  it("mirrors in RTL and falls back to the first resolver", () => {
    const o = opt("stacked_bar", GRID, { isRtl: true });
    expect(o.xAxis.inverse).toBe(true);
    expect(o.yAxis.position).toBe("right");
    expect(o.yAxis.inverse).toBe(true);
    expect(o.series[1].itemStyle.borderRadius).toEqual([4, 0, 0, 4]);
    expect(o.series[0].name).toBe("L:active");
    expect(o.series[0].itemStyle.color).toBe("slot0");
  });

  it("prints each segment's figure inside it, and nothing on an empty one", () => {
    const o = stacked({ showValues: true, valueFormatter: (v) => `${v}€` });
    expect(o.series[0].label).toMatchObject({ show: true, position: "inside", color: chrome.surface });
    expect(o.series[0].labelLayout).toEqual({ hideOverlap: true });
    expect(o.series[0].label.formatter({ value: 0 })).toBe("");
    expect(o.series[0].label.formatter({})).toBe("");
    expect(o.series[0].label.formatter({ value: 4 })).toBe("4€");
    expect(stacked().series[0].label).toBeUndefined();
  });
});

describe("area", () => {
  it("is the line with a faint fill in its own hue", () => {
    const o = opt("area", ROWS, { seriesColor: "#2a78d6" });
    const line = opt("line", ROWS, { seriesColor: "#2a78d6" });
    expect(o.series[0].areaStyle).toEqual({ color: "#2a78d6", opacity: AREA_OPACITY });
    expect(AREA_OPACITY).toBe(0.12);
    const { areaStyle: _fill, ...rest } = o.series[0];
    expect(shape(rest)).toEqual(shape(line.series[0]));
    expect(shape({ ...o, series: [] })).toEqual(shape({ ...line, series: [] }));
  });

  it("mirrors in RTL like the line", () => {
    const o = opt("area", ROWS, { isRtl: true });
    expect(o.xAxis.inverse).toBe(true);
    expect(o.yAxis.position).toBe("right");
    expect(o.series[0].areaStyle.color).toBe(chrome.categorical[0]);
  });
});

describe("radar", () => {
  const GRID: DashboardQueryRow[] = [
    { x: "A", y: "P", value: 1 },
    { x: "B", y: "P", value: 2 },
    { x: "C", y: "P", value: 3 },
    { x: "A", y: "Q", value: 10 },
    { x: "C", y: "Q", value: 20 },
  ];

  it("draws one polygon over the key rows, its axes in row order on one nice scale, clockwise from the top", () => {
    const o = opt("radar", ROWS, { seriesName: "Cards", seriesColor: "#123456" });
    expect(o.radar.indicator).toEqual([
      { name: "L:A", min: 0, max: 5 },
      { name: "L:B", min: 0, max: 5 },
      { name: "L:C", min: 0, max: 5 },
    ]);
    expect(o.radar).toMatchObject({
      center: ["50%", "50%"],
      radius: "50%",
      startAngle: 90,
      clockwise: true,
      splitNumber: 4,
      shape: "polygon",
      axisNameGap: 8,
      splitArea: { show: false },
    });
    expect(o.radar.axisLine.lineStyle.color).toBe(chrome.divider);
    expect(o.radar.splitLine.lineStyle).toEqual({ color: chrome.divider, type: "dashed" });
    expect(o.radar.axisName).toMatchObject({ color: chrome.textSecondary, fontSize: 12 });
    expect(o.legend).toBeUndefined();
    const s = o.series[0];
    expect(s).toMatchObject({ type: "radar", name: "Cards", symbol: "circle", symbolSize: 6, cursor: "default" });
    expect(s.data).toEqual([
      {
        value: [3, 0, 5],
        name: "Cards",
        key: null,
        lineStyle: { width: 2, color: "#123456" },
        itemStyle: { color: "#123456", borderColor: chrome.surface, borderWidth: 1 },
        areaStyle: { color: "#123456", opacity: AREA_OPACITY },
      },
    ]);
    // Without a series name the polygon is unnamed; without a series colour it takes the first hue.
    expect(opt("radar").series[0].data[0]).toMatchObject({ name: "", lineStyle: { color: chrome.categorical[0] } });
  });

  it("runs counter-clockwise in RTL, so the axes read the reading way", () => {
    expect(opt("radar", ROWS, { isRtl: true }).radar.clockwise).toBe(false);
    expect(opt("radar", ROWS, { isRtl: true }).tooltip.extraCssText).toContain("direction: rtl");
  });

  it("puts a % measure on 0–100 and anything else on a nice ceiling over every value", () => {
    expect(opt("radar", ROWS, { unit: "%" }).radar.indicator[0].max).toBe(100);
    expect(opt("radar", [{ key: "a", value: 42 }, { key: "b", value: 7 }, { key: "c", value: 1 }]).radar.indicator[0].max).toBe(50);
    expect(opt("radar", GRID).radar.indicator.map((i: any) => i.max)).toEqual([20, 20, 20]);
    // Nothing above zero still gives a usable scale.
    expect(opt("radar", [{ key: "a", value: 0 }, { key: "b", value: 0 }, { key: "c", value: 0 }]).radar.indicator[0].max).toBe(1);
  });

  it("draws one polygon per second-dimension key, largest total first, in its own colour, with a legend", () => {
    const o = opt("radar", GRID, { labels2: (k) => `Y:${k}`, colors2: (k, i) => `c2-${k}-${i}` });
    expect(o.radar.indicator.map((i: any) => i.name)).toEqual(["L:A", "L:B", "L:C"]);
    expect(o.radar.center).toEqual(["50%", "45%"]);
    const data = o.series[0].data;
    expect(data.map((d: any) => d.name)).toEqual(["Y:Q", "Y:P"]);
    expect(data.map((d: any) => d.key)).toEqual(["Q", "P"]);
    // A missing cell is drawn at 0, but it is no value: radarSeries keeps it null.
    expect(data[0].value).toEqual([10, 0, 20]);
    expect(radarSeries(GRID, ["A", "B", "C"])).toEqual([
      { key: "Q", values: [10, null, 20] },
      { key: "P", values: [1, 2, 3] },
    ]);
    expect(data[1].value).toEqual([1, 2, 3]);
    expect(data[0].lineStyle.color).toBe("c2-Q-0");
    expect(data[1].areaStyle).toEqual({ color: "c2-P-1", opacity: AREA_OPACITY });
    expect(o.legend.data).toEqual(["Y:Q", "Y:P"]);
    // Without a second resolver the first one names and colours them.
    const plain = opt("radar", GRID).series[0].data;
    expect(plain[0].name).toBe("L:Q");
    expect(plain[0].itemStyle.color).toBe("slot0");
  });

  it("overlays at most six polygons, the largest, ties in row order", () => {
    const many: DashboardQueryRow[] = ["a", "b", "c"].flatMap((x) =>
      ["s1", "s2", "s3", "s4", "s5", "s6", "s7", "s8"].map((y, i) => ({ x, y, value: i === 7 ? 100 : i === 0 ? 0 : 5 })),
    );
    expect(RADAR_MAX_SERIES).toBe(6);
    const keys = radarSeries(many, radarAxes(many)).map((p) => p.key);
    expect(keys).toEqual(["s8", "s2", "s3", "s4", "s5", "s6"]);
    expect(opt("radar", many).series[0].data).toHaveLength(6);
  });

  it("escapes the names in its HTML tooltip and lists every axis", () => {
    const o = opt("radar", ROWS, { labels: (k) => `<b>${k}</b>`, valueFormatter: (v) => `${v}%` });
    expect(o.tooltip.trigger).toBe("item");
    expect(o.tooltip.formatter({ name: "<i>x</i>", dataIndex: 0 })).toBe(
      "&lt;i&gt;x&lt;/i&gt;<br/>&lt;b&gt;A&lt;/b&gt;: 3%<br/>&lt;b&gt;B&lt;/b&gt;: 0%<br/>&lt;b&gt;C&lt;/b&gt;: 5%",
    );
    // An unnamed polygon starts with its first axis; without an index it is the first polygon.
    expect(o.tooltip.formatter({})).toBe("&lt;b&gt;A&lt;/b&gt;: 3%<br/>&lt;b&gt;B&lt;/b&gt;: 0%<br/>&lt;b&gt;C&lt;/b&gt;: 5%");
    // An index past the polygons lists every axis as missing.
    expect(o.tooltip.formatter({ dataIndex: 9 })).toBe("&lt;b&gt;A&lt;/b&gt;: –<br/>&lt;b&gt;B&lt;/b&gt;: –<br/>&lt;b&gt;C&lt;/b&gt;: –");
  });

  it("writes a grid cell the answer does not carry as an en dash, not as a formatted 0", () => {
    const o = opt("radar", GRID, { labels2: (k) => `Y:${k}`, valueFormatter: (v) => `${v}%` });
    expect(RADAR_MISSING).toBe("\u2013");
    // Q, the larger polygon, has no B cell; P has all three.
    expect(o.tooltip.formatter({ name: "Y:Q", dataIndex: 0 })).toBe("Y:Q<br/>L:A: 10%<br/>L:B: \u2013<br/>L:C: 20%");
    expect(o.tooltip.formatter({ name: "Y:P", dataIndex: 1 })).toBe("Y:P<br/>L:A: 1%<br/>L:B: 2%<br/>L:C: 3%");
    // A real zero is still a zero.
    expect(opt("radar", ROWS).tooltip.formatter({ dataIndex: 0 })).toContain("L:B: 0");
  });

  it("leaves missing cells out of the scale and floors it below a negative value", () => {
    expect(radarScale([1, null, 3])).toEqual({ min: 0, max: 5 });
    expect(radarScale([null, null])).toEqual({ min: 0, max: 1 });
    expect(radarScale([])).toEqual({ min: 0, max: 1 });
    expect(radarScale([0, 0])).toEqual({ min: 0, max: 1 });
    expect(radarScale([-30, 12, null])).toEqual({ min: -50, max: 20 });
    expect(radarScale([-3, -7])).toEqual({ min: -10, max: 0 });
    expect(radarScale([Number.NaN, 4])).toEqual({ min: 0, max: 5 });
    // A rate stays on 0–100, whatever its values.
    expect(radarScale([-30, 240], "%")).toEqual({ min: 0, max: 100 });
    const negative = opt("radar", [{ key: "a", value: -30 }, { key: "b", value: 12 }, { key: "c", value: 4 }]);
    expect(negative.radar.indicator.map((i: any) => [i.min, i.max])).toEqual([
      [-50, 20],
      [-50, 20],
      [-50, 20],
    ]);
  });

  it("ellipsises a long axis name to its width", () => {
    const format = opt("radar").radar.axisName.formatter;
    expect(RADAR_NAME_WIDTH).toBe(96);
    expect(format("short")).toBe("short");
    expect(format("x".repeat(30))).toBe(`${"x".repeat(13)}…`);
    expect(format(undefined)).toBe("");
  });

  it("reads its axes from key rows, else from a grid's first dimension", () => {
    expect(radarAxes(ROWS)).toEqual(["A", "B", "C"]);
    expect(radarAxes(GRID)).toEqual(["A", "B", "C"]);
    expect(radarAxes([])).toEqual([]);
    expect(radarSeries(ROWS, ["A", "B", "C"])).toEqual([{ key: null, values: [3, 0, 5] }]);
  });
});

describe("drawnKind", () => {
  const keys = (n: number): DashboardQueryRow[] => Array.from({ length: n }, (_, i) => ({ key: `k${i}`, value: i + 1 }));
  const cells = (n: number): DashboardQueryRow[] =>
    Array.from({ length: n }, (_, i) => ({ x: `x${i}`, y: "P", value: i + 1 }));

  it("draws a radar of one or two axes as bars, stacked for a grid", () => {
    expect(drawnKind("radar", keys(1))).toBe("bar");
    expect(drawnKind("radar", keys(2))).toBe("bar");
    expect(drawnKind("radar", cells(1))).toBe("stacked_bar");
    expect(drawnKind("radar", cells(2))).toBe("stacked_bar");
  });

  it("keeps a radar of three or more axes, or of none, a radar", () => {
    expect(drawnKind("radar", keys(3))).toBe("radar");
    expect(drawnKind("radar", cells(3))).toBe("radar");
    expect(drawnKind("radar", [])).toBe("radar");
  });

  it("never touches another kind", () => {
    for (const kind of ["bar", "stacked_bar", "heatmap", "donut", "line"] as const) {
      expect(drawnKind(kind, keys(2))).toBe(kind);
      expect(drawnKind(kind, cells(1))).toBe(kind);
    }
  });

  it("draws the fallback's rows: the bars are drawable where the radar was not", () => {
    expect(hasDrawableRows("radar", keys(2))).toBe(false);
    expect(hasDrawableRows(drawnKind("radar", keys(2)), keys(2))).toBe(true);
    expect(hasDrawableRows(drawnKind("radar", cells(2)), cells(2))).toBe(true);
  });
});

describe("truncateName", () => {
  it("keeps a name that fits and cuts a longer one to the width with an ellipsis", () => {
    // 66 px holds ten 12 px characters.
    expect(truncateName("abcdefghij", 66)).toBe("abcdefghij");
    expect(truncateName("abcdefghijk", 66)).toBe("abcdefghi…");
    expect(truncateName("abcdefghijk", 72)).toBe("abcdefghi…");
    // Never narrower than one character.
    expect(truncateName("abc", 1)).toBe("…");
    expect(truncateName("a", 1)).toBe("a");
  });
});

describe("bubble", () => {
  const MEASURES = { x: "Cost", y: "Quality", size: "Users" };
  const bubble = (c: Partial<BuildContext> = {}, rows: DashboardQueryRow[] = POINTS) =>
    opt("bubble", rows, {
      labels: (k) => `Card ${k}`,
      labels2: (k) => `Y:${k}`,
      colors2: (k, i) => `c2-${k}-${i}`,
      measures: MEASURES,
      ...c,
    });

  it("plots each card on two value axes named after the measures", () => {
    const o = bubble();
    expect(o.xAxis).toMatchObject({
      type: "value",
      inverse: false,
      min: 0,
      max: 100,
      name: "Cost",
      nameLocation: "middle",
      nameGap: 28,
      nameTextStyle: { color: chrome.textSecondary, fontSize: 12 },
      splitLine: { show: false },
    });
    expect(o.yAxis).toMatchObject({
      type: "value",
      position: "left",
      min: 0,
      max: 100,
      name: "Quality",
      nameLocation: "middle",
      nameGap: 40,
      axisLine: { show: true, lineStyle: { color: chrome.divider } },
    });
    expect(o.grid).toMatchObject({ left: 8, right: 16, top: 16, bottom: 40, outerBoundsMode: "same", outerBoundsContain: "all" });
    expect(o.grid.containLabel).toBeUndefined();
    expect(o.series.every((s: any) => s.type === "scatter")).toBe(true);
  });

  it("colours by the colour dimension: one series per key, most cards first, with a legend", () => {
    const o = bubble();
    const colours = o.series.slice(0, -1);
    expect(colours.map((s: any) => s.name)).toEqual(["Y:P", "Y:Q"]);
    expect(colours.map((s: any) => s.itemStyle.color)).toEqual(["c2-P-0", "c2-Q-1"]);
    expect(o.series[0].itemStyle).toMatchObject({ opacity: 0.8, borderColor: chrome.surface, borderWidth: 1 });
    expect(o.legend.data).toEqual(["Y:P", "Y:Q"]);
    expect(o.series[0].data.map((d: any) => d.card)).toEqual(["c1", "c3"]);
    expect(o.series[1].data[0]).toEqual({
      value: [60, 20, 16],
      card: "c2",
      name: "Card c2",
      symbolSize: BUBBLE_MAX_SIZE,
    });
    // A card with no colour value goes under "none"; ties keep the order of first appearance.
    const mixed = bubble({}, [
      { card: "a", x: 1, y: 1, size: null, color: "P" },
      { card: "b", x: 1, y: 1, size: null, color: null },
      { card: "c", x: 1, y: 1, size: null, color: null },
    ]);
    expect(mixed.series.map((s: any) => s.name)).toEqual(["Y:none", "Y:P", undefined]);
    expect(mixed.series[0].data.map((d: any) => d.card)).toEqual(["b", "c"]);
  });

  it("without a colour dimension draws one series in the series hue, and no legend", () => {
    const plain = POINTS.map((p) => ({ ...(p as object), color: null })) as DashboardQueryRow[];
    const o = bubble({ seriesColor: "#336699", seriesName: "Cards" }, plain);
    // The bubbles, then the dividers' own series.
    expect(o.series).toHaveLength(2);
    expect(o.series[0].name).toBe("Cards");
    expect(o.series[0].itemStyle.color).toBe("#336699");
    expect(o.series[0].data).toHaveLength(3);
    expect(o.legend).toBeUndefined();
    expect(o.grid.bottom).toBe(8);
    expect(bubble({}, plain).series[0]).toMatchObject({ name: "", itemStyle: { color: chrome.categorical[0] } });
  });

  it("sizes each bubble's area in proportion to its size measure, within the bounds", () => {
    expect([BUBBLE_MIN_SIZE, BUBBLE_MAX_SIZE, BUBBLE_FIXED_SIZE]).toEqual([8, 40, 14]);
    const sizes = bubble().series.flatMap((s: any) => s.data.map((d: any) => [d.card, d.symbolSize]));
    // 4 of 16 is a quarter of the area, half the extra diameter.
    expect(Object.fromEntries(sizes)).toEqual({ c1: 24, c3: 8, c2: 40 });
    expect(bubbleSize(16, 16)).toBe(40);
    expect(bubbleSize(4, 16)).toBe(24);
    expect(bubbleSize(1, 16)).toBe(16);
    expect(bubbleSize(32, 16)).toBe(40);
    expect(bubbleSize(0, 16)).toBe(8);
    expect(bubbleSize(-3, 16)).toBe(8);
    expect(bubbleSize(5, 0)).toBe(8);
    expect(bubbleSize(null, 16)).toBe(14);
    expect(bubbleSize(undefined, 16)).toBe(14);
    expect(bubbleSize(Number.NaN, 16)).toBe(14);
  });

  it("draws every bubble one size without a size measure", () => {
    const fixed = POINTS.map((p) => ({ ...(p as object), size: null })) as DashboardQueryRow[];
    const o = bubble({ measures: { x: "Cost", y: "Quality" } }, fixed);
    expect(o.series.flatMap((s: any) => s.data.map((d: any) => d.symbolSize))).toEqual([14, 14, 14]);
  });

  it("draws a card with no size value at the smallest size when a size measure is set", () => {
    const rows = [...POINTS, { card: "c4", x: 5, y: 5, size: null, color: "P" }] as DashboardQueryRow[];
    const sizes = bubble({}, rows).series.flatMap((s: any) => s.data.map((d: any) => [d.card, d.symbolSize]));
    expect(Object.fromEntries(sizes)).toEqual({ c1: 24, c2: 40, c3: 8, c4: BUBBLE_MIN_SIZE });
    // Without a size measure every bubble is the fixed size, whatever sizes arrive.
    const plain = bubble({ measures: { x: "Cost", y: "Quality" } });
    expect(plain.series.flatMap((s: any) => s.data.map((d: any) => d.symbolSize))).toEqual([14, 14, 14]);
  });

  it("cuts the plot into quadrants with dashed dividers at each axis's midpoint", () => {
    const o = bubble();
    // The dividers are a series of their own: no data, no name, silent, last.
    const dividers = o.series.at(-1);
    expect(dividers).toEqual({
      type: "scatter",
      silent: true,
      data: [],
      markLine: {
        silent: true,
        symbol: "none",
        label: { show: false },
        lineStyle: { color: chrome.divider, type: "dashed", width: 1 },
        data: [{ xAxis: 50 }, { yAxis: 50 }],
      },
    });
    // No colour series carries them, so hiding any colour from the legend keeps them.
    expect(o.series.slice(0, -1).every((s: any) => s.markLine === undefined)).toBe(true);
    expect(o.legend.data).not.toContain(undefined);
    expect(o.legend.data).toHaveLength(o.series.length - 1);
    const pct = bubble({ measures: { ...MEASURES, xPercent: true, yPercent: true } }, [
      { card: "a", x: 3, y: 240, size: 1, color: null },
    ]);
    // An ungrouped chart has them too.
    expect(pct.legend).toBeUndefined();
    expect(pct.series).toHaveLength(2);
    expect(pct.xAxis).toMatchObject({ min: 0, max: 100 });
    expect(pct.yAxis).toMatchObject({ min: 0, max: 100 });
    expect(pct.series[1].markLine.data).toEqual([{ xAxis: 50 }, { yAxis: 50 }]);
    const wide = bubble({}, [{ card: "a", x: 120, y: 7, size: 1, color: null }]);
    expect(wide.xAxis).toMatchObject({ min: 0, max: 200 });
    expect(wide.yAxis).toMatchObject({ min: 0, max: 10 });
    expect(wide.series[1].markLine.data).toEqual([{ xAxis: 100 }, { yAxis: 5 }]);
  });

  it("ranges an axis from 0, or a nice floor below a negative value, to a nice ceiling", () => {
    expect(bubbleAxisRange([3, 42], false)).toEqual({ min: 0, max: 50, mid: 25 });
    expect(bubbleAxisRange([-30, 7], false)).toEqual({ min: -50, max: 10, mid: -20 });
    expect(bubbleAxisRange([-30, -4], false)).toEqual({ min: -50, max: 0, mid: -25 });
    expect(bubbleAxisRange([0, 0], false)).toEqual({ min: 0, max: 1, mid: 0.5 });
    expect(bubbleAxisRange([], false)).toEqual({ min: 0, max: 1, mid: 0.5 });
    expect(bubbleAxisRange([-30, 400], true)).toEqual({ min: 0, max: 100, mid: 50 });
  });

  it("names the card and its figures in an escaped tooltip", () => {
    const o = bubble({
      measures: { x: "<x>", y: "Y&", size: "\"s\"" },
      valueFormatter: (v) => `${v}€`,
    });
    expect(o.tooltip.trigger).toBe("item");
    expect(o.tooltip.formatter({ name: "<img>", value: [1, 2, 3] })).toBe(
      "<b>&lt;img&gt;</b><br/>&lt;x&gt;: 1€<br/>Y&amp;: 2€<br/>&quot;s&quot;: 3€",
    );
    // No size line without a size measure, or without a size.
    expect(o.tooltip.formatter({ name: "a", value: [1, 2, null] })).toBe("<b>a</b><br/>&lt;x&gt;: 1€<br/>Y&amp;: 2€");
    const noSize = bubble({ measures: { x: "X", y: "Y" } });
    expect(noSize.tooltip.formatter({ name: "a", value: [1, 2, 9] })).toBe("<b>a</b><br/>X: 1<br/>Y: 2");
    expect(noSize.tooltip.formatter({})).toBe("<b></b><br/>X: 0<br/>Y: 0");
  });

  it("ellipsises long axis names", () => {
    const long = "m".repeat(60);
    const o = bubble({ measures: { x: long, y: long } });
    expect(o.xAxis.name).toBe(truncateName(long, BUBBLE_X_NAME_WIDTH));
    expect(o.yAxis.name).toBe(truncateName(long, BUBBLE_Y_NAME_WIDTH));
    expect(o.xAxis.name.length).toBe(30);
    expect(o.yAxis.name.length).toBe(18);
    // Without measures the axes are unnamed.
    expect(opt("bubble", POINTS).xAxis.name).toBe("");
  });

  it("mirrors in RTL and takes the drill cursor", () => {
    const o = bubble({ isRtl: true, cursor: "pointer" });
    expect(o.xAxis.inverse).toBe(true);
    expect(o.yAxis.position).toBe("right");
    expect(o.grid).toMatchObject({ left: 16, right: 8 });
    expect(o.series[0].cursor).toBe("pointer");
    expect(bubble().series[0].cursor).toBe("default");
    expect(o.series[0].emphasis).toEqual({ focus: "series" });
  });
});

describe("row kinds", () => {
  it("never takes a bubble's point for a grid cell", () => {
    expect(isCellRow({ x: "a", y: "b", value: 1 })).toBe(true);
    expect(isCellRow({ card: "c", x: 1, y: 2, size: null, color: null })).toBe(false);
    expect(isPointRow({ card: "c", x: 1, y: 2, size: null, color: null })).toBe(true);
    expect(isPointRow({ x: "a", y: "b", value: 1 })).toBe(false);
    // A heatmap or stacked chart given points draws no cell.
    expect(opt("heatmap", POINTS).series[0].data).toEqual([]);
    expect(hasDrawableRows("stacked_bar", POINTS)).toBe(false);
  });
});

describe("hasDrawableRows — new kinds", () => {
  it("needs three axes for a radar, a cell above zero for stacked bars, a point for a bubble", () => {
    expect(RADAR_MIN_AXES).toBe(3);
    expect(hasDrawableRows("radar", ROWS)).toBe(true);
    expect(hasDrawableRows("radar", ROWS.slice(0, 2))).toBe(false);
    expect(hasDrawableRows("radar", [])).toBe(false);
    expect(
      hasDrawableRows("radar", [
        { x: "a", y: "p", value: 0 },
        { x: "b", y: "p", value: 0 },
        { x: "c", y: "p", value: 0 },
      ]),
    ).toBe(true);
    expect(hasDrawableRows("radar", [{ x: "a", y: "p", value: 1 }, { x: "b", y: "q", value: 1 }])).toBe(false);
    expect(hasDrawableRows("stacked_bar", [{ x: "a", y: "b", value: 0 }])).toBe(false);
    expect(hasDrawableRows("stacked_bar", [{ x: "a", y: "b", value: 2 }])).toBe(true);
    expect(hasDrawableRows("area", [{ key: "a", value: 0 }])).toBe(true);
    expect(hasDrawableRows("area", [])).toBe(false);
    expect(hasDrawableRows("bubble", POINTS)).toBe(true);
    expect(hasDrawableRows("bubble", [])).toBe(false);
    expect(hasDrawableRows("bubble", ROWS)).toBe(false);
  });
});

describe("calendar", () => {
  const cal = (c: Partial<BuildContext> = {}, rows: DashboardQueryRow[] = DAYS) =>
    opt("calendar", rows, { labels: (k) => `D:${k}`, seriesName: "Cards", ...c });

  it("lays one cell per day over the rows' range, sized from the container, Monday first", () => {
    const o = cal();
    expect([CALENDAR_DAY_LABEL_INSET, CALENDAR_MONTH_LABEL_INSET, CALENDAR_SCALE_INSET, CALENDAR_FIRST_DAY]).toEqual([
      40, 24, 40, 1,
    ]);
    expect(o.calendar).toMatchObject({
      range: ["2026-10-01", "2026-10-03"],
      orient: "horizontal",
      cellSize: ["auto", "auto"],
      left: 40,
      right: 8,
      top: 24,
      bottom: 40,
      splitLine: { show: false },
      yearLabel: { show: false },
      itemStyle: { color: "transparent", borderColor: chrome.surface, borderWidth: 2, borderRadius: 2 },
    });
    expect(o.calendar.dayLabel).toEqual({ color: chrome.textSecondary, fontSize: 11, firstDay: 1, position: "start" });
    expect(o.calendar.monthLabel).toEqual({ color: chrome.textSecondary, fontSize: 11 });
    // One day is its own range.
    expect(cal({}, [{ key: "2026-10-05", value: 1 }]).calendar.range).toEqual(["2026-10-05", "2026-10-05"]);
    expect(cal({}, []).calendar.range).toEqual(["", ""]);
  });

  it("puts the busy days on the ramp from 0 to the busiest, and the empty days in the divider tone", () => {
    const o = cal();
    const [empty, busy] = o.series;
    for (const s of o.series) {
      expect(s).toMatchObject({ type: "heatmap", name: "Cards", coordinateSystem: "calendar", cursor: "default" });
      expect(s.label).toEqual({ show: false });
    }
    expect(empty.data).toEqual([["2026-10-01", 0]]);
    expect(busy.data).toEqual([
      ["2026-10-02", 3],
      ["2026-10-03", 7],
    ]);
    expect(empty.itemStyle).toEqual({ borderColor: chrome.surface, borderWidth: 2, borderRadius: 2 });
    expect(busy.itemStyle).toEqual({ borderColor: chrome.surface, borderWidth: 2, borderRadius: 2 });
    expect(busy.emphasis).toEqual({ itemStyle: { borderColor: chrome.textPrimary, borderWidth: 1 } });
    expect(empty.emphasis).toBeUndefined();
    const [ramp, blank] = o.visualMap;
    expect(ramp).toEqual({
      type: "continuous",
      seriesIndex: 1,
      min: 0,
      max: 7,
      calculable: false,
      orient: "horizontal",
      left: "center",
      bottom: 0,
      itemHeight: 120,
      itemWidth: 10,
      inRange: { color: [...CHART_SEQUENTIAL.light] },
      textStyle: { color: chrome.textSecondary },
    });
    expect(blank).toEqual({ type: "piecewise", seriesIndex: 0, show: false, pieces: [{ lte: 0, color: chrome.divider }] });
    expect(o.legend).toBeUndefined();
  });

  it("keeps a usable scale when every day is empty", () => {
    const quiet = cal({}, [
      { key: "2026-10-01", value: 0 },
      { key: "2026-10-02", value: 0 },
    ]);
    expect(quiet.visualMap[0]).toMatchObject({ min: 0, max: 1 });
    expect(quiet.series[1].data).toEqual([]);
    expect(quiet.series[0].data).toHaveLength(2);
    expect(cal({}, [{ key: "2026-10-01", value: 1 }]).visualMap[0].max).toBe(1);
  });

  it("names months and weekdays in the reader's language, ellipsised", () => {
    const o = cal({
      monthName: (m) => `M${m}`,
      weekdayName: (d) => (d === 3 ? "Wednesday" : `W${d}`),
    });
    expect(o.calendar.monthLabel.nameMap).toEqual(Array.from({ length: 12 }, (_, m) => `M${m}`));
    // The weekday column widens for "Wednesday" instead of cutting it.
    expect(o.calendar.dayLabel.nameMap).toEqual(["W0", "W1", "W2", "Wednesday", "W4", "W5", "W6"]);
    expect(o.calendar.left).toBe(calendarDayLabelInset(["Wednesday"]));
    const months = cal({ monthName: () => "September-ish" }).calendar.monthLabel.nameMap;
    expect(months[0]).toBe(truncateName("September-ish", CALENDAR_MONTH_NAME_WIDTH));
    expect(months[0]).toBe("Septembe…");
  });

  it("sizes the weekday column from the names, between the floor and the cap", () => {
    expect([CALENDAR_DAY_LABEL_INSET, CALENDAR_DAY_LABEL_INSET_MAX, CALENDAR_DAY_LABEL_GAP]).toEqual([40, 80, 10]);
    // Short English names keep the floor.
    expect(calendarDayLabelInset(["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"])).toBe(40);
    expect(calendarDayLabelInset([])).toBe(40);
    // Arabic short weekday names need more: 8 letters at 6.6 px plus the gap.
    const arabic = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];
    expect(calendarDayLabelInset(arabic)).toBe(Math.ceil(8 * 6.6) + 10);
    expect(calendarDayLabelInset(arabic)).toBe(63);
    // A very long name stops at the cap.
    expect(calendarDayLabelInset(["x".repeat(40)])).toBe(80);
  });

  it("keeps room after the last column for the widest month name", () => {
    expect(CALENDAR_EDGE_INSET).toBe(8);
    expect(calendarMonthOverhang([])).toBe(8);
    expect(calendarMonthOverhang(["Jan", "Sept"])).toBe(Math.ceil(4 * 6.6));
    expect(calendarMonthOverhang(["a"])).toBe(8);
    // An ellipsised name needs only its cut length.
    expect(calendarMonthOverhang(["September-ish"])).toBe(Math.ceil("Septembe…".length * 6.6));
    const o = cal({ monthName: () => "Sept", weekdayName: () => "Mon" });
    expect(o.calendar).toMatchObject({ left: 40, right: 27 });
    // In RTL the weekday column on the right is the wider of the two.
    expect(cal({ isRtl: true, monthName: () => "Sept" }).calendar).toMatchObject({ left: 8, right: 40 });
    expect(cal({ isRtl: true, monthName: () => "x".repeat(20) }).calendar.right).toBe(60);
  });

  it("draws long weekday names whole, and ellipsises only past the cap", () => {
    const arabic = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];
    // weekdayName(0) is Sunday.
    const o = cal({ weekdayName: (d) => arabic[d] });
    expect(o.calendar.dayLabel.nameMap).toEqual(arabic);
    expect(o.calendar).toMatchObject({ left: 63, right: 8 });
    const rtl = cal({ isRtl: true, weekdayName: (d) => arabic[d] });
    expect(rtl.calendar).toMatchObject({ left: 8, right: 63 });
    expect(rtl.calendar.dayLabel.nameMap).toEqual(arabic);
    // Past the cap a name is cut to the cap less the gap; a short one stays whole.
    const long = cal({ weekdayName: (d) => (d === 0 ? "x".repeat(40) : "Mon") });
    expect(long.calendar.left).toBe(80);
    expect(long.calendar.dayLabel.nameMap[0]).toBe(truncateName("x".repeat(40), 70));
    expect(long.calendar.dayLabel.nameMap[0].endsWith("…")).toBe(true);
    expect(long.calendar.dayLabel.nameMap[1]).toBe("Mon");
    // Without weekday names nothing changes.
    const plain = cal();
    expect(plain.calendar).toMatchObject({ left: 40, right: 8 });
    expect(plain.calendar.dayLabel).not.toHaveProperty("nameMap");
  });

  it("keeps time running left to right in RTL, its weekday names on the right", () => {
    const o = cal({ isRtl: true });
    expect(o.calendar).toMatchObject({ left: 8, right: 40, range: ["2026-10-01", "2026-10-03"] });
    expect(o.calendar.dayLabel.position).toBe("end");
    expect(o.tooltip.extraCssText).toContain("direction: rtl");
  });

  it("names the day and its count in an escaped tooltip, after the series name", () => {
    const o = cal({ labels: (k) => `<${k}>`, valueFormatter: (v) => `${v} cards` });
    expect(o.tooltip.trigger).toBe("item");
    expect(o.tooltip.formatter({ seriesName: "A&B", value: ["2026-10-02", 3] })).toBe(
      "A&amp;B<br/>&lt;2026-10-02&gt;: 3 cards",
    );
    expect(o.tooltip.formatter({ value: ["2026-10-02", 0] })).toBe("&lt;2026-10-02&gt;: 0 cards");
    expect(o.tooltip.formatter({})).toBe("&lt;&gt;: 0 cards");
  });

  it("is drawable whenever it has days, even all empty", () => {
    expect(hasDrawableRows("calendar", [{ key: "2026-10-01", value: 0 }])).toBe(true);
    expect(hasDrawableRows("calendar", [])).toBe(false);
  });
});
