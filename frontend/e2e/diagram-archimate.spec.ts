/**
 * ArchiMate® notation in the DrawIO diagram editor and viewer, against the
 * DrawIO release the image ships. jsdom cannot tell a registered ArchiMate 4
 * stencil from DrawIO's silent rectangle fallback, so this is the guard for
 * the stencil tokens in `lib/archimate.ts` — and for any future DrawIO bump:
 *
 * - every element style the card-cell builder emits (synced and pending) is
 *   drawn as the registered `mxgraph.archimate4.*` shape in the editor, which
 *   opens an ArchiMate diagram with the `archimate4` library added, and in the
 *   read-only lightbox viewer;
 * - "Apply ArchiMate notation" redraws a standard diagram's cards as stencils;
 * - the dependency view's "Create diagram → ArchiMate notation" opens a
 *   diagram whose cards are stencils and whose mapped lines carry their
 *   relationship record.
 *
 * The sweep draws plain vertices (no card attributes) so the canvas dedup and
 * the inventory check leave them alone; the apply spec uses a copy of the demo
 * landscape. `afterAll` deletes both diagrams.
 */
import path from "node:path";

import type { Frame, Page } from "@playwright/test";
// The card-cell builder cannot be imported into Node directly — `lib/color.ts`
// reaches a MUI directory import Node's ESM loader refuses — so the spec bundles
// the real builder with Vite's build API and runs it in the browser, never a
// copy of its output.
import { build, type Rollup } from "vite";

import { BASE_URL, E2E_DIR, STORAGE_STATE, drawio, expect, gotoApp, readCanvas, test, waitForDrawio } from "./fixtures";
import { t } from "./i18n";

test.describe.configure({ mode: "serial" });

interface ElementStyle {
  id: string;
  synced: string;
  pending: string;
}

/** Builds, in the page, the synced and pending style of every element exactly as the card-cell builder writes them. */
const STYLE_PROBE = `
import { buildCardCellData, insertPendingCard } from "@/features/diagrams/drawio-shapes";
import { archimateCellLook } from "@/features/diagrams/notation";
import { ARCHIMATE_ELEMENT_IDS } from "@/lib/archimate";

window.__e2eArchimateStyles = ARCHIMATE_ELEMENT_IDS.map((id) => {
  const archimate = archimateCellLook(id);
  const synced = buildCardCellData({ cardId: "e2e-0000", cardType: "T", name: id, color: "#0f7eb5", archimate, x: 0, y: 0 }).style;
  let pending = "";
  // insertPendingCard is the only public door to the pending style: hand it a
  // stand-in graph that records the style it inserts with.
  const iframe = {
    contentWindow: {
      __turboGraph: {
        getModel: () => ({ beginUpdate() {}, endUpdate() {} }),
        getDefaultParent: () => null,
        insertVertex: (...args) => { pending = args[7]; },
      },
      mxUtils: { createXmlDocument: () => document.implementation.createDocument(null, null, null) },
    },
  };
  insertPendingCard(iframe, { tempId: "pending-e2e", type: "T", name: id, color: "#0f7eb5", archimate, x: 0, y: 0 });
  return { id, synced, pending };
});
`;

async function elementStyles(page: Page): Promise<ElementStyle[]> {
  const root = path.join(E2E_DIR, "..");
  const probeId = "\0e2e-style-probe.js";
  const out = (await build({
    root,
    configFile: false,
    logLevel: "silent",
    resolve: { alias: { "@": path.join(root, "src") } },
    // MUI reads process.env.NODE_ENV, which nothing defines in a page; "development"
    // is what esbuild's unminified browser bundling defined here before.
    define: { "process.env.NODE_ENV": JSON.stringify("development") },
    plugins: [{ name: "e2e-style-probe", resolveId: (id) => (id === probeId ? id : null), load: (id) => (id === probeId ? STYLE_PROBE : null) }],
    build: {
      write: false,
      minify: false,
      copyPublicDir: false,
      rollupOptions: { input: probeId, output: { format: "iife", name: "e2eStyleProbe" } },
    },
  })) as Rollup.RollupOutput;
  const chunk = out.output.find((o): o is Rollup.OutputChunk => o.type === "chunk" && o.isEntry);
  await page.addScriptTag({ content: chunk!.code });
  const styles = await page.evaluate(() => (window as unknown as { __e2eArchimateStyles: ElementStyle[] }).__e2eArchimateStyles);
  expect(styles.length, "every element in lib/archimate.ts").toBeGreaterThan(50);
  return styles;
}

