/**
 * Which unmet slots gate the score (#1334), now also the mandatory built-in
 * attributes (#1527), and how the "held at 0" alert names them.
 */
import { renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/hooks/useMetamodel", () => ({
  useMetamodel: () => ({
    types: TYPES,
    relationTypes: [],
    loading: false,
    getType: (key: string) => TYPES.find((t) => t.key === key),
  }),
}));

import type { CardType, DataQualityFactor } from "@/types";
import { rankUnmet, unlocksScore, useFactorText } from "./dataQualityFactors";

const TYPES = [
  {
    key: "Application",
    label: "Application",
    fields_schema: [
      { section: "Details", fields: [{ key: "description", label: "Long text", type: "text" }] },
    ],
  },
] as unknown as CardType[];

function factor(kind: DataQualityFactor["kind"], key: string, gain: number | null = 10): DataQualityFactor {
  return { kind, key, weight: 1, filled: gain === null, gain, score_if_filled: null };
}

describe("unlocksScore", () => {
  it("is a blocked required field", () => {
    expect(unlocksScore(factor("field", "code"), ["code"])).toBe(true);
    expect(unlocksScore(factor("field", "code"), [])).toBe(false);
  });

  it("is a blocked Description, Lifecycle or Stakeholders slot", () => {
    const all = ["description", "lifecycle", "stakeholders"];
    for (const kind of ["description", "lifecycle", "stakeholders"] as const) {
      expect(unlocksScore(factor(kind, kind), [], all)).toBe(true);
      expect(unlocksScore(factor(kind, kind), [], [])).toBe(false);
      expect(unlocksScore(factor(kind, kind), [kind])).toBe(false);
    }
  });

  it("never confuses a field keyed description with the built-in", () => {
    expect(unlocksScore(factor("field", "description"), [], ["description"])).toBe(false);
    expect(unlocksScore(factor("description", "description"), ["description"], [])).toBe(false);
  });

  it("is never a relation or tag group slot keyed like a built-in", () => {
    expect(unlocksScore(factor("relation", "lifecycle"), [], ["lifecycle"])).toBe(false);
    expect(unlocksScore(factor("tag_group", "stakeholders"), [], ["stakeholders"])).toBe(false);
  });
});

describe("rankUnmet", () => {
  it("puts the gating slots first, fields and built-ins alike, then by gain", () => {
    const ranked = rankUnmet(
      [
        factor("field", "team", 40),
        factor("stakeholders", "stakeholders", 5),
        factor("field", "code", 1),
        factor("lifecycle", "lifecycle", 30),
        factor("field", "done", null),
      ],
      ["code"],
      ["stakeholders"],
    );
    expect(ranked.map((f) => `${f.kind}:${f.key}`)).toEqual([
      "stakeholders:stakeholders",
      "field:code",
      "field:team",
      "lifecycle:lifecycle",
    ]);
  });
});

describe("useFactorText", () => {
  it("names the blocked fields, then the blocked built-ins, in the user's language", () => {
    const { result } = renderHook(() => useFactorText("Application"));
    expect(result.current.blockedNames(["description"], ["description", "subtype"])).toBe(
      "Long text, Description, Subtype",
    );
    expect(result.current.blockedNames([], [])).toBe("");
    expect(result.current.requiredBuiltin("stakeholders")).toBe("Stakeholders");
    // A built-in this build does not know is named by its key.
    expect(result.current.requiredBuiltin("owner_team")).toBe("owner_team");
  });

  it("shows Required, not a gain, on a gating built-in slot", () => {
    const { result } = renderHook(() => useFactorText("Application"));
    const slot = factor("description", "description", 12);
    expect(result.current.gain(slot, [], ["description"])).toBe("→ required");
    expect(result.current.gain(slot, [])).toBe("+12%");
  });
});
