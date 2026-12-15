import { describe, expect, it } from "vitest";
import { buildViewerSrc, EMPTY_DIAGRAM } from "./viewerSrc";

describe("buildViewerSrc", () => {
  it("opens DrawIO's lightbox without chrome, with page navigation, and the XML in the fragment", () => {
    const xml = '<mxfile><diagram name="A"/><diagram name="B & C"/></mxfile>';
    const src = buildViewerSrc(xml);
    const [base, fragment] = src.split("#R");
    expect(base).toBe("/drawio/index.html?lightbox=1&chrome=0&nav=1");
    expect(decodeURIComponent(fragment)).toBe(xml);
    expect(fragment).not.toContain("&");
  });

  it("has an empty one-page canvas to fall back on", () => {
    expect(EMPTY_DIAGRAM).toBe(
      '<mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/></root></mxGraphModel>',
    );
  });
});
