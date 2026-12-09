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
//
// A second output, `src/lib/archimateNodeShapes.ts`, is the geometry the
// dependency view draws its ArchiMate notation with, from the same DrawIO:
// - every element drawn at the view's card size (LDV_NODE_W × LDV_NODE_H), as
//   whitelisted primitives in cell coordinates, each painted by ROLE (`layer`,
//   `ink`, `none`) instead of a colour, so the screen applies its own tokens;
// - every line-end marker the relationship table uses, drawn by DrawIO at the
//   end of a horizontal left-to-right edge, in a frame whose origin is the
//   edge's terminal point;
// - every line pattern's dash array, as DrawIO writes it for a 1px line.
// It holds no colour at all; the generator throws on a colour it cannot name.

import { createHash } from "node:crypto";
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
const SHAPES_OUT = resolve(root, "src/lib/archimateNodeShapes.ts");

/** Cell size in diagram units: the 36×24 CSS px the UI shows, so a stroke stays
 *  one pixel. Small on purpose: the stencil's icon has a fixed size, so at this
 *  size it fills most of the cell and reads, while the outline still shows the
 *  element's shape (rounded, cut corners, dashed). 48×32 and 42×28 were tried:
 *  the icon shrank to a corner glyph that was hard to read at UI size. */
const CELL_W = 36;
const CELL_H = 24;

/** Length of the edge each marker and line pattern is drawn on. Long enough
 *  that no marker reaches back to the start. */
const EDGE_LENGTH = 100;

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
let nodeSize;
let elementFill;
let inkColour;
let markerJobs;
let patternJobs;
try {
  const archimate = await vite.ssrLoadModule("/src/lib/archimate.ts");
  const { ARCHIMATE_ELEMENT_IDS } = archimate;
  const { archimateCellLook } = await vite.ssrLoadModule("/src/features/diagrams/notation.ts");
  const { buildCardCellData } = await vite.ssrLoadModule("/src/features/diagrams/drawio-shapes.ts");
  const { LDV_NODE_W, LDV_NODE_H } = await vite.ssrLoadModule("/src/features/reports/ldvHandles.ts");
  const { ARCHIMATE_STENCIL_STROKE } = await vite.ssrLoadModule("/src/theme/tokens.ts");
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
  nodeSize = { w: LDV_NODE_W, h: LDV_NODE_H };
  // What each element's `layer` role stands for: the fill its cell style names
  // (none for Grouping), so a colour the stencil paints can be named by role.
  elementFill = Object.fromEntries(
    ARCHIMATE_ELEMENT_IDS.map((id) => [id, archimateCellLook(id).fill?.toLowerCase() ?? null]),
  );
  inkColour = ARCHIMATE_STENCIL_STROKE.toLowerCase();
  ({ markerJobs, patternJobs } = edgeJobs(archimate));
} finally {
  await vite.close();
}

/**
 * The edges to draw: one per distinct line-end marker of the relationship
 * table and one per distinct line pattern, each styled with the very tokens
 * `relationshipLineStyle` writes (the marker always at the END, on a line with
 * no start marker), so DrawIO draws exactly what a diagram line gets.
 */
