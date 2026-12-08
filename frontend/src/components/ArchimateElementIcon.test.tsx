import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import ArchimateElementIcon from "./ArchimateElementIcon";
import { ARCHIMATE_ICONS } from "@/lib/archimateIcons";

describe("ArchimateElementIcon", () => {
  it("renders the element's drawing as an img with a data URI", () => {
    const { container } = render(<ArchimateElementIcon elementId="application-component" />);
    const img = container.querySelector("img")!;
    expect(img.getAttribute("src")).toBe(ARCHIMATE_ICONS["application-component"]);
    expect(img.getAttribute("src")).toMatch(/^data:image\/svg\+xml,/);
    // Decorative beside a label by default.
    expect(img.getAttribute("alt")).toBe("");
  });

  it("takes an alt text and a size", () => {
    const { container } = render(<ArchimateElementIcon elementId="goal" size={16} alt="Goal" />);
    const img = container.querySelector("img")!;
    expect(img.getAttribute("alt")).toBe("Goal");
    expect(getComputedStyle(img).width).toBe("24px");
    expect(getComputedStyle(img).height).toBe("16px");
  });

  it("puts the unfilled Grouping on a backdrop, and no filled element", () => {
    const grouping = render(<ArchimateElementIcon elementId="grouping" />).container.querySelector("img")!;
    const node = render(<ArchimateElementIcon elementId="node" />).container.querySelector("img")!;
    const plain = document.body.appendChild(document.createElement("img"));
    expect(getComputedStyle(node).backgroundColor).toBe(getComputedStyle(plain).backgroundColor);
    expect(getComputedStyle(grouping).backgroundColor).not.toBe(getComputedStyle(plain).backgroundColor);
    plain.remove();
  });

  it.each([["not-an-element"], [null], [undefined], ["toString"]])("renders nothing for %s", (id) => {
    const { container } = render(<ArchimateElementIcon elementId={id} />);
    expect(container.firstChild).toBeNull();
  });
});

describe("ArchimateElementIcon — layout", () => {
  it("is a block, so no inline baseline gap sits under the drawing", () => {
    const { container } = render(<ArchimateElementIcon elementId="goal" />);
    expect(getComputedStyle(container.querySelector("img")!).display).toBe("block");
  });
});
