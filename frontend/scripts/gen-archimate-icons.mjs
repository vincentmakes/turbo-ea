// Generates `src/lib/archimateIcons.ts` — a committed map of ArchiMate® element
// id -> a small SVG drawing of that element, as a ready `data:image/svg+xml` URI.
//
// The admin pickers and the metamodel list show these so an admin sees how an
// element is drawn before mapping a card type to it. The drawings are not made
// by hand: the script loads the DrawIO web app the image self-hosts in headless
// Chromium, inserts one cell per element with exactly the style a card of that
// element gets on a diagram (`archimateCellLook` + `buildCardCellData`, label
// left empty), and serialises it with DrawIO's own `Graph.getSvg`. So the
// artwork is DrawIO's ArchiMate 4 stencil code (Apache License 2.0) and the
// fill is the layer fill token, exactly as on a diagram.
//
// Run with:  npm run gen:archimate-icons [-- <drawio web app dir>]
// The DrawIO directory defaults to `dist/drawio`, where
// `scripts/e2e/install-drawio.sh` installs it for the browser suite; it can
// also be given as DRAWIO_DIR. `E2E_CHROMIUM_PATH` runs a Chromium already on
// the machine, as in playwright.config.ts.
// There is intentionally no pre-commit hook — regenerate and commit the output
// when the DrawIO version, an element style or a layer fill changes.

import { createServer as createHttpServer } from "node:http";
import { existsSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, extname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

import { chromium } from "@playwright/test";
import { createServer as createViteServer } from "vite";

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dirname, "..");
const repo = resolve(root, "..");
const OUT = resolve(root, "src/lib/archimateIcons.ts");

/** Cell size in diagram units: the 36×24 CSS px the UI shows, so a stroke stays
 *  one pixel. Small on purpose: the stencil's icon has a fixed size, so at this
 *  size it fills most of the cell and reads, while the outline still shows the
 *  element's shape (rounded, cut corners, dashed). 48×32 and 42×28 were tried:
 *  the icon shrank to a corner glyph that was hard to read at UI size. */
const CELL_W = 36;
const CELL_H = 24;

const drawioDir = resolve(process.argv[2] ?? process.env.DRAWIO_DIR ?? resolve(root, "dist/drawio"));
if (!existsSync(join(drawioDir, "js/viewer-static.min.js"))) {
  console.error(
    `DrawIO web app not found at ${drawioDir}.\n` +
      "Install it with `scripts/e2e/install-drawio.sh` (from the repository root), " +
      "or pass its directory: npm run gen:archimate-icons -- <dir>",
  );
  process.exit(1);
}

// The pinned DrawIO version, for the header: read from the Dockerfile with the
// regex `scripts/e2e/install-drawio.sh` uses, never hardcoded.
const dockerfile = readFileSync(resolve(repo, "Dockerfile"), "utf8");
const pinned = dockerfile.match(/--branch v([0-9.]+) https:\/\/github\.com\/jgraph\/drawio\.git/)?.[1];
if (!pinned) {
  console.error("Could not read the pinned DrawIO tag from the Dockerfile");
  process.exit(1);
}

// ── The styles, computed by the app's own modules ───────────────────────────
const vite = await createViteServer({
  root,
  configFile: false,
  resolve: { alias: { "@": resolve(root, "src") } },
  optimizeDeps: { noDiscovery: true, include: [] },
  server: { middlewareMode: true, hmr: false },
  appType: "custom",
  logLevel: "error",
});
let cells;
try {
  const { ARCHIMATE_ELEMENT_IDS } = await vite.ssrLoadModule("/src/lib/archimate.ts");
  const { archimateCellLook } = await vite.ssrLoadModule("/src/features/diagrams/notation.ts");
  const { buildCardCellData } = await vite.ssrLoadModule("/src/features/diagrams/drawio-shapes.ts");
  cells = ARCHIMATE_ELEMENT_IDS.map((id) => ({
    id,
    style: buildCardCellData({
      cardId: "icon",
      cardType: "icon",
      name: "",
      color: "#000000",
      archimate: archimateCellLook(id),
      x: 0,
      y: 0,
    }).style,
  }));
} finally {
  await vite.close();
}

