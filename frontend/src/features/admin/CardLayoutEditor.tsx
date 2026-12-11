import { createContext, useState, useEffect, useCallback, useContext, useMemo, useRef } from "react";
import { useTranslation } from "react-i18next";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import CircularProgress from "@mui/material/CircularProgress";
import Typography from "@mui/material/Typography";
import Chip from "@mui/material/Chip";
import IconButton from "@mui/material/IconButton";
import Button from "@mui/material/Button";
import Switch from "@mui/material/Switch";
import FormControlLabel from "@mui/material/FormControlLabel";
import TextField from "@mui/material/TextField";
import Tooltip from "@mui/material/Tooltip";
import ToggleButton from "@mui/material/ToggleButton";
import ToggleButtonGroup from "@mui/material/ToggleButtonGroup";
import Menu from "@mui/material/Menu";
import MenuItem from "@mui/material/MenuItem";
import Dialog from "@mui/material/Dialog";
import DialogTitle from "@mui/material/DialogTitle";
import DialogContent from "@mui/material/DialogContent";
import DialogActions from "@mui/material/DialogActions";
import ListItemIcon from "@mui/material/ListItemIcon";
import ListItemText from "@mui/material/ListItemText";
import ListSubheader from "@mui/material/ListSubheader";
import { WeightBadge } from "./metamodel/ImportanceSlider";
import {
  DndContext,
  closestCenter,
  pointerWithin,
  rectIntersection,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  useDroppable,
  DragEndEvent,
  DragOverEvent,
  DragStartEvent,
  DragOverlay,
  type CollisionDetection,
  type UniqueIdentifier,
} from "@dnd-kit/core";
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";

import type { CardType, SectionDef, FieldDef, SectionConfig, TranslationMap } from "@/types";
import { useResolveLabel, useFieldLabel } from "@/hooks/useResolveLabel";
import {
  buildSectionOrder,
  customSectionsOf,
  isSectionCollapsedByDefault,
} from "@/features/cards/sectionConfig";
import { LOCALE_LABELS, SUPPORTED_LOCALES } from "@/i18n";
import { api } from "@/api/client";
import MaterialSymbol from "@/components/MaterialSymbol";
import { FIELD_TYPE_COLORS, brand, STATUS_COLORS } from "@/theme/tokens";
import { EOL_SECTION_KEY, typeTracksEol } from "@/lib/eol";
import { filterKindOf } from "@/lib/fieldFilters";
import { alpha, useTheme, type Theme } from "@mui/material/styles";

/** The wash of a drop target or a dragged row: the theme's primary, so it shows in both themes. */
const dropWash = (theme: Theme) => alpha(theme.palette.primary.main, 0.08);

// ── Constants ────────────────────────────────────────────────────

const BUILTIN_SECTIONS: { key: string; labelKey: string; icon: string; onlyIf?: (ct: CardType) => boolean }[] = [
  { key: "description", labelKey: "cardLayout.builtinSections.description", icon: "description" },
  { key: "eol", labelKey: "cardLayout.builtinSections.eol", icon: "update" },
  { key: "lifecycle", labelKey: "cardLayout.builtinSections.lifecycle", icon: "timeline" },
  { key: "hierarchy", labelKey: "cardLayout.builtinSections.hierarchy", icon: "account_tree", onlyIf: (ct) => ct.has_hierarchy },
  { key: "successors", labelKey: "cardLayout.builtinSections.successors", icon: "arrow_forward", onlyIf: (ct) => ct.has_successors },
  { key: "tags", labelKey: "cardLayout.builtinSections.tags", icon: "sell" },
  { key: "relations", labelKey: "cardLayout.builtinSections.relations", icon: "hub" },
];

// Built-in layout sections that are also data-quality contributors, so their
// header shows the same weight badge as fields (mirrors __dataQuality buckets).
const DQ_SECTION_KEYS = new Set(["description", "lifecycle", "relations"]);

// ── Helpers ──────────────────────────────────────────────────────

function getSectionInfo(key: string, customSections: SectionDef[], type: CardType) {
  if (key.startsWith("custom:")) {
    const idx = parseInt(key.split(":")[1], 10);
    const sec = customSections[idx];
    return sec ? { label: sec.section, icon: "tune", isCustom: true, idx, section: sec } : null;
  }
  const builtin = BUILTIN_SECTIONS.find((b) => b.key === key);
  if (!builtin) return null;
  if (builtin.onlyIf && !builtin.onlyIf(type)) return null;
  return { labelKey: builtin.labelKey, label: builtin.labelKey, icon: builtin.icon, isCustom: false, idx: -1, section: null };
}

function fieldTypeColor(type: string): string {
  const map: Record<string, string> = FIELD_TYPE_COLORS;
  return map[type] || FIELD_TYPE_COLORS.other;
}

// ── Container ↔ Fields conversion ────────────────────────────────

type Containers = Record<string, string[]>;

function fieldsToContainers(fields: FieldDef[], columns: 1 | 2, explicitGroups?: string[]): Containers {
  const c: Containers = { "col-0": [] };
  if (columns === 2) c["col-1"] = [];

  const groupCol = new Map<string, string>(); // group name → column key

  for (const field of fields) {
    const colKey = columns === 2 && field.column === 1 ? "col-1" : "col-0";

    if (field.group) {
      const gid = `group:${field.group}`;
      if (!c[gid]) {
        c[gid] = [];
        // Place group in the column of its first field
        const targetCol = groupCol.get(field.group) ?? colKey;
        c[targetCol].push(gid);
        groupCol.set(field.group, targetCol);
      }
      c[gid].push(field.key);
    } else {
      c[colKey].push(field.key);
    }
  }

  // Add explicit empty groups that weren't created from fields
  for (const g of explicitGroups || []) {
    const gid = `group:${g}`;
    if (!c[gid]) {
      c[gid] = [];
      c["col-0"].push(gid);
    }
  }

  return c;
}

function containersToFields(containers: Containers, fieldMap: Map<string, FieldDef>): FieldDef[] {
  const result: FieldDef[] = [];
  const seen = new Set<string>();

  const processCol = (colKey: string, colNum: 0 | 1) => {
    for (const itemId of containers[colKey] || []) {
      if (itemId.startsWith("group:")) {
        const gname = itemId.slice(6);
        for (const fk of containers[itemId] || []) {
          if (seen.has(fk)) continue;
          const f = fieldMap.get(fk);
          if (f) { result.push({ ...f, group: gname, column: colNum }); seen.add(fk); }
        }
      } else {
        if (seen.has(itemId)) continue;
        const f = fieldMap.get(itemId);
        if (f) { result.push({ ...f, group: undefined, column: colNum }); seen.add(itemId); }
      }
    }
  };

  processCol("col-0", 0);
  processCol("col-1", 1);
  return result;
}

// Move a single field from one section to another, preserving its definition.
// The field lands at the end of the target section's first column, ungrouped
// (the target may not share the source's columns/groups). Returns a new schema,
// or null if the move is a no-op / the field can't be found.
export function moveFieldBetweenSections(
  schema: SectionDef[],
  fromIdx: number,
  fieldKey: string,
  toIdx: number,
): SectionDef[] | null {
  if (fromIdx === toIdx) return null;
  if (fromIdx < 0 || toIdx < 0 || fromIdx >= schema.length || toIdx >= schema.length) return null;
  const next = schema.map((s) => ({ ...s, fields: [...(s.fields || [])] }));
  const src = next[fromIdx].fields;
  const i = src.findIndex((f) => f.key === fieldKey);
  if (i < 0) return null;
  const [field] = src.splice(i, 1);
  next[toIdx].fields.push({ ...field, group: undefined, column: 0 });
  return next;
}

// ── FieldCard (display component, used by sortable wrapper + overlay) ──

/**
 * Every change in this editor is written the moment it is made — there is no
 * Save button — so a failed PATCH has to be said somewhere. On success the
 * caller's refresh runs; on failure `onSaveError` surfaces the alert and the
 * refresh is skipped, so the screen keeps the stored layout rather than one
 * the server never accepted. Returns whether the save landed.
 */
