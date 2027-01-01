/**
 * The freeze stylesheet against the DOM the *real* AG Grid draws.
 *
 * Which pin a header cell shows, and whether the pinned region draws a
 * divider, is decided in CSS alone, by selectors that name AG Grid's own
 * elements. AG Grid 36 replaced every one of those elements, and nothing but a
 * selector that stops matching tells you: no type, no warning, no failing
 * click. So these read the computed style (jsdom does run the cascade), and,
 * for rules behind `:hover` or a media query, which elements the rule selects.
 */
import { describe, it, expect } from "vitest";
import { render, waitFor } from "@testing-library/react";
import { useRef } from "react";
import { AgGridReact } from "ag-grid-react";
import type { ColDef } from "ag-grid-community";
import Box from "@mui/material/Box";
import { useColumnFreeze } from "./useColumnFreeze";

interface Row {
  name: string;
  owner: string;
  cost: string;
}

let sx: Record<string, unknown>;

/** `told`: whether the hook knows the grid runs right to left, as core's do. */
function FrozenGrid({
  frozen,
  right,
  rtl,
  told = true,
}: {
  frozen: string[];
  right?: string;
  rtl?: boolean;
  told?: boolean;
}) {
  const gridRef = useRef<AgGridReact<Row>>(null);
  const freeze = useColumnFreeze<Row>(gridRef, {
    frozen,
    onFrozenChange: () => {},
    enableRtl: told ? rtl : undefined,
  });
  sx = freeze.sx as Record<string, unknown>;
  const cols: ColDef<Row>[] = [{ field: "name" }, { field: "owner" }, { field: "cost" }];
  return (
    <Box ref={freeze.containerRef} sx={freeze.sx} style={{ height: 300, width: 800 }}>
      <AgGridReact<Row>
        ref={gridRef}
        enableRtl={rtl}
        rowData={[{ name: "NexaCore ERP", owner: "Ada", cost: "12" }]}
        rowSelection={{ mode: "multiRow", headerCheckbox: true }}
        selectionColumnDef={freeze.selectionColumnDef}
        columnDefs={freeze
          .applyFrozen(cols)
          .map((c) => (c.field === right ? { ...c, pinned: "right" as const } : c))}
        defaultColDef={{ filter: true, headerComponentParams: freeze.headerComponentParams }}
      />
    </Box>
  );
}

async function renderFrozen(props: Parameters<typeof FrozenGrid>[0]): Promise<HTMLElement> {
  const { container } = render(<FrozenGrid {...props} />);
  // The pins come with the header component, a commit after the header cell;
  // the body cells in one of their own.
  await waitFor(() => {
    expect(container.querySelectorAll(".ag-header-cell .tea-freeze")).toHaveLength(6);
    expect(container.querySelectorAll(".ag-row .ag-cell")).toHaveLength(4);
  });
  return container;
}

const columnOf = (el: Element) => el.closest("[col-id]")!.getAttribute("col-id");

/** The columns whose freeze (`do`) or unfreeze (`undo`) pin is on screen. */
function shownPins(container: HTMLElement, pin: "do" | "undo"): (string | null)[] {
  return [...container.querySelectorAll<HTMLElement>(`.tea-freeze-${pin}`)]
    .filter((el) => getComputedStyle(el).display !== "none")
    .map(columnOf);
}

/** The columns a rule of `block` declaring `display` would give it to. */
function columnsGiven(
  container: HTMLElement,
  block: Record<string, unknown>,
  display: string,
  onlyHover: boolean,
): (string | null)[] {
  const selectors = Object.entries(block)
    .filter(([key]) => !key.startsWith("@") && key.includes(":hover") === onlyHover)
    .filter(([, rule]) => (rule as { display?: string }).display === display)
    .map(([key]) => key.replaceAll("& ", "").replaceAll(":hover", ""));
  expect(selectors.length).toBeGreaterThan(0);
  return selectors.flatMap((s) => [...container.querySelectorAll(s)].map(columnOf));
}

/** Whether our stylesheet takes the divider off this element. */
const dividerRemoved = (el: Element | null) =>
  getComputedStyle(el!).getPropertyValue("border-inline") === "none";
const headerDivider = (c: HTMLElement, side = "left") =>
  c.querySelector(`.ag-header .ag-grid-pinned-${side}-cells .ag-grid-container-wrapper`);
