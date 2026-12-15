/**
 * What a card's type requires that the card still lacks (#1527) — the
 * mandatory built-ins still empty and the required stakeholder roles nobody
 * holds — as the server lists them: asked only for a type that can be missing
 * one, asked again on every new card object, and never shown for another card.
 */
import { renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/api/client", () => ({
  api: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() },
  ApiError: class extends Error {},
  isAbortError: () => false,
}));

import { api } from "@/api/client";
import type { Card, CardType, DataQualityBreakdown, DataQualityRequiredRole } from "@/types";
import { typeCanBlockRequired, useBlockedRequired } from "./useBlockedRequired";

const REQUIRING = { key: "Application", section_config: { __required: ["description"] } } as unknown as CardType;
const ROLE_REQUIRING = {
  key: "Application",
  section_config: {},
  required_stakeholder_roles: ["sponsor"],
} as unknown as CardType;
const NOT_REQUIRING = { key: "Application", section_config: {} } as unknown as CardType;

const SPONSOR: DataQualityRequiredRole = {
  key: "sponsor",
  label: "Sponsor",
  translations: { label: { de: "Auftraggeber" } },
};

const card = (id: string) => ({ id, type: "Application" }) as unknown as Card;

function dq(builtins: string[], roles: DataQualityRequiredRole[] = []): DataQualityBreakdown {
  return {
    score: 0,
    ungated_score: 0,
    total_weight: 1,
    filled_weight: 0,
    blocked_by_required: [],
    blocked_by_required_builtins: builtins,
    blocked_by_required_roles: roles,
    factors: [],
  };
}

const NONE = { builtins: [], roles: [] };

type Props = { card: Card; type: CardType | undefined };
const setup = (initial: Props) =>
  renderHook((p: Props) => useBlockedRequired(p.card, p.type), { initialProps: initial });

beforeEach(() => {
  vi.mocked(api.get).mockReset();
  vi.mocked(api.get).mockResolvedValue(dq(["description"]));
});

describe("typeCanBlockRequired", () => {
  it("is false for no type, and for a type with neither setting", () => {
    expect(typeCanBlockRequired(undefined)).toBe(false);
    expect(typeCanBlockRequired(NOT_REQUIRING)).toBe(false);
    expect(
      typeCanBlockRequired({ ...NOT_REQUIRING, required_stakeholder_roles: [] } as CardType),
    ).toBe(false);
  });

  it("is true for a required role alone, whatever the built-ins say", () => {
    expect(typeCanBlockRequired(ROLE_REQUIRING)).toBe(true);
    const hidden = {
      ...ROLE_REQUIRING,
      section_config: { __required: ["description"], description: { hidden: true } },
    } as unknown as CardType;
    expect(typeCanBlockRequired(hidden)).toBe(true);
  });

  it("is true for an applicable built-in alone", () => {
    expect(typeCanBlockRequired(REQUIRING)).toBe(true);
  });

  it("is false for a stored Stakeholders alone: roles are required one by one now", () => {
    const legacy = {
      key: "Application",
      section_config: { __required: ["stakeholders"] },
    } as unknown as CardType;
    expect(typeCanBlockRequired(legacy)).toBe(false);
  });
});

