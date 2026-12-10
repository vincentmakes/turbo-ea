import { Fragment, useState, useEffect, useCallback, useMemo, useRef } from "react";
import { useTranslation } from "react-i18next";
import Box from "@mui/material/Box";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import Tabs from "@mui/material/Tabs";
import Tab from "@mui/material/Tab";
import List from "@mui/material/List";
import ListItemButton from "@mui/material/ListItemButton";
import ListItemIcon from "@mui/material/ListItemIcon";
import ListItemText from "@mui/material/ListItemText";
import ListSubheader from "@mui/material/ListSubheader";
import Checkbox from "@mui/material/Checkbox";
import Chip from "@mui/material/Chip";
import TextField from "@mui/material/TextField";
import InputAdornment from "@mui/material/InputAdornment";
import IconButton from "@mui/material/IconButton";
import Button from "@mui/material/Button";
import Divider from "@mui/material/Divider";
import Collapse from "@mui/material/Collapse";
import Tooltip from "@mui/material/Tooltip";
import Dialog from "@mui/material/Dialog";
import DialogTitle from "@mui/material/DialogTitle";
import DialogContent from "@mui/material/DialogContent";
import DialogActions from "@mui/material/DialogActions";
import FormControl from "@mui/material/FormControl";
import InputLabel from "@mui/material/InputLabel";
import Select from "@mui/material/Select";
import MenuItem from "@mui/material/MenuItem";
import FormControlLabel from "@mui/material/FormControlLabel";
import Switch from "@mui/material/Switch";
import Autocomplete from "@mui/material/Autocomplete";
import MaterialSymbol from "@/components/MaterialSymbol";
import { FilterSectionHeader } from "@/components/FilterSidebarSection";
import { resetFilterKeys } from "@/lib/filterSections";
import {
  sanitizeStakeholderFilters,
  type StakeholderFacet,
  type StakeholderFilters,
} from "@/lib/stakeholderFilters";
import InventoryStakeholderFacet, { type StakeholderRolesState } from "./InventoryStakeholderFacet";
import { expandSides, sideKey } from "@/lib/relationSort";
import { groupCardTypesByCategory } from "@/lib/cardTypeOrder";
import { useCardTypeCategories } from "@/hooks/useCardTypeCategories";
import ColumnFreezeToggle from "@/components/grid/ColumnFreezeToggle";
import ColumnOrderSection, {
  type ColumnOrderItem,
} from "@/components/grid/ColumnOrderSection";
import { useTypeLabel, useSubtypeLabel, useFieldLabel, useOptionLabel, useRelationLabel } from "@/hooks/useResolveLabel";
import { api } from "@/api/client";
import { readableTextColor } from "@/lib/color";
import { DATA_QUALITY_BANDS, type DataQualityBand } from "@/lib/dataQualityBands";
import {
  activeQueryFromBookmark,
  bookmarkFilters,
  bookmarkGrouping,
  bookmarkViaColumns,
  emptyFilters,
  isQueryView,
  splitViewColumns,
  stripViaLayout,
  viaColumnId,
} from "./viewApply";
import { compactPath } from "./queryPath";
import { relationSideLabel, type RelationColumnSide } from "./relationColumns";
import { setProblem, startTypes } from "./querySet";
import { storableFilterModel } from "./filterModelDisplay";
import type {
  ActiveQuery,
  CardQuerySet,
  CardType,
  Bookmark,
  ColumnLayoutItem,
  FieldDef,
  RelatedCardRef,
  RelationType,
  StakeholderRoleOption,
  TagGroup,
  User,
} from "@/types";

/* ------------------------------------------------------------------ */
/*  Types                                                              */
import { ORIGIN_META } from "@/components/originMeta";
import {
  APPROVAL_STATUS_COLORS,
  CATEGORICAL_COLORS,
  LIFECYCLE_PHASE_COLORS,
  brand,
} from "@/theme/tokens";
import {
  EOL_STATUSES,
  EOL_STATUS_COLORS,
  EOL_STATUS_LABEL_KEYS,
  typeKeyTracksEol,
} from "@/lib/eol";

/* ------------------------------------------------------------------ */

export interface Filters {
  types: string[];
  search: string;
  subtypes: string[];
  lifecyclePhases: string[];
  /** Selected quality bands (OR'd). Replaces the old `dataQualityMin`
   * threshold — see `dataQualityBands.ts` for why, and for the migration
   * every persisted read path has to run through. */
  dataQualityBands: DataQualityBand[];
  approvalStatuses: string[];
  showArchived: boolean;
  attributes: Record<string, string | string[]>; // select fields → string[], text/number → string
  relations: Record<string, string[]>; // relTypeKey → related card names (multi-select)
  tagIds: string[]; // selected tag ids (OR within a group, AND across groups)
  // Restricts the result to cards related to the current user. Currently only
  // `"stakeholder"` (cards the user holds at least one stakeholder role on)
  // is wired up — kept as a string union so we can add more scopes (creator,
  // both, …) without changing every call site.
  mineScope: "stakeholder" | null;
  /** Cards with no relation in either direction. Server-evaluated: the client
   * only ever holds the relations of the type it is currently displaying. */
  orphanedOnly: boolean;
  /** Cards untouched for 90+ days — same cutoff as the report's Stale tile. */
  staleOnly: boolean;
  /**
   * Resolved end-of-life statuses to keep (`eol` / `approaching` /
   * `supported` / `unknown`, plus `EMPTY_VALUE` for cards with nothing
   * recorded). Client-side over the statuses `GET /eol/card-status` resolved
   * for the selected type, exactly like `lifecyclePhases`. The `EMPTY_VALUE`
   * pill is what answers "which of these has nobody recorded an end of life
   * for?" — there is no separate scope for it.
   */
  eolStatuses: string[];
  /**
   * Hierarchy link types to keep — `cards.parent_label` keys, plus
   * `EMPTY_VALUE` for children whose link carries no type. Client-side over the
   * loaded page like `subtypes`, since `GET /cards` has no `parent_label`
   * param. Only meaningful for a single hierarchical type, which is exactly
   * what `hierarchyLabelColumnApplies` already gates the column on.
   */
  linkTypes: string[];
  /**
   * Channels the cards were created through (`created_via`: `web`, `mcp`,
   * `api`, `ext`, `system`). Exactly one selected goes to the server as
   * `GET /cards?created_via=`; several are applied client-side over the
   * loaded page. Optional: views and prefs saved before the facet carry none.
   */
  origins?: string[];
  /**
   * The Stakeholders facet (discussion #1481): role key → user ids holding it,
   * `"__empty__"` for "nobody holds this role". OR within a role, AND across
   * roles. Stored in a view as `filters.stakeholders` in exactly this shape
   * (workspace transfer remaps the ids). Optional like `origins`; always read
   * through `sanitizeStakeholderFilters`. Cleared on every type change: roles
   * are per card type.
   */
  stakeholders?: StakeholderFilters;
}

interface Props {
  types: CardType[];
  filters: Filters;
  onFiltersChange: (f: Filters) => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
  width: number;
  onWidthChange: (w: number) => void;
  /**
   * The grid's relation columns, one per relation-type side (`rel_<sideKey>`),
   * in grid order — the Columns tab lists one row per entry.
   */
  relationSides?: RelationColumnSide<RelationType>[];
  /**
   * Every relation type touching the selected type. Relation facets are keyed by
   * relation type (and side), so each of several relation types on the same
   * card-type pair gets its own filter row.
   */
  allRelevantRelTypes?: RelationType[];
  // Stakeholder roles of the single selected type — one togglable
  // "Stakeholders: <role>" column each.
  stakeholderRoles?: StakeholderRoleOption[];
  /**
   * The Stakeholders facet, one entry per role offered in the current type
   * selection (that type's roles, else the union over the types in play),
   * with the people holding it on the loaded cards of the selected types. A
   * pick on a role not listed here is shown as not applied (and still counted).
   */
  stakeholderFacets?: StakeholderFacet[];
  /**
   * Whether the roles behind the Stakeholders facet are known: `"loading"`
   * while fetched, `"failed"` when the request failed — a stored pick then
   * stays listed (and counted) but is not applied.
   */
  stakeholderRolesState: StakeholderRolesState;
  /**
   * Every stakeholder role the page knows of, on any card type: the label of a
   * picked role the current selection does not offer.
   */
  knownStakeholderRoles: StakeholderRoleOption[];
  relationsMap?: Map<string, Map<string, RelatedCardRef[]>>;
  tagGroups?: TagGroup[];
  canArchive?: boolean;
  /** Whether the End of life facet applies to what is on screen — i.e. a
   * single EOL-capable type is selected and the user may read EOL data. Same
   * "applies to what is in view" shape as `logoColumnApplies`. */
  showEolFacet?: boolean;
  /** Whether the Link type facet applies to what is on screen — gated on the
   * same `hierarchyLabelColumnApplies` as its column, so the two appear and
   * disappear together. */
  showLinkTypeFacet?: boolean;
  canShareBookmarks?: boolean;
  canOdataBookmarks?: boolean;
  currentUserId?: string;
  selectedColumns: Set<string>;
  onSelectedColumnsChange: (cols: Set<string>) => void;
  defaultColumns?: Set<string>;
  onResetColumns?: () => void;
  // Current grid column layout (order/width/pinning/sort), captured by
  // InventoryPage — carrying only the widths the user set
  // (`layoutWithExplicitWidths`). Saved into a view's `column_state`; applied
  // back via `onApplyColumnState`.
  /** Grid colIds frozen to the leading edge; the pin on each row toggles one. */
  frozenColumns: Set<string>;
  onToggleFrozen: (colId: string) => void;
  /** Visible, movable columns in grid order — feeds the reorder section. */
  columnOrderItems: ColumnOrderItem[];
  /** The full stored colId order (may include hidden columns). */
  columnOrder: string[];
  onColumnOrderChange: (next: string[]) => void;
  onResetColumnOrder?: () => void;
  /** Whether the user has sized any column — shows the Reset widths button. */
  hasCustomColumnWidths?: boolean;
  /** Drops every stored column width (`useColumnWidths.resetWidths`). */
  onResetColumnWidths?: () => void;
  columnState?: ColumnLayoutItem[];
  onApplyColumnState?: (state: ColumnLayoutItem[] | null) => void;
  // The grid's current AG Grid column-filter model (a layer separate from these
  // sidebar filters) — saved into a view on create/edit.
  columnFilterModel?: Record<string, unknown>;
  // Applies a column-filter model to the grid (or clears with null). Invoked on
  // "Clear all" (null) and when applying a saved view (the view's model).
  onApplyColumnFilters?: (model: Record<string, unknown> | null) => void;
  // Active group-by axis (wire format) — saved into a view's filters payload
  // and restored on apply, like the sidebar filters themselves.
  groupBy?: string | null;
  onGroupByChange?: (groupBy: string | null) => void;
  // "Parent" (the tree layer) — saved into a view beside `groupBy` and
  // restored on apply (views saved before the option restore it off).
  groupTree?: boolean;
  onGroupTreeChange?: (enabled: boolean) => void;
  // The tree level chosen with the level stepper (null = fully open) — saved
  // beside `groupTree`; views saved before the stepper restore null.
  groupTreeLevel?: number | null;
  onGroupTreeLevelChange?: (level: number | null) => void;
  /**
   * Puts a view's MCP query in force (or drops it with null). Called when a
   * view is applied — with the query of a query view, null for a plain one —
   * and on "Clear all". The page owns the active query because it sends it.
   */
  onApplyQuery?: (query: ActiveQuery | null) => void;
  /**
   * The view the page applied on its own (a `?view=` deep link, a persisted
   * query view). Highlights that view; when it drops back to null the
   * highlight is cleared only if it still marks that same view.
   */
  externalActiveViewId?: string | null;
  /** Every relation type of the metamodel — names the hops of a query view. */
  relationTypes?: RelationType[];
  /** May the user save views (`bookmarks.manage`)? Gates "New query view". */
  canManageBookmarks?: boolean;
  /** Starts a new query view in the page's path strip. */
  onStartQueryDraft?: () => void;
  /**
   * A query built in the path strip, waiting to be saved as a new view: the
   * sidebar opens its save dialog with the query attached, then reports back
   * through `onPendingSaveHandled`.
   */
  pendingSave?: CardQuerySet | null;
  onPendingSaveHandled?: () => void;
  /**
   * The query open in the path strip, if any: "Save current" saves it (a
   * draft still missing a type or a value disables the save buttons).
   */
  draftQuery?: CardQuerySet | null;
  /**
   * Locks the Types facet: a query draft is open, and its start type is
   * changed in the strip, never by the facet (which would drop the draft).
   */
  typesLocked?: boolean;
  /** Every saved-view list the sidebar loads, so the page knows who may edit what. */
  onBookmarksLoaded?: (bookmarks: Bookmark[]) => void;
  /** Bumped by the page after it changed a view itself; reloads the list. */
  bookmarksRevision?: number;
  /**
   * The matched-cards columns (`via:<key>` entries) a view saved now with
   * `query` stores: the page's switched-on steps that name the same step of
   * that query. They are not part of `selectedColumns`.
   */
  viaColumnsFor?: (query: CardQuerySet | null) => string[];
  /** Applying a view switches its matched-cards columns on (none for a view without). */
  onApplyViewViaColumns?: (bm: Bookmark) => void;
}

export const APPROVAL_STATUS_OPTIONS = [
  { key: "DRAFT", tKey: "common:status.draft" as const, color: APPROVAL_STATUS_COLORS.DRAFT },
  { key: "APPROVED", tKey: "common:status.approved" as const, color: APPROVAL_STATUS_COLORS.APPROVED },
  { key: "BROKEN", tKey: "common:status.broken" as const, color: APPROVAL_STATUS_COLORS.BROKEN },
  { key: "REJECTED", tKey: "common:status.rejected" as const, color: APPROVAL_STATUS_COLORS.REJECTED },
];

/** The Origin facet's options: every channel a card can be created through,
 *  web included (the chip itself never marks web — the facet must offer it so
 *  "only what people made by hand" is one click). */
export const ORIGIN_OPTIONS: { key: string; icon: string; color: string }[] = [
  { key: "web", icon: "language", color: CATEGORICAL_COLORS[2] },
  { key: "mcp", ...ORIGIN_META.mcp },
  { key: "api", ...ORIGIN_META.api },
  { key: "ext", ...ORIGIN_META.ext },
  { key: "system", ...ORIGIN_META.system },
];

export const LIFECYCLE_PHASES = [
  { key: "plan", tKey: "common:lifecycle.plan" as const, color: LIFECYCLE_PHASE_COLORS.plan },
  { key: "phaseIn", tKey: "common:lifecycle.phaseIn" as const, color: LIFECYCLE_PHASE_COLORS.phaseIn },
  { key: "active", tKey: "common:lifecycle.active" as const, color: LIFECYCLE_PHASE_COLORS.active },
  { key: "phaseOut", tKey: "common:lifecycle.phaseOut" as const, color: LIFECYCLE_PHASE_COLORS.phaseOut },
  { key: "endOfLife", tKey: "common:lifecycle.endOfLife" as const, color: LIFECYCLE_PHASE_COLORS.endOfLife },
];

const MIN_WIDTH = 220;
const MAX_WIDTH = 500;

/**
 * Sentinel filter value that matches cards which have *no* value for a facet
 * (blank lifecycle, no subtype, empty attribute, no relation, untagged group).
 * Real option/subtype/relation keys are slugs / UUIDs / card names, so this
 * never collides. For tag groups it is scoped per group as
 * `${EMPTY_VALUE}:${groupId}` so "no tag from group A" and "from group B" stay
 * distinguishable inside the single flat `tagIds` array.
 */
export const EMPTY_VALUE = "__empty__";

/** Group-scoped empty token for tag filters. */
export const tagEmptyToken = (groupId: string) => `${EMPTY_VALUE}:${groupId}`;

