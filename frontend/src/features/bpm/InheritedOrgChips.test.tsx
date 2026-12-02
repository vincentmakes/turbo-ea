/**
 * The read-only chips for organisations a step inherits from its pool or lane.
 */
import { describe, it, expect, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import InheritedOrgChips from "./InheritedOrgChips";
import { inheritedFromKey, inheritedFromText } from "./inheritedOrgs";
import en from "@/i18n/locales/en/bpm.json";
import i18n from "@/i18n";

describe("inheritedFromKey", () => {
  it("names the lane or pool when it has a name", () => {
    expect(inheritedFromKey("lane", "Sales")).toEqual({ key: "inherited.fromLane", name: "Sales" });
    expect(inheritedFromKey("participant", "Acme")).toEqual({
      key: "inherited.fromPool",
      name: "Acme",
    });
  });

  it("says unnamed lane / pool when the container has no name", () => {
    expect(inheritedFromKey("lane", null)).toEqual({ key: "inherited.fromUnnamedLane" });
    expect(inheritedFromKey("participant", "  ")).toEqual({ key: "inherited.fromUnnamedPool" });
  });

  it("falls back to a kind-less wording when the payload has no type (a portal)", () => {
    expect(inheritedFromKey(undefined, "Finance")).toEqual({
      key: "inherited.fromContainer",
      name: "Finance",
    });
    expect(inheritedFromKey(null, undefined)).toEqual({ key: "inherited.fromAnyContainer" });
  });

  it("only names keys that exist in the English bundle", () => {
    const keys = en as Record<string, string>;
    for (const [type, name] of [
      ["lane", "x"],
      ["lane", null],
      ["participant", "x"],
      ["participant", null],
      [null, "x"],
      [null, null],
    ] as const) {
      expect(keys[inheritedFromKey(type, name).key]).toBeTruthy();
    }
  });
});

describe("inheritedFromText", () => {
  it("interpolates the container's name", () => {
    const t = i18n.getFixedT("en");
    expect(inheritedFromText(t, "lane", "Sales")).toBe("Inherited from lane Sales");
    expect(inheritedFromText(t, "participant", "Acme")).toBe("Inherited from pool Acme");
    expect(inheritedFromText(t, "lane", null)).toBe("Inherited from an unnamed lane");
  });
});

describe("InheritedOrgChips", () => {
  // First in the file on purpose: React warns about a list's keys once per
  // component, so a later test would not see the warning a bad key causes.
  it("keys every chip apart, with ids (in-app) and without (a portal)", () => {
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    render(
      <>
        <InheritedOrgChips
          organizations={[
            { id: "o1", name: "Sales Dept" },
            { id: "o2", name: "Finance" },
          ]}
        />
        <InheritedOrgChips organizations={[{ name: "Ops" }, { name: "Ops" }]} />
      </>,
    );
    expect(screen.getAllByTestId("inherited-org-chip")).toHaveLength(4);
    const keyWarnings = errors.mock.calls.filter((c) => /key/i.test(String(c[0])));
    errors.mockRestore();
    expect(keyWarnings).toEqual([]);
  });

  it("renders nothing when there is nothing inherited", () => {
    const { container } = render(<InheritedOrgChips organizations={[]} />);
    expect(container).toBeEmptyDOMElement();
    const { container: c2 } = render(<InheritedOrgChips organizations={null} />);
    expect(c2).toBeEmptyDOMElement();
  });

  it("renders one outlined chip per organisation, with no delete affordance", () => {
    render(
      <InheritedOrgChips
        organizations={[
          { id: "o1", name: "Sales Dept", from_type: "lane", from_name: "Sales" },
          { name: "Finance", from_name: "Back office" },
        ]}
      />,
    );
    const chips = screen.getAllByTestId("inherited-org-chip");
    expect(chips.map((c) => c.querySelector(".MuiChip-label")?.textContent)).toEqual(["Sales Dept", "Finance"]);
    for (const chip of chips) {
      expect(chip.className).toContain("MuiChip-outlined");
      expect(chip.querySelector(".MuiChip-deleteIcon")).toBeNull();
    }
  });

  it("says where the organisation came from on hover", async () => {
    const user = userEvent.setup();
    render(
      <InheritedOrgChips
        organizations={[{ id: "o1", name: "Sales Dept", from_type: "lane", from_name: "Sales" }]}
      />,
    );
    await user.hover(screen.getByTestId("inherited-org-chip"));
    await waitFor(() =>
      expect(screen.getByRole("tooltip")).toHaveTextContent("Inherited from lane Sales"),
    );
  });

  it("merges a host's denser chip styling", () => {
    render(
      <InheritedOrgChips
        organizations={[{ id: "o1", name: "Sales Dept" }]}
        chipSx={{ height: 20 }}
      />,
    );
    expect(screen.getByTestId("inherited-org-chip")).toHaveStyle({ height: "20px" });
  });

  it("draws every inherited chip with a dashed border, the mark of a link it does not own", () => {
    render(
      <InheritedOrgChips
        organizations={[{ id: "o1", name: "Sales Dept" }]}
        chipSx={{ height: 20 }}
      />,
    );
    expect(screen.getByTestId("inherited-org-chip")).toHaveStyle({ borderStyle: "dashed" });
  });

});
