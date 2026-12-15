import { describe, expect, it } from "vitest";
import {
  REQUIRED_BUILTINS,
  effectiveRequiredBuiltins,
  isRequiredBuiltin,
  missingRequiredName,
  requiredBuiltinBlock,
  requiredBuiltinLabelKey,
  requiredBuiltinsOf,
  withRequiredBuiltin,
} from "./requiredBuiltins";

describe("REQUIRED_BUILTINS", () => {
  it("lists the four built-ins in the server's canonical order", () => {
    expect(REQUIRED_BUILTINS).toEqual(["description", "lifecycle", "stakeholders", "subtype"]);
  });
});

describe("isRequiredBuiltin", () => {
  it("accepts the four keys only", () => {
    for (const k of REQUIRED_BUILTINS) expect(isRequiredBuiltin(k)).toBe(true);
    for (const v of ["tags", "relations", "Description", "", null, 1, undefined]) {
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
        __required: ["stakeholders"],
      }),
    ).toEqual(["stakeholders"]);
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
    // Stakeholders and Subtype are not sections.
    expect(requiredBuiltinBlock("stakeholders", { hasSubtypes: true, sectionHidden: () => true })).toBeNull();
    expect(requiredBuiltinBlock("subtype", { hasSubtypes: true, sectionHidden: () => true })).toBeNull();
  });

  it("asks about the section of the attribute in question", () => {
    const type = { hasSubtypes: true, sectionHidden: (key: string) => key === "lifecycle" };
    expect(requiredBuiltinBlock("description", type)).toBeNull();
    expect(requiredBuiltinBlock("lifecycle", type)).toBe("sectionHidden");
  });
});

describe("requiredBuiltinBlock — Stakeholders and counting roles", () => {
  const open = { hasSubtypes: true, sectionHidden: () => false };

  it("says Stakeholders cannot apply on a type with no counting role", () => {
    expect(requiredBuiltinBlock("stakeholders", { ...open, hasCountingRole: false })).toBe(
      "noCountingRole",
    );
  });

  it("lets Stakeholders apply with a counting role, or when that is unknown", () => {
    expect(requiredBuiltinBlock("stakeholders", { ...open, hasCountingRole: true })).toBeNull();
    expect(requiredBuiltinBlock("stakeholders", { ...open, hasCountingRole: undefined })).toBeNull();
    expect(requiredBuiltinBlock("stakeholders", open)).toBeNull();
  });

  it("asks about counting roles for Stakeholders only", () => {
    const noRole = { ...open, hasCountingRole: false };
    expect(requiredBuiltinBlock("description", noRole)).toBeNull();
    expect(requiredBuiltinBlock("lifecycle", noRole)).toBeNull();
    expect(requiredBuiltinBlock("subtype", noRole)).toBeNull();
  });
});

describe("effectiveRequiredBuiltins", () => {
  const ALL = { __required: ["subtype", "stakeholders", "lifecycle", "description"] };
  const open = { hasSubtypes: true, sectionHidden: () => false };

  it("keeps every listed built-in on a type where all of them can apply, in canonical order", () => {
    expect(effectiveRequiredBuiltins(ALL, open)).toEqual([
      "description",
      "lifecycle",
      "stakeholders",
      "subtype",
    ]);
  });

  it("drops Subtype on a type with no subtypes", () => {
    expect(effectiveRequiredBuiltins(ALL, { ...open, hasSubtypes: false })).toEqual([
      "description",
      "lifecycle",
      "stakeholders",
    ]);
    expect(
      effectiveRequiredBuiltins({ __required: ["subtype"] }, { ...open, hasSubtypes: false }),
    ).toEqual([]);
  });

  it("drops Description or Lifecycle while its own section is hidden", () => {
    const hideDescription = { ...open, sectionHidden: (k: string) => k === "description" };
    expect(effectiveRequiredBuiltins(ALL, hideDescription)).toEqual([
      "lifecycle",
      "stakeholders",
      "subtype",
    ]);
    const hideLifecycle = { ...open, sectionHidden: (k: string) => k === "lifecycle" };
    expect(effectiveRequiredBuiltins(ALL, hideLifecycle)).toEqual([
      "description",
      "stakeholders",
      "subtype",
    ]);
  });

  it("is empty when every listed built-in is inapplicable", () => {
    const closed = { hasSubtypes: false, sectionHidden: () => true };
    expect(
      effectiveRequiredBuiltins({ __required: ["description", "lifecycle", "subtype"] }, closed),
    ).toEqual([]);
  });

  it("always keeps Stakeholders: the server alone knows the counting roles", () => {
    const closed = { hasSubtypes: false, sectionHidden: () => true };
    expect(effectiveRequiredBuiltins(ALL, closed)).toEqual(["stakeholders"]);
  });

  it("drops Stakeholders only when the caller says no role counts", () => {
    expect(effectiveRequiredBuiltins(ALL, { ...open, hasCountingRole: false })).toEqual([
      "description",
      "lifecycle",
      "subtype",
    ]);
    expect(effectiveRequiredBuiltins(ALL, { ...open, hasCountingRole: true })).toEqual([
      "description",
      "lifecycle",
      "stakeholders",
      "subtype",
    ]);
  });

  it("lists nothing for a section config without the setting", () => {
    expect(effectiveRequiredBuiltins({}, open)).toEqual([]);
    expect(effectiveRequiredBuiltins(undefined, open)).toEqual([]);
  });
});

describe("requiredBuiltinLabelKey", () => {
  it("names a known built-in under requiredBuiltin.*, and nothing else", () => {
    expect(requiredBuiltinLabelKey("stakeholders")).toBe("requiredBuiltin.stakeholders");
    expect(requiredBuiltinLabelKey("owner")).toBeNull();
  });
});

describe("missingRequiredName", () => {
  const fieldName = (key: string) => (key === "description" ? "Long text" : null);
  const builtinName = (key: string) => (key === "description" ? "Beschreibung" : null);

  it("names a built-in from its key, never from a field keyed the same", () => {
    expect(
      missingRequiredName({ key: "description", label: "Description", builtin: true }, fieldName, builtinName),
    ).toBe("Beschreibung");
  });

  it("names a field from its definition, never as the built-in", () => {
    for (const builtin of [false, undefined]) {
      expect(
        missingRequiredName({ key: "description", label: "x", builtin }, fieldName, builtinName),
      ).toBe("Long text");
    }
  });

  it("falls back to the server's label, then to the key", () => {
    expect(missingRequiredName({ key: "owner", label: "Owner" }, fieldName, builtinName)).toBe("Owner");
    expect(missingRequiredName({ key: "owner", label: "" }, fieldName, builtinName)).toBe("owner");
    expect(
      missingRequiredName({ key: "new_one", label: "New one", builtin: true }, fieldName, builtinName),
    ).toBe("New one");
    expect(missingRequiredName({ key: "new_one", label: null, builtin: true }, fieldName, builtinName)).toBe(
      "new_one",
    );
  });
});
