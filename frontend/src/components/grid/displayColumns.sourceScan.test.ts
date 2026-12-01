/**
 * Every AG Grid filters and sorts on the text its cells show — CLAUDE.md
 * Frontend Conventions, `.claude/rules/frontend-grids.md`, #1470.
 *
 * AG Grid's text filter, quick filter and sort read a column's raw value and
 * never its `valueFormatter` or `cellRenderer`, so a column that holds a key
 * or an id and shows a label filters on text the user cannot see.
 * `displayColumns` (`components/grid/displayColumns.ts`) points all three at
 * the formatter's text, and only works for a grid that passes its column defs
 * through it. This scan fails a file that renders `<AgGridReact>` as JSX
 * without calling `displayColumns(…)`; there is no list of exceptions.
 *
 * It also fails the name of an Enterprise filter anywhere in the source. Only
 * the Community modules are registered (`lib/agGridSetup.ts`), so
 * `"agSetColumnFilter"` is not a set filter here: it logs an error and throws
 * when the filter is first opened. The comment that said it "degrades to the
 * text filter" was wrong for two years and eight columns.
 *
 * What a column's cell RENDERS against what its filter reads is checked where
 * a renderer can be run: `test/displayTextContract.tsx`, called from every
 * grid's page test.
 */
import fs from "node:fs";

import * as ts from "typescript";
import { describe, expect, it } from "vitest";

import { describeSourceScan, itSourceScan } from "@/test/sourceScan";
import { SRC, parse, rel, walkSources } from "@/test/sourceScanners";

/** Anti-rot floor: ten grids today; a parse bug that finds none must not pass vacuously. */
const MIN_GRIDS = 10;

/** Filters that exist only in AG Grid Enterprise. */
const ENTERPRISE_FILTERS = ["agSetColumnFilter", "agMultiColumnFilter"];

interface Usage {
  rendersGrid: boolean;
  callsDisplayColumns: boolean;
  enterpriseFilters: string[];
}

function gridUsage(sf: ts.SourceFile): Usage {
  const usage: Usage = { rendersGrid: false, callsDisplayColumns: false, enterpriseFilters: [] };
  const visit = (node: ts.Node): void => {
    if (
      (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) &&
      node.tagName.getText(sf) === "AgGridReact"
    ) {
      usage.rendersGrid = true;
    }
    if (
      ts.isCallExpression(node) &&
      ts.isIdentifier(node.expression) &&
      node.expression.text === "displayColumns"
    ) {
      usage.callsDisplayColumns = true;
    }
    if (
      (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) &&
      ENTERPRISE_FILTERS.includes(node.text)
    ) {
      usage.enterpriseFilters.push(node.text);
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return usage;
}

describe("gridUsage", () => {
  it("sees a JSX grid, a mapper call and an Enterprise filter name", () => {
    const sf = parse(
      "x.tsx",
      [
        "const defs = applyFrozen(displayColumns(cols, { locale }));",
        'const bad = { field: "status", filter: "agSetColumnFilter" };',
        "const g = <AgGridReact<Row> columnDefs={defs} />;",
      ].join("\n"),
    );
    expect(gridUsage(sf)).toEqual({
      rendersGrid: true,
      callsDisplayColumns: true,
      enterpriseFilters: ["agSetColumnFilter"],
    });
  });

  it("does not take a type argument for a grid, or a comment for a call or a filter", () => {
    const sf = parse(
      "x.tsx",
      [
        "const ref = useRef<AgGridReact<Row> | null>(null);",
        "// pass the defs through displayColumns(cols); never \"agSetColumnFilter\"",
        "const g = <AgGridReact rowData={rows}></AgGridReact>;",
      ].join("\n"),
    );
    expect(gridUsage(sf)).toEqual({
      rendersGrid: true,
      callsDisplayColumns: false,
      enterpriseFilters: [],
    });
    expect(gridUsage(parse("y.tsx", "const ref = useRef<AgGridReact<Row>>(null);")).rendersGrid).toBe(
      false,
    );
  });

  it("does not take another function of a similar name for the mapper", () => {
    const sf = parse("x.tsx", "const a = api.displayColumns(cols); const b = redisplayColumns(cols);");
    expect(gridUsage(sf).callsDisplayColumns).toBe(false);
  });
});

describeSourceScan("every AG Grid filters on the text it shows", () => {
  let cached: Map<string, Usage> | undefined;
  /** Every source file that mentions a grid or a filter name, keyed by `src/…` path. */
  const files = (): Map<string, Usage> => {
    if (!cached) {
      cached = new Map();
      for (const file of walkSources(SRC)) {
        const source = fs.readFileSync(file, "utf8");
        if (!source.includes("AgGridReact") && !ENTERPRISE_FILTERS.some((f) => source.includes(f))) {
          continue;
        }
        cached.set(rel(file), gridUsage(parse(file, source)));
      }
    }
    return cached;
  };
  const grids = () => [...files()].filter(([, usage]) => usage.rendersGrid);

  itSourceScan("finds the grids (anti-rot floor)", () => {
    expect(grids().length).toBeGreaterThanOrEqual(MIN_GRIDS);
  });

  itSourceScan("every file rendering <AgGridReact> passes its columns through displayColumns", () => {
    const missing = grids()
      .filter(([, usage]) => !usage.callsDisplayColumns)
      .map(([file]) => file);
    expect(
      missing,
      "Pass the column defs through displayColumns (src/components/grid/displayColumns.ts), " +
        "innermost: applyOrder(applyFrozen(displayColumns(cols))). It makes each column's filter, " +
        "quick filter and sort read the text its valueFormatter shows. " +
        ".claude/rules/frontend-grids.md.",
    ).toEqual([]);
  });

  itSourceScan("no file names an AG Grid Enterprise filter", () => {
    const offenders = [...files()]
      .filter(([, usage]) => usage.enterpriseFilters.length > 0)
      .map(([file, usage]) => `${file}: ${usage.enterpriseFilters.join(", ")}`);
    expect(
      offenders,
      "Only AG Grid Community is registered: an Enterprise filter name errors when the filter " +
        "opens. Leave `filter` to the grid's default text filter (displayColumns points it at " +
        'the label), or name "agNumberColumnFilter" / "agDateColumnFilter".',
    ).toEqual([]);
  });
});
