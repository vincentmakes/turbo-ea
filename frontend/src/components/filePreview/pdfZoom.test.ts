import { describe, expect, it } from "vitest";

import {
  MAX_OPENING_SCALE,
  MAX_PDF_SCALE,
  MIN_PDF_SCALE,
  PAGE_GUTTER,
  PDF_ZOOM_STEP,
  clampScale,
  fitWidthScale,
  openingScale,
} from "./pdfZoom";

describe("PDF zoom limits", () => {
  it("are 25% to 400% in steps of a quarter, opening at no more than 150%", () => {
    expect(MIN_PDF_SCALE).toBe(0.25);
    expect(MAX_PDF_SCALE).toBe(4);
    expect(PDF_ZOOM_STEP).toBe(1.25);
    expect(MAX_OPENING_SCALE).toBe(1.5);
    expect(PAGE_GUTTER).toBe(16);
  });
});

describe("clampScale", () => {
  it("leaves a scale inside the limits alone", () => {
    expect(clampScale(1)).toBe(1);
    expect(clampScale(0.25)).toBe(0.25);
    expect(clampScale(4)).toBe(4);
  });

  it("holds a scale at the nearest limit", () => {
    expect(clampScale(0.1)).toBe(0.25);
    expect(clampScale(9)).toBe(4);
  });
});

describe("fitWidthScale", () => {
  it("fills the container less a gutter on each side", () => {
    // 632 - 2 * 16 = 600 of room for a 300-wide page.
    expect(fitWidthScale(632, 300)).toBe(2);
    expect(fitWidthScale(332, 600)).toBe(0.5);
  });

  it("stays inside the zoom limits", () => {
    expect(fitWidthScale(10_032, 100)).toBe(4);
    expect(fitWidthScale(42, 1000)).toBe(0.25);
  });

  it("is 1 when there is no room to measure yet", () => {
    expect(fitWidthScale(0, 600)).toBe(1);
    expect(fitWidthScale(32, 600)).toBe(1);
    expect(fitWidthScale(31, 600)).toBe(1);
  });

  it("fits a container one pixel wider than its gutters", () => {
    expect(fitWidthScale(33, 2)).toBe(0.5);
  });

  it("is 1 for a page with no width", () => {
    expect(fitWidthScale(632, 0)).toBe(1);
    expect(fitWidthScale(632, -5)).toBe(1);
  });
});

describe("openingScale", () => {
  it("fits a wide page to the container", () => {
    expect(openingScale(632, 1200)).toBe(0.5);
  });

  it("does not blow a page up past 150%", () => {
    expect(openingScale(1232, 600)).toBe(1.5);
    expect(openingScale(932, 600)).toBe(1.5);
  });

  it("is the fit scale just under the cap", () => {
    expect(openingScale(632, 500)).toBe(1.2);
  });
});
