import { useState, useCallback, useEffect, useMemo, useRef } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router";
import { AgGridReact } from "ag-grid-react";
import type {
  ColDef,
  ColumnState,
  RowClickedEvent,
  SelectionChangedEvent,
} from "ag-grid-community";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import TextField from "@mui/material/TextField";
import InputAdornment from "@mui/material/InputAdornment";
import Tooltip from "@mui/material/Tooltip";
import MenuItem from "@mui/material/MenuItem";
import ListItemIcon from "@mui/material/ListItemIcon";
import ListItemText from "@mui/material/ListItemText";
import MaterialSymbol from "@/components/MaterialSymbol";
import OriginChip from "@/components/OriginChip";
import { storedColumnState, useColumnFreeze } from "@/components/grid/useColumnFreeze";
import { compareSortKeys, displayColumns } from "@/components/grid/displayColumns";
import { useColumnOrder } from "@/components/grid/useColumnOrder";
import { useColumnWidths } from "@/components/grid/useColumnWidths";
import type { ColumnWidths } from "@/components/grid/columnWidths";
import { titleWhenTruncated } from "@/components/grid/truncatedTitle";
import { useCellContextMenu } from "@/components/grid/useCellContextMenu";
import { type GroupAxis, type GroupedRow } from "@/components/grid/rowGrouping";
import { GroupByMenuButton, useRowGrouping } from "@/components/grid/useRowGrouping";
import { useThemeMode } from "@/hooks/useThemeMode";
import { useDateFormat } from "@/hooks/useDateFormat";
import { useIsRtl } from "@/hooks/useIsRtl";
import {
  useExtensionAdrGridColumns,
  type RegisteredAdrGridColumn,
} from "@/lib/extensionHost";
import { dateColumnFilterDef } from "@/lib/dateColumnFilter";
import { adrGroupByOf, loadAdrGridPrefs, updateAdrGridPrefs } from "./adrGridPrefs";
import type { ArchitectureDecision, CardType } from "@/types";
import { gridThemeDark, gridThemeLight } from "@/lib/agGridSetup";
import { STATUS_COLORS } from "@/theme/tokens";
import {
  decisionRefLabel,
  standingLabelKey,
  statusChip,
  statusLabelKey,
} from "./decisionStanding";
import { DecisionStandingChip, DecisionStatusChip } from "./DecisionStandingChip";
import { fillMentionLabelsI18n } from "./mentions/mentionLabels";
import {
  EARLIER_REVISION_ROW_CLASS,
  decisionMakerNames,
  isEarlierRevisionRow,
  standingGroupKey,
  standingGroupVocab,
  statusGroupKey,
  statusGroupVocab,
} from "./adrGridModel";
import { isClosed } from "./reviewOutcome";

/**
 * Extract plain text from HTML using the browser's DOM parser. A restricted
 * or deleted mention (an empty span) reads as the reader's words.
 */
function stripHtml(html: string | null | undefined): string {
  if (!html) return "";
  const doc = new DOMParser().parseFromString(fillMentionLabelsI18n(html), "text/html");
  return (doc.body.textContent ?? "").trim();
}

/**
 * Guarded display text for an extension-contributed column (UI SDK 1.10) —
 * a throwing `value()` yields an empty cell, never a broken grid.
 */
function extColumnText(
  col: RegisteredAdrGridColumn,
  adr: ArchitectureDecision | undefined,
): string {
  if (!adr) return "";
  try {
    return col.contribution.value(adr) ?? "";
  } catch {
    return "";
  }
}

/** Guarded sort value: `sortValue()` when provided, else the display text. */
function extColumnSortValue(
  col: RegisteredAdrGridColumn,
  adr: ArchitectureDecision | undefined,
): number | string | null {
  if (!adr) return null;
  try {
    if (col.contribution.sortValue) return col.contribution.sortValue(adr);
    return col.contribution.value(adr) ?? null;
  } catch {
    return null;
  }
}

