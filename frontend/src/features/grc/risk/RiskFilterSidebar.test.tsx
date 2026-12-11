/**
 * RiskFilterSidebar: the Risk Register's filter and column panel. Fully
 * controlled, so a harness keeps the filter state and the tests read what
 * each control hands back. Focus: the section headers and their per-section
 * clear buttons.
 */
import { useState } from "react";
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import i18n from "@/i18n";
import RiskFilterSidebar, { EMPTY_RISK_FILTERS, type RiskFilters } from "./RiskFilterSidebar";
import { RISK_GRID_COLUMNS } from "./RiskRegisterPage";

type Props = React.ComponentProps<typeof RiskFilterSidebar>;

const ALL_COLUMNS = new Set(RISK_GRID_COLUMNS.map((c) => c.id));

function setup(initial: Partial<RiskFilters> = {}, over: Partial<Props> = {}) {
  const onFiltersChange = vi.fn<(f: RiskFilters) => void>();
  function Harness() {
    const [filters, setFilters] = useState<RiskFilters>({ ...EMPTY_RISK_FILTERS, ...initial });
    return (
      <RiskFilterSidebar
        filters={filters}
        onFiltersChange={(f) => {
          onFiltersChange(f);
          setFilters(f);
        }}
        collapsed={false}
        onToggleCollapse={vi.fn()}
        width={280}
        onWidthChange={vi.fn()}
        availableOwners={[{ id: "u1", display_name: "Ada", email: "ada@example.com" }]}
        availableCardTypes={[{ key: "Application", label: "Application", color: "primary.main" }]}
        availableCards={[]}
        visibleColumns={ALL_COLUMNS}
        onVisibleColumnsChange={vi.fn()}
        frozenColumns={new Set()}
        onToggleFrozen={vi.fn()}
        columnOrderItems={[]}
        columnOrder={[]}
        onColumnOrderChange={vi.fn()}
        hasCustomColumnWidths={false}
        onResetColumnWidths={vi.fn()}
        {...over}
      />
    );
  }
  const user = userEvent.setup();
  render(<Harness />);
  const last = () => onFiltersChange.mock.calls.at(-1)![0];
  return { user, onFiltersChange, last };
}

describe("RiskFilterSidebar sections", () => {
  it("gives every section header a glyph", () => {
    setup();
    const icons = [...document.querySelectorAll("[data-section-icon]")].map((el) =>
      el.getAttribute("data-section-icon"),
    );
    expect(icons).toEqual([
      "search",
      "route",
      "label",
      "flag",
      "person",
      "category",
      "style",
      "input",
      "event",
    ]);
  });

  it("shows no clear button while nothing is filtered", () => {
    setup();
    expect(screen.queryByRole("button", { name: /^Clear .* filters$/ })).toBeNull();
  });
});

describe("RiskFilterSidebar per-section clear", () => {
  const FULL: Partial<RiskFilters> = {
    search: "breach",
    statuses: ["identified", "closed"],
    levels: ["high"],
    owners: ["u1"],
    dateTargetFrom: "2026-01-01",
    overdueOnly: true,
  };

  it("clears one list section and leaves every other section alone", async () => {
    const { user, last } = setup(FULL);
    await user.click(screen.getByRole("button", { name: "Clear Status filters" }));
    expect(last()).toEqual({ ...EMPTY_RISK_FILTERS, ...FULL, statuses: [] });
    expect(screen.queryByRole("button", { name: "Clear Status filters" })).toBeNull();
    expect(screen.getByRole("button", { name: "Clear Level filters" })).toBeInTheDocument();
  });

  it("clears the whole target-date section: both dates and the overdue switch", async () => {
    const { user, last } = setup({ ...FULL, dateTargetTo: "2026-03-01" });
    await user.click(screen.getByRole("button", { name: "Clear Target date filters" }));
    expect(last()).toEqual({
      ...EMPTY_RISK_FILTERS,
      ...FULL,
      dateTargetFrom: "",
      dateTargetTo: "",
      overdueOnly: false,
    });
  });

  it("clears the search section from its header", async () => {
    const { user, last } = setup({ search: "breach", levels: ["low"] });
    await user.click(screen.getByRole("button", { name: "Clear Search filters" }));
    expect(last()).toEqual({ ...EMPTY_RISK_FILTERS, levels: ["low"] });
  });

  it("keeps the panel-wide Clear filters button", async () => {
    const { user, last } = setup(FULL);
    await user.click(screen.getByText("Clear filters"));
    expect(last()).toEqual(EMPTY_RISK_FILTERS);
  });
});

