/**
 * One card drawn as its ArchiMate element: the generated DrawIO geometry,
 * painted from theme tokens at render time.
 */
import { render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import ArchimateNodeShape from "./ArchimateNodeShape";
import {
  ARCHIMATE_LAYER_FILL,
  ARCHIMATE_STENCIL_STROKE,
  SCREEN_INK,
  STATUS_COLORS,
  TIMELINE_COLORS,
} from "@/theme/tokens";
import { ARCHIMATE_NODE_SHAPES } from "@/lib/archimateNodeShapes";
import { ARCHIMATE_STATE_DASH, archimateOutline } from "./ldvViewModel";

// One extra, hostile entry beside the real table, so the whitelist can be
// proved: a tag and an attribute the data must never smuggle onto the page.
vi.mock("@/lib/archimateNodeShapes", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/archimateNodeShapes")>();
  return {
    ...real,
    ARCHIMATE_NODE_SHAPES: {
      ...real.ARCHIMATE_NODE_SHAPES,
      "work-package": {
        outline: {
          tag: "rect",
          attrs: { x: 0, y: 0, width: 200, height: 80, onclick: "alert(1)", href: "x" },
          fill: "layer",
          stroke: "ink",
        },
        glyph: [
          { tag: "script", attrs: { d: "M 0 0" }, fill: "ink", stroke: "ink" },
          { tag: "foreignObject", attrs: { x: 1 }, fill: "ink", stroke: "ink" },
          { tag: "circle", attrs: { cx: 5, cy: 5, r: 2 }, fill: "ink", stroke: "none" },
        ],
      },
    },
  };
});

const INK = archimateOutline(null, true, false);

function draw(element: Parameters<typeof ArchimateNodeShape>[0]["element"], outline = INK) {
  const { container } = render(<ArchimateNodeShape element={element} outline={outline} />);
  const svg = container.querySelector("svg") as SVGSVGElement;
  const [first, ...glyph] = Array.from(svg.children) as SVGElement[];
  return { container, svg, outline: first, glyph };
}

