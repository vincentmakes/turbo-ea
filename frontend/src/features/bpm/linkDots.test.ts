/**
 * The one canvas renderer for a step's links — dots, never names.
 */
import { describe, it, expect } from "vitest";

import { BPM_CALLED_PROCESS_COLOR, BPM_LINK_DOT_OUTLINE, CARD_TYPE_COLORS } from "@/theme/tokens";
import { LINK_KIND_ORDER, CALLED_PROCESS_COLOR } from "./calledProcess";
import {
  LINK_DOTS_OVERLAY_TYPE,
  LINK_TYPE_COLORS,
  escapeHtml,
  LANE_DOT_TOP_PX,
  LANE_HEADER_PX,
  hasBottomMarker,
  isPoolOrLaneShape,
  linkDotPlacement,
  linkDotsFor,
  linkDotsHtml,
} from "./linkDots";

describe("LINK_TYPE_COLORS", () => {
  it("covers every kind, and the process colour is the shared constant", () => {
    for (const kind of LINK_KIND_ORDER) expect(LINK_TYPE_COLORS[kind]).toMatch(/^#[0-9a-f]{6}$/i);
    expect(LINK_TYPE_COLORS.process).toBe(CALLED_PROCESS_COLOR);
  });

  it("falls back to the seeded card-type colours", () => {
    expect(LINK_TYPE_COLORS).toEqual({
      process: BPM_CALLED_PROCESS_COLOR,
      application: CARD_TYPE_COLORS.Application,
      data_object: CARD_TYPE_COLORS.DataObject,
      it_component: CARD_TYPE_COLORS.ITComponent,
      organization: CARD_TYPE_COLORS.Organization,
    });
  });
});

describe("linkDotsFor", () => {
  it("orders the dots by LINK_KIND_ORDER whatever order the titles came in", () => {
    const dots = linkDotsFor(
      { organization: "Sales, Finance", process: "Credit Check", application: "SAP" },
      LINK_TYPE_COLORS,
    );
    expect(dots.map((d) => d.kind)).toEqual(["process", "application", "organization"]);
    expect(dots[0].color).toBe(CALLED_PROCESS_COLOR);
    expect(dots[2].title).toBe("Sales, Finance");
  });

  it("skips a kind with no title — no link, no dot", () => {
    const dots = linkDotsFor({ application: "", data_object: null, it_component: undefined }, LINK_TYPE_COLORS);
    expect(dots).toEqual([]);
  });

  it("takes the colours it is given, so a recoloured type shows", () => {
    const dots = linkDotsFor({ application: "SAP" }, { ...LINK_TYPE_COLORS, application: "#123456" });
    expect(dots[0].color).toBe("#123456");
  });
});

describe("linkDotsHtml", () => {
  it("is null with nothing to draw, so the host adds no overlay", () => {
    expect(linkDotsHtml([], 100)).toBeNull();
  });

  it("draws one dot per kind, coloured, with the name as hover text", () => {
    const html = linkDotsHtml(
      [
        { kind: "process", color: BPM_CALLED_PROCESS_COLOR, title: "Credit Check" },
        { kind: "application", color: CARD_TYPE_COLORS.Application, title: "SAP" },
      ],
      120,
    )!;
    expect(html).toContain('class="turboea-link-dots"');
    expect(html).toContain("width:120px");
    expect(html).toContain("justify-content:center");
    expect(html.match(/turboea-link-dot /g)).toHaveLength(2);
    expect(html).toContain("turboea-link-dot-process");
    expect(html).toContain(`background:${BPM_CALLED_PROCESS_COLOR}`);
    // Every dot carries the outline that keeps a pale type colour visible.
    expect(html.split(`border:1px solid ${BPM_LINK_DOT_OUTLINE}`)).toHaveLength(3);
    expect(html).toContain('title="Credit Check"');
    expect(html).toContain('title="SAP"');
    // Names are hover text only — never rendered as visible content.
    expect(html).not.toMatch(/>Credit Check</);
  });

  it("escapes the hover text — a name is user text, not markup", () => {
    const html = linkDotsHtml([{ kind: "application", color: "#000", title: '<b>"x"</b>' }], 100)!;
    expect(html).not.toContain("<b>");
    expect(html).toContain('title="&lt;b&gt;&quot;x&quot;&lt;/b&gt;"');
  });
});

describe("linkDotPlacement", () => {
  it("hangs under the external label when the shape has one", () => {
    const p = linkDotPlacement({ id: "ev", width: 36, label: { id: "ev_label", width: 90 } });
    expect(p).toEqual({ elementId: "ev_label", position: { bottom: -2, left: 0 }, width: 90 });
  });

  it("sits at the bottom of a shape that draws its name inside", () => {
    const p = linkDotPlacement({ id: "task", width: 100, label: null });
    expect(p.elementId).toBe("task");
    expect(p.width).toBe(100);
    // `bottom` is the overlay's top edge measured from the shape's bottom, so
    // it must exceed the dot height to keep the row inside the border.
    expect(p.position.bottom).toBeGreaterThan(8);
  });

  it("ignores a label bpmn-js created but never sized", () => {
    const p = linkDotPlacement({ id: "gw", width: 50, label: { id: "gw_label", width: 0 } });
    expect(p.elementId).toBe("gw");
  });

  const bo = (type: string, extra: Record<string, unknown> = {}) => ({
    $instanceOf: (t: string) => t === type,
    ...extra,
  });

  it("hangs the row under a shape whose bottom centre carries a marker", () => {
    const plain = linkDotPlacement({ id: "t", width: 100, businessObject: bo("bpmn:UserTask") });
    const call = linkDotPlacement({ id: "c", width: 100, businessObject: bo("bpmn:CallActivity") });
    const loop = linkDotPlacement({
      id: "l",
      width: 100,
      businessObject: bo("bpmn:UserTask", { loopCharacteristics: {} }),
    });
    const collapsed = linkDotPlacement({
      id: "s",
      width: 100,
      collapsed: true,
      businessObject: bo("bpmn:SubProcess"),
    });
    const expanded = linkDotPlacement({
      id: "s2",
      width: 300,
      collapsed: false,
      businessObject: bo("bpmn:SubProcess"),
    });
    // The marker owns the bottom of the box and a two-line name the middle,
    // so the row goes outside: a negative `bottom` puts its top edge below
    // the shape's bottom edge.
    for (const p of [call, loop, collapsed]) expect(p.position.bottom).toBeLessThan(0);
    expect(plain.position.bottom).toBe(14);
    expect(expanded.position.bottom).toBe(14);
    expect(hasBottomMarker({ id: "x" })).toBe(false);
  });

  it("puts a pool's or lane's dots in the top-left corner of its header band", () => {
    for (const type of ["bpmn:Participant", "bpmn:Lane"]) {
      const p = linkDotPlacement({ id: "pool", width: 900, businessObject: bo(type) });
      // Measured down from the top edge, as wide as the 30px header strip —
      // never the pool's full width, which would centre the dot mid-diagram.
      expect(p).toEqual({ elementId: "pool", position: { top: 11, left: 0 }, width: 30 });
      expect(p.position.bottom).toBeUndefined();
    }
    expect(LANE_HEADER_PX).toBe(30);
    expect(LANE_DOT_TOP_PX).toBe(11);
  });

  it("ignores a label on a pool or lane — the header is where its name is", () => {
    const p = linkDotPlacement({
      id: "lane",
      width: 600,
      label: { id: "lane_label", width: 80 },
      businessObject: bo("bpmn:Lane"),
    });
    expect(p.elementId).toBe("lane");
    expect(p.position.top).toBe(11);
  });
});

describe("isPoolOrLaneShape", () => {
  it("is true for a participant and a lane only", () => {
    const shape = (type: string) => ({ id: "x", businessObject: { $instanceOf: (t: string) => t === type } });
    expect(isPoolOrLaneShape(shape("bpmn:Participant"))).toBe(true);
    expect(isPoolOrLaneShape(shape("bpmn:Lane"))).toBe(true);
    expect(isPoolOrLaneShape(shape("bpmn:Task"))).toBe(false);
    expect(isPoolOrLaneShape(shape("bpmn:Collaboration"))).toBe(false);
    expect(isPoolOrLaneShape({ id: "x" })).toBe(false);
    expect(isPoolOrLaneShape({ id: "x", businessObject: null })).toBe(false);
  });
});

describe("escapeHtml", () => {
  it("neutralises the five characters that matter in an attribute or text", () => {
    expect(escapeHtml(`<a href="x">'&'</a>`)).toBe(
      "&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;",
    );
  });
});

describe("LINK_DOTS_OVERLAY_TYPE", () => {
  it("is namespaced so a host removes only its own overlays", () => {
    expect(LINK_DOTS_OVERLAY_TYPE).toMatch(/^turboea-/);
  });
});
