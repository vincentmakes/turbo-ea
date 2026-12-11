import { useCallback } from "react";
import { useTheme } from "@mui/material/styles";
import { readableTypeColor } from "@/lib/color";

/**
 * `readableTypeColor` bound to the active theme: turns a hue (a card-type
 * colour, a status or category token, a role colour) into the shade that
 * reads as TEXT, an icon or a line on the theme's paper, or on a faint tint
 * of that same hue over the paper.
 *
 * A hue tuned for white paper is often too deep for the dark one (navy at
 * 1.7:1, the brand blue at 3.6:1), so every place that writes with a hue
 * rather than filling with it goes through here. UI_GUIDELINES.md §3.18.
 */
export function useReadableColor(): (hue: string) => string {
  const isDark = useTheme().palette.mode === "dark";
  return useCallback((hue: string) => readableTypeColor(hue, isDark), [isDark]);
}