// ── Serve DrawIO and draw each element ──────────────────────────────────────
const TYPES = { ".html": "text/html", ".js": "application/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".xml": "application/xml" };
const server = createHttpServer((req, res) => {
  const url = decodeURIComponent((req.url ?? "/").split("?")[0]);
  if (url === "/__host.html") {
    res.writeHead(200, { "Content-Type": "text/html" });
    res.end('<!doctype html><meta charset="utf-8"><body><div id="c"></div><script src="/js/viewer-static.min.js"></script>');
    return;
  }
  const file = resolve(drawioDir, `.${url}`);
  if (!file.startsWith(drawioDir + sep) || !existsSync(file) || !statSync(file).isFile()) {
    res.writeHead(404);
    res.end();
    return;
  }
  res.writeHead(200, { "Content-Type": TYPES[extname(file)] ?? "application/octet-stream" });
  res.end(readFileSync(file));
});
await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
const base = `http://127.0.0.1:${server.address().port}`;

const browser = await chromium.launch({ executablePath: process.env.E2E_CHROMIUM_PATH });
let raw;
try {
  const page = await browser.newPage();
  await page.goto(`${base}/__host.html`);
  await page.waitForFunction(() => typeof window.Graph === "function" && typeof window.mxUtils === "object");
  raw = await page.evaluate(
    ({ cells, w, h }) => {
      const container = document.getElementById("c");
      const graph = new window.Graph(container);
      const out = {};
      for (const { id, style } of cells) {
        const model = graph.getModel();
        model.clear();
        let cell;
        model.beginUpdate();
        try {
          cell = graph.insertVertex(graph.getDefaultParent(), null, "", 0, 0, w, h, style);
        } finally {
          model.endUpdate();
        }
        const svg = graph.getSvg(null, 1, 0, true, null, true, false, null, null, false, false, "light", null, [cell], true, true);
        out[id] = window.mxUtils.getXml(svg);
      }
      return out;
    },
    { cells, w: CELL_W, h: CELL_H },
  );
} finally {
  await browser.close();
  server.close();
}

// ── Reduce each drawing to plain, safe SVG ──────────────────────────────────
/** Elements and attributes a drawing may keep; anything else is dropped. */
const KEEP_ELEMENTS = new Set(["svg", "g", "path", "rect", "ellipse", "circle", "line", "polyline", "polygon"]);
const KEEP_ATTRS = new Set([
  "d", "x", "y", "width", "height", "rx", "ry", "cx", "cy", "r", "x1", "y1", "x2", "y2", "points",
  "fill", "stroke", "stroke-width", "stroke-dasharray", "stroke-miterlimit", "stroke-linejoin",
  "stroke-linecap", "transform", "viewBox", "xmlns", "fill-opacity", "stroke-opacity",
]);
const COLOUR_ATTRS = new Set(["fill", "stroke"]);
const NUMBER = /-?\d*\.\d+|-?\d+/g;

function round(value) {
  return value.replace(NUMBER, (n) => {
    const r = Math.round(Number(n) * 10) / 10;
    return String(Object.is(r, -0) ? 0 : r);
  });
}

/** One-pass tokenizer over DrawIO's own serialised SVG (well-formed XML, no CDATA). */
function clean(id, xml) {
  const out = [];
  const stack = [];
  let skipDepth = 0;
  for (const m of xml.matchAll(/<(\/?)([a-zA-Z]+)([^>]*?)(\/?)>/g)) {
    const [, closing, tag, attrs, selfClosing] = m;
    const keep = KEEP_ELEMENTS.has(tag);
    if (closing) {
      const open = stack.pop();
      if (skipDepth) skipDepth--;
      else if (open?.kept && open.emitted) out.push(`</${tag}>`);
      continue;
    }
    if (skipDepth || !keep) {
      if (!selfClosing) {
        stack.push({ kept: false });
        skipDepth++;
      }
      continue;
    }
    const kept = [];
    for (const a of attrs.matchAll(/([a-zA-Z:-]+)="([^"]*)"/g)) {
      let [, name, value] = a;
      if (name === "style") continue;
      if (!KEEP_ATTRS.has(name)) continue;
      if (tag === "svg" && name !== "viewBox" && name !== "xmlns") continue;
      if (COLOUR_ATTRS.has(name)) value = value.toLowerCase();
      if (name === "fill" && value === "rgb(0, 0, 0)") value = "#000000";
      if (name !== "xmlns" && name !== "viewBox" && !COLOUR_ATTRS.has(name)) value = round(value);
      if (name === "stroke-miterlimit" && value === "10") continue;
      if ((name === "x" || name === "y") && value === "0") continue;
      kept.push(`${name}="${value}"`);
    }
    // A group that carries nothing is unwrapped.
    const emitted = !(tag === "g" && kept.length === 0);
    if (emitted) out.push(`<${tag}${kept.length ? " " + kept.join(" ") : ""}${selfClosing ? "/" : ""}>`);
    if (!selfClosing) stack.push({ kept: true, emitted });
  }
  const svg = out.join("");
  assertSafe(id, svg);
  return svg;
}