interface Props {
  adrs: ArchitectureDecision[];
  metamodelTypes: CardType[];
  loading: boolean;
  onEdit: (adr: ArchitectureDecision) => void;
  onPreview: (adr: ArchitectureDecision) => void;
  onDuplicate: (adr: ArchitectureDecision) => void;
  onDelete: (adr: ArchitectureDecision) => void;
  /**
   * Reopen a closed (rejected or withdrawn) decision; when given, the row
   * menu offers it on a closed row. Pass it to holders of `adr.manage` only.
   */
  onReopen?: (adr: ArchitectureDecision) => void;
  /**
   * Whether the reader holds `adr.delete`: a closed decision can only be
   * deleted with it (the author alone no longer suffices), so without it the
   * row menu offers no Delete on a closed row.
   */
  canDeleteClosed?: boolean;
  onExport: (adrs: ArchitectureDecision[]) => void;
  quickFilterText: string;
  onQuickFilterChange: (text: string) => void;
  /**
   * colIds hidden via the sidebar column chooser (see adrGridPrefs.ts).
   * Locked columns (reference, title) ignore it.
   */
  hiddenColumns: Set<string>;
  /** colIds frozen to the leading edge — owned by the parent, like `hiddenColumns`. */
  frozenColumns?: string[];
  /** Full stored colId order; owned by the panel, like `frozenColumns`. */
  columnOrder?: string[];
  onColumnOrderChange?: (next: string[]) => void;
  onFrozenColumnsChange?: (next: string[]) => void;
  /**
   * colId → px for the columns the user sized; owned by the panel, like
   * `frozenColumns`, so the sidebar's Reset widths can reach it.
   */
  columnWidths?: ColumnWidths;
  onColumnWidthsChange?: (next: ColumnWidths) => void;
  /**
   * When true, the grid sizes itself to its rows instead of filling a fixed
   * parent height, and the page scroll becomes the single scroll context.
   * Used by GRC > Governance > Decisions to avoid nested scrollbars.
   */
  autoHeight?: boolean;
}

/** An earlier revision's row is muted; it stays clickable. */
const ROW_CLASS_RULES = {
  [EARLIER_REVISION_ROW_CLASS]: (params: { data?: ArchitectureDecision }) =>
    isEarlierRevisionRow(params.data),
};

