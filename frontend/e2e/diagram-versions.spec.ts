/**
 * Version history of a free-draw diagram (discussion #1526), on the real
 * DrawIO: two saves of a two-page diagram, then the first save restored from
 * the editor's More menu. The restore must bring back every page and the
 * first save's content, record itself as a new version, and leave the editor
 * showing the restored file.
 *
 * The spec works on its own diagram, created through the API and deleted in
 * `afterAll`.
 */
import { request, type APIRequestContext, type Frame, type Page } from "@playwright/test";

import { drawio, expect, gotoApp, test, waitForDrawio, BASE_URL, STORAGE_STATE } from "./fixtures";
import { t } from "./i18n";

const TWO_PAGE_XML =
  '<mxfile host="Embed"><diagram id="e2e-v-page-1" name="Page-1"><mxGraphModel><root>' +
  '<mxCell id="0"/><mxCell id="1" parent="0"/>' +
  '<mxCell id="first-shape" value="On page one" style="rounded=1;" vertex="1" parent="1">' +
  '<mxGeometry x="40" y="40" width="120" height="60" as="geometry"/></mxCell>' +
  '</root></mxGraphModel></diagram><diagram id="e2e-v-page-2" name="Page-2"><mxGraphModel><root>' +
  '<mxCell id="0"/><mxCell id="1" parent="0"/>' +
  '<mxCell id="second-shape" value="On page two" style="ellipse;" vertex="1" parent="1">' +
  '<mxGeometry x="200" y="120" width="120" height="60" as="geometry"/></mxCell>' +
  '</root></mxGraphModel></diagram></mxfile>';

interface VersionRow {
  id: string;
  version_no: number;
  kind: string;
  restored_from: number | null;
  page_count: number;
  is_current: boolean;
}

function pageNames(xml: string): string[] {
  return [...xml.matchAll(/<diagram\b[^>]*\bname="([^"]*)"/g)].map((m) => m[1]);
}

async function withApi<T>(fn: (api: APIRequestContext) => Promise<T>): Promise<T> {
  const api = await request.newContext({ baseURL: BASE_URL, storageState: STORAGE_STATE });
  try {
    return await fn(api);
  } finally {
    await api.dispose();
  }
}

function storedXml(id: string): Promise<string> {
  return withApi(async (api) => {
    const res = await api.get(`/api/v1/diagrams/${id}`);
    expect(res.ok()).toBeTruthy();
    return ((await res.json()) as { data?: { xml?: string } }).data?.xml ?? "";
  });
}

function versions(id: string): Promise<VersionRow[]> {
  return withApi(async (api) => {
    const res = await api.get(`/api/v1/diagrams/${id}/versions`);
    expect(res.ok(), `GET versions answered ${res.status()}`).toBeTruthy();
    return (await res.json()) as VersionRow[];
  });
}

/** Adds a labelled shape to the page on screen, the way a user's edit does. */
async function addShape(frame: Frame, label: string): Promise<void> {
  await frame.evaluate((value) => {
    type Graph = {
      getModel: () => { beginUpdate: () => void; endUpdate: () => void };
      getDefaultParent: () => unknown;
      insertVertex: (p: unknown, id: null, v: string, x: number, y: number, w: number, h: number) => unknown;
    };
    const graph = (window as unknown as { __turboGraph: Graph }).__turboGraph;
    const model = graph.getModel();
    model.beginUpdate();
    try {
      graph.insertVertex(graph.getDefaultParent(), null, value, 300, 300, 120, 60);
    } finally {
      model.endUpdate();
    }
  }, label);
}

/** DrawIO's Save that keeps the editor open (Ctrl+S is Save & Exit here). */
async function save(page: Page, diagramId: string): Promise<void> {
  const saved = page.waitForResponse(
    (r) => r.url().includes(`/api/v1/diagrams/${diagramId}`) && r.request().method() === "PATCH",
    { timeout: 30_000 },
  );
  const container = drawio(page).locator(".geDiagramContainer");
  const box = await container.boundingBox();
  if (!box) throw new Error("no canvas box");
  await container.click({ position: { x: box.width - 40, y: box.height - 40 } });
  await page.keyboard.press("Control+Shift+S");
  expect((await saved).ok()).toBeTruthy();
}

