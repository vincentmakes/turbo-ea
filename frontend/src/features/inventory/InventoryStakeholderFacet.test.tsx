/**
 * The Inventory sidebar's Stakeholders facet on its own (discussion #1481):
 * one multi-select per offered role, the picked chips, the search box, and
 * the "not applied" list for picks on a role no facet offers.
 */
import { describe, it, expect, vi } from "vitest";
import { useState } from "react";
import { render, screen, fireEvent, within, waitFor } from "@testing-library/react";
import InventoryStakeholderFacet, { type StakeholderRolesState } from "./InventoryStakeholderFacet";
import type { StakeholderFacet, StakeholderFilters } from "@/lib/stakeholderFilters";
import type { StakeholderRoleOption } from "@/types";

const FACETS: StakeholderFacet[] = [
  {
    roleKey: "responsible",
    role: { key: "responsible", label: "Responsible" },
    options: [
      { key: "u-anna", label: "Anna Berg" },
      { key: "u-jan", label: "Jan Olsen" },
      { key: "u-maria", label: "Maria Jansen" },
    ],
  },
  {
    roleKey: "sponsor",
    role: { key: "sponsor", label: "Executive Sponsor" },
    options: [{ key: "u-sam", label: "Sam Lee" }],
  },
];

interface Props {
  facets?: StakeholderFacet[];
  value?: StakeholderFilters;
  rolesState?: StakeholderRolesState;
  knownRoles?: StakeholderRoleOption[];
  expanded?: boolean;
  count?: number;
}

/** Controlled like the sidebar: every change is recorded and applied. */
function renderFacet(props: Props = {}) {
  const changes: StakeholderFilters[] = [];
  const onClear = vi.fn();
  const onToggle = vi.fn();
  function Harness() {
    const [value, setValue] = useState<StakeholderFilters>(props.value ?? {});
    return (
      <InventoryStakeholderFacet
        facets={props.facets ?? FACETS}
        value={value}
        onChange={(next) => {
          changes.push(next);
          setValue(next);
        }}
        onClear={onClear}
        count={props.count ?? 0}
        expanded={props.expanded ?? true}
        onToggle={onToggle}
        rolesState={props.rolesState ?? "ready"}
        knownRoles={props.knownRoles ?? []}
      />
    );
  }
  const utils = render(<Harness />);
  return { ...utils, changes, last: () => changes[changes.length - 1], onClear, onToggle };
}

function comboboxFor(labelText: string): HTMLElement {
  const label = screen.getAllByText(labelText).find((el) => el.tagName === "LABEL");
  if (!label) throw new Error(`no field labelled ${labelText}`);
  return within(label.closest(".MuiFormControl-root") as HTMLElement).getByRole("combobox");
}

function openSelect(labelText: string): HTMLElement {
  fireEvent.mouseDown(comboboxFor(labelText));
  return screen.getByRole("listbox");
}

/** The labels of the options a listbox offers, in order. */
function optionLabels(listbox: HTMLElement): (string | null)[] {
  return within(listbox)
    .getAllByRole("option")
    .filter((o) => o.hasAttribute("data-value"))
    .map((o) => o.textContent);
}

function searchBox(listbox: HTMLElement): HTMLInputElement {
  return within(listbox).getByPlaceholderText("Search…") as HTMLInputElement;
}

