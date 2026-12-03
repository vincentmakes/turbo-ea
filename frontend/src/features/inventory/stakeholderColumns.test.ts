import { describe, it, expect } from "vitest";
import {
  matchesInventoryStakeholders,
  parseRolesByType,
  rankFacetOptions,
  roleKeysByType,
  rolesOfType,
  stakeholderHolders,
  stakeholderTypesInPlay,
  unionStakeholderRoles,
  type RolesByType,
} from "./stakeholderColumns";
import { STAKEHOLDER_EMPTY_KEY } from "@/lib/stakeholderFilters";
import type { StakeholderRef } from "@/types";

const role = (key: string, label: string) => ({ key, label, description: null });

const BY_TYPE: RolesByType = {
  Application: [role("responsible", "App Responsible"), role("sponsor", "Sponsor")],
  ITComponent: [role("techOwner", "Tech Owner"), role("responsible", "IT Responsible")],
  Organization: [role("observer", "Observer")],
};

describe("parseRolesByType", () => {
  it("keeps well-formed roles and the fields the grid reads", () => {
    const parsed = parseRolesByType({
      Application: [
        { key: "responsible", label: "Responsible", description: "Owns it", translations: { de: { label: "V" } }, color: "#fff" },
      ],
    });
    expect(parsed).toEqual({
      Application: [
        { key: "responsible", label: "Responsible", description: "Owns it", translations: { de: { label: "V" } } },
      ],
    });
  });

  it("degrades junk to nothing", () => {
    expect(parseRolesByType(null)).toEqual({});
    expect(parseRolesByType([{ key: "x", label: "X" }])).toEqual({});
    expect(parseRolesByType("nope")).toEqual({});
    expect(
      parseRolesByType({
        A: "not a list",
        B: [null, { key: 3, label: "x" }, { key: "", label: "x" }, { key: "k" }, { key: "ok", label: "Ok" }],
      }),
    ).toEqual({ B: [{ key: "ok", label: "Ok", description: null }] });
  });

  it("rejects an array or a function that would otherwise read as types", () => {
    // Only the record guard stops these: an array of lists would read as type
    // "0", a function's own list property as a type of that name.
    expect(parseRolesByType([[{ key: "x", label: "X" }]])).toEqual({});
    const fn = Object.assign(() => undefined, { A: [{ key: "x", label: "X" }] });
    expect(parseRolesByType(fn)).toEqual({});
  });

  it("sets `translations` only when the role carries an object", () => {
    const parsed = parseRolesByType({
      A: [
        { key: "plain", label: "Plain" },
        { key: "junk", label: "Junk", translations: "de" },
        { key: "listed", label: "Listed", translations: ["de"] },
        { key: "nulled", label: "Nulled", translations: null },
      ],
    });
    for (const r of parsed.A) expect(Object.keys(r)).toEqual(["key", "label", "description"]);
  });

  it("reads a type key such as `constructor` as a plain key", () => {
    const parsed = parseRolesByType({ constructor: [{ key: "owner", label: "Owner" }] });
    expect(rolesOfType(parsed, "constructor").map((r) => r.key)).toEqual(["owner"]);
    expect(rolesOfType(parsed, "toString")).toEqual([]);
    expect(rolesOfType(parseRolesByType(null), "valueOf")).toEqual([]);
  });
});

describe("stakeholderTypesInPlay", () => {
  const metamodel = [{ key: "Application" }, { key: "ITComponent" }, { key: "Organization" }];
  const readable = [{ key: "Application" }, { key: "Organization" }];

  it("several selected: the selected types, in metamodel order", () => {
    expect(stakeholderTypesInPlay(["Organization", "Application"], metamodel, readable)).toEqual([
      "Application",
      "Organization",
    ]);
  });

  it("several selected that differ from the readable set: the selection, not the readable", () => {
    expect(stakeholderTypesInPlay(["ITComponent", "Application"], metamodel, readable)).toEqual([
      "Application",
      "ITComponent",
    ]);
  });

  it("exactly one selected is not a selection of several: every readable type", () => {
    expect(stakeholderTypesInPlay(["ITComponent"], metamodel, readable)).toEqual([
      "Application",
      "Organization",
    ]);
  });

  it("none selected: every readable type", () => {
    expect(stakeholderTypesInPlay([], metamodel, readable)).toEqual(["Application", "Organization"]);
  });
});

