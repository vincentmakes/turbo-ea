import { useEffect, useState, useMemo, useRef, useLayoutEffect, useCallback } from "react";
import { useTranslation } from "react-i18next";
import type { SxProps, Theme } from "@mui/material/styles";
import Box from "@mui/material/Box";
import TextField from "@mui/material/TextField";
import MenuItem from "@mui/material/MenuItem";
import CircularProgress from "@mui/material/CircularProgress";
import Typography from "@mui/material/Typography";
import Tooltip from "@mui/material/Tooltip";
import Paper from "@mui/material/Paper";
import Alert from "@mui/material/Alert";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
import TableSortLabel from "@mui/material/TableSortLabel";
import Chip from "@mui/material/Chip";
import FormControlLabel from "@mui/material/FormControlLabel";
import Switch from "@mui/material/Switch";
import IconButton from "@mui/material/IconButton";
import MaterialSymbol from "@/components/MaterialSymbol";
import LifecyclePhaseBar from "@/components/LifecyclePhaseBar";
import CardDetailSidePanel from "@/components/CardDetailSidePanel";
import ReportShell from "./ReportShell";
import SaveReportDialog from "./SaveReportDialog";
import ReportLegend from "./ReportLegend";
import CardFilterSection from "./CardFilterSection";
import { useCardFilterOptions } from "./useCardFilterOptions";
import { useStakeholderFilterFacets } from "./useStakeholderFilterFacets";
import type { StakeholderPerson, StakeholderRoleDef } from "@/lib/stakeholderFilters";
import {
  EMPTY_CARD_FILTERS,
  conditionLabelsFor,
  clearCardFilterValues,
  describeActiveFilters,
  expandRelationFilters,
  hasActiveFilters,
  relationTypeKeys,
  restoreCardFilters,
  type CardFilterValue,
  type FilterMember,
} from "./cardFilters";
import { matchesStaticFilters } from "./portfolioHelpers";
import type { AppData, AppRelation, RelTypeDef, TagGroupDef } from "./portfolioHelpers";
import {
  ATTR_SORT_PREFIX,
  availableSortKeys,
  currentPhase,
  normalizeSortKey,
  parseDate,
  phaseRank,
  sortLifecycleItems,
  type LifecycleSortContext,
  type SortDir,
} from "./lifecycleSort";
import { useMetamodel } from "@/hooks/useMetamodel";
import { useOptionalAuthUser } from "@/hooks/AuthContext";
import { usePermissions } from "@/hooks/usePermissions";
import { catalogFields } from "@/lib/fieldFilters";
import { useReadableCardTypes } from "@/hooks/useReadableCardTypes";
import { useSavedReport } from "@/hooks/useSavedReport";
import { applyScope, useCardScope } from "@/hooks/useCardScope";
import CardScopeFilter from "@/components/CardScopeFilter";
import { useThumbnailCapture } from "@/hooks/useThumbnailCapture";
import {
  useTypeLabel,
  useFieldLabel,
  useOptionLabel,
  useRelationLabel,
  useSubtypeLabel,
} from "@/hooks/useResolveLabel";
import { useIsRtl } from "@/hooks/useIsRtl";
import { relationLifecycleState, todayLifecycleMs } from "@/lib/relationLifecycle";
import {
  buildDisplayRows,
  toggleId,
  type DisplayRow,
  type RelationLifecycleEntry,
} from "./lifecycleRows";
import { useDateFormat } from "@/hooks/useDateFormat";
import { api } from "@/api/client";
import {
  EOL_WARNING_COLOR,
  LIFECYCLE_PHASE_COLORS,
  STATUS_COLORS,
  UNSET_VALUE_COLOR,
} from "@/theme/tokens";
import { useAbortableEffect } from "@/hooks/useLatestRequest";
import {
  defaultColorField,
  facetBucket,
  facetLegend,
  type FacetBucket,
} from "@/lib/fieldFacets";

/* ------------------------------------------------------------------ */
/*  Types                                                              */
/* ------------------------------------------------------------------ */

interface RoadmapItem {
  id: string;
  name: string;
  type: string;
  subtype?: string;
  lifecycle: Record<string, string>;
  attributes?: Record<string, unknown>;
  /** Present once a card type is chosen: what the filter section reads. */
  relations?: AppRelation[];
  tag_ids?: string[];
  /** The card's relations that carry their own dates — planned and ended
   *  ones included — drawn as rows beneath it. Absent when it has none. */
  relation_lifecycles?: RelationLifecycleEntry[];
  /** Who holds which stakeholder role (with a `type`, for a reader with `stakeholders.view`). */
  stakeholders?: Record<string, string[]>;
}

/** `GET /reports/roadmap`. The filter payload comes only with a `type`. */
interface RoadmapResponse {
  items: RoadmapItem[];
  relation_types?: RelTypeDef[];
  groupable_types?: Record<string, FilterMember[]>;
  tag_groups?: TagGroupDef[];
  /** Absent for a reader who may not see who is assigned: no Stakeholders filter. */
  stakeholder_roles?: StakeholderRoleDef[];
  stakeholder_people?: StakeholderPerson[];
}

/** The shape the shared matcher reads; the roadmap has no organisation list. */
const NO_ITEMS: RoadmapItem[] = [];

function asMatchable(item: RoadmapItem): AppData {
  return { ...item, relations: item.relations ?? [], org_ids: [] };
}

/* ------------------------------------------------------------------ */
/*  Constants                                                          */
/* ------------------------------------------------------------------ */

const PHASES = [
  { key: "plan", labelKey: "lifecycle.phasePlan", color: LIFECYCLE_PHASE_COLORS.plan },
  { key: "phaseIn", labelKey: "lifecycle.phasePhaseIn", color: LIFECYCLE_PHASE_COLORS.phaseIn },
  { key: "active", labelKey: "lifecycle.phaseActive", color: LIFECYCLE_PHASE_COLORS.active },
  { key: "phaseOut", labelKey: "lifecycle.phasePhaseOut", color: LIFECYCLE_PHASE_COLORS.phaseOut },
  { key: "endOfLife", labelKey: "lifecycle.phaseEndOfLife", color: LIFECYCLE_PHASE_COLORS.endOfLife },
];

const UNSET_BAR_COLOR = UNSET_VALUE_COLOR;

interface FieldOption {
  key: string;
  label: string;
  color?: string;
  translations?: Record<string, string>;
}

interface FieldDef {
  key: string;
  label: string;
  type: string;
  options?: FieldOption[];
  translations?: Record<string, string>;
}

