/**
 * useApprovalReasons (#1494): the backend's approval blockers as the reasons
 * the card page lists, each with a stable key (React list key) and the place
 * it is fixed. CardDetail's approval suites cover the rendering; this pins
 * the keys and the fallbacks for a type the metamodel does not describe.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, renderHook } from "@testing-library/react";
import i18n from "@/i18n";

vi.mock("@/hooks/useMetamodel", () => import("@/test/hooks").then((m) => m.useMetamodelModule()));

import { useApprovalReasons } from "./approvalReasons";
import { hookState, withMetamodel } from "@/test/hooks";
import { makeCardType, makeField, makeRelationType, makeSection } from "@/test/fixtures/metamodel";
import type { ApprovalBlockers, CardType } from "@/types";

const APP = makeCardType({
  key: "Application",
  label: "Application",
  fields_schema: [
    // A section with no field list must not break the lookup.
    { section: "Empty" } as unknown as ReturnType<typeof makeSection>,
    makeSection({
      section: "Ownership",
      fields: [makeField({ key: "owner", label: "Business Owner", required: true })],
    }),
  ],
});
const BARE = { ...makeCardType({ key: "Bare", label: "Bare" }), fields_schema: undefined } as
  unknown as CardType;
const ITC = makeCardType({ key: "ITComponent", label: "IT Component" });
const RUNS_ON = makeRelationType({
  key: "relAppToITC",
  label: "runs on",
  reverse_label: "hosts",
  source_type_key: "Application",
  target_type_key: "ITComponent",
});

const ALL: ApprovalBlockers = {
  missing_required_fields: [{ key: "owner", label: "owner (backend)", section: "Ownership" }],
  missing_relations: [
    { key: "relAppToITC", label: "runs on", side: "target", other_type_key: "ITComponent" },
  ],
  missing_tag_groups: [{ id: "g1", name: "Criticality" }],
  data_quality: { score: 33, minimum: 70 },
};

beforeEach(() => {
  hookState.reset();
  withMetamodel([APP, BARE, ITC], [RUNS_ON]);
});

function reasons(cardType: string | undefined, b: ApprovalBlockers = ALL) {
  const { result } = renderHook(() => useApprovalReasons(cardType));
  return result.current(b);
}

describe("useApprovalReasons", () => {
  it("keys each reason by its kind and identity, in the menu's order", () => {
    expect(reasons("Application").map((r) => [r.key, r.label])).toEqual([
      ["field:owner", "Required field: Business Owner"],
      ["relation:relAppToITC:target", "Relation: hosts (IT Component)"],
      ["tag_group:g1", "Tag group: Criticality"],
      ["data_quality", "Data quality 33%, minimum 70%"],
    ]);
  });

  it("names fields by the backend's label when the type is unknown or has no fields", () => {
    for (const type of ["Gone", "Bare", undefined]) {
      const [field] = reasons(type);
      expect(field.key).toBe("field:owner");
      expect(field.label).toBe("Required field: owner (backend)");
    }
  });
});

describe("useApprovalReasons — mandatory built-in attributes (#1527)", () => {
  // A custom field keyed like a built-in must not lend its label to the built-in.
  const CLASH = makeCardType({
    key: "Clash",
    label: "Clash",
    fields_schema: [
      makeSection({
        section: "Details",
        fields: [makeField({ key: "description", label: "Long text", required: true })],
      }),
    ],
  });

  const builtins: ApprovalBlockers = {
    missing_required_fields: [
      { key: "description", label: "Long text (backend)", section: "Details", kind: "field" },
      { key: "description", label: "Description", section: null, kind: "builtin" },
      { key: "lifecycle", label: "Lifecycle", section: null, kind: "builtin" },
      { key: "subtype", label: "Subtype", section: null, kind: "builtin" },
      { key: "owner_team", label: "Owner team", section: null, kind: "builtin" },
    ],
    missing_relations: [],
    missing_tag_groups: [],
    data_quality: null,
  };

  it("names each built-in in the user's language, apart from a field keyed the same", () => {
    withMetamodel([CLASH], []);
    expect(reasons("Clash", builtins).map((r) => [r.key, r.label])).toEqual([
      ["field:description", "Required field: Long text"],
      ["builtin:description", "Required field: Description"],
      ["builtin:lifecycle", "Required field: Lifecycle"],
      ["builtin:subtype", "Required field: Subtype"],
      // A key this build does not know falls back to the server's label.
      ["builtin:owner_team", "Required field: Owner team"],
    ]);
  });

  it("jumps to where each built-in is filled; Subtype has nowhere to jump", () => {
    withMetamodel([CLASH], []);
    expect(reasons("Clash", builtins).map((r) => r.jump)).toEqual([
      {
        tab: "card",
        anchor: "card-section-custom-details",
        sectionAnchor: "card-section-custom-details",
        fieldKey: "description",
      },
      { tab: "card", anchor: "card-section-description", sectionAnchor: "card-section-description" },
      { tab: "card", anchor: "card-section-lifecycle", sectionAnchor: "card-section-lifecycle" },
      null,
      null,
    ]);
  });

  it("falls back to the key when an unknown built-in comes with no label", () => {
    const [r] = reasons("Application", {
      ...builtins,
      missing_required_fields: [{ key: "mystery", label: "", section: null, kind: "builtin" }],
    });
    expect(r.label).toBe("Required field: mystery");
  });
});

describe("useApprovalReasons — required stakeholder roles (#1527)", () => {
  // A field keyed like the role must not lend its label to the role.
  const CLASH = makeCardType({
    key: "Clash",
    label: "Clash",
    fields_schema: [
      makeSection({
        section: "Details",
        fields: [makeField({ key: "sponsor", label: "Sponsor field", required: true })],
      }),
    ],
  });
  const roles: ApprovalBlockers = {
    missing_required_fields: [
      { key: "sponsor", label: "Sponsor field (backend)", section: "Details", kind: "field" },
      { key: "subtype", label: "Subtype", section: null, kind: "builtin" },
      {
        key: "sponsor",
        label: "Sponsor",
        section: null,
        kind: "stakeholder_role",
        translations: { label: { de: "Auftraggeber" } },
      },
      { key: "ghost", label: "", section: null, kind: "stakeholder_role", translations: null },
    ],
    missing_relations: [],
    missing_tag_groups: [],
    data_quality: null,
  };

  it("lists a role after the fields and built-ins, under its own key and reason", () => {
    withMetamodel([CLASH], []);
    expect(reasons("Clash", roles).map((r) => [r.key, r.label])).toEqual([
      ["field:sponsor", "Required field: Sponsor field"],
      ["builtin:subtype", "Required field: Subtype"],
      ["role:sponsor", "Required stakeholder role: Sponsor"],
      // No label from the server: the key, never an empty name.
      ["role:ghost", "Required stakeholder role: ghost"],
    ]);
  });

  it("jumps a role to the Stakeholders tab", () => {
    withMetamodel([CLASH], []);
    const jumps = reasons("Clash", roles).map((r) => r.jump);
    expect(jumps[2]).toEqual({ tab: "stakeholders" });
    expect(jumps[3]).toEqual({ tab: "stakeholders" });
    expect(jumps[0]).not.toEqual({ tab: "stakeholders" });
  });

  it("names a role in the user's language from its translations", async () => {
    withMetamodel([CLASH], []);
    await act(async () => {
      await i18n.changeLanguage("de");
    });
    try {
      const labels = reasons("Clash", roles).map((r) => r.label);
      expect(labels[2]).toMatch(/Auftraggeber$/);
      expect(labels[2]).not.toMatch(/Sponsor/);
    } finally {
      await act(async () => {
        await i18n.changeLanguage("en");
      });
    }
  });
});

describe("builtinJumpTarget", () => {
  it("knows the two built-ins with a place on the page", async () => {
    const { builtinJumpTarget } = await import("./approvalReasons");
    expect(builtinJumpTarget("description")).toEqual({
      tab: "card",
      anchor: "card-section-description",
      sectionAnchor: "card-section-description",
    });
    expect(builtinJumpTarget("lifecycle")).toEqual({
      tab: "card",
      anchor: "card-section-lifecycle",
      sectionAnchor: "card-section-lifecycle",
    });
    // Stakeholders is required per role now, never as a built-in.
    expect(builtinJumpTarget("stakeholders")).toBeNull();
    expect(builtinJumpTarget("subtype")).toBeNull();
  });
});