describe("unionStakeholderRoles", () => {
  it("orders by first appearance and labels from the first type defining the key", () => {
    const union = unionStakeholderRoles(BY_TYPE, ["Application", "ITComponent", "Organization"]);
    expect(union.map((r) => r.key)).toEqual(["responsible", "sponsor", "techOwner", "observer"]);
    const responsible = union[0];
    expect(responsible.role.label).toBe("App Responsible");
    expect(responsible.typeKeys).toEqual(["Application", "ITComponent"]);
    expect(union[2].typeKeys).toEqual(["ITComponent"]);
  });

  it("follows the given type order, and skips types with no roles", () => {
    const union = unionStakeholderRoles(BY_TYPE, ["ITComponent", "Missing", "Application"]);
    expect(union.map((r) => r.key)).toEqual(["techOwner", "responsible", "sponsor"]);
    expect(union[1].role.label).toBe("IT Responsible");
    expect(union[1].typeKeys).toEqual(["ITComponent", "Application"]);
  });

  it("lists a type once even when it defines a key twice or is given twice", () => {
    const dup: RolesByType = {
      Application: [role("responsible", "A"), role("responsible", "A again")],
      ITComponent: [role("responsible", "B")],
    };
    const union = unionStakeholderRoles(dup, ["Application", "ITComponent", "Application"]);
    expect(union).toHaveLength(1);
    expect(union[0].typeKeys).toEqual(["Application", "ITComponent"]);
    expect(union[0].role.label).toBe("A");
  });

  it("is empty with no types", () => {
    expect(unionStakeholderRoles(BY_TYPE, [])).toEqual([]);
  });
});

describe("stakeholderHolders", () => {
  it("groups refs by role", () => {
    const refs = [
      { id: "1", user_id: "u1", role: "responsible" },
      { id: "2", user_id: "u2", role: "responsible" },
      { id: "3", user_id: "u1", role: "observer" },
    ] as StakeholderRef[];
    expect(stakeholderHolders(refs)).toEqual({ responsible: ["u1", "u2"], observer: ["u1"] });
    expect(stakeholderHolders(undefined)).toEqual({});
    expect(stakeholderHolders(null)).toEqual({});
  });

  it("keeps only the roles the card's type defines when given them", () => {
    const refs = [
      { id: "1", user_id: "u1", role: "responsible" },
      { id: "2", user_id: "u2", role: "archived" },
    ] as StakeholderRef[];
    expect(stakeholderHolders(refs, new Set(["responsible"]))).toEqual({ responsible: ["u1"] });
    expect(stakeholderHolders(refs, new Set())).toEqual({});
  });

  it("does not crash on a role keyed like an Object.prototype member", () => {
    const refs = [
      { id: "1", user_id: "u1", role: "constructor" },
      { id: "2", user_id: "u2", role: "toString" },
      { id: "3", user_id: "u3", role: "constructor" },
    ] as StakeholderRef[];
    expect(stakeholderHolders(refs)).toEqual({ constructor: ["u1", "u3"], toString: ["u2"] });
    expect(stakeholderHolders([], new Set(["constructor"]))).toEqual({});
  });
});

describe("roleKeysByType", () => {
  it("maps every type to its role keys", () => {
    const map = roleKeysByType(BY_TYPE);
    expect([...map.keys()]).toEqual(["Application", "ITComponent", "Organization"]);
    expect([...map.get("ITComponent")!]).toEqual(["techOwner", "responsible"]);
    expect(roleKeysByType({}).size).toBe(0);
  });
});

