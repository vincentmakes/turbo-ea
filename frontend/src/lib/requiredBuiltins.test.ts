import { describe, expect, it } from "vitest";
import {
  REQUIRED_BUILTINS,
  effectiveRequiredBuiltins,
  isRequiredBuiltin,
  missingRequiredId,
  missingRequiredName,
  requiredBuiltinBlock,
  requiredBuiltinLabelKey,
  requiredBuiltinsOf,
  withRequiredBuiltin,
} from "./requiredBuiltins";

describe("REQUIRED_BUILTINS", () => {
  it("lists the three built-ins in the server's canonical order", () => {
    expect(REQUIRED_BUILTINS).toEqual(["description", "lifecycle", "subtype"]);
  });
});

describe("isRequiredBuiltin", () => {
  it("accepts the three keys only", () => {
    for (const k of REQUIRED_BUILTINS) expect(isRequiredBuiltin(k)).toBe(true);
    for (const v of ["stakeholders", "tags", "relations", "Description", "", null, 1, undefined]) {
      expect(isRequiredBuiltin(v)).toBe(false);
    }
  });
});

describe("requiredBuiltinsOf", () => {
  it("reads the list in canonical order, whatever order it was stored in", () => {
    expect(requiredBuiltinsOf({ __required: ["subtype", "description"] })).toEqual([
      "description",
      "subtype",
    ]);
  });

  it("drops unknown entries and counts a repeated one once", () => {
    expect(
      requiredBuiltinsOf({ __required: ["tags", "lifecycle", 3, null, "lifecycle", "Stakeholders"] }),
    ).toEqual(["lifecycle"]);
  });

  it("reads anything that is not a list as none", () => {
    for (const cfg of [
      undefined,
      null,
      "description",
      {},
      { __required: "description" },
      { __required: { description: true } },
      { __required: null },
    ]) {
      expect(requiredBuiltinsOf(cfg)).toEqual([]);
    }
  });

  it("ignores the other keys of the section config", () => {
    expect(
      requiredBuiltinsOf({
        description: { hidden: true },
        __order: ["description"],
        __required: ["subtype"],
      }),
    ).toEqual(["subtype"]);
  });

  it("drops a stored Stakeholders, required per role since (#1527)", () => {
    expect(requiredBuiltinsOf({ __required: ["description", "stakeholders"] })).toEqual([
      "description",
    ]);
  });
});

describe("withRequiredBuiltin", () => {
  it("switches one on, keeping the others, in canonical order", () => {
    expect(withRequiredBuiltin(["subtype"], "description", true)).toEqual([
      "description",
      "subtype",
    ]);
  });

  it("switches one off, keeping the others", () => {
    expect(withRequiredBuiltin(["description", "lifecycle", "subtype"], "lifecycle", false)).toEqual(
      ["description", "subtype"],
    );
  });

  it("drops a stored Stakeholders on any change, so the save is accepted", () => {
    const stored = ["description", "stakeholders"] as unknown as Parameters<
      typeof withRequiredBuiltin
    >[0];
    expect(withRequiredBuiltin(stored, "lifecycle", true)).toEqual(["description", "lifecycle"]);
  });

  it("is a no-op for a state already reached", () => {
    expect(withRequiredBuiltin(["lifecycle"], "lifecycle", true)).toEqual(["lifecycle"]);
    expect(withRequiredBuiltin([], "lifecycle", false)).toEqual([]);
  });
});

describe("requiredBuiltinBlock", () => {
  const open = { hasSubtypes: true, sectionHidden: () => false };

  it("applies everywhere on a type with subtypes and no hidden section", () => {
    for (const k of REQUIRED_BUILTINS) expect(requiredBuiltinBlock(k, open)).toBeNull();
  });

  it("says Subtype cannot apply on a type with no subtypes", () => {
    const none = { ...open, hasSubtypes: false };
    expect(requiredBuiltinBlock("subtype", none)).toBe("noSubtypes");
    expect(requiredBuiltinBlock("description", none)).toBeNull();
  });

  it("says Description and Lifecycle cannot apply while their section is hidden", () => {
    const hidden = (key: string) => key === "description" || key === "lifecycle";
    const type = { hasSubtypes: true, sectionHidden: hidden };
    expect(requiredBuiltinBlock("description", type)).toBe("sectionHidden");
    expect(requiredBuiltinBlock("lifecycle", type)).toBe("sectionHidden");
    // Subtype is not a section.
    expect(requiredBuiltinBlock("subtype", { hasSubtypes: true, sectionHidden: () => true })).toBeNull();
  });

  it("asks about the section of the attribute in question", () => {
    const type = { hasSubtypes: true, sectionHidden: (key: string) => key === "lifecycle" };
    expect(requiredBuiltinBlock("description", type)).toBeNull();
    expect(requiredBuiltinBlock("lifecycle", type)).toBe("sectionHidden");
  });
});

