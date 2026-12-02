import { describe, it, expect } from "vitest";
import {
  matchesInventoryStakeholders,
  parseRolesByType,
  rankFacetOptions,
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

  it("a pick of people excludes a type without the role unless it still holds it", () => {
    const picks = { sponsor: ["u1", STAKEHOLDER_EMPTY_KEY] };
    expect(matchesInventoryStakeholders({}, picks, applicable, noSponsor)).toBe(false);
    expect(matchesInventoryStakeholders({ sponsor: ["u1"] }, picks, applicable, noSponsor)).toBe(true);
  });

  it("ignores picks on roles that are not applicable", () => {
    expect(matchesInventoryStakeholders({}, { ghost: ["u1"] }, applicable, hasSponsor)).toBe(true);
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
});
