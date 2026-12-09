/**
 * The one place pdf.js is loaded and configured.
 *
 * The app's Content-Security-Policy is `script-src 'self'` with no `blob:`,
 * no `'unsafe-eval'` and no `'wasm-unsafe-eval'`, and this file is what keeps
 * pdf.js inside it:
 *
 *  - the worker is a bundled same-origin file (`?worker&url` emits it as a
 *    hashed `.js` under `/assets/`), never a `blob:` worker;
 *  - `useWasm: false` sends JPEG 2000 and JBIG2 images to pdf.js' plain
 *    JavaScript decoders, loaded from the same origin, instead of compiling
 *    WebAssembly the policy would refuse;
 *  - the character maps, standard fonts and those decoders are copied into
 *    the build by the `pdfjsAssets` plugin in `vite.config.ts`, under a path
 *    that carries the pdf.js version, so nothing is fetched from elsewhere.
 *
 * Pages are drawn to a canvas only: no text layer, no annotation layer, and
 * the scripting sandbox is never loaded, so nothing in a PDF runs or links out.
 *
 * Both imports are pdf.js' `legacy` build. Its default build calls functions
 * only the newest browsers have (`Map.prototype.getOrInsertComputed`,
 * `Math.sumPrecise`, `Promise.try`) and carries no polyfill for them, so a
 * browser a year old would draw no page while the rest of the app works.
 */
import workerUrl from "pdfjs-dist/legacy/build/pdf.worker.min.mjs?worker&url";

import { backingRatio } from "./pdfZoom";

export interface PdfRender {
  /** Settles when the page is drawn, or when the render was cancelled. */
  promise: Promise<void>;
  cancel: () => void;
}

export interface PdfPage {
  /** Size in CSS pixels at a scale of 1. */
  width: number;
  height: number;
  /** Draw the page into `canvas`, sized for `scale`. */
  render: (canvas: HTMLCanvasElement, scale: number) => PdfRender;
}

export interface PdfDocument {
  pageCount: number;
  /** `pageNumber` counts from 1. */
  page: (pageNumber: number) => Promise<PdfPage>;
  /** Free the document and its worker. */
  close: () => void;
}

/** Where the `pdfjsAssets` plugin puts pdf.js' own data files. */
export function pdfAssetBase(version: string): string {
  return `/pdfjs/${version}/`;
}

/** Open a PDF from its bytes. Rejects when it cannot be read (damaged, password-protected). */
export async function openPdf(data: ArrayBuffer): Promise<PdfDocument> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
  const base = pdfAssetBase(pdfjs.version);
  const task = pdfjs.getDocument({
    data,
    cMapUrl: `${base}cmaps/`,
    standardFontDataUrl: `${base}standard_fonts/`,
    wasmUrl: `${base}wasm/`,
    useWasm: false,
    disableWorkerRendering: true,
  });
  const doc = await task.promise;

  return {
    pageCount: doc.numPages,
    page: async (pageNumber) => {
      const page = await doc.getPage(pageNumber);
      const base1 = page.getViewport({ scale: 1 });
      return {
        width: base1.width,
        height: base1.height,
        render: (canvas, scale) => {
          const ratio = backingRatio(
            base1.width * scale,
            base1.height * scale,
            window.devicePixelRatio,
          );
          const viewport = page.getViewport({ scale: scale * ratio });
          canvas.width = Math.floor(viewport.width);
          canvas.height = Math.floor(viewport.height);
          const renderTask = page.render({ canvas, viewport });
          return {
            promise: renderTask.promise.catch((err: unknown) => {
              // A cancelled render is the caller's own doing, not a failure.
              if ((err as { name?: string } | null)?.name === "RenderingCancelledException") return;
              throw err;
            }),
            cancel: () => renderTask.cancel(),
          };
        },
      };
    },
    close: () => {
      void task.destroy();
    },
  };
}
