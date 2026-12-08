/**
 * The generated ArchiMate icon set (`archimateIcons.ts`, `npm run gen:archimate-icons`):
 * one drawing per element of the table, nothing else, each a plain vector drawing that
 * can neither run code nor fetch anything when shown through an `<img>`.
 */
import { describe, expect, it } from "vitest";

import { ARCHIMATE_ELEMENT_IDS, ARCHIMATE_ELEMENTS, fillForElement } from "./archimate";
import { ARCHIMATE_ICONS } from "./archimateIcons";

const PREFIX = "data:image/svg+xml,";

/** The SVG markup a data URI carries. */
function svgOf(uri: string): string {
  return decodeURIComponent(uri.slice(PREFIX.length));
}

/**
 * The fill colours a drawing paints, lower-cased, leaving out `none` and the black and white
 * of the stencil's ink (its corner icon is drawn in the stroke colour, which is black).
 */
function paintedFills(svg: string): Set<string> {
  const ink = new Set(["none", "#000000", "#ffffff"]);
  const fills = [...svg.matchAll(/\sfill='([^']*)'/g)].map((m) => m[1].toLowerCase());
  return new Set(fills.filter((f) => !ink.has(f)));
}

describe("ArchiMate element icons", () => {
  it("has an icon for exactly the elements of the table, in the table's order", () => {
    // Same order as ARCHIMATE_ELEMENT_IDS: the generator walks the table, so a
    // reordered or hand-edited file shows here.
    expect(Object.keys(ARCHIMATE_ICONS)).toEqual([...ARCHIMATE_ELEMENT_IDS]);
  });

  it.each(ARCHIMATE_ELEMENT_IDS)("%s is a well-formed SVG data URI with a viewBox", (id) => {
    const uri = ARCHIMATE_ICONS[id];
    expect(uri.startsWith(PREFIX)).toBe(true);
    // Characters a URI must escape stay escaped: no raw markup or fragment marker.
    expect(uri.slice(PREFIX.length)).not.toMatch(/[<>#"]/);
    const doc = new DOMParser().parseFromString(svgOf(uri), "image/svg+xml");
    expect(doc.getElementsByTagName("parsererror")).toHaveLength(0);
    const root = doc.documentElement;
    expect(root.localName).toBe("svg");
    expect(root.getAttribute("viewBox")).toMatch(/^0 0 \d+ \d+$/);
    // A drawing, not an empty frame.
    expect(root.querySelectorAll("path,rect,ellipse,circle,line,polyline,polygon").length).toBeGreaterThan(1);
  });

  it.each(ARCHIMATE_ELEMENT_IDS)("%s holds no script, event handler or external reference", (id) => {
    const svg = svgOf(ARCHIMATE_ICONS[id]);
    const bare = svg.replace(" xmlns='http://www.w3.org/2000/svg'", "");
    for (const forbidden of [/<script/i, /<foreignObject/i, /<image/i, /<style/i, /\son[a-z]+=/i, /href/i, /url\(/i, /https?:/i]) {
      expect(bare, String(forbidden)).not.toMatch(forbidden);
    }
    // Only geometry elements.
    const tags = new Set([...svg.matchAll(/<([a-zA-Z]+)/g)].map((m) => m[1]));
    for (const tag of tags) {
      expect(["svg", "g", "path", "rect", "ellipse", "circle", "line", "polyline", "polygon"]).toContain(tag);
    }
  });

  it.each(ARCHIMATE_ELEMENT_IDS)("%s is drawn in its layer's current fill token", (id) => {
    // Ties the committed drawings to `ARCHIMATE_LAYER_FILL`: a fill token changed without
    // `npm run gen:archimate-icons` fails here, naming the element.
    const fills = paintedFills(svgOf(ARCHIMATE_ICONS[id]));
    const fill = fillForElement(id);
    if (ARCHIMATE_ELEMENTS[id].noFill || fill === null) {
      // Grouping: drawn with no fill at all, so no layer colour may appear.
      expect([...fills], id).toEqual([]);
    } else {
      expect([...fills], id).toEqual([fill.toLowerCase()]);
    }
  });
});
