/* ------------------------------------------------------------------ */
/*  Where DrawIO is served, and whose window messages count            */
/* ------------------------------------------------------------------ */

// Any page holding a reference to this tab (its opener, a page framing it, a
// popup it opened) can post a message to it, so a listener checks who sent
// one before it reads a word of it: a forged `save` would overwrite a diagram.

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const _meta = import.meta as any;

/** The DrawIO address for `env`: the bundled one, unless `VITE_DRAWIO_URL` names
 *  another. A production build has no `env` at all: Vite fills in the literal
 *  `import.meta.env` only, never one read through a variable. */
export function drawioBaseUrl(env: { VITE_DRAWIO_URL?: string } | undefined): string {
  return env?.VITE_DRAWIO_URL || "/drawio/index.html";
}

/** The DrawIO build the editor and the viewer load: the bundled one, or the
 *  address a development setup names in `VITE_DRAWIO_URL`. */
export const DRAWIO_BASE_URL: string = drawioBaseUrl(_meta.env);

/** The origin DrawIO posts from, and the only one messages to it are for. */
export function drawioOrigin(baseUrl: string = DRAWIO_BASE_URL): string {
  return new URL(baseUrl, window.location.href).origin;
}

/** Whether `e` was posted by the page inside `frame`, still on DrawIO's origin. */
export function isFromDrawioFrame(e: MessageEvent, frame: HTMLIFrameElement | null): boolean {
  const frameWindow = frame?.contentWindow;
  // The first test matters: a synthetic message has no source, and neither
  // does a frame that is not there.
  return !!frameWindow && e.source === frameWindow && e.origin === drawioOrigin();
}

/** Whether `e` was posted by this page itself, which no other page can claim. */
export function isFromOwnWindow(e: MessageEvent): boolean {
  return e.source === window && e.origin === window.location.origin;
}

/**
 * Whether the diagram editor acts on `e`: DrawIO's own messages, or its own.
 *
 * The second half is not a loophole. The menu entries, edge listener and
 * library watcher the editor plugs into the frame (`bootstrapDrawIO`) are this
 * page's functions, and a browser names the page a function belongs to as the
 * sender, not the window it was called through — so `win.parent.postMessage`
 * in there arrives with this window as its source.
 */
export function isEditorMessage(e: MessageEvent, frame: HTMLIFrameElement | null): boolean {
  return isFromDrawioFrame(e, frame) || isFromOwnWindow(e);
}
