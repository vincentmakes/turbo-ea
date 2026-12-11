import { useEffect, useState, useMemo, useCallback } from "react";
import { useTranslation } from "react-i18next";
import { alpha, useTheme, type PaletteMode } from "@mui/material/styles";
import Box from "@mui/material/Box";
import TextField from "@mui/material/TextField";
import MenuItem from "@mui/material/MenuItem";
import CircularProgress from "@mui/material/CircularProgress";
import Alert from "@mui/material/Alert";
import Typography from "@mui/material/Typography";
import Tooltip from "@mui/material/Tooltip";
import Chip from "@mui/material/Chip";
import FormControlLabel from "@mui/material/FormControlLabel";
import Switch from "@mui/material/Switch";
import ReportShell from "./ReportShell";
import SaveReportDialog from "./SaveReportDialog";
import TimelineSlider from "@/components/TimelineSlider";
import FilterSelect, { EMPTY_FILTER_KEY } from "@/components/FilterSelect";
import CardScopeFilter from "@/components/CardScopeFilter";
import type { CardScopeOption } from "@/components/CardScopeDialog";
import TagPicker from "@/components/TagPicker";
import type { TagGroup } from "@/types";
import { expandSides, sideKey } from "@/lib/relationSort";
import MaterialSymbol from "@/components/MaterialSymbol";
import CardDetailSidePanel from "@/components/CardDetailSidePanel";
import ColumnCountPicker from "@/components/ColumnCountPicker";
import {
  columnGridProps,
  isColumnCount,
  nestedColumns,
  nestedGridProps,
  CARD_TITLE_MIN_WIDTH,
  DEFAULT_COLUMNS,
  type ColumnCount,
} from "@/components/cardColumns";
import ReportCardListPanel, { type ReportCardListItem } from "./ReportCardListPanel";
import ReportFilterSection from "./ReportFilterSection";
import { isAliveAtDate, isRetiredByDate } from "./portfolioHelpers";
import { appRelationsAtDate, capabilityIdsAtDate, capabilityLinkInEffect } from "./capabilityLinks";
import {
  classifyTimelineChange,
  computeTimelineMilestones,
  computeTimelineRange,
} from "./timelineRange";
import {
  PULSE_COLORS,
  TIMELINE_PULSE_KEYFRAMES,
  useMilestoneSpotlight,
} from "./useMilestoneSpotlight";
import type { ContainerPulseKind, PulseKind } from "./useMilestoneSpotlight";
import {
  buildInventorySliceUrl,
  type InventorySliceFilters,
} from "./portfolioInventoryLink";
import { api, isAbortError } from "@/api/client";
import { useAbortableEffect } from "@/hooks/useLatestRequest";
import { isHexColor, readableTextColor } from "@/lib/color";
import {
  MULTIPLE_KEY,
  facetBucket,
  facetLegend,
  matchesFacet,
  pickFacetFields,
  rawValues,
  resolveFacetField,
  type BucketLabels,
  type FacetLabels,
} from "@/lib/fieldFacets";
import {
  buildFilterCatalog,
  catalogKinds,
  countActiveConditions,
  matchesConditions,
  restoreAttrConditions,
  restoreFilterFields,
  withActiveFilterFields,
} from "@/lib/fieldFilters";
import type { AttrCondition, FilterKind } from "@/lib/fieldFilters";
import { useOptionalAuthUser } from "@/hooks/AuthContext";
import { usePermissions } from "@/hooks/usePermissions";
import type { FieldFilterState, FilterCatalog } from "@/lib/fieldFilters";
import FieldFilters from "@/components/filters/FieldFilters";
import {
  CARD_TYPE_COLORS,
  CHART_LABEL_ON_DARK,
  EOL_WARNING_COLOR,
  SCREEN_INK,
  STATUS_COLORS,
} from "@/theme";
import { HEAT_EMPTY, heatInk, heatShade } from "./heatScale";
import { isAttribution, splitShare, type Attribution } from "./costAttribution";
import { useCurrency } from "@/hooks/useCurrency";
import { useDateFormat } from "@/hooks/useDateFormat";
import { useMetamodel } from "@/hooks/useMetamodel";
import { useSavedReport } from "@/hooks/useSavedReport";
import { useThumbnailCapture } from "@/hooks/useThumbnailCapture";
import { useTimeline } from "@/hooks/useTimeline";
import { applyScope, useCardScope } from "@/hooks/useCardScope";
import {
  useTypeLabel,
  useFieldLabel,
  useOptionLabel,
  useRelationLabel,
  useResolveLabel,
} from "@/hooks/useResolveLabel";

/* ------------------------------------------------------------------ */
/*  Types                                                              */
/* ------------------------------------------------------------------ */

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

interface SectionDef {
  section: string;
  fields: FieldDef[];
  translations?: Record<string, string>;
  hideInFilters?: boolean;
}

interface AppData {
  id: string;
  name: string;
  subtype?: string;
  attributes?: Record<string, unknown>;
  lifecycle?: Record<string, string>;
  org_ids: string[];
  /** Related card ids keyed by CARD type — the union across every relation type
   *  reaching that type. */
  related_by_type?: Record<string, string[]>;
  /** The same, keyed by RELATION type, so "owned by" filters apart from
   *  "used by" when several relation types reach one card type. */
  related_by_rel_type?: Record<string, string[]>;
  /** The dates of the dated entries of `related_by_rel_type`
   *  (`appRelationsAtDate`, `capabilityLinks.ts`). Absent = always in effect. */
  related_link_lifecycles?: Record<string, Record<string, Record<string, string>[]>>;
  tag_ids?: string[];
  /** Every readable capability this app links to, landscape-wide — the
   *  denominator of a split cost share. */
  capability_ids?: string[];
}

interface TagGroupDef {
  id: string;
  name: string;
  mode: string;
  tags: { id: string; name: string; color?: string }[];
}

/** A relation type reaching Application, for per-relationship filter facets. */
interface RelationTypeRef {
  key: string;
  label: string;
  reverse_label?: string;
  source_type_key: string;
  target_type_key: string;
  other_type_key: string;
  translations?: Record<string, Record<string, string>>;
}

interface FilterableTypeRef {
  id: string;
  name: string;
  type: string;
}

interface CapItem {
  id: string;
  name: string;
  parent_id: string | null;
  app_count: number;
  total_cost: number;
  risk_count: number;
  attributes?: Record<string, unknown>;
  apps: AppData[];
  /** Per application whose every link here is a dated relation: those
   *  relations' lifecycles (`capabilityLinks.ts`). Absent for an undated link. */
  app_link_lifecycles?: Record<string, Record<string, string>[]>;
}

// Removed OrgRef — now using filterable_types from the API

type Metric = "app_count" | "total_cost" | "risk_count";

/* ------------------------------------------------------------------ */
/*  Constants                                                          */
/* ------------------------------------------------------------------ */

const METRIC_OPTIONS: { key: Metric; labelKey: string; icon: string }[] = [
  { key: "app_count", labelKey: "capabilityMap.metricAppCount", icon: "apps" },
  { key: "total_cost", labelKey: "capabilityMap.metricTotalCost", icon: "payments" },
  { key: "risk_count", labelKey: "capabilityMap.metricRiskCount", icon: "warning" },
];

const UNSET_COLOR = alpha(STATUS_COLORS.neutral, 0.2);

/** A persisted config is free-form JSON, so a restored metric is checked. */
function isMetric(value: unknown): value is Metric {
  return METRIC_OPTIONS.some((o) => o.key === value);
}

/** What the "No color" sentinel used to be. Field keys can be "none" too, so it
 *  now means "no colour" only on a type with no field keyed that way. */
const LEGACY_NO_COLOR = "none";

/* ------------------------------------------------------------------ */
/*  Helpers                                                            */
/* ------------------------------------------------------------------ */

/** Labels for a facet field's Yes / No options and its two non-option buckets. */
type ColorLabels = FacetLabels & BucketLabels;

/** The labels an app's colour bucket is named with, in the current locale. */
function useColorLabels(): ColorLabels {
  const { t } = useTranslation(["reports", "common"]);
  return useMemo(
    () => ({
      yes: t("common:labels.yes"),
      no: t("common:labels.no"),
      notSet: t("capabilityMap.notSet"),
      multiple: t("portfolio.multiple"),
    }),
    [t],
  );
}

function nodeMetric(node: CapNode, metric: Metric): number {
  if (metric === "app_count") return node.deepAppCount;
  if (metric === "total_cost") return node.deepCost;
  if (metric === "risk_count") return node.deepRiskCount;
  return 0;
}

/** Where `value` sits between the scale's ends, 0 (palest) to 1 (deepest).
 *  The ends are taken from the values themselves, so every value is inside. */
function heatRatio(value: number, min: number, max: number): number {
  return (value - min) / (max - min);
}

