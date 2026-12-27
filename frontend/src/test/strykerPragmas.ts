// Finds the Stryker directives (`disable` / `restore` comments) StrykerJS does not
// read. Used by `strykerPragmas.test.ts`, which scans `src/` with it.
//
// Stryker looks for a directive only among the `leadingComments` of the syntax
// nodes it enters, and applies a `next-line` one to that node's first line
// (@stryker-mutator/instrumenter, dist/src/transformers/directive-bookkeeper.js,
// called from babel-transformer.js). A comment no node starts after — before
// `}, [deps]);`, `.then(…)`, `else` or `} catch {` — is dropped without a word,
// and the mutant it was written for still counts as a survivor.
//
// Comment attachment is the parser's decision, so the scan uses Stryker's own
// parser module, resolved the way Stryker resolves it (through
// @stryker-mutator/core), not whichever Babel is hoisted.
import { createRequire } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";

/** Copied from `strykerCommentDirectiveRegex` in the instrumenter's directive-bookkeeper.js. */
export const DIRECTIVE =
  /^\s?Stryker (disable|restore)(?: (next-line))? ([a-zA-Z, ]+)(?::(.+)?)?/;

interface Comment {
  value: string;
  loc: { start: { line: number }; end: { line: number } };
}
interface Node {
  loc?: { start: { line: number } } | null;
  leadingComments?: Comment[] | null;
}
interface Root extends Node {
  comments: Comment[];
}
interface StrykerParser {
  parse: (code: string, fileName: string) => Promise<{ root: Root }>;
  visit: (root: Root, enter: (node: Node) => void) => void;
}

const fromHere = createRequire(import.meta.url);
const fromCore = createRequire(fromHere.resolve("@stryker-mutator/core/package.json"));
const instrumenterPackage = fromCore.resolve("@stryker-mutator/instrumenter/package.json");

/** A module of the installed instrumenter, by its path under `dist/src/`. */
export function importInstrumenter(file: string) {
  const full = path.join(path.dirname(instrumenterPackage), "dist", "src", file);
  return import(/* @vite-ignore */ pathToFileURL(full).href);
}

let parser: Promise<StrykerParser> | undefined;

function strykerParser(): Promise<StrykerParser> {
  parser ??= (async () => {
    const { createParser } = await importInstrumenter("parsers/create-parser.js");
    const babel = createRequire(instrumenterPackage).resolve("@babel/core");
    const { types } = await import(/* @vite-ignore */ pathToFileURL(babel).href);
    return { parse: createParser({ plugins: null }), visit: types.traverseFast };
  })();
  return parser;
}

/** Every directive in `source`, and one `line: [mutators] problem` per directive Stryker misreads. */
export async function scanDirectives(
  fileName: string,
  source: string,
): Promise<{ directives: number; findings: string[] }> {
  const { parse, visit } = await strykerParser();
  const { root } = await parse(source, fileName);

  const nodeLine = new Map<number, number>();
  visit(root, (node) => {
    for (const comment of node.leadingComments ?? []) {
      if (node.loc) nodeLine.set(comment.loc.start.line, node.loc.start.line);
    }
  });

  let directives = 0;
  const findings: string[] = [];
  for (const { value, loc } of root.comments) {
    const match = DIRECTIVE.exec(value);
    if (!match) continue;
    directives += 1;
    const [, , scope, mutators] = match;
    const target = nodeLine.get(loc.start.line);
    if (target === undefined) {
      findings.push(`${loc.start.line}: [${mutators.trim()}] not read, no node starts after it`);
    } else if (scope && target !== loc.end.line && target !== loc.end.line + 1) {
      findings.push(`${loc.start.line}: [${mutators.trim()}] applies to line ${target}, not to the next line`);
    }
  }
  return { directives, findings };
}
