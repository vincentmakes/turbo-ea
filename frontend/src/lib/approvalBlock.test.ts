import { describe, expect, it } from "vitest";
import { hasBlockers, normaliseBlockers, parseApprovalBlock } from "./approvalBlock";

const REL = { key: "r1", label: "uses", side: "source", other_type_key: "ITComponent" };
const TAG = { id: "g1", name: "Criticality" };
const FIELD = { key: "owner", label: "Owner", section: "General" };

describe("parseApprovalBlock", () => {
  it("reads the mandatory-missing code with every list", () => {
    expect(
      parseApprovalBlock({
        code: "approval_blocked_mandatory_missing",
        missing_relations: [REL],
        missing_tag_groups: [TAG],
        missing_required_fields: [FIELD],
        data_quality: { score: 33, minimum: 70 },
      }),
    ).toEqual({
      missing_relations: [REL],
      missing_tag_groups: [TAG],
      missing_required_fields: [FIELD],
      data_quality: { score: 33, minimum: 70 },
    });
  });

  it("reads the policy code", () => {
    expect(
      parseApprovalBlock({
        code: "approval_blocked_policy",
        missing_relations: [],
        missing_tag_groups: [],
        missing_required_fields: [FIELD],
        data_quality: null,
      }),
    ).toEqual({
      missing_relations: [],
      missing_tag_groups: [],
      missing_required_fields: [FIELD],
      data_quality: null,
    });
  });

  it("tolerates an older payload without the new keys", () => {
    expect(
      parseApprovalBlock({
        code: "approval_blocked_mandatory_missing",
        missing_relations: [REL],
        missing_tag_groups: [TAG],
      }),
    ).toEqual({
      missing_relations: [REL],
      missing_tag_groups: [TAG],
      missing_required_fields: [],
      data_quality: null,
    });
  });

  it("returns null for anything that is not an approval refusal", () => {
    expect(parseApprovalBlock(null)).toBeNull();
    expect(parseApprovalBlock(undefined)).toBeNull();
    expect(parseApprovalBlock("approval_blocked_policy")).toBeNull();
    expect(parseApprovalBlock({})).toBeNull();
    expect(parseApprovalBlock({ code: 42 })).toBeNull();
    expect(parseApprovalBlock({ code: "approval_permission_missing" })).toBeNull();
  });
});

describe("normaliseBlockers", () => {
  it("drops a malformed score and non-array lists", () => {
    expect(
      normaliseBlockers({
        missing_relations: "x",
        missing_tag_groups: { a: 1 },
        missing_required_fields: null,
        data_quality: { score: "33", minimum: 70 },
      }),
    ).toEqual({
      missing_relations: [],
      missing_tag_groups: [],
      missing_required_fields: [],
      data_quality: null,
    });
    expect(normaliseBlockers({ data_quality: { score: 33 } }).data_quality).toBeNull();
    expect(normaliseBlockers({ data_quality: 33 }).data_quality).toBeNull();
    expect(normaliseBlockers(null)).toEqual({
      missing_relations: [],
      missing_tag_groups: [],
      missing_required_fields: [],
      data_quality: null,
    });
  });
});

describe("hasBlockers", () => {
  const none = normaliseBlockers({});
  it("is false with nothing missing", () => {
    expect(hasBlockers(none)).toBe(false);
  });
  it("is true for each kind alone", () => {
    expect(hasBlockers({ ...none, missing_relations: [REL as never] })).toBe(true);
    expect(hasBlockers({ ...none, missing_tag_groups: [TAG] })).toBe(true);
    expect(hasBlockers({ ...none, missing_required_fields: [FIELD] })).toBe(true);
    expect(hasBlockers({ ...none, data_quality: { score: 1, minimum: 2 } })).toBe(true);
  });
});
