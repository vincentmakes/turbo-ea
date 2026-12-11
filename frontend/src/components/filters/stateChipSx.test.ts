import { createElement, type ReactNode } from "react";
import { describe, it, expect } from "vitest";
import { renderHook } from "@testing-library/react";
import { ThemeProvider } from "@mui/material/styles";
import { buildTheme } from "@/theme";
import { readableTypeColor } from "@/lib/color";
import { brand, STATUS_COLORS } from "@/theme/tokens";
import { stateChipSx, useStateChipSx } from "./stateChipSx";

describe("stateChipSx", () => {
  it("fills a selected chip with its hue, in both themes", () => {
    const filled = { bgcolor: brand.primary, color: "common.white", borderColor: brand.primary };
    expect(stateChipSx(brand.primary, true, false)).toEqual(filled);
    expect(stateChipSx(brand.primary, true, true)).toEqual(filled);
  });

  it("writes an unselected chip in its hue on the light paper", () => {
    expect(stateChipSx(brand.primary, false, false)).toEqual({
      borderColor: brand.primary,
      color: brand.primary,
    });
  });

  it("lifts the hue of an unselected chip in the dark theme", () => {
    const lifted = readableTypeColor(brand.primary, true);
    expect(lifted).not.toBe(brand.primary);
    expect(stateChipSx(brand.primary, false, true)).toEqual({ borderColor: lifted, color: lifted });
  });

  it("leaves a hue that already reads on the dark paper alone", () => {
    const pale = STATUS_COLORS.warning;
    expect(readableTypeColor(pale, true)).toBe(pale);
    expect(stateChipSx(pale, false, true)).toEqual({ borderColor: pale, color: pale });
  });

  it("keeps a palette key on the light paper and writes it as secondary text in the dark theme", () => {
    expect(stateChipSx("grey.600", false, false)).toEqual({
      borderColor: "grey.600",
      color: "grey.600",
    });
    expect(stateChipSx("grey.600", false, true)).toEqual({
      borderColor: "text.secondary",
      color: "text.secondary",
    });
    expect(stateChipSx("grey.600", true, true)).toEqual({
      bgcolor: "grey.600",
      color: "common.white",
      borderColor: "grey.600",
    });
  });
});

describe("useStateChipSx", () => {
  const chipSx = (mode: "light" | "dark") =>
    renderHook(() => useStateChipSx(), {
      wrapper: ({ children }: { children: ReactNode }) =>
        createElement(ThemeProvider, { theme: buildTheme(mode) }, children),
    });

  it("answers the light look under the light theme", () => {
    const sx = chipSx("light").result.current;
    expect(sx(brand.primary, false)).toEqual(stateChipSx(brand.primary, false, false));
    expect(sx(brand.primary, true)).toEqual(stateChipSx(brand.primary, true, false));
  });

  it("answers the dark look under the dark theme", () => {
    const sx = chipSx("dark").result.current;
    expect(sx(brand.primary, false)).toEqual(stateChipSx(brand.primary, false, true));
    expect(sx(brand.primary, false)).not.toEqual(stateChipSx(brand.primary, false, false));
  });

  it("keeps the same function while the theme stays the same", () => {
    const hook = chipSx("dark");
    const first = hook.result.current;
    hook.rerender();
    expect(hook.result.current).toBe(first);
  });
});