/**
 * Flatten a card's tags to a plain string (tag names joined) — the text the
 * Tags column's chips spell out.
 *
 * Used twice on that column, for the same underlying reason: as its
 * `filterValueGetter`, because the cell value is a `TagRef[]` and AG Grid's
 * default text filter would stringify it to "[object Object]" and never match
 * a typed tag name (issue #728); and as its `valueFormatter`, because
 * "Export current view" would otherwise write that same "[object Object]" into
 * the workbook (issue #887).
 */
export function tagsToFilterText(tags?: { name: string }[]): string {
  return (tags || []).map((t) => t.name).join(", ");
}

/**
 * Promote scalar attribute-filter values on select fields to single-element
 * arrays. URL deep-links (`?attr_<key>=<value>`) seed scalars because they are
 * parsed before the metamodel loads, but the sidebar's select filter renders
 * (and highlights) arrays only, and the client matcher compares arrays by
 * exact option key rather than the loose "contains" scalar branch.
 *
 * A yes/no field goes the other way: its sidebar control is a single Any / Yes /
 * No select, which renders a scalar. A one-value array (a report's Yes facet
 * carried as `attr_<key>=true`, or a saved view) becomes that scalar; two or
 * more values cannot be shown by that control, so the key is dropped — the
 * filter degrades to more rows, never to zero. Returns the SAME object
 * reference when nothing changed, so callers can setState safely.
 */
export function normalizeSelectAttributeFilters(
  attributes: Filters["attributes"],
  fields: FieldDef[],
): Filters["attributes"] {
  let changed = false;
  const next: Filters["attributes"] = { ...attributes };
  for (const field of fields) {
    const value = next[field.key];
    if (field.type === "boolean") {
      if (!Array.isArray(value)) continue;
      if (value.length === 1) next[field.key] = value[0];
      else delete next[field.key];
      changed = true;
      continue;
    }
    if (field.type !== "single_select" && field.type !== "multiple_select") continue;
    if (typeof value === "string" && value !== "") {
      next[field.key] = [value];
      changed = true;
    }
  }
  return changed ? next : attributes;
}

/**
 * Translate relation-filter keys to the RELATION-TYPE-KEY vocabulary the
 * inventory uses everywhere (sidebar dropdowns, the client matcher, and
 * `relationsMap` are all keyed by e.g. `relAppToProvider`). Deep links emit
 * `rel_<relatedCardTypeKey>` (`rel_Provider`) because the report thinks in
 * related card types — an untranslated entry matches nothing and silently
 * empties the grid. Rules: a key that already is a relation-type key is kept;
 * a related-card-type key that maps to exactly ONE relation type moves its
 * names under it, merging with any existing values; a key mapping to SEVERAL
 * relation types is KEPT AS THE CARD-TYPE KEY, because the matcher resolves it
 * as the union across them — collapsing to the first would silently filter by
 * one relationship when the report meant "related to this card type at all",
 * and spreading it across the group would AND them. An unresolvable key is
 * DROPPED — a deep link may degrade to showing more items, never to an
 * inexplicable zero. Returns the SAME object reference when nothing changed,
 * so callers can setState safely.
 */
export function normalizeRelationFilterKeys(
  relations: Filters["relations"],
  relationTypeKeys: ReadonlySet<string>,
  cardTypeToRelTypes: ReadonlyMap<string, string[]>,
): Filters["relations"] {
  let changed = false;
  const next: Filters["relations"] = {};
  for (const [key, names] of Object.entries(relations || {})) {
    if (relationTypeKeys.has(key)) {
      next[key] = [...new Set([...(next[key] ?? []), ...names])];
      continue;
    }
    const mapped = cardTypeToRelTypes.get(key);
    if (mapped && mapped.length > 1) {
      // Several relation types reach this card type — keep the card-type key
      // and let the matcher union across them.
      next[key] = [...new Set([...(next[key] ?? []), ...names])];
      continue;
    }
    changed = true;
    if (mapped && mapped.length === 1) {
      const target = mapped[0];
      next[target] = [...new Set([...(next[target] ?? []), ...names])];
    }
    // else: unresolvable — drop.
  }
  return changed ? next : relations;
}

/** True when a card value should count as "empty" for filtering purposes. */
export function valueIsEmpty(actual: unknown): boolean {
  return (
    actual === null ||
    actual === undefined ||
    actual === "" ||
    (Array.isArray(actual) && actual.length === 0)
  );
}

/**
 * Compute the next filter state when a card type is toggled on/off.
 *
 * Subtypes, custom attributes, relationship filters and the end-of-life
 * statuses are all type-specific — they only make sense for the currently
 * selected type(s) and their UI is hidden once the selection no longer
 * applies. They must therefore be reset on every type change, otherwise a
 * stale (and now-invisible) filter keeps being applied client-side and
 * silently empties the result list. See issue #686.
 */
export function filtersAfterTypeToggle(filters: Filters, key: string): Filters {
  const next = filters.types.includes(key)
    ? filters.types.filter((t) => t !== key)
    : [...filters.types, key];
  return filtersWithTypes(filters, next);
}

/**
 * The filter state for a new type selection, with the type-specific facets
 * reset (see `filtersAfterTypeToggle`). The Card Types section's clear button
 * goes through here with `[]`, so clearing the types drops exactly what
 * unticking the last type does.
 */
export function filtersWithTypes(filters: Filters, types: string[]): Filters {
  return {
    ...filters,
    types,
    subtypes: [],
    attributes: {},
    relations: {},
    eolStatuses: [],
    linkTypes: [],
    // Roles are per card type: a role filter must not survive a switch to a
    // type without the role, where it would empty the grid with no control.
    stakeholders: {},
  };
}

/* ------------------------------------------------------------------ */
/*  Sidebar UI persistence (active tab + applied view)                 */
/* ------------------------------------------------------------------ */

// Persisted separately from the grid config (InventoryPage's localStorage):
// this is purely sidebar UI state — which tab is open and which saved view is
// currently applied — so a page refresh restores the same view, shown active,
// on the same tab.
const SIDEBAR_LS_KEY = "turboea_inventory_sidebar";

interface SidebarPrefs {
  tab?: number;
  activeViewId?: string | null;
}

function loadSidebarPrefs(): SidebarPrefs {
  try {
    const raw = localStorage.getItem(SIDEBAR_LS_KEY);
    return raw ? (JSON.parse(raw) as SidebarPrefs) : {};
  } catch {
    return {};
  }
}

function saveSidebarPrefs(prefs: SidebarPrefs) {
  try {
    localStorage.setItem(SIDEBAR_LS_KEY, JSON.stringify(prefs));
  } catch {
    // ignore quota errors
  }
}

/* ------------------------------------------------------------------ */
/*  Component                                                          */
/* ------------------------------------------------------------------ */

