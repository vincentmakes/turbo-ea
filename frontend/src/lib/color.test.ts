import { describe, it, expect } from "vitest";
import { buildTheme } from "@/theme";
import {
  TEXT_CONTRAST_MIN,
  contrastRatio,
  inkOn,
  isHexColor,
  paletteInk,
  readableTextColor,
  readableTypeColor,
  relativeLuminance,
  tint,
  washOn,
} from "./color";

describe("isHexColor", () => {
  it("accepts 6-digit hex colors", () => {
    expect(isHexColor("#1a2b3c")).toBe(true);
    expect(isHexColor("#FFFFFF")).toBe(true);
    expect(isHexColor("#1a1a2e")).toBe(true);
  });

  it("rejects everything else", () => {
    expect(isHexColor("#12345")).toBe(false);
    expect(isHexColor("#1234567")).toBe(false);
    expect(isHexColor("1a2b3c")).toBe(false);
    expect(isHexColor("#12345g")).toBe(false);
    expect(isHexColor("red")).toBe(false);
    expect(isHexColor("")).toBe(false);
    expect(isHexColor(null)).toBe(false);
    expect(isHexColor(undefined)).toBe(false);
    expect(isHexColor(123)).toBe(false);
  });
});

describe("contrastRatio", () => {
  it("returns 21 for black on white", () => {
    expect(contrastRatio("#000000", "#ffffff")).toBeCloseTo(21, 1);
  });

  it("is symmetric", () => {
    expect(contrastRatio("#ffffff", "#000000")).toBeCloseTo(
      contrastRatio("#000000", "#ffffff"),
      5,
    );
  });

  it("returns 1 for identical colors", () => {
    expect(contrastRatio("#ffffff", "#ffffff")).toBe(1);
    expect(contrastRatio("#1a1a2e", "#1a1a2e")).toBe(1);
  });

  it("brand blue on white passes AA (~4.6)", () => {
    const ratio = contrastRatio("#1976d2", "#ffffff");
    expect(ratio).toBeGreaterThan(4.5);
    expect(ratio).toBeLessThan(5);
  });

  it("default navy navbar on white text passes AA comfortably", () => {
    expect(contrastRatio("#1a1a2e", "#ffffff")).toBeGreaterThan(10);
  });

  it("returns 1 for invalid input", () => {
    expect(contrastRatio("red", "#ffffff")).toBe(1);
    expect(contrastRatio("#ffffff", "")).toBe(1);
  });
});

describe("readableTextColor", () => {
  it("picks white text on dark type colors", () => {
    expect(readableTextColor("#003399")).toBe("#ffffff"); // BusinessCapability navy
    expect(readableTextColor("#0f7eb5")).toBe("#ffffff"); // Application blue
    expect(readableTextColor("#774fcc")).toBe("#ffffff"); // DataObject purple
  });

  it("picks black text on pale colors (ArchiMate yellows etc.)", () => {
    expect(readableTextColor("#FFFFB5")).toBe("#000000");
    expect(readableTextColor("#fde68a")).toBe("#000000");
    expect(readableTextColor("#90EE90")).toBe("#000000"); // light green
  });

  it("keeps white text on every seed default, including Provider orange", () => {
    for (const hex of ["#ffa31f", "#d29270", "#33cc58", "#02afa4", "#fe6690"]) {
      expect(readableTextColor(hex)).toBe("#ffffff");
    }
  });

  it("falls back to white for invalid input (historical default)", () => {
    expect(readableTextColor("red")).toBe("#ffffff");
    expect(readableTextColor("")).toBe("#ffffff");
  });
});

describe("inkOn", () => {
  it("asks body text for the WCAG AA ratio", () => {
    expect(TEXT_CONTRAST_MIN).toBe(4.5);
  });

  it("keeps the soft dark ink on a pale fill", () => {
    expect(inkOn("#ffffff")).toBe("#333333");
    expect(inkOn("#e3f2fd")).toBe("#333333");
    // Provider orange: white on it is 2:1, the dark ink 6.5:1.
    expect(inkOn("#ffa31f")).toBe("#333333");
  });

  it("writes white on a deep fill", () => {
    expect(inkOn("#1976d2")).toBe("#ffffff");
    expect(inkOn("#1e1e1e")).toBe("#ffffff");
    expect(inkOn("#d32f2f")).toBe("#ffffff");
  });

  it("prefers white as soon as it reaches the ratio, even where black contrasts a little more", () => {
    // On #767676 white is 4.54:1 and black 4.62:1.
    expect(contrastRatio("#000000", "#767676")).toBeGreaterThan(contrastRatio("#ffffff", "#767676"));
    expect(inkOn("#767676")).toBe("#ffffff");
  });

  it("falls back to black on a mid-tone where neither the soft ink nor white reads", () => {
    // 85% up the light heat scale: soft dark 3.4:1, white 3.7:1, black 5.7:1.
    expect(contrastRatio("#333333", "#3789d8")).toBeLessThan(4.5);
    expect(contrastRatio("#ffffff", "#3789d8")).toBeLessThan(4.5);
    expect(inkOn("#3789d8")).toBe("#000000");
  });

  it("reaches the ratio on every grey from black to white", () => {
    for (let v = 0; v <= 255; v += 1) {
      const fill = `#${v.toString(16).padStart(2, "0").repeat(3)}`;
      expect(contrastRatio(inkOn(fill), fill), fill).toBeGreaterThanOrEqual(TEXT_CONTRAST_MIN);
    }
  });

  it("leaves a translucent wash to the surface under it", () => {
    // A wash has no colour of its own: the paper shows through, so its text is
    // the theme's, whichever theme that is.
    expect(inkOn("rgba(158, 158, 158, 0.1)")).toBe("inherit");
    expect(inkOn("transparent")).toBe("inherit");
    expect(inkOn("")).toBe("inherit");
  });
});

