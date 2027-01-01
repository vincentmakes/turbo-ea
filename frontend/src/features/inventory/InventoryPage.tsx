import { useState, useEffect, useCallback, useMemo, useRef, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Link as RouterLink, useNavigate, useSearchParams } from "react-router";
import { AgGridReact } from "ag-grid-react";
import type { ColDef, CellValueChangedEvent, SelectionChangedEvent, RowClickedEvent, SortChangedEvent, GridReadyEvent, ColumnState, ColumnResizedEvent } from "ag-grid-community";
import Box from "@mui/material/Box";
import Typography from "@mui/material/Typography";
import Button from "@mui/material/Button";
import IconButton from "@mui/material/IconButton";
import FormControl from "@mui/material/FormControl";
import InputLabel from "@mui/material/InputLabel";
import Select from "@mui/material/Select";
import MenuItem from "@mui/material/MenuItem";
import Menu from "@mui/material/Menu";
import ListItemText from "@mui/material/ListItemText";
import CircularProgress from "@mui/material/CircularProgress";
import Divider from "@mui/material/Divider";
import TextField from "@mui/material/TextField";
import Chip from "@mui/material/Chip";
import Dialog from "@mui/material/Dialog";
import DialogTitle from "@mui/material/DialogTitle";
import DialogContent from "@mui/material/DialogContent";
import DialogActions from "@mui/material/DialogActions";
import Alert from "@mui/material/Alert";
import Snackbar from "@mui/material/Snackbar";
import Drawer from "@mui/material/Drawer";
import Tooltip from "@mui/material/Tooltip";
import ListSubheader from "@mui/material/ListSubheader";
import Autocomplete from "@mui/material/Autocomplete";
import ToggleButton from "@mui/material/ToggleButton";
import ToggleButtonGroup from "@mui/material/ToggleButtonGroup";
import useMediaQuery from "@mui/material/useMediaQuery";
import { alpha, useTheme, darken, lighten, type Theme } from "@mui/material/styles";
import MaterialSymbol from "@/components/MaterialSymbol";
import LifecycleBadge, { getCurrentPhase } from "@/components/LifecycleBadge";
import ArchiveDeleteDialog from "@/features/cards/ArchiveDeleteDialog";
import BulkRestoreDialog from "@/features/cards/BulkRestoreDialog";
import CreateCardDialog from "@/components/CreateCardDialog";
import CardPicker, { type CardOption } from "@/components/CardPicker";
import CardDetailSidePanel from "@/components/CardDetailSidePanel";
import QueryPathStrip from "./QueryPathStrip";
import {
  matchNodes,
  pruneViaKeys,
  sameTypeSet,
  sendableQuerySet,
  setProblem,
  startFiltersOnEol,
  startTypes,
  type MatchNode,
} from "./querySet";
import { PATH_SEPARATOR, hopRelationType, hopVerb } from "./queryPath";
import { NAMES_SEPARATOR, VIA_MORE_MARK, viaCellText } from "./matchedCells";
import {
  activeQueryFromBookmark,
  bookmarkFilters,
  bookmarkGrouping,
  bookmarkViaColumns,
  emptyFilters,
  hasActiveFacets,
  isViaColumnId,
  refreshActiveQuery,
  splitViewColumns,
  stripViaIds,
  stripViaLayout,
  VIA_COLUMN_PREFIX,
  viaColumnId,
} from "./viewApply";
import InventoryFilterSidebar, {
  APPROVAL_STATUS_OPTIONS,
  CORE_COLUMN_KEYS,
  LIFECYCLE_PHASES,
  LOCKED_COLUMN_KEYS,
  LOGO_COLUMN_KEY,
  EOL_COLUMN_KEY,
  EMPTY_VALUE,
  eolColumnApplies,
  filtersAfterTypeToggle,
  hierarchyLabelColumnApplies,
  logoColumnApplies,
  treeGroupingApplies,
  normalizeRelationFilterKeys,
  normalizeSelectAttributeFilters,
  valueIsEmpty,
  tagsToFilterText,
  type Filters,
} from "./InventoryFilterSidebar";
import CardLogoMenu from "@/components/CardLogoMenu";
import LogoCell, {
  INVENTORY_LOGO_ROW_HEIGHT,
} from "./LogoCell";
import {
  normalizeTreeLevel,
  type GroupAxis,
  type GroupedRow,
  type TreeAccess,
  type TreeInfo,
} from "@/components/grid/rowGrouping";
import TreeLevelStepper from "@/components/grid/TreeLevelStepper";
import {
  GroupByMenuButton,
  useRowGrouping,
  type GroupRowContext,
} from "@/components/grid/useRowGrouping";
import ImportDialog from "./ImportDialog";
import {
  bandColor,
  bandOf,
  DATA_QUALITY_BANDS,
  isDataQualityBand,
  normalizeDataQualityFilter,
} from "@/lib/dataQualityBands";
import { exportToExcel, exportCurrentViewToExcel } from "./excelExport";
import { ExportCellTooLongError } from "./excelCellLimit";
import { dateColumnFilterDef } from "@/lib/dateColumnFilter";
import { booleanColumnDef } from "./booleanColumn";
import RelationCellPopover from "./RelationCellPopover";
import {
  migrateLegacyRelationColumnIds,
  migrateLegacyRelationColumnWidths,
  migrateLegacyRelationColumnState,
  migrateLegacyRelationFilterModel,
  migrateLegacyRelationSortModel,
  relationColumnSides,
  relationSideLabel,
  relationSideOfColumn,
  type RelationColumnSide,
} from "./relationColumns";
import ExtFieldCell from "./ExtFieldCell";
import {
  extensionFieldHasText,
  extensionFieldText,
  useExtensionFieldTypes,
} from "@/lib/extensionHost";
import { displayColumns } from "@/components/grid/displayColumns";
import {
  buildInventoryFilterVocabulary,
  isPartOfFilterModel,
  markDisplayFilterModel,
  readStoredFilterModel,
  storableFilterModel,
  translateStoredFilterModel,
} from "./filterModelDisplay";
import OriginCell from "@/components/OriginCell";
import { compareLifecyclePhases } from "@/lib/lifecyclePhases";
import LinkifiedText from "@/components/LinkifiedText";
import TruncatedText from "@/components/grid/TruncatedText";
import { titleWhenTruncated } from "@/components/grid/truncatedTitle";
import MuiLink from "@mui/material/Link";
import { isLinkableHref } from "@/lib/linkify";
import { PercentBar, percentValue } from "@/components/PercentBar";

/**
 * A `percentage` attribute column: the same bar card detail draws, and the
 * export carries the caption it is labelled with. Shared by the single-type
 * and common-fields branches below so the two cannot drift.
 *
 * It filters as a NUMBER, on the figure the caption shows: "equals 33" finds
 * the cell reading 33%, and greater / less than work. (A text filter over the
 * stored value could not match a rounded caption.)
 */
export function percentageColumn(fieldKey: string) {
  return {
    filter: "agNumberColumnFilter" as const,
    filterValueGetter: (p: { data?: Card }) => {
      const raw = (p.data?.attributes || {})[fieldKey];
      return raw === null || raw === undefined || raw === "" ? null : percentValue(Number(raw));
    },
    valueFormatter: (p: { value?: unknown }) =>
      p.value === null || p.value === undefined || p.value === ""
        ? ""
        : `${percentValue(Number(p.value))}%`,
    cellRenderer: (p: { value: unknown }) =>
      p.value === null || p.value === undefined || p.value === "" ? null : (
        <PercentBar value={Number(p.value)} width={72} height={6} />
      ),
  };
}

/**
 * A free-text column (`description`, a `text` / `multiline_text` attribute)
 * renders through the same linkifier card detail uses, so an address pasted
 * into a description is a link in the grid too. The value stays a plain
 * string — no `valueFormatter` needed, the export reads the raw text. A
 * `url`-typed value is one whole link when it passes the scheme allowlist
 * (mailto included), else plain text. Both sit in a `TruncatedText`, so a
 * value the column cuts short shows in full on hover (#1514).
 */
const linkifiedCell = {
  cellRenderer: (p: { value?: unknown }) =>
    p.value === null || p.value === undefined || p.value === "" ? null : (
      <TruncatedText text={String(p.value)}>
        <LinkifiedText text={String(p.value)} />
      </TruncatedText>
    ),
} as const;
const urlCell = {
  cellRenderer: (p: { value?: unknown }) => {
    if (p.value === null || p.value === undefined || p.value === "") return null;
    const href = String(p.value);
    if (!isLinkableHref(href)) return <TruncatedText text={href} />;
    return (
      <TruncatedText text={href}>
        <MuiLink
          href={href.trim()}
          target="_blank"
          rel="noopener noreferrer"
          underline="hover"
          onClick={(e) => {
            e.stopPropagation();
            // Second click of a double-click: edit the cell, don't open a
            // second tab (same rule as LinkifiedText).
            if (e.detail > 1) e.preventDefault();
          }}
        >
          {href}
        </MuiLink>
      </TruncatedText>
    );
  },
} as const;
const isFreeTextField = (type: string) => type === "text" || type === "multiline_text";

/**
 * The text an `ext.*` attribute cell stands for: the extension's own
 * `fieldTypes[].text` (UI SDK 1.43) — or, when that throws or returns no
 * string, the stored value as `ExtFieldCell` prints it without the extension.
 */
function extColumnText(field: FieldDef, value: unknown): string {
  const text = extensionFieldText(field, value);
  if (text !== null) return text;
  return value === null || value === undefined ? "" : String(value);
}

/**
 * The `valueFormatter` of an `ext.*` attribute column — only when its field
 * type supplies `text`. As the formatter it is what the column's filter, sort
 * and Excel export read (`displayColumns`); without `text` the column keeps no
 * formatter, so it filters, sorts and exports its stored value with AG Grid's
 * own inferred filter, exactly as before `text` existed.
 */
function extColumnFormatter(field: FieldDef): {
  valueFormatter?: (p: { value?: unknown }) => string;
} {
  return extensionFieldHasText(field)
    ? { valueFormatter: (p: { value?: unknown }) => extColumnText(field, p.value) }
    : {};
}
import { useMetamodel } from "@/hooks/useMetamodel";
import { readableCardTypes } from "@/hooks/useReadableCardTypes";
import { canCreateAnyCardType, hasTypePermission } from "@/components/RequirePermission";
import { useCardSearch } from "@/hooks/useCardSearch";
import { useTypeLabel, useTypeDescription, useRelationLabel, useFieldLabel, useOptionLabel, useSubtypeLabel } from "@/hooks/useResolveLabel";
import { useMissingRequiredName } from "@/hooks/useRequiredBuiltinName";
import { isWriteLockedField, useFieldHelp } from "@/features/cards/sections/cardDetailUtils";
import { OptionChip } from "@/components/OptionChip";
import { readableTextColor } from "@/lib/color";
import { booleanOption, facetOptions, facetValues, isGroupableField } from "@/lib/fieldFacets";
import { orderByOptions } from "@/lib/optionOrder";
import { parseApprovalBlock } from "@/lib/approvalBlock";
import { useAuth } from "@/hooks/useAuth";
import { useThemeMode } from "@/hooks/useThemeMode";
import { useIsRtl } from "@/hooks/useIsRtl";
import { useDateFormat } from "@/hooks/useDateFormat";
import { useCurrency } from "@/hooks/useCurrency";
import { useCalculatedFields } from "@/hooks/useCalculatedFields";
import { FieldEditor } from "@/features/cards/sections/cardDetailUtils";
import RelationAttributesEditor, {
  hasEditableRelationAttributes,
  type RelationAttributes,
} from "@/features/cards/sections/RelationAttributesEditor";
import { useAbortableEffect, useLatestRequest } from "@/hooks/useLatestRequest";
import { useApiQuery } from "@/hooks/useApiQuery";
import {
  buildStakeholderFacets,
  hasStakeholderPicks,
  sanitizeStakeholderFilters,
  type StakeholderHolders,
} from "@/lib/stakeholderFilters";
import {
  matchesInventoryStakeholders,
  parseRolesByType,
  roleKeysByType,
  stakeholderHolders,
  stakeholderTypesInPlay,
  unionStakeholderRoles,
  type RolesByType,
  type UnionStakeholderRole,
} from "@/features/inventory/stakeholderColumns";
import { EOL_STATUS_COLORS, EOL_STATUS_LABEL_KEYS } from "@/lib/eol";
import { eolProductLabel } from "@/lib/eolCustom";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { api, ApiError, isAbortError } from "@/api/client";
import { sideKey } from "@/lib/relationSort";
import { buildRelationIndex } from "./relationIndex";
import { APPROVAL_STATUS_COLORS, STATUS_CHIP_COLORS, STATUS_COLORS } from "@/theme/tokens";
import TagPicker from "@/components/TagPicker";
import { storedColumnState, useColumnFreeze } from "@/components/grid/useColumnFreeze";
import { useColumnOrder } from "@/components/grid/useColumnOrder";
import { colIdOf, isInternalColId, isOrderableColumn } from "@/components/grid/columnOrder";
import {
  layoutWithExplicitWidths,
  sanitizeWidths,
  widthsFromLayout,
} from "@/components/grid/columnWidths";
import type { ColumnWidths } from "@/components/grid/columnWidths";
import { isUserResize, useColumnWidths } from "@/components/grid/useColumnWidths";
import type { ColumnOrderItem } from "@/components/grid/ColumnOrderSection";
import {
  useCellContextMenu,
  MAX_SPLIT_VALUES,
  type CellMenuContext,
  type CellPickTarget,
  type CellSplitValue,
} from "@/components/grid/useCellContextMenu";
import { useFacetColumnSync } from "@/components/grid/useFacetColumnSync";
import type { FacetBinding } from "@/components/grid/facetColumnSync";
import { useDragFill } from "@/components/grid/useDragFill";
import type {
  FillFailure,
  FillOutcome,
  FillRequest,
} from "@/components/grid/useDragFill";
import { cloneFillValue, runWithConcurrency } from "@/components/grid/dragFill";
import TagsCellEditor from "@/features/inventory/TagsCellEditor";
import MultiSelectCellEditor from "@/features/inventory/MultiSelectCellEditor";
import ParentCellEditor from "@/features/inventory/ParentCellEditor";
import StakeholdersCellEditor from "@/features/inventory/StakeholdersCellEditor";
import type { StakeholderRolesState } from "@/features/inventory/InventoryStakeholderFacet";
import type { ActiveQuery, Bookmark, Card, CardQueryMatchCell, CardQueryMatchesRequest, CardQueryMatchesResponse, CardQuerySet, QueryDraft, CardListResponse, EolCardStatus, EolCardStatusResponse, CardType, ColumnLayoutItem, FieldDef, FieldOption, RelatedCardRef, Relation, RelationType, StakeholderRef, StakeholderRoleOption, TagGroup, TagRef } from "@/types";
import { gridThemeDark, gridThemeLight } from "@/lib/agGridSetup";

const DEFAULT_SIDEBAR_WIDTH = 300;

/** Display names for one role's stakeholder refs, joined — used for
 * sorting and (together with emails) column filtering, matching the chips
 * the user sees. */
function stakeholdersToText(refs?: StakeholderRef[]): string {
  return (refs || [])
    .map((s) => s.user_display_name || s.user_email || s.user_id)
    .join("; ");
}

/** Emails for one role's stakeholder refs, joined — the export/copy value
 * (valueFormatter). Emails are the only unambiguous user reference, so the
 * current-view export and clipboard carry them, mirroring the full-workbook
 * `stakeholder:<role>` cells and LeanIX's subscriptions columns. */
function stakeholdersToEmails(refs?: StakeholderRef[]): string {
  return (refs || [])
    .map((s) => s.user_email || s.user_display_name || s.user_id)
    .join("; ");
}

/** The phase a card is currently in, as a key ("active", "plan", …), or "".
 *
 * Delegates to `getCurrentPhase` — the very function `LifecycleBadge` renders
 * from — so the sidebar's Lifecycle filter, the grid's Lifecycle column and the
 * badge in that column can never disagree. There used to be two hand-rolled
 * copies of the phase walk here (this one and an inline `valueGetter`), both
 * missing the badge's "a plan date in the future still counts as Plan" rule: a
 * card planned for next year showed a Plan chip but filtered as "(empty)" and
 * exported a blank cell. */
function getLifecyclePhase(card: Card): string {
  return getCurrentPhase(card.lifecycle as Record<string, string> | undefined) ?? "";
}

/**
 * Shared styling for the action buttons in the selection bar.
 *
 * Those buttons sit on a `primary.main` (blue) bar and carry their own text
 * colour on a `background.paper` chip. The hover state must therefore be an
 * *opaque* colour: `action.selected` is a translucent overlay, so it let the
 * blue bar show through and the button's own coloured text lost contrast —
 * most visibly on Mass Edit, whose blue text ended up on a blue background.
 * Deriving the hover shade from the real paper colour keeps the same
 * text-contrast relationship as the resting state, in light and dark alike.
 */
const SELECTION_BAR_BUTTON_SX = {
  bgcolor: "background.paper",
  textTransform: "none",
  whiteSpace: "nowrap",
  "&:hover": {
    bgcolor: (theme: Theme) =>
      theme.palette.mode === "dark"
        ? lighten(theme.palette.background.paper, 0.12)
        : darken(theme.palette.background.paper, 0.08),
  },
} as const;

/**
 * Pre-compute the breadcrumb path *up to* each card's parent (i.e. excluding
 * the card's own name) from raw card data. Reads names and parent_ids once
 * into plain-string maps, then builds each path by walking the parent chain.
 * Returns a Map<id, parentPath> where root cards map to an empty string.
 */
function buildParentPaths(items: Card[]): Map<string, string> {
  const names = new Map<string, string>();
  const parents = new Map<string, string>();
  for (const card of items) {
    names.set(card.id, card.name);
    if (card.parent_id) parents.set(card.id, card.parent_id);
  }

  // `fullCache` holds "Ancestor / Parent / Self"; we derive the parent-only
  // breadcrumb by stripping the leaf segment when reading.
  const fullCache = new Map<string, string>();
  function resolveFull(id: string, seen: Set<string>): string {
    const cached = fullCache.get(id);
    if (cached !== undefined) return cached;
    const name = names.get(id) ?? "";
    const parentId = parents.get(id);
    if (!parentId || !names.has(parentId) || seen.has(parentId)) {
      fullCache.set(id, name);
      return name;
    }
    seen.add(id);
    const parentPath = resolveFull(parentId, seen);
    const path = parentPath ? parentPath + " / " + name : name;
    fullCache.set(id, path);
    return path;
  }

  const parentOnly = new Map<string, string>();
  for (const card of items) {
    const parentId = parents.get(card.id);
    if (!parentId) {
      parentOnly.set(card.id, "");
      continue;
    }
    parentOnly.set(card.id, resolveFull(parentId, new Set([card.id])));
  }
  return parentOnly;
}

/**
 * Index the loaded rows by id, so the Parent column can resolve a `parent_id`
 * to a display name. Parents outside the loaded page resolve to an empty
 * label — the inventory pages at 10 000 rows, so in practice the parent of a
 * same-typed card is always present.
 *
 * The Parent column deliberately keeps the raw `parent_id` as its *cell
 * value* and resolves the name only at render time. An earlier version had
 * `valueGetter` return a `{id, name}` object out of a `data`-keyed memo while
 * `valueSetter` mutated the row in place: the array reference never changed,
 * so the memo never recomputed, and AG Grid's post-setter re-read handed
 * `onCellValueChanged` the stale value. The move then "applied" the parent the
 * card already had. Keeping the value primitive makes getter and setter
 * consistent by construction.
 */
function buildCardIndex(items: Card[]): Map<string, Card> {
  return new Map(items.map((card) => [card.id, card]));
}

/**
 * Map each card to itself plus every descendant, so the parent picker can hide
 * the choices that would obviously cycle. The server rejects cycles regardless
 * (it is the only place that can see the full tree), but excluding them here
 * avoids offering a choice that is guaranteed to fail.
 */
function buildDescendantIndex(items: Card[]): Map<string, string[]> {
  const childrenOf = new Map<string, string[]>();
  for (const card of items) {
    if (!card.parent_id) continue;
    const siblings = childrenOf.get(card.parent_id);
    if (siblings) siblings.push(card.id);
    else childrenOf.set(card.parent_id, [card.id]);
  }

  const index = new Map<string, string[]>();
  for (const card of items) {
    const collected: string[] = [card.id];
    // Iterative walk with a seen-set: a pre-existing cycle in the data must
    // not hang the grid.
    const seen = new Set<string>([card.id]);
    for (let i = 0; i < collected.length; i++) {
      for (const childId of childrenOf.get(collected[i]) ?? []) {
        if (seen.has(childId)) continue;
        seen.add(childId);
        collected.push(childId);
      }
    }
    index.set(card.id, collected);
  }
  return index;
}


/** An inventory grid row: a card, or a member clone marked as group header. */
type InventoryRow = GroupedRow<Card>;

/** Indentation per tree level in the Name cell, and the chevron slot width. */
const TREE_INDENT_PX = 20;

/**
 * The tree-layer (Group by › Parent) frame around a Name cell: indentation,
 * a chevron on parents (an empty slot on leaves so names align), and — on a
 * root whose parent is shown elsewhere or not at all — the muted chain of its
 * missing ancestors before its own name. Names are resolved here, at render
 * time, from the ids the tree layout stored.
 */
