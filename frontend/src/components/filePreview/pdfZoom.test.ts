import { describe, expect, it } from "vitest";

import {
  MAX_CANVAS_PIXELS,
  MAX_CANVAS_SIDE,
  MAX_OPENING_SCALE,
  MAX_PDF_SCALE,
  MAX_PIXEL_RATIO,
  MIN_PDF_SCALE,
  PAGE_GUTTER,
  PDF_ZOOM_STEP,
  backingRatio,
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

describe("backingRatio", () => {
  it("has the limits browsers hold a canvas to", () => {
    expect(MAX_PIXEL_RATIO).toBe(2);
    expect(MAX_CANVAS_PIXELS).toBe(16_000_000);
    expect(MAX_CANVAS_SIDE).toBe(16_000);
  });

  it("is the device's ratio for an ordinary page, up to 2", () => {
    expect(backingRatio(600, 800, 1)).toBe(1);
    expect(backingRatio(600, 800, 1.5)).toBe(1.5);
    expect(backingRatio(600, 800, 2)).toBe(2);
    expect(backingRatio(600, 800, 3)).toBe(2);
  });

  it("is 1 when the device gives no usable ratio", () => {
    expect(backingRatio(600, 800, 0)).toBe(1);
    expect(backingRatio(600, 800, -2)).toBe(1);
    expect(backingRatio(600, 800, Number.NaN)).toBe(1);
  });

  it("drops below the device's ratio so the canvas holds at most 16 million pixels", () => {
    // 4000 x 4000 CSS pixels is the budget at a ratio of exactly 1.
    expect(backingRatio(4000, 4000, 2)).toBe(1);
    expect(backingRatio(4000, 4000, 1)).toBe(1);
    // An A1 drawing at 400%: 257 million pixels at the device's ratio.
    const ratio = backingRatio(6736, 9536, 2);
    expect(ratio).toBeCloseTo(0.4991, 4);
    expect(6736 * ratio * 9536 * ratio).toBeCloseTo(MAX_CANVAS_PIXELS, 0);
    // Even a ratio of 1 can be too much.
    expect(backingRatio(8000, 8000, 1)).toBe(0.5);
  });

  it("keeps the longest side within 16,000 pixels", () => {
    // A long strip: few pixels in all, but 20,000 of them in a row.
    expect(backingRatio(100, 20_000, 2)).toBe(0.8);
    expect(backingRatio(20_000, 100, 2)).toBe(0.8);
    expect(backingRatio(100, 8000, 2)).toBe(2);
  });

  it("is the device's ratio for a page with no size", () => {
    expect(backingRatio(0, 800, 2)).toBe(2);
    expect(backingRatio(600, 0, 1.5)).toBe(1.5);
    expect(backingRatio(-1, 800, 2)).toBe(2);
    expect(backingRatio(600, -1, 2)).toBe(2);
  });
});
