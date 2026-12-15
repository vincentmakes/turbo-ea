import { describe, it, expect, vi, beforeEach, type Mock } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import i18n from "@/i18n";
import { alpha, createTheme } from "@mui/material/styles";
import DataQualityPanel from "./DataQualityPanel";
import { api } from "@/api/client";
import type { CardType } from "@/types";

vi.mock("@/api/client", () => ({
  api: { patch: vi.fn().mockResolvedValue({}) },
}));

function makeType(overrides: Partial<CardType> = {}): CardType {
  return {
    key: "Application",
    label: "Application",
    icon: "apps",
    color: "#0f7eb5",
    has_hierarchy: false,
    has_successors: false,
    subtypes: [],
    fields_schema: [
      { section: "Details", fields: [{ key: "vendor", label: "Vendor", type: "text", weight: 2 }] },
    ],
    built_in: true,
    is_hidden: false,
    sort_order: 0,
    ...overrides,
  };
}

describe("DataQualityPanel built-in factors", () => {
  it("renders all five built-in factors, each with a weight tier", () => {
    render(<DataQualityPanel cardType={makeType()} onRefresh={() => {}} />);

    // All five built-in factor rows are present (by the row's title).
    expect(screen.getByTitle("Description")).toBeInTheDocument();
    expect(screen.getByTitle("Lifecycle")).toBeInTheDocument();
    expect(screen.getByTitle("Mandatory relations")).toBeInTheDocument();
    expect(screen.getByTitle("Mandatory tags")).toBeInTheDocument();
    expect(screen.getByTitle("Stakeholder roles")).toBeInTheDocument();

    // One slider per built-in (5) + one per field (1) = 6.
    expect(screen.getAllByRole("slider")).toHaveLength(6);
  });

  it("separates the share bar's segments with a translucent white hairline", () => {
    render(<DataQualityPanel cardType={makeType()} onRefresh={() => {}} />);
    const segments = screen.getAllByLabelText(/ — \d+%$/);
    expect(segments.length).toBeGreaterThan(1);
    const hairline = `1px solid ${alpha(createTheme().palette.common.white, 0.5)}`;
    for (const segment of segments) expect(segment).toHaveStyle({ borderRight: hairline });
  });

  it("shows the configured weight for lifecycle (and defaults the rest to Normal)", () => {
    const cardType = makeType({
      section_config: { __dataQuality: { lifecycle: 3, description: 0 } },
    });
    render(<DataQualityPanel cardType={cardType} onRefresh={() => {}} />);

    // Lifecycle configured to Critical (3), description to Ignore (0),
    // relations/tags default to Normal (1).
    expect(screen.getByText("Critical (3)")).toBeInTheDocument();
    expect(screen.getByText("Ignore (0)")).toBeInTheDocument();
    expect(screen.getAllByText("Normal (1)").length).toBeGreaterThanOrEqual(2);
  });
});

