import { beforeEach, describe, expect, it, vi } from "vitest";

const pdfjs = vi.hoisted(() => ({
  version: "9.9.9",
  GlobalWorkerOptions: { workerSrc: "" },
  getDocument: vi.fn(),
}));
// The legacy build: the default one needs functions only the newest browsers have.
vi.mock("pdfjs-dist/legacy/build/pdf.mjs", () => pdfjs);
vi.mock("pdfjs-dist/legacy/build/pdf.worker.min.mjs?worker&url", () => ({
  default: "/assets/pdf.worker.js",
}));

import { openPdf, pdfAssetBase } from "./pdfjs";

function fakeDocument(renderPromise: Promise<void> = Promise.resolve()) {
  const renderTask = { promise: renderPromise, cancel: vi.fn() };
  const page = {
    getViewport: vi.fn(({ scale }: { scale: number }) => ({
      width: 600.6 * scale,
      height: 800.4 * scale,
      scale,
    })),
    render: vi.fn(() => renderTask),
  };
  const doc = { numPages: 7, getPage: vi.fn(async () => page) };
  const task = { promise: Promise.resolve(doc), destroy: vi.fn(async () => {}) };
  pdfjs.getDocument.mockReturnValue(task);
  return { doc, page, renderTask, task };
}

beforeEach(() => {
  pdfjs.getDocument.mockReset();
  pdfjs.GlobalWorkerOptions.workerSrc = "";
  Object.defineProperty(window, "devicePixelRatio", { value: 1, configurable: true });
});

describe("pdfAssetBase", () => {
  it("is a same-origin path that carries the pdf.js version", () => {
    expect(pdfAssetBase("6.5.438")).toBe("/pdfjs/6.5.438/");
  });
});

