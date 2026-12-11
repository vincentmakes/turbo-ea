/**
 * The palette `buildTheme` hands MUI, per theme. Field labels are covered by
 * `staticLabels.test.tsx`.
 */
import { describe, expect, it } from "vitest";
import { contrastRatio } from "@/lib/color";
import { buildTheme } from "./index";
import { STATUS_COLORS, brand, surface } from "./tokens";

describe("buildTheme primary", () => {
  it("is the brand blue in the light theme, with white on it", () => {
    const { palette } = buildTheme("light");
    expect(palette.mode).toBe("light");
    expect(palette.primary.main).toBe(brand.primary);
    expect(palette.primary.contrastText).toBe("#fff");
  });

  it("is the lighter brand blue in the dark theme, so blue text reads on the dark paper", () => {
    const { palette } = buildTheme("dark");
    expect(palette.mode).toBe("dark");
    expect(palette.primary.main).toBe(brand.primaryLight);
    // The brand blue itself is 3.6:1 on the dark paper: below what text needs.
    expect(contrastRatio(brand.primary, surface.dark.paper)).toBeLessThan(4.5);
    expect(contrastRatio(palette.primary.main, surface.dark.paper)).toBeGreaterThan(7);
    expect(contrastRatio(palette.primary.main, surface.dark.default)).toBeGreaterThan(7);
  });

  it("puts dark text, not white, on a primary fill in the dark theme", () => {
    // Why a primary fill takes `primary.contrastText` and never a fixed white:
    // white on the light blue is 1.75:1.
    const { palette } = buildTheme("dark");
    expect(palette.primary.contrastText).toBe("rgba(0, 0, 0, 0.87)");
    expect(contrastRatio("#ffffff", palette.primary.main)).toBeLessThan(2);
  });
});

describe("buildTheme surfaces and status hues", () => {
  it.each(["light", "dark"] as const)("takes the %s surfaces from the tokens", (mode) => {
    expect(buildTheme(mode).palette.background).toMatchObject(surface[mode]);
  });

  it.each(["light", "dark"] as const)("keeps the status hues in the %s theme", (mode) => {
    const { palette } = buildTheme(mode);
    expect(palette.success.main).toBe(STATUS_COLORS.success);
    expect(palette.warning.main).toBe(STATUS_COLORS.warning);
    expect(palette.error.main).toBe(STATUS_COLORS.error);
    expect(palette.info.main).toBe(STATUS_COLORS.info);
  });

  it("passes the writing direction through", () => {
    expect(buildTheme("light").direction).toBe("ltr");
    expect(buildTheme("light", "rtl").direction).toBe("rtl");
  });
});
