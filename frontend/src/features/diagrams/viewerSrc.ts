/* ------------------------------------------------------------------ */
/*  DrawIO native lightbox viewer                                      */
/* ------------------------------------------------------------------ */

// Shared by the diagram viewer and the version-history preview, so a stored
// diagram and one of its versions are drawn by exactly the same viewer.

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const _meta = import.meta as any;
const DRAWIO_BASE_URL: string = _meta.env?.VITE_DRAWIO_URL || "/drawio/index.html";

/** An empty one-page canvas, for a diagram that holds no XML yet. */
export const EMPTY_DIAGRAM =
  '<mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/></root></mxGraphModel>';

/** Build the iframe src for DrawIO's stock lightbox viewer. */
export function buildViewerSrc(xml: string): string {
  // lightbox=1 = DrawIO's native viewer (the same code path as the
  //              "fullscreen" popup from a static embed).
  // chrome=0   = no editor chrome — just canvas + the floating bottom
  //              toolbar (zoom in / out / reset / fit / page nav / layers).
  // nav=1      = enable page navigation in multi-page diagrams.
  // We deliberately do NOT pass `edit=` — DrawIO only renders its own
  // edit link when that param is set, and our app toolbar already has
  // a context-aware Edit button that goes to /diagrams/:id/edit.
  const params = new URLSearchParams({
    lightbox: "1",
    chrome: "0",
    nav: "1",
  });
  return `${DRAWIO_BASE_URL}?${params.toString()}#R${encodeURIComponent(xml)}`;
}