function sweepXml(styles: ElementStyle[]): string {
  const esc = (v: string) => v.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
  const cells = styles
    .flatMap((s, i) => {
      const x = (i % 8) * 230;
      const y = Math.floor(i / 8) * 90;
      return [
        `<mxCell id="s-${s.id}" value="${esc(s.id)}" style="${esc(s.synced)}" vertex="1" parent="1"><mxGeometry x="${x}" y="${y}" width="210" height="60" as="geometry"/></mxCell>`,
        `<mxCell id="p-${s.id}" value="${esc(s.id)}" style="${esc(s.pending)}" vertex="1" parent="1"><mxGeometry x="${x}" y="${900 + y}" width="210" height="60" as="geometry"/></mxCell>`,
      ];
    })
    .join("");
  return `<mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/>${cells}</root></mxGraphModel>`;
}

/**
 * For each cell: is it drawn by the shape registered under its `shape=` name
 * (not DrawIO's rectangle fallback, which an unknown name silently gets), with
 * more than one drawn primitive (the box plus the element's corner icon)?
 */
async function stencilReport(frame: Frame, cellIds: string[], graphExpr: "__turboGraph" | "__e2eLightbox") {
  return frame.evaluate(
    ({ ids, key }) => {
      type Shape = { constructor: unknown; node?: Element };
      type Graph = {
        getModel: () => { getCell: (id: string) => unknown };
        view: { getState: (c: unknown) => { shape?: Shape } | null };
        getCellStyle: (c: unknown) => { shape?: string };
        refresh: () => void;
      };
      const w = window as unknown as Record<string, unknown> & {
        mxCellRenderer: { defaultShapes: Record<string, unknown> };
        mxRectangleShape: unknown;
      };
      const graph = w[key] as Graph;
      graph.refresh();
      return ids.map((id) => {
        const cell = graph.getModel().getCell(id);
        if (!cell) return { id, ok: false, why: "missing" };
        const name = graph.getCellStyle(cell).shape ?? "";
        const shape = graph.view.getState(cell)?.shape;
        const registered = w.mxCellRenderer.defaultShapes[name];
        const prims = shape?.node?.querySelectorAll("path,rect,ellipse,polygon,polyline,line").length ?? 0;
        const ok =
          name.startsWith("mxgraph.archimate4.") &&
          !!registered &&
          shape?.constructor === registered &&
          shape?.constructor !== w.mxRectangleShape &&
          prims > 1;
        return { id, ok, why: ok ? "" : `${name}: registered=${!!registered} prims=${prims}` };
      });
    },
    { ids: cellIds, key: graphExpr },
  );
}

/**
 * The editor's overlays (expand chevron, collapse sign, resync "!") on the
 * given cells: how many there are, and which sit over the top-right 24×24 px
 * of their cell, where an ArchiMate stencil draws its element icon.
 */
async function overlaysOverCorner(frame: Frame, cellIds: string[]) {
  return frame.evaluate((ids) => {
    type Box = { x: number; y: number; width: number; height: number };
    type Graph = {
      getModel: () => { getCell: (id: string) => unknown };
      view: { scale: number; getState: (c: unknown) => (Box & { overlays?: { getValues: () => Array<{ bounds: Box }> } }) | null };
      refresh: () => void;
    };
    const graph = (window as unknown as { __turboGraph: Graph }).__turboGraph;
    graph.refresh();
    const corner = 24 * graph.view.scale;
    let count = 0;
    const over: string[] = [];
    for (const id of ids) {
      const state = graph.view.getState(graph.getModel().getCell(id));
      if (!state) continue;
      for (const { bounds: b } of state.overlays?.getValues() ?? []) {
        count += 1;
        const left = state.x + state.width - corner;
        const hits = b.x < state.x + state.width && b.x + b.width > left && b.y < state.y + corner && b.y + b.height > state.y;
        if (hits) over.push(id);
      }
    }
    return { count, over };
  }, cellIds);
}

