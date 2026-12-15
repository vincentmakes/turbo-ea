/**
 * The one canvas renderer for a step's links — dots, never names.
 */
import { describe, it, expect, vi } from "vitest";

import { BPM_CALLED_PROCESS_COLOR, BPM_LINK_DOT_OUTLINE, CARD_TYPE_COLORS } from "@/theme/tokens";
import { LINK_KIND_ORDER, CALLED_PROCESS_COLOR } from "./calledProcess";
import {
  LINK_DOTS_LAYER_CLASS,
  LINK_DOTS_OVERLAY_TYPE,
  LINK_TYPE_COLORS,
  escapeHtml,
  LANE_DOT_TOP_PX,
  LANE_HEADER_PX,
  drawLinkDotsSvg,
  elementLinkTitles,
  hasBottomMarker,
  isPoolOrLaneShape,
  linkDotCircles,
  linkDotPlacement,
  linkDotsFor,
  linkDotsHtml,
} from "./linkDots";
import type { LinkDot } from "./linkDots";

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

describe("elementLinkTitles", () => {
  it("names each kind's card, and joins the organizations", () => {
    expect(
      elementLinkTitles({
        business_process_name: "Credit Check",
        application_name: "SAP",
        data_object_name: "Sales Order",
        it_component_name: "Oracle DB",
        organizations: [{ name: "Sales" }, { name: "Finance" }],
      }),
    ).toEqual({
      process: "Credit Check",
      application: "SAP",
      data_object: "Sales Order",
      it_component: "Oracle DB",
      organization: "Sales, Finance",
    });
  });

  it("is empty for every kind when nothing is linked", () => {
    const empty = {
      process: "",
      application: "",
      data_object: "",
      it_component: "",
      organization: "",
    };
    expect(elementLinkTitles({})).toEqual(empty);
    expect(
      elementLinkTitles({
        business_process_name: null,
        application_name: null,
        data_object_name: null,
        it_component_name: null,
        organizations: null,
      }),
    ).toEqual(empty);
    expect(elementLinkTitles({ organizations: [] }).organization).toBe("");
  });

  it("feeds linkDotsFor: an unlinked element has no dots", () => {
    expect(linkDotsFor(elementLinkTitles({}), LINK_TYPE_COLORS)).toEqual([]);
  });
});

describe("linkDotCircles", () => {
  const dot = (kind: LinkDot["kind"], title = kind): LinkDot => ({
    kind,
    color: LINK_TYPE_COLORS[kind],
    title,
  });
  const at = (circles: ReturnType<typeof linkDotCircles>) => circles.map((c) => [c.cx, c.cy]);

  it("centres one 8px dot in a task's bottom row (bottom 14), with an outline inside the box", () => {
    const circles = linkDotCircles(
      [dot("application", "SAP")],
      { elementId: "t", position: { bottom: 14, left: 0 }, width: 100 },
      80,
    );
    // Row top = 80 - 14 = 66; the dot's centre is 4px below and mid-width.
    expect(circles).toEqual([
      { cx: 50, cy: 70, r: 3.5, color: LINK_TYPE_COLORS.application, title: "SAP", kind: "application" },
    ]);
  });

  it("spaces two and five dots 4px apart, the row centred", () => {
    const placement = { elementId: "t", position: { bottom: 14, left: 0 }, width: 100 };
    expect(at(linkDotCircles([dot("process"), dot("organization")], placement, 80))).toEqual([
      [44, 70],
      [56, 70],
    ]);
    const five = linkDotCircles(
      [dot("process"), dot("application"), dot("data_object"), dot("it_component"), dot("organization")],
      placement,
      80,
    );
    expect(at(five)).toEqual([
      [26, 70],
      [38, 70],
      [50, 70],
      [62, 70],
      [74, 70],
    ]);
    expect(five.map((c) => c.kind)).toEqual([
      "process",
      "application",
      "data_object",
      "it_component",
      "organization",
    ]);
    expect(five.map((c) => c.color)).toEqual(LINK_KIND_ORDER.map((k) => LINK_TYPE_COLORS[k]));
  });

  it("hangs 2px under a label (bottom -2), measured from the label's height", () => {
    const circles = linkDotCircles(
      [dot("data_object")],
      { elementId: "ev_label", position: { bottom: -2, left: 0 }, width: 90 },
      14,
    );
    expect(at(circles)).toEqual([[45, 20]]);
  });

  it("hangs just under a shape with a bottom marker (bottom -3)", () => {
    const circles = linkDotCircles(
      [dot("process")],
      { elementId: "c", position: { bottom: -3, left: 0 }, width: 100 },
      80,
    );
    expect(at(circles)).toEqual([[50, 87]]);
  });

  it("measures a lane's row from its top edge, whatever its height", () => {
    const placement = { elementId: "lane", position: { top: LANE_DOT_TOP_PX, left: 0 }, width: LANE_HEADER_PX };
    expect(at(linkDotCircles([dot("organization")], placement, 250))).toEqual([[15, 15]]);
    expect(at(linkDotCircles([dot("organization")], placement, 600))).toEqual([[15, 15]]);
  });

  it("is empty with no dots", () => {
    expect(
      linkDotCircles([], { elementId: "t", position: { bottom: 14, left: 0 }, width: 100 }, 80),
    ).toEqual([]);
  });
});