async function patchLayout(
  typeKey: string,
  body: Record<string, unknown>,
  onRefresh: () => void,
  onSaveError: () => void,
): Promise<boolean> {
  try {
    await api.patch(`/metamodel/types/${typeKey}`, body);
  } catch {
    onSaveError();
    return false;
  }
  onRefresh();
  return true;
}

/**
 * The editor's one save path, provided by `CardLayoutEditor` to the section
 * panels it renders. A layout change that touches the scoring configuration
 * re-scores every card of the type on the server, which can take a moment on
 * a large landscape, so the provider runs one save at a time: a save asked for
 * while another is in flight is refused (returns false, calls neither
 * callback), and `saving` lets the panels lock their controls and say so.
 * The default is the bare `patchLayout`, for a panel rendered on its own.
 */
const LayoutSaveContext = createContext<{ save: typeof patchLayout; saving: boolean }>({
  save: patchLayout,
  saving: false,
});

function FieldCard({
  field,
  isCalc,
  isProtected,
  onEdit,
  onDelete,
  onMove,
  isDragging,
}: {
  field: FieldDef;
  isCalc?: boolean;
  isProtected?: boolean;
  onEdit?: () => void;
  onDelete?: () => void;
  onMove?: (e: React.MouseEvent<HTMLElement>) => void;
  isDragging?: boolean;
}) {
  const { t } = useTranslation(["admin"]);
  const fieldLabel = useFieldLabel();
  return (
    <Box
      sx={{
        display: "flex", alignItems: "center", gap: 0.75,
        px: 1.25, py: 0.75,
        bgcolor: isDragging ? dropWash : "background.paper",
        border: 1, borderColor: isDragging ? "primary.main" : "divider",
        borderRadius: 1,
        "&:hover .field-actions": { opacity: 1 },
      }}
    >
      {field.required && (
        <Box sx={{ width: 7, height: 7, borderRadius: "50%", bgcolor: brand.primary, flexShrink: 0 }} />
      )}
      <Typography variant="body2" fontWeight={500} sx={{ flex: 1 }} noWrap>
        {isProtected ? field.label : fieldLabel(field)}
        {isCalc && <Chip component="span" size="small" label="calc" color="info" sx={{ ml: 0.5, height: 16, fontSize: "0.6rem" }} />}
      </Typography>
      <WeightBadge weight={field.weight} />
      <Chip size="small" label={field.type.replace("_", " ")} sx={{ bgcolor: fieldTypeColor(field.type), color: "common.white", height: 18, fontSize: "0.6rem" }} />
      {(!isProtected && (onEdit || onDelete || onMove)) && (
        <Box className="field-actions" sx={{ display: "flex", gap: 0.25, opacity: 0, transition: "opacity 0.15s" }}>
          {onMove && (
            <Tooltip title={t("cardLayout.moveFieldTooltip")}>
              <IconButton size="small" onClick={onMove} sx={{ p: 0.25 }}><MaterialSymbol icon="drive_file_move" size={16} /></IconButton>
            </Tooltip>
          )}
          {onEdit && <IconButton size="small" onClick={onEdit} sx={{ p: 0.25 }}><MaterialSymbol icon="edit" size={16} /></IconButton>}
          {onDelete && (field.ext_protected ? (
            <Tooltip title={t("cardLayout.extensionOwned")}>
              <span><IconButton size="small" disabled aria-label={t("cardLayout.extensionOwned")} sx={{ p: 0.25 }}><MaterialSymbol icon="delete" size={16} /></IconButton></span>
            </Tooltip>
          ) : <IconButton size="small" onClick={onDelete} sx={{ p: 0.25 }}><MaterialSymbol icon="delete" size={16} /></IconButton>)}
        </Box>
      )}
    </Box>
  );
}

// ── SortableFieldCard ────────────────────────────────────────────

function SortableFieldCard({
  id, field, isCalc, onEdit, onDelete, onMove,
}: {
  id: string; field: FieldDef; isCalc?: boolean;
  onEdit?: () => void; onDelete?: () => void;
  onMove?: (e: React.MouseEvent<HTMLElement>) => void;
}) {
  const theme = useTheme();
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id,
    data: { type: "field", field },
  });
  const style = { transform: CSS.Transform.toString(transform), transition, opacity: isDragging ? 0.4 : 1 };

  return (
    <Box ref={setNodeRef} style={style} sx={{ mb: 0.75 }}>
      <Box sx={{ display: "flex", alignItems: "center", gap: 0.5 }}>
        <Box {...attributes} {...listeners} sx={{ cursor: "grab", display: "flex", flexShrink: 0, "&:active": { cursor: "grabbing" } }}>
          <MaterialSymbol icon="drag_indicator" size={16} color={theme.palette.action.disabled} />
        </Box>
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <FieldCard field={field} isCalc={isCalc} onEdit={onEdit} onDelete={onDelete} onMove={onMove} isDragging={isDragging} />
        </Box>
      </Box>
    </Box>
  );
}

// ── GroupTranslationsDialog ──────────────────────────────────────
// Per-locale display names for a subsection (group) header. Persists to the
// section's `groupTranslations[groupName]` map; AttributeSection resolves the
// header via the same label resolver, so translated headers appear on the card.

