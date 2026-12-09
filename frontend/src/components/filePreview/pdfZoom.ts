/** Zoom arithmetic of the PDF preview, apart from the component so it can be tested bare. */

export const MIN_PDF_SCALE = 0.25;
export const MAX_PDF_SCALE = 4;
export const PDF_ZOOM_STEP = 1.25;
/** A page opens no larger than this, however wide the dialog is. */
export const MAX_OPENING_SCALE = 1.5;
/** Space left around a page, in CSS pixels. */
export const PAGE_GUTTER = 16;

export function clampScale(scale: number): number {
  return Math.min(MAX_PDF_SCALE, Math.max(MIN_PDF_SCALE, scale));
}

/** The scale at which a page of `pageWidth` fills a container of `containerWidth`. */
export function fitWidthScale(containerWidth: number, pageWidth: number): number {
  const room = containerWidth - 2 * PAGE_GUTTER;
  // No layout yet (or none at all, under a test DOM): show the page as it is.
  if (room <= 0 || pageWidth <= 0) return 1;
  return clampScale(room / pageWidth);
}

/** The scale a document opens at: the whole width, but never blown up past a readable size. */
export function openingScale(containerWidth: number, pageWidth: number): number {
  return Math.min(fitWidthScale(containerWidth, pageWidth), MAX_OPENING_SCALE);
}

/** Canvas pixels per CSS pixel are capped: a 3x phone gains nothing a reader can see. */
export const MAX_PIXEL_RATIO = 2;
/** The most pixels one page's canvas may hold (iOS Safari refuses a canvas past about 16.7 million). */
export const MAX_CANVAS_PIXELS = 16_000_000;
/** The longest side a canvas may have (Chrome's limit is 16,384). */
export const MAX_CANVAS_SIDE = 16_000;

/**
 * Canvas pixels per CSS pixel for a page drawn `cssWidth` by `cssHeight`.
 *
 * The device's own ratio, lowered until the canvas fits the browser's limits:
 * an A1 drawing at 400% on a 2x screen would otherwise ask for 257 million
 * pixels and come out blank. The canvas is stretched to its CSS size, so a
 * lower ratio only softens the page.
 */
export function backingRatio(cssWidth: number, cssHeight: number, devicePixelRatio: number): number {
  const device = Math.min(devicePixelRatio > 0 ? devicePixelRatio : 1, MAX_PIXEL_RATIO);
  if (cssWidth <= 0 || cssHeight <= 0) return device;
  return Math.min(
    device,
    Math.sqrt(MAX_CANVAS_PIXELS / (cssWidth * cssHeight)),
    MAX_CANVAS_SIDE / Math.max(cssWidth, cssHeight),
  );
}