/** The lightbox viewer's frame with its graph on `window.__e2eLightbox`. */
async function lightboxFrame(page: Page): Promise<Frame> {
  const locator = page.locator(`iframe[title="${t("diagrams:viewer.title")}"]`);
  await expect(locator).toBeVisible({ timeout: 60_000 });
  const frame = await (await locator.elementHandle())?.contentFrame();
  if (!frame) throw new Error("the viewer iframe has no content frame");
  await frame.locator(".geDiagramContainer").waitFor({ state: "visible", timeout: 60_000 });
  await expect
    .poll(
      () =>
        frame.evaluate(
          () =>
            new Promise<boolean>((resolve) => {
              const w = window as unknown as {
                Draw?: { loadPlugin: (cb: (ui: { editor: { graph: unknown } }) => void) => void };
                __e2eLightbox?: unknown;
              };
              if (w.__e2eLightbox) return resolve(true);
              if (!w.Draw?.loadPlugin) return resolve(false);
              w.Draw.loadPlugin((ui) => {
                w.__e2eLightbox = ui.editor.graph;
                resolve(true);
              });
            }),
        ),
      { timeout: 60_000 },
    )
    .toBe(true);
  return frame;
}

test.describe("diagram ArchiMate notation", () => {
  const created: string[] = [];

  test.beforeEach(({ page }) => {
    page.on("dialog", (dialog) => dialog.accept().catch(() => {}));
  });

  test.afterAll(async ({ playwright }) => {
    const api = await playwright.request.newContext({ baseURL: BASE_URL, storageState: STORAGE_STATE });
    for (const id of created) await api.delete(`/api/v1/diagrams/${id}`);
    await api.dispose();
  });

  test("draws every ArchiMate element as its registered ArchiMate 4 shape in the editor and the viewer", async ({
    page,
    playwright,
  }) => {
    await gotoApp(page, "/diagrams");
    const styles = await elementStyles(page);
    const ids = styles.flatMap((s) => [`s-${s.id}`, `p-${s.id}`]);
    const api = await playwright.request.newContext({ baseURL: BASE_URL, storageState: STORAGE_STATE });
    const res = await api.post("/api/v1/diagrams", {
      data: { name: `E2E ArchiMate ${Date.now()}`, data: { xml: sweepXml(styles), notation: "archimate" } },
    });
    expect(res.ok(), `POST /diagrams answered ${res.status()}`).toBeTruthy();
    const id = ((await res.json()) as { id: string }).id;
    created.push(id);
    await api.dispose();

    await gotoApp(page, `/diagrams/${id}/edit`);
    const editorSrc = await page.locator(`iframe[title="${t("diagrams:editor.title")}"]`).getAttribute("src");
    expect(new URLSearchParams(editorSrc!.split("?")[1]).get("libs")?.split(";")).toContain("archimate4");
    const frame = await waitForDrawio(page);
    await expect
      .poll(async () => (await stencilReport(frame, ids, "__turboGraph")).filter((r) => !r.ok), { timeout: 30_000 })
      .toEqual([]);

    await gotoApp(page, `/diagrams/${id}`);
    const viewer = await lightboxFrame(page);
    await expect
      .poll(async () => (await stencilReport(viewer, ids, "__e2eLightbox")).filter((r) => !r.ok), { timeout: 30_000 })
      .toEqual([]);
  });

  test("Apply ArchiMate notation redraws a standard diagram's cards as stencils", async ({ page, demo, playwright }) => {
    const api = await playwright.request.newContext({ baseURL: BASE_URL, storageState: STORAGE_STATE });
    const original = (await (await api.get(`/api/v1/diagrams/${demo.landscapeDiagramId}`)).json()) as {
      data: { xml: string };
    };
    const res = await api.post("/api/v1/diagrams", {
      data: { name: `E2E ArchiMate apply ${Date.now()}`, data: { xml: original.data.xml } },
    });
    expect(res.ok(), `POST /diagrams answered ${res.status()}`).toBeTruthy();
    const id = ((await res.json()) as { id: string }).id;
    created.push(id);
    await api.dispose();

    await gotoApp(page, `/diagrams/${id}/edit`);
    const frame = await waitForDrawio(page);
    await expect.poll(async () => (await readCanvas(frame)).cards.length).toBeGreaterThan(0);
    const cellIds = (await readCanvas(frame)).cards.map((c) => c.cellId);

    await page.getByRole("button", { name: t("diagrams:editor.toolbar.moreActions") }).click();
    await page.getByRole("menuitem", { name: t("diagrams:editor.notation.applyArchimate") }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("button", { name: t("diagrams:editor.notation.confirm") }).click();

    // The demo landscape's Applications map to Application Component.
    await expect
      .poll(async () => (await stencilReport(frame, cellIds, "__turboGraph")).filter((r) => !r.ok), { timeout: 30_000 })
      .toEqual([]);
    // The expand overlays moved off the stencil's corner icon.
    await expect.poll(async () => (await overlaysOverCorner(frame, cellIds)).over, { timeout: 30_000 }).toEqual([]);
    expect((await overlaysOverCorner(frame, cellIds)).count).toBeGreaterThan(0);

    // The notation is saved with the diagram.
    const saved = page.waitForResponse(
      (r) => r.url().includes(`/api/v1/diagrams/${id}`) && r.request().method() === "PATCH",
      { timeout: 30_000 },
    );
    const box = await drawio(page).locator(".geDiagramContainer").boundingBox();
    if (!box) throw new Error("no canvas box");
    await drawio(page).locator(".geDiagramContainer").click({ position: { x: box.width - 40, y: box.height - 40 } });
    await page.keyboard.press("Control+s");
    const body = JSON.parse((await saved).request().postData() ?? "{}") as { data?: { notation?: string } };
    expect(body.data?.notation).toBe("archimate");
  });

  test("Create diagram from the dependency view in ArchiMate notation opens a diagram of stencils and relationships", async ({
    page,
    demo,
  }) => {
    await gotoApp(page, `/reports/dependencies?center=${demo.sapId}`);
    await expect(page.locator(`.react-flow__node[data-id="${demo.sapId}"]`)).toBeVisible();
    await expect.poll(() => page.locator(".react-flow__edge").count()).toBeGreaterThan(0);

    await page.getByRole("button", { name: t("reports:dependency.createDiagram") }).click();
    const menu = page.getByRole("menu");
    await expect(menu.getByRole("menuitem")).toHaveCount(2);
    await menu
      .getByRole("menuitem", { name: new RegExp(`${t("reports:dependency.createDiagramArchimate")}$`) })
      .click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByText(t("reports:dependency.createDiagramHintArchimate"))).toBeVisible();
    await dialog.getByLabel(t("reports:dependency.createDiagramNameLabel")).fill(`E2E LDV ArchiMate ${Date.now()}`);
    await dialog.getByRole("button", { name: t("reports:dependency.createDiagramSubmit"), exact: true }).click();

    await page.waitForURL(/\/diagrams\/[^/]+\/edit$/, { timeout: 30_000 });
    const id = new URL(page.url()).pathname.split("/")[2];
    created.push(id);
    // The editor opens it as an ArchiMate diagram: the ArchiMate 4 library is added.
    const editorSrc = await page.locator(`iframe[title="${t("diagrams:editor.title")}"]`).getAttribute("src");
    expect(new URLSearchParams(editorSrc!.split("?")[1]).get("libs")?.split(";")).toContain("archimate4");
    const frame = await waitForDrawio(page);
    await expect.poll(async () => (await readCanvas(frame)).cards.length).toBeGreaterThan(0);

    // Every card drawn as a stencil is the registered ArchiMate 4 shape, and
    // the demo's built-in types are mapped, so there are such cards.
    const stencilIds = await frame.evaluate(() => {
      type Cell = { id: string; edge?: boolean; style?: string; value?: { getAttribute?: (k: string) => string | null } };
      const graph = (window as unknown as { __turboGraph: { getModel: () => { cells: Record<string, Cell> } } })
        .__turboGraph;
      return Object.values(graph.getModel().cells)
        .filter((c) => !c.edge && c.value?.getAttribute?.("cardId") && (c.style ?? "").includes("shape=mxgraph.archimate4."))
        .map((c) => c.id);
    });
    expect(stencilIds.length).toBeGreaterThan(0);
    await expect
      .poll(async () => (await stencilReport(frame, stencilIds, "__turboGraph")).filter((r) => !r.ok), { timeout: 30_000 })
      .toEqual([]);

    // At least one relation line carries the relationship record and no verb.
    const recorded = await frame.evaluate(() => {
      type Cell = { edge?: boolean; style?: string; value?: { getAttribute?: (k: string) => string | null } };
      const graph = (window as unknown as { __turboGraph: { getModel: () => { cells: Record<string, Cell> } } })
        .__turboGraph;
      return Object.values(graph.getModel().cells)
        .filter((c) => c.edge && c.value?.getAttribute?.("relationType"))
        .map((c) => c.style ?? "")
        .filter((style) => /(^|;)turboArchimate=[a-z-]+/.test(style));
    });
    expect(recorded.length).toBeGreaterThan(0);
    for (const style of recorded) expect(style).toContain("noLabel=1");
  });
});