describe("InventoryStakeholderFacet", () => {
  it("renders nothing with no role offered and no pick stored", () => {
    const { container } = renderFacet({ facets: [] });
    expect(container).toBeEmptyDOMElement();
  });

  it("shows the section with its count, one select per role, (empty) first, then the holders", () => {
    const { onClear, onToggle } = renderFacet({ count: 2 });
    const header = screen.getByText("Stakeholders").closest("[role=button]")!;
    expect(header).toHaveTextContent("2");
    fireEvent.click(header);
    expect(onToggle).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Clear Stakeholders filters" }));
    expect(onClear).toHaveBeenCalledTimes(1);
    expect(comboboxFor("Executive Sponsor")).toBeInTheDocument();
    expect(optionLabels(openSelect("Responsible"))).toEqual([
      "(empty)",
      "Anna Berg",
      "Jan Olsen",
      "Maria Jansen",
    ]);
  });

  it("picks and unpicks people and (empty), dropping a role left without a pick", () => {
    const { last } = renderFacet({ value: { sponsor: ["u-sam"] } });
    const listbox = openSelect("Responsible");
    fireEvent.click(within(listbox).getByRole("option", { name: "Jan Olsen" }));
    expect(last()).toEqual({ sponsor: ["u-sam"], responsible: ["u-jan"] });
    fireEvent.click(within(listbox).getByRole("option", { name: "(empty)" }));
    expect(last()).toEqual({ sponsor: ["u-sam"], responsible: ["u-jan", "__empty__"] });
    fireEvent.click(within(listbox).getByRole("option", { name: "Jan Olsen" }));
    fireEvent.click(within(listbox).getByRole("option", { name: "(empty)" }));
    expect(last()).toEqual({ sponsor: ["u-sam"] });
  });

  it("shows the picks as chips; a chip's delete unpicks that entry alone, without opening the menu", () => {
    const { last, changes } = renderFacet({
      value: { responsible: ["u-anna", "__empty__", "u-jan"] },
    });
    const combobox = comboboxFor("Responsible");
    const chipOf = (label: string) =>
      within(combobox).getByText(label).closest(".MuiChip-root") as HTMLElement;
    expect(within(combobox).getByText("(empty)")).toBeInTheDocument();
    const deleteIcon = chipOf("Anna Berg").querySelector(".MuiChip-deleteIcon")!;
    fireEvent.mouseDown(deleteIcon);
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    fireEvent.click(deleteIcon);
    expect(last()).toEqual({ responsible: ["__empty__", "u-jan"] });
    fireEvent.click(chipOf("(empty)").querySelector(".MuiChip-deleteIcon")!);
    expect(last()).toEqual({ responsible: ["u-jan"] });
    fireEvent.click(chipOf("Jan Olsen").querySelector(".MuiChip-deleteIcon")!);
    expect(last()).toEqual({});
    expect(changes).toHaveLength(3);
  });

  it("shows no chip for a pick the role has no option for", () => {
    renderFacet({ value: { responsible: ["u-unknown", "u-anna"] } });
    const combobox = comboboxFor("Responsible");
    const chips = combobox.querySelectorAll(".MuiChip-label");
    expect([...chips].map((c) => c.textContent)).toEqual(["Anna Berg"]);
  });

  it("narrows and ranks the options on the search input; (empty) stays while its label matches", () => {
    renderFacet();
    const listbox = openSelect("Responsible");
    fireEvent.change(searchBox(listbox), { target: { value: "jan" } });
    // Starts with before a word start before contains.
    expect(optionLabels(listbox)).toEqual(["Jan Olsen", "Maria Jansen"]);
    fireEvent.change(searchBox(listbox), { target: { value: "emp" } });
    expect(optionLabels(listbox)).toEqual(["(empty)"]);
    fireEvent.change(searchBox(listbox), { target: { value: "(empty)" } });
    expect(optionLabels(listbox)).toEqual(["(empty)"]);
    fireEvent.change(searchBox(listbox), { target: { value: "   " } });
    expect(optionLabels(listbox)).toEqual(["(empty)", "Anna Berg", "Jan Olsen", "Maria Jansen"]);
  });

  it("puts the cursor in the search box and keeps it there while typing", async () => {
    renderFacet();
    const listbox = openSelect("Responsible");
    const input = searchBox(listbox);
    await waitFor(() => expect(input).toHaveFocus());
    // A letter typed in the box is search text, not the menu's jump-to-item.
    fireEvent.keyDown(input, { key: "m" });
    expect(input).toHaveFocus();
  });

  it("clears a role's search when its menu closes", async () => {
    renderFacet();
    let listbox = openSelect("Responsible");
    fireEvent.change(searchBox(listbox), { target: { value: "jan" } });
    fireEvent.keyDown(listbox, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("listbox")).not.toBeInTheDocument());
    listbox = openSelect("Responsible");
    expect(searchBox(listbox)).toHaveValue("");
    expect(optionLabels(listbox)).toEqual(["(empty)", "Anna Berg", "Jan Olsen", "Maria Jansen"]);
  });

  it("lists nothing as not applied while every pick sits on an offered role", () => {
    renderFacet({ value: { responsible: ["u-anna"], sponsor: ["u-sam"], ghost: [] } });
    expect(screen.queryByTestId("stakeholder-picks-not-applied")).not.toBeInTheDocument();
    expect(screen.queryByText(/not applied/)).not.toBeInTheDocument();
  });

  it("lists a pick on a role no facet offers as not applied, explained, labelled and removable", () => {
    const { last } = renderFacet({
      value: { responsible: ["u-anna"], techOwner: ["u-x"], constructor: ["u-y"] },
      knownRoles: [{ key: "techOwner", label: "Technical Owner" }],
    });
    const notApplied = screen.getByTestId("stakeholder-picks-not-applied");
    expect(
      [...notApplied.querySelectorAll(".MuiChip-label")].map((c) => c.textContent),
    ).toEqual(["Technical Owner: not applied", "Unknown role (constructor): not applied"]);
    const chip = within(notApplied)
      .getByText("Technical Owner: not applied")
      .closest(".MuiChip-root") as HTMLElement;
    expect(chip).toHaveAttribute(
      "title",
      "This stakeholder filter is not applied: the role is not available for the card types shown. Remove it; changing the card type selection also clears it.",
    );
    // The roles loaded: no warning.
    expect(screen.queryByText(/could not be loaded/)).not.toBeInTheDocument();
    fireEvent.click(chip.querySelector(".MuiChip-deleteIcon")!);
    expect(last()).toEqual({ responsible: ["u-anna"], constructor: ["u-y"] });
  });

  it("warns when the roles failed to load and lists the stored pick as not applied", () => {
    renderFacet({ facets: [], rolesState: "failed", value: { responsible: ["u-anna"] } });
    expect(
      screen.getByText("The stakeholder filter could not be loaded and is not applied."),
    ).toBeInTheDocument();
    expect(screen.getByText("Unknown role (responsible): not applied")).toBeInTheDocument();
  });

  it("calls nothing not applied while the roles are loading", () => {
    renderFacet({ facets: [], rolesState: "loading", value: { responsible: ["u-anna"] } });
    expect(screen.getByText("Stakeholders")).toBeInTheDocument();
    expect(screen.queryByTestId("stakeholder-picks-not-applied")).not.toBeInTheDocument();
    expect(screen.queryByText(/could not be loaded/)).not.toBeInTheDocument();
  });
});
