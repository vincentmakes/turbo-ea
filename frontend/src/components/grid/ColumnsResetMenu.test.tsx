import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { I18nextProvider } from "react-i18next";
import i18n from "@/i18n";
import ColumnsResetMenu, { type ColumnsResetMenuProps } from "./ColumnsResetMenu";

function renderMenu(props: Partial<ColumnsResetMenuProps> = {}) {
  const onResetColumns = vi.fn();
  const onResetWidths = vi.fn();
  const utils = render(
    <ColumnsResetMenu
      label="Reset"
      canResetColumns
      onResetColumns={onResetColumns}
      hasCustomWidths
      onResetWidths={onResetWidths}
      {...props}
    />,
  );
  return { ...utils, onResetColumns, onResetWidths };
}

const trigger = () => screen.getByTestId("columns-reset-menu-button");

async function openMenu() {
  fireEvent.click(trigger());
  return screen.findByRole("menu");
}

describe("ColumnsResetMenu — when the trigger shows", () => {
  it("renders nothing when neither columns nor widths can be reset", () => {
    const { container } = renderMenu({ canResetColumns: false, hasCustomWidths: false });
    expect(container).toBeEmptyDOMElement();
  });

  it("renders nothing when the handlers are missing, whatever the flags say", () => {
    const { container } = renderMenu({ onResetColumns: undefined, onResetWidths: undefined });
    expect(container).toBeEmptyDOMElement();
  });

  it("renders while only the columns changed", () => {
    renderMenu({ hasCustomWidths: false });
    expect(trigger()).toHaveTextContent(/^Reset$/);
  });

  it("renders while only a width is customised", () => {
    renderMenu({ canResetColumns: false });
    expect(trigger()).toHaveTextContent(/^Reset$/);
  });
});

describe("ColumnsResetMenu — trigger", () => {
  it("is a text button with the given label and no glyph by default", () => {
    renderMenu();
    expect(trigger()).toHaveClass("MuiButton-text");
    expect(trigger()).not.toHaveTextContent("restart_alt");
    expect(trigger()).not.toHaveTextContent("arrow_drop_down");
  });

  it("draws the restart_alt glyph at the given size", () => {
    renderMenu({ iconSize: 14 });
    expect(trigger()).toHaveTextContent(/^restart_altReset$/);
    expect(screen.getByText("restart_alt")).toHaveStyle({ fontSize: "14px" });
  });

  it("takes the variant, full width and the sidebar's styles", () => {
    renderMenu({ variant: "outlined", fullWidth: true, sx: { fontSize: 12 } });
    expect(trigger()).toHaveClass("MuiButton-outlined");
    expect(trigger()).toHaveClass("MuiButton-fullWidth");
    expect(trigger()).toHaveStyle({ fontSize: "12px" });
  });

  it("is not full width unless asked", () => {
    renderMenu();
    expect(trigger()).not.toHaveClass("MuiButton-fullWidth");
  });

  it("announces a menu and whether it is open", async () => {
    renderMenu();
    expect(trigger()).toHaveAttribute("aria-haspopup", "menu");
    expect(trigger()).toHaveAttribute("aria-expanded", "false");
    expect(trigger()).not.toHaveAttribute("aria-controls");
    const menu = await openMenu();
    expect(trigger()).toHaveAttribute("aria-expanded", "true");
    expect(trigger()).toHaveAttribute("aria-controls", menu.id);
    expect(menu).toHaveAttribute("aria-labelledby", trigger().id);
    // Two distinct, non-empty ids, so each reference names exactly one element.
    expect(trigger().id).not.toBe("");
    expect(menu.id).not.toBe("");
    expect(menu.id).not.toBe(trigger().id);
  });
});

