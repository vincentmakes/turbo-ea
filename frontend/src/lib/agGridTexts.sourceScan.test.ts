/**
 * The `common:agGrid.*` texts against the installed AG Grid.
 *
 * `gridLocaleText` looks AG Grid's own key up and falls back to AG Grid's
 * English, so a key an upgrade renames shows as an English word in nine
 * languages and as nothing anywhere else, and a placeholder it renames leaves a
 * hole in the sentence.
 */
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { expect } from "vitest";
import common from "@/i18n/locales/en/common.json";
import { describeSourceScan, itSourceScan } from "@/test/sourceScan";

const PREFIX = "agGrid.";

/** AG Grid's own code, and the package it keeps its shared code in. */
function agGridSource(): string {
  const grid = createRequire(import.meta.url).resolve("ag-grid-community");
  const stack = createRequire(grid).resolve("ag-stack");
  return [grid, stack]
    .map((entry) => readFileSync(join(dirname(entry), "main.esm.mjs"), "utf8"))
    .join("\n");
}

describeSourceScan("the texts we translate for AG Grid", () => {
  const source = agGridSource();
  const texts = Object.entries(common).filter(([key]) => key.startsWith(PREFIX));

  itSourceScan("name keys the installed version asks for", () => {
    expect(texts.length).toBeGreaterThan(100);
    const gone = texts
      .map(([key]) => key.slice(PREFIX.length))
      // `key: "…"` in its filter table, `"key"` in a call.
      .filter((key) => !new RegExp(`"${key}"|^\\s+${key}: `, "m").test(source));
    expect(gone, "AG Grid no longer asks for these: rename or delete them").toEqual([]);
  });

  itSourceScan("use its names for the values it fills in itself", () => {
    const names = new Set(
      texts.flatMap(([, text]) => [...text.matchAll(/\{\{(\w+)\}\}/g)].map((match) => match[1])),
    );
    // `value` is ours: what AG Grid hands over without a name.
    names.delete("value");
    expect(names.size).toBeGreaterThan(5);
    expect([...names].filter((name) => !source.includes(`\${${name}}`))).toEqual([]);
  });
});
