import { describe, it, expect } from "vitest";

import { hasExplicitFill, opensElementPopover } from "./BpmnViewer";

/**
 * Builds a stub standing in for a bpmn-js element's DI, which exposes its
 * attributes through a moddle `get(name)` accessor.
 */
function elementWithDi(attrs: Record<string, string | undefined>) {
  return { di: { get: (name: string) => attrs[name] } };
}

describe("hasExplicitFill", () => {
  it("detects a BPMN-in-Color fill", () => {
    expect(hasExplicitFill(elementWithDi({ "color:background-color": "#BBDEFB" }))).toBe(true);
  });

  it("detects the legacy bpmn.io bioc fill", () => {
    expect(hasExplicitFill(elementWithDi({ "bioc:fill": "#FFE0B2" }))).toBe(true);
  });

  it("is false for a shape carrying no colour, so the automation tint still applies", () => {
    expect(hasExplicitFill(elementWithDi({}))).toBe(false);
  });

  it("ignores a border colour set without a fill", () => {
    // Only the fill competes with the automation tint; a stroke-only colour
    // must not suppress it.
    expect(hasExplicitFill(elementWithDi({ "color:border-color": "#0D4372" }))).toBe(false);
  });

  it("is false for elements with no di, and for missing elements", () => {
    expect(hasExplicitFill({})).toBe(false);
    expect(hasExplicitFill(null)).toBe(false);
    expect(hasExplicitFill(undefined)).toBe(false);
  });
});

describe("escapeHtml", () => {
  it("neutralises markup in a card name before it lands in an overlay", async () => {
    const { escapeHtml } = await import("./BpmnViewer");
    expect(escapeHtml(`<b>R&D</b> "Credit" 'Check'`)).toBe(
      "&lt;b&gt;R&amp;D&lt;/b&gt; &quot;Credit&quot; &#39;Check&#39;",
    );
  });

  it("leaves a plain name untouched", async () => {
    const { escapeHtml } = await import("./BpmnViewer");
    expect(escapeHtml("Order to Cash")).toBe("Order to Cash");
  });
});

describe("opensElementPopover", () => {
  const row = (element_type: string) => ({
    bpmn_element_id: "x",
    element_type,
    is_automated: false,
  });

  it("opens the popover for a step, an event, a gateway and an artefact", () => {
    for (const type of ["task", "userTask", "startEvent", "exclusiveGateway", "dataObjectReference"]) {
      expect(opensElementPopover(row(type)), type).toBe(true);
    }
  });

  it("never opens it for a pool or lane — a lane fills its pool's background", () => {
    expect(opensElementPopover(row("participant"))).toBe(false);
    expect(opensElementPopover(row("lane"))).toBe(false);
  });

  it("opens nothing for an element the payload does not list", () => {
    expect(opensElementPopover(undefined)).toBe(false);
    expect(opensElementPopover(null)).toBe(false);
  });
});