describe("openPdf", () => {
  it("configures pdf.js to stay inside the app's Content-Security-Policy", async () => {
    fakeDocument();
    const data = new ArrayBuffer(8);
    await openPdf(data);
    // A bundled same-origin worker, never a blob: one.
    expect(pdfjs.GlobalWorkerOptions.workerSrc).toBe("/assets/pdf.worker.js");
    expect(pdfjs.getDocument).toHaveBeenCalledTimes(1);
    expect(pdfjs.getDocument).toHaveBeenCalledWith({
      data,
      cMapUrl: "/pdfjs/9.9.9/cmaps/",
      standardFontDataUrl: "/pdfjs/9.9.9/standard_fonts/",
      wasmUrl: "/pdfjs/9.9.9/wasm/",
      // No WebAssembly: the policy has no 'wasm-unsafe-eval'.
      useWasm: false,
      disableWorkerRendering: true,
    });
  });

  it("reports the page count and a page's size at 100%", async () => {
    const { doc, page } = fakeDocument();
    const pdf = await openPdf(new ArrayBuffer(1));
    expect(pdf.pageCount).toBe(7);
    const first = await pdf.page(3);
    expect(doc.getPage).toHaveBeenCalledWith(3);
    expect(page.getViewport).toHaveBeenCalledWith({ scale: 1 });
    expect(first.width).toBe(600.6);
    expect(first.height).toBe(800.4);
  });

  it("sizes the canvas for the scale and draws the page into it", async () => {
    const { page } = fakeDocument();
    const pdf = await openPdf(new ArrayBuffer(1));
    const canvas = document.createElement("canvas");
    const render = (await pdf.page(1)).render(canvas, 2);
    expect(canvas.width).toBe(1201);
    expect(canvas.height).toBe(1600);
    expect(page.render).toHaveBeenCalledWith({
      canvas,
      viewport: expect.objectContaining({ scale: 2 }),
    });
    await expect(render.promise).resolves.toBeUndefined();
  });

  it("draws sharper on a high-density screen, up to twice the size", async () => {
    const { page } = fakeDocument();
    const pdf = await openPdf(new ArrayBuffer(1));
    const canvas = document.createElement("canvas");
    const first = await pdf.page(1);

    Object.defineProperty(window, "devicePixelRatio", { value: 2, configurable: true });
    first.render(canvas, 1);
    expect(page.getViewport).toHaveBeenLastCalledWith({ scale: 2 });
    expect(canvas.width).toBe(1201);

    Object.defineProperty(window, "devicePixelRatio", { value: 3, configurable: true });
    first.render(canvas, 1);
    expect(page.getViewport).toHaveBeenLastCalledWith({ scale: 2 });

    Object.defineProperty(window, "devicePixelRatio", { value: 1.5, configurable: true });
    first.render(canvas, 1);
    expect(page.getViewport).toHaveBeenLastCalledWith({ scale: 1.5 });
  });

  it("draws a very large page with fewer canvas pixels rather than none", async () => {
    const { page } = fakeDocument();
    const pdf = await openPdf(new ArrayBuffer(1));
    const canvas = document.createElement("canvas");
    Object.defineProperty(window, "devicePixelRatio", { value: 2, configurable: true });
    // 600.6 x 800.4 at 1000%: 6006 x 8004 CSS pixels, 192 million canvas pixels at 2x.
    (await pdf.page(1)).render(canvas, 10);
    const { scale } = page.getViewport.mock.calls.at(-1)![0];
    expect(scale).toBeLessThan(10);
    expect(scale).toBeCloseTo(5.769, 3);
    expect(canvas.width * canvas.height).toBeLessThanOrEqual(16_000_000);
    expect(canvas.width * canvas.height).toBeGreaterThan(15_900_000);
  });

  it("treats a missing pixel ratio as 1", async () => {
    const { page } = fakeDocument();
    const pdf = await openPdf(new ArrayBuffer(1));
    Object.defineProperty(window, "devicePixelRatio", { value: undefined, configurable: true });
    (await pdf.page(1)).render(document.createElement("canvas"), 1.25);
    expect(page.getViewport).toHaveBeenLastCalledWith({ scale: 1.25 });
  });

  it("cancels a render, and a cancelled render settles quietly", async () => {
    const cancelled = Object.assign(new Error("cancelled"), {
      name: "RenderingCancelledException",
    });
    const { renderTask } = fakeDocument(Promise.reject(cancelled));
    const pdf = await openPdf(new ArrayBuffer(1));
    const render = (await pdf.page(1)).render(document.createElement("canvas"), 1);
    render.cancel();
    expect(renderTask.cancel).toHaveBeenCalledTimes(1);
    await expect(render.promise).resolves.toBeUndefined();
  });

  it("passes a real render failure on", async () => {
    fakeDocument(Promise.reject(new Error("corrupt page")));
    const pdf = await openPdf(new ArrayBuffer(1));
    const render = (await pdf.page(1)).render(document.createElement("canvas"), 1);
    await expect(render.promise).rejects.toThrow("corrupt page");
  });

  it("passes on a failure that is not an Error object", async () => {
    fakeDocument(Promise.reject(null));
    const pdf = await openPdf(new ArrayBuffer(1));
    const render = (await pdf.page(1)).render(document.createElement("canvas"), 1);
    await expect(render.promise).rejects.toBeNull();
  });

  it("rejects when the document cannot be opened", async () => {
    pdfjs.getDocument.mockReturnValue({
      promise: Promise.reject(new Error("Invalid PDF structure.")),
      destroy: vi.fn(),
    });
    await expect(openPdf(new ArrayBuffer(1))).rejects.toThrow("Invalid PDF structure.");
  });

  it("frees the document and its worker on close", async () => {
    const { task } = fakeDocument();
    const pdf = await openPdf(new ArrayBuffer(1));
    expect(task.destroy).not.toHaveBeenCalled();
    pdf.close();
    expect(task.destroy).toHaveBeenCalledTimes(1);
  });
});
