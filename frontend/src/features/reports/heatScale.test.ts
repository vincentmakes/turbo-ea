import { afterEach, describe, expect, it, vi } from "vitest";
import { alpha } from "@mui/material/styles";
import { contrastRatio } from "@/lib/color";
import { buildTheme } from "@/theme";
import { CHART_SEQUENTIAL, RAG_COLORS, SEVERITY_COLORS, brand, surface } from "@/theme/tokens";
import { HEAT_EMPTY, heatInk, heatShade, mixHex, type HeatScale } from "./heatScale";

/** The scales are built while the module loads, so each test of them reads a fresh load. */
async function freshScales() {
  vi.resetModules();
  return import("./heatScale");
}

afterEach(() => {
  vi.resetModules();
});

const SCALES: HeatScale[] = ["amount", "risk", "better"];
/** Every 5% step of a scale, both ends included. */
const STEPS = Array.from({ length: 21 }, (_, i) => i / 20);

describe("mixHex", () => {
  it("returns either end at 0 and 1, normalised to #rrggbb", () => {
    expect(mixHex("#fff", "#d32f2f", 0)).toBe("#ffffff");
    // Each shorthand digit doubles in place: #abc is #aabbcc, not #abcabc.
    expect(mixHex("#abc", "#000", 0)).toBe("#aabbcc");
    expect(mixHex("#fff", "#d32f2f", 1)).toBe("#d32f2f");
  });

  it("mixes each channel on its own and rounds to the nearest step", () => {
    // r: 0→255, g: 16→32, b: 255→0
    expect(mixHex("#0010ff", "#ff2000", 0.5)).toBe("#801880");
    expect(mixHex("#000000", "#0a0a0a", 0.25)).toBe("#030303");
  });
});

describe("heat scales", () => {
  it("names the same three scales in each theme", async () => {
    const { HEAT_SCALES } = await freshScales();
    expect(Object.keys(HEAT_SCALES)).toEqual(["light", "dark"]);
    expect(Object.keys(HEAT_SCALES.light)).toEqual(["amount", "risk", "better"]);
    expect(Object.keys(HEAT_SCALES.dark)).toEqual(["amount", "risk", "better"]);
  });

  it("runs the light scales from the paper, or the palest blue, to the token hue", async () => {
    const { HEAT_SCALES } = await freshScales();
    expect(HEAT_SCALES.light.amount).toEqual(CHART_SEQUENTIAL.light);
    expect(HEAT_SCALES.light.risk).toEqual([surface.light.paper, SEVERITY_COLORS.critical]);
    expect(HEAT_SCALES.light.better).toEqual([surface.light.paper, RAG_COLORS.green]);
  });

  it("runs the dark scales from the dark paper, or the navy, to the same hues", async () => {
    const { HEAT_SCALES } = await freshScales();
    // The amount scale stops at the brand blue, not at the pale blue a chart
    // with no text on it ends on: white must still read on the last step.
    expect(HEAT_SCALES.dark.amount).toEqual([CHART_SEQUENTIAL.dark[0], brand.primary]);
    expect(HEAT_SCALES.dark.risk).toEqual([surface.dark.paper, SEVERITY_COLORS.critical]);
    expect(HEAT_SCALES.dark.better).toEqual([surface.dark.paper, RAG_COLORS.green]);
  });
});

describe("heatShade", () => {
  it("runs each scale from its pale end to its token deep end", () => {
    expect(heatShade("amount", 0, "light")).toBe(CHART_SEQUENTIAL.light[0]);
    expect(heatShade("amount", 1, "light")).toBe(CHART_SEQUENTIAL.light[1]);
    expect(heatShade("risk", 0, "light")).toBe("#ffffff");
    expect(heatShade("risk", 1, "light")).toBe(SEVERITY_COLORS.critical);
    expect(heatShade("better", 1, "light")).toBe(RAG_COLORS.green);
  });

  it("shades a value in between by its share of the range", () => {
    // #e3f2fd → #1976d2 at a half: (227+25)/2, (242+118)/2, (253+210)/2 rounded
    expect(heatShade("amount", 0.5, "light")).toBe("#7eb4e8");
  });

  it("shades the dark theme from its own ends", () => {
    expect(heatShade("amount", 0, "dark")).toBe(CHART_SEQUENTIAL.dark[0]);
    expect(heatShade("amount", 1, "dark")).toBe(brand.primary);
    expect(heatShade("risk", 0, "dark")).toBe(surface.dark.paper);
    expect(heatShade("risk", 1, "dark")).toBe(SEVERITY_COLORS.critical);
    expect(heatShade("better", 0, "dark")).toBe(surface.dark.paper);
    expect(heatShade("better", 1, "dark")).toBe(RAG_COLORS.green);
    // #1e3a5f → #1976d2 at a half: (30+25)/2, (58+118)/2, (95+210)/2 rounded
    expect(heatShade("amount", 0.5, "dark")).toBe("#1c5899");
  });
});

describe("HEAT_EMPTY", () => {
  it("is a faint neutral grey", () => {
    expect(HEAT_EMPTY).toBe("rgba(158, 158, 158, 0.1)");
  });
});

describe("heatInk", () => {
  const light = buildTheme("light");
  const dark = buildTheme("dark");

  it.each(["light", "dark"] as const)(
    "gives every step of every %s scale an ink that reads on it",
    (mode) => {
      const theme = mode === "light" ? light : dark;
      for (const scale of SCALES) {
        for (const ratio of STEPS) {
          const fill = heatShade(scale, ratio, mode);
          const { ink } = heatInk(fill, theme);
          expect(contrastRatio(ink, fill), `${mode} ${scale} at ${ratio}`).toBeGreaterThanOrEqual(4.5);
        }
      }
    },
  );

  it("writes white on every step of the dark scales, on a darker wash for chips", () => {
    for (const scale of SCALES) {
      for (const ratio of STEPS) {
        expect(heatInk(heatShade(scale, ratio, "dark"), dark)).toEqual({
          ink: "#ffffff",
          chip: "rgba(0, 0, 0, 0.3)",
        });
      }
    }
  });

  it("writes the soft dark ink on a pale shade, on a white wash for chips", () => {
    expect(heatInk(heatShade("amount", 0.25, "light"), light)).toEqual({
      ink: "#333333",
      chip: "rgba(255, 255, 255, 0.7)",
    });
  });

  it("leaves an empty cell to the theme: its text colour, on a wash of its paper", () => {
    // HEAT_EMPTY is a wash, so the card's paper shows through it. In the dark
    // theme a fixed dark ink there was dark on dark.
    expect(heatInk(HEAT_EMPTY, dark)).toEqual({
      ink: dark.palette.text.primary,
      chip: alpha(surface.dark.paper, 0.7),
    });
    expect(dark.palette.text.primary).toBe("#fff");
    expect(heatInk(HEAT_EMPTY, light)).toEqual({
      ink: light.palette.text.primary,
      chip: alpha(surface.light.paper, 0.7),
    });
  });
});
