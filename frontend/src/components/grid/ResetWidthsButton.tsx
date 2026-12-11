/**
 * The Columns tab's **Reset widths** control, shared by every grid's filter
 * sidebar (#1514): an icon button with a tooltip, so it fits the caption row
 * beside Reset without crowding it. It puts every column the user sized back
 * to its column def — wire `onReset` to `useColumnWidths().resetWidths` (or,
 * where the page owns the widths pref, to the page clearing its own widths
 * map: the decisions grid) and `show` to `hasCustomWidths`, so it is there
 * only while a width is customised. Place it before the row's Reset.
 */
import IconButton from "@mui/material/IconButton";
import Tooltip from "@mui/material/Tooltip";
import { useTranslation } from "react-i18next";
import MaterialSymbol from "@/components/MaterialSymbol";

export interface ResetWidthsButtonProps {
  /** Whether any custom width is stored (`useColumnWidths().hasCustomWidths`). */
  show: boolean;
  /** Drops every stored width (`useColumnWidths().resetWidths`, or the page's own clear). */
  onReset: () => void;
}

export default function ResetWidthsButton({ show, onReset }: ResetWidthsButtonProps) {
  const { t } = useTranslation("common");
  if (!show) return null;
  const label = t("grid.resetWidths");
  return (
    <Tooltip title={label}>
      <IconButton
        size="small"
        data-testid="reset-column-widths"
        aria-label={label}
        onClick={onReset}
        // Never squeezed by the caption row, and no taller than its text buttons.
        sx={{ flexShrink: 0, p: 0.5 }}
      >
        <MaterialSymbol icon="fit_width" size={14} />
      </IconButton>
    </Tooltip>
  );
}
