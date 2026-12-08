/**
 * The Layered Dependency View's notation picker.
 *
 * Mounted on its own, never through `LayeredDependencyView`: React Flow cannot
 * lay out under jsdom, so anything rendered inside that view is untestable —
 * the same reason `LdvLineStyleSelect` is its own component.
 */
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import LdvNotationSelect from "./LdvNotationSelect";

describe("LdvNotationSelect", () => {
  it("offers both notations under one labelled group and marks the current one", () => {
    render(<LdvNotationSelect value="standard" onChange={vi.fn()} />);
    expect(screen.getByText("Notation")).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "Notation" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Standard notation" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByRole("button", { name: "ArchiMate notation" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
  });

  it("reports the notation that was picked", async () => {
    const onChange = vi.fn();
    render(<LdvNotationSelect value="standard" onChange={onChange} />);
    await userEvent.click(screen.getByRole("button", { name: "ArchiMate notation" }));
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith("archimate");
  });

  it("goes back to the standard notation", async () => {
    const onChange = vi.fn();
    render(<LdvNotationSelect value="archimate" onChange={onChange} />);
    expect(screen.getByRole("button", { name: "ArchiMate notation" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await userEvent.click(screen.getByRole("button", { name: "Standard notation" }));
    expect(onChange).toHaveBeenCalledWith("standard");
  });

  it("keeps the current notation when the active button is clicked again", async () => {
    // The group is exclusive, so MUI hands back null — but the view is always
    // drawn in some notation.
    const onChange = vi.fn();
    render(<LdvNotationSelect value="archimate" onChange={onChange} />);
    await userEvent.click(screen.getByRole("button", { name: "ArchiMate notation" }));
    expect(onChange).not.toHaveBeenCalled();
  });

  it("explains that only mapped types change", () => {
    render(<LdvNotationSelect value="standard" onChange={vi.fn()} />);
    expect(
      screen.getByText(/has an ArchiMate mapping as that ArchiMate element or relationship/i),
    ).toBeInTheDocument();
    expect(screen.getByText(/Everything else stays as it is/i)).toBeInTheDocument();
  });
});