const FORBIDDEN = [/<script/i, /<foreignObject/i, /<image/i, /\son[a-z]+=/i, /href/i, /url\(/i, /<style/i, /https?:/i];
function assertSafe(id, svg) {
  // The SVG namespace is the one URL a drawing carries; it is a name, not a reference.
  const bare = svg.replace(' xmlns="http://www.w3.org/2000/svg"', "");
  for (const re of FORBIDDEN) {
    if (re.test(bare)) throw new Error(`ArchiMate icon "${id}" holds forbidden content (${re})`);
  }
  if (!/^<svg [^>]*viewBox="[^"]+"/.test(svg) || !svg.endsWith("</svg>")) {
    throw new Error(`ArchiMate icon "${id}" is not a single <svg> with a viewBox`);
  }
}

/** The smallest safe data-URI encoding: single quotes, and only the characters
 *  a URI or the TS string needs escaped. `#` becomes `%23`. */
function dataUri(svg) {
  const body = svg
    .replace(/"/g, "'")
    .replace(/%/g, "%25")
    .replace(/#/g, "%23")
    .replace(/</g, "%3C")
    .replace(/>/g, "%3E")
    .replace(/\s+/g, " ");
  return `data:image/svg+xml,${body}`;
}

const entries = cells.map(({ id }) => {
  if (!raw[id]) throw new Error(`DrawIO drew nothing for "${id}"`);
  return `  ${JSON.stringify(id)}:\n    ${JSON.stringify(dataUri(clean(id, raw[id])))},`;
});

const header = `// AUTO-GENERATED by scripts/gen-archimate-icons.mjs — DO NOT EDIT BY HAND.
// Regenerate with:  npm run gen:archimate-icons
//
// ArchiMate® element id -> a small drawing of the element as a ready
// \`data:image/svg+xml\` URI (shown through an <img>, never inlined). Drawn by
// DrawIO v${pinned}'s ArchiMate 4 stencil code (Apache License 2.0, the same
// DrawIO the image ships) with the style a card of that element gets on a
// diagram, in its layer fill, at ${CELL_W}×${CELL_H}. See the generator for how.
`;

const body = `${header}
export const ARCHIMATE_ICONS: Readonly<Record<string, string>> = {
${entries.join("\n")}
};
`;
writeFileSync(OUT, body);
console.log(`Wrote ${cells.length} icons to ${OUT} (${body.length} bytes)`);
