import { describe, it, expect } from "vitest";

import { isEditingCell } from "./editingCell";

describe("isEditingCell", () => {
  it("is false while no cell is open", () => {
    expect(isEditingCell(null, "el-1", "organization")).toBe(false);
  });

  it("is true for the open row and field", () => {
    expect(isEditingCell({ elementId: "el-1", field: "organization" }, "el-1", "organization")).toBe(
      true,
    );
  });

  it("is false for another row's cell of the same field", () => {
    expect(isEditingCell({ elementId: "el-2", field: "organization" }, "el-1", "organization")).toBe(
      false,
    );
  });

  it("is false for another field of the same row", () => {
    expect(isEditingCell({ elementId: "el-1", field: "tcode" }, "el-1", "organization")).toBe(false);
  });
});
