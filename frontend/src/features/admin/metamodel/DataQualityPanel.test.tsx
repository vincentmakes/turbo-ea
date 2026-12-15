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

    // All five built-in factor rows are present (by the row's title: the
    // required built-in switches above carry some of the same names).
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
/*  Required built-in attributes (#1527) — saved as soon as they are switched  */
/* ------------------------------------------------------------------------- */

describe("DataQualityPanel required built-in attributes", () => {
  const patch = api.patch as unknown as Mock;
  const block = () => screen.getByTestId("type-required-builtins");
  const sw = (name: string) => within(block()).getByRole("checkbox", { name });
  const NAMES = ["Description", "Lifecycle", "Stakeholders", "Subtype"];
  const SUBTYPES = [{ key: "Business", label: "Business" }] as CardType["subtypes"];

  beforeEach(() => {
    patch.mockReset();
    patch.mockResolvedValue({});
  });

  function renderPanel(overrides: Partial<CardType> = {}) {
    const onRefresh = vi.fn();
    const user = userEvent.setup();
    render(
      <DataQualityPanel
        cardType={makeType({ subtypes: SUBTYPES, ...overrides })}
        onRefresh={onRefresh}
      />,
    );
    return { user, onRefresh };
  }

  it("is titled and explained, between the approval requirements and the composition", () => {
    renderPanel();
    expect(within(block()).getByText("Required built-in attributes")).toBeInTheDocument();
    expect(
      within(block()).getByText(
        "While one of these is empty on a card, its data quality score is held at 0, and the card cannot be approved when “Required fields must be filled” is on. Stakeholders is filled once someone holds a role that counts for data quality.",
      ),
    ).toBeInTheDocument();
    const approval = screen.getByTestId("type-approval-requirements");
    const composition = screen.getByText("Score composition");
    expect(approval.compareDocumentPosition(block()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(block().compareDocumentPosition(composition) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("shows the four switches in order, off on a type that requires none", () => {
    renderPanel();
    const boxes = within(block()).getAllByRole("checkbox");
    expect(boxes.map((b) => b.closest("label")?.textContent)).toEqual(NAMES);
    for (const b of boxes) {
      expect(b).not.toBeChecked();
      expect(b).toBeEnabled();
      expect(b).not.toHaveAttribute("aria-describedby");
    }
  });

  it("reflects the stored list, ignoring what is not a built-in", () => {
    renderPanel({
      section_config: { __required: ["subtype", "nonsense", "description"] } as unknown as CardType["section_config"],
    });
    expect(sw("Description")).toBeChecked();
    expect(sw("Lifecycle")).not.toBeChecked();
    expect(sw("Stakeholders")).not.toBeChecked();
    expect(sw("Subtype")).toBeChecked();
  });

  it.each([
    ["Description", [], ["description"]],
    ["Lifecycle", ["description", "subtype"], ["description", "lifecycle", "subtype"]],
    ["Stakeholders", ["subtype"], ["stakeholders", "subtype"]],
    ["Subtype", ["lifecycle"], ["lifecycle", "subtype"]],
    ["Description", ["description", "stakeholders"], ["stakeholders"]],
    ["Subtype", ["subtype"], []],
  ])(
    "switching %s on a type requiring %j saves %j, keeping every other key",
    async (name, stored, sent) => {
      const others = {
        __order: ["lifecycle", "description"],
        __dataQuality: { lifecycle: 3 },
        tags: { defaultExpanded: false },
      };
      const { user, onRefresh } = renderPanel({
        section_config: { ...others, __required: stored } as unknown as CardType["section_config"],
      });
      await user.click(sw(name));
      await waitFor(() => expect(onRefresh).toHaveBeenCalledTimes(1));
      expect(patch).toHaveBeenCalledTimes(1);
      expect(patch).toHaveBeenCalledWith("/metamodel/types/Application", {
        section_config: { ...others, __required: sent },
      });
    },
  );

  it("starts a list on a type that never stored a section config", async () => {
    const { user } = renderPanel({ section_config: undefined });
    await user.click(sw("Stakeholders"));
    await waitFor(() => expect(patch).toHaveBeenCalledTimes(1));
    expect(patch).toHaveBeenCalledWith("/metamodel/types/Application", {
      section_config: { __required: ["stakeholders"] },
    });
  });

  it("disables Subtype on a type with no subtypes when it is off, saying why, so it cannot be switched on", () => {
    renderPanel({
      subtypes: [],
      section_config: { __required: ["description"] } as unknown as CardType["section_config"],
    });
    const subtype = sw("Subtype");
    expect(subtype).toBeDisabled();
    expect(subtype).not.toBeChecked();
    expect(subtype).toHaveAccessibleDescription(
      "This card type has no subtypes, so this does not apply.",
    );
    expect(sw("Description")).toBeEnabled();
    expect(sw("Stakeholders")).toBeEnabled();
    expect(within(block()).getAllByText(/does not apply/)).toHaveLength(1);
    fireEvent.click(subtype);
    expect(patch).not.toHaveBeenCalled();
  });

  it("keeps Subtype switchable OFF on a type with no subtypes when it is stored on", async () => {
    const others = { __order: ["lifecycle"], tags: { defaultExpanded: false } };
    const { user, onRefresh } = renderPanel({
      subtypes: [],
      section_config: {
        ...others,
        __required: ["description", "subtype"],
      } as unknown as CardType["section_config"],
    });
    const subtype = sw("Subtype");
    expect(subtype).toBeEnabled();
    expect(subtype).toBeChecked();
    expect(subtype).toHaveAccessibleDescription(
      "This card type has no subtypes, so this does not apply.",
    );
    expect(
      within(block()).getByText("This card type has no subtypes, so this does not apply."),
    ).toBeInTheDocument();
    await user.click(subtype);
    await waitFor(() => expect(onRefresh).toHaveBeenCalledTimes(1));
    expect(patch).toHaveBeenCalledTimes(1);
    expect(patch).toHaveBeenCalledWith("/metamodel/types/Application", {
      section_config: { ...others, __required: ["description"] },
    });
  });

  it("disables a hidden section's switch when it is off: no save is possible", () => {
    renderPanel({
      section_config: {
        lifecycle: { hidden: true },
        __required: ["stakeholders"],
      } as unknown as CardType["section_config"],
    });
    const lifecycle = sw("Lifecycle");
    expect(lifecycle).toBeDisabled();
    expect(lifecycle).not.toBeChecked();
    expect(lifecycle).toHaveAccessibleDescription(
      "This section is hidden on the card page, so this does not apply.",
    );
    fireEvent.click(lifecycle);
    expect(patch).not.toHaveBeenCalled();
  });

  it("keeps a hidden section's switch enabled when it is stored on, and switching it off saves", async () => {
    const others = { __dataQuality: { lifecycle: 3 }, description: { hidden: true } };
    const { user, onRefresh } = renderPanel({
      section_config: {
        ...others,
        __required: ["description", "lifecycle", "subtype"],
      } as unknown as CardType["section_config"],
    });
    const description = sw("Description");
    expect(description).toBeEnabled();
    expect(description).toBeChecked();
    expect(description).toHaveAccessibleDescription(
      "This section is hidden on the card page, so this does not apply.",
    );
    expect(within(block()).getAllByText(/does not apply/)).toHaveLength(1);
    expect(sw("Lifecycle")).not.toHaveAttribute("aria-describedby");
    await user.click(description);
    await waitFor(() => expect(onRefresh).toHaveBeenCalledTimes(1));
    expect(patch).toHaveBeenCalledTimes(1);
    expect(patch).toHaveBeenCalledWith("/metamodel/types/Application", {
      section_config: { ...others, __required: ["lifecycle", "subtype"] },
    });
  });

  it("locks an inapplicable switch while saving, whether it is stored on or off", async () => {
    let resolvePatch: (v: unknown) => void = () => {};
    patch.mockImplementation(() => new Promise((resolve) => (resolvePatch = resolve)));
    const { user, onRefresh } = renderPanel({
      subtypes: [],
      section_config: {
        lifecycle: { hidden: true },
        __required: ["lifecycle"],
      } as unknown as CardType["section_config"],
    });
    expect(sw("Lifecycle")).toBeEnabled();
    expect(sw("Subtype")).toBeDisabled();

    await user.click(sw("Stakeholders"));
    expect(await screen.findByRole("status")).toHaveTextContent("Saving...");
    expect(sw("Lifecycle")).toBeDisabled();
    expect(sw("Lifecycle")).toBeChecked();
    expect(sw("Subtype")).toBeDisabled();
    fireEvent.click(sw("Lifecycle"));
    expect(patch).toHaveBeenCalledTimes(1);

    resolvePatch({});
    await waitFor(() => expect(onRefresh).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(sw("Lifecycle")).toBeEnabled());
    expect(sw("Subtype")).toBeDisabled();
  });

  it("disables Subtype when the type's subtypes are not given at all", () => {
    renderPanel({ subtypes: undefined });
    expect(sw("Subtype")).toBeDisabled();
  });

  it("disables Description and Lifecycle while their section is hidden on the card page", () => {
    renderPanel({
      section_config: {
        description: { hidden: true },
        lifecycle: { hidden: false },
      },
    });
    const description = sw("Description");
    expect(description).toBeDisabled();
    expect(description).toHaveAccessibleDescription(
      "This section is hidden on the card page, so this does not apply.",
    );
    expect(sw("Lifecycle")).toBeEnabled();
    expect(sw("Lifecycle")).not.toHaveAttribute("aria-describedby");
    expect(sw("Subtype")).toBeEnabled();
  });

  it("disables Lifecycle alone when only its section is hidden", () => {
    renderPanel({ section_config: { lifecycle: { hidden: true } } });
    expect(sw("Lifecycle")).toBeDisabled();
    expect(sw("Description")).toBeEnabled();
  });

  it("never disables Stakeholders: the panel does not hold the roles", () => {
    renderPanel({
      subtypes: [],
      section_config: { description: { hidden: true }, lifecycle: { hidden: true } },
    });
    expect(sw("Stakeholders")).toBeEnabled();
    expect(within(block()).getAllByText(/does not apply/)).toHaveLength(3);
  });

  it("locks the switches while a save is in flight and refuses a second change", async () => {
    let resolvePatch: (v: unknown) => void = () => {};
    patch.mockImplementation(() => new Promise((resolve) => (resolvePatch = resolve)));
    const { user, onRefresh } = renderPanel();

    await user.click(sw("Description"));
    expect(await screen.findByRole("status")).toHaveTextContent("Saving...");
    for (const name of NAMES) expect(sw(name)).toBeDisabled();
    fireEvent.click(sw("Lifecycle"));
    expect(patch).toHaveBeenCalledTimes(1);

    resolvePatch({});
    await waitFor(() => expect(onRefresh).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(sw("Description")).toBeEnabled());
    for (const name of NAMES) expect(sw(name)).toBeEnabled();
  });

  it("after a failed save shows the error and the switch shows the stored state", async () => {
    patch.mockRejectedValue(new Error("rescore failed"));
    const { user, onRefresh } = renderPanel({
      section_config: { __required: ["lifecycle"] } as unknown as CardType["section_config"],
    });
    await user.click(sw("Lifecycle"));
    expect(await screen.findByRole("alert")).toHaveTextContent("rescore failed");
    expect(onRefresh).not.toHaveBeenCalled();
    await waitFor(() => expect(sw("Lifecycle")).toBeEnabled());
    expect(sw("Lifecycle")).toBeChecked();
    expect(sw("Description")).not.toBeChecked();
  });
});