describe("matchesInventoryStakeholders", () => {
  const applicable = new Set(["sponsor", "responsible"]);
  const hasSponsor = new Set(["sponsor", "responsible"]);
  const noSponsor = new Set(["responsible"]);

  it("(empty) matches only a card whose type defines the role", () => {
    const picks = { sponsor: [STAKEHOLDER_EMPTY_KEY] };
    expect(matchesInventoryStakeholders({}, picks, applicable, hasSponsor)).toBe(true);
    expect(matchesInventoryStakeholders({}, picks, applicable, noSponsor)).toBe(false);
    expect(matchesInventoryStakeholders({ sponsor: ["u1"] }, picks, applicable, hasSponsor)).toBe(false);
  });

  it("OR within a role, AND across roles", () => {
    const picks = { sponsor: ["u1", "u2"], responsible: ["u3"] };
    expect(
      matchesInventoryStakeholders({ sponsor: ["u2"], responsible: ["u3"] }, picks, applicable, hasSponsor),
    ).toBe(true);
    expect(matchesInventoryStakeholders({ sponsor: ["u2"] }, picks, applicable, hasSponsor)).toBe(false);
  });

  it("a pick of people never matches a type without the role, even with a leftover assignment", () => {
    const picks = { sponsor: ["u1", STAKEHOLDER_EMPTY_KEY] };
    expect(matchesInventoryStakeholders({}, picks, applicable, noSponsor)).toBe(false);
    expect(matchesInventoryStakeholders({ sponsor: ["u1"] }, picks, applicable, noSponsor)).toBe(false);
    expect(
      matchesInventoryStakeholders({ sponsor: ["u1"] }, { sponsor: ["u1"] }, applicable, noSponsor),
    ).toBe(false);
    expect(
      matchesInventoryStakeholders({ sponsor: ["u1"] }, { sponsor: ["u1"] }, applicable, hasSponsor),
    ).toBe(true);
  });

  it("ignores picks on roles that are not applicable", () => {
    expect(matchesInventoryStakeholders({}, { ghost: ["u1"] }, applicable, hasSponsor)).toBe(true);
    expect(matchesInventoryStakeholders({}, { ghost: ["u1"] }, applicable, new Set())).toBe(true);
  });

  it("treats missing holders as nobody", () => {
    const picks = { sponsor: [STAKEHOLDER_EMPTY_KEY] };
    expect(matchesInventoryStakeholders(undefined, picks, applicable, hasSponsor)).toBe(true);
    expect(matchesInventoryStakeholders(undefined, { sponsor: ["u1"] }, applicable, hasSponsor)).toBe(
      false,
    );
  });

  it("works end to end for a role keyed `constructor`", () => {
    const refs = [{ id: "1", user_id: "u1", role: "constructor" }] as StakeholderRef[];
    const typeRoles = new Set(["constructor"]);
    const both = new Set(["constructor", "toString"]);
    const holders = stakeholderHolders(refs, typeRoles);
    expect(matchesInventoryStakeholders(holders, { constructor: ["u1"] }, both, typeRoles)).toBe(true);
    expect(matchesInventoryStakeholders(holders, { constructor: ["u2"] }, both, typeRoles)).toBe(false);
    expect(
      matchesInventoryStakeholders(
        stakeholderHolders([], typeRoles),
        { constructor: [STAKEHOLDER_EMPTY_KEY] },
        both,
        typeRoles,
      ),
    ).toBe(true);
    // `toString` is not a role of this type: a pick on it never matches.
    expect(
      matchesInventoryStakeholders(holders, { toString: [STAKEHOLDER_EMPTY_KEY] }, both, typeRoles),
    ).toBe(false);
  });
});

describe("rankFacetOptions", () => {
  const options = [
    { key: "1", label: "Maria Jansen" },
    { key: "2", label: "Jan Berg" },
    { key: "3", label: "Anja Jansen" },
    { key: "4", label: "Bob" },
  ];

  it("keeps everything for an empty query", () => {
    expect(rankFacetOptions(options, "  ")).toEqual(options);
  });

  it("filters on the raw input and ranks starts-with before word starts and contains", () => {
    expect(rankFacetOptions(options, "jan").map((o) => o.key)).toEqual(["2", "3", "1"]);
    expect(rankFacetOptions(options, "zzz")).toEqual([]);
  });

  it("keeps an exact match, ranked first", () => {
    expect(rankFacetOptions(options, "bob").map((o) => o.key)).toEqual(["4"]);
    expect(rankFacetOptions(options, "Jan Berg").map((o) => o.key)).toEqual(["2"]);
  });
});
