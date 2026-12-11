/**
 * The plain-cell hover delegate, against hand-built AG Grid 35 cell markup.
 * jsdom does no layout, so each value element is given the measurements a
 * browser would report (as in `TruncatedText.test.tsx`). The real-grid case
 * is in `freezeHeaderTemplate.integration.test.tsx`.
 */
import { describe, it, expect, afterEach } from "vitest";
import {
  CELL_HOVER_TITLE_ATTR,
  cellValueElement,
  installCellHoverTitles,
  updateCellHoverTitle,
} from "./cellHoverTitle";

function measure(el: HTMLElement, scrollWidth: number, clientWidth: number) {
  Object.defineProperty(el, "scrollWidth", { configurable: true, value: scrollWidth });
  Object.defineProperty(el, "clientWidth", { configurable: true, value: clientWidth });
}

let uninstall: (() => void) | null = null;
afterEach(() => {
  uninstall?.();
  uninstall = null;
  document.body.innerHTML = "";
});

/** A grid wrapper holding one cell built from `html`, with the delegate installed. */
function grid(html: string): HTMLElement {
  const wrapper = document.createElement("div");
  wrapper.innerHTML = `<div class="ag-row">${html}</div>`;
  document.body.appendChild(wrapper);
  uninstall = installCellHoverTitles(wrapper);
  return wrapper;
}

const over = (el: Element) => el.dispatchEvent(new MouseEvent("mouseover", { bubbles: true }));
const PLAIN = `<div class="ag-cell ag-cell-value" col-id="email">dana.longname@nexatech.example</div>`;
const WRAPPED = `<div class="ag-cell" col-id="email"><div class="ag-cell-wrapper"><span class="ag-cell-value">dana.longname@nexatech.example</span></div></div>`;

describe("cellValueElement", () => {
  it("is the cell itself without a cell wrapper, the inner span with one", () => {
    const plain = grid(PLAIN).querySelector<HTMLElement>(".ag-cell")!;
    expect(cellValueElement(plain)).toBe(plain);
    const wrapped = grid(WRAPPED).querySelector<HTMLElement>(".ag-cell")!;
    expect(cellValueElement(wrapped)).toBe(wrapped.querySelector("span.ag-cell-value"));
    const none = document.createElement("div");
    none.className = "ag-cell";
    expect(cellValueElement(none)).toBeNull();
  });
});

