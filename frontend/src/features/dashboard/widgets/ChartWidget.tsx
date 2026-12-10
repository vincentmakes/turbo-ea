/**
 * The generic chart widget. It draws either a `DashboardQuery` aggregated by
 * the backend (`GET /dashboards/query`, or `/dashboards/kpi-history` for a
 * KPI's line) or one series of a module's shared report (`config.source`,
 * read through the dashboard's shared sources). Labels and colours are
 * resolved here from the metamodel, the module vocabularies and the tokens;
 * the option itself is built by the pure `buildOption`. A click on a mark
 * drills to the card, inventory or report behind it when `drill` is on.
 *
 * A sankey names each side through its own end of the relation type — the
 * two ends are different types whose fields may share a key. A bubble chart
 * reads cards on two measures (`GET /dashboards/points`) and drills to the
 * card a bubble is; a radar never drills (a click does not name an axis).
 * A map reads cards by place (`GET /dashboards/places`) on the bundled world
 * outline and drills to the card a dot holds when it holds one.
 */
import { useCallback, useMemo, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import LinearProgress from "@mui/material/LinearProgress";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import type { EChartsCoreOption } from "echarts/core";
import { useApiQuery } from "@/hooks/useApiQuery";
import { useComplianceRegulations } from "@/hooks/useComplianceRegulations";
import { useMetamodel } from "@/hooks/useMetamodel";
import { useFieldLabel, useTypeLabel } from "@/hooks/useResolveLabel";
import { fiscalYearLabel } from "@/lib/fiscalYear";
import type { DashboardKeyRow, DashboardQuery, DashboardQueryRow } from "@/types";
import EChart, { type EChartClickParams } from "@/components/charts/EChart";
import { useWorldMap } from "@/components/charts/worldMap";
import {
  buildOption,
  defaultValueFormatter,
  drawnKind,
  foldGrid,
  foldModeOf,
  foldRows,
  hasDrawableRows,
  isCellRow,
  orderRows,
  OTHER_KEY,
  type BubbleMeasures,
  type MapLabels,
} from "../charts/buildOption";
import {
  calendarMonthName,
  calendarWeekdayName,
  dimensionResolver,
  sideTypes,
  type ResolverDeps,
} from "../charts/dimensions";
import { useEChartsTheme } from "@/components/charts/echartsTheme";
import { useConfigLabels } from "../customize/sections/useConfigLabels";
import { useDashboardSource } from "../DashboardSources";
import { drillUrl } from "../dashboardQuery";
import { queryErrorMessage } from "../queryProblems";
import {
  CALENDAR_DAYS,
  OPTIONAL_SECOND_DIMENSION_KINDS,
  PART_TO_WHOLE,
  TWO_DIMENSION_KINDS,
  chartPath,
  isPercentMeasure,
  normalizeChartResult,
  normalizePlacesResult,
  readChartConfig,
  type ChartConfig,
} from "./chartConfig";
import { extractSeries, seriesLabelKey, sourceSeriesResolver } from "./sourceSeries";
import { widgetTitle, type WidgetProps } from "./widgetMeta";

export default function ChartWidget({ widget }: WidgetProps) {
  const config = useMemo(() => readChartConfig(widget.config), [widget.config]);
  if (config.source === "compliance_overview") return <ComplianceSourceChart widget={widget} config={config} />;
  if (config.source) return <SourceChart widget={widget} config={config} />;
  if (config.chart === "bubble") return <BubbleChart widget={widget} config={config} />;
  if (config.chart === "map") return <MapChart widget={widget} config={config} />;
  return <QueryChart widget={widget} config={config} />;
}

interface ChartProps extends WidgetProps {
  config: ChartConfig;
}

/** The labels and colours every resolver needs. */
function useResolverDeps(cardLabels?: Record<string, string>): ResolverDeps {
  const { t, i18n } = useTranslation("common");
  const theme = useEChartsTheme();
  const { types } = useMetamodel();
  const typeLabel = useTypeLabel();
  const inlineLabel = useFieldLabel();
  return useMemo(
    () => ({ types, t, locale: i18n.language, typeLabel, inlineLabel, categorical: theme.categorical, cardLabels }),
    [types, t, i18n.language, typeLabel, inlineLabel, theme.categorical, cardLabels],
  );
}

const percentFormatter = (v: number) => `${defaultValueFormatter(v)}%`;

/**
 * What a gauge reads against: a rate on 0–100 in `%`, or a count / sum
 * against its target ("of N"), with its bands and reading direction. Empty
 * for every other kind.
 */
function useGaugeContext(config: ChartConfig) {
  const { t } = useTranslation("common");
  const { types } = useMetamodel();
  return useMemo(() => {
    if (config.chart !== "gauge") return {};
    const percent = isPercentMeasure(config, types);
    return {
      unit: percent ? "%" : undefined,
      thresholds: config.thresholds,
      goodDirection: config.goodDirection,
      targetLabel:
        !percent && config.max !== undefined
          ? t("dashboard.config.ofTarget", { target: defaultValueFormatter(config.max) })
          : undefined,
      valueFormatter: percent ? percentFormatter : undefined,
    };
  }, [config, types, t]);
}

/** Loading, error and empty states around the chart, and the caption under it. */
function ChartBody({
  option,
  onClick,
  title,
  loading,
  error,
  drawable,
  emptyText,
  caption,
  footer,
}: {
  option: EChartsCoreOption;
  onClick?: (params: EChartClickParams) => void;
  title: string;
  loading: boolean;
  error: string | null;
  drawable: boolean;
  emptyText: string;
  caption?: string | null;
  /** Shown under the caption, and under the empty text too: what the chart could not draw. */
  footer?: ReactNode;
}) {
  if (error) {
    return (
      <Alert severity="error" variant="outlined" sx={{ py: 0 }}>
        {error}
      </Alert>
    );
  }
  if (loading) return <LinearProgress sx={{ my: 2 }} />;
  if (!drawable) {
    return (
      <>
        <Typography variant="body2" color="text.secondary">
          {emptyText}
        </Typography>
        {footer}
      </>
    );
  }
  return (
    <Box sx={{ flex: 1, minHeight: 0, height: "100%", display: "flex", flexDirection: "column" }}>
      <Box sx={{ flex: 1, minHeight: 0 }}>
        <EChart option={option} onClick={onClick} ariaLabel={title} />
      </Box>
      {caption && (
        <Typography variant="caption" color="text.secondary" data-testid="chart-caption" sx={{ display: "block", mt: 0.5 }}>
          {caption}
        </Typography>
      )}
      {footer}
    </Box>
  );
}

function QueryChart({ widget, config }: ChartProps) {
  const { t, i18n } = useTranslation("common");
  const navigate = useNavigate();
  const theme = useEChartsTheme();
  const { relationTypes, types } = useMetamodel();
  const title = widgetTitle(widget, t);
  const query = config.query;
  const isSankey = config.chart === "sankey";

  const { data: raw, loading, error } = useApiQuery<unknown>(chartPath(config));
  const result = useMemo(() => normalizeChartResult(raw, config), [raw, config]);
  const deps = useResolverDeps(result?.labels);

  // A sankey's sides are the relation type's two ends, each grouped by its
  // own dimension (`type` when none is set).
  const sides = useMemo(
    () => sideTypes(isSankey ? relationTypes.find((rt) => rt.key === query.relation_type) : null),
    [isSankey, relationTypes, query.relation_type],
  );
  const dimension = result?.dimension ?? (isSankey ? "type" : null);
  const dimension2 = result?.dimension2 ?? (isSankey ? "type" : null);
  const dim = useMemo(
    () => dimensionResolver(dimension, query, deps, isSankey ? sides.source : undefined),
    [dimension, query, deps, isSankey, sides.source],
  );
  const dim2 = useMemo(
    () => dimensionResolver(dimension2, query, deps, isSankey ? sides.target : undefined),
    [dimension2, query, deps, isSankey, sides.target],
  );

  const rows = useMemo<DashboardQueryRow[]>(() => {
    if (!result) return [];
    if (config.chart === "gauge") return [{ key: "total", value: result.total }];
    if (isSankey || config.chart === "heatmap") return result.rows;
    // Stacked columns and bars fold their categories past `max`; so does a
    // radar over two dimensions, only when the admin set one.
    const cells = result.rows.filter(isCellRow);
    if (
      TWO_DIMENSION_KINDS.includes(config.chart) ||
      (OPTIONAL_SECOND_DIMENSION_KINDS.includes(config.chart) && cells.length > 0)
    ) {
      return foldGrid(cells, config.max, foldModeOf(query.metric));
    }
    const keyed = result.rows.filter((r): r is DashboardKeyRow => "key" in r);
    // A calendar shows every day of its window, oldest first, never folded.
    if (config.chart === "calendar") return orderRows(result.dimension, keyed);
    // A part-to-whole chart without colours of its own folds past the palette.
    const max =
      config.max ??
      (PART_TO_WHOLE.includes(config.chart) && !dim.colorByCategory ? theme.categorical.length : undefined);
    return orderRows(result.dimension, keyed, max, foldModeOf(query.metric));
  }, [result, config.chart, config.max, isSankey, dim.colorByCategory, theme.categorical.length, query.metric]);

  const metric = query.metric ?? "count";
  // A radar with one or two categories is drawn as bars; it still never drills.
  const kind = useMemo(() => drawnKind(config.chart, rows), [config.chart, rows]);
  const drillable = config.drill && !["gauge", "heatmap", "radar", "calendar"].includes(config.chart);
  const locale = i18n.language;
  const calendarNames = useMemo(
    () =>
      config.chart === "calendar"
        ? {
            monthName: (m: number) => calendarMonthName(locale, m),
            weekdayName: (d: number) => calendarWeekdayName(locale, d),
          }
        : {},
    [config.chart, locale],
  );
  const gauge = useGaugeContext(config);
  // A radar's axes share one scale: 0–100 for a rate.
  const radarUnit = config.chart === "radar" && isPercentMeasure(config, types) ? "%" : undefined;
  const secondColours =
    isSankey || config.chart === "stacked_column" || config.chart === "stacked_bar" || config.chart === "radar";

  const option = useMemo(
    () =>
      buildOption(kind, rows, {
        labels: dim.label,
        labels2: dim2.label,
        colors: dim.color,
        colors2: secondColours ? dim2.color : undefined,
        colorByCategory: dim.colorByCategory,
        theme,
        isRtl: theme.isRtl,
        max: config.max,
        seriesName: metric === "count" ? t("labels.cards") : t(`dashboard.query.metric.${metric}`),
        valueFormatter: metric === "share" ? percentFormatter : undefined,
        cursor: drillable ? "pointer" : "default",
        showValues: config.showValues,
        ...(radarUnit && { unit: radarUnit }),
        ...calendarNames,
        ...gauge,
      }),
    [
      kind,
      config.max,
      config.showValues,
      rows,
      dim,
      dim2,
      secondColours,
      theme,
      metric,
      t,
      drillable,
      gauge,
      radarUnit,
      calendarNames,
    ],
  );

  const handleClick = useCallback(
    (params: EChartClickParams) => {
      if (!drillable) return;
      const data = params.data as { key?: unknown; side?: unknown } | undefined;
      const key = data?.key;
      if (typeof key !== "string" || key === OTHER_KEY) return;
      let url: string | null;
      if (isSankey) {
        // Only a node drills (a flow joins two cards, not one); each side
        // reads its own dimension inside its own card type.
        if (data?.side !== "source" && data?.side !== "target") return;
        const source = data.side === "source";
        const sideQuery: DashboardQuery = { ...query, card_type: source ? sides.source : sides.target };
        url = drillUrl(source ? dimension : dimension2, key, sideQuery);
      } else {
        url = drillUrl(result?.dimension, key, query);
      }
      if (url) navigate(url);
    },
    [drillable, isSankey, query, sides, dimension, dimension2, result?.dimension, navigate],
  );

  const fiscalLine =
    result?.fiscalYear != null
      ? t("dashboard.config.fiscalYear", {
          year: fiscalYearLabel(result.fiscalYear, result.fiscalYearStart ?? 1, t),
        })
      : null;
  // A card-keyed result keeps its largest cards: the rest are merged into
  // Other for a count or sum, and dropped for an average or share.
  const folded = result?.folded;
  const foldLine = folded
    ? t(metric === "avg" || metric === "share" ? "dashboard.chart.foldedDropped" : "dashboard.chart.folded", {
        count: folded.cards,
        top: folded.top,
      })
    : null;
  // A calendar says how many cards were updated across its window.
  const calendarLine =
    config.chart === "calendar" && result
      ? t("dashboard.chart.calendarTotal", { count: result.total, days: windowDays(raw) })
      : null;
  const caption = [fiscalLine, foldLine, calendarLine].filter(Boolean).join(" · ") || null;
  const emptyText = result?.dimension === "type" ? t("dashboard.noCardsYet") : t("emptyStates.noData");

  return (
    <ChartBody
      option={option}
      onClick={handleClick}
      title={title}
      loading={loading && !raw}
      error={error && !raw ? queryErrorMessage(error, t) : null}
      drawable={hasDrawableRows(kind, rows)}
      emptyText={emptyText}
      caption={caption}
    />
  );
}

/**
 * Cards on two measures (`GET /dashboards/points`): the X measure is the
 * query's `metric_field`, the Y and size measures the config's `y_field` /
 * `size_field`; the colour dimension is the query's `group_by_2`. Each axis is
 * named after its measure, and a click opens the card when `drill` is on.
 */
function BubbleChart({ widget, config }: ChartProps) {
  const { t } = useTranslation("common");
  const navigate = useNavigate();
  const theme = useEChartsTheme();
  const { types } = useMetamodel();
  const labels = useConfigLabels();
  const title = widgetTitle(widget, t);
  const query = config.query;

  const { data: raw, loading, error } = useApiQuery<unknown>(chartPath(config));
  const result = useMemo(() => normalizeChartResult(raw, config), [raw, config]);
  const deps = useResolverDeps(result?.labels);
  const cards = useMemo(() => dimensionResolver("card", query, deps), [query, deps]);
  const colour = useMemo(
    () => dimensionResolver(result?.dimension2 ?? null, query, deps),
    [result?.dimension2, query, deps],
  );

  const measures = useMemo<BubbleMeasures>(() => {
    const percent = (field: string | undefined) =>
      !!field && isPercentMeasure({ query: { ...query, metric: "avg", metric_field: field } }, types);
    const x = query.metric_field ?? "";
    return {
      x: x ? labels.measure(x, query.card_type) : "",
      y: config.yField ? labels.measure(config.yField, query.card_type) : "",
      size: config.sizeField ? labels.measure(config.sizeField, query.card_type) : undefined,
      xPercent: percent(x),
      yPercent: percent(config.yField),
    };
  }, [query, config.yField, config.sizeField, labels, types]);

  const rows = result?.rows ?? [];
  const drillable = config.drill;
  const typeColour = types.find((ct) => ct.key === query.card_type)?.color;
  const option = useMemo(
    () =>
      buildOption("bubble", rows, {
        labels: cards.label,
        labels2: colour.label,
        colors2: colour.color,
        theme,
        isRtl: theme.isRtl,
        seriesColor: typeColour || undefined,
        seriesName: t("labels.cards"),
        cursor: drillable ? "pointer" : "default",
        measures,
      }),
    [rows, cards, colour, theme, typeColour, t, drillable, measures],
  );

  const handleClick = useCallback(
    (params: EChartClickParams) => {
      if (!drillable) return;
      const card = (params.data as { card?: unknown } | undefined)?.card;
      if (typeof card !== "string") return;
      const url = drillUrl("card", card, query);
      if (url) navigate(url);
    },
    [drillable, query, navigate],
  );

  const fiscalLine =
    result?.fiscalYear != null
      ? t("dashboard.config.fiscalYear", {
          year: fiscalYearLabel(result.fiscalYear, result.fiscalYearStart ?? 1, t),
        })
      : null;
  // `top` keeps the largest cards; the rest are not drawn.
  const folded = result?.folded;
  const foldLine = folded
    ? t("dashboard.chart.foldedDropped", { count: folded.cards, top: folded.top })
    : null;
  const caption = [fiscalLine, foldLine].filter(Boolean).join(" · ") || null;

  return (
    <ChartBody
      option={option}
      onClick={handleClick}
      title={title}
      loading={loading && !raw}
      error={error && !raw ? queryErrorMessage(error, t) : null}
      drawable={hasDrawableRows("bubble", rows)}
      emptyText={t("dashboard.chart.noPoints")}
      caption={caption}
    />
  );
}

/**
 * A country's name in the reader's language from its ISO code. Nothing when
 * the browser has no region names, cannot read the locale or refuses the
 * code: the builder then shows the code as it came.
 */
function regionNamer(locale: string): MapLabels["region"] {
  try {
    const names = new Intl.DisplayNames([locale, "en"], { type: "region" });
    return (iso2) => {
      try {
        return names.of(iso2.toUpperCase());
      } catch {
        // A code the browser refuses has no name.
      }
    };
  } catch {
    // No region names here, or a locale the browser cannot read.
  }
}

/**
 * Cards by place (`GET /dashboards/places`) on the world outline: one dot per
 * city — or per country when a location names no city — sized by the
 * config's `size_field` summed over the cards with nothing placed beneath
 * them, else by its card count; narrowed to one card's subtree by `beneath`.
 * The cards it could not place are counted under it, the texts that failed
 * in a hover. A click on a dot holding one card opens it when `drill` is on.
 */
function MapChart({ widget, config }: ChartProps) {
  const { t, i18n } = useTranslation("common");
  const navigate = useNavigate();
  const theme = useEChartsTheme();
  const { types } = useMetamodel();
  const labels = useConfigLabels();
  const world = useWorldMap();
  const title = widgetTitle(widget, t);
  const query = config.query;

  const { data: raw, loading, error } = useApiQuery<unknown>(chartPath(config));
  const result = useMemo(() => normalizePlacesResult(raw), [raw]);
  const rows = useMemo(() => result?.rows ?? [], [result]);

  const mapLabels = useMemo<MapLabels>(
    () => ({
      cards: t("labels.cards"),
      size: config.sizeField ? labels.measure(config.sizeField, query.card_type) : undefined,
      more: (count: number) => t("dashboard.chart.moreCards", { count }),
      region: regionNamer(i18n.language),
    }),
    [t, i18n.language, config.sizeField, labels, query.card_type],
  );
  const drillable = config.drill;
  const typeColour = types.find((ct) => ct.key === query.card_type)?.color;
  const option = useMemo(
    () =>
      world.ready
        ? buildOption("map", rows, {
            // Stryker disable next-line ArrowFunction: a map names its dots itself and never calls this
            labels: (k) => k,
            theme,
            isRtl: theme.isRtl,
            seriesColor: typeColour || undefined,
            cursor: drillable ? "pointer" : "default",
            map: mapLabels,
          })
        : {},
    [world.ready, rows, theme, typeColour, drillable, mapLabels],
  );

  const handleClick = useCallback(
    (params: EChartClickParams) => {
      if (!drillable) return;
      const card = (params.data as { card?: unknown } | undefined)?.card;
      if (typeof card !== "string") return;
      const url = drillUrl("card", card, query);
      if (url) navigate(url);
    },
    [drillable, query, navigate],
  );

  const fiscalLine =
    result?.fiscalYear != null
      ? t("dashboard.config.fiscalYear", {
          year: fiscalYearLabel(result.fiscalYear, result.fiscalYearStart ?? 1, t),
        })
      : null;
  const unplaced = result?.unplaced;
  const noLocation = result?.noLocation ?? 0;
  const footer =
    (unplaced && unplaced.count > 0) || noLocation > 0 ? (
      <Box data-testid="map-unplaced" sx={{ display: "flex", flexWrap: "wrap", columnGap: 1.5 }}>
        {unplaced && unplaced.count > 0 && (
          <Tooltip
            title={
              <>
                {t("dashboard.chart.notPlacedHelp")}
                {unplaced.samples.map((text) => (
                  <Box key={text} component="span" sx={{ display: "block" }}>
                    {`• ${text}`}
                  </Box>
                ))}
              </>
            }
          >
            <Typography
              variant="caption"
              color="text.secondary"
              tabIndex={0}
              sx={{ textDecoration: "underline dotted", cursor: "help" }}
            >
              {t("dashboard.chart.notPlaced", { count: unplaced.count })}
            </Typography>
          </Tooltip>
        )}
        {noLocation > 0 && (
          <Typography variant="caption" color="text.secondary">
            {t("dashboard.chart.noLocation", { count: noLocation })}
          </Typography>
        )}
      </Box>
    ) : null;

  return (
    <ChartBody
      option={option}
      onClick={handleClick}
      title={title}
      loading={(loading && !raw) || (!world.ready && !world.error)}
      // The last answer's map is never left standing under a refusal: a
      // parent the server cannot match would read as "matched" on the old dots.
      error={error ? queryErrorMessage(error, t) : world.error ? t("dashboard.chart.mapLoadFailed") : null}
      drawable={hasDrawableRows("map", rows)}
      emptyText={t("dashboard.chart.noPlaces")}
      caption={fiscalLine}
      footer={footer}
    />
  );
}

/** The window a calendar answer covers: its `days`, else the window asked for. */
function windowDays(raw: unknown): number {
  const days = (raw as { days?: unknown } | null)?.days;
  return typeof days === "number" ? days : CALENDAR_DAYS;
}

function ComplianceSourceChart(props: ChartProps) {
  const { t } = useTranslation("admin");
  const { byKey } = useComplianceRegulations();
  // The admin-managed label first, then the built-in one, then the key —
  // the compliance scanner's own resolution.
  const regulationLabel = useCallback(
    (key: string) => byKey[key]?.label ?? t(`compliance_regulation_${key}`, { defaultValue: key }),
    [byKey, t],
  );
  return <SourceChart {...props} regulationLabel={regulationLabel} />;
}

function SourceChart({
  widget,
  config,
  regulationLabel,
}: ChartProps & { regulationLabel?: (key: string) => string }) {
  const { t } = useTranslation("common");
  const theme = useEChartsTheme();
  const title = widgetTitle(widget, t);
  const source = config.source!;
  const series = config.series ?? "";
  const { data, loading, error } = useDashboardSource(source);
  const deps = useResolverDeps();
  const gauge = useGaugeContext(config);
  const resolver = useMemo(
    () => sourceSeriesResolver(source, series, { ...deps, regulationLabel }),
    [source, series, deps, regulationLabel],
  );

  const rows = useMemo<DashboardQueryRow[]>(() => {
    const extracted = extractSeries(source, series, data);
    if (!extracted) return [];
    if (extracted.shape === "single") return [{ key: series, value: extracted.value }];
    const max =
      config.max ??
      (PART_TO_WHOLE.includes(config.chart) && !resolver.colorByCategory ? theme.categorical.length : undefined);
    return foldRows(extracted.rows, max);
  }, [source, series, data, config.max, config.chart, resolver.colorByCategory, theme.categorical.length]);

  // A radar of one or two keys is drawn as bars.
  const kind = useMemo(() => drawnKind(config.chart, rows), [config.chart, rows]);
  const option = useMemo(
    () =>
      buildOption(kind, rows, {
        labels: resolver.label,
        colors: resolver.color,
        colorByCategory: resolver.colorByCategory,
        theme,
        isRtl: theme.isRtl,
        max: config.max,
        seriesName: t(seriesLabelKey(source, series)),
        showValues: config.showValues,
        ...gauge,
      }),
    [kind, config.max, config.showValues, rows, resolver, theme, t, source, series, gauge],
  );

  return (
    <ChartBody
      option={option}
      title={title}
      loading={loading && !data}
      error={error && !data ? queryErrorMessage(error, t) : null}
      drawable={hasDrawableRows(kind, rows)}
      emptyText={t("emptyStates.noData")}
    />
  );
}
