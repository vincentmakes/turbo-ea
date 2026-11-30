import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, waitFor } from "@testing-library/react";

import i18n from "@/i18n";
import { renderWithProviders } from "@/test/render";
import DiagramNotationCard from "./DiagramNotationCard";

vi.mock("@/api/client", () => ({
  api: { get: vi.fn(), patch: vi.fn() },
}));

vi.mock("@/hooks/useDiagramNotation", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/hooks/useDiagramNotation")>();
  return { ...actual, invalidateDiagramNotation: vi.fn() };
});

import { api } from "@/api/client";
import { invalidateDiagramNotation } from "@/hooks/useDiagramNotation";

const ta = (key: string) => i18n.t(`admin:${key}`) as string;
const tc = (key: string) => i18n.t(`common:${key}`) as string;

function renderCard() {
  const onSaved = vi.fn();
  const onError = vi.fn();
  const utils = renderWithProviders(<DiagramNotationCard onSaved={onSaved} onError={onError} />);
  return { ...utils, onSaved, onError };
}

const select = () => screen.getByRole("combobox", { name: ta("settings.diagramNotation.label") });
const saveButton = () => screen.getByRole("button", { name: new RegExp(`${tc("actions.save")}$`) });

beforeEach(() => {
  vi.clearAllMocks();
});

describe("DiagramNotationCard", () => {
  it("loads the stored default", async () => {
    vi.mocked(api.get).mockResolvedValueOnce({ notation: "archimate" });
    renderCard();
    await waitFor(() =>
      expect(select()).toHaveTextContent(ta("settings.diagramNotation.archimate")),
    );
    expect(api.get).toHaveBeenCalledWith("/settings/diagram-notation");
    // Nothing to save until the admin picks something else.
    expect(saveButton()).toBeDisabled();
  });

  it("reads a failed load as the house style and still lets the admin choose", async () => {
    vi.mocked(api.get).mockRejectedValueOnce(new Error("offline"));
    renderCard();
    await waitFor(() => expect(select()).not.toHaveAttribute("aria-disabled"));
    expect(select()).toHaveTextContent(ta("settings.diagramNotation.standard"));
  });

  it("saves the picked notation, primes the hook and reports success", async () => {
    vi.mocked(api.get).mockResolvedValueOnce({ notation: "standard" });
    vi.mocked(api.patch).mockResolvedValueOnce({ ok: true });
    const { user, onSaved, onError } = renderCard();
    await waitFor(() => expect(select()).not.toHaveAttribute("aria-disabled"));

    await user.click(select());
    await user.click(await screen.findByRole("option", { name: ta("settings.diagramNotation.archimate") }));
    await user.click(saveButton());

    await waitFor(() => expect(onSaved).toHaveBeenCalledWith(ta("settings.diagramNotation.updated")));
    expect(api.patch).toHaveBeenCalledWith("/settings/diagram-notation", { notation: "archimate" });
    expect(invalidateDiagramNotation).toHaveBeenCalledWith("archimate");
    expect(onError).not.toHaveBeenCalled();
    // Saved: the button goes quiet again.
    await waitFor(() => expect(saveButton()).toBeDisabled());
  });

  it("reports a refused save (403) and does not prime the hook", async () => {
    vi.mocked(api.get).mockResolvedValueOnce({ notation: "standard" });
    vi.mocked(api.patch).mockRejectedValueOnce(new Error("Permission denied"));
    const { user, onSaved, onError } = renderCard();
    await waitFor(() => expect(select()).not.toHaveAttribute("aria-disabled"));

    await user.click(select());
    await user.click(await screen.findByRole("option", { name: ta("settings.diagramNotation.archimate") }));
    await user.click(saveButton());

    await waitFor(() => expect(onError).toHaveBeenCalledWith("Permission denied"));
    expect(onSaved).not.toHaveBeenCalled();
    expect(invalidateDiagramNotation).not.toHaveBeenCalled();
    // Still unsaved, so the admin can retry.
    expect(saveButton()).toBeEnabled();
  });

  it("falls back to its own message for a failure without one", async () => {
    vi.mocked(api.get).mockResolvedValueOnce({ notation: "archimate" });
    vi.mocked(api.patch).mockRejectedValueOnce("nope");
    const { user, onError } = renderCard();
    await waitFor(() => expect(select()).not.toHaveAttribute("aria-disabled"));
    await user.click(select());
    await user.click(await screen.findByRole("option", { name: ta("settings.diagramNotation.standard") }));
    await user.click(saveButton());
    await waitFor(() =>
      expect(onError).toHaveBeenCalledWith(ta("settings.diagramNotation.saveFailed")),
    );
  });
});
