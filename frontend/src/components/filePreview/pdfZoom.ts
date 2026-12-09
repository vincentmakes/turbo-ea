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
