/**
 * The AG Grid internals our grid customizations hang off, checked against the
 * installed package.
 *
 * Column freeze, the sticky group bars and drag-fill are Community
 * re-implementations of Enterprise features. They reach for class names and
 * private `--ag-internal-*` properties AG Grid owes nobody, and a major that
 * renames one breaks them without an error: a selector matches nothing, a
 * `var()` falls back. This is the cheap first alarm on a bump. It cannot say
 * that a name which stayed still means the same thing: the browser suite
 * measures that.
 */
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { readFileSync } from "node:fs";
import { expect } from "vitest";
import { describeSourceScan, itSourceScan } from "@/test/sourceScan";
import {
  HEADER_FILTER_BUTTON,
  LEFT_DIVIDER_CELL,
  PINNED_LEFT_HEADER,
  PINNED_LEFT_ROW_CELLS,
  PINNED_RIGHT_HEADER,
  PINNED_RIGHT_ROW_CELLS,
  PINNED_SECTION_WRAPPER,
  RIGHT_DIVIDER_CELL,
} from "./useColumnFreeze";
import { STICKY_BAR_TOP, STICKY_BAR_WIDTH, STICKY_HOST_PARENT } from "./useRowGrouping";
import {
  GRID_TOP_ROWS_SELECTOR,
  GRID_VIEWPORT_SELECTOR,
  PINNED_LEFT_SECTION,
  PINNED_RIGHT_SECTION,
  SCROLLING_CELLS_SELECTOR,
} from "./dragFill";

/** The code the app bundles: AG Grid's own ES module, its CSS inside it. */
function agGridSource(): string {
  const dist = dirname(createRequire(import.meta.url).resolve("ag-grid-community"));
  return readFileSync(join(dist, "main.esm.mjs"), "utf8");
}

/** Whole names only: `ag-row` must not be satisfied by `ag-row-hover`. */
const mentions = (source: string, name: string) =>
  new RegExp(`(?<!\\w)${name}(?![\\w-])`).test(source);

const classes = (selector: string) => selector.match(/ag-[\w-]+/g) ?? [];

describeSourceScan("AG Grid internals the grid customizations depend on", () => {
  const source = agGridSource();
  const users: Record<string, string[]> = {
    "column freeze (useColumnFreeze.ts): the pins and the pinned divider": [
      ...classes(PINNED_LEFT_HEADER),
      ...classes(PINNED_RIGHT_HEADER),
      ...classes(PINNED_LEFT_ROW_CELLS),
      ...classes(PINNED_RIGHT_ROW_CELLS),
      ...classes(PINNED_SECTION_WRAPPER),
      ...classes(HEADER_FILTER_BUTTON),
      ...classes(LEFT_DIVIDER_CELL),
      ...classes(RIGHT_DIVIDER_CELL),
      "ag-Grid-SelectionColumn",
    ],
    "the sticky group bars (useRowGrouping.tsx): where a bar is hosted, pins and how wide it is": [
      ...classes(STICKY_HOST_PARENT),
      ...classes(STICKY_BAR_TOP),
      ...classes(STICKY_BAR_WIDTH),
      "ag-full-width-row",
      "ag-layout-auto-height",
    ],
    "drag-fill (dragFill.ts): the visible body, auto-scroll and finding a cell": [
      ...classes(GRID_VIEWPORT_SELECTOR),
      ...classes(GRID_TOP_ROWS_SELECTOR),
      ...classes(PINNED_LEFT_SECTION),
      ...classes(PINNED_RIGHT_SECTION),
      ...classes(SCROLLING_CELLS_SELECTOR),
      "row-index",
      "col-id",
    ],
    "tooltips (lib/agGridSetup.ts): their width and line breaks": [
      "ag-tooltip",
      "ag-internal-tooltip-max-width",
    ],
  };

  for (const [user, names] of Object.entries(users)) {
    itSourceScan(user, () => {
      expect(names.length).toBeGreaterThan(1);
      expect(
        names.filter((name) => !mentions(source, name)),
        `The installed ag-grid-community no longer contains these names. Re-verify in a real browser, left to right and right to left: ${user}`,
      ).toEqual([]);
    });
  }

  itSourceScan("reads the private variables out of the sticky bar's own styles", () => {
    // Pins the extraction: a regex that stopped matching would check nothing.
    expect([...classes(STICKY_BAR_TOP), ...classes(STICKY_BAR_WIDTH)]).toEqual([
      "ag-internal-header-rows-height",
      "ag-internal-top-rows-height",
      "ag-internal-grid-viewport-width",
    ]);
  });
});
