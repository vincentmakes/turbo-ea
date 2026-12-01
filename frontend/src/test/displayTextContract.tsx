/**
 * The display-text contract of a grid, checked on its real column defs:
 *
 *   typing what a cell SHOWS into its header filter finds the row.
 *
 * `displayColumns` makes a column's filter read its `valueFormatter`. What it
 * cannot see is the `cellRenderer`: a column whose renderer turns a key into a
 * label, with no formatter saying so, still filters on the key (the Users
 * grid's Role column did; so did Compliance's Severity). This helper renders
 * every cell of a grid's fixture rows and compares the text on screen with the
 * text the column's filter reads, so a column added tomorrow with a label only
 * in its renderer fails the grid's own test the day it is written.
 *
 * Call it once per grid, from the page test that already renders the grid on
 * `agGridStub`:
 *
 * ```ts
 * expectDisplayTextContract(gridStub.colDefs(), gridStub.rows(), {
 *   skip: { pending_setup: "an icon-only boolean; AG Grid filters it as true / false" },
 * });
 * ```
 *
 * Rules, per column that filters as text and has a renderer or a formatter:
 *   1. the filter text and the cell text say the same thing, both ways:
 *      a. every part of the filter text ("A, B" → "A" and "B") appears in the
 *         rendered cell;
 *      b. the cell shows nothing else: once every part is taken out of the
 *         cell's text, only separators and placeholders (`, ; · — – -`) may
 *         remain. A cell reading "w1 gadgets" over a filter text of "w1"
 *         fails — the user who types "gadgets" would find nothing.
 *      A column whose cell deliberately carries text its filter does not read
 *      (a status chip beside a name, buttons, an overflow "+2") is named in
 *      `decorated`, with the reason; that exempts it from 1b only.
 *   2. a cell whose filter text is blank shows nothing, or a placeholder dash;
 *   3. at least one fixture row has a value in the column — a contract nothing
 *      samples would pass for any column. Add a row, or pass `extraRows`.
 * Left out: a column with a number or date filter (its filter does not read
 * text), a column with `filter: false`, a column with no value at all (an
 * actions column: no `field`, no getter), and a column named in `skip`.
 *
 * The exemption lists stay honest: a `skip` or `decorated` key that names no
 * column of the grid is a violation, and so is a `decorated` column whose
 * sampled cells show only their filter text.
 *
 * Text is compared with its white space removed (a cell drawn as two block
 * lines has no space between them in the DOM, and the filter text has a line
 * break there), and case-sensitively: the cell shows the filter text as
 * written.
 */
import { createElement, type ComponentType } from "react";
import { render } from "@testing-library/react";
import { expect } from "vitest";

import {
  columnDisplayText,
  isBlankValue,
  rawColumnValue,
  usesTextFilter,
} from "@/components/grid/displayColumns";
import { wrapWithProviders } from "./render";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- column defs come off a grid stub, untyped
type AnyColDef = Record<string, any>;

export interface DisplayContractOptions {
  /**
   * Columns left out, by column id (or an id prefix ending in `*`), each with
   * the reason it cannot be held to the contract.
   */
  skip?: Record<string, string>;
  /**
   * Columns whose cells deliberately show text their filter does not read, by
   * column id (or an id prefix ending in `*`), each with the reason (a status
   * chip beside a name, buttons in the cell, an overflow "+2"). Exempt from
   * rule 1b only.
   */
  decorated?: Record<string, string>;
  /** Rows sampled on top of the grid's own, for columns the fixture leaves empty. */
  extraRows?: unknown[];
  /** Extra params handed to every renderer (`api`, `context`, …). */
  rendererParams?: Record<string, unknown>;
}

/** What an empty cell may still draw. */
const PLACEHOLDER = /^[—–-]?$/;
/** How multi-valued cells join their values (", " and "; "). */
const VALUE_SEPARATOR = /[,;]\s+/;
/** What a cell may show beyond its filter parts: separators and placeholders. */
const FILLER = /^[,;·—–-]*$/;

const squash = (text: string) => text.replace(/\s+/g, " ").trim();
const dense = (text: string) => text.replace(/\s+/g, "");

/** Whether the column holds a value a filter could read. */
function hasValue(col: AnyColDef): boolean {
  return (
    typeof col.field === "string" ||
    typeof col.valueGetter === "function" ||
    typeof col.filterValueGetter === "function"
  );
}

function idOf(col: AnyColDef): string {
  return String(col.colId ?? col.field ?? "");
}

function keyMatches(key: string, id: string): boolean {
  return key.endsWith("*") ? id.startsWith(key.slice(0, -1)) : key === id;
}

function isListed(id: string, list: Record<string, string>): boolean {
  return Object.keys(list).some((key) => keyMatches(key, id));
}

/**
 * The cell's text left once every filter part is taken out of it, white space
 * removed. Longer parts go first, so a part inside another ("Admin" in
 * "Administrator") cannot break the longer one apart; every occurrence goes,
 * so a value the cell shows twice is still that value.
 */
function remainderOf(shown: string, parts: string[]): string {
  let rest = dense(shown);
  const ordered = parts.map(dense).sort((a, b) => b.length - a.length);
  for (const part of ordered) rest = rest.split(part).join("");
  return rest;
}

