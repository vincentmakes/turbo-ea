import { useState, useMemo, useCallback } from "react";
import { useTranslation } from "react-i18next";
import { DateField } from "@/components/DateField";
import Box from "@mui/material/Box";
import Typography from "@mui/material/Typography";
import List from "@mui/material/List";
import ListItemButton from "@mui/material/ListItemButton";
import ListItemIcon from "@mui/material/ListItemIcon";
import ListItemText from "@mui/material/ListItemText";
import Checkbox from "@mui/material/Checkbox";
import Chip from "@mui/material/Chip";
import TextField from "@mui/material/TextField";
import IconButton from "@mui/material/IconButton";
import Button from "@mui/material/Button";
import Divider from "@mui/material/Divider";
import Collapse from "@mui/material/Collapse";
import Tooltip from "@mui/material/Tooltip";
import Tabs from "@mui/material/Tabs";
import Tab from "@mui/material/Tab";
import FormControlLabel from "@mui/material/FormControlLabel";
import Switch from "@mui/material/Switch";
import MaterialSymbol from "@/components/MaterialSymbol";
import ResetWidthsButton from "@/components/grid/ResetWidthsButton";
import { FilterSectionHeader } from "@/components/FilterSidebarSection";
import { resetFilterKeys } from "@/lib/filterSections";
import ColumnFreezeToggle from "@/components/grid/ColumnFreezeToggle";
import ColumnOrderSection, {
  type ColumnOrderItem,
} from "@/components/grid/ColumnOrderSection";
import { ADR_COLUMN_DEFS, ADR_LOCKED_COLUMN_KEYS } from "./adrGridPrefs";
import {
  DECISION_STANDINGS,
  DECISION_STATUSES,
  NO_STANDING,
  NO_STANDING_LABEL_KEY,
  STANDING_CHIP,
  STATUS_CHIP,
  type ChipStyle,
} from "./decisionStanding";
import { OUTCOME_CHIP, REVIEW_OUTCOMES } from "./reviewOutcome";
import {
  EMPTY_ADR_FILTERS,
  NO_OUTCOME,
  countActiveAdrFilters,
  isInForcePreset,
  toggleInForcePreset,
  type AdrFilters,
} from "./adrRegisterFilters";

interface Props {
  filters: AdrFilters;
  onFiltersChange: (f: AdrFilters) => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
  width: number;
  onWidthChange: (w: number) => void;
  availableCardTypes: { key: string; label: string; color: string }[];
  availableLinkedCards: { id: string; name: string; type: string; color: string }[];
  availableSignatories: { userId: string; displayName: string }[];
  /** colIds hidden in the grid (column chooser state, owned by the panel). */
  hiddenColumns: Set<string>;
  /** Grid colIds frozen to the leading edge; the pin on each row toggles one. */
  frozenColumns: Set<string>;
  onToggleFrozen: (colId: string) => void;
  onHiddenColumnsChange: (next: Set<string>) => void;
  /** The full stored colId order (may include hidden columns). */
  columnOrder: string[];
  onColumnOrderChange: (next: string[]) => void;
  /** Extension-contributed grid columns, choosable like built-in ones. */
  extensionColumns: { colId: string; label: string }[];
  /** Whether any column width the user set is stored (shows Reset widths). */
  hasCustomColumnWidths?: boolean;
  /** Drops every stored column width. */
  onResetColumnWidths?: () => void;
}

/** Workflow statuses, from the shared vocabulary. A recorded decision is
 *  `signed`, so the Signed option keeps it. */
const STATUS_OPTIONS = DECISION_STATUSES.map((key) => ({
  key,
  tKey: STATUS_CHIP[key].labelKey,
  color: STATUS_CHIP[key].dot,
}));

/** Standings in reading order, then "Not signed yet". */
const STANDING_OPTIONS: { key: string; style: ChipStyle }[] = [
  ...DECISION_STANDINGS.map((key) => ({ key, style: STANDING_CHIP[key] })),
  {
    key: NO_STANDING,
    style: { ...STATUS_CHIP.draft, labelKey: NO_STANDING_LABEL_KEY, variant: "outlined" },
  },
];