/* ------------------------------------------------------------------ */
/*  Helpers                                                            */
/* ------------------------------------------------------------------ */

/** The phase chip in the table: the phase's colour on white, compact. */
// Stryker disable all: the chip's colours, size and weight are presentation
const phaseChipSx =
  (color: string): SxProps<Theme> =>
  (theme) =>
    ({ bgcolor: color, color: theme.palette.common.white, fontWeight: 600, height: 22, fontSize: "0.72rem" });
// Stryker restore all

/** The colour a relation row's state chip is drawn in: the phase it reads as. */
const RELATION_STATE_COLORS = {
  inEffect: LIFECYCLE_PHASE_COLORS.active,
  planned: LIFECYCLE_PHASE_COLORS.plan,
  ended: LIFECYCLE_PHASE_COLORS.endOfLife,
} as const;

/* ------------------------------------------------------------------ */
/*  Main component                                                     */
/* ------------------------------------------------------------------ */

export default function LifecycleReport() {
  const { t } = useTranslation(["reports", "common"]);
  const { types, relationTypes: metaRelationTypes, loading: ml } = useMetamodel();
  const relationLabel = useRelationLabel();
  const isRtl = useIsRtl();
  // Report type pickers offer only the types the user may see.
  const readableTypes = useReadableCardTypes("module");
  const typeLabel = useTypeLabel();
  const fieldLabel = useFieldLabel();
  const optLabel = useOptionLabel();
  const subtypeDefLabel = useSubtypeLabel();
  const { formatDate } = useDateFormat();
  const fmtDate = (s: string | undefined) => (s ? formatDate(s) : "\u2014");
  const saved = useSavedReport("lifecycle");
  const { chartRef, thumbnail, captureAndSave } = useThumbnailCapture(() => saved.setSaveDialogOpen(true));
  const [cardTypeKey, setCardTypeKey] = useState("");
  const [payload, setPayload] = useState<RoadmapResponse | null>(null);
  const data = payload?.items ?? null;
  const [view, setView] = useState<"chart" | "table">("chart");
  const [sortK, setSortK] = useState("name");
  const [sortD, setSortD] = useState<SortDir>("asc");
  // The shared card filters (#1305); they need one card type to apply to.
  const [filters, setFilters] = useState<CardFilterValue>(EMPTY_CARD_FILTERS);
  const [search, setSearch] = useState("");
  const [filtersCollapsed, setFiltersCollapsed] = useState(false);
  const timelineRef = useRef<HTMLDivElement>(null);

  // Custom date-range mode controls
  const [useCustomDates, setUseCustomDates] = useState(false);
  const [customColorBy, setCustomColorBy] = useState("");
  const [sidePanelCardId, setSidePanelCardId] = useState<string | null>(null);

  // Relation rows beneath each card: all folded or all open, except the cards
  // toggled the other way. Saved with the report.
  const [relExpandAll, setRelExpandAll] = useState(false);
  const [relToggledIds, setRelToggledIds] = useState<string[]>([]);

  // Narrow the timeline to chosen cards and everything beneath them (#954).
  // No `hierarchy` here on purpose: `/reports/roadmap` returns no `parent_id`
  // AND drops cards with no lifecycle dates, so a payload-walked chain would
  // break at any dateless parent. The hook fetches the type itself instead.
  const scope = useCardScope({ typeKey: cardTypeKey || null });
  const { scopeIds, setScopeIds, effectiveScopeIds } = scope;

  // Load saved report config
  useEffect(() => {
    const cfg = saved.consumeConfig();
    if (cfg) {
      const restoredType =
        typeof cfg.cardTypeKey === "string" && cfg.cardTypeKey ? cfg.cardTypeKey : undefined;
      if (restoredType) setCardTypeKey(restoredType);
      if (cfg.view) setView(cfg.view as "chart" | "table");
      if (typeof cfg.sortK === "string") setSortK(cfg.sortK);
      if (cfg.sortD === "asc" || cfg.sortD === "desc") setSortD(cfg.sortD);
      setFilters(restoreCardFilters(cfg));
      if (typeof cfg.search === "string") setSearch(cfg.search);
      if (cfg.filtersCollapsed != null) setFiltersCollapsed(!!cfg.filtersCollapsed);
      // Backwards compat: old key was useInitiativeDates
      if (cfg.useCustomDates !== undefined) setUseCustomDates(cfg.useCustomDates as boolean);
      else if (cfg.useInitiativeDates !== undefined) setUseCustomDates(cfg.useInitiativeDates as boolean);
      if (cfg.customColorBy) setCustomColorBy(cfg.customColorBy as string);
      else if (cfg.initiativeColorBy) setCustomColorBy(cfg.initiativeColorBy as string);
      if (typeof cfg.relExpandAll === "boolean") setRelExpandAll(cfg.relExpandAll);
      if (Array.isArray(cfg.relToggledIds)) {
        setRelToggledIds(
          (cfg.relToggledIds as unknown[]).filter((v): v is string => typeof v === "string"),
        );
      }
      // Set for the restored type, so the scope is read as that type's from
      // the render the type lands on.
      if (Array.isArray(cfg.scopeIds)) {
        setScopeIds(
          (cfg.scopeIds as unknown[]).filter((v): v is string => typeof v === "string"),
          restoredType,
        );
      }
    }
  }, [saved.loadedConfig]); // eslint-disable-line react-hooks/exhaustive-deps

  const getConfig = () => ({
    cardTypeKey,
    view,
    sortK,
    sortD,
    useCustomDates,
    customColorBy,
    scopeIds,
    ...filters,
    search,
    filtersCollapsed,
    relExpandAll,
    relToggledIds,
  });

  // Auto-persist config to localStorage
  useEffect(() => {
    saved.persistConfig(getConfig());
  }, [cardTypeKey, view, sortK, sortD, useCustomDates, customColorBy, scopeIds, filters, search, filtersCollapsed, relExpandAll, relToggledIds]); // eslint-disable-line react-hooks/exhaustive-deps

  // Reset all parameters to defaults
  const handleReset = useCallback(() => {
    saved.resetAll();
    setCardTypeKey("");
    setView("chart");
    setSortK("name");
    setSortD("asc");
    setUseCustomDates(false);
    setCustomColorBy("");
    setScopeIds([]);
    setFilters(EMPTY_CARD_FILTERS);
    setSearch("");
    setFiltersCollapsed(false);
    setRelExpandAll(false);
    setRelToggledIds([]);
  }, [saved]); // eslint-disable-line react-hooks/exhaustive-deps

  // A filter names the old type's fields, relations and options, so a new
  // type starts unfiltered; whether picks cover sub-cards is a preference.
  const handleCardTypeChange = (next: string) => {
    if (next === cardTypeKey) return;
    setCardTypeKey(next);
    setFilters((prev) => ({ ...EMPTY_CARD_FILTERS, includeDescendants: prev.includeDescendants }));
    // The toggled cards were the old type's; whether all are open is a preference.
    setRelToggledIds([]);
  };

  // Derive date fields and single_select fields from selected type's schema
  const selectedType = useMemo(() => types.find((t) => t.key === cardTypeKey), [types, cardTypeKey]);

  const dateFields = useMemo(() => {
    const dFields: FieldDef[] = [];
    if (!selectedType) return dFields;
    for (const section of selectedType.fields_schema) {
      for (const f of section.fields) {
        if (f.type !== "date") continue;
        dFields.push({
          ...f,
          label: fieldLabel(f),
          options: f.options?.map((o) => ({
            ...o,
            label: optLabel(o),
          })),
        });
      }
    }
    return dFields;
  }, [selectedType, fieldLabel, optLabel]);

  /* ---- The shared card filters ---------------------------------------- */

  // A cost field is offered, and a condition on one applies, only to a
  // reader who may see costs.
  const { canViewCostsGlobally: canViewCosts } = usePermissions(useOptionalAuthUser());

  const relationTypes = useMemo(() => payload?.relation_types ?? [], [payload]);
  const groupableTypes = useMemo(() => payload?.groupable_types ?? {}, [payload]);
  const tagGroups = useMemo(() => payload?.tag_groups ?? [], [payload]);

  // The filter rows' options, shared with the web portal dialog. Every facet
  // field — selects with options and yes/no fields — can also colour the
  // date-range bars.
  const {
    relationOptions: relationFilterOptions,
    relSubtypes,
    subtypeOptions,
    facetFields: selectFields,
    catalog: fieldCatalog,
    kindByKey: conditionKinds,
  } = useCardFilterOptions({
    cardTypeKey,
    relationTypes,
    groupableTypes,
    includeDescendants: filters.includeDescendants,
    canViewCosts,
  });
  // The Stakeholders row: only for roles the payload carried.
  const { facets: stakeholderFacets, roleKeys: stakeholderRoles } = useStakeholderFilterFacets({
    roles: payload?.stakeholder_roles,
    people: payload?.stakeholder_people,
    items: data ?? NO_ITEMS,
    picks: filters.stakeholderFilters,
  });

  // The labels a bar's colour bucket is named with.
  const colorLabels = useMemo(
    () => ({
      yes: t("common:labels.yes"),
      no: t("common:labels.no"),
      notSet: t("lifecycle.notSet"),
      multiple: t("portfolio.multiple"),
    }),
    [t],
  );

  // A type supports custom date mode if it has at least 2 date fields
  const hasDateFields = dateFields.length >= 2;

  // Auto-detect start/end date fields: prefer fields with "start" and "end" in their key
  const { startDateKey, endDateKey } = useMemo(() => {
    if (dateFields.length < 2) return { startDateKey: "", endDateKey: "" };
    const startField = dateFields.find((f) => /start/i.test(f.key)) || dateFields[0];
    const endField = dateFields.find((f) => /end/i.test(f.key) && f.key !== startField.key) || dateFields[1];
    return { startDateKey: startField.key, endDateKey: endField.key };
  }, [dateFields]);

  // Color-by options for custom date mode: every facet field
  const colorByOptions = useMemo(() => {
    return selectFields.map((f) => ({ key: f.key, label: f.label }));
  }, [selectFields]);

  // Apply default customColorBy when switching to a type with select fields
  useEffect(() => {
    if (colorByOptions.length > 0 && !colorByOptions.find((o) => o.key === customColorBy)) {
      setCustomColorBy(defaultColorField(selectFields));
    }
  }, [colorByOptions]); // eslint-disable-line react-hooks/exhaustive-deps

  // Leave custom dates mode on a type without date fields. Keyed on the mode
  // too, and only once the metamodel is known: a restored config lands in the
  // same commit as this effect's first run, so it is checked against its own
  // type rather than switched off before that type is resolved.
  useEffect(() => {
    if (!ml && !hasDateFields && useCustomDates) {
      setUseCustomDates(false);
    }
  }, [ml, hasDateFields, useCustomDates]);

  // Switching card type must not let the previous type's response land last
  // and repopulate the timeline (#882).
  useAbortableEffect(
    async ({ signal, isCurrent }) => {
      const params = cardTypeKey ? `?type=${encodeURIComponent(cardTypeKey)}` : "";
      const r = await api.get<RoadmapResponse>(`/reports/roadmap${params}`, { signal });
      if (!isCurrent()) return;
      setPayload(r);
    },
    [cardTypeKey],
  );

  const scopedData = useMemo(
    () => (data ? applyScope(data, scope.closure) : null),
    [data, scope.closure],
  );

  const relTypeKeys = useMemo(() => relationTypeKeys(relationTypes), [relationTypes]);

  const filteredData = useMemo(() => {
    if (!scopedData) return null;
    const matchFilters = {
      attributeFilters: filters.attrFilters,
      facetFields: selectFields,
      attrConditions: filters.attrConditions,
      conditionKinds,
      // With sub-cards included a pick is widened to itself plus everything
      // beneath it, then matched by the very rules the portfolio uses.
      relationFilters: filters.includeDescendants
        ? expandRelationFilters(filters.relationFilters, groupableTypes, relationTypes)
        : filters.relationFilters,
      relTypeKeys,
      relSubtypeFilters: filters.relSubtypeFilters,
      relSubtypes,
      subtypeFilters: filters.subtypeFilters,
      tagFilterIds: filters.tagFilterIds,
      tagGroups,
      stakeholderFilters: filters.stakeholderFilters,
      stakeholderRoles,
      search,
    };
    return scopedData.filter((item) => matchesStaticFilters(asMatchable(item), matchFilters));
  }, [scopedData, filters, selectFields, conditionKinds, groupableTypes, relationTypes, relTypeKeys, relSubtypes, tagGroups, stakeholderRoles, search]);

  const filtersActive = hasActiveFilters(filters, search, conditionKinds, stakeholderRoles);

  const { items, totalMin, totalRange, viewMin, contentPct, todayPct, eolCount } = useMemo(() => {
    const data = filteredData;
    if (!data || !data.length) return { items: [], totalMin: 0, totalRange: 1, viewMin: 0, contentPct: 100, todayPct: 50, eolCount: 0 };
    const now = Date.now();
    const fiveYears = 5 * 365.25 * 86400000;
    const vMin = now - fiveYears;
    const vMax = now + fiveYears;
    const vSpan = vMax - vMin;

    // Find actual data extent
    let dMin = Infinity, dMax = -Infinity;
    for (const d of data) {
      for (const p of PHASES) {
        const t = parseDate(d.lifecycle[p.key]);
        if (t != null) { dMin = Math.min(dMin, t); dMax = Math.max(dMax, t); }
      }
      // A relation row is drawn on the same axis, so its dates widen it too —
      // whether it is expanded or not, so opening a card never rescales.
      if (!useCustomDates) {
        for (const r of d.relation_lifecycles ?? []) {
          for (const p of PHASES) {
            const t = parseDate(r.lifecycle[p.key]);
            if (t != null) { dMin = Math.min(dMin, t); dMax = Math.max(dMax, t); }
          }
        }
      }
      // Also consider custom date fields from attributes
      if (d.attributes && startDateKey && endDateKey) {
        const sd = parseDate(d.attributes[startDateKey] as string);
        const ed = parseDate(d.attributes[endDateKey] as string);
        if (sd != null) { dMin = Math.min(dMin, sd); dMax = Math.max(dMax, sd); }
        if (ed != null) { dMin = Math.min(dMin, ed); dMax = Math.max(dMax, ed); }
      }
    }
    const tMin = Math.min(vMin, dMin === Infinity ? vMin : dMin);
    const tMax = Math.max(vMax, dMax === -Infinity ? vMax : dMax);
    const tRange = tMax - tMin;

    const eol = data.filter((d) => currentPhase(d.lifecycle) === "endOfLife").length;
    return {
      items: data, totalMin: tMin, totalRange: tRange,
      viewMin: vMin,
      contentPct: (tRange / vSpan) * 100,
      todayPct: ((now - tMin) / tRange) * 100,
      eolCount: eol,
    };
  }, [filteredData, startDateKey, endDateKey, useCustomDates]);

  // Year tick marks across the full range
  const totalMax = totalMin + totalRange;
  const barAxis = useMemo(() => ({ min: totalMin, range: totalRange }), [totalMin, totalRange]);
  const ticks = useMemo(() => {
    if (!totalRange) return [];
    const out: { label: string; pct: number }[] = [];
    const startYear = new Date(totalMin).getFullYear();
    const endYear = new Date(totalMax).getFullYear();
    for (let y = startYear; y <= endYear + 1; y++) {
      const t = new Date(y, 0, 1).getTime();
      if (t >= totalMin && t <= totalMax) {
        out.push({ label: String(y), pct: ((t - totalMin) / totalRange) * 100 });
      }
    }
    return out;
  }, [totalMin, totalMax, totalRange]);

  // Phase counts
  const phaseCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const p of PHASES) counts[p.key] = 0;
    for (const d of items) counts[currentPhase(d.lifecycle)]++;
    return counts;
  }, [items]);

  // Custom date color legend — built from schema
  const customColorLegend = useMemo(() => {
    if (!useCustomDates || !customColorBy) return null;
    const fd = selectFields.find((f) => f.key === customColorBy);
    if (!fd) return null;
    const anyMultiple = items.some(
      (d) => facetBucket(fd, d.attributes?.[customColorBy], colorLabels).kind === "multiple",
    );
    return facetLegend(fd, colorLabels, anyMultiple).map(({ label, color }) => ({ label, color }));
  }, [useCustomDates, customColorBy, selectFields, colorLabels, items]);

  // Scroll so the +/-5yr viewport is visible (viewMin at left edge)
  useLayoutEffect(() => {
    const el = timelineRef.current;
    if (!el || items.length === 0 || !totalRange) return;
    const viewMinPct = (viewMin - totalMin) / totalRange;
    // Right to left, the axis runs from the right edge and the browser counts
    // scrollLeft from there, negative — scrolling the positive way left the
    // viewport on the oldest dates, with today and the relation rows off-screen.
    el.scrollLeft = (isRtl ? -1 : 1) * el.scrollWidth * viewMinPct;
  }, [items.length, viewMin, totalMin, totalRange, isRtl]);

  const singleSelectFields = useMemo(
    () => selectFields.filter((f) => f.type === "single_select"),
    [selectFields],
  );
  const sortKeys = useMemo(
    () =>
      availableSortKeys({
        customDates: useCustomDates,
        hasSubtypes: subtypeOptions.length > 0,
        selectFieldKeys: singleSelectFields.map((f) => f.key),
      }),
    [useCustomDates, subtypeOptions, singleSelectFields],
  );
  // Read, never written back: a restored key the metamodel has not resolved
  // yet must survive until it has.
  const effectiveSortK = normalizeSortKey(sortK, sortKeys);
  const sortLabel = useCallback(
    (key: string): string => {
      if (key === "name") return t("common:labels.name");
      if (key === "type") return t("common:labels.type");
      if (key === "subtype") return t("portfolio.filters.subtype");
      if (key === "phase") return t("lifecycle.currentPhase");
      const phase = PHASES.find((p) => p.key === key);
      if (phase) return t(phase.labelKey);
      if (key === "startDate") return dateFields.find((f) => f.key === startDateKey)?.label || t("lifecycle.start");
      if (key === "endDate") return dateFields.find((f) => f.key === endDateKey)?.label || t("lifecycle.end");
      if (key === "status") return colorByOptions.find((o) => o.key === customColorBy)?.label || t("lifecycle.status");
      const fieldKey = key.slice(ATTR_SORT_PREFIX.length);
      return singleSelectFields.find((f) => f.key === fieldKey)?.label || fieldKey;
    },
    [t, dateFields, startDateKey, endDateKey, colorByOptions, customColorBy, singleSelectFields],
  );

  const printParams = useMemo(() => {
    const params: { label: string; value: string }[] = [];
    const tp = types.find((tp) => tp.key === cardTypeKey);
    const tpLabel = cardTypeKey ? (typeLabel(tp) || cardTypeKey) : t("lifecycle.allTypes");
    params.push({ label: t("common:labels.type"), value: tpLabel });
    if (effectiveScopeIds.length > 0) {
      params.push({
        label: t("common.scope"),
        value: t("lifecycle.scopeCount", { count: effectiveScopeIds.length }),
      });
    }
    if (useCustomDates) params.push({ label: t("common.mode"), value: t("lifecycle.dateRangeView") });
    // A colour-by key no select field defines any more colours nothing.
    const cLabel = colorByOptions.find((o) => o.key === customColorBy)?.label;
    if (useCustomDates && cLabel) {
      params.push({ label: t("common.colorBy"), value: cLabel });
    }
    if (view === "table") params.push({ label: t("common.view"), value: t("common.table") });
    // Each active filter by name, so an exported deck says what it shows.
    params.push(
      ...describeActiveFilters({
        value: filters,
        relationOptions: relationFilterOptions,
        tagGroups,
        subtypeOptions,
        fields: selectFields,
        relSubtypes,
        labels: {
          subtype: t("portfolio.filters.subtype"),
          tags: t("portfolio.tags"),
          empty: t("common:labels.empty"),
          subCards: t("cardFilters.inclSubCards"),
        },
        conditions: {
          fields: catalogFields(fieldCatalog).map((e) => e.field),
          kindByKey: conditionKinds,
          labels: conditionLabelsFor(t),
        },
        stakeholderFacets,
      }),
    );
    if (search) params.push({ label: t("common.search"), value: search });
    // The default order (by name, A→Z) goes without saying.
    if (effectiveSortK !== "name" || sortD !== "asc") {
      params.push({
        label: t("lifecycle.sortBy"),
        value: `${sortLabel(effectiveSortK)} ${sortD === "asc" ? "\u2191" : "\u2193"}`,
      });
    }
    return params;
  }, [cardTypeKey, types, useCustomDates, customColorBy, colorByOptions, view, effectiveScopeIds, typeLabel, t, filters, relationFilterOptions, tagGroups, subtypeOptions, selectFields, fieldCatalog, conditionKinds, relSubtypes, stakeholderFacets, search, sortLabel, effectiveSortK, sortD]);

  if (ml || data === null)
    return <Box sx={{ display: "flex", justifyContent: "center", py: 8 }}><CircularProgress /></Box>;

  const sort = (k: string) => {
    setSortD(effectiveSortK === k && sortD === "asc" ? "desc" : "asc");
    setSortK(k);
  };
  const cardTypeLabel = (key: string) => typeLabel(types.find((tp) => tp.key === key)) || key;
  const sortCtx: LifecycleSortContext = {
    typeLabel: cardTypeLabel,
    subtypeLabel: (item) => {
      if (!item.subtype) return "";
      const st = types.find((tp) => tp.key === item.type)?.subtypes?.find((x) => x.key === item.subtype);
      return st ? subtypeDefLabel(st) : item.subtype;
    },
    startDateKey,
    endDateKey,
    statusLabel: (item) => {
      const bucket = getCustomBucket(item as RoadmapItem);
      return bucket.kind === "unset" ? null : bucket.label;
    },
    optionOrder: (fieldKey) =>
      (singleSelectFields.find((f) => f.key === fieldKey)?.options ?? []).map((o) => o.key),
  };
  // One order for the timeline rows and the table alike.
  const sorted = sortLifecycleItems(items, effectiveSortK, sortD, sortCtx);

  // Relation rows are drawn on the phase timeline; the date-range view has
  // no relation dates to show.
  const relationsEnabled = !useCustomDates;
  const hasRelRows =
    relationsEnabled && items.some((d) => (d.relation_lifecycles?.length ?? 0) > 0);
  const verbOf = (entry: RelationLifecycleEntry) =>
    relationLabel(
      metaRelationTypes.find((rt) => rt.key === entry.relation_type),
      entry.direction === "incoming",
    );
  const displayRows: DisplayRow<RoadmapItem>[] = buildDisplayRows(sorted, {
    enabled: relationsEnabled,
    expandAll: relExpandAll,
    toggled: new Set(relToggledIds),
    verbOf,
  });
  const todayMs = todayLifecycleMs();
  const toggleRelations = (id: string) => setRelToggledIds((prev) => toggleId(prev, id));
  const toggleAllRelations = () => {
    setRelExpandAll((v) => !v);
    setRelToggledIds([]);
  };
  const relationSentence = (row: Extract<DisplayRow<RoadmapItem>, { kind: "relation" }>) =>
    t("lifecycle.relationSentence", {
      card: row.parent.name,
      verb: row.verb,
      other: row.entry.related_name,
    });
  const expandAllButton = (
    <Tooltip title={relExpandAll ? t("lifecycle.collapseAllRelations") : t("lifecycle.expandAllRelations")}>
      <IconButton
        size="small"
        aria-label={relExpandAll ? t("lifecycle.collapseAllRelations") : t("lifecycle.expandAllRelations")}
        onClick={(e) => {
          e.stopPropagation();
          toggleAllRelations();
        }}
      >
        <MaterialSymbol icon={relExpandAll ? "unfold_less" : "unfold_more"} size={18} />
      </IconButton>
    </Tooltip>
  );
  const typeColor = (key: string) => types.find((tp) => tp.key === key)?.color;
  type CardRow = Extract<DisplayRow<RoadmapItem>, { kind: "card" }>;
  /** A card row's fold chevron, in the chart and the table alike — or, on a
   *  card without dated relations, a spacer that keeps the names aligned. */
  const relationToggle = (row: CardRow) => {
    if (row.relationCount === 0) {
      return hasRelRows ? <Box sx={{ width: 22, flexShrink: 0 }} /> : null;
    }
    const label = row.expanded
      ? t("lifecycle.collapseRelations", { name: row.item.name })
      : t("lifecycle.expandRelations", { name: row.item.name });
    return (
      <IconButton
        size="small"
        sx={{ p: 0.25 }}
        aria-expanded={row.expanded}
        aria-label={`${label} (${t("lifecycle.relationCount", { count: row.relationCount })})`}
        onClick={(e) => {
          e.stopPropagation();
          toggleRelations(row.item.id);
        }}
      >
        <MaterialSymbol
          icon={row.expanded ? "expand_more" : isRtl ? "chevron_left" : "chevron_right"}
          size={18}
        />
      </IconButton>
    );
  };

  const phaseLabel = (phase: string) => t(PHASES[phaseRank(phase)].labelKey);

  function getCustomBucket(item: RoadmapItem): FacetBucket {
    const fd = selectFields.find((f) => f.key === customColorBy);
    if (!fd) return { kind: "unset", key: "", label: colorLabels.notSet, color: null };
    return facetBucket(fd, item.attributes?.[customColorBy], colorLabels);
  }

  function getCustomBarColor(item: RoadmapItem): string {
    return getCustomBucket(item).color ?? UNSET_BAR_COLOR;
  }

  function getCustomColorLabel(item: RoadmapItem): string {
    return getCustomBucket(item).label;
  }

  return (
    <ReportShell
      title={t("lifecycle.title")}
      icon="timeline"
      iconColor={EOL_WARNING_COLOR}
      paginateRowSelector="[data-export-row]"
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
          <TextField select size="small" label={t("lifecycle.cardType")} value={cardTypeKey} onChange={(e) => handleCardTypeChange(e.target.value)} sx={{ minWidth: 180 }}>
            <MenuItem value="">{t("lifecycle.allTypes")}</MenuItem>
            {readableTypes.filter((tp) => !tp.is_hidden).map((tp) => <MenuItem key={tp.key} value={tp.key}>{typeLabel(tp)}</MenuItem>)}
          </TextField>

          {/* Disabled on "All types": the picker needs one concrete type, and
              scoping across every type at once has no coherent hierarchy. */}
          <CardScopeFilter
            types={cardTypeKey}
            value={effectiveScopeIds}
            onChange={setScopeIds}
            labelAll={t("lifecycle.scopeAll")}
            labelCount={(count) => t("lifecycle.scopeCount", { count })}
            dialogTitle={t("lifecycle.scopeDialogTitle")}
            helperText={t("lifecycle.scopeHelper")}
            tooltip={t("lifecycle.scopeTooltip")}
            disabled={!cardTypeKey}
            disabledReason={t("lifecycle.scopeNeedsType")}
          />

          {hasDateFields && (
            <>
              <FormControlLabel
                control={
                  <Switch
                    size="small"
                    checked={useCustomDates}
                    onChange={(_, v) => setUseCustomDates(v)}
                  />
                }
                label={
                  <Typography variant="body2" color="text.secondary">
                    {t("lifecycle.dateRangeView")}
                  </Typography>
                }
              />
              {useCustomDates && colorByOptions.length > 0 && (
                <TextField
                  select
                  size="small"
                  label={t("lifecycle.colorBy")}
                  value={customColorBy}
                  onChange={(e) => setCustomColorBy(e.target.value)}
                  sx={{ minWidth: 150 }}
                >
                  {colorByOptions.map((o) => (
                    <MenuItem key={o.key} value={o.key}>{o.label}</MenuItem>
                  ))}
                </TextField>
              )}
            </>
          )}

          <TextField
            size="small"
            label={t("common.search")}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            sx={{ minWidth: 160 }}
          />

          <Box sx={{ display: "flex", alignItems: "center", gap: 0.5 }}>
            <TextField
              select
              size="small"
              label={t("lifecycle.sortBy")}
              value={effectiveSortK}
              onChange={(e) => setSortK(e.target.value)}
              sx={{ minWidth: 170 }}
            >
              {sortKeys.map((k) => (
                <MenuItem key={k} value={k}>{sortLabel(k)}</MenuItem>
              ))}
            </TextField>
            <Tooltip title={t("lifecycle.sortMissingLast")}>
              <IconButton
                size="small"
                aria-label={sortD === "asc" ? t("lifecycle.sortAscending") : t("lifecycle.sortDescending")}
                onClick={() => setSortD(sortD === "asc" ? "desc" : "asc")}
              >
                <MaterialSymbol icon={sortD === "asc" ? "arrow_upward" : "arrow_downward"} size={18} />
              </IconButton>
            </Tooltip>
          </Box>

          <CardFilterSection
            key={cardTypeKey}
            label={
              cardTypeKey
                ? t("portfolio.typeFilters", { type: cardTypeLabel(cardTypeKey) })
                : t("common.filters")
            }
            collapsed={filtersCollapsed}
            onToggle={() => setFiltersCollapsed((v) => !v)}
            value={filters}
            onChange={setFilters}
            relationOptions={relationFilterOptions}
            tagGroups={tagGroups}
            subtypeOptions={subtypeOptions}
            catalog={fieldCatalog}
            relSubtypes={relSubtypes}
            stakeholderFacets={stakeholderFacets}
            search={search}
            onClearAll={() => {
              setFilters(clearCardFilterValues);
              setSearch("");
            }}
            disabledReason={cardTypeKey ? undefined : t("lifecycle.filtersNeedType")}
          />
        </>
      }
      legend={
        <Box sx={{ display: "flex", gap: 2, flexWrap: "wrap", alignItems: "center" }}>
          {filtersActive && (
            <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 600 }}>
              {t("lifecycle.matchCount", { shown: items.length, total: scopedData?.length ?? 0 })}
            </Typography>
          )}
          {useCustomDates && customColorLegend ? (
            <>
              <ReportLegend
                items={customColorLegend}
              />
              <Box sx={{ display: "flex", alignItems: "center", gap: 0.5 }}>
                <Box sx={{ width: 12, height: 12, borderRadius: "50%", bgcolor: UNSET_BAR_COLOR, flexShrink: 0 }} />
                <Typography variant="caption" color="text.secondary">{t("lifecycle.notSet")}</Typography>
              </Box>
            </>
          ) : (
            <>
              <ReportLegend items={PHASES.map((p) => ({ label: t(p.labelKey), color: p.color }))} />
              {PHASES.map((p) => (
                <Chip key={p.key} size="small" label={`${phaseCounts[p.key]}`} sx={{ bgcolor: p.color, color: "common.white", fontWeight: 600, fontSize: "0.7rem", height: 20 }} />
              ))}
            </>
          )}
        </Box>
      }
    >
      {!useCustomDates && eolCount > 0 && (
        <Alert severity="warning" sx={{ mb: 2 }} icon={<MaterialSymbol icon="warning" size={20} />}>
          {t("lifecycle.eolAlert", { count: eolCount })}
        </Alert>
      )}

      {view === "chart" ? (
        <Paper variant="outlined" sx={{ p: 2 }}>
          {items.length === 0 ? (
            <Typography color="text.secondary" sx={{ py: 4, textAlign: "center" }}>{t("lifecycle.noData")}</Typography>
          ) : (
            <Box sx={{ display: "flex" }}>
              {/* Fixed name column — wider when relation rows need the room */}
              <Box sx={{ width: hasRelRows ? 280 : 200, flexShrink: 0, pr: 1 }}>
                <Box sx={{ height: 24, mb: 1, display: "flex", alignItems: "center" }}>
                  {hasRelRows && expandAllButton}
                </Box>
                {displayRows.map((row) => {
                  if (row.kind === "relation") {
                    const ended = relationLifecycleState(row.entry.lifecycle, todayMs) === "ended";
                    return (
                      <Box
                        key={row.key}
                        data-export-row
                        data-relation-row
                        sx={{
                          display: "flex",
                          alignItems: "center",
                          gap: 0.75,
                          height: 28,
                          paddingInlineStart: 4,
                          cursor: "pointer",
                          opacity: ended ? 0.6 : 1,
                          "&:hover": { bgcolor: "action.hover" },
                        }}
                        onClick={() => setSidePanelCardId(row.entry.related_id)}
                      >
                        <Box
                          sx={{
                            width: 8,
                            height: 8,
                            borderRadius: "50%",
                            flexShrink: 0,
                            bgcolor: typeColor(row.entry.related_type) ?? "text.disabled",
                          }}
                        />
                        <Tooltip title={relationSentence(row)}>
                          <Box sx={{ minWidth: 0, display: "flex", flexDirection: "column" }}>
                            <Typography variant="body2" noWrap sx={{ fontSize: "0.8rem", lineHeight: 1.2 }}>
                              {row.entry.related_name}
                            </Typography>
                            <Typography variant="caption" color="text.secondary" noWrap sx={{ fontSize: "0.68rem", lineHeight: 1.1 }}>
                              {row.verb}
                            </Typography>
                          </Box>
                        </Tooltip>
                      </Box>
                    );
                  }
                  const item = row.item;
                  const cp = currentPhase(item.lifecycle);
                  const isEol = !useCustomDates && cp === "endOfLife";
                  return (
                    <Box
                      key={row.key}
                      data-export-row
                      sx={{ display: "flex", alignItems: "center", gap: 0.5, height: 32, cursor: "pointer", "&:hover": { bgcolor: "action.hover" } }}
                      onClick={() => setSidePanelCardId(item.id)}
                    >
                      {relationToggle(row)}
                      {isEol && <MaterialSymbol icon="warning" size={14} color={STATUS_COLORS.error} />}
                      <Typography variant="body2" noWrap sx={{ fontWeight: isEol ? 600 : 400, minWidth: 0 }}>
                        {item.name}
                      </Typography>
                      {row.relationCount > 0 && (
                        // The number only, so a long card name keeps its room;
                        // the sentence is its tooltip and the chevron's label.
                        <Tooltip title={t("lifecycle.relationCount", { count: row.relationCount })}>
                          <Typography
                            variant="caption"
                            color="text.secondary"
                            data-relation-count
                            sx={{
                              flexShrink: 0,
                              marginInlineStart: "auto",
                              px: 0.75,
                              borderRadius: 1,
                              bgcolor: "action.selected",
                              lineHeight: 1.6,
                            }}
                          >
                            {row.relationCount}
                          </Typography>
                        </Tooltip>
                      )}
                    </Box>
                  );
                })}
              </Box>

              {/* Scrollable timeline */}
              <Box ref={timelineRef} sx={{ flex: 1, overflowX: "auto" }}>
                <Box sx={{ position: "relative", width: `${contentPct}%`, minWidth: "100%" }}>
                  {/* Date axis */}
                  <Box sx={{ position: "relative", height: 24, borderBottom: 1, borderColor: "divider", mb: 1 }}>
                    {ticks.map((t) => (
                      <Typography
                        key={t.label}
                        variant="caption"
                        sx={{ position: "absolute", left: `${t.pct}%`, transform: "translateX(-50%)", color: "text.secondary", fontSize: "0.7rem" }}
                      >
                        {t.label}
                      </Typography>
                    ))}
                  </Box>

                  {/* Timeline bars */}
                  {displayRows.map((row) => {
                    if (row.kind === "relation") {
                      const ended = relationLifecycleState(row.entry.lifecycle, todayMs) === "ended";
                      return (
                        <Box
                          key={row.key}
                          data-relation-row
                          sx={{
                            position: "relative",
                            height: 28,
                            cursor: "pointer",
                            opacity: ended ? 0.5 : 1,
                            "&:hover": { bgcolor: "action.hover" },
                          }}
                          onClick={() => setSidePanelCardId(row.entry.related_id)}
                        >
                          <LifecyclePhaseBar
                            dense
                            lifecycle={row.entry.lifecycle}
                            axis={barAxis}
                            phaseLabel={phaseLabel}
                            formatDate={fmtDate}
                            titlePrefix={relationSentence(row)}
                          />
                        </Box>
                      );
                    }
                    const item = row.item;
                    if (useCustomDates && startDateKey && endDateKey) {
                      // Custom date range mode: single bar from start to end date field
                      const startMs = parseDate(item.attributes?.[startDateKey] as string);
                      const endMs = parseDate(item.attributes?.[endDateKey] as string);
                      if (!startMs && !endMs) {
                        return <Box key={item.id} sx={{ height: 32 }} />;
                      }
                      const barStart = startMs ?? endMs!;
                      const barEnd = endMs ?? totalMax;
                      const left = ((barStart - totalMin) / totalRange) * 100;
                      const width = Math.max(((barEnd - barStart) / totalRange) * 100, 0.5);
                      const barColor = getCustomBarColor(item);
                      const colorLabel = getCustomColorLabel(item);
                      const tipText = `${fmtDate(item.attributes?.[startDateKey] as string)} \u2192 ${fmtDate(item.attributes?.[endDateKey] as string)} \u00B7 ${colorLabel}`;

                      return (
                        <Box
                          key={item.id}
                          sx={{ position: "relative", height: 32, cursor: "pointer", "&:hover": { bgcolor: "action.hover" } }}
                          onClick={() => setSidePanelCardId(item.id)}
                        >
                          <Box sx={{ position: "absolute", top: 8, left: 0, right: 0, height: 16 }}>
                            <Tooltip title={tipText}>
                              <Box
                                sx={{
                                  position: "absolute",
                                  left: `${left}%`,
                                  width: `${width}%`,
                                  height: "100%",
                                  bgcolor: barColor,
                                  borderRadius: "3px",
                                }}
                              />
                            </Tooltip>
                          </Box>
                        </Box>
                      );
                    }

                    // Standard lifecycle phases mode
                    return (
                      <Box
                        key={item.id}
                        sx={{ position: "relative", height: 32, cursor: "pointer", "&:hover": { bgcolor: "action.hover" } }}
                        onClick={() => setSidePanelCardId(item.id)}
                      >
                        <LifecyclePhaseBar
                          lifecycle={item.lifecycle}
                          axis={barAxis}
                          phaseLabel={phaseLabel}
                          formatDate={fmtDate}
                        />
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
                      borderLeft: `2px dashed ${STATUS_COLORS.error}`,
                      pointerEvents: "none",
                      zIndex: 1,
                    }}
                  />
                </Box>
              </Box>
            </Box>
          )}
        </Paper>
      ) : (
        <Paper variant="outlined" sx={{ overflow: "auto" }}>
          <Table size="small" stickyHeader>
            <TableHead>
              <TableRow>
                <TableCell>
                  {hasRelRows && expandAllButton}
                  <TableSortLabel active={effectiveSortK === "name"} direction={effectiveSortK === "name" ? sortD : "asc"} onClick={() => sort("name")}>{t("common:labels.name")}</TableSortLabel>
                </TableCell>
                <TableCell><TableSortLabel active={effectiveSortK === "type"} direction={effectiveSortK === "type" ? sortD : "asc"} onClick={() => sort("type")}>{t("common:labels.type")}</TableSortLabel></TableCell>
                {useCustomDates ? (
                  <>
                    <TableCell><TableSortLabel active={effectiveSortK === "startDate"} direction={effectiveSortK === "startDate" ? sortD : "asc"} onClick={() => sort("startDate")}>{dateFields.find((f) => f.key === startDateKey)?.label || t("lifecycle.start")}</TableSortLabel></TableCell>
                    <TableCell><TableSortLabel active={effectiveSortK === "endDate"} direction={effectiveSortK === "endDate" ? sortD : "asc"} onClick={() => sort("endDate")}>{dateFields.find((f) => f.key === endDateKey)?.label || t("lifecycle.end")}</TableSortLabel></TableCell>
                    <TableCell><TableSortLabel active={effectiveSortK === "status"} direction={effectiveSortK === "status" ? sortD : "asc"} onClick={() => sort("status")}>{colorByOptions.find((o) => o.key === customColorBy)?.label || t("lifecycle.status")}</TableSortLabel></TableCell>
                  </>
                ) : (
                  <>
                    <TableCell><TableSortLabel active={effectiveSortK === "phase"} direction={effectiveSortK === "phase" ? sortD : "asc"} onClick={() => sort("phase")}>{t("lifecycle.currentPhase")}</TableSortLabel></TableCell>
                    {PHASES.map((p) => (
                      <TableCell key={p.key}>
                        <TableSortLabel active={effectiveSortK === p.key} direction={effectiveSortK === p.key ? sortD : "asc"} onClick={() => sort(p.key)}>
                          {t(p.labelKey)}
                        </TableSortLabel>
                      </TableCell>
                    ))}
                  </>
                )}
              </TableRow>
            </TableHead>
            <TableBody>
              {displayRows.map((row) => {
                if (row.kind === "relation") {
                  const state = relationLifecycleState(row.entry.lifecycle, todayMs);
                  const lc = row.entry.lifecycle;
                  return (
                    <TableRow
                      key={row.key}
                      hover
                      data-relation-row
                      sx={{ cursor: "pointer", opacity: state === "ended" ? 0.6 : 1 }}
                      onClick={() => setSidePanelCardId(row.entry.related_id)}
                    >
                      <TableCell sx={{ paddingInlineStart: 5 }}>
                        <Typography variant="body2">{row.entry.related_name}</Typography>
                        {/* Unseen, but an export reads "Other card · verb". */}
                        <span hidden> · </span>
                        <Typography variant="caption" color="text.secondary">{row.verb}</Typography>
                      </TableCell>
                      <TableCell>{cardTypeLabel(row.entry.related_type)}</TableCell>
                      <TableCell>
                        <Chip
                          size="small"
                          label={t(`lifecycle.relationState.${state}`)}
                          sx={phaseChipSx(RELATION_STATE_COLORS[state])}
                        />
                      </TableCell>
                      {PHASES.map((p) => <TableCell key={p.key}>{fmtDate(lc[p.key])}</TableCell>)}
                    </TableRow>
                  );
                }
                const d = row.item;
                if (useCustomDates) {
                  const colorLabel = getCustomColorLabel(d);
                  const barColor = getCustomBarColor(d);
                  const hasColor = barColor !== UNSET_BAR_COLOR;
                  return (
                    <TableRow key={d.id} hover sx={{ cursor: "pointer" }} onClick={() => setSidePanelCardId(d.id)}>
                      <TableCell sx={{ fontWeight: 500 }}>{d.name}</TableCell>
                      <TableCell>{cardTypeLabel(d.type)}</TableCell>
                      <TableCell>{fmtDate(d.attributes?.[startDateKey] as string)}</TableCell>
                      <TableCell>{fmtDate(d.attributes?.[endDateKey] as string)}</TableCell>
                      <TableCell>
                        {hasColor ? (
                          <Chip size="small" label={colorLabel} sx={{ bgcolor: barColor, color: "common.white", fontWeight: 600, height: 22, fontSize: "0.72rem" }} />
                        ) : (
                          <Typography variant="body2" color="text.secondary">{"\u2014"}</Typography>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                }
                // currentPhase always answers one of PHASES.
                const phase = PHASES[phaseRank(currentPhase(d.lifecycle))];
                return (
                  <TableRow key={d.id} hover sx={{ cursor: "pointer" }} onClick={() => setSidePanelCardId(d.id)}>
                    <TableCell sx={{ fontWeight: 500 }}>
                      {hasRelRows ? (
                        <Box sx={{ display: "flex", alignItems: "center", gap: 0.5 }}>
                          {relationToggle(row)}
                          {d.name}
                        </Box>
                      ) : (
                        d.name
                      )}
                    </TableCell>
                    <TableCell>{cardTypeLabel(d.type)}</TableCell>
                    <TableCell>
                      <Chip size="small" label={t(phase.labelKey)} sx={phaseChipSx(phase.color)} />
                    </TableCell>
                    {PHASES.map((p) => <TableCell key={p.key}>{fmtDate(d.lifecycle[p.key])}</TableCell>)}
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
        reportType="lifecycle"
        config={getConfig()}
        thumbnail={thumbnail}
      />
    </ReportShell>
  );
}
