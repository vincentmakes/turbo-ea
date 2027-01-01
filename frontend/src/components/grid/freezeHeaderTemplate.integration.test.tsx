/**
 * Contract test against the *real* AG Grid: the freeze template is fed to the
 * stock header component, so it has to keep rendering the label, the sort
 * indicator and the filter button while adding our two pins. If an AG Grid
 * upgrade changes the header's internals, this is what catches it.
 */
import { describe, it, expect } from "vitest";
import { render, waitFor } from "@testing-library/react";
import { useRef } from "react";
import { AgGridReact } from "ag-grid-react";
import { buildFreezeHeaderTemplate, useColumnFreeze } from "./useColumnFreeze";
import TruncatedText from "./TruncatedText";
import { cellValueElement } from "./cellHoverTitle";

interface Row {
  name: string;
}

/**
 * A header cell once its header component is drawn. The cell is committed
 * first; AG Grid hands it the header component (label, sort indicator, our
 * pins) through state set during that commit, so the template is in the DOM
 * only from a later one: wait for the label container, not just the cell.
 */
async function drawnHeader(container: HTMLElement, selector: string): Promise<HTMLElement> {
  return waitFor(() => {
    const el = container.querySelector<HTMLElement>(selector);
    expect(el?.querySelector(".ag-header-cell-comp-wrapper .ag-cell-label-container")).toBeTruthy();
    return el!;
  });
}

/** A grid wired exactly the way the pages wire it. */
function FreezableGrid() {
  const gridRef = useRef<AgGridReact<Row>>(null);
  const freeze = useColumnFreeze<Row>(gridRef);
  return (
    <div
      ref={freeze.containerRef}
      className="ag-theme-quartz"
      style={{ height: 400, width: 600 }}
    >
      <AgGridReact<Row>
        ref={gridRef}
        rowData={[{ name: "NexaCore ERP" }]}
        rowSelection={{ mode: "multiRow", headerCheckbox: true }}
        selectionColumnDef={freeze.selectionColumnDef}
        columnDefs={[
          { field: "name", headerName: "Name" },
          { field: "owner", headerName: "Owner" },
        ]}
        defaultColDef={{
          sortable: true,
          filter: true,
          resizable: true,
          headerComponentParams: freeze.headerComponentParams,
        }}
      />
    </div>
  );
}

describe("freeze header template + AG Grid", () => {
  it("renders the stock header plus both pins", async () => {
    const { container } = render(
      <div className="ag-theme-quartz" style={{ height: 400, width: 600 }}>
        <AgGridReact<Row>
          rowData={[{ name: "NexaCore ERP" }]}
          columnDefs={[{ field: "name", headerName: "Name" }]}
          defaultColDef={{
            sortable: true,
            filter: true,
            resizable: true,
            headerComponentParams: {
              template: buildFreezeHeaderTemplate("Freeze column", "Unfreeze column"),
            },
          }}
        />
      </div>,
    );

    const header = await drawnHeader(container, '.ag-header-cell[col-id="name"]');

    // The stock header still works: label text and the sort indicator.
    expect(header.querySelector(".ag-header-cell-text")?.textContent).toBe("Name");
    expect(header.querySelector(".ag-sort-indicator-container")).not.toBeNull();

    // …and our two pins are there, with translated tooltips.
    const pins = header.querySelectorAll(".tea-freeze");
    expect(pins).toHaveLength(2);
    expect(header.querySelector(".tea-freeze-do")?.getAttribute("title")).toBe("Freeze column");
    expect(header.querySelector(".tea-freeze-undo")?.getAttribute("title")).toBe(
      "Unfreeze column",
    );
  });

  it("leaves the auto-generated selection column alone", async () => {
    const { container } = render(<FreezableGrid />);

    // The pins are drawn on an ordinary column…
    const name = await drawnHeader(container, '.ag-header-cell[col-id="name"]');
    expect(name.querySelectorAll(".tea-freeze")).toHaveLength(2);
    // …and the selection column's header component is drawn too, without them
    // (an absence read before that commit would prove nothing).
    const selectionHeader = await drawnHeader(
      container,
      '.ag-header-cell[col-id^="ag-Grid-SelectionColumn"]',
    );
    expect(selectionHeader.querySelector(".tea-freeze")).toBeNull();
  });

  it("clicking the pin moves the column into the pinned region without sorting it", async () => {
    const { container } = render(<FreezableGrid />);

    const header = await drawnHeader(container, '.ag-header-cell[col-id="name"]');

    const pin = header.querySelector(".tea-freeze-do") as HTMLElement;
    pin.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true }));
    pin.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));

    // The pinned region gets a new header cell, whose pins a later commit draws.
    const pinnedHeader = await drawnHeader(container, '.ag-header .ag-grid-pinned-left-cells [col-id="name"]');
    // The click was swallowed before AG Grid's own header handler saw it. The
    // sorted class is toggled only on a later sort event, which a cell created
    // after the click never hears; `aria-sort` is stamped when the cell is
    // wired, from the sort the column has at that moment.
    expect(pinnedHeader.classList.contains("ag-header-cell-sorted-asc")).toBe(false);
    expect(pinnedHeader).toHaveAttribute("aria-sort", "none");

    // And clicking again releases it back into the scrolling region.
    const unpin = pinnedHeader.querySelector(".tea-freeze-undo") as HTMLElement;
    unpin.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true }));
    unpin.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    await waitFor(() =>
      expect(container.querySelector('.ag-header .ag-grid-pinned-left-cells [col-id="name"]')).toBeNull(),
    );
  });

  it("freezes on a touch tap — AG Grid's tap-to-sort must not win", async () => {
    // On touch devices AG Grid handles header taps through its own touch
    // listener (tap-to-sort) and prevents the default, so the synthetic
    // `click` never fires — the delegate must act on `touchend` itself, and
    // swallow the tap before it reaches the header cell.
    const { container } = render(<FreezableGrid />);
    const header = await drawnHeader(container, '.ag-header-cell[col-id="name"]');

    const pin = header.querySelector(".tea-freeze-do") as HTMLElement;
    // jsdom has no Touch; AG Grid 37 also follows taps from a capture listener
    // on `document` (long-press tooltips), ahead of the delegate, and reads the
    // finger off every event. With a real finger the tap would sort the column
    // if it got through, so the assertions below mean something.
    const finger = { identifier: 1, target: pin, clientX: 5, clientY: 5 };
    const touch = (type: string, touches: object[]) =>
      Object.assign(new Event(type, { bubbles: true, cancelable: true }), {
        touches,
        changedTouches: [finger],
      });
    const start = touch("touchstart", [finger]);
    const end = touch("touchend", []);
    pin.dispatchEvent(start);
    pin.dispatchEvent(end);
    // preventDefault on touchend is what suppresses the synthetic click, so
    // the toggle cannot run a second time.
    expect(end.defaultPrevented).toBe(true);

    const pinnedHeader = await waitFor(() => {
      const el = container.querySelector('.ag-header .ag-grid-pinned-left-cells [col-id="name"]');
      expect(el).not.toBeNull();
      return el as HTMLElement;
    });
    // `aria-sort` is what says the tap sorted nothing (see the click test).
    expect(pinnedHeader.classList.contains("ag-header-cell-sorted-asc")).toBe(false);
    expect(pinnedHeader).toHaveAttribute("aria-sort", "none");
  });

  it("keeps the row-selection checkboxes ahead of a frozen column", async () => {
    const { container } = render(<FreezableGrid />);

    const header = await drawnHeader(container, '.ag-header-cell[col-id="name"]');

    // The selection column is pinned from the start, so it is the only thing
    // in the pinned region (a header container of its own, drawn by its own
    // commit — not necessarily the one that drew Name).
    const pinnedIds = () =>
      [...container.querySelectorAll(".ag-header .ag-grid-pinned-left-cells .ag-header-cell")].map((el) =>
        el.getAttribute("col-id"),
      );
    await waitFor(() =>
      expect(pinnedIds()).toEqual([expect.stringContaining("ag-Grid-SelectionColumn")]),
    );

    const pin = header.querySelector(".tea-freeze-do") as HTMLElement;
    pin.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true }));
    pin.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));

    // Freezing a column must not push the checkboxes to its right.
    await waitFor(() =>
      expect(pinnedIds()).toEqual([expect.stringContaining("ag-Grid-SelectionColumn"), "name"]),
    );
  });
});