/** Review outcomes in reading order, then "No outcome". */
const OUTCOME_OPTIONS: { key: string; style: ChipStyle }[] = [
  ...REVIEW_OUTCOMES.map((key) => ({ key, style: OUTCOME_CHIP[key] })),
  {
    key: NO_OUTCOME,
    style: { ...STATUS_CHIP.draft, labelKey: "outcome.none", variant: "outlined" },
  },
];

const MIN_WIDTH = 220;
const MAX_WIDTH = 500;

/* ------------------------------------------------------------------ */
/*  Columns tab (grid column chooser)                                  */
/* ------------------------------------------------------------------ */

function ColumnsTab({
  hiddenColumns,
  onHiddenColumnsChange,
  frozenColumns,
  onToggleFrozen,
  columnOrder,
  onColumnOrderChange,
  extensionColumns,
  hasCustomColumnWidths,
  onResetColumnWidths,
}: {
  hiddenColumns: Set<string>;
  onHiddenColumnsChange: (next: Set<string>) => void;
  frozenColumns: Set<string>;
  onToggleFrozen: (colId: string) => void;
  columnOrder: string[];
  onColumnOrderChange: (next: string[]) => void;
  extensionColumns: { colId: string; label: string }[];
  hasCustomColumnWidths?: boolean;
  onResetColumnWidths?: () => void;
}) {
  const { t } = useTranslation("delivery");
  const [search, setSearch] = useState("");

  const builtInColumns = useMemo(
    () => ADR_COLUMN_DEFS.map((d) => ({ key: d.key, label: t(d.tKey) })),
    [t],
  );
  const extColumns = useMemo(
    () => extensionColumns.map((c) => ({ key: c.colId, label: c.label })),
    [extensionColumns],
  );

  // Count only hidden keys that map to a real column, so stale prefs (e.g.
  // an uninstalled extension's column) don't skew the shown count.
  const allKeys = useMemo(
    () => new Set([...builtInColumns, ...extColumns].map((c) => c.key)),
    [builtInColumns, extColumns],
  );
  const hiddenCount = useMemo(
    () => [...hiddenColumns].filter((k) => allKeys.has(k)).length,
    [hiddenColumns, allKeys],
  );
  const shownCount = allKeys.size - hiddenCount;

  // Feeds the reorder section: the visible columns only. Locked ones are
  // always visible, so they are always orderable too.
  const orderItems = useMemo<ColumnOrderItem[]>(
    () =>
      [...builtInColumns, ...extColumns]
        .filter((c) => !hiddenColumns.has(c.key) || ADR_LOCKED_COLUMN_KEYS.has(c.key))
        .map((c) => ({ colId: c.key, label: c.label })),
    [builtInColumns, extColumns, hiddenColumns],
  );

  const matchesSearch = (label: string) =>
    !search || label.toLowerCase().includes(search.toLowerCase());

  const toggleColumn = (key: string) => {
    if (ADR_LOCKED_COLUMN_KEYS.has(key)) return;
    const next = new Set(hiddenColumns);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    onHiddenColumnsChange(next);
  };

  const renderRow = (col: { key: string; label: string }) => {
    const locked = ADR_LOCKED_COLUMN_KEYS.has(col.key);
    return (
      // The pin is a sibling of the row button, never a child: a locked row
      // disables its button (which would swallow the click), and a locked
      // column is exactly the one worth freezing.
      <Box key={col.key} sx={{ display: "flex", alignItems: "center" }}>
      <ListItemButton
        dense
        disabled={locked}
        onClick={() => toggleColumn(col.key)}
        sx={{ py: 0, borderRadius: 1, flex: 1, minWidth: 0 }}
      >
        <ListItemIcon sx={{ minWidth: 32 }}>
          <Checkbox
            edge="start"
            size="small"
            checked={locked || !hiddenColumns.has(col.key)}
            disabled={locked}
            tabIndex={-1}
            disableRipple
          />
        </ListItemIcon>
        <ListItemText
          primary={col.label}
          secondary={locked ? t("adr.columns.alwaysVisible") : undefined}
          primaryTypographyProps={{ fontSize: 13 }}
          secondaryTypographyProps={{ fontSize: 11 }}
        />
      </ListItemButton>
      <ColumnFreezeToggle
        frozen={frozenColumns.has(col.key)}
        onToggle={() => onToggleFrozen(col.key)}
      />
      </Box>
    );
  };

  return (
    <>
      {/* Reorder — deliberately above (and outside) the search box:
          reordering a filtered list by index is not sound. */}
      <ColumnOrderSection
        items={orderItems}
        order={columnOrder}
        frozen={frozenColumns}
        onToggleFrozen={onToggleFrozen}
        onReorder={onColumnOrderChange}
      />
      <TextField
        size="small"
        fullWidth
        placeholder={t("adr.columns.searchPlaceholder")}
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        sx={{ mb: 1, "& .MuiInputBase-root": { fontSize: 12, height: 30 } }}
      />
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          mb: 0.5,
        }}
      >
        <Typography variant="caption" color="text.secondary">
          {t("adr.columns.shownCount", { count: shownCount })}
        </Typography>
        <Box sx={{ display: "flex", alignItems: "center", gap: 0.5 }}>
          {onResetColumnWidths && (
            <ResetWidthsButton show={!!hasCustomColumnWidths} onReset={onResetColumnWidths} />
          )}
          {hiddenCount > 0 && (
            <Button
              size="small"
              onClick={() => onHiddenColumnsChange(new Set())}
              startIcon={<MaterialSymbol icon="restart_alt" size={16} />}
              sx={{ textTransform: "none", fontSize: 12 }}
            >
              {t("adr.columns.reset")}
            </Button>
          )}
        </Box>
      </Box>
      <List dense disablePadding>
        {builtInColumns.filter((c) => matchesSearch(c.label)).map(renderRow)}
      </List>
      {extColumns.length > 0 && (
        <>
          <Divider sx={{ my: 1 }} />
          <Typography
            variant="subtitle2"
            sx={{ fontSize: 13, fontWeight: 600, px: 0.5, mb: 0.5 }}
          >
            {t("adr.columns.extensions")}
          </Typography>
          <List dense disablePadding>
            {extColumns.filter((c) => matchesSearch(c.label)).map(renderRow)}
          </List>
        </>
      )}
    </>
  );
}

