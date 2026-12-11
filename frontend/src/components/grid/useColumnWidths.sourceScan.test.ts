/**
 * Every AG Grid keeps the widths a user sets, through the shared hook —
 * `.claude/rules/frontend-grids.md` ("Width is owned the same way", #1514).
 *
 * AG Grid re-applies a colDef's `width` / `flex` on every `columnDefs`
 * update, so a grid that does not own its widths through `useColumnWidths`
 * puts every column back to its default on the next rebuild. This scan parses
 * each source file and fails when one renders `<AgGridReact>` as JSX without
 * all three parts of the wiring: a `useColumnWidths(…)` call, an
 * `onColumnResized` attribute on the grid, and a call to a property named
 * `applyWidths` (the colDefs pass through it).
 */
import fs from "node:fs";

import * as ts from "typescript";
import { describe, expect, it } from "vitest";

import { describeSourceScan, itSourceScan } from "@/test/sourceScan";
import { SRC, parse, rel, walkSources } from "@/test/sourceScanners";

/**
 * Grids that may skip the wiring, with the reason. TEMPORARY: the nine below
 * are wired in this same PR (#1516); each phase-2 change deletes its own
 * entry, and the stale-entry test forces it. Must be empty before the push.
 */
const NO_WIDTHS_OK: Record<string, string> = {
  "src/features/admin/AuditLogChangesTab.tsx": "wired in this PR, phase 2",
  "src/features/admin/CustomEolProductsGrid.tsx": "wired in this PR, phase 2",
  "src/features/admin/ResourcesAdmin.tsx": "wired in this PR, phase 2",
  "src/features/admin/SecurityLogAdmin.tsx": "wired in this PR, phase 2",
  "src/features/admin/UsersAdmin.tsx": "wired in this PR, phase 2",
  "src/features/ea-delivery/AdrGrid.tsx": "wired in this PR, phase 2",
  "src/features/grc/compliance/ComplianceGrid.tsx": "wired in this PR, phase 2",
  "src/features/grc/risk/RiskRegisterPage.tsx": "wired in this PR, phase 2",
  "src/features/ppm/PpmRiskGrid.tsx": "wired in this PR, phase 2",
};

/** Anti-rot floor: ten grids today; a parse bug that finds none must not pass vacuously. */
const MIN_GRIDS = 10;

interface WidthsUsage {
  rendersGrid: boolean;
  callsHook: boolean;
  wiresResize: boolean;
  appliesWidths: boolean;
}

/** What of the width wiring `sf` has. */
export function widthsUsage(sf: ts.SourceFile): WidthsUsage {
  const usage: WidthsUsage = {
    rendersGrid: false,
    callsHook: false,
    wiresResize: false,
    appliesWidths: false,
  };
  const visit = (node: ts.Node): void => {
    if (
      (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) &&
      node.tagName.getText(sf) === "AgGridReact"
    ) {
      usage.rendersGrid = true;
      for (const attr of node.attributes.properties) {
        if (ts.isJsxAttribute(attr) && attr.name.getText(sf) === "onColumnResized") {
          usage.wiresResize = true;
        }
      }
    }
    if (ts.isCallExpression(node)) {
      const callee = node.expression;
      if (ts.isIdentifier(callee) && callee.text === "useColumnWidths") usage.callsHook = true;
      if (ts.isPropertyAccessExpression(callee) && callee.name.text === "applyWidths") {
        usage.appliesWidths = true;
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return usage;
}

const wired = (u: WidthsUsage) => u.callsHook && u.wiresResize && u.appliesWidths;

describe("widthsUsage", () => {
  it("sees the hook, the resize attribute and applyWidths on a grid", () => {
    const sf = parse(
      "x.tsx",
      [
        "const widths = useColumnWidths<Row>(gridRef, { widths: w, onWidthsChange: setW });",
        "const cols = applyOrder(applyFrozen(widths.applyWidths(displayColumns(raw))));",
        "const g = <AgGridReact<Row> columnDefs={cols} onColumnResized={widths.onColumnResized} />;",
      ].join("\n"),
    );
    expect(widthsUsage(sf)).toEqual({
      rendersGrid: true,
      callsHook: true,
      wiresResize: true,
      appliesWidths: true,
    });
  });

  it("does not take a type, a comment, a bare function or another element's attribute", () => {
    const sf = parse(
      "x.tsx",
      [
        "const ref = useRef<AgGridReact<Row> | null>(null);",
        "// useColumnWidths(gridRef) and widths.applyWidths(cols) on every grid",
        "const cols = applyWidths(raw, stored);",
        "const other = <Box onColumnResized={noop} />;",
        "const g = <AgGridReact rowData={rows}></AgGridReact>;",
      ].join("\n"),
    );
    expect(widthsUsage(sf)).toEqual({
      rendersGrid: true,
      callsHook: false,
      wiresResize: false,
      appliesWidths: false,
    });
    expect(widthsUsage(parse("y.tsx", "const ref = useRef<AgGridReact<Row>>(null);"))).toEqual({
      rendersGrid: false,
      callsHook: false,
      wiresResize: false,
      appliesWidths: false,
    });
  });
});

describeSourceScan("every AG Grid wires useColumnWidths", () => {
  let cached: Map<string, WidthsUsage> | undefined;
  /** Files that render a grid, keyed by `src/…` path. */
  const grids = (): Map<string, WidthsUsage> => {
    if (!cached) {
      cached = new Map();
      for (const file of walkSources(SRC)) {
        const source = fs.readFileSync(file, "utf8");
        if (!source.includes("AgGridReact")) continue;
        const usage = widthsUsage(parse(file, source));
        if (usage.rendersGrid) cached.set(rel(file), usage);
      }
    }
    return cached;
  };

  itSourceScan("finds the grids (anti-rot floor)", () => {
    expect(grids().size).toBeGreaterThanOrEqual(MIN_GRIDS);
  });

  itSourceScan("every file rendering <AgGridReact> owns its column widths", () => {
    const missing = [...grids()]
      .filter(([file, usage]) => !wired(usage) && !(file in NO_WIDTHS_OK))
      .map(([file, usage]) => ({
        file,
        useColumnWidths: usage.callsHook,
        onColumnResized: usage.wiresResize,
        applyWidths: usage.appliesWidths,
      }));
    expect(
      missing,
      "Wire column widths with useColumnWidths (src/components/grid/useColumnWidths.ts): a " +
        "widths pref + onWidthsChange, the column defs through .applyWidths() inside " +
        "applyFrozen, and onColumnResized on <AgGridReact>. .claude/rules/frontend-grids.md.",
    ).toEqual([]);
  });

  itSourceScan("has no stale NO_WIDTHS_OK entry", () => {
    const stale = Object.keys(NO_WIDTHS_OK).filter((file) => {
      const usage = grids().get(file);
      return !usage || wired(usage);
    });
    expect(stale, "remove the NO_WIDTHS_OK entry").toEqual([]);
  });
});