function heatColor(
  value: number,
  min: number,
  max: number,
  metric: Metric,
  mode: PaletteMode,
): string {
  if (max === min) return HEAT_EMPTY;
  return heatShade(metric === "risk_count" ? "risk" : "amount", heatRatio(value, min, max), mode);
}

function getAppColor(
  app: AppData,
  colorBy: string,
  selectFields: FieldDef[],
  labels: ColorLabels,
  defaultColor: string = CARD_TYPE_COLORS.Application,
): string {
  if (!colorBy) return defaultColor;
  const fd = selectFields.find((f) => f.key === colorBy);
  if (!fd) return UNSET_COLOR;
  return facetBucket(fd, (app.attributes || {})[colorBy], labels).color ?? UNSET_COLOR;
}

function getAppColorLabel(
  app: AppData,
  colorBy: string,
  selectFields: FieldDef[],
  labels: ColorLabels,
): string | null {
  if (!colorBy) return null;
  const raw = (app.attributes || {})[colorBy];
  const fd = selectFields.find((f) => f.key === colorBy);
  if (!fd) return rawValues(raw).join(", ") || null;
  const bucket = facetBucket(fd, raw, labels);
  return bucket.kind === "unset" ? null : bucket.label;
}

/** The text / number / date conditions an app is matched against. */
interface AppConditions {
  values: Record<string, AttrCondition>;
  kinds: ReadonlyMap<string, FilterKind>;
}

/**
 * Filter an app based on active attribute, relation and tag filters. The
 * timeline date is deliberately NOT part of this matcher: the milestone
 * marks/delta/pills are computed from the statically-filtered set, and the
 * alive-at-date check is applied separately by the caller.
 */
function matchesFilters(
  app: AppData,
  attrFilters: Record<string, string[]>,
  relationFilters: Record<string, string[]>,
  tagFilterIds: string[],
  tagGroups: TagGroupDef[],
  /** Every known relation-type key, so a filter keyed by a relation type is
   *  told apart from one keyed by a card type. Absent = all card types, which
   *  is how every saved report written before this behaves. */
  relTypeKeys?: ReadonlySet<string>,
  /** The card's own facet fields: a filter on one of them goes through the
   *  shared facet rule (Yes / No for a boolean, any-of for a multi-select). */
  fields: FieldDef[] = [],
  /** Text / number / date conditions and the reader's catalog kinds: a
   *  condition applies only on a field in the catalog (`lib/fieldFilters.ts`). */
  conditions?: AppConditions,
): boolean {
  // Attribute filters
  const attrs = app.attributes || {};
  if (!matchesConditions(attrs, conditions?.values, conditions?.kinds)) return false;
  for (const [key, vals] of Object.entries(attrFilters)) {
    if (vals.length === 0) continue;
    const facet = fields.find((f) => f.key === key);
    if (facet) {
      if (matchesFacet(facet, attrs[key], vals, EMPTY_FILTER_KEY)) continue;
      return false;
    }
    const v = attrs[key] as string | undefined;
    const isEmpty = v === undefined || v === null || v === "";
    const wantEmpty = vals.includes(EMPTY_FILTER_KEY);
    const realVals = vals.filter((x) => x !== EMPTY_FILTER_KEY);
    if (wantEmpty && isEmpty) continue;
    if (realVals.length > 0 && realVals.includes(v as string)) continue;
    return false;
  }
  // Relation filters. A key is a CARD type ("related to an Organization at
  // all") or a RELATION type ("owned by an Organization").
  const byType = app.related_by_type || {};
  const byRelType = app.related_by_rel_type || {};
  for (const [key, ids] of Object.entries(relationFilters)) {
    if (ids.length === 0) continue;
    // `org_ids` is the Organization list, from payloads that predate
    // `related_by_type`; it says nothing about any other card type.
    const appRelIds = relTypeKeys?.has(key)
      ? (byRelType[key] ?? [])
      : (byType[key] ?? (key === "Organization" ? app.org_ids : undefined) ?? []);
    const wantEmpty = ids.includes(EMPTY_FILTER_KEY);
    const realIds = ids.filter((x) => x !== EMPTY_FILTER_KEY);
    if (wantEmpty && appRelIds.length === 0) continue;
    if (realIds.length > 0 && realIds.some((id) => appRelIds.includes(id))) continue;
    return false;
  }
  // Tag filters (OR within a group, AND across groups) — bucket the flat
  // selection by tag_group_id before matching.
  if (tagFilterIds.length > 0) {
    const appTagIds = new Set(app.tag_ids || []);
    const selectedSet = new Set(tagFilterIds);
    for (const group of tagGroups) {
      const pickedInGroup = group.tags
        .filter((tag) => selectedSet.has(tag.id))
        .map((tag) => tag.id);
      if (pickedInGroup.length === 0) continue;
      if (!pickedInGroup.some((id) => appTagIds.has(id))) return false;
    }
  }
  return true;
}

/* ------------------------------------------------------------------ */
/*  Tree builder                                                       */
/* ------------------------------------------------------------------ */

interface CapNode extends CapItem {
  children: CapNode[];
  level: number;
  /** Filtered apps directly linked to this capability */
  filteredApps: AppData[];
  /** All unique filtered apps in this node + all descendants (deduplicated) */
  deepUniqueApps: Map<string, AppData>;
  /** Count of unique filtered apps in this subtree */
  deepAppCount: number;
  /** Sum of costs from deepUniqueApps */
  deepCost: number;
  /** Count of apps with endOfLife from deepUniqueApps */
  deepRiskCount: number;
}

function buildTree(
  items: CapItem[],
  attrFilters: Record<string, string[]>,
  relationFilters: Record<string, string[]>,
  tagFilterIds: string[],
  tagGroups: TagGroupDef[],
  timelineDate: number,
  costFieldKeys: string[],
  /** Retiring apps transiently kept visible while a retirement mark's
   *  spotlight runs — the map hides retired apps, so the pulse needs a ghost
   *  to point at. */
  revealedForPulse: Set<string>,
  relTypeKeys?: ReadonlySet<string>,
  fields: FieldDef[] = [],
  /** "full": an app's whole cost counts on every branch it supports.
   *  "split": only the share of its capabilities inside the branch. */
  attribution: Attribution = "full",
  conditions?: AppConditions,
): CapNode[] {
  const nodeMap = new Map<string, CapNode>();
  const itemById = new Map(items.map((i) => [i.id, i]));
  for (const item of items) {
    // An application sits under the capability while it is alive AND the
    // relation linking the two is in effect at the date; a relation filter
    // matches through the relations in effect at the date only.
    const filteredApps = item.apps.filter(
      (a) =>
        matchesFilters(appRelationsAtDate(a, timelineDate), attrFilters, relationFilters, tagFilterIds, tagGroups, relTypeKeys, fields, conditions) &&
        (isAliveAtDate(a.lifecycle, timelineDate) || revealedForPulse.has(a.id)) &&
        capabilityLinkInEffect(item, a.id, timelineDate),
    );
    nodeMap.set(item.id, {
      ...item,
      children: [],
      level: 0,
      filteredApps,
      deepUniqueApps: new Map(),
      deepAppCount: 0,
      deepCost: 0,
      deepRiskCount: 0,
    });
  }

  // A scope is applied to `items` *before* this runs (see `scopedData`), so a
  // scoped capability's parent is simply absent and it lands here as a root.
  // Re-levelling then falls out of the existing pass below: a scoped L3
  // becomes level 1, so "Display Depth: Level 2" keeps meaning "two tiers from
  // what I'm looking at" wherever the user scoped (#954). Deep metrics follow
  // too — `propagate` only walks these roots, so an application supporting a
  // capability outside the scope drops out of the counts.
  const roots: CapNode[] = [];
  for (const node of nodeMap.values()) {
    if (node.parent_id && nodeMap.has(node.parent_id)) {
      nodeMap.get(node.parent_id)!.children.push(node);
    } else {
      roots.push(node);
    }
  }

  // Set levels & sort children. Macro Capabilities (cards with
  // attributes.capabilityLevel === "Macro") sit above L1 and must start at
  // level 0 so their L1 children resolve to level 1 — otherwise the level
  // dropdown ("Level 1" / "Level 2" / …) silently labels every tier one
  // off when macros are present. Mixed roots are OK: only the macro roots
  // start at 0; non-macro roots keep starting at 1.
  function setLevel(nodes: CapNode[], lvl: number) {
    for (const n of nodes) {
      n.level = lvl;
      n.children.sort((a, b) => a.name.localeCompare(b.name));
      setLevel(n.children, lvl + 1);
    }
  }
  roots.sort((a, b) => a.name.localeCompare(b.name));
  const macroRoots = roots.filter((r) => r.attributes?.capabilityLevel === "Macro");
  const nonMacroRoots = roots.filter((r) => r.attributes?.capabilityLevel !== "Macro");
  setLevel(macroRoots, 0);
  setLevel(nonMacroRoots, 1);

  // Propagate unique apps upward (bottom-up) and compute deep metrics. Each
  // call also returns the capability ids of its subtree (the node and every
  // descendant), which a split cost share is measured against.
  function propagate(n: CapNode): { apps: Map<string, AppData>; caps: Set<string> } {
    const map = new Map<string, AppData>();
    const subtree = new Set<string>([n.id]);
    for (const a of n.filteredApps) map.set(a.id, a);
    for (const ch of n.children) {
      const sub = propagate(ch);
      for (const [id, a] of sub.apps) map.set(id, a);
      for (const id of sub.caps) subtree.add(id);
    }
    n.deepUniqueApps = map;
    n.deepAppCount = map.size;
    n.deepCost = 0;
    n.deepRiskCount = 0;
    for (const app of map.values()) {
      const attrs = app.attributes || {};
      let cost = 0;
      for (const ck of costFieldKeys) {
        cost += (attrs[ck] as number) || 0;
      }
      if (attribution === "split" && app.capability_ids) {
        // Shared only between the capabilities it is linked to at the date.
        const caps = capabilityIdsAtDate(app.capability_ids, app.id, itemById, timelineDate);
        cost = splitShare(cost, caps.filter((id) => subtree.has(id)).length, caps.length);
      }
      n.deepCost += cost;
      if (app.lifecycle?.endOfLife) n.deepRiskCount++;
    }
    return { apps: map, caps: subtree };
  }
  for (const r of roots) propagate(r);

  return roots;
}

