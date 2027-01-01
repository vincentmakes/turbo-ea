/**
 * The grid features built on top of AG Grid Community, in a real browser:
 * column freeze, the sticky group bars, drag-fill, the column filters and the
 * cell menu. They hang off AG Grid's own elements and are positioned by
 * measured boxes, and jsdom lays nothing out: an AG Grid upgrade can move a
 * group bar under the header, or leave the fill handle behind on a scroll,
 * with every unit test green.
 *
 * Runs on the Inventory's Application grid. Three cards created through the
 * API sort to the top of it, so the fill writes to nothing of the demo's; they
 * are deleted in `afterAll`. Grid preferences live in localStorage, and every
 * test starts from a fresh context. Only core columns are used, so it does not
 * matter when the type's attribute columns arrive.
 */
import type { Locator, Page } from "@playwright/test";

import { BASE_URL, STORAGE_STATE, expect, gotoApp, test } from "./fixtures";

const GRID_URL = "/inventory?type=Application";
const STAMP = Date.now();
// "!" sorts ahead of letters and digits: the three are the first three rows.
const NAMES = ["a", "b", "c"].map((letter) => `!E2E grid ${STAMP} ${letter}`);
const SOURCE_TEXT = `Filled ${STAMP}`;

const header = (page: Page, colId: string) => page.locator(`.ag-header-cell[col-id="${colId}"]`);
const cell = (page: Page, row: number, colId: string) =>
  page.locator(`.ag-row[row-index="${row}"] .ag-cell[col-id="${colId}"]`);
const freezePin = (page: Page, colId: string) => header(page, colId).locator(".tea-freeze-do");
const unfreezePin = (page: Page, colId: string) => header(page, colId).locator(".tea-freeze-undo");
const fillHandle = (page: Page) => page.locator(".tea-fill-handle");

async function box(locator: Locator) {
  const found = await locator.boundingBox();
  expect(found, `${locator} has no box`).not.toBeNull();
  return found!;
}

async function openGrid(page: Page): Promise<void> {
  await gotoApp(page, GRID_URL);
  await expect(cell(page, 0, "core_name")).toContainText(NAMES[0]);
}

async function freezeName(page: Page): Promise<void> {
  await header(page, "core_name").hover();
  await freezePin(page, "core_name").click();
  await expect(unfreezePin(page, "core_name")).toBeVisible();
}

/** Scroll the grid by assignment, which is one exact jump. */
async function scrollGrid(page: Page, to: { left?: number; top?: number }): Promise<void> {
  await page.locator(".ag-grid-viewport").evaluate((viewport, { left, top }) => {
    if (left !== undefined) viewport.scrollLeft = left;
    if (top !== undefined) viewport.scrollTop = top;
  }, to);
}

/** The group bars on screen, top to bottom, and the edges they are measured by. */
function readBars(page: Page) {
  return page.evaluate(() => {
    const rect = (el: Element) => el.getBoundingClientRect();
    const headerBottom = rect(document.querySelector(".ag-grid-pinned-top-rows")!).bottom;
    const viewportBottom = rect(document.querySelector(".ag-grid-viewport")!).bottom;
    const shown = [...document.querySelectorAll(".tea-group-sticky-range")]
      .map((range) => ({ text: range.textContent ?? "", ...rect(range.firstElementChild!).toJSON() }))
      .filter((bar) => bar.bottom > headerBottom + 0.5 && bar.top < viewportBottom)
      .sort((a, b) => a.top - b.top) as { text: string; top: number; bottom: number; left: number; width: number }[];
    return { headerBottom, bars: shown };
  });
}

/** How far the fill handle's centre is from the cell's bottom right corner, in px. */
async function handleOffset(page: Page, target: Locator): Promise<number> {
  const handle = await fillHandle(page).boundingBox();
  const at = await target.boundingBox();
  if (!handle || !at) return Number.POSITIVE_INFINITY;
  return Math.max(
    Math.abs(handle.x + handle.width / 2 - (at.x + at.width)),
    Math.abs(handle.y + handle.height / 2 - (at.y + at.height)),
  );
}

