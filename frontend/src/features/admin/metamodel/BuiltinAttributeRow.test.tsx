import { describe, it, expect, vi } from "vitest";
import { screen, within } from "@testing-library/react";
import { renderWithProviders } from "@/test/render";
import { brand } from "@/theme";
import { FIELD_TYPE_COLORS } from "@/theme/tokens";
import { hexToRgb } from "@mui/material/styles";
import BuiltinAttributeRow from "./BuiltinAttributeRow";

vi.mock("@/api/client", () => import("@/test/apiMock").then((m) => m.apiClientModule()));

const rowLabel = (name: string) => screen.getByText(name, { selector: "p" });

describe("BuiltinAttributeRow", () => {
  it("shows the attribute like a field row: label, type chip in its field-type colour, no weight", () => {
    renderWithProviders(<BuiltinAttributeRow attribute="lifecycle" required={false} />);
    const row = screen.getByTestId("builtin-attribute-lifecycle");
    expect(rowLabel("Lifecycle")).toBeInTheDocument();
    const chip = within(row).getByText("date").closest(".MuiChip-root");
    expect(chip).toHaveStyle({ backgroundColor: hexToRgb(FIELD_TYPE_COLORS.date) });
    // The label is followed straight by the chip: no weight badge between.
    expect(rowLabel("Lifecycle").nextElementSibling).toBe(chip);
  });

  it("carries the required dot only when required", () => {
    const { rerender } = renderWithProviders(<BuiltinAttributeRow attribute="subtype" required={false} />);
    expect(rowLabel("Subtype").previousElementSibling).toBeNull();
    rerender(<BuiltinAttributeRow attribute="subtype" required />);
    expect(rowLabel("Subtype").previousElementSibling).toHaveStyle({ backgroundColor: brand.primary });
  });

  it("offers one edit button named after the attribute, which calls onEdit", async () => {
    const onEdit = vi.fn();
    const { user } = renderWithProviders(
      <BuiltinAttributeRow attribute="description" required={false} onEdit={onEdit} />,
    );
    const row = screen.getByTestId("builtin-attribute-description");
    expect(within(row).getAllByRole("button")).toHaveLength(1);
    await user.click(screen.getByRole("button", { name: "Edit built-in attribute Description" }));
    expect(onEdit).toHaveBeenCalledOnce();
  });

  it("reaches the edit button by keyboard", async () => {
    const onEdit = vi.fn();
    const { user } = renderWithProviders(
      <BuiltinAttributeRow attribute="description" required={false} onEdit={onEdit} />,
    );
    await user.tab();
    expect(screen.getByRole("button", { name: "Edit built-in attribute Description" })).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(onEdit).toHaveBeenCalledOnce();
  });

  it("locks the edit button when disabled, and has none without onEdit", () => {
    const { rerender } = renderWithProviders(
      <BuiltinAttributeRow attribute="description" required={false} onEdit={() => {}} disabled />,
    );
    expect(screen.getByRole("button", { name: "Edit built-in attribute Description" })).toBeDisabled();
    rerender(<BuiltinAttributeRow attribute="description" required={false} />);
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });
});