describe("ArchimateNodeShape", () => {
  it("is a decorative, absolutely placed svg over the whole card, tagged with its element", () => {
    const { svg } = draw("application-component");
    expect(svg.getAttribute("data-archimate-element")).toBe("application-component");
    expect(svg.getAttribute("aria-hidden")).toBe("true");
    expect(svg.getAttribute("viewBox")).toBe("0 0 200 80");
    expect(svg.getAttribute("width")).toBe("100%");
    expect(svg.getAttribute("height")).toBe("100%");
    expect(svg.style.position).toBe("absolute");
    expect(svg.style.top).toBe("0px");
    expect(svg.style.left).toBe("0px");
    expect(svg.style.overflow).toBe("visible");
    expect(svg.style.pointerEvents).toBe("none");
  });

  it("draws the outline first, then every glyph part, as the table holds them", () => {
    const { outline, glyph } = draw("application-component");
    const shape = ARCHIMATE_NODE_SHAPES["application-component"];
    expect(outline.tagName).toBe("rect");
    expect(outline.getAttribute("width")).toBe("200");
    expect(outline.getAttribute("height")).toBe("80");
    expect(glyph).toHaveLength(shape.glyph.length);
    expect(glyph[0].getAttribute("x")).toBe(String(shape.glyph[0].attrs.x));
    expect(glyph[0].getAttribute("width")).toBe(String(shape.glyph[0].attrs.width));
  });

  it("paints the layer role with the element's layer fill and the ink role black", () => {
    const { outline, glyph } = draw("application-component");
    expect(outline.getAttribute("fill")).toBe(ARCHIMATE_LAYER_FILL.application);
    expect(outline.getAttribute("stroke")).toBe(ARCHIMATE_STENCIL_STROKE);
    expect(outline.getAttribute("stroke-width")).toBe("1");
    expect(outline.getAttribute("stroke-dasharray")).toBeNull();
    for (const g of glyph) {
      expect(g.getAttribute("fill")).toBe(ARCHIMATE_LAYER_FILL.application);
      expect(g.getAttribute("stroke")).toBe(ARCHIMATE_STENCIL_STROKE);
    }
  });

  it("paints ink fills, no-fill parts and the glyph's own widths", () => {
    // Driver: an octagon, a plain spoke path (no fill), an ink-filled hub and a
    // 2px ring.
    const { outline, glyph } = draw("driver");
    expect(outline.tagName).toBe("path");
    expect(outline.getAttribute("fill")).toBe(ARCHIMATE_LAYER_FILL.motivation);
    expect(glyph[0].getAttribute("fill")).toBe("none");
    expect(glyph[0].getAttribute("stroke-width")).toBe("1");
    expect(glyph[1].getAttribute("fill")).toBe(ARCHIMATE_STENCIL_STROKE);
    expect(glyph[2].getAttribute("fill")).toBe("none");
    expect(glyph[2].getAttribute("stroke-width")).toBe("2");
  });

  it("carries a glyph part's own caps", () => {
    const { glyph } = draw("outcome");
    const capped = glyph.find((g) => g.getAttribute("stroke-linecap") === "round");
    expect(capped?.getAttribute("stroke-width")).toBe("3");
  });

  it("gives Grouping an opaque paper backdrop and keeps its own dash", () => {
    const { outline, glyph } = draw("grouping");
    expect(outline.getAttribute("fill")).toBe(SCREEN_INK.paper);
    expect(outline.getAttribute("stroke-dasharray")).toBe("3 3");
    expect(glyph[0].getAttribute("fill")).toBe("none");
    expect(glyph[0].getAttribute("stroke-dasharray")).toBe("3 3");
  });

  it("strokes the outline in the card's state while the glyph stays ink", () => {
    const planned = archimateOutline(TIMELINE_COLORS.future, false, false);
    const { outline, glyph } = draw("application-component", planned);
    expect(outline.getAttribute("stroke")).toBe(TIMELINE_COLORS.future);
    expect(outline.getAttribute("stroke-width")).toBe("2");
    expect(outline.getAttribute("stroke-dasharray")).toBe(ARCHIMATE_STATE_DASH);
    for (const g of glyph) {
      expect(g.getAttribute("stroke")).toBe(ARCHIMATE_STENCIL_STROKE);
      expect(g.getAttribute("stroke-width")).toBe("1");
      expect(g.getAttribute("stroke-dasharray")).toBeNull();
    }
  });

  it("draws an arriving Grouping solid, replacing its own dash", () => {
    const arriving = archimateOutline(TIMELINE_COLORS.future, true, false);
    const { outline } = draw("grouping", arriving);
    expect(outline.getAttribute("stroke-dasharray")).toBe("none");
    expect(outline.getAttribute("fill")).toBe(SCREEN_INK.paper);
  });

  it("puts odd-width strokes on the half pixel and leaves even ones on the grid", () => {
    const thin = draw("application-component");
    expect(thin.outline.getAttribute("transform")).toBe("translate(0.5 0.5)");
    expect(thin.glyph[0].getAttribute("transform")).toBe("translate(0.5 0.5)");
    thin.container.remove();
    const retired = draw("application-component", archimateOutline(STATUS_COLORS.error, false, false));
    expect(retired.outline.getAttribute("transform")).toBeNull();
    // The glyph keeps DrawIO's own offset whatever the outline does.
    expect(retired.glyph[0].getAttribute("transform")).toBe("translate(0.5 0.5)");
  });

  it("draws only whitelisted tags and geometry attributes", () => {
    const { svg, outline, glyph } = draw("work-package");
    expect(svg.querySelector("script")).toBeNull();
    expect(svg.querySelector("foreignObject")).toBeNull();
    expect(outline.getAttribute("onclick")).toBeNull();
    expect(outline.getAttribute("href")).toBeNull();
    expect(outline.getAttribute("width")).toBe("200");
    // The two refused parts are skipped; the allowed circle survives.
    expect(glyph).toHaveLength(1);
    expect(glyph[0].tagName).toBe("circle");
    expect(glyph[0].getAttribute("r")).toBe("2");
    expect(glyph[0].getAttribute("stroke")).toBe("none");
  });
});