/** The text the column's filter reads for a row. */
function filterValueOf(col: AnyColDef, row: unknown): unknown {
  if (typeof col.filterValueGetter === "function") {
    return col.filterValueGetter({ data: row, node: { data: row }, colDef: col });
  }
  return rawColumnValue(col, { data: row, node: { data: row } });
}

/** The text the cell puts on screen for a row. */
function shownText(col: AnyColDef, row: unknown, extra: Record<string, unknown>): string {
  const node = { data: row, id: "contract-row", rowIndex: 0, group: false };
  if (typeof col.cellRenderer !== "function") return columnDisplayText(col, { data: row, node });
  const value = rawColumnValue(col, { data: row, node });
  const valueFormatted =
    typeof col.valueFormatter === "function" && !isBlankValue(value)
      ? col.valueFormatter({ value, data: row, node, colDef: col })
      : null;
  const view = render(
    wrapWithProviders(
      createElement(col.cellRenderer as ComponentType<Record<string, unknown>>, {
        value,
        valueFormatted,
        data: row,
        node,
        colDef: col,
        column: { getColId: () => idOf(col), getColDef: () => col },
        rowIndex: 0,
        context: {},
        getValue: () => value,
        setValue: () => {},
        formatValue: (v: unknown) => v,
        refreshCell: () => {},
        setTooltip: () => {},
        ...extra,
      }),
    ),
  );
  // Icons are ligatures: their glyph name is text in the DOM, not on screen.
  view.container
    .querySelectorAll('.material-symbols-outlined, [aria-hidden="true"]')
    .forEach((el) => el.remove());
  const text = view.container.textContent ?? "";
  view.unmount();
  return text;
}

/**
 * The contract's violations for a grid, one line each; empty when it holds.
 * Exported so the helper itself can be tested on good and bad columns.
 */
export function displayTextViolations(
  columns: AnyColDef[],
  rows: unknown[],
  options: DisplayContractOptions = {},
): string[] {
  const skip = options.skip ?? {};
  const decorated = options.decorated ?? {};
  const samples = [...rows, ...(options.extraRows ?? [])];
  const violations: string[] = [];
  for (const col of columns) {
    const id = idOf(col);
    if (!id || isListed(id, skip)) continue;
    if (col.filter === false || !usesTextFilter(col) || !hasValue(col)) continue;
    const hasRenderer = typeof col.cellRenderer === "function";
    if (!hasRenderer && typeof col.valueFormatter !== "function") continue;
    const isDecorated = isListed(id, decorated);
    let sampled = false;
    let showsMore = false;
    for (const row of samples) {
      const filterValue = filterValueOf(col, row);
      const shown = squash(shownText(col, row, options.rendererParams ?? {}));
      if (isBlankValue(filterValue)) {
        if (!PLACEHOLDER.test(shown)) {
          violations.push(`${id}: the cell shows "${shown}" but its filter reads nothing`);
        }
        continue;
      }
      sampled = true;
      const filterText = String(filterValue);
      const parts = squash(filterText)
        .split(VALUE_SEPARATOR)
        .filter((part) => dense(part) !== "");
      const missing = parts.filter((part) => !dense(shown).includes(dense(part)));
      const extra = !FILLER.test(remainderOf(shown, parts));
      if (extra) showsMore = true;
      if (missing.length > 0) {
        violations.push(`${id}: the filter reads "${filterText}" but the cell shows "${shown}"`);
      } else if (extra && !isDecorated) {
        violations.push(`${id}: the cell shows "${shown}" but its filter reads only "${filterText}"`);
      }
    }
    if (!sampled) {
      violations.push(`${id}: no fixture row has a value in this column — add one, or extraRows`);
    } else if (isDecorated && !showsMore) {
      violations.push(`${id}: decorated, but its cells show only their filter text — remove the entry`);
    }
  }
  const ids = columns.map(idOf).filter(Boolean);
  for (const [name, list] of [
    ["skip", skip],
    ["decorated", decorated],
  ] as const) {
    for (const key of Object.keys(list)) {
      if (!ids.some((id) => keyMatches(key, id))) {
        violations.push(`${key}: ${name} names no column of this grid`);
      }
    }
  }
  return [...new Set(violations)];
}

/** Assert the contract on a grid's column defs and fixture rows. */
export function expectDisplayTextContract(
  columns: AnyColDef[],
  rows: unknown[],
  options: DisplayContractOptions = {},
): void {
  const violations = displayTextViolations(columns, rows, options);
  expect(
    violations,
    `${violations.join("\n")}\n\n` +
      "A column's filter must read the text its cell shows. Give the column a valueFormatter " +
      "that returns that text (displayColumns then points the filter and the sort at it), or a " +
      "filterValueGetter when the filter text is more than the cell text. A cell that " +
      "deliberately shows more than its filter reads (a chip beside a name, buttons) goes " +
      "in `decorated` with the reason. " +
      "src/components/grid/displayColumns.ts, .claude/rules/frontend-grids.md.",
  ).toEqual([]);
}
