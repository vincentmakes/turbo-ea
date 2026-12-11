import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Typography from "@mui/material/Typography";
import ResetWidthsButton, { CaptionResetWidthsButton } from "./ResetWidthsButton";

// A filter sidebar's Columns caption row, as every sidebar draws it:
// `[count] … [Reset widths][Reset]`, spread with `space-between`.
function CaptionRow({ show, withReset = true }: { show: boolean; withReset?: boolean }) {
  return (
    <Box
      data-testid="caption-row"
      sx={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}
    >
      <Typography variant="caption">3 columns shown</Typography>
      <CaptionResetWidthsButton show={show} onReset={() => {}} />
      {withReset && <Button size="small">Reset</Button>}
    </Box>
  );
}

const widthsButton = () => screen.getByRole("button", { name: "Reset widths" });

describe("ResetWidthsButton padding", () => {
  it("is no taller than the caption row's text buttons", () => {
    render(<ResetWidthsButton show onReset={() => {}} />);
    expect(widthsButton()).toHaveStyle({ padding: "4px" });
  });
});

describe("CaptionResetWidthsButton", () => {
  it("renders nothing while no custom width is stored, and Reset keeps the row's end", () => {
    render(<CaptionRow show={false} />);
    expect(screen.queryByTestId("reset-column-widths")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reset" })).not.toHaveStyle({ marginLeft: "4px" });
  });

  it("is the same Reset widths icon button: testid, label, click", () => {
    const onReset = vi.fn();
    render(<CaptionResetWidthsButton show onReset={onReset} />);
    const button = widthsButton();
    expect(button).toHaveAttribute("data-testid", "reset-column-widths");
    expect(button).toHaveClass("MuiIconButton-root");
    expect(button).toHaveTextContent(/^fit_width$/);
    fireEvent.click(button);
    expect(onReset).toHaveBeenCalledTimes(1);
  });

  it("sits in the caption row right before Reset, pushed to the row's end", () => {
    render(<CaptionRow show />);
    const icon = widthsButton();
    const reset = screen.getByRole("button", { name: "Reset" });
    expect(icon.parentElement).toBe(screen.getByTestId("caption-row"));
    expect(icon.nextElementSibling).toBe(reset);
    // The auto start margin takes the row's free space, so the icon is not
    // stranded mid-row by `space-between`.
    expect(icon).toHaveStyle({ marginLeft: "auto", padding: "4px" });
    // Reset keeps the 4px gap the two had in a shared flex group.
    expect(reset).toHaveStyle({ marginLeft: "4px" });
  });

  it("keeps its padding when it ends the row alone", () => {
    render(<CaptionRow show withReset={false} />);
    expect(widthsButton()).toHaveStyle({ marginLeft: "auto", padding: "4px" });
  });
});
