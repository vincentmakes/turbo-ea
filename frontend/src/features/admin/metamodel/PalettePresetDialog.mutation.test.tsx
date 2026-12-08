/**
 * What the colour-preset dialog shows while a run is in flight, after it ends
 * and when it is opened again: the progress bar, the locked controls, the
 * Cancel / Close wording, the reset on close and the fallback error text.
 * The happy-path list and PATCH order live in `PalettePresetDialog.test.tsx`.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";

import i18n from "@/i18n";
import { renderWithProviders, wrapWithProviders } from "@/test/render";
import { makeCardType } from "@/test/fixtures/metamodel";
import PalettePresetDialog, { type PalettePreset } from "./PalettePresetDialog";

vi.mock("@/api/client", () => ({
  api: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}));

import { api } from "@/api/client";

const ta = (key: string, opts?: Record<string, unknown>) => i18n.t(`admin:${key}`, opts) as string;
const tc = (key: string) => i18n.t(`common:${key}`) as string;

const APP = makeCardType({
  key: "Application",
  label: "Application",
  color: "#0f7eb5",
  default_color: "#0f7eb5",
  archimate_element: "application-component",
});
const IFACE = makeCardType({
  key: "Interface",
  label: "Interface",
  color: "#02afa4",
  default_color: "#02afa4",
  archimate_element: "application-interface",
});
const GOAL = makeCardType({
  key: "Objective",
  label: "Objective",
  color: "#c7527d",
  default_color: "#c7527d",
  archimate_element: "goal",
});
const TYPES = [APP, IFACE, GOAL];

function renderDialog(preset: PalettePreset | null, types = TYPES) {
  const onClose = vi.fn();
  const onApplied = vi.fn();
  const element = (p: PalettePreset | null) => (
    <PalettePresetDialog preset={p} types={types} onClose={onClose} onApplied={onApplied} />
  );
  const utils = renderWithProviders(element(preset));
  const reopen = (p: PalettePreset | null) => utils.rerender(wrapWithProviders(element(p)));
  return { ...utils, onClose, onApplied, reopen };
}

const applyButton = (count = 3) =>
  screen.getByRole("button", { name: ta("metamodel.archimate.applyCount", { count }) });
const cancelButton = () => screen.getByRole("button", { name: tc("actions.cancel") });
const shadeSwitch = () =>
  screen.getByRole("checkbox", { name: ta("metamodel.archimate.shadeLayers") });

/** Each PATCH waits until the test releases it, in call order. */
function holdPatches() {
  const pending: Array<() => void> = [];
  vi.mocked(api.patch).mockImplementation(
    () => new Promise((resolve) => pending.push(() => resolve({} as never))),
  );
  return pending;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(api.patch).mockResolvedValue({} as never);
});

describe("PalettePresetDialog — wording per preset", () => {
  it("titles, explains and iconises Apply ArchiMate colours", async () => {
    renderDialog("archimate");
    const dialog = await screen.findByRole("dialog");
    // MaterialSymbol renders its icon's name as the glyph text.
    expect(within(dialog).getByRole("heading").textContent).toBe(
      `palette${ta("metamodel.archimate.applyColoursTitle")}`,
    );
    expect(within(dialog).getByText(ta("metamodel.archimate.applyColoursHelp"))).toBeInTheDocument();
    expect(cancelButton()).toBeEnabled();
  });

  it("titles, explains and iconises Restore default colours", async () => {
    renderDialog("default");
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByRole("heading").textContent).toBe(
      `restart_alt${ta("metamodel.archimate.restoreColoursTitle")}`,
    );
    expect(within(dialog).getByText(ta("metamodel.archimate.restoreColoursHelp"))).toBeInTheDocument();
  });
});

describe("PalettePresetDialog — while a run is in flight", () => {
  it("shows a progress bar that advances one type at a time, and locks the controls", async () => {
    const pending = holdPatches();
    const { user, onClose } = renderDialog("archimate");
    await screen.findByRole("list");
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();

    await user.click(applyButton());
    const bar = await screen.findByRole("progressbar");
    expect(bar).toHaveAttribute("aria-valuenow", "0");
    expect(cancelButton()).toBeDisabled();
    expect(applyButton()).toBeDisabled();
    expect(shadeSwitch()).toBeDisabled();

    // Escape (the dialog's own close) is ignored mid-run.
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(onClose).not.toHaveBeenCalled();

    act(() => pending[0]());
    await waitFor(() => expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "33"));
    act(() => pending[1]());
    await waitFor(() => expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "67"));
    act(() => pending[2]());
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  });

  it("starts a single run for two clicks dispatched before React re-renders", async () => {
    renderDialog("archimate");
    await screen.findByRole("list");
    const apply = applyButton();
    // Both clicks inside one act: the button is not yet disabled for the second.
    await act(async () => {
      apply.click();
      apply.click();
    });
    await waitFor(() => expect(api.patch).toHaveBeenCalledTimes(3));
    await new Promise((r) => setTimeout(r, 20));
    expect(api.patch).toHaveBeenCalledTimes(3);
  });
});

describe("PalettePresetDialog — after a run with failures", () => {
  const failInterface = (reason: unknown) =>
    vi.mocked(api.patch).mockImplementation((path: string) =>
      path.endsWith("/Interface") ? Promise.reject(reason) : Promise.resolve({} as never),
    );

  it("unlocks, says Close instead of Cancel, and drops the progress bar", async () => {
    failInterface(new Error("Interface is locked"));
    const { user, onClose } = renderDialog("archimate");
    await screen.findByRole("list");
    await user.click(applyButton());

    await screen.findByRole("alert");
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: tc("actions.cancel") })).not.toBeInTheDocument();
    const close = screen.getByRole("button", { name: tc("actions.close") });
    expect(close).toBeEnabled();
    expect(applyButton()).toBeEnabled();
    expect(shadeSwitch()).toBeEnabled();
    await user.click(close);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("names a rejection that carries no message with the generic error", async () => {
    failInterface("not an Error");
    const { user } = renderDialog("archimate");
    await screen.findByRole("list");
    await user.click(applyButton());
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(`Interface: ${tc("errors.generic")}`);
  });

  it("clears the last run's failures and progress when the run is retried", async () => {
    failInterface(new Error("Interface is locked"));
    const { user } = renderDialog("archimate");
    await screen.findByRole("list");
    await user.click(applyButton());
    await screen.findByRole("alert");

    const pending = holdPatches();
    await user.click(applyButton());
    const bar = await screen.findByRole("progressbar");
    expect(bar).toHaveAttribute("aria-valuenow", "0");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(cancelButton()).toBeDisabled();
    for (let i = 0; i < 3; i++) {
      await waitFor(() => expect(pending).toHaveLength(i + 1));
      act(() => pending[i]());
    }
    await waitFor(() => expect(screen.queryByRole("progressbar")).not.toBeInTheDocument());
  });

  it("opens again clean: no old failures, the shade switch off, Cancel again", async () => {
    failInterface(new Error("Interface is locked"));
    const { user, onClose, reopen } = renderDialog("archimate");
    await screen.findByRole("list");
    await user.click(shadeSwitch());
    expect(shadeSwitch()).toBeChecked();
    await user.click(applyButton());
    await screen.findByRole("alert");
    await user.click(screen.getByRole("button", { name: tc("actions.close") }));
    expect(onClose).toHaveBeenCalledTimes(1);

    // The page closes the dialog, then opens the same preset again.
    reopen(null);
    reopen("archimate");
    await screen.findByRole("list");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(shadeSwitch()).not.toBeChecked();
    expect(cancelButton()).toBeEnabled();
  });
});
