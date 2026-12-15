import { useTranslation } from "react-i18next";
import Box from "@mui/material/Box";
import Chip from "@mui/material/Chip";
import IconButton from "@mui/material/IconButton";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import { alpha, type Theme } from "@mui/material/styles";
import type { FieldDef } from "@/types";
import { useFieldLabel } from "@/hooks/useResolveLabel";
import MaterialSymbol from "@/components/MaterialSymbol";
import { FIELD_TYPE_COLORS, brand } from "@/theme/tokens";
import { WeightBadge } from "./metamodel/ImportanceSlider";

/** The wash of a dragged row: the theme's primary, so it shows in both themes. */
const dragWash = (theme: Theme) => alpha(theme.palette.primary.main, 0.08);

function fieldTypeColor(type: string): string {
  const map: Record<string, string> = FIELD_TYPE_COLORS;
  return map[type] || FIELD_TYPE_COLORS.other;
}

export interface FieldCardProps {
  field: FieldDef;
  isCalc?: boolean;
  /** A built-in row: its label is shown as given, and it offers no move or
   * delete — only an edit, when `onEdit` is passed. */
  isProtected?: boolean;
  onEdit?: () => void;
  /** The edit button's accessible name (a custom field's button has none). */
  editLabel?: string;
  editDisabled?: boolean;
  onDelete?: () => void;
  onMove?: (e: React.MouseEvent<HTMLElement>) => void;
  isDragging?: boolean;
  /** Off where the row's weight is set elsewhere (the weight badge is left out). */
  showWeight?: boolean;
}

/**
 * One field row of the card layout editor — a custom field, or a built-in
 * attribute shown in the same box. Its actions appear on hover, and whenever
 * one of them has keyboard focus, so they are reachable without a pointer.
 */
export default function FieldCard({
  field,
  isCalc,
  isProtected,
  onEdit,
  editLabel,
  editDisabled,
  onDelete,
  onMove,
  isDragging,
  showWeight = true,
}: FieldCardProps) {
  const { t } = useTranslation(["admin"]);
  const fieldLabel = useFieldLabel();
  const hasActions = isProtected ? !!onEdit : !!(onEdit || onDelete || onMove);
  return (
    <Box
      sx={{
        display: "flex", alignItems: "center", gap: 0.75,
        px: 1.25, py: 0.75,
        bgcolor: isDragging ? dragWash : "background.paper",
        border: 1, borderColor: isDragging ? "primary.main" : "divider",
        borderRadius: 1,
        "&:hover .field-actions, &:focus-within .field-actions": { opacity: 1 },
        "@media (hover: none)": { "& .field-actions": { opacity: 1 } },
      }}
    >
      {field.required && (
        <Box sx={{ width: 7, height: 7, borderRadius: "50%", bgcolor: brand.primary, flexShrink: 0 }} />
      )}
      <Typography variant="body2" fontWeight={500} sx={{ flex: 1 }} noWrap>
        {isProtected ? field.label : fieldLabel(field)}
        {isCalc && <Chip component="span" size="small" label="calc" color="info" sx={{ ml: 0.5, height: 16, fontSize: "0.6rem" }} />}
      </Typography>
      {showWeight && <WeightBadge weight={field.weight} />}
      <Chip size="small" label={field.type.replace("_", " ")} sx={{ bgcolor: fieldTypeColor(field.type), color: "common.white", height: 18, fontSize: "0.6rem" }} />
      {hasActions && (
        <Box className="field-actions" sx={{ display: "flex", gap: 0.25, opacity: 0, transition: "opacity 0.15s" }}>
          {!isProtected && onMove && (
            <Tooltip title={t("cardLayout.moveFieldTooltip")}>
              <IconButton size="small" onClick={onMove} sx={{ p: 0.25 }}><MaterialSymbol icon="drive_file_move" size={16} /></IconButton>
            </Tooltip>
          )}
          {onEdit && (
            <IconButton size="small" onClick={onEdit} disabled={editDisabled} aria-label={editLabel} sx={{ p: 0.25 }}>
              <MaterialSymbol icon="edit" size={16} />
            </IconButton>
          )}
          {!isProtected && onDelete && (field.ext_protected ? (
            <Tooltip title={t("cardLayout.extensionOwned")}>
              <span><IconButton size="small" disabled aria-label={t("cardLayout.extensionOwned")} sx={{ p: 0.25 }}><MaterialSymbol icon="delete" size={16} /></IconButton></span>
            </Tooltip>
          ) : <IconButton size="small" onClick={onDelete} sx={{ p: 0.25 }}><MaterialSymbol icon="delete" size={16} /></IconButton>)}
        </Box>
      )}
    </Box>
  );
}