const bodyDivider = (c: HTMLElement, side = "left") =>
  c.querySelector(
    side === "left" ? ".ag-row .ag-cell-last-left-pinned" : ".ag-row .ag-cell-first-right-pinned",
  );

describe("which pin a header cell shows", () => {
  it("shows the unfreeze pin on frozen columns only, and no freeze pin at rest", async () => {
    const container = await renderFrozen({ frozen: ["name"] });
    expect(shownPins(container, "undo")).toEqual(["name"]);
    expect(shownPins(container, "do")).toEqual([]);
  });

  it("shows no pin at all while only the checkbox column is pinned", async () => {
    const container = await renderFrozen({ frozen: [] });
    expect(shownPins(container, "undo")).toEqual([]);
  });

  it("treats a column pinned to the trailing edge as frozen too", async () => {
    const container = await renderFrozen({ frozen: ["name"], right: "cost" });
    expect(shownPins(container, "undo").sort()).toEqual(["cost", "name"]);
  });

  it("offers the freeze pin on hover, except over a frozen column", async () => {
    const container = await renderFrozen({ frozen: ["name"], right: "cost" });
    expect(columnsGiven(container, sx, "inline-flex", true).sort()).toEqual([
      "cost",
      "name",
      "owner",
    ]);
    // The rule that takes it back wherever the column is already frozen.
    expect(columnsGiven(container, sx, "none", true).sort()).toEqual(["cost", "name"]);
  });

  it("does the same without hover on a touch screen", async () => {
    const container = await renderFrozen({ frozen: ["name"], right: "cost" });
    const touch = sx["@media (hover: none)"] as Record<string, unknown>;
    expect(columnsGiven(container, touch, "inline-flex", false).sort()).toEqual([
      "cost",
      "name",
      "owner",
    ]);
    expect(columnsGiven(container, touch, "none", false).sort()).toEqual(["cost", "name"]);
  });
});

describe("the room a header's name has", () => {
  it("takes the gap AG Grid 37 puts before the filter button back out", async () => {
    // 8px more in every header cut names that fit at our default widths.
    const container = await renderFrozen({ frozen: [] });
    const buttons = [...container.querySelectorAll(".ag-header-cell-filter-button")];
    expect(buttons).toHaveLength(3);
    for (const button of buttons) {
      expect(getComputedStyle(button).getPropertyValue("margin-inline")).toBe("0px");
    }
  });
});

describe("the pinned region's divider", () => {
  it.each([
    { rtl: false, told: true, side: "left" },
    { rtl: true, told: true, side: "right" },
    { rtl: true, told: false, side: "left" },
  ])(
    "is gone while the region holds only the checkboxes (right to left: $rtl, pinned $side)",
    async ({ rtl, told, side }) => {
      const container = await renderFrozen({ frozen: [], rtl, told });
      expect(columnOf(bodyDivider(container, side)!)).toContain("ag-Grid-SelectionColumn");
      expect(dividerRemoved(headerDivider(container, side))).toBe(true);
      expect(dividerRemoved(bodyDivider(container, side))).toBe(true);
    },
  );

  it("stays right to left once a column is frozen, drawn by that column", async () => {
    const container = await renderFrozen({ frozen: ["name"], rtl: true });
    expect(columnOf(bodyDivider(container, "right")!)).toBe("name");
    expect(dividerRemoved(headerDivider(container, "right"))).toBe(false);
    expect(dividerRemoved(bodyDivider(container, "right"))).toBe(false);
    // Nothing is left behind at the other edge.
    expect(bodyDivider(container, "left")).toBeNull();
  });

  it("stays once a column is frozen", async () => {
    const container = await renderFrozen({ frozen: ["name"] });
    expect(columnOf(bodyDivider(container)!)).toBe("name");
    expect(dividerRemoved(headerDivider(container))).toBe(false);
    expect(dividerRemoved(bodyDivider(container))).toBe(false);
  });

  it("stays in a right-to-left grid that pins to the left, where the checkbox cell draws it", async () => {
    // An extension grid that does not pass `enableRtl` to the hook.
    const container = await renderFrozen({ frozen: ["name"], rtl: true, told: false });
    // The trap: a rule asking "is the last pinned cell the checkbox?" is true
    // here with a frozen column beside it.
    expect(columnOf(bodyDivider(container)!)).toContain("ag-Grid-SelectionColumn");
    expect(dividerRemoved(headerDivider(container))).toBe(false);
    expect(dividerRemoved(bodyDivider(container))).toBe(false);
  });
});
