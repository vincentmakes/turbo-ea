/**
 * Role keys that are `Object.prototype` members. The role key pattern admits
 * `constructor`, `toString` and `valueOf`; every role-keyed lookup must read
 * an OWN property, or a role nobody picked hands back a function.
 */
import { describe, it, expect } from "vitest";
import {
  STAKEHOLDER_EMPTY_KEY,
  buildStakeholderFacets,
  matchesStakeholderFilters,
  roleList,
  sanitizeStakeholderFilters,
} from "./stakeholderFilters";

const applicable = new Set(["constructor", "toString"]);

describe("roleList", () => {
  it("reads own entries only", () => {
    expect(roleList({ constructor: ["u1"] }, "constructor")).toEqual(["u1"]);
    expect(roleList({}, "constructor")).toEqual([]);
    expect(roleList({}, "toString")).toEqual([]);
    expect(roleList(null, "constructor")).toEqual([]);
    expect(roleList(undefined, "valueOf")).toEqual([]);
  });
});

describe("sanitizeStakeholderFilters", () => {
  it("keeps a legitimate role key `constructor`", () => {
    expect(sanitizeStakeholderFilters({ constructor: ["u1"], valueOf: ["u2", 3] })).toEqual({
      constructor: ["u1"],
      valueOf: ["u2"],
    });
  });

  it("is not fooled by a `__proto__` entry", () => {
    const parsed: unknown = JSON.parse('{"__proto__": ["u1"], "constructor": ["u2"]}');
    const out = sanitizeStakeholderFilters(parsed);
    expect(Object.getPrototypeOf(out)).toBe(Object.prototype);
    expect(Object.keys(out)).toEqual(["constructor"]);
    expect(out.constructor).toEqual(["u2"]);
    const only = sanitizeStakeholderFilters(JSON.parse('{"__proto__": ["u1"]}'));
    expect(Object.getPrototypeOf(only)).toBe(Object.prototype);
    expect(only).toEqual({});
  });
});

describe("matchesStakeholderFilters", () => {
  it("does not mistake an inherited member for holders", () => {
    // The card holds no `constructor` role: "(empty)" matches, a person does not.
    expect(matchesStakeholderFilters({}, { constructor: [STAKEHOLDER_EMPTY_KEY] }, applicable)).toBe(
      true,
    );
    expect(matchesStakeholderFilters({}, { constructor: ["u1"] }, applicable)).toBe(false);
    expect(matchesStakeholderFilters({ constructor: ["u1"] }, { constructor: ["u1"] }, applicable)).toBe(
      true,
    );
  });
});

describe("buildStakeholderFacets", () => {
  it("offers holders of a `constructor` role and no one for an unheld `toString`", () => {
    const facets = buildStakeholderFacets({
      roles: [
        { key: "constructor", label: "Builder" },
        { key: "toString", label: "Writer" },
      ],
      people: [
        { id: "u1", display_name: "Una" },
        { id: "u2", display_name: "Dos" },
      ],
      items: [{ stakeholders: { constructor: ["u1"] } }, { stakeholders: {} }, {}],
      picks: { constructor: ["u2"] },
      noLongerAssigned: "gone",
    });
    expect(facets.map((f) => [f.roleKey, f.options])).toEqual([
      [
        "constructor",
        [
          { key: "u1", label: "Una" },
          { key: "u2", label: "Dos" },
        ],
      ],
      ["toString", []],
    ]);
  });
});