describe("useBlockedRequired", () => {
  it("asks nothing for a type that requires nothing, or an unknown type", () => {
    for (const type of [NOT_REQUIRING, undefined]) {
      const { result } = setup({ card: card("a"), type });
      expect(result.current).toEqual(NONE);
    }
    expect(api.get).not.toHaveBeenCalled();
  });

  it("asks nothing when every listed built-in can never apply on the type", () => {
    const inapplicable = {
      key: "Application",
      section_config: {
        __required: ["description", "lifecycle", "subtype"],
        description: { hidden: true },
        lifecycle: { hidden: true },
      },
      subtypes: [],
    } as unknown as CardType;
    const { result } = setup({ card: card("a"), type: inapplicable });
    expect(result.current).toEqual(NONE);
    expect(api.get).not.toHaveBeenCalled();
  });

  it.each([
    ["Description with its section shown", { __required: ["description"], lifecycle: { hidden: true } }, []],
    ["Lifecycle with its section shown", { __required: ["lifecycle"], description: { hidden: true } }, []],
    ["Subtype on a type with subtypes", { __required: ["subtype"] }, [{ key: "a", label: "A" }]],
    [
      "one applicable among inapplicable ones",
      { __required: ["description", "lifecycle", "subtype"], description: { hidden: true } },
      [],
    ],
  ])("asks the server when at least one built-in applies: %s", async (_name, sectionConfig, subtypes) => {
    const type = { key: "Application", section_config: sectionConfig, subtypes } as unknown as CardType;
    const { result } = setup({ card: card("a"), type });
    await waitFor(() => expect(result.current.builtins).toEqual(["description"]));
    expect(api.get).toHaveBeenCalledTimes(1);
    expect(vi.mocked(api.get).mock.calls[0][0]).toBe("/cards/a/data-quality");
  });

  it("asks the server for a type with a required role and no built-in, and returns the roles", async () => {
    vi.mocked(api.get).mockResolvedValue(dq([], [SPONSOR]));
    const { result } = setup({ card: card("a"), type: ROLE_REQUIRING });
    await waitFor(() => expect(result.current.roles).toEqual([SPONSOR]));
    expect(result.current.builtins).toEqual([]);
    expect(api.get).toHaveBeenCalledTimes(1);
    expect(vi.mocked(api.get).mock.calls[0][0]).toBe("/cards/a/data-quality");
  });

  it("returns both lists of the server's answer for the card", async () => {
    vi.mocked(api.get).mockResolvedValue(dq(["description"], [SPONSOR]));
    const { result } = setup({ card: card("a"), type: REQUIRING });
    await waitFor(() =>
      expect(result.current).toMatchObject({ builtins: ["description"], roles: [SPONSOR] }),
    );
    expect(api.get).toHaveBeenCalledTimes(1);
  });

  it("asks again for every new card object, not for a re-render with the same one", async () => {
    vi.mocked(api.get).mockResolvedValue(dq([], [SPONSOR]));
    const first = card("a");
    const { result, rerender } = setup({ card: first, type: ROLE_REQUIRING });
    await waitFor(() => expect(result.current.roles).toEqual([SPONSOR]));
    rerender({ card: first, type: ROLE_REQUIRING });
    expect(api.get).toHaveBeenCalledTimes(1);

    // The Stakeholders tab's reload after an assignment hands a new card object.
    vi.mocked(api.get).mockResolvedValue(dq([]));
    rerender({ card: card("a"), type: ROLE_REQUIRING });
    await waitFor(() => expect(result.current.roles).toEqual([]));
    expect(api.get).toHaveBeenCalledTimes(2);
    expect(vi.mocked(api.get).mock.calls[1][0]).toBe("/cards/a/data-quality");
  });

  it("never shows one card's lists on another while the other's is loading", async () => {
    vi.mocked(api.get).mockResolvedValue(dq(["description"], [SPONSOR]));
    const { result, rerender } = setup({ card: card("a"), type: REQUIRING });
    await waitFor(() => expect(result.current.builtins).toEqual(["description"]));
    let resolve: (v: DataQualityBreakdown) => void = () => {};
    vi.mocked(api.get).mockReturnValue(new Promise((r) => (resolve = r)));
    rerender({ card: card("b"), type: REQUIRING });
    expect(result.current).toEqual(NONE);
    resolve(dq(["description"]));
    await waitFor(() => expect(result.current.builtins).toEqual(["description"]));
    expect(vi.mocked(api.get).mock.calls[1][0]).toBe("/cards/b/data-quality");
  });

  it("drops the lists once the type stops requiring anything", async () => {
    vi.mocked(api.get).mockResolvedValue(dq(["description"], [SPONSOR]));
    const { result, rerender } = setup({ card: card("a"), type: REQUIRING });
    await waitFor(() => expect(result.current.roles).toEqual([SPONSOR]));
    rerender({ card: card("a"), type: NOT_REQUIRING });
    expect(result.current).toEqual(NONE);
  });

  it("reads an answer without the keys as none", async () => {
    const old: Partial<DataQualityBreakdown> = dq(["x"], [SPONSOR]);
    delete old.blocked_by_required_builtins;
    delete old.blocked_by_required_roles;
    vi.mocked(api.get).mockResolvedValue(old);
    const { result } = setup({ card: card("a"), type: REQUIRING });
    await waitFor(() => expect(api.get).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(result.current).toMatchObject(NONE));
    expect(result.current.roles).toEqual([]);
  });
});
