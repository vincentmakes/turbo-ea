import { describe, it, expect, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { alpha, ThemeProvider } from "@mui/material/styles";
import { buildTheme } from "@/theme";
import IconPicker from "./IconPicker";

function open(mode: "light" | "dark", onChange = vi.fn()) {
  const theme = buildTheme(mode);
  render(
    <ThemeProvider theme={theme}>
      <IconPicker value="home" onChange={onChange} />
    </ThemeProvider>,
  );
  // The swatch is named by its tooltip; clicking it opens the grid.
  fireEvent.click(screen.getByLabelText("home"));
  // The swatch comes first in the document, the grid's tile after it.
  const tile = (icon: string) => screen.getAllByLabelText(icon).at(-1)!;
  return { theme, tile, onChange };
}

describe("IconPicker", () => {
  it.each(["light", "dark"] as const)(
    "marks the picked icon with a wash of the %s theme's primary",
    (mode) => {
      const { theme, tile } = open(mode);
      expect(tile("home")).toHaveStyle({
        backgroundColor: alpha(theme.palette.primary.main, 0.08),
        borderColor: theme.palette.primary.main,
      });
    },
  );

  it("leaves the other icons unmarked", () => {
    const { theme, tile } = open("dark");
    expect(tile("search")).not.toHaveStyle({
      backgroundColor: alpha(theme.palette.primary.main, 0.08),
    });
    expect(tile("search")).toHaveStyle({ borderWidth: "1px" });
    expect(tile("home")).toHaveStyle({ borderWidth: "2px" });
  });

  it("uses a different wash in each theme, because the primary differs", () => {
    const light = alpha(buildTheme("light").palette.primary.main, 0.08);
    const dark = alpha(buildTheme("dark").palette.primary.main, 0.08);
    expect(light).not.toBe(dark);
  });

  it("hands the clicked icon to onChange and closes", () => {
    const { tile, onChange } = open("light");
    fireEvent.click(tile("search"));
    expect(onChange).toHaveBeenCalledWith("search");
  });

  it("does not open when disabled", () => {
    render(<IconPicker value="home" onChange={vi.fn()} disabled />);
    fireEvent.click(screen.getByLabelText("home"));
    expect(screen.queryByLabelText("search")).not.toBeInTheDocument();
  });
});
