import { useEffect, useState, useMemo, useRef, useLayoutEffect, useCallback } from "react";
import { Trans, useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { useTheme, alpha } from "@mui/material/styles";
import Box from "@mui/material/Box";
import Typography from "@mui/material/Typography";
import Paper from "@mui/material/Paper";
import Chip from "@mui/material/Chip";
import CircularProgress from "@mui/material/CircularProgress";
import Tooltip from "@mui/material/Tooltip";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
import TableSortLabel from "@mui/material/TableSortLabel";
import TextField from "@mui/material/TextField";
import MenuItem from "@mui/material/MenuItem";
import Alert from "@mui/material/Alert";
import MaterialSymbol from "@/components/MaterialSymbol";
import {
  EOL_COVERAGE_COLORS,
  LIFECYCLE_PHASE_COLORS,
  RAG_COLORS,
  STATUS_COLORS,
  brand,
} from "@/theme/tokens";
import ReportShell from "./ReportShell";
import SaveReportDialog from "./SaveReportDialog";
import ReportLegend from "./ReportLegend";
import { useMetamodel } from "@/hooks/useMetamodel";
import { useSavedReport } from "@/hooks/useSavedReport";
import { useThumbnailCapture } from "@/hooks/useThumbnailCapture";
import { useTypeLabel } from "@/hooks/useResolveLabel";
import CardDetailSidePanel from "@/components/CardDetailSidePanel";
import { api } from "@/api/client";
import { paletteInk } from "@/lib/color";
import { useReadableColor } from "@/hooks/useReadableColor";
import { toLocalDate } from "@/lib/dates";
import { eolProductLabel } from "@/lib/eolCustom";
import { useDateFormat } from "@/hooks/useDateFormat";

/* ------------------------------------------------------------------ */
/*  Types                                                              */
/* ------------------------------------------------------------------ */

interface CycleData {
  cycle?: string;
  releaseDate?: string;
  eol?: string | boolean;
  latest?: string;
  latestReleaseDate?: string;
  support?: string | boolean;
  lts?: string | boolean;
  codename?: string;
  link?: string;
}

interface AffectedApp {
  id: string;
  name: string;
  lifecycle?: Record<string, string>;
}

interface EolItem {
  id: string;
  name: string;
  type: string;
  subtype?: string;
  eol_product: string | null;
  /** A custom product\'s title; null for endoflife.date links. */
  eol_product_title?: string | null;
  eol_cycle: string | null;
  status: "eol" | "approaching" | "supported" | "unknown" | "missing";
  /** `"none"` — nothing recorded at all, neither a link nor a manual date. */
  /** `"custom"` — linked to one of the organisation's custom EOL products. */
  source: "api" | "custom" | "manual" | "none";
  cycle_data: CycleData | null;
  lifecycle?: Record<string, string>;
  affected_apps: AffectedApp[];
}

interface EolReportData {
  items: EolItem[];
  summary: {
    eol: number;
    approaching: number;
    supported: number;
    /** Applications / IT Components with no EOL information recorded. */
    missing: number;
    impacted_apps: number;
    approaching_impacted_apps: number;
    manual: number;
  };
}

/* ------------------------------------------------------------------ */
/*  Constants                                                          */
/* ------------------------------------------------------------------ */

const STATUS_CONFIG = {
  eol: { labelKey: "eol.statusEol", color: LIFECYCLE_PHASE_COLORS.endOfLife, icon: "cancel" },
  approaching: { labelKey: "eol.statusApproaching", color: LIFECYCLE_PHASE_COLORS.phaseOut, icon: "warning" },
  supported: { labelKey: "eol.statusSupported", color: LIFECYCLE_PHASE_COLORS.active, icon: "check_circle" },
  unknown: { labelKey: "eol.statusUnknown", color: STATUS_COLORS.neutral, icon: "help" },
  // Not a classification but the absence of one: nobody has recorded an end
  // of life for this card. Grey rather than red — it is a gap in the
  // inventory, not a risk anyone has established.
  missing: { labelKey: "eol.statusMissing", color: STATUS_COLORS.neutral, icon: "event_busy" },
};

/* ------------------------------------------------------------------ */
/*  Helpers                                                            */
/* ------------------------------------------------------------------ */

function parseDate(s: string | undefined | null): number | null {
  if (!s) return null;
  const d = new Date(s);
  return isNaN(d.getTime()) ? null : d.getTime();
}

/**
 * A cycle date, or the flag endoflife.date sends in its place. `true` means
 * "yes" for both fields, which is not the same answer: an EOL of `true` has
 * reached its end, a support of `true` still has support.
 */
function fmtDate(
  s: string | boolean | undefined | null,
  t: (key: string) => string,
  trueLabel: string,
  formatDate: (d: Date) => string,
): string {
  if (s === true) return trueLabel;
  if (s === false) return t("common:labels.no");
  if (!s || typeof s !== "string") return "\u2014";
  const d = toLocalDate(s);
  if (!d) return "\u2014";
  return formatDate(d);
}

/** "product cycle", or as much of it as is known ("" for a card with no EOL link). */
function productName(item: {
  eol_product: string | null;
  eol_product_title?: string | null;
  eol_cycle: string | null;
}): string {
  return [item.eol_product && eolProductLabel(item.eol_product, item.eol_product_title), item.eol_cycle]
    .filter(Boolean)
    .join(" ");
}

function daysUntil(dateStr: string | undefined | null): number | null {
  if (!dateStr || typeof dateStr !== "string") return null;
  const d = toLocalDate(dateStr);
  if (!d) return null;
  return Math.ceil((d.getTime() - Date.now()) / 86400000);
}

function countdownLabel(days: number | null, t: TFunction): string {
  if (days === null) return "";
  if (days <= 0) return t("eol.countdownDaysAgo", { count: Math.abs(days) });
  if (days < 30) return t("eol.countdownDays", { count: days });
  if (days < 365) return t("eol.countdownMonths", { count: Math.round(days / 30) });
  return t("eol.countdownYears", { count: Number((days / 365).toFixed(1)) });
}

/** Source badge for manual and custom-product items (API items carry none). */
function SourceBadge({ source }: { source: "api" | "custom" | "manual" | "none" }) {
  const { t } = useTranslation(["reports"]);
  const theme = useTheme();
  // A missing row's status chip already says everything there is to say
  // about where its data came from: nowhere.
  if (source !== "manual" && source !== "custom") return null;
  const custom = source === "custom";
  return (
    <Tooltip title={t(custom ? "eol.customTooltip" : "eol.manualTooltip")}>
      <Chip
        size="small"
        label={t(custom ? "eol.custom" : "eol.manual")}
        icon={<MaterialSymbol icon={custom ? "inventory_2" : "edit_note"} size={14} />}
        sx={{
          height: 18,
          fontSize: "0.6rem",
          fontWeight: 600,
          bgcolor: alpha(theme.palette.info.main, 0.12),
          color: paletteInk("info"),
          "& .MuiChip-icon": { color: paletteInk("info") },
        }}
      />
    </Tooltip>
  );
}

/* ------------------------------------------------------------------ */
/*  KPI Card                                                           */
/* ------------------------------------------------------------------ */

function KpiCard({
  icon,
  label,
  value,
  color,
  onClick,
}: {
  icon: string;
  label: string;
  value: number;
  color: string;
  /** When given, the tile filters the table to what it counts. */
  onClick?: () => void;
}) {
  // The tile is a faint tint of the paper, so its figure is a hue read
  // against the paper: lifted in the dark theme, where the deep ones sink.
  const accent = useReadableColor()(color);
  return (
    <Paper
      variant="outlined"
      onClick={onClick}
      sx={{
        p: 2,
        flex: "1 1 0",
        minWidth: 140,
        display: "flex",
        flexDirection: "column",
        ...(onClick ? { cursor: "pointer", "&:hover": { borderColor: color } } : {}),
        alignItems: "center",
        gap: 0.5,
        bgcolor: alpha(color, 0.08),
        borderColor: alpha(color, 0.25),
      }}
    >
      <MaterialSymbol icon={icon} size={28} color={accent} />
      <Typography variant="h4" fontWeight={800} color={accent}>
        {value}
      </Typography>
      <Typography variant="caption" color="text.secondary" fontWeight={600} textAlign="center">
        {label}
      </Typography>
    </Paper>
  );
}

/* ------------------------------------------------------------------ */
/*  Main component                                                     */
/* ------------------------------------------------------------------ */

export default function EolReport() {
  const theme = useTheme();
  const readable = useReadableColor();
  const { t } = useTranslation(["reports", "common"]);
  const { getType } = useMetamodel();
  const typeLabel = useTypeLabel();
  const saved = useSavedReport("eol");
  const { chartRef, thumbnail, captureAndSave } = useThumbnailCapture(() => saved.setSaveDialogOpen(true));
  const [data, setData] = useState<EolReportData | null>(null);
  const [view, setView] = useState<"chart" | "table">("chart");
  const [sidePanelCardId, setSidePanelCardId] = useState<string | null>(null);
  const [filterStatus, setFilterStatus] = useState("");
  const [filterType, setFilterType] = useState("");
  const [filterSource, setFilterSource] = useState("");
  const [sortK, setSortK] = useState("status");
  const [sortD, setSortD] = useState<"asc" | "desc">("asc");
  const [expandedItem, setExpandedItem] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const timelineRef = useRef<HTMLDivElement>(null);
  const { formatDate } = useDateFormat();
  const fmtEol = (s: CycleData["eol"]) => fmtDate(s, t, t("eol.yesEol"), formatDate);
  const fmtSupport = (s: CycleData["support"]) =>
    fmtDate(s, t, t("common:labels.yes"), formatDate);

  // Load saved report config
  useEffect(() => {
    const cfg = saved.consumeConfig();
    if (cfg) {
      if (cfg.view) setView(cfg.view as "chart" | "table");
      if (cfg.filterStatus) setFilterStatus(cfg.filterStatus as string);
      if (cfg.filterType) setFilterType(cfg.filterType as string);
      if (cfg.filterSource) setFilterSource(cfg.filterSource as string);
      if (cfg.sortK) setSortK(cfg.sortK as string);
      if (cfg.sortD) setSortD(cfg.sortD as "asc" | "desc");
    }
  }, [saved.loadedConfig]); // eslint-disable-line react-hooks/exhaustive-deps

  const getConfig = () => ({ view, filterStatus, filterType, filterSource, sortK, sortD });

  // Auto-persist config to localStorage
  useEffect(() => {
    saved.persistConfig(getConfig());
  }, [view, filterStatus, filterType, filterSource, sortK, sortD]); // eslint-disable-line react-hooks/exhaustive-deps

  // Reset all parameters to defaults
  const handleReset = useCallback(() => {
    saved.resetAll();
    setView("chart");
    setFilterStatus("");
    setFilterType("");
    setFilterSource("");
    setSortK("status");
    setSortD("asc");
    setExpandedItem(null);
  }, [saved]);

  useEffect(() => {
    api
      .get<EolReportData>("/reports/eol")
      .then(setData)
      .catch((err) => setLoadError(err instanceof Error ? err.message : t("common:errors.generic")));
    // Stryker disable next-line ArrayDeclaration: fetched once, on mount, by design
  }, []); // eslint-disable-line react-hooks/exhaustive-deps -- fetched once, on mount

  // The type filter offers the types the report actually holds — whichever
  // types track End of Life (each type's End of Life section toggle).
  const reportTypes = useMemo(
    () => Array.from(new Set((data?.items ?? []).map((i) => i.type))).sort(),
    [data],
  );

  // Filter items
  const filteredItems = useMemo(() => {
    if (!data) return [];
    let items = data.items;
    if (filterStatus) items = items.filter((i) => i.status === filterStatus);
    if (filterType) items = items.filter((i) => i.type === filterType);
    if (filterSource) items = items.filter((i) => i.source === filterSource);
    return items;
  }, [data, filterStatus, filterType, filterSource]);

  // Sorted items for table
  const sortedItems = useMemo(() => {
    // Same order the backend sorts by, so a table the user has not re-sorted
    // arrives in the order it was served: "missing" last, a backlog rather
    // than a risk.
    const statusOrder: Record<string, number> = {
      eol: 0,
      approaching: 1,
      unknown: 2,
      supported: 3,
      missing: 4,
    };
    return [...filteredItems].sort((a, b) => {
      const d = sortD === "asc" ? 1 : -1;
      if (sortK === "name") return a.name.localeCompare(b.name) * d;
      if (sortK === "type") return a.type.localeCompare(b.type) * d;
      if (sortK === "product") return productName(a).localeCompare(productName(b)) * d;
      if (sortK === "source") return a.source.localeCompare(b.source) * d;
      if (sortK === "status") {
        return ((statusOrder[a.status] ?? 9) - (statusOrder[b.status] ?? 9)) * d;
      }
      if (sortK === "eolDate") {
        const aDate = typeof a.cycle_data?.eol === "string" ? a.cycle_data.eol : "z";
        const bDate = typeof b.cycle_data?.eol === "string" ? b.cycle_data.eol : "z";
        return aDate.localeCompare(bDate) * d;
      }
      if (sortK === "impact") return (a.affected_apps.length - b.affected_apps.length) * d;
      return 0;
    });
  }, [filteredItems, sortK, sortD]);

  // Timeline computation
  const { totalMin, totalRange, todayPct } = useMemo(() => {
    if (!filteredItems.length) return { totalMin: 0, totalRange: 1, todayPct: 50 };
    const now = Date.now();
    const twoYearsMs = 2 * 365.25 * 86400000;
    let dMin = now - twoYearsMs;
    let dMax = now + twoYearsMs;

    for (const item of filteredItems) {
      const cd = item.cycle_data;
      if (!cd) continue;
      const rd = parseDate(cd.releaseDate);
      if (rd) dMin = Math.min(dMin, rd);
      const eolD = typeof cd.eol === "string" ? parseDate(cd.eol) : null;
      if (eolD) dMax = Math.max(dMax, eolD + 180 * 86400000); // pad 6mo after last EOL
      const supD = typeof cd.support === "string" ? parseDate(cd.support) : null;
      if (supD) dMax = Math.max(dMax, supD);
    }

    const range = dMax - dMin || 1;
    return {
      totalMin: dMin,
      totalRange: range,
      todayPct: ((now - dMin) / range) * 100,
    };
  }, [filteredItems]);

  // Year ticks
  const ticks = useMemo(() => {
    if (!totalRange) return [];
    const out: { label: string; pct: number }[] = [];
    const startYear = new Date(totalMin).getFullYear();
    const endYear = new Date(totalMin + totalRange).getFullYear();
    for (let y = startYear; y <= endYear + 1; y++) {
      const t = new Date(y, 0, 1).getTime();
      if (t >= totalMin && t <= totalMin + totalRange) {
        out.push({ label: String(y), pct: ((t - totalMin) / totalRange) * 100 });
      }
    }
    return out;
  }, [totalMin, totalRange]);

  // Scroll to center on today
  useLayoutEffect(() => {
    const el = timelineRef.current;
    if (!el || !filteredItems.length) return;
    const scrollTarget = (el.scrollWidth * todayPct) / 100 - el.clientWidth / 2;
    el.scrollLeft = Math.max(0, scrollTarget);
  }, [filteredItems.length, todayPct]);

  const printParams = useMemo(() => {
    const params: { label: string; value: string }[] = [];
    if (filterStatus) {
      const cfg = STATUS_CONFIG[filterStatus as keyof typeof STATUS_CONFIG];
      const statusLabel = cfg ? t(cfg.labelKey) : filterStatus;
      params.push({ label: t("eol.status"), value: statusLabel });
    }
    // Stryker disable next-line ConditionalExpression: the shell prints only parameters with a value
    if (filterType) params.push({ label: t("common:labels.type"), value: typeLabel(getType(filterType)) || filterType });
    if (filterSource) params.push({ label: t("eol.source"), value: filterSource === "api" ? "endoflife.date" : t("eol.manual") });
    if (view === "table") params.push({ label: t("common.view"), value: t("common.table") });
    return params;
  }, [filterStatus, filterType, filterSource, view, t, typeLabel, getType]);

  if (loadError)
    return (
      // Stryker disable next-line ObjectLiteral: spacing is presentation
      <Box sx={{ py: 4 }}>
        <Alert severity="error">{loadError}</Alert>
      </Box>
    );

  if (!data)
    return (
      <Box sx={{ display: "flex", justifyContent: "center", py: 8 }}>
        <CircularProgress />
      </Box>
    );

  const sort = (k: string) => {
    setSortD(sortK === k && sortD === "asc" ? "desc" : "asc");
    setSortK(k);
  };

  return (
    <ReportShell
      title={t("eol.title")}
      icon="update"
      iconColor={STATUS_CONFIG.eol.color}
      view={view}
      onViewChange={setView}
      chartRef={chartRef}
      onSaveReport={captureAndSave}
      savedReportName={saved.savedReportName ?? undefined}
      onResetSavedReport={saved.resetSavedReport}
      onReset={handleReset}
      printParams={printParams}
      toolbar={
        <>
          <TextField
            select
            size="small"
            label={t("eol.status")}
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value)}
            sx={{ minWidth: 160 }}
          >
            <MenuItem value="">{t("eol.allStatuses")}</MenuItem>
            {Object.entries(STATUS_CONFIG).map(([key, cfg]) => (
              <MenuItem key={key} value={key}>
                <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                  <MaterialSymbol icon={cfg.icon} size={16} color={cfg.color} />
                  {t(cfg.labelKey)}
                </Box>
              </MenuItem>
            ))}
          </TextField>
          <TextField
            select
            size="small"
            label={t("common:labels.type")}
            value={filterType}
            onChange={(e) => setFilterType(e.target.value)}
            sx={{ minWidth: 160 }}
          >
            <MenuItem value="">{t("eol.allTypes")}</MenuItem>
            {reportTypes.map((key) => (
              <MenuItem key={key} value={key}>
                {typeLabel(getType(key)) || key}
              </MenuItem>
            ))}
          </TextField>
          <TextField
            select
            size="small"
            label={t("eol.source")}
            value={filterSource}
            onChange={(e) => setFilterSource(e.target.value)}
            sx={{ minWidth: 140 }}
          >
            <MenuItem value="">{t("eol.allSources")}</MenuItem>
            <MenuItem value="api">
              <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                <MaterialSymbol icon="cloud" size={16} color={EOL_COVERAGE_COLORS.linked} />
                endoflife.date
              </Box>
            </MenuItem>
            <MenuItem value="custom">
              <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                <MaterialSymbol icon="inventory_2" size={16} color={EOL_COVERAGE_COLORS.linked} />
                {t("eol.custom")}
              </Box>
            </MenuItem>
            <MenuItem value="manual">
              <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                <MaterialSymbol icon="edit_note" size={16} color={EOL_COVERAGE_COLORS.manual} />
                {t("eol.manual")}
              </Box>
            </MenuItem>
          </TextField>
        </>
      }
      legend={
        <ReportLegend
          items={[
            ...Object.values(STATUS_CONFIG).map((s) => ({
              label: t(s.labelKey),
              color: s.color,
            })),
            { label: t("eol.manuallyMaintained"), color: EOL_COVERAGE_COLORS.manual },
          ]}
        />
      }
    >
      {/* ── Summary KPIs ── */}
      <Box sx={{ display: "flex", gap: 2, mb: 3, flexWrap: "wrap" }}>
        <KpiCard
          icon="cancel"
          label={t("eol.statusEol")}
          value={data.summary.eol}
          color={STATUS_CONFIG.eol.color}
        />
        <KpiCard
          icon="warning"
          label={t("eol.statusApproaching")}
          value={data.summary.approaching}
          color={STATUS_CONFIG.approaching.color}
        />
        <KpiCard
          icon="check_circle"
          label={t("eol.statusSupported")}
          value={data.summary.supported}
          color={STATUS_CONFIG.supported.color}
        />
        <KpiCard
          icon="apps"
          label={t("eol.impactedApps")}
          value={data.summary.impacted_apps}
          color={brand.primary}
        />
        <KpiCard
          icon="edit_note"
          label={t("eol.manuallyMaintained")}
          value={data.summary.manual}
          color={EOL_COVERAGE_COLORS.manual}
        />
        {/* The backlog: components nobody has recorded an end of life for.
            Clicking filters the table to exactly them — the question this
            report could not answer before #1065. */}
        <KpiCard
          icon="event_busy"
          label={t("eol.noEolDataKpi")}
          value={data.summary.missing}
          color={STATUS_CONFIG.missing.color}
          onClick={() =>
            setFilterStatus((current) => (current === "missing" ? "" : "missing"))
          }
        />
      </Box>

      {filteredItems.length === 0 ? (
        <Paper variant="outlined" sx={{ p: 4, textAlign: "center" }}>
          <MaterialSymbol icon="info" size={40} color={theme.palette.action.disabled} />
          <Typography color="text.secondary" sx={{ mt: 1 }}>
            {data.items.length === 0
              ? t("eol.noEolData")
              : t("eol.noFilterMatch")}
          </Typography>
        </Paper>
      ) : view === "chart" ? (
        /* ── Chart View ── */
        <Box sx={{ display: "flex", flexDirection: "column", gap: 2 }}>
          {/* EOL / approaching alert */}
          {data.summary.eol > 0 && (
            <Alert
              severity="error"
              icon={<MaterialSymbol icon="cancel" size={20} />}
            >
              <Trans
                t={t}
                i18nKey={data.summary.eol === 1 ? "eol.eolReached_one" : "eol.eolReached_other"}
                values={{ count: data.summary.eol }}
                components={{ strong: <strong /> }}
              />
              {data.summary.impacted_apps > 0 && t("eol.impacting", { count: data.summary.impacted_apps })}
            </Alert>
          )}
          {data.summary.approaching > 0 && (
            <Alert
              severity="warning"
              icon={<MaterialSymbol icon="warning" size={20} />}
            >
              <Trans
                t={t}
                i18nKey={data.summary.approaching === 1 ? "eol.approaching_one" : "eol.approaching_other"}
                values={{ count: data.summary.approaching }}
                components={{ strong: <strong /> }}
              />
              {data.summary.approaching_impacted_apps > 0 && t("eol.approachingImpacting", { count: data.summary.approaching_impacted_apps })}
            </Alert>
          )}

          {/* Timeline visualization */}
          <Paper variant="outlined" sx={{ p: 2 }}>
            <Box sx={{ display: "flex" }}>
              {/* Fixed left column: names */}
              <Box sx={{ width: 260, flexShrink: 0, pr: 1 }}>
                <Box sx={{ height: 24, mb: 1 }} />
                {filteredItems.map((item) => {
                  const cfg = STATUS_CONFIG[item.status];
                  const typeConf = getType(item.type);
                  const isExpanded = expandedItem === item.id;
                  const isManual = item.source === "manual";
                  const product = productName(item);
                  return (
                    <Box key={item.id}>
                      <Box
                        sx={{
                          display: "flex",
                          alignItems: "center",
                          gap: 0.5,
                          height: 36,
                          cursor: "pointer",
                          "&:hover": { bgcolor: "action.hover" },
                          borderRadius: 0.5,
                          px: 0.5,
                        }}
                        onClick={() =>
                          setExpandedItem(isExpanded ? null : item.id)
                        }
                      >
                        <MaterialSymbol icon={cfg.icon} size={16} color={cfg.color} />
                        {typeConf && (
                          <Box
                            sx={{
                              width: 8,
                              height: 8,
                              borderRadius: "50%",
                              bgcolor: typeConf.color,
                              flexShrink: 0,
                            }}
                          />
                        )}
                        <Tooltip title={
                          isManual
                            ? `${item.name} (${t("eol.manuallyMaintained").toLowerCase()})`
                            : product
                              ? `${item.name} (${product})`
                              : item.name
                        }>
                          <Typography
                            variant="body2"
                            noWrap
                            sx={{
                              fontWeight: item.status === "eol" ? 600 : 400,
                              flex: 1,
                              minWidth: 0,
                            }}
                          >
                            {item.name}
                          </Typography>
                        </Tooltip>
                        {(isManual || item.source === "custom") && (
                          <SourceBadge source={item.source} />
                        )}
                        {item.affected_apps.length > 0 && (
                          <Tooltip title={t("eol.impacts", { count: item.affected_apps.length })}>
                            <Chip
                              size="small"
                              label={item.affected_apps.length}
                              icon={<MaterialSymbol icon="apps" size={12} />}
                              sx={{
                                height: 18,
                                fontSize: "0.65rem",
                                bgcolor: item.status === "eol"
                                  ? (th) => alpha(th.palette.error.light, 0.3)
                                  : item.status === "approaching"
                                    ? (th) => alpha(th.palette.warning.light, 0.3)
                                    : "action.selected",
                              }}
                            />
                          </Tooltip>
                        )}
                        {item.affected_apps.length > 0 && (
                          <MaterialSymbol
                            icon={isExpanded ? "expand_less" : "expand_more"}
                            size={14}
                            color={STATUS_COLORS.neutral}
                          />
                        )}
                      </Box>
                      {/* Expanded: affected apps */}
                      {isExpanded &&
                        item.affected_apps.map((app) => (
                          <Box
                            key={app.id}
                            sx={{
                              display: "flex",
                              alignItems: "center",
                              gap: 0.5,
                              height: 28,
                              pl: 3,
                              cursor: "pointer",
                              "&:hover": { bgcolor: "action.hover" },
                              borderRadius: 0.5,
                            }}
                            onClick={(e) => {
                              e.stopPropagation();
                              setSidePanelCardId(app.id);
                            }}
                          >
                            <MaterialSymbol icon="subdirectory_arrow_right" size={14} color={brand.primaryLight} />
                            <MaterialSymbol icon="apps" size={14} color={brand.primary} />
                            <Typography variant="caption" noWrap sx={{ flex: 1, minWidth: 0 }}>
                              {app.name}
                            </Typography>
                          </Box>
                        ))}
                    </Box>
                  );
                })}
              </Box>

              {/* Scrollable timeline area */}
              <Box ref={timelineRef} sx={{ flex: 1, overflowX: "auto" }}>
                <Box sx={{ position: "relative", minWidth: "100%" }}>
                  {/* Year axis */}
                  <Box
                    sx={{
                      position: "relative",
                      height: 24,
                      borderBottom: 1,
                      borderColor: "divider",
                      mb: 1,
                    }}
                  >
                    {ticks.map((t) => (
                      <Typography
                        key={t.label}
                        variant="caption"
                        sx={{
                          position: "absolute",
                          left: `${t.pct}%`,
                          transform: "translateX(-50%)",
                          color: "text.secondary",
                          fontSize: "0.7rem",
                        }}
                      >
                        {t.label}
                      </Typography>
                    ))}
                  </Box>

                  {/* Timeline bars */}
                  {filteredItems.map((item) => {
                    const cd = item.cycle_data;
                    const cfg = STATUS_CONFIG[item.status];
                    const isExpanded = expandedItem === item.id;
                    const isManual = item.source === "manual";

                    // Compute bar position
                    const releaseMs = parseDate(cd?.releaseDate);
                    const eolMs =
                      typeof cd?.eol === "string" ? parseDate(cd.eol) : null;
                    const supportMs =
                      typeof cd?.support === "string"
                        ? parseDate(cd.support)
                        : null;

                    const barStart = releaseMs ?? totalMin;
                    const barEndSupport = supportMs;
                    const barEndEol = eolMs ?? totalMin + totalRange;

                    const leftPct =
                      ((barStart - totalMin) / totalRange) * 100;
                    const supportWidthPct = barEndSupport
                      ? Math.max(
                          ((barEndSupport - barStart) / totalRange) * 100,
                          0.3
                        )
                      : null;
                    const totalWidthPct = Math.max(
                      ((barEndEol - barStart) / totalRange) * 100,
                      0.5
                    );

                    const eolDays =
                      typeof cd?.eol === "string" ? daysUntil(cd.eol) : null;
                    const productLabel = isManual ? t("eol.manual") : productName(item);
                    const tipText = `${productLabel ? `${productLabel} \u00B7 ` : ""}${t("eol.endOfLifeDate", { date: fmtEol(cd?.eol) })}${eolDays !== null ? ` (${countdownLabel(eolDays, t)})` : ""}`;

                    return (
                      <Box key={item.id}>
                        <Box
                          sx={{
                            position: "relative",
                            height: 36,
                            cursor: "pointer",
                            "&:hover .bar": { filter: "brightness(1.1)" },
                          }}
                          onClick={() => setSidePanelCardId(item.id)}
                        >
                          <Box
                            sx={{
                              position: "absolute",
                              top: 8,
                              left: 0,
                              right: 0,
                              height: 20,
                            }}
                          >
                            {/* Full bar (release → eol) */}
                            <Tooltip title={tipText}>
                              <Box
                                className="bar"
                                sx={{
                                  position: "absolute",
                                  left: `${leftPct}%`,
                                  width: `${totalWidthPct}%`,
                                  height: "100%",
                                  bgcolor: cfg.color + "30",
                                  borderRadius: "4px",
                                  border: `1px ${isManual ? "dashed" : "solid"} ${cfg.color}60`,
                                }}
                              />
                            </Tooltip>
                            {/* Active support bar (release → support end) */}
                            {supportWidthPct && (
                              // Stryker disable next-line OptionalChaining: defensive; a bar is drawn only from cycle data
                              <Tooltip title={t("eol.activeSupportUntil", { date: fmtSupport(cd?.support) })}>
                                <Box
                                  className="bar"
                                  sx={{
                                    position: "absolute",
                                    left: `${leftPct}%`,
                                    width: `${supportWidthPct}%`,
                                    height: "100%",
                                    bgcolor: cfg.color,
                                    borderRadius: "4px 0 0 4px",
                                    opacity: 0.7,
                                  }}
                                />
                              </Tooltip>
                            )}
                            {/* EOL marker */}
                            {eolMs && (
                              // Stryker disable next-line OptionalChaining: defensive; a marker is drawn only from cycle data
                              <Tooltip title={t("eol.endOfLifeDate", { date: fmtEol(cd?.eol) })}>
                                <Box
                                  sx={{
                                    position: "absolute",
                                    left: `${((eolMs - totalMin) / totalRange) * 100}%`,
                                    top: -2,
                                    transform: "translateX(-50%)",
                                    zIndex: 2,
                                    lineHeight: 0,
                                  }}
                                >
                                  <svg width="24" height="24" viewBox="0 0 24 24">
                                    <circle
                                      cx="12"
                                      cy="12"
                                      r="10"
                                      fill={cfg.color}
                                      stroke={theme.palette.common.white}
                                      strokeWidth="2"
                                    />
                                    {isManual ? (
                                      /* Pencil-like icon for manual */
                                      <text
                                        x="12"
                                        y="16"
                                        textAnchor="middle"
                                        fill={theme.palette.common.white}
                                        fontSize="12"
                                        fontWeight="bold"
                                      >
                                        M
                                      </text>
                                    ) : (
                                      <rect
                                        x="5"
                                        y="10"
                                        width="14"
                                        height="4"
                                        rx="1"
                                        fill={theme.palette.common.white}
                                      />
                                    )}
                                  </svg>
                                </Box>
                              </Tooltip>
                            )}
                            {/* Product label on bar */}
                            <Typography
                              variant="caption"
                              sx={{
                                position: "absolute",
                                left: `${leftPct + 0.5}%`,
                                top: 2,
                                fontSize: "0.6rem",
                                // The bars are washes of the status colour
                                // over the paper, and the label runs across
                                // them and past their end: the paper's ink
                                // is the one that reads on all of it.
                                color: "text.primary",
                                fontWeight: 600,
                                whiteSpace: "nowrap",
                                pointerEvents: "none",
                                fontStyle: isManual ? "italic" : "normal",
                              }}
                            >
                              {isManual ? t("cards:lifecycle.title") : productLabel}
                            </Typography>
                          </Box>
                        </Box>
                        {/* Expanded: spacer rows for affected apps */}
                        {isExpanded &&
                          item.affected_apps.map((app) => (
                            <Box key={app.id} sx={{ height: 28 }} />
                          ))}
                      </Box>
                    );
                  })}

                  {/* Today line */}
                  <Box
                    sx={{
                      position: "absolute",
                      left: `${todayPct}%`,
                      top: 0,
                      bottom: 0,
                      width: 0,
                      borderLeft: `2px dashed ${RAG_COLORS.red}`,
                      pointerEvents: "none",
                      zIndex: 3,
                    }}
                  />
                  <Typography
                    variant="caption"
                    sx={{
                      position: "absolute",
                      left: `${todayPct}%`,
                      top: -2,
                      transform: "translateX(-50%)",
                      bgcolor: RAG_COLORS.red,
                      color: "common.white",
                      px: 0.5,
                      borderRadius: 0.5,
                      fontSize: "0.6rem",
                      fontWeight: 700,
                      zIndex: 4,
                    }}
                  >
                    {t("eol.today")}
                  </Typography>
                </Box>
              </Box>
            </Box>
          </Paper>
        </Box>
      ) : (
        /* ── Table View ── */
        <Paper variant="outlined" sx={{ overflow: "auto" }}>
          <Table size="small" stickyHeader>
            <TableHead>
              <TableRow>
                <TableCell>
                  <TableSortLabel
                    active={sortK === "name"}
                    direction={sortK === "name" ? sortD : "asc"}
                    onClick={() => sort("name")}
                  >
                    {t("common:labels.name")}
                  </TableSortLabel>
                </TableCell>
                <TableCell>
                  <TableSortLabel
                    active={sortK === "type"}
                    direction={sortK === "type" ? sortD : "asc"}
                    onClick={() => sort("type")}
                  >
                    {t("common:labels.type")}
                  </TableSortLabel>
                </TableCell>
                <TableCell>
                  <TableSortLabel
                    active={sortK === "product"}
                    direction={sortK === "product" ? sortD : "asc"}
                    onClick={() => sort("product")}
                  >
                    {t("eol.product")}
                  </TableSortLabel>
                </TableCell>
                <TableCell>{t("eol.version")}</TableCell>
                <TableCell>
                  <TableSortLabel
                    active={sortK === "source"}
                    direction={sortK === "source" ? sortD : "asc"}
                    onClick={() => sort("source")}
                  >
                    {t("eol.source")}
                  </TableSortLabel>
                </TableCell>
                <TableCell>
                  <TableSortLabel
                    active={sortK === "status"}
                    direction={sortK === "status" ? sortD : "asc"}
                    onClick={() => sort("status")}
                  >
                    {t("common:labels.status")}
                  </TableSortLabel>
                </TableCell>
                <TableCell>
                  <TableSortLabel
                    active={sortK === "eolDate"}
                    direction={sortK === "eolDate" ? sortD : "asc"}
                    onClick={() => sort("eolDate")}
                  >
                    {t("eol.eolDate")}
                  </TableSortLabel>
                </TableCell>
                <TableCell>{t("eol.supportUntil")}</TableCell>
                <TableCell>{t("eol.latest")}</TableCell>
                <TableCell>
                  <TableSortLabel
                    active={sortK === "impact"}
                    direction={sortK === "impact" ? sortD : "asc"}
                    onClick={() => sort("impact")}
                  >
                    {t("eol.impact")}
                  </TableSortLabel>
                </TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {sortedItems.map((item) => {
                const cfg = STATUS_CONFIG[item.status];
                const cd = item.cycle_data;
                const eolDays =
                  typeof cd?.eol === "string" ? daysUntil(cd.eol) : null;
                const typeConf = getType(item.type);
                const isManual = item.source === "manual";

                return (
                  <TableRow
                    key={item.id}
                    hover
                    sx={{ cursor: "pointer" }}
                    onClick={() => setSidePanelCardId(item.id)}
                  >
                    <TableCell>
                      <Box sx={{ display: "flex", alignItems: "center", gap: 0.5 }}>
                        {typeConf && (
                          <Box
                            sx={{
                              width: 8,
                              height: 8,
                              borderRadius: "50%",
                              bgcolor: typeConf.color,
                              flexShrink: 0,
                            }}
                          />
                        )}
                        <Typography variant="body2" fontWeight={500}>
                          {item.name}
                        </Typography>
                      </Box>
                    </TableCell>
                    <TableCell>
                      <Typography variant="body2" color="text.secondary">
                        {typeLabel(typeConf) || item.type}
                      </Typography>
                    </TableCell>
                    <TableCell>
                      <Typography variant="body2">
                        {item.eol_product
                          ? eolProductLabel(item.eol_product, item.eol_product_title)
                          : "\u2014"}
                      </Typography>
                    </TableCell>
                    <TableCell>
                      <Typography variant="body2">
                        {item.eol_cycle || "\u2014"}
                      </Typography>
                    </TableCell>
                    <TableCell>
                      {isManual || item.source === "custom" ? (
                        <SourceBadge source={item.source} />
                      ) : (
                        <Chip
                          size="small"
                          label={t("eol.api")}
                          icon={<MaterialSymbol icon="cloud" size={12} />}
                          sx={{
                            height: 18,
                            fontSize: "0.6rem",
                            fontWeight: 600,
                            bgcolor: (th) => alpha(th.palette.primary.main, 0.08),
                            color: "primary.main",
                            "& .MuiChip-icon": { color: "primary.main" },
                          }}
                        />
                      )}
                    </TableCell>
                    <TableCell>
                      <Chip
                        size="small"
                        icon={<MaterialSymbol icon={cfg.icon} size={14} />}
                        label={t(cfg.labelKey)}
                        sx={{
                          bgcolor: cfg.color,
                          color: "common.white",
                          fontWeight: 600,
                          height: 22,
                          fontSize: "0.7rem",
                          "& .MuiChip-icon": { color: "common.white" },
                        }}
                      />
                    </TableCell>
                    <TableCell>
                      <Box sx={{ display: "flex", alignItems: "center", gap: 0.5 }}>
                        <Typography variant="body2">
                          {fmtEol(cd?.eol)}
                        </Typography>
                        {eolDays !== null && (
                          <Typography
                            variant="caption"
                            sx={{
                              color: readable(
                                eolDays <= 0
                                  ? STATUS_CONFIG.eol.color
                                  : eolDays <= 182
                                    ? STATUS_CONFIG.approaching.color
                                    : STATUS_CONFIG.supported.color,
                              ),
                              fontWeight: 600,
                            }}
                          >
                            ({countdownLabel(eolDays, t)})
                          </Typography>
                        )}
                      </Box>
                    </TableCell>
                    <TableCell>
                      <Typography variant="body2">
                        {fmtSupport(cd?.support)}
                      </Typography>
                    </TableCell>
                    <TableCell>
                      <Typography variant="body2">
                        {cd?.latest || "\u2014"}
                      </Typography>
                    </TableCell>
                    <TableCell>
                      {item.affected_apps.length > 0 ? (
                        <Tooltip
                          title={item.affected_apps
                            .map((a) => a.name)
                            .join(", ")}
                        >
                          <Chip
                            size="small"
                            label={t("eol.apps", { count: item.affected_apps.length })}
                            icon={<MaterialSymbol icon="apps" size={14} />}
                            sx={{
                              height: 22,
                              fontSize: "0.7rem",
                              bgcolor:
                                item.status === "eol"
                                  ? (th) => alpha(th.palette.error.light, 0.3)
                                  : item.status === "approaching"
                                    ? (th) => alpha(th.palette.warning.light, 0.3)
                                    : "action.selected",
                            }}
                          />
                        </Tooltip>
                      ) : (
                        <Typography variant="body2" color="text.secondary">
                          {"\u2014"}
                        </Typography>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </Paper>
      )}
      <CardDetailSidePanel
        cardId={sidePanelCardId}
        open={!!sidePanelCardId}
        onClose={() => setSidePanelCardId(null)}
      />
      <SaveReportDialog
        open={saved.saveDialogOpen}
        onClose={() => saved.setSaveDialogOpen(false)}
        reportType="eol"
        config={getConfig()}
        thumbnail={thumbnail}
      />
    </ReportShell>
  );
}