describe("installCellHoverTitles", () => {
  it("titles a cut plain cell with its full text", () => {
    const cell = grid(PLAIN).querySelector<HTMLElement>(".ag-cell")!;
    measure(cell, 240, 120);
    over(cell);
    expect(cell.title).toBe("dana.longname@nexatech.example");
    // A bare marker: present, with no value of its own.
    expect(cell.getAttribute(CELL_HOVER_TITLE_ATTR)).toBe("");
  });

  it("titles the value span of a cell with a wrapper, hovered anywhere in the cell", () => {
    const wrapper = grid(WRAPPED);
    const cell = wrapper.querySelector<HTMLElement>(".ag-cell")!;
    const value = wrapper.querySelector<HTMLElement>("span.ag-cell-value")!;
    measure(value, 240, 120);
    over(cell);
    expect(value.title).toBe("dana.longname@nexatech.example");
    expect(cell.hasAttribute("title")).toBe(false);
  });

  it("gives a cell that fits no title, and removes its own once the column fits", () => {
    const cell = grid(PLAIN).querySelector<HTMLElement>(".ag-cell")!;
    measure(cell, 120, 120);
    over(cell);
    expect(cell.hasAttribute("title")).toBe(false);
    measure(cell, 240, 120);
    over(cell);
    expect(cell.title).toBe("dana.longname@nexatech.example");
    // The user widens the column: the text fits again.
    measure(cell, 240, 300);
    over(cell);
    expect(cell.hasAttribute("title")).toBe(false);
    expect(cell.hasAttribute(CELL_HOVER_TITLE_ATTR)).toBe(false);
  });

  it("follows the text as the cell is refreshed", () => {
    const cell = grid(PLAIN).querySelector<HTMLElement>(".ag-cell")!;
    measure(cell, 240, 120);
    over(cell);
    cell.textContent = "pat.other@nexatech.example";
    over(cell);
    expect(cell.title).toBe("pat.other@nexatech.example");
  });

  it("never overwrites or removes a title somebody else set", () => {
    const own = grid(
      `<div class="ag-cell ag-cell-value" title="Set by the page">dana.longname@nexatech.example</div>`,
    ).querySelector<HTMLElement>(".ag-cell")!;
    measure(own, 240, 120);
    over(own);
    expect(own.title).toBe("Set by the page");
    measure(own, 100, 120);
    over(own);
    expect(own.title).toBe("Set by the page");

    const onCell = grid(
      `<div class="ag-cell" title="cell title"><div class="ag-cell-wrapper"><span class="ag-cell-value">dana.longname@nexatech.example</span></div></div>`,
    );
    const value = onCell.querySelector<HTMLElement>("span.ag-cell-value")!;
    measure(value, 240, 120);
    over(value);
    expect(value.hasAttribute("title")).toBe(false);
  });

  it("never overwrites a title somebody else set on the value span of a wrapped cell", () => {
    const wrapper = grid(
      `<div class="ag-cell"><div class="ag-cell-wrapper"><span class="ag-cell-value" title="Set by the page">dana.longname@nexatech.example</span></div></div>`,
    );
    const value = wrapper.querySelector<HTMLElement>("span.ag-cell-value")!;
    measure(value, 240, 120);
    over(value);
    expect(value.title).toBe("Set by the page");
    expect(value.hasAttribute(CELL_HOVER_TITLE_ATTR)).toBe(false);
  });

  it("leaves a renderer's cell alone: its value element has element children", () => {
    const cell = grid(
      `<div class="ag-cell ag-cell-value"><span data-testid="truncated-text">dana.longname@nexatech.example</span></div>`,
    ).querySelector<HTMLElement>(".ag-cell")!;
    measure(cell, 240, 120);
    over(cell.querySelector("span")!);
    expect(cell.hasAttribute("title")).toBe(false);
    expect(cell.querySelector("span")!.hasAttribute("title")).toBe(false);
  });

  it("leaves a cell being edited inline alone", () => {
    const cell = grid(
      `<div class="ag-cell ag-cell-value ag-cell-inline-editing">dana.longname@nexatech.example</div>`,
    ).querySelector<HTMLElement>(".ag-cell")!;
    measure(cell, 240, 120);
    over(cell);
    expect(cell.hasAttribute("title")).toBe(false);
  });

  it("removes its own stale title once a reused cell holds a renderer's output", () => {
    const cell = grid(PLAIN).querySelector<HTMLElement>(".ag-cell")!;
    measure(cell, 240, 120);
    over(cell);
    expect(cell.title).toBe("dana.longname@nexatech.example");
    // AG Grid reuses the cell for a row whose renderer returns JSX.
    cell.innerHTML = `<span title="Pat Other" data-testid="truncated-text">Pat Other</span>`;
    over(cell.querySelector("span")!);
    expect(cell.hasAttribute("title")).toBe(false);
    expect(cell.hasAttribute(CELL_HOVER_TITLE_ATTR)).toBe(false);
    expect(cell.querySelector("span")!.title).toBe("Pat Other");
  });

  it("removes its own stale title when the cell goes into inline editing", () => {
    const cell = grid(PLAIN).querySelector<HTMLElement>(".ag-cell")!;
    measure(cell, 240, 120);
    over(cell);
    expect(cell.title).toBe("dana.longname@nexatech.example");
    cell.classList.add("ag-cell-inline-editing");
    over(cell);
    expect(cell.hasAttribute("title")).toBe(false);
    expect(cell.hasAttribute(CELL_HOVER_TITLE_ATTR)).toBe(false);
  });

  it("never removes a foreign title on a renderer's or an edited cell", () => {
    const rendered = grid(
      `<div class="ag-cell ag-cell-value" title="Set by the page"><span>dana.longname@nexatech.example</span></div>`,
    ).querySelector<HTMLElement>(".ag-cell")!;
    over(rendered.querySelector("span")!);
    expect(rendered.title).toBe("Set by the page");

    const edited = grid(
      `<div class="ag-cell ag-cell-value ag-cell-inline-editing" title="Set by the page">dana.longname@nexatech.example</div>`,
    ).querySelector<HTMLElement>(".ag-cell")!;
    over(edited);
    expect(edited.title).toBe("Set by the page");
  });

  it("gives an empty cell no title, and ignores hovers outside any cell", () => {
    const wrapper = grid(`<div class="ag-cell ag-cell-value"></div>`);
    const cell = wrapper.querySelector<HTMLElement>(".ag-cell")!;
    measure(cell, 240, 120);
    over(cell);
    expect(cell.hasAttribute("title")).toBe(false);
    expect(() => over(wrapper.querySelector(".ag-row")!)).not.toThrow();
  });

  it("passes over a cell with no value element", () => {
    const wrapper = grid(
      `<div class="ag-cell"><div class="ag-cell-wrapper"><span>dana.longname@nexatech.example</span></div></div>`,
    );
    const cell = wrapper.querySelector<HTMLElement>(".ag-cell")!;
    measure(cell, 240, 120);
    expect(() => updateCellHoverTitle(cell.querySelector("span")!)).not.toThrow();
    expect(wrapper.querySelector("[title]")).toBeNull();
  });

  it("does nothing once uninstalled", () => {
    const wrapper = grid(PLAIN);
    const cell = wrapper.querySelector<HTMLElement>(".ag-cell")!;
    measure(cell, 240, 120);
    uninstall!();
    uninstall = null;
    over(cell);
    expect(cell.hasAttribute("title")).toBe(false);
  });
});
