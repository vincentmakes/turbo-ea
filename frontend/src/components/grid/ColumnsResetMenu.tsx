/**
 * The Columns tab's **Reset** control, shared by every grid's filter sidebar
 * (#1514). It looks like the sidebar's own Reset text button and takes no more
 * room, but opens a small menu with two named choices — **Reset columns** (the
 * visible-column set) and **Reset widths** (every column the user sized) — so
 * the caption row `[N columns shown] … [Reset] [Clear all]` lays out exactly
 * as before. The trigger is rendered while either choice has something to
 * reset; a choice with nothing to reset is listed disabled, so the menu always
 * reads the same two names.
 *
 * Leaf module (MUI + `MaterialSymbol` + react-i18next only): the extension
 * host imports it statically.
 */
import { useId, useState, type ReactNode } from "react";
import Button from "@mui/material/Button";
import Menu from "@mui/material/Menu";
import MenuItem from "@mui/material/MenuItem";
import type { SxProps, Theme } from "@mui/material/styles";
import { useTranslation } from "react-i18next";
import MaterialSymbol from "@/components/MaterialSymbol";

export interface ColumnsResetMenuProps {
  /** The trigger's label: the sidebar's own Reset string. */
  label: ReactNode;
  /** Whether the visible-column set differs from the default (the sidebar's old Reset rule). */
  canResetColumns: boolean;
  /** Puts the visible columns back to the default. */
  onResetColumns?: () => void;
  /** Whether any column width is stored (`useColumnWidths().hasCustomWidths`). */
  hasCustomWidths: boolean;
  /** Drops every stored width (`useColumnWidths().resetWidths`, or the page's own clear). */
  onResetWidths?: () => void;
  /** Size of the leading `restart_alt` glyph; omit for a text-only trigger. */
  iconSize?: number;
  /** Button variant of the trigger (default `text`). */
  variant?: "text" | "outlined";
  fullWidth?: boolean;
  /** The sidebar's existing Reset button styles, passed through unchanged. */
  sx?: SxProps<Theme>;
}

export default function ColumnsResetMenu({
  label,
  canResetColumns,
  onResetColumns,
  hasCustomWidths,
  onResetWidths,
  iconSize,
  variant = "text",
  fullWidth,
  sx,
}: ColumnsResetMenuProps) {
  const { t } = useTranslation("common");
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const baseId = useId();
  const columnsEnabled = canResetColumns && !!onResetColumns;
  const widthsEnabled = hasCustomWidths && !!onResetWidths;
  if (!columnsEnabled && !widthsEnabled) return null;

  const open = anchor !== null;
  const buttonId = `${baseId}-button`;
  const menuId = `${baseId}-menu`;
  // A disabled item still receives a synthetic click; only an enabled one runs.
  const choose = (run: (() => void) | undefined) => {
    if (!run) return;
    setAnchor(null);
    run();
  };

  return (
    <>
      <Button
        id={buttonId}
        size="small"
        variant={variant}
        fullWidth={fullWidth}
        data-testid="columns-reset-menu-button"
        aria-haspopup="menu"
        aria-expanded={open ? "true" : "false"}
        aria-controls={open ? menuId : undefined}
        onClick={(e) => setAnchor(e.currentTarget)}
        startIcon={
          iconSize !== undefined ? <MaterialSymbol icon="restart_alt" size={iconSize} /> : undefined
        }
        sx={sx}
      >
        {label}
      </Button>
      <Menu
        anchorEl={anchor}
        open={open}
        onClose={() => setAnchor(null)}
        slotProps={{ list: { id: menuId, "aria-labelledby": buttonId } }}
      >
        <MenuItem
          dense
          data-testid="reset-columns"
          disabled={!columnsEnabled}
          onClick={() => choose(columnsEnabled ? onResetColumns : undefined)}
        >
          {t("grid.resetColumns")}
        </MenuItem>
        <MenuItem
          dense
          data-testid="reset-column-widths"
          disabled={!widthsEnabled}
          onClick={() => choose(widthsEnabled ? onResetWidths : undefined)}
        >
          {t("grid.resetWidths")}
        </MenuItem>
      </Menu>
    </>
  );
}