describe("drawLinkDotsSvg", () => {
  const SVG_NS = "http://www.w3.org/2000/svg";
  const task = { id: "task_1", x: 200, y: 100, width: 100, height: 80, label: null };
  const event = { id: "ev_1", x: 400, y: 122, width: 36, height: 36, label: { id: "ev_1_label", width: 90 } };
  const eventLabel = { id: "ev_1_label", x: 373, y: 165, width: 90, height: 14 };
  const idle = { id: "task_2", x: 500, y: 100, width: 100, height: 80, label: null };

  // The canvas's active layer holds every element's graphics, like
  // diagram-js's; `outside` holds graphics of another plane.
  function fakeViewer(
    shapes: Record<string, unknown>,
    graphics?: Record<string, Element | null>,
    outside: string[] = [],
  ) {
    const root = document.createElementNS(SVG_NS, "svg");
    const layer = document.createElementNS(SVG_NS, "g");
    const otherPlane = document.createElementNS(SVG_NS, "g");
    root.append(layer, otherPlane);
    const gfx: Record<string, Element | null> = graphics ?? {};
    if (!graphics) {
      for (const id of Object.keys(shapes)) {
        const g = document.createElementNS(SVG_NS, "g");
        g.setAttribute("data-element-id", id);
        (outside.includes(id) ? otherPlane : layer).appendChild(g);
        gfx[id] = g;
      }
    }
    const registry = {
      get: vi.fn((id: string) => shapes[id] ?? undefined),
      getGraphics: vi.fn((id: string) => gfx[id] ?? undefined),
    };
    const canvas = { getActiveLayer: () => layer };
    const viewer = {
      get: vi.fn((name: string) =>
        name === "elementRegistry" ? registry : name === "canvas" ? canvas : null,
      ),
    };
    return { viewer, registry, gfx, root, layer };
  }

  function dotsGroup(root: Element, id: string) {
    return root.querySelector(`g.${LINK_DOTS_LAYER_CLASS} > g.turboea-link-dots[data-element-id="${id}"]`);
  }

  function circlesOf(root: Element, id: string) {
    return Array.from(dotsGroup(root, id)?.querySelectorAll(":scope > circle") ?? []);
  }

  it("draws circles at the shape, or at its label, and returns the kinds in order", () => {
    const { viewer, gfx, root, layer } = fakeViewer({
      task_1: task,
      ev_1: event,
      ev_1_label: eventLabel,
      task_2: idle,
    });
    const kinds = drawLinkDotsSvg(
      viewer,
      [
        { bpmn_element_id: "task_1", application_name: "SAP", organizations: [{ name: "Sales" }, { name: "Ops" }] },
        { bpmn_element_id: "ghost", application_name: "Nowhere" },
        { bpmn_element_id: "ev_1", data_object_name: "Order" },
        { bpmn_element_id: "task_2" },
      ],
      { ...LINK_TYPE_COLORS, application: CARD_TYPE_COLORS.ITComponent },
    );
    expect(viewer.get).toHaveBeenCalledWith("elementRegistry");
    // Drawn in LINK_KIND_ORDER, not in the order the elements met them.
    expect(kinds).toEqual(["application", "data_object", "organization"]);

    // One layer, the active layer's LAST child, so nothing drawn later in the
    // export paints over a dot; each group sits at its element's translate.
    expect(layer.lastElementChild!.getAttribute("class")).toBe(LINK_DOTS_LAYER_CLASS);
    expect(root.querySelectorAll(`g.${LINK_DOTS_LAYER_CLASS}`)).toHaveLength(1);
    expect(dotsGroup(root, "task_1")!.getAttribute("transform")).toBe("translate(200 100)");
    expect(dotsGroup(root, "task_1")!.getAttribute("class")).toBe(LINK_DOTS_OVERLAY_TYPE);

    const onTask = circlesOf(root, "task_1");
    expect(onTask.map((c) => [c.getAttribute("cx"), c.getAttribute("cy")])).toEqual([
      ["44", "70"],
      ["56", "70"],
    ]);
    expect(onTask.map((c) => c.getAttribute("fill"))).toEqual([
      CARD_TYPE_COLORS.ITComponent,
      LINK_TYPE_COLORS.organization,
    ]);
    expect(onTask.map((c) => c.querySelector("title")?.textContent)).toEqual(["SAP", "Sales, Ops"]);
    expect(onTask.map((c) => c.getAttribute("class"))).toEqual([
      "turboea-link-dot turboea-link-dot-application",
      "turboea-link-dot turboea-link-dot-organization",
    ]);
    for (const c of onTask) {
      expect(c.namespaceURI).toBe(SVG_NS);
      expect(c.getAttribute("r")).toBe("3.5");
      expect(c.getAttribute("stroke")).toBe(BPM_LINK_DOT_OUTLINE);
      expect(c.getAttribute("stroke-width")).toBe("1");
    }

    // An event's dots hang under its label, measured from the label's height
    // and placed at the label's translate.
    expect(dotsGroup(root, "ev_1")).toBeNull();
    expect(dotsGroup(root, "ev_1_label")!.getAttribute("transform")).toBe("translate(373 165)");
    const onLabel = circlesOf(root, "ev_1_label");
    expect(onLabel.map((c) => [c.getAttribute("cx"), c.getAttribute("cy")])).toEqual([["45", "20"]]);
    expect(onLabel[0].getAttribute("fill")).toBe(LINK_TYPE_COLORS.data_object);

    // Nothing goes into an element's own graphics; nothing linked, no group.
    for (const g of Object.values(gfx)) expect(g!.childNodes).toHaveLength(0);
    expect(dotsGroup(root, "task_2")).toBeNull();
    expect(root.querySelectorAll("circle")).toHaveLength(3);
    expect(root.querySelectorAll("g.turboea-link-dots")).toHaveLength(2);
  });

  it("returns each kind once, however many elements carry it", () => {
    const { viewer } = fakeViewer({ task_1: task, task_2: idle });
    const kinds = drawLinkDotsSvg(
      viewer,
      [
        { bpmn_element_id: "task_1", application_name: "SAP" },
        { bpmn_element_id: "task_2", application_name: "CRM" },
      ],
      LINK_TYPE_COLORS,
    );
    expect(kinds).toEqual(["application"]);
  });

  it("writes a name as text, never as markup", () => {
    const { viewer, root } = fakeViewer({ task_1: task });
    drawLinkDotsSvg(viewer, [{ bpmn_element_id: "task_1", application_name: "<b>x</b>" }], LINK_TYPE_COLORS);
    const title = circlesOf(root, "task_1")[0].querySelector("title")!;
    expect(title.textContent).toBe("<b>x</b>");
    expect(title.children).toHaveLength(0);
  });

  it("draws nothing, and adds no layer, when the label or the graphics are not in the registry", () => {
    const noLabel = fakeViewer({ ev_1: event });
    expect(
      drawLinkDotsSvg(noLabel.viewer, [{ bpmn_element_id: "ev_1", data_object_name: "Order" }], LINK_TYPE_COLORS),
    ).toEqual([]);
    expect(noLabel.root.querySelectorAll("circle")).toHaveLength(0);
    expect(noLabel.root.querySelector(`g.${LINK_DOTS_LAYER_CLASS}`)).toBeNull();

    const noGfx = fakeViewer({ task_1: task }, { task_1: null });
    expect(
      drawLinkDotsSvg(noGfx.viewer, [{ bpmn_element_id: "task_1", application_name: "SAP" }], LINK_TYPE_COLORS),
    ).toEqual([]);
    expect(noGfx.layer.childNodes).toHaveLength(0);
  });

  it("draws nothing for a label the registry does not know, even when its graphics are in the active layer", () => {
    // The label's graphics exist and sit in the exported layer, but `get`
    // resolves the label to nothing: there is no origin to translate to.
    const labelGfx = document.createElementNS(SVG_NS, "g");
    labelGfx.setAttribute("data-element-id", "ev_1_label");
    const { viewer, registry, layer, root } = fakeViewer({ ev_1: event }, { ev_1_label: labelGfx });
    layer.appendChild(labelGfx);
    let kinds: unknown;
    expect(() => {
      kinds = drawLinkDotsSvg(
        viewer,
        [{ bpmn_element_id: "ev_1", data_object_name: "Order" }],
        LINK_TYPE_COLORS,
      );
    }).not.toThrow();
    expect(kinds).toEqual([]);
    expect(registry.get).toHaveBeenCalledWith("ev_1_label");
    expect(registry.getGraphics).toHaveBeenCalledWith("ev_1_label");
    expect(layer.contains(labelGfx)).toBe(true);
    expect(root.querySelectorAll("circle")).toHaveLength(0);
    expect(root.querySelector(`g.${LINK_DOTS_LAYER_CLASS}`)).toBeNull();
    expect(Array.from(layer.childNodes)).toEqual([labelGfx]);
    expect(labelGfx.childNodes).toHaveLength(0);
  });

  it("skips an element outside the active layer: another plane is not exported", () => {
    const inner = { id: "inner_1", x: 10, y: 10, width: 100, height: 80, label: null };
    const { viewer, root } = fakeViewer({ task_1: task, inner_1: inner }, undefined, ["inner_1"]);
    const kinds = drawLinkDotsSvg(
      viewer,
      [
        { bpmn_element_id: "inner_1", data_object_name: "Order" },
        { bpmn_element_id: "task_1", application_name: "SAP" },
      ],
      LINK_TYPE_COLORS,
    );
    expect(kinds).toEqual(["application"]);
    expect(dotsGroup(root, "inner_1")).toBeNull();
    expect(root.querySelectorAll("circle")).toHaveLength(1);
  });

  it("takes a height of 0 and an origin of 0,0 for a shape that carries none", () => {
    const { viewer, root } = fakeViewer({ t: { id: "t", width: 100 } });
    drawLinkDotsSvg(viewer, [{ bpmn_element_id: "t", application_name: "SAP" }], LINK_TYPE_COLORS);
    expect(circlesOf(root, "t")[0].getAttribute("cy")).toBe("-10");
    expect(dotsGroup(root, "t")!.getAttribute("transform")).toBe("translate(0 0)");
  });
});
