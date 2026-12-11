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
import type { SxProps, Theme } from "@mui/material/styles";
import { useTranslation } from "react-i18next";
import MaterialSymbol from "@/components/MaterialSymbol";

export interface ResetWidthsButtonProps {
  /** Whether any custom width is stored (`useColumnWidths().hasCustomWidths`). */
  show: boolean;
  /** Drops every stored width (`useColumnWidths().resetWidths`, or the page's own clear). */
  onReset: () => void;
}

// No taller than the caption row's text buttons. IconButton never shrinks on
// its own (`flex: 0 0 auto`), so a crowded row cannot squeeze it.
const BUTTON_SX = { p: 0.5 } as const;

// In a sidebar's caption row — `[count text] … [Reset]`, a flex row spread
// with `space-between` — the auto start margin takes the free space, so the
// icon sits at the row's end, right before Reset (which follows `gap` apart),
// and the Reset markup needs no wrapper. The RTL stylis plugin flips both.
const CAPTION_SX = { ...BUTTON_SX, ml: "auto", "& + *": { ml: 0.5 } } as const;

function ResetWidthsIconButton({
  show,
  onReset,
  sx,
}: ResetWidthsButtonProps & { sx: SxProps<Theme> }) {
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
        sx={sx}
      >
        <MaterialSymbol icon="fit_width" size={14} />
      </IconButton>
    </Tooltip>
  );
}

export default function ResetWidthsButton(props: ResetWidthsButtonProps) {
  return <ResetWidthsIconButton {...props} sx={BUTTON_SX} />;
}

/**
 * `ResetWidthsButton` placed as a direct child of a filter sidebar's Columns
 * caption row (a `display: flex` row), right before that row's Reset: it
 * pushes itself to the row's end and keeps Reset `gap: 0.5` away.
 */
export function CaptionResetWidthsButton(props: ResetWidthsButtonProps) {
  return <ResetWidthsIconButton {...props} sx={CAPTION_SX} />;
}