/**
 * Get the apps that should be DISPLAYED at a given node, considering the
 * display level.  Apps are shown at their deepest visible capability only.
 */
function getVisibleApps(node: CapNode, displayLevel: number): AppData[] {
  const isLeaf = node.level >= displayLevel || node.children.length === 0;

  if (isLeaf) {
    return Array.from(node.deepUniqueApps.values());
  }

  // Non-leaf: only show apps that are NOT in any child subtree
  const childAppIds = new Set<string>();
  for (const ch of node.children) {
    for (const id of ch.deepUniqueApps.keys()) childAppIds.add(id);
  }
  return node.filteredApps.filter((a) => !childAppIds.has(a.id));
}

function getMaxLevel(nodes: CapNode[]): number {
  let mx = 0;
  function walk(ns: CapNode[]) {
    for (const n of ns) {
      mx = Math.max(mx, n.level);
      walk(n.children);
    }
  }
  walk(nodes);
  return mx;
}

/* ------------------------------------------------------------------ */
/*  Sub-components                                                     */
/* ------------------------------------------------------------------ */

function AppChip({
  app,
  colorBy,
  selectFields,
  onClick,
  pulse,
  dimmed,
}: {
  app: AppData;
  colorBy: string;
  selectFields: FieldDef[];
  onClick: () => void;
  /** Mark-click spotlight: this chip's card changes at the clicked mark. */
  pulse?: PulseKind;
  /** A spotlight is running and this chip is not part of it. */
  dimmed?: boolean;
}) {
  // Metamodel Application color (admin-editable) when not coloring by field.
  const { getType } = useMetamodel();
  const appDefault = getType("Application")?.color || CARD_TYPE_COLORS.Application;
  const labels = useColorLabels();
  const color = getAppColor(app, colorBy, selectFields, labels, appDefault);
  const colorLabel = getAppColorLabel(app, colorBy, selectFields, labels);
  // `readableTextColor` answers white for a dark fill, so anything else is a light one.
  const light = readableTextColor(color) !== CHART_LABEL_ON_DARK;
  // The "no value" colour is a wash, not a fill: the card's paper shows through
  // it, so the theme owns its text (UI_GUIDELINES §3.18). White on it was 1.2:1
  // in the light theme.
  const ink = !isHexColor(color) ? "text.primary" : light ? SCREEN_INK.onLightFill : "common.white";
  const tip = colorLabel ? `${app.name} \u2014 ${colorLabel}` : app.name;

  return (
    <Tooltip title={tip}>
      <Chip
        size="small"
        label={app.name}
        onClick={(e) => {
          e.stopPropagation();
          onClick();
        }}
        sx={{
          bgcolor: color,
          color: ink,
          fontWeight: 500,
          fontSize: "0.7rem",
          maxWidth: 160,
          cursor: "pointer",
          "&:hover": { opacity: 0.85 },
          ...(dimmed && { opacity: 0.3, transition: "opacity 0.2s, box-shadow 0.2s" }),
          ...(pulse && {
            boxShadow: `0 0 0 3px ${PULSE_COLORS[pulse]}55`,
            animation: `tl-pulse-${pulse} 0.65s ease-in-out 2`,
          }),
        }}
      />
    </Tooltip>
  );
}

function CapabilityCard({
  node,
  displayLevel,
  columns,
  depth = 1,
  showApps,
  colorBy,
  selectFields,
  metric,
  minVal,
  maxVal,
  onCapClick,
  onAppClick,
  fmtCost,
  pulseCards,
  pulsing,
  pulsedCaps,
}: {
  node: CapNode;
  displayLevel: number;
  /** The toolbar's top-level pick; the children grid tapers from it. */
  columns: ColumnCount;
  /** 1-based depth of THIS card, relative to the rendered root. */
  depth?: number;
  showApps: boolean;
  colorBy: string;
  selectFields: FieldDef[];
  metric: Metric;
  /** The heat scale's ends: zero, or the lowest value when one is negative,
   *  up to the highest value. */
  minVal: number;
  maxVal: number;
  onCapClick: (cap: CapNode) => void;
  onAppClick: (id: string) => void;
  fmtCost: (v: number) => string;
  pulseCards: Record<string, PulseKind>;
  pulsing: boolean;
  /** Capability boxes pulsed on behalf of hidden app chips (Show
   *  Applications off) — a ring only, never a dim: dimming a heatmap box
   *  would read as a data change. */
  pulsedCaps: Map<string, ContainerPulseKind>;
}) {
  const { t } = useTranslation(["reports"]);
  const val = nodeMetric(node, metric);
  // The header's shade decides the ink of everything on it (UI_GUIDELINES §3.18).
  const theme = useTheme();
  const headerFill = heatColor(val, minVal, maxVal, metric, theme.palette.mode);
  const { ink, chip: chipWash } = heatInk(headerFill, theme);
  const fmtVal = (v: number) =>
    metric === "total_cost" ? fmtCost(v) : String(v);

  // Apps to display at THIS node — pushed to deepest visible level
  const visibleApps = useMemo(
    () => getVisibleApps(node, displayLevel),
    [node, displayLevel],
  );

  const boxPulse = pulsedCaps.get(node.id);
  const boxPulseSx = boxPulse
    ? {
        boxShadow: `0 0 0 3px ${PULSE_COLORS[boxPulse]}55`,
        animation: `tl-pulse-${boxPulse} 0.65s ease-in-out 2`,
      }
    : undefined;

  // If this node is at or below the display level, render as a leaf card
  const isLeaf = node.level >= displayLevel || node.children.length === 0;

  if (isLeaf) {
    return (
      <Box
        sx={{
          border: 1,
          borderColor: "divider",
          borderRadius: 2,
          overflow: "hidden",
          bgcolor: "background.paper",
          cursor: "pointer",
          transition: "box-shadow 0.2s",
          "&:hover": { boxShadow: 3 },
          ...boxPulseSx,
        }}
        onClick={() => onCapClick(node)}
      >
        <Box
          sx={{
            p: 1.5,
            bgcolor: headerFill,
            borderBottom:
              showApps && visibleApps.length > 0 ? 1 : "none",
            borderColor: "divider",
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            gap: 1,
          }}
        >
          <Typography
            variant="subtitle2"
            sx={{
              fontWeight: 700,
              flex: 1,
              minWidth: CARD_TITLE_MIN_WIDTH,
              color: ink,
            }}
            noWrap
          >
            {node.name}
          </Typography>
          <Chip
            size="small"
            label={fmtVal(val)}
            sx={{ height: 20, fontSize: "0.7rem", bgcolor: chipWash, color: ink }}
          />
          {node.deepRiskCount > 0 && metric !== "risk_count" && (
            <Tooltip title={t("capabilityMap.eolRisk", { count: node.deepRiskCount })}>
              <Box sx={{ display: "flex" }}>
                <MaterialSymbol icon="warning" size={16} color={EOL_WARNING_COLOR} />
              </Box>
            </Tooltip>
          )}
        </Box>

        {/* Show apps — all unique apps from the subtree */}
        {showApps && visibleApps.length > 0 && (
          <Box sx={{ p: 1, display: "flex", flexWrap: "wrap", gap: 0.5 }}>
            {visibleApps
              .sort((a, b) => a.name.localeCompare(b.name))
              .map((app) => (
                <AppChip
                  key={app.id}
                  app={app}
                  colorBy={colorBy}
                  selectFields={selectFields}
                  onClick={() => onAppClick(app.id)}
                  pulse={pulseCards[app.id]}
                  dimmed={pulsing && !pulseCards[app.id]}
                />
              ))}
          </Box>
        )}
      </Box>
    );
  }

  // Non-leaf: render as a container with children nested inside
  return (
    <Box
      sx={{
        border: 1,
        borderColor: "divider",
        borderRadius: 2,
        overflow: "hidden",
        bgcolor: "background.paper",
        ...boxPulseSx,
      }}
    >
      {/* Header */}
      <Box
        sx={{
          p: 1.5,
          bgcolor: headerFill,
          borderBottom: 1,
          borderColor: "divider",
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          gap: 1,
          cursor: "pointer",
          "&:hover": { opacity: 0.9 },
        }}
        onClick={() => onCapClick(node)}
      >
        <Typography
          variant="subtitle2"
          sx={{
            fontWeight: 700,
            flex: 1,
            minWidth: CARD_TITLE_MIN_WIDTH,
            color: ink,
          }}
          noWrap
        >
          {node.name}
        </Typography>
        <Chip
          size="small"
          label={t("capabilityMap.apps", { count: node.deepAppCount })}
          sx={{ height: 20, fontSize: "0.7rem", bgcolor: chipWash, color: ink }}
        />
        {node.deepRiskCount > 0 && metric !== "risk_count" && (
          <Tooltip title={t("capabilityMap.eolRisk", { count: node.deepRiskCount })}>
            <Box sx={{ display: "flex" }}>
              <MaterialSymbol icon="warning" size={16} color={EOL_WARNING_COLOR} />
            </Box>
          </Tooltip>
        )}
      </Box>

      {/* Show only this node's own apps that aren't in any child subtree */}
      {showApps && visibleApps.length > 0 && (
        <Box sx={{ px: 1.5, pt: 1, display: "flex", flexWrap: "wrap", gap: 0.5 }}>
          {visibleApps
            .sort((a, b) => a.name.localeCompare(b.name))
            .map((app) => (
              <AppChip
                key={app.id}
                app={app}
                colorBy={colorBy}
                selectFields={selectFields}
                onClick={() => onAppClick(app.id)}
                pulse={pulseCards[app.id]}
                dimmed={pulsing && !pulseCards[app.id]}
              />
            ))}
        </Box>
      )}

      {/* Children */}
      <Box {...nestedGridProps(nestedColumns(columns, depth + 1), { gap: 1, sx: { p: 1 } })}>
        {node.children.map((ch) => (
          <Box key={ch.id}>
            <CapabilityCard
              node={ch}
              displayLevel={displayLevel}
              columns={columns}
              depth={depth + 1}
              showApps={showApps}
              colorBy={colorBy}
              selectFields={selectFields}
              metric={metric}
              minVal={minVal}
              maxVal={maxVal}
              onCapClick={onCapClick}
              onAppClick={onAppClick}
              fmtCost={fmtCost}
              pulseCards={pulseCards}
              pulsing={pulsing}
              pulsedCaps={pulsedCaps}
            />
          </Box>
        ))}
      </Box>
    </Box>
  );
}

