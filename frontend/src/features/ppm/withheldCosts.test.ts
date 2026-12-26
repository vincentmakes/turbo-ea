import { describe, expect, it } from "vitest";
import { ApiError } from "@/api/client";
import { orWithheld } from "./withheldCosts";

describe("orWithheld", () => {
  it("passes the lines through, none included", async () => {
    const lines = [{ id: "c1" }];
    await expect(orWithheld(Promise.resolve(lines))).resolves.toBe(lines);
    await expect(orWithheld(Promise.resolve([]))).resolves.toEqual([]);
  });

  it("reads a refusal as withheld", async () => {
    const refused = Promise.reject(new ApiError("Insufficient permissions", 403, null));
    await expect(orWithheld(refused)).resolves.toBeNull();
  });

  it("leaves every other failure to the page", async () => {
    for (const error of [new ApiError("Not found", 404, null), new Error("offline")]) {
      await expect(orWithheld(Promise.reject(error))).rejects.toBe(error);
    }
    // Only the API's own refusal counts, not anything carrying the number.
    const alike = Object.assign(new Error("other"), { status: 403 });
    await expect(orWithheld(Promise.reject(alike))).rejects.toBe(alike);
  });
});