interface HoverRow {
  name: string;
  owner: string;
}

/** One plain column and one drawn by a renderer, wired through `useColumnFreeze`. */
function HoverGrid() {
  const gridRef = useRef<AgGridReact<HoverRow>>(null);
  const freeze = useColumnFreeze<HoverRow>(gridRef);
  return (
    <div ref={freeze.containerRef} className="ag-theme-quartz" style={{ height: 400, width: 600 }}>
      <AgGridReact<HoverRow>
        ref={gridRef}
        rowData={[{ name: "NexaCore Enterprise Resource Planning", owner: "Dana Longname" }]}
        columnDefs={[
          { field: "name", headerName: "Name" },
          {
            field: "owner",
            headerName: "Owner",
            cellRenderer: (p: { value: string }) => <TruncatedText text={p.value} />,
          },
        ]}
        defaultColDef={{ headerComponentParams: freeze.headerComponentParams }}
      />
    </div>
  );
}

/** jsdom measures nothing: report the widths a browser would for cut text. */
function measureCut(el: HTMLElement) {
  Object.defineProperty(el, "scrollWidth", { configurable: true, value: 400 });
  Object.defineProperty(el, "clientWidth", { configurable: true, value: 100 });
}

describe("plain-cell hover titles + AG Grid", () => {
  it("finds a real plain cell's value element, and leaves a renderer cell alone", async () => {
    const { container } = render(<HoverGrid />);
    const cellOf = (colId: string) =>
      container.querySelector<HTMLElement>(`.ag-row .ag-cell[col-id="${colId}"]`);
    const name = await waitFor(() => {
      const el = cellOf("name");
      expect(el?.textContent).toBe("NexaCore Enterprise Resource Planning");
      return el as HTMLElement;
    });
    await waitFor(() => expect(cellOf("owner")?.textContent).toBe("Dana Longname"));

    // AG Grid's own value element for a plain cell: text only.
    const value = cellValueElement(name)!;
    expect(value).not.toBeNull();
    expect(value.children).toHaveLength(0);
    expect(value.textContent).toBe("NexaCore Enterprise Resource Planning");
    measureCut(value);
    name.dispatchEvent(new MouseEvent("mouseover", { bubbles: true }));
    expect(value.title).toBe("NexaCore Enterprise Resource Planning");

    // The renderer's cell: its value element holds the TruncatedText span.
    const owner = cellOf("owner")!;
    const ownerValue = cellValueElement(owner)!;
    expect(ownerValue.children.length).toBeGreaterThan(0);
    measureCut(ownerValue);
    owner.querySelector("[data-testid='truncated-text']")!.dispatchEvent(
      new MouseEvent("mouseover", { bubbles: true }),
    );
    expect(ownerValue.hasAttribute("title")).toBe(false);
    expect(owner.hasAttribute("title")).toBe(false);
  });
});