test.describe("grid customizations", () => {
  const ids: string[] = [];

  test.beforeAll(async ({ playwright }) => {
    const api = await playwright.request.newContext({ baseURL: BASE_URL, storageState: STORAGE_STATE });
    for (const [index, name] of NAMES.entries()) {
      const res = await api.post("/api/v1/cards", {
        data: { type: "Application", name, description: index === 0 ? SOURCE_TEXT : `Before ${index}` },
      });
      expect(res.ok(), `POST /cards answered ${res.status()}`).toBeTruthy();
      ids.push(((await res.json()) as { id: string }).id);
    }
    await api.dispose();
  });

  test.afterAll(async ({ playwright }) => {
    const api = await playwright.request.newContext({ baseURL: BASE_URL, storageState: STORAGE_STATE });
    for (const id of ids) await api.delete(`/api/v1/cards/${id}`);
    await api.dispose();
  });

  test("a column freezes from its header, beside the checkboxes, and stays so after a reload", async ({ page }) => {
    await openGrid(page);
    const pinnedHeader = page.locator(".ag-header .ag-grid-pinned-left-cells");
    const divider = (locator: Locator) =>
      locator.evaluate((el) => parseFloat(getComputedStyle(el).borderRightWidth));
    const headerDivider = pinnedHeader.locator(".ag-grid-container-wrapper");
    const bodyDivider = page.locator('.ag-row[row-index="0"] .ag-cell-last-left-pinned');

    // Only the checkboxes are pinned: no divider, which would read as a freeze.
    await expect(pinnedHeader.locator(".ag-header-cell")).toHaveCount(1);
    expect(await divider(headerDivider)).toBe(0);
    expect(await divider(bodyDivider)).toBe(0);

    await expect(freezePin(page, "core_name")).toBeHidden();
    await header(page, "core_name").hover();
    await expect(freezePin(page, "core_name")).toBeVisible();
    await freezePin(page, "core_name").click();

    const expectFrozen = async () => {
      await expect(pinnedHeader.locator('[col-id="core_name"]')).toBeVisible();
      await expect(unfreezePin(page, "core_name")).toBeVisible();
      const checkbox = await box(pinnedHeader.locator('[col-id^="ag-Grid-SelectionColumn"]'));
      const name = await box(header(page, "core_name"));
      expect(checkbox.x + checkbox.width).toBeLessThanOrEqual(name.x + 1);
      expect(await divider(headerDivider)).toBeGreaterThan(0);
      expect(await divider(bodyDivider)).toBeGreaterThan(0);
    };
    await expectFrozen();
    await expect(header(page, "core_name")).toHaveAttribute("aria-sort", "none");

    // It holds its place while the others scroll underneath.
    const before = await box(cell(page, 0, "core_name"));
    const type = await box(cell(page, 0, "core_type"));
    await scrollGrid(page, { left: 100 });
    await expect.poll(async () => (await cell(page, 0, "core_type").boundingBox())?.x).toBeCloseTo(type.x - 100, 0);
    expect((await box(cell(page, 0, "core_name"))).x).toBeCloseTo(before.x, 0);

    // Widen it, then reload: both the width and the freeze are kept.
    const edge = await box(header(page, "core_name").locator(".ag-header-cell-resize"));
    const width = (await box(header(page, "core_name"))).width;
    await page.mouse.move(edge.x + edge.width / 2, edge.y + edge.height / 2);
    await page.mouse.down();
    await page.mouse.move(edge.x + edge.width / 2 + 60, edge.y + edge.height / 2, { steps: 6 });
    await page.mouse.up();
    await expect.poll(async () => (await box(header(page, "core_name"))).width).toBeCloseTo(width + 60, 0);
    await expect
      .poll(() => page.evaluate(() => localStorage.getItem("turboea_inventory") ?? ""))
      .toContain(String(Math.round(width + 60)));

    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(cell(page, 0, "core_name")).toContainText(NAMES[0]);
    await expectFrozen();
    expect((await box(header(page, "core_name"))).width).toBeCloseTo(width + 60, 0);

    await unfreezePin(page, "core_name").click();
    await expect(pinnedHeader.locator(".ag-header-cell")).toHaveCount(1);
  });

  test("in Arabic a column freezes at the right edge, where a row starts", async ({ page }) => {
    // The signed-in admin reads as an Arabic user in this tab only: nothing is saved.
    await page.route("**/api/v1/auth/me", async (route) => {
      const response = await route.fetch();
      await route.fulfill({ response, json: { ...(await response.json()), locale: "ar" } });
    });
    await openGrid(page);
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    const pinnedHeader = page.locator(".ag-header .ag-grid-pinned-right-cells");
    const headerDivider = pinnedHeader.locator(".ag-grid-container-wrapper");
    const bodyDivider = page.locator('.ag-row[row-index="0"] .ag-cell-first-right-pinned');
    const divider = (locator: Locator) =>
      locator.evaluate((el) => parseFloat(getComputedStyle(el).borderLeftWidth));

    await expect(pinnedHeader.locator(".ag-header-cell")).toHaveCount(1);
    expect(await divider(headerDivider)).toBe(0);
    expect(await divider(bodyDivider)).toBe(0);
    await freezeName(page);

    // From the right: the checkboxes at the grid's edge, the frozen column, the divider.
    const edge = await page
      .locator(".ag-grid-viewport")
      .evaluate((el) => el.getBoundingClientRect().left + el.clientLeft + el.clientWidth);
    const checkbox = await box(pinnedHeader.locator('[col-id^="ag-Grid-SelectionColumn"]'));
    expect(Math.abs(checkbox.x + checkbox.width - edge)).toBeLessThanOrEqual(1);
    const nameHeader = pinnedHeader.locator('[col-id="core_name"]');
    const gap = async () => {
      const at = await box(nameHeader);
      return Math.abs(at.x + at.width - checkbox.x);
    };
    // The column slides into its place.
    await expect.poll(gap).toBeLessThanOrEqual(1);
    const name = await box(nameHeader);
    await expect.poll(() => divider(headerDivider)).toBeGreaterThan(0);
    await expect.poll(() => divider(bodyDivider)).toBeGreaterThan(0);
    await expect(page.locator(".ag-header .ag-grid-pinned-left-cells .ag-header-cell")).toHaveCount(0);

    // It holds its place while the others scroll underneath.
    const type = await box(cell(page, 0, "core_type"));
    await scrollGrid(page, { left: -100 });
    await expect.poll(async () => (await cell(page, 0, "core_type").boundingBox())?.x).toBeCloseTo(type.x + 100, 0);
    expect((await box(cell(page, 0, "core_name"))).x).toBeCloseTo(name.x, 0);
  });

  test("the group bar sticks under the header, spans the grid and hands over to the next", async ({ page }) => {
    await openGrid(page);
    await freezeName(page);
    await page.locator('button:has-text("workspaces")').click();
    await page.getByRole("menuitem", { name: "Business Criticality", exact: true }).click();
    const ranges = page.locator(".tea-group-sticky-range");
    await expect(ranges.nth(2)).toBeAttached();
    // The closing menu's backdrop covers the grid for as long as it fades.
    await expect(page.locator(".MuiMenu-root")).toHaveCount(0);

    // Two neighbouring groups of the demo's (the first holds this spec's cards,
    // which have no criticality); the later one starts at `second`, in scrolled px.
    const second = await ranges.nth(2).evaluate((el) => parseFloat((el as HTMLElement).style.top));
    const [firstName, secondName] = await Promise.all([ranges.nth(1).innerText(), ranges.nth(2).innerText()]);
    const squash = (text: string) => text.replace(/\s/g, "");

    await scrollGrid(page, { top: second - 150 });
    const topBar = async () => {
      const { headerBottom, bars } = await readBars(page);
      const stuck = bars.filter((bar) => bar.top < headerBottom + bar.bottom - bar.top - 1);
      return { stuck, offset: stuck.length ? stuck[0].top - headerBottom : null };
    };
    await expect.poll(async () => (await topBar()).stuck.map((bar) => squash(bar.text))).toEqual([squash(firstName)]);
    const resting = await topBar();
    expect(Math.abs(resting.offset!)).toBeLessThanOrEqual(1);

    // Sideways it stays put, over the frozen column too.
    await scrollGrid(page, { left: 300 });
    await expect
      .poll(() => page.locator(".ag-grid-viewport").evaluate((viewport) => viewport.scrollLeft))
      .toBe(300);
    const sideways = (await topBar()).stuck;
    expect(sideways).toHaveLength(1);
    expect(sideways[0].left).toBeCloseTo(resting.stuck[0].left, 0);
    expect(sideways[0].width).toBeCloseTo(resting.stuck[0].width, 0);
    const name = await box(header(page, "core_name"));
    expect(
      await page.evaluate(
        ([x, y]) => Boolean(document.elementFromPoint(x, y)?.closest(".tea-group-sticky-range")),
        [name.x + name.width / 2, sideways[0].top + 10],
      ),
    ).toBe(true);

    // Half handed over: the next bar pushes this one up under the header.
    await scrollGrid(page, { top: second - 20 });
    await expect.poll(async () => (await topBar()).offset).toBeLessThan(-10);
    const pushed = (await topBar()).stuck;
    expect(pushed.map((bar) => squash(bar.text))).toEqual([squash(firstName), squash(secondName)]);
    expect(Math.abs(pushed[0].bottom - pushed[1].top)).toBeLessThanOrEqual(1);

    await scrollGrid(page, { top: second + 10 });
    await expect.poll(async () => (await topBar()).stuck.map((bar) => squash(bar.text))).toEqual([squash(secondName)]);
    expect(Math.abs((await topBar()).offset!)).toBeLessThanOrEqual(1);
  });

  test("the fill handle follows its cell, and a drag writes the rows it covers", async ({ page }) => {
    await openGrid(page);
    await page.locator('button:has-text("edit_off")').click();
    await scrollGrid(page, { left: 400 });
    const source = cell(page, 0, "core_description");
    await expect(source).toHaveText(SOURCE_TEXT);

    await expect(fillHandle(page)).toBeHidden();
    await source.click();
    await expect(fillHandle(page)).toBeVisible();
    await expect.poll(() => handleOffset(page, source)).toBeLessThanOrEqual(2);

    // Both ways, before anything was ever filled; gone once the cell is.
    const at = await box(source);
    await scrollGrid(page, { top: 20, left: 440 });
    await expect.poll(async () => (await source.boundingBox())?.y).toBeCloseTo(at.y - 20, 0);
    await expect.poll(() => handleOffset(page, source)).toBeLessThanOrEqual(2);
    await scrollGrid(page, { top: 200 });
    await expect(fillHandle(page)).toBeHidden();
    await scrollGrid(page, { top: 0 });
    await expect(fillHandle(page)).toBeVisible();
    await expect.poll(() => handleOffset(page, source)).toBeLessThanOrEqual(2);

    const handle = await box(fillHandle(page));
    const target = await box(cell(page, 2, "core_description"));
    await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2);
    await page.mouse.down();
    await page.mouse.move(target.x + target.width / 2, target.y + target.height / 2, { steps: 8 });
    const outline = await box(page.locator(".tea-fill-marquee"));
    const top = (await box(source)).y;
    expect(Math.abs(outline.y - top)).toBeLessThanOrEqual(2);
    expect(Math.abs(outline.y + outline.height - (target.y + target.height))).toBeLessThanOrEqual(2);
    await page.mouse.up();

    await page.getByRole("dialog").getByRole("button", { name: /Fill 2 rows/ }).click();
    await expect(page.getByRole("dialog")).toBeHidden();
    await expect(cell(page, 2, "core_description")).toHaveText(SOURCE_TEXT);
    for (const id of ids) {
      const res = await page.request.get(`/api/v1/cards/${id}`);
      expect(((await res.json()) as { description: string }).description).toBe(SOURCE_TEXT);
    }
  });

  test("a column filter opens with the caret in its value box, and typing filters", async ({ page }) => {
    await openGrid(page);
    await header(page, "core_name").locator(".ag-header-cell-filter-button").click();
    const value = page.locator(".ag-popup .ag-filter input[type=text]").first();
    await expect(value).toBeFocused();
    await page.keyboard.type(`${STAMP} b`);
    await expect(page.locator('.ag-row .ag-cell[col-id="core_name"]')).toHaveCount(1);
    await expect(cell(page, 0, "core_name")).toContainText(NAMES[1]);
  });

  test("the cell menu filters the column by the value it was opened on", async ({ page }) => {
    await openGrid(page);
    await cell(page, 2, "core_name").click({ button: "right" });
    await page.getByRole("menuitem", { name: /Show matching/ }).click();
    await expect(page.locator('.ag-row .ag-cell[col-id="core_name"]')).toHaveCount(1);
    await expect(cell(page, 0, "core_name")).toContainText(NAMES[2]);
  });
});