function edgeJobs({
  ARCHIMATE_RELATIONSHIP_IDS,
  ARCHIMATE_RELATIONSHIPS,
  relationshipLineStyle,
  archimateMarkerKey,
  archimateLinePatternKey,
}) {
  const markers = new Map();
  const patterns = new Map();
  const tokens = (fragment) => fragment.split(";").filter(Boolean);
  for (const id of ARCHIMATE_RELATIONSHIP_IDS) {
    const def = ARCHIMATE_RELATIONSHIPS[id];
    // reversed=false puts the TARGET marker at the end, reversed=true the SOURCE marker.
    for (const [marker, reversed] of [[def.target, false], [def.source, true]]) {
      if (!marker) continue;
      const key = archimateMarkerKey(marker);
      if (markers.has(key)) continue;
      const end = tokens(relationshipLineStyle(id, reversed)).filter((t) => t.startsWith("end"));
      markers.set(key, `startArrow=none;${end.join(";")};html=1;`);
    }
    const pattern = archimateLinePatternKey(def.line);
    if (!patterns.has(pattern)) {
      const dash = tokens(relationshipLineStyle(id)).filter(
        (t) => t.startsWith("dashed=") || t.startsWith("dashPattern="),
      );
      patterns.set(pattern, `startArrow=none;endArrow=none;${dash.join(";")};html=1;`);
    }
  }
  return {
    markerJobs: [...markers].map(([key, style]) => ({ key, style })),
    patternJobs: [...patterns].map(([key, style]) => ({ key, style })),
  };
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
let big;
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
  big = await page.evaluate(
    ({ cells, w, h, edges, length }) => {
      const container = document.getElementById("c");
      const graph = new window.Graph(container);
      const model = graph.getModel();
      const svgOf = (cell) =>
        window.mxUtils.getXml(
          graph.getSvg(null, 1, 0, true, null, true, false, null, null, false, false, "light", null, [cell], true, true),
        );
      const nodes = {};
      for (const { id, style } of cells) {
        model.clear();
        let cell;
        model.beginUpdate();
        try {
          cell = graph.insertVertex(graph.getDefaultParent(), null, "", 0, 0, w, h, style);
        } finally {
          model.endUpdate();
        }
        nodes[id] = svgOf(cell);
      }
      // A free edge from (0, 0) to (length, 0): horizontal, left to right.
      const lines = {};
      for (const { key, style } of edges) {
        model.clear();
        let edge;
        model.beginUpdate();
        try {
          edge = graph.insertEdge(graph.getDefaultParent(), null, "", null, null, style);
          edge.geometry.setTerminalPoint(new window.mxPoint(0, 0), true);
          edge.geometry.setTerminalPoint(new window.mxPoint(length, 0), false);
          edge.geometry.relative = true;
        } finally {
          model.endUpdate();
        }
        lines[key] = svgOf(edge);
      }
      return { nodes, lines };
    },
    { cells, w: nodeSize.w, h: nodeSize.h, edges: [...markerJobs, ...patternJobs], length: EDGE_LENGTH },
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

// ── The dependency view's ArchiMate geometry (archimateNodeShapes.ts) ───────
// Everything below reads DrawIO's own output and keeps geometry only. A colour
// becomes a ROLE: `layer` (the element's layer fill), `ink` (the stencil stroke,
// black) or `none`. Anything the reduction does not recognise throws, so a
// DrawIO upgrade that draws differently fails here rather than ship a guess.

if (inkColour !== "#000000") {
  throw new Error(`ARCHIMATE_STENCIL_STROKE is ${inkColour}, not black: revisit the ink role`);
}

/** Geometry attributes each primitive may carry, in the order they are written. */
const GEOMETRY = {
  rect: ["x", "y", "width", "height", "rx", "ry"],
  ellipse: ["cx", "cy", "rx", "ry"],
  circle: ["cx", "cy", "r"],
  path: ["d"],
  line: ["x1", "y1", "x2", "y2"],
  polyline: ["points"],
  polygon: ["points"],
};
const X_ATTRS = new Set(["x", "cx", "x1", "x2"]);
const Y_ATTRS = new Set(["y", "cy", "y1", "y2"]);
const LINECAPS = new Set(["round", "square", "butt"]);
const LINEJOINS = new Set(["round", "bevel", "miter"]);
/** Attributes DrawIO adds that say nothing about the shape: `pointer-events`, and
 *  `style`, which only repeats fill and stroke as `light-dark()` for its dark theme. */
const IGNORED_ATTRS = new Set(["pointer-events", "style"]);
const WRAPPER = '<g transform="translate(0.5,0.5)">';

function roundNumber(n) {
  const r = Math.round(n * 10) / 10;
  return Object.is(r, -0) ? 0 : r;
}

/**
 * The primitives DrawIO drew, from one `Graph.getSvg` serialisation: asserts the
 * single `translate(0.5,0.5)` wrapper (and, for a cell, the 1px-padded viewBox)
 * and that nothing else is drawn outside it, and returns the raw tags inside.
 */
function drawnTags(what, xml, viewBox) {
  const vb = xml.match(/^<svg [^>]*viewBox="([^"]+)"/)?.[1];
  if (viewBox && vb !== viewBox) throw new Error(`${what}: viewBox ${vb}, expected ${viewBox}`);
  const start = xml.indexOf(WRAPPER);
  if (start < 0 || xml.indexOf(WRAPPER, start + 1) >= 0) {
    throw new Error(`${what}: expected exactly one ${WRAPPER} wrapper`);
  }
  if (xml.match(/transform=/g).length !== 1) throw new Error(`${what}: a transform besides the wrapper`);
  const end = xml.indexOf("</g>", start);
  const outside = xml.slice(0, start) + xml.slice(end);
  // An edge's serialisation also carries a <style> that only defines its
  // dark-theme ink variable (`--ge-adaptive-fg`); it draws nothing and is dropped.
  for (const [, tag] of outside.matchAll(/<\/?([a-zA-Z]+)/g)) {
    if (!["svg", "defs", "g", "style"].includes(tag)) throw new Error(`${what}: <${tag}> outside the wrapper`);
  }
  const inner = xml.slice(start + WRAPPER.length, end);
  const tags = [];
  let rest = inner;
  for (const m of inner.matchAll(/<([a-zA-Z]+)((?:\s+[a-zA-Z:-]+="[^"]*")*)\s*\/>/g)) {
    tags.push({ tag: m[1], attrs: [...m[2].matchAll(/([a-zA-Z:-]+)="([^"]*)"/g)].map((a) => [a[1], a[2]]) });
    rest = rest.replace(m[0], "");
  }
  if (rest.trim()) throw new Error(`${what}: unexpected content in the drawing: ${rest.slice(0, 80)}`);
  return tags;
}

/** Path data moved by (-dx, -dy) and rounded; absolute M / L / C / Z only. */
function shiftPath(what, d, dx, dy) {
  const out = [];
  let axis = 0;
  for (const token of d.match(/[A-Za-z]|-?\d*\.?\d+(?:e[-+]?\d+)?/g)) {
    if (/[A-Za-z]/.test(token)) {
      if (!"MLCZ".includes(token)) throw new Error(`${what}: path command ${token} is not handled`);
      out.push(token);
      axis = 0;
      continue;
    }
    out.push(String(roundNumber(Number(token) - (axis === 0 ? dx : dy))));
    axis = 1 - axis;
  }
  return out.join(" ");
}

function shiftPoints(points, dx, dy) {
  return points
    .trim()
    .split(/[\s,]+/)
    .map((n, i) => String(roundNumber(Number(n) - (i % 2 === 0 ? dx : dy))))
    .join(" ");
}

/**
 * One whitelisted primitive, colours named by role, moved by (-dx, -dy).
 * `layerFill` is the colour the `layer` role stands for (null: no layer fill).
 */
function primitive(what, { tag, attrs }, layerFill, dx = 0, dy = 0) {
  const allowed = GEOMETRY[tag];
  if (!allowed) throw new Error(`${what}: <${tag}> is not a whitelisted primitive`);
  const role = (name, raw) => {
    const value = raw.toLowerCase() === "rgb(0, 0, 0)" ? "#000000" : raw.toLowerCase();
    if (value === "none") return "none";
    if (value === "#000000") return "ink";
    if (layerFill && value === layerFill) return "layer";
    throw new Error(`${what}: ${name} ${raw} is neither the layer fill, black nor none`);
  };
  const geometry = {};
  const prim = { tag };
  const paint = {};
  for (const [name, value] of attrs) {
    if (IGNORED_ATTRS.has(name)) continue;
    if (name === "stroke-miterlimit") {
      // DrawIO's constant; every marker and corner here stays under SVG's default of 4.
      if (value !== "10") throw new Error(`${what}: stroke-miterlimit ${value}`);
      continue;
    }
    if (allowed.includes(name)) {
      if (name === "d") geometry.d = shiftPath(what, value, dx, dy);
      else if (name === "points") geometry.points = shiftPoints(value, dx, dy);
      else {
        const shift = X_ATTRS.has(name) ? dx : Y_ATTRS.has(name) ? dy : 0;
        geometry[name] = roundNumber(Number(value) - shift);
      }
    } else if (name === "fill" || name === "stroke") {
      paint[name] = role(name, value);
    } else if (name === "stroke-width") {
      paint.strokeWidth = roundNumber(Number(value));
    } else if (name === "stroke-dasharray") {
      paint.dash = value.trim().split(/[\s,]+/).map((n) => String(roundNumber(Number(n)))).join(" ");
    } else if (name === "stroke-linecap" && LINECAPS.has(value)) {
      paint.linecap = value;
    } else if (name === "stroke-linejoin" && LINEJOINS.has(value)) {
      paint.linejoin = value;
    } else {
      throw new Error(`${what}: attribute ${name}="${value}" on <${tag}> is not whitelisted`);
    }
  }
  if (!paint.fill || !paint.stroke) throw new Error(`${what}: <${tag}> without an explicit fill and stroke`);
  prim.attrs = Object.fromEntries(allowed.filter((a) => a in geometry).map((a) => [a, geometry[a]]));
  prim.fill = paint.fill;
  prim.stroke = paint.stroke;
  for (const k of ["strokeWidth", "dash", "linecap", "linejoin"]) if (k in paint) prim[k] = paint[k];
  return prim;
}

/** The axis-aligned box of a primitive's geometry (control points included). */
function bbox({ tag, attrs }) {
  const xs = [];
  const ys = [];
  const add = (nums) => nums.forEach((n, i) => (i % 2 === 0 ? xs : ys).push(n));
  if (tag === "rect") add([attrs.x ?? 0, attrs.y ?? 0, (attrs.x ?? 0) + attrs.width, (attrs.y ?? 0) + attrs.height]);
  else if (tag === "ellipse") add([attrs.cx - attrs.rx, attrs.cy - attrs.ry, attrs.cx + attrs.rx, attrs.cy + attrs.ry]);
  else if (tag === "circle") add([attrs.cx - attrs.r, attrs.cy - attrs.r, attrs.cx + attrs.r, attrs.cy + attrs.r]);
  else if (tag === "line") add([attrs.x1, attrs.y1, attrs.x2, attrs.y2]);
  else if (tag === "path") add(attrs.d.split(" ").filter((t) => !/[A-Za-z]/.test(t)).map(Number));
  else add(attrs.points.split(" ").map(Number));
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

const nodeShapes = cells.map(({ id }) => {
  const what = `ArchiMate node shape "${id}"`;
  const xml = big.nodes[id];
  if (!xml) throw new Error(`${what}: DrawIO drew nothing`);
  const prims = drawnTags(what, xml, `0 0 ${nodeSize.w + 2} ${nodeSize.h + 2}`).map((t) =>
    primitive(what, t, elementFill[id]),
  );
  const [outline, ...glyph] = prims;
  const box = bbox(outline);
  if (box.join() !== [0, 0, nodeSize.w, nodeSize.h].join()) {
    throw new Error(`${what}: the first primitive spans ${box}, not the whole cell`);
  }
  if (outline.fill !== (elementFill[id] ? "layer" : "none")) {
    throw new Error(`${what}: outline fill role ${outline.fill}`);
  }
  if (glyph.length === 0) throw new Error(`${what}: no glyph`);
  return { id, outline, glyph };
});

/** The edge's own line (the first primitive) and where its two terminals are. */
function edgeLine(what, tags) {
  const line = primitive(what, tags[0], null);
  const m = line.tag === "path" && line.attrs.d.match(/^M (-?[\d.]+) (-?[\d.]+) L (-?[\d.]+) (-?[\d.]+)$/);
  if (!m || m[2] !== m[4] || line.fill !== "none" || line.stroke !== "ink") {
    throw new Error(`${what}: the first primitive is not the horizontal line`);
  }
  const [x0, y0, x1] = [Number(m[1]), Number(m[2]), Number(m[3])];
  return { line, start: [x0, y0], end: [x0 + EDGE_LENGTH, y0], drawnTo: x1 };
}

const markerShapes = markerJobs.map(({ key }) => {
  const what = `ArchiMate marker "${key}"`;
  const tags = drawnTags(what, big.lines[key]);
  const { end, drawnTo } = edgeLine(what, tags);
  // The terminal: the line's start as DrawIO drew it, plus the length we gave the edge.
  const prims = tags.slice(1).map((t) => primitive(what, t, null, end[0], end[1]));
  if (prims.length === 0) throw new Error(`${what}: no marker drawn`);
  const fills = new Set(prims.map((p) => p.fill));
  if (fills.size !== 1) throw new Error(`${what}: mixed fills ${[...fills]}`);
  // Every marker reaches the terminal: arrows and diamonds stop just short of it
  // (DrawIO pulls the point back so the stroke's mitre lands on it), the oval is
  // centred on it.
  const [box0, , box2] = bbox(prims[0]);
  if (!(box0 < 0 && box2 > -1.5)) throw new Error(`${what}: marker does not reach the terminal`);
  return {
    key,
    prims,
    tip: [0, 0],
    lineEnd: [roundNumber(drawnTo - end[0]), 0],
    filled: fills.has("ink"),
  };
});

const lineDashes = patternJobs.map(({ key }) => {
  const what = `ArchiMate line pattern "${key}"`;
  const tags = drawnTags(what, big.lines[key]);
  if (tags.length !== 1) throw new Error(`${what}: expected the line alone`);
  const { line, drawnTo, end } = edgeLine(what, tags);
  if (roundNumber(drawnTo) !== roundNumber(end[0])) throw new Error(`${what}: line cut short`);
  return { key, dash: line.dash ?? null };
});

const prim = (p) => JSON.stringify(p);
const shapeEntries = nodeShapes.map(
  ({ id, outline, glyph }) =>
    `  ${JSON.stringify(id)}: {\n    outline: ${prim(outline)},\n    glyph: [\n${glyph
      .map((g) => `      ${prim(g)},`)
      .join("\n")}\n    ],\n  },`,
);
const markerEntries = markerShapes.map(
  ({ key, prims, tip, lineEnd, filled }) =>
    `  ${JSON.stringify(key)}: {\n    prims: [\n${prims
      .map((p) => `      ${prim(p)},`)
      .join("\n")}\n    ],\n    tip: ${JSON.stringify(tip)},\n    lineEnd: ${JSON.stringify(lineEnd)},\n    filled: ${filled},\n  },`,
);
const dashEntries = lineDashes.map(({ key, dash }) => `  ${JSON.stringify(key)}: ${JSON.stringify(dash)},`);

// The digest of the data the module exports, so a hand edit or a bad merge of the
// generated file fails its test (`archimateNodeShapes.test.ts` rebuilds it from the
// imported values). The canonical form is written into the file's comment; keep the
// two in step.
const canonicalJson = (value) =>
  JSON.stringify(value, (_, v) =>
    v && typeof v === "object" && !Array.isArray(v)
      ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, v[k]]))
      : v,
  );
const shapesDigest = createHash("sha256")
  .update(
    canonicalJson({
      ARCHIMATE_NODE_SIZE: nodeSize,
      ARCHIMATE_NODE_SHAPES: Object.fromEntries(nodeShapes.map(({ id, outline, glyph }) => [id, { outline, glyph }])),
      ARCHIMATE_MARKERS: Object.fromEntries(
        markerShapes.map(({ key, prims, tip, lineEnd, filled }) => [key, { prims, tip, lineEnd, filled }]),
      ),
      ARCHIMATE_LINE_DASHES: Object.fromEntries(lineDashes.map(({ key, dash }) => [key, dash])),
    }),
  )
  .digest("hex");

const shapesBody = `// AUTO-GENERATED by scripts/gen-archimate-icons.mjs — DO NOT EDIT BY HAND.
// Regenerate with:  npm run gen:archimate-icons
//
// The geometry the dependency view draws its ArchiMate® notation with, read
// from DrawIO v${pinned}'s ArchiMate 4 stencil and edge code (Apache License
// 2.0, the same DrawIO the image ships). Geometry only: every primitive names
// a paint ROLE instead of a colour, and the screen paints the roles from its
// theme tokens. See the generator for how each table is drawn.

import type { ArchimateElementId } from "./archimate";

/** What a primitive is painted with: the element's layer fill, the ink (the
 *  stencil's stroke colour) or nothing. */
export type ArchimatePaintRole = "layer" | "ink" | "none";

export type ArchimatePrimitiveTag =
  | "rect"
  | "path"
  | "ellipse"
  | "circle"
  | "line"
  | "polyline"
  | "polygon";

export type ArchimateGeometryAttr =
  | "x"
  | "y"
  | "width"
  | "height"
  | "rx"
  | "ry"
  | "cx"
  | "cy"
  | "r"
  | "x1"
  | "y1"
  | "x2"
  | "y2"
  | "d"
  | "points";

/** One drawn primitive, as DrawIO drew it, numbers rounded to 0.1. */
export interface ArchimateShapePrimitive {
  tag: ArchimatePrimitiveTag;
  /** Geometry only: numbers, or path data (absolute M / L / C / Z) / a point list. */
  attrs: Readonly<Partial<Record<ArchimateGeometryAttr, number | string>>>;
  fill: ArchimatePaintRole;
  stroke: ArchimatePaintRole;
  /** In user units; absent means 1. */
  strokeWidth?: number;
  /** \`stroke-dasharray\` as DrawIO wrote it; absent means solid. */
  dash?: string;
  linecap?: "round" | "square" | "butt";
  linejoin?: "round" | "bevel" | "miter";
}

/** An element drawn in a ${nodeSize.w}×${nodeSize.h} cell, in cell coordinates. The outline
 *  is the first thing DrawIO draws and spans the whole cell; the glyph is the
 *  element's icon, drawn after it. */
export interface ArchimateNodeShape {
  outline: ArchimateShapePrimitive;
  glyph: readonly ArchimateShapePrimitive[];
}

/**
 * A line-end marker as DrawIO draws it at the END of a 1px horizontal
 * left-to-right edge: the edge runs along +x and its terminal point is the
 * origin. \`tip\` is the point that touches the terminal (always the origin
 * here); \`lineEnd\` is where DrawIO stops the line itself behind the marker.
 * \`filled\` is what DrawIO painted, not what the style asked for: an \`open\`
 * arrow is never filled.
 */
export interface ArchimateMarkerShape {
  prims: readonly ArchimateShapePrimitive[];
  tip: readonly [number, number];
  lineEnd: readonly [number, number];
  filled: boolean;
}

/** The cell size the node shapes are drawn at (the dependency view's card). */
export const ARCHIMATE_NODE_SIZE = { w: ${nodeSize.w}, h: ${nodeSize.h} } as const;

/** Element id -> its outline and glyph, in the order of \`ARCHIMATE_ELEMENT_IDS\`. */
export const ARCHIMATE_NODE_SHAPES: Readonly<Record<ArchimateElementId, ArchimateNodeShape>> = {
${shapeEntries.join("\n")}
};

/** \`archimateMarkerKey(marker)\` -> how DrawIO draws that marker. */
export const ARCHIMATE_MARKERS: Readonly<Record<string, ArchimateMarkerShape>> = {
${markerEntries.join("\n")}
};

/** \`archimateLinePatternKey(line)\` -> the \`stroke-dasharray\` DrawIO writes for a
 *  1px line of that pattern, or null for a solid line. */
export const ARCHIMATE_LINE_DASHES: Readonly<Record<string, string | null>> = {
${dashEntries.join("\n")}
};

/**
 * SHA-256, in hex, of the four tables above, so a hand edit or a bad merge of this file
 * fails its test. The hashed text is \`JSON.stringify\` of the object
 * \`{ ARCHIMATE_NODE_SIZE, ARCHIMATE_NODE_SHAPES, ARCHIMATE_MARKERS, ARCHIMATE_LINE_DASHES }\`
 * with the keys of every object (not array) sorted by \`Array.prototype.sort\`, as UTF-8.
 */
export const ARCHIMATE_NODE_SHAPES_DIGEST = "${shapesDigest}";
`;
for (const forbidden of [/#[0-9a-f]{3,8}\b/i, /%23/, /rgb\(/i]) {
  if (forbidden.test(shapesBody)) throw new Error(`archimateNodeShapes.ts would hold a colour (${forbidden})`);
}
writeFileSync(SHAPES_OUT, shapesBody);
console.log(
  `Wrote ${nodeShapes.length} node shapes, ${markerShapes.length} markers and ${lineDashes.length} line patterns to ${SHAPES_OUT} (${shapesBody.length} bytes)`,
);
