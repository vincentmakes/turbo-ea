import { describe, expect, it, vi } from "vitest";
import { EMPTY_FILTER_KEY } from "@/components/FilterSelect";
import {
  STAKEHOLDER_EMPTY_KEY,
  appliedStakeholderFilters,
  buildStakeholderFacets,
  countStakeholderPicks,
  hasStakeholderPicks,
  matchesStakeholderFilters,
  sanitizeStakeholderFilters,
  stakeholderRoleKeys,
  unshownStakeholderPicks,
} from "./stakeholderFilters";

const E = STAKEHOLDER_EMPTY_KEY;
const BOTH = new Set(["sponsor", "owner"]);

describe("STAKEHOLDER_EMPTY_KEY", () => {
  it("is the filter section's (empty) key", () => {
    expect(STAKEHOLDER_EMPTY_KEY).toBe(EMPTY_FILTER_KEY);
  });

  it("is the stored (empty) pick, as the module defines it", async () => {
    // Loaded fresh: the constant is read where it is defined, not from a
    // module another test file loaded first.
    vi.resetModules();
    const fresh = await import("./stakeholderFilters");
    expect(fresh.STAKEHOLDER_EMPTY_KEY).toBe("__empty__");
  });
});

describe("matchesStakeholderFilters", () => {
  const card = { sponsor: ["anna", "ben"], owner: ["carla"] };

  it("narrows nothing without an applicable set", () => {
    expect(matchesStakeholderFilters(card, { sponsor: ["zoe"] }, undefined)).toBe(true);
    expect(matchesStakeholderFilters(card, { sponsor: ["zoe"] }, null)).toBe(true);
  });

  it("skips a role that is not applicable", () => {
    expect(matchesStakeholderFilters(card, { gone: ["zoe"] }, BOTH)).toBe(true);
    expect(matchesStakeholderFilters(card, { sponsor: ["zoe"] }, new Set(["owner"]))).toBe(true);
  });

  it("matches one of the picked people (OR within a role)", () => {
    expect(matchesStakeholderFilters(card, { sponsor: ["zoe", "ben"] }, BOTH)).toBe(true);
    expect(matchesStakeholderFilters(card, { sponsor: ["zoe"] }, BOTH)).toBe(false);
  });

  it("does not match the same person in another role", () => {
    expect(matchesStakeholderFilters(card, { sponsor: ["carla"] }, BOTH)).toBe(false);
  });

  it("(empty) matches a card where nobody holds the role", () => {
    expect(matchesStakeholderFilters({ owner: ["carla"] }, { sponsor: [E] }, BOTH)).toBe(true);
    expect(matchesStakeholderFilters({ sponsor: [] }, { sponsor: [E] }, BOTH)).toBe(true);
    expect(matchesStakeholderFilters(card, { sponsor: [E] }, BOTH)).toBe(false);
  });

  it("does not match a card holding only another role", () => {
    expect(matchesStakeholderFilters({ owner: ["anna"] }, { sponsor: ["anna"] }, BOTH)).toBe(false);
  });

  it("mixes (empty) with people", () => {
    const picks = { sponsor: [E, "anna"] };
    expect(matchesStakeholderFilters({}, picks, BOTH)).toBe(true);
    expect(matchesStakeholderFilters({ sponsor: ["anna"] }, picks, BOTH)).toBe(true);
    expect(matchesStakeholderFilters({ sponsor: ["ben"] }, picks, BOTH)).toBe(false);
  });

  it("ANDs across roles", () => {
    expect(matchesStakeholderFilters(card, { sponsor: ["anna"], owner: ["carla"] }, BOTH)).toBe(true);
    expect(matchesStakeholderFilters(card, { sponsor: ["anna"], owner: ["ben"] }, BOTH)).toBe(false);
  });

  it("reads undefined holders as nobody", () => {
    expect(matchesStakeholderFilters(undefined, { sponsor: ["anna"] }, BOTH)).toBe(false);
    expect(matchesStakeholderFilters(undefined, { sponsor: [E] }, BOTH)).toBe(true);
  });

  it("ignores a role with no picks and no picks at all", () => {
    expect(matchesStakeholderFilters(undefined, { sponsor: [] }, BOTH)).toBe(true);
    expect(matchesStakeholderFilters(undefined, undefined, BOTH)).toBe(true);
  });
});

describe("sanitizeStakeholderFilters", () => {
  it("keeps string picks per role", () => {
    expect(sanitizeStakeholderFilters({ sponsor: ["a", E] })).toEqual({ sponsor: ["a", E] });
  });

  it("drops non-strings, empty lists and non-array values", () => {
    expect(
      sanitizeStakeholderFilters({ sponsor: ["a", 3, null], owner: [], x: "a", y: [1] }),
    ).toEqual({ sponsor: ["a"] });
  });

  it("is empty for non-object input", () => {
    for (const bad of [undefined, null, "x", 3, ["a"], true]) {
      expect(sanitizeStakeholderFilters(bad)).toEqual({});
    }
  });

  it("is empty for an array of lists, which would otherwise read as roles 0, 1, …", () => {
    expect(sanitizeStakeholderFilters([["u1"], ["u2"]])).toEqual({});
  });
});