describe("ColumnsResetMenu — menu", () => {
  it("lists exactly the two named choices", async () => {
    renderMenu();
    const menu = await openMenu();
    const items = screen.getAllByRole("menuitem");
    expect(menu).toContainElement(items[0]);
    expect(items.map((i) => i.textContent)).toEqual(["Reset columns", "Reset widths"]);
    expect(items[0]).toHaveAttribute("data-testid", "reset-columns");
    expect(items[1]).toHaveAttribute("data-testid", "reset-column-widths");
    expect(items[0]).not.toHaveAttribute("aria-disabled");
    expect(items[1]).not.toHaveAttribute("aria-disabled");
    // Dense items: the menu stays as compact as the caption row it opens from.
    expect(items[0]).toHaveClass("MuiMenuItem-dense");
    expect(items[1]).toHaveClass("MuiMenuItem-dense");
  });

  it("Reset columns runs its handler once and closes the menu", async () => {
    const { onResetColumns, onResetWidths } = renderMenu();
    await openMenu();
    fireEvent.click(screen.getByRole("menuitem", { name: "Reset columns" }));
    expect(onResetColumns).toHaveBeenCalledTimes(1);
    expect(onResetWidths).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument());
    expect(trigger()).toHaveAttribute("aria-expanded", "false");
  });

  it("Reset widths runs its handler once and closes the menu", async () => {
    const { onResetColumns, onResetWidths } = renderMenu();
    await openMenu();
    fireEvent.click(screen.getByRole("menuitem", { name: "Reset widths" }));
    expect(onResetWidths).toHaveBeenCalledTimes(1);
    expect(onResetColumns).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument());
  });

  it("disables Reset widths while no width is customised, and it does nothing", async () => {
    const { onResetWidths } = renderMenu({ hasCustomWidths: false });
    await openMenu();
    const widths = screen.getByRole("menuitem", { name: "Reset widths" });
    expect(widths).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByRole("menuitem", { name: "Reset columns" })).not.toHaveAttribute(
      "aria-disabled",
    );
    fireEvent.click(widths);
    expect(onResetWidths).not.toHaveBeenCalled();
    expect(screen.getByRole("menu")).toBeInTheDocument();
  });

  it("disables Reset columns while the columns are the default, and it does nothing", async () => {
    const { onResetColumns } = renderMenu({ canResetColumns: false });
    await openMenu();
    const columns = screen.getByRole("menuitem", { name: "Reset columns" });
    expect(columns).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(columns);
    expect(onResetColumns).not.toHaveBeenCalled();
    expect(screen.getByRole("menu")).toBeInTheDocument();
  });

  it("disables Reset columns when the sidebar has no column reset", async () => {
    renderMenu({ onResetColumns: undefined });
    await openMenu();
    expect(screen.getByRole("menuitem", { name: "Reset columns" })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
  });

  it("disables Reset widths when the sidebar has no width reset", async () => {
    renderMenu({ onResetWidths: undefined });
    await openMenu();
    expect(screen.getByRole("menuitem", { name: "Reset widths" })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
  });

  it("Escape closes the menu and returns focus to the trigger", async () => {
    const user = userEvent.setup();
    renderMenu();
    await user.click(trigger());
    expect(await screen.findByRole("menu")).toBeInTheDocument();
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument());
    await waitFor(() => expect(trigger()).toHaveFocus());
  });
});

describe("ColumnsResetMenu — namespace", () => {
  it("reads its item labels from the common namespace, whatever the surrounding default", async () => {
    render(
      <I18nextProvider i18n={i18n} defaultNS="admin">
        <ColumnsResetMenu
          label="Reset"
          canResetColumns
          onResetColumns={() => {}}
          hasCustomWidths
          onResetWidths={() => {}}
        />
      </I18nextProvider>,
    );
    fireEvent.click(trigger());
    expect(await screen.findByRole("menuitem", { name: "Reset columns" })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: "Reset widths" })).toBeInTheDocument();
    expect(screen.queryByText("grid.resetColumns")).not.toBeInTheDocument();
    expect(screen.queryByText("grid.resetWidths")).not.toBeInTheDocument();
  });
});
