import { useEffect, useRef, useState, useMemo, useCallback } from "react";
import { useTranslation } from "react-i18next";
import { alpha, useTheme } from "@mui/material/styles";
import Box from "@mui/material/Box";
import TextField from "@mui/material/TextField";
import MenuItem from "@mui/material/MenuItem";
import CircularProgress from "@mui/material/CircularProgress";
import Typography from "@mui/material/Typography";
import Tooltip from "@mui/material/Tooltip";
import IconButton from "@mui/material/IconButton";
import Chip from "@mui/material/Chip";
import Paper from "@mui/material/Paper";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
import TableSortLabel from "@mui/material/TableSortLabel";
import Button from "@mui/material/Button";
import Alert from "@mui/material/Alert";
import Collapse from "@mui/material/Collapse";
import LinearProgress from "@mui/material/LinearProgress";
import Switch from "@mui/material/Switch";
import FormControlLabel from "@mui/material/FormControlLabel";
import ReportShell from "./ReportShell";
import SaveReportDialog from "./SaveReportDialog";
import {
  buildInventorySliceUrl,
  type InventorySliceFilters,
  type InventorySliceGroup,
} from "./portfolioInventoryLink";
import TimelineSlider from "@/components/TimelineSlider";
import { expandSides, parseSideKey, sideKey } from "@/lib/relationSort";
import MaterialSymbol from "@/components/MaterialSymbol";
import {
  CHART_LABEL_ON_DARK,
  EOL_WARNING_COLOR,
  SCREEN_INK,
  STATUS_COLORS,
} from "@/theme";
import CardDetailSidePanel from "@/components/CardDetailSidePanel";
import { EMPTY_FILTER_KEY } from "@/components/FilterSelect";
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
import CardFilterSection from "./CardFilterSection";
import { useStakeholderFilterFacets, type StakeholderFilterFacet } from "./useStakeholderFilterFacets";
import { appliedStakeholderFilters, sanitizeStakeholderFilters } from "@/lib/stakeholderFilters";
import type {
  StakeholderFilters,
  StakeholderPerson,
  StakeholderRoleDef,
} from "@/lib/stakeholderFilters";
import {
  buildRelationFilterOptions,
  buildRelSubtypes,
  conditionLabelsFor,
  conditionText,
  countActiveFilters,
  expandRelationFilters,
  hasActiveFilters,
  relationTypeKeys,
  type CardFilterValue,
} from "./cardFilters";
import { api, isAbortError } from "@/api/client";
import { paletteInk, readableTextColor } from "@/lib/color";
import { toIsoDate } from "@/lib/dates";
import { useMetamodel } from "@/hooks/useMetamodel";
import { useReadableCardTypes } from "@/hooks/useReadableCardTypes";
import { useCardSubtypeLabel } from "@/hooks/useCardSubtypeLabel";
import { useSavedReport } from "@/hooks/useSavedReport";
import { useAbortableEffect } from "@/hooks/useLatestRequest";
import { useDateFormat } from "@/hooks/useDateFormat";
import { useThumbnailCapture } from "@/hooks/useThumbnailCapture";
import { useTimeline } from "@/hooks/useTimeline";
import {
  useTypeLabel,
  useRelationLabel,
  useFieldLabel,
  useOptionLabel,
  useResolveLabel,
  useSubtypeLabel,
} from "@/hooks/useResolveLabel";
import { useAiStatus } from "@/hooks/useAiStatus";
import type { PortfolioInsightsResponse, StructuredInsight } from "@/types";
import {
  defaultColorField,
  facetValues,
  isGroupableField,
  rawValues,
  resolveFacetField,
} from "@/lib/fieldFacets";
import {
  appliedConditions,
  buildFilterCatalog,
  catalogFields,
  catalogKinds,
  describeCondition,
  restoreAttrConditions,
  restoreFilterFields,
  withActiveFilterFields,
} from "@/lib/fieldFilters";
import type { AttrCondition, FilterCatalog } from "@/lib/fieldFilters";
import { useOptionalAuthUser } from "@/hooks/AuthContext";
import { usePermissions } from "@/hooks/usePermissions";
import {
  appColorBucket,
  attributeLabel,
  buildColorLegend,
  buildColorSegments,
  DEFAULT_APP_COLOR,
  getAppColor,
  getAppColorLabel,
  groupingRelationLifecycles,
  isAppAliveAtDate,
  isRetiredByDate,
  matchesStaticFilters,
  pickSelectFields,
  relationMemberMatchesSubtypeFilters,
  relationOnSide,
  relationsAtDate,
  REL_SUBTYPE_PREFIX,
  resolveColorBy,
  UNSET_COLOR,
  type GroupByMode,
} from "./portfolioHelpers";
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
import type { PulseKind } from "./useMilestoneSpotlight";
import type {
  AppData,
  ColorLabels,
  ColorResolution,
  FieldDef,
  FilterState,
  RelSubtype,
  RelTypeDef,
  SectionDef,
  TagGroupDef,
} from "./portfolioHelpers";
import {
  ALL_LEVELS,
  buildColorSegmentsFor,
  buildGroupTree,
  getMaxGroupLevel,
  getVisibleGroupApps,
  isLeafAtDepth,
} from "./portfolioGrouping";
import type { GroupMember, GroupNode } from "./portfolioGrouping";

/* ------------------------------------------------------------------ */
/*  Types                                                              */
/* ------------------------------------------------------------------ */

interface OrgRef {
  id: string;
  name: string;
}

interface ApiResponse {
  items: AppData[];
  fields_schema: SectionDef[];
  relation_types: RelTypeDef[];
  groupable_types: Record<string, GroupMember[]>;
  organizations: OrgRef[];
  tag_groups?: TagGroupDef[];
  /** Absent for a reader who may not see who is assigned: no Stakeholders filter. */
  stakeholder_roles?: StakeholderRoleDef[];
  stakeholder_people?: StakeholderPerson[];
}

const NO_ITEMS: AppData[] = [];

interface GroupData {
  key: string;
  label: string;
  apps: AppData[];
}

interface DrawerData {
  label: string;
  apps: AppData[];
  /** Related card id this group represents, for per-member subtype colouring. */
  memberId?: string;
  /** Per-app member ids for nested groups, where rolled-up cards belong to
   * different (deeper) members than the clicked node. */
  appMemberIds?: Record<string, string>;
  /** The group this drawer shows, for the "View in inventory" deep-link.
   * Unset for nested-hierarchy nodes — a rolled-up subtree slice is not
   * representable as an inventory filter. */
  groupRef?: InventorySliceGroup | "ungrouped";
}

/* ------------------------------------------------------------------ */
/*  Helpers                                                            */
/* ------------------------------------------------------------------ */

/* ------------------------------------------------------------------ */
/*  Grouping logic                                                     */
/* ------------------------------------------------------------------ */

function groupApps(
  apps: AppData[],
  mode: GroupByMode,
  selectFields: FieldDef[],
  groupableTypes: Record<string, { id: string; name: string; type: string }[]>,
  // When grouping by a related type, only place a card under a member for which
  // this returns true. Used to honour relation-subtype filters per group-member
  // (e.g. "Owner" shows an app under an org only if that org owns it).
  memberMatch?: (app: AppData, memberId: string) => boolean,
): { groups: GroupData[]; ungrouped: AppData[] } {
  if (mode.kind === "attribute") {
    const field = selectFields.find((f) => f.key === mode.fieldKey);
    const options = field?.options || [];
    const buckets = new Map<string, AppData[]>();
    const ungrouped: AppData[] = [];

    for (const opt of options) buckets.set(opt.key, []);
    for (const app of apps) {
      const raw = (app.attributes || {})[mode.fieldKey];
      const val = field ? facetValues(field, raw)[0] : undefined;
      if (val && buckets.has(val)) {
        buckets.get(val)!.push(app);
      } else {
        ungrouped.push(app);
      }
    }

    const groups: GroupData[] = [];
    for (const opt of options) {
      const items = buckets.get(opt.key) || [];
      groups.push({ key: opt.key, label: opt.label, apps: items });
    }
    return { groups, ungrouped };
  }

  // Relation grouping
  const members = groupableTypes[mode.typeKey] || [];
  const buckets = new Map<string, AppData[]>();
  const grouped = new Set<string>();

  for (const m of members) buckets.set(m.id, []);
  for (const app of apps) {
    const seen = new Set<string>();
    for (const rel of app.relations) {
      if (rel.related_type !== mode.typeKey) continue;
      if (mode.relTypeKey && !relationOnSide(rel, mode.relTypeKey)) continue;
      if (!buckets.has(rel.related_id) || seen.has(rel.related_id)) continue;
      if (memberMatch && !memberMatch(app, rel.related_id)) continue;
      seen.add(rel.related_id);
      buckets.get(rel.related_id)!.push(app);
      grouped.add(app.id);
    }
  }

  const groups: GroupData[] = [];
  for (const m of members) {
    const items = buckets.get(m.id) || [];
    if (items.length > 0) {
      groups.push({ key: m.id, label: m.name, apps: items });
    }
  }
  groups.sort((a, b) => b.apps.length - a.apps.length);

  const ungrouped = apps.filter((a) => !grouped.has(a.id));
  return { groups, ungrouped };
}

/* ------------------------------------------------------------------ */
/*  Sub-components                                                     */
/* ------------------------------------------------------------------ */

