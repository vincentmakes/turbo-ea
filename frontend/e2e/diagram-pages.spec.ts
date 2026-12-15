/**
 * A multi-page DrawIO diagram: switching, duplicating, reordering and deleting
 * pages is not an edit of the cards and relations on them.
 *
 * The editor keeps side tables of the card cells and relation edges it knows
 * (`registeredCellIdsRef`, `edgeRelationMapRef`) and a 750 ms scan that
 * unlinks a card cell it does not know (a paste of a synced card) and reads a
 * known relation edge missing from the model as deleted. DrawIO's live model
 * holds the page on screen only, so the tables have to follow the page: they
 * used to be seeded once, from the first page, and every card on any other
 * page was unlinked into a grey stub the moment it was shown — and saved so.
 *
 * Each spec builds its own diagram through the API, from two real demo
 * relations (looked up by name, never confirmed for deletion), and deletes it
 * in `afterAll`.
 */
import { request, type APIRequestContext, type Frame, type Page } from "@playwright/test";

import { expect, findCard, gotoApp, readCanvas, test, waitForDrawio, BASE_URL, STORAGE_STATE } from "./fixtures";
import { t } from "./i18n";

interface Relation {
  id: string;
  type: string;
  source_id: string;
  target_id: string;
  source: { name: string; type: string };
  target: { name: string; type: string };
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

function cardCell(id: string, cardId: string, name: string, type: string, x: number, y: number): string {
  return (
    `<object label="${esc(name)}" cardId="${cardId}" cardType="${type}" id="${id}">` +
    `<mxCell style="rounded=1;whiteSpace=wrap;html=1;" vertex="1" parent="1">` +
    `<mxGeometry x="${x}" y="${y}" width="180" height="60" as="geometry"/></mxCell></object>`
  );
}

/** A synced relation edge, stamped the way the editor stamps one. */
function relationEdge(id: string, rel: Relation, source: string, target: string): string {
  return (
    `<object label="" relationId="${rel.id}" relationType="${rel.type}" id="${id}">` +
    `<mxCell style="edgeStyle=orthogonalEdgeStyle;endArrow=block;" edge="1" parent="1" source="${source}" target="${target}">` +
    `<mxGeometry relative="1" as="geometry"/></mxCell></object>`
  );
}

/** One page holding a relation's two cards and its synced edge; cell ids carry `prefix`. */
function relationPage(pageId: string, name: string, prefix: string, rel: Relation): string {
  return (
    `<diagram id="${pageId}" name="${name}"><mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/>` +
    cardCell(`${prefix}-src`, rel.source_id, rel.source.name, rel.source.type, 40, 40) +
    cardCell(`${prefix}-tgt`, rel.target_id, rel.target.name, rel.target.type, 360, 40) +
    relationEdge(`${prefix}-edge`, rel, `${prefix}-src`, `${prefix}-tgt`) +
    `</root></mxGraphModel></diagram>`
  );
}

async function withApi<T>(fn: (api: APIRequestContext) => Promise<T>): Promise<T> {
  const api = await request.newContext({ baseURL: BASE_URL, storageState: STORAGE_STATE });
  try {
    return await fn(api);
  } finally {
    await api.dispose();
  }
}

/** Shows the page with the given index, the way a click on its tab does. */
async function selectPage(frame: Frame, index: number): Promise<void> {
  await frame.evaluate((i) => {
    const ui = (window as unknown as { __turboUi: { pages: unknown[]; selectPage: (p: unknown) => void } }).__turboUi;
    ui.selectPage(ui.pages[i]);
  }, index);
}

/** The name of the page on screen. */
function currentPageName(frame: Frame): Promise<string> {
  return frame.evaluate(
    () => (window as unknown as { __turboUi: { currentPage: { getName: () => string } } }).__turboUi.currentPage.getName(),
  );
}

/** How many overlays (the expand chevron, the collapse button) each card cell on screen carries. */
function overlayCounts(frame: Frame): Promise<Record<string, number>> {
  return frame.evaluate(() => {
    type Cell = { id: string; edge?: boolean; value?: { getAttribute?: (k: string) => string | null } };
    const graph = (
      window as unknown as {
        __turboGraph: { getModel: () => { cells: Record<string, Cell> }; getCellOverlays: (c: Cell) => unknown[] | null };
      }
    ).__turboGraph;
    const out: Record<string, number> = {};
    for (const c of Object.values(graph.getModel().cells)) {
      if (!c.edge && c.value?.getAttribute?.("cardId")) out[c.id] = (graph.getCellOverlays(c) ?? []).length;
    }
    return out;
  });
}

/** Removes a cell from the page on screen, the way the Delete key does. */
async function deleteCell(frame: Frame, cellId: string): Promise<void> {
  await frame.evaluate((id) => {
    const graph = (
      window as unknown as {
        __turboGraph: { getModel: () => { getCell: (id: string) => unknown }; removeCells: (c: unknown[], e: boolean) => void };
      }
    ).__turboGraph;
    graph.removeCells([graph.getModel().getCell(id)], false);
  }, cellId);
}

/** The 750 ms side-table scan, run several times over without waiting for the wall clock. */
async function runScans(page: Page): Promise<void> {
  await page.clock.runFor(3_000);
}

test.describe("diagram editor pages", () => {
  const created: string[] = [];
  let relations: [Relation, Relation];

  test.beforeAll(async () => {
    relations = await withApi(async (api) => {
      const sapId = await findCard(api, "Application", "SAP S/4HANA");
      const res = await api.get(`/api/v1/relations?card_id=${sapId}`);
      expect(res.ok()).toBeTruthy();
      const rows = ((await res.json()) as Relation[]).filter((r) => r.type === "relAppToBC");
      expect(rows.length, "SAP S/4HANA supports at least two capabilities in the demo").toBeGreaterThanOrEqual(2);
      return [rows[0], rows[1]];
    });
  });

  test.beforeEach(async ({ page }) => {
    // The editor's beforeunload guard fires while a change is pending.
    page.on("dialog", (dialog) => dialog.accept().catch(() => {}));
    // The page's clock, so the editor's 750 ms scan can be run through
    // without a sleep. It flows like the real one until `runFor` moves it on.
    await page.clock.install();
  });

  test.afterAll(async () => {
    await withApi(async (api) => {
      for (const id of created) await api.delete(`/api/v1/diagrams/${id}`);
    });
  });

  async function openTwoPageDiagram(page: Page): Promise<{ id: string; frame: Frame }> {
    const [r1, r2] = relations;
    const xml =
      `<mxfile host="Embed">` + relationPage("pg-one", "One", "one", r1) + relationPage("pg-two", "Two", "two", r2) + `</mxfile>`;
    const id = await withApi(async (api) => {
      const res = await api.post("/api/v1/diagrams", { data: { name: `E2E pages ${Date.now()}`, data: { xml } } });
      expect(res.ok(), `POST /diagrams answered ${res.status()}`).toBeTruthy();
      return ((await res.json()) as { id: string }).id;
    });
    created.push(id);
    await gotoApp(page, `/diagrams/${id}/edit`);
    const frame = await waitForDrawio(page);
    await expect.poll(async () => (await readCanvas(frame)).cards.length).toBe(2);
    await runScans(page);
    return { id, frame };
  }

  const deletePrompt = (page: Page) => page.getByRole("dialog", { name: t("diagrams:editor.deleteRelation.title") });

  test("showing another page keeps its cards linked, decorated and saved linked", async ({ page }) => {
    const { id, frame } = await openTwoPageDiagram(page);
    const [r1, r2] = relations;

    await selectPage(frame, 1);
    expect(await currentPageName(frame)).toBe("Two");
    await runScans(page);

    const two = await readCanvas(frame);
    expect(two.cards, "the second page's cards are still linked").toEqual(
      expect.arrayContaining([
        expect.objectContaining({ cellId: "two-src", cardId: r2.source_id }),
        expect.objectContaining({ cellId: "two-tgt", cardId: r2.target_id }),
      ]),
    );
    expect(two.edges).toEqual([{ cellId: "two-edge", relationId: r2.id }]);
    await expect(deletePrompt(page)).toBeHidden();
    // The expand chevron is hung on the cards of the page now on screen.
    await expect.poll(() => overlayCounts(frame)).toEqual({ "two-src": 1, "two-tgt": 1 });

    // Saving while the second page is on screen stores both pages linked.
    const saved = page.waitForResponse(
      (r) => r.url().includes(`/api/v1/diagrams/${id}`) && r.request().method() === "PATCH",
      { timeout: 30_000 },
    );
    await frame.evaluate(() =>
      (window as unknown as { __turboUi: { actions: { get: (k: string) => { funct: () => void } } } }).__turboUi.actions
        .get("save")
        .funct(),
    );
    const body = JSON.parse((await saved).request().postData() ?? "{}") as { data?: { xml?: string } };
    const stored = body.data?.xml ?? "";
    for (const [cell, cardId] of [
      ["one-src", r1.source_id],
      ["one-tgt", r1.target_id],
      ["two-src", r2.source_id],
      ["two-tgt", r2.target_id],
    ]) {
      expect(stored, `${cell} is saved with its card`).toMatch(new RegExp(`<object[^>]*cardId="${cardId}"[^>]*id="${cell}"`));
    }

    // Back on the first page: linked, decorated, no prompt.
    await selectPage(frame, 0);
    await runScans(page);
    const one = await readCanvas(frame);
    expect(one.cards.map((c) => [c.cellId, c.cardId]).sort()).toEqual(
      [
        ["one-src", r1.source_id],
        ["one-tgt", r1.target_id],
      ].sort(),
    );
    expect(one.edges).toEqual([{ cellId: "one-edge", relationId: r1.id }]);
    await expect(deletePrompt(page)).toBeHidden();
    await expect.poll(() => overlayCounts(frame)).toEqual({ "one-src": 1, "one-tgt": 1 });
  });

  test("deleting a synced edge after a page switch still asks before deleting the relation", async ({ page }) => {
    const { frame } = await openTwoPageDiagram(page);

    await selectPage(frame, 1);
    await runScans(page);
    await deleteCell(frame, "two-edge");
    await runScans(page);
    await expect(deletePrompt(page)).toBeVisible();
    // Never confirmed: the relation is demo data other specs rely on.
    await deletePrompt(page).getByRole("button", { name: t("diagrams:editor.deleteRelation.no") }).click();
    await expect(deletePrompt(page)).toBeHidden();
    await expect.poll(async () => (await readCanvas(frame)).edges.map((e) => e.cellId)).toEqual(["two-edge"]);

    // And on the page the diagram opened on, after a round trip.
    await selectPage(frame, 0);
    await runScans(page);
    await expect(deletePrompt(page)).toBeHidden();
    await deleteCell(frame, "one-edge");
    await runScans(page);
    await expect(deletePrompt(page)).toBeVisible();
    await deletePrompt(page).getByRole("button", { name: t("diagrams:editor.deleteRelation.no") }).click();
    await expect.poll(async () => (await readCanvas(frame)).edges.map((e) => e.cellId)).toEqual(["one-edge"]);
  });

  test("duplicating, adding, reordering and deleting pages asks nothing and unlinks nothing", async ({ page }) => {
    const { frame } = await openTwoPageDiagram(page);
    const [r1] = relations;

    // Duplicate the first page: DrawIO shows the copy, whose cells have new ids.
    await frame.evaluate(() => {
      const ui = (window as unknown as { __turboUi: { pages: unknown[]; duplicatePage: (p: unknown, n: string) => void } })
        .__turboUi;
      ui.duplicatePage(ui.pages[0], "Copy");
    });
    expect(await currentPageName(frame)).toBe("Copy");
    await runScans(page);
    const copy = await readCanvas(frame);
    expect(copy.cards.map((c) => c.cardId).sort(), "the copy's cards are linked").toEqual(
      [r1.source_id, r1.target_id].sort(),
    );
    expect(copy.edges.map((e) => e.relationId)).toEqual([r1.id]);
    await expect(deletePrompt(page)).toBeHidden();

    // A new blank page, then move the first page to the end.
    await frame.evaluate(() =>
      (window as unknown as { __turboUi: { insertPage: () => void } }).__turboUi.insertPage(),
    );
    await runScans(page);
    await selectPage(frame, 0);
    await frame.evaluate(() => {
      const ui = (window as unknown as { __turboUi: { pages: unknown[]; movePage: (a: number, b: number) => void } }).__turboUi;
      ui.movePage(0, ui.pages.length - 1);
    });
    await runScans(page);
    await expect(deletePrompt(page)).toBeHidden();

    // Deleting a page that holds a synced edge removes it from the diagram
    // only, like deleting its cards: no prompt, the relation is untouched.
    await frame.evaluate(() => {
      const ui = (
        window as unknown as { __turboUi: { pages: { getId: () => string }[]; removePage: (p: unknown) => void } }
      ).__turboUi;
      ui.removePage(ui.pages.find((p) => p.getId() === "pg-one"));
    });
    await runScans(page);
    await expect(deletePrompt(page)).toBeHidden();
    const left = await withApi(async (api) => (await api.get(`/api/v1/relations?card_id=${r1.source_id}`)).json());
    expect((left as Relation[]).some((r) => r.id === r1.id), "the relation is still in the inventory").toBe(true);

    // Every page still on the diagram shows its cards linked.
    const pageCount = await frame.evaluate(
      () => (window as unknown as { __turboUi: { pages: unknown[] } }).__turboUi.pages.length,
    );
    for (let i = 0; i < pageCount; i++) {
      await selectPage(frame, i);
      await runScans(page);
      const canvas = await readCanvas(frame);
      const name = await currentPageName(frame);
      expect(
        canvas.cards.every((c) => c.cardId),
        `page "${name}" keeps its cards linked`,
      ).toBe(true);
      const stubs = await frame.evaluate(() => {
        type Cell = { vertex?: boolean; style?: string; value?: { getAttribute?: (k: string) => string | null } };
        const g = (window as unknown as { __turboGraph: { getModel: () => { cells: Record<string, Cell> } } })
          .__turboGraph;
        return Object.values(g.getModel().cells).filter(
          (c) => c.vertex && c.value?.getAttribute?.("cardName") && !c.value.getAttribute("cardId"),
        ).length;
      });
      expect(stubs, `page "${name}" has no unlinked stubs`).toBe(0);
    }
    await expect(deletePrompt(page)).toBeHidden();
  });
});
