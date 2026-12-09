/**
 * useApprovalReasons (#1494): the backend's approval blockers as the reasons
 * the card page lists, each with a stable key (React list key) and the place
 * it is fixed. CardDetail's approval suites cover the rendering; this pins
 * the keys and the fallbacks for a type the metamodel does not describe.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook } from "@testing-library/react";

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