/* ------------------------------------------------------------------ */
/*  Component                                                          */
/* ------------------------------------------------------------------ */

export default function AdrFilterSidebar({
  filters,
  onFiltersChange,
  collapsed,
  onToggleCollapse,
  width,
  onWidthChange,
  availableCardTypes,
  availableLinkedCards,
  availableSignatories,
  hiddenColumns,
  onHiddenColumnsChange,
  frozenColumns,
  onToggleFrozen,
  columnOrder,
  onColumnOrderChange,
  extensionColumns,
  hasCustomColumnWidths,
  onResetColumnWidths,
}: Props) {
  // delivery namespace — keys: adr.filter.* / adr.columns.*
  const { t } = useTranslation(["delivery", "common"]);

  const [tab, setTab] = useState(0);

  const [expandedSections, setExpandedSections] = useState<Record<string, boolean>>({
    cardTypes: true,
    linkedCards: false,
    status: true,
    standing: true,
    outcome: true,
    signedBy: false,
    dateCreated: false,
    dateModified: false,
    dateSigned: false,
    dateDecided: false,
  });

  const [linkedCardSearch, setLinkedCardSearch] = useState("");

  const toggleSection = (key: string) =>
    setExpandedSections((prev) => ({ ...prev, [key]: !prev[key] }));

  /* ---- Toggle helpers ---- */

  const toggleCardType = useCallback(
    (key: string) => {
      const next = filters.cardTypes.includes(key)
        ? filters.cardTypes.filter((k) => k !== key)
        : [...filters.cardTypes, key];
      onFiltersChange({ ...filters, cardTypes: next });
    },
    [filters, onFiltersChange],
  );

  const toggleStatus = useCallback(
    (key: string) => {
      const next = filters.statuses.includes(key)
        ? filters.statuses.filter((k) => k !== key)
        : [...filters.statuses, key];
      onFiltersChange({ ...filters, statuses: next });
    },
    [filters, onFiltersChange],
  );

  const toggleStanding = useCallback(
    (key: string) => {
      const next = filters.standings.includes(key)
        ? filters.standings.filter((k) => k !== key)
        : [...filters.standings, key];
      onFiltersChange({ ...filters, standings: next });
    },
    [filters, onFiltersChange],
  );

  const toggleOutcome = useCallback(
    (key: string) => {
      const next = filters.outcomes.includes(key)
        ? filters.outcomes.filter((k) => k !== key)
        : [...filters.outcomes, key];
      onFiltersChange({ ...filters, outcomes: next });
    },
    [filters, onFiltersChange],
  );

  const inForceActive = isInForcePreset(filters.standings);
  const toggleInForce = useCallback(
    () => onFiltersChange({ ...filters, standings: toggleInForcePreset(filters.standings) }),
    [filters, onFiltersChange],
  );

  const toggleLinkedCard = useCallback(
    (id: string) => {
      const next = filters.linkedCards.includes(id)
        ? filters.linkedCards.filter((k) => k !== id)
        : [...filters.linkedCards, id];
      onFiltersChange({ ...filters, linkedCards: next });
    },
    [filters, onFiltersChange],
  );

  const toggleSignatory = useCallback(
    (userId: string) => {
      const next = filters.signedBy.includes(userId)
        ? filters.signedBy.filter((k) => k !== userId)
        : [...filters.signedBy, userId];
      onFiltersChange({ ...filters, signedBy: next });
    },
    [filters, onFiltersChange],
  );

  const setDateField = useCallback(
    (field: keyof AdrFilters, value: string) => {
      onFiltersChange({ ...filters, [field]: value });
    },
    [filters, onFiltersChange],
  );

  /* ---- Clear / count ---- */

  const clearAll = () => onFiltersChange({ ...EMPTY_ADR_FILTERS });
  /** One section's clear button: resets exactly that section's keys. */
  const clearKeys = (...keys: (keyof AdrFilters)[]) =>
    onFiltersChange(resetFilterKeys(filters, EMPTY_ADR_FILTERS, keys));

  const activeCount = useMemo(() => countActiveAdrFilters(filters), [filters]);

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
        <Tooltip title={t("adr.filter.cardTypes")} placement="right">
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
        {/* Header — Filters / Columns tabs (mirrors the Inventory sidebar) */}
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
              "& .MuiTab-root": {
                minHeight: 36,
                py: 0,
                textTransform: "none",
                fontSize: 14,
                minWidth: 0,
              },
            }}
          >
            <Tab
              label={
                <Box sx={{ display: "flex", alignItems: "center", gap: 0.5 }}>
                  {t("common:filter.title", "Filters")}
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
                  {t("adr.columns.title")}
                  {hiddenColumns.size > 0 && (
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
          </Tabs>
          <IconButton size="small" onClick={onToggleCollapse}>
            <MaterialSymbol icon="chevron_left" size={20} />
          </IconButton>
        </Box>

        {/* Scrollable content — Columns tab */}
        {tab === 1 && (
          <Box sx={{ flex: 1, overflow: "auto", p: 1.5 }}>
            <ColumnsTab
              hiddenColumns={hiddenColumns}
              onHiddenColumnsChange={onHiddenColumnsChange}
              frozenColumns={frozenColumns}
              onToggleFrozen={onToggleFrozen}
              columnOrder={columnOrder}
              onColumnOrderChange={onColumnOrderChange}
              extensionColumns={extensionColumns}
              hasCustomColumnWidths={hasCustomColumnWidths}
              onResetColumnWidths={onResetColumnWidths}
            />
          </Box>
        )}

        {/* Scrollable content — Filters tab */}
        {tab === 0 && (
        <Box sx={{ flex: 1, overflow: "auto", p: 1.5 }}>
          {/* Clear all */}
          {activeCount > 0 && (
            <Button
              size="small"
              onClick={clearAll}
              startIcon={<MaterialSymbol icon="filter_alt_off" size={16} />}
              sx={{ mb: 1, textTransform: "none", fontSize: 12 }}
            >
              {/* adr.filter.clearAll = "Clear All" */}
              {t("adr.filter.clearAll")}
            </Button>
          )}

          {/* ---- Register scope: the In force preset and earlier revisions ---- */}
          <Box sx={{ display: "flex", flexDirection: "column", gap: 0.5, mb: 1 }}>
            <Tooltip title={t("adr.filter.inForceHint")}>
              <Button
                size="small"
                variant={inForceActive ? "contained" : "outlined"}
                color={inForceActive ? "success" : "inherit"}
                aria-pressed={inForceActive}
                onClick={toggleInForce}
                startIcon={<MaterialSymbol icon="verified" size={16} />}
                sx={{ textTransform: "none", fontSize: 12, alignSelf: "flex-start" }}
              >
                {t("adr.filter.inForce")}
              </Button>
            </Tooltip>
            <FormControlLabel
              control={
                <Switch
                  size="small"
                  checked={filters.showEarlierRevisions}
                  onChange={(e) =>
                    onFiltersChange({ ...filters, showEarlierRevisions: e.target.checked })
                  }
                />
              }
              label={
                <Tooltip title={t("adr.filter.showEarlierRevisionsHint")}>
                  <Box sx={{ display: "flex", alignItems: "center", gap: 0.75 }}>
                    <MaterialSymbol icon="history" size={16} />
                    <Typography variant="body2" fontSize={13}>
                      {t("adr.filter.showEarlierRevisions")}
                    </Typography>
                  </Box>
                </Tooltip>
              }
              // Cancels FormControlLabel's default -11px (Inventory sidebar).
              sx={{ ml: 0 }}
            />
            <FormControlLabel
              control={
                <Switch
                  size="small"
                  checked={filters.showClosed}
                  onChange={(e) => onFiltersChange({ ...filters, showClosed: e.target.checked })}
                />
              }
              label={
                <Tooltip title={t("adr.filter.showClosedHint")}>
                  <Box sx={{ display: "flex", alignItems: "center", gap: 0.75 }}>
                    <MaterialSymbol icon="inventory_2" size={16} />
                    <Typography variant="body2" fontSize={13}>
                      {t("adr.filter.showClosed")}
                    </Typography>
                  </Box>
                </Tooltip>
              }
              sx={{ ml: 0 }}
            />
          </Box>

          <Divider sx={{ my: 1 }} />

          {/* ---- Card Types ---- */}
          {/* adr.filter.cardTypes = "Card Types" */}
          <FilterSectionHeader
            label={t("adr.filter.cardTypes")}
            icon="category"
            count={filters.cardTypes.length}
            expanded={expandedSections.cardTypes}
            onToggle={() => toggleSection("cardTypes")}
            onClear={() => clearKeys("cardTypes")}
          />
          <Collapse in={expandedSections.cardTypes}>
            <List dense disablePadding sx={{ mb: 1 }}>
              {availableCardTypes.map((ct) => (
                <ListItemButton
                  key={ct.key}
                  dense
                  onClick={() => toggleCardType(ct.key)}
                  sx={{ py: 0, borderRadius: 1 }}
                >
                  <ListItemIcon sx={{ minWidth: 32 }}>
                    <Checkbox
                      edge="start"
                      size="small"
                      checked={filters.cardTypes.includes(ct.key)}
                      tabIndex={-1}
                      disableRipple
                    />
                  </ListItemIcon>
                  <Box
                    sx={{
                      width: 10,
                      height: 10,
                      borderRadius: "50%",
                      bgcolor: ct.color,
                      mr: 1,
                      flexShrink: 0,
                    }}
                  />
                  <ListItemText
                    primary={ct.label}
                    primaryTypographyProps={{ fontSize: 13 }}
                  />
                </ListItemButton>
              ))}
              {availableCardTypes.length === 0 && (
                <Typography
                  variant="body2"
                  color="text.secondary"
                  sx={{ px: 1, py: 0.5, fontSize: 12 }}
                >
                  {t("adr.filter.all")}
                </Typography>
              )}
            </List>
          </Collapse>

          <Divider sx={{ my: 1 }} />

          {/* ---- Linked Cards ---- */}
          <FilterSectionHeader
            label={t("adr.filter.linkedCards")}
            icon="link"
            count={filters.linkedCards.length}
            expanded={expandedSections.linkedCards}
            onToggle={() => toggleSection("linkedCards")}
            onClear={() => clearKeys("linkedCards")}
          />
          <Collapse in={expandedSections.linkedCards}>
            <TextField
              size="small"
              fullWidth
              placeholder={t("adr.filter.searchLinkedCards")}
              value={linkedCardSearch}
              onChange={(e) => setLinkedCardSearch(e.target.value)}
              sx={{ mb: 0.5, "& .MuiInputBase-root": { fontSize: 12, height: 30 } }}
            />
            <List dense disablePadding sx={{ mb: 1, maxHeight: 240, overflow: "auto" }}>
              {availableLinkedCards
                .filter(
                  (card) =>
                    !linkedCardSearch ||
                    card.name.toLowerCase().includes(linkedCardSearch.toLowerCase()),
                )
                .map((card) => (
                <ListItemButton
                  key={card.id}
                  dense
                  onClick={() => toggleLinkedCard(card.id)}
                  sx={{ py: 0, borderRadius: 1 }}
                >
                  <ListItemIcon sx={{ minWidth: 32 }}>
                    <Checkbox
                      edge="start"
                      size="small"
                      checked={filters.linkedCards.includes(card.id)}
                      tabIndex={-1}
                      disableRipple
                    />
                  </ListItemIcon>
                  <Box
                    sx={{
                      width: 10,
                      height: 10,
                      borderRadius: "50%",
                      bgcolor: card.color,
                      mr: 1,
                      flexShrink: 0,
                    }}
                  />
                  <ListItemText
                    primary={card.name}
                    primaryTypographyProps={{ fontSize: 13 }}
                  />
                </ListItemButton>
              ))}
              {availableLinkedCards.length === 0 && (
                <Typography
                  variant="body2"
                  color="text.secondary"
                  sx={{ px: 1, py: 0.5, fontSize: 12 }}
                >
                  {t("adr.filter.noLinkedCards")}
                </Typography>
              )}
            </List>
          </Collapse>

          <Divider sx={{ my: 1 }} />

          {/* ---- Status ---- */}
          {/* adr.filter.status = "Status" */}
          <FilterSectionHeader
            label={t("adr.filter.status")}
            icon="flag"
            count={filters.statuses.length}
            expanded={expandedSections.status}
            onToggle={() => toggleSection("status")}
            onClear={() => clearKeys("statuses")}
          />
          <Collapse in={expandedSections.status}>
            <List dense disablePadding sx={{ mb: 1 }}>
              {STATUS_OPTIONS.map((opt) => (
                <ListItemButton
                  key={opt.key}
                  dense
                  onClick={() => toggleStatus(opt.key)}
                  sx={{ py: 0, borderRadius: 1 }}
                >
                  <ListItemIcon sx={{ minWidth: 32 }}>
                    <Checkbox
                      edge="start"
                      size="small"
                      checked={filters.statuses.includes(opt.key)}
                      tabIndex={-1}
                      disableRipple
                    />
                  </ListItemIcon>
                  <Box
                    sx={{
                      width: 10,
                      height: 10,
                      borderRadius: "50%",
                      bgcolor: opt.color,
                      mr: 1,
                      flexShrink: 0,
                    }}
                  />
                  <ListItemText
                    primary={t(opt.tKey)}
                    primaryTypographyProps={{ fontSize: 13 }}
                  />
                </ListItemButton>
              ))}
            </List>
          </Collapse>

          <Divider sx={{ my: 1 }} />

          {/* ---- Standing ---- */}
          {/* A mutually-exclusive state: filled-vs-outlined coloured chips. */}
          <FilterSectionHeader
            label={t("adr.filter.standing")}
            icon="gavel"
            count={filters.standings.length}
            expanded={expandedSections.standing}
            onToggle={() => toggleSection("standing")}
            onClear={() => clearKeys("standings")}
          />
          <Collapse in={expandedSections.standing}>
            <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.5, mb: 1, mt: 0.5, px: 0.5 }}>
              {STANDING_OPTIONS.map((opt) => {
                const selected = filters.standings.includes(opt.key);
                return (
                  <Chip
                    key={opt.key}
                    label={t(opt.style.labelKey)}
                    size="small"
                    color={opt.style.color}
                    variant={selected ? "filled" : "outlined"}
                    aria-pressed={selected}
                    onClick={() => toggleStanding(opt.key)}
                    sx={{ fontSize: 12 }}
                  />
                );
              })}
            </Box>
          </Collapse>

          <Divider sx={{ my: 1 }} />

          {/* ---- Outcome ---- */}
          {/* How a review ended without a signature: a mutually-exclusive
              state, so filled-vs-outlined coloured chips like Standing.
              Picking a closed outcome shows those decisions even with
              "Show closed" off. */}
          <FilterSectionHeader
            label={t("adr.filter.outcome")}
            icon="rate_review"
            count={filters.outcomes.length}
            expanded={expandedSections.outcome}
            onToggle={() => toggleSection("outcome")}
            onClear={() => clearKeys("outcomes")}
          />
          <Collapse in={expandedSections.outcome}>
            <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.5, mb: 1, mt: 0.5, px: 0.5 }}>
              {OUTCOME_OPTIONS.map((opt) => {
                const selected = filters.outcomes.includes(opt.key);
                return (
                  <Chip
                    key={opt.key}
                    label={t(opt.style.labelKey)}
                    size="small"
                    color={opt.style.color}
                    variant={selected ? "filled" : "outlined"}
                    aria-pressed={selected}
                    onClick={() => toggleOutcome(opt.key)}
                    sx={{ fontSize: 12 }}
                  />
                );
              })}
            </Box>
          </Collapse>

          <Divider sx={{ my: 1 }} />

          {/* ---- Signed By ---- */}
          <FilterSectionHeader
            label={t("adr.filter.signedBy")}
            icon="draw"
            count={filters.signedBy.length}
            expanded={expandedSections.signedBy}
            onToggle={() => toggleSection("signedBy")}
            onClear={() => clearKeys("signedBy")}
          />
          <Collapse in={expandedSections.signedBy}>
            <List dense disablePadding sx={{ mb: 1, maxHeight: 240, overflow: "auto" }}>
              {availableSignatories.map((s) => (
                <ListItemButton
                  key={s.userId}
                  dense
                  onClick={() => toggleSignatory(s.userId)}
                  sx={{ py: 0, borderRadius: 1 }}
                >
                  <ListItemIcon sx={{ minWidth: 32 }}>
                    <Checkbox
                      edge="start"
                      size="small"
                      checked={filters.signedBy.includes(s.userId)}
                      tabIndex={-1}
                      disableRipple
                    />
                  </ListItemIcon>
                  <ListItemText
                    primary={s.displayName}
                    primaryTypographyProps={{ fontSize: 13 }}
                  />
                </ListItemButton>
              ))}
              {availableSignatories.length === 0 && (
                <Typography
                  variant="body2"
                  color="text.secondary"
                  sx={{ px: 1, py: 0.5, fontSize: 12 }}
                >
                  {t("adr.filter.noSignatories")}
                </Typography>
              )}
            </List>
          </Collapse>

          <Divider sx={{ my: 1 }} />

          {/* ---- Date Created ---- */}
          {/* adr.filter.dateCreated = "Date Created" */}
          <FilterSectionHeader
            label={t("adr.filter.dateCreated")}
            icon="calendar_today"
            count={(filters.dateCreatedFrom ? 1 : 0) + (filters.dateCreatedTo ? 1 : 0)}
            expanded={expandedSections.dateCreated}
            onToggle={() => toggleSection("dateCreated")}
            onClear={() => clearKeys("dateCreatedFrom", "dateCreatedTo")}
          />
          <Collapse in={expandedSections.dateCreated}>
            <Box sx={{ display: "flex", flexDirection: "column", gap: 1, mb: 1.5, mt: 0.5 }}>
              <DateField
                size="small"
                fullWidth
                label={t("adr.filter.from")}
                value={filters.dateCreatedFrom}
                onChange={(v) => setDateField("dateCreatedFrom", v)}
              />
              <DateField
                size="small"
                fullWidth
                label={t("adr.filter.to")}
                value={filters.dateCreatedTo}
                onChange={(v) => setDateField("dateCreatedTo", v)}
              />
            </Box>
          </Collapse>

          <Divider sx={{ my: 1 }} />

          {/* ---- Date Modified ---- */}
          {/* adr.filter.dateModified = "Date Modified" */}
          <FilterSectionHeader
            label={t("adr.filter.dateModified")}
            icon="edit_calendar"
            count={(filters.dateModifiedFrom ? 1 : 0) + (filters.dateModifiedTo ? 1 : 0)}
            expanded={expandedSections.dateModified}
            onToggle={() => toggleSection("dateModified")}
            onClear={() => clearKeys("dateModifiedFrom", "dateModifiedTo")}
          />
          <Collapse in={expandedSections.dateModified}>
            <Box sx={{ display: "flex", flexDirection: "column", gap: 1, mb: 1.5, mt: 0.5 }}>
              <DateField
                size="small"
                fullWidth
                label={t("adr.filter.from")}
                value={filters.dateModifiedFrom}
                onChange={(v) => setDateField("dateModifiedFrom", v)}
              />
              <DateField
                size="small"
                fullWidth
                label={t("adr.filter.to")}
                value={filters.dateModifiedTo}
                onChange={(v) => setDateField("dateModifiedTo", v)}
              />
            </Box>
          </Collapse>

          <Divider sx={{ my: 1 }} />

          {/* ---- Date Signed ---- */}
          {/* adr.filter.dateSigned = "Date Signed" */}
          <FilterSectionHeader
            label={t("adr.filter.dateSigned")}
            icon="event_available"
            count={(filters.dateSignedFrom ? 1 : 0) + (filters.dateSignedTo ? 1 : 0)}
            expanded={expandedSections.dateSigned}
            onToggle={() => toggleSection("dateSigned")}
            onClear={() => clearKeys("dateSignedFrom", "dateSignedTo")}
          />
          <Collapse in={expandedSections.dateSigned}>
            <Box sx={{ display: "flex", flexDirection: "column", gap: 1, mb: 1.5, mt: 0.5 }}>
              <DateField
                size="small"
                fullWidth
                label={t("adr.filter.from")}
                value={filters.dateSignedFrom}
                onChange={(v) => setDateField("dateSignedFrom", v)}
              />
              <DateField
                size="small"
                fullWidth
                label={t("adr.filter.to")}
                value={filters.dateSignedTo}
                onChange={(v) => setDateField("dateSignedTo", v)}
              />
            </Box>
          </Collapse>

          <Divider sx={{ my: 1 }} />

          {/* ---- Date Decided (signed and recorded decisions) ---- */}
          {/* adr.filter.dateDecided = "Date Decided" */}
          <FilterSectionHeader
            label={t("adr.filter.dateDecided")}
            icon="gavel"
            count={(filters.dateDecidedFrom ? 1 : 0) + (filters.dateDecidedTo ? 1 : 0)}
            expanded={expandedSections.dateDecided}
            onToggle={() => toggleSection("dateDecided")}
            onClear={() => clearKeys("dateDecidedFrom", "dateDecidedTo")}
          />
          <Collapse in={expandedSections.dateDecided}>
            <Box sx={{ display: "flex", flexDirection: "column", gap: 1, mb: 1.5, mt: 0.5 }}>
              <DateField
                size="small"
                fullWidth
                label={t("adr.filter.from")}
                value={filters.dateDecidedFrom}
                onChange={(v) => setDateField("dateDecidedFrom", v)}
              />
              <DateField
                size="small"
                fullWidth
                label={t("adr.filter.to")}
                value={filters.dateDecidedTo}
                onChange={(v) => setDateField("dateDecidedTo", v)}
              />
            </Box>
          </Collapse>
        </Box>
        )}
      </Box>

      {/* Resize handle */}
      <Box
        onMouseDown={handleResizeMouseDown}
        sx={{
          width: 4,
          cursor: "col-resize",
          "&:hover": { bgcolor: "primary.main" },
          transition: "background-color 0.2s",
        }}
      />
    </Box>
  );
}
