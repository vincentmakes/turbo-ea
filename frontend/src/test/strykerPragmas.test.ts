// @vitest-environment node
/**
 * Every mutation-suppression comment is one StrykerJS reads — CONTRIBUTING.md,
 * "Mutation testing". A directive that is no node's leading comment is dropped
 * silently, so the reasoned survivor stays a survivor and nobody is told; this
 * guard is the frontend half of `test_mutmut_reads_every_pragma`
 * (backend/tests/services/test_mutation_pragmas.py). How a directive is read is
 * described in `strykerPragmas.ts`.
 */
import fs from "node:fs";

import { describe, expect, it } from "vitest";

import { describeSourceScan } from "@/test/sourceScan";
import { SRC, rel, walkSources } from "@/test/sourceScanners";

import { DIRECTIVE, importInstrumenter, scanDirectives } from "./strykerPragmas";

const PRAGMA = "Stryker disable next-line ArrayDeclaration: any constant list is equivalent";

async function findings(lines: string[], fileName = "x.tsx") {
  return (await scanDirectives(fileName, lines.join("\n"))).findings;
}

describe("scanDirectives", () => {
  it("reports a comment left at the end of a callback, before its dependency list", async () => {
    expect(await findings(["useEffect(() => {", "  load();", `  // ${PRAGMA}`, "}, []);"])).toEqual([
      "3: [ArrayDeclaration] not read, no node starts after it",
    ]);
  });

  it("reports a comment in a method chain, before an else and before a catch", async () => {
    expect(
      await findings(["const a = b", `  // ${PRAGMA}`, "  .map((s) => s ?? []);"], "x.ts"),
    ).toHaveLength(1);
    expect(await findings(["if (a) b();", `// ${PRAGMA}`, "else if (c) d([]);"], "x.ts")).toHaveLength(1);
    expect(await findings(["try {", "  a();", `// ${PRAGMA}`, "} catch {", "  b();", "}"], "x.ts")).toHaveLength(1);
  });

  it("reports an unread restore: the disable it was to end runs to the end of the file", async () => {
    expect(
      await findings(["// Stryker disable all: a reason", "a()", "  // Stryker restore all", "  .b();"], "x.ts"),
    ).toEqual(["3: [all] not read, no node starts after it"]);
  });

  it("accepts a comment above the dependency list on its own line", async () => {
    expect(await findings(["useEffect(() => {", "  load();", "},", `// ${PRAGMA}`, "[]);"])).toEqual([]);
  });

  it("accepts a block comment in front of the list on the same line", async () => {
    expect(await findings(["useEffect(() => {", "  load();", `}, /* ${PRAGMA} */ []);`])).toEqual([]);
  });

  it("accepts a comment above a statement", async () => {
    expect(await findings([`// ${PRAGMA}`, "const a: string[] = [];"], "x.ts")).toEqual([]);
  });

  it("reports a next-line comment whose node starts further down", async () => {
    expect(await findings([`// ${PRAGMA}`, "", "const a: string[] = [];"], "x.ts")).toEqual([
      "1: [ArrayDeclaration] applies to line 3, not to the next line",
    ]);
  });

  it("lets a disable without next-line stand above a gap", async () => {
    expect(await findings(["// Stryker disable all: a reason", "", "a();"], "x.ts")).toEqual([]);
  });

  it("recognises a directive with the installed Stryker's own expression", async () => {
    const { DirectiveBookkeeper } = await importInstrumenter("transformers/directive-bookkeeper.js");
    const { strykerCommentDirectiveRegex } = new DirectiveBookkeeper(console, [], "x.ts");
    expect(DIRECTIVE.source).toBe(strykerCommentDirectiveRegex.source);
  });
});

/** Anti-rot: a scan that suddenly sees far fewer directives is reading the wrong tree. */
const MIN_DIRECTIVES = 250;

describeSourceScan("Stryker directives in src", () => {
  it("are all read by Stryker, on the line they name", async () => {
    let directives = 0;
    const unread: string[] = [];
    for (const file of walkSources(SRC)) {
      const source = fs.readFileSync(file, "utf8");
      if (!source.includes("Stryker")) continue;
      const result = await scanDirectives(file, source);
      directives += result.directives;
      unread.push(...result.findings.map((finding) => `${rel(file)}:${finding}`));
    }
    expect(directives).toBeGreaterThanOrEqual(MIN_DIRECTIVES);
    expect(
      unread,
      "Stryker reads a directive only as the leading comment of a syntax node. Put it directly " +
        "above the line a node starts on: for a dependency array, above the array on its own " +
        "line; in a method chain, above the argument inside the call (CONTRIBUTING.md).",
    ).toEqual([]);
  }, 60_000);
});