function AppChip({
  app,
  colorRes,
  colorLabels,
  colorMemberId,
  onClick,
  pulse,
  dimmed,
}: {
  app: AppData;
  colorRes: ColorResolution;
  colorLabels: ColorLabels;
  colorMemberId?: string;
  onClick: () => void;
  /** Mark-click spotlight: this chip's card changes at the clicked mark. */
  pulse?: PulseKind;
  /** A spotlight is running and this chip is not part of it. */
  dimmed?: boolean;
}) {
  const color = getAppColor(app, colorRes, colorLabels, colorMemberId);
  const colorLabel = getAppColorLabel(app, colorRes, colorLabels, colorMemberId);
  // `readableTextColor` answers white for a dark fill, so anything else is a light one.
  const light = readableTextColor(color) !== CHART_LABEL_ON_DARK;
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
          color: light ? SCREEN_INK.onLightFill : "common.white",
          fontWeight: 500,
          fontSize: "0.72rem",
          maxWidth: 180,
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

function GroupCard({
  group,
  colorRes,
  colorLabels,
  colorMemberId,
  onGroupClick,
  onAppClick,
  countLabel,
  pulseCards,
  pulsing,
}: {
  group: GroupData;
  colorRes: ColorResolution;
  colorLabels: ColorLabels;
  /** Related card id this group represents, when colouring per group-member. */
  colorMemberId?: string;
  onGroupClick: (g: GroupData) => void;
  onAppClick: (id: string) => void;
  countLabel: (count: number) => string;
  pulseCards: Record<string, PulseKind>;
  pulsing: boolean;
}) {
  const count = group.apps.length;

  /* Build color-by distribution for the stacked bar */
  const colorSegments = useMemo(
    () => buildColorSegments(group.apps, colorRes, colorLabels, colorMemberId),
    [group.apps, colorRes, colorLabels, colorMemberId],
  );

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
        display: "flex",
        flexDirection: "column",
      }}
      onClick={() => onGroupClick(group)}
    >
      {/* Header */}
      <Box
        sx={{
          p: 1.5,
          bgcolor: "action.hover",
          borderBottom: count > 0 ? 1 : "none",
          borderColor: "divider",
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          gap: 1,
        }}
      >
        <Typography
          variant="subtitle2"
          sx={{ fontWeight: 700, flex: 1, minWidth: CARD_TITLE_MIN_WIDTH }}
          noWrap
        >
          {group.label}
        </Typography>
        <Chip
          size="small"
          label={countLabel(count)}
          sx={{
            height: 22,
            fontSize: "0.72rem",
            fontWeight: 600,
            bgcolor: count > 0
              ? (t) => alpha(t.palette.primary.main, 0.08)
              : "action.hover",
            color: count > 0 ? paletteInk("primary") : "text.secondary",
          }}
        />
      </Box>

      {/* Color-by stacked bar */}
      {colorSegments.length > 0 && (
        <Tooltip
          title={colorSegments
            .map((s) => `${s.label}: ${s.n} (${Math.round((s.n / count) * 100)}%)`)
            .join(" · ")}
        >
          <Box sx={{ height: 6, display: "flex" }}>
            {colorSegments.map((s, i) => (
              <Box
                key={i}
                sx={{
                  height: "100%",
                  width: `${(s.n / count) * 100}%`,
                  bgcolor: s.color,
                  transition: "width 0.3s",
                }}
              />
            ))}
          </Box>
        </Tooltip>
      )}

      {/* App chips */}
      {count > 0 && (
        <Box sx={{ p: 1.5, display: "flex", flexWrap: "wrap", gap: 0.5, flex: 1 }}>
          {[...group.apps]
            .sort((a, b) => a.name.localeCompare(b.name))
            .map((app) => (
              <AppChip
                key={app.id}
                app={app}
                colorRes={colorRes}
                colorLabels={colorLabels}
                colorMemberId={colorMemberId}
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

function NestedGroupCard({
  node,
  displayLevel,
  columns,
  depth = 1,
  colorRes,
  colorLabels,
  perMemberColor,
  onNodeClick,
  onAppClick,
  countLabel,
  pulseCards,
  pulsing,
}: {
  node: GroupNode;
  displayLevel: number;
  /** The toolbar's top-level pick; the children grid tapers from it. */
  columns: ColumnCount;
  /** 1-based depth of THIS card, relative to the rendered root. */
  depth?: number;
  colorRes: ColorResolution;
  colorLabels: ColorLabels;
  /** When colouring by a relation subtype, each chip uses its own member. */
  perMemberColor: boolean;
  onNodeClick: (n: GroupNode) => void;
  onAppClick: (id: string) => void;
  countLabel: (count: number) => string;
  pulseCards: Record<string, PulseKind>;
  pulsing: boolean;
}) {
  const isLeaf = isLeafAtDepth(node, displayLevel);
  const visibleApps = useMemo(
    () =>
      getVisibleGroupApps(node, displayLevel).sort((a, b) =>
        a.app.name.localeCompare(b.app.name),
      ),
    [node, displayLevel],
  );
  const colorSegments = useMemo(
    () => buildColorSegmentsFor(visibleApps, colorRes, colorLabels, perMemberColor),
    [visibleApps, colorRes, colorLabels, perMemberColor],
  );

  const header = (
    <Box
      sx={{
        p: 1.5,
        bgcolor: "action.hover",
        borderBottom: 1,
        borderColor: "divider",
        display: "flex",
        flexWrap: "wrap",
        alignItems: "center",
        gap: 1,
        cursor: "pointer",
        "&:hover": { bgcolor: "action.selected" },
      }}
      onClick={(e) => {
        e.stopPropagation();
        onNodeClick(node);
      }}
    >
      <Typography
        variant="subtitle2"
        sx={{ fontWeight: 700, flex: 1, minWidth: CARD_TITLE_MIN_WIDTH }}
        noWrap
      >
        {node.label}
      </Typography>
      <Chip
        size="small"
        label={countLabel(node.deepCount)}
        sx={{
          height: 22,
          fontSize: "0.72rem",
          fontWeight: 600,
          bgcolor: (t) => alpha(t.palette.primary.main, 0.08),
          color: paletteInk("primary"),
        }}
      />
    </Box>
  );

  const colorBar = colorSegments.length > 0 && (
    <Tooltip
      title={colorSegments
        .map((s) => `${s.label}: ${s.n} (${Math.round((s.n / visibleApps.length) * 100)}%)`)
        .join(" · ")}
    >
      <Box sx={{ height: 6, display: "flex" }}>
        {colorSegments.map((s, i) => (
          <Box
            key={i}
            sx={{
              height: "100%",
              width: `${(s.n / visibleApps.length) * 100}%`,
              bgcolor: s.color,
              transition: "width 0.3s",
            }}
          />
        ))}
      </Box>
    </Tooltip>
  );

  const chips = visibleApps.length > 0 && (
    <Box sx={{ p: 1.5, display: "flex", flexWrap: "wrap", gap: 0.5 }}>
      {visibleApps.map((entry) => (
        <AppChip
          key={entry.app.id}
          app={entry.app}
          colorRes={colorRes}
          colorLabels={colorLabels}
          colorMemberId={perMemberColor ? entry.memberId : undefined}
          onClick={() => onAppClick(entry.app.id)}
          pulse={pulseCards[entry.app.id]}
          dimmed={pulsing && !pulseCards[entry.app.id]}
        />
      ))}
    </Box>
  );

  if (isLeaf) {
    return (
      <Box
        sx={{
          border: 1,
          borderColor: "divider",
          borderRadius: 2,
          overflow: "hidden",
          bgcolor: "background.paper",
          transition: "box-shadow 0.2s",
          "&:hover": { boxShadow: 3 },
          display: "flex",
          flexDirection: "column",
        }}
      >
        {header}
        {colorBar}
        {chips}
      </Box>
    );
  }

  return (
    <Box
      sx={{
        border: 1,
        borderColor: "divider",
        borderRadius: 2,
        overflow: "hidden",
        bgcolor: "background.paper",
      }}
    >
      {header}
      {colorBar}
      {chips}
      <Box
        {...nestedGridProps(nestedColumns(columns, depth + 1), {
          gap: 1.5,
          sx: { p: 1.5, alignItems: "start" },
        })}
      >
        {node.children.map((child) => (
          <Box key={child.key}>
            <NestedGroupCard
              node={child}
              displayLevel={displayLevel}
              columns={columns}
              depth={depth + 1}
              colorRes={colorRes}
              colorLabels={colorLabels}
              perMemberColor={perMemberColor}
              onNodeClick={onNodeClick}
              onAppClick={onAppClick}
              countLabel={countLabel}
              pulseCards={pulseCards}
              pulsing={pulsing}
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

interface PortfolioReportProps {
  /** Card type key to load. Defaults to "Application" for the legacy
   * Application Portfolio route. */
  initialCardType?: string;
  /** When true, render a card-type picker in the toolbar so the user can
   * switch between any visible card type — used by the Flexible Portfolio. */
  showTypeSelector?: boolean;
  /** Distinct key for saved-report persistence so the Application Portfolio
   * and Flexible Portfolio keep independent localStorage state. */
  savedReportKey?: string;
  /** Title override (defaults to the resolved card type label, then to the
   * generic Application Portfolio title for backwards compatibility). */
  titleOverride?: string;
}

export default function PortfolioReport({
  initialCardType = "Application",
  showTypeSelector = false,
  savedReportKey = "portfolio",
  titleOverride,
}: PortfolioReportProps = {}) {
  const { t } = useTranslation(["reports", "common"]);
  const { formatDate } = useDateFormat();
  const theme = useTheme();
  const { types: metamodelTypes } = useMetamodel();
  // The type selector offers only the types the user may see.
  const readableTypes = useReadableCardTypes("module");
  const typeLabel = useTypeLabel();
  const relLabel = useRelationLabel();
  const fieldLabel = useFieldLabel();
  const optLabel = useOptionLabel();
  const rl = useResolveLabel();
  const subtypeLabel = useCardSubtypeLabel();
  const subtypeDefLabel = useSubtypeLabel();
  const saved = useSavedReport(savedReportKey);
  const { chartRef, thumbnail, captureAndSave } = useThumbnailCapture(() => saved.setSaveDialogOpen(true));

  // Data
  const [cardType, setCardType] = useState<string>(initialCardType);
  const [data, setData] = useState<ApiResponse | null>(null);
  // Tracks the card type that the currently-loaded `data` belongs to. Used to
  // gate the defaults- and persist-effects so they don't fire while data is
  // stale (between picking a new type and the fresh fetch resolving).
  const [dataCardType, setDataCardType] = useState<string | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [drawer, setDrawer] = useState<DrawerData | null>(null);
  const [sidePanelCardId, setSidePanelCardId] = useState<string | null>(null);
  const [view, setView] = useState<"chart" | "table">("chart");

  // AI insights
  const { aiStatus } = useAiStatus();
  const [aiInsights, setAiInsights] = useState<PortfolioInsightsResponse | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState("");
  const [aiOpen, setAiOpen] = useState(false);

  // Controls — defaults are set dynamically after data loads
  const [groupByRaw, setGroupByRaw] = useState("");
  const [colorBy, setColorBy] = useState("");
  const [search, setSearch] = useState("");
  const [defaultsApplied, setDefaultsApplied] = useState(false);

  // Nested groups (only offered when grouping by a hierarchical related type)
  const [nestedGroups, setNestedGroups] = useState(false);
  const [groupDepth, setGroupDepth] = useState(2);
  const [columns, setColumns] = useState<ColumnCount>(DEFAULT_COLUMNS);

  // Filters
  const [attrFilters, setAttrFilters] = useState<Record<string, string[]>>({});
  const [relationFilters, setRelationFilters] = useState<Record<string, string[]>>({});
  // Keyed by RelSubtype.composite (`relTypeKey::fieldKey`).
  const [relSubtypeFilters, setRelSubtypeFilters] = useState<Record<string, string[]>>({});
  const [tagFilterIds, setTagFilterIds] = useState<string[]>([]);
  // The card's own subtype keys (#1294); EMPTY_FILTER_KEY means "no subtype".
  const [subtypeFilters, setSubtypeFilters] = useState<string[]>([]);
  // A related-card pick also covers the cards beneath it (#1305).
  const [includeDescendants, setIncludeDescendants] = useState(false);
  // The fields added through "Add filter" (#1425): which rows show, not what
  // matches. Kept by Clear all; a Reset or a type change empties it.
  const [filterFields, setFilterFields] = useState<string[]>([]);
  // Text / number / date conditions (#1425), applied only on a field in this
  // reader's catalog. Values: cleared by Clear all, Reset and a type change.
  const [attrConditions, setAttrConditions] = useState<Record<string, AttrCondition>>({});
  // "Role X is held by one of these people" (#1481), applied only for a role
  // the payload carried. Values: cleared by Clear all, Reset and a type change.
  const [stakeholderFilters, setStakeholderFilters] = useState<StakeholderFilters>({});
  // Fold the (tall) filter block away. Expanded by default; persisted with
  // the rest of the report config, so a missing key means expanded.
  const [filtersCollapsed, setFiltersCollapsed] = useState(false);

  // Timeline
  const tl = useTimeline();

  // Table sort
  const [sortK, setSortK] = useState("name");
  const [sortD, setSortD] = useState<"asc" | "desc">("asc");

  // Load saved report config
  useEffect(() => {
    const cfg = saved.consumeConfig();
    tl.restore(cfg?.timelineDate as number | undefined);
    if (cfg) {
      if (showTypeSelector && cfg.cardType) setCardType(cfg.cardType as string);
      if (cfg.view) setView(cfg.view as "chart" | "table");
      if (cfg.groupByRaw) setGroupByRaw(cfg.groupByRaw as string);
      if (cfg.colorBy != null) setColorBy(cfg.colorBy as string);
      if (cfg.search != null) setSearch(cfg.search as string);
      if (cfg.attrFilters) setAttrFilters(cfg.attrFilters as Record<string, string[]>);
      if (cfg.relationFilters) setRelationFilters(cfg.relationFilters as Record<string, string[]>);
      if (cfg.relSubtypeFilters)
        setRelSubtypeFilters(cfg.relSubtypeFilters as Record<string, string[]>);
      if (Array.isArray(cfg.subtypeFilters)) setSubtypeFilters(cfg.subtypeFilters as string[]);
      if (cfg.includeDescendants != null) setIncludeDescendants(!!cfg.includeDescendants);
      // Every field holding a value gets a row of its own, so clearing a value
      // restored without its added row does not unmount the control mid-edit.
      const restoredFields = withActiveFilterFields({
        attrFilters: (cfg.attrFilters as Record<string, string[]> | undefined) ?? {},
        attrConditions: restoreAttrConditions(cfg.attrConditions),
        filterFields: restoreFilterFields(cfg.filterFields),
      });
      setFilterFields(restoredFields.filterFields);
      setAttrConditions(restoredFields.attrConditions);
      setStakeholderFilters(sanitizeStakeholderFilters(cfg.stakeholderFilters));
      if (cfg.filtersCollapsed != null) setFiltersCollapsed(!!cfg.filtersCollapsed);
      if (cfg.nestedGroups != null) setNestedGroups(!!cfg.nestedGroups);
      if (cfg.groupDepth != null) setGroupDepth(cfg.groupDepth as number);
      if (isColumnCount(cfg.columns)) setColumns(cfg.columns);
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
      // Backwards compat: old saved configs may have filterOrgs
      if (cfg.filterOrgs) setRelationFilters((prev) => ({ ...prev, Organization: cfg.filterOrgs as string[] }));
      if (cfg.sortK) setSortK(cfg.sortK as string);
      if (cfg.sortD) setSortD(cfg.sortD as "asc" | "desc");
      setDefaultsApplied(true);
    }
  }, [saved.loadedConfig]); // eslint-disable-line react-hooks/exhaustive-deps

  const getConfig = () => ({ cardType, view, groupByRaw, colorBy, search, attrFilters, relationFilters, relSubtypeFilters, subtypeFilters, tagFilterIds, includeDescendants, filterFields, attrConditions, stakeholderFilters, timelineDate: tl.persistValue, sortK, sortD, nestedGroups, groupDepth, columns, filtersCollapsed });

  // Auto-persist config to localStorage. Skip the very first run so that on
  // mount we don't overwrite a previously-saved config with the initial
  // defaults (the consume-config effect runs alongside this one but its state
  // updates have not yet flushed when this closure is first invoked). Also
  // skip while data is stale (between switching card types and the new fetch
  // resolving) — otherwise we'd persist transient empty groupByRaw/colorBy
  // that would prevent defaults from re-applying on the next load.
  const skipFirstPersistRef = useRef(true);
  useEffect(() => {
    if (skipFirstPersistRef.current) {
      skipFirstPersistRef.current = false;
      return;
    }
    if (dataCardType !== cardType) return;
    saved.persistConfig(getConfig());
  }, [cardType, dataCardType, view, groupByRaw, colorBy, search, attrFilters, relationFilters, relSubtypeFilters, subtypeFilters, tagFilterIds, includeDescendants, filterFields, attrConditions, stakeholderFilters, tl.timelineDate, sortK, sortD, nestedGroups, groupDepth, columns, filtersCollapsed]); // eslint-disable-line react-hooks/exhaustive-deps

  // Reset all parameters to defaults
  const handleReset = useCallback(() => {
    saved.resetAll();
    setCardType(initialCardType);
    setView("chart");
    setGroupByRaw("");
    setColorBy("");
    setSearch("");
    setAttrFilters({});
    setRelationFilters({});
    setRelSubtypeFilters({});
    setSubtypeFilters([]);
    setTagFilterIds([]);
    setIncludeDescendants(false);
    setFilterFields([]);
    setAttrConditions({});
    setStakeholderFilters({});
    setFiltersCollapsed(false);
    tl.reset();
    setSortK("name");
    setSortD("asc");
    setNestedGroups(false);
    setGroupDepth(2);
    setColumns(DEFAULT_COLUMNS);
    setDefaultsApplied(false);
  }, [saved, initialCardType]); // eslint-disable-line react-hooks/exhaustive-deps

  // Fetch data — refetches whenever the user picks a different card type.
  // A superseded request is aborted and its response discarded, so switching
  // types quickly can't leave the chart showing the previous type (#882).
  useAbortableEffect(
    async ({ signal, isCurrent }) => {
      const fetchedFor = cardType;
      setData(null);
      setDataCardType(null);
      setLoadFailed(false);
      setAiInsights(null);
      setAiOpen(false);
      try {
        const r = await api.get<ApiResponse>(
          `/reports/app-portfolio?type=${encodeURIComponent(cardType)}`,
          { signal },
        );
        if (!isCurrent()) return;
        setData(r);
        setDataCardType(fetchedFor);
      } catch (err) {
        if (!isCurrent() || isAbortError(err)) return;
        // Without this the report spun forever: `data` stayed null and nothing
        // ever reset it.
        setLoadFailed(true);
      }
    },
    [cardType],
  );

  // Switching card types invalidates field/relation/tag selections because
  // the keys they reference don't exist on the new type. Clear them so the
  // "Apply defaults once data is available" effect re-picks valid values.
  const handleCardTypeChange = useCallback((nextType: string) => {
    if (nextType === cardType) return;
    setCardType(nextType);
    setGroupByRaw("");
    setColorBy("");
    setAttrFilters({});
    setRelationFilters({});
    setRelSubtypeFilters({});
    setSubtypeFilters([]);
    setTagFilterIds([]);
    setFilterFields([]);
    setAttrConditions({});
    setStakeholderFilters({});
    setNestedGroups(false);
    setGroupDepth(2);
    setDefaultsApplied(false);
  }, [cardType]);

  // Derived data — resolve field & option labels for the current locale. Every
  // facet field (selects with options and booleans) is resolved once here:
  // a boolean gains Yes / No options and an uncoloured option its palette
  // colour, so everything downstream reads `options` the same way.
  const selectFields = useMemo(() => {
    const raw = data ? pickSelectFields(data.fields_schema) : [];
    const yesNo = { yes: t("common:labels.yes"), no: t("common:labels.no") };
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
        yesNo,
      ),
    );
  }, [data, fieldLabel, optLabel, t]);

  // A cost field is offered, and a condition on one applies, only to a reader
  // who may see costs.
  const { canViewCostsGlobally: canViewCosts } = usePermissions(useOptionalAuthUser());
  // The filter catalog, from the same payload schema: which fields the Fields
  // row shows by default and which "Add filter" offers. `selectFields` stays
  // every facet field, because colour, grouping and matching read them all.
  const fieldCatalog = useMemo<FilterCatalog<FieldDef>>(() => {
    if (!data) return [];
    const yesNo = { yes: t("common:labels.yes"), no: t("common:labels.no") };
    return buildFilterCatalog(data.fields_schema, {
      canViewCosts,
      sectionLabel: (section) => rl(section.section, section.translations),
      descriptionLabel: t("common:labels.description"),
      resolveField: (f) =>
        resolveFacetField(
          { ...f, label: fieldLabel(f), options: f.options?.map((o) => ({ ...o, label: optLabel(o) })) },
          yesNo,
        ),
    });
  }, [data, canViewCosts, fieldLabel, optLabel, rl, t]);
  // What decides whether a condition applies (and counts) for this reader.
  const conditionKinds = useMemo(() => catalogKinds(fieldCatalog), [fieldCatalog]);

  // Relation subtypes — single_select attributes on relation types touching
  // the current card type (e.g. "is used by · Usage Type"), tagged with the
  // related card type they connect to. The active subset (scoped to the
  // current Group By, below) drives the Color By and filter controls.
  const allRelSubtypes = useMemo<RelSubtype[]>(
    () =>
      data
        ? buildRelSubtypes(data.relation_types, cardType, {
            relationVerb: (rt, reverse) => relLabel(rt, reverse),
            fieldLabel,
            optionLabel: optLabel,
          })
        : [],
    [data, cardType, relLabel, fieldLabel, optLabel],
  );

  // Build group-by options from schema + relation types
  const groupByOptions = useMemo(() => {
    if (!data) return [];
    const opts: { key: string; label: string; icon: string }[] = [];

    // Attribute-based grouping (single_select and boolean fields — a
    // multi-select cannot put a card in exactly one group)
    for (const f of selectFields) {
      if (isGroupableField(f)) {
        opts.push({ key: `attr:${f.key}`, label: f.label, icon: "tune" });
      }
    }

    // Relation-based grouping. `rel:<cardType>` means "related to this card type
    // at all" and is what every existing saved report carries, so it stays. When
    // several relation types reach that card type they are genuinely different
    // axes — "owned by" is not "used by" — so each also gets its own
    // `relt:<relationType>` option, labelled with its verb.
    for (const [typeKey, members] of Object.entries(data.groupable_types)) {
      if (members.length === 0) continue;
      const typeMeta = metamodelTypes.find((t) => t.key === typeKey);
      const label = typeLabel(typeMeta) || typeKey;
      const icon = typeMeta?.icon || "link";
      opts.push({ key: `rel:${typeKey}`, label, icon });

      // Per SIDE, not per type: a self-referencing type is two axes ("has
      // site" / "is site of"), and its verb must be read from this card
      // type's end of the row — not from "is the source the other type",
      // which is true at both ends of such a type.
      const reaching = expandSides(
        (data.relation_types || []).filter((rt) => rt.other_type_key === typeKey),
        // The type `data` was loaded for, not the picker's: on a switch the
        // picker moves one render before the old data is cleared.
        dataCardType ?? cardType,
      );
      if (reaching.length > 1) {
        for (const { rt, isSource } of reaching) {
          const verb = isSource ? relLabel(rt) : relLabel(rt, true);
          opts.push({ key: `relt:${sideKey(rt, isSource)}`, label: `${label} · ${verb}`, icon });
        }
      }
    }

    return opts;
  }, [data, dataCardType, cardType, selectFields, metamodelTypes, typeLabel, relLabel]);

  // Apply defaults once data is available. Skip when `data` is stale (loaded
  // for a previous card type) — otherwise we'd pick options from the old
  // type's schema right after the user switches types.
  useEffect(() => {
    if (!data || dataCardType !== cardType || defaultsApplied) return;
    // Set defaults from first available options
    if (!groupByRaw && groupByOptions.length > 0) {
      setGroupByRaw(groupByOptions[0].key);
    }
    if (!colorBy && selectFields.length > 0) {
      setColorBy(defaultColorField(selectFields));
    }
    setDefaultsApplied(true);
  }, [data, dataCardType, cardType, groupByOptions, selectFields, defaultsApplied]); // eslint-disable-line react-hooks/exhaustive-deps

  // Ensure groupByRaw has a valid default
  const groupByKey = useMemo(() => {
    if (groupByRaw && groupByOptions.find((o) => o.key === groupByRaw)) return groupByRaw;
    return groupByOptions[0]?.key || "";
  }, [groupByRaw, groupByOptions]);

  const groupByMode = useMemo<GroupByMode>(() => {
    if (groupByKey.startsWith("attr:")) {
      return { kind: "attribute", fieldKey: groupByKey.slice(5) };
    }
    if (groupByKey.startsWith("relt:")) {
      // One relation type. The axis still groups by cards of its other end, so
      // `typeKey` is resolved from the relation type itself.
      const relTypeKey = groupByKey.slice(5);
      const bare = parseSideKey(relTypeKey).key;
      const rt = (data?.relation_types || []).find((r) => r.key === bare);
      return { kind: "relation", typeKey: rt?.other_type_key ?? "", relTypeKey };
    }
    return { kind: "relation", typeKey: groupByKey.slice(4) };
  }, [groupByKey, data]);

  // Relation subtypes are only meaningful relative to a related card type, so
  // we surface them only while grouping by that type. Each subtype stays scoped
  // to its own relation type (`${relTypeKey}::${fieldKey}`), so when several
  // relation types reach that card type each contributes its own options and a
  // chip is coloured by the relation it actually came through.
  const relSubtypes = useMemo<RelSubtype[]>(() => {
    if (groupByMode.kind !== "relation") return [];
    return allRelSubtypes.filter((s) => s.relatedTypeKey === groupByMode.typeKey);
  }, [allRelSubtypes, groupByMode]);

  // Color-by options: "none" + own single_select fields + relation subtypes.
  // Relation subtypes are keyed `rel:<composite>` so they never collide with a
  // card's own field key, and grouped under a "Relation Subtypes" subheader.
  const colorByOptions = useMemo(() => {
    const opts: { key: string; label: string; group: "none" | "field" | "rel" }[] = [
      { key: "", label: t("portfolio.noColor"), group: "none" },
    ];
    for (const f of selectFields) {
      opts.push({ key: f.key, label: f.label, group: "field" });
    }
    for (const s of relSubtypes) {
      opts.push({
        key: `${REL_SUBTYPE_PREFIX}${s.composite}`,
        label: s.comboLabel,
        group: "rel",
      });
    }
    return opts;
  }, [selectFields, relSubtypes, t]);

  // Changing Group By changes which relation subtypes are in scope. Drop any
  // subtype filter that no longer applies, and reset a Color By that points at
  // a now-unavailable subtype, so a stale selection can't linger invisibly.
  // Only once this card type's data has loaded: until then there are no
  // subtypes at all, and a restored saved report would lose its filters.
  useEffect(() => {
    if (dataCardType !== cardType) return;
    const valid = new Set(relSubtypes.map((s) => s.composite));
    setRelSubtypeFilters((prev) => {
      const next: Record<string, string[]> = {};
      let changed = false;
      for (const [k, v] of Object.entries(prev)) {
        if (valid.has(k)) next[k] = v;
        else changed = true;
      }
      return changed ? next : prev;
    });
    if (
      colorBy.startsWith(REL_SUBTYPE_PREFIX) &&
      !relSubtypes.some((s) => `${REL_SUBTYPE_PREFIX}${s.composite}` === colorBy)
    ) {
      setColorBy(defaultColorField(selectFields));
    }
  }, [relSubtypes]); // eslint-disable-line react-hooks/exhaustive-deps

  // The same for a Color By naming an own field this card type no longer has
  // (a saved report outliving a metamodel change): the select would hold a
  // value it has no option for, and the table a column of dashes. Also only
  // once this type's fields have loaded, or every restored key looks unknown.
  useEffect(() => {
    if (dataCardType !== cardType) return;
    if (!colorBy || colorBy.startsWith(REL_SUBTYPE_PREFIX)) return;
    if (selectFields.some((f) => f.key === colorBy)) return;
    setColorBy(defaultColorField(selectFields));
  }, [dataCardType, cardType, colorBy, selectFields]);

  // Timeline range
  const { dateRange, yearMarks, hasLifecycleData } = useMemo(
    () =>
      computeTimelineRange(
        data?.items.map((a) => a.lifecycle) ?? [],
        tl.todayMs,
        // A relation starting or ending moves a card between groups.
        (data?.items ?? []).flatMap((a) => a.relations.map((r) => r.lifecycle)),
      ),
    [data, tl.todayMs],
  );

  // Build filters state — the timeline date is deliberately kept OUT of this
  // memo: the transition marks, delta and pills are computed from the
  // statically-filtered set, and marks that churn while the slider is dragged
  // can never be clicked.
  /** Every relation-type key the payload knows, so a relation filter keyed by a
   *  relation type is told apart from one keyed by a card type. */
  // Bare keys plus, for a self-referencing type, its two side keys — the
  // matcher tells a relation-type facet from a card-type one by this set.
  const allRelTypeKeys = useMemo(() => relationTypeKeys(data?.relation_types || []), [data]);

  // The Stakeholders row: only for roles the payload carried. Stakeholders are
  // today's assignments, also when the report is time-travelled.
  const { facets: stakeholderFacets, roleKeys: stakeholderRoles } = useStakeholderFilterFacets({
    roles: data?.stakeholder_roles,
    people: data?.stakeholder_people,
    items: data?.items ?? NO_ITEMS,
    picks: stakeholderFilters,
  });

  // With sub-cards included, a pick is widened to itself plus everything
  // beneath it before matching, so the matcher's own rules are unchanged.
  const matchedRelationFilters = useMemo(
    () =>
      includeDescendants && data
        ? expandRelationFilters(relationFilters, data.groupable_types, data.relation_types || [])
        : relationFilters,
    [includeDescendants, data, relationFilters],
  );

  const staticFilters = useMemo<Omit<FilterState, "timelineDate">>(
    () => ({
      attributeFilters: attrFilters,
      facetFields: selectFields,
      attrConditions,
      conditionKinds,
      relationFilters: matchedRelationFilters,
      relTypeKeys: allRelTypeKeys,
      relSubtypeFilters,
      relSubtypes,
      subtypeFilters,
      tagFilterIds,
      tagGroups: data?.tag_groups || [],
      stakeholderFilters,
      stakeholderRoles,
      search,
    }),
    [attrFilters, selectFields, attrConditions, conditionKinds, matchedRelationFilters, allRelTypeKeys, relSubtypeFilters, relSubtypes, subtypeFilters, tagFilterIds, stakeholderFilters, stakeholderRoles, data, search],
  );

  // Resolve the active Color By into a descriptor + shared bucket labels.
  // With nothing to colour by, a card wears the report's own card type's
  // colour as the admin configured it (the default palette until the
  // metamodel loads).
  const cardTypeColor = metamodelTypes.find((tp) => tp.key === cardType)?.color;
  const colorRes = useMemo<ColorResolution>(
    () => resolveColorBy(colorBy, selectFields, relSubtypes, cardTypeColor),
    [colorBy, selectFields, relSubtypes, cardTypeColor],
  );
  const colorLabels = useMemo<ColorLabels>(
    () => ({
      notSet: t("portfolio.notSet"),
      multiple: t("portfolio.multiple"),
      yes: t("common:labels.yes"),
      no: t("common:labels.no"),
    }),
    [t],
  );
  // When colouring by a relation subtype the report is, by construction,
  // grouped by that subtype's related type — so each chip maps to one group
  // member and is coloured by that single relation (no false "Multiple").
  const perMemberColor = colorRes.kind === "rel";

  // Transition marks, delta and pills are computed from the statically-
  // filtered set (timeline filter NOT applied): what changes over time must
  // not vanish from the track the moment the travelled date hides it.
  const milestoneScope = useMemo(
    () => (data ? data.items.filter((a) => matchesStaticFilters(a, staticFilters)) : []),
    [data, staticFilters],
  );
  // While grouped by a related card, the relations behind the groups mark the
  // track too: one starting or ending moves a card between groups. Counted as
  // relations, never as cards, so the pills keep naming cards.
  const milestones = useMemo(
    () =>
      computeTimelineMilestones(
        milestoneScope.map((a) => a.lifecycle),
        groupingRelationLifecycles(milestoneScope, groupByMode),
      ),
    [milestoneScope, groupByMode],
  );

  // Pill accents reuse the report's own colour-by, so the pill row matches
  // the chips it spotlights.
  const appById = useMemo(() => new Map((data?.items ?? []).map((a) => [a.id, a])), [data]);
  const milestoneCardColor = useCallback(
    (id: string) => {
      const app = appById.get(id);
      return app ? getAppColor(app, colorRes, colorLabels) : undefined;
    },
    [appById, colorRes, colorLabels],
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
  // retired cards must not make the count lie.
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

  // Filtered apps — static filters plus "alive at the travelled date", with
  // retiring cards transiently revealed while a retirement mark's spotlight
  // runs (the report hides retired cards, so the pulse needs a ghost to point
  // at; the reveal ends with the pulse).
  const filteredApps = useMemo(() => {
    if (!data) return [];
    // Each card with the relations in effect at the travelled date only, so
    // grouping, relation filters, colour and the table all read the landscape
    // of that date (`relationsAtDate`).
    return data.items
      .map((a) => relationsAtDate(a, tl.timelineDate))
      .filter(
        (a) =>
          matchesStaticFilters(a, staticFilters) &&
          (isAppAliveAtDate(a, tl.timelineDate) || revealedForPulse.has(a.id)),
      );
  }, [data, staticFilters, tl.timelineDate, revealedForPulse]);

  // When grouping by a related type, honour active relation-subtype filters
  // per group-member, so a card lands only under the related cards whose
  // relationship matches (e.g. "Owner" → only under orgs that own it).
  const relMemberMatch = useCallback(
    (app: AppData, memberId: string) =>
      relationMemberMatchesSubtypeFilters(app, memberId, relSubtypeFilters, relSubtypes),
    [relSubtypeFilters, relSubtypes],
  );

  // Grouped data
  const { groups, ungrouped } = useMemo(() => {
    if (!data) return { groups: [], ungrouped: [] };
    return groupApps(filteredApps, groupByMode, selectFields, data.groupable_types, relMemberMatch);
  }, [filteredApps, groupByMode, selectFields, data, relMemberMatch]);

  // Nested groups are offered only when grouping by a related card type whose
  // metamodel type supports hierarchy. Ungrouped is identical in both modes
  // (membership is by direct relation either way), so the flat result above
  // keeps feeding the Ungrouped section and the AI insights payload.
  const nestedAvailable = useMemo(() => {
    if (groupByMode.kind !== "relation") return false;
    const tm = metamodelTypes.find((tp) => tp.key === groupByMode.typeKey);
    return !!tm?.has_hierarchy;
  }, [groupByMode, metamodelTypes]);
  const nestedActive = nestedAvailable && nestedGroups;

  const groupTree = useMemo(() => {
    if (!data || !nestedActive || groupByMode.kind !== "relation") return null;
    return buildGroupTree(
      filteredApps,
      groupByMode.typeKey,
      data.groupable_types[groupByMode.typeKey] || [],
      relMemberMatch,
      groupByMode.relTypeKey,
    );
  }, [data, nestedActive, groupByMode, filteredApps, relMemberMatch]);
  const maxGroupLevel = useMemo(() => (groupTree ? getMaxGroupLevel(groupTree) : 0), [groupTree]);

  // Color-by distribution for the ungrouped section
  const ungroupedColorSegments = useMemo(
    () => buildColorSegments(ungrouped, colorRes, colorLabels),
    [ungrouped, colorRes, colorLabels],
  );

  // Summary stats
  const stats = useMemo(() => {
    const total = filteredApps.length;
    const withEol = filteredApps.filter(
      (a) => a.lifecycle?.endOfLife,
    ).length;
    return { total, withEol };
  }, [filteredApps]);

  // Color legend — built dynamically from schema / relation subtype options
  const colorLegend = useMemo(
    () => buildColorLegend(colorRes, colorLabels, filteredApps),
    [colorRes, colorLabels, filteredApps],
  );

  // The shared filter section edits these as one value.
  const cardFilters = useMemo<CardFilterValue>(
    () => ({ attrFilters, attrConditions, relationFilters, relSubtypeFilters, subtypeFilters, tagFilterIds, includeDescendants, filterFields, stakeholderFilters }),
    [attrFilters, attrConditions, relationFilters, relSubtypeFilters, subtypeFilters, tagFilterIds, includeDescendants, filterFields, stakeholderFilters],
  );
  const setCardFilters = useCallback((next: CardFilterValue) => {
    setAttrFilters(next.attrFilters);
    setAttrConditions(next.attrConditions);
    setRelationFilters(next.relationFilters);
    setRelSubtypeFilters(next.relSubtypeFilters);
    setSubtypeFilters(next.subtypeFilters);
    setTagFilterIds(next.tagFilterIds);
    setIncludeDescendants(next.includeDescendants);
    setFilterFields(next.filterFields);
    setStakeholderFilters(next.stakeholderFilters);
  }, []);

  const clearFilters = useCallback(() => {
    setAttrFilters({});
    setAttrConditions({});
    setRelationFilters({});
    setRelSubtypeFilters({});
    setSubtypeFilters([]);
    setTagFilterIds([]);
    setStakeholderFilters({});
    setSearch("");
    tl.reset();
  }, [tl]);

  const handleAppClick = useCallback((id: string) => {
    setDrawer(null);
    setSidePanelCardId(id);
  }, []);

  // AI insights handler
  const handleGenerateInsights = useCallback(async () => {
    if (!data) return;
    setAiLoading(true);
    setAiError("");
    setAiOpen(true);
    try {
      // Build attribute distributions
      const attrDist: Record<string, Record<string, number>> = {};
      for (const f of selectFields) {
        const counts: Record<string, number> = {};
        for (const app of filteredApps) {
          // Option keys, as before; `rawValues` keeps a boolean `false`
          // from reading as "Not set" and a multi-select list readable.
          const k = rawValues((app.attributes || {})[f.key]).join(", ") || "Not set";
          counts[k] = (counts[k] || 0) + 1;
        }
        attrDist[f.label] = counts;
      }

      // Build lifecycle phase counts — at the travelled date, the same date
      // `filteredApps` was narrowed to.
      const lcCounts: Record<string, number> = {};
      for (const app of filteredApps) {
        const lc = app.lifecycle;
        if (!lc) {
          lcCounts["No lifecycle"] = (lcCounts["No lifecycle"] || 0) + 1;
          continue;
        }
        const at = tl.timelineDate;
        const phases = ["plan", "phaseIn", "active", "phaseOut", "endOfLife"];
        let current = "Unknown";
        for (const p of phases) {
          const d = lc[p] ? new Date(lc[p]).getTime() : null;
          if (d && d <= at) current = p;
        }
        lcCounts[current] = (lcCounts[current] || 0) + 1;
      }

      // Build group summaries
      const groupSummaries = groups.map((g) => {
        const breakdown: Record<string, number> = {};
        if (colorRes.kind !== "none") {
          for (const app of g.apps) {
            const bucket = appColorBucket(app, colorRes, colorLabels);
            const k = bucket.isUnset ? "Not set" : bucket.label;
            breakdown[k] = (breakdown[k] || 0) + 1;
          }
        }
        return { name: g.label, count: g.apps.length, breakdown };
      });

      // Build human-readable filter descriptions for AI context
      const activeFilterDescs: string[] = [];
      if (search) activeFilterDescs.push(`Search: "${search}"`);
      for (const [key, vals] of Object.entries(attrFilters)) {
        if (vals.length > 0) {
          const field = selectFields.find((f) => f.key === key);
          activeFilterDescs.push(`${field?.label || key}: ${vals.join(", ")}`);
        }
      }
      // A condition, worded as the print header words it, when it applies.
      const conditionWords = conditionLabelsFor(t);
      for (const { key, condition } of appliedConditions(attrConditions, conditionKinds)) {
        const field = catalogFields(fieldCatalog).find((e) => e.field.key === key)?.field;
        activeFilterDescs.push(`${field?.label || key}: ${conditionText(describeCondition(condition), conditionWords)}`);
      }
      // Stakeholders, by role and names, for the roles that apply. Every
      // applied role has a facet (both come from the payload's roles), and a
      // facet offers every person picked for it, so both lookups always hit.
      for (const [role, ids] of appliedStakeholderFilters(stakeholderFilters, stakeholderRoles)) {
        const facet = stakeholderFacets.find((f) => f.roleKey === role) as StakeholderFilterFacet;
        const names = ids.map((id) =>
          id === EMPTY_FILTER_KEY
            ? t("common:labels.empty")
            : (facet.options.find((o) => o.key === id) as { label: string }).label,
        );
        activeFilterDescs.push(`${facet.label}: ${names.join(", ")}`);
      }
      if (tl.isTimeTraveling)
        activeFilterDescs.push(`Timeline date: ${toIsoDate(new Date(tl.timelineDate))}`);

      const res = await api.post<PortfolioInsightsResponse>("/ai/portfolio-insights", {
        total_apps: filteredApps.length,
        group_by: groupByRaw || null,
        color_by: colorBy || null,
        groups: groupSummaries,
        attribute_summary: attrDist,
        lifecycle_summary: lcCounts,
        active_filters: activeFilterDescs,
      });
      setAiInsights(res);
    } catch (e) {
      setAiError(e instanceof Error ? e.message : t("common:errors.generic"));
    } finally {
      setAiLoading(false);
    }
  }, [data, filteredApps, groups, selectFields, colorBy, colorRes, colorLabels, groupByRaw, attrFilters, attrConditions, conditionKinds, fieldCatalog, stakeholderFilters, stakeholderRoles, stakeholderFacets, search, tl.timelineDate, tl.isTimeTraveling, t]);

  const handleGroupClick = useCallback((g: GroupData) => {
    // g.key is the related card id for relation groups — keep it so the drawer
    // can colour chips per group-member when colouring by a relation subtype.
    setDrawer({
      label: g.label,
      apps: g.apps,
      memberId: g.key,
      groupRef: { key: g.key, label: g.label },
    });
  }, []);

  const handleNodeClick = useCallback((node: GroupNode) => {
    // Nested nodes list their whole rolled-up subtree; each app keeps its own
    // (deepest) member id so subtype colouring in the drawer stays correct.
    const entries = Array.from(node.deepApps.values());
    setDrawer({
      label: node.label,
      apps: entries.map((e) => e.app),
      memberId: node.key,
      appMemberIds: Object.fromEntries(entries.map((e) => [e.app.id, e.memberId])),
    });
  }, []);

  // Report filters the "View in inventory" deep-link carries over: the search,
  // subtypes, select-field picks, related cards, tags and the stakeholder
  // picks on the roles the payload carried. Relation filters are translated
  // member-id → name (the inventory's relation filter is name-based).
  // Relation-subtype filters, text / number / date conditions
  // (`attrConditions`), a stakeholder pick on a role the payload did not
  // carry and the timeline date have no inventory equivalent here and are
  // deliberately dropped.
  const carriedLinkFilters = useMemo<InventorySliceFilters>(() => {
    const relations: Record<string, string[]> = {};
    if (data) {
      for (const [key, memberIds] of Object.entries(relationFilters)) {
        if (memberIds.length === 0) continue;
        // A key is a card type or a relation type; the members to resolve names
        // against always live under the CARD type at the relation's other end.
        const relType = (data.relation_types || []).find((rt) => rt.key === key);
        const members = data.groupable_types[relType?.other_type_key ?? key] || [];
        const names = memberIds
          .map((id) => members.find((m) => m.id === id)?.name)
          .filter((n): n is string => !!n);
        // The inventory keys relation filters the same way, so the key travels
        // through unchanged and lands on exactly the relationship the user picked.
        if (names.length > 0) relations[key] = names;
      }
    }
    return {
      search: search || undefined,
      subtypes: subtypeFilters,
      attributes: attrFilters,
      relations,
      tagIds: tagFilterIds,
      // Only the roles the payload carried (a reader without the right to see
      // who is assigned carries none), read by the inventory as
      // `stakeholder_<roleKey>=<userId>`.
      stakeholders: Object.fromEntries(
        appliedStakeholderFilters(stakeholderFilters, stakeholderRoles),
      ),
    };
  }, [data, search, subtypeFilters, attrFilters, relationFilters, tagFilterIds, stakeholderFilters, stakeholderRoles]);

  // "Related by" facets, from the related cards in the payload
  const relationFilterOptions = useMemo(() => {
    if (!data) return [];
    return buildRelationFilterOptions({
      groupableTypes: data.groupable_types,
      relationTypes: data.relation_types || [],
      // The type `data` was loaded for, not the picker's: on a switch the
      // picker moves one render before the old data is cleared.
      cardType: dataCardType ?? cardType,
      includeDescendants,
      typeMeta: (typeKey) => {
        const tm = metamodelTypes.find((tp) => tp.key === typeKey);
        return { label: typeLabel(tm) || typeKey, icon: tm?.icon, hierarchical: !!tm?.has_hierarchy };
      },
      relationVerb: (rt, reverse) => relLabel(rt, reverse),
    });
  }, [data, dataCardType, cardType, includeDescendants, metamodelTypes, typeLabel, relLabel]);

  // Table helpers
  const tableSort = (k: string) => {
    setSortD(sortK === k && sortD === "asc" ? "desc" : "asc");
    setSortK(k);
  };

  const tableSorted = useMemo(() => {
    const dir = sortD === "asc" ? 1 : -1;
    return [...filteredApps].sort((a, b) => {
      if (sortK === "name") return a.name.localeCompare(b.name) * dir;
      // Compare the labels the column actually renders, so the sort order
      // matches what the reader sees rather than the underlying keys.
      if (sortK === "subtype")
        return (
          subtypeLabel(cardType, a.subtype).localeCompare(
            subtypeLabel(cardType, b.subtype),
          ) * dir
        );
      // Attribute column — by its rendered label (Yes / No for a boolean,
      // whose raw value `localeCompare` cannot take).
      const av = attributeLabel(a, sortK, selectFields, colorLabels);
      const bv = attributeLabel(b, sortK, selectFields, colorLabels);
      return av.localeCompare(bv) * dir;
    });
  }, [filteredApps, sortK, sortD, cardType, subtypeLabel, selectFields, colorLabels]);

  const groupByLabel =
    groupByOptions.find((o) => o.key === groupByKey)?.label || t("common.group");

  const colorByLabel = colorByOptions.find((o) => o.key === colorBy)?.label || "";
  const activeFilterCount = countActiveFilters(cardFilters, conditionKinds, stakeholderRoles);
  const anyFilterActive = hasActiveFilters(cardFilters, search, conditionKinds, stakeholderRoles);
  // A sub-card pick is a subtree the inventory's relation filter cannot
  // express; "(empty)" is never widened, so it keeps the link.
  const relationPicksWidened =
    includeDescendants &&
    Object.values(relationFilters).some((ids) => ids.some((id) => id !== EMPTY_FILTER_KEY));

  // Visible card types — populates the optional type selector and resolves
  // the localised label of the currently-selected type for dynamic strings.
  const cardTypeOptions = useMemo(() => {
    return readableTypes
      .filter((tp) => !tp.is_hidden)
      .map((tp) => ({
        key: tp.key,
        label: typeLabel(tp),
        icon: tp.icon || "category",
        color: tp.color,
      }))
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [readableTypes, typeLabel]);
  const currentType = metamodelTypes.find((tp) => tp.key === cardType);
  const currentTypeLabel = typeLabel(currentType) || cardType;
  // The card type's own subtypes, for the Subtype filter (#1294). Empty for a
  // type without subtypes, which hides the control.
  const subtypeOptions = useMemo(
    () =>
      (currentType?.subtypes ?? []).map((st) => ({ key: st.key, label: subtypeDefLabel(st) })),
    [currentType, subtypeDefLabel],
  );
  const typeIcon = currentType?.icon || "dashboard";
  const typeColor = currentType?.color || DEFAULT_APP_COLOR;

  // Title falls back to the legacy hardcoded "Application Portfolio" string
  // when the type is Application so existing screenshots/tests stay valid.
  const resolvedTitle = titleOverride
    ? titleOverride
    : showTypeSelector
      ? t("flexiblePortfolio.titleFor", { type: currentTypeLabel })
      : cardType === "Application"
        ? t("portfolio.title")
        : t("flexiblePortfolio.titleFor", { type: currentTypeLabel });

  // Group/ungrouped count chip — "{n} apps" for the legacy Application
  // Portfolio (preserves wording); "{n} {typeLabel}" once the user picks
  // a different type so the pill matches the cards on screen.
  const countLabel = useCallback(
    (n: number) =>
      cardType === "Application"
        ? t("portfolio.apps", { count: n })
        : `${n} ${currentTypeLabel}`,
    [cardType, currentTypeLabel, t],
  );

  // Noun used after the summary stat ("12 applications" vs "12 Business
  // Process"). Application Portfolio keeps the localised plural "applications"
  // string for back-compat; other types fall back to the singular type label.
  const typeNoun =
    cardType === "Application" ? t("portfolio.applications") : currentTypeLabel;

  // Empty-state messages, parameterised by type for the Flexible Portfolio.
  const noItemsFiltered =
    cardType === "Application"
      ? t("portfolio.noAppsFiltered")
      : t("portfolio.noItemsFiltered", { type: currentTypeLabel });
  const noItemsEmpty =
    cardType === "Application"
      ? t("portfolio.noAppsEmpty")
      : t("portfolio.noItemsEmpty", { type: currentTypeLabel });
  const noItemsInGroup =
    cardType === "Application"
      ? t("portfolio.noAppsInGroup")
      : t("portfolio.noItemsInGroup", { type: currentTypeLabel });

  // Rows for the group drawer. `[...apps]` matters: this used to sort in
  // place, mutating the array held in state — and, via handleGroupClick, the
  // grouping memo's own `g.apps`.
  const drawerItems = useMemo<ReportCardListItem[]>(() => {
    if (!drawer) return [];
    // Which group member colours this row: nested nodes roll up cards
    // belonging to deeper members, so each keeps its own.
    const memberOf = (id: string) =>
      perMemberColor ? (drawer.appMemberIds?.[id] ?? drawer.memberId) : undefined;
    return [...drawer.apps]
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((a) => {
        const parts: string[] = [];
        const st = subtypeLabel(cardType, a.subtype);
        if (st) parts.push(st);
        if (colorBy) {
          const label = getAppColorLabel(a, colorRes, colorLabels, memberOf(a.id));
          if (label) parts.push(label);
        }
        if (a.lifecycle?.endOfLife)
          parts.push(t("eol.endOfLifeDate", { date: formatDate(a.lifecycle.endOfLife) }));
        return {
          id: a.id,
          name: a.name,
          secondary: parts.join(" · ") || undefined,
          dotColor: colorBy ? getAppColor(a, colorRes, colorLabels, memberOf(a.id)) : undefined,
          warn: !!a.lifecycle?.endOfLife,
        };
      });
  }, [drawer, colorBy, colorRes, colorLabels, perMemberColor, cardType, subtypeLabel, t]);

  const drawerEolCount = drawer?.apps.filter((a) => a.lifecycle?.endOfLife).length ?? 0;

  // Depth options for the nested-groups selector — "Level 1..N" + "All levels"
  // (same pattern as the Capability Map's Display Depth control).
  const depthOptions = useMemo(() => {
    // Cover a restored groupDepth that exceeds the current tree so the select
    // always has a matching option.
    const savedDepth = groupDepth < ALL_LEVELS ? groupDepth : 2;
    const top = Math.max(maxGroupLevel, 2, savedDepth);
    const opts: { value: number; label: string }[] = [];
    for (let i = 1; i <= top; i++) {
      opts.push({ value: i, label: t("portfolio.levelN", { n: i }) });
    }
    opts.push({ value: ALL_LEVELS, label: t("portfolio.allLevels") });
    return opts;
  }, [maxGroupLevel, groupDepth, t]);
  const depthLabel =
    groupDepth >= ALL_LEVELS
      ? t("portfolio.allLevels")
      : t("portfolio.levelN", { n: groupDepth });

  const printParams = useMemo(() => {
    const params: { label: string; value: string }[] = [];
    params.push({ label: t("portfolio.groupBy"), value: groupByLabel });
    if (nestedActive) params.push({ label: t("portfolio.nestedGroups"), value: depthLabel });
    if (colorBy) params.push({ label: t("common.colorBy"), value: colorByLabel });
    if (search) params.push({ label: t("common.search"), value: search });
    if (tl.printParam) params.push(tl.printParam);
    if (timelineDelta.arriving > 0 || timelineDelta.retiring > 0)
      params.push({
        label: t("common:timelineSlider.deltaLabel"),
        value: `+${timelineDelta.arriving} / −${timelineDelta.retiring}`,
      });
    if (view === "table") params.push({ label: t("common.view"), value: t("common.table") });
    else params.push({ label: t("common:cardColumns.label"), value: String(columns) });
    if (activeFilterCount > 0) params.push({ label: t("common.filters"), value: t("common.filtersActive", { count: activeFilterCount }) });
    return params;
  }, [groupByLabel, nestedActive, depthLabel, colorBy, colorByLabel, search, tl.printParam, timelineDelta, view, columns, activeFilterCount, t]);

  if (loadFailed)
    return (
      <Box sx={{ display: "flex", justifyContent: "center", py: 8 }}>
        <Alert severity="error">{t("common:errors.occurred")}</Alert>
      </Box>
    );

  if (!data)
    return (
      <Box sx={{ display: "flex", justifyContent: "center", py: 8 }}>
        <CircularProgress />
      </Box>
    );

  return (
    <ReportShell
      title={resolvedTitle}
      icon={typeIcon}
      iconColor={typeColor}
      paginateRowSelector="[data-export-row]"
      view={view}
      onViewChange={setView}
      chartRef={chartRef}
      onSaveReport={captureAndSave}
      savedReportName={saved.savedReportName ?? undefined}
      onResetSavedReport={saved.resetSavedReport}
      onReset={handleReset}
      printParams={printParams}
      actions={
        aiStatus.portfolio_insights_enabled ? (
          <Tooltip title={t("portfolio.aiInsights")}>
            <span>
              <IconButton
                size="small"
                onClick={() => {
                  if (aiOpen) {
                    setAiOpen(false);
                  } else if (aiInsights) {
                    setAiOpen(true);
                  } else {
                    handleGenerateInsights();
                  }
                }}
                disabled={aiLoading || filteredApps.length === 0}
                sx={{ color: "primary.main" }}
              >
                {aiLoading ? (
                  <CircularProgress size={18} />
                ) : (
                  <MaterialSymbol icon="auto_awesome" size={20} />
                )}
              </IconButton>
            </span>
          </Tooltip>
        ) : undefined
      }
      toolbar={
        <>
          {/* Row 1: Main controls */}
          {showTypeSelector && (
            <TextField
              select
              size="small"
              label={t("flexiblePortfolio.cardType")}
              value={cardType}
              onChange={(e) => handleCardTypeChange(e.target.value)}
              sx={{ minWidth: 200 }}
            >
              {cardTypeOptions.map((o) => (
                <MenuItem key={o.key} value={o.key}>
                  <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                    <MaterialSymbol icon={o.icon} size={16} color={o.color || theme.palette.text.secondary} />
                    {o.label}
                  </Box>
                </MenuItem>
              ))}
            </TextField>
          )}
          <TextField
            select
            size="small"
            label={t("portfolio.groupBy")}
            value={groupByKey}
            onChange={(e) => setGroupByRaw(e.target.value)}
            sx={{ minWidth: 200 }}
          >
            {groupByOptions.length > 0 && (
              <MenuItem disabled sx={{ opacity: 0.6, fontSize: "0.75rem", fontWeight: 600 }}>
                {t("portfolio.attributes")}
              </MenuItem>
            )}
            {groupByOptions
              .filter((o) => o.key.startsWith("attr:"))
              .map((o) => (
                <MenuItem key={o.key} value={o.key}>
                  <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                    <MaterialSymbol icon={o.icon} size={16} color={theme.palette.text.secondary} />
                    {o.label}
                  </Box>
                </MenuItem>
              ))}
            {groupByOptions.some((o) => o.key.startsWith("rel:")) && (
              <MenuItem disabled sx={{ opacity: 0.6, fontSize: "0.75rem", fontWeight: 600 }}>
                {t("portfolio.relatedTypes")}
              </MenuItem>
            )}
            {/* Each card type, then — under it, in the order built above — one
                option per relation type when several reach it. */}
            {groupByOptions
              .filter((o) => o.key.startsWith("rel:") || o.key.startsWith("relt:"))
              .map((o) => (
                <MenuItem key={o.key} value={o.key}>
                  <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                    <MaterialSymbol icon={o.icon} size={16} color={theme.palette.text.secondary} />
                    {o.label}
                  </Box>
                </MenuItem>
              ))}
          </TextField>

          {nestedAvailable && (
            <FormControlLabel
              control={
                <Switch
                  size="small"
                  checked={nestedGroups}
                  onChange={(e) => setNestedGroups(e.target.checked)}
                />
              }
              label={
                <Typography variant="body2">{t("portfolio.nestedGroups")}</Typography>
              }
              sx={{ ml: 0 }}
            />
          )}

          {nestedActive && (
            <TextField
              select
              size="small"
              label={t("portfolio.displayDepth")}
              value={Math.min(groupDepth, ALL_LEVELS)}
              onChange={(e) => setGroupDepth(Number(e.target.value))}
              sx={{ minWidth: 140 }}
            >
              {depthOptions.map((o) => (
                <MenuItem key={o.value} value={o.value}>
                  {o.label}
                </MenuItem>
              ))}
            </TextField>
          )}

          {view === "chart" && (
            <ColumnCountPicker value={columns} onChange={setColumns} />
          )}

          <TextField
            select
            size="small"
            label={
              cardType === "Application"
                ? t("portfolio.colorAppsBy")
                : t("common.colorBy")
            }
            value={colorBy}
            onChange={(e) => setColorBy(e.target.value)}
            // "No color" is the "" option: without displayEmpty MUI renders
            // that value as a blank field.
            slotProps={{ select: { displayEmpty: true } }}
            sx={{ minWidth: 180 }}
          >
            {colorByOptions
              .filter((o) => o.group !== "rel")
              .map((o) => (
                <MenuItem key={o.key} value={o.key}>
                  {o.label}
                </MenuItem>
              ))}
            {colorByOptions.some((o) => o.group === "rel") && (
              <MenuItem disabled sx={{ opacity: 0.6, fontSize: "0.75rem", fontWeight: 600 }}>
                {t("portfolio.relationSubtypes")}
              </MenuItem>
            )}
            {colorByOptions
              .filter((o) => o.group === "rel")
              .map((o) => (
                <MenuItem key={o.key} value={o.key}>
                  <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                    <MaterialSymbol icon="link" size={16} color={theme.palette.text.secondary} />
                    {o.label}
                  </Box>
                </MenuItem>
              ))}
          </TextField>

          <TextField
            size="small"
            label={t("common.search")}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            sx={{ minWidth: 160 }}
            slotProps={{
              input: {
                startAdornment: (
                  <MaterialSymbol
                    icon="search"
                    size={18}
                    color={STATUS_COLORS.neutral}
                  />
                ),
              },
            }}
          />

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

          {/* Row 2: Filters — collapsible, state persisted as filtersCollapsed */}
          {/* Keyed on the type: a switch remounts the section, which folds
              the relation facets back the way the old inline state reset. */}
          <CardFilterSection
            key={cardType}
            label={t("portfolio.typeFilters", { type: currentTypeLabel })}
            collapsed={filtersCollapsed}
            onToggle={() => setFiltersCollapsed((v) => !v)}
            value={cardFilters}
            onChange={setCardFilters}
            relationOptions={relationFilterOptions}
            tagGroups={data?.tag_groups || []}
            subtypeOptions={subtypeOptions}
            catalog={fieldCatalog}
            relSubtypes={relSubtypes}
            stakeholderFacets={stakeholderFacets}
            search={search}
            onClearAll={clearFilters}
          />
        </>
      }
      legend={
        <Box
          sx={{
            display: "flex",
            alignItems: "center",
            gap: 2,
            flexWrap: "wrap",
          }}
        >
          {/* Summary stats */}
          <Box sx={{ display: "flex", alignItems: "center", gap: 3 }}>
            <Box sx={{ display: "flex", alignItems: "center", gap: 0.5 }}>
              <MaterialSymbol icon={typeIcon} size={16} color={typeColor} />
              <Typography variant="caption" color="text.secondary">
                <strong>{stats.total}</strong> {typeNoun}
              </Typography>
            </Box>
            {stats.withEol > 0 && (
              <Box sx={{ display: "flex", alignItems: "center", gap: 0.5 }}>
                <MaterialSymbol icon="warning" size={16} color={EOL_WARNING_COLOR} />
                <Typography variant="caption" color="text.secondary">
                  <strong>{stats.withEol}</strong> {t("portfolio.withEol")}
                </Typography>
              </Box>
            )}
            {ungrouped.length > 0 && (
              <Chip
                size="small"
                label={`${ungrouped.length} ${t("portfolio.ungrouped")}`}
                color="warning"
                variant="outlined"
                sx={{ fontSize: "0.72rem" }}
              />
            )}
          </Box>

          {/* Color legend */}
          {colorBy && colorLegend && colorLegend.length > 0 && (
            <Box
              sx={{
                display: "flex",
                alignItems: "center",
                gap: 1.5,
                ml: 2,
              }}
            >
              <Typography
                variant="caption"
                color="text.secondary"
                sx={{ fontWeight: 600 }}
              >
                {colorByOptions.find((o) => o.key === colorBy)?.label}:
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
                  {t("portfolio.notSet")}
                </Typography>
              </Box>
            </Box>
          )}
        </Box>
      }
    >
      {pulsing && <style>{TIMELINE_PULSE_KEYFRAMES}</style>}
      {/* AI Insights panel */}
      <Collapse in={aiOpen}>
        <Paper
          sx={{
            p: 2,
            mb: 2,
            border: 1,
            borderColor: "primary.main",
            bgcolor: alpha(theme.palette.primary.main, 0.03),
          }}
        >
          <Box sx={{ display: "flex", alignItems: "center", gap: 1, mb: 1 }}>
            <MaterialSymbol icon="insights" size={20} color={theme.palette.primary.main} />
            <Typography variant="subtitle2" fontWeight={700}>
              {t("portfolio.aiInsightsTitle")}
            </Typography>
            {aiInsights?.model && (
              <Chip label={aiInsights.model} size="small" variant="outlined" sx={{ ml: "auto" }} />
            )}
            <IconButton size="small" onClick={() => setAiOpen(false)} sx={{ ml: aiInsights?.model ? 0 : "auto" }}>
              <MaterialSymbol icon="close" size={18} />
            </IconButton>
          </Box>

          {aiLoading && <LinearProgress sx={{ mb: 1 }} />}

          {aiError && (
            <Alert severity="error" sx={{ mb: 1 }} onClose={() => setAiError("")}>
              {aiError}
            </Alert>
          )}

          {aiInsights && aiInsights.insights.length > 0 && (
            <Box sx={{ display: "flex", flexDirection: "column", gap: 1.5 }}>
              {aiInsights.insights
                .filter((ins) => typeof ins !== "string")
                .map((insight, i) => {
                const si = insight as StructuredInsight;
                return (
                  <Paper
                    key={i}
                    variant="outlined"
                    sx={{ p: 1.5 }}
                  >
                    <Box sx={{ display: "flex", alignItems: "center", gap: 0.75, mb: 0.75 }}>
                      <MaterialSymbol icon="lightbulb" size={18} color={theme.palette.primary.main} />
                      <Typography variant="subtitle2" fontWeight={600} sx={{ flex: 1 }}>
                        {si.title}
                      </Typography>
                    </Box>
                    <Typography variant="body2" sx={{ mb: 0.5 }}>
                      {si.observation}
                    </Typography>
                    {si.recommendation && (
                      <Box sx={{ display: "flex", alignItems: "flex-start", gap: 0.5, mt: 0.5 }}>
                        <MaterialSymbol icon="subdirectory_arrow_right" size={16} color={theme.palette.primary.main} style={{ marginTop: 2 }} />
                        <Typography variant="body2" fontWeight={500} sx={{ color: paletteInk("primary") }}>
                          {si.recommendation}
                        </Typography>
                      </Box>
                    )}
                  </Paper>
                );
              })}
            </Box>
          )}

          {aiInsights && aiInsights.insights.length === 0 && !aiLoading && (
            <Typography variant="body2" color="text.secondary">
              {t("portfolio.aiNoInsights")}
            </Typography>
          )}

          {aiInsights && !aiLoading && (
            <Box sx={{ display: "flex", justifyContent: "flex-end", mt: 1 }}>
              <Button
                size="small"
                variant="outlined"
                startIcon={<MaterialSymbol icon="refresh" size={16} />}
                sx={{ textTransform: "none" }}
                onClick={handleGenerateInsights}
              >
                {t("portfolio.aiRegenerate")}
              </Button>
            </Box>
          )}
        </Paper>
      </Collapse>

      {view === "chart" ? (
        <>
          {(nestedActive ? (groupTree?.length ?? 0) === 0 : groups.length === 0) &&
          ungrouped.length === 0 ? (
            <Box sx={{ py: 8, textAlign: "center" }}>
              <Typography color="text.secondary">
                {anyFilterActive ? noItemsFiltered : noItemsEmpty}
              </Typography>
            </Box>
          ) : (
            <Box sx={{ display: "flex", flexDirection: "column", gap: 2 }}>
              {nestedActive && groupTree ? (
                /* Nested group tree — boxes within boxes per hierarchy */
                <Box {...columnGridProps(columns, { sx: { alignItems: "start" } })}>
                  {groupTree.map((n) => (
                    <Box key={n.key} data-export-row>
                      <NestedGroupCard
                        node={n}
                        displayLevel={groupDepth}
                        columns={columns}
                        colorRes={colorRes}
                        colorLabels={colorLabels}
                        perMemberColor={perMemberColor}
                        onNodeClick={handleNodeClick}
                        onAppClick={handleAppClick}
                        countLabel={countLabel}
                        pulseCards={pulseCards}
                        pulsing={pulsing}
                      />
                    </Box>
                  ))}
                </Box>
              ) : (
                /* Flat group cards grid */
                <Box {...columnGridProps(columns)}>
                  {groups.map((g) => (
                    <Box key={g.key} data-export-row>
                      <GroupCard
                        group={g}
                        colorRes={colorRes}
                        colorLabels={colorLabels}
                        colorMemberId={perMemberColor ? g.key : undefined}
                        onGroupClick={handleGroupClick}
                        onAppClick={handleAppClick}
                        countLabel={countLabel}
                        pulseCards={pulseCards}
                        pulsing={pulsing}
                      />
                    </Box>
                  ))}
                </Box>
              )}

              {/* Ungrouped section */}
              {ungrouped.length > 0 && (
                <Box
                  sx={{
                    border: "1px dashed",
                    borderColor: "divider",
                    borderRadius: 2,
                    overflow: "hidden",
                  }}
                >
                  <Box
                    sx={{
                      p: 1.5,
                      bgcolor: "action.hover",
                      borderBottom: "1px dashed",
                      borderColor: "divider",
                      display: "flex",
                      alignItems: "center",
                      gap: 1,
                      cursor: "pointer",
                      "&:hover": { bgcolor: "action.selected" },
                    }}
                    onClick={() =>
                      setDrawer({
                        label: t("portfolio.ungroupedLabel", { groupBy: groupByLabel }),
                        apps: ungrouped,
                        groupRef: "ungrouped",
                      })
                    }
                  >
                    <MaterialSymbol
                      icon="help_outline"
                      size={18}
                      color={STATUS_COLORS.neutral}
                    />
                    <Typography
                      variant="subtitle2"
                      sx={{ fontWeight: 600, color: "text.secondary", flex: 1 }}
                    >
                      {t("portfolio.notAssignedTo", { groupBy: groupByLabel })}
                    </Typography>
                    <Chip
                      size="small"
                      label={countLabel(ungrouped.length)}
                      sx={{
                        height: 22,
                        fontSize: "0.72rem",
                        bgcolor: (t) => alpha(t.palette.warning.main, 0.12),
                        color: paletteInk("warning"),
                        fontWeight: 600,
                      }}
                    />
                  </Box>
                  {/* Color-by stacked bar */}
                  {ungroupedColorSegments.length > 0 && (
                    <Tooltip
                      title={ungroupedColorSegments
                        .map(
                          (s) =>
                            `${s.label}: ${s.n} (${Math.round((s.n / ungrouped.length) * 100)}%)`,
                        )
                        .join(" · ")}
                    >
                      <Box sx={{ height: 6, display: "flex" }}>
                        {ungroupedColorSegments.map((s, i) => (
                          <Box
                            key={i}
                            sx={{
                              height: "100%",
                              width: `${(s.n / ungrouped.length) * 100}%`,
                              bgcolor: s.color,
                              transition: "width 0.3s",
                            }}
                          />
                        ))}
                      </Box>
                    </Tooltip>
                  )}
                  <Box
                    sx={{
                      p: 1.5,
                      display: "flex",
                      flexWrap: "wrap",
                      gap: 0.5,
                    }}
                  >
                    {[...ungrouped]
                      .sort((a, b) => a.name.localeCompare(b.name))
                      .map((app) => (
                        <AppChip
                          key={app.id}
                          app={app}
                          colorRes={colorRes}
                          colorLabels={colorLabels}
                          onClick={() => handleAppClick(app.id)}
                          pulse={pulseCards[app.id]}
                          dimmed={pulsing && !pulseCards[app.id]}
                        />
                      ))}
                  </Box>
                </Box>
              )}
            </Box>
          )}
        </>
      ) : (
        /* Table view */
        <Paper variant="outlined" sx={{ overflow: "auto" }}>
          <Table size="small" stickyHeader>
            <TableHead>
              <TableRow>
                <TableCell>
                  <TableSortLabel
                    active={sortK === "name"}
                    direction={sortK === "name" ? sortD : "asc"}
                    onClick={() => tableSort("name")}
                  >
                    {t("common:labels.name")}
                  </TableSortLabel>
                </TableCell>
                <TableCell>
                  <TableSortLabel
                    active={sortK === "subtype"}
                    direction={sortK === "subtype" ? sortD : "asc"}
                    onClick={() => tableSort("subtype")}
                  >
                    {t("common:labels.subtype")}
                  </TableSortLabel>
                </TableCell>
                {groupByMode.kind === "attribute" && (
                  <TableCell>
                    <TableSortLabel
                      active={sortK === groupByMode.fieldKey}
                      direction={
                        sortK === groupByMode.fieldKey ? sortD : "asc"
                      }
                      onClick={() => tableSort(groupByMode.fieldKey)}
                    >
                      {groupByLabel}
                    </TableSortLabel>
                  </TableCell>
                )}
                {groupByMode.kind === "relation" && (
                  <TableCell>{groupByLabel}</TableCell>
                )}
                {colorBy && (
                  <TableCell>
                    <TableSortLabel
                      active={sortK === colorBy}
                      direction={sortK === colorBy ? sortD : "asc"}
                      onClick={() => tableSort(colorBy)}
                    >
                      {colorByOptions.find((o) => o.key === colorBy)?.label ||
                        t("common.colorBy")}
                    </TableSortLabel>
                  </TableCell>
                )}
              </TableRow>
            </TableHead>
            <TableBody>
              {tableSorted.map((app) => {
                const groupVal =
                  groupByMode.kind === "attribute"
                    ? attributeLabel(app, groupByMode.fieldKey, selectFields, colorLabels) ||
                      "\u2014"
                    : app.relations
                        .filter(
                          (r) =>
                            r.related_type === groupByMode.typeKey &&
                            (!groupByMode.relTypeKey ||
                              relationOnSide(r, groupByMode.relTypeKey)),
                        )
                        .map((r) => r.related_name)
                        .join(", ") || "\u2014";
                const colorVal = colorBy
                  ? getAppColorLabel(app, colorRes, colorLabels) || "\u2014"
                  : null;
                const colorDot = colorBy
                  ? getAppColor(app, colorRes, colorLabels)
                  : null;

                const pulsed = pulseCards[app.id];
                return (
                  <TableRow
                    key={app.id}
                    hover
                    sx={{
                      cursor: "pointer",
                      ...(pulsing && {
                        opacity: pulsed ? 1 : 0.35,
                        transition: "opacity 0.2s, background-color 0.2s",
                        ...(pulsed && {
                          bgcolor: `${PULSE_COLORS[pulsed]}1f`,
                          animation: `tl-pulse-row-${pulsed} 0.65s ease-in-out 2`,
                        }),
                      }),
                    }}
                    onClick={() => setSidePanelCardId(app.id)}
                  >
                    <TableCell sx={{ fontWeight: 500 }}>
                      {app.name}
                    </TableCell>
                    <TableCell>{subtypeLabel(cardType, app.subtype) || "\u2014"}</TableCell>
                    <TableCell>{groupVal}</TableCell>
                    {colorBy && (
                      <TableCell>
                        <Box
                          sx={{
                            display: "flex",
                            alignItems: "center",
                            gap: 0.5,
                          }}
                        >
                          <Box
                            sx={{
                              width: 10,
                              height: 10,
                              borderRadius: "50%",
                              bgcolor: colorDot,
                            }}
                          />
                          {colorVal}
                        </Box>
                      </TableCell>
                    )}
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </Paper>
      )}

      {/* Group drawer — the cards behind one bubble/group */}
      <ReportCardListPanel
        open={!!drawer}
        title={drawer?.label ?? ""}
        items={drawerItems}
        metrics={[
          { value: drawer?.apps.length ?? 0, label: typeNoun },
          ...(drawerEolCount > 0
            ? [{ value: drawerEolCount, label: t("portfolio.eolRisk"), color: EOL_WARNING_COLOR }]
            : []),
        ]}
        listHeading={`${typeNoun} (${drawer?.apps.length ?? 0})`}
        emptyLabel={noItemsInGroup}
        inventoryHref={
          // A rolled-up nested subtree is not expressible as an inventory
          // filter, and neither is a related-card pick widened to its
          // sub-cards, so those drawers deliberately carry no link.
          drawer?.groupRef && !nestedActive && !relationPicksWidened
            ? buildInventorySliceUrl({
                cardType,
                mode: groupByMode,
                group: drawer.groupRef,
                filters: carriedLinkFilters,
              })
            : undefined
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
        reportType={savedReportKey}
        config={getConfig()}
        thumbnail={thumbnail}
      />
    </ReportShell>
  );
}