export function GroupTranslationsDialog({
  groupName, initial, onClose, onSave, saving = false,
}: {
  groupName: string;
  initial: TranslationMap;
  onClose: () => void;
  onSave: (map: TranslationMap) => void;
  /** The save is in flight: Save and Cancel are locked and the dialog cannot be dismissed. */
  saving?: boolean;
}) {
  const { t } = useTranslation(["admin", "common"]);
  const [map, setMap] = useState<TranslationMap>({ ...initial });
  return (
    <Dialog
      open
      onClose={() => {
        if (!saving) onClose();
      }}
      maxWidth="xs"
      fullWidth
      disableRestoreFocus
    >
      <DialogTitle>{t("cardLayout.groupTranslationsTitle", { group: groupName })}</DialogTitle>
      <DialogContent>
        <Typography variant="caption" color="text.secondary" sx={{ display: "block", mb: 1.5 }}>
          {t("cardLayout.groupTranslationsHint")}
        </Typography>
        <Box sx={{ display: "flex", flexDirection: "column", gap: 1.5, mt: 0.5 }}>
          {SUPPORTED_LOCALES.map((loc) => (
            <TextField
              key={loc}
              size="small"
              label={LOCALE_LABELS[loc] || loc}
              value={map[loc] ?? ""}
              placeholder={groupName}
              onChange={(e) => setMap((m) => ({ ...m, [loc]: e.target.value }))}
            />
          ))}
        </Box>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} disabled={saving}>
          {t("common:actions.cancel")}
        </Button>
        <Button variant="contained" onClick={() => onSave(map)} disabled={saving}>
          {saving ? t("metamodel.typeDrawer.saving") : t("common:actions.save")}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

// ── SortableGroupCard ────────────────────────────────────────────

function SortableGroupCard({
  id, groupName, displayName, children, onRename, onRemove, onEditTranslations,
}: {
  id: string; groupName: string; displayName?: string; children: React.ReactNode;
  onRename?: (newName: string) => void;
  onRemove?: () => void;
  onEditTranslations?: () => void;
}) {
  const { t } = useTranslation(["admin"]);
  const { attributes, listeners, setNodeRef, transform, transition, isDragging, isOver } = useSortable({
    id,
    data: { type: "group", groupName },
  });
  const style = { transform: CSS.Transform.toString(transform), transition, opacity: isDragging ? 0.4 : 1 };
  // `useSortable` registers the card as a droppable under its own id, which is
  // what accepts a field dropped into the group (empty or not). A second
  // `useDroppable` under the SAME id used to shadow it with the body's rect.

  const [renaming, setRenaming] = useState(false);
  const [rname, setRname] = useState(groupName);

  const commitRename = () => {
    if (rname && rname !== groupName && onRename) onRename(rname);
    setRenaming(false);
  };

  return (
    <Box ref={setNodeRef} style={style} sx={{ mb: 0.75 }}>
      <Box
        sx={{
          border: 2, borderColor: isOver ? "primary.main" : "divider",
          borderRadius: 1.5, borderStyle: "dashed",
          bgcolor: isOver ? dropWash : "action.hover",
          transition: "border-color 0.2s, background-color 0.2s",
        }}
      >
        {/* Group header */}
        <Box sx={{ display: "flex", alignItems: "center", gap: 0.75, px: 1.25, py: 0.5, borderBottom: 1, borderColor: "divider", bgcolor: "action.hover", borderRadius: "6px 6px 0 0" }}>
          <Box {...attributes} {...listeners} sx={{ cursor: "grab", display: "flex", "&:active": { cursor: "grabbing" } }}>
            <MaterialSymbol icon="drag_indicator" size={16} color="inherit" />
          </Box>
          <MaterialSymbol icon="workspaces" size={16} color="inherit" />
          {renaming ? (
            <TextField
              size="small" autoFocus value={rname}
              onChange={(e) => setRname(e.target.value)}
              onBlur={commitRename}
              onKeyDown={(e) => { if (e.key === "Enter") commitRename(); if (e.key === "Escape") { setRname(groupName); setRenaming(false); } }}
              sx={{ flex: 1, "& input": { py: 0.25, fontSize: "0.85rem" } }}
            />
          ) : (
            <Typography
              variant="body2" fontWeight={600}
              sx={{ flex: 1, color: "text.secondary", cursor: onRename ? "pointer" : "default" }}
              onDoubleClick={onRename ? () => { setRname(groupName); setRenaming(true); } : undefined}
            >
              {displayName || groupName}
            </Typography>
          )}
          {!renaming && onRename && (
            <Tooltip title={t("cardLayout.renameGroup")}>
              <IconButton size="small" onClick={() => { setRname(groupName); setRenaming(true); }} sx={{ p: 0.25 }}>
                <MaterialSymbol icon="edit" size={14} />
              </IconButton>
            </Tooltip>
          )}
          {!renaming && onEditTranslations && (
            <Tooltip title={t("cardLayout.editGroupTranslations")}>
              <IconButton size="small" onClick={onEditTranslations} sx={{ p: 0.25 }}>
                <MaterialSymbol icon="translate" size={14} />
              </IconButton>
            </Tooltip>
          )}
          {onRemove && (
            <Tooltip title={t("cardLayout.removeGroup")}>
              <IconButton size="small" onClick={onRemove} sx={{ p: 0.25 }}>
                <MaterialSymbol icon="close" size={14} />
              </IconButton>
            </Tooltip>
          )}
        </Box>
        {/* Group body */}
        <Box sx={{ p: 0.75, minHeight: 40 }}>
          {children}
          {(!children || (Array.isArray(children) && (children as React.ReactNode[]).every(c => c == null))) && (
            <Typography variant="body2" color="text.disabled" sx={{ display: "block", textAlign: "center", py: 1 }}>
              {t("cardLayout.dragFieldsHere")}
            </Typography>
          )}
        </Box>
      </Box>
    </Box>
  );
}

// ── UngroupedDropZone ────────────────────────────────────────────

/** Droppable id of a column's "Ungrouped fields" zone (#1286). */
const UNGROUPED_PREFIX = "ungrouped:";
const ungroupedZoneId = (colKey: string) => `${UNGROUPED_PREFIX}${colKey}`;
/** The column a zone id belongs to, or undefined for any other id. */
export function ungroupedZoneColumn(id: string): string | undefined {
  return id.startsWith(UNGROUPED_PREFIX) ? id.slice(UNGROUPED_PREFIX.length) : undefined;
}

/**
 * The "Ungrouped fields" zone a dragged FIELD is over, if any. It outranks a
 * group the pointer is also inside, which is what lets a field leave its group
 * (#1286). A dragged group gets none: it treats a zone as that zone's column.
 */
export function ungroupedZoneHit<T extends { id: UniqueIdentifier }>(
  hits: T[],
  activeType: unknown,
): T | undefined {
  if (activeType === "group") return undefined;
  return hits.find((c) => ungroupedZoneColumn(String(c.id)) !== undefined);
}

/**
 * Where a grouped field is dropped to take it OUT of its group (#1286). A
 * column that holds only groups otherwise has no spot that is not inside a
 * group, and the collision detection prefers a group whenever the pointer is
 * over one, so the field could never leave. Rendered at the end of a column
 * whenever that column contains at least one group.
 */
function UngroupedDropZone({ colKey }: { colKey: string }) {
  const { t } = useTranslation(["admin"]);
  const { setNodeRef, isOver } = useDroppable({
    id: ungroupedZoneId(colKey),
    data: { type: "ungrouped", column: colKey },
  });
  return (
    <Box
      ref={setNodeRef}
      data-ungrouped-drop={colKey}
      sx={{
        mt: 0.75, py: 1.25, px: 1,
        border: 2, borderStyle: "dashed", borderRadius: 1.5,
        borderColor: isOver ? "primary.main" : "divider",
        bgcolor: isOver ? dropWash : "transparent",
        display: "flex", alignItems: "center", justifyContent: "center", gap: 0.75,
        color: "text.disabled",
        transition: "border-color 0.2s, background-color 0.2s",
      }}
    >
      <MaterialSymbol icon="move_up" size={16} color="inherit" />
      <Typography variant="body2" color="inherit">
        {t("cardLayout.ungroupedDropZone")}
      </Typography>
    </Box>
  );
}

// ── DroppableColumn ──────────────────────────────────────────────

function DroppableColumn({ id, label, children, isEmpty }: {
  id: string; label: string; children: React.ReactNode; isEmpty: boolean;
}) {
  const { t } = useTranslation(["admin"]);
  const { setNodeRef, isOver } = useDroppable({ id });

  return (
    <Box
      ref={setNodeRef}
      sx={{
        flex: 1, minHeight: 80, p: 1.5,
        border: 2, borderColor: isOver ? "primary.main" : "divider",
        borderStyle: "dashed", borderRadius: 2,
        bgcolor: isOver ? dropWash : "transparent",
        transition: "border-color 0.2s, background-color 0.2s",
      }}
    >
      <Typography variant="body2" fontWeight={600} color="text.secondary" sx={{ mb: 1, display: "block" }}>
        {label}
      </Typography>
      {children}
      {isEmpty && (
        <Typography variant="body2" color="text.disabled" sx={{ display: "block", textAlign: "center", py: 2.5 }}>
          {t("cardLayout.dragFieldsHere")}
        </Typography>
      )}
    </Box>
  );
}

// ── VisualFieldLayout (per-section visual DnD editor) ────────────

function VisualFieldLayout({
  sectionIdx, section, typeKey, fieldsSchema, calculatedFieldKeys,
  onRefresh, onSaveError, openAddField, openEditField, promptDeleteField,
}: {
  sectionIdx: number;
  section: SectionDef;
  typeKey: string;
  fieldsSchema: SectionDef[];
  calculatedFieldKeys: string[];
  onRefresh: () => void;
  onSaveError: () => void;
  openAddField: (si: number) => void;
  openEditField: (si: number, fi: number) => void;
  promptDeleteField: (si: number, fi: number) => void;
}) {
  const { t } = useTranslation(["admin", "common"]);
  const rl = useResolveLabel();
  const { save: saveLayout, saving } = useContext(LayoutSaveContext);
  const cols = section.columns || 1;
  const [containers, setContainers] = useState<Containers>(() => fieldsToContainers(section.fields, cols, section.groups));
  const [activeId, setActiveId] = useState<UniqueIdentifier | null>(null);
  const [cloned, setCloned] = useState<Containers | null>(null);
  const [addingGroup, setAddingGroup] = useState(false);
  const [newGroupName, setNewGroupName] = useState("");
  const [moveAnchor, setMoveAnchor] = useState<HTMLElement | null>(null);
  const [moveFieldKey, setMoveFieldKey] = useState<string | null>(null);

  // Other sections this field can be moved into (skip the special description bucket).
  const moveTargets = useMemo(
    () =>
      fieldsSchema
        .map((s, i) => ({ section: s, idx: i }))
        .filter(({ section: s, idx }) => idx !== sectionIdx && s.section !== "__description"),
    [fieldsSchema, sectionIdx],
  );

  const openMoveMenu = useCallback((fieldKey: string, e: React.MouseEvent<HTMLElement>) => {
    setMoveFieldKey(fieldKey);
    setMoveAnchor(e.currentTarget);
  }, []);

  const closeMoveMenu = useCallback(() => {
    setMoveAnchor(null);
    setMoveFieldKey(null);
  }, []);

  const handleMoveToSection = useCallback(
    async (targetIdx: number) => {
      const key = moveFieldKey;
      closeMoveMenu();
      if (!key) return;
      const next = moveFieldBetweenSections(fieldsSchema, sectionIdx, key, targetIdx);
      if (!next) return;
      await saveLayout(typeKey, { fields_schema: next }, onRefresh, onSaveError);
    },
    [moveFieldKey, closeMoveMenu, fieldsSchema, sectionIdx, typeKey, onRefresh, onSaveError, saveLayout],
  );

  const fieldMap = useMemo(() => {
    const m = new Map<string, FieldDef>();
    for (const f of section.fields) m.set(f.key, f);
    return m;
  }, [section.fields]);

  // Sync containers when section data changes from outside
  useEffect(() => {
    setContainers(fieldsToContainers(section.fields, cols, section.groups));
  }, [section.fields, cols, section.groups]);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  // Find which container holds an item (for fields: returns group or column; for groups: returns self)
  const findContainer = useCallback((id: string): string | undefined => {
    if (id in containers) return id;
    return Object.keys(containers).find((k) => containers[k].includes(id));
  }, [containers]);

  // Find which column a group lives in
  const findGroupColumn = useCallback((groupId: string): string | undefined => {
    return ["col-0", "col-1"].find((ck) => (containers[ck] || []).includes(groupId));
  }, [containers]);

  // Custom collision detection: prioritize groups (inner containers) over columns
  const collisionDetection: CollisionDetection = useCallback((args) => {
    const activeType = args.active.data.current?.type;
    const pointer = pointerWithin(args);
    if (pointer.length > 0) {
      const zoneHit = ungroupedZoneHit(pointer, activeType);
      if (zoneHit) return [zoneHit];
      const groupHit = pointer.find((c) => String(c.id).startsWith("group:"));

      if (groupHit && activeType !== "group") {
        const groupId = String(groupHit.id);
        const activeId = String(args.active.id);
        const groupItems = containers[groupId] || [];

        // If the active field is already in this group, prefer field-level
        // collisions so reordering within the group works
        if (groupItems.includes(activeId)) {
          const fieldHits = pointer.filter(
            (c) => !String(c.id).startsWith("group:") && !String(c.id).startsWith("col-"),
          );
          if (fieldHits.length > 0) {
            return closestCenter({
              ...args,
              droppableContainers: args.droppableContainers.filter((c) =>
                fieldHits.some((p) => p.id === c.id),
              ),
            });
          }
        }
        // Field coming from outside the group → target the group container
        return [groupHit];
      }
      return closestCenter({ ...args, droppableContainers: args.droppableContainers.filter((c) => pointer.some((p) => p.id === c.id)) });
    }
    return rectIntersection(args);
  }, [containers]);

  // Persist containers to backend
  const saveContainers = useCallback(async (c: Containers, extra?: Partial<SectionDef>) => {
    const newFields = containersToFields(c, fieldMap);
    // Extract all group names (including empty groups) so they survive round-trips
    const groups = Object.keys(c).filter(k => k.startsWith("group:")).map(k => k.slice(6));
    const schema = [...fieldsSchema];
    schema[sectionIdx] = { ...schema[sectionIdx], fields: newFields, groups, ...(extra ?? {}) };
    await saveLayout(typeKey, { fields_schema: schema }, onRefresh, onSaveError);
  }, [fieldMap, fieldsSchema, sectionIdx, typeKey, onRefresh, onSaveError, saveLayout]);

  // Per-locale group (subsection) header translations, persisted to the
  // section's groupTranslations map. Empty values are pruned.
  const [groupTxName, setGroupTxName] = useState<string | null>(null);
  const saveGroupTranslations = useCallback(
    async (groupName: string, map: TranslationMap) => {
      const cleaned: TranslationMap = {};
      for (const [k, v] of Object.entries(map)) if (v && v.trim()) cleaned[k] = v.trim();
      const nextGT: Record<string, TranslationMap> = { ...(section.groupTranslations ?? {}) };
      if (Object.keys(cleaned).length > 0) nextGT[groupName] = cleaned;
      else delete nextGT[groupName];
      const schema = [...fieldsSchema];
      schema[sectionIdx] = {
        ...schema[sectionIdx],
        groupTranslations: Object.keys(nextGT).length > 0 ? nextGT : undefined,
      };
      // The dialog stays open on a failed save, so the admin can retry.
      if (!(await saveLayout(typeKey, { fields_schema: schema }, onRefresh, onSaveError))) return;
      setGroupTxName(null);
    },
    [section.groupTranslations, fieldsSchema, sectionIdx, typeKey, onRefresh, onSaveError, saveLayout],
  );

  const handleDragStart = (event: DragStartEvent) => {
    setActiveId(event.active.id);
    setCloned(JSON.parse(JSON.stringify(containers)));
  };

  const handleDragOver = (event: DragOverEvent) => {
    const { active, over } = event;
    if (!over) return;

    const activeStr = String(active.id);
    const overStr = String(over.id);
    const activeType = active.data.current?.type;

    if (activeType === "group") {
      // Group movement: find source column, resolve target column (a
      // column's Ungrouped zone stands for that column)
      const fromCol = findGroupColumn(activeStr);
      const toCol =
        ungroupedZoneColumn(overStr) ??
        (overStr.startsWith("col-") ? overStr : findGroupColumn(overStr));
      if (!fromCol || !toCol || fromCol === toCol) return;

      setContainers((prev) => {
        const fromItems = [...(prev[fromCol] || [])];
        const toItems = [...(prev[toCol] || [])];
        const activeIdx = fromItems.indexOf(activeStr);
        if (activeIdx === -1) return prev;
        fromItems.splice(activeIdx, 1);
        // Insert at end of target column or near the over item
        const overIdx = toItems.indexOf(overStr);
        toItems.splice(overIdx >= 0 ? overIdx : toItems.length, 0, activeStr);
        return { ...prev, [fromCol]: fromItems, [toCol]: toItems };
      });
      return;
    }

    // Field movement: use findContainer (returns group or column). The
    // "Ungrouped fields" zone stands for its column: the field leaves its group
    // and lands at the end of the column (containersToFields writes group: undefined).
    const from = findContainer(activeStr);
    const zoneCol = ungroupedZoneColumn(overStr);
    const to = zoneCol ?? findContainer(overStr);
    if (!from || !to || from === to) return;

    setContainers((prev) => {
      const fromItems = [...(prev[from] || [])];
      const toItems = [...(prev[to] || [])];
      const activeIdx = fromItems.indexOf(activeStr);
      if (activeIdx === -1) return prev;
      fromItems.splice(activeIdx, 1);
      const overIdx = toItems.indexOf(overStr);
      const insertAt =
        zoneCol !== undefined || overStr in prev
          ? toItems.length
          : overIdx >= 0
            ? overIdx
            : toItems.length;
      toItems.splice(insertAt, 0, activeStr);
      return { ...prev, [from]: fromItems, [to]: toItems };
    });
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    setActiveId(null);

    if (!over) { if (cloned) setContainers(cloned); return; }

    const activeStr = String(active.id);
    const overStr = String(over.id);
    const activeType = active.data.current?.type;

    // For groups, find the column they live in for same-container reordering
    if (activeType === "group") {
      const col = findGroupColumn(activeStr);
      const overCol = findGroupColumn(overStr);
      if (col && col === overCol) {
        const items = containers[col];
        const oldIdx = items.indexOf(activeStr);
        const newIdx = items.indexOf(overStr);
        if (oldIdx !== -1 && newIdx !== -1 && oldIdx !== newIdx) {
          const updated = { ...containers, [col]: arrayMove(items, oldIdx, newIdx) };
          setContainers(updated);
          saveContainers(updated);
          return;
        }
      }
      saveContainers(containers);
      return;
    }

    // For fields, use findContainer
    const container = findContainer(activeStr);
    const overContainer = findContainer(overStr);

    if (container && container === overContainer) {
      const items = containers[container];
      const oldIdx = items.indexOf(activeStr);
      const newIdx = items.indexOf(overStr);
      if (oldIdx !== -1 && newIdx !== -1 && oldIdx !== newIdx) {
        const updated = { ...containers, [container]: arrayMove(items, oldIdx, newIdx) };
        setContainers(updated);
        saveContainers(updated);
        return;
      }
    }
    // Cross-container move already handled in onDragOver — just save
    saveContainers(containers);
  };

  const handleDragCancel = () => {
    if (cloned) setContainers(cloned);
    setActiveId(null);
  };

  // Column count change
  const handleColumnChange = async (_: unknown, val: number | null) => {
    if (!val || val === cols) return;
    const schema = [...fieldsSchema];
    if (val === 1 && cols === 2) {
      // Merge col-1 into col-0
      const c = containers as Containers;
      const merged = [...(c["col-0"] || []), ...(c["col-1"] || [])];
      const newC: Containers = { ...c, "col-0": merged };
      delete newC["col-1"];
      const newFields = containersToFields(newC, fieldMap);
      const groups = Object.keys(newC).filter(k => k.startsWith("group:")).map(k => k.slice(6));
      schema[sectionIdx] = { ...schema[sectionIdx], columns: 1, fields: newFields, groups };
    } else {
      schema[sectionIdx] = { ...schema[sectionIdx], columns: val as 1 | 2 };
    }
    await saveLayout(typeKey, { fields_schema: schema }, onRefresh, onSaveError);
  };

  // Add a new group
  const handleAddGroup = async () => {
    if (!newGroupName) return;
    const gid = `group:${newGroupName}`;
    if (containers[gid]) return; // already exists
    const updated = { ...containers, [gid]: [], "col-0": [...(containers["col-0"] || []), gid] };
    setContainers(updated);
    setAddingGroup(false);
    setNewGroupName("");
    await saveContainers(updated);
  };

  // Remove a group (move its fields back to the column)
  const handleRemoveGroup = async (gid: string) => {
    const groupFields = containers[gid] || [];
    // Find which column the group is in
    const colKey = ["col-0", "col-1"].find((ck) => (containers[ck] || []).includes(gid)) || "col-0";
    const colItems = [...(containers[colKey] || [])];
    const gIdx = colItems.indexOf(gid);
    // Replace the group with its fields
    colItems.splice(gIdx, 1, ...groupFields);
    const updated = { ...containers, [colKey]: colItems };
    delete updated[gid];
    setContainers(updated);
    await saveContainers(updated);
  };

  // Rename a group
  const handleRenameGroup = async (oldGid: string, newName: string) => {
    const newGid = `group:${newName}`;
    if (newGid === oldGid || containers[newGid]) return; // no-op or already exists

    const updated: Containers = {};
    for (const [k, v] of Object.entries(containers)) {
      if (k === oldGid) {
        // Rename the group container
        updated[newGid] = v;
      } else {
        // Replace old gid reference in column items
        updated[k] = v.map((item) => (item === oldGid ? newGid : item));
      }
    }
    setContainers(updated);
    // Carry any per-locale translations across the rename so the header stays
    // translated under its new name.
    const oldName = oldGid.slice(6);
    const gt = section.groupTranslations;
    let extra: Partial<SectionDef> | undefined;
    if (gt && gt[oldName]) {
      const { [oldName]: moved, ...rest } = gt;
      extra = { groupTranslations: { ...rest, [newName]: moved } };
    }
    await saveContainers(updated, extra);
  };

  // Find field index in the original section.fields for edit/delete callbacks
  const findFieldIdx = (fieldKey: string) => section.fields.findIndex((f) => f.key === fieldKey);

  // Render items in a container (column or inside a group)
  const renderItems = (containerId: string) => {
    const items = containers[containerId] || [];
    return items.map((itemId) => {
      if (itemId.startsWith("group:")) {
        const gname = itemId.slice(6);
        const groupItems = containers[itemId] || [];
        return (
          <SortableContext key={itemId} id={itemId} items={groupItems} strategy={verticalListSortingStrategy}>
            <SortableGroupCard
              id={itemId}
              groupName={gname}
              displayName={rl(gname, section.groupTranslations?.[gname])}
              onRename={(newName) => handleRenameGroup(itemId, newName)}
              onRemove={() => handleRemoveGroup(itemId)}
              onEditTranslations={() => setGroupTxName(gname)}
            >
              {groupItems.map((fk) => {
                const f = fieldMap.get(fk);
                if (!f) return null;
                const fi = findFieldIdx(fk);
                return (
                  <SortableFieldCard
                    key={fk} id={fk} field={f}
                    isCalc={calculatedFieldKeys.includes(fk)}
                    onEdit={fi >= 0 ? () => openEditField(sectionIdx, fi) : undefined}
                    onDelete={fi >= 0 ? () => promptDeleteField(sectionIdx, fi) : undefined}
                    onMove={moveTargets.length > 0 ? (e) => openMoveMenu(fk, e) : undefined}
                  />
                );
              })}
            </SortableGroupCard>
          </SortableContext>
        );
      }
      const f = fieldMap.get(itemId);
      if (!f) return null;
      const fi = findFieldIdx(itemId);
      return (
        <SortableFieldCard
          key={itemId} id={itemId} field={f}
          isCalc={calculatedFieldKeys.includes(itemId)}
          onEdit={fi >= 0 ? () => openEditField(sectionIdx, fi) : undefined}
          onDelete={fi >= 0 ? () => promptDeleteField(sectionIdx, fi) : undefined}
          onMove={moveTargets.length > 0 ? (e) => openMoveMenu(itemId, e) : undefined}
        />
      );
    });
  };

  // A column shows the "Ungrouped fields" zone once it holds a group (#1286).
  const hasGroup = (colKey: string) =>
    (containers[colKey] || []).some((id) => id.startsWith("group:"));

  // Determine what the active dragged item is for the DragOverlay
  const activeField = activeId && !String(activeId).startsWith("group:") ? fieldMap.get(String(activeId)) : null;
  const activeGroup = activeId && String(activeId).startsWith("group:") ? String(activeId).slice(6) : null;

  return (
    <Box sx={{ pb: 1.5, px: 1.5 }}>
      {/* Toolbar: column toggle + group add */}
      <Box sx={{ display: "flex", alignItems: "center", gap: 1, mb: 1.5 }}>
        <ToggleButtonGroup size="small" exclusive value={cols} onChange={handleColumnChange} sx={{ height: 30 }}>
          <ToggleButton value={1} sx={{ px: 1.25, py: 0, fontSize: "0.8rem" }}>
            <MaterialSymbol icon="view_agenda" size={16} />&nbsp;{t("cardLayout.oneCol")}
          </ToggleButton>
          <ToggleButton value={2} sx={{ px: 1.25, py: 0, fontSize: "0.8rem" }}>
            <MaterialSymbol icon="view_column" size={16} />&nbsp;{t("cardLayout.twoCol")}
          </ToggleButton>
        </ToggleButtonGroup>

        <Box sx={{ flex: 1 }} />

        {addingGroup ? (
          <Box sx={{ display: "flex", gap: 0.75, alignItems: "center" }}>
            <TextField
              size="small" placeholder={t("cardLayout.groupName")} autoFocus
              value={newGroupName} onChange={(e) => setNewGroupName(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") handleAddGroup(); }}
              sx={{ width: 150 }}
            />
            <Button size="small" onClick={handleAddGroup} disabled={!newGroupName}>{t("common:actions.add")}</Button>
            <IconButton size="small" onClick={() => { setAddingGroup(false); setNewGroupName(""); }}>
              <MaterialSymbol icon="close" size={16} />
            </IconButton>
          </Box>
        ) : (
          <Button size="small" startIcon={<MaterialSymbol icon="workspaces" size={16} />} onClick={() => setAddingGroup(true)}>
            {t("cardLayout.group")}
          </Button>
        )}

        <Button size="small" startIcon={<MaterialSymbol icon="add" size={16} />} onClick={() => openAddField(sectionIdx)}>
          {t("cardLayout.field")}
        </Button>
      </Box>

      {/* Visual layout */}
      <DndContext
        sensors={sensors}
        collisionDetection={collisionDetection}
        onDragStart={handleDragStart}
        onDragOver={handleDragOver}
        onDragEnd={handleDragEnd}
        onDragCancel={handleDragCancel}
      >
        <Box sx={{ display: "flex", gap: 2 }}>
          {/* Column 1 */}
          <SortableContext id="col-0" items={containers["col-0"] || []} strategy={verticalListSortingStrategy}>
            <DroppableColumn id="col-0" label={t("cardLayout.column1")} isEmpty={(containers["col-0"] || []).length === 0}>
              {renderItems("col-0")}
              {hasGroup("col-0") && <UngroupedDropZone colKey="col-0" />}
            </DroppableColumn>
          </SortableContext>

          {/* Column 2 */}
          {cols === 2 && (
            <SortableContext id="col-1" items={containers["col-1"] || []} strategy={verticalListSortingStrategy}>
              <DroppableColumn id="col-1" label={t("cardLayout.column2")} isEmpty={(containers["col-1"] || []).length === 0}>
                {renderItems("col-1")}
                {hasGroup("col-1") && <UngroupedDropZone colKey="col-1" />}
              </DroppableColumn>
            </SortableContext>
          )}
        </Box>

        <DragOverlay dropAnimation={null}>
          {activeField && <FieldCard field={activeField} isDragging />}
          {activeGroup && (
            <Box sx={{ border: 2, borderColor: "primary.main", borderStyle: "dashed", borderRadius: 1, p: 1, bgcolor: dropWash, minWidth: 120 }}>
              <Typography variant="caption" fontWeight={600}>{activeGroup}</Typography>
            </Box>
          )}
        </DragOverlay>
      </DndContext>

      <Menu
        anchorEl={moveAnchor}
        open={Boolean(moveAnchor)}
        onClose={closeMoveMenu}
        anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
        transformOrigin={{ vertical: "top", horizontal: "right" }}
      >
        <ListSubheader sx={{ lineHeight: 2, bgcolor: "transparent" }}>
          {t("cardLayout.moveToSection")}
        </ListSubheader>
        {moveTargets.map(({ section: s, idx }) => (
          <MenuItem key={idx} onClick={() => handleMoveToSection(idx)}>
            <ListItemIcon>
              <MaterialSymbol icon="tune" size={18} />
            </ListItemIcon>
            <ListItemText>{rl(s.section, s.translations)}</ListItemText>
          </MenuItem>
        ))}
      </Menu>

      {groupTxName !== null && (
        <GroupTranslationsDialog
          groupName={groupTxName}
          initial={section.groupTranslations?.[groupTxName] ?? {}}
          onClose={() => setGroupTxName(null)}
          onSave={(map) => saveGroupTranslations(groupTxName, map)}
          saving={saving}
        />
      )}
    </Box>
  );
}

// ── DescriptionFieldsPanel ───────────────────────────────────────

function DescriptionFieldsPanel({
  typeKey, fieldsSchema, calculatedFieldKeys,
  onRefresh, onSaveError, openAddField, openEditField, promptDeleteField,
}: {
  typeKey: string; fieldsSchema: SectionDef[]; calculatedFieldKeys: string[];
  onRefresh: () => void;
  onSaveError: () => void;
  openAddField: (si: number) => void;
  openEditField: (si: number, fi: number) => void;
  promptDeleteField: (si: number, fi: number) => void;
}) {
  const { t } = useTranslation(["admin"]);
  const { save: saveLayout } = useContext(LayoutSaveContext);
  const descIdx = fieldsSchema.findIndex((s) => s.section === "__description");
  const descSection = descIdx >= 0 ? fieldsSchema[descIdx] : null;
  const customFields = descSection?.fields || [];
  const actualDescIdx = descIdx >= 0 ? descIdx : -1;

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const handleFieldDragEnd = async (event: DragEndEvent) => {
    if (actualDescIdx < 0) return;
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIdx = customFields.findIndex((_, i) => `desc-field-${i}` === active.id);
    const newIdx = customFields.findIndex((_, i) => `desc-field-${i}` === over.id);
    if (oldIdx === -1 || newIdx === -1) return;
    const newFields = arrayMove(customFields, oldIdx, newIdx);
    const schema = [...fieldsSchema];
    schema[actualDescIdx] = { ...schema[actualDescIdx], fields: newFields };
    await saveLayout(typeKey, { fields_schema: schema }, onRefresh, onSaveError);
  };

  const addFieldToDescription = async () => {
    if (actualDescIdx >= 0) {
      openAddField(actualDescIdx);
    } else {
      const schema: SectionDef[] = [...fieldsSchema, { section: "__description", fields: [] }];
      await saveLayout(typeKey, { fields_schema: schema }, onRefresh, onSaveError);
    }
  };

  const builtinFields: FieldDef[] = [
    { key: "__name", label: t("common:labels.name"), type: "text", required: true, weight: 0 },
    { key: "__description", label: t("common:labels.description"), type: "text", required: false, weight: 1 },
  ];

  return (
    <Box sx={{ pb: 1.5, px: 1.5 }}>
      {builtinFields.map((f) => (
        <Box key={f.key} sx={{ mb: 0.75 }}>
          <FieldCard field={f} isProtected />
        </Box>
      ))}
      {customFields.length > 0 && (
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleFieldDragEnd}>
          <SortableContext items={customFields.map((_, i) => `desc-field-${i}`)} strategy={verticalListSortingStrategy}>
            {customFields.map((f, fi) => (
              <SortableFieldCard
                key={`desc-field-${fi}`} id={`desc-field-${fi}`} field={f}
                isCalc={calculatedFieldKeys.includes(f.key)}
                onEdit={() => openEditField(actualDescIdx, fi)}
                onDelete={() => promptDeleteField(actualDescIdx, fi)}
              />
            ))}
          </SortableContext>
        </DndContext>
      )}
      <Button size="small" startIcon={<MaterialSymbol icon="add" size={14} />} onClick={addFieldToDescription} sx={{ mt: 0.5 }}>
        {t("cardLayout.field")}
      </Button>
    </Box>
  );
}

// ── SortableSectionItem ──────────────────────────────────────────

/** Why a section cannot be deleted here, or `null` when it can.
 *  `"owned"`: an active extension contributed it (the server puts it back on
 *  save). `"holds"`: an admin section holding a field an active extension
 *  contributed — the field must be moved out first. Both read the transient
 *  `ext_protected` flag, never the raw stamp, so what an uninstalled
 *  extension left behind stays deletable. */
export function sectionDeleteBlock(
  section: SectionDef | null | undefined,
): "owned" | "holds" | null {
  if (!section) return null;
  if (section.ext_protected) return "owned";
  return (section.fields || []).some((f) => !!f.ext_protected) ? "holds" : null;
}

const DELETE_BLOCK_KEYS = {
  owned: "cardLayout.extensionOwned",
  holds: "cardLayout.extensionFieldInside",
} as const;

function SortableSectionItem({
  id, sectionKey, info, cfg, expanded, onToggleExpand,
  onToggleCollapsed, onToggleHidden, hiddenInFilters, onToggleHiddenInFilters, onDelete, children, dqWeight, note,
}: {
  id: string; sectionKey: string;
  info: { label: string; icon: string; isCustom: boolean; labelKey?: string; section?: SectionDef | null };
  cfg: SectionConfig; expanded: boolean;
  onToggleExpand: () => void;
  onToggleCollapsed: () => void;
  onToggleHidden: () => void;
  /** The section's "Hidden from filters" state (`SectionDef.hideInFilters`). */
  hiddenInFilters?: boolean;
  /** Offered only on a section whose fields can be filtered on (#1425). */
  onToggleHiddenInFilters?: () => void;
  onDelete?: () => void;
  children?: React.ReactNode;
  dqWeight?: number;
  /** A line under the header saying what the section's switches reach. */
  note?: string;
}) {
  const theme = useTheme();
  const { t } = useTranslation(["admin"]);
  const rl = useResolveLabel();
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id });
  const style = { transform: CSS.Transform.toString(transform), transition, opacity: isDragging ? 0.5 : 1 };
  const canExpand = (info.isCustom || sectionKey === "description") && !cfg.hidden;
  const deleteBlock = sectionDeleteBlock(info.section);

  return (
    <Box ref={setNodeRef} style={style} sx={{ border: 1, borderColor: cfg.hidden ? "action.disabled" : "divider", borderRadius: 1.5, mb: 1, bgcolor: cfg.hidden ? "action.disabledBackground" : "background.paper" }}>
      <Box sx={{ display: "flex", alignItems: "center", flexWrap: "wrap", rowGap: 0.25, px: 1.5, py: 0.75, gap: 0.75 }}>
        <Box {...attributes} {...listeners} sx={{ cursor: "grab", display: "flex", mr: 0.5, "&:active": { cursor: "grabbing" } }}>
          <MaterialSymbol icon="drag_indicator" size={20} color={STATUS_COLORS.neutral} />
        </Box>
        <Box onClick={canExpand ? onToggleExpand : undefined} sx={{ display: "flex", alignItems: "center", gap: 0.75, flex: 1, cursor: canExpand ? "pointer" : "default" }}>
          <MaterialSymbol icon={info.icon} size={20} color={cfg.hidden ? theme.palette.action.disabled : theme.palette.text.secondary} />
          <Typography variant="body2" fontWeight={600} sx={{ color: cfg.hidden ? "text.disabled" : "text.primary" }}>{info.labelKey ? t(info.labelKey) : (info.isCustom ? rl(info.label, info.section?.translations) : info.label)}</Typography>
          {dqWeight !== undefined && <WeightBadge weight={dqWeight} />}
        </Box>
        <Tooltip title={t("cardLayout.collapsedByDefault")}>
          <FormControlLabel
            control={<Switch size="small" checked={isSectionCollapsedByDefault(cfg, sectionKey)} disabled={!!cfg.hidden} onChange={onToggleCollapsed} />}
            label={<Typography variant="caption" color="text.secondary">{t("cardLayout.collapsedByDefault")}</Typography>}
            sx={{ mr: 0, ml: 0 }}
          />
        </Tooltip>
        <Tooltip title={t("cardLayout.hiddenFromDetail")}>
          <FormControlLabel
            control={<Switch size="small" checked={!!cfg.hidden} onChange={onToggleHidden} />}
            label={<Typography variant="caption" color="text.secondary">{t("cardLayout.hiddenFromDetail")}</Typography>}
            sx={{ mr: 0, ml: 0 }}
          />
        </Tooltip>
        {onToggleHiddenInFilters && (
          <Tooltip title={t("cardLayout.hiddenFromFiltersTooltip")} describeChild>
            <FormControlLabel
              control={<Switch size="small" checked={!!hiddenInFilters} onChange={onToggleHiddenInFilters} />}
              label={<Typography variant="caption" color="text.secondary">{t("cardLayout.hiddenFromFilters")}</Typography>}
              sx={{ mr: 0, ml: 0 }}
            />
          </Tooltip>
        )}
        {onDelete && (deleteBlock ? (
          <Tooltip title={t(DELETE_BLOCK_KEYS[deleteBlock])}>
            <span>
              <IconButton size="small" disabled aria-label={t(DELETE_BLOCK_KEYS[deleteBlock])}>
                <MaterialSymbol icon="delete" size={18} color={STATUS_COLORS.neutral} />
              </IconButton>
            </span>
          </Tooltip>
        ) : (
          <Tooltip title={t("cardLayout.deleteSection")}>
            <IconButton size="small" onClick={onDelete}>
              <MaterialSymbol icon="delete" size={18} color={STATUS_COLORS.neutral} />
            </IconButton>
          </Tooltip>
        ))}
        {canExpand && (
          <IconButton size="small" onClick={onToggleExpand}>
            <MaterialSymbol icon={expanded ? "expand_less" : "expand_more"} size={20} />
          </IconButton>
        )}
      </Box>
      {note && (
        <Typography
          variant="caption"
          color="text.secondary"
          component="div"
          sx={{ px: 1.5, pb: 0.75, mt: -0.25 }}
        >
          {note}
        </Typography>
      )}
      {expanded && !cfg.hidden && children}
    </Box>
  );
}

