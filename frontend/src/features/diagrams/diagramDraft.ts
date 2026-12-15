/**
 * The DrawIO editor's local draft (`turbo-ea-diagram-draft-<id>`): what a
 * draft holds, and whether it is worth offering back to the user.
 *
 * A draft is the whole file DrawIO would save — an `<mxfile>` with one
 * `<diagram>` per page — written while the editor has unsaved changes. Drafts
 * written before discussion #1526 held only the page on screen, a bare
 * `<mxGraphModel>`; restoring one over a multi-page diagram dropped every other
 * page, so such a draft is never offered there.
 *
 * Pure: no DOM beyond `DOMParser`.
 */

/** One page of a diagram file, reduced to what decides whether two copies match. */
interface PageSignature {
  name: string | null;
  /** The page's model in a canonical form, or its compressed text as stored. */
  content: string;
}

interface ParsedFile {
  /** `true` for an `<mxfile>`, `false` for a bare `<mxGraphModel>`. */
  wrapped: boolean;
  pages: PageSignature[];
}

/** `mxGraphModel` attributes that follow the view, not the drawing. */
const VOLATILE_MODEL_ATTRIBUTES = new Set(["dx", "dy"]);

function parseXml(xml: string | null | undefined): Document | null {
  if (!xml || !xml.trim()) return null;
  try {
    const doc = new DOMParser().parseFromString(xml, "text/xml");
    if (doc.getElementsByTagName("parsererror").length > 0) return null;
    return doc;
  } catch {
    return null;
  }
}

function childElements(el: Element): Element[] {
  return Array.from(el.childNodes).filter((n): n is Element => n.nodeType === 1);
}

/** An element as text that ignores attribute order and whitespace between tags. */
function canonical(el: Element, skip?: Set<string>): string {
  const attrs = Array.from(el.attributes)
    .filter((a) => !skip?.has(a.name))
    .map((a) => `${a.name}=${JSON.stringify(a.value)}`)
    .sort();
  const parts: string[] = [];
  for (const node of Array.from(el.childNodes)) {
    if (node.nodeType === 1) parts.push(canonical(node as Element));
    else if (node.nodeType === 3 || node.nodeType === 4) {
      const text = (node.nodeValue ?? "").trim();
      if (text) parts.push(JSON.stringify(text));
    }
  }
  return `<${el.nodeName} ${attrs.join(" ")}>${parts.join("")}</${el.nodeName}>`;
}

function modelSignature(model: Element): string {
  return canonical(model, VOLATILE_MODEL_ATTRIBUTES);
}

function parseFile(xml: string | null | undefined): ParsedFile | null {
  const doc = parseXml(xml);
  const root = doc?.documentElement;
  if (!root) return null;
  if (root.nodeName === "mxGraphModel") {
    return { wrapped: false, pages: [{ name: null, content: modelSignature(root) }] };
  }
  if (root.nodeName !== "mxfile") return null;
  const pages = childElements(root)
    .filter((el) => el.nodeName === "diagram")
    .map((page) => {
      const model = childElements(page).find((el) => el.nodeName === "mxGraphModel");
      return {
        name: page.getAttribute("name"),
        content: model ? modelSignature(model) : `compressed:${(page.textContent ?? "").trim()}`,
      };
    });
  return { wrapped: true, pages };
}

/**
 * How many pages a diagram file holds: a bare `<mxGraphModel>` is one page, an
 * `<mxfile>` counts its `<diagram>` children, anything empty or unreadable is 0.
 */
export function pageCount(xml: string | null | undefined): number {
  return parseFile(xml)?.pages.length ?? 0;
}

/**
 * Would restoring this draft lose pages because of its format alone? True for
 * a draft that is a bare single-page model (the pre-#1526 draft) while the
 * server copy has more than one page.
 */
export function isPartialDraft(draftXml: string, serverXml: string | null | undefined): boolean {
  const draft = parseFile(draftXml);
  if (!draft || draft.wrapped) return false;
  return pageCount(serverXml) > 1;
}

function samePages(a: ParsedFile, b: ParsedFile): boolean {
  if (a.pages.length !== b.pages.length) return false;
  return a.pages.every((page, i) => {
    const other = b.pages[i];
    if (page.content !== other.content) return false;
    // A bare model has no page name to compare.
    return !(a.wrapped && b.wrapped) || page.name === other.name;
  });
}

/**
 * Is this draft worth offering back? Not when it is empty or unreadable, not
 * when it is a bare single-page model and the server copy has several pages
 * (restoring it would drop the others), and not when its pages are the same
 * as the server's — compared page by page on the drawing, ignoring the file
 * wrapper's attributes, attribute order, whitespace and the view offset.
 */
export function isRestorableDraft(draftXml: string, serverXml: string | null | undefined): boolean {
  const draft = parseFile(draftXml);
  if (!draft || draft.pages.length === 0) return false;
  if (isPartialDraft(draftXml, serverXml)) return false;
  const server = parseFile(serverXml);
  return !(server && samePages(draft, server));
}

/**
 * The model of one page of a diagram file, as XML: the page with `pageId`, or
 * the first page when there is no such page (DrawIO's own choice when it loads
 * a file). A bare model is its own page. `null` when the page is compressed or
 * the file cannot be read.
 */
export function pageModelXml(xml: string, pageId?: string | null): string | null {
  const doc = parseXml(xml);
  const root = doc?.documentElement;
  if (!root) return null;
  if (root.nodeName === "mxGraphModel") return xml;
  if (root.nodeName !== "mxfile") return null;
  const pages = childElements(root).filter((el) => el.nodeName === "diagram");
  const page = pages.find((p) => pageId != null && p.getAttribute("id") === pageId) ?? pages[0];
  const model = page && childElements(page).find((el) => el.nodeName === "mxGraphModel");
  return model ? model.outerHTML : null;
}
