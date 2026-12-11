import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import ResetWidthsButton from "./ResetWidthsButton";

describe("ResetWidthsButton", () => {
  it("renders nothing while no custom width is stored", () => {
    const { container } = render(<ResetWidthsButton show={false} onReset={() => {}} />);
    expect(container).toBeEmptyDOMElement();
    expect(screen.queryByTestId("reset-column-widths")).not.toBeInTheDocument();
  });

  it("is an icon button named Reset widths, with no visible label", () => {
    render(<ResetWidthsButton show onReset={() => {}} />);
    const button = screen.getByRole("button", { name: "Reset widths" });
    expect(button).toHaveAttribute("data-testid", "reset-column-widths");
    expect(button).toHaveClass("MuiIconButton-root");
    // Only the fit_width glyph is drawn; the label lives in the tooltip.
    expect(button).toHaveTextContent(/^fit_width$/);
    expect(screen.queryByText("Reset widths")).not.toBeInTheDocument();
  });

  it("shows its label in a tooltip on hover", async () => {
    const user = userEvent.setup();
    render(<ResetWidthsButton show onReset={() => {}} />);
    await user.hover(screen.getByRole("button", { name: "Reset widths" }));
    expect(await screen.findByRole("tooltip")).toHaveTextContent("Reset widths");
  });

  it("resets on click", () => {
    const onReset = vi.fn();
    render(<ResetWidthsButton show onReset={onReset} />);
    expect(onReset).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Reset widths" }));
    expect(onReset).toHaveBeenCalledTimes(1);
  });

  it("never shrinks in a crowded caption row", () => {
    render(<ResetWidthsButton show onReset={() => {}} />);
    expect(getComputedStyle(screen.getByRole("button", { name: "Reset widths" })).flexShrink).toBe(
      "0",
    );
  });
});
