import { describe, expect, it } from "vitest";
import { ApiError } from "@/api/client";
import { droppedEntitlements } from "./licenseErrors";

const refusal = (status: number, detail: unknown) => new ApiError("refused", status, detail);

describe("droppedEntitlements", () => {
  it("returns the entitlements a refused license would drop", () => {
    const err = refusal(409, { code: "entitlement_downgrade", dropped: ["a-ext", "b-ext"] });
    expect(droppedEntitlements(err)).toEqual(["a-ext", "b-ext"]);
  });

  it("reads a refusal without a list as an empty one, still a refusal", () => {
    // The dialog must open either way: the answer was "confirm first".
    expect(droppedEntitlements(refusal(409, { code: "entitlement_downgrade" }))).toEqual([]);
  });

  it("is null for any other conflict", () => {
    expect(droppedEntitlements(refusal(409, { code: "version_downgrade", dropped: ["a"] }))).toBeNull();
    expect(droppedEntitlements(refusal(409, "License already applied"))).toBeNull();
    expect(droppedEntitlements(refusal(409, null))).toBeNull();
  });

  it("is null for the same body under another status", () => {
    const detail = { code: "entitlement_downgrade", dropped: ["a-ext"] };
    expect(droppedEntitlements(refusal(400, detail))).toBeNull();
    expect(droppedEntitlements(refusal(502, detail))).toBeNull();
  });

  it("is null for an error that is not an API answer", () => {
    expect(droppedEntitlements(new Error("network down"))).toBeNull();
    expect(droppedEntitlements({ status: 409, detail: { code: "entitlement_downgrade" } })).toBeNull();
    expect(droppedEntitlements(undefined)).toBeNull();
  });
});