describe("DataQualityPanel saving", () => {
  const patch = api.patch as unknown as Mock;

  beforeEach(() => {
    patch.mockReset();
    patch.mockResolvedValue({});
  });

  /** The Lifecycle slider: built-ins render in a fixed order, Lifecycle second. */
  const lifecycleSlider = () => screen.getAllByRole("slider")[1];

  it("locks every slider and says it is saving while a weight change is in flight", async () => {
    let resolvePatch: (v: unknown) => void = () => {};
    patch.mockImplementation(() => new Promise((resolve) => (resolvePatch = resolve)));
    const onRefresh = vi.fn();
    render(<DataQualityPanel cardType={makeType()} onRefresh={onRefresh} />);

    fireEvent.change(lifecycleSlider(), { target: { value: 3 } });

    expect(patch).toHaveBeenCalledTimes(1);
    expect(patch.mock.calls[0][1]).toEqual({ section_config: { __dataQuality: { lifecycle: 3 } } });
    expect(await screen.findByRole("status")).toHaveTextContent("Saving...");
    for (const s of screen.getAllByRole("slider")) expect(s).toBeDisabled();
    // A second change while the first is in flight is refused.
    fireEvent.change(screen.getAllByRole("slider")[0], { target: { value: 0 } });
    expect(patch).toHaveBeenCalledTimes(1);

    resolvePatch({});
    await waitFor(() => expect(onRefresh).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.queryByRole("status")).toBeNull());
    for (const s of screen.getAllByRole("slider")) expect(s).toBeEnabled();
  });

  it("shows a failed save in the panel, does not refresh and snaps the slider back", async () => {
    patch.mockRejectedValue(new Error("rescore failed"));
    const onRefresh = vi.fn();
    render(<DataQualityPanel cardType={makeType()} onRefresh={onRefresh} />);
    expect(screen.queryByText("Critical (3)")).toBeNull();

    fireEvent.change(lifecycleSlider(), { target: { value: 3 } });

    expect(await screen.findByRole("alert")).toHaveTextContent("rescore failed");
    expect(onRefresh).not.toHaveBeenCalled();
    // The slider is back on the stored weight (Normal) and usable again.
    await waitFor(() => expect(screen.queryByText("Critical (3)")).toBeNull());
    expect(lifecycleSlider()).toBeEnabled();

    // The next successful change clears the message.
    patch.mockResolvedValue({});
    fireEvent.change(lifecycleSlider(), { target: { value: 2 } });
    await waitFor(() => expect(onRefresh).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("writes a field weight into fields_schema", async () => {
    const onRefresh = vi.fn();
    render(<DataQualityPanel cardType={makeType()} onRefresh={onRefresh} />);
    fireEvent.change(screen.getAllByRole("slider")[5], { target: { value: 0 } });
    await waitFor(() => expect(onRefresh).toHaveBeenCalledTimes(1));
    expect(patch.mock.calls[0][1]).toEqual({
      fields_schema: [
        { section: "Details", fields: [{ key: "vendor", label: "Vendor", type: "text", weight: 0 }] },
      ],
    });
  });
});

/* ------------------------------------------------------------------------- */
/*  Approval requirements (#1494) — saved as soon as they are changed          */
/* ------------------------------------------------------------------------- */

describe("DataQualityPanel approval requirements", () => {
  const patch = api.patch as unknown as Mock;
  const ta = (key: string) => i18n.t(`admin:${key}`) as string;
  const REQUIRES = () => screen.getByLabelText(ta("metamodel.typeDrawer.approval.requiresFields"));
  const MIN_ON = () => screen.getByLabelText(ta("metamodel.typeDrawer.approval.minQuality"));
  const MIN_VALUE = () =>
    screen.queryByRole("spinbutton", { name: ta("metamodel.typeDrawer.approval.minQualityValue") });

  beforeEach(() => {
    patch.mockReset();
    patch.mockResolvedValue({});
  });

  function renderPanel(overrides: Partial<CardType> = {}) {
    const onRefresh = vi.fn();
    const user = userEvent.setup();
    render(<DataQualityPanel cardType={makeType(overrides)} onRefresh={onRefresh} />);
    return { user, onRefresh };
  }

  it("names the section, explains it and sits above the score composition", () => {
    renderPanel();
    const section = screen.getByTestId("type-approval-requirements");
    expect(within(section).getByText(ta("metamodel.typeDrawer.approval.title"))).toBeInTheDocument();
    expect(within(section).getByText(ta("metamodel.typeDrawer.approval.help"))).toBeInTheDocument();
    const composition = screen.getByText(ta("metamodel.dataQuality.composition"));
    expect(
      section.compareDocumentPosition(composition) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("reflects a type with neither requirement: both switches off, no minimum field", () => {
    renderPanel();
    expect(REQUIRES()).not.toBeChecked();
    expect(MIN_ON()).not.toBeChecked();
    expect(MIN_VALUE()).toBeNull();
  });

  it("reflects a type with both requirements: both switches on, the stored minimum shown", () => {
    renderPanel({ approval_requires_fields: true, approval_min_data_quality: 55 });
    expect(REQUIRES()).toBeChecked();
    expect(MIN_ON()).toBeChecked();
    expect(MIN_VALUE()).toHaveValue(55);
    expect(screen.getByText("%")).toBeInTheDocument();
    expect(screen.getByText(ta("metamodel.typeDrawer.approval.minQualityHelp"))).toBeInTheDocument();
  });

  it("bounds the minimum input to whole numbers from 1 to 100", () => {
    renderPanel({ approval_min_data_quality: 55 });
    const input = MIN_VALUE()!;
    expect(input).toHaveAttribute("min", "1");
    expect(input).toHaveAttribute("max", "100");
    expect(input).toHaveAttribute("step", "1");
  });

  it.each([
    [false, true],
    [true, false],
  ])("required fields switch (stored %s) saves %s on its own", async (stored, sent) => {
    const { user, onRefresh } = renderPanel({ approval_requires_fields: stored });
    await user.click(REQUIRES());
    await waitFor(() => expect(onRefresh).toHaveBeenCalledTimes(1));
    expect(patch).toHaveBeenCalledTimes(1);
    expect(patch).toHaveBeenCalledWith("/metamodel/types/Application", {
      approval_requires_fields: sent,
    });
  });

  it("switching the minimum on saves 70", async () => {
    const { user, onRefresh } = renderPanel();
    await user.click(MIN_ON());
    await waitFor(() => expect(onRefresh).toHaveBeenCalledTimes(1));
    expect(patch).toHaveBeenCalledTimes(1);
    expect(patch).toHaveBeenCalledWith("/metamodel/types/Application", {
      approval_min_data_quality: 70,
    });
  });

  it("switching the minimum off saves null", async () => {
    const { user, onRefresh } = renderPanel({ approval_min_data_quality: 55 });
    await user.click(MIN_ON());
    await waitFor(() => expect(onRefresh).toHaveBeenCalledTimes(1));
    expect(patch).toHaveBeenCalledTimes(1);
    expect(patch).toHaveBeenCalledWith("/metamodel/types/Application", {
      approval_min_data_quality: null,
    });
  });

  it("saves a changed minimum when the field is left", async () => {
    const { user, onRefresh } = renderPanel({ approval_min_data_quality: 55 });
    await user.clear(MIN_VALUE()!);
    await user.type(MIN_VALUE()!, "80");
    expect(patch).not.toHaveBeenCalled();
    await user.tab();
    await waitFor(() => expect(onRefresh).toHaveBeenCalledTimes(1));
    expect(patch).toHaveBeenCalledTimes(1);
    expect(patch).toHaveBeenCalledWith("/metamodel/types/Application", {
      approval_min_data_quality: 80,
    });
  });

  it.each([
    ["1", 1],
    ["100", 100],
  ])("saves the bound %s when Enter is pressed", async (v, n) => {
    const { user, onRefresh } = renderPanel({ approval_min_data_quality: 55 });
    await user.clear(MIN_VALUE()!);
    await user.type(MIN_VALUE()!, `${v}{Enter}`);
    await waitFor(() => expect(onRefresh).toHaveBeenCalledTimes(1));
    expect(patch).toHaveBeenCalledTimes(1);
    expect(patch).toHaveBeenCalledWith("/metamodel/types/Application", {
      approval_min_data_quality: n,
    });
  });

  it("other keys do not save", async () => {
    const { user } = renderPanel({ approval_min_data_quality: 55 });
    await user.clear(MIN_VALUE()!);
    await user.type(MIN_VALUE()!, "80{Escape}");
    expect(MIN_VALUE()).toHaveValue(80);
    expect(patch).not.toHaveBeenCalled();
  });

  it("sends nothing when the minimum is left unchanged", async () => {
    const { user } = renderPanel({ approval_min_data_quality: 55 });
    await user.clear(MIN_VALUE()!);
    await user.type(MIN_VALUE()!, "55{Enter}");
    await user.tab();
    expect(MIN_VALUE()).toHaveValue(55);
    expect(patch).not.toHaveBeenCalled();
  });

  it.each([["0"], ["101"], ["7.5"], [""]])(
    "refuses %j with a field error and sends nothing",
    async (v) => {
      const { user } = renderPanel({ approval_min_data_quality: 55 });
      await user.clear(MIN_VALUE()!);
      if (v) await user.type(MIN_VALUE()!, v);
      await user.keyboard("{Enter}");
      await user.tab();
      expect(
        await screen.findByText(ta("metamodel.typeDrawer.approval.minQualityInvalid")),
      ).toBeInTheDocument();
      expect(MIN_VALUE()).toHaveAttribute("aria-invalid", "true");
      expect(patch).not.toHaveBeenCalled();
    },
  );

  it("locks every approval control while a save is in flight", async () => {
    let resolvePatch: (v: unknown) => void = () => {};
    patch.mockImplementation(() => new Promise((resolve) => (resolvePatch = resolve)));
    const { user, onRefresh } = renderPanel({ approval_min_data_quality: 55 });

    await user.click(REQUIRES());
    expect(await screen.findByRole("status")).toHaveTextContent("Saving...");
    expect(REQUIRES()).toBeDisabled();
    expect(MIN_ON()).toBeDisabled();
    expect(MIN_VALUE()).toBeDisabled();

    resolvePatch({});
    await waitFor(() => expect(onRefresh).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(REQUIRES()).toBeEnabled());
    expect(MIN_ON()).toBeEnabled();
    expect(MIN_VALUE()).toBeEnabled();
  });

  it("after a failed save shows the error and puts the field back on the stored minimum", async () => {
    let rejectPatch: (e: unknown) => void = () => {};
    patch.mockImplementation(() => new Promise((_, reject) => (rejectPatch = reject)));
    const { user, onRefresh } = renderPanel({ approval_min_data_quality: 55 });

    await user.clear(MIN_VALUE()!);
    await user.type(MIN_VALUE()!, "80{Enter}");
    expect(patch).toHaveBeenCalledWith("/metamodel/types/Application", {
      approval_min_data_quality: 80,
    });
    await waitFor(() => expect(MIN_VALUE()).toBeDisabled());

    rejectPatch(new Error("policy refused"));
    expect(await screen.findByRole("alert")).toHaveTextContent("policy refused");
    await waitFor(() => expect(MIN_VALUE()).toHaveValue(55));
    expect(MIN_VALUE()).toBeEnabled();
    expect(MIN_ON()).toBeChecked();
    expect(onRefresh).not.toHaveBeenCalled();
  });
});

/* ------------------------------------------------------------------------- */
/*  Required built-in attributes (#1527) moved to the type drawer's rows       */
/* ------------------------------------------------------------------------- */

describe("DataQualityPanel and the required built-in attributes", () => {
  it("no longer offers the required built-in switches: they are edited from each attribute's row", () => {
    render(
      <DataQualityPanel
        cardType={makeType({
          section_config: { __required: ["description"] } as unknown as CardType["section_config"],
        })}
        onRefresh={() => {}}
      />,
    );
    expect(screen.queryByTestId("type-required-builtins")).not.toBeInTheDocument();
    expect(screen.queryByRole("checkbox", { name: "Description" })).not.toBeInTheDocument();
    // Only the two approval switches remain.
    expect(screen.getAllByRole("checkbox")).toHaveLength(2);
  });

  it("says that the required-fields approval rule also covers the required built-in attributes", () => {
    render(<DataQualityPanel cardType={makeType()} onRefresh={() => {}} />);
    const section = screen.getByTestId("type-approval-requirements");
    expect(
      within(section).getByText(/also covers the built-in attributes marked required/),
    ).toBeInTheDocument();
  });
});
