/**
 * Naming what a card's type requires and the card lacks (#1527): a built-in
 * by its key, a stakeholder role by its own label and translations, an
 * approval refusal's entry by its kind.
 */
import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import i18n from "@/i18n";
import {
  useMissingRequiredName,
  useRequiredBuiltinName,
  useRequiredRoleName,
} from "./useRequiredBuiltinName";

const SPONSOR = { key: "sponsor", label: "Sponsor", translations: { label: { de: "Auftraggeber" } } };

afterEach(async () => {
  await act(async () => {
    await i18n.changeLanguage("en");
  });
});

describe("useRequiredBuiltinName", () => {
  it("names the three built-ins, and nothing else", () => {
    const { result } = renderHook(() => useRequiredBuiltinName());
    expect(result.current("description")).toBe("Description");
    expect(result.current("lifecycle")).toBe("Lifecycle");
    expect(result.current("subtype")).toBe("Subtype");
    expect(result.current("stakeholders")).toBeNull();
  });

  it("follows a language change after it was mounted", async () => {
    const { result } = renderHook(() => useRequiredBuiltinName());
    expect(result.current("lifecycle")).toBe("Lifecycle");
    await act(async () => {
      await i18n.changeLanguage("de");
    });
    expect(result.current("lifecycle")).toBe(i18n.t("cards:requiredBuiltin.lifecycle", { lng: "de" }));
    expect(result.current("lifecycle")).not.toBe("Lifecycle");
  });
});

describe("useRequiredRoleName", () => {
  it("reads as a role among field names", () => {
    const { result } = renderHook(() => useRequiredRoleName());
    expect(result.current(SPONSOR)).toBe("Stakeholder: Sponsor");
  });

  it("falls back to the key when the role has no label, never to nothing", () => {
    const { result } = renderHook(() => useRequiredRoleName());
    expect(result.current({ key: "sponsor", label: null, translations: null })).toBe(
      "Stakeholder: sponsor",
    );
  });

  it("names the role in the user's language from its translations", async () => {
    await act(async () => {
      await i18n.changeLanguage("de");
    });
    const { result } = renderHook(() => useRequiredRoleName());
    expect(result.current(SPONSOR)).toMatch(/Auftraggeber$/);
    expect(result.current({ key: "x", label: "Steward" })).toMatch(/Steward$/);
  });

  it("follows a language change after it was mounted", async () => {
    const { result } = renderHook(() => useRequiredRoleName());
    expect(result.current(SPONSOR)).toBe("Stakeholder: Sponsor");
    await act(async () => {
      await i18n.changeLanguage("de");
    });
    expect(result.current(SPONSOR)).toMatch(/Auftraggeber$/);
  });
});

describe("useMissingRequiredName", () => {
  it("names each entry by its kind", () => {
    const { result } = renderHook(() => useMissingRequiredName());
    const field = (key: string) => (key === "description" ? "Long text" : null);
    expect(result.current({ key: "description", label: "x", kind: "field" }, field)).toBe(
      "Long text",
    );
    expect(result.current({ key: "description", label: "x", kind: "builtin" }, field)).toBe(
      "Description",
    );
    expect(
      result.current({ ...SPONSOR, kind: "stakeholder_role", section: null }, field),
    ).toBe("Stakeholder: Sponsor");
  });

  it("follows a language change after it was mounted", async () => {
    const { result } = renderHook(() => useMissingRequiredName());
    const field = () => null;
    await act(async () => {
      await i18n.changeLanguage("de");
    });
    expect(result.current({ ...SPONSOR, kind: "stakeholder_role", section: null }, field)).toMatch(
      /Auftraggeber$/,
    );
  });
});