describe("counting", () => {
  const picks = { sponsor: ["a", E], owner: ["b"], gone: ["c"], empty: [] };

  it("counts only applicable picks", () => {
    expect(countStakeholderPicks(picks, BOTH)).toBe(3);
    expect(countStakeholderPicks(picks, new Set(["owner"]))).toBe(1);
    expect(countStakeholderPicks(picks, undefined)).toBe(0);
    expect(countStakeholderPicks(undefined, BOTH)).toBe(0);
  });

  it("lists the applied picks", () => {
    expect(appliedStakeholderFilters(picks, BOTH)).toEqual([
      ["sponsor", ["a", E]],
      ["owner", ["b"]],
    ]);
    expect(appliedStakeholderFilters(picks, undefined)).toEqual([]);
  });

  it("tells whether any raw pick is present, applicability aside", () => {
    expect(hasStakeholderPicks(picks)).toBe(true);
    expect(hasStakeholderPicks({ sponsor: [] })).toBe(false);
    expect(hasStakeholderPicks({})).toBe(false);
    expect(hasStakeholderPicks(undefined)).toBe(false);
  });

  it("derives the applicable set from the payload's roles", () => {
    expect(stakeholderRoleKeys(undefined)).toBeUndefined();
    expect(stakeholderRoleKeys(null)).toBeUndefined();
    expect([...(stakeholderRoleKeys([{ key: "sponsor", label: "S" }]) ?? [])]).toEqual(["sponsor"]);
    expect(stakeholderRoleKeys([])?.size).toBe(0);
  });
});

describe("buildStakeholderFacets", () => {
  const roles = [
    { key: "sponsor", label: "Sponsor" },
    { key: "owner", label: "Owner", translations: { label: { de: "Eigentümer" } } },
  ];
  const people = [
    { id: "u1", display_name: "Carla" },
    { id: "u2", display_name: "Anna" },
    { id: "u3", display_name: "Ben" },
    { id: "u4", display_name: "Dora" },
  ];
  const items = [
    { stakeholders: { sponsor: ["u1", "u2"], owner: ["u3"] } },
    { stakeholders: { sponsor: ["u2"] } },
    { stakeholders: null },
    {},
  ];

  it("is empty without roles", () => {
    expect(
      buildStakeholderFacets({ roles: undefined, people, items, noLongerAssigned: "gone" }),
    ).toEqual([]);
  });

  it("offers per role only its holders, sorted by name", () => {
    expect(buildStakeholderFacets({ roles, people, items, noLongerAssigned: "gone" })).toEqual([
      {
        roleKey: "sponsor",
        role: roles[0],
        options: [
          { key: "u2", label: "Anna" },
          { key: "u1", label: "Carla" },
        ],
      },
      { roleKey: "owner", role: roles[1], options: [{ key: "u3", label: "Ben" }] },
    ]);
  });

  it("still offers a picked person no longer among the holders", () => {
    const facets = buildStakeholderFacets({
      roles,
      people,
      items,
      picks: { owner: ["u4", "u9", E, "u3"] },
      noLongerAssigned: "No longer assigned",
    });
    expect(facets[1].options).toEqual([
      { key: "u3", label: "Ben" },
      { key: "u4", label: "Dora" },
      { key: "u9", label: "No longer assigned" },
    ]);
    expect(facets[0].options.map((o) => o.key)).toEqual(["u2", "u1"]);
  });

  it("does not offer a holder the people list does not name", () => {
    const facets = buildStakeholderFacets({
      roles: [roles[0]],
      people,
      items: [{ stakeholders: { sponsor: ["u2", "u-unknown"] } }],
      noLongerAssigned: "gone",
    });
    expect(facets[0].options).toEqual([{ key: "u2", label: "Anna" }]);
  });

  it("offers a role nobody holds with no people", () => {
    expect(
      buildStakeholderFacets({
        roles: [{ key: "x", label: "X" }],
        people: undefined,
        items,
        noLongerAssigned: "gone",
      }),
    ).toEqual([{ roleKey: "x", role: { key: "x", label: "X" }, options: [] }]);
  });
});

describe("unshownStakeholderPicks", () => {
  it("keeps the picks of roles no facet offers, empty lists left out", () => {
    const picks = { sponsor: ["a"], gone: ["b", E], none: [] };
    expect(unshownStakeholderPicks(picks, [{ roleKey: "sponsor" }])).toEqual({ gone: ["b", E] });
    expect(unshownStakeholderPicks(picks, [])).toEqual({ sponsor: ["a"], gone: ["b", E] });
    expect(unshownStakeholderPicks({}, [])).toEqual({});
  });
});
