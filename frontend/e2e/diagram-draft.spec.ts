/**
 * The DrawIO editor's local draft (discussion #1526): a diagram with several
 * pages keeps every page through the autosaved draft and its Restore offer.
 *
 * The editor writes `localStorage["turbo-ea-diagram-draft-<id>"]` every 5 s
 * and offers to restore it on the next open. It used to write the model of
 * the page on screen only, a bare `<mxGraphModel>`, and to write it again
 * after a save, so reopening a saved five-page diagram offered a one-page
 * "unsaved draft" and Restore + Save wrote it over the whole file.
 *
 * Each spec works on its own two-page diagram, created through the API and
 * deleted in `afterAll`.
 */
import { request, type APIRequestContext, type Frame, type Page } from "@playwright/test";

import { drawio, expect, gotoApp, test, waitForDrawio, BASE_URL, STORAGE_STATE } from "./fixtures";
import { t } from "./i18n";

/** What DrawIO's own save writes for a two-page diagram (uncompressed). */
const TWO_PAGE_XML =
  '<mxfile host="Embed"><diagram id="e2e-page-1" name="Page-1"><mxGraphModel><root>' +
  '<mxCell id="0"/><mxCell id="1" parent="0"/>' +
  '<mxCell id="first-shape" value="On page one" style="rounded=1;" vertex="1" parent="1">' +
  '<mxGeometry x="40" y="40" width="120" height="60" as="geometry"/></mxCell>' +
  '</root></mxGraphModel></diagram><diagram id="e2e-page-2" name="Page-2"><mxGraphModel><root>' +
  '<mxCell id="0"/><mxCell id="1" parent="0"/>' +
  '<mxCell id="second-shape" value="On page two" style="ellipse;" vertex="1" parent="1">' +
  '<mxGeometry x="200" y="120" width="120" height="60" as="geometry"/></mxCell>' +
  '</root></mxGraphModel></diagram></mxfile>';

const draftKey = (id: string) => `turbo-ea-diagram-draft-${id}`;