function TreeNameFrame({
  id,
  name,
  info,
  nameOf,
  onToggle,
  children,
}: {
  id: string;
  name: string;
  info: TreeInfo;
  nameOf: (id: string) => string | undefined;
  onToggle?: (id: string) => void;
  children: React.ReactNode;
}) {
  const { t } = useTranslation("common");
  const isRtl = useIsRtl();
  const crumbParts = [
    ...(info.crumbTruncated ? ["…"] : []),
    ...info.crumbIds.map((cid) => nameOf(cid) ?? "…"),
  ];
  return (
    <Box
      // Inline, not `sx.pl`: inside AG Grid's own `direction: rtl` the RTL
      // stylis plugin would flip a logical padding a second time.
      style={{ paddingInlineStart: info.depth * TREE_INDENT_PX }}
      sx={{ display: "flex", alignItems: "center", gap: 0.5, width: "100%", minWidth: 0 }}
    >
      <Box
        sx={{
          width: TREE_INDENT_PX,
          flexShrink: 0,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        {info.hasChildren && (
          <IconButton
            size="small"
            data-tree-toggle="true"
            aria-expanded={!info.collapsed}
            aria-label={t(info.collapsed ? "groupBy.showChildren" : "groupBy.hideChildren", {
              name,
            })}
            onClick={(e) => {
              // The row's own click listener is native and fires first; it
              // skips `[data-tree-toggle]` targets. These keep the click off
              // the sibling link and any React ancestor.
              e.stopPropagation();
              e.preventDefault();
              onToggle?.(id);
            }}
            sx={{ p: 0 }}
          >
            <MaterialSymbol
              icon="expand_more"
              size={18}
              style={{
                transform: info.collapsed ? `rotate(${isRtl ? 90 : -90}deg)` : undefined,
                transition: "transform 0.15s",
              }}
            />
          </IconButton>
        )}
      </Box>
      {crumbParts.length > 0 && (
        <Typography
          variant="body2"
          color="text.secondary"
          noWrap
          // The whole chain on hover, only when the column cuts it.
          onMouseEnter={titleWhenTruncated(crumbParts.join(" / "))}
          sx={{ maxWidth: "50%", flexShrink: 1, minWidth: 0 }}
        >
          {`${crumbParts.join(" / ")} / `}
        </Typography>
      )}
      <Box sx={{ flex: 1, minWidth: 0, display: "flex", alignItems: "center" }}>{children}</Box>
    </Box>
  );
}

/**
 * The refusal code of a `GET /cards?query=` the server will not evaluate for
 * this reader, or null for any other failure: a 403 `eol_view_required` (the
 * query filters on end-of-life status, which the reader's role cannot see).
 */
function queryRefusalCode(err: unknown): string | null {
  const { status, detail } = (err ?? {}) as { status?: unknown; detail?: unknown };
  return status === 403 && detail === "eol_view_required" ? detail : null;
}

/** URL params of the Stakeholders facet: `stakeholder_<roleKey>=<userId>`,
 * repeatable, `__empty__` for "nobody holds the role". Input-only, like
 * `attr_` / `rel_`. */
const STAKEHOLDER_PARAM_PREFIX = "stakeholder_";

/** The Stakeholders facet a deep link carries. */
function stakeholderFiltersFromParams(searchParams: URLSearchParams) {
  const raw: Record<string, string[]> = {};
  for (const key of new Set(searchParams.keys())) {
    if (!key.startsWith(STAKEHOLDER_PARAM_PREFIX)) continue;
    const role = key.slice(STAKEHOLDER_PARAM_PREFIX.length);
    // Repeated values count once: `stakeholder_x=u1&stakeholder_x=u1` is one pick.
    if (role) raw[role] = [...new Set(searchParams.getAll(key).filter(Boolean))];
  }
  return sanitizeStakeholderFilters(raw);
}

/** True when the URL carries filter state (a deep-link) — it then wins over
 * the persisted prefs for both the sidebar filters and the group-by axis. A
 * `view=<saved view id>` link counts: the view replaces the persisted state. */
function urlHasFilterParams(searchParams: URLSearchParams): boolean {
  return (
    searchParams.has("view") ||
    searchParams.has("type") ||
    searchParams.has("subtype") ||
    searchParams.has("search") ||
    searchParams.has("approval_status") ||
    searchParams.has("show_archived") ||
    searchParams.has("mine") ||
    searchParams.has("tag") ||
    searchParams.has("dq") ||
    searchParams.has("orphaned") ||
    searchParams.has("stale") ||
    searchParams.has("eol") ||
    searchParams.has("link") ||
    searchParams.has("created_via") ||
    Array.from(searchParams.keys()).some(
      (k) => k.startsWith("attr_") || k.startsWith("rel_") || k.startsWith(STAKEHOLDER_PARAM_PREFIX),
    )
  );
}

/**
 * The read-only face of a cell naming cards (a relation column outside grid
 * edit, a matched-cards column): the type's icon, then the names on one
 * ellipsised line, `title` as the native tooltip (else the text, on hover only
 * when the column cuts it). An empty cell is blank, or a faint "…" while its
 * data is still loading (an empty cell would read as "none").
 */
function readOnlyNamesCell({
  type,
  text,
  title,
  pending,
  pendingTitle,
}: {
  type: CardType | undefined;
  text: string;
  title?: string;
  pending: boolean;
  pendingTitle: string;
}): ReactNode {
  if (!text) {
    if (!pending) return "";
    return (
      <span style={{ opacity: 0.5 }} title={pendingTitle}>
        …
      </span>
    );
  }
  return (
    <Box
      sx={{
        display: "flex",
        alignItems: "center",
        gap: 0.5,
        // The cell is a plain block: without the height the names sit at its top.
        height: "100%",
        overflow: "hidden",
      }}
    >
      {type && <MaterialSymbol icon={type.icon} size={14} color={type.color} />}
      <Typography
        variant="body2"
        sx={{ fontSize: 13, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}
        // A caller's title says more than the cell shows: always on. Without
        // one, the names show on hover only when the column cuts them.
        title={title}
        onMouseEnter={title === undefined ? titleWhenTruncated(text) : undefined}
      >
        {text}
      </Typography>
    </Box>
  );
}

/** Matched-cards keys and the query they were switched on for (see `viaKeys`). */
interface ViaSelection {
  query: CardQuerySet | null;
  keys: string[];
}
const NO_VIA_SELECTION: ViaSelection = { query: null, keys: [] };
const NO_KEYS: string[] = [];

/** How many chips a multi-valued cell shows before collapsing into "+N". */
const CHIP_CELL_MAX = 3;

/**
 * The cards a right-clicked cell names, offered as the context menu's Preview
 * action:
 *
 *   core_name    → the row's own card
 *   core_parent  → its immediate parent
 *   rel_<side>   → every related card behind the cell (one relation-type side)
 *   via:<node>   → the matched cards the cell lists (a query view's step)
 *
 * Every other column names none: `core_path` is a joined ancestor chain rather
 * than one card, and the stakeholder columns name *users*.
 *
 * Related cards come back in the same order and with the same cap the cell
 * text and the menu's per-value filter stage use, so the three can't disagree
 * about which cards a cell holds. Deduplication is by **id**, so two related
 * cards that happen to share a name yield two identically labelled items —
 * they are two different cards, and dropping one would preview an arbitrary
 * pick. Exported for tests.
 */
export function inventoryPreviewTargets(
  ctx: CellMenuContext<InventoryRow>,
  deps: {
    /** The grid's relation columns; a `rel_` id outside them names no card. */
    relationSides: RelationColumnSide[];
    /** The cards on one relation-type side (`sideKey`) of a card. */
    relatedRefsOnSide: (cardId: string | undefined, sideKey: string) => RelatedCardRef[];
    /** Metamodel lookup — a row wears its card type's icon and colour. */
    typeGlyph: (typeKey: string) => { icon?: string; color?: string };
    locale: string;
    /** A matched-cards cell and its step's card type, or null when the row has none. */
    viaCellOf?: (cardId: string, key: string) => { cell: CardQueryMatchCell; typeKey: string } | null;
  },
): CellPickTarget[] {
  const card = ctx.data;
  if (!card?.id) return [];
  const target = (key: string, label: string, typeKey: string): CellPickTarget => ({
    key,
    label,
    ...deps.typeGlyph(typeKey),
  });

  if (ctx.colId === "core_name") {
    return [target(card.id, card.name, card.type)];
  }
  if (ctx.colId === "core_parent") {
    // The column's valueFormatter already resolved the parent to a name, so
    // displayValue is the label. A parent outside the loaded page resolves to
    // "" — offer nothing rather than a nameless item. A hierarchy parent is
    // always the same card type as its child.
    if (!card.parent_id || !ctx.displayValue) return [];
    return [target(card.parent_id, ctx.displayValue, card.type)];
  }
  const side = relationSideOfColumn(ctx.colId, deps.relationSides);
  if (side) {
    const seen = new Set<string>();
    const unique: RelatedCardRef[] = [];
    for (const ref of deps.relatedRefsOnSide(card.id, side.sideKey)) {
      if (seen.has(ref.id)) continue;
      seen.add(ref.id);
      unique.push(ref);
    }
    return unique
      .sort((a, b) => a.name.localeCompare(b.name, deps.locale, { sensitivity: "base" }))
      .slice(0, MAX_SPLIT_VALUES)
      .map((ref) => target(ref.id, ref.name, ref.type || side.otherTypeKey));
  }
  if (isViaColumnId(ctx.colId)) {
    // Already distinct and in the cell's order (by name, then id).
    const found = deps.viaCellOf?.(card.id, ctx.colId.slice(VIA_COLUMN_PREFIX.length));
    if (!found) return [];
    return found.cell.cards
      .slice(0, MAX_SPLIT_VALUES)
      .map((c) => target(c.id, c.name, found.typeKey));
  }
  return [];
}

/**
 * A multi-valued grid cell, rendered as compact chips with a "+N" overflow.
 *
 * Grid rows are one line tall, so a cell cannot use the full-size chips a form
 * uses — they clip, and a card with six values pushes the row's content out of
 * view. The tags column solved that; multi-select attribute columns rendered
 * their own full-size chips and looked like a different product next to it.
 * One renderer now serves both so they cannot drift again.
 *
 * The cap is visual only: the column's `valueFormatter` still emits every
 * value, so export, the column filter and the cell context menu all see the
 * full list, and the native tooltip surfaces what the "+N" hides.
 */
function ChipListCell({ items }: { items: { key: string; label: string; color?: string }[] }) {
  if (items.length === 0) return null;
  const visible = items.slice(0, CHIP_CELL_MAX);
  const overflow = items.length - visible.length;
  const chipSx = { height: 16, fontSize: 11, "& .MuiChip-label": { px: 0.75 } };
  return (
    <Box
      title={items.map((it) => it.label).join(", ")}
      sx={{
        display: "flex",
        flexWrap: "wrap",
        // Both: the rows of chips are centred in the cell as one block.
        height: "100%",
        alignContent: "center",
        gap: 0.25,
        rowGap: "2px",
        alignItems: "center",
        lineHeight: 1,
      }}
    >
      {visible.map((it) => (
        <Chip
          key={it.key}
          label={it.label}
          size="small"
          sx={{ ...chipSx, ...(it.color ? { bgcolor: it.color, color: "common.white" } : {}) }}
        />
      ))}
      {overflow > 0 && <Chip label={`+${overflow}`} size="small" variant="outlined" sx={chipSx} />}
    </Box>
  );
}

/**
 * A multi-select attribute cell's stored value → chip items.
 *
 * Values are option keys; a key the metamodel no longer declares still renders
 * as its raw text rather than vanishing, so a stale or hand-written value stays
 * visible and fixable. Chips follow the field's option order (`orderByOptions`,
 * #1292), the same order card detail shows them in. Exported for tests.
 */
export function optionChipItems(
  options: FieldOption[] | undefined,
  value: unknown,
  optLabel: (opt: FieldOption) => string,
): { key: string; label: string; color?: string }[] {
  const arr = Array.isArray(value) ? orderByOptions(value, options) : [];
  return arr.map((v) => {
    const opt = options?.find((o) => o.key === v);
    return { key: String(v), label: opt ? optLabel(opt) : String(v), color: opt?.color };
  });
}

/**
 * The value an attribute write should persist: an empty *shape* clears the
 * field, but `false` and `0` are real values a user deliberately chose.
 *
 * The mass-edit path used to write `massEditValue || null`, which wiped a
 * boolean set to false and a number set to 0, and stored an emptied
 * multi-select as `[]` — which the backend's mandatory-field gate reads as
 * empty while its scorer read as filled (#940). Exported for tests.
 */
export function normalizeAttrValue(value: unknown): unknown {
  return valueIsEmpty(value) ? null : value;
}

/**
 * How many fill writes run at once. The browser's own per-host connection cap
 * is around six; going wider just queues in the socket pool while making the
 * progress bar lie about how far along the fill really is.
 */
const FILL_CONCURRENCY = 6;

/**
 * Which columns offer a drag-fill handle in grid-edit mode. Exported for tests.
 *
 * Everything else is gated by AG Grid's own `editable`, which the hook already
 * consults — so the readonly attributes, the Parent column outside a single
 * hierarchical type, and the stakeholder columns without the manage permission
 * need no special case here. Three exclusions are ours:
 *
 *  - **Name** is the card's identity. Copying one name down a column produces
 *    duplicates that the backend rejects on sibling-name uniqueness for every
 *    hierarchical type, so the affordance would be an invitation to fail.
 *  - **Relation columns** are driven by a popover, not an AG Grid editor;
 *    they carry no `editable` and no `field` to write through.
 *  - **Logo** is an identity, and one drag would rewrite the mark on every row
 *    it covered with no per-cell undo — re-uploading two hundred marks by hand
 *    is not a recovery. It is excluded here *by name* rather than left to the
 *    `colDef.field` test below, which it happens to fail today: that is a
 *    property of how the column is built, and an unrelated edit could take it
 *    away silently.
 */
export function isInventoryFillable(colId: string, colDef: { field?: string }): boolean {
  if (colId === "core_name") return false;
  if (colId === LOGO_COLUMN_KEY) return false;
  if (colId.startsWith("rel_")) return false;
  // A query view's matched cards are read-only: what the chain found.
  if (isViaColumnId(colId)) return false;
  // AG Grid's own selection / controls column, and anything with no field to
  // persist through (Path, Data Quality, …).
  if (colId.startsWith("ag-Grid-")) return false;
  return Boolean(colDef.field);
}

/**
 * The value `persistCellValue` should treat as a target row's *current* value
 * during a fill.
 *
 * Tags and stakeholders persist as a diff, and the fill semantic is "make this
 * row's set equal the source's set" — which only comes out right when the diff
 * runs against each target's own set rather than the source's.
 */
export function currentFieldValue(card: Card, field: string): unknown {
  if (field === "tags") return card.tags ?? [];
  if (field.startsWith("stakeholder_")) {
    const role = field.slice("stakeholder_".length);
    return (card.stakeholders ?? []).filter((s) => s.role === role);
  }
  if (field.startsWith("attr_")) return (card.attributes ?? {})[field.slice("attr_".length)];
  if (field === "parent_id") return card.parent_id ?? null;
  if (field === "parent_label") return card.parent_label ?? null;
  return (card as unknown as Record<string, unknown>)[field];
}

/**
 * The label one value of a multi-valued attribute cell shows as: the column's
 * `valueFormatter` run on a one-value array. Null when the column has no
 * formatter function or it gives no text. Exported for tests.
 */
export function oneValueLabel(formatter: unknown, key: unknown): string | null {
  if (typeof formatter !== "function") return null;
  const label: unknown = formatter({ value: [key] });
  return typeof label === "string" && label !== "" ? label : null;
}

/**
 * Split a multi-valued cell into its values for the context menu's per-value
 * filter stage. Separators follow what each column's valueGetter/formatter
 * joins with: tags and multi-select attributes use ", ", relation,
 * stakeholder and matched-cards columns use "; " (a matched-cards cell cut at
 * its first hundred names ends in a "…" value, which names no card). A
 * multi-select attribute cell is told apart by its raw value (an array of
 * option keys); its filter reads the labels it shows, like every column that
 * goes through `displayColumns`, so each value's filter IS its label. Each
 * label comes from its own key through `labelOf` (the page asks the column's
 * own formatter for that one key) — never from splitting the joined cell
 * text, since an option label may itself contain ", " ("Yes, partially").
 * A key `labelOf` has no label for stands for itself.
 * Exported for tests.
 */
export function splitInventoryCellValues(
  ctx: CellMenuContext<InventoryRow>,
  labelOf?: (colId: string, key: unknown) => string | null,
): CellSplitValue[] | null {
  if (ctx.colId.startsWith("attr_")) {
    if (!Array.isArray(ctx.rawValue)) return null;
    return ctx.rawValue.map((key) => {
      const label = labelOf?.(ctx.colId, key) ?? String(key);
      return { label, filter: label };
    });
  }
  const sep =
    ctx.colId === "core_tags"
      ? ", "
      : ctx.colId.startsWith("rel_") ||
          ctx.colId.startsWith("stakeholder_") ||
          isViaColumnId(ctx.colId)
        ? "; "
        : null;
  if (!sep || !ctx.displayValue) return null;
  return ctx.displayValue
    .split(sep)
    .filter((v) => v && !(v === VIA_MORE_MARK && isViaColumnId(ctx.colId)))
    .map((v) => ({ label: v, filter: v }));
}

/**
 * Facet bindings for the cell menu's "Show matching" (see
 * components/grid/useFacetColumnSync). Only columns whose sidebar facet has
 * the SAME semantics as an equals filter are bound:
 *
 *  - not bound: name/reference/path/parent/description/status/metadata (no
 *    facet), tags / relations / stakeholders / multi-select attributes
 *    (multi-valued), and text / number / cost / date attributes — the sidebar
 *    matches those with *contains* / *minimum*, so mirroring an equals cell
 *    into them would silently change what the filter means.
 *
 *  - data quality is bound but `columnFilter: false`: the cell is a score and
 *    the facet is the band containing it, so the facet can mirror the cell
 *    while an equals filter on "85" could not.
 *
 * Two rules every binding here follows:
 *
 *  - the facet value is derived from `ctx.rawValue` (a key), never from
 *    `ctx.filterValue`: a column's filter reads the LABEL it shows;
 *
 *  - every binding is `columnFilter: false`. A mirrored column filter would
 *    now be an equals on that translated label, and a column filter is saved
 *    into views that other people open in their own language — the label
 *    would match nothing for them. The facet holds the key, so it travels.
 *    (The audit and security logs are facet-only for the same reason.)
 *
 * Exported for tests.
 */
export function buildInventoryFacetBindings(
  filtersRef: { current: Filters },
  setFilters: (updater: (prev: Filters) => Filters) => void,
  typeConfig: CardType | undefined,
): Record<string, FacetBinding<InventoryRow>> {
  const asArray = (v: string | string[] | undefined): string[] =>
    Array.isArray(v) ? v : v ? [v] : [];
  /** A raw cell value → facet value, treating blanks as the sidebar's "(empty)". */
  const orEmpty = (ctx: CellMenuContext<InventoryRow>): string =>
    ctx.rawValue === null || ctx.rawValue === undefined || ctx.rawValue === ""
      ? EMPTY_VALUE
      : String(ctx.rawValue);
  const nonBlank = (ctx: CellMenuContext<InventoryRow>): string | null =>
    ctx.rawValue === null || ctx.rawValue === undefined || ctx.rawValue === ""
      ? null
      : String(ctx.rawValue);

  const bindings: Record<string, FacetBinding<InventoryRow>> = {
    core_type: {
      // Facet-only. The type facet is a *server-side* query param, so the
      // fetched rows are already just that type and an equals column filter
      // adds nothing; and selecting a type rebuilds the whole column set
      // (attribute/relation columns are per-type), which re-runs the model
      // restore and would strand the mirrored entry.
      columnFilter: false,
      toFacetValue: nonBlank,
      getValues: () => filtersRef.current.types,
      setValues: (values) =>
        setFilters((prev) => {
          const next = values[0] ?? null;
          if (prev.types.length === (next ? 1 : 0) && (!next || prev.types[0] === next)) {
            return prev;
          }
          // Selecting a type hides the subtype/attribute/relation facets of
          // the previous one — leaving them set would keep filtering by an
          // invisible criterion (issue #686), so reset them exactly as
          // `filtersAfterTypeToggle` does.
          // Stakeholder roles are per type too.
          return {
            ...prev,
            types: next ? [next] : [],
            subtypes: [],
            attributes: {},
            relations: {},
            stakeholders: {},
          };
        }),
    },
    core_subtype: {
      columnFilter: false,
      toFacetValue: orEmpty,
      getValues: () => filtersRef.current.subtypes,
      setValues: (values) => setFilters((prev) => ({ ...prev, subtypes: values })),
    },
    core_lifecycle: {
      columnFilter: false,
      toFacetValue: orEmpty,
      getValues: () => filtersRef.current.lifecyclePhases,
      setValues: (values) => setFilters((prev) => ({ ...prev, lifecyclePhases: values })),
    },
    core_approval_status: {
      // The Approval Status facet has no "(empty)" option — a blank cell
      // falls back to a plain blank column filter.
      columnFilter: false,
      toFacetValue: nonBlank,
      getValues: () => filtersRef.current.approvalStatuses,
      setValues: (values) => setFilters((prev) => ({ ...prev, approvalStatuses: values })),
    },
    core_data_quality: {
      // Facet-only: a mirrored equals filter would narrow the grid to the one
      // exact score while the facet header says "Complete (≥80%)".
      columnFilter: false,
      toFacetValue: (ctx) => {
        const score = Number(ctx.rawValue);
        return Number.isNaN(score) ? null : bandOf(score);
      },
      getValues: () => filtersRef.current.dataQualityBands,
      setValues: (values) =>
        setFilters((prev) => ({
          ...prev,
          dataQualityBands: values.filter(isDataQualityBand),
        })),
    },
  };

  // Attribute columns exist only while a single type is selected — exactly
  // when the sidebar shows that type's Attributes section.
  for (const section of typeConfig?.fields_schema ?? []) {
    for (const field of section.fields) {
      if (field.type !== "single_select" && field.type !== "boolean") continue;
      const colId = `attr_${field.key}`;
      const isBoolean = field.type === "boolean";
      bindings[colId] = {
        columnFilter: false,
        toFacetValue: isBoolean ? nonBlank : orEmpty,
        getValues: () => asArray(filtersRef.current.attributes[field.key]),
        setValues: (values) =>
          setFilters((prev) => {
            const attributes = { ...prev.attributes };
            if (values.length === 0) delete attributes[field.key];
            // Boolean facets are scalar ("true"/"false"); selects are arrays.
            else attributes[field.key] = isBoolean ? values[0] : values;
            return { ...prev, attributes };
          }),
      };
    }
  }

  return bindings;
}

/* ---- localStorage persistence helpers ---- */
const LS_KEY = "turboea_inventory";

interface InventoryPrefs {
  filters?: Filters;
  columns?: string[];
  // AG Grid column layout, captured via getColumnState(). It owns **sort
  // only** — visibility flows from `columns` → `selectedColumns`, freezing
  // from `frozenColumns`, order from `columnOrder` and width from
  // `columnWidths`, all via colDefs. Its widths still ride into saved views
  // (`layoutWithExplicitWidths`).
  columnState?: ColumnLayoutItem[];
  // colId order. Owned separately from `columnState` for the same reason
  // `frozenColumns` is: the layout's restore stops re-applying the moment the
  // user first rearranges a column, which is not a window an order can depend
  // on. A colDef carries its position from the first render it appears in.
  columnOrder?: string[];
  // Frozen colIds. Owned separately from `columnState` because the layout's
  // restore only runs until the user first rearranges a column, which is not
  // a window a freeze can depend on.
  frozenColumns?: string[];
  // colId → px for every column the user resized (drag or double-click
  // auto-size). Owned separately from `columnState` for the same reason: AG
  // Grid re-applies a colDef's `width` / `flex` on every columnDefs rebuild,
  // which the layout's restore no longer covers after the first drag (#1514).
  columnWidths?: ColumnWidths;
  // AG Grid column-filter model (api.getFilterModel()), a layer separate from
  // `filters` (the sidebar filters). Persisted so column filters survive reload.
  columnFilterModel?: Record<string, unknown>;
  sortModel?: { colId: string; sort: string }[];
  // Set to true after the one-time migration that surfaces the previously
  // always-on Tags column in users' saved column selection. Without this
  // flag, existing users would suddenly stop seeing the Tags column once
  // it became togglable.
  coreTagsMerged?: boolean;
  // Active group-by axis in wire format ("subtype" | "lifecycle" |
  // "approval_status" | "attr_<fieldKey>"), or null for no grouping.
  groupBy?: string | null;
  // "Parent" in the Group by menu (the parent/child tree layer).
  groupTree?: boolean;
  // The tree level chosen with the level stepper (1 = every parent
  // collapsed); null or absent = fully open.
  groupTreeLevel?: number | null;
  // The query view in force (an MCP-authored multi-hop query, sent to the
  // server as `GET /cards?query=`), or null / absent for none.
  activeQuery?: ActiveQuery | null;
  // The query view's lines folded into its title row (the strip above the
  // grid). Absent = expanded.
  queryStripCollapsed?: boolean;
}

/** Whether the persisted prefs fold the query strip: only a stored `true`
 * does — anything else (absent, a hand-edited string) leaves it expanded. */
export function queryStripCollapsedFromPrefs(saved: InventoryPrefs | null): boolean {
  return saved?.queryStripCollapsed === true;
}

/** The grid's floor height (px). Below it the page column scrolls instead,
 * so a tall query strip on a short screen can never squeeze the grid away. */
const GRID_MIN_HEIGHT = 240;

/** The sidebar filters persisted in the prefs, field by field with a default
 * for each (prefs written before a facet existed carry none), or the empty
 * filters when nothing is persisted. */
function filtersFromPrefs(saved: InventoryPrefs | null): Filters {
  const f = saved?.filters;
  return {
    types: f?.types || [],
    search: f?.search || "",
    subtypes: f?.subtypes || [],
    lifecyclePhases: f?.lifecyclePhases || [],
    // Prefs written before bands existed carry a `dataQualityMin`.
    dataQualityBands: normalizeDataQualityFilter(f),
    approvalStatuses: f?.approvalStatuses || [],
    showArchived: f?.showArchived || false,
    attributes: f?.attributes || {},
    relations: f?.relations || {},
    tagIds: f?.tagIds || [],
    mineScope: f?.mineScope ?? null,
    orphanedOnly: f?.orphanedOnly || false,
    staleOnly: f?.staleOnly || false,
    eolStatuses: f?.eolStatuses || [],
    linkTypes: f?.linkTypes || [],
    origins: f?.origins || [],
    stakeholders: sanitizeStakeholderFilters(f?.stakeholders),
  };
}

function loadPrefs(): InventoryPrefs | null {
  try {
    const raw = localStorage.getItem(LS_KEY);
    return raw ? (JSON.parse(raw) as InventoryPrefs) : null;
  } catch {
    return null;
  }
}

function savePrefs(prefs: InventoryPrefs) {
  try {
    localStorage.setItem(LS_KEY, JSON.stringify(prefs));
  } catch {
    // ignore quota errors
  }
}

export default function InventoryPage() {
  const { t, i18n } = useTranslation(["inventory", "common"]);
  // EOL status labels belong to the EOL report; the grid borrows them rather
  // than keeping a second copy that can drift.
  const { t: tReports } = useTranslation("reports");
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { formatDate, formatDateTime } = useDateFormat();
  // Text for the Created via / Modified via columns (filtering, export); the
  // cell renders `OriginCell`: a chip for a marked channel, this text otherwise.
  const originLabel = useCallback(
    (value?: string | null) => (value ? t(`common:origin.${value}`) : ""),
    [t],
  );
  const { types, relationTypes } = useMetamodel();
  const typeLabel = useTypeLabel();
  const relLabel = useRelationLabel();
  const fieldLabel = useFieldLabel();
  const missingRequiredName = useMissingRequiredName();
  // Read-mode help reaches the grid as AG Grid's native header tooltip.
  const fieldHelp = useFieldHelp();
  const roleDescription = useTypeDescription();
  const optLabel = useOptionLabel();
  const stLabel = useSubtypeLabel();
  const { user } = useAuth();
  // The types this user may browse. The metamodel stays complete (a card held
  // through a stakeholder role can be of a type they cannot browse), but the
  // type filter, the relation columns and mass-edit only offer these.
  const readableTypes = useMemo(() => readableCardTypes(types, user), [types, user]);
  const { mode } = useThemeMode();
  const isRtl = useIsRtl();
  const canArchive = !!(user?.permissions?.["*"] || user?.permissions?.["inventory.archive"]);
  const canDelete = !!(user?.permissions?.["*"] || user?.permissions?.["inventory.delete"]);
  const canShareBookmarks = !!(user?.permissions?.["*"] || user?.permissions?.["bookmarks.share"]);
  const canOdataBookmarks = !!(user?.permissions?.["*"] || user?.permissions?.["bookmarks.odata"]);
  const canManageBookmarks = !!(user?.permissions?.["*"] || user?.permissions?.["bookmarks.manage"]);
  const canViewCostsGlobally = !!(user?.permissions?.["*"] || user?.permissions?.["costs.view"]);
  const canManageStakeholders = !!(user?.permissions?.["*"] || user?.permissions?.["stakeholders.manage"]);
  const { symbol: currencySymbol } = useCurrency();
  const gridRef = useRef<AgGridReact>(null);
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down("md"));
  const [filterDrawerOpen, setFilterDrawerOpen] = useState(false);
  // Whether any AG Grid column filter is active (drives the "Clear filters"
  // toolbar button). This is the grid's own filter model — a layer separate
  // from the sidebar `filters` state below. Seeded from persisted prefs so the
  // button shows immediately on reload.
  const [hasColumnFilters, setHasColumnFilters] = useState(
    () => Object.keys(loadPrefs()?.columnFilterModel ?? {}).length > 0,
  );
  // Rows displayed after AG Grid column filtering — drives the item-count pill
  // so it reflects the column filters, not just the sidebar-filtered set.
  // Null until the grid's first model update; falls back to filteredData.length.
  const [displayedRowCount, setDisplayedRowCount] = useState<number | null>(null);

  // Sidebar state
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [sidebarWidth, setSidebarWidth] = useState(DEFAULT_SIDEBAR_WIDTH);

  // Load persisted prefs once on mount
  const savedPrefsRef = useRef(loadPrefs());

  const [filters, setFilters] = useState<Filters>(() => {
    // URL params take precedence over localStorage
    if (urlHasFilterParams(searchParams)) {
      // attr_/rel_ params may repeat (a report carrying multi-value filters):
      // one value stays scalar for attr_ (the select-normalization effect
      // below promotes it once the field types are known), several land as
      // an array. rel_<relTypeKey>=<related card name> is name-based to
      // match the sidebar's relation filter values.
      const attributes: Record<string, string | string[]> = {};
      const relations: Record<string, string[]> = {};
      for (const key of new Set(searchParams.keys())) {
        if (key.startsWith("attr_")) {
          const values = searchParams.getAll(key);
          attributes[key.slice(5)] = values.length > 1 ? values : values[0];
        } else if (key.startsWith("rel_")) {
          relations[key.slice(4)] = searchParams.getAll(key);
        }
      }
      return {
        types: searchParams.get("type") ? [searchParams.get("type")!] : [],
        search: searchParams.get("search") || "",
        // Repeatable, like the sidebar's subtype filter (client-side over the
        // fetched page — GET /cards has no subtype param).
        subtypes: searchParams.getAll("subtype"),
        lifecyclePhases: [],
        dataQualityBands: searchParams.getAll("dq").filter(isDataQualityBand),
        approvalStatuses: searchParams.get("approval_status") ? [searchParams.get("approval_status")!] : [],
        showArchived: searchParams.get("show_archived") === "true",
        attributes,
        relations,
        tagIds: searchParams.getAll("tag"),
        mineScope: searchParams.get("mine") === "stakeholder" ? "stakeholder" : null,
        orphanedOnly: searchParams.get("orphaned") === "true",
        staleOnly: searchParams.get("stale") === "true",
        eolStatuses: searchParams.getAll("eol"),
        linkTypes: searchParams.getAll("link"),
        // Repeatable, like the sidebar's Origin facet (`created_via=mcp`).
        origins: searchParams.getAll("created_via"),
        stakeholders: stakeholderFiltersFromParams(searchParams),
      };
    }

    // Fall back to localStorage
    return filtersFromPrefs(savedPrefsRef.current);
  });
  // Current filters, readable from the facet bindings' stable callbacks
  // without rebuilding them on every filter change.
  const filtersRef = useRef(filters);
  filtersRef.current = filters;

  // The query view in force: its MCP query goes to the server with every
  // card request, ANDed with the facets. Restored from prefs like the
  // filters, unless the URL carries its own filter state.
  const [activeQuery, setActiveQuery] = useState<ActiveQuery | null>(() =>
    urlHasFilterParams(searchParams) ? null : (savedPrefsRef.current?.activeQuery ?? null),
  );
  // The query strip's lines folded into its title row; a preference that
  // outlives the view, so the next view opens folded too.
  const [queryStripCollapsed, setQueryStripCollapsed] = useState<boolean>(() =>
    queryStripCollapsedFromPrefs(savedPrefsRef.current),
  );
  // The view a `?view=` link applied, so the sidebar highlights it.
  const [deepLinkedViewId, setDeepLinkedViewId] = useState<string | null>(null);
  // True while the view the page opens on is still being resolved against
  // `GET /bookmarks` — a `?view=` link, or a persisted query view that may
  // have been deleted or re-saved since. No card request goes out until then,
  // so neither the whole inventory nor a stale query is ever fetched.
  const [viewPending, setViewPending] = useState<boolean>(
    () =>
      searchParams.has("view") ||
      (!urlHasFilterParams(searchParams) && !!savedPrefsRef.current?.activeQuery),
  );
  // The query view being built or edited in the path strip (never persisted:
  // a reload drops an unsaved draft), with its save state.
  const [queryDraft, setQueryDraft] = useState<QueryDraft | null>(null);
  const [draftSaving, setDraftSaving] = useState(false);
  const [draftError, setDraftError] = useState<string | null>(null);
  // "New query view" over active filters asks first: it clears them.
  const [startConfirmOpen, setStartConfirmOpen] = useState(false);
  // What a new draft cleared (the sidebar facets and the grid's column
  // filters), put back by its Cancel. Dropped, unrestored, whenever the draft
  // ends any other way: saved, or replaced by a `?view=` link.
  const draftRestoreRef = useRef<{
    filters: Filters;
    columnFilterModel: Record<string, unknown>;
  } | null>(null);
  useEffect(() => {
    if (!queryDraft) draftRestoreRef.current = null;
  }, [queryDraft]);
  // A new draft's query handed to the sidebar, whose save dialog names it.
  const [pendingSave, setPendingSave] = useState<CardQuerySet | null>(null);
  // Bumped after the page saved a view itself, so the sidebar reloads its list.
  const [bookmarksRevision, setBookmarksRevision] = useState(0);
  // The saved views the user can read, by id — from the page's own lookup and
  // every list the sidebar loads. Says whether the view in force is editable.
  const [bookmarkIndex, setBookmarkIndex] = useState<Map<string, Bookmark>>(() => new Map());
  const indexBookmarks = useCallback((list: Bookmark[]) => {
    setBookmarkIndex(new Map(list.map((b) => [b.id, b])));
  }, []);
  const activeBookmark = activeQuery ? bookmarkIndex.get(activeQuery.viewId) : undefined;
  // Editing a view is saving one: it takes `bookmarks.manage` as well as the
  // view's own owner / edit right.
  const canEditActiveView =
    canManageBookmarks && !!activeBookmark && (activeBookmark.is_owner || !!activeBookmark.can_edit);
  // The query the cards are fetched with: the draft while one is open, less
  // any condition still waiting for its values — that one narrows nothing
  // yet, and dropping the whole query would widen the preview to every card
  // of the type. A draft without a type sends no query (the grid keeps
  // loading on the ordinary filters); so does a line still without a type,
  // the rest of the stack previews. Saving still needs `setProblem` clear.
  const draftQuery = queryDraft?.query;
  const sentDraft = useMemo(
    () => (draftQuery ? sendableQuerySet(draftQuery) : null),
    [draftQuery],
  );
  const sentQuery: CardQuerySet | null = queryDraft ? sentDraft : (activeQuery?.query ?? null);
  // A query is evaluated against its start types (an OR may start from
  // several), so it only holds while exactly those types are selected; any
  // other type selection leaves the view (and cancels a draft). A draft
  // without a type yet pins nothing of its own.
  const draftTypes = useMemo(() => (draftQuery ? startTypes(draftQuery) : []), [draftQuery]);
  const activeTypes = useMemo(
    () => (activeQuery ? startTypes(activeQuery.query) : []),
    [activeQuery],
  );
  const pinnedTypes = draftTypes.length > 0 ? draftTypes : activeTypes;
  const queryMatchesTypes = pinnedTypes.length === 0 || sameTypeSet(filters.types, pinnedTypes);

  // --- Matched-cards columns (`via:<node key>`) -------------------------------
  // The steps of the view in force whose matched cards show in a column,
  // switched on and off by clicking a type pill on the strip. Owned by the
  // page and kept apart from `selectedColumns` on purpose: they mean something
  // only for the query they were switched on for, so the selection itself
  // never reaches the local prefs (`columns`), the column picker's counts or
  // its Reset, and never follows the user into another view. A saved view
  // stores them in its `columns` as `via:<key>`, split back out whenever a
  // view is applied.
  //
  // A switched-on column is otherwise a grid column like any other: its
  // width, sort, filter, place and freeze live in the grid's state and are
  // persisted with it (local prefs and a view's `column_state` /
  // `column_filter_model`). What never stays is a `via:` entry for a step
  // that is not switched on (`stripViaLayout`): the effect after
  // `applyColumnFilters` drops them from the live state (filter model,
  // layout, sort, order, freeze — and so from the local prefs) whenever
  // `viaKeys` changes, which covers a pill switched off, a step a query edit
  // dropped, a view applied from the sidebar (which strips its layout as it
  // applies it too) or a link, and a reload; and every save sends the stored
  // layout cleaned the same way. So a column switched on later, or another
  // step that takes the key, starts clean.
  //
  // The keys are held with the query they were picked on; the keys in force
  // are those that still name the same step of the applied query
  // (`pruneViaKeys`), so editing an unrelated condition keeps a column and
  // removing or re-typing its step drops it, with no effect to sequence.
  const [viaSelection, setViaSelection] = useState<ViaSelection>(NO_VIA_SELECTION);
  const activeViaNodes = useMemo(
    () => (activeQuery ? matchNodes(activeQuery.query) : []),
    [activeQuery],
  );
  const viaKeys = useMemo(
    () =>
      activeQuery && viaSelection.query
        ? pruneViaKeys(viaSelection.keys, viaSelection.query, activeQuery.query)
        : NO_KEYS,
    [activeQuery, viaSelection],
  );
  // Hidden, not cleared, while a draft is open: the grid previews the draft.
  const shownViaKeys = queryDraft ? NO_KEYS : viaKeys;
  // The column a pill just switched on, scrolled into view once it exists.
  const viaScrollRef = useRef<string | null>(null);
  const toggleViaColumn = useCallback(
    (key: string) => {
      if (!activeQuery) return;
      const on = viaKeys.includes(key);
      setViaSelection({
        query: activeQuery.query,
        keys: on ? viaKeys.filter((k) => k !== key) : [...viaKeys, key],
      });
      viaScrollRef.current = on ? null : viaColumnId(key);
    },
    [activeQuery, viaKeys],
  );
  // A view's own matched-cards columns (none for a plain view, or one saved without).
  const applyViewViaColumns = useCallback((bm: Bookmark) => {
    setViaSelection(bm.query ? { query: bm.query, keys: bookmarkViaColumns(bm) } : NO_VIA_SELECTION);
  }, []);
  // The `via:` entries a view saved now should store for `query`: the keys in
  // force that name the same step there (none without a view in force).
  const viaColumnsFor = useCallback(
    (query: CardQuerySet | null): string[] =>
      query && activeQuery ? pruneViaKeys(viaKeys, activeQuery.query, query).map(viaColumnId) : [],
    [activeQuery, viaKeys],
  );

  // Sort model for AG Grid persistence
  const [sortModel, setSortModel] = useState<{ colId: string; sort: string }[]>(
    () => savedPrefsRef.current?.sortModel || [],
  );

  // --- Group-by (collapsible group headers, discussion #933) -----------------
  // Axis key string (see the groupAxes memo). URL wins so deep-links land
  // grouped; ?group_by= alone deliberately does NOT count as "URL params
  // present" for the filters above — sharing a grouped link must not wipe the
  // recipient's saved filters. But when the URL DOES carry filter params (a
  // "View in inventory" deep-link), the saved group-by must not apply either:
  // landing on the "Invest" slice still grouped by a stale axis reads as two
  // filters fighting each other (#933 follow-up).
  const [groupBy, setGroupBy] = useState<string | null>(() => {
    const fromUrl = searchParams.get("group_by");
    if (fromUrl) return fromUrl;
    return urlHasFilterParams(searchParams) ? null : (savedPrefsRef.current?.groupBy ?? null);
  });
  // "Parent" (the tree layer) — same precedence as the axis: a URL that
  // carries any grouping (`group_by` or `group_tree`) wins outright, else the
  // saved preference unless the URL is a filtered deep-link.
  const [groupTree, setGroupTree] = useState<boolean>(() => {
    if (searchParams.has("group_by") || searchParams.has("group_tree")) {
      return searchParams.get("group_tree") === "1";
    }
    return urlHasFilterParams(searchParams) ? false : !!savedPrefsRef.current?.groupTree;
  });
  // The tree level chosen with the stepper (null = fully open). Same
  // precedence again, with `group_tree_level` counting as a grouping param.
  // Anything but a positive integer reads as null.
  const [groupTreeLevel, setGroupTreeLevel] = useState<number | null>(() => {
    if (
      searchParams.has("group_by") ||
      searchParams.has("group_tree") ||
      searchParams.has("group_tree_level")
    ) {
      return normalizeTreeLevel(searchParams.get("group_tree_level"));
    }
    return urlHasFilterParams(searchParams)
      ? null
      : normalizeTreeLevel(savedPrefsRef.current?.groupTreeLevel);
  });
  // ?expand_group=<key> — the report group the user clicked. Consumed once by
  // the grouping hook: that group lands expanded, all others collapsed.
  const initialFocusGroupRef = useRef(
    searchParams.get("group_by") ? searchParams.get("expand_group") : null,
  );

  const [data, setData] = useState<Card[]>([]);
  // The query `data` was loaded for (`JSON.stringify` of the query sent, or
  // of null), set together with `data`: in the render where a view or its
  // query changes, `data` still holds the previous query's rows, and the
  // matched-cards fetch waits until the rows of the query in force land.
  const [dataQueryKey, setDataQueryKey] = useState<string | null>(null);
  const [, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  // The code `GET /cards` refused the query with (the view in force or the
  // draft): `eol_view_required` when it filters on end-of-life status and the
  // reader lacks `eol.view`. The strip reads it out; the grid lists nothing.
  const [queryRefusal, setQueryRefusal] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [gridEditMode, setGridEditMode] = useState(false);
  // Card-detail side panel: opened from the eye icon in the Name column.
  const [previewCardId, setPreviewCardId] = useState<string | null>(null);

  // Logo column: the cell the change-logo menu hangs off, and the card it acts
  // on. The target deliberately outlives the menu closing — the file dialog is
  // browser-modal and comes back long after.
  const [logoMenuAnchor, setLogoMenuAnchor] = useState<HTMLElement | null>(null);
  const [logoTarget, setLogoTarget] = useState<Card | null>(null);
  const [logoSnack, setLogoSnack] = useState("");
  const openLogoMenu = useCallback((anchor: HTMLElement, card: Card) => {
    setLogoTarget(card);
    setLogoMenuAnchor(anchor);
  }, []);
  // A logo write touches nothing else on the card, so refreshing the row in
  // place beats a reload of every row in the grid.
  const applyLogoUpdate = useCallback((cardId: string, logoUpdatedAt: string | null) => {
    setData((prev) =>
      prev.map((c) => (c.id === cardId ? { ...c, logo_updated_at: logoUpdatedAt } : c)),
    );
    setLogoTarget((prev) =>
      prev && prev.id === cardId ? { ...prev, logo_updated_at: logoUpdatedAt } : prev,
    );
  }, []);

  // Relations data: relTypeKey → Map<cardId, relatedCards[]>
  const [relationsMap, setRelationsMap] = useState<Map<string, Map<string, RelatedCardRef[]>>>(new Map());

  // Tag groups (for filter + column rendering)
  const [tagGroups, setTagGroups] = useState<TagGroup[]>([]);
  useEffect(() => {
    api.get<TagGroup[]>("/tag-groups").then(setTagGroups).catch(() => setTagGroups([]));
  }, []);

  // User id → display name map for Created By / Modified By columns
  const [userNameMap, setUserNameMap] = useState<Record<string, string>>({});
  useEffect(() => {
    api
      .get<{ id: string; display_name: string }[]>("/users")
      .then((users) => {
        const map: Record<string, string> = {};
        for (const u of users) map[u.id] = u.display_name;
        setUserNameMap(map);
      })
      .catch(() => setUserNameMap({}));
  }, []);

  // Stakeholder roles for the selected type — drives the per-role
  // "Stakeholders: <role>" columns. Fetched from /stakeholder-roles (the
  // authoritative source: role-definition table first, legacy JSONB fallback,
  // then the built-in Responsible/Observer defaults) rather than
  // typeConfig.stakeholder_roles, which can lag behind the table.
  const [stakeholderRoles, setStakeholderRoles] = useState<StakeholderRoleOption[]>([]);
  // How the single type's role request was answered, and for which type: a
  // failed one leaves a stored stakeholder pick listed as not applied rather
  // than silently dropped. A render for any other single type — the first
  // paint of a deep link, switching types, a saved view — reads as loading
  // until its own answer lands (derived below, no effect), so the roles of the
  // previous type, or none, never count as this type's and a stored pick is
  // never painted "not applied" for a frame.
  const [rolesAnswer, setRolesAnswer] = useState<{
    type: string;
    state: "ready" | "failed";
  } | null>(null);

  // Dynamic column visibility: set of column keys the user has opted to show
  // Initialized from localStorage if available, otherwise defaults to all when type selected
  const [selectedColumns, setSelectedColumns] = useState<Set<string>>(() => {
    const saved = savedPrefsRef.current;
    if (saved?.columns && saved.columns.length > 0) {
      const restored = new Set(saved.columns);
      // Backwards compat: prefs saved before "Default columns" were togglable
      // contain only attribute/relation/meta keys. Detect that and merge in
      // the full core set so users keep seeing the columns that used to be
      // unconditionally rendered.
      const hasAnyCore = saved.columns.some((k) => k.startsWith("core_"));
      if (!hasAnyCore) {
        for (const k of CORE_COLUMN_KEYS) restored.add(k);
      }
      // One-time migration: surface the previously-always-on Tags column in
      // existing users' saved column sets. Cleared on the next save (the
      // persist effect writes coreTagsMerged: true).
      if (!saved.coreTagsMerged) {
        restored.add("core_tags");
      }
      // Type and name are required and can't be deselected — re-add them in
      // case an older pref omitted them.
      for (const k of LOCKED_COLUMN_KEYS) restored.add(k);
      return restored;
    }
    return new Set(LOCKED_COLUMN_KEYS);
  });
  // Where the selection above comes from, which decides whether the defaults
  // may replace it and whether it is saved:
  //   "provisional" — placeholder or half-loaded defaults: replaced, never saved
  //   "picked"      — ticked with no type selected: saved, and replaced by the
  //                   defaults of the first type the user selects
  //   "settled"     — restored, chosen, or complete defaults: kept and saved
  const [columnsOrigin, setColumnsOrigin] = useState<"provisional" | "picked" | "settled">(() =>
    savedPrefsRef.current?.columns && savedPrefsRef.current.columns.length > 0
      ? "settled"
      : "provisional",
  );
  const handleSelectedColumnsChange = useCallback(
    (cols: Set<string>, { fromView = false }: { fromView?: boolean } = {}) => {
      setSelectedColumns(cols);
      if (cols.size === 0) return;
      const keep = fromView || filtersRef.current.types.length > 0;
      setColumnsOrigin((prev) => (keep || prev === "settled" ? "settled" : "picked"));
    },
    [],
  );

  // --- Column layout (sort; order / width / pinning for saved views) ----------
  // Visibility flows from `selectedColumns` (the sidebar picker) into colDef
  // `hide`; this state carries the layout captured from AG Grid via
  // getColumnState(). It is persisted to localStorage and to saved views
  // (bookmark.column_state) so reopening a view restores how the grid looked —
  // but on the grid it owns sort only: order, freeze and width each have their
  // own pref below, stamped onto the colDefs.
  const [columnState, setColumnState] = useState<ColumnLayoutItem[] | undefined>(
    () => savedPrefsRef.current?.columnState,
  );
  // Frozen colIds. Seeded from their own pref, falling back to the `pinned`
  // flags of a layout saved before freezing had one, so an existing user's
  // frozen columns carry over.
  const [frozenColumns, setFrozenColumns] = useState<string[]>(
    () =>
      savedPrefsRef.current?.frozenColumns ??
      (savedPrefsRef.current?.columnState ?? [])
        .filter((c) => c.pinned === "left" && c.colId && !isInternalColId(c.colId))
        .map((c) => c.colId),
  );
  // colId order. Seeded from the order of a layout saved before ordering had
  // its own pref, so an existing user's arrangement carries over.
  const [columnOrder, setColumnOrder] = useState<string[]>(
    () =>
      savedPrefsRef.current?.columnOrder ??
      (savedPrefsRef.current?.columnState ?? [])
        .map((c) => c.colId)
        .filter((id): id is string => !!id && !isInternalColId(id)),
  );
  // colId → px. Seeded from its own pref, falling back to the explicit widths
  // of a layout saved before width had one, so an existing user's widths
  // carry over. That layout also lists every column's default width; the
  // hook prunes an entry equal to its column's own colDef width once the
  // column is on screen, so only real choices stay.
  const [columnWidths, setColumnWidths] = useState<ColumnWidths>(
    () =>
      sanitizeWidths(savedPrefsRef.current?.columnWidths) ??
      widthsFromLayout(savedPrefsRef.current?.columnState),
  );
  // A saved view's widths, waiting for their columns to reach the grid (see
  // `applyColumnLayout`). Not persisted: an offer is decided within a render
  // or two of its column appearing.
  const [offeredWidths, setOfferedWidths] = useState<ColumnWidths>({});
  // Mirror of the latest columnState for the apply effect (which keys on
  // columnDefs, not columnState, to avoid re-applying on every capture).
  const columnStateRef = useRef(columnState);
  columnStateRef.current = columnState;
  // While true, the saved layout is (re)applied to the grid as columns arrive.
  // Attribute/relation columns appear only after the metamodel loads — *after*
  // the grid is ready — so a one-shot restore would miss them. We keep
  // re-applying on every columnDefs change until the user manually rearranges.
  const restorePendingRef = useRef(true);
  // Guards against the apply firing column events that we'd otherwise capture
  // back (feedback) or mistake for a user rearrange.
  const applyingLayoutRef = useRef(false);
  // Bumped to force a re-apply (e.g. when a saved view is applied and the
  // column *set* doesn't change, so columnDefs alone wouldn't retrigger).
  const [layoutNonce, setLayoutNonce] = useState(0);
  const [gridReady, setGridReady] = useState(false);

  // Set the saved layout to restore (initial load handled by restorePendingRef
  // default; this is the entry point for applying a bookmark's layout).
  const applyColumnLayout = useCallback((layout: ColumnLayoutItem[] | null) => {
    restorePendingRef.current = true;
    setColumnState(layout ?? undefined);
    // A view carries its freezes inside the layout's `pinned`, where "left" is
    // the leading edge in every language (`storedColumnState`); hand them to
    // `frozenColumns`, which is what actually drives the grid.
    setFrozenColumns(
      (layout ?? [])
        .filter((c) => c.pinned === "left" && c.colId && !isInternalColId(c.colId))
        .map((c) => c.colId),
    );
    // A view's order rides in its layout's array positions; hand it to
    // `columnOrder`, which is what actually drives the grid.
    setColumnOrder(
      (layout ?? [])
        .map((c) => c.colId)
        .filter((id): id is string => !!id && !isInternalColId(id)),
    );
    // A view's widths are *offered*, replacing any earlier view's pending
    // offers: `useColumnWidths` adopts one over the user's own width only
    // where it differs from that column's default (a view saved before
    // 2.242.0 lists every column's width, defaults included), deciding as
    // each column reaches the grid. A view without a layout offers nothing.
    setOfferedWidths(widthsFromLayout(layout));
    setLayoutNonce((n) => n + 1);
  }, []);

  // --- Frozen (pinned) columns ----------------------------------------------
  // Kept as their own list of colIds and stamped onto the column defs by
  // `applyFrozen()`, rather than read back out of the layout snapshot above.
  // The snapshot is the wrong owner: its restore stops re-applying the moment
  // the user drags or resizes anything (`restorePendingRef`), so a freeze made
  // after that was persisted but never restored on the next load. A colDef
  // carries `pinned` from the first render, with no restore window to miss —
  // the same shape every other grid uses.
  const columnFreeze = useColumnFreeze(gridRef, {
    enableRtl: isRtl,
    frozen: frozenColumns,
    onFrozenChange: setFrozenColumns,
  });

  // --- Column order ---------------------------------------------------------
  // Same ownership story as `frozenColumns` above: a list of colIds stamped
  // onto the column defs, not a slice of the layout snapshot. This is also why
  // `maintainColumnOrder` is deliberately absent from the grid below — it makes
  // AG Grid ignore a colDefs order, which would make the pref invisible.
  const gridColumnOrder = useColumnOrder(gridRef, {
    order: columnOrder,
    onOrderChange: setColumnOrder,
  });

  // --- Column widths --------------------------------------------------------
  // Same ownership story again: a colId → px map stamped onto the column defs
  // by `applyWidths()`. In the snapshot alone a width was lost on the first
  // columnDefs rebuild after any drag — AG Grid re-applies a colDef's `width`
  // / `flex` on every update, and the snapshot's restore had already ended
  // (#1514).
  const gridColumnWidths = useColumnWidths(gridRef, {
    widths: columnWidths,
    onWidthsChange: setColumnWidths,
    offers: offeredWidths,
    onOffersChange: setOfferedWidths,
  });

  // --- Column filters (AG Grid filter model) --------------------------------
  // The grid's own column-filter model, persisted to localStorage and saved
  // views alongside the layout above. `columnFilterModelRef` feeds the restore
  // effect (which keys on columnDefs so late attribute columns get their
  // filters); `applyingFilterRef` guards against the restore's own
  // onFilterChanged wiping the model when a not-yet-present column is dropped;
  // `filterNonce` forces a re-apply when a view is applied without a columnDefs
  // change.
  // The persisted model as loaded: without the display-text marker, and
  // whether it carried one (see filterModelDisplay).
  const [initialStoredFilter] = useState(() =>
    readStoredFilterModel(savedPrefsRef.current?.columnFilterModel),
  );
  // In memory — this state, its ref and everything handed to AG Grid — a
  // model never carries the marker.
  const [columnFilterModel, setColumnFilterModel] = useState<Record<string, unknown>>(
    () => initialStoredFilter.model ?? {},
  );
  const columnFilterModelRef = useRef(columnFilterModel);
  columnFilterModelRef.current = columnFilterModel;
  const applyingFilterRef = useRef(false);
  const [filterNonce, setFilterNonce] = useState(0);
  // True while the model on the grid is still a LEGACY stored one — loaded
  // from the browser's preferences or applied from a saved view (or a query
  // draft's Cancel) WITHOUT the display-text marker — and nobody has edited a
  // column filter since. Only such a model may hold the raw keys and ids older
  // versions filtered on, so only such a model is translated to labels (see
  // the effect ahead of the restore effect below, and filterModelDisplay).
  // False once the model is display text: a stored model that carried the
  // marker, or one the user edited. Such a model is stored WITH the marker
  // (`storedColumnFilterModel`), so it is never translated on a later load.
  // `filterIsDisplayText` mirrors it as state for what renders from it.
  const filterModelIsStoredRef = useRef(!initialStoredFilter.isDisplayText);
  const [filterIsDisplayText, setFilterIsDisplayText] = useState(
    initialStoredFilter.isDisplayText,
  );
  const setFilterModelIsStored = useCallback((stored: boolean) => {
    filterModelIsStoredRef.current = stored;
    setFilterIsDisplayText(!stored);
  }, []);
  // The model in the form it is stored in (prefs, a saved view): marked when
  // it is display text, bare while it is a legacy model still being
  // translated — so an entry on a column that has not loaded yet can still be
  // translated on a later load (translation is idempotent on labels).
  const storedColumnFilterModel = useMemo(
    () => (filterIsDisplayText ? markDisplayFilterModel(columnFilterModel) : columnFilterModel),
    [filterIsDisplayText, columnFilterModel],
  );

  // Set below, once useFacetColumnSync exists — applyColumnFilters is defined
  // before it and only needs to *call* the reset.
  const resetFacetRegistryRef = useRef<() => void>(() => {});

  // Apply a filter model (or clear with null). Used by the toolbar Clear button,
  // the sidebar "Clear all", and applying a saved view. Updates state/ref and
  // bumps the nonce; the restore effect performs the actual setFilterModel.
  // The model arrives in its stored form: a marked one is display text and is
  // never translated; the marker itself stays out of memory and the grid. A
  // null / empty model counts as stored (there is nothing to translate).
  const applyColumnFilters = useCallback(
    (model: Record<string, unknown> | null) => {
      const read = readStoredFilterModel(model);
      const next = read.model ?? {};
      // Every model here is authored wholesale (view apply / clear-all), so no
      // menu-created mirror survives it. Dropping the provenance first stops
      // the facet-prune from racing the apply and deleting the incoming model.
      resetFacetRegistryRef.current();
      setFilterModelIsStored(!read.isDisplayText);
      columnFilterModelRef.current = next;
      setColumnFilterModel(next);
      setFilterNonce((n) => n + 1);
    },
    [setFilterModelIsStored],
  );

  // A step that leaves `viaKeys` (its pill switched off, its view left, a
  // query edit that dropped or re-typed it) takes its column's filter, sort,
  // width, place and freeze with it, so switching it on again — or another
  // step taking the key — starts clean. Waits for the opening view to
  // resolve: until then no key is on, and the persisted layout of the view's
  // own columns must survive the reload.
  useEffect(() => {
    if (viewPending) return;
    const stripped = stripViaLayout(
      columnFilterModelRef.current,
      columnStateRef.current,
      viaKeys,
    );
    // A stale entry the restore effects may still apply in this same pass
    // names a column the grid does not hold (its step is off), which AG Grid
    // ignores; the next pass applies the stripped state.
    if (stripped.filterModel !== columnFilterModelRef.current) {
      setColumnFilterModel(stripped.filterModel ?? {});
    }
    if (stripped.columnState !== columnStateRef.current) {
      setColumnState(stripped.columnState ?? undefined);
    }
    const strip = <T,>(prev: T[], idOf: (item: T) => string): T[] => {
      const kept = new Set(stripViaIds(prev.map(idOf), viaKeys));
      const next = prev.filter((item) => kept.has(idOf(item)));
      return next.length === prev.length ? prev : next;
    };
    setSortModel((prev) => strip(prev, (s) => s.colId));
    setColumnOrder((prev) => strip(prev, (id) => id));
    setFrozenColumns((prev) => strip(prev, (id) => id));
    const stripWidths = (prev: ColumnWidths): ColumnWidths => {
      const ids = Object.keys(prev);
      const kept = stripViaIds(ids, viaKeys);
      return kept.length === ids.length
        ? prev
        : Object.fromEntries(kept.map((id) => [id, prev[id]]));
    };
    setColumnWidths(stripWidths);
    setOfferedWidths(stripWidths);
  }, [viaKeys, viewPending]);

  const [exportMenuAnchor, setExportMenuAnchor] = useState<null | HTMLElement>(null);

  // Mass edit state
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [massEditOpen, setMassEditOpen] = useState(false);
  const [massEditField, setMassEditField] = useState("");
  const [massEditValue, setMassEditValue] = useState<unknown>("");
  const [massEditError, setMassEditError] = useState("");
  const [massEditLoading, setMassEditLoading] = useState(false);
  // Per-card blockers from a partial mass-update — populated when at least
  // one card couldn't be processed (e.g. approval gate triggered).
  const [massEditBlockers, setMassEditBlockers] = useState<
    {
      id: string;
      name: string;
      missingRelations: string[];
      missingTagGroups: string[];
      /** Required fields left empty (#1494), named in the user's language. */
      missingRequiredFields?: string[];
      /** The data quality shortfall against the type's minimum (#1494). */
      dataQuality?: { score: number; minimum: number } | null;
      message: string | null;
    }[]
  >([]);
  const [massEditSucceeded, setMassEditSucceeded] = useState(0);
  // Relation mass-edit state. `massEditRelMode` is shared by the relation,
  // tag and parent fields — all three are add/remove (set/clear) toggles.
  const [massEditRelMode, setMassEditRelMode] = useState<"add" | "remove">("add");
  const [massEditRelTargets, setMassEditRelTargets] = useState<{ id: string; name: string; type: string }[]>([]);
  const [massEditRelSearch, setMassEditRelSearch] = useState("");
  const [massEditRelSearchDebounced, setMassEditRelSearchDebounced] = useState("");
  // The relation-type attributes an Add sets on every link (#1293): flow
  // direction, usage type, CRUD flags… Only keys the user set are present —
  // the editor deletes a cleared one.
  const [massEditRelAttrs, setMassEditRelAttrs] = useState<RelationAttributes>({});
  // Parent mass-edit state
  const [massEditParent, setMassEditParent] = useState<CardOption | null>(null);
  // Failures the user needs a reason for — a rejected re-parent (the server
  // owns every hierarchy rule), a refused logo upload, a failed export.
  const [cellEditError, setCellEditError] = useState("");

  // Mass archive / delete state
  const [massArchiveOpen, setMassArchiveOpen] = useState(false);
  const [massDeleteOpen, setMassDeleteOpen] = useState(false);
  const [massRestoreOpen, setMassRestoreOpen] = useState(false);

  // Relation cell dialog state
  const [relEditOpen, setRelEditOpen] = useState(false);
  const [relEditFsId, setRelEditFsId] = useState("");
  const [relEditFsName, setRelEditFsName] = useState("");
  // The relation type behind the clicked column (a column is one relation-type
  // side), and that side (`relEditIsSource`), so the dialog edits it alone.
  const [relEditRelTypes, setRelEditRelTypes] = useState<RelationType[]>([]);
  const [relEditIsSource, setRelEditIsSource] = useState<boolean | undefined>(undefined);

  // Exactly one faceted type drives the per-type affordances below.
  const facetedType = filters.types.length === 1 ? filters.types[0] : "";

  // Per-card-type permission overrides (discussion #1068). With exactly one
  // type faceted the affordances follow that type; with none or several, the
  // Create button only needs *some* creatable type — the dialog's own picker
  // then narrows it, and the server enforces the rest.
  const canCreateAnyType = useMemo(() => canCreateAnyCardType(user, types), [types, user]);
  const canCreateSelectedType = facetedType
    ? hasTypePermission(user, "inventory.create", facetedType)
    : canCreateAnyType;
  // Grid edit mode writes to the faceted type, so it needs edit on that type.
  // Without a single faceted type the rows span types and the server decides
  // per card, which is the same posture as the archive/delete buttons below.
  const canGridEditSelectedType = facetedType
    ? hasTypePermission(user, "inventory.edit", facetedType)
    : true;

  // Leaving edit mode on when the user facets to a type they may not edit would
  // offer editable cells whose every write 403s. The toggle is hidden in that
  // state, so without this the mode would also be un-exitable.
  useEffect(() => {
    if (!canGridEditSelectedType) setGridEditMode(false);
  }, [canGridEditSelectedType]);

  // React to ?create=true search param. A deep link must not open a dialog for
  // a type this role may not create — the button is hidden in that case too.
  useEffect(() => {
    if (searchParams.get("create") === "true" && canCreateSelectedType) {
      setCreateOpen(true);
    }
  }, [searchParams, canCreateSelectedType]);

  // Sync ?search= URL param into filters when navigating to inventory from elsewhere (e.g. toolbar).
  // Only a URL that actually carries `search` may set it: typing in the sidebar never writes
  // `?search=`, so Back from a card (`navigate(-1)`) lands on a bare `/inventory` whose restored
  // search must survive (#1287) — as must closing the create dialog, which clears the params.
  useEffect(() => {
    if (!searchParams.has("search")) return;
    const urlSearch = searchParams.get("search") || "";
    if (urlSearch !== filters.search) {
      setFilters((prev) => ({ ...prev, search: urlSearch }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  // Derive the single selected type for column rendering (only when exactly one type selected)
  const selectedType = facetedType;
  // A field written by an active calculation is read-only everywhere card
  // detail locks it; the grid and the mass-edit picker owe the same lock.
  const { calculatedFields } = useCalculatedFields();
  const calculatedKeys = useMemo(
    () => new Set(selectedType ? calculatedFields[selectedType] ?? [] : []),
    [calculatedFields, selectedType],
  );
  const typeConfig = types.find((t) => t.key === selectedType);

  // --- Logo column -----------------------------------------------------------
  // Offered only when a type in view can carry a logo (same rule the column
  // picker applies, from the same helper), and shown only when the user has
  // ticked it — every row grows taller while it is on screen.
  const logoColumnAvailable = useMemo(
    () => logoColumnApplies(types, filters.types),
    [types, filters.types],
  );
  const logoColumnShown = logoColumnAvailable && selectedColumns.has(LOGO_COLUMN_KEY);
  // The backend authorises each write against the card, but the affordance is
  // gated here so a viewer is not offered an edit that can only 403.
  const canEditLogos = hasTypePermission(user, "inventory.edit", selectedType || null);
  // AG Grid measures each row once; toggling the column changes `rowHeight` but
  // leaves the rows already laid out at the old height until they are re-measured.
  useEffect(() => {
    gridRef.current?.api?.resetRowHeights();
  }, [logoColumnShown, gridReady]);

  // --- End of life -----------------------------------------------------------
  // The card stores only the endoflife.date link (or a manual date); the dates
  // behind it are resolved server-side, so the column and facet need one call
  // per selected type. Only for a SINGLE EOL-capable type: the endpoint is
  // per-type, and a column of dates from two different populations answers
  // nothing. Through `useApiQuery` rather than a bare `api.get` in an effect,
  // so a slow response for the previous type cannot overwrite the current one
  // (#882).
  const eolTypeKey = eolColumnApplies(types, filters.types) ? filters.types[0] : null;
  const canViewEol = !!(user?.permissions?.["*"] || user?.permissions?.["eol.view"]);
  const { data: eolStatusData, loading: eolLoading } = useApiQuery<EolCardStatusResponse>(
    eolTypeKey && canViewEol ? `/eol/card-status?type=${encodeURIComponent(eolTypeKey)}` : null,
  );
  const eolStatusMap = eolStatusData?.items;
  const eolOf = useCallback(
    (card: Card): EolCardStatus | undefined => eolStatusMap?.[card.id],
    [eolStatusMap],
  );
  // Same rule the column picker and the facet use, so all three appear and
  // disappear together.
  const eolColumnAvailable = canViewEol && eolColumnApplies(types, filters.types);
  // A query (the draft, else the view's) that picks its rows by end-of-life
  // status shows the column whatever the picker says, so the status it filters
  // on is on screen. Only the colDef reads this: `selectedColumns` — and so the
  // saved column preferences — keep the user's own choice, which applies
  // again once the condition is gone.
  const eolColumnForced =
    eolColumnAvailable && startFiltersOnEol(queryDraft ? queryDraft.query : activeQuery?.query);

  // --- Hierarchy link labels (#1100) -----------------------------------------
  // The vocabulary a parent link is labelled from, and whether the column is
  // offered at all. Same helper the column picker uses, so the checkbox and the
  // column can never disagree.
  const hierarchyLabelOptions = useMemo(
    () => (filters.types.length === 1 ? typeConfig?.hierarchy_labels ?? [] : []),
    [filters.types, typeConfig],
  );
  const hierarchyLabelColumnAvailable = hierarchyLabelColumnApplies(types, filters.types);
  // Resolve a stored key to its localized label for filtering, sorting and
  // export. An unknown key falls back to the raw value so a stale one stays
  // visible and searchable rather than becoming an empty cell.
  const hierarchyLabelText = useCallback(
    (key: string | null | undefined): string => {
      if (!key) return "";
      const option = hierarchyLabelOptions.find((o) => o.key === key);
      return option ? optLabel(option) : key;
    },
    [hierarchyLabelOptions, optLabel],
  );

  // URL deep-links seed attribute filters as scalar strings (the URL block
  // above runs before the metamodel loads, so it can't know which fields are
  // selects). Once the type's schema is known, promote scalars on select
  // fields to arrays so the sidebar highlights the filtered value and the
  // matcher compares option keys exactly (#933 follow-up).
  useEffect(() => {
    if (!typeConfig) return;
    const fields = typeConfig.fields_schema.flatMap((s) => s.fields);
    setFilters((prev) => {
      const attributes = normalizeSelectAttributeFilters(prev.attributes, fields);
      return attributes === prev.attributes ? prev : { ...prev, attributes };
    });
  }, [typeConfig]);

  // Axes offered by the Group-by picker (consumed by useRowGrouping, which
  // resolves an unknown/stale axis key to "no grouping"). Lifecycle and
  // approval status work for any type mix; subtype and single-select
  // attributes follow the same single-selected-type rule as their columns.
  const groupAxes = useMemo<GroupAxis<Card>[]>(() => {
    const axes: GroupAxis<Card>[] = [];
    const yesNo = { yes: t("common:labels.yes"), no: t("common:labels.no") };
    if (typeConfig?.subtypes?.length) {
      axes.push({
        key: "subtype",
        label: t("common:labels.subtype"),
        groupKeyOf: (c) => c.subtype,
        vocab: typeConfig.subtypes.map((st) => ({ key: st.key, label: stLabel(st) })),
      });
    }
    axes.push({
      key: "lifecycle",
      label: t("columns.lifecycle"),
      groupKeyOf: (c) => getLifecyclePhase(c),
      vocab: LIFECYCLE_PHASES.map((p) => ({ key: p.key, label: t(p.tKey), color: p.color })),
    });
    axes.push({
      key: "approval_status",
      label: t("columns.approvalStatus"),
      groupKeyOf: (c) => c.approval_status,
      vocab: APPROVAL_STATUS_OPTIONS.map((o) => ({ key: o.key, label: t(o.tKey), color: o.color })),
    });
    // Every card has a score, so this axis works for any type mix — and it is
    // what the Data Quality report's "View in inventory" deep-link lands on.
    axes.push({
      key: "data_quality",
      label: t("columns.dataQuality"),
      groupKeyOf: (c) => bandOf(c.data_quality),
      vocab: DATA_QUALITY_BANDS.map((b) => ({ key: b.key, label: t(b.tKey), color: b.color })),
    });
    if (typeConfig) {
      for (const section of typeConfig.fields_schema) {
        for (const f of section.fields) {
          // A single_select with options or a yes/no field (Yes / No); a
          // multi-select cannot put a card in exactly one group.
          if (isGroupableField(f)) {
            const localised = { ...f, options: f.options?.map((o) => ({ ...o, label: optLabel(o) })) };
            axes.push({
              key: `attr_${f.key}`,
              label: fieldLabel(f),
              // single_select stores a scalar; a stray array groups by its first value.
              groupKeyOf: (c) => facetValues(f, (c.attributes || {})[f.key])[0],
              vocab: facetOptions(localised, yesNo).map((o) => ({
                key: o.key,
                label: o.label,
                color: o.color,
              })),
            });
          }
        }
      }
    }
    return axes;
  }, [typeConfig, stLabel, optLabel, fieldLabel, t]);

  // Load the selected type's stakeholder roles (per-role columns follow the
  // same single-type rule as attribute/relation columns).
  useEffect(() => {
    if (!selectedType) {
      setStakeholderRoles([]);
      setRolesAnswer(null);
      return;
    }
    let cancelled = false;
    api
      .get<StakeholderRoleOption[]>(`/stakeholder-roles?type_key=${encodeURIComponent(selectedType)}`)
      .then((roles) => {
        if (cancelled) return;
        setStakeholderRoles(Array.isArray(roles) ? roles : []);
        setRolesAnswer({ type: selectedType, state: "ready" });
      })
      .catch(() => {
        if (cancelled) return;
        setStakeholderRoles([]);
        setRolesAnswer({ type: selectedType, state: "failed" });
      });
    return () => {
      cancelled = true;
    };
  }, [selectedType]);

  // Stakeholder roles ACROSS card types (discussion #1481): with no single
  // type selected, the grid offers one column — and one facet row — per role
  // key over the types in play (the selected types when several are, else
  // every type the user may browse). Fetched only in that mode; a failed or
  // malformed answer degrades to no union columns.
  const rolesByTypeQuery = useApiQuery<unknown, RolesByType>(
    selectedType ? null : "/metamodel/stakeholder-roles",
    { select: parseRolesByType },
  );
  const rolesByType = rolesByTypeQuery.error ? undefined : rolesByTypeQuery.data;
  const stakeholderRolesState: StakeholderRolesState = selectedType
    ? rolesAnswer?.type === selectedType
      ? rolesAnswer.state
      : "loading"
    : rolesByTypeQuery.error
      ? "failed"
      : rolesByType
        ? "ready"
        : "loading";
  const unionRoles = useMemo<UnionStakeholderRole[]>(() => {
    if (selectedType || !rolesByType) return [];
    return unionStakeholderRoles(
      rolesByType,
      stakeholderTypesInPlay(filters.types, types, readableTypes),
    );
  }, [selectedType, rolesByType, filters.types, types, readableTypes]);
  // The roles offered in the current mode, each with the card types that
  // define it: the single type's own list, else the union. Feeds the columns,
  // the Columns tab and the Stakeholders facet alike.
  const offeredStakeholderRoles = useMemo<UnionStakeholderRole[]>(
    () =>
      selectedType
        ? // Stryker disable next-line ArrayDeclaration: one type's roles name that type alone, and the column tooltip names the types only when several define a role, so [selectedType] and [] build the same columns
          stakeholderRoles.map((role) => ({ key: role.key, role, typeKeys: [selectedType] }))
        : unionRoles,
    [selectedType, stakeholderRoles, unionRoles],
  );
  const offeredStakeholderRoleOptions = useMemo(
    () => offeredStakeholderRoles.map((r) => r.role),
    [offeredStakeholderRoles],
  );
  // card type → the role keys it defines, for EVERY type the roles answer
  // carries — not only the browsable or selected ones: a card readable through
  // a stakeholder role can be of a type the user cannot browse, and its row
  // still shows its holders. A pick on a role only ever matches cards whose
  // type defines it; what is OFFERED (columns, facet roles) stays with the
  // types in play above.
  const stakeholderRolesOfType = useMemo<Map<string, ReadonlySet<string>>>(() => {
    if (selectedType) {
      return new Map([[selectedType, new Set(stakeholderRoles.map((r) => r.key))]]);
    }
    return rolesByType ? roleKeysByType(rolesByType) : new Map();
  }, [selectedType, stakeholderRoles, rolesByType]);
  // Every role known on any type (first definition of each key): the label of
  // a picked role the current selection does not offer.
  const knownStakeholderRoles = useMemo<StakeholderRoleOption[]>(() => {
    const byKey = new Map<string, StakeholderRoleOption>();
    for (const role of stakeholderRoles) byKey.set(role.key, role);
    for (const roles of Object.values(rolesByType ?? {})) {
      for (const role of roles) if (!byKey.has(role.key)) byKey.set(role.key, role);
    }
    return [...byKey.values()];
  }, [stakeholderRoles, rolesByType]);

  // Common fields across multiple selected types (for dynamic columns)
  const commonFields = useMemo<FieldDef[]>(() => {
    if (filters.types.length <= 1) return [];
    const selectedTypes = types.filter((t) => filters.types.includes(t.key));
    if (selectedTypes.length < 2) return [];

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

  // Every relation type touching the selected type (excluding relations to hidden
  // types). Several may connect the same pair of card types — this list keeps them
  // all, and is what the sidebar facets are built from so a card related only
  // through the second type stays filterable.
  const visibleTypeKeys = useMemo(
    () => new Set(readableTypes.map((t) => t.key)),
    [readableTypes],
  );
  const allRelevantRelTypes = useMemo(() => {
    if (!selectedType) return [];
    return relationTypes.filter(
      (rt) =>
        !rt.is_hidden &&
        (rt.source_type_key === selectedType || rt.target_type_key === selectedType) &&
        visibleTypeKeys.has(
          rt.source_type_key === selectedType ? rt.target_type_key : rt.source_type_key
        )
    );
  }, [selectedType, relationTypes, visibleTypeKeys]);

  // One grid column per relation-type SIDE (`rel_<sideKey>`), headed
  // "<verb> <Card type>": two relation types on one card-type pair are two
  // columns, and a self-referencing type is an outgoing and an incoming one.
  // Same-target columns sit together. The grid, the default column set and the
  // sidebar's Columns tab all read this one list.
  const relationSides = useMemo(
    () => relationColumnSides(allRelevantRelTypes, selectedType),
    [allRelevantRelTypes, selectedType],
  );

  // Layouts, column selections, column filters and sorts saved before the
  // per-side columns (prefs and server-stored views alike) name a relation
  // column `rel_<CardType>`, which meant "the <CardType> column" on every card
  // type related to it. The prefs loader and both view-apply paths write these
  // same states, so this one effect covers all three. The slices every card
  // type shares (selection, order, freeze, widths) are translated
  // metamodel-wide as soon as the relation types are loaded; the sort and the
  // column filters describe the grid on screen and resolve against the
  // selected type's own sides. Each helper hands back its input when there is
  // nothing to translate, so the setters bail out and nothing loops.
  useEffect(() => {
    if (relationTypes.length === 0) return;
    setSelectedColumns((prev) => {
      const ids = [...prev];
      const next = migrateLegacyRelationColumnIds(ids, relationTypes);
      return next === ids ? prev : new Set(next);
    });
    setColumnOrder((prev) => migrateLegacyRelationColumnIds(prev, relationTypes));
    setFrozenColumns((prev) => migrateLegacyRelationColumnIds(prev, relationTypes));
    setColumnWidths((prev) => migrateLegacyRelationColumnWidths(prev, relationTypes));
    setOfferedWidths((prev) => migrateLegacyRelationColumnWidths(prev, relationTypes));
    setSortModel((prev) => migrateLegacyRelationSortModel(prev, relationSides));
    // The layout and filter restore effects read these refs, and they run
    // after this effect in the same commit whenever a legacy id can arrive
    // (the relation columns appearing, a view's `applyColumnLayout` /
    // `applyColumnFilters` nonce), so updating the refs here is what makes
    // the grid receive the translated state rather than the stale one.
    const state = columnStateRef.current;
    if (state) {
      const nextState = migrateLegacyRelationColumnState(state, relationTypes, relationSides);
      if (nextState !== state) {
        columnStateRef.current = nextState;
        setColumnState(nextState);
      }
    }
    const model = columnFilterModelRef.current;
    const nextModel = migrateLegacyRelationFilterModel(model, relationSides);
    if (nextModel !== model) {
      columnFilterModelRef.current = nextModel;
      setColumnFilterModel(nextModel);
    }
  }, [
    relationTypes,
    relationSides,
    selectedColumns,
    columnOrder,
    frozenColumns,
    columnWidths,
    offeredWidths,
    sortModel,
    columnState,
    columnFilterModel,
  ]);

  // Map from other-end type key to the matching relation types (objects), and the
  // same grouping reduced to keys (for merging fetched relation data). This is
  // the relation FILTER vocabulary (`rel_<CardType>=` deep links, the
  // card-type filter key) and the fetch list — not the columns.
  const relTypeObjGroupMap = useMemo(() => {
    const map = new Map<string, RelationType[]>();
    for (const rt of allRelevantRelTypes) {
      const otherKey =
        rt.source_type_key === selectedType ? rt.target_type_key : rt.source_type_key;
      const existing = map.get(otherKey);
      if (existing) existing.push(rt);
      else map.set(otherKey, [rt]);
    }
    return map;
  }, [allRelevantRelTypes, selectedType]);

  const relTypeGroupMap = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const [otherKey, rts] of relTypeObjGroupMap) {
      map.set(
        otherKey,
        rts.map((rt) => rt.key)
      );
    }
    return map;
  }, [relTypeObjGroupMap]);

  // Deep links seed relation filters keyed by the RELATED CARD TYPE
  // (`rel_Provider=Altium`) because the report thinks in related types, but
  // the inventory's relation filters are keyed by relation-type key
  // everywhere. Translate once the metamodel is known — an untranslated key
  // matches nothing and silently empties the grid (#933 follow-up).
  useEffect(() => {
    if (!selectedType || relationTypes.length === 0) return;
    // Side keys too (`<key>__out` / `__in`): a persisted facet on one side of
    // a self-referencing type must not be dropped as unresolvable.
    const relTypeKeys = new Set(
      relationTypes.flatMap((rt) =>
        rt.source_type_key === rt.target_type_key
          ? [rt.key, sideKey(rt, true), sideKey(rt, false)]
          : [rt.key],
      ),
    );
    setFilters((prev) => {
      const relations = normalizeRelationFilterKeys(prev.relations, relTypeKeys, relTypeGroupMap);
      return relations === prev.relations ? prev : { ...prev, relations };
    });
  }, [selectedType, relationTypes, relTypeGroupMap]);

  // Compute the "default" set of columns: all core columns + all attribute +
  // all relation columns checked. The core keys (type, name, path, etc.) used
  // to be unconditionally rendered; they're now togglable, so include them in
  // the defaults so a fresh / reset state matches the legacy "everything on"
  // behavior.
  const defaultColumns = useMemo(() => {
    const cols = new Set<string>(CORE_COLUMN_KEYS);
    if (typeConfig) {
      for (const section of typeConfig.fields_schema) {
        for (const f of section.fields) {
          cols.add(`attr_${f.key}`);
        }
      }
    } else if (commonFields.length > 0) {
      for (const f of commonFields) {
        cols.add(`attr_${f.key}`);
      }
    }
    for (const side of relationSides) {
      cols.add(side.colId);
    }
    for (const role of stakeholderRoles) {
      cols.add(`stakeholder_${role.key}`);
    }
    return cols;
  }, [typeConfig, commonFields, relationSides, stakeholderRoles]);

  // The defaults are complete once the metamodel knows every selected type and
  // a single type's stakeholder roles have answered. `defaultColumns` cannot
  // tell by itself: it always holds the core keys.
  const defaultColumnsComplete =
    filters.types.every((key) => types.some((t) => t.key === key)) &&
    (!selectedType || stakeholderRolesState === "ready");

  // Auto-populate columns with all-checked defaults when a type is selected and
  // the user has no selection of their own. They are shown as they load, but
  // settle (and so are saved) only when complete.
  useEffect(() => {
    if (filters.types.length === 0) return;
    if (columnsOrigin === "settled") return;
    setSelectedColumns(defaultColumns);
    setColumnsOrigin(defaultColumnsComplete ? "settled" : "provisional");
  }, [filters.types, defaultColumns, defaultColumnsComplete, columnsOrigin]);

  // Persist filters, columns, and sort to localStorage on change
  useEffect(() => {
    savePrefs({
      filters,
      // None while they are provisional: a saved set counts as the user's own
      // on the next visit, so an incomplete one would stick.
      columns: columnsOrigin === "provisional" ? [] : Array.from(selectedColumns),
      columnState,
      columnOrder,
      frozenColumns,
      columnWidths,
      columnFilterModel: storedColumnFilterModel,
      sortModel,
      coreTagsMerged: true,
      groupBy,
      groupTree,
      groupTreeLevel,
      activeQuery,
      queryStripCollapsed,
    });
  }, [
    activeQuery,
    queryStripCollapsed,
    filters,
    selectedColumns,
    columnsOrigin,
    sortModel,
    columnState,
    columnOrder,
    frozenColumns,
    columnWidths,
    storedColumnFilterModel,
    groupBy,
    groupTree,
    groupTreeLevel,
  ]);

  // Free-text search is debounced; every other filter stays instant. Typing
  // "SAP ERP" used to fire seven whole-repository requests, one per keystroke.
  // `filters.search` itself is left untouched so the sidebar text field and the
  // localStorage persistence keep their current behaviour.
  const [debouncedSearch, searchPending] = useDebouncedValue(filters.search, 300);

  // Only the newest card request may write the grid. Clearing the type filter
  // fetches the whole repository, so it can easily land after a later, narrower
  // request and overwrite it — that was #882.
  const cardsRequest = useLatestRequest();

  const loadData = useCallback(async () => {
    // Wait for the opening view to resolve, and for a type change that left
    // the query view to clear it, rather than fetch what is about to change.
    // An open draft is never left that way, so it keeps loading.
    if (viewPending || (!queryMatchesTypes && !queryDraft)) return;
    await cardsRequest.run(async ({ signal, isCurrent }) => {
      setLoading(true);
      try {
        const params = new URLSearchParams();
        if (filters.types.length === 1) params.set("type", filters.types[0]);
        // A query is evaluated by the server against its start types, which
        // stay pinned while a draft's condition is still being filled in (the
        // draft without a type yet pins nothing). `type` names one type only:
        // a query over several sends none and the server lists them all.
        // While a query is sent, `type` comes from it alone, never from a
        // type selection that has not caught up with it yet.
        if (sentQuery) {
          const queryTypes = startTypes(sentQuery);
          if (queryTypes.length === 1) params.set("type", queryTypes[0]);
          else params.delete("type");
          params.set("query", JSON.stringify(sentQuery));
        }
        if (debouncedSearch) params.set("search", debouncedSearch);
        if (filters.approvalStatuses.length > 0) {
          params.set("approval_status", filters.approvalStatuses.join(","));
        }
        if (filters.showArchived) {
          params.set("status", "ARCHIVED");
        }
        if (filters.mineScope) {
          params.set("mine", filters.mineScope);
        }
        // Server-evaluated, unlike the other facets: "orphaned" needs the
        // whole relation graph, which the client never holds.
        if (filters.orphanedOnly) {
          params.set("orphaned", "true");
        }
        if (filters.staleOnly) {
          params.set("stale", "true");
        }
        // One origin narrows on the server; several are applied client-side
        // (GET /cards takes a single `created_via`), like the audit log does.
        if (filters.origins?.length === 1) {
          params.set("created_via", filters.origins[0]);
        }
        params.set("page_size", "10000");
        const res = await api.get<CardListResponse>(`/cards?${params}`, { signal });
        if (!isCurrent()) return; // superseded — the newer request owns the grid
        setData(res.items);
        setDataQueryKey(JSON.stringify(sentQuery ?? null));
        setTotal(res.total);
        setLoadError(false);
        setQueryRefusal(null);
      } catch (err) {
        if (!isCurrent() || isAbortError(err)) return;
        const refusal = sentQuery ? queryRefusalCode(err) : null;
        if (refusal) {
          // Not a failed load: the query is refused for this reader, so it
          // matches nothing they may see — no stale rows behind the message.
          setData([]);
          setDataQueryKey(JSON.stringify(sentQuery ?? null));
          setTotal(0);
          setLoadError(false);
          setQueryRefusal(refusal);
          return;
        }
        setQueryRefusal(null);
        setLoadError(true);
      } finally {
        // Only the winner clears the spinner. An aborted predecessor rejecting
        // first would otherwise flash "done" over the previous filter's rows.
        if (isCurrent()) setLoading(false);
      }
    });
  }, [
    cardsRequest,
    viewPending,
    queryMatchesTypes,
    queryDraft,
    sentQuery,
    filters.types,
    debouncedSearch,
    filters.approvalStatuses,
    filters.showArchived,
    filters.mineScope,
    filters.orphanedOnly,
    filters.staleOnly,
    filters.origins,
  ]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Bumped by every write made on the page (an inline or bulk edit, a fill,
  // an archive, a delete, a relation edit, an import): any of them can change
  // which cards a row matches through, so the matched-cards columns ask
  // again. A search or facet change is no write and does not bump it.
  const [viaNonce, setViaNonce] = useState(0);
  const refreshMatches = useCallback(() => setViaNonce((n) => n + 1), []);
  /** `loadData()` after a write on the page, the matched cards included. */
  const reloadAfterWrite = useCallback(() => {
    refreshMatches();
    return loadData();
  }, [refreshMatches, loadData]);

  // `?view=<saved view id>` (the link the MCP server hands back for a saved
  // query view): apply that view exactly as the sidebar does, then drop the
  // param. Owned by the page, not the sidebar, because on mobile the sidebar
  // is a Drawer that is not mounted until opened. An unknown or unreadable id
  // falls back to the persisted state, as if the link carried no view.
  //
  // Without a `?view=`, a query view restored from the prefs is revalidated
  // once against the same list: deleted or no longer readable → it is left;
  // re-saved with another query or name → the fresh one replaces it.
  const viewParam = searchParams.get("view");
  // The persisted query view still to revalidate; cleared once that is done.
  const queryToRevalidateRef = useRef<ActiveQuery | null>(viewParam ? null : activeQuery);
  useAbortableEffect(
    async ({ signal, isCurrent }) => {
      const toRevalidate = queryToRevalidateRef.current;
      // Nothing to resolve (also when a link's `view` left the URL before
      // its lookup finished, which superseded that lookup).
      if (!viewParam && !toRevalidate) {
        setViewPending(false);
        return;
      }
      setViewPending(true);
      let bookmarks: Bookmark[] | null = null;
      try {
        bookmarks = await api.get<Bookmark[]>("/bookmarks", { signal });
      } catch (err) {
        if (isAbortError(err)) return;
      }
      if (!isCurrent()) return;
      queryToRevalidateRef.current = null;
      if (bookmarks) indexBookmarks(bookmarks);

      // A persisted query view checked against the list (kept as is when the
      // list could not be read); re-applies the view's filters when its start
      // type moved, so the view stays in force.
      const restoreQuery = (saved: ActiveQuery | null) => {
        const fresh = saved && bookmarks ? refreshActiveQuery(saved, bookmarks) : saved;
        setActiveQuery(fresh);
        if (!fresh) setDeepLinkedViewId(null);
        // The view reopens with the matched-cards columns it was saved with.
        const freshView = fresh ? bookmarks?.find((b) => b.id === fresh.viewId) : undefined;
        if (freshView) applyViewViaColumns(freshView);
        if (fresh && saved && !sameTypeSet(startTypes(fresh.query), startTypes(saved.query))) {
          const bm = bookmarks?.find((b) => b.id === fresh.viewId);
          const nextFilters = bm ? bookmarkFilters(bm) : null;
          if (nextFilters) setFilters(nextFilters);
        }
      };

      if (!viewParam) {
        restoreQuery(toRevalidate);
        setViewPending(false);
        return;
      }

      const bm = bookmarks?.find((b) => b.id === viewParam);
      if (bm) {
        const nextFilters = bookmarkFilters(bm);
        if (nextFilters) setFilters(nextFilters);
        const grouping = bookmarkGrouping(bm);
        setGroupBy(grouping.groupBy);
        setGroupTree(grouping.groupTree);
        setGroupTreeLevel(grouping.groupTreeLevel);
        // The picker's columns only; `via:` entries are the matched-cards
        // columns, which the page holds apart.
        const viewColumns = splitViewColumns(bm.columns).columns;
        if (viewColumns.length > 0) {
          setSelectedColumns(new Set(viewColumns));
          setColumnsOrigin("settled");
        }
        // Any `via:` entry of its layout for a step it does not switch on is
        // dropped by the effect after `applyColumnFilters`, which runs with
        // this view's keys before the restore effects read the layout.
        applyColumnLayout(bm.column_state && bm.column_state.length > 0 ? bm.column_state : null);
        applyColumnFilters(bm.column_filter_model ?? null);
        setActiveQuery(activeQueryFromBookmark(bm));
        applyViewViaColumns(bm);
        setDeepLinkedViewId(bm.id);
        // A view opened from a link replaces whatever was being built.
        setQueryDraft(null);
      } else {
        // Unknown view: land where the user left off — unless the link also
        // carries its own filters or grouping, which still win.
        const rest = new URLSearchParams(searchParams);
        rest.delete("view");
        if (!urlHasFilterParams(rest)) {
          const saved = savedPrefsRef.current;
          setFilters(filtersFromPrefs(saved));
          restoreQuery(saved?.activeQuery ?? null);
          if (!["group_by", "group_tree", "group_tree_level"].some((k) => rest.has(k))) {
            setGroupBy(saved?.groupBy ?? null);
            setGroupTree(!!saved?.groupTree);
            setGroupTreeLevel(normalizeTreeLevel(saved?.groupTreeLevel));
          }
        }
      }
      setViewPending(false);
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          next.delete("view");
          return next;
        },
        { replace: true },
      );
    },
    [viewParam],
  );

  // Leaving (or replacing) a query view also ends the deep link's highlight
  // and whatever draft was open.
  const applyQuery = useCallback((query: ActiveQuery | null) => {
    setActiveQuery(query);
    // Leaving a view drops its matched-cards columns; a view applied from
    // the sidebar brings its own right after (`applyViewViaColumns`).
    if (!query) setViaSelection(NO_VIA_SELECTION);
    setDeepLinkedViewId(null);
    setQueryDraft(null);
    setDraftError(null);
  }, []);

  // Selecting any type but the start type leaves the query view. An open
  // draft is never dropped that way: the Types facet is locked while one is
  // open, and a filter change from elsewhere leaves the draft as it is.
  useEffect(() => {
    if (!queryMatchesTypes && !queryDraft) applyQuery(null);
  }, [queryMatchesTypes, queryDraft, applyQuery]);

  // --- Query builder (the path strip in edit mode) ---------------------------

  // Only the start types selected, the type-specific facets reset (as the
  // sidebar's type toggle does) unless they already were. Several types are
  // ticked as the toggle ticks them one by one: the facets of a single type
  // go, the ones every type shares stay. No type left (the draft's last typed
  // line removed) clears the selection, as un-ticking the last type does.
  const pinStartTypes = useCallback((types: string[]) => {
    setFilters((f) =>
      sameTypeSet(f.types, types)
        ? f
        : { ...filtersAfterTypeToggle({ ...f, types: [] }, ""), types: [...types] },
    );
  }, []);

  const beginQueryDraft = useCallback(
    (clearFilters: boolean) => {
      // A new draft always starts on the strip's type chooser.
      if (clearFilters) {
        // The grid shows exactly what the chain matches: every facet, the
        // selected type and every column filter go (Cancel puts them back).
        // The model in its STORED form, so Cancel restores it with the
        // right flag: a filter the user typed comes back as display text
        // and is not translated.
        draftRestoreRef.current = {
          filters: filtersRef.current,
          columnFilterModel: filterModelIsStoredRef.current
            ? columnFilterModelRef.current
            : markDisplayFilterModel(columnFilterModelRef.current),
        };
        setFilters(emptyFilters());
        applyColumnFilters({});
      }
      setQueryDraft({ query: { type: "" }, viewId: null });
      setDraftError(null);
      setFilterDrawerOpen(false);
    },
    [applyColumnFilters],
  );

  const startQueryDraft = useCallback(() => {
    // Nothing to lose → start straight away; otherwise confirm the clearing.
    if (hasActiveFacets(filtersRef.current) || hasColumnFilters) {
      setStartConfirmOpen(true);
      return;
    }
    beginQueryDraft(false);
  }, [hasColumnFilters, beginQueryDraft]);

  const confirmStartQueryDraft = useCallback(() => {
    setStartConfirmOpen(false);
    beginQueryDraft(true);
  }, [beginQueryDraft]);

  const editActiveQuery = useCallback(() => {
    if (!activeQuery) return;
    setQueryDraft({ query: activeQuery.query, viewId: activeQuery.viewId });
    setDraftError(null);
  }, [activeQuery]);

  const changeDraft = useCallback(
    (next: QueryDraft) => {
      // New start types are selected in the same render, so the draft never
      // looks like it left its types.
      const nextTypes = startTypes(next.query);
      if (!sameTypeSet(nextTypes, queryDraft ? startTypes(queryDraft.query) : [])) {
        pinStartTypes(nextTypes);
      }
      setQueryDraft(next);
      setDraftError(null);
    },
    [queryDraft, pinStartTypes],
  );

  const cancelDraft = useCallback(() => {
    // A new draft that cleared the filters puts them back.
    const restore = queryDraft?.viewId == null ? draftRestoreRef.current : null;
    draftRestoreRef.current = null;
    if (restore) {
      setFilters(restore.filters);
      applyColumnFilters(restore.columnFilterModel);
    }
    setQueryDraft(null);
    setDraftError(null);
    setPendingSave(null);
    // Back to the view in force, on its own start types.
    if (activeQuery) pinStartTypes(startTypes(activeQuery.query));
  }, [queryDraft, activeQuery, pinStartTypes, applyColumnFilters]);

  const saveDraft = useCallback(async () => {
    if (!queryDraft || setProblem(queryDraft.query)) return;
    const { query, viewId } = queryDraft;
    if (!viewId) {
      // A new view is named and shared in the sidebar's save dialog, which
      // only the open drawer / expanded sidebar renders.
      if (isMobile) setFilterDrawerOpen(true);
      else setSidebarCollapsed(false);
      setPendingSave(query);
      return;
    }
    setDraftSaving(true);
    setDraftError(null);
    try {
      // The server derives `card_type` and `filters.types` from the query's
      // start types, so only the query is sent — and the view's columns when
      // it holds matched-cards columns or some are on: they name steps of the
      // query, so they follow it (the view's other columns are sent back as
      // stored), and so does the stored layout, less every `via:` entry for a
      // step not kept. A draft always edits the view in force (`viewId` is
      // `activeQuery.viewId`), whose switched-on steps `viaColumnsFor` reads.
      const body: Record<string, unknown> = { query };
      const stored = bookmarkIndex.get(viewId);
      const nextVia = viaColumnsFor(query);
      const nextKeys = splitViewColumns(nextVia).via;
      const storedColumns = splitViewColumns(stored?.columns);
      if (stored && (storedColumns.via.length > 0 || nextVia.length > 0)) {
        body.columns = [...storedColumns.columns, ...nextVia];
        const layout = stripViaLayout(stored.column_filter_model, stored.column_state, nextKeys);
        // A model left holding only the display-text marker stores as none.
        body.column_filter_model = storableFilterModel(layout.filterModel);
        body.column_state = layout.columnState ?? null;
      }
      const saved = await api.patch<Bookmark>(`/bookmarks/${viewId}`, body);
      setBookmarkIndex((prev) => new Map(prev).set(saved.id, saved));
      // New start types reset the view's stored facets on the server: apply
      // them as saved, so no facet of the old types lingers.
      const nextFilters = bookmarkFilters(saved);
      if (nextFilters) setFilters(nextFilters);
      const grouping = bookmarkGrouping(saved);
      setGroupBy(grouping.groupBy);
      setGroupTree(grouping.groupTree);
      setGroupTreeLevel(grouping.groupTreeLevel);
      applyQuery(activeQueryFromBookmark(saved));
      // Re-anchor the switched-on steps on the query just saved, with the
      // keys just saved: a later edit is pruned against this query, not the
      // one a pill was first clicked on (which would bring back a key this
      // save dropped).
      setViaSelection({ query: saved.query ?? query, keys: nextKeys });
      setBookmarksRevision((r) => r + 1);
    } catch (err) {
      const detail = (err as { detail?: unknown } | null)?.detail;
      setDraftError(
        typeof detail === "string" ? detail : err instanceof Error ? err.message : "error",
      );
    } finally {
      setDraftSaving(false);
    }
  }, [queryDraft, isMobile, applyQuery, bookmarkIndex, viaColumnsFor]);

  const clearPendingSave = useCallback(() => setPendingSave(null), []);

  // All relation type keys we need to fetch (including grouped duplicates)
  const allRelTypeKeys = useMemo(() => {
    const keys: string[] = [];
    for (const group of relTypeGroupMap.values()) {
      for (const k of group) keys.push(k);
    }
    return keys;
  }, [relTypeGroupMap]);

  /**
   * Every card related to `cardId` through any relation type that connects
   * the selected type to `otherTypeKey`, merged — the relation FILTER's
   * card-type vocabulary (`rel_<CardType>=` deep links). The grid's columns
   * read one side each through `relatedRefsOnSide` instead.
   */
  const relatedRefsOf = useCallback(
    (cardId: string | undefined, otherTypeKey: string): RelatedCardRef[] => {
      if (!cardId) return [];
      const out: RelatedCardRef[] = [];
      for (const rk of relTypeGroupMap.get(otherTypeKey) ?? []) {
        const refs = relationsMap.get(rk)?.get(cardId);
        if (refs) out.push(...refs);
      }
      return out;
    },
    [relTypeGroupMap, relationsMap],
  );

  /**
   * The cards behind one relation cell: one relation-type side (`sideKey`),
   * read from its own `relationsMap` entry. The cell's valueGetter and the
   * context menu's Preview list both go through here, so a cell's text and
   * its menu cannot drift apart.
   */
  const relatedRefsOnSide = useCallback(
    (cardId: string | undefined, side: string): RelatedCardRef[] =>
      (cardId && relationsMap.get(side)?.get(cardId)) || [],
    [relationsMap],
  );

  // True while the relation request is in flight. Relation cells render a
  // placeholder instead of looking empty — an empty cell is indistinguishable
  // from "no relations", which is what made slow loads read as missing data
  // (and made "Export current view" silently lossy).
  const [relationsLoading, setRelationsLoading] = useState(false);
  // Only the newest relations request may write `relationsMap` — otherwise a
  // slow request for type A lands after a fast one for type B and overwrites it.
  const relationsRequest = useLatestRequest();
  // The in-flight fetch, so "Export current view" can await it.
  const relationsInflightRef = useRef<Promise<void> | null>(null);

  // Fetch and index every relation touching the selected card type.
  //
  // One request, filtered server-side to `card_type` + the relation types this
  // grid actually renders. This used to be N parallel `?type=<key>` requests
  // (10+ for Application), each returning every relation of that type in the
  // instance, of which `buildRelationIndex` kept only the edges touching the
  // selected type.
  const fetchRelations = useCallback(async () => {
    if (!selectedType || allRelTypeKeys.length === 0) {
      relationsRequest.cancel();
      relationsInflightRef.current = null;
      setRelationsMap(new Map());
      setRelationsLoading(false);
      return;
    }

    setRelationsLoading(true);
    const run = relationsRequest.run(async ({ signal, isCurrent }) => {
      let rels: Relation[] = [];
      try {
        const params = new URLSearchParams({
          card_type: selectedType,
          types: allRelTypeKeys.join(","),
        });
        rels = await api.get<Relation[]>(`/relations?${params}`, { signal });
      } catch {
        rels = [];
      }
      // A newer fetch has started; its result wins and it owns the flags.
      if (!isCurrent()) return;

      // Bucket the flat response per relation type, then index each bucket
      // exactly as before — `relationsMap` keeps its shape, so the column
      // defs, sidebar filters and relation popover are unaffected.
      const byType = new Map<string, Relation[]>();
      for (const rel of rels) {
        const bucket = byType.get(rel.type);
        if (bucket) bucket.push(rel);
        else byType.set(rel.type, [rel]);
      }
      const newMap = new Map<string, Map<string, RelatedCardRef[]>>();
      for (const key of allRelTypeKeys) {
        const rt = relationTypes.find((r) => r.key === key);
        if (!rt) continue;
        const bucket = byType.get(key) ?? [];
        // The union drives the cell, Preview, export and the card-type deep
        // link; a self-referencing type ALSO gets one index per side so the
        // sidebar can offer "has site" and "is site of" as separate facets.
        newMap.set(key, buildRelationIndex(bucket, rt, selectedType));
        if (rt.source_type_key === rt.target_type_key) {
          newMap.set(sideKey(rt, true), buildRelationIndex(bucket, rt, selectedType, "out"));
          newMap.set(sideKey(rt, false), buildRelationIndex(bucket, rt, selectedType, "in"));
        }
      }
      setRelationsMap(newMap);
      setRelationsLoading(false);
      relationsInflightRef.current = null;
    });
    relationsInflightRef.current = run;
    await run;
  }, [selectedType, allRelTypeKeys, relationTypes, relationsRequest]);

  // Relations depend only on the selected type and its relation types — the
  // server filters by `card_type`, so the result is the same regardless of
  // which cards happen to be loaded. Deliberately NOT keyed on `data`: that
  // dependency re-fetched every relation in the instance on each search
  // keystroke, filter toggle, archive and inline edit. Explicit refreshes
  // after a relation edit still call `fetchRelations()` directly.
  useEffect(() => {
    fetchRelations();
  }, [fetchRelations]);

  // A relation edited through a relation cell: the relation columns and the
  // matched cards (the rows are not reloaded for it).
  const handleRelationsChanged = useCallback(() => {
    fetchRelations();
    refreshMatches();
  }, [fetchRelations, refreshMatches]);

  // --- Matched cards for the switched-on steps ------------------------------
  // One `POST /cards/query/matches` for every switched-on step and every
  // loaded row. Like the relations above it is deliberately NOT refetched on
  // every `data` change (a search keystroke, a facet toggle): only when the
  // query or the switched-on steps change, when rows appear that the last
  // answer did not cover, after a write on the page (`viaNonce`), or after a
  // failed request. Rows that went away are still in it.
  const [viaMatches, setViaMatches] = useState<CardQueryMatchesResponse["rows"]>({});
  const [viaLoading, setViaLoading] = useState(false);
  const [viaFailed, setViaFailed] = useState(false);
  const viaRequest = useLatestRequest();
  // The in-flight fetch, so "Export current view" can await it.
  const viaInflightRef = useRef<Promise<void> | null>(null);
  // What the matches in hand answer: the query and steps sent, and the rows.
  const viaFetchedRef = useRef<{ signature: string; ids: Set<string> } | null>(null);
  const viaQuery = queryDraft ? null : (activeQuery?.query ?? null);
  useEffect(() => {
    if (!viaQuery || shownViaKeys.length === 0) {
      // Nothing switched on (or a draft open): drop what was fetched, so a
      // column switched on later never shows another query's answer.
      if (viaFetchedRef.current) {
        viaRequest.cancel();
        viaInflightRef.current = null;
        viaFetchedRef.current = null;
        setViaMatches({});
        setViaLoading(false);
        setViaFailed(false);
      }
      return;
    }
    // The rows of this query are still on their way; ask once they are here.
    // `data` can also still be the previous query's rows in the render where
    // the query changed, before their reload started: asking then would send
    // the new query with the old ids, and ask again a moment later.
    if (loading || dataQueryKey !== JSON.stringify(viaQuery)) return;
    const ids = data.map((c) => c.id);
    // `viaNonce` moves after a write on the page, which can change any match.
    const signature = JSON.stringify([viaQuery, shownViaKeys, viaNonce]);
    const fetched = viaFetchedRef.current;
    if (fetched && fetched.signature === signature && ids.every((id) => fetched.ids.has(id))) {
      return;
    }
    viaFetchedRef.current = { signature, ids: new Set(ids) };
    if (ids.length === 0) {
      // No rows, nothing to ask (the endpoint takes at least one id): an
      // empty answer, not a failure.
      viaRequest.cancel();
      viaInflightRef.current = null;
      setViaMatches({});
      setViaLoading(false);
      setViaFailed(false);
      return;
    }
    const body: CardQueryMatchesRequest = { query: viaQuery, nodes: shownViaKeys, ids };
    setViaLoading(true);
    const run = viaRequest.run(async ({ isCurrent }) => {
      try {
        const res = await api.post<CardQueryMatchesResponse>("/cards/query/matches", body);
        if (!isCurrent()) return;
        setViaMatches(res?.rows ?? {});
        setViaFailed(false);
      } catch {
        if (!isCurrent()) return;
        // Like a failed relations fetch: the cells stay empty, and the
        // column header says why rather than a dialog in the way. Nothing
        // is recorded as fetched, so the next run (new rows, a write on the
        // page) asks again. Only the current run gets here, and only a run
        // that sent a request is ever current, so the record is this one's.
        viaFetchedRef.current = null;
        setViaMatches({});
        setViaFailed(true);
      }
      setViaLoading(false);
      viaInflightRef.current = null;
    });
    viaInflightRef.current = run;
  }, [viaQuery, shownViaKeys, data, dataQueryKey, loading, viaNonce, viaRequest]);

  // Pre-computed hierarchy display paths (id → "Parent / Child").
  // Built once from raw API data; completely detached from the mutable row objects
  // that AG Grid holds, so grid-internal writes to data[field] cannot corrupt paths.
  const parentPaths = useMemo(() => buildParentPaths(data), [data]);
  const cardsById = useMemo(() => buildCardIndex(data), [data]);
  const descendantIndex = useMemo(() => buildDescendantIndex(data), [data]);
  const parentNameOf = useCallback(
    (parentId: string | null | undefined) =>
      (parentId ? cardsById.get(parentId)?.name : "") ?? "",
    [cardsById],
  );

  // Client-side filtering
  // Who holds which role, per loaded card — built once per row set, not per
  // filter pass.
  // Only the roles the card's TYPE defines: a leftover assignment of a role
  // its type no longer has is invisible to the column, the facet and the
  // filter alike.
  const holdersByCard = useMemo(() => {
    const map = new Map<string, StakeholderHolders>();
    const none = new Set<string>();
    for (const card of data) {
      map.set(
        card.id,
        stakeholderHolders(card.stakeholders, stakeholderRolesOfType.get(card.type) ?? none),
      );
    }
    return map;
  }, [data, stakeholderRolesOfType]);

  const filteredData = useMemo(() => {
    let result = data;

    // When multiple types selected, filter client-side (API only supports single type)
    if (filters.types.length > 1) {
      result = result.filter((card) => filters.types.includes(card.type));
    }

    // Subtype filter ("(empty)" matches cards with no subtype set)
    if (filters.subtypes.length > 0) {
      result = result.filter((card) => filters.subtypes.includes(card.subtype || EMPTY_VALUE));
    }

    // Lifecycle filter ("(empty)" matches cards with no/unstarted lifecycle)
    if (filters.lifecyclePhases.length > 0) {
      result = result.filter((card) => filters.lifecyclePhases.includes(getLifecyclePhase(card) || EMPTY_VALUE));
    }

    // Origin filter — the channel each card was created through. Server-side
    // already when exactly one is picked; re-applying it then is a no-op.
    // A card made before the channel was tracked (null) matches none.
    const origins = filters.origins ?? [];
    if (origins.length > 0) {
      result = result.filter((card) => !!card.created_via && origins.includes(card.created_via));
    }

    // End-of-life filter. "(empty)" matches cards with nothing recorded —
    // absent from the resolved map is exactly that state, which is why the
    // endpoint omits them rather than returning a null status.
    if (filters.eolStatuses.length > 0) {
      result = result.filter((card) =>
        filters.eolStatuses.includes(eolOf(card)?.status ?? EMPTY_VALUE),
      );
    }

    // Link type — the qualifier on this card's link to its parent (#1100).
    // "(empty)" matches a child whose link carries no type, and a root, since
    // neither has one recorded.
    if ((filters.linkTypes?.length ?? 0) > 0) {
      result = result.filter((card) =>
        filters.linkTypes.includes(card.parent_label || EMPTY_VALUE),
      );
    }

    // Data quality filter — disjoint bands, OR'd (see dataQualityBands.ts)
    if (filters.dataQualityBands.length > 0) {
      const bands = filters.dataQualityBands;
      result = result.filter((card) => bands.includes(bandOf(card.data_quality)));
    }

    // Attribute filters (client-side) — supports different field types
    const attrEntries = Object.entries(filters.attributes);
    if (attrEntries.length > 0) {
      result = result.filter((card) => {
        const attrs = card.attributes || {};
        return attrEntries.every(([key, val]) => {
          const actual = attrs[key];
          // single/multi-select: array of allowed values (OR match).
          // "(empty)" matches cards with no value for this attribute.
          if (Array.isArray(val)) {
            if (val.length === 0) return true;
            if (valueIsEmpty(actual)) return val.includes(EMPTY_VALUE);
            // Compared as strings, so a yes/no value matches "true" / "false".
            if (Array.isArray(actual)) return actual.some((a) => val.includes(String(a)));
            return val.includes(String(actual));
          }
          // "(empty)" as a scalar — URL deep-links seed scalar values, and the
          // report's "Not set" group links land here as attr_<key>=__empty__.
          if (val === EMPTY_VALUE) return valueIsEmpty(actual);
          // number/cost: filter as minimum value
          if (!isNaN(Number(val)) && val !== "" && typeof actual === "number") {
            return actual >= Number(val);
          }
          // boolean: string comparison
          if (val === "true" || val === "false") {
            return String(actual) === val;
          }
          // text: case-insensitive contains
          if (typeof actual === "string" && typeof val === "string") {
            return actual.toLowerCase().includes(val.toLowerCase());
          }
          // exact match fallback
          return actual === val;
        });
      });
    }

    // Relation filters (client-side) — multi-select (OR within a relation type)
    const relEntries = Object.entries(filters.relations || {});
    if (relEntries.length > 0) {
      result = result.filter((card) => {
        return relEntries.every(([relTypeKey, selectedNames]) => {
          if (!Array.isArray(selectedNames) || selectedNames.length === 0) return true;
          // A key is normally a relation type. A deep link whose related card
          // type is reached by several relation types keeps the CARD-TYPE key
          // instead (see normalizeRelationFilterKeys), and resolves to the union
          // across them — "related to this card type at all".
          const refs = relationsMap.has(relTypeKey)
            ? relationsMap.get(relTypeKey)?.get(card.id)
            : relTypeGroupMap.has(relTypeKey)
              ? relatedRefsOf(card.id, relTypeKey)
              : undefined;
          const wantEmpty = selectedNames.includes(EMPTY_VALUE);
          // No related cards of this type → only matches when "(empty)" is selected.
          if (!refs || refs.length === 0) return wantEmpty;
          return selectedNames.some(
            (n) => n !== EMPTY_VALUE && refs.some((r) => r.name === n),
          );
        });
      });
    }

    // Tag filters — OR within a group, AND across groups.
    // A group's "(empty)" token matches cards bearing no tag from that group.
    const selectedTagIds = filters.tagIds || [];
    if (selectedTagIds.length > 0 && tagGroups.length > 0) {
      const tagToGroup = new Map<string, string>();
      const groupTagIdSets = new Map<string, Set<string>>();
      for (const g of tagGroups) {
        groupTagIdSets.set(g.id, new Set(g.tags.map((tg) => tg.id)));
        for (const tg of g.tags) tagToGroup.set(tg.id, g.id);
      }
      // groupId → { ids: real tag ids selected, wantEmpty: "(empty)" selected }
      const byGroup = new Map<string, { ids: Set<string>; wantEmpty: boolean }>();
      const ensure = (gid: string) => {
        let e = byGroup.get(gid);
        if (!e) {
          e = { ids: new Set<string>(), wantEmpty: false };
          byGroup.set(gid, e);
        }
        return e;
      };
      const emptyPrefix = `${EMPTY_VALUE}:`;
      for (const id of selectedTagIds) {
        if (id.startsWith(emptyPrefix)) {
          ensure(id.slice(emptyPrefix.length)).wantEmpty = true;
        } else {
          const gid = tagToGroup.get(id);
          if (gid) ensure(gid).ids.add(id);
        }
      }
      result = result.filter((card) => {
        const cardTagIds = new Set((card.tags || []).map((tg) => tg.id));
        for (const [gid, sel] of byGroup) {
          let anyMatch = false;
          if (sel.wantEmpty) {
            const groupSet = groupTagIdSets.get(gid);
            const hasNoneInGroup = !groupSet || ![...groupSet].some((id) => cardTagIds.has(id));
            if (hasNoneInGroup) anyMatch = true;
          }
          if (!anyMatch) {
            for (const id of sel.ids) {
              if (cardTagIds.has(id)) {
                anyMatch = true;
                break;
              }
            }
          }
          if (!anyMatch) return false;
        }
        return true;
      });
    }

    // Stakeholders facet — OR within a role, AND across roles, over the roles
    // offered in this mode; a pick (a person or "(empty)") only ever matches
    // cards whose type defines the role.
    const stakeholderPicks = sanitizeStakeholderFilters(filters.stakeholders);
    // Stryker disable next-line ConditionalExpression: with no pick the filter keeps every card; the guard only spares the pass and keeps the unfiltered array's identity
    if (hasStakeholderPicks(stakeholderPicks)) {
      const applicable = new Set(offeredStakeholderRoles.map((r) => r.key));
      const none = new Set<string>();
      result = result.filter((card) =>
        matchesInventoryStakeholders(
          holdersByCard.get(card.id),
          stakeholderPicks,
          applicable,
          stakeholderRolesOfType.get(card.type) ?? none,
        ),
      );
    }

    return result;
  }, [data, filters.types, filters.subtypes, filters.lifecyclePhases, filters.origins, filters.eolStatuses, eolOf, filters.linkTypes, filters.dataQualityBands, filters.attributes, filters.relations, filters.tagIds, filters.stakeholders, relationsMap, relTypeGroupMap, relatedRefsOf, tagGroups, holdersByCard, offeredStakeholderRoles, stakeholderRolesOfType]);

  // The Stakeholders facet: per offered role, the people holding it on the
  // loaded cards OF THE SELECTED TYPES (with several selected `data` is the
  // whole repository — the type filter runs client-side), counting only
  // cards whose type defines the role (`holdersByCard` already drops the
  // rest); a picked person no longer among them stays listed.
  const stakeholderFacets = useMemo(() => {
    const inSelection =
      filters.types.length > 0 ? data.filter((card) => filters.types.includes(card.type)) : data;
    const people = new Map<string, string>(Object.entries(userNameMap));
    for (const card of data) {
      card.stakeholders?.forEach((s) => {
        if (s.user_display_name) people.set(s.user_id, s.user_display_name);
      });
    }
    return buildStakeholderFacets({
      roles: offeredStakeholderRoleOptions,
      people: [...people].map(([id, display_name]) => ({ id, display_name })),
      items: inSelection.map((card) => ({ stakeholders: holdersByCard.get(card.id) })),
      picks: sanitizeStakeholderFilters(filters.stakeholders),
      noLongerAssigned: t("filter.stakeholderNoLongerAssigned"),
    });
  }, [data, filters.types, holdersByCard, offeredStakeholderRoleOptions, userNameMap, filters.stakeholders, t]);

  // --- Grouped row data (shared hook — see components/grid/useRowGrouping) ---
  // "Parent" (the tree layer) is only offered while a type in view has
  // a hierarchy; the preference itself is kept while it is not offered.
  const treeApplies = useMemo(
    () => treeGroupingApplies(readableTypes, filters.types),
    [readableTypes, filters.types],
  );
  const treeActive = groupTree && treeApplies;
  // Lookups reach every loaded card — also those outside the group or hidden
  // by a filter — so a re-rooted child can name its missing ancestors.
  const treeAccess = useMemo<
    TreeAccess<Card> & { refreshColumns: string[]; level: number | null }
  >(
    () => ({
      parentIdOf: (c) => c.parent_id,
      lookup: (id) => {
        const c = cardsById.get(id);
        return c ? { name: c.name, parentId: c.parent_id } : undefined;
      },
      refreshColumns: ["core_name"],
      level: groupTreeLevel,
    }),
    [cardsById, groupTreeLevel],
  );
  const grouping = useRowGrouping<Card>(gridRef, {
    rows: filteredData,
    axes: groupAxes,
    groupBy,
    initialFocusGroup: initialFocusGroupRef.current,
    tree: treeActive ? treeAccess : null,
  });

  // Sidebar-facet mirroring: "Show matching" on a facet-backed column also
  // selects the value in the filter panel, so the sidebar, the grid's column
  // filter, and a saved view built from both can never disagree.
  const facetBindings = useMemo(
    () => buildInventoryFacetBindings(filtersRef, setFilters, typeConfig),
    [typeConfig],
  );
  const facetSync = useFacetColumnSync<InventoryRow>(gridRef, {
    bindings: facetBindings,
    facetState: filters,
  });
  resetFacetRegistryRef.current = facetSync.resetRegistry;

  // Right-click / long-press cell menu (Show matching, Filter out, …).
  // Suppressed in grid-edit mode so it never fights the cell editors; filters
  // land in the grid's column filter model, which handleFilterChanged already
  // persists to localStorage and saved views.
  //
  // Preview: on any cell that names a card, open it in the side panel without
  // leaving the grid. A cell naming several cards lists them in a pick stage,
  // exactly as Show matching does for a multi-valued cell.
  const previewTargets = useCallback(
    (ctx: CellMenuContext<InventoryRow>): CellPickTarget[] =>
      inventoryPreviewTargets(ctx, {
        relationSides,
        relatedRefsOnSide,
        typeGlyph: (typeKey) => {
          const ct = types.find((ty) => ty.key === typeKey);
          return { icon: ct?.icon, color: ct?.color };
        },
        locale: i18n.language,
        viaCellOf: (cardId, key) => {
          const cell = viaMatches[cardId]?.[key];
          const node = activeViaNodes.find((n) => n.key === key);
          return cell && node ? { cell, typeKey: node.type } : null;
        },
      }),
    [relationSides, relatedRefsOnSide, types, i18n.language, viaMatches, activeViaNodes],
  );

  // One value of a multi-valued attribute cell as the cell shows it: the
  // column's own formatter run on a one-value array (the multi-select
  // formatter joins option labels, so one key yields exactly its label).
  const splitCellValues = useCallback(
    (ctx: CellMenuContext<InventoryRow>) =>
      splitInventoryCellValues(ctx, (colId, key) =>
        oneValueLabel(gridRef.current?.api?.getColumn(colId)?.getColDef().valueFormatter, key),
      ),
    [],
  );

  const cellMenu = useCellContextMenu<InventoryRow>(gridRef, {
    disabled: () => gridEditMode,
    suppressForRow: (data) => !!data?.__group,
    splitValues: splitCellValues,
    facetSync: facetSync.cellMenu,
    pickAction: {
      icon: "visibility",
      label: t("actions.previewCard"),
      targets: previewTargets,
      onPick: (target) => setPreviewCardId(target.key),
    },
  });

  /**
   * Persist one cell's new value.
   *
   * Throws on failure and never reloads — surfacing the error and deciding
   * whether to re-read is the caller's job, because the two callers want
   * different things: the inline editor reverts one optimistic cell right
   * away, while a drag-fill collects every failure and reloads once at the end.
   *
   * Returns whether the write needs a reload to be reflected correctly (a
   * re-parent cascades levels and the Path column down the whole subtree).
   */
  const persistCellValue = useCallback(
    async (
      card: Card,
      field: string,
      newValue: unknown,
      oldValue: unknown,
    ): Promise<{ needsReload: boolean; refused?: string }> => {
      if (field === "name" || field === "description") {
        await api.patch(`/cards/${card.id}`, { [field]: newValue });
      } else if (field === "subtype" || field === "alias") {
        // An emptied cell clears the column. The grid and the card are the two
        // places where that intent is unambiguous, which is exactly why the
        // Excel importer treats an empty cell as "leave it alone" instead.
        await api.patch(`/cards/${card.id}`, { [field]: (newValue as string) || null });
      } else if (field.startsWith("attr_")) {
        const key = field.replace("attr_", "");
        const fieldDef = typeConfig?.fields_schema
          .flatMap((s) => s.fields)
          .find((f) => f.key === key);
        if (fieldDef && isWriteLockedField(fieldDef)) return { needsReload: false };
        // Merge onto the card's own attributes. Never PATCH /cards/bulk with an
        // `attributes` payload — that endpoint replaces the whole JSONB blob
        // per card and would wipe every other attribute.
        const attrs = { ...card.attributes, [key]: normalizeAttrValue(newValue) };
        await api.patch(`/cards/${card.id}`, { attributes: attrs });
      } else if (field === "parent_id") {
        await api.patch(`/cards/${card.id}`, { parent_id: (newValue as string | null) ?? null });
        return { needsReload: true };
      } else if (field === "parent_label") {
        // Per card, never PATCH /cards/bulk — and unlike parent_id this moves
        // no subtree, so nothing downstream needs reloading.
        await api.patch(`/cards/${card.id}`, {
          parent_label: (newValue as string | null) || null,
        });
      } else if (field === "tags") {
        const oldIds = new Set<string>(((oldValue as TagRef[] | undefined) ?? []).map((v) => v.id));
        const newIds = new Set<string>(((newValue as TagRef[] | undefined) ?? []).map((v) => v.id));
        const toAdd = [...newIds].filter((id) => !oldIds.has(id));
        const toRemove = [...oldIds].filter((id) => !newIds.has(id));
        if (toAdd.length > 0) {
          await api.post(`/cards/${card.id}/tags`, toAdd);
        }
        for (const id of toRemove) {
          await api.delete(`/cards/${card.id}/tags/${id}`);
        }
      } else if (field.startsWith("stakeholder_")) {
        const role = field.slice("stakeholder_".length);
        const oldUserIds = new Set(
          ((oldValue as StakeholderRef[] | undefined) ?? []).map((s) => s.user_id),
        );
        const newUserIds = new Set(
          ((newValue as StakeholderRef[] | undefined) ?? []).map((s) => s.user_id),
        );
        const operations = [
          ...[...newUserIds]
            .filter((id) => !oldUserIds.has(id))
            .map((id) => ({ action: "add", card_id: card.id, user_id: id, role })),
          ...[...oldUserIds]
            .filter((id) => !newUserIds.has(id))
            .map((id) => ({ action: "remove", card_id: card.id, user_id: id, role })),
        ];
        if (operations.length > 0) {
          const res = await api.post<{
            failed: number;
            results?: { status?: string; error?: string | null }[];
          }>("/stakeholders/bulk", { operations });
          // Partial denial (a per-card permission) is reported as a count, not
          // an error — reload so the row shows what actually stuck, and tell
          // a drag-fill the row was refused (`refused`: the server's first
          // reason, or "" when it gave none).
          if (res.failed > 0) {
            const reason = res.results?.find((r) => r.status === "error")?.error;
            return { needsReload: true, refused: reason || "" };
          }
        }
      }
      return { needsReload: false };
    },
    [typeConfig],
  );

  /** Fallback message when the server sends no reason of its own. */
  const cellEditFallback = useCallback(
    (field: string): string => {
      if (field === "parent_id") return t("gridEdit.parentFailed");
      if (field === "parent_label") return t("gridEdit.parentLabelFailed");
      if (field.startsWith("attr_")) return t("gridEdit.attrFailed");
      return t("gridEdit.saveFailed");
    },
    [t],
  );

  const handleCellEdit = async (event: CellValueChangedEvent) => {
    const card = event.data as Card;
    const field = event.colDef.field!;
    try {
      const { needsReload } = await persistCellValue(card, field, event.newValue, event.oldValue);
      if (needsReload) reloadAfterWrite();
    } catch (err) {
      // The server owns the rules — a cycle or name collision on a re-parent, a
      // cleared required attribute, a per-card permission denial. Surface the
      // reason and reload to revert the optimistic cell value.
      setCellEditError(err instanceof Error ? err.message : cellEditFallback(field));
      loadData();
    }
  };

  /**
   * Apply a drag-fill: write the anchor's value into every covered row.
   *
   * Write-then-reload, deliberately: the rows are persisted first and the grid
   * re-reads once at the end, rather than painting optimistically and rolling
   * back per row. That keeps the fill clear of the in-place `valueSetter`
   * mutation trap documented at the top of this file, and means no path here
   * can fire `onCellValueChanged` — so a filled row is never written twice.
   * The confirm dialog covers the grid for the whole window, so the brief
   * staleness is invisible.
   */
  const handleGridFill = useCallback(
    async (
      request: FillRequest<InventoryRow>,
      onProgress: (done: number, total: number) => void,
    ): Promise<FillOutcome> => {
      const field = request.field;
      if (!field) return { succeeded: 0, failures: [] };
      const targets = request.targets.filter((target) => !target.data.__group);

      const results = await runWithConcurrency(
        targets,
        FILL_CONCURRENCY,
        async (target) => {
          const card = target.data as Card;
          const { refused } = await persistCellValue(
            card,
            field,
            // A fresh copy per row: the setters mutate in place, so a shared
            // array would give every filled row the same identity.
            cloneFillValue(request.value),
            currentFieldValue(card, field),
          );
          // A write the server answered with a per-operation refusal is a
          // failure for this row, not a success (the reload below still runs).
          if (refused !== undefined) throw new Error(refused || cellEditFallback(field));
        },
        onProgress,
      );

      const failures: FillFailure[] = [];
      let succeeded = 0;
      results.forEach((result, index) => {
        if (result.status === "fulfilled") {
          succeeded++;
          return;
        }
        const card = targets[index].data as Card;
        failures.push({
          rowId: targets[index].rowId,
          label: card.name || card.id,
          href: `/cards/${card.id}`,
          message:
            result.reason instanceof Error ? result.reason.message : cellEditFallback(field),
        });
      });

      reloadAfterWrite();
      return { succeeded, failures };
    },
    [persistCellValue, cellEditFallback, reloadAfterWrite],
  );

  // Excel-style drag-fill, live only in grid-edit mode. Borrows the freeze
  // hook's wrapper ref and adds no wrapper handlers of its own, so it cannot
  // contend with the cell menu's long-press (which is disabled here anyway).
  const dragFill = useDragFill<InventoryRow>(gridRef, {
    containerRef: columnFreeze.containerRef,
    enabled: () => gridEditMode,
    suppressForRow: (data) => !!data?.__group,
    isFillable: isInventoryFillable,
    onFill: handleGridFill,
  });

  const handleCreate = async (createData: {
    type: string;
    subtype?: string;
    name: string;
    description?: string;
    parent_id?: string;
    attributes?: Record<string, unknown>;
    lifecycle?: Record<string, string>;
  }): Promise<string> => {
    const card = await api.post<Card>("/cards", createData);
    reloadAfterWrite();
    return card.id;
  };

  const handleSelectionChanged = useCallback((event: SelectionChangedEvent) => {
    const rows = event.api.getSelectedRows() as InventoryRow[];
    // Group header rows are unselectable (rowSelection.isRowSelectable), the filter is
    // belt-and-braces so a header id can never reach the mass-edit endpoints.
    setSelectedIds(rows.filter((r) => !r.__group).map((r) => r.id));
  }, []);

  const handleResetColumns = useCallback(() => {
    setSelectedColumns(defaultColumns);
  }, [defaultColumns]);

  const handleSortChanged = useCallback((event: SortChangedEvent) => {
    // Ignore sort events fired by our own applyColumnState() restore.
    if (applyingLayoutRef.current) return;
    const colState = event.api.getColumnState();
    const sorted = colState
      .filter((c) => c.sort)
      .map((c) => ({ colId: c.colId!, sort: c.sort! }));
    setSortModel(sorted);
    // getColumnState() carries each column's sort/sortIndex, and column_state is
    // what saved views persist + restore — so fold the new sort into it here.
    // Without this, a sort-only change (no drag/pin) never reaches the saved
    // view and sorting wouldn't survive reopening it.
    setColumnState(storedColumnState(colState, isRtl) as unknown as ColumnLayoutItem[]);
  }, [isRtl]);

  // Capture order/width/pinning whenever the user drags or pins a column.
  // onDragStopped covers both column moves and resizes (one event at drag end).
  // A genuine user rearrange also ends the initial-restore window.
  const captureColumnState = useCallback(() => {
    if (applyingLayoutRef.current) return;
    const api = gridRef.current?.api;
    if (!api) return;
    restorePendingRef.current = false;
    setColumnState(
      storedColumnState(api.getColumnState(), isRtl) as unknown as ColumnLayoutItem[],
    );
    // The same drag can have moved the column or pinned it; both own their
    // own pref now, so read them back rather than leaving them to the layout.
    gridColumnOrder.syncFromGrid();
    columnFreeze.syncFrozenFromGrid();
  }, [gridColumnOrder, columnFreeze, isRtl]);

  // A finished user resize (header-edge drag or double-click auto-size) is
  // recorded into `columnWidths` by the hook, and refreshes the snapshot so
  // the width reaches a view saved next — an auto-size fires no
  // `onDragStopped`, so `captureColumnState` alone would miss it.
  const handleColumnResized = useCallback(
    (event: ColumnResizedEvent) => {
      gridColumnWidths.onColumnResized(event);
      if (!isUserResize(event)) return;
      setColumnState(
        storedColumnState(event.api.getColumnState(), isRtl) as unknown as ColumnLayoutItem[],
      );
    },
    [gridColumnWidths, isRtl],
  );

  const handleGridReady = useCallback((_event: GridReadyEvent) => {
    setGridReady(true);
  }, []);

  // Reflect the grid's column-filter model into `hasColumnFilters` (drives the
  // toolbar "Clear filters" button) and into the persisted `columnFilterModel`.
  // Skips the model update while our own restore is running, so re-applying a
  // model that references a not-yet-present column (which AG Grid silently
  // drops) doesn't erase that column's filter from the persisted model.
  const handleFilterChanged = useCallback(() => {
    const api = gridRef.current?.api;
    if (!api) return;
    const model = api.getFilterModel() ?? {};
    setHasColumnFilters(Object.keys(model).length > 0);
    // Keep the group headers' representative members in sync with the active
    // column filters (see useRowGrouping).
    grouping.handleFilterChanged();
    if (applyingFilterRef.current) return;
    // A filter edited by hand or from the cell menu: what is typed from here
    // on is the text a cell shows, and is never rewritten. (The grid echoing
    // back part of the stored model — a column it does not hold yet, a filter
    // cleared — is not an edit.)
    if (!isPartOfFilterModel(model, columnFilterModelRef.current)) {
      setFilterModelIsStored(false);
    }
    setColumnFilterModel(model);
  }, [grouping.handleFilterChanged, setFilterModelIsStored]);

  // Keep the item-count pill in sync with the rows AG Grid actually shows.
  // onModelUpdated fires after row data is set and after every filter/sort, so
  // the count reflects the active column filters (not just the sidebar filters).
  const handleModelUpdated = useCallback(() => {
    const api = gridRef.current?.api;
    if (!api) return;
    // Count cards, not group header rows. A collapsed group's members are not
    // in the row model, so its header contributes its member count instead
    // (collapse and column filters never overlap — see handleFilterChanged).
    let count = 0;
    api.forEachNodeAfterFilter((n) => {
      const d = n.data as InventoryRow | undefined;
      if (!d) return;
      if (d.__group) {
        if (d.__group.collapsed) count += d.__group.count;
      } else {
        count++;
        // A collapsed tree parent stands for its hidden branch too.
        const ti = grouping.getTreeInfo(d.id);
        if (ti?.collapsed) count += ti.hiddenDescendants;
      }
    });
    setDisplayedRowCount(count);
    // Finish an expand-then-select started by a collapsed group's checkbox.
    grouping.handleModelUpdated();
  }, [grouping.handleModelUpdated, grouping.getTreeInfo]);

  // Export only what's on screen: the displayed columns, in their current
  // left-to-right order, with their displayed headers, and only the rows left
  // after filtering — in sort order. WYSIWYG, not importable. Values are read
  // straight from the grid (via valueGetters/valueFormatters) so relation,
  // lifecycle, path and date columns come out exactly as displayed.
  const handleExportCurrentView = useCallback(async () => {
    // Relation columns read from `relationsMap`, which is populated
    // asynchronously. Exporting mid-fetch used to emit blank relation cells
    // that looked like real "no relations" data, so wait for the in-flight
    // request first. Grid values are read after the await, never before.
    if (relationsInflightRef.current) {
      try {
        await relationsInflightRef.current;
      } catch {
        // A failed relation fetch already degrades to an empty map; export
        // what we have rather than blocking the download.
      }
    }
    // The matched-cards columns read from their own fetch: the same wait.
    if (viaInflightRef.current) {
      try {
        await viaInflightRef.current;
      } catch {
        // A failed fetch leaves the cells empty; export them as they are.
      }
    }
    const api = gridRef.current?.api;
    if (!api) return;
    // Exclude AG Grid's auto-generated columns (the row-selection / controls
    // column, colId `ag-Grid-ControlsColumn` / `ag-Grid-SelectionColumn`) — they
    // carry no data and would otherwise surface as an empty leading column.
    // The Logo column is excluded too: a workbook cell cannot hold the image,
    // so it would export as a column of blanks under a "Logo" header.
    const displayed = api
      .getAllDisplayedColumns()
      .filter((c) => !c.getColId().startsWith("ag-Grid-") && c.getColId() !== LOGO_COLUMN_KEY);
    const columns = displayed.map((c) => ({
      colId: c.getColId(),
      headerName: api.getDisplayNameForColumn(c, null) || c.getColId(),
    }));
    const rows: Record<string, unknown>[] = [];
    // forEachNodeAfterFilterAndSort walks EVERY row that passes the active
    // filters, in display (sort) order — it ignores pagination and row
    // virtualization. So the export always covers the full filtered result,
    // not just the rows currently scrolled/paged into view. (Do not switch to
    // getRenderedNodes(), which is viewport-bound.)
    api.forEachNodeAfterFilterAndSort((node) => {
      if (!node.data || (node.data as InventoryRow).__group) return;
      const row: Record<string, unknown> = {};
      for (const col of displayed) {
        row[col.getColId()] = api.getCellValue({
          rowNode: node,
          colKey: col,
          useFormatter: true,
        });
      }
      rows.push(row);
    });
    const sheetLabel = typeConfig
      ? typeLabel(typeConfig)
      : t("export.viewSheetName", { defaultValue: "View" });
    exportCurrentViewToExcel(rows, columns, { sheetLabel });
  }, [typeConfig, typeLabel, t]);

  // Both export items used to drop their promise, so a refused request or a
  // workbook-writer error produced no file and no message (#1445). Report the
  // reason through the same snackbar as an inline-edit failure.
  const reportIfExportFails = async (pending: unknown) => {
    try {
      await pending;
    } catch (err) {
      console.error(err);
      if (err instanceof ExportCellTooLongError) {
        setCellEditError(
          t("export.cellTooLong", {
            row: err.rowLabel,
            column: err.column,
            length: err.length.toLocaleString(i18n.language),
          }),
        );
        return;
      }
      setCellEditError(
        t("export.failed", {
          message: err instanceof Error ? err.message : t("common:errors.generic"),
        }),
      );
    }
  };

  // Stable AG Grid config objects — prevents unnecessary grid re-renders.
  // `columnFreeze.headerComponentParams` adds the freeze pin to every column
  // header; the resulting pinned state rides along in the column layout that
  // `captureColumnState` already persists (localStorage + saved views).
  const defaultColDef = useMemo(
    () => ({
      sortable: true,
      filter: true,
      resizable: true,
      filterParams: { buttons: ["reset"] },
      headerComponentParams: columnFreeze.headerComponentParams,
    }),
    [columnFreeze.headerComponentParams],
  );
  const rowSelection = useMemo(
    () => ({
      mode: "multiRow" as const,
      enableClickSelection: false,
      headerCheckbox: true,
      selectAll: "filtered" as const,
      isRowSelectable: grouping.isRowSelectable,
    }),
    [grouping.isRowSelectable],
  );
  // Header row ids are namespaced by the grouping hook so switching the
  // group-by can never hand AG Grid a stale row under a reused id.
  const getRowId = useCallback(
    (p: { data: InventoryRow }) => grouping.groupRowId(p.data),
    [grouping.groupRowId],
  );
  // Headers are member clones — without the guard an ARCHIVED representative
  // would dim the whole header row.
  const getRowStyle = useCallback((p: { data?: InventoryRow }) => {
    if (p.data?.__group) return undefined;
    return p.data?.status === "ARCHIVED" ? { opacity: 0.6 } : undefined;
  }, []);
  const onRowClicked = useCallback((e: RowClickedEvent<Card>) => {
    // Collapse/expand is handled by the header renderer's own click handler.
    if ((e.data as InventoryRow | undefined)?.__group) return;
    if (gridEditMode || !e.data || e.event?.defaultPrevented) return;
    // The tree chevron in the Name cell toggles its branch. AG Grid's row
    // listener is native and runs before React's, so the button's own
    // stopPropagation cannot keep this from navigating.
    if ((e.event?.target as Element | null)?.closest?.("[data-tree-toggle]")) return;
    // A click that landed on a link inside a cell (a URL in the description)
    // is the link's. This is AG Grid's own row listener, native and fired
    // before React's, so a `stopPropagation` in the cell renderer never
    // reaches it — and `preventDefault` is not an option, it would cancel the
    // navigation the link exists for.
    if ((e.event?.target as Element | null)?.closest?.("a")) return;
    // Let the browser handle Ctrl/Cmd/Shift+Click and middle-click — they're
    // intended for "open in new tab/window" via the real anchor in the Name
    // cell. Re-firing programmatic navigation here would also navigate the
    // current tab, so skip.
    const evt = e.event as MouseEvent | undefined;
    if (evt?.ctrlKey || evt?.metaKey || evt?.shiftKey || evt?.button === 1) return;
    const api = gridRef.current?.api;
    const selected = api?.getSelectedRows() || [];
    if (selected.length > 0) return;
    navigate(`/cards/${e.data.id}`);
  }, [gridEditMode, navigate]);

  // Mass-editable fields for current type.
  //
  // The Logo column is deliberately absent, and must stay absent: applying one
  // mark to every selected card is never what someone means, and there is no
  // undo for it. A logo is set one card at a time from its cell (or the card
  // page), or in bulk by an agent over MCP — `set_card_logos`, which previews
  // under a dry run first and lands in a revertible mutation batch. Drag-fill
  // is excluded on the same reasoning, in `isInventoryFillable` above.
  type MassEditField = {
    key: string;
    label: string;
    fieldDef?: FieldDef;
    relInfo?: { relType: RelationType; otherTypeKey: string; isSource: boolean };
    group: "core" | "attribute" | "relation";
  };
  const massEditableFields = useMemo<MassEditField[]>(() => {
    const fields: MassEditField[] = [
      { key: "approval_status", label: t("columns.approvalStatus"), group: "core" },
    ];
    if (typeConfig?.subtypes && typeConfig.subtypes.length > 0) {
      fields.push({ key: "subtype", label: t("common:labels.subtype"), group: "core" });
    }
    fields.push({ key: "tags", label: t("columns.tags"), group: "core" });
    // Parent needs one concrete type to pick from (parent is same-type by
    // convention everywhere else), so it follows the same single-type rule as
    // the relation fields below. A card has exactly one parent, so setting the
    // parent of the selection is also how you make N cards children of X.
    if (selectedType && typeConfig?.has_hierarchy) {
      fields.push({ key: "parent", label: t("massEdit.parent.label"), group: "core" });
    }
    if (typeConfig) {
      for (const section of typeConfig.fields_schema) {
        for (const field of section.fields) {
          if (isWriteLockedField(field) || calculatedKeys.has(field.key)) continue;
          // Same gate the grid columns and the export use: a user without
          // costs.view must not be able to overwrite figures they cannot see.
          if (field.type === "cost" && !canViewCostsGlobally) continue;
          fields.push({
            key: `attr_${field.key}`,
            label: fieldLabel(field),
            fieldDef: field,
            group: "attribute",
          });
        }
      }
    }
    // Relation fields — only when a single type is selected. Each (relation type × direction)
    // becomes a distinct mass-edit option, so self-referential relation types appear twice
    // (once in each direction). Hidden relation types and relations to hidden types are skipped.
    if (selectedType) {
      for (const rt of relationTypes) {
        if (rt.is_hidden) continue;
        const sourceMatches = rt.source_type_key === selectedType;
        const targetMatches = rt.target_type_key === selectedType;
        if (!sourceMatches && !targetMatches) continue;
        // "out" direction: selected card is source
        if (sourceMatches && visibleTypeKeys.has(rt.target_type_key)) {
          const verb = relLabel(rt);
          const otherLabel = (() => {
            const ot = types.find((tp) => tp.key === rt.target_type_key);
            return ot ? typeLabel(ot) : rt.target_type_key;
          })();
          fields.push({
            key: `rel_${rt.key}__out`,
            label: `${verb} → ${otherLabel}`,
            relInfo: { relType: rt, otherTypeKey: rt.target_type_key, isSource: true },
            group: "relation",
          });
        }
        // "in" direction: selected card is target. Only render if it's not the same as out
        // (i.e. self-referential, where we already added the "out" side and want both verbs).
        if (targetMatches && visibleTypeKeys.has(rt.source_type_key)) {
          const isSelf = sourceMatches && targetMatches;
          if (!isSelf && sourceMatches) continue; // already covered by out
          const verb = relLabel(rt, true);
          const otherLabel = (() => {
            const ot = types.find((tp) => tp.key === rt.source_type_key);
            return ot ? typeLabel(ot) : rt.source_type_key;
          })();
          fields.push({
            key: `rel_${rt.key}__in`,
            label: `${verb} → ${otherLabel}`,
            relInfo: { relType: rt, otherTypeKey: rt.source_type_key, isSource: false },
            group: "relation",
          });
        }
      }
    }
    return fields;
  }, [typeConfig, selectedType, relationTypes, visibleTypeKeys, types, t, fieldLabel, relLabel, typeLabel, canViewCostsGlobally, calculatedKeys]);

  const currentMassField = massEditableFields.find((f) => f.key === massEditField);

  // Relation-target search runs on the shared `useCardSearch` engine, same as
  // CardPicker and the diagram Insert-Cards dialog. It browses on open (no
  // "type to search" gate), pages in more results as the listbox scrolls, and
  // drops stale responses via the hook's request token.
  useEffect(() => {
    const timer = setTimeout(() => setMassEditRelSearchDebounced(massEditRelSearch), 250);
    return () => clearTimeout(timer);
  }, [massEditRelSearch]);

  const relSearchTypes = useMemo(
    () => (currentMassField?.relInfo ? [currentMassField.relInfo.otherTypeKey] : []),
    [currentMassField],
  );
  const {
    items: massEditRelItems,
    loading: massEditRelLoading,
    hasMore: massEditRelHasMore,
    loadMore: massEditRelLoadMore,
  } = useCardSearch({
    types: relSearchTypes,
    search: massEditRelSearchDebounced,
    enabled: massEditOpen && !!currentMassField?.relInfo,
    pageSize: 50,
  });

  // Exclude the cards being mass-edited so a card can't be linked to itself.
  const massEditRelOptions = useMemo(() => {
    const selectedSet = new Set(selectedIds);
    return massEditRelItems
      .filter((item) => !selectedSet.has(item.id))
      .map((item) => ({ id: item.id, name: item.name, type: item.type }));
  }, [massEditRelItems, selectedIds]);

  const handleMassEdit = async () => {
    if (selectedIds.length === 0 || !massEditField) return;
    setMassEditLoading(true);
    setMassEditError("");
    setMassEditBlockers([]);
    setMassEditSucceeded(0);
    try {
      if (massEditField === "approval_status") {
        const action =
          massEditValue === "APPROVED"
            ? "approve"
            : massEditValue === "REJECTED"
              ? "reject"
              : "reset";
        const results = await Promise.allSettled(
          selectedIds.map((id) =>
            api.post(`/cards/${id}/approval-status?action=${action}`),
          ),
        );

        const blockers: typeof massEditBlockers = [];
        let succeeded = 0;
        results.forEach((r, i) => {
          if (r.status === "fulfilled") {
            succeeded += 1;
            return;
          }
          const id = selectedIds[i];
          const card = data.find((d) => d.id === id);
          const name = card?.name ?? id;
          const reason = r.reason;
          const block =
            reason instanceof ApiError && reason.status === 400
              ? parseApprovalBlock(reason.detail)
              : null;
          if (block) {
            // The backend's list, named through the metamodel.
            const fieldDefs = new Map(
              // Stryker disable next-line ArrayDeclaration: equivalent, a string in place of a section flat-maps to itself and adds an undefined key, never looked up
              (types.find((ct) => ct.key === card?.type)?.fields_schema ?? [])
                .flatMap(
                  // Stryker disable next-line ArrayDeclaration: equivalent, a string in place of a field adds an undefined key, never looked up
                  (sec) => sec.fields ?? [],
                )
                .map((f) => [f.key, f] as const),
            );
            blockers.push({
              id,
              name,
              missingRelations: block.missing_relations.map((x) => x.label),
              missingTagGroups: block.missing_tag_groups.map((x) => x.name),
              // Named by kind (#1527): a mandatory built-in from its key,
              // never looked up among the fields (one may be keyed
              // `description`); a required stakeholder role from its own
              // label and translations ("Stakeholder: Sponsor").
              missingRequiredFields: block.missing_required_fields.map((x) =>
                missingRequiredName(x, (key) => {
                  const def = fieldDefs.get(key);
                  return def && fieldLabel(def);
                }),
              ),
              dataQuality: block.data_quality,
              message: null,
            });
            return;
          }
          blockers.push({
            id,
            name,
            missingRelations: [],
            missingTagGroups: [],
            message: reason instanceof Error ? reason.message : t("massEdit.failed"),
          });
        });

        // Always reload — successful approves committed server-side.
        await reloadAfterWrite();

        if (blockers.length === 0) {
          setMassEditOpen(false);
          setMassEditField("");
          setMassEditValue("");
          return;
        }
        setMassEditSucceeded(succeeded);
        setMassEditBlockers(blockers);
        return;
      }

      if (currentMassField?.relInfo) {
        if (massEditRelTargets.length === 0) {
          setMassEditError(t("massEdit.rel.noTargetsSelected"));
          return;
        }
        const { relType, isSource } = currentMassField.relInfo;
        // Attributes ride on Add only, and only for a type that has editable
        // ones; an empty set keeps the historic "skip what is already linked".
        const relAttrs =
          massEditRelMode === "add" &&
          hasEditableRelationAttributes(relType) &&
          Object.keys(massEditRelAttrs).length > 0
            ? massEditRelAttrs
            : null;
        // Pre-fetch all relations of this type to determine what already exists,
        // so "add" is idempotent and "remove" can locate the relation IDs to delete.
        const allRels = await api
          .get<Relation[]>(`/relations?type=${relType.key}`)
          .catch(() => [] as Relation[]);
        const targetIdSet = new Set(massEditRelTargets.map((tg) => tg.id));

        const ops: Promise<unknown>[] = [];
        const opSourceIds: string[] = [];

        if (massEditRelMode === "add") {
          // For each selected card × each target, create a relation if not already present.
          // We treat already-existing relations as a no-op success (idempotent).
          //
          // With attributes set, an existing link is NOT skipped: `POST
          // /relations` is idempotent on (type, source, target) and writes the
          // supplied attributes onto the row it finds — so re-running Add is how
          // the details of links that already exist get updated. It replaces
          // the row's whole attribute dict, so an existing link is sent its own
          // attributes with the chosen ones laid over them: a detail the user
          // left empty here is kept, never wiped.
          for (const sourceId of selectedIds) {
            const existingByOther = new Map<string, Relation>();
            for (const r of allRels) {
              const a = isSource ? r.source_id : r.target_id;
              const b = isSource ? r.target_id : r.source_id;
              if (a === sourceId) existingByOther.set(b, r);
            }
            for (const tg of massEditRelTargets) {
              const existing = existingByOther.get(tg.id);
              if (existing && !relAttrs) continue;
              if (tg.id === sourceId) continue; // can't link to self
              const body: Record<string, unknown> = {
                type: relType.key,
                source_id: isSource ? sourceId : tg.id,
                target_id: isSource ? tg.id : sourceId,
              };
              if (relAttrs) {
                body.attributes = existing
                  ? { ...((existing.attributes as RelationAttributes | undefined) ?? {}), ...relAttrs }
                  : relAttrs;
              }
              ops.push(api.post("/relations", body));
              opSourceIds.push(sourceId);
            }
          }
        } else {
          // remove: find relations of this type whose other-end is in the chosen targets
          for (const sourceId of selectedIds) {
            for (const r of allRels) {
              const a = isSource ? r.source_id : r.target_id;
              const b = isSource ? r.target_id : r.source_id;
              if (a !== sourceId) continue;
              if (!targetIdSet.has(b)) continue;
              ops.push(api.delete(`/relations/${r.id}`));
              opSourceIds.push(sourceId);
            }
          }
        }

        if (ops.length === 0) {
          // nothing to do — surface as a soft message, not an error
          setMassEditError(
            massEditRelMode === "add"
              ? t("massEdit.rel.nothingToAdd")
              : t("massEdit.rel.nothingToRemove"),
          );
          return;
        }

        const results = await Promise.allSettled(ops);
        // Aggregate per-source-card status: a card "succeeded" if every op for it resolved.
        const cardStatus = new Map<string, { ok: number; fail: number; firstError?: string }>();
        results.forEach((r, i) => {
          const sid = opSourceIds[i];
          const cur = cardStatus.get(sid) ?? { ok: 0, fail: 0 };
          if (r.status === "fulfilled") cur.ok += 1;
          else {
            cur.fail += 1;
            if (!cur.firstError) {
              cur.firstError =
                r.reason instanceof Error ? r.reason.message : t("massEdit.failed");
            }
          }
          cardStatus.set(sid, cur);
        });

        const blockers: typeof massEditBlockers = [];
        let succeeded = 0;
        for (const sid of selectedIds) {
          const status = cardStatus.get(sid);
          if (!status || status.fail === 0) {
            succeeded += 1;
            continue;
          }
          const card = data.find((d) => d.id === sid);
          blockers.push({
            id: sid,
            name: card?.name ?? sid,
            missingRelations: [],
            missingTagGroups: [],
            message: status.firstError ?? t("massEdit.failed"),
          });
        }
        await reloadAfterWrite();
        await fetchRelations();
        if (blockers.length === 0) {
          setMassEditOpen(false);
          setMassEditField("");
          setMassEditValue("");
          setMassEditRelTargets([]);
          setMassEditRelSearch("");
          setMassEditRelAttrs({});
          return;
        }
        setMassEditSucceeded(succeeded);
        setMassEditBlockers(blockers);
        return;
      }

      if (massEditField === "parent") {
        const newParentId = massEditRelMode === "add" ? massEditParent?.id ?? null : null;
        if (massEditRelMode === "add" && !newParentId) {
          setMassEditError(t("massEdit.parent.pickOne"));
          return;
        }
        // Per-card PATCH rather than /cards/bulk: re-parenting fails per card
        // (a name collision under the new parent, a capability depth limit),
        // and the blocker list below reports exactly which ones. One bulk
        // transaction would abort every move because of a single collision.
        const targets = selectedIds.filter((id) => id !== newParentId);
        const results = await Promise.allSettled(
          targets.map((id) => api.patch(`/cards/${id}`, { parent_id: newParentId })),
        );
        const blockers: typeof massEditBlockers = [];
        let succeeded = 0;
        results.forEach((r, i) => {
          if (r.status === "fulfilled") {
            succeeded += 1;
            return;
          }
          const id = targets[i];
          const card = data.find((d) => d.id === id);
          blockers.push({
            id,
            name: card?.name ?? id,
            missingRelations: [],
            missingTagGroups: [],
            message: r.reason instanceof Error ? r.reason.message : t("massEdit.failed"),
          });
        });
        await reloadAfterWrite();
        if (blockers.length === 0) {
          setMassEditOpen(false);
          setMassEditField("");
          setMassEditValue("");
          setMassEditParent(null);
          return;
        }
        setMassEditSucceeded(succeeded);
        setMassEditBlockers(blockers);
        return;
      }

      if (massEditField === "subtype") {
        await api.patch("/cards/bulk", {
          ids: selectedIds,
          updates: { subtype: massEditValue || null },
        });
      } else if (massEditField === "tags") {
        const tagIds = Array.isArray(massEditValue) ? (massEditValue as string[]) : [];
        if (tagIds.length === 0) {
          setMassEditError(t("massEdit.tags.pickAtLeastOne"));
          return;
        }
        const results = await Promise.allSettled(
          selectedIds.map((id) => {
            if (massEditRelMode === "add") {
              return api.post(`/cards/${id}/tags`, tagIds);
            }
            return Promise.all(
              tagIds.map((tagId) => api.delete(`/cards/${id}/tags/${tagId}`)),
            );
          }),
        );
        const blockers: typeof massEditBlockers = [];
        let succeeded = 0;
        results.forEach((r, i) => {
          if (r.status === "fulfilled") {
            succeeded += 1;
            return;
          }
          const id = selectedIds[i];
          const card = data.find((d) => d.id === id);
          blockers.push({
            id,
            name: card?.name ?? id,
            missingRelations: [],
            missingTagGroups: [],
            message:
              r.reason instanceof Error ? r.reason.message : t("massEdit.failed"),
          });
        });
        await reloadAfterWrite();
        if (blockers.length === 0) {
          setMassEditOpen(false);
          setMassEditField("");
          setMassEditValue("");
          return;
        }
        setMassEditSucceeded(succeeded);
        setMassEditBlockers(blockers);
        return;
      } else if (massEditField.startsWith("attr_")) {
        const attrKey = massEditField.replace("attr_", "");
        const results = await Promise.allSettled(
          selectedIds.map((id) => {
            const existing = data.find((d) => d.id === id);
            const attrs = {
              ...(existing?.attributes || {}),
              [attrKey]: normalizeAttrValue(massEditValue),
            };
            return api.patch(`/cards/${id}`, { attributes: attrs });
          }),
        );
        const blockers: typeof massEditBlockers = [];
        let succeeded = 0;
        results.forEach((r, i) => {
          if (r.status === "fulfilled") {
            succeeded += 1;
            return;
          }
          const id = selectedIds[i];
          const card = data.find((d) => d.id === id);
          blockers.push({
            id,
            name: card?.name ?? id,
            missingRelations: [],
            missingTagGroups: [],
            message:
              r.reason instanceof Error ? r.reason.message : t("massEdit.failed"),
          });
        });
        await reloadAfterWrite();
        if (blockers.length === 0) {
          setMassEditOpen(false);
          setMassEditField("");
          setMassEditValue("");
          return;
        }
        setMassEditSucceeded(succeeded);
        setMassEditBlockers(blockers);
        return;
      }

      setMassEditOpen(false);
      setMassEditField("");
      setMassEditValue("");
      reloadAfterWrite();
    } catch (e) {
      setMassEditError(e instanceof Error ? e.message : t("massEdit.failed"));
    } finally {
      setMassEditLoading(false);
    }
  };

  const handleMassArchiveConfirmed = () => {
    setMassArchiveOpen(false);
    setSelectedIds([]);
    gridRef.current?.api?.deselectAll();
    reloadAfterWrite();
  };

  const handleMassDeleteConfirmed = () => {
    setMassDeleteOpen(false);
    setSelectedIds([]);
    gridRef.current?.api?.deselectAll();
    reloadAfterWrite();
  };

  const handleMassRestoreConfirmed = () => {
    setMassRestoreOpen(false);
    setSelectedIds([]);
    gridRef.current?.api?.deselectAll();
    reloadAfterWrite();
  };

  // One column per switched-on step, in the order switched on: its header
  // ("<Type> · matched", numbered when two steps share a type) and the path
  // from the row's card to the step, read with the relation verbs.
  const viaColumnInfo = useMemo(() => {
    const byKey = new Map(activeViaNodes.map((n) => [n.key, n]));
    const shown = shownViaKeys
      .map((k) => byKey.get(k))
      .filter((n): n is MatchNode => n !== undefined);
    const nameOf = (key: string) => typeLabel(types.find((ct) => ct.key === key)) || key;
    return shown.map((node) => {
      const type = types.find((ct) => ct.key === node.type);
      const label = nameOf(node.type);
      const sameType = shown.filter((n) => n.type === node.type);
      const header =
        sameType.length > 1
          ? t("queryMatches.headerNumbered", { type: label, n: sameType.indexOf(node) + 1 })
          : t("queryMatches.header", { type: label });
      const parts = [nameOf(node.startType)];
      let from = node.startType;
      for (const step of node.path) {
        const rt = hopRelationType(step, relationTypes);
        const verb = hopVerb(rt, from, i18n.language, step.relation) || step.relation;
        parts.push(`${verb} ${nameOf(step.type)}`);
        from = step.type;
      }
      return {
        key: node.key,
        colId: viaColumnId(node.key),
        type,
        header,
        tooltip: t("queryMatches.headerTooltip", { type: label, path: parts.join(PATH_SEPARATOR) }),
      };
    });
  }, [activeViaNodes, shownViaKeys, types, relationTypes, typeLabel, t, i18n.language]);

  // The extension field-type registry: an `ext.*` column's formatter depends
  // on whether its type supplies `text`, and a type can register after the
  // first render.
  const extFieldTypes = useExtensionFieldTypes();
  const columnDefs = useMemo<ColDef[]>(() => {
    // ── Display text for "Export current view" ──────────────────────────────
    // That export reads every cell with `getCellValue({ useFormatter: true })`,
    // which returns the `valueFormatter` output or, failing that, the RAW cell
    // value — it never consults `cellRenderer`. So every column whose renderer
    // maps a key to a label needs a matching `valueFormatter`, or the workbook
    // gets internal keys and record ids instead of what's on screen (#887).
    // The same formatter is now ALSO what the header filter, the sort, the
    // quick filter and the cell menu's "Show matching" read: the defs pass
    // through `displayColumns` (#1470), which points them all at it. So a
    // column never gets a label only in its `cellRenderer` — the label goes in
    // the `valueFormatter` (or a `filterValueGetter` when the filter text is
    // deliberately more than the cell shows, as for stakeholders).
    //
    // Two rules for these formatters:
    //   1. Read `p.value` ONLY, never `p.data`/`p.node`. `agSelectCellEditor`
    //      formats its dropdown options via `formatValue(column, null, value)`,
    //      i.e. with no row — a data-aware formatter throws and breaks inline
    //      editing.
    //   2. Always return a string. A nullish return falls back to the raw
    //      value, which is exactly the bug.
    const optionText = (options: FieldDef["options"], v: unknown): string => {
      const opt = options?.find((o) => o.key === v);
      if (opt) return optLabel(opt);
      return v === null || v === undefined ? "" : String(v);
    };
    const optionsText = (options: FieldDef["options"], v: unknown): string =>
      (Array.isArray(v) ? v : []).map((x) => optionText(options, x)).join(", ");
    // Shared by the approval chip and its formatter so the two can't drift.
    // An unrecognised status renders as an empty cell, so it exports as one.
    const approvalText = (v?: string): string => {
      if (!v || !(v in APPROVAL_STATUS_COLORS)) return "";
      const labels: Record<string, string> = {
        DRAFT: t("common:status.draft"),
        APPROVED: t("common:status.approved"),
        BROKEN: t("common:status.broken"),
        REJECTED: t("common:status.rejected"),
      };
      return labels[v] || v;
    };
    // A boolean column reads and edits like a single-select one (#1266): the
    // green Yes / blue No pill, blank when unset. Its formatter only compares
    // `p.node` to null — the editor-dropdown case of rule 1 above — and never
    // dereferences it.
    const boolLabels = { yes: t("common:labels.yes"), no: t("common:labels.no") };
    const boolColumn = {
      ...booleanColumnDef({ ...boolLabels, none: t("common:labels.none") }),
      cellRenderer: (p: { value?: unknown }) => {
        const opt = booleanOption(p.value, boolLabels);
        return opt ? <OptionChip option={opt} value={opt.key} label={opt.label} /> : null;
      },
    };

    const cols: ColDef[] = [
      {
        colId: "core_type",
        field: "type",
        headerName: t("common:labels.type"),
        width: 140,
        hide: !selectedColumns.has("core_type"),
        valueFormatter: (p: { value?: string }) => {
          const tp = types.find((x) => x.key === p.value);
          return tp ? typeLabel(tp) : p.value ?? "";
        },
        cellRenderer: (p: { value: string }) => {
          const tp = types.find((x) => x.key === p.value);
          return tp ? (
            <Chip
              size="small"
              label={typeLabel(tp)}
              sx={{ bgcolor: tp.color, color: readableTextColor(tp.color), fontWeight: 500 }}
            />
          ) : (
            p.value
          );
        },
      },
      {
        colId: "core_name",
        field: "name",
        headerName: t("common:labels.name"),
        flex: 1,
        minWidth: 220,
        editable: gridEditMode,
        hide: !selectedColumns.has("core_name"),
        cellStyle: gridEditMode
          ? { fontWeight: 500 }
          : { cursor: "pointer", fontWeight: 500 },
        cellRenderer: gridEditMode
          ? // Edit mode keeps AG Grid's plain value — unless the tree is on,
            // where the indentation and chevron still frame it (no link).
            treeActive
            ? (p: { data?: Card; value: string; context?: GroupRowContext }) => {
                const ti = p.data ? p.context?.getTreeInfo?.(p.data.id) : undefined;
                if (!p.data || !ti) return <TruncatedText text={p.value ?? ""} />;
                return (
                  <TreeNameFrame
                    id={p.data.id}
                    name={p.data.name}
                    info={ti}
                    nameOf={(cid) => cardsById.get(cid)?.name}
                    onToggle={p.context?.toggleParentCollapse}
                  >
                    <TruncatedText text={p.value} />
                  </TreeNameFrame>
                );
              }
            : (p: { value?: string | null }) => <TruncatedText text={p.value ?? ""} />
          : (p: { data?: Card; value: string; context?: GroupRowContext }) => {
              if (!p.data) return p.value ?? "";
              const id = p.data.id;
              const ti = p.context?.getTreeInfo?.(id);
              const cell = (
                <Box
                  sx={{
                    display: "flex",
                    alignItems: "center",
                    gap: 0.5,
                    width: "100%",
                  }}
                >
                  <Tooltip title={t("actions.previewCard")}>
                    <IconButton
                      size="small"
                      onClick={(e) => {
                        // Don't bubble up to onRowClicked (which would
                        // navigate to the full page), and don't follow the
                        // sibling link.
                        e.stopPropagation();
                        e.preventDefault();
                        setPreviewCardId(id);
                      }}
                      sx={{ p: 0.25 }}
                      aria-label={t("actions.previewCard")}
                    >
                      <MaterialSymbol icon="visibility" size={16} />
                    </IconButton>
                  </Tooltip>
                  <Box
                    component={RouterLink}
                    to={`/cards/${id}`}
                    sx={{
                      color: "inherit",
                      textDecoration: "none",
                      flex: 1,
                      minWidth: 0,
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap",
                      "&:hover": { textDecoration: "underline" },
                    }}
                    // The full name on hover, only when the column cuts it.
                    onMouseEnter={titleWhenTruncated(p.value)}
                    onClick={(e) => {
                      // Modifier-clicks: let the browser handle natively
                      // (open in new tab/window). Suppress the row-click so
                      // the current tab doesn't also navigate.
                      if (
                        e.ctrlKey ||
                        e.metaKey ||
                        e.shiftKey ||
                        (e as React.MouseEvent).button === 1
                      ) {
                        e.stopPropagation();
                      }
                    }}
                  >
                    {p.value}
                  </Box>
                </Box>
              );
              if (!ti) return cell;
              return (
                <TreeNameFrame
                  id={id}
                  name={p.data.name}
                  info={ti}
                  nameOf={(cid) => cardsById.get(cid)?.name}
                  onToggle={p.context?.toggleParentCollapse}
                >
                  {cell}
                </TreeNameFrame>
              );
            },
      },
      {
        // The card's own mark. Only built when a type in view can carry one —
        // on a grid of types that cannot, the column would be a stripe of
        // empty cells whose only effect was taller rows.
        colId: LOGO_COLUMN_KEY,
        headerName: t("columns.logo"),
        width: 80,
        minWidth: 60,
        hide: !selectedColumns.has(LOGO_COLUMN_KEY),
        // An image is neither sortable nor filterable, and it exports as
        // nothing — the Excel writer is handed cells, not pictures.
        sortable: false,
        filter: false,
        // Centres the tile in the cell; the renderer fills the cell so the
        // type-icon placeholder lands in exactly the same place.
        cellStyle: {
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: 0,
        },
        cellRenderer: (p: { data?: Card }) =>
          p.data ? (
            <LogoCell
              card={p.data}
              type={types.find((x) => x.key === p.data!.type)}
              editable={canEditLogos && p.data.status !== "ARCHIVED"}
              onEdit={openLogoMenu}
            />
          ) : null,
      },
      {
        colId: "core_reference",
        field: "reference",
        headerName: t("columns.id"),
        width: 130,
        sortable: true,
        hide: !selectedColumns.has("core_reference"),
        cellStyle: { fontFamily: "monospace", color: "var(--mui-palette-text-secondary)" },
      },
      {
        // The card's other name (#1108). Editable and fill-downable like the
        // Description column — `isInventoryFillable` needs no special case,
        // since the column has a `field` to persist through.
        colId: "core_alias",
        field: "alias",
        headerName: t("common:labels.alias"),
        width: 160,
        sortable: true,
        editable: gridEditMode,
        hide: !selectedColumns.has("core_alias"),
        cellRenderer: (p: { value?: string | null }) =>
          p.value ? <TruncatedText text={p.value} /> : null,
      },
      {
        colId: "core_path",
        headerName: t("columns.path"),
        flex: 1,
        minWidth: 180,
        sortable: true,
        hide: !selectedColumns.has("core_path"),
        valueGetter: (p: { data?: Card }) =>
          p.data ? parentPaths.get(p.data.id) ?? "" : "",
        cellRenderer: (p: { value?: string }) =>
          p.value ? <TruncatedText text={p.value} /> : null,
        cellStyle: { color: "var(--mui-palette-text-secondary)" },
      },
      {
        // The immediate parent, as opposed to core_path's full ancestor chain.
        // Editable in Grid Edit mode so a one-off move needs neither Mass Edit
        // nor a trip to the card detail page. Only offered for a single
        // hierarchical type, matching the Mass Edit Parent field: the picker
        // needs one concrete type to browse.
        colId: "core_parent",
        field: "parent_id",
        headerName: t("columns.parent"),
        flex: 1,
        minWidth: 160,
        sortable: true,
        hide: !selectedColumns.has("core_parent"),
        editable: gridEditMode && !!selectedType && !!typeConfig?.has_hierarchy,
        cellEditor: ParentCellEditor,
        cellEditorPopup: true,
        cellEditorParams: (p: { data: Card }) => ({
          typeKey: p.data.type,
          excludeIds: descendantIndex.get(p.data.id) ?? [p.data.id],
          currentParent: p.data.parent_id
            ? cardsById.get(p.data.parent_id) ?? null
            : null,
        }),
        // The cell value is the raw parent id — see buildCardIndex for why it
        // must not be an object resolved out of a memo.
        valueGetter: (p: { data?: Card }) => p.data?.parent_id ?? null,
        valueSetter: (p: { data: Card; newValue: string | null }) => {
          p.data.parent_id = p.newValue ?? undefined;
          return true;
        },
        // The value is an opaque id, so the header text filter and the sort
        // comparator both have to work off the resolved name instead.
        filterValueGetter: (p: { data?: Card }) => parentNameOf(p.data?.parent_id),
        comparator: (a: string | null, b: string | null) =>
          parentNameOf(a).localeCompare(parentNameOf(b)),
        // …and so does the export, which would otherwise write the raw id (#887).
        valueFormatter: (p: { value?: string | null }) => parentNameOf(p.value),
        cellRenderer: (p: { value: string | null }) => {
          const name = parentNameOf(p.value);
          return name ? <TruncatedText text={name} /> : name;
        },
      },
      ...(hierarchyLabelColumnAvailable
        ? [
            {
              // The label on each row's link to ITS parent (#1100) — its own
              // column rather than a widening of core_parent, whose cell value
              // is documented as the raw parent id and whose editor is a card
              // picker. Keeping them apart also lets a user show one without
              // the other.
              colId: "core_parent_label",
              field: "parent_label",
              headerName: t("columns.parentLabel"),
              width: 170,
              sortable: true,
              hide: !selectedColumns.has("core_parent_label"),
              editable: gridEditMode && !!selectedType,
              cellEditor: "agSelectCellEditor",
              cellEditorParams: {
                // The same filter the card-detail popover applies, so one
                // vocabulary never offers two different choice sets.
                values: ["", ...hierarchyLabelOptions.filter((o) => !o.hidden).map((o) => o.key)],
                // The dropdown stores the key but must read as the label.
                formatValue: (v: string) =>
                  v ? optLabel(hierarchyLabelOptions.find((o) => o.key === v)) || v : "",
              },
              // The stored value is an option key, so the header text filter,
              // the sort and the export all resolve it to the localized label
              // first — otherwise each writes a raw slug (#887).
              filterValueGetter: (p: { data?: Card }) =>
                hierarchyLabelText(p.data?.parent_label),
              comparator: (a: string | null, b: string | null) =>
                hierarchyLabelText(a).localeCompare(hierarchyLabelText(b)),
              valueFormatter: (p: { value?: string | null }) =>
                hierarchyLabelText(p.value),
              cellRenderer: (p: { value?: string | null }) => {
                if (!p.value) return null;
                const option = hierarchyLabelOptions.find((o) => o.key === p.value);
                return (
                  <OptionChip
                    option={option}
                    value={p.value}
                    label={option ? optLabel(option) : undefined}
                  />
                );
              },
            },
          ]
        : []),
      {
        colId: "core_description",
        field: "description",
        headerName: t("common:labels.description"),
        flex: 1,
        minWidth: 200,
        editable: gridEditMode,
        hide: !selectedColumns.has("core_description"),
        ...linkifiedCell,
      },
    ];

    // Add subtype column when a type with subtypes is selected
    if (typeConfig?.subtypes && typeConfig.subtypes.length > 0) {
      cols.push({
        colId: "core_subtype",
        field: "subtype",
        headerName: t("common:labels.subtype"),
        width: 140,
        editable: gridEditMode,
        hide: !selectedColumns.has("core_subtype"),
        ...(gridEditMode
          ? {
              cellEditor: "agSelectCellEditor",
              cellEditorParams: {
                values: ["", ...typeConfig.subtypes.map((s) => s.key)],
              },
            }
          : {}),
        // Also formats the agSelectCellEditor dropdown, so Grid Edit mode now
        // offers subtype names rather than their internal keys.
        valueFormatter: (p: { value?: string }) => {
          if (!p.value) return "";
          const st = typeConfig.subtypes?.find((s) => s.key === p.value);
          return st ? stLabel(st) : p.value;
        },
        cellRenderer: (p: { value: string }) => {
          if (!p.value) return "";
          const st = typeConfig.subtypes?.find((s) => s.key === p.value);
          return (
            <Chip
              size="small"
              label={st ? stLabel(st) : p.value}
              variant="outlined"
            />
          );
        },
      });
    }

    cols.push(
      {
        colId: "core_lifecycle",
        headerName: t("columns.lifecycle"),
        width: 150,
        hide: !selectedColumns.has("core_lifecycle"),
        // Same resolver the badge below renders from — the cell value, the sort
        // key and the exported text must agree with the chip the user sees.
        valueGetter: (p: { data?: Card }) => (p.data ? getLifecyclePhase(p.data) : ""),
        valueFormatter: (p: { value?: string }) =>
          p.value ? t(`common:lifecycle.${p.value}`) : "",
        // A lifecycle is a sequence, so the column sorts in phase order, not
        // by the phase's name (cards with no phase first).
        comparator: compareLifecyclePhases,
        cellRenderer: (p: { data: Card }) => {
          const lifecycle = p.data?.lifecycle as
            | Record<string, string>
            | undefined;
          if (!lifecycle) return "";
          return <LifecycleBadge lifecycle={lifecycle} />;
        },
      },
      // End of life. The value is the resolved date, so sorting and the
      // Excel export both work on a date rather than on a status word; the
      // renderer adds the status colour, and the tooltip the provenance
      // (product cycle, or a manually entered date).
      ...(eolColumnAvailable
        ? [
            {
              colId: EOL_COLUMN_KEY,
              headerName: t("columns.eol"),
              width: 160,
              hide: !eolColumnForced && !selectedColumns.has(EOL_COLUMN_KEY),
              ...dateColumnFilterDef,
              valueGetter: (p: { data?: Card }) =>
                (p.data ? eolOf(p.data)?.eol_date : null) ?? "",
              valueFormatter: (p: { value?: string }) => (p.value ? formatDate(p.value) : ""),
              cellRenderer: (p: { data?: Card; value?: string }) => {
                if (!p.data) return "";
                const entry = eolOf(p.data);
                // Absent while the statuses are still resolving means "not
                // known yet", not "nothing recorded" — a dash either way, but
                // the column must not claim a gap it has not confirmed.
                if (!entry) return eolLoading ? "—" : "";
                const color = EOL_STATUS_COLORS[entry.status];
                const label = tReports(EOL_STATUS_LABEL_KEYS[entry.status]);
                const title = [
                  entry.source === "manual"
                    ? t("filter.eolManual")
                    : `${eolProductLabel(entry.eol_product ?? "", entry.eol_product_title)} ${entry.eol_cycle}`,
                  entry.support_date ? `${t("columns.eolSupport")}: ${formatDate(entry.support_date)}` : null,
                ]
                  .filter(Boolean)
                  .join(" · ");
                return (
                  <Tooltip title={title}>
                    <Box sx={{ display: "flex", alignItems: "center", gap: 0.75 }}>
                      <Box
                        sx={{
                          width: 8,
                          height: 8,
                          borderRadius: "50%",
                          bgcolor: color,
                          flexShrink: 0,
                        }}
                      />
                      <span>{p.value ? formatDate(p.value) : label}</span>
                    </Box>
                  </Tooltip>
                );
              },
            },
          ]
        : []),
      {
        colId: "core_approval_status",
        field: "approval_status",
        headerName: t("columns.approvalStatus"),
        width: 110,
        hide: !selectedColumns.has("core_approval_status"),
        valueFormatter: (p: { value?: string }) => approvalText(p.value),
        cellRenderer: (p: { value: string }) => {
          const color =
            APPROVAL_STATUS_COLORS[p.value as keyof typeof APPROVAL_STATUS_COLORS];
          if (!color) return "";
          return (
            <Chip
              size="small"
              label={approvalText(p.value)}
              sx={{ bgcolor: color, color: "common.white", fontWeight: 500 }}
            />
          );
        },
      },
      {
        colId: "core_data_quality",
        field: "data_quality",
        headerName: t("columns.dataQuality"),
        width: 130,
        hide: !selectedColumns.has("core_data_quality"),
        // A number filter on the figure the bar is labelled with: "equals 85"
        // finds the cell reading 85% whatever the stored float. Named, so the
        // filter no longer depends on the first row's value being a number.
        filter: "agNumberColumnFilter",
        cellDataType: false,
        filterValueGetter: (p: { data?: Card }) => Math.round(p.data?.data_quality || 0),
        // The export carries the caption the bar is labelled with, not the raw
        // float — same rounding, same "missing reads as 0%".
        valueFormatter: (p: { value?: number }) => `${Math.round(p.value || 0)}%`,
        cellRenderer: (p: { value: number }) => (
          // Band colour, so the bar agrees with the sidebar chip that filters
          // it and with the Data Quality report's segments.
          <PercentBar value={p.value} color={bandColor(Math.round(p.value || 0))} width={72} height={6} />
        ),
      },
      {
        colId: "core_tags",
        field: "tags",
        headerName: t("columns.tags"),
        width: 200,
        sortable: false,
        // A list of objects AG Grid would infer a data type for, then warn in
        // the console that edit mode gives it no parser. The editor commits a
        // TagRef[] itself, so there is no text to parse.
        cellDataType: false,
        hide: !selectedColumns.has("core_tags"),
        editable: gridEditMode,
        cellEditor: TagsCellEditor,
        cellEditorPopup: true,
        cellEditorParams: { groups: tagGroups, typeKey: selectedType || undefined },
        valueSetter: (p: { data: Card; newValue: TagRef[] }) => {
          p.data.tags = p.newValue || [];
          return true;
        },
        // The cell value is a TagRef[]; without this, AG Grid's column-header
        // text filter stringifies it to "[object Object]" and never matches a
        // typed tag name (issue #728). Filter on the joined tag names instead.
        filterValueGetter: (p: { data?: Card }) => tagsToFilterText(p.data?.tags),
        // Ditto for the export, which stringified the refs to "[object Object]".
        valueFormatter: (p: { value?: TagRef[] }) => tagsToFilterText(p.value),
        cellRenderer: (p: { value: TagRef[] }) => (
          <ChipListCell
            items={(p.value || []).map((tag) => ({
              key: tag.id,
              label: tag.name,
              color: tag.color,
            }))}
          />
        ),
      }
    );

    // Show status column when archived items are included
    if (filters.showArchived) {
      cols.push({
        colId: "core_status",
        field: "status",
        headerName: t("common:labels.status"),
        width: 110,
        valueFormatter: (p: { value?: string }) =>
          p.value === "ARCHIVED"
            ? t("common:status.archived")
            : t("common:status.active"),
        cellRenderer: (p: { value: string }) => {
          if (p.value === "ARCHIVED") {
            return (
              <Chip size="small" label={t("common:status.archived")} sx={{ bgcolor: STATUS_COLORS.neutral, color: "common.white", fontWeight: 500 }} />
            );
          }
          return <Chip size="small" label={t("common:status.active")} variant="outlined" sx={{ fontWeight: 500 }} />;
        },
      });
    }

    // Add type-specific attribute columns
    if (typeConfig) {
      for (const section of typeConfig.fields_schema) {
        for (const field of section.fields) {
          // Hide cost columns when the user lacks the global costs.view perm.
          // Stakeholder-aware visibility per row would create a confusing
          // grid (some cells empty, others populated) — the inventory grid is
          // gated on the global permission.
          if (field.type === "cost" && !canViewCostsGlobally) continue;
          const colKey = `attr_${field.key}`;
          cols.push({
            field: colKey,
            headerName: fieldLabel(field),
            headerTooltip: fieldHelp(field) || undefined,
            width: 150,
            hide: !selectedColumns.has(colKey),
            editable: gridEditMode && !isWriteLockedField(field) && !calculatedKeys.has(field.key),
            valueGetter: (p: { data: Card }) =>
              (p.data?.attributes || {})[field.key] ?? "",
            valueSetter: (p) => {
              if (!p.data.attributes) p.data.attributes = {};
              (p.data.attributes as Record<string, unknown>)[field.key] =
                p.newValue;
              return true;
            },
            ...(field.type === "single_select" && field.options
              ? {
                  cellEditor: "agSelectCellEditor",
                  cellEditorParams: {
                    values: ["", ...field.options.map((o) => o.key)],
                  },
                  // Feeds the export AND the dropdown above, which used to list
                  // raw option keys.
                  valueFormatter: (p: { value?: unknown }) =>
                    optionText(field.options, p.value),
                  cellRenderer: (p: { value: string }) => {
                    const opt = field.options?.find((o) => o.key === p.value);
                    return opt ? (
                      <Chip
                        size="small"
                        label={optLabel(opt)}
                        sx={
                          opt.color
                            ? { bgcolor: opt.color, color: "common.white" }
                            : {}
                        }
                      />
                    ) : (
                      p.value || ""
                    );
                  },
                }
              : {}),
            ...(field.type === "multiple_select" && field.options
              ? {
                  // Without an editor, inline editing a multi-select cell fell
                  // back to AG Grid's text input and wrote a raw string into a
                  // field that holds option keys (#940).
                  cellEditor: MultiSelectCellEditor,
                  cellEditorPopup: true,
                  cellEditorParams: { options: field.options },
                  valueFormatter: (p: { value?: unknown }) =>
                    optionsText(field.options, p.value),
                  cellRenderer: (p: { value: unknown }) => (
                    <ChipListCell items={optionChipItems(field.options, p.value, optLabel)} />
                  ),
                }
              : {}),
            ...(isFreeTextField(field.type) ? linkifiedCell : {}),
            ...(field.type === "url" ? urlCell : {}),
            ...(field.type === "multiline_text"
              ? {
                  cellEditor: "agLargeTextCellEditor",
                  cellEditorPopup: true,
                  cellEditorParams: { rows: 8, cols: 60, maxLength: 100000 },
                }
              : {}),
            ...(field.type === "percentage"
              ? {
                  ...percentageColumn(field.key),
                  cellEditor: "agNumberCellEditor",
                  cellEditorParams: { min: 0, max: 100, precision: 2 },
                }
              : {}),
            ...(field.type === "date" ? dateColumnFilterDef : {}),
            ...(field.type === "boolean" ? boolColumn : {}),
            // Extension-typed columns render through the fieldTypes registry
            // (same display component as card detail) and are never
            // grid-editable — the spread order deliberately overrides the
            // `editable` set above.
            ...(field.type.startsWith("ext.")
              ? {
                  editable: false,
                  ...extColumnFormatter(field),
                  cellRenderer: (p: { value: unknown }) => (
                    <ExtFieldCell field={field} value={p.value} />
                  ),
                }
              : {}),
          });
        }
      }
    } else if (commonFields.length > 0) {
      // Multiple types selected: show common fields across all selected types
      for (const field of commonFields) {
        if (field.type === "cost" && !canViewCostsGlobally) continue;
        const colKey = `attr_${field.key}`;
        cols.push({
          field: colKey,
          headerName: fieldLabel(field),
          headerTooltip: fieldHelp(field) || undefined,
          width: 150,
          hide: !selectedColumns.has(colKey),
          valueGetter: (p: { data: Card }) =>
            (p.data?.attributes || {})[field.key] ?? "",
          ...(field.type === "single_select" && field.options
            ? {
                valueFormatter: (p: { value?: unknown }) =>
                  optionText(field.options, p.value),
                cellRenderer: (p: { value: string }) => {
                  const opt = field.options?.find((o) => o.key === p.value);
                  return opt ? (
                    <Chip
                      size="small"
                      label={optLabel(opt)}
                      sx={opt.color ? { bgcolor: opt.color, color: "common.white" } : {}}
                    />
                  ) : (
                    p.value || ""
                  );
                },
              }
            : {}),
          ...(field.type === "multiple_select" && field.options
            ? {
                valueFormatter: (p: { value?: unknown }) =>
                  optionsText(field.options, p.value),
                cellRenderer: (p: { value: unknown }) => (
                  <ChipListCell items={optionChipItems(field.options, p.value, optLabel)} />
                ),
              }
            : {}),
          ...(isFreeTextField(field.type) ? linkifiedCell : {}),
          ...(field.type === "url" ? urlCell : {}),
          ...(field.type === "percentage" ? percentageColumn(field.key) : {}),
          ...(field.type === "date" ? dateColumnFilterDef : {}),
          ...(field.type === "boolean" ? boolColumn : {}),
          ...(field.type.startsWith("ext.")
            ? {
                ...extColumnFormatter(field),
                cellRenderer: (p: { value: unknown }) => (
                  <ExtFieldCell field={field} value={p.value} />
                ),
              }
            : {}),
        });
      }
    }

    // Relation columns: one per relation-type side, headed "<verb> <Card type>".
    for (const side of relationSides) {
      const { rt, isSource, otherTypeKey, sideKey: relSideKey, colId: colKey } = side;
      const otherType = types.find((t) => t.key === otherTypeKey);
      const headerName = relationSideLabel(
        rt,
        isSource,
        otherType ? typeLabel(otherType) : otherTypeKey,
        i18n.language,
      );

      cols.push({
        field: colKey,
        headerName,
        width: 180,
        hide: !selectedColumns.has(colKey),
        valueGetter: (p: { data: Card }) =>
          // Deduplicate, then sort alphabetically (#918) so the cell reads
          // consistently and AG Grid's own sort on this column is sane. Names,
          // not ids: two related cards sharing a name read as one value here,
          // exactly as they always have.
          [...new Set(relatedRefsOnSide(p.data?.id, relSideKey).map((r) => r.name))]
            .sort((a, b) => a.localeCompare(b, i18n.language, { sensitivity: "base" }))
            .join(NAMES_SEPARATOR),
        cellRenderer: (p: { value: string; data: Card }) => {
          if (gridEditMode) {
            return (
              <Box
                onClick={(e: React.MouseEvent<HTMLDivElement>) => {
                  e.stopPropagation();
                  e.preventDefault();
                  setRelEditOpen(true);
                  setRelEditFsId(p.data.id);
                  setRelEditFsName(p.data.name);
                  // This column's one relation type, and its side: a
                  // self-pair's "in" column edits the incoming rows only.
                  setRelEditRelTypes([rt]);
                  setRelEditIsSource(isSource);
                }}
                sx={{
                  display: "flex",
                  alignItems: "center",
                  gap: 0.5,
                  overflow: "hidden",
                  cursor: "pointer",
                  width: "100%",
                  height: "100%",
                  "&:hover": { bgcolor: "action.hover" },
                  borderRadius: 0.5,
                  px: 0.5,
                }}
              >
                {otherType && (
                  <MaterialSymbol icon={otherType.icon} size={14} color={otherType.color} />
                )}
                <Typography
                  variant="body2"
                  sx={{ fontSize: 13, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", flex: 1 }}
                  // "Loading" explains the faint "…": always on. A value shows
                  // on hover only when the column cuts it.
                  title={relationsLoading && !p.value ? t("columns.relationsLoading") : undefined}
                  onMouseEnter={
                    relationsLoading && !p.value ? undefined : titleWhenTruncated(p.value)
                  }
                >
                  {p.value ||
                    (relationsLoading ? (
                      <span style={{ opacity: 0.5 }}>…</span>
                    ) : (
                      <span style={{ opacity: 0.5 }}>{t("columns.clickToEdit")}</span>
                    ))}
                </Typography>
                <MaterialSymbol icon="edit" size={14} />
              </Box>
            );
          }
          // Distinguish "still loading" from "no relations" — an empty cell
          // during the fetch window reads as missing data.
          return readOnlyNamesCell({
            type: otherType,
            text: p.value,
            pending: relationsLoading,
            pendingTitle: t("columns.relationsLoading"),
          });
        },
      });
    }

    // Stakeholder columns — one per stakeholder role of the selected type, or,
    // with no single type selected, one per role key over the types in play
    // (discussion #1481). The cell value is the card's StakeholderRef[]
    // filtered to that role (already part of the /cards list payload — no
    // extra fetch), rendered as person chips and edited via
    // StakeholdersCellEditor in grid-edit mode.
    const stakeholderUnion = !selectedType;
    for (const { role, typeKeys } of offeredStakeholderRoles) {
      const roleKey = role.key;
      const roleLabel = typeLabel(role);
      const colKey = `stakeholder_${roleKey}`;
      // Union mode: a row whose card type does not define the role shows a
      // blank, read-only cell (the bulk endpoint would refuse the role). The
      // row's own type decides — from the roles of every type, so a card of a
      // type the user cannot browse still shows its holders; `typeKeys` (the
      // types in play) only names the types in the tooltip.
      const rowHasRole = (card?: Card) =>
        !stakeholderUnion || (!!card && !!stakeholderRolesOfType.get(card.type)?.has(roleKey));
      // The types in play are metamodel types: each key finds its type.
      const typeNames = typeKeys.map((k) => typeLabel(types.find((ct) => ct.key === k)));
      const tooltipParts = [
        roleDescription(role) || "",
        stakeholderUnion && typeNames.length > 1
          ? t("columns.stakeholderRoleTypes", { types: typeNames.join(", ") })
          : "",
      ].filter(Boolean);
      const canEdit = gridEditMode && canManageStakeholders;
      cols.push({
        colId: colKey,
        field: colKey,
        headerName: t("columns.stakeholderRole", { role: roleLabel }),
        headerTooltip: tooltipParts.join("\n") || undefined,
        width: 180,
        hide: !selectedColumns.has(colKey),
        editable: stakeholderUnion
          ? (p: { data?: Card }) => canEdit && rowHasRole(p.data)
          : canEdit,
        cellEditor: StakeholdersCellEditor,
        cellEditorPopup: true,
        cellEditorParams: { roleKey, roleLabel },
        valueGetter: (p: { data?: Card }) =>
          rowHasRole(p.data) ? (p.data?.stakeholders?.filter((s) => s.role === roleKey) ?? []) : [],
        valueSetter: (p: { data: Card; newValue: StakeholderRef[] }) => {
          const others = (p.data.stakeholders || []).filter((s) => s.role !== roleKey);
          p.data.stakeholders = [...others, ...(p.newValue || [])];
          return true;
        },
        // The raw value is a StakeholderRef[]. Filter on names AND emails
        // (either should match what the user types); sort on the visible
        // names; export/copy (valueFormatter) carries emails only.
        filterValueGetter: (p: { data?: Card }) => {
          if (!rowHasRole(p.data)) return "";
          const refs = (p.data?.stakeholders || []).filter((s) => s.role === roleKey);
          // No stakeholder is blank, not "; ": the filter's Blank option
          // must find the row, and "contains ;" must not.
          if (refs.length === 0) return "";
          return `${stakeholdersToText(refs)}; ${stakeholdersToEmails(refs)}`;
        },
        valueFormatter: (p: { value?: StakeholderRef[] }) => stakeholdersToEmails(p.value),
        comparator: (a: StakeholderRef[], b: StakeholderRef[]) =>
          stakeholdersToText(a).localeCompare(stakeholdersToText(b)),
        cellRenderer: (p: { value: StakeholderRef[] }) => {
          const refs = p.value || [];
          if (refs.length === 0) return "";
          const visible = refs.slice(0, 3);
          const overflow = refs.length - visible.length;
          return (
            <Box
              sx={{
                display: "flex",
                flexWrap: "wrap",
                gap: 0.25,
                rowGap: "2px",
                alignItems: "center",
                lineHeight: 1,
              }}
            >
              {visible.map((s) => (
                <Chip
                  key={s.user_id}
                  icon={<MaterialSymbol icon="person" size={12} />}
                  label={s.user_display_name || s.user_email || s.user_id}
                  size="small"
                  variant="outlined"
                  sx={{ height: 16, fontSize: 11, "& .MuiChip-label": { px: 0.75 } }}
                />
              ))}
              {overflow > 0 && (
                <Chip
                  label={`+${overflow}`}
                  size="small"
                  variant="outlined"
                  sx={{ height: 16, fontSize: 11, "& .MuiChip-label": { px: 0.75 } }}
                />
              )}
            </Box>
          );
        },
      });
    }

    // Metadata columns (always defined, shown/hidden via selectedColumns)
    cols.push(
      {
        colId: "meta_created_at",
        field: "created_at",
        headerName: t("columns.createdAt"),
        width: 160,
        hide: !selectedColumns.has("meta_created_at"),
        valueFormatter: (p) => (p.value ? formatDateTime(p.value) : ""),
        ...dateColumnFilterDef,
      },
      {
        colId: "meta_updated_at",
        field: "updated_at",
        headerName: t("columns.updatedAt"),
        width: 160,
        hide: !selectedColumns.has("meta_updated_at"),
        valueFormatter: (p) => (p.value ? formatDateTime(p.value) : ""),
        ...dateColumnFilterDef,
      },
      {
        colId: "meta_created_by",
        field: "created_by",
        headerName: t("columns.createdBy"),
        width: 150,
        hide: !selectedColumns.has("meta_created_by"),
        valueFormatter: (p: { value?: string }) =>
          p.value ? userNameMap[p.value] ?? p.value : "",
      },
      {
        colId: "meta_updated_by",
        field: "updated_by",
        headerName: t("columns.updatedBy"),
        width: 150,
        hide: !selectedColumns.has("meta_updated_by"),
        valueFormatter: (p: { value?: string }) =>
          p.value ? userNameMap[p.value] ?? p.value : "",
      },
      {
        colId: "meta_created_via",
        field: "created_via",
        headerName: t("columns.createdVia"),
        width: 130,
        hide: !selectedColumns.has("meta_created_via"),
        valueFormatter: (p: { value?: string | null }) => originLabel(p.value),
        cellRenderer: (p: { value?: string | null }) => (
          <OriginCell origin={p.value} label={originLabel(p.value)} />
        ),
      },
      {
        colId: "meta_updated_via",
        field: "updated_via",
        headerName: t("columns.updatedVia"),
        width: 130,
        hide: !selectedColumns.has("meta_updated_via"),
        valueFormatter: (p: { value?: string | null }) => originLabel(p.value),
        cellRenderer: (p: { value?: string | null }) => (
          <OriginCell origin={p.value} label={originLabel(p.value)} />
        ),
      }
    );

    // Dropped rather than never built, so the Logo column keeps its place next
    // to Name for the types that do carry logos.
    const applicable = logoColumnAvailable
      ? cols
      : cols.filter((c) => c.colId !== LOGO_COLUMN_KEY);

    // `displayColumns` innermost: every column's filter, quick filter and sort
    // read the text its cell shows (see components/grid/displayColumns.ts).
    // The user's widths go on next, so no rebuild can reset them.
    const ordered = gridColumnOrder.applyOrder(
      columnFreeze.applyFrozen(
        gridColumnWidths.applyWidths(displayColumns(applicable, { locale: i18n.language })),
      ),
    );

    // Matched-cards columns sit right after Name, in the order they were
    // switched on. They are placed after the stored order is applied and are
    // not movable, so they never enter the column-order preference (they
    // belong to the view, not to the user's layout); freezing works as on
    // any column.
    if (viaColumnInfo.length === 0) return ordered;
    const failedHint = viaFailed ? ` ${t("queryMatches.loadFailed")}` : "";
    const viaCols: ColDef[] = viaColumnInfo.map((info) => ({
      colId: info.colId,
      headerName: info.header,
      headerTooltip: `${info.tooltip}${failedHint}`,
      width: 220,
      suppressMovable: true,
      cellDataType: "text",
      filter: "agTextColumnFilter",
      // The cell's text is its value: sort, filter and export read it as shown.
      valueGetter: (p: { data?: Card }) =>
        viaCellText(p.data?.id ? viaMatches[p.data.id]?.[info.key] : undefined),
      cellRenderer: (p: { value?: string; data?: Card }) => {
        const cell = p.data?.id ? viaMatches[p.data.id]?.[info.key] : undefined;
        const names = (cell?.cards ?? []).map((c) => c.name).join(NAMES_SEPARATOR);
        return readOnlyNamesCell({
          type: info.type,
          text: p.value ?? "",
          title: cell?.more
            ? t("queryMatches.cellTitleMore", { names, count: cell.cards.length })
            : names,
          pending: viaLoading,
          pendingTitle: t("queryMatches.loading"),
        });
      },
    }));
    const at = ordered.findIndex((c) => colIdOf(c) === "core_name");
    const out = ordered.slice();
    out.splice(
      at + 1,
      0,
      ...columnFreeze.applyFrozen(gridColumnWidths.applyWidths(displayColumns(viaCols))),
    );
    return out;
  }, [viaColumnInfo, viaMatches, viaLoading, viaFailed, columnFreeze, gridColumnOrder, gridColumnWidths, types, typeConfig, commonFields, gridEditMode, relationSides, relatedRefsOnSide, relationsLoading, selectedType, parentPaths, cardsById, parentNameOf, descendantIndex, filters.showArchived, selectedColumns, userNameMap, t, i18n.language, formatDate, formatDateTime, originLabel, canViewCostsGlobally, canManageStakeholders, canEditLogos, logoColumnAvailable, openLogoMenu, tagGroups, offeredStakeholderRoles, stakeholderRolesOfType, typeLabel, fieldHelp, roleDescription, eolColumnAvailable, eolColumnForced, eolOf, eolLoading, tReports, calculatedKeys, treeActive, extFieldTypes]);

  // Feeds the Columns tab's "Column order" section: only the columns actually
  // on screen, built from the grid's own defs. On this page that matters twice
  // over — the attribute, relation and stakeholder columns are metamodel-driven
  // and `core_status` only exists while archived cards are shown, so no static
  // catalogue could describe the live set.
  // The layout a view is saved with: widths only for the columns the user
  // sized, so applying the view later overrides nobody else's widths.
  const explicitColumnState = useMemo(
    () => layoutWithExplicitWidths(columnState, columnWidths),
    [columnState, columnWidths],
  );

  const columnOrderItems = useMemo<ColumnOrderItem[]>(
    () =>
      columnDefs
        .filter((c) => !c.hide && isOrderableColumn(c))
        .map((c) => ({
          colId: colIdOf(c),
          label: c.headerName ?? colIdOf(c),
        })),
    [columnDefs],
  );

  // A matched-cards column just switched on is scrolled into view once the
  // grid holds it (a wide grid would otherwise add it off screen).
  useEffect(() => {
    const colId = viaScrollRef.current;
    if (!colId) return;
    const gridApi = gridRef.current?.api;
    if (!gridApi?.getColumn(colId)) return;
    viaScrollRef.current = null;
    gridApi.ensureColumnVisible(colId);
  }, [columnDefs]);

  // Restore the saved column layout's sort onto the grid.
  // Keyed on `columnDefs` so it re-applies each time the column *set* changes —
  // crucially when attribute/relation columns arrive after the metamodel loads,
  // which happens *after* the grid is ready. `restorePendingRef` stops the restore once
  // the user manually rearranges; `applyingLayoutRef` guards against capturing
  // the events this apply fires. Without re-applying on columnDefs changes, a
  // one-shot restore at grid-ready loses the late-arriving columns' positions.
  useEffect(() => {
    if (!gridReady || !restorePendingRef.current) return;
    const layout = columnStateRef.current;
    if (!layout || layout.length === 0) return;
    const api = gridRef.current?.api;
    if (!api) return;
    // `hide`, `pinned`, `width` and `flex` are stripped, and `applyOrder` is
    // off: visibility flows from `selectedColumns`, freezing from
    // `frozenColumns`, order from `columnOrder` and width from `columnWidths`,
    // all via colDefs. What is left for the snapshot to own is sort.
    const state: ColumnState[] = layout.map(
      ({ hide: _hide, pinned: _pinned, width: _width, flex: _flex, ...rest }) => rest,
    );
    applyingLayoutRef.current = true;
    api.applyColumnState({ state, applyOrder: false });
    applyingLayoutRef.current = false;
  }, [gridReady, columnDefs, layoutNonce]);

  // A stored filter model written before column filters matched the text a
  // cell shows holds raw keys and ids; translate those to the labels the
  // columns now filter on, or an old saved view would open empty. Keyed like
  // the restore effect below and placed ahead of it, so that effect applies
  // the translated model in the same pass; the lookups the labels come from
  // (metamodel, users) are `columnDefs` dependencies, so a model restored
  // before they load is translated when they arrive.
  const filterVocabulary = useMemo(
    () =>
      buildInventoryFilterVocabulary(columnDefs, {
        typeKeys: types.map((tp) => tp.key),
        subtypeKeys: (typeConfig?.subtypes ?? []).map((st) => st.key),
        userIds: Object.keys(userNameMap),
        fields: typeConfig ? typeConfig.fields_schema.flatMap((sec) => sec.fields) : commonFields,
      }),
    [columnDefs, types, typeConfig, userNameMap, commonFields],
  );
  useEffect(() => {
    if (!filterModelIsStoredRef.current) return;
    const model = columnFilterModelRef.current;
    const next = translateStoredFilterModel(model, filterVocabulary);
    if (next === model) return;
    columnFilterModelRef.current = next;
    setColumnFilterModel(next);
  }, [filterVocabulary, filterNonce]);

  // Restore the saved column-filter model onto the grid. Like the layout effect
  // above, keyed on `columnDefs` so filters on attribute/relation columns land
  // once those columns arrive after the metamodel loads. `filterNonce` forces a
  // re-apply when a view is applied without changing the column set. The
  // `applyingFilterRef` guard stops onFilterChanged from overwriting the
  // persisted model while we apply it (see handleFilterChanged).
  useEffect(() => {
    if (!gridReady) return;
    const api = gridRef.current?.api;
    if (!api) return;
    const model = columnFilterModelRef.current;
    applyingFilterRef.current = true;
    api.setFilterModel(model && Object.keys(model).length > 0 ? model : null);
    applyingFilterRef.current = false;
    setHasColumnFilters(Object.keys(api.getFilterModel() ?? {}).length > 0);
  }, [gridReady, columnDefs, filterNonce]);

  // Render mass edit value input based on field type
  const renderMassEditInput = () => {
    if (!currentMassField) return null;

    if (massEditField === "approval_status") {
      return (
        <FormControl fullWidth size="small">
          <InputLabel>{t("massEdit.value")}</InputLabel>
          <Select value={(massEditValue as string) || ""} label={t("massEdit.value")} onChange={(e) => setMassEditValue(e.target.value)}>
            <MenuItem value="DRAFT">{t("common:status.draft")}</MenuItem>
            <MenuItem value="APPROVED">{t("common:status.approved")}</MenuItem>
            <MenuItem value="REJECTED">{t("common:status.rejected")}</MenuItem>
          </Select>
        </FormControl>
      );
    }

    if (massEditField === "subtype" && typeConfig?.subtypes) {
      return (
        <FormControl fullWidth size="small">
          <InputLabel>{t("massEdit.value")}</InputLabel>
          <Select value={(massEditValue as string) || ""} label={t("massEdit.value")} onChange={(e) => setMassEditValue(e.target.value)}>
            <MenuItem value=""><em>{t("common:labels.none")}</em></MenuItem>
            {typeConfig.subtypes.map((st) => (
              <MenuItem key={st.key} value={st.key}>{stLabel(st)}</MenuItem>
            ))}
          </Select>
        </FormControl>
      );
    }

    if (massEditField === "tags") {
      const ids = Array.isArray(massEditValue) ? (massEditValue as string[]) : [];
      return (
        <Box>
          <ToggleButtonGroup
            value={massEditRelMode}
            exclusive
            size="small"
            onChange={(_, val) => { if (val) setMassEditRelMode(val); }}
            sx={{ mb: 2 }}
          >
            <ToggleButton value="add" sx={{ textTransform: "none", px: 2 }}>
              <MaterialSymbol icon="add" size={16} style={{ marginRight: 6 }} />
              {t("massEdit.tags.add")}
            </ToggleButton>
            <ToggleButton value="remove" sx={{ textTransform: "none", px: 2 }}>
              <MaterialSymbol icon="remove" size={16} style={{ marginRight: 6 }} />
              {t("massEdit.tags.remove")}
            </ToggleButton>
          </ToggleButtonGroup>
          <TagPicker
            groups={tagGroups}
            value={ids}
            onChange={(next) => setMassEditValue(next)}
            typeKey={selectedType || undefined}
            size="small"
            label={t("columns.tags")}
          />
          <Typography variant="caption" color="text.secondary" sx={{ mt: 1.5, display: "block" }}>
            {massEditRelMode === "add"
              ? t("massEdit.tags.addHint", { count: selectedIds.length })
              : t("massEdit.tags.removeHint", { count: selectedIds.length })}
          </Typography>
        </Box>
      );
    }

    if (massEditField === "parent") {
      const ownLabel = typeConfig ? typeLabel(typeConfig) : selectedType;
      return (
        <Box>
          <ToggleButtonGroup
            value={massEditRelMode}
            exclusive
            size="small"
            onChange={(_, val) => { if (val) setMassEditRelMode(val); }}
            sx={{ mb: 2 }}
          >
            <ToggleButton value="add" sx={{ textTransform: "none", px: 2 }}>
              <MaterialSymbol icon="account_tree" size={16} style={{ marginRight: 6 }} />
              {t("massEdit.parent.set")}
            </ToggleButton>
            <ToggleButton value="remove" sx={{ textTransform: "none", px: 2 }}>
              <MaterialSymbol icon="link_off" size={16} style={{ marginRight: 6 }} />
              {t("massEdit.parent.clear")}
            </ToggleButton>
          </ToggleButtonGroup>
          {massEditRelMode === "add" && (
            <CardPicker
              types={selectedType}
              value={massEditParent}
              onChange={setMassEditParent}
              excludeIds={selectedIds}
              enabled={massEditOpen}
              fullWidth
              label={t("massEdit.parent.pick", { type: ownLabel })}
            />
          )}
          <Typography variant="caption" color="text.secondary" sx={{ mt: 1.5, display: "block" }}>
            {massEditRelMode === "add"
              ? t("massEdit.parent.setHint", { count: selectedIds.length })
              : t("massEdit.parent.clearHint", { count: selectedIds.length })}
          </Typography>
        </Box>
      );
    }

    if (currentMassField.relInfo) {
      const otherType = types.find((tp) => tp.key === currentMassField.relInfo!.otherTypeKey);
      const otherLabel = otherType
        ? typeLabel(otherType)
        : currentMassField.relInfo.otherTypeKey;
      return (
        <Box>
          <ToggleButtonGroup
            value={massEditRelMode}
            exclusive
            size="small"
            onChange={(_, val) => { if (val) setMassEditRelMode(val); }}
            sx={{ mb: 2 }}
          >
            <ToggleButton value="add" sx={{ textTransform: "none", px: 2 }}>
              <MaterialSymbol icon="add_link" size={16} style={{ marginRight: 6 }} />
              {t("massEdit.rel.add")}
            </ToggleButton>
            <ToggleButton value="remove" sx={{ textTransform: "none", px: 2 }}>
              <MaterialSymbol icon="link_off" size={16} style={{ marginRight: 6 }} />
              {t("massEdit.rel.remove")}
            </ToggleButton>
          </ToggleButtonGroup>
          <Autocomplete
            multiple
            size="small"
            fullWidth
            options={massEditRelOptions}
            value={massEditRelTargets}
            getOptionLabel={(opt) => opt.name}
            isOptionEqualToValue={(a, b) => a.id === b.id}
            onChange={(_, val) => setMassEditRelTargets(val)}
            inputValue={massEditRelSearch}
            onInputChange={(_, val) => setMassEditRelSearch(val)}
            filterOptions={(x) => x}
            loading={massEditRelLoading}
            openOnFocus
            slotProps={{
              listbox: {
                onScroll: (event) => {
                  const el = event.currentTarget;
                  if (el.scrollTop + el.clientHeight >= el.scrollHeight - 80) {
                    if (massEditRelHasMore && !massEditRelLoading) massEditRelLoadMore();
                  }
                },
              },
            }}
            renderOption={(props, opt) => {
              const tConf = types.find((tp) => tp.key === opt.type);
              return (
                <li {...props} key={opt.id}>
                  <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                    {tConf && <Box sx={{ width: 10, height: 10, borderRadius: "50%", bgcolor: tConf.color }} />}
                    <Typography variant="body2">{opt.name}</Typography>
                  </Box>
                </li>
              );
            }}
            renderTags={(value, getTagProps) =>
              value.map((opt, i) => (
                <Chip
                  size="small"
                  label={opt.name}
                  {...getTagProps({ index: i })}
                  key={opt.id}
                  sx={otherType ? { bgcolor: `${otherType.color}22` } : undefined}
                />
              ))
            }
            renderInput={(params) => (
              <TextField
                {...params}
                label={t("massEdit.rel.targets", { type: otherLabel })}
                placeholder={t("massEdit.rel.searchPlaceholder", { type: otherLabel })}
              />
            )}
            noOptionsText={
              massEditRelLoading ? t("common:labels.loading") : t("common:labels.noResults")
            }
          />
          {massEditRelMode === "add" &&
            hasEditableRelationAttributes(currentMassField.relInfo.relType) && (
              <Box data-testid="mass-edit-rel-attributes" sx={{ mt: 2 }}>
                <RelationAttributesEditor
                  relationType={currentMassField.relInfo.relType}
                  value={massEditRelAttrs}
                  onChange={setMassEditRelAttrs}
                  compact
                  disabled={massEditLoading}
                />
                <Typography
                  variant="caption"
                  color="text.secondary"
                  sx={{ mt: 1, display: "block" }}
                >
                  {t("massEdit.rel.attributesHint")}
                </Typography>
              </Box>
            )}
          <Typography variant="caption" color="text.secondary" sx={{ mt: 1.5, display: "block" }}>
            {massEditRelMode === "add"
              ? t("massEdit.rel.addHint", { count: selectedIds.length, type: otherLabel })
              : t("massEdit.rel.removeHint", { count: selectedIds.length, type: otherLabel })}
          </Typography>
        </Box>
      );
    }

    const fd = currentMassField.fieldDef;
    if (!fd) return null;

    // One editor for every field type — the same component Card Detail uses,
    // so a multi-select gets its checkbox list, a boolean its switch, a date
    // its picker, and an extension-contributed type its own editor. The dialog
    // used to hand-roll this and covered only single_select/number/cost, so
    // everything else fell through to a free-text box that wrote a raw string
    // into a field that expects an array or a typed value (#940).
    return (
      <Box
        // FieldEditor sizes its controls for the card-detail column layout
        // (minWidth 200/300, never fullWidth). This descendant rule has higher
        // specificity than its single-class sx, so the very same control fills
        // the dialog without FieldEditor growing a layout prop. `> div >`
        // targets FieldEditor's own root Box → its top-level control.
        sx={{ "& > div > .MuiFormControl-root": { width: "100%", minWidth: 0 } }}
      >
        <FieldEditor
          field={fd}
          value={massEditValue}
          onChange={setMassEditValue}
          currencySymbol={currencySymbol}
          canViewCosts={canViewCostsGlobally}
        />
        <Typography variant="caption" color="text.secondary" sx={{ mt: 1.5, display: "block" }}>
          {t("massEdit.attr.hint", { count: selectedIds.length })}
        </Typography>
      </Box>
    );
  };

  return (
    <Box sx={{ display: "flex", height: "calc(100vh - 64px)", m: -3 }}>
      {/* Sidebar — Drawer on mobile, inline on desktop */}
      {isMobile ? (
        <Drawer
          open={filterDrawerOpen}
          onClose={() => setFilterDrawerOpen(false)}
          PaperProps={{ sx: { width: 300 } }}
        >
          <InventoryFilterSidebar
            types={readableTypes}
            filters={filters}
            onFiltersChange={setFilters}
            collapsed={false}
            onToggleCollapse={() => setFilterDrawerOpen(false)}
            width={300}
            onWidthChange={() => {}}
            relationSides={relationSides}
            allRelevantRelTypes={allRelevantRelTypes}
            stakeholderRoles={offeredStakeholderRoleOptions}
            stakeholderFacets={stakeholderFacets}
            stakeholderRolesState={stakeholderRolesState}
            knownStakeholderRoles={knownStakeholderRoles}
            relationsMap={relationsMap}
            tagGroups={tagGroups}
            canArchive={canArchive}
            showEolFacet={eolColumnAvailable}
            showLinkTypeFacet={hierarchyLabelColumnAvailable}
            canShareBookmarks={canShareBookmarks}
            canOdataBookmarks={canOdataBookmarks}
            currentUserId={user?.id}
            selectedColumns={selectedColumns}
            onSelectedColumnsChange={handleSelectedColumnsChange}
            defaultColumns={defaultColumns}
            onResetColumns={handleResetColumns}
            frozenColumns={columnFreeze.frozenColumns}
            onToggleFrozen={columnFreeze.toggleFrozen}
            columnOrderItems={columnOrderItems}
            columnOrder={gridColumnOrder.orderedIds}
            onColumnOrderChange={setColumnOrder}
            onResetColumnOrder={gridColumnOrder.resetOrder}
            hasCustomColumnWidths={gridColumnWidths.hasCustomWidths}
            onResetColumnWidths={gridColumnWidths.resetWidths}
            columnState={explicitColumnState}
            onApplyColumnState={applyColumnLayout}
            onApplyColumnFilters={applyColumnFilters}
            // Only saved into a view: its stored form (marked when display text).
            columnFilterModel={storedColumnFilterModel}
            groupBy={groupBy}
            onGroupByChange={setGroupBy}
            groupTree={groupTree}
            onGroupTreeChange={setGroupTree}
            groupTreeLevel={groupTreeLevel}
            onGroupTreeLevelChange={setGroupTreeLevel}
            onApplyQuery={applyQuery}
            externalActiveViewId={activeQuery?.viewId ?? deepLinkedViewId ?? null}
            relationTypes={relationTypes}
            canManageBookmarks={canManageBookmarks}
            onStartQueryDraft={startQueryDraft}
            draftQuery={queryDraft?.query ?? null}
            typesLocked={queryDraft != null}
            pendingSave={pendingSave}
            onPendingSaveHandled={clearPendingSave}
            onBookmarksLoaded={indexBookmarks}
            bookmarksRevision={bookmarksRevision}
            viaColumnsFor={viaColumnsFor}
            onApplyViewViaColumns={applyViewViaColumns}
          />
        </Drawer>
      ) : (
        <InventoryFilterSidebar
          types={readableTypes}
          filters={filters}
          onFiltersChange={setFilters}
          collapsed={sidebarCollapsed}
          onToggleCollapse={() => setSidebarCollapsed((v) => !v)}
          width={sidebarWidth}
          onWidthChange={setSidebarWidth}
          relationSides={relationSides}
          allRelevantRelTypes={allRelevantRelTypes}
          stakeholderRoles={offeredStakeholderRoleOptions}
          stakeholderFacets={stakeholderFacets}
          stakeholderRolesState={stakeholderRolesState}
          knownStakeholderRoles={knownStakeholderRoles}
          relationsMap={relationsMap}
          tagGroups={tagGroups}
          canArchive={canArchive}
          showEolFacet={eolColumnAvailable}
          showLinkTypeFacet={hierarchyLabelColumnAvailable}
          canShareBookmarks={canShareBookmarks}
          canOdataBookmarks={canOdataBookmarks}
          currentUserId={user?.id}
          selectedColumns={selectedColumns}
          onSelectedColumnsChange={handleSelectedColumnsChange}
          defaultColumns={defaultColumns}
          onResetColumns={handleResetColumns}
          frozenColumns={columnFreeze.frozenColumns}
          onToggleFrozen={columnFreeze.toggleFrozen}
          columnOrderItems={columnOrderItems}
          columnOrder={gridColumnOrder.orderedIds}
          onColumnOrderChange={setColumnOrder}
          onResetColumnOrder={gridColumnOrder.resetOrder}
          hasCustomColumnWidths={gridColumnWidths.hasCustomWidths}
          onResetColumnWidths={gridColumnWidths.resetWidths}
          columnState={explicitColumnState}
          onApplyColumnState={applyColumnLayout}
          onApplyColumnFilters={applyColumnFilters}
          // Only saved into a view: its stored form (marked when display text).
          columnFilterModel={storedColumnFilterModel}
          groupBy={groupBy}
          onGroupByChange={setGroupBy}
          groupTree={groupTree}
          onGroupTreeChange={setGroupTree}
          groupTreeLevel={groupTreeLevel}
          onGroupTreeLevelChange={setGroupTreeLevel}
          onApplyQuery={applyQuery}
          externalActiveViewId={activeQuery?.viewId ?? deepLinkedViewId ?? null}
          relationTypes={relationTypes}
          canManageBookmarks={canManageBookmarks}
          onStartQueryDraft={startQueryDraft}
          draftQuery={queryDraft?.query ?? null}
          typesLocked={queryDraft != null}
          pendingSave={pendingSave}
          onPendingSaveHandled={clearPendingSave}
          onBookmarksLoaded={indexBookmarks}
          bookmarksRevision={bookmarksRevision}
          viaColumnsFor={viaColumnsFor}
          onApplyViewViaColumns={applyViewViaColumns}
        />
      )}

      {/* Main content. Normally everything fits and the grid takes what is
          left; on a short screen the grid stops at GRID_MIN_HEIGHT and this
          column scrolls instead (the grid keeps its own scrolling inside). */}
      <Box
        data-testid="inventory-main"
        sx={{
          flex: 1,
          minWidth: 0,
          display: "flex",
          flexDirection: "column",
          overflowX: "hidden",
          overflowY: "auto",
          p: { xs: 1, sm: 2 },
        }}
      >
        {/* Header */}
        <Box sx={{ display: "flex", alignItems: "center", gap: { xs: 1, sm: 2 }, mb: 1.5, flexShrink: 0, flexWrap: "wrap" }}>
          {isMobile && (
            <Tooltip title={t("toolbar.filters")}>
              <IconButton onClick={() => setFilterDrawerOpen(true)} size="small">
                <MaterialSymbol icon="filter_list" size={22} />
              </IconButton>
            </Tooltip>
          )}
          <Typography variant={isMobile ? "h6" : "h5"} fontWeight={600}>
            {t("page.title")}
          </Typography>
          <Chip label={t("common:items", { count: displayedRowCount ?? filteredData.length })} size="small" />
          <GroupByMenuButton
            axes={groupAxes}
            groupBy={groupBy}
            onChange={setGroupBy}
            compact={isMobile}
            tree={treeApplies ? { enabled: groupTree, onChange: setGroupTree } : undefined}
          />
          {grouping.treeActive && grouping.treeLevel && grouping.treeLevel.max > 1 && (
            <TreeLevelStepper
              current={grouping.treeLevel.current}
              max={grouping.treeLevel.max}
              onChange={setGroupTreeLevel}
            />
          )}
          <Box sx={{ flex: 1 }} />
          {isMobile ? (
            <>
              {hasColumnFilters && (
                <Tooltip title={t("filter.clearColumnFilters")}>
                  <IconButton onClick={() => applyColumnFilters(null)} size="small">
                    <MaterialSymbol icon="filter_alt_off" size={20} />
                  </IconButton>
                </Tooltip>
              )}
              <Tooltip title={gridEditMode ? t("toolbar.editing") : t("toolbar.gridEdit")}>
                <IconButton
                  color={gridEditMode ? "primary" : "default"}
                  onClick={() => setGridEditMode((v) => !v)}
                  size="small"
                >
                  <MaterialSymbol icon={gridEditMode ? "edit" : "edit_off"} size={20} />
                </IconButton>
              </Tooltip>
              <Tooltip title={t("common:actions.export")}>
                <span>
                  <IconButton
                    onClick={(e) => setExportMenuAnchor(e.currentTarget)}
                    disabled={filteredData.length === 0}
                    size="small"
                  >
                    <MaterialSymbol icon="download" size={20} />
                  </IconButton>
                </span>
              </Tooltip>
              <Tooltip title={t("common:actions.import")}>
                <IconButton onClick={() => setImportOpen(true)} size="small">
                  <MaterialSymbol icon="upload" size={20} />
                </IconButton>
              </Tooltip>
              {canCreateSelectedType && (
                <Tooltip title={t("common:actions.create")}>
                  <IconButton color="primary" onClick={() => setCreateOpen(true)} size="small">
                    <MaterialSymbol icon="add" size={20} />
                  </IconButton>
                </Tooltip>
              )}
            </>
          ) : (
            <>
              {hasColumnFilters && (
                <Button
                  variant="outlined"
                  color="inherit"
                  startIcon={<MaterialSymbol icon="filter_alt_off" size={18} />}
                  onClick={() => applyColumnFilters(null)}
                  sx={{ textTransform: "none" }}
                >
                  {t("filter.clearColumnFilters")}
                </Button>
              )}
              {canGridEditSelectedType && (
                <Button
                  variant={gridEditMode ? "contained" : "outlined"}
                  color={gridEditMode ? "primary" : "inherit"}
                  startIcon={<MaterialSymbol icon={gridEditMode ? "edit" : "edit_off"} size={18} />}
                  onClick={() => setGridEditMode((v) => !v)}
                  sx={{ textTransform: "none" }}
                >
                  {gridEditMode ? t("toolbar.editing") : t("toolbar.gridEdit")}
                </Button>
              )}
              <Button
                variant="outlined"
                color="inherit"
                startIcon={<MaterialSymbol icon="download" size={18} />}
                endIcon={<MaterialSymbol icon="arrow_drop_down" size={18} />}
                onClick={(e) => setExportMenuAnchor(e.currentTarget)}
                disabled={filteredData.length === 0}
                sx={{ textTransform: "none" }}
              >
                {t("common:actions.export")}
              </Button>
              <Button
                variant="outlined"
                color="inherit"
                startIcon={<MaterialSymbol icon="upload" size={18} />}
                onClick={() => setImportOpen(true)}
                sx={{ textTransform: "none" }}
              >
                {t("common:actions.import")}
              </Button>
              {canCreateSelectedType && (
                <Button
                  variant="contained"
                  startIcon={<MaterialSymbol icon="add" size={18} />}
                  onClick={() => setCreateOpen(true)}
                  sx={{ textTransform: "none" }}
                >
                  {t("common:actions.create")}
                </Button>
              )}
            </>
          )}
        </Box>

        {/* Export menu — full importable workbook vs. WYSIWYG current view */}
        <Menu
          anchorEl={exportMenuAnchor}
          open={Boolean(exportMenuAnchor)}
          onClose={() => setExportMenuAnchor(null)}
        >
          <MenuItem
            onClick={() => {
              // No `rel:` column for a relation whose other end the user may
              // not see — it could only ever be empty for them.
              const pending = exportToExcel(
                filteredData,
                typeConfig,
                types,
                relationTypes.filter(
                  (rt) =>
                    visibleTypeKeys.has(rt.source_type_key) &&
                    visibleTypeKeys.has(rt.target_type_key),
                ),
                { canViewCosts: canViewCostsGlobally },
              );
              reportIfExportFails(pending);
              setExportMenuAnchor(null);
            }}
          >
            <ListItemText
              primary={t("export.allFields")}
              secondary={t("export.allFieldsHint")}
            />
          </MenuItem>
          <Divider />
          <MenuItem
            onClick={() => {
              reportIfExportFails(handleExportCurrentView());
              setExportMenuAnchor(null);
            }}
          >
            <ListItemText
              primary={t("export.currentView")}
              secondary={
                relationsLoading
                  ? t("export.waitingForRelations")
                  : t("export.currentViewHint")
              }
            />
            {relationsLoading && <CircularProgress size={14} sx={{ ml: 1 }} />}
          </MenuItem>
        </Menu>

        {/* Mass edit toolbar */}
        {selectedIds.length > 0 && (
          <Box
            sx={{
              display: "flex",
              alignItems: "center",
              flexWrap: "wrap",
              columnGap: { xs: 1, sm: 2 },
              rowGap: 1,
              mb: 1,
              px: { xs: 1, sm: 2 },
              py: 1,
              bgcolor: "primary.main",
              color: "primary.contrastText",
              borderRadius: 1,
              flexShrink: 0,
            }}
          >
            <MaterialSymbol icon="check_box" size={20} />
            <Typography
              variant="body2"
              fontWeight={600}
              sx={{ whiteSpace: "nowrap", mr: { xs: "auto", sm: 0 } }}
            >
              {t("selectedCount", { count: selectedIds.length })}
            </Typography>
            <Button
              size="small"
              variant="contained"
              color="inherit"
              sx={{ color: "primary.main", ...SELECTION_BAR_BUTTON_SX }}
              startIcon={<MaterialSymbol icon="edit" size={16} />}
              onClick={() => {
                setMassEditOpen(true);
                setMassEditField("");
                setMassEditValue("");
                setMassEditError("");
                setMassEditBlockers([]);
                setMassEditSucceeded(0);
                setMassEditRelTargets([]);
                setMassEditRelSearch("");
                setMassEditRelMode("add");
                setMassEditRelAttrs({});
              }}
            >
              {t("massEdit.title")}
            </Button>
            {canArchive && !filters.showArchived && (
              <Button
                size="small"
                variant="contained"
                color="inherit"
                sx={{ color: STATUS_CHIP_COLORS.warning.text, ...SELECTION_BAR_BUTTON_SX }}
                startIcon={<MaterialSymbol icon="archive" size={16} />}
                onClick={() => setMassArchiveOpen(true)}
              >
                {t("common:actions.archive")}
              </Button>
            )}
            {canArchive && filters.showArchived && (
              <Button
                size="small"
                variant="contained"
                color="inherit"
                sx={{ color: STATUS_CHIP_COLORS.success.text, ...SELECTION_BAR_BUTTON_SX }}
                startIcon={<MaterialSymbol icon="restore" size={16} />}
                onClick={() => setMassRestoreOpen(true)}
              >
                {t("common:actions.restore")}
              </Button>
            )}
            {canDelete && filters.showArchived && (
              <Button
                size="small"
                variant="contained"
                color="inherit"
                sx={{ color: STATUS_CHIP_COLORS.error.text, ...SELECTION_BAR_BUTTON_SX }}
                startIcon={<MaterialSymbol icon="delete_forever" size={16} />}
                onClick={() => setMassDeleteOpen(true)}
              >
                {t("massEdit.deletePermanently")}
              </Button>
            )}
            <Button
              size="small"
              variant="outlined"
              color="inherit"
              sx={{
                borderColor: alpha(theme.palette.common.white, 0.5),
                textTransform: "none",
                whiteSpace: "nowrap",
              }}
              onClick={() => gridRef.current?.api?.deselectAll()}
            >
              {t("massEdit.clearSelection")}
            </Button>
          </Box>
        )}

        <QueryPathStrip
          view={activeQuery}
          draft={queryDraft}
          canEdit={canEditActiveView}
          tagGroups={tagGroups}
          onLeave={() => applyQuery(null)}
          onEdit={editActiveQuery}
          onDraftChange={changeDraft}
          onSave={saveDraft}
          onCancel={cancelDraft}
          saving={draftSaving}
          error={draftError}
          queryError={queryRefusal}
          canViewEol={canViewEol}
          matchedKeys={viaKeys}
          onToggleMatched={toggleViaColumn}
          collapsed={queryStripCollapsed}
          onCollapsedChange={setQueryStripCollapsed}
        />

        <Dialog
          open={startConfirmOpen}
          onClose={() => setStartConfirmOpen(false)}
          maxWidth="xs"
          fullWidth
          data-testid="query-draft-confirm"
        >
          <DialogTitle>{t("queryView.startConfirmTitle")}</DialogTitle>
          <DialogContent>
            <Typography variant="body2">{t("queryView.startConfirmBody")}</Typography>
          </DialogContent>
          <DialogActions>
            <Button onClick={() => setStartConfirmOpen(false)}>{t("common:actions.cancel")}</Button>
            <Button
              variant="contained"
              data-testid="query-draft-confirm-start"
              onClick={confirmStartQueryDraft}
            >
              {t("queryView.startConfirmStart")}
            </Button>
          </DialogActions>
        </Dialog>

        {/* A failed load leaves the previous rows on screen behind the alert —
            blanking the grid would lose the user's context for no benefit. */}
        {loadError && (
          <Alert
            severity="error"
            sx={{ mb: 1 }}
            action={
              <Button color="inherit" size="small" onClick={() => loadData()}>
                {t("common:actions.retry")}
              </Button>
            }
          >
            {t("common:errors.occurred")}
          </Alert>
        )}

        {/* AG Grid */}
        <Box
          ref={columnFreeze.containerRef}
          {...cellMenu.containerProps}
          sx={{
            flex: 1,
            width: "100%",
            minHeight: GRID_MIN_HEIGHT,
            ...columnFreeze.sx,
            ...cellMenu.sx,
            ...grouping.sx,
            ...dragFill.sx,
          }}
        >
          <AgGridReact
            theme={mode === "dark" ? gridThemeDark : gridThemeLight}
            key={isRtl ? "rtl" : "ltr"}
            enableRtl={isRtl}
            ref={gridRef}
            rowData={grouping.rowData}
            columnDefs={columnDefs}
            // Tall enough for a legible logo tile, and only while that column
            // is on screen — every other configuration keeps the dense default.
            rowHeight={logoColumnShown ? INVENTORY_LOGO_ROW_HEIGHT : undefined}
            // `searchPending` covers the debounce window too, so the grid never
            // looks settled while it is still showing the previous query's rows.
            loading={loading || searchPending}
            rowSelection={rowSelection}
            // Keeps the checkbox column ahead of every frozen column.
            selectionColumnDef={columnFreeze.selectionColumnDef}
            onSelectionChanged={handleSelectionChanged}
            onCellValueChanged={handleCellEdit}
            onRowClicked={onRowClicked}
            onSortChanged={handleSortChanged}
            onGridReady={handleGridReady}
            onFilterChanged={handleFilterChanged}
            onModelUpdated={handleModelUpdated}
            onDragStopped={captureColumnState}
            onColumnPinned={captureColumnState}
            onColumnResized={handleColumnResized}
            getRowId={getRowId}
            getRowStyle={getRowStyle}
            {...grouping.gridProps}
            {...cellMenu.gridProps}
            {...dragFill.gridProps}
            animateRows
            defaultColDef={defaultColDef}
            initialState={
              sortModel.length > 0
                ? {
                    sort: {
                      sortModel: sortModel.map((s) => ({
                        colId: s.colId,
                        sort: s.sort as "asc" | "desc",
                      })),
                    },
                  }
                : undefined
            }
          />
          {grouping.stickyHeader}
          {dragFill.overlay}
        </Box>
      </Box>

      {cellMenu.menu}
      {dragFill.dialog}

      {/* Change-logo menu for the Logo column — the same one the card page uses */}
      <CardLogoMenu
        cardId={logoTarget?.id ?? null}
        hasLogo={!!logoTarget?.logo_updated_at}
        anchorEl={logoMenuAnchor}
        onClose={() => setLogoMenuAnchor(null)}
        onChanged={applyLogoUpdate}
        onNotify={setLogoSnack}
        onError={setCellEditError}
      />
      <Snackbar
        open={!!logoSnack}
        autoHideDuration={3000}
        onClose={() => setLogoSnack("")}
        message={logoSnack}
        anchorOrigin={{ vertical: "bottom", horizontal: "center" }}
      />

      {/* Failures with a reason (rejected re-parent, refused logo upload, failed export, …) */}
      <Snackbar
        open={!!cellEditError}
        autoHideDuration={8000}
        onClose={() => setCellEditError("")}
        anchorOrigin={{ vertical: "bottom", horizontal: "center" }}
      >
        <Alert severity="error" variant="filled" onClose={() => setCellEditError("")}>
          {cellEditError}
        </Alert>
      </Snackbar>

      {/* Mass Edit Dialog */}
      <Dialog open={massEditOpen} onClose={() => setMassEditOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle>
          {t("massEdit.dialogTitle", { count: selectedIds.length })}
        </DialogTitle>
        <DialogContent>
          {massEditError && <Alert severity="error" sx={{ mb: 2 }} onClose={() => setMassEditError("")}>{massEditError}</Alert>}
          {massEditBlockers.length > 0 && (
            <Alert
              severity={massEditSucceeded > 0 ? "warning" : "error"}
              sx={{ mb: 2 }}
              onClose={() => {
                setMassEditBlockers([]);
                setMassEditSucceeded(0);
              }}
            >
              <Typography variant="body2" sx={{ fontWeight: 600, mb: 0.5 }}>
                {t("massEdit.partialSummary", {
                  succeeded: massEditSucceeded,
                  blocked: massEditBlockers.length,
                })}
              </Typography>
              <Box
                component="ul"
                sx={{ m: 0, pl: 2, maxHeight: 220, overflowY: "auto" }}
              >
                {massEditBlockers.slice(0, 50).map((b) => {
                  const reasons: string[] = [];
                  if (b.missingRelations.length)
                    reasons.push(
                      t("massEdit.missingRelations", {
                        items: b.missingRelations.join(", "),
                      }),
                    );
                  if (b.missingTagGroups.length)
                    reasons.push(
                      t("massEdit.missingTagGroups", {
                        items: b.missingTagGroups.join(", "),
                      }),
                    );
                  if (b.missingRequiredFields?.length)
                    reasons.push(
                      t("massEdit.missingRequiredFields", {
                        items: b.missingRequiredFields.join(", "),
                      }),
                    );
                  if (b.dataQuality)
                    reasons.push(
                      t("massEdit.dataQualityBelow", {
                        score: b.dataQuality.score,
                        minimum: b.dataQuality.minimum,
                      }),
                    );
                  if (b.message) reasons.push(b.message);
                  return (
                    <li key={b.id}>
                      <Box
                        component="a"
                        href={`/cards/${b.id}`}
                        target="_blank"
                        rel="noopener"
                        sx={{ fontWeight: 500, color: "inherit" }}
                      >
                        {b.name}
                      </Box>
                      {reasons.length > 0 && (
                        <span> — {reasons.join("; ")}</span>
                      )}
                    </li>
                  );
                })}
                {massEditBlockers.length > 50 && (
                  <li>
                    <em>
                      {t("massEdit.andMore", {
                        count: massEditBlockers.length - 50,
                      })}
                    </em>
                  </li>
                )}
              </Box>
            </Alert>
          )}
          <FormControl fullWidth size="small" sx={{ mt: 1, mb: 2 }}>
            <InputLabel>{t("massEdit.field")}</InputLabel>
            <Select
              value={massEditField}
              label={t("massEdit.field")}
              onChange={(e) => {
                setMassEditField(e.target.value);
                setMassEditValue("");
                setMassEditRelTargets([]);
                setMassEditRelSearch("");
                setMassEditRelSearchDebounced("");
                setMassEditRelMode("add");
                setMassEditRelAttrs({});
                setMassEditParent(null);
                setMassEditError("");
              }}
            >
              {(() => {
                const items: ReactNode[] = [];
                const coreFields = massEditableFields.filter((f) => f.group === "core");
                const attrFields = massEditableFields.filter((f) => f.group === "attribute");
                const relFields = massEditableFields.filter((f) => f.group === "relation");
                if (coreFields.length > 0) {
                  items.push(
                    <ListSubheader key="hdr-core">{t("massEdit.groupCore")}</ListSubheader>,
                  );
                  for (const f of coreFields) items.push(<MenuItem key={f.key} value={f.key}>{f.label}</MenuItem>);
                }
                if (attrFields.length > 0) {
                  items.push(
                    <ListSubheader key="hdr-attr">{t("massEdit.groupAttributes")}</ListSubheader>,
                  );
                  for (const f of attrFields) items.push(<MenuItem key={f.key} value={f.key}>{f.label}</MenuItem>);
                }
                if (relFields.length > 0) {
                  items.push(
                    <ListSubheader key="hdr-rel">{t("massEdit.groupRelations")}</ListSubheader>,
                  );
                  for (const f of relFields) {
                    const otherType = f.relInfo
                      ? types.find((tp) => tp.key === f.relInfo!.otherTypeKey)
                      : undefined;
                    items.push(
                      <MenuItem key={f.key} value={f.key}>
                        <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                          {otherType && (
                            <Box
                              sx={{
                                width: 10,
                                height: 10,
                                borderRadius: "50%",
                                bgcolor: otherType.color,
                              }}
                            />
                          )}
                          <span>{f.label}</span>
                        </Box>
                      </MenuItem>,
                    );
                  }
                }
                return items;
              })()}
            </Select>
          </FormControl>
          {massEditField && renderMassEditInput()}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setMassEditOpen(false)}>{t("common:actions.cancel")}</Button>
          <Button
            variant="contained"
            onClick={handleMassEdit}
            disabled={!massEditField || massEditLoading}
          >
            {massEditLoading ? t("massEdit.applying") : t("massEdit.applyToCount", { count: selectedIds.length })}
          </Button>
        </DialogActions>
      </Dialog>

      {/* Archive — single dialog when one card selected, bulk dialog otherwise */}
      {massArchiveOpen &&
        (selectedIds.length === 1 ? (
          <ArchiveDeleteDialog
            open
            mode="archive"
            scope="single"
            cardId={selectedIds[0]}
            cardName={data.find((c) => c.id === selectedIds[0])?.name ?? ""}
            onClose={() => setMassArchiveOpen(false)}
            onConfirmed={handleMassArchiveConfirmed}
          />
        ) : (
          <ArchiveDeleteDialog
            open
            mode="archive"
            scope="bulk"
            cardIds={selectedIds}
            onClose={() => setMassArchiveOpen(false)}
            onConfirmed={handleMassArchiveConfirmed}
          />
        ))}

      {/* Restore (bulk only — single-card restore opens from CardDetail). */}
      {massRestoreOpen && (
        <BulkRestoreDialog
          open
          cardIds={selectedIds}
          onClose={() => setMassRestoreOpen(false)}
          onConfirmed={handleMassRestoreConfirmed}
        />
      )}

      {/* Delete — single dialog when one card selected, bulk dialog otherwise */}
      {massDeleteOpen &&
        (selectedIds.length === 1 ? (
          <ArchiveDeleteDialog
            open
            mode="delete"
            scope="single"
            cardId={selectedIds[0]}
            cardName={data.find((c) => c.id === selectedIds[0])?.name ?? ""}
            onClose={() => setMassDeleteOpen(false)}
            onConfirmed={handleMassDeleteConfirmed}
          />
        ) : (
          <ArchiveDeleteDialog
            open
            mode="delete"
            scope="bulk"
            cardIds={selectedIds}
            onClose={() => setMassDeleteOpen(false)}
            onConfirmed={handleMassDeleteConfirmed}
          />
        ))}

      <CreateCardDialog
        open={createOpen}
        onClose={() => {
          setCreateOpen(false);
          setSearchParams({});
        }}
        onCreate={handleCreate}
        initialType={selectedType}
      />

      <ImportDialog
        open={importOpen}
        onClose={() => setImportOpen(false)}
        onComplete={reloadAfterWrite}
        allTypes={types}
        relationTypes={relationTypes}
        preSelectedType={selectedType || undefined}
        tagGroups={tagGroups}
      />

      <CardDetailSidePanel
        cardId={previewCardId}
        open={!!previewCardId}
        onClose={() => setPreviewCardId(null)}
        onKeepCard={setPreviewCardId}
        nonModal
      />

      {relEditRelTypes.length > 0 && (
        <RelationCellPopover
          open={relEditOpen}
          onClose={() => { setRelEditOpen(false); setRelEditFsId(""); setRelEditFsName(""); setRelEditRelTypes([]); setRelEditIsSource(undefined); }}
          cardId={relEditFsId}
          cardName={relEditFsName}
          relationTypes={relEditRelTypes}
          isSource={relEditIsSource}
          selectedType={selectedType}
          onRelationsChanged={handleRelationsChanged}
        />
      )}
    </Box>
  );
}