describe("washOn", () => {
  it("lightens a fill under dark ink and darkens one under white ink", () => {
    expect(washOn("#e3f2fd")).toBe("rgba(255, 255, 255, 0.7)");
    expect(washOn("#3789d8")).toBe("rgba(255, 255, 255, 0.7)");
    expect(washOn("#1976d2")).toBe("rgba(0, 0, 0, 0.3)");
  });

  it("has no wash for a fill with no colour of its own", () => {
    expect(washOn("rgba(158, 158, 158, 0.1)")).toBeUndefined();
    expect(washOn("")).toBeUndefined();
  });
});

describe("readableTypeColor", () => {
  it("lightens dark colors in dark mode", () => {
    expect(readableTypeColor("#003399", true)).not.toBe("#003399");
  });

  it("passes pale colors through untouched in dark mode (no washout)", () => {
    expect(readableTypeColor("#fde68a", true)).toBe("#fde68a");
    expect(readableTypeColor("#FFFFB5", true)).toBe("#FFFFB5");
  });

  it("passes the default palette through untouched in light mode", () => {
    for (const hex of ["#003399", "#0f7eb5", "#ffa31f", "#33cc58"]) {
      expect(readableTypeColor(hex, false)).toBe(hex);
    }
  });

  it("darkens near-white colors in light mode so accents stay visible", () => {
    expect(readableTypeColor("#FFFFB5", false)).not.toBe("#FFFFB5");
  });

  it("returns invalid input unchanged", () => {
    expect(readableTypeColor("red", true)).toBe("red");
    expect(readableTypeColor("", false)).toBe("");
  });
});

describe("relativeLuminance", () => {
  it("orders black < mid < white", () => {
    const black = relativeLuminance("#000000");
    const mid = relativeLuminance("#808080");
    const white = relativeLuminance("#ffffff");
    expect(black).toBe(0);
    expect(white).toBeCloseTo(1, 5);
    expect(mid).toBeGreaterThan(black);
    expect(mid).toBeLessThan(white);
  });
});

describe("tint", () => {
  it("washes a colour toward white without reaching it", () => {
    // The plate behind a card logo is this wash of the card's own colour: a
    // pure white rectangle on a coloured card reads as a hole punched in it.
    const washed = tint("#0f7eb5");
    expect(washed).not.toBe("#ffffff");
    expect(washed).not.toBe("#0f7eb5");
    // Every channel moves toward white, none past it.
    for (const i of [1, 3, 5]) {
      const before = parseInt("0f7eb5".slice(i - 1, i + 1), 16);
      const after = parseInt(washed.slice(i, i + 2), 16);
      expect(after).toBeGreaterThanOrEqual(before);
      expect(after).toBeLessThanOrEqual(255);
    }
  });

  it("stays light enough for a dark mark to sit on", () => {
    // Docker's and Kafka's marks are dark ink drawn for a white page; the
    // whole point of the plate is that they remain legible on any card.
    // 0.78 is the strength the card-logo plate actually uses — assert on it
    // rather than the helper's default, since darkening the plate is the
    // tweak that would quietly cost legibility.
    for (const hex of ["#0f7eb5", "#d29270", "#003399", "#028f00", "#774fcc", "#c7527d"]) {
      expect(contrastRatio(tint(hex, 0.78), "#000000")).toBeGreaterThan(12);
    }
  });

  it("honours an explicit factor", () => {
    expect(tint("#000000", 0)).toBe("#000000");
    expect(tint("#000000", 1)).toBe("#ffffff");
  });
});

describe("paletteInk", () => {
  const light = buildTheme("light");
  const dark = buildTheme("dark");
  const colours = ["primary", "secondary", "success", "error", "warning", "info"] as const;

  it("writes in the dark step on the light paper", () => {
    for (const c of colours) expect(paletteInk(c)(light)).toBe(light.palette[c].dark);
  });

  it("writes in the light step on the dark paper", () => {
    for (const c of colours) expect(paletteInk(c)(dark)).toBe(dark.palette[c].light);
  });

  it("never answers the step that sinks into the paper", () => {
    for (const c of colours) {
      expect(paletteInk(c)(dark)).not.toBe(dark.palette[c].dark);
      expect(paletteInk(c)(light)).not.toBe(light.palette[c].light);
    }
  });
});
