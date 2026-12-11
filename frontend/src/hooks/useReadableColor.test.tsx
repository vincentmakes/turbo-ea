import { describe, it, expect } from "vitest";
import { renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { ThemeProvider } from "@mui/material/styles";
import { buildTheme } from "@/theme";
import { contrastRatio, readableTypeColor, TEXT_CONTRAST_MIN } from "@/lib/color";
import { CARD_TYPE_COLORS, surface } from "@/theme/tokens";
import { useReadableColor } from "./useReadableColor";

const NAVY = CARD_TYPE_COLORS.BusinessCapability;

function readable(mode: "light" | "dark") {
  const wrapper = ({ children }: { children: ReactNode }) => (
    <ThemeProvider theme={buildTheme(mode)}>{children}</ThemeProvider>
  );
  return renderHook(() => useReadableColor(), { wrapper });
}

/** `lighten()` answers `rgb(r, g, b)`; the contrast helper reads hex. */
function toHex(color: string): string {
  const parts = color.match(/\d+/g);
  if (color.startsWith("#") || !parts) return color;
  return `#${parts
    .slice(0, 3)
    .map((n) => Number(n).toString(16).padStart(2, "0"))
    .join("")}`;
}

describe("useReadableColor", () => {
  it("leaves a deep hue as it is on the light paper", () => {
    expect(readable("light").result.current(NAVY)).toBe(NAVY);
  });

  it("lifts a deep hue in the dark theme until it reads on the dark paper", () => {
    const lifted = readable("dark").result.current(NAVY);
    expect(lifted).toBe(readableTypeColor(NAVY, true));
    expect(lifted).not.toBe(NAVY);
    expect(contrastRatio(NAVY, surface.dark.paper)).toBeLessThan(TEXT_CONTRAST_MIN);
    expect(contrastRatio(toHex(lifted), surface.dark.paper)).toBeGreaterThanOrEqual(
      TEXT_CONTRAST_MIN,
    );
  });

  it("keeps the same function while the theme stays the same", () => {
    const hook = readable("dark");
    const first = hook.result.current;
    hook.rerender();
    expect(hook.result.current).toBe(first);
  });
});