export default function InventoryFilterSidebar({
  types,
  filters,
  onFiltersChange,
  collapsed,
  onToggleCollapse,
  width,
  onWidthChange,
  relationSides = [],
  allRelevantRelTypes = [],
  stakeholderRoles = [],
  stakeholderFacets = [],
  stakeholderRolesState,
  knownStakeholderRoles,
  relationsMap,
  tagGroups = [],
  canArchive = false,
  showEolFacet = false,
  showLinkTypeFacet = false,
  canShareBookmarks = false,
  canOdataBookmarks = false,
  currentUserId,
  selectedColumns,
  onSelectedColumnsChange,
  defaultColumns,
  onResetColumns,
  frozenColumns,
  onToggleFrozen,
  columnOrderItems,
  columnOrder,
  onColumnOrderChange,
  onResetColumnOrder,
  hasCustomColumnWidths,
  onResetColumnWidths,
  columnState,
  onApplyColumnState,
  columnFilterModel,
  onApplyColumnFilters,
  groupBy = null,
  onGroupByChange,
  groupTree = false,
  onGroupTreeChange,
  groupTreeLevel = null,
  onGroupTreeLevelChange,
  onApplyQuery,
  externalActiveViewId = null,
  relationTypes = [],
  canManageBookmarks = false,
  onStartQueryDraft,
  pendingSave = null,
  onPendingSaveHandled,
  draftQuery = null,
  typesLocked = false,
  onBookmarksLoaded,
  bookmarksRevision = 0,
  viaColumnsFor,
  onApplyViewViaColumns,
}: Props) {
  const { t, i18n } = useTranslation(["inventory", "common"]);
  // EOL status labels live in the reports namespace — the EOL report owns
  // them, and a second copy here is how the two drift apart.
  const { t: tReports } = useTranslation("reports");
  const typeLabel = useTypeLabel();
  const relLabel = useRelationLabel();
  const stLabel = useSubtypeLabel();
  const fieldLabel = useFieldLabel();
  const optLabel = useOptionLabel();
  const sidebarPrefsRef = useRef(loadSidebarPrefs());
  const [tab, setTab] = useState(() => sidebarPrefsRef.current.tab ?? 0);
  // Which saved view is currently applied (highlighted in the list). Persisted
  // so a refresh keeps showing the same view as active.
  const [activeViewId, setActiveViewId] = useState<string | null>(
    () => sidebarPrefsRef.current.activeViewId ?? null,
  );

  // Persist active tab + applied view across refreshes.
  useEffect(() => {
    saveSidebarPrefs({ tab, activeViewId });
  }, [tab, activeViewId]);

  // A view the page applied on its own wins the highlight. When the page
  // drops it (leaving a query view), clear the highlight only if it still
  // marks that view — the user may have applied another one since.
  const prevExternalViewIdRef = useRef<string | null>(externalActiveViewId);
  useEffect(() => {
    const prev = prevExternalViewIdRef.current;
    prevExternalViewIdRef.current = externalActiveViewId;
    if (externalActiveViewId) {
      setActiveViewId(externalActiveViewId);
    } else if (prev) {
      setActiveViewId((current) => (current === prev ? null : current));
    }
  }, [externalActiveViewId]);
  const [expandedSections, setExpandedSections] = useState<Record<string, boolean>>({
    types: true,
    search: true,
    subtypes: false,
    lifecycle: false,
    eol: false,
    linkType: false,
    dataQuality: false,
    approvalStatus: false,
    origin: false,
    attributes: false,
    relationships: false,
    tags: false,
    stakeholderFacet: false,
  });

  // Search-within-dropdown state: keyed by field key or relation type key
  const [dropdownSearch, setDropdownSearch] = useState<Record<string, string>>({});

  // Views state
  const [bookmarks, setBookmarks] = useState<Bookmark[]>([]);
  const [saveDialogOpen, setSaveDialogOpen] = useState(false);
  const [editingBookmark, setEditingBookmark] = useState<Bookmark | null>(null);
  const [viewName, setViewName] = useState("");
  const [dialogVisibility, setDialogVisibility] = useState<"private" | "public" | "shared">("private");
  const [dialogOdata, setDialogOdata] = useState(false);
  const [dialogSharedWith, setDialogSharedWith] = useState<(User & { can_edit?: boolean })[]>([]);
  const [allUsers, setAllUsers] = useState<User[]>([]);

  // A query from the path strip that the open save dialog will attach.
  const [pendingQuery, setPendingQuery] = useState<CardQuerySet | null>(null);

  // Load bookmarks (and hand the list to the page, through a ref so a new
  // callback identity never refetches).
  const onBookmarksLoadedRef = useRef(onBookmarksLoaded);
  onBookmarksLoadedRef.current = onBookmarksLoaded;
  const loadBookmarks = useCallback(async () => {
    try {
      const bms = await api.get<Bookmark[]>("/bookmarks");
      setBookmarks(bms);
      onBookmarksLoadedRef.current?.(bms);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    loadBookmarks();
  }, [loadBookmarks, bookmarksRevision]);

  // Card types bucketed by EA layer — see `lib/cardTypeOrder.ts`. The API
  // orders by `sort_order` alone, which only looks layered because the seed
  // numbers the built-in types that way; a type added later would otherwise
  // sit at the bottom of the list whatever layer it belongs to.
  const { categories } = useCardTypeCategories();
  const typeGroups = useMemo(
    () => groupCardTypesByCategory(types, { locale: i18n.language, categories }),
    [types, i18n.language, categories],
  );
  // A lone layer heading names nothing the section header does not — and on an
  // instance where no type has a layer it would read as "Uncategorized" over
  // the whole list, implying a categorised part that does not exist.
  const showTypeGroupHeaders = typeGroups.length > 1;

  // Derive subtype options from selected type
  const subtypeOptions = useMemo(() => {
    if (filters.types.length !== 1) return [];
    const t = types.find((t) => t.key === filters.types[0]);
    return t?.subtypes ?? [];
  }, [types, filters.types]);

  // The link-type vocabulary of the one selected type — same single-type rule
  // as `subtypeOptions`, and the same one `hierarchyLabelColumnApplies` uses.
  const linkTypeOptions = useMemo(() => {
    if (filters.types.length !== 1) return [];
    const t = types.find((t) => t.key === filters.types[0]);
    return t?.hierarchy_labels ?? [];
  }, [types, filters.types]);

  // Derive attribute filter fields from selected types (all field types)
  const attributeFields = useMemo(() => {
    const selectedTypes = filters.types.length > 0
      ? types.filter((t) => filters.types.includes(t.key))
      : [];
    if (selectedTypes.length !== 1) return [];
    const t = selectedTypes[0];
    const fields: FieldDef[] = [];
    for (const section of t.fields_schema) {
      for (const f of section.fields) {
        fields.push(f);
      }
    }
    return fields;
  }, [types, filters.types]);

  const toggleSection = (key: string) =>
    setExpandedSections((prev) => ({ ...prev, [key]: !prev[key] }));

  const toggleType = (key: string) => {
    onFiltersChange(filtersAfterTypeToggle(filters, key));
  };

  const toggleSubtype = (key: string) => {
    const next = filters.subtypes.includes(key)
      ? filters.subtypes.filter((s) => s !== key)
      : [...filters.subtypes, key];
    onFiltersChange({ ...filters, subtypes: next });
  };

  const toggleLinkType = (key: string) => {
    const current = filters.linkTypes ?? [];
    const next = current.includes(key)
      ? current.filter((k) => k !== key)
      : [...current, key];
    onFiltersChange({ ...filters, linkTypes: next });
  };

  const toggleLifecyclePhase = (key: string) => {
    const next = filters.lifecyclePhases.includes(key)
      ? filters.lifecyclePhases.filter((p) => p !== key)
      : [...filters.lifecyclePhases, key];
    onFiltersChange({ ...filters, lifecyclePhases: next });
  };

  const toggleEolStatus = (key: string) => {
    const next = filters.eolStatuses.includes(key)
      ? filters.eolStatuses.filter((p) => p !== key)
      : [...filters.eolStatuses, key];
    onFiltersChange({ ...filters, eolStatuses: next });
  };

  const toggleOrigin = (key: string) => {
    const current = filters.origins ?? [];
    const next = current.includes(key) ? current.filter((o) => o !== key) : [...current, key];
    onFiltersChange({ ...filters, origins: next });
  };

  const toggleApprovalStatus = (key: string) => {
    const next = filters.approvalStatuses.includes(key)
      ? filters.approvalStatuses.filter((s) => s !== key)
      : [...filters.approvalStatuses, key];
    onFiltersChange({ ...filters, approvalStatuses: next });
  };

  const setAttr = (key: string, value: string | string[]) => {
    const next = { ...filters.attributes };
    const empty = Array.isArray(value) ? value.length === 0 : !value;
    if (empty) delete next[key];
    else next[key] = value;
    onFiltersChange({ ...filters, attributes: next });
  };

  const setRelFilter = (relTypeKey: string, value: string[]) => {
    const next = { ...(filters.relations || {}) };
    if (value.length === 0) delete next[relTypeKey];
    else next[relTypeKey] = value;
    onFiltersChange({ ...filters, relations: next });
  };

  // Relation facets are per relation type (never deduped by related card type), so
  // each of several relation types sharing a card-type pair gets its own filter row.
  const filterRelTypes = allRelevantRelTypes;
  // …and per SIDE: a self-referencing type ("has site" / "is site of") is two
  // facets, each reading its own index (`<key>__out` / `<key>__in`), because
  // "which end am I" is true at both ends when read off the type alone.
  const selectedTypeKey = filters.types.length === 1 ? filters.types[0] : "";
  const filterSides = useMemo(
    () => expandSides(filterRelTypes, selectedTypeKey),
    [filterRelTypes, selectedTypeKey],
  );

  // How many relation types in this list reach the same related card type — a
  // count above 1 means the plain type label is ambiguous and needs its verb.
  const relTypeCountByOtherKey = useMemo(() => {
    const counts = new Map<string, number>();
    for (const { rt, isSource } of filterSides) {
      const otherKey = isSource ? rt.target_type_key : rt.source_type_key;
      counts.set(otherKey, (counts.get(otherKey) || 0) + 1);
    }
    return counts;
  }, [filterSides]);

  // Compute unique related names per relation type for filter dropdowns
  const relFilterOptions = useMemo(() => {
    if (!relationsMap || filterRelTypes.length === 0) return new Map<string, string[]>();
    const result = new Map<string, string[]>();
    for (const { rt, isSource } of filterSides) {
      const facetKey = sideKey(rt, isSource);
      const index = relationsMap.get(facetKey);
      if (!index) continue;
      const names = new Set<string>();
      // Facets filter on the related card's name, not its id — two cards
      // sharing a name collapse into one option, as they always have.
      for (const arr of index.values()) {
        for (const ref of arr) names.add(ref.name);
      }
      if (names.size > 0) {
        result.set(facetKey, Array.from(names).sort());
      }
    }
    return result;
  }, [relationsMap, filterSides]);

  const clearAll = () => {
    onFiltersChange(emptyFilters());
    // Clearing every filter also leaves a query view.
    onApplyQuery?.(null);
  };

  /** One section's clear button: resets exactly that section's keys. */
  const clearKeys = (...keys: (keyof Filters)[]) =>
    onFiltersChange(resetFilterKeys(filters, emptyFilters(), keys));

  const stakeholderPicks = sanitizeStakeholderFilters(filters.stakeholders);
  // Every stored pick counts — one the current selection does not offer
  // (roles failed to load, a role its types lack) included: it is listed as
  // "not applied" below, saved with a view and cleared by the section's
  // clear, so the count must never say 0 while it is there.
  const stakeholderCount = Object.values(stakeholderPicks).reduce((n, ids) => n + ids.length, 0);
  const activeCount =
    filters.types.length +
    (filters.search ? 1 : 0) +
    filters.subtypes.length +
    filters.lifecyclePhases.length +
    filters.dataQualityBands.length +
    filters.approvalStatuses.length +
    (filters.showArchived ? 1 : 0) +
    Object.keys(filters.attributes).length +
    Object.keys(filters.relations || {}).length +
    (filters.tagIds?.length ?? 0) +
    (filters.mineScope ? 1 : 0) +
    (filters.orphanedOnly ? 1 : 0) +
    (filters.staleOnly ? 1 : 0) +
    filters.eolStatuses.length +
    (filters.linkTypes?.length ?? 0) +
    (filters.origins?.length ?? 0) +
    stakeholderCount;

  // Check if columns differ from default
  const columnsChanged = useMemo(() => {
    if (!defaultColumns || defaultColumns.size === 0) return false;
    if (selectedColumns.size !== defaultColumns.size) return true;
    for (const k of defaultColumns) {
      if (!selectedColumns.has(k)) return true;
    }
    return false;
  }, [selectedColumns, defaultColumns]);

  // Categorize bookmarks into My / Shared / Public sections
  const myViews = useMemo(() => bookmarks.filter((b) => b.is_owner), [bookmarks]);
  const sharedViews = useMemo(
    () => bookmarks.filter((b) => !b.is_owner && b.visibility === "shared"),
    [bookmarks],
  );
  const publicViews = useMemo(
    () => bookmarks.filter((b) => !b.is_owner && b.visibility === "public"),
    [bookmarks],
  );

  // The query view in force, if the page has one: "Save current" then saves
  // a copy of it, query included.
  // A draft in the strip that cannot be saved yet (no type, or a condition
  // without values): "Save current" would save it, so it waits.
  const draftUnfinished = draftQuery != null && setProblem(draftQuery) != null;

  const activeQueryView = useMemo(
    () =>
      externalActiveViewId
        ? bookmarks.find((b) => b.id === externalActiveViewId && isQueryView(b)) ?? null
        : null,
    [bookmarks, externalActiveViewId],
  );

  /* ---- Views actions ---- */

  const openCreateDialog = (query: CardQuerySet | null = null) => {
    setPendingQuery(query);
    setEditingBookmark(null);
    setViewName("");
    setDialogVisibility("private");
    setDialogOdata(false);
    setDialogSharedWith([]);
    setSaveDialogOpen(true);
  };

  // A query built in the path strip opens the save dialog with it attached.
  useEffect(() => {
    if (!pendingSave) return;
    openCreateDialog(pendingSave);
    onPendingSaveHandled?.();
    // Only a new pending query opens the dialog.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingSave]);

  const closeSaveDialog = () => {
    setSaveDialogOpen(false);
    setPendingQuery(null);
  };

  const handleSaveView = async () => {
    if (!viewName.trim()) return;
    const sharedWithPayload =
      dialogVisibility === "shared"
        ? dialogSharedWith.map((u) => ({ user_id: u.id, can_edit: u.can_edit ?? false }))
        : null;
    // A new view keeps the query handed over by the strip's Save, else the
    // draft open in the strip, else the one in force.
    const query = editingBookmark
      ? null
      : pendingQuery ?? draftQuery ?? activeQueryView?.query ?? null;
    // The matched-cards columns ride in `columns` as `via:<key>` beside the
    // picker's keys. The view in force (or a new one from it) takes the ones
    // switched on; another view being edited keeps its own.
    let viaColumns: string[];
    if (!editingBookmark) viaColumns = viaColumnsFor?.(query) ?? [];
    else if (editingBookmark.id === activeQueryView?.id) {
      viaColumns = viaColumnsFor?.(editingBookmark.query ?? null) ?? [];
    } else {
      viaColumns = editingBookmark.query
        ? splitViewColumns(editingBookmark.columns).via.map(viaColumnId)
        : [];
    }
    // The grid's layout less every `via:` entry for a step the view does
    // not keep (a column switched off, or one of another view's steps).
    const cleaned = stripViaLayout(
      columnFilterModel,
      columnState,
      splitViewColumns(viaColumns).via,
    );
    const layout = {
      columns: [...Array.from(selectedColumns), ...viaColumns],
      column_state: cleaned.columnState ?? null,
      // A model left holding only the display-text marker stores as none.
      column_filter_model: storableFilterModel(cleaned.filterModel),
    };
    if (editingBookmark && isQueryView(editingBookmark)) {
      // A query view's query is edited in the path strip (the page saves
      // it); this metadata dialog changes its name, sharing, OData and
      // layout only. Its stored facets are sent back as they are, with just
      // the grouping taken from the grid, and the query is never sent.
      const updated = await api.patch<Bookmark>(`/bookmarks/${editingBookmark.id}`, {
        name: viewName.trim(),
        visibility: dialogVisibility,
        odata_enabled: dialogOdata,
        shared_with: sharedWithPayload,
        ...layout,
        filters: {
          ...(editingBookmark.filters ?? {}),
          groupBy,
          groupTree: !!groupTree,
          groupTreeLevel: groupTreeLevel ?? null,
        },
      });
      // The view in force re-anchors its matched-cards columns on what was
      // just saved (see the page's `saveDraft`).
      if (editingBookmark.id === activeQueryView?.id) {
        onApplyViewViaColumns?.(updated ?? { ...editingBookmark, columns: layout.columns });
      }
      setSaveDialogOpen(false);
      setEditingBookmark(null);
      setViewName("");
      loadBookmarks();
      return;
    }
    // A query is evaluated against its start types (an OR may hold several);
    // `card_type` names the one there is, else none.
    const viewTypes = query ? startTypes(query) : filters.types;
    const payload: Record<string, unknown> = {
      name: viewName.trim(),
      card_type: viewTypes.length === 1 ? viewTypes[0] : undefined,
      ...(query ? { query } : {}),
      filters: {
        types: viewTypes,
        search: filters.search,
        subtypes: filters.subtypes,
        lifecyclePhases: filters.lifecyclePhases,
        dataQualityBands: filters.dataQualityBands,
        approvalStatuses: filters.approvalStatuses,
        showArchived: filters.showArchived,
        orphanedOnly: filters.orphanedOnly,
        staleOnly: filters.staleOnly,
        eolStatuses: filters.eolStatuses,
        linkTypes: filters.linkTypes,
        origins: filters.origins ?? [],
        // `{roleKey: [userId | "__empty__"]}`, the shape workspace transfer
        // remaps; left out when no pick is set.
        ...(Object.keys(stakeholderPicks).length > 0 ? { stakeholders: stakeholderPicks } : {}),
        attributes: filters.attributes,
        relations: filters.relations,
        tagIds: filters.tagIds,
        mineScope: filters.mineScope,
        // Not a Filters field — rides inside the free-form JSONB payload so a
        // saved view restores its grouping (older views simply restore null).
        groupBy,
        groupTree: !!groupTree,
        groupTreeLevel: groupTreeLevel ?? null,
      },
      ...layout,
      visibility: dialogVisibility,
      odata_enabled: dialogOdata,
      shared_with: sharedWithPayload,
    };
    if (editingBookmark) {
      await api.patch(`/bookmarks/${editingBookmark.id}`, payload);
    } else {
      const created = await api.post<Bookmark>("/bookmarks", payload);
      if (query && created) {
        // The new query view is the one in force from now on, its
        // matched-cards columns anchored on the query and keys it was saved
        // with.
        const inForce: Bookmark = {
          ...created,
          name: created.name ?? viewName.trim(),
          query: created.query ?? query,
          columns: created.columns ?? layout.columns,
        };
        onApplyQuery?.(activeQueryFromBookmark(inForce));
        onApplyViewViaColumns?.(inForce);
        setActiveViewId(created.id);
      }
    }
    setSaveDialogOpen(false);
    setPendingQuery(null);
    setEditingBookmark(null);
    setViewName("");
    loadBookmarks();
  };

  const handleApplyView = (bm: Bookmark) => {
    const next = bookmarkFilters(bm);
    if (next) onFiltersChange(next);
    // A query view puts its MCP query in force; a plain view drops any.
    onApplyQuery?.(activeQueryFromBookmark(bm));
    // Restore the view's grouping (views saved before the feature carry none).
    const grouping = bookmarkGrouping(bm);
    onGroupByChange?.(grouping.groupBy);
    onGroupTreeChange?.(grouping.groupTree);
    onGroupTreeLevelChange?.(grouping.groupTreeLevel);
    // Restore saved columns if present. `via:` entries are the view's
    // matched-cards columns, which the page holds apart from the picker.
    const bmColumns = (bm as unknown as Record<string, unknown>).columns as string[] | undefined;
    if (bmColumns && Array.isArray(bmColumns)) {
      const { columns: pickerColumns, via } = splitViewColumns(bmColumns);
      if (pickerColumns.length > 0 || via.length === 0) {
        onSelectedColumnsChange(new Set(pickerColumns));
      }
    }
    onApplyViewViaColumns?.(bm);
    // The view's stored layout less any `via:` entry for a step it does not
    // switch on, so a stale one never lands on another column.
    const stored = stripViaLayout(
      bm.column_filter_model as Record<string, unknown> | undefined,
      bm.column_state as ColumnLayoutItem[] | undefined,
      bookmarkViaColumns(bm),
    );
    // Restore the saved column layout (order/width/pinning/sort; a width
    // overrides the user's own only where it differs from the column's default). Applied after the
    // visibility set above so the grid's columnDefs have rebuilt first.
    if (onApplyColumnState) {
      const layout = stored.columnState ?? null;
      onApplyColumnState(layout && layout.length > 0 ? layout : null);
    }
    // Restore the view's saved AG Grid column filters (null clears them, which
    // also covers pre-feature views that never stored a filter model).
    onApplyColumnFilters?.(stored.filterModel ?? null);
    // Mark this view active so it stays highlighted (and survives a refresh).
    setActiveViewId(bm.id);
    // Stay on the Views tab so the user can switch between views quickly.
  };

  const handleDeleteView = async (bm: Bookmark) => {
    await api.delete(`/bookmarks/${bm.id}`);
    if (activeViewId === bm.id) setActiveViewId(null);
    loadBookmarks();
  };

  const handleEditView = (bm: Bookmark) => {
    setEditingBookmark(bm);
    setViewName(bm.name);
    setDialogVisibility(bm.visibility || "private");
    setDialogOdata(bm.odata_enabled || false);
    // Pre-populate shared users with can_edit flag
    const shared = (bm.shared_with || []).map((s) => ({
      id: s.user_id,
      display_name: s.display_name || "",
      email: s.email || "",
      role: "",
      is_active: true,
      can_edit: s.can_edit,
    }));
    setDialogSharedWith(shared);
    setSaveDialogOpen(true);
  };

  // Load all users when shared visibility is selected
  useEffect(() => {
    if (saveDialogOpen && dialogVisibility === "shared" && allUsers.length === 0) {
      api.get<User[]>("/users").then(setAllUsers).catch(() => {});
    }
  }, [saveDialogOpen, dialogVisibility, allUsers.length]);

  /* ---- Resize drag ---- */

  const handleResizeMouseDown = (e: React.MouseEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startW = width;
    const onMove = (ev: MouseEvent) => {
      const newW = Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, startW + (ev.clientX - startX)));
      onWidthChange(newW);
    };
    const onUp = () => {
      document.removeEventListener("mousemove", onMove);
      document.removeEventListener("mouseup", onUp);
    };
    document.addEventListener("mousemove", onMove);
    document.addEventListener("mouseup", onUp);
  };

  /* ---- Collapsed rail ---- */

  if (collapsed) {
    return (
      <Box
        sx={{
          width: 44,
          minWidth: 44,
          borderRight: 1,
          borderColor: "divider",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          pt: 1,
          bgcolor: "action.hover",
        }}
      >
        <Tooltip title={t("filter.expand")} placement="right">
          <IconButton size="small" onClick={onToggleCollapse}>
            <MaterialSymbol icon="chevron_right" size={20} />
          </IconButton>
        </Tooltip>
        {activeCount > 0 && (
          <Chip
            label={activeCount}
            size="small"
            color="primary"
            sx={{ mt: 1, minWidth: 24, height: 20, fontSize: 12 }}
          />
        )}
      </Box>
    );
  }

  /* ---- Expanded sidebar ---- */

  return (
    <Box sx={{ display: "flex", height: "100%" }}>
      <Box
        sx={{
          width,
          minWidth: MIN_WIDTH,
          borderRight: 1,
          borderColor: "divider",
          display: "flex",
          flexDirection: "column",
          bgcolor: "action.hover",
          overflow: "hidden",
        }}
      >
        {/* Header */}
        <Box
          sx={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            px: 1.5,
            py: 0.5,
            borderBottom: 1,
            borderColor: "divider",
          }}
        >
          <Tabs
            value={tab}
            onChange={(_, v) => setTab(v)}
            sx={{
              minHeight: 36,
              "& .MuiTab-root": { minHeight: 36, py: 0, textTransform: "none", fontSize: 14, minWidth: 0 },
            }}
          >
            <Tab
              label={
                <Box sx={{ display: "flex", alignItems: "center", gap: 0.5 }}>
                  {t("filter.title")}
                  {activeCount > 0 && (
                    <Box
                      sx={{
                        width: 8,
                        height: 8,
                        borderRadius: "50%",
                        bgcolor: "primary.main",
                        flexShrink: 0,
                      }}
                    />
                  )}
                </Box>
              }
            />
            <Tab
              label={
                <Box sx={{ display: "flex", alignItems: "center", gap: 0.5 }}>
                  {t("columns.title")}
                  {columnsChanged && (
                    <Box
                      sx={{
                        width: 8,
                        height: 8,
                        borderRadius: "50%",
                        bgcolor: "primary.main",
                        flexShrink: 0,
                      }}
                    />
                  )}
                </Box>
              }
            />
            <Tab label={t("views.title")} />
          </Tabs>
          <IconButton size="small" onClick={onToggleCollapse}>
            <MaterialSymbol icon="chevron_left" size={20} />
          </IconButton>
        </Box>

        {/* Scrollable content */}
        <Box sx={{ flex: 1, overflow: "auto", p: 1.5 }}>
          {tab === 0 ? (
            /* ====================== FILTERS TAB ====================== */
            <>
              {/* Search */}
              <FilterSectionHeader
                label={t("common:actions.search")}
                icon="search"
                expanded={expandedSections.search}
                onToggle={() => toggleSection("search")}
                onClear={() => clearKeys("search")}
                count={filters.search ? 1 : 0}
              />
              <Collapse in={expandedSections.search}>
                <TextField
                  size="small"
                  fullWidth
                  placeholder={t("filter.searchPlaceholder")}
                  value={filters.search}
                  onChange={(e) => onFiltersChange({ ...filters, search: e.target.value })}
                  sx={{ mb: 2 }}
                  InputProps={{
                    startAdornment: (
                      <InputAdornment position="start">
                        <MaterialSymbol icon="search" size={16} />
                      </InputAdornment>
                    ),
                    ...(filters.search
                      ? {
                          endAdornment: (
                            <InputAdornment position="end">
                              <IconButton
                                size="small"
                                onClick={() => onFiltersChange({ ...filters, search: "" })}
                              >
                                <MaterialSymbol icon="close" size={14} />
                              </IconButton>
                            </InputAdornment>
                          ),
                        }
                      : {}),
                  }}
                />
              </Collapse>

              {/* Scope: only cards I'm a stakeholder on */}
              <Box
                sx={{
                  display: "flex",
                  alignItems: "center",
                  gap: 1,
                  px: 1,
                  py: 0.75,
                  mb: 1.5,
                  borderRadius: 1,
                  bgcolor: filters.mineScope === "stakeholder" ? "action.selected" : "transparent",
                }}
              >
                <MaterialSymbol icon="person" size={16} />
                <FormControlLabel
                  sx={{ flex: 1, mr: 0, ml: 0.5 }}
                  control={
                    <Switch
                      size="small"
                      checked={filters.mineScope === "stakeholder"}
                      onChange={(e) =>
                        onFiltersChange({
                          ...filters,
                          mineScope: e.target.checked ? "stakeholder" : null,
                        })
                      }
                    />
                  }
                  label={
                    <Tooltip title={t("filter.mineStakeholderHint") as string}>
                      <Typography variant="body2">
                        {t("filter.mineStakeholder")}
                      </Typography>
                    </Tooltip>
                  }
                  labelPlacement="start"
                />
              </Box>


              {/* Card Types */}
              <FilterSectionHeader
                label={t("filter.types")}
                icon="category"
                expanded={expandedSections.types}
                onToggle={() => toggleSection("types")}
                onClear={() => onFiltersChange(filtersWithTypes(filters, []))}
                count={filters.types.length}
              />
              <Collapse in={expandedSections.types}>
                <List dense disablePadding sx={{ mb: 1 }}>
                  {typeGroups.map((group) => (
                    <Fragment key={group.key}>
                      {showTypeGroupHeaders && (
                        // A layer name is database free text and is translated
                        // nowhere in the app, so it renders raw — only the
                        // no-layer bucket needs a key of our own.
                        <ListSubheader
                          disableSticky
                          disableGutters
                          sx={{
                            px: 1,
                            pt: 1,
                            pb: 0.25,
                            lineHeight: 1.4,
                            fontSize: 11,
                            fontWeight: 600,
                            letterSpacing: 0.4,
                            textTransform: "uppercase",
                            color: "text.secondary",
                            bgcolor: "transparent",
                          }}
                        >
                          {group.label ?? t("filter.typesUncategorized")}
                        </ListSubheader>
                      )}
                      {group.types.map((ct) => {
                        const row = (
                          <ListItemButton
                            key={ct.key}
                            dense
                            disabled={typesLocked}
                            onClick={typesLocked ? undefined : () => toggleType(ct.key)}
                            sx={{
                              py: 0.25,
                              px: 1,
                              borderRadius: 1,
                              // Locked while a query draft is open: still
                              // readable, plainly not toggleable.
                              ...(typesLocked ? { "&.Mui-disabled": { opacity: 0.7 } } : {}),
                            }}
                          >
                            <ListItemIcon sx={{ minWidth: 32 }}>
                              <Checkbox
                                size="small"
                                checked={filters.types.includes(ct.key)}
                                disabled={typesLocked}
                                disableRipple
                                sx={{ p: 0 }}
                              />
                            </ListItemIcon>
                            <MaterialSymbol icon={ct.icon} size={16} color={ct.color} />
                            <ListItemText
                              primary={typeLabel(ct)}
                              primaryTypographyProps={{
                                fontSize: 14,
                                ml: 0.75,
                                noWrap: true,
                              }}
                            />
                          </ListItemButton>
                        );
                        return typesLocked ? (
                          <Tooltip
                            key={ct.key}
                            title={t("queryView.typesLockedHint")}
                            placement="right"
                          >
                            <span data-testid="type-facet-locked">{row}</span>
                          </Tooltip>
                        ) : (
                          row
                        );
                      })}
                    </Fragment>
                  ))}
                </List>
              </Collapse>

              {/* Subtypes (only when single type with subtypes selected) */}
              {subtypeOptions.length > 0 && (
                <>
                  <FilterSectionHeader
                    label={t("filter.subtypes")}
                    icon="label"
                    expanded={expandedSections.subtypes}
                    onToggle={() => toggleSection("subtypes")}
                    onClear={() => clearKeys("subtypes")}
                    count={filters.subtypes.length}
                  />
                  <Collapse in={expandedSections.subtypes}>
                    <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.5, mb: 2, px: 0.5 }}>
                      {subtypeOptions.map((st) => (
                        <Chip
                          key={st.key}
                          label={stLabel(st)}
                          size="small"
                          onClick={() => toggleSubtype(st.key)}
                          variant={filters.subtypes.includes(st.key) ? "filled" : "outlined"}
                          color={filters.subtypes.includes(st.key) ? "primary" : "default"}
                        />
                      ))}
                      <EmptyChip
                        label={t("filter.emptyValue")}
                        selected={filters.subtypes.includes(EMPTY_VALUE)}
                        onClick={() => toggleSubtype(EMPTY_VALUE)}
                      />
                    </Box>
                  </Collapse>
                </>
              )}

              {/* Approval Status */}
              <FilterSectionHeader
                label={t("filter.approvalStatus")}
                icon="verified"
                expanded={expandedSections.approvalStatus}
                onToggle={() => toggleSection("approvalStatus")}
                onClear={() => clearKeys("approvalStatuses")}
                count={filters.approvalStatuses.length}
              />
              <Collapse in={expandedSections.approvalStatus}>
                <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.5, mb: 2, px: 0.5 }}>
                  {APPROVAL_STATUS_OPTIONS.map((s) => (
                    <Chip
                      key={s.key}
                      label={t(s.tKey)}
                      size="small"
                      onClick={() => toggleApprovalStatus(s.key)}
                      variant={filters.approvalStatuses.includes(s.key) ? "filled" : "outlined"}
                      sx={
                        filters.approvalStatuses.includes(s.key)
                          ? { bgcolor: s.color, color: "common.white", borderColor: s.color }
                          : { borderColor: s.color, color: s.color }
                      }
                    />
                  ))}
                </Box>
              </Collapse>

              {/* Origin — the channel each card was created through */}
              <FilterSectionHeader
                label={t("filter.origin")}
                icon="smart_toy"
                expanded={expandedSections.origin}
                onToggle={() => toggleSection("origin")}
                onClear={() => clearKeys("origins")}
                count={filters.origins?.length ?? 0}
              />
              <Collapse in={expandedSections.origin}>
                <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.5, mb: 2, px: 0.5 }}>
                  {ORIGIN_OPTIONS.map((o) => {
                    const selected = (filters.origins ?? []).includes(o.key);
                    return (
                      <Chip
                        key={o.key}
                        label={t(`common:origin.${o.key}`)}
                        size="small"
                        icon={<MaterialSymbol icon={o.icon} size={14} color={selected ? "inherit" : o.color} />}
                        onClick={() => toggleOrigin(o.key)}
                        variant={selected ? "filled" : "outlined"}
                        data-origin-option={o.key}
                        sx={
                          selected
                            ? { bgcolor: o.color, color: "common.white", borderColor: o.color }
                            : { borderColor: o.color, color: o.color }
                        }
                      />
                    );
                  })}
                </Box>
              </Collapse>

              {/* Lifecycle */}
              <FilterSectionHeader
                label={t("filter.lifecycle")}
                icon="schedule"
                expanded={expandedSections.lifecycle}
                onToggle={() => toggleSection("lifecycle")}
                onClear={() => clearKeys("lifecyclePhases")}
                count={filters.lifecyclePhases.length}
              />
              <Collapse in={expandedSections.lifecycle}>
                <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.5, mb: 2, px: 0.5 }}>
                  {LIFECYCLE_PHASES.map((p) => (
                    <Chip
                      key={p.key}
                      label={t(p.tKey)}
                      size="small"
                      onClick={() => toggleLifecyclePhase(p.key)}
                      variant={filters.lifecyclePhases.includes(p.key) ? "filled" : "outlined"}
                      sx={
                        filters.lifecyclePhases.includes(p.key)
                          ? { bgcolor: p.color, color: "common.white", borderColor: p.color }
                          : { borderColor: p.color, color: p.color }
                      }
                    />
                  ))}
                  <EmptyChip
                    label={t("filter.emptyValue")}
                    selected={filters.lifecyclePhases.includes(EMPTY_VALUE)}
                    onClick={() => toggleLifecyclePhase(EMPTY_VALUE)}
                  />
                </Box>
              </Collapse>

              {/* End of life — only for the types that can carry it. The
                  statuses come from the same backend classifier the EOL
                  report uses, so a component reading "Approaching" here reads
                  the same there. "(empty)" is how you list the cards nobody
                  has recorded an end of life for. */}
              {showEolFacet && (
                <>
                  <FilterSectionHeader
                    label={t("filter.eol")}
                    icon="update"
                    expanded={expandedSections.eol}
                    onToggle={() => toggleSection("eol")}
                    onClear={() => clearKeys("eolStatuses")}
                    count={filters.eolStatuses.length}
                  />
                  <Collapse in={expandedSections.eol}>
                    <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.5, mb: 2, px: 0.5 }}>
                      {EOL_STATUSES.map((key) => {
                        const color = EOL_STATUS_COLORS[key];
                        const selected = filters.eolStatuses.includes(key);
                        return (
                          <Chip
                            key={key}
                            label={tReports(EOL_STATUS_LABEL_KEYS[key])}
                            size="small"
                            onClick={() => toggleEolStatus(key)}
                            variant={selected ? "filled" : "outlined"}
                            sx={
                              selected
                                ? { bgcolor: color, color: "common.white", borderColor: color }
                                : { borderColor: color, color }
                            }
                          />
                        );
                      })}
                      <EmptyChip
                        label={t("filter.emptyValue")}
                        selected={filters.eolStatuses.includes(EMPTY_VALUE)}
                        onClick={() => toggleEolStatus(EMPTY_VALUE)}
                      />
                    </Box>
                  </Collapse>
                </>
              )}

              {/* Link type — the parent→child link's qualifier (#1100). Sits
                  beside End of life because both are single-type facets over a
                  value the grid also shows as a column, and both offer
                  "(empty)" to find the rows nobody has filled in. */}
              {showLinkTypeFacet && linkTypeOptions.length > 0 && (
                <>
                  <FilterSectionHeader
                    label={t("filter.linkType")}
                    icon="link"
                    expanded={expandedSections.linkType}
                    onToggle={() => toggleSection("linkType")}
                    onClear={() => clearKeys("linkTypes")}
                    count={filters.linkTypes?.length ?? 0}
                  />
                  <Collapse in={expandedSections.linkType}>
                    <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.5, mb: 2, px: 0.5 }}>
                      {linkTypeOptions.map((o) => {
                        const color = o.color || undefined;
                        const selected = (filters.linkTypes ?? []).includes(o.key);
                        return (
                          <Chip
                            key={o.key}
                            label={optLabel(o)}
                            size="small"
                            onClick={() => toggleLinkType(o.key)}
                            variant={selected ? "filled" : "outlined"}
                            sx={
                              color
                                ? selected
                                  ? { bgcolor: color, color: "common.white", borderColor: color }
                                  : { borderColor: color, color }
                                : undefined
                            }
                          />
                        );
                      })}
                      <EmptyChip
                        label={t("filter.emptyValue")}
                        selected={(filters.linkTypes ?? []).includes(EMPTY_VALUE)}
                        onClick={() => toggleLinkType(EMPTY_VALUE)}
                      />
                    </Box>
                  </Collapse>
                </>
              )}

              {/* Data Quality */}
              <FilterSectionHeader
                label={t("filter.dataQuality")}
                icon="bar_chart"
                expanded={expandedSections.dataQuality}
                onToggle={() => toggleSection("dataQuality")}
                onClear={() => clearKeys("dataQualityBands")}
                count={filters.dataQualityBands.length}
              />
              <Collapse in={expandedSections.dataQuality}>
                <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.5, mb: 2, px: 0.5 }}>
                  {DATA_QUALITY_BANDS.map((dq) => {
                    const selected = filters.dataQualityBands.includes(dq.key);
                    return (
                      <Chip
                        key={dq.key}
                        label={t(dq.tKey)}
                        size="small"
                        onClick={() =>
                          onFiltersChange({
                            ...filters,
                            dataQualityBands: selected
                              ? filters.dataQualityBands.filter((b) => b !== dq.key)
                              : [...filters.dataQualityBands, dq.key],
                          })
                        }
                        variant={selected ? "filled" : "outlined"}
                        sx={
                          selected
                            ? { bgcolor: dq.color, color: "common.white", borderColor: dq.color }
                            : { borderColor: dq.color, color: dq.color }
                        }
                      />
                    );
                  })}
                </Box>
              </Collapse>

              {/* Attribute Filters (only when single type selected) */}
              {attributeFields.length > 0 && (
                <>
                  <FilterSectionHeader
                    label={t("filter.attributes")}
                    icon="tune"
                    expanded={expandedSections.attributes}
                    onToggle={() => toggleSection("attributes")}
                    onClear={() => clearKeys("attributes")}
                    count={Object.keys(filters.attributes).length}
                  />
                  <Collapse in={expandedSections.attributes}>
                    <Box sx={{ display: "flex", flexDirection: "column", gap: 1.5, mb: 2, px: 0.5 }}>
                      {attributeFields.map((field) => {
                        if ((field.type === "single_select" || field.type === "multiple_select") && field.options?.length) {
                          const selected = (filters.attributes[field.key] ?? []) as string[];
                          const optionMap = new Map(field.options.map((o) => [o.key, o]));
                          const searchTerm = (dropdownSearch[field.key] || "").toLowerCase();
                          const filteredOpts = searchTerm
                            ? field.options.filter((o) => optLabel(o).toLowerCase().includes(searchTerm))
                            : field.options;
                          return (
                            <FormControl key={field.key} size="small" fullWidth>
                              <InputLabel sx={{ fontSize: 14 }}>{fieldLabel(field)}</InputLabel>
                              <Select
                                multiple
                                value={Array.isArray(selected) ? selected : []}
                                label={fieldLabel(field)}
                                onChange={(e) => setAttr(field.key, e.target.value as string[])}
                                onClose={() => setDropdownSearch((s) => ({ ...s, [field.key]: "" }))}
                                sx={{ fontSize: 14 }}
                                MenuProps={{ autoFocus: false, PaperProps: { sx: { maxHeight: 300 } } }}
                                renderValue={(vals) => (
                                  <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.25 }}>
                                    {(vals as string[]).map((v) => {
                                      const opt = optionMap.get(v);
                                      const isEmpty = v === EMPTY_VALUE;
                                      return (
                                        <Chip
                                          key={v}
                                          label={isEmpty ? t("filter.emptyValue") : opt ? optLabel(opt) : v}
                                          size="small"
                                          sx={{
                                            height: 20, fontSize: 12,
                                            ...(isEmpty ? { fontStyle: "italic" } : {}),
                                            ...(opt?.color ? { bgcolor: opt.color, color: readableTextColor(opt.color) } : {}),
                                          }}
                                          onDelete={() => setAttr(field.key, selected.filter((s) => s !== v))}
                                          onMouseDown={(e) => e.stopPropagation()}
                                        />
                                      );
                                    })}
                                  </Box>
                                )}
                              >
                                <ListSubheader sx={{ p: 0.5, lineHeight: "unset" }}>
                                  <TextField
                                    size="small"
                                    autoFocus
                                    placeholder={t("filter.searchEllipsis")}
                                    fullWidth
                                    value={dropdownSearch[field.key] || ""}
                                    onChange={(e) => setDropdownSearch((s) => ({ ...s, [field.key]: e.target.value }))}
                                    onKeyDown={(e) => e.stopPropagation()}
                                    InputProps={{
                                      startAdornment: (
                                        <InputAdornment position="start">
                                          <MaterialSymbol icon="search" size={18} />
                                        </InputAdornment>
                                      ),
                                      sx: { fontSize: 14 },
                                    }}
                                  />
                                </ListSubheader>
                                {(!searchTerm || t("filter.emptyValue").toLowerCase().includes(searchTerm)) && (
                                  <MenuItem value={EMPTY_VALUE}>
                                    <Checkbox size="small" checked={selected.includes(EMPTY_VALUE)} sx={{ p: 0, mr: 1 }} />
                                    <Typography variant="body2" sx={{ fontSize: 14, fontStyle: "italic" }}>
                                      {t("filter.emptyValue")}
                                    </Typography>
                                  </MenuItem>
                                )}
                                {filteredOpts.map((opt) => (
                                  <MenuItem key={opt.key} value={opt.key}>
                                    <Checkbox size="small" checked={selected.includes(opt.key)} sx={{ p: 0, mr: 1 }} />
                                    <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                                      {opt.color && (
                                        <Box sx={{ width: 10, height: 10, borderRadius: "50%", bgcolor: opt.color }} />
                                      )}
                                      {optLabel(opt)}
                                    </Box>
                                  </MenuItem>
                                ))}
                                {filteredOpts.length === 0 && (
                                  <MenuItem disabled>
                                    <Typography variant="body2" color="text.secondary" sx={{ fontSize: 14 }}>
                                      {t("filter.noMatches")}
                                    </Typography>
                                  </MenuItem>
                                )}
                              </Select>
                            </FormControl>
                          );
                        }
                        if (field.type === "boolean") {
                          return (
                            <FormControl key={field.key} size="small" fullWidth>
                              <InputLabel sx={{ fontSize: 14 }}>{fieldLabel(field)}</InputLabel>
                              <Select
                                value={(filters.attributes[field.key] as string) ?? ""}
                                label={fieldLabel(field)}
                                onChange={(e) => setAttr(field.key, e.target.value as string)}
                                sx={{ fontSize: 14 }}
                              >
                                <MenuItem value=""><em>{t("filter.any")}</em></MenuItem>
                                <MenuItem value="true">{t("common:labels.yes")}</MenuItem>
                                <MenuItem value="false">{t("common:labels.no")}</MenuItem>
                                {/* A report's "Not set" facet lands as attr_<key>=__empty__. */}
                                <MenuItem value={EMPTY_VALUE}>
                                  <em>{t("common:labels.empty")}</em>
                                </MenuItem>
                              </Select>
                            </FormControl>
                          );
                        }
                        if (
                          field.type === "number" ||
                          field.type === "cost" ||
                          field.type === "percentage"
                        ) {
                          return (
                            <TextField
                              key={field.key}
                              size="small"
                              fullWidth
                              label={fieldLabel(field)}
                              placeholder={t("filter.minValue")}
                              type="number"
                              value={(filters.attributes[field.key] as string) || ""}
                              onChange={(e) => setAttr(field.key, e.target.value)}
                              sx={{ "& .MuiInputBase-input": { fontSize: 14 } }}
                              InputLabelProps={{ sx: { fontSize: 14 } }}
                            />
                          );
                        }
                        // text, date, etc. → text search
                        return (
                          <TextField
                            key={field.key}
                            size="small"
                            fullWidth
                            label={fieldLabel(field)}
                            type={field.type === "date" ? "date" : "text"}
                            placeholder={field.type === "date" ? "" : t("filter.contains")}
                            value={(filters.attributes[field.key] as string) || ""}
                            onChange={(e) => setAttr(field.key, e.target.value)}
                            sx={{ "& .MuiInputBase-input": { fontSize: 14 } }}
                            InputLabelProps={{ sx: { fontSize: 14 } }}
                          />
                        );
                      })}
                    </Box>
                  </Collapse>
                </>
              )}

              {/* Relationship Filters (only when single type selected and relations exist) */}
              {relFilterOptions.size > 0 && (
                <>
                  <FilterSectionHeader
                    label={t("filter.relationships")}
                    icon="share"
                    expanded={expandedSections.relationships}
                    onToggle={() => toggleSection("relationships")}
                    onClear={() => clearKeys("relations")}
                    count={Object.keys(filters.relations || {}).length}
                  />
                  <Collapse in={expandedSections.relationships}>
                    <Box sx={{ display: "flex", flexDirection: "column", gap: 1.5, mb: 2, px: 0.5 }}>
                      {filterSides.map(({ rt, isSource }) => {
                        const facetKey = sideKey(rt, isSource);
                        const options = relFilterOptions.get(facetKey);
                        if (!options || options.length === 0) return null;
                        const otherTypeKey = isSource ? rt.target_type_key : rt.source_type_key;
                        const otherType = types.find((t) => t.key === otherTypeKey);
                        const baseLabel = otherType ? typeLabel(otherType) : otherTypeKey;
                        // Several relation types can reach the same card type; the
                        // verb is what tells their filter rows apart.
                        const label =
                          (relTypeCountByOtherKey.get(otherTypeKey) || 0) > 1
                            ? `${baseLabel} · ${isSource ? relLabel(rt) : relLabel(rt, true)}`
                            : baseLabel;
                        const selected = (filters.relations || {})[facetKey] || [];
                        const searchKey = `rel_${facetKey}`;
                        const searchTerm = (dropdownSearch[searchKey] || "").toLowerCase();
                        const filteredOpts = searchTerm
                          ? options.filter((n) => n.toLowerCase().includes(searchTerm))
                          : options;
                        return (
                          <FormControl key={facetKey} size="small" fullWidth>
                            <InputLabel sx={{ fontSize: 14 }}>{label}</InputLabel>
                            <Select
                              multiple
                              value={selected}
                              label={label}
                              onChange={(e) => setRelFilter(facetKey, e.target.value as string[])}
                              onClose={() => setDropdownSearch((s) => ({ ...s, [searchKey]: "" }))}
                              sx={{ fontSize: 14 }}
                              MenuProps={{ autoFocus: false, PaperProps: { sx: { maxHeight: 300 } } }}
                              renderValue={(vals) => (
                                <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.25 }}>
                                  {(vals as string[]).map((v) => (
                                    <Chip
                                      key={v}
                                      label={v === EMPTY_VALUE ? t("filter.emptyValue") : v}
                                      size="small"
                                      sx={{ height: 20, fontSize: 12, ...(v === EMPTY_VALUE ? { fontStyle: "italic" } : {}) }}
                                      onDelete={() => setRelFilter(facetKey, selected.filter((s) => s !== v))}
                                      onMouseDown={(e) => e.stopPropagation()}
                                    />
                                  ))}
                                </Box>
                              )}
                            >
                              <ListSubheader sx={{ p: 0.5, lineHeight: "unset" }}>
                                <TextField
                                  size="small"
                                  autoFocus
                                  placeholder="Search…"
                                  fullWidth
                                  value={dropdownSearch[searchKey] || ""}
                                  onChange={(e) => setDropdownSearch((s) => ({ ...s, [searchKey]: e.target.value }))}
                                  onKeyDown={(e) => e.stopPropagation()}
                                  InputProps={{
                                    startAdornment: (
                                      <InputAdornment position="start">
                                        <MaterialSymbol icon="search" size={18} />
                                      </InputAdornment>
                                    ),
                                    sx: { fontSize: 14 },
                                  }}
                                />
                              </ListSubheader>
                              {(!searchTerm || t("filter.emptyValue").toLowerCase().includes(searchTerm)) && (
                                <MenuItem value={EMPTY_VALUE}>
                                  <Checkbox size="small" checked={selected.includes(EMPTY_VALUE)} sx={{ p: 0, mr: 1 }} />
                                  <Typography variant="body2" sx={{ fontSize: 14, fontStyle: "italic" }}>
                                    {t("filter.emptyValue")}
                                  </Typography>
                                </MenuItem>
                              )}
                              {filteredOpts.map((name) => (
                                <MenuItem key={name} value={name}>
                                  <Checkbox size="small" checked={selected.includes(name)} sx={{ p: 0, mr: 1 }} />
                                  <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                                    {otherType && (
                                      <MaterialSymbol icon={otherType.icon} size={14} color={otherType.color} />
                                    )}
                                    {name}
                                  </Box>
                                </MenuItem>
                              ))}
                              {filteredOpts.length === 0 && (
                                <MenuItem disabled>
                                  <Typography variant="body2" color="text.secondary" sx={{ fontSize: 14 }}>
                                    {t("filter.noMatches")}
                                  </Typography>
                                </MenuItem>
                              )}
                            </Select>
                          </FormControl>
                        );
                      })}
                    </Box>
                  </Collapse>
                </>
              )}

              {/* Tag filters (scoped by restrict_to_types when a single type is selected) */}
              {(() => {
                const applicableGroups = tagGroups.filter((g) => {
                  if (!g.restrict_to_types || g.restrict_to_types.length === 0) return true;
                  if (filters.types.length !== 1) return true;
                  return g.restrict_to_types.includes(filters.types[0]);
                }).filter((g) => g.tags.length > 0);
                if (applicableGroups.length === 0) return null;

                const selectedIds = new Set(filters.tagIds || []);
                const setGroupSelection = (groupId: string, next: string[]) => {
                  const group = applicableGroups.find((g) => g.id === groupId);
                  if (!group) return;
                  const groupIds = new Set(group.tags.map((tg) => tg.id));
                  const emptyTok = tagEmptyToken(groupId);
                  // Drop this group's own ids (and its empty token) before re-adding the new selection.
                  const kept = (filters.tagIds || []).filter((id) => !groupIds.has(id) && id !== emptyTok);
                  onFiltersChange({ ...filters, tagIds: [...kept, ...next] });
                };

                return (
                  <>
                    <FilterSectionHeader
                      label={t("filter.tags")}
                      icon="sell"
                      expanded={expandedSections.tags}
                      onToggle={() => toggleSection("tags")}
                      onClear={() => clearKeys("tagIds")}
                      count={(filters.tagIds || []).length}
                    />
                    <Collapse in={expandedSections.tags}>
                      <Box sx={{ display: "flex", flexDirection: "column", gap: 1.5, mb: 2, px: 0.5 }}>
                        {applicableGroups.map((group) => {
                          const emptyTok = tagEmptyToken(group.id);
                          const groupSelected = [
                            ...(selectedIds.has(emptyTok) ? [emptyTok] : []),
                            ...group.tags.filter((tg) => selectedIds.has(tg.id)).map((tg) => tg.id),
                          ];
                          const searchKey = `tag_${group.id}`;
                          const searchTerm = (dropdownSearch[searchKey] || "").toLowerCase();
                          const filteredTags = searchTerm
                            ? group.tags.filter((tg) => tg.name.toLowerCase().includes(searchTerm))
                            : group.tags;
                          return (
                            <FormControl key={group.id} size="small" fullWidth>
                              <InputLabel sx={{ fontSize: 14 }}>{group.name}</InputLabel>
                              <Select
                                multiple
                                value={groupSelected}
                                label={group.name}
                                onChange={(e) => setGroupSelection(group.id, e.target.value as string[])}
                                onClose={() => setDropdownSearch((s) => ({ ...s, [searchKey]: "" }))}
                                sx={{ fontSize: 14 }}
                                MenuProps={{ autoFocus: false, PaperProps: { sx: { maxHeight: 300 } } }}
                                renderValue={(vals) => (
                                  <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.25 }}>
                                    {(vals as string[]).map((id) => {
                                      const isEmpty = id === emptyTok;
                                      const tag = isEmpty ? null : group.tags.find((tg) => tg.id === id);
                                      if (!isEmpty && !tag) return null;
                                      return (
                                        <Chip
                                          key={id}
                                          label={isEmpty ? t("filter.emptyValue") : tag!.name}
                                          size="small"
                                          sx={{
                                            height: 20,
                                            fontSize: 12,
                                            ...(isEmpty ? { fontStyle: "italic" } : {}),
                                            ...(tag?.color ? { bgcolor: tag.color, color: readableTextColor(tag.color) } : {}),
                                          }}
                                          onDelete={() =>
                                            setGroupSelection(
                                              group.id,
                                              groupSelected.filter((s) => s !== id),
                                            )
                                          }
                                          onMouseDown={(e) => e.stopPropagation()}
                                        />
                                      );
                                    })}
                                  </Box>
                                )}
                              >
                                <ListSubheader sx={{ p: 0.5, lineHeight: "unset" }}>
                                  <TextField
                                    size="small"
                                    autoFocus
                                    placeholder="Search…"
                                    fullWidth
                                    value={dropdownSearch[searchKey] || ""}
                                    onChange={(e) => setDropdownSearch((s) => ({ ...s, [searchKey]: e.target.value }))}
                                    onKeyDown={(e) => e.stopPropagation()}
                                    InputProps={{
                                      startAdornment: (
                                        <InputAdornment position="start">
                                          <MaterialSymbol icon="search" size={18} />
                                        </InputAdornment>
                                      ),
                                      sx: { fontSize: 14 },
                                    }}
                                  />
                                </ListSubheader>
                                {(!searchTerm || t("filter.emptyValue").toLowerCase().includes(searchTerm)) && (
                                  <MenuItem value={emptyTok}>
                                    <Checkbox size="small" checked={selectedIds.has(emptyTok)} sx={{ p: 0, mr: 1 }} />
                                    <Typography variant="body2" sx={{ fontSize: 14, fontStyle: "italic" }}>
                                      {t("filter.emptyValue")}
                                    </Typography>
                                  </MenuItem>
                                )}
                                {filteredTags.map((tag) => (
                                  <MenuItem key={tag.id} value={tag.id}>
                                    <Checkbox size="small" checked={groupSelected.includes(tag.id)} sx={{ p: 0, mr: 1 }} />
                                    <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                                      {tag.color && (
                                        <Box
                                          sx={{
                                            width: 10,
                                            height: 10,
                                            borderRadius: "50%",
                                            bgcolor: tag.color,
                                            flexShrink: 0,
                                          }}
                                        />
                                      )}
                                      {tag.name}
                                    </Box>
                                  </MenuItem>
                                ))}
                                {filteredTags.length === 0 && (
                                  <MenuItem disabled>
                                    <Typography variant="body2" color="text.secondary" sx={{ fontSize: 14 }}>
                                      {t("filter.noMatches")}
                                    </Typography>
                                  </MenuItem>
                                )}
                              </Select>
                            </FormControl>
                          );
                        })}
                      </Box>
                    </Collapse>
                  </>
                );
              })()}

              {/* Stakeholders: role → people holding it (discussion #1481) */}
              <InventoryStakeholderFacet
                facets={stakeholderFacets}
                rolesState={stakeholderRolesState}
                knownRoles={knownStakeholderRoles}
                value={stakeholderPicks}
                onChange={(next: StakeholderFilters) => onFiltersChange({ ...filters, stakeholders: next })}
                onClear={() => clearKeys("stakeholders")}
                count={stakeholderCount}
                expanded={expandedSections.stakeholderFacet}
                onToggle={() => toggleSection("stakeholderFacet")}
              />

              {/* Health scopes — the inventory side of the Data Quality
                  report's Orphaned and Stale tiles. Server-evaluated, and
                  grouped with the other whole-list scopes rather than with
                  the value facets above. */}
              {(
                [
                  {
                    key: "orphanedOnly",
                    icon: "link_off",
                    label: "filter.orphanedOnly",
                    hint: "filter.orphanedOnlyHint",
                  },
                  {
                    key: "staleOnly",
                    icon: "update_disabled",
                    label: "filter.staleOnly",
                    hint: "filter.staleOnlyHint",
                  },
                ] as const
              ).map((scope) => (
                <Box key={scope.key} sx={{ px: 0.5, mb: 1 }}>
                  <FormControlLabel
                    control={
                      <Switch
                        size="small"
                        checked={filters[scope.key]}
                        onChange={(e) =>
                          onFiltersChange({ ...filters, [scope.key]: e.target.checked })
                        }
                      />
                    }
                    label={
                      <Tooltip title={t(scope.hint) as string}>
                        <Box sx={{ display: "flex", alignItems: "center", gap: 0.75 }}>
                          <MaterialSymbol icon={scope.icon} size={16} />
                          <Typography variant="body2" fontSize={13}>
                            {t(scope.label)}
                          </Typography>
                        </Box>
                      </Tooltip>
                    }
                    // Cancels FormControlLabel's default -11px, which would
                    // otherwise pull these two left of the Show-archived row
                    // they sit directly above.
                    sx={{ ml: 0 }}
                  />
                </Box>
              ))}

              {/* Include Archived toggle */}
              {canArchive && (
                <Box sx={{ px: 0.5, mb: 1 }}>
                  <FormControlLabel
                    control={
                      <Switch
                        size="small"
                        checked={filters.showArchived}
                        onChange={(e) => onFiltersChange({ ...filters, showArchived: e.target.checked })}
                      />
                    }
                    label={
                      <Box sx={{ display: "flex", alignItems: "center", gap: 0.75 }}>
                        <MaterialSymbol icon="archive" size={16} />
                        <Typography variant="body2" fontSize={13}>{t("filter.showArchivedOnly")}</Typography>
                      </Box>
                    }
                    sx={{ ml: 0 }}
                  />
                </Box>
              )}

              <Divider sx={{ my: 1 }} />
              <Box sx={{ display: "flex", gap: 1 }}>
                {activeCount > 0 && (
                  <Button
                    size="small"
                    onClick={clearAll}
                    startIcon={<MaterialSymbol icon="filter_alt_off" size={16} />}
                    sx={{ textTransform: "none", fontSize: 13 }}
                  >
                    {t("filter.clearAll", { count: activeCount })}
                  </Button>
                )}
                <Tooltip title={draftUnfinished ? t("queryView.finishDraftFirst") : ""}>
                  <Box component="span" sx={{ ml: "auto" }}>
                    <Button
                      size="small"
                      variant="outlined"
                      data-testid="save-view"
                      disabled={draftUnfinished}
                      onClick={() => openCreateDialog()}
                      startIcon={<MaterialSymbol icon="bookmark_add" size={16} />}
                      sx={{ textTransform: "none", fontSize: 13 }}
                    >
                      {t("views.saveView")}
                    </Button>
                  </Box>
                </Tooltip>
              </Box>
            </>
          ) : tab === 1 ? (
            /* ====================== COLUMNS TAB ====================== */
            <ColumnsTab
              types={types}
              filters={filters}
              selectedColumns={selectedColumns}
              onSelectedColumnsChange={onSelectedColumnsChange}
              relationSides={relationSides}
              stakeholderRoles={stakeholderRoles}
              onResetColumns={onResetColumns}
              frozenColumns={frozenColumns}
              onToggleFrozen={onToggleFrozen}
              columnOrderItems={columnOrderItems}
              columnOrder={columnOrder}
              onColumnOrderChange={onColumnOrderChange}
              onResetColumnOrder={onResetColumnOrder}
              hasCustomColumnWidths={hasCustomColumnWidths}
              onResetColumnWidths={onResetColumnWidths}
              columnsChanged={columnsChanged}
              t={t}
            />
          ) : (
            /* ====================== VIEWS TAB ====================== */
            <>
              <Typography variant="body2" fontWeight={600} fontSize={14} noWrap>
                {t("views.savedViews")}
              </Typography>
              <Stack
                direction="row"
                data-testid="views-header-actions"
                sx={{ gap: 0.5, flexWrap: "wrap", alignItems: "center", mt: 0.5, mb: 1 }}
              >
                <Tooltip title={draftUnfinished ? t("queryView.finishDraftFirst") : ""}>
                  <span>
                    <Button
                      size="small"
                      data-testid="save-current-view"
                      disabled={draftUnfinished}
                      onClick={() => openCreateDialog()}
                      startIcon={<MaterialSymbol icon="add" size={16} />}
                      sx={{ textTransform: "none", fontSize: 13 }}
                    >
                      {t("views.saveCurrent")}
                    </Button>
                  </span>
                </Tooltip>
                {canManageBookmarks && onStartQueryDraft && (
                  <Button
                    size="small"
                    data-testid="new-query-view"
                    onClick={onStartQueryDraft}
                    startIcon={<MaterialSymbol icon="view_in_ar" size={16} />}
                    sx={{ textTransform: "none", fontSize: 13 }}
                  >
                    {t("views.newQueryView")}
                  </Button>
                )}
              </Stack>

              {bookmarks.length === 0 ? (
                <Typography
                  variant="body2"
                  color="text.secondary"
                  sx={{ textAlign: "center", py: 4, fontSize: 14 }}
                >
                  {t("views.noSavedViews")}
                  <br />
                  {t("views.noSavedViewsHint")}
                </Typography>
              ) : (
                <>
                  {/* My Views */}
                  {myViews.length > 0 && (
                    <>
                      <Typography variant="overline" color="text.secondary" sx={{ fontSize: 11, px: 0.5 }}>
                        {t("views.myViews")}
                      </Typography>
                      <List dense disablePadding sx={{ mb: 1 }}>
                        {myViews.map((bm) => (
                          <BookmarkListItem
                            key={bm.id}
                            bm={bm}
                            types={types}
                            relationTypes={relationTypes}
                            active={bm.id === activeViewId}
                            onApply={handleApplyView}
                            onEdit={handleEditView}
                            onDelete={handleDeleteView}
                          />
                        ))}
                      </List>
                    </>
                  )}

                  {/* Shared with me */}
                  {sharedViews.length > 0 && (
                    <>
                      <Typography variant="overline" color="text.secondary" sx={{ fontSize: 11, px: 0.5 }}>
                        {t("views.sharedWithMe")}
                      </Typography>
                      <List dense disablePadding sx={{ mb: 1 }}>
                        {sharedViews.map((bm) => (
                          <BookmarkListItem
                            key={bm.id}
                            bm={bm}
                            types={types}
                            relationTypes={relationTypes}
                            active={bm.id === activeViewId}
                            onApply={handleApplyView}
                            onEdit={bm.can_edit ? handleEditView : undefined}
                          />
                        ))}
                      </List>
                    </>
                  )}

                  {/* Public */}
                  {publicViews.length > 0 && (
                    <>
                      <Typography variant="overline" color="text.secondary" sx={{ fontSize: 11, px: 0.5 }}>
                        {t("views.public")}
                      </Typography>
                      <List dense disablePadding>
                        {publicViews.map((bm) => (
                          <BookmarkListItem
                            key={bm.id}
                            bm={bm}
                            types={types}
                            relationTypes={relationTypes}
                            active={bm.id === activeViewId}
                            onApply={handleApplyView}
                          />
                        ))}
                      </List>
                    </>
                  )}
                </>
              )}
            </>
          )}
        </Box>
      </Box>

      {/* Resize handle */}
      <Box
        onMouseDown={handleResizeMouseDown}
        sx={{
          width: 5,
          cursor: "col-resize",
          bgcolor: "transparent",
          "&:hover": { bgcolor: "primary.main", opacity: 0.3 },
          transition: "background-color 0.2s",
          zIndex: 1,
        }}
      />

      {/* Save / Edit view dialog */}
      <Dialog
        open={saveDialogOpen}
        onClose={closeSaveDialog}
        maxWidth="sm"
        fullWidth
      >
        <DialogTitle sx={{ display: "flex", alignItems: "center", gap: 1 }}>
          <MaterialSymbol icon={editingBookmark ? "edit" : "bookmark_add"} size={22} color={brand.primary} />
          {editingBookmark ? t("views.editView") : t("views.saveCurrentView")}
        </DialogTitle>
        <DialogContent sx={{ display: "flex", flexDirection: "column", gap: 2, pt: "8px !important" }}>
          <TextField
            autoFocus
            fullWidth
            size="small"
            label={t("views.viewName")}
            value={viewName}
            onChange={(e) => setViewName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && viewName.trim()) handleSaveView();
            }}
          />
          {!editingBookmark && activeCount > 0 && (
            <Typography variant="caption" color="text.secondary">
              {t("views.saveActiveFilters", { count: activeCount })}
            </Typography>
          )}

          {/* Visibility — only shown when user has bookmarks.share permission */}
          {canShareBookmarks && (
            <TextField
              select
              label={t("views.visibility")}
              value={dialogVisibility}
              onChange={(e) => setDialogVisibility(e.target.value as "private" | "public" | "shared")}
              fullWidth
              size="small"
              disabled={editingBookmark != null && !editingBookmark.is_owner}
            >
              <MenuItem value="private">
                <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                  <MaterialSymbol icon="lock" size={16} />
                  {t("views.visibilityPrivate")}
                </Box>
              </MenuItem>
              <MenuItem value="public">
                <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                  <MaterialSymbol icon="public" size={16} />
                  {t("views.visibilityPublic")}
                </Box>
              </MenuItem>
              <MenuItem value="shared">
                <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                  <MaterialSymbol icon="group" size={16} />
                  {t("views.visibilityShared")}
                </Box>
              </MenuItem>
            </TextField>
          )}

          {/* User picker when shared */}
          {canShareBookmarks && dialogVisibility === "shared" && (
            <>
              <Autocomplete
                multiple
                options={allUsers.filter((u) => u.is_active && u.id !== currentUserId)}
                getOptionLabel={(u) => `${u.display_name} (${u.email})`}
                value={dialogSharedWith}
                onChange={(_, v) =>
                  setDialogSharedWith(v.map((u) => ({ ...u, can_edit: (u as User & { can_edit?: boolean }).can_edit ?? false })))
                }
                isOptionEqualToValue={(o, v) => o.id === v.id}
                renderTags={(value, getTagProps) =>
                  value.map((u, idx) => (
                    <Chip label={u.display_name} size="small" {...getTagProps({ index: idx })} key={u.id} />
                  ))
                }
                renderInput={(params) => (
                  <TextField {...params} label={t("views.shareWith")} size="small" placeholder={t("views.searchUsers")} />
                )}
                size="small"
                disabled={editingBookmark != null && !editingBookmark.is_owner}
              />

              {/* Can-edit toggles per shared user */}
              {dialogSharedWith.length > 0 && (
                <Box sx={{ pl: 1 }}>
                  <Typography variant="caption" color="text.secondary" sx={{ mb: 0.5, display: "block" }}>
                    {t("views.permissionsHint")}
                  </Typography>
                  {dialogSharedWith.map((u) => (
                    <FormControlLabel
                      key={u.id}
                      control={
                        <Checkbox
                          size="small"
                          checked={u.can_edit ?? false}
                          onChange={(e) =>
                            setDialogSharedWith((prev) =>
                              prev.map((p) => (p.id === u.id ? { ...p, can_edit: e.target.checked } : p)),
                            )
                          }
                          disabled={editingBookmark != null && !editingBookmark.is_owner}
                        />
                      }
                      label={
                        <Typography variant="body2" fontSize={13}>
                          {t("views.userCanEdit", { name: u.display_name })}
                        </Typography>
                      }
                      sx={{ ml: 0 }}
                    />
                  ))}
                </Box>
              )}
            </>
          )}

          {/* OData toggle — only shown when user has bookmarks.odata permission */}
          {canOdataBookmarks && (
            <FormControlLabel
              control={
                <Switch
                  size="small"
                  checked={dialogOdata}
                  onChange={(e) => setDialogOdata(e.target.checked)}
                  disabled={editingBookmark != null && !editingBookmark.is_owner}
                />
              }
              label={
                <Box sx={{ display: "flex", alignItems: "center", gap: 0.75 }}>
                  <MaterialSymbol icon="cloud" size={16} />
                  <Typography variant="body2" fontSize={13}>{t("views.enableOdata")}</Typography>
                </Box>
              }
              sx={{ ml: 0 }}
            />
          )}
          {canOdataBookmarks && dialogOdata && editingBookmark?.odata_url && (
            <Box sx={{ bgcolor: "action.selected", borderRadius: 1, p: 1.5 }}>
              <Typography variant="caption" color="text.secondary" sx={{ display: "block", mb: 0.5 }}>
                {t("views.odataFeedUrl")}
              </Typography>
              <Box sx={{ display: "flex", alignItems: "center", gap: 0.5 }}>
                <Typography
                  variant="body2"
                  sx={{
                    fontSize: 12,
                    fontFamily: "monospace",
                    wordBreak: "break-all",
                    flex: 1,
                  }}
                >
                  {editingBookmark.odata_url}
                </Typography>
                <Tooltip title={t("views.copyUrl")}>
                  <IconButton
                    size="small"
                    onClick={() => navigator.clipboard.writeText(editingBookmark.odata_url || "")}
                  >
                    <MaterialSymbol icon="content_copy" size={16} />
                  </IconButton>
                </Tooltip>
              </Box>
            </Box>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={closeSaveDialog}>{t("common:actions.cancel")}</Button>
          <Button
            variant="contained"
            onClick={handleSaveView}
            disabled={!viewName.trim()}
          >
            {editingBookmark ? t("views.update") : t("common:actions.save")}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}

/* ------------------------------------------------------------------ */
/*  "(empty)" chip helper — matches cards with no value for a facet     */
/* ------------------------------------------------------------------ */

function EmptyChip({
  label,
  selected,
  onClick,
}: {
  label: string;
  selected: boolean;
  onClick: () => void;
}) {
  return (
    <Chip
      label={label}
      size="small"
      onClick={onClick}
      variant={selected ? "filled" : "outlined"}
      sx={
        selected
          ? { bgcolor: "text.secondary", color: "background.paper", fontStyle: "italic" }
          : { borderColor: "divider", color: "text.secondary", fontStyle: "italic" }
      }
    />
  );
}

/* ------------------------------------------------------------------ */
/*  Bookmark list item helper                                          */
/* ------------------------------------------------------------------ */

function BookmarkListItem({
  bm,
  types,
  relationTypes,
  onApply,
  onEdit,
  onDelete,
  active = false,
}: {
  bm: Bookmark;
  types: CardType[];
  relationTypes: RelationType[];
  onApply: (bm: Bookmark) => void;
  onEdit?: (bm: Bookmark) => void;
  onDelete?: (bm: Bookmark) => void;
  active?: boolean;
}) {
  const { t, i18n } = useTranslation(["inventory", "common"]);
  const typeLabel = useTypeLabel();
  const bmFilters = bm.filters as Record<string, unknown> | undefined;
  // A query view is about its start types, whatever its stored facets say.
  const bmTypes = bm.query ? startTypes(bm.query) : (bmFilters?.types as string[]) || [];
  const matchedType = bmTypes.length === 1 ? types.find((t) => t.key === bmTypes[0]) : null;

  const visIcon = bm.visibility === "public" ? "public" : bm.visibility === "shared" ? "group" : null;
  const byOwner = t("inventory:views.byOwner", {
    name: bm.owner_name || t("inventory:views.unknown"),
  });

  return (
    <ListItemButton
      selected={active}
      sx={{ py: 0.5, px: 1, borderRadius: 1 }}
      onClick={() => onApply(bm)}
    >
      <ListItemIcon sx={{ minWidth: 28 }}>
        {matchedType ? (
          <MaterialSymbol icon={matchedType.icon} size={18} color={matchedType.color} />
        ) : (
          <MaterialSymbol icon="bookmark" size={18} />
        )}
      </ListItemIcon>
      <ListItemText
        primary={
          <Box sx={{ display: "flex", alignItems: "center", gap: 0.5 }}>
            <Typography variant="body2" fontSize={14} noWrap sx={{ flex: 1 }}>
              {bm.name}
            </Typography>
            {bm.query && (
              <Box
                component="span"
                role="img"
                aria-label={t("inventory:queryView.badge")}
                sx={{ display: "inline-flex" }}
              >
                {bm.created_via === "mcp" ? (
                  <MaterialSymbol icon="smart_toy" size={13} color={ORIGIN_META.mcp.color} />
                ) : (
                  <MaterialSymbol icon="view_in_ar" size={13} />
                )}
              </Box>
            )}
            {visIcon && <MaterialSymbol icon={visIcon} size={13} />}
            {bm.odata_enabled && <MaterialSymbol icon="cloud" size={13} color={brand.primary} />}
          </Box>
        }
        secondary={
          bm.query ? (
            // A query view reads as its path; for someone else's view the
            // owner moves into a tooltip so the path keeps the line.
            <Tooltip title={bm.is_owner ? "" : byOwner} describeChild>
              <span>
                {compactPath(bm.query, {
                  types,
                  relationTypes,
                  locale: i18n.language,
                  hasNo: t("inventory:queryView.hasNo"),
                  and: t("inventory:queryView.connectiveAnd"),
                  or: t("inventory:queryView.connectiveOr"),
                  conditions: (count) => t("inventory:queryView.conditionCount", { count }),
                })}
              </span>
            </Tooltip>
          ) : !bm.is_owner
            ? byOwner
            : matchedType
            ? typeLabel(matchedType)
            : bmTypes.length > 1
            ? t("inventory:views.nTypes", { count: bmTypes.length })
            : t("inventory:views.allTypes")
        }
        secondaryTypographyProps={{ fontSize: 12 }}
      />
      {(onEdit || onDelete) && (
        <Box
          sx={{ display: "flex", gap: 0.25, ml: 0.5 }}
          onClick={(e) => e.stopPropagation()}
        >
          {onEdit && (
            <IconButton size="small" onClick={() => onEdit(bm)} sx={{ p: 0.25 }}>
              <MaterialSymbol icon="edit" size={14} />
            </IconButton>
          )}
          {onDelete && (
            <IconButton size="small" onClick={() => onDelete(bm)} sx={{ p: 0.25 }}>
              <MaterialSymbol icon="delete" size={14} />
            </IconButton>
          )}
        </Box>
      )}
    </ListItemButton>
  );
}

/* ------------------------------------------------------------------ */
/*  Columns tab component                                              */
/* ------------------------------------------------------------------ */

const METADATA_COLUMNS = [
  { key: "meta_created_at", icon: "schedule", tKey: "columns.createdAt" as const },
  { key: "meta_updated_at", icon: "update", tKey: "columns.updatedAt" as const },
  { key: "meta_created_by", icon: "person_add", tKey: "columns.createdBy" as const },
  { key: "meta_updated_by", icon: "person", tKey: "columns.updatedBy" as const },
  { key: "meta_created_via", icon: "smart_toy", tKey: "columns.createdVia" as const },
  { key: "meta_updated_via", icon: "edit_note", tKey: "columns.updatedVia" as const },
];

// Default-visible "core" columns that are always rendered by the grid unless
// explicitly hidden via the column selector. These keys live in
// `selectedColumns` alongside attribute/relation/meta keys; the InventoryPage
// `columnDefs` memo applies `hide: !selectedColumns.has(key)` for each.
// The labels below are i18n keys, namespace-prefixed where applicable.
export const CORE_COLUMNS = [
  { key: "core_type", icon: "category", tKey: "common:labels.type" as const },
  { key: "core_name", icon: "label", tKey: "common:labels.name" as const },
  // Off by default (`optIn`), and offered only for types that allow logos —
  // see LOGO_COLUMN_KEY below.
  { key: "core_logo", icon: "image", tKey: "columns.logo" as const, optIn: true },
  { key: "core_reference", icon: "tag", tKey: "columns.id" as const },
  // The card's other name. Off by default (`optIn`) because most landscapes
  // carry none: a column of empty cells for everybody is a worse default than
  // one the people who use aliases switch on (#1108).
  { key: "core_alias", icon: "badge", tKey: "common:labels.alias" as const, optIn: true },
  { key: "core_parent", icon: "account_tree", tKey: "columns.parent" as const },
  // Offered only for a single hierarchical type that has a link-label
  // vocabulary — see HIERARCHY_LABEL_COLUMN_KEY below.
  { key: "core_parent_label", icon: "link", tKey: "columns.parentLabel" as const },
  { key: "core_path", icon: "account_tree", tKey: "columns.path" as const },
  { key: "core_description", icon: "description", tKey: "common:labels.description" as const },
  { key: "core_subtype", icon: "subdirectory_arrow_right", tKey: "common:labels.subtype" as const },
  { key: "core_lifecycle", icon: "timeline", tKey: "columns.lifecycle" as const },
  // Offered only for the types that can carry an end of life — see
  // EOL_COLUMN_KEY below.
  { key: "core_eol", icon: "update", tKey: "columns.eol" as const },
  { key: "core_approval_status", icon: "verified", tKey: "columns.approvalStatus" as const },
  { key: "core_data_quality", icon: "donut_small", tKey: "columns.dataQuality" as const },
  { key: "core_tags", icon: "sell", tKey: "columns.tags" as const },
];

// The core columns a freshly-selected type (or a "Reset columns") turns on.
// `optIn` columns are deliberately excluded: the Logo column makes every row
// taller, so it is a choice the user makes rather than one made for them.
export const CORE_COLUMN_KEYS = CORE_COLUMNS.filter((c) => !c.optIn).map((c) => c.key);

export const LOGO_COLUMN_KEY = "core_logo";

export const EOL_COLUMN_KEY = "core_eol";

export const HIERARCHY_LABEL_COLUMN_KEY = "core_parent_label";

/**
 * Whether the hierarchy link-label column applies to what is on screen (#1100).
 *
 * Requires **exactly one** selected type, unlike the logo column: the
 * vocabulary is per card type, so a mixed grid would render two unrelated
 * colour schemes under one header and the cell editor would have no single list
 * to offer. A type with an empty vocabulary has nothing to show either.
 */
export function hierarchyLabelColumnApplies(
  types: CardType[],
  selectedTypeKeys: string[],
): boolean {
  if (selectedTypeKeys.length !== 1) return false;
  const ct = types.find((t) => t.key === selectedTypeKeys[0]);
  return !!ct?.has_hierarchy && (ct.hierarchy_labels?.length ?? 0) > 0;
}

/**
 * Whether the End of life column and facet apply to what is on screen.
 *
 * Unlike the logo column this is not a per-type flag in the metamodel: EOL is
 * not a metamodel concept at all, so the eligible types are the fixed pair in
 * `@/lib/eol`. It takes **exactly one** selected type rather than "any type in
 * view can carry one", because the statuses come from a per-type endpoint:
 * offering the column with no type filter would render a column that is
 * always empty, which is the checkbox-that-does-nothing this function exists
 * to prevent. The whole-inventory question ("what has no EOL at all?") is the
 * Missing EOL scope instead, which is server-evaluated across both types.
 */
export function eolColumnApplies(types: CardType[], selectedTypeKeys: string[]): boolean {
  return (
    selectedTypeKeys.length === 1 && typeKeyTracksEol(selectedTypeKeys[0], types)
  );
}

/**
 * Whether the Logo column applies to what is on screen — i.e. whether any of
 * the card types in view can carry a logo at all.
 *
 * Shared by the column picker (which offers the column) and the grid (which
 * builds it), so the two can never disagree about when it exists. With no type
 * filter the grid shows everything, so any logo-bearing type qualifies.
 */
export function logoColumnApplies(types: CardType[], selectedTypeKeys: string[]): boolean {
  const inView =
    selectedTypeKeys.length > 0
      ? types.filter((ct) => selectedTypeKeys.includes(ct.key))
      : types;
  return inView.some((ct) => ct.allow_card_logo);
}

/**
 * Whether "Parent" (the tree layer) applies to what is on screen — i.e.
 * whether any card type in view has a hierarchy at all. Same "applies to what
 * is in view" shape as `logoColumnApplies`: with no type filter every readable
 * type qualifies.
 */
export function treeGroupingApplies(types: CardType[], selectedTypeKeys: string[]): boolean {
  const inView =
    selectedTypeKeys.length > 0
      ? types.filter((ct) => selectedTypeKeys.includes(ct.key))
      : types;
  return inView.some((ct) => ct.has_hierarchy);
}

// Columns that must always be visible — deselecting them broke the inventory
// in subtle ways (no way to identify rows, broken keyboard navigation, etc.).
// These render as checked + disabled in the column picker.
export const LOCKED_COLUMN_KEYS: ReadonlySet<string> = new Set([
  "core_type",
  "core_name",
]);

function ColumnsTab({
  types,
  filters,
  selectedColumns,
  onSelectedColumnsChange,
  relationSides,
  stakeholderRoles,
  onResetColumns,
  columnsChanged,
  frozenColumns,
  onToggleFrozen,
  columnOrderItems,
  columnOrder,
  onColumnOrderChange,
  onResetColumnOrder,
  hasCustomColumnWidths,
  onResetColumnWidths,
  t,
}: {
  types: CardType[];
  filters: Filters;
  selectedColumns: Set<string>;
  onSelectedColumnsChange: (cols: Set<string>) => void;
  relationSides: RelationColumnSide<RelationType>[];
  stakeholderRoles: StakeholderRoleOption[];
  onResetColumns?: () => void;
  columnsChanged?: boolean;
  frozenColumns: Set<string>;
  onToggleFrozen: (colId: string) => void;
  columnOrderItems: ColumnOrderItem[];
  columnOrder: string[];
  onColumnOrderChange: (next: string[]) => void;
  onResetColumnOrder?: () => void;
  hasCustomColumnWidths?: boolean;
  onResetColumnWidths?: () => void;
  t: (key: string, opts?: Record<string, unknown>) => string;
}) {
  const { i18n } = useTranslation();
  const typeLabel = useTypeLabel();
  const fieldLabel = useFieldLabel();
  const [searchQuery, setSearchQuery] = useState("");
  const [expandedSections, setExpandedSections] = useState<Record<string, boolean>>({
    defaults: true,
    metadata: true,
    attributes: true,
    relations: true,
    stakeholders: true,
  });

  const toggleSection = (key: string) =>
    setExpandedSections((prev) => ({ ...prev, [key]: !prev[key] }));

  // Every column row carries a freeze pin. It is a *sibling* of the row
  // button, not a child: locked rows render the button `disabled`, which
  // would swallow the click, and a locked column (Type, Name) is exactly the
  // one worth freezing.
  const withPin = (colKey: string, row: React.ReactNode) => (
    <Box key={colKey} sx={{ display: "flex", alignItems: "center" }}>
      <Box sx={{ flex: 1, minWidth: 0 }}>{row}</Box>
      <ColumnFreezeToggle
        frozen={frozenColumns.has(colKey)}
        onToggle={() => onToggleFrozen(colKey)}
      />
    </Box>
  );

  const toggleColumn = (key: string) => {
    if (LOCKED_COLUMN_KEYS.has(key)) return;
    const next = new Set(selectedColumns);
    if (next.has(key)) {
      next.delete(key);
    } else {
      next.add(key);
    }
    onSelectedColumnsChange(next);
  };

  const toggleAll = (keys: string[], checked: boolean) => {
    const next = new Set(selectedColumns);
    for (const k of keys) {
      if (checked) next.add(k);
      else if (!LOCKED_COLUMN_KEYS.has(k)) next.delete(k);
    }
    onSelectedColumnsChange(next);
  };

  // Compute available attribute fields based on selected types
  const attributeFields = useMemo(() => {
    const selectedTypes = filters.types.length > 0
      ? types.filter((ct) => filters.types.includes(ct.key))
      : [];

    if (selectedTypes.length === 0) return [];

    if (selectedTypes.length === 1) {
      // Single type: show all fields
      const fields: FieldDef[] = [];
      for (const section of selectedTypes[0].fields_schema) {
        for (const f of section.fields) {
          fields.push(f);
        }
      }
      return fields;
    }

    // Multiple types: show only common fields (by key)
    const fieldMaps = selectedTypes.map((ct) => {
      const map = new Map<string, FieldDef>();
      for (const section of ct.fields_schema) {
        for (const f of section.fields) {
          map.set(f.key, f);
        }
      }
      return map;
    });

    const firstMap = fieldMaps[0];
    const common: FieldDef[] = [];
    for (const [key, field] of firstMap) {
      if (fieldMaps.every((m) => m.has(key))) {
        common.push(field);
      }
    }
    return common;
  }, [types, filters.types]);

  // Filter items by search query
  const lowerSearch = searchQuery.toLowerCase();
  // Subtype is meaningful only when a single type with subtypes is selected;
  // hide it from the selector otherwise so users don't toggle a non-existent
  // column. All other core keys are universal.
  const singleTypeWithSubtypes =
    filters.types.length === 1
      ? types.find((ct) => ct.key === filters.types[0])?.subtypes?.length ?? 0
      : 0;
  // Logos exist per card type, so the column is only offered when a type in
  // view can actually carry one.
  const logoAvailable = logoColumnApplies(types, filters.types);
  const filteredCore = CORE_COLUMNS.filter((c) => {
    if (c.key === "core_subtype" && !singleTypeWithSubtypes) return false;
    if (c.key === LOGO_COLUMN_KEY && !logoAvailable) return false;
    // Same rule the grid uses to build it — offering a column the grid will
    // not render is a checkbox that does nothing.
    if (c.key === EOL_COLUMN_KEY && !eolColumnApplies(types, filters.types)) return false;
    if (
      c.key === HIERARCHY_LABEL_COLUMN_KEY &&
      !hierarchyLabelColumnApplies(types, filters.types)
    ) {
      return false;
    }
    if (searchQuery && !t(c.tKey).toLowerCase().includes(lowerSearch)) return false;
    return true;
  });
  const filteredMeta = METADATA_COLUMNS.filter(
    (m) => !searchQuery || t(m.tKey).toLowerCase().includes(lowerSearch),
  );
  const filteredAttrs = attributeFields.filter(
    (f) => !searchQuery || fieldLabel(f).toLowerCase().includes(lowerSearch),
  );
  // One row per relation-type side, labelled "<verb> <Card type>" exactly as
  // the grid heads the column; the search matches that whole label.
  const relRows = relationSides.map((side) => {
    const otherType = types.find((ct) => ct.key === side.otherTypeKey);
    return {
      side,
      otherType,
      label: relationSideLabel(
        side.rt,
        side.isSource,
        otherType ? typeLabel(otherType) : side.otherTypeKey,
        i18n.language,
      ),
    };
  });
  const filteredRels = relRows.filter(
    (row) => !searchQuery || row.label.toLowerCase().includes(lowerSearch),
  );

  const coreKeys = filteredCore.map((c) => c.key);
  const allCoreChecked = coreKeys.length > 0 && coreKeys.every((k) => selectedColumns.has(k));
  const someCoreChecked = coreKeys.some((k) => selectedColumns.has(k));
  const metaKeys = filteredMeta.map((m) => m.key);
  const attrKeys = filteredAttrs.map((f) => `attr_${f.key}`);
  const relKeys = filteredRels.map((row) => row.side.colId);

  const filteredStakeholderRoles = stakeholderRoles.filter(
    (r) => !searchQuery || typeLabel(r).toLowerCase().includes(lowerSearch),
  );
  const stakeholderKeys = filteredStakeholderRoles.map((r) => `stakeholder_${r.key}`);

  const allMetaChecked = metaKeys.length > 0 && metaKeys.every((k) => selectedColumns.has(k));
  const someMetaChecked = metaKeys.some((k) => selectedColumns.has(k));
  const allAttrChecked = attrKeys.length > 0 && attrKeys.every((k) => selectedColumns.has(k));
  const someAttrChecked = attrKeys.some((k) => selectedColumns.has(k));
  const allRelChecked = relKeys.length > 0 && relKeys.every((k) => selectedColumns.has(k));
  const someRelChecked = relKeys.some((k) => selectedColumns.has(k));
  const allStakeholdersChecked =
    stakeholderKeys.length > 0 && stakeholderKeys.every((k) => selectedColumns.has(k));
  const someStakeholdersChecked = stakeholderKeys.some((k) => selectedColumns.has(k));

  const totalSelected = selectedColumns.size;
  const showResetWidths = !!hasCustomColumnWidths && !!onResetColumnWidths;

  return (
    <>
      {/* Reorder — deliberately above (and outside) the search box:
          reordering a filtered list by index is not sound. */}
      <ColumnOrderSection
        items={columnOrderItems}
        order={columnOrder}
        frozen={frozenColumns}
        onToggleFrozen={onToggleFrozen}
        onReorder={onColumnOrderChange}
        onReset={onResetColumnOrder}
      />

      {/* Search */}
      <TextField
        size="small"
        fullWidth
        placeholder={t("columns.searchPlaceholder")}
        value={searchQuery}
        onChange={(e) => setSearchQuery(e.target.value)}
        sx={{ mb: 1.5 }}
        InputProps={{
          startAdornment: (
            <InputAdornment position="start">
              <MaterialSymbol icon="search" size={16} />
            </InputAdornment>
          ),
          ...(searchQuery
            ? {
                endAdornment: (
                  <InputAdornment position="end">
                    <IconButton size="small" onClick={() => setSearchQuery("")} sx={{ p: 0.25 }}>
                      <MaterialSymbol icon="close" size={14} />
                    </IconButton>
                  </InputAdornment>
                ),
              }
            : {}),
        }}
      />

      {filters.types.length === 0 && (
        <Typography variant="body2" color="text.secondary" sx={{ textAlign: "center", py: 2, fontSize: 13 }}>
          {/* With no type, the stakeholder role columns are still offered
              (the union over every type), so the hint names what is missing. */}
          {stakeholderRoles.length > 0 ? t("columns.selectTypeHintFields") : t("columns.selectTypeHint")}
        </Typography>
      )}

      {/* Selected count + reset/clear */}
      {(totalSelected > 0 || columnsChanged || showResetWidths) && (
        <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", mb: 1 }}>
          <Typography variant="caption" color="text.secondary">
            {t("columns.selectedCount", { count: totalSelected })}
          </Typography>
          <Box sx={{ display: "flex", gap: 0.5 }}>
            {columnsChanged && onResetColumns && (
              <Button
                size="small"
                onClick={onResetColumns}
                startIcon={<MaterialSymbol icon="restart_alt" size={14} />}
                sx={{ textTransform: "none", fontSize: 12, minWidth: 0, px: 1 }}
              >
                {t("columns.reset")}
              </Button>
            )}
            {showResetWidths && (
              <Button
                size="small"
                data-testid="reset-column-widths"
                onClick={onResetColumnWidths}
                startIcon={<MaterialSymbol icon="fit_width" size={14} />}
                sx={{ textTransform: "none", fontSize: 12, minWidth: 0, px: 1 }}
              >
                {t("columns.resetWidths")}
              </Button>
            )}
            <Button
              size="small"
              onClick={() => onSelectedColumnsChange(new Set(LOCKED_COLUMN_KEYS))}
              sx={{ textTransform: "none", fontSize: 12, minWidth: 0, px: 1 }}
            >
              {t("columns.clearAll")}
            </Button>
          </Box>
        </Box>
      )}

      {/* Default (always-visible) columns section */}
      {filteredCore.length > 0 && (
        <>
          <FilterSectionHeader
            label={t("columns.defaults")}
            icon="grid_view"
            expanded={expandedSections.defaults}
            onToggle={() => toggleSection("defaults")}
            count={coreKeys.filter((k) => selectedColumns.has(k)).length}
          />
          <Collapse in={expandedSections.defaults}>
            <List dense disablePadding sx={{ mb: 1 }}>
              <ListItemButton
                sx={{ py: 0.25, px: 0.5, borderRadius: 1 }}
                onClick={() => toggleAll(coreKeys, !allCoreChecked)}
              >
                <ListItemIcon sx={{ minWidth: 28 }}>
                  <Checkbox
                    size="small"
                    checked={allCoreChecked}
                    indeterminate={someCoreChecked && !allCoreChecked}
                    sx={{ p: 0 }}
                  />
                </ListItemIcon>
                <ListItemText
                  primary={
                    <Typography variant="body2" fontSize={13} fontWeight={500} fontStyle="italic">
                      {t("columns.selectAll")}
                    </Typography>
                  }
                />
              </ListItemButton>
              {filteredCore.map((c) => {
                const locked = LOCKED_COLUMN_KEYS.has(c.key);
                const row = (
                  <ListItemButton
                    key={c.key}
                    disabled={locked}
                    sx={{
                      py: 0.25,
                      px: 0.5,
                      borderRadius: 1,
                      // MUI greys out disabled buttons; bump opacity slightly so
                      // the locked rows remain readable while signalling they
                      // can't be toggled.
                      ...(locked ? { "&.Mui-disabled": { opacity: 0.7 } } : {}),
                    }}
                    onClick={() => toggleColumn(c.key)}
                  >
                    <ListItemIcon sx={{ minWidth: 28 }}>
                      <Checkbox
                        size="small"
                        checked={locked ? true : selectedColumns.has(c.key)}
                        disabled={locked}
                        sx={{ p: 0 }}
                      />
                    </ListItemIcon>
                    <ListItemIcon sx={{ minWidth: 24 }}>
                      <MaterialSymbol icon={c.icon} size={16} />
                    </ListItemIcon>
                    <ListItemText
                      primary={
                        <Typography variant="body2" fontSize={13}>
                          {t(c.tKey)}
                        </Typography>
                      }
                    />
                  </ListItemButton>
                );
                return withPin(
                  c.key,
                  locked ? (
                    <Tooltip title={t("columns.alwaysVisible")} placement="right">
                      <span>{row}</span>
                    </Tooltip>
                  ) : (
                    row
                  ),
                );
              })}
            </List>
          </Collapse>
        </>
      )}

      {/* Metadata section */}
      {filteredMeta.length > 0 && (
        <>
          <FilterSectionHeader
            label={t("columns.metadata")}
            icon="info"
            expanded={expandedSections.metadata}
            onToggle={() => toggleSection("metadata")}
            count={metaKeys.filter((k) => selectedColumns.has(k)).length}
          />
          <Collapse in={expandedSections.metadata}>
            <List dense disablePadding sx={{ mb: 1 }}>
              {/* Select all metadata */}
              <ListItemButton
                sx={{ py: 0.25, px: 0.5, borderRadius: 1 }}
                onClick={() => toggleAll(metaKeys, !allMetaChecked)}
              >
                <ListItemIcon sx={{ minWidth: 28 }}>
                  <Checkbox
                    size="small"
                    checked={allMetaChecked}
                    indeterminate={someMetaChecked && !allMetaChecked}
                    sx={{ p: 0 }}
                  />
                </ListItemIcon>
                <ListItemText
                  primary={
                    <Typography variant="body2" fontSize={13} fontWeight={500} fontStyle="italic">
                      {t("columns.selectAll")}
                    </Typography>
                  }
                />
              </ListItemButton>
              {filteredMeta.map((m) => withPin(
                m.key,
                <ListItemButton
                  sx={{ py: 0.25, px: 0.5, borderRadius: 1 }}
                  onClick={() => toggleColumn(m.key)}
                >
                  <ListItemIcon sx={{ minWidth: 28 }}>
                    <Checkbox size="small" checked={selectedColumns.has(m.key)} sx={{ p: 0 }} />
                  </ListItemIcon>
                  <ListItemIcon sx={{ minWidth: 24 }}>
                    <MaterialSymbol icon={m.icon} size={16} />
                  </ListItemIcon>
                  <ListItemText
                    primary={
                      <Typography variant="body2" fontSize={13}>
                        {t(m.tKey)}
                      </Typography>
                    }
                  />
                </ListItemButton>,
              ))}
            </List>
          </Collapse>
        </>
      )}

      {/* Attribute fields section */}
      {filteredAttrs.length > 0 && (
        <>
          <FilterSectionHeader
            label={t("columns.attributes")}
            icon="tune"
            expanded={expandedSections.attributes}
            onToggle={() => toggleSection("attributes")}
            count={attrKeys.filter((k) => selectedColumns.has(k)).length}
          />
          <Collapse in={expandedSections.attributes}>
            <List dense disablePadding sx={{ mb: 1 }}>
              {/* Select all attributes */}
              <ListItemButton
                sx={{ py: 0.25, px: 0.5, borderRadius: 1 }}
                onClick={() => toggleAll(attrKeys, !allAttrChecked)}
              >
                <ListItemIcon sx={{ minWidth: 28 }}>
                  <Checkbox
                    size="small"
                    checked={allAttrChecked}
                    indeterminate={someAttrChecked && !allAttrChecked}
                    sx={{ p: 0 }}
                  />
                </ListItemIcon>
                <ListItemText
                  primary={
                    <Typography variant="body2" fontSize={13} fontWeight={500} fontStyle="italic">
                      {t("columns.selectAll")}
                    </Typography>
                  }
                />
              </ListItemButton>
              {filteredAttrs.map((f) => withPin(
                `attr_${f.key}`,
                <ListItemButton
                  sx={{ py: 0.25, px: 0.5, borderRadius: 1 }}
                  onClick={() => toggleColumn(`attr_${f.key}`)}
                >
                  <ListItemIcon sx={{ minWidth: 28 }}>
                    <Checkbox size="small" checked={selectedColumns.has(`attr_${f.key}`)} sx={{ p: 0 }} />
                  </ListItemIcon>
                  <ListItemText
                    primary={
                      <Typography variant="body2" fontSize={13}>
                        {fieldLabel(f)}
                      </Typography>
                    }
                  />
                </ListItemButton>,
              ))}
            </List>
          </Collapse>
        </>
      )}

      {/* Relation columns section */}
      {filteredRels.length > 0 && (
        <>
          <FilterSectionHeader
            label={t("columns.relations")}
            icon="link"
            expanded={expandedSections.relations}
            onToggle={() => toggleSection("relations")}
            count={relKeys.filter((k) => selectedColumns.has(k)).length}
          />
          <Collapse in={expandedSections.relations}>
            <List dense disablePadding sx={{ mb: 1 }}>
              {/* Select all relations */}
              <ListItemButton
                sx={{ py: 0.25, px: 0.5, borderRadius: 1 }}
                onClick={() => toggleAll(relKeys, !allRelChecked)}
              >
                <ListItemIcon sx={{ minWidth: 28 }}>
                  <Checkbox
                    size="small"
                    checked={allRelChecked}
                    indeterminate={someRelChecked && !allRelChecked}
                    sx={{ p: 0 }}
                  />
                </ListItemIcon>
                <ListItemText
                  primary={
                    <Typography variant="body2" fontSize={13} fontWeight={500} fontStyle="italic">
                      {t("columns.selectAll")}
                    </Typography>
                  }
                />
              </ListItemButton>
              {filteredRels.map(({ side, otherType, label }) => {
                const colKey = side.colId;

                return withPin(
                  colKey,
                  <ListItemButton
                    sx={{ py: 0.25, px: 0.5, borderRadius: 1 }}
                    onClick={() => toggleColumn(colKey)}
                  >
                    <ListItemIcon sx={{ minWidth: 28 }}>
                      <Checkbox size="small" checked={selectedColumns.has(colKey)} sx={{ p: 0 }} />
                    </ListItemIcon>
                    {otherType && (
                      <ListItemIcon sx={{ minWidth: 24 }}>
                        <MaterialSymbol icon={otherType.icon} size={16} color={otherType.color} />
                      </ListItemIcon>
                    )}
                    <ListItemText
                      primary={
                        <Typography variant="body2" fontSize={13}>
                          {label}
                        </Typography>
                      }
                    />
                  </ListItemButton>,
                );
              })}
            </List>
          </Collapse>
        </>
      )}

      {/* Stakeholder columns section — one per role of the selected type, or
          the union of the roles over the types in play when no single type is
          selected */}
      {filteredStakeholderRoles.length > 0 && (
        <>
          <FilterSectionHeader
            label={t("columns.stakeholders")}
            icon="group"
            expanded={expandedSections.stakeholders}
            onToggle={() => toggleSection("stakeholders")}
            count={stakeholderKeys.filter((k) => selectedColumns.has(k)).length}
          />
          <Collapse in={expandedSections.stakeholders}>
            <List dense disablePadding sx={{ mb: 1 }}>
              {/* Select all stakeholder roles */}
              <ListItemButton
                sx={{ py: 0.25, px: 0.5, borderRadius: 1 }}
                onClick={() => toggleAll(stakeholderKeys, !allStakeholdersChecked)}
              >
                <ListItemIcon sx={{ minWidth: 28 }}>
                  <Checkbox
                    size="small"
                    checked={allStakeholdersChecked}
                    indeterminate={someStakeholdersChecked && !allStakeholdersChecked}
                    sx={{ p: 0 }}
                  />
                </ListItemIcon>
                <ListItemText
                  primary={
                    <Typography variant="body2" fontSize={13} fontWeight={500} fontStyle="italic">
                      {t("columns.selectAll")}
                    </Typography>
                  }
                />
              </ListItemButton>
              {filteredStakeholderRoles.map((role) => {
                const colKey = `stakeholder_${role.key}`;
                return withPin(
                  colKey,
                  <ListItemButton
                    sx={{ py: 0.25, px: 0.5, borderRadius: 1 }}
                    onClick={() => toggleColumn(colKey)}
                  >
                    <ListItemIcon sx={{ minWidth: 28 }}>
                      <Checkbox size="small" checked={selectedColumns.has(colKey)} sx={{ p: 0 }} />
                    </ListItemIcon>
                    <ListItemIcon sx={{ minWidth: 24 }}>
                      <MaterialSymbol icon="person" size={16} />
                    </ListItemIcon>
                    <ListItemText
                      primary={
                        <Typography variant="body2" fontSize={13}>
                          {typeLabel(role)}
                        </Typography>
                      }
                    />
                  </ListItemButton>,
                );
              })}
            </List>
          </Collapse>
        </>
      )}
    </>
  );
}