describe("RiskFilterSidebar per-section clear, every section", () => {
  /** Every section holds a filter, so a clear that touches too much shows. */
  const EVERY: RiskFilters = {
    search: "breach",
    statuses: ["identified", "closed"],
    categories: ["security"],
    levels: ["high"],
    owners: ["u1"],
    cards: [{ id: "card-1", name: "ERP Core", type: "Application" }],
    cardTypes: ["Application"],
    sources: ["compliance"],
    dateTargetFrom: "2026-01-01",
    dateTargetTo: "2026-03-01",
    overdueOnly: true,
  };

  it.each<[string, Partial<RiskFilters>]>([
    ["Search", { search: "" }],
    ["Status", { statuses: [] }],
    ["Category", { categories: [] }],
    ["Level", { levels: [] }],
    ["Owner", { owners: [] }],
    ["Card type", { cardTypes: [] }],
    ["Affected cards", { cards: [] }],
    ["Source", { sources: [] }],
    ["Target date", { dateTargetFrom: "", dateTargetTo: "", overdueOnly: false }],
  ])("the %s clear resets exactly that section", async (section, reset) => {
    const { user, onFiltersChange } = setup(EVERY);
    await user.click(screen.getByRole("button", { name: `Clear ${section} filters` }));
    expect(onFiltersChange).toHaveBeenCalledTimes(1);
    expect(onFiltersChange.mock.calls[0][0]).toStrictEqual({ ...EVERY, ...reset });
  });
});

describe("RiskFilterSidebar Columns tab: Reset menu (#1514)", () => {
  const openColumns = (user: ReturnType<typeof userEvent.setup>) =>
    user.click(screen.getByRole("tab", { name: i18n.t("grc:risks.columns.title") }));
  const HIDDEN_ONE = new Set([...ALL_COLUMNS].filter((id) => id !== "owner_name"));
  const resetButton = () =>
    screen.getByRole("button", { name: i18n.t("grc:risks.columns.reset") });

  it("is absent while neither the columns nor a width changed", async () => {
    const { user } = setup({}, { hasCustomColumnWidths: false, onResetColumns: vi.fn() });
    await openColumns(user);
    expect(screen.queryByTestId("columns-reset-menu-button")).not.toBeInTheDocument();
  });

  it("shows Reset while only a width is customised; Reset columns is disabled", async () => {
    const onResetColumns = vi.fn();
    const { user } = setup({}, { hasCustomColumnWidths: true, onResetColumns });
    await openColumns(user);
    await user.click(resetButton());
    const columns = await screen.findByRole("menuitem", { name: "Reset columns" });
    expect(columns).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByTestId("reset-column-widths")).not.toHaveAttribute("aria-disabled");
  });

  it("styles Reset as the caption row's text button: unshouted, 12px", async () => {
    const { user } = setup({}, { hasCustomColumnWidths: true, onResetColumns: vi.fn() });
    await openColumns(user);
    // MUI's default Button is uppercase at 13px; the sidebar's sx overrides both.
    expect(screen.getByTestId("columns-reset-menu-button")).toHaveStyle({
      textTransform: "none",
      fontSize: "12px",
    });
  });

  it("Reset widths drops every width and leaves the columns alone", async () => {
    const onResetColumnWidths = vi.fn();
    const onResetColumns = vi.fn();
    const { user } = setup(
      {},
      {
        hasCustomColumnWidths: true,
        onResetColumnWidths,
        onResetColumns,
        visibleColumns: HIDDEN_ONE,
      },
    );
    await openColumns(user);
    const reset = resetButton();
    // The caption row holds the help text and this one Reset, as on main.
    expect(reset.parentElement).toHaveTextContent(i18n.t("grc:risks.columns.help"));
    expect(reset.parentElement!.querySelectorAll("button")).toHaveLength(1);
    await user.click(reset);
    await user.click(await screen.findByRole("menuitem", { name: "Reset widths" }));
    expect(onResetColumnWidths).toHaveBeenCalledTimes(1);
    expect(onResetColumns).not.toHaveBeenCalled();
  });

  it("Reset columns resets the columns and leaves the widths alone", async () => {
    const onResetColumnWidths = vi.fn();
    const onResetColumns = vi.fn();
    const { user } = setup(
      {},
      { hasCustomColumnWidths: false, onResetColumnWidths, onResetColumns, visibleColumns: HIDDEN_ONE },
    );
    await openColumns(user);
    await user.click(resetButton());
    expect(await screen.findByTestId("reset-column-widths")).toHaveAttribute(
      "aria-disabled",
      "true",
    );
    await user.click(screen.getByRole("menuitem", { name: "Reset columns" }));
    expect(onResetColumns).toHaveBeenCalledTimes(1);
    expect(onResetColumnWidths).not.toHaveBeenCalled();
  });
});