// ── Main CardLayoutEditor ────────────────────────────────────────

interface CardLayoutEditorProps {
  cardType: CardType;
  onRefresh: () => void;
  openAddField: (si: number) => void;
  openEditField: (si: number, fi: number) => void;
  promptDeleteField: (si: number, fi: number) => void;
  promptDeleteSection?: (si: number) => void;
  calculatedFieldKeys: string[];
}

export default function CardLayoutEditor({
  cardType, onRefresh, openAddField, openEditField, promptDeleteField, promptDeleteSection, calculatedFieldKeys,
}: CardLayoutEditorProps) {
  const { t } = useTranslation(["admin", "common"]);
  const secCfg = (cardType.section_config || {}) as Record<string, SectionConfig> & { __order?: string[]; __dataQuality?: Record<string, number> };
  const dqConfig = secCfg.__dataQuality || {};
  const customSections = customSectionsOf(cardType.fields_schema);
  // The same order card detail renders (buildSectionOrder), so the editor
  // never lists the sections in an order the card does not show.
  const sectionOrder = buildSectionOrder(secCfg, customSections.length, {
    hierarchy: !!cardType.has_hierarchy,
    successors: !!cardType.has_successors,
  });

  const [expandedSections, setExpandedSections] = useState<Set<string>>(() => {
    const initial = new Set<string>();
    initial.add("description");
    customSections.forEach((_, i) => initial.add(`custom:${i}`));
    return initial;
  });
  const [addSectionOpen, setAddSectionOpen] = useState(false);
  const [newSectionName, setNewSectionName] = useState("");

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const toggleExpand = (key: string) => {
    setExpandedSections((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key); else next.add(key);
      return next;
    });
  };

  // A failed save is shown once, at the top of the editor, whichever section
  // or panel it came from; the next successful save clears it.
  const [saveError, setSaveError] = useState(false);
  const reportSaveError = useCallback(() => setSaveError(true), []);
  const refreshAfterSave = useCallback(() => {
    setSaveError(false);
    onRefresh();
  }, [onRefresh]);

  // One save at a time (see LayoutSaveContext). The ref is the guard, since a
  // second change can land before the re-render; the flag is cleared before
  // the caller's callback runs, so a refresh never sees the editor still busy.
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const saveLayout = useCallback<typeof patchLayout>(async (typeKey, body, refresh, fail) => {
    if (savingRef.current) return false;
    savingRef.current = true;
    setSaving(true);
    const settle = () => {
      savingRef.current = false;
      setSaving(false);
    };
    return patchLayout(
      typeKey,
      body,
      () => {
        settle();
        refresh();
      },
      () => {
        settle();
        fail();
      },
    );
  }, []);
  const saveState = useMemo(() => ({ save: saveLayout, saving }), [saveLayout, saving]);

  const persistSectionConfig = useCallback(async (patch: Record<string, unknown>) => {
    const updated = { ...secCfg, ...patch };
    await saveLayout(cardType.key, { section_config: updated }, refreshAfterSave, reportSaveError);
  }, [secCfg, cardType.key, refreshAfterSave, reportSaveError, saveLayout]);

  const updateSectionProp = async (sectionKey: string, prop: Partial<SectionConfig>) => {
    await persistSectionConfig({ [sectionKey]: { ...(secCfg[sectionKey] || {}), ...prop } });
  };

  // "Hidden from filters" lives on the section dict in `fields_schema` (never
  // in `section_config`, which addresses custom sections by position): set it
  // when switched off, and drop the key when switched back on.
  const descSchemaIdx = cardType.fields_schema.findIndex((s) => s.section === "__description");
  const descHasFields = descSchemaIdx >= 0 && cardType.fields_schema[descSchemaIdx].fields.length > 0;
  const toggleHiddenInFilters = async (schemaIdx: number) => {
    const schema = [...cardType.fields_schema];
    const { hideInFilters, ...rest } = schema[schemaIdx];
    schema[schemaIdx] = hideInFilters ? rest : { ...rest, hideInFilters: true };
    await saveLayout(cardType.key, { fields_schema: schema }, refreshAfterSave, reportSaveError);
  };

  const customToSchemaIdx = (customIdx: number) => {
    let count = 0;
    for (let i = 0; i < cardType.fields_schema.length; i++) {
      if (cardType.fields_schema[i].section === "__description") continue;
      if (count === customIdx) return i;
      count++;
    }
    return -1;
  };

  const handleSectionDragEnd = async (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIdx = sectionOrder.indexOf(String(active.id));
    const newIdx = sectionOrder.indexOf(String(over.id));
    if (oldIdx === -1 || newIdx === -1) return;
    const newOrder = arrayMove(sectionOrder, oldIdx, newIdx);
    await persistSectionConfig({ __order: newOrder });
  };

  const handleAddSection = async () => {
    if (!newSectionName) return;
    const schema = [...cardType.fields_schema, { section: newSectionName, fields: [] }];
    const newCustomIdx = customSections.length;
    const newOrder = [...sectionOrder, `custom:${newCustomIdx}`];
    const saved = await saveLayout(
      cardType.key,
      { fields_schema: schema, section_config: { ...secCfg, __order: newOrder } },
      refreshAfterSave,
      reportSaveError,
    );
    if (!saved) return;
    setNewSectionName("");
    setAddSectionOpen(false);
    setExpandedSections((prev) => new Set([...prev, `custom:${newCustomIdx}`]));
  };

  return (
    <LayoutSaveContext.Provider value={saveState}>
      <Box>
        <Box sx={{ display: "flex", alignItems: "center", gap: 1.5, mb: 0.5 }}>
          <Typography variant="subtitle1" fontWeight={700}>
            {t("cardLayout.title")}
          </Typography>
          {saving && (
            <Box role="status" sx={{ display: "flex", alignItems: "center", gap: 0.75 }}>
              <CircularProgress size={14} />
              <Typography variant="caption" color="text.secondary">
                {t("metamodel.typeDrawer.saving")}
              </Typography>
            </Box>
          )}
        </Box>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
          {t("cardLayout.dragSections")}
        </Typography>

        {saveError && (
          <Alert severity="error" onClose={() => setSaveError(false)} sx={{ mb: 2 }}>
            {t("metamodel.typeDrawer.failedToSave")}
          </Alert>
        )}

        {/* While a save is in flight the editor takes no pointer input, so a
            second drag or switch cannot start from the stale layout; the dim
            only sets in after a beat, so a fast save does not flicker. */}
        <Box
          aria-busy={saving}
          data-testid="card-layout-body"
          sx={saving ? { pointerEvents: "none", opacity: 0.6, transition: "opacity 150ms 300ms" } : undefined}
        >
          <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleSectionDragEnd}>
            <SortableContext items={sectionOrder} strategy={verticalListSortingStrategy}>
              {sectionOrder.map((key) => {
                const info = getSectionInfo(key, customSections, cardType);
                if (!info) return null;
                const storedCfg = key.startsWith("custom:")
                  ? (secCfg[key] || secCfg[info.label] || {})
                  : (secCfg[key] || {});
                // End of Life is on by default for Application and IT Component
                // only, so its switch shows the effective state — the rule the
                // card and every EOL report read — not the bare stored flag.
                const cfgForSection =
                  key === EOL_SECTION_KEY
                    ? { ...(typeof storedCfg === "object" ? storedCfg : {}), hidden: !typeTracksEol(cardType) }
                    : storedCfg;
                const schemaIdx = info.isCustom ? customToSchemaIdx(info.idx) : -1;
                // The custom section itself, or the Description section once it holds fields.
                const sectionIdx = schemaIdx >= 0 ? schemaIdx : key === "description" && descHasFields ? descSchemaIdx : -1;
                // Offered only where a field can be filtered on — but always while the
                // flag is set, so a stored flag can be switched back off.
                const filterSection = sectionIdx >= 0 ? cardType.fields_schema[sectionIdx] : undefined;
                const filterIdx =
                  filterSection &&
                  (filterSection.hideInFilters === true || filterSection.fields.some((f) => filterKindOf(f) !== null))
                    ? sectionIdx
                    : -1;

                return (
                  <SortableSectionItem
                    key={key} id={key} sectionKey={key} info={info} cfg={cfgForSection}
                    expanded={expandedSections.has(key)}
                    onToggleExpand={() => toggleExpand(key)}
                    // The switch means "collapsed", so a click writes the negation
                    // of the *effective* current state — which, for a section that
                    // was never configured, depends on that section's own default.
                    onToggleCollapsed={() => updateSectionProp(key, { defaultExpanded: isSectionCollapsedByDefault(cfgForSection, key) })}
                    onToggleHidden={() => updateSectionProp(key, { hidden: !cfgForSection.hidden })}
                    hiddenInFilters={filterIdx >= 0 && cardType.fields_schema[filterIdx].hideInFilters === true}
                    onToggleHiddenInFilters={filterIdx >= 0 ? () => toggleHiddenInFilters(filterIdx) : undefined}
                    onDelete={info.isCustom && promptDeleteSection && schemaIdx >= 0 ? () => promptDeleteSection(schemaIdx) : undefined}
                    dqWeight={DQ_SECTION_KEYS.has(key) ? (dqConfig[key] ?? 1) : undefined}
                    note={key === EOL_SECTION_KEY ? t("cardLayout.eolNote") : undefined}
                  >
                    {info.isCustom && info.section && schemaIdx >= 0 && (
                      <VisualFieldLayout
                        sectionIdx={schemaIdx}
                        section={info.section}
                        typeKey={cardType.key}
                        fieldsSchema={cardType.fields_schema}
                        calculatedFieldKeys={calculatedFieldKeys}
                        onRefresh={refreshAfterSave}
                        onSaveError={reportSaveError}
                        openAddField={openAddField}
                        openEditField={openEditField}
                        promptDeleteField={promptDeleteField}
                      />
                    )}
                    {key === "description" && (
                      <DescriptionFieldsPanel
                        typeKey={cardType.key}
                        fieldsSchema={cardType.fields_schema}
                        calculatedFieldKeys={calculatedFieldKeys}
                        onRefresh={refreshAfterSave}
                        onSaveError={reportSaveError}
                        openAddField={openAddField}
                        openEditField={openEditField}
                        promptDeleteField={promptDeleteField}
                      />
                    )}
                  </SortableSectionItem>
                );
              })}
            </SortableContext>
          </DndContext>

          {addSectionOpen ? (
            <Box sx={{ display: "flex", gap: 1, alignItems: "center", mt: 1 }}>
              <TextField size="small" placeholder={t("cardLayout.sectionName")} value={newSectionName} autoFocus
                onChange={(e) => setNewSectionName(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter") handleAddSection(); }}
                sx={{ flex: 1 }}
              />
              <Button size="small" variant="contained" onClick={handleAddSection} disabled={!newSectionName || saving}>
                {saving ? t("metamodel.typeDrawer.saving") : t("common:actions.add")}
              </Button>
              <IconButton size="small" onClick={() => { setAddSectionOpen(false); setNewSectionName(""); }}>
                <MaterialSymbol icon="close" size={18} />
              </IconButton>
            </Box>
          ) : (
            <Button size="small" startIcon={<MaterialSymbol icon="add" size={16} />} onClick={() => setAddSectionOpen(true)} sx={{ mt: 0.5 }}>
              {t("cardLayout.addSection")}
            </Button>
          )}
        </Box>
      </Box>
    </LayoutSaveContext.Provider>
  );
}
