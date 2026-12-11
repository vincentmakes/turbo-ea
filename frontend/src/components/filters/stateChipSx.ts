import { useCallback } from "react";
import { useTheme } from "@mui/material/styles";
import { isHexColor, readableTypeColor } from "@/lib/color";

/**
 * The look of a filter-sidebar state chip (UI_GUIDELINES.md §3.11): filled
 * with its hue when selected, outlined and WRITTEN in the hue otherwise.
 *
 * Written in the hue means the hue is text on the sidebar's paper, so it goes
 * through `readableTypeColor`: a token tuned for white paper (the brand blue,
 * the lifecycle green) is lifted in the dark theme, where it would sit under
 * 4.5:1 (§3.18). A palette key such as `"grey.600"` is not a hue that can be
 * lifted; the dark theme writes it in the secondary text colour instead.
 */
export function stateChipSx(hue: string, selected: boolean, isDark: boolean) {
  if (selected) return { bgcolor: hue, color: "common.white", borderColor: hue };
  const ink = isHexColor(hue) ? readableTypeColor(hue, isDark) : isDark ? "text.secondary" : hue;
  return { borderColor: ink, color: ink };
}

/** `stateChipSx` bound to the active theme: `chipSx(hue, selected)`. */
export function useStateChipSx(): (hue: string, selected: boolean) => ReturnType<typeof stateChipSx> {
  const isDark = useTheme().palette.mode === "dark";
  return useCallback((hue: string, selected: boolean) => stateChipSx(hue, selected, isDark), [isDark]);
}