/** The `<diagram>` pages of a stored file, by name, in order. */
function pageNames(xml: string): string[] {
  return [...xml.matchAll(/<diagram\b[^>]*\bname="([^"]*)"/g)].map((m) => m[1]);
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

/**
 * DrawIO's own Save, which keeps the editor open: Ctrl+Shift+S, since the
 * editor runs DrawIO with `saveAndExit=1`, which binds Ctrl+S to Save & Exit.
 * Resolves with the XML the SPA PATCHed.
 */
async function saveWithShortcut(page: Page, diagramId: string): Promise<string> {
  const saved = page.waitForResponse(
    (r) => r.url().includes(`/api/v1/diagrams/${diagramId}`) && r.request().method() === "PATCH",
    { timeout: 30_000 },
  );
  const container = drawio(page).locator(".geDiagramContainer");
  const box = await container.boundingBox();
  if (!box) throw new Error("no canvas box");
  await container.click({ position: { x: box.width - 40, y: box.height - 40 } });
  await page.keyboard.press("Control+Shift+S");
  const response = await saved;
  expect(response.ok()).toBeTruthy();
  const body = JSON.parse(response.request().postData() ?? "{}") as { data?: { xml?: string } };
  return body.data?.xml ?? "";
}

/** The XML of the editor's local draft for a diagram, or null when there is none. */
async function readDraft(page: Page, diagramId: string): Promise<string | null> {
  const raw = await page.evaluate((key) => localStorage.getItem(key), draftKey(diagramId));
  return raw === null ? null : ((JSON.parse(raw) as { xml?: string }).xml ?? "");
}

async function withApi<T>(fn: (api: APIRequestContext) => Promise<T>): Promise<T> {
  const api = await request.newContext({ baseURL: BASE_URL, storageState: STORAGE_STATE });
  try {
    return await fn(api);
  } finally {
    await api.dispose();
  }
}

/** The diagram's XML as the server stores it. */
function storedXml(id: string): Promise<string> {
  return withApi(async (api) => {
    const res = await api.get(`/api/v1/diagrams/${id}`);
    expect(res.ok()).toBeTruthy();
    return ((await res.json()) as { data?: { xml?: string } }).data?.xml ?? "";
  });
}

/** Leaves the editor for the viewer and opens it again. */
async function reopen(page: Page, diagramId: string): Promise<Frame> {
  await gotoApp(page, `/diagrams/${diagramId}`);
  await gotoApp(page, `/diagrams/${diagramId}/edit`);
  return waitForDrawio(page);
}

test.describe("diagram editor local draft", () => {
  const created: string[] = [];

  test.beforeEach(({ page }) => {
    // The editor's beforeunload guard fires while a change is pending.
    page.on("dialog", (dialog) => dialog.accept().catch(() => {}));
  });

  test.afterAll(async () => {
    await withApi(async (api) => {
      for (const id of created) await api.delete(`/api/v1/diagrams/${id}`);
    });
  });

  async function createTwoPageDiagram(): Promise<string> {
    const id = await withApi(async (api) => {
      const res = await api.post("/api/v1/diagrams", {
        data: { name: `E2E two pages ${Date.now()}`, data: { xml: TWO_PAGE_XML } },
      });
      expect(res.ok(), `POST /diagrams answered ${res.status()}`).toBeTruthy();
      return ((await res.json()) as { id: string }).id;
    });
    created.push(id);
    return id;
  }

  test("a saved two-page diagram keeps both pages after a reopen, a restore offer and a save", async ({ page }) => {
    const id = await createTwoPageDiagram();

    // The page's clock, so the 5 s draft interval can be run through without
    // a sleep. It flows like the real one until `runFor` moves it on.
    await page.clock.install();
    await gotoApp(page, `/diagrams/${id}/edit`);
    let frame = await waitForDrawio(page);
    await addShape(frame, "First edit");
    const firstSave = await saveWithShortcut(page, id);
    expect(pageNames(firstSave)).toEqual(["Page-1", "Page-2"]);

    // Stay in the editor past the 5 s draft interval with nothing unsaved.
    await page.clock.runFor(6_500);
    // Nothing is unsaved, so there is nothing to draft. Soft: the pages
    // below are what the user loses when this goes wrong.
    expect.soft(await readDraft(page, id), "no draft after a save").toBeNull();

    frame = await reopen(page, id);
    const restore = page.getByRole("button", { name: t("diagrams:editor.restore.accept") });
    if (await restore.isVisible()) {
      await restore.click();
      await expect(restore).toBeHidden();
    }
    await addShape(frame, "Next morning");
    await saveWithShortcut(page, id);

    const stored = await storedXml(id);
    expect(pageNames(stored), "both pages are still stored").toEqual(["Page-1", "Page-2"]);
    expect(stored).toContain("On page two");
    expect(stored).toContain("Next morning");
  });

  test("an unsaved edit on a two-page diagram is restored with every page", async ({ page }) => {
    const id = await createTwoPageDiagram();

    await gotoApp(page, `/diagrams/${id}/edit`);
    const frame = await waitForDrawio(page);
    await addShape(frame, "Unsaved edit");
    // The draft is written on the editor's 5 s interval.
    await expect.poll(() => readDraft(page, id), { timeout: 15_000 }).not.toBeNull();
    const draft = (await readDraft(page, id)) ?? "";
    expect(pageNames(draft), "the draft holds every page").toEqual(["Page-1", "Page-2"]);
    expect(draft).toContain("Unsaved edit");

    await reopen(page, id);
    const restore = page.getByRole("button", { name: t("diagrams:editor.restore.accept") });
    await expect(restore).toBeVisible();
    await restore.click();
    await expect(restore).toBeHidden();
    await saveWithShortcut(page, id);

    const stored = await storedXml(id);
    expect(pageNames(stored), "the restored draft carried both pages").toEqual(["Page-1", "Page-2"]);
    expect(stored).toContain("On page two");
    expect(stored).toContain("Unsaved edit");
  });
});
