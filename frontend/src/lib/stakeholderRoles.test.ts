import { describe, expect, it } from "vitest";
import { SELF_ASSIGNABLE_ROLE_KEY, picksSelfAssignableRole } from "./stakeholderRoles";

describe("picksSelfAssignableRole", () => {
  it("is the Observer role anyone can give themselves", () => {
    expect(SELF_ASSIGNABLE_ROLE_KEY).toBe("observer");
  });

  it("is true for a pick of someone, or of (empty), on the Observer role", () => {
    expect(picksSelfAssignableRole({ observer: ["u1"] })).toBe(true);
    expect(picksSelfAssignableRole({ responsible: ["u2"], observer: ["__empty__"] })).toBe(true);
  });

  it("is false without an Observer pick", () => {
    expect(picksSelfAssignableRole({ observer: [] })).toBe(false);
    expect(picksSelfAssignableRole({ responsible: ["u1"] })).toBe(false);
    expect(picksSelfAssignableRole({})).toBe(false);
  });

  it("is false without picks at all", () => {
    expect(picksSelfAssignableRole(null)).toBe(false);
    expect(picksSelfAssignableRole(undefined)).toBe(false);
  });
});
