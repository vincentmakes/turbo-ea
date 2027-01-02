import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import ResourceSortMenu from "./ResourceSortMenu";

describe("ResourceSortMenu", () => {
  it("names the current sort and opens the three choices with it marked", async () => {
    render(<ResourceSortMenu value="newest" onChange={vi.fn()} />);
    const button = screen.getByRole("button", { name: /Sort: Newest first$/ });
    expect(button).toHaveAttribute("aria-haspopup", "menu");
    expect(button).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("menu")).toBeNull();

    fireEvent.click(button);
    await screen.findByRole("menu");
    expect(button).toHaveAttribute("aria-expanded", "true");
    const items = screen.getAllByRole("menuitemradio");
    expect(items.map((i) => [i.textContent, i.getAttribute("aria-checked")])).toEqual([
      ["Name", "false"],
      ["Newest first", "true"],
      ["Oldest first", "false"],
    ]);
    expect(items.map((i) => i.classList.contains("Mui-selected"))).toEqual([false, true, false]);
  });

  it("reports the choice and closes", async () => {
    const onChange = vi.fn();
    render(<ResourceSortMenu value="name" onChange={onChange} />);
    fireEvent.click(screen.getByRole("button", { name: /Sort: Name$/ }));
    fireEvent.click(await screen.findByRole("menuitemradio", { name: "Oldest first" }));
    expect(onChange).toHaveBeenCalledExactlyOnceWith("oldest");
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
  });

  it("closes on Escape without changing anything", async () => {
    const onChange = vi.fn();
    render(<ResourceSortMenu value="name" onChange={onChange} />);
    fireEvent.click(screen.getByRole("button", { name: /Sort: Name$/ }));
    fireEvent.keyDown(await screen.findByRole("menu"), { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
    expect(onChange).not.toHaveBeenCalled();
  });
});