describe("effectiveRequiredBuiltins", () => {
  const ALL = { __required: ["subtype", "stakeholders", "lifecycle", "description"] };
  const open = { hasSubtypes: true, sectionHidden: () => false };

  it("keeps every listed built-in on a type where all of them can apply, in canonical order", () => {
    expect(effectiveRequiredBuiltins(ALL, open)).toEqual(["description", "lifecycle", "subtype"]);
  });

  it("drops Subtype on a type with no subtypes", () => {
    expect(effectiveRequiredBuiltins(ALL, { ...open, hasSubtypes: false })).toEqual([
      "description",
      "lifecycle",
    ]);
    expect(
      effectiveRequiredBuiltins({ __required: ["subtype"] }, { ...open, hasSubtypes: false }),
    ).toEqual([]);
  });

  it("drops Description or Lifecycle while its own section is hidden", () => {
    const hideDescription = { ...open, sectionHidden: (k: string) => k === "description" };
    expect(effectiveRequiredBuiltins(ALL, hideDescription)).toEqual(["lifecycle", "subtype"]);
    const hideLifecycle = { ...open, sectionHidden: (k: string) => k === "lifecycle" };
    expect(effectiveRequiredBuiltins(ALL, hideLifecycle)).toEqual(["description", "subtype"]);
  });

  it("is empty when every listed built-in is inapplicable — a stored Stakeholders included", () => {
    const closed = { hasSubtypes: false, sectionHidden: () => true };
    expect(effectiveRequiredBuiltins(ALL, closed)).toEqual([]);
  });

  it("lists nothing for a section config without the setting", () => {
    expect(effectiveRequiredBuiltins({}, open)).toEqual([]);
    expect(effectiveRequiredBuiltins(undefined, open)).toEqual([]);
  });
});

describe("requiredBuiltinLabelKey", () => {
  it("names a known built-in under requiredBuiltin.*, and nothing else", () => {
    expect(requiredBuiltinLabelKey("subtype")).toBe("requiredBuiltin.subtype");
    expect(requiredBuiltinLabelKey("stakeholders")).toBeNull();
    expect(requiredBuiltinLabelKey("owner")).toBeNull();
  });
});

describe("missingRequiredName", () => {
  const namers = {
    field: (key: string) => (key === "description" || key === "sponsor" ? "Long text" : null),
    builtin: (key: string) => (key === "description" ? "Beschreibung" : null),
    role: (entry: { key: string }) => (entry.key === "sponsor" ? "Stakeholder: Auftraggeber" : null),
  };

  it("names a built-in from its key, never from a field keyed the same", () => {
    expect(
      missingRequiredName({ key: "description", label: "Description", kind: "builtin" }, namers),
    ).toBe("Beschreibung");
  });

  it("names a stakeholder role through the role namer, never as a field keyed the same", () => {
    expect(
      missingRequiredName({ key: "sponsor", label: "Sponsor", kind: "stakeholder_role" }, namers),
    ).toBe("Stakeholder: Auftraggeber");
  });

  it("names a field from its definition, with or without a kind", () => {
    for (const kind of ["field", undefined] as const) {
      expect(missingRequiredName({ key: "description", label: "x", kind }, namers)).toBe(
        "Long text",
      );
    }
  });

  it("falls back to the server's label, then to the key", () => {
    expect(missingRequiredName({ key: "owner", label: "Owner" }, namers)).toBe("Owner");
    expect(missingRequiredName({ key: "owner", label: "" }, namers)).toBe("owner");
    expect(missingRequiredName({ key: "new_one", label: "New one", kind: "builtin" }, namers)).toBe(
      "New one",
    );
    expect(
      missingRequiredName({ key: "ghost", label: "Ghost", kind: "stakeholder_role" }, namers),
    ).toBe("Ghost");
    expect(missingRequiredName({ key: "ghost", label: "", kind: "stakeholder_role" }, namers)).toBe(
      "ghost",
    );
  });
});

describe("missingRequiredId", () => {
  it("keeps one key apart across kinds", () => {
    expect(missingRequiredId({ key: "owner", label: "" })).toBe("field:owner");
    expect(missingRequiredId({ key: "owner", label: "", kind: "field" })).toBe("field:owner");
    expect(missingRequiredId({ key: "owner", label: "", kind: "builtin" })).toBe("builtin:owner");
    expect(missingRequiredId({ key: "owner", label: "", kind: "stakeholder_role" })).toBe(
      "role:owner",
    );
  });
});
