/**
 * A plain grid cell cut short by a narrow column shows its full text on hover
 * (#1514). jsdom measures no text, so only a browser can prove the delegate's
 * rule (`cellHoverTitle.ts`, installed on every grid by `useColumnFreeze`):
 * the value element really is wider than its column, and the native `title`
 * is set from it.
 *
 * The Users grid's Email column has no renderer, so it is a plain cell. A user
 * with an email too long for the column is created through the API and
 * deleted in `afterAll`.
 */
import { BASE_URL, STORAGE_STATE, expect, gotoApp, test } from "./fixtures";

const EMAIL = `e2e.hover-title.a-very-long-mailbox-name-${Date.now()}@nexatech-industries.example`;

test.describe("plain cell hover text", () => {
  let userId: string | null = null;

  test.beforeAll(async ({ playwright }) => {
    const api = await playwright.request.newContext({ baseURL: BASE_URL, storageState: STORAGE_STATE });
    const res = await api.post("/api/v1/users", {
      data: { email: EMAIL, display_name: "Hover Title", role: "viewer", send_email: false },
    });
    expect(res.ok(), `POST /users answered ${res.status()}`).toBeTruthy();
    userId = (await res.json()).id;
    await api.dispose();
  });

  test.afterAll(async ({ playwright }) => {
    if (!userId) return;
    const api = await playwright.request.newContext({ baseURL: BASE_URL, storageState: STORAGE_STATE });
    await api.delete(`/api/v1/users/${userId}`);
    await api.dispose();
  });

  test("a narrowed plain column shows its full text on hover", async ({ page }) => {
    await gotoApp(page, "/admin/users");
    const cell = page.locator('.ag-cell[col-id="email"]', { hasText: EMAIL });
    await expect(cell).toBeVisible();

    // Narrow the column by dragging its header's resize edge (it stops at its minWidth).
    const edge = page.locator('.ag-header-cell[col-id="email"] .ag-header-cell-resize');
    const box = await edge.boundingBox();
    expect(box).not.toBeNull();
    await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2);
    await page.mouse.down();
    await page.mouse.move(box!.x - 600, box!.y + box!.height / 2, { steps: 10 });
    await page.mouse.up();

    // The value element is the cell itself, or AG Grid's span inside a cell wrapper.
    const value = cell.locator("xpath=self::*[contains(@class,'ag-cell-value')] | .//*[contains(@class,'ag-cell-value')]").first();
    await expect
      .poll(() => value.evaluate((el) => el.scrollWidth > el.clientWidth))
      .toBe(true);
    await cell.hover();
    await expect(value).toHaveAttribute("title", EMAIL);
  });
});
