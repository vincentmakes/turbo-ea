import { describe, it, expect, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import { useState } from "react";

import i18n from "@/i18n";
import { renderWithProviders, wrapWithProviders } from "@/test/render";
import { ARCHIMATE_ICONS } from "@/lib/archimateIcons";
import ArchimateElementPicker from "./ArchimateElementPicker";

const tc = (key: string) => i18n.t(`common:${key}`) as string;

function Harness({
  initial = null,
  onChange,
  placeholder,
}: {
  initial?: string | null;
  onChange: (v: string | null) => void;
  placeholder?: string;
}) {
  const [value, setValue] = useState<string | null>(initial);
  return (
    <ArchimateElementPicker
      value={value}
      label="Element"
      placeholder={placeholder}
      onChange={(v) => {
        setValue(v);
        onChange(v);
      }}
    />
  );
}

describe("ArchimateElementPicker", () => {
  it("lists every element grouped under its layer, in the library's layer order", async () => {
    const { user } = renderWithProviders(<Harness onChange={vi.fn()} />);
    await user.click(screen.getByRole("combobox", { name: "Element" }));
    const listbox = await screen.findByRole("listbox");
    expect(within(listbox).getAllByRole("option")).toHaveLength(58);
    const groups = [...listbox.querySelectorAll(".MuiAutocomplete-groupLabel")].map((g) => g.textContent);
    expect(groups).toEqual([
      tc("archimate.layers.motivation"),
      tc("archimate.layers.strategy"),
      tc("archimate.layers.business"),
      tc("archimate.layers.application"),
      tc("archimate.layers.technology"),
      tc("archimate.layers.implementation"),
      tc("archimate.layers.common"),
    ]);
  });

  it("filters by name and reports the picked id", async () => {
    const onChange = vi.fn();
    const { user } = renderWithProviders(<Harness onChange={onChange} />);
    const field = screen.getByRole("combobox", { name: "Element" });
    await user.type(field, "data obj");
    const options = await screen.findAllByRole("option");
    expect(options.map((o) => o.textContent)).toEqual(["Data Object"]);
    await user.click(options[0]);
    expect(onChange).toHaveBeenLastCalledWith("data-object");
    expect(field).toHaveValue("Data Object");
  });

  it("clears to null", async () => {
    const onChange = vi.fn();
    const { user } = renderWithProviders(<Harness initial="goal" onChange={onChange} />);
    const field = screen.getByRole("combobox", { name: "Element" });
    expect(field).toHaveValue("Goal");
    await user.clear(field);
    expect(onChange).toHaveBeenLastCalledWith(null);
  });

  it("shows the given empty-state hint", () => {
    renderWithProviders(<Harness onChange={vi.fn()} placeholder="Same as the card type" />);
    expect(screen.getByRole("combobox", { name: "Element" })).toHaveAttribute(
      "placeholder",
      "Same as the card type",
    );
  });

  it("keeps a stored id this release does not know, under its raw id", async () => {
    const { user } = renderWithProviders(<Harness initial="interaction" onChange={vi.fn()} />);
    const field = screen.getByRole("combobox", { name: "Element" });
    expect(field).toHaveValue("interaction");
    await user.click(field);
    expect(await screen.findByRole("option", { name: "interaction" })).toBeInTheDocument();
    expect(
      screen.getByText(i18n.t("admin:metamodel.archimate.unknownElement") as string),
    ).toBeInTheDocument();
  });

  it("shows each option's drawing beside its name", async () => {
    const { user } = renderWithProviders(<Harness onChange={vi.fn()} />);
    await user.type(screen.getByRole("combobox", { name: "Element" }), "data obj");
    const option = await screen.findByRole("option", { name: "Data Object" });
    expect(option.querySelector("img")).toHaveAttribute("src", ARCHIMATE_ICONS["data-object"]);
  });

  it("shows the chosen element's drawing in the field, and none once cleared", async () => {
    const { user } = renderWithProviders(<Harness initial="goal" onChange={vi.fn()} />);
    const field = screen.getByRole("combobox", { name: "Element" });
    const root = field.closest(".MuiInputBase-root") as HTMLElement;
    expect(root.querySelector("img")).toHaveAttribute("src", ARCHIMATE_ICONS.goal);
    await user.clear(field);
    await waitFor(() => expect(root.querySelector("img")).toBeNull());
  });

  it("shows no drawing in the field for an unknown id or none", () => {
    renderWithProviders(<Harness initial="interaction" onChange={vi.fn()} />);
    const root = screen.getByRole("combobox", { name: "Element" }).closest(".MuiInputBase-root") as HTMLElement;
    expect(root.querySelector("img")).toBeNull();
  });
});

describe("ArchimateElementPicker — size and outside changes", () => {
  const fieldIcon = () =>
    (screen.getByRole("combobox", { name: "Element" }).closest(".MuiInputBase-root") as HTMLElement)
      .querySelector("img") as HTMLImageElement;

  it("draws the chosen element at 20px in the default small field", () => {
    renderWithProviders(<ArchimateElementPicker value="goal" onChange={vi.fn()} label="Element" />);
    expect(getComputedStyle(fieldIcon()).height).toBe("20px");
  });

  it("draws the chosen element at 24px in a medium field", () => {
    renderWithProviders(
      <ArchimateElementPicker value="goal" onChange={vi.fn()} label="Element" size="medium" />,
    );
    expect(getComputedStyle(fieldIcon()).height).toBe("24px");
  });

  it("lists an unknown id that arrives after mount, under its raw id", async () => {
    const { user, rerender } = renderWithProviders(
      <ArchimateElementPicker value={null} onChange={vi.fn()} label="Element" />,
    );
    rerender(
      wrapWithProviders(<ArchimateElementPicker value="interaction" onChange={vi.fn()} label="Element" />),
    );
    const field = screen.getByRole("combobox", { name: "Element" });
    expect(field).toHaveValue("interaction");
    await user.click(field);
    expect(await screen.findByRole("option", { name: "interaction" })).toBeInTheDocument();
  });
});