/* ------------------------------------------------------------------ */
/*  Main component                                                     */
/* ------------------------------------------------------------------ */

export default function CapabilityMapReport() {
  const { t } = useTranslation(["reports", "common"]);
  const theme = useTheme();
  const { fmtShort } = useCurrency();
  const { formatDate } = useDateFormat();
  const { types: metamodelTypes } = useMetamodel();
  const typeLabel = useTypeLabel();
  const relLabel = useRelationLabel();
  const fieldLabel = useFieldLabel();
  const optLabel = useOptionLabel();
  const rl = useResolveLabel();
  const saved = useSavedReport("capability-map");
  const { chartRef, thumbnail, captureAndSave } = useThumbnailCapture(() => saved.setSaveDialogOpen(true));

  // Data
  const [data, setData] = useState<CapItem[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [fieldsSchema, setFieldsSchema] = useState<SectionDef[]>([]);
  const [filterableTypes, setFilterableTypes] = useState<Record<string, FilterableTypeRef[]>>({});
  const [relationTypesData, setRelationTypesData] = useState<RelationTypeRef[]>([]);
  const allRelTypeKeys = useMemo(
    () =>
      new Set(
        relationTypesData.flatMap((rt) =>
          rt.source_type_key === rt.target_type_key
            ? [rt.key, sideKey(rt, true), sideKey(rt, false)]
            : [rt.key],
        ),
      ),
    [relationTypesData],
  );
  const [drawer, setDrawer] = useState<CapNode | null>(null);
  const [sidePanelCardId, setSidePanelCardId] = useState<string | null>(null);

  // Controls
  const [metric, setMetric] = useState<Metric>("app_count");
  // How the Total Cost metric credits an app linked to several capabilities.
  const [attribution, setAttribution] = useState<Attribution>("full");
  const [displayLevel, setDisplayLevel] = useState(2);
  const [columns, setColumns] = useState<ColumnCount>(DEFAULT_COLUMNS);
  const [showApps, setShowApps] = useState(false);
  const [colorBy, setColorBy] = useState("");
  // Timeline slider
  const tl = useTimeline();

  // Dynamic filters
  const [attrFilters, setAttrFilters] = useState<Record<string, string[]>>({});
  const [relationFilters, setRelationFilters] = useState<Record<string, string[]>>({});
  const [tagFilterIds, setTagFilterIds] = useState<string[]>([]);
  // The fields added through "Add filter" (#1425): which rows show, not what
  // matches. Kept by Clear all; Reset empties it.
  const [filterFields, setFilterFields] = useState<string[]>([]);
  // Text / number / date conditions (#1425): values, so Clear all and Reset
  // clear them; applied only on a field in this reader's catalog.
  const [attrConditions, setAttrConditions] = useState<Record<string, AttrCondition>>({});
  const [tagGroupsData, setTagGroupsData] = useState<TagGroupDef[]>([]);
  const [showAllRelFilters, setShowAllRelFilters] = useState(false);
  // Fold the filter block away. Expanded by default; persisted with the rest
  // of the report config, so a missing key means expanded.
  const [filtersCollapsed, setFiltersCollapsed] = useState(false);

  // Narrow the map to chosen capabilities and everything beneath them (#954).
  // The heatmap payload is the complete capability set with parent chains, so
  // the hook takes its hierarchy from `data` and issues no fetch of its own.
  const scope = useCardScope({ typeKey: "BusinessCapability", hierarchy: data });
  const { scopeIds, setScopeIds, effectiveScopeIds } = scope;

  // Load saved report config
  useEffect(() => {
    const cfg = saved.consumeConfig();
    tl.restore(cfg?.timelineDate as number | undefined);
    if (cfg) {
      if (isMetric(cfg.metric)) setMetric(cfg.metric);
      setAttribution(isAttribution(cfg.attribution) ? cfg.attribution : "full");
      if (cfg.displayLevel != null) setDisplayLevel(cfg.displayLevel as number);
      if (isColumnCount(cfg.columns)) setColumns(cfg.columns);
      if (cfg.showApps != null) setShowApps(cfg.showApps as boolean);
      if (cfg.colorBy != null) setColorBy(cfg.colorBy as string);
      if (Array.isArray(cfg.scopeIds)) {
        setScopeIds((cfg.scopeIds as unknown[]).filter((v): v is string => typeof v === "string"));
      }
      if (cfg.attrFilters) setAttrFilters(cfg.attrFilters as Record<string, string[]>);
      if (cfg.relationFilters) setRelationFilters(cfg.relationFilters as Record<string, string[]>);
      // Every field holding a value gets a row of its own, so clearing a value
      // restored without its added row does not unmount the control mid-edit.
      const restoredFields = withActiveFilterFields({
        attrFilters: (cfg.attrFilters as Record<string, string[]> | undefined) ?? {},
        attrConditions: restoreAttrConditions(cfg.attrConditions),
        filterFields: restoreFilterFields(cfg.filterFields),
      });
      setFilterFields(restoredFields.filterFields);
      setAttrConditions(restoredFields.attrConditions);
      if (cfg.filtersCollapsed != null) setFiltersCollapsed(!!cfg.filtersCollapsed);
      // Migrate prior `{groupId: tagIds[]}` shape to a flat `string[]`
      if (cfg.tagFilterIds) {
        setTagFilterIds(cfg.tagFilterIds as string[]);
      } else if (cfg.tagFilters && typeof cfg.tagFilters === "object") {
        const flat: string[] = [];
        for (const vals of Object.values(cfg.tagFilters as Record<string, string[]>)) {
          if (Array.isArray(vals)) flat.push(...vals);
        }
        setTagFilterIds(flat);
      }
      // Backwards compat
      if (cfg.filterOrgs) setRelationFilters((prev) => ({ ...prev, Organization: cfg.filterOrgs as string[] }));
    }
  }, [saved.loadedConfig]); // eslint-disable-line react-hooks/exhaustive-deps

  const getConfig = () => ({ metric, attribution, displayLevel, columns, showApps, colorBy, timelineDate: tl.persistValue, attrFilters, relationFilters, tagFilterIds, filterFields, attrConditions, scopeIds, filtersCollapsed });

  // Auto-persist config to localStorage
  useEffect(() => {
    saved.persistConfig(getConfig());
  }, [metric, attribution, displayLevel, columns, showApps, colorBy, tl.timelineDate, attrFilters, relationFilters, tagFilterIds, filterFields, attrConditions, scopeIds, filtersCollapsed]); // eslint-disable-line react-hooks/exhaustive-deps

  // Reset all parameters to defaults
  const handleReset = useCallback(() => {
    saved.resetAll();
    setMetric("app_count");
    setAttribution("full");
    setDisplayLevel(2);
    setColumns(DEFAULT_COLUMNS);
    setShowApps(false);
    setColorBy("");
    setScopeIds([]);
    tl.reset();
    setAttrFilters({});
    setRelationFilters({});
    setTagFilterIds([]);
    setFilterFields([]);
    setAttrConditions({});
    setShowAllRelFilters(false);
    setFiltersCollapsed(false);
  }, [saved]); // eslint-disable-line react-hooks/exhaustive-deps

  // Derived: the facet fields (selects with options, booleans) — labels
  // resolved for the current locale, a boolean given Yes / No options and an
  // uncoloured option its palette colour.
  const colorLabels = useColorLabels();
  const selectFields = useMemo(() => {
    const raw = pickFacetFields(fieldsSchema);
    return raw.map((f) =>
      resolveFacetField(
        {
          ...f,
          label: fieldLabel(f),
          options: f.options?.map((o) => ({
            ...o,
            label: optLabel(o),
          })),
        },
        colorLabels,
      ),
    );
  }, [fieldsSchema, fieldLabel, optLabel, colorLabels]);

  // The Fields row's catalog (shared with the other reports through
  // `FieldFilters`): which fields show by default and which "Add filter"
  // offers. `selectFields` stays every facet field — colour and matching read them all.
  const { canViewCostsGlobally: canViewCosts } = usePermissions(useOptionalAuthUser());
  const fieldCatalog = useMemo<FilterCatalog<FieldDef>>(
    () =>
      buildFilterCatalog(fieldsSchema, {
        canViewCosts,
        sectionLabel: (section) => rl(section.section, section.translations),
        descriptionLabel: t("common:labels.description"),
        resolveField: (f) =>
          resolveFacetField(
            { ...f, label: fieldLabel(f), options: f.options?.map((o) => ({ ...o, label: optLabel(o) })) },
            colorLabels,
          ),
      }),
    [fieldsSchema, canViewCosts, fieldLabel, optLabel, colorLabels, rl, t],
  );
  const conditionKinds = useMemo(() => catalogKinds(fieldCatalog), [fieldCatalog]);
  const appConditions = useMemo<AppConditions>(
    () => ({ values: attrConditions, kinds: conditionKinds }),
    [attrConditions, conditionKinds],
  );
  const fieldFilterValue = useMemo<FieldFilterState>(
    () => ({ attrFilters, attrConditions, filterFields }),
    [attrFilters, attrConditions, filterFields],
  );
  const handleFieldFiltersChange = useCallback((patch: Partial<FieldFilterState>) => {
    if (patch.attrFilters) setAttrFilters(patch.attrFilters);
    if (patch.attrConditions) setAttrConditions(patch.attrConditions);
    if (patch.filterFields) setFilterFields(patch.filterFields);
  }, []);

  // The field the apps are coloured by, or "" — the picker's no-colour value,
  // which no field key can collide with.
  const colorKey =
    colorBy === LEGACY_NO_COLOR && !selectFields.some((f) => f.key === LEGACY_NO_COLOR)
      ? ""
      : colorBy;

  // Color-by options: "no colour" + every facet field
  const colorByOptions = useMemo(() => {
    const opts: { key: string; label: string }[] = [
      { key: "", label: t("capabilityMap.noColor") },
    ];
    for (const f of selectFields) {
      opts.push({ key: f.key, label: f.label });
    }
    return opts;
  }, [selectFields, t]);

  // Detect cost field keys from schema for deep cost computation
  const costFieldKeys = useMemo(() => {
    const keys: string[] = [];
    for (const s of fieldsSchema)
      for (const f of s.fields)
        if (f.type === "cost") keys.push(f.key);
    return keys;
  }, [fieldsSchema]);

  // Four setStates, three of them conditional — `useAbortableEffect` rather
  // than `useApiQuery`, so switching metric can't let the previous metric's
  // response land last (#882).
  useAbortableEffect(
    async ({ signal, isCurrent }) => {
      let r: {
        items: CapItem[];
        filterable_types?: Record<string, FilterableTypeRef[]>;
        relation_types?: RelationTypeRef[];
        fields_schema?: SectionDef[];
        tag_groups?: TagGroupDef[];
      };
      try {
        // No `attribution` here: the split is computed client-side from each
        // application's `capability_ids` (`buildTree`), so a toggle never
        // re-fetches.
        r = await api.get(`/reports/capability-heatmap?metric=${metric}`, { signal });
      } catch (err) {
        if (isAbortError(err) || !isCurrent()) return;
        // Said on screen, not left as a spinner that never ends.
        setLoadError(err instanceof Error ? err.message : t("common:errors.generic"));
        return;
      }
      if (!isCurrent()) return;
      setLoadError(null);
      setData(r.items);
      if (r.filterable_types) setFilterableTypes(r.filterable_types);
      if (r.relation_types) setRelationTypesData(r.relation_types);
      if (r.fields_schema) setFieldsSchema(r.fields_schema);
      if (r.tag_groups) setTagGroupsData(r.tag_groups);
    },
    [metric],
  );

  // Compute date range from all app lifecycle dates
  const { dateRange, yearMarks, hasLifecycleData } = useMemo(
    () =>
      computeTimelineRange(
        (data ?? []).flatMap((cap) => cap.apps.map((app) => app.lifecycle)),
        tl.todayMs,
        // A link starting or ending moves an application between capabilities,
        // and one to a related card changes what a relation filter matches.
        (data ?? []).flatMap((cap) => [
          ...Object.values(cap.app_link_lifecycles ?? {}).flat(),
          ...cap.apps.flatMap((app) =>
            Object.values(app.related_link_lifecycles ?? {}).flatMap((byId) =>
              Object.values(byId).flat(),
            ),
          ),
        ]),
      ),
    [data, tl.todayMs],
  );

  const activeConditionCount = countActiveConditions(attrConditions, conditionKinds);
  const hasActiveFilters =
    Object.values(attrFilters).some((v) => v.length > 0) ||
    activeConditionCount > 0 ||
    Object.values(relationFilters).some((v) => v.length > 0) ||
    tagFilterIds.length > 0;

  // Report filters the drawer's inventory link carries over. Relation filters
  // are id-keyed here but name-based in the inventory, so they are translated
  // through `filterableTypes`; anything that fails to resolve is dropped,
  // which can only widen the landing, never silently empty it.
  const carriedLinkFilters = useMemo<InventorySliceFilters>(() => {
    const relations: Record<string, string[]> = {};
    for (const [key, ids] of Object.entries(relationFilters)) {
      if (ids.length === 0) continue;
      // A key is a card type or a relation type; the members always live under
      // the CARD type at the relation's other end. The inventory keys relation
      // filters the same way, so the key travels through unchanged.
      const relType = relationTypesData.find((rt) => rt.key === key);
      const members = filterableTypes[relType?.other_type_key ?? key] || [];
      const names = ids
        .map((id) => members.find((m) => m.id === id)?.name)
        .filter((n): n is string => !!n);
      if (names.length > 0) relations[key] = names;
    }
    return { attributes: attrFilters, relations, tagIds: tagFilterIds };
  }, [attrFilters, relationFilters, tagFilterIds, filterableTypes, relationTypesData]);

  /**
   * "View in inventory" for the drawer, on LEAF capabilities only.
   *
   * The list shows every app in the node's whole subtree, while the inventory
   * can only filter on a direct relation to one capability — so on a parent
   * the link would land on fewer rows than the panel just listed. A leaf has
   * no descendants, so there the two sets are identical. Same rule the
   * portfolio applies to its nested tree nodes, for the same reason.
   */
  const drawerInventoryHref = useMemo(() => {
    if (!drawer || drawer.children.length > 0) return undefined;
    return buildInventorySliceUrl({
      cardType: "Application",
      mode: { kind: "relation", typeKey: "BusinessCapability" },
      group: { key: drawer.id, label: drawer.name },
      filters: carriedLinkFilters,
    });
  }, [drawer, carriedLinkFilters]);

  // Rows for the capability drawer: every unique app in the subtree.
  const drawerItems = useMemo<ReportCardListItem[]>(() => {
    if (!drawer) return [];
    const coloured = !!colorKey;
    return Array.from(drawer.deepUniqueApps.values())
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((a) => {
        const parts: string[] = [];
        if (coloured) {
          const label = getAppColorLabel(a, colorKey, selectFields, colorLabels);
          if (label) parts.push(label);
        }
        if (a.lifecycle?.endOfLife) {
          parts.push(t("eol.endOfLifeDate", { date: formatDate(a.lifecycle.endOfLife) }));
        }
        return {
          id: a.id,
          name: a.name,
          secondary: parts.join(" · ") || undefined,
          dotColor: coloured ? getAppColor(a, colorKey, selectFields, colorLabels) : undefined,
          warn: !!a.lifecycle?.endOfLife,
        };
      });
  }, [drawer, colorKey, selectFields, colorLabels, formatDate, t]);

  /** Scoped capabilities as picker options, so chips label instantly. */
  const scopeOptions = useMemo<CardScopeOption[]>(() => {
    if (!data) return [];
    return data.map((c) => ({
      id: c.id,
      name: c.name,
      type: "BusinessCapability",
      parent_id: c.parent_id,
    }));
  }, [data]);

  // The heatmap payload is the complete capability set with parent chains, so
  // the hook needs no fetch of its own here.
  const scopedData = useMemo(
    () => (data ? applyScope(data, scope.closure) : null),
    [data, scope.closure],
  );

  // Transition marks, delta and pills are computed from the statically-
  // filtered set (timeline filter NOT applied — what changes over time must
  // not vanish from the track the moment the travelled date hides it),
  // DEDUPED by app id: an app supporting several capabilities appears once
  // per capability in the payload, and counting it per appearance would
  // inflate every mark, pill row and delta chip.
  const milestoneScope = useMemo(() => {
    if (!scopedData) return [];
    const byId = new Map<string, AppData>();
    for (const cap of scopedData) {
      for (const app of cap.apps) {
        if (byId.has(app.id)) continue;
        if (
          matchesFilters(
            app, attrFilters, relationFilters, tagFilterIds, tagGroupsData, allRelTypeKeys,
            selectFields, appConditions,
          )
        )
          byId.set(app.id, app);
      }
    }
    return [...byId.values()];
  }, [scopedData, attrFilters, relationFilters, tagFilterIds, tagGroupsData, allRelTypeKeys, selectFields, appConditions]);

  // The dated capability links of the scoped applications mark the track too,
  // on their own dates — counted as relations, never as cards.
  const milestones = useMemo(() => {
    const inScope = new Set(milestoneScope.map((a) => a.id));
    return computeTimelineMilestones(
      milestoneScope.map((a) => a.lifecycle),
      (scopedData ?? []).flatMap((cap) =>
        Object.entries(cap.app_link_lifecycles ?? {})
          .filter(([appId]) => inScope.has(appId))
          .flatMap(([, lcs]) => lcs),
      ),
    );
  }, [milestoneScope, scopedData]);

  // Pill accents reuse the report's own colour-by, so the pill row matches
  // the chips it spotlights.
  const appDefaultColor = useMemo(
    () =>
      metamodelTypes.find((tp) => tp.key === "Application")?.color ||
      CARD_TYPE_COLORS.Application,
    [metamodelTypes],
  );
  const milestoneById = useMemo(
    () => new Map(milestoneScope.map((a) => [a.id, a])),
    [milestoneScope],
  );
  const milestoneCardColor = useCallback(
    (id: string) => {
      const app = milestoneById.get(id);
      return app
        ? getAppColor(app, colorKey, selectFields, colorLabels, appDefaultColor)
        : undefined;
    },
    [milestoneById, colorKey, selectFields, colorLabels, appDefaultColor],
  );

  const {
    pulseCards,
    revealedForPulse,
    pulsing,
    handleMilestoneClick,
    milestoneCards,
    handleMilestoneCardClick,
  } = useMilestoneSpotlight({ scope: milestoneScope, getColor: milestoneCardColor });

  // The transformation between today and the selected date, over the same
  // scope as the marks and computed BEFORE the alive-at-date filter — hiding
  // retired apps must not make the count lie.
  const timelineDelta = useMemo(() => {
    const at = tl.timelineDate;
    if (at <= tl.todayMs) return { arriving: 0, retiring: 0 };
    let arriving = 0;
    let retiring = 0;
    for (const a of milestoneScope) {
      if (classifyTimelineChange(a.lifecycle, tl.todayMs, at) === "arriving") arriving++;
      else if (isRetiredByDate(a.lifecycle, at) && !isRetiredByDate(a.lifecycle, tl.todayMs))
        retiring++;
    }
    return { arriving, retiring };
  }, [milestoneScope, tl.timelineDate, tl.todayMs]);

  const tree = useMemo(
    () => (scopedData ? buildTree(scopedData, attrFilters, relationFilters, tagFilterIds, tagGroupsData, tl.timelineDate, costFieldKeys, revealedForPulse, allRelTypeKeys, selectFields, attribution, appConditions) : []),
    [scopedData, attrFilters, relationFilters, tagFilterIds, tagGroupsData, tl.timelineDate, costFieldKeys, revealedForPulse, allRelTypeKeys, selectFields, attribution, appConditions],
  );
  const maxLvl = useMemo(() => getMaxLevel(tree), [tree]);

  // With Show Applications off there are no chips to pulse, so a mark-click
  // spotlight falls on the capability boxes instead: each pulsed app lights
  // the DEEPEST VISIBLE box it displays under (the same box its chip would
  // occupy), never the whole ancestor chain. A box holding both an arriving
  // and a retiring app pulses "mixed".
  const pulsedCaps = useMemo(() => {
    const out = new Map<string, ContainerPulseKind>();
    if (!pulsing || showApps) return out;
    const walk = (nodes: CapNode[]) => {
      for (const n of nodes) {
        let live = false;
        let retire = false;
        for (const app of getVisibleApps(n, displayLevel)) {
          const kind = pulseCards[app.id];
          if (kind === "live") live = true;
          else if (kind === "retire") retire = true;
        }
        if (live || retire) out.set(n.id, live && retire ? "mixed" : live ? "live" : "retire");
        // A leaf-rendered node draws no children, so their boxes can't pulse.
        if (n.level < displayLevel && n.children.length > 0) walk(n.children);
      }
    };
    walk(tree);
    return out;
  }, [pulsing, showApps, pulseCards, tree, displayLevel]);

  // Scoping into a shallower branch re-ranges the Display Depth options, which
  // can strand the current value outside them — a MUI Select with no matching
  // MenuItem renders blank and warns. Clamp it back into range. `99`
  // ("all levels") is a sentinel, not a depth, so it is never clamped.
  useEffect(() => {
    if (displayLevel !== 99 && maxLvl > 0 && displayLevel > maxLvl) setDisplayLevel(maxLvl);
  }, [maxLvl, displayLevel]);

  // The heat scale's range. It starts at zero unless a value is negative (a
  // credit in the cost metric), and ends at the highest value even when that
  // is below zero, so an all-negative map still shades instead of greying out.
  const { minVal, maxVal } = useMemo(() => {
    let mn = 0;
    let mx = -Infinity;
    function walk(nodes: CapNode[]) {
      for (const n of nodes) {
        const v = nodeMetric(n, metric);
        mn = Math.min(mn, v);
        mx = Math.max(mx, v);
        walk(n.children);
      }
    }
    walk(tree);
    return { minVal: mn, maxVal: tree.length > 0 ? mx : 0 };
  }, [tree, metric]);

  const fmtVal = useCallback(
    (v: number) => (metric === "total_cost" ? fmtShort(v) : String(v)),
    [metric, fmtShort],
  );

  const handleAppClick = useCallback((id: string) => {
    setDrawer(null);
    setSidePanelCardId(id);
  }, []);

  // Build relation filter options from filterable_types with metamodel labels
  const relationFilterOptions = useMemo(() => {
    const out: { typeKey: string; label: string; options: { key: string; label: string }[] }[] = [];
    for (const [typeKey, members] of Object.entries(filterableTypes)) {
      if (members.length === 0) continue;
      const typeMeta = metamodelTypes.find((t) => t.key === typeKey);
      const label = typeLabel(typeMeta) || typeKey;
      const options = members.map((m) => ({ key: m.id, label: m.name }));
      out.push({ typeKey, label, options });

      // Several relation types can reach this card type — "owned by" is a
      // different question from "used by" — so each gets its own facet, keyed
      // by the relation-type key (the matcher tells the key kinds apart).
      // Per SIDE: a self-referencing type is two facets, and the backend keys
      // `related_by_rel_type` the same way (`<key>__out` / `<key>__in`).
      const reaching = expandSides(
        relationTypesData.filter((rt) => rt.other_type_key === typeKey),
        "Application",
      );
      if (reaching.length > 1) {
        for (const { rt, isSource } of reaching) {
          const verb = isSource ? relLabel(rt) : relLabel(rt, true);
          out.push({ typeKey: sideKey(rt, isSource), label: `${label} · ${verb}`, options });
        }
      }
    }
    // Sort so Organization comes first if present
    out.sort((a, b) => {
      if (a.typeKey === "Organization") return -1;
      if (b.typeKey === "Organization") return 1;
      return a.typeKey.localeCompare(b.typeKey);
    });
    return out;
  }, [filterableTypes, metamodelTypes, typeLabel, relationTypesData, relLabel]);

  // Level picker options
  const levelOptions = useMemo(() => {
    const opts = [];
    for (let i = 1; i <= Math.max(maxLvl, 2); i++) {
      opts.push({ value: i, label: t("capabilityMap.levelN", { n: i }) });
    }
    opts.push({ value: 99, label: t("capabilityMap.allLevels") });
    return opts;
  }, [maxLvl, t]);

  // Color legend — built dynamically from schema
  // Stryker disable next-line OptionalChaining: defensive; a picked colour key is one of the options
  const colorByLabel = colorByOptions.find((o) => o.key === colorKey)?.label;
  const colorLegend = useMemo(() => {
    // Stryker disable next-line ConditionalExpression: no field has an empty key, so the next guard returns null too
    if (!colorKey) return null;
    const fd = selectFields.find((f) => f.key === colorKey);
    if (!fd) return null;
    // Multiple only when a card in scope carries several values.
    const anyMultiple = milestoneScope.some(
      (a) => facetBucket(fd, (a.attributes || {})[fd.key], colorLabels).key === MULTIPLE_KEY,
    );
    return facetLegend(fd, colorLabels, anyMultiple).map(({ label, color }) => ({ label, color }));
  }, [colorKey, selectFields, colorLabels, milestoneScope]);

  const activeFilterCount =
    Object.values(attrFilters).flat().length +
    activeConditionCount +
    Object.values(relationFilters).flat().length +
    tagFilterIds.length;
  const printParams = useMemo(() => {
    const params: { label: string; value: string }[] = [];
    const mo = METRIC_OPTIONS.find((o) => o.key === metric);
    const metricLabel = mo ? t(mo.labelKey) : metric;
    params.push({ label: t("common.metric"), value: metricLabel });
    if (metric === "total_cost") {
      params.push({
        label: t("cost.attribution"),
        value: t(attribution === "split" ? "cost.attributionSplit" : "cost.attributionFull"),
      });
    }
    const depthLabel = levelOptions.find((o) => o.value === displayLevel)?.label || "";
    params.push({ label: t("common.depth"), value: depthLabel });
    params.push({ label: t("common:cardColumns.label"), value: String(columns) });
    if (effectiveScopeIds.length > 0) {
      params.push({
        label: t("common.scope"),
        value: t("capabilityMap.scopeCount", { count: effectiveScopeIds.length }),
      });
    }
    if (showApps) params.push({ label: t("common.showApps"), value: t("common:labels.yes") });
    if (showApps && colorKey) {
      const cLabel = colorByOptions.find((o) => o.key === colorKey)?.label || "";
      params.push({ label: t("common.colorBy"), value: cLabel });
    }
    if (tl.printParam) params.push(tl.printParam);
    if (timelineDelta.arriving > 0 || timelineDelta.retiring > 0)
      params.push({
        label: t("common:timelineSlider.deltaLabel"),
        value: `+${timelineDelta.arriving} / −${timelineDelta.retiring}`,
      });
    if (activeFilterCount > 0) params.push({ label: t("common.filters"), value: t("common.filtersActive", { count: activeFilterCount }) });
    return params;
  }, [metric, attribution, displayLevel, columns, showApps, colorKey, colorByOptions, levelOptions, tl.printParam, timelineDelta, activeFilterCount, effectiveScopeIds, t]);

  if (data === null)
    return loadError ? (
      <Box sx={{ py: 4 }}>
        <Alert severity="error">{loadError}</Alert>
      </Box>
    ) : (
      <Box sx={{ display: "flex", justifyContent: "center", py: 8 }}>
        <CircularProgress />
      </Box>
    );

  return (
    <ReportShell
      title={t("capabilityMap.title")}
      icon="grid_view"
      iconColor={
        metamodelTypes.find((tp) => tp.key === "BusinessCapability")?.color ||
        CARD_TYPE_COLORS.BusinessCapability
      }
      hasTableToggle={false}
      paginateRowSelector="[data-export-row]"
      chartRef={chartRef}
      onSaveReport={captureAndSave}
      savedReportName={saved.savedReportName ?? undefined}
      onResetSavedReport={saved.resetSavedReport}
      onReset={handleReset}
      printParams={printParams}
      toolbar={
        <>
          {/* Row 1: Main controls */}
          <TextField
            select
            size="small"
            label={t("capabilityMap.heatmapMetric")}
            value={metric}
            onChange={(e) => setMetric(e.target.value as Metric)}
            sx={{ minWidth: 180 }}
          >
            {METRIC_OPTIONS.map((o) => (
              <MenuItem key={o.key} value={o.key}>
                {t(o.labelKey)}
              </MenuItem>
            ))}
          </TextField>

          {metric === "total_cost" && (
            <Tooltip title={t("cost.attributionHelp")} placement="top">
              <TextField
                select
                size="small"
                label={t("cost.attribution")}
                value={attribution}
                onChange={(e) => {
                  const v = e.target.value;
                  if (isAttribution(v)) setAttribution(v);
                }}
                sx={{ minWidth: 150 }}
                data-testid="capability-attribution"
              >
                <MenuItem value="full">{t("cost.attributionFull")}</MenuItem>
                <MenuItem value="split">{t("cost.attributionSplit")}</MenuItem>
              </TextField>
            </Tooltip>
          )}

          <TextField
            select
            size="small"
            label={t("capabilityMap.displayDepth")}
            value={displayLevel}
            onChange={(e) => setDisplayLevel(Number(e.target.value))}
            sx={{ minWidth: 140 }}
          >
            {levelOptions.map((o) => (
              <MenuItem key={o.value} value={o.value}>
                {o.label}
              </MenuItem>
            ))}
          </TextField>

          <ColumnCountPicker value={columns} onChange={setColumns} />

          {/* Scopes the *capabilities* the map draws, so it belongs up here
              with the other structural controls — not in the Application
              Filters block below, which narrows the apps inside them. */}
          <CardScopeFilter
            types="BusinessCapability"
            value={effectiveScopeIds}
            onChange={setScopeIds}
            labelAll={t("capabilityMap.scopeAll")}
            labelCount={(count) => t("capabilityMap.scopeCount", { count })}
            dialogTitle={t("capabilityMap.scopeDialogTitle")}
            helperText={t("capabilityMap.scopeHelper")}
            tooltip={t("capabilityMap.scopeTooltip")}
            initialOptions={scopeOptions}
          />

          <FormControlLabel
            control={
              <Switch
                size="small"
                checked={showApps}
                onChange={(_, v) => setShowApps(v)}
              />
            }
            label={
              <Typography variant="body2" color="text.secondary">
                {t("capabilityMap.showApplications")}
              </Typography>
            }
          />

          {showApps && (
            <TextField
              select
              size="small"
              label={t("capabilityMap.colorAppsBy")}
              value={colorKey}
              onChange={(e) => setColorBy(e.target.value)}
              slotProps={{ select: { displayEmpty: true } }}
              sx={{ minWidth: 180 }}
            >
              {colorByOptions.map((o) => (
                <MenuItem key={o.key} value={o.key}>
                  {o.label}
                </MenuItem>
              ))}
            </TextField>
          )}

          {/* Timeline slider */}
          {hasLifecycleData && (
            <TimelineSlider
              value={tl.timelineDate}
              onChange={tl.setTimelineDate}
              dateRange={dateRange}
              yearMarks={yearMarks}
              todayMs={tl.todayMs}
              milestones={milestones}
              delta={timelineDelta}
              onMilestoneClick={handleMilestoneClick}
              milestoneCards={milestoneCards}
              onMilestoneCardClick={handleMilestoneCardClick}
            />
          )}

          {/* Row 2: Dynamic application filters — collapsible, state
              persisted as filtersCollapsed */}
          {(showApps || hasActiveFilters) && (
            <ReportFilterSection
              label={t("capabilityMap.applicationFilters")}
              collapsed={filtersCollapsed}
              onToggle={() => setFiltersCollapsed((v) => !v)}
              count={activeFilterCount}
              clearAllLabel={hasActiveFilters ? t("capabilityMap.clearAll") : undefined}
              onClearAll={
                hasActiveFilters
                  ? () => {
                      setAttrFilters({});
                      setAttrConditions({});
                      setRelationFilters({});
                      setTagFilterIds([]);
                    }
                  : undefined
              }
            >
              {/* Related By section */}
              {relationFilterOptions.length > 0 && (
                <Box
                  sx={{
                    display: "flex",
                    alignItems: "center",
                    gap: 1,
                    flexWrap: "wrap",
                    bgcolor: "action.hover",
                    borderRadius: 1.5,
                    px: 1.5,
                    py: 0.75,
                  }}
                >
                  <Typography
                    variant="caption"
                    sx={{ color: "text.secondary", fontWeight: 600, fontSize: "0.7rem", whiteSpace: "nowrap" }}
                  >
                    {t("capabilityMap.relatedBy")}
                  </Typography>
                  {relationFilterOptions.slice(0, showAllRelFilters ? undefined : 2).map((rf) => (
                    <FilterSelect
                      key={rf.typeKey}
                      label={rf.label}
                      options={rf.options}
                      value={relationFilters[rf.typeKey] || []}
                      onChange={(v) =>
                        setRelationFilters((prev) => ({ ...prev, [rf.typeKey]: v }))
                      }
                    />
                  ))}
                  {!showAllRelFilters && relationFilterOptions.length > 2 && (
                    <Tooltip title={t("capabilityMap.showMore", { count: relationFilterOptions.length - 2 })}>
                      <Chip
                        size="small"
                        icon={<MaterialSymbol icon="add" size={14} />}
                        label={t("capabilityMap.more", { count: relationFilterOptions.length - 2 })}
                        onClick={() => setShowAllRelFilters(true)}
                        sx={{
                          height: 26,
                          fontSize: "0.72rem",
                          fontWeight: 500,
                          cursor: "pointer",
                          bgcolor: "background.paper",
                          border: "1px dashed",
                          borderColor: "divider",
                          "&:hover": { bgcolor: "action.hover" },
                        }}
                      />
                    </Tooltip>
                  )}
                  {showAllRelFilters && relationFilterOptions.length > 2 && (
                    <Chip
                      size="small"
                      label={t("capabilityMap.less")}
                      onClick={() => setShowAllRelFilters(false)}
                      sx={{
                        height: 26,
                        fontSize: "0.72rem",
                        cursor: "pointer",
                        bgcolor: "background.paper",
                        border: 1,
                        borderColor: "divider",
                      }}
                    />
                  )}
                </Box>
              )}

              {/* Tags section */}
              {tagGroupsData.length > 0 && (
                <Box
                  sx={{
                    display: "flex",
                    alignItems: "center",
                    gap: 1,
                    flexWrap: "wrap",
                    bgcolor: "action.hover",
                    borderRadius: 1.5,
                    px: 1.5,
                    py: 0.75,
                  }}
                >
                  <Typography
                    variant="caption"
                    sx={{ color: "text.secondary", fontWeight: 600, fontSize: "0.7rem", whiteSpace: "nowrap" }}
                  >
                    {t("capabilityMap.tags")}
                  </Typography>
                  <TagPicker
                    groups={tagGroupsData as unknown as TagGroup[]}
                    value={tagFilterIds}
                    onChange={setTagFilterIds}
                    size="small"
                    label={t("capabilityMap.tags")}
                    placeholder=""
                    sx={{ minWidth: 180, maxWidth: 320 }}
                  />
                </Box>
              )}

              {/* Own Fields section */}
              {fieldCatalog.length > 0 && (
                <Box
                  sx={{
                    display: "flex",
                    alignItems: "center",
                    gap: 1,
                    flexWrap: "wrap",
                    bgcolor: "action.hover",
                    borderRadius: 1.5,
                    px: 1.5,
                    py: 0.75,
                  }}
                >
                  <Typography
                    variant="caption"
                    sx={{ color: "text.secondary", fontWeight: 600, fontSize: "0.7rem", whiteSpace: "nowrap" }}
                  >
                    {t("capabilityMap.fields")}
                  </Typography>
                  <FieldFilters
                    catalog={fieldCatalog}
                    value={fieldFilterValue}
                    onChange={handleFieldFiltersChange}
                  />
                </Box>
              )}
            </ReportFilterSection>
          )}
        </>
      }
      legend={
        <Box sx={{ display: "flex", alignItems: "center", gap: 2, flexWrap: "wrap" }}>
          {/* Heatmap gradient legend */}
          <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
            <Typography variant="caption" color="text.secondary">
              {t("capabilityMap.low")}
            </Typography>
            <Box sx={{ display: "flex", height: 12 }}>
              {[0, 0.25, 0.5, 0.75, 1].map((r) => (
                <Box
                  key={r}
                  sx={{
                    width: 28,
                    height: 12,
                    bgcolor: heatColor(
                      minVal + r * (maxVal - minVal),
                      minVal,
                      maxVal,
                      metric,
                      theme.palette.mode,
                    ),
                  }}
                />
              ))}
            </Box>
            <Typography variant="caption" color="text.secondary">
              {t("capabilityMap.high")}
            </Typography>
            <Typography variant="caption" color="text.secondary" sx={{ ml: 1 }}>
              {t("capabilityMap.max", { value: fmtVal(maxVal) })}
            </Typography>
          </Box>

          {/* App color legend — dynamic from schema */}
          {showApps && colorLegend && colorLegend.length > 0 && (
            <Box sx={{ display: "flex", alignItems: "center", gap: 1.5, ml: 2 }}>
              <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 600 }}>
                {colorByLabel}:
              </Typography>
              {colorLegend.map((item) => (
                <Box
                  key={item.label}
                  sx={{ display: "flex", alignItems: "center", gap: 0.5 }}
                >
                  <Box
                    sx={{
                      width: 10,
                      height: 10,
                      borderRadius: "50%",
                      bgcolor: item.color,
                      flexShrink: 0,
                    }}
                  />
                  <Typography variant="caption" color="text.secondary">
                    {item.label}
                  </Typography>
                </Box>
              ))}
              <Box sx={{ display: "flex", alignItems: "center", gap: 0.5 }}>
                <Box
                  sx={{
                    width: 10,
                    height: 10,
                    borderRadius: "50%",
                    bgcolor: UNSET_COLOR,
                    flexShrink: 0,
                  }}
                />
                <Typography variant="caption" color="text.secondary">
                  {t("capabilityMap.notSet")}
                </Typography>
              </Box>
            </Box>
          )}
        </Box>
      }
    >
      {pulsing && <style>{TIMELINE_PULSE_KEYFRAMES}</style>}
      {loadError && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {loadError}
        </Alert>
      )}
      {tree.length === 0 ? (
        <Box sx={{ py: 8, textAlign: "center" }}>
          <Typography color="text.secondary">
            {t("capabilityMap.noCapabilities")}
          </Typography>
        </Box>
      ) : (
        <Box {...columnGridProps(columns)}>
          {tree.map((cap) => (
            <Box key={cap.id} data-export-row>
              <CapabilityCard
                node={cap}
                displayLevel={displayLevel}
                columns={columns}
                showApps={showApps}
                colorBy={colorKey}
                selectFields={selectFields}
                metric={metric}
                minVal={minVal}
                maxVal={maxVal}
                onCapClick={setDrawer}
                onAppClick={handleAppClick}
                fmtCost={fmtShort}
                pulseCards={pulseCards}
                pulsing={pulsing}
                pulsedCaps={pulsedCaps}
              />
            </Box>
          ))}
        </Box>
      )}

      {/* Detail drawer */}
      <ReportCardListPanel
        open={!!drawer}
        title={drawer?.name ?? ""}
        items={drawerItems}
        metrics={METRIC_OPTIONS.map((o) => ({
          value: drawer
            ? o.key === "total_cost"
              ? fmtShort(nodeMetric(drawer, o.key))
              : nodeMetric(drawer, o.key)
            : 0,
          label: t(o.labelKey),
        }))}
        beforeList={
          drawer && drawer.children.length > 0 ? (
            <>
              <Typography variant="subtitle2" sx={{ fontWeight: 600, mb: 1 }}>
                {t("capabilityMap.subCapabilities", { count: drawer.children.length })}
              </Typography>
              <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.5, mb: 2 }}>
                {drawer.children.map((ch) => (
                  <Chip
                    key={ch.id}
                    size="small"
                    label={`${ch.name} (${ch.deepAppCount})`}
                    // Re-targets the drawer at the child node — navigation,
                    // not a card click, so it stays out of `items`.
                    onClick={() => setDrawer(ch)}
                    sx={{ fontWeight: 500, fontSize: "0.75rem", cursor: "pointer" }}
                  />
                ))}
              </Box>
            </>
          ) : undefined
        }
        inventoryHref={drawerInventoryHref}
        listHeading={t("capabilityMap.supportingApps", { count: drawer?.deepAppCount ?? 0 })}
        emptyLabel={
          hasActiveFilters
            ? t("capabilityMap.noAppsFiltered")
            : t("capabilityMap.noLinkedApps")
        }
        onItemClick={handleAppClick}
        onClose={() => setDrawer(null)}
      />
      <CardDetailSidePanel
        cardId={sidePanelCardId}
        open={!!sidePanelCardId}
        onClose={() => setSidePanelCardId(null)}
      />
      <SaveReportDialog
        open={saved.saveDialogOpen}
        onClose={() => saved.setSaveDialogOpen(false)}
        reportType="capability-map"
        config={getConfig()}
        thumbnail={thumbnail}
      />
    </ReportShell>
  );
}
