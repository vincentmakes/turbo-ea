/**
 * The tooltip rule the grid themes carry, against the tooltip the *real* grid
 * draws: in <body>, outside every grid wrapper, so only CSS that travels with
 * the theme reaches it. AG Grid adds no CSS to jsdom's document, so the theme's
 * own rule is put there by hand; jsdom then runs the cascade but lays nothing
 * out. How wide a tooltip ends up is the browser's to show.
 */
import { afterEach, expect, it, vi } from "vitest";
import { render, waitFor } from "@testing-library/react";
import { AgGridReact } from "ag-grid-react";
import type { Theme } from "ag-grid-community";
import { gridThemeDark, gridThemeLight } from "./agGridSetup";

/** The rules a theme carries that speak of tooltips and are not AG Grid's own. */
function tooltipCss(theme: Theme): string {
  const { parts } = theme as unknown as { parts: { css?: string }[] };
  return parts
    .map((part) => part.css)
    .filter((css) => typeof css === "string" && css.includes(".ag-tooltip"))
    .join("\n");
}

const added: HTMLStyleElement[] = [];
afterEach(() => {
  vi.restoreAllMocks();
  for (const style of added.splice(0)) style.remove();
});

it.each([
  ["light", gridThemeLight],
  ["dark", gridThemeDark],
])("wraps a tooltip at a readable width and keeps its line breaks (%s)", async (_name, theme) => {
  const style = document.createElement("style");
  style.textContent = tooltipCss(theme);
  document.head.append(style);
  added.push(style);
  // AG Grid asks for the arrow's own style to place the tooltip, which jsdom
  // answers with an error in the log.
  const styleOf = window.getComputedStyle.bind(window);
  vi.spyOn(window, "getComputedStyle").mockImplementation((el) => styleOf(el));
  render(
    <div style={{ height: 300, width: 600 }}>
      <AgGridReact
        theme={theme}
        tooltipShowDelay={0}
        rowData={[{ name: "NexaCore ERP" }]}
        columnDefs={[{ field: "name", headerTooltip: "Runs on\nFollowed by 3 types" }]}
      />
    </div>,
  );
  const header = await waitFor(() => {
    const el = document.querySelector('.ag-header-cell[col-id="name"]');
    expect(el).not.toBeNull();
    return el!;
  });
  header.dispatchEvent(new MouseEvent("mouseenter", { bubbles: true }));
  header.dispatchEvent(new MouseEvent("mousemove", { bubbles: true }));
  const tooltip = await waitFor(() => {
    const el = document.querySelector(".ag-tooltip");
    expect(el).not.toBeNull();
    return el!;
  });
  expect(tooltip.closest(".ag-root-wrapper")).toBeNull();
  expect(tooltip.textContent).toBe("Runs on\nFollowed by 3 types");
  expect(getComputedStyle(tooltip).whiteSpace).toBe("pre-line");
  expect(getComputedStyle(tooltip).maxWidth).toMatch(/^min\(300px,/);
});