test.describe("diagram version history", () => {
  const created: string[] = [];

  test.beforeEach(({ page }) => {
    page.on("dialog", (dialog) => dialog.accept().catch(() => {}));
  });

  test.afterAll(async () => {
    await withApi(async (api) => {
      for (const id of created) await api.delete(`/api/v1/diagrams/${id}`);
    });
  });

  test("restoring the first save brings back both pages and its content, as a new version", async ({ page }) => {
    const id = await withApi(async (api) => {
      const res = await api.post("/api/v1/diagrams", {
        data: { name: `E2E versions ${Date.now()}`, data: { xml: TWO_PAGE_XML } },
      });
      expect(res.ok(), `POST /diagrams answered ${res.status()}`).toBeTruthy();
      return ((await res.json()) as { id: string }).id;
    });
    created.push(id);

    await gotoApp(page, `/diagrams/${id}/edit`);
    const frame = await waitForDrawio(page);
    await addShape(frame, "First save");
    await save(page, id);
    await addShape(frame, "Second save");
    await save(page, id);

    // The canvas from before version history, then the two saves.
    const before = await versions(id);
    expect(before.map((v) => [v.version_no, v.kind])).toEqual([
      [3, "save"],
      [2, "save"],
      [1, "baseline"],
    ]);
    expect(before.every((v) => v.page_count === 2)).toBeTruthy();
    expect(await storedXml(id)).toContain("Second save");

    // Version history from the editor's More menu.
    await page.getByRole("button", { name: t("diagrams:editor.toolbar.moreActions") }).click();
    await page.getByRole("menuitem", { name: new RegExp(t("diagrams:versions.open")) }).click();
    const dialog = page.getByRole("dialog", { name: t("diagrams:versions.title") });
    const firstSave = dialog.getByTestId("diagram-version-2");
    await expect(firstSave).toBeVisible();
    await expect(dialog.getByTestId("diagram-version-3")).toContainText(t("diagrams:versions.current"));

    const restored = page.waitForResponse(
      (r) => r.url().includes(`/api/v1/diagrams/${id}/versions/`) && r.request().method() === "POST",
    );
    await firstSave.getByRole("button", { name: new RegExp(`${t("diagrams:versions.restore")}$`) }).click();
    const confirm = page.getByRole("dialog", { name: t("diagrams:versions.confirmTitle", { version: 2 }) });
    await expect(confirm).toContainText(t("diagrams:versions.confirmBody"));
    await confirm
      .getByRole("button", { name: new RegExp(`${t("diagrams:versions.confirmRestore")}$`) })
      .click();
    expect((await restored).ok()).toBeTruthy();

    // The editor reloads through its normal load path and says so.
    await expect(page.getByText(t("diagrams:versions.restored", { version: 2 }))).toBeVisible();
    const reloaded = await waitForDrawio(page);
    await expect
      .poll(() =>
        reloaded.evaluate(() => {
          const graph = (window as unknown as { __turboGraph: { getModel: () => { cells: Record<string, { value?: unknown }> } } })
            .__turboGraph;
          return Object.values(graph.getModel().cells).map((c) => String(c.value ?? ""));
        }),
      )
      .toContain("First save");
    await expect(page.getByRole("button", { name: t("diagrams:editor.restore.accept") })).toHaveCount(0);

    const stored = await storedXml(id);
    expect(pageNames(stored), "both pages are back").toEqual(["Page-1", "Page-2"]);
    expect(stored).toContain("On page two");
    expect(stored).toContain("First save");
    expect(stored).not.toContain("Second save");

    const after = await versions(id);
    expect(after.map((v) => [v.version_no, v.kind, v.restored_from, v.is_current])).toEqual([
      [4, "restore", 2, true],
      [3, "save", null, false],
      [2, "save", null, false],
      [1, "baseline", null, false],
    ]);
  });
});