export default function AdrGrid({
  adrs,
  metamodelTypes,
  loading,
  onEdit,
  onPreview,
  onDuplicate,
  onDelete,
  onReopen,
  canDeleteClosed = false,
  onExport,
  quickFilterText,
  onQuickFilterChange,
  hiddenColumns,
  frozenColumns,
  columnOrder,
  onColumnOrderChange,
  onFrozenColumnsChange,
  columnWidths,
  onColumnWidthsChange,
  autoHeight = false,
}: Props) {
  const { t, i18n } = useTranslation("delivery");
  const navigate = useNavigate();
  const { mode } = useThemeMode();
  const isRtl = useIsRtl();
  const { formatDate } = useDateFormat();
  const extColumns = useExtensionAdrGridColumns();
  const gridRef = useRef<AgGridReact>(null);
  // Per-column freeze, in the header and in the sidebar's Columns tab. The
  // frozen set is owned by the parent (the chooser is a sibling component),
  // so `pinned` is stamped on from `applyFrozen` and stripped from the
  // restored column-state snapshot below — one owner, no tug of war.
  const gridColumnOrder = useColumnOrder(gridRef, {
    order: columnOrder ?? [],
    onOrderChange: onColumnOrderChange,
  });
  const columnFreeze = useColumnFreeze(gridRef, {
    enableRtl: isRtl,
    frozen: frozenColumns ?? [],
    onFrozenChange: (next) => onFrozenColumnsChange?.(next),
  });
  // Widths the user set, stamped onto the colDefs so no rebuild (a column
  // toggle, an extension column arriving, a metamodel change) resets them.
  // Owned by the panel like the freeze; the snapshot below owns sort only.
  const gridColumnWidths = useColumnWidths(gridRef, {
    widths: columnWidths,
    onWidthsChange: onColumnWidthsChange,
  });

  const [selectedAdrs, setSelectedAdrs] = useState<ArchitectureDecision[]>([]);

  // --- Column-filter model + column layout persistence (localStorage) -------
  // Simplified version of the Inventory grid's machinery (InventoryPage.tsx):
  // the refs hold the model/state to restore; `applying*Ref` guards keep the
  // restore's own grid events from overwriting the persisted values (AG Grid
  // silently drops filters for columns not yet present — e.g. extension
  // columns that register after grid-ready — so the restore effects re-run on
  // every columnDefs change); `restorePendingRef` stops the layout restore
  // once the user rearranges columns by hand.
  const [initialPrefs] = useState(loadAdrGridPrefs);
  const columnFilterModelRef = useRef<Record<string, unknown>>(
    initialPrefs?.columnFilterModel ?? {},
  );
  const columnStateRef = useRef<ColumnState[] | undefined>(
    initialPrefs?.columnState,
  );
  const applyingFilterRef = useRef(false);
  const applyingLayoutRef = useRef(false);
  const restorePendingRef = useRef(true);
  const [gridReady, setGridReady] = useState(false);
  const [hasColumnFilters, setHasColumnFilters] = useState(
    () => Object.keys(columnFilterModelRef.current).length > 0,
  );

  // ── Group-by (collapsible status / standing groups — shared hook, #933) ──
  const [groupBy, setGroupByState] = useState<string | null>(() =>
    adrGroupByOf(initialPrefs?.groupBy),
  );
  const setGroupBy = useCallback((next: string | null) => {
    setGroupByState(next);
    updateAdrGridPrefs({ groupBy: adrGroupByOf(next) });
  }, []);

  const groupAxes = useMemo<GroupAxis<ArchitectureDecision>[]>(
    () => [
      {
        key: "status",
        label: t("adr.grid.status"),
        groupKeyOf: statusGroupKey,
        vocab: statusGroupVocab(t),
      },
      {
        key: "standing",
        label: t("adr.grid.standing"),
        groupKeyOf: standingGroupKey,
        vocab: standingGroupVocab(t),
      },
    ],
    [t],
  );

  const grouping = useRowGrouping<ArchitectureDecision>(gridRef, {
    rows: adrs,
    axes: groupAxes,
    groupBy,
  });

  const typeColorMap = useMemo(() => {
    const map: Record<string, string> = {};
    for (const ct of metamodelTypes) map[ct.key] = ct.color;
    return map;
  }, [metamodelTypes]);

  const defaultColDef = useMemo<ColDef>(
    () => ({
      sortable: true,
      resizable: true,
      filter: true,
      // Reset button in every column's filter popup (per-filter clear).
      filterParams: { buttons: ["reset"] },
      headerComponentParams: columnFreeze.headerComponentParams,
    }),
    [columnFreeze.headerComponentParams],
  );

  // AG Grid v32 multi-select API — the checkbox selection column is
  // auto-generated. ``enableClickSelection: false`` keeps row clicks for opening
  // the ADR (selection is checkbox-only); ``selectAll: "filtered"`` makes the
  // header checkbox respect the active filters.
  const rowSelection = useMemo(
    () =>
      ({
        mode: "multiRow" as const,
        enableClickSelection: false,
        headerCheckbox: true,
        selectAll: "filtered" as const,
        isRowSelectable: grouping.isRowSelectable,
      }),
    [grouping.isRowSelectable],
  );

  const columnDefs = useMemo<ColDef<ArchitectureDecision>[]>(
    () => [
      {
        headerName: t("adr.grid.reference"),
        colId: "reference",
        field: "reference_number",
        width: 160,
        minWidth: 120,
        // "ADR-012 · Rev 2": sorting, filters and the quick filter read what
        // the cell shows.
        valueGetter: (params: { data: ArchitectureDecision | undefined }) =>
          params.data ? decisionRefLabel(params.data, t) : "",
        cellRenderer: (params: { data: ArchitectureDecision | undefined }) => {
          if (!params.data) return null;
          const dotColor = statusChip(params.data).dot;
          const label = t(statusLabelKey(params.data));
          return (
            <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
              <Tooltip title={label} arrow>
                <Box
                  sx={{
                    width: 10,
                    height: 10,
                    borderRadius: "50%",
                    bgcolor: dotColor,
                    flexShrink: 0,
                  }}
                />
              </Tooltip>
              <span>{decisionRefLabel(params.data, t)}</span>
            </Box>
          );
        },
      },
      {
        headerName: t("adr.grid.status"),
        colId: "status",
        width: 130,
        minWidth: 110,
        hide: hiddenColumns.has("status"),
        // Translated label so sorting, the column filter, and the quick
        // filter all match what the user sees in the cell.
        valueGetter: (params: { data: ArchitectureDecision | undefined }) =>
          params.data ? t(statusLabelKey(params.data)) : "",
        cellRenderer: (params: { data: ArchitectureDecision | undefined }) =>
          params.data ? <DecisionStatusChip adr={params.data} /> : null,
      },
      {
        headerName: t("adr.grid.standing"),
        colId: "standing",
        width: 150,
        minWidth: 120,
        hide: hiddenColumns.has("standing"),
        // Blank for a decision that is not signed: it has no standing yet.
        valueGetter: (params: { data: ArchitectureDecision | undefined }) =>
          params.data?.standing ? t(standingLabelKey(params.data.standing)) : "",
        cellRenderer: (params: { data: ArchitectureDecision | undefined }) =>
          params.data?.standing ? (
            <DecisionStandingChip standing={params.data.standing} />
          ) : null,
      },
      {
        headerName: t("adr.grid.title"),
        colId: "title",
        field: "title",
        flex: 1,
        minWidth: 180,
      },
      {
        headerName: t("adr.grid.decision"),
        colId: "decision",
        field: "decision",
        flex: 1,
        minWidth: 180,
        hide: hiddenColumns.has("decision"),
        valueFormatter: (params: { value: string | null }) => stripHtml(params.value),
        // Filter/search on the visible plain text, not the raw HTML markup.
        filterValueGetter: (params: { data: ArchitectureDecision | undefined }) =>
          stripHtml(params.data?.decision),
        getQuickFilterText: (params: { data: ArchitectureDecision | undefined }) =>
          stripHtml(params.data?.decision),
        cellStyle: {
          overflow: "hidden",
          textOverflow: "ellipsis",
          whiteSpace: "nowrap",
        },
      },
      {
        headerName: t("adr.grid.linkedCards"),
        colId: "linkedCards",
        sortable: false,
        minWidth: 240,
        flex: 2,
        autoHeight: true,
        hide: hiddenColumns.has("linkedCards"),
        valueGetter: (params: { data: ArchitectureDecision | undefined }) =>
          (params.data?.linked_cards ?? []).map((c) => c.name).join(", "),
        cellRenderer: (params: { data: ArchitectureDecision | undefined }) => {
          const cards = params.data?.linked_cards;
          if (!cards || cards.length === 0) return null;
          return (
            <Tooltip
              title={cards.map((c) => c.name).join(", ")}
              enterDelay={400}
              disableHoverListener={cards.length <= 2}
            >
              <Box
                sx={{
                  display: "flex",
                  gap: 0.5,
                  alignItems: "center",
                  flexWrap: "wrap",
                  overflow: "hidden",
                  py: 0.5,
                }}
              >
                {cards.map((c) => (
                  <Chip
                    key={c.id}
                    label={c.name}
                    size="small"
                    sx={{
                      bgcolor: typeColorMap[c.type] || STATUS_COLORS.neutral,
                      color: "common.white",
                      fontWeight: 500,
                      fontSize: 11,
                      height: 20,
                      maxWidth: 120,
                      "& .MuiChip-label": {
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        px: 0.75,
                      },
                    }}
                  />
                ))}
              </Box>
            </Tooltip>
          );
        },
      },
      {
        headerName: t("adr.grid.createdBy"),
        colId: "createdBy",
        field: "creator_name",
        width: 150,
        minWidth: 120,
        hide: hiddenColumns.has("createdBy"),
        // The author, plus the channel when it was not the web UI (an AI
        // agent through MCP, the API, an extension).
        cellRenderer: (params: { data: ArchitectureDecision | undefined }) => {
          if (!params.data) return null;
          return (
            <Box sx={{ display: "flex", alignItems: "center", gap: 0.5, height: "100%", minWidth: 0 }}>
              <Box
                component="span"
                sx={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}
                onMouseEnter={titleWhenTruncated(params.data.creator_name ?? "")}
              >
                {params.data.creator_name ?? ""}
              </Box>
              <OriginChip origin={params.data.created_via} />
            </Box>
          );
        },
      },
      {
        headerName: t("adr.grid.created"),
        colId: "created",
        field: "created_at",
        width: 130,
        hide: hiddenColumns.has("created"),
        ...dateColumnFilterDef,
        valueFormatter: (params: { value: string | null }) =>
          formatDate(params.value),
      },
      {
        headerName: t("adr.grid.lastModified"),
        colId: "lastModified",
        field: "updated_at",
        width: 150,
        hide: hiddenColumns.has("lastModified"),
        ...dateColumnFilterDef,
        valueFormatter: (params: { value: string | null }) =>
          formatDate(params.value),
      },
      {
        headerName: t("adr.grid.signed"),
        colId: "signed",
        field: "signed_at",
        width: 130,
        hide: hiddenColumns.has("signed"),
        ...dateColumnFilterDef,
        valueFormatter: (params: { value: string | null }) =>
          formatDate(params.value),
      },
      {
        headerName: t("adr.grid.signedBy"),
        colId: "signedBy",
        sortable: false,
        minWidth: 140,
        flex: 1,
        autoHeight: true,
        hide: hiddenColumns.has("signedBy"),
        valueGetter: (params: { data: ArchitectureDecision | undefined }) =>
          (params.data?.signatories ?? [])
            .filter((s) => s.status === "signed")
            .map((s) => s.display_name)
            .join(", "),
        cellRenderer: (params: { data: ArchitectureDecision | undefined }) => {
          const signed = (params.data?.signatories ?? []).filter(
            (s) => s.status === "signed",
          );
          if (signed.length === 0) return null;
          return (
            <Tooltip
              title={signed.map((s) => s.display_name).join(", ")}
              enterDelay={400}
              disableHoverListener={signed.length <= 2}
            >
              <Box
                sx={{
                  display: "flex",
                  gap: 0.5,
                  alignItems: "center",
                  // Wrap + autoHeight (same recipe as the Linked Cards
                  // column) so chips flow onto extra lines instead of
                  // being clipped at the cell edge.
                  flexWrap: "wrap",
                  overflow: "hidden",
                  py: 0.5,
                }}
              >
                {signed.map((s) => (
                  <Chip
                    key={s.user_id}
                    label={s.display_name}
                    size="small"
                    sx={{
                      fontWeight: 500,
                      maxWidth: 120,
                      "& .MuiChip-label": {
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                      },
                    }}
                  />
                ))}
              </Box>
            </Tooltip>
          );
        },
      },
      {
        headerName: t("adr.dates.decidedOn"),
        colId: "decidedOn",
        field: "decided_on",
        width: 130,
        hide: hiddenColumns.has("decidedOn"),
        ...dateColumnFilterDef,
        valueFormatter: (params: { value: string | null }) => formatDate(params.value),
      },
      {
        headerName: t("adr.dates.effectiveFrom"),
        colId: "effectiveFrom",
        field: "effective_from",
        width: 140,
        hide: hiddenColumns.has("effectiveFrom"),
        ...dateColumnFilterDef,
        valueFormatter: (params: { value: string | null }) => formatDate(params.value),
      },
      {
        headerName: t("adr.dates.validUntil"),
        colId: "validUntil",
        field: "valid_until",
        width: 130,
        hide: hiddenColumns.has("validUntil"),
        ...dateColumnFilterDef,
        valueFormatter: (params: { value: string | null }) => formatDate(params.value),
      },
      {
        headerName: t("adr.people.decisionMakers"),
        colId: "decisionMakers",
        sortable: false,
        minWidth: 160,
        flex: 1,
        hide: hiddenColumns.has("decisionMakers"),
        valueGetter: (params: { data: ArchitectureDecision | undefined }) =>
          params.data ? decisionMakerNames(params.data) : "",
      },
      // Extension-contributed columns (UI SDK 1.10, plain data). Core builds
      // the ColDefs, so they share defaultColDef/theme/sorting/quick-filter
      // with the built-in columns; the guarded helpers keep a throwing
      // extension from ever breaking the grid.
      ...extColumns.map(
        (col): ColDef<ArchitectureDecision> => ({
          headerName: col.contribution.label,
          colId: `ext-${col.extKey}-${col.contribution.id}`,
          width: col.contribution.width ?? 150,
          minWidth: col.contribution.minWidth ?? 120,
          hide: hiddenColumns.has(`ext-${col.extKey}-${col.contribution.id}`),
          type: col.contribution.align === "right" ? "rightAligned" : undefined,
          valueGetter: (params: { data: ArchitectureDecision | undefined }) =>
            extColumnSortValue(col, params.data),
          valueFormatter: (params: { data: ArchitectureDecision | undefined }) =>
            extColumnText(col, params.data),
          // Filter on the display text, not the (possibly numeric) sort value.
          filterValueGetter: (params: { data: ArchitectureDecision | undefined }) =>
            extColumnText(col, params.data),
          getQuickFilterText: (params: { data: ArchitectureDecision | undefined }) =>
            extColumnText(col, params.data),
          // …and sort on that sort value: the extension declared it, so the
          // column must not fall back to ordering by its text.
          comparator: compareSortKeys,
        }),
      ),
    ],
    [t, typeColorMap, formatDate, extColumns, hiddenColumns],
  );

  const frozenColumnDefs = useMemo(
    () =>
      gridColumnOrder.applyOrder(
        columnFreeze.applyFrozen(
          gridColumnWidths.applyWidths(displayColumns(columnDefs, { locale: i18n.language })),
        ),
      ),
    [columnDefs, columnFreeze, gridColumnOrder, gridColumnWidths, i18n.language],
  );

  // Reflect the grid's column-filter model into `hasColumnFilters` (drives
  // the toolbar "Clear column filters" button) and persist it. Skips the
  // persist while our own restore runs, so re-applying a model that
  // references a not-yet-present column (which AG Grid silently drops)
  // doesn't erase that column's filter from the stored model.
  const handleFilterChanged = useCallback(() => {
    const api = gridRef.current?.api;
    if (!api) return;
    const model = api.getFilterModel() ?? {};
    setHasColumnFilters(Object.keys(model).length > 0);
    // Keep the group headers' representative members in sync with the active
    // column + quick filters (see useRowGrouping).
    grouping.handleFilterChanged();
    if (applyingFilterRef.current) return;
    columnFilterModelRef.current = model;
    updateAdrGridPrefs({ columnFilterModel: model });
  }, [grouping.handleFilterChanged]);

  const clearColumnFilters = useCallback(() => {
    // handleFilterChanged persists the resulting empty model.
    gridRef.current?.api?.setFilterModel(null);
  }, []);

  // Capture the snapshot whenever the user drags or pins a column
  // (onDragStopped covers moves and resizes). A genuine user rearrange also
  // ends the initial-restore window. Only its sort is ever restored; width is
  // recorded by `useColumnWidths` from `onColumnResized`.
  const captureColumnState = useCallback(() => {
    if (applyingLayoutRef.current) return;
    const api = gridRef.current?.api;
    if (!api) return;
    restorePendingRef.current = false;
    const state = storedColumnState(api.getColumnState(), isRtl);
    columnStateRef.current = state;
    updateAdrGridPrefs({ columnState: state });
    // The same drag can have moved the column or pinned it; both own their
    // own pref now, so read them back rather than leaving them to the layout.
    gridColumnOrder.syncFromGrid();
    columnFreeze.syncFrozenFromGrid();
  }, [gridColumnOrder, columnFreeze, isRtl]);

  // Sort lives inside getColumnState(); persist it too, but a sort-only
  // change doesn't end the restore window (matches the Inventory grid).
  const handleSortChanged = useCallback(() => {
    if (applyingLayoutRef.current) return;
    const api = gridRef.current?.api;
    if (!api) return;
    const state = storedColumnState(api.getColumnState(), isRtl);
    columnStateRef.current = state;
    updateAdrGridPrefs({ columnState: state });
  }, [isRtl]);

  // Restore the saved column layout. Keyed on `columnDefs` so it re-applies
  // when the column set changes — extension columns register after the grid
  // is ready. `hide`, `pinned`, `width` and `flex` are stripped and
  // `applyOrder` is off: visibility keeps flowing from `hiddenColumns`,
  // freezing from `frozenColumns`, width from `columnWidths` and order from
  // `columnOrder`, all via colDefs. What is left for the snapshot to own is
  // sort. (A width restored from here lasted only until the first drag ended
  // the restore window; the next rebuild reset it — #1514.)
  useEffect(() => {
    if (!gridReady || !restorePendingRef.current) return;
    const layout = columnStateRef.current;
    if (!layout || layout.length === 0) return;
    const api = gridRef.current?.api;
    if (!api) return;
    const state = layout.map(
      ({ hide: _hide, pinned: _pinned, width: _width, flex: _flex, ...rest }) => rest,
    );
    applyingLayoutRef.current = true;
    api.applyColumnState({ state, applyOrder: false });
    applyingLayoutRef.current = false;
  }, [gridReady, columnDefs]);

  // Restore the saved column-filter model, same re-apply-on-columnDefs logic.
  useEffect(() => {
    if (!gridReady) return;
    const api = gridRef.current?.api;
    if (!api) return;
    const model = columnFilterModelRef.current;
    applyingFilterRef.current = true;
    api.setFilterModel(Object.keys(model).length > 0 ? model : null);
    applyingFilterRef.current = false;
    setHasColumnFilters(Object.keys(api.getFilterModel() ?? {}).length > 0);
  }, [gridReady, columnDefs]);

  const onRowClicked = useCallback(
    (event: RowClickedEvent<ArchitectureDecision>) => {
      // Collapse/expand is handled by the group header renderer's own click.
      if (grouping.isGroupRow(event.data as GroupedRow<ArchitectureDecision>)) return;
      // Ignore clicks on the selection checkbox column
      if (event.event && (event.event as MouseEvent).target) {
        const target = (event.event as MouseEvent).target as HTMLElement;
        if (target.closest(".ag-selection-checkbox")) return;
      }
      if (event.data) {
        navigate(`/ea-delivery/adr/${event.data.id}`);
      }
    },
    [navigate, grouping.isGroupRow],
  );

  const onSelectionChanged = useCallback(
    (event: SelectionChangedEvent<ArchitectureDecision>) => {
      const rows = event.api.getSelectedRows() ?? [];
      setSelectedAdrs(rows);
    },
    [],
  );

  const handleExportClick = useCallback(() => {
    if (selectedAdrs.length === 0) return;
    onExport(selectedAdrs);
  }, [onExport, selectedAdrs]);

  // Right-click / long-press cell menu (shared hook): the ADR row actions
  // render as extraItems above the Show matching / Filter out / Copy items.
  // Group header rows are member clones — offering Edit/Delete on one would
  // act on an arbitrary ADR the user never picked, so they are suppressed.
  const cellMenu = useCellContextMenu<GroupedRow<ArchitectureDecision>>(gridRef, {
    suppressForRow: grouping.isGroupRow,
    // Linked cards, signatories and decision makers are ", "-joined lists.
    splitValues: (ctx) =>
      (ctx.colId === "linkedCards" ||
        ctx.colId === "signedBy" ||
        ctx.colId === "decisionMakers") &&
      ctx.displayValue
        ? ctx.displayValue
            .split(", ")
            .filter(Boolean)
            .map((v) => ({ label: v, filter: v }))
        : null,
    extraItems: (ctx, close) => {
      const adr = ctx.data;
      const act = (action: (adr: ArchitectureDecision) => void) => () => {
        close();
        action(adr);
      };
      return [
        <MenuItem key="edit" onClick={act(onEdit)}>
          <ListItemIcon>
            <MaterialSymbol icon="edit" size={20} />
          </ListItemIcon>
          <ListItemText>{t("adr.edit")}</ListItemText>
        </MenuItem>,
        <MenuItem key="preview" onClick={act(onPreview)}>
          <ListItemIcon>
            <MaterialSymbol icon="visibility" size={20} />
          </ListItemIcon>
          <ListItemText>{t("adr.preview")}</ListItemText>
        </MenuItem>,
        <MenuItem key="duplicate" onClick={act(onDuplicate)}>
          <ListItemIcon>
            <MaterialSymbol icon="content_copy" size={20} />
          </ListItemIcon>
          <ListItemText>{t("adr.duplicate")}</ListItemText>
        </MenuItem>,
        ...(onReopen && isClosed(adr)
          ? [
              <MenuItem key="reopen" onClick={act(onReopen)}>
                <ListItemIcon>
                  <MaterialSymbol icon="replay" size={20} />
                </ListItemIcon>
                <ListItemText>{t("adr.grid.reopen")}</ListItemText>
              </MenuItem>,
            ]
          : []),
        // A draft can be deleted; a closed one only with `adr.delete`.
        ...(adr.status === "draft" && (!isClosed(adr) || canDeleteClosed)
          ? [
              <MenuItem key="delete" onClick={act(onDelete)}>
                <ListItemIcon>
                  <MaterialSymbol icon="delete" size={20} color="error" />
                </ListItemIcon>
                <ListItemText sx={{ color: "error.main" }}>{t("adr.delete")}</ListItemText>
              </MenuItem>,
            ]
          : []),
      ];
    },
  });

  const isDark = mode === "dark";

  return (
    <>
      <Box
        sx={{
          display: "flex",
          flexDirection: "column",
          height: autoHeight ? "auto" : "100%",
          width: "100%",
        }}
      >
        {/* Search bar + selection actions inside the grid panel */}
        <Box
          sx={{
            px: 1.5,
            py: 1,
            borderBottom: 1,
            borderColor: "divider",
            display: "flex",
            alignItems: "center",
            gap: 1,
          }}
        >
          <TextField
            size="small"
            fullWidth
            placeholder={t("adr.searchPlaceholder")}
            value={quickFilterText}
            onChange={(e) => onQuickFilterChange(e.target.value)}
            slotProps={{
              input: {
                startAdornment: (
                  <InputAdornment position="start">
                    <MaterialSymbol icon="search" size={20} />
                  </InputAdornment>
                ),
              },
            }}
          />
          <Box sx={{ flexShrink: 0 }}>
            <GroupByMenuButton axes={groupAxes} groupBy={groupBy} onChange={setGroupBy} />
          </Box>
          {hasColumnFilters && (
            <Button
              variant="outlined"
              color="inherit"
              size="small"
              onClick={clearColumnFilters}
              startIcon={<MaterialSymbol icon="filter_alt_off" size={18} />}
              sx={{ textTransform: "none", flexShrink: 0 }}
            >
              {t("adr.grid.clearColumnFilters")}
            </Button>
          )}
          {selectedAdrs.length > 0 && (
            <Button
              variant="contained"
              size="small"
              onClick={handleExportClick}
              startIcon={<MaterialSymbol icon="download" size={18} />}
              sx={{ textTransform: "none", flexShrink: 0 }}
            >
              {t("adr.export.button", { count: selectedAdrs.length })}
            </Button>
          )}
        </Box>

        <Box
          ref={columnFreeze.containerRef}
          {...cellMenu.containerProps}
          sx={{
            ...columnFreeze.sx,
            ...cellMenu.sx,
            ...grouping.sx,
            flex: autoHeight ? "none" : 1,
            minHeight: 0,
            // Rows are clickable (open ADR detail) — surface that affordance:
            // pointer cursor over the body cells (skip the leftmost checkbox
            // selection column so it keeps its native cursor) and a slightly
            // stronger hover background than the AG Grid default.
            "& .ag-row .ag-cell:not(.ag-selection-checkbox-cell)": {
              cursor: "pointer",
            },
            "& .ag-row-hover": {
              backgroundColor: "var(--ag-row-hover-color)",
            },
            // An earlier revision is history: muted, still openable.
            [`& .${EARLIER_REVISION_ROW_CLASS} .ag-cell`]: {
              color: "text.disabled",
              fontStyle: "italic",
            },
          }}
        >
          <AgGridReact<ArchitectureDecision>
            theme={isDark ? gridThemeDark : gridThemeLight}
            key={isRtl ? "rtl" : "ltr"}
            enableRtl={isRtl}
            ref={gridRef}
            rowData={grouping.rowData}
            columnDefs={frozenColumnDefs}
            defaultColDef={defaultColDef}
            quickFilterText={quickFilterText}
            includeHiddenColumnsInQuickFilter
            loading={loading}
            onRowClicked={onRowClicked}
            rowSelection={rowSelection}
            // Keeps the checkbox column ahead of every frozen column.
            selectionColumnDef={columnFreeze.selectionColumnDef}
            onSelectionChanged={onSelectionChanged}
            onGridReady={() => setGridReady(true)}
            onFilterChanged={handleFilterChanged}
            onModelUpdated={grouping.handleModelUpdated}
            onSortChanged={handleSortChanged}
            onDragStopped={captureColumnState}
            onColumnPinned={captureColumnState}
            onColumnResized={gridColumnWidths.onColumnResized}
            rowClassRules={ROW_CLASS_RULES}
            rowHeight={44}
            headerHeight={44}
            suppressCellFocus
            animateRows={false}
            {...grouping.gridProps}
            {...cellMenu.gridProps}
            getRowId={(params) => grouping.groupRowId(params.data)}
            domLayout={autoHeight ? "autoHeight" : undefined}
          />
          {/* No-ops under `autoHeight` — that grid scrolls with the page, so it
              has no viewport of its own for the bar to track. */}
          {grouping.stickyHeader}
        </Box>
      </Box>

      {cellMenu.menu}
    </>
  );
}
