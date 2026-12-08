import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, waitFor, within, fireEvent } from "@testing-library/react";

import i18n from "@/i18n";
import { renderWithProviders } from "@/test/render";
import { makeCardType } from "@/test/fixtures/metamodel";
import { ARCHIMATE_LAYER_ACCENT } from "@/theme/tokens";
import PalettePresetDialog, { type PalettePreset } from "./PalettePresetDialog";

vi.mock("@/api/client", () => ({
  api: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}));

import { api } from "@/api/client";

const ta = (key: string, opts?: Record<string, unknown>) => i18n.t(`admin:${key}`, opts) as string;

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
const CUSTOM = makeCardType({ key: "Custom", label: "Custom", color: "#123456", built_in: false });

function renderDialog(preset: PalettePreset | null, types = [APP, IFACE, GOAL, CUSTOM]) {
  const onClose = vi.fn();
  const onApplied = vi.fn();
  const utils = renderWithProviders(
    <PalettePresetDialog preset={preset} types={types} onClose={onClose} onApplied={onApplied} />,
  );
  return { ...utils, onClose, onApplied };
}

const changesList = () => screen.getByRole("list", { name: ta("metamodel.archimate.changesList") });

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(api.patch).mockResolvedValue({} as never);
});

describe("PalettePresetDialog — Apply ArchiMate colours", () => {
  it("lists each mapped type with a before and an after swatch, skipping unmapped ones", async () => {
    renderDialog("archimate");
    const list = await screen.findByRole("list", { name: ta("metamodel.archimate.changesList") });
    const rows = within(list).getAllByRole("listitem");
    expect(rows.map((r) => r.textContent)).toEqual([
      expect.stringContaining("Application"),
      expect.stringContaining("Interface"),
      expect.stringContaining("Objective"),
    ]);
    const before = within(rows[0]).getByRole("img", {
      name: ta("metamodel.archimate.before", { name: "Application" }),
    });
    const after = within(rows[0]).getByRole("img", {
      name: ta("metamodel.archimate.after", { name: "Application" }),
    });
    expect(before).toHaveAttribute("title", "#0f7eb5");
    expect(after).toHaveAttribute("title", ARCHIMATE_LAYER_ACCENT.application);
    expect(within(list).queryByText("Custom")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: ta("metamodel.archimate.applyCount", { count: 3 }) })).toBeEnabled();
  });

  it("shades types that share a layer when the switch is on", async () => {
    const { user } = renderDialog("archimate");
    await screen.findByRole("list");
    const swatch = (name: string) =>
      screen.getByRole("img", { name: ta("metamodel.archimate.after", { name }) });
    expect(swatch("Application")).toHaveAttribute("title", swatch("Interface").getAttribute("title"));
    await user.click(screen.getByRole("checkbox", { name: ta("metamodel.archimate.shadeLayers") }));
    expect(swatch("Application").getAttribute("title")).not.toBe(swatch("Interface").getAttribute("title"));
    // A lone type in its layer keeps the plain accent.
    expect(swatch("Objective")).toHaveAttribute("title", ARCHIMATE_LAYER_ACCENT.motivation);
  });

  it("writes each colour with its own PATCH, in list order, then refreshes and closes", async () => {
    const { user, onApplied, onClose } = renderDialog("archimate");
    await screen.findByRole("list");
    await user.click(screen.getByRole("button", { name: ta("metamodel.archimate.applyCount", { count: 3 }) }));
    await waitFor(() => expect(onApplied).toHaveBeenCalledTimes(1));
    expect(vi.mocked(api.patch).mock.calls).toEqual([
      ["/metamodel/types/Application", { color: ARCHIMATE_LAYER_ACCENT.application }],
      ["/metamodel/types/Interface", { color: ARCHIMATE_LAYER_ACCENT.application }],
      ["/metamodel/types/Objective", { color: ARCHIMATE_LAYER_ACCENT.motivation }],
    ]);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("waits for each PATCH before starting the next", async () => {
    const pending: Array<() => void> = [];
    vi.mocked(api.patch).mockImplementation(
      () => new Promise((resolve) => pending.push(() => resolve({} as never))),
    );
    const { user, onApplied } = renderDialog("archimate");
    await screen.findByRole("list");
    await user.click(screen.getByRole("button", { name: ta("metamodel.archimate.applyCount", { count: 3 }) }));
    await waitFor(() => expect(api.patch).toHaveBeenCalledTimes(1));
    pending[0]();
    await waitFor(() => expect(api.patch).toHaveBeenCalledTimes(2));
    pending[1]();
    await waitFor(() => expect(api.patch).toHaveBeenCalledTimes(3));
    expect(onApplied).not.toHaveBeenCalled();
    pending[2]();
    await waitFor(() => expect(onApplied).toHaveBeenCalledTimes(1));
  });

  it("reports a mid-run failure, still runs the rest, and stays open", async () => {
    vi.mocked(api.patch).mockImplementation((path: string) =>
      path.endsWith("/Interface")
        ? Promise.reject(new Error("Interface is locked"))
        : Promise.resolve({} as never),
    );
    const { user, onApplied, onClose } = renderDialog("archimate");
    await screen.findByRole("list");
    await user.click(screen.getByRole("button", { name: ta("metamodel.archimate.applyCount", { count: 3 }) }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(ta("metamodel.archimate.someFailed", { count: 1 }));
    expect(alert).toHaveTextContent("Interface: Interface is locked");
    expect(api.patch).toHaveBeenCalledTimes(3);
    expect(vi.mocked(api.patch).mock.calls[2][0]).toBe("/metamodel/types/Objective");
    expect(onApplied).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();
  });

  it("cannot start a second run while one is in flight", async () => {
    let release: () => void = () => {};
    vi.mocked(api.patch).mockImplementationOnce(
      () => new Promise((resolve) => (release = () => resolve({} as never))),
    );
    renderDialog("archimate");
    await screen.findByRole("list");
    const apply = screen.getByRole("button", { name: ta("metamodel.archimate.applyCount", { count: 3 }) });
    // Two clicks in the same tick: the second lands before any re-render.
    fireEvent.click(apply);
    fireEvent.click(apply);
    await waitFor(() => expect(api.patch).toHaveBeenCalledTimes(1));
    release();
    await waitFor(() => expect(api.patch).toHaveBeenCalledTimes(3));
    // Nothing more after the single run ends.
    await new Promise((r) => setTimeout(r, 20));
    expect(api.patch).toHaveBeenCalledTimes(3);
  });

  it("says so when nothing would change", async () => {
    const done = { ...APP, color: ARCHIMATE_LAYER_ACCENT.application };
    renderDialog("archimate", [done, CUSTOM]);
    expect(await screen.findByText(ta("metamodel.archimate.nothingToChange"))).toBeInTheDocument();
    expect(screen.getByRole("button", { name: ta("metamodel.archimate.applyCount", { count: 0 }) })).toBeDisabled();
  });
});

describe("PalettePresetDialog — Restore default colours", () => {
  it("lists and restores only the types whose colour differs from their default", async () => {
    const drifted = { ...APP, color: ARCHIMATE_LAYER_ACCENT.application };
    const { user, onApplied } = renderDialog("default", [drifted, IFACE, CUSTOM]);
    expect(screen.queryByRole("checkbox", { name: ta("metamodel.archimate.shadeLayers") })).not.toBeInTheDocument();
    await screen.findByRole("list");
    expect(within(changesList()).getAllByRole("listitem")).toHaveLength(1);
    await user.click(screen.getByRole("button", { name: ta("metamodel.archimate.restoreCount", { count: 1 }) }));
    await waitFor(() => expect(onApplied).toHaveBeenCalledTimes(1));
    expect(api.patch).toHaveBeenCalledWith("/metamodel/types/Application", { color: "#0f7eb5" });
    expect(api.patch).toHaveBeenCalledTimes(1);
  });

  it("says so when every type already has its default", async () => {
    renderDialog("default", [APP, IFACE, CUSTOM]);
    expect(await screen.findByText(ta("metamodel.archimate.nothingToChange"))).toBeInTheDocument();
  });

  it("renders nothing while closed", () => {
    renderDialog(null);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
