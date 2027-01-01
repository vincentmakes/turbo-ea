/**
 * Full text on hover for **plain** AG Grid cells — cells no renderer draws, so
 * there is no `TruncatedText` to carry the rule (#1514).
 *
 * One delegated `mouseover` listener on the grid wrapper finds the cell under
 * the pointer and its value element — in AG Grid 37, as in 35, the `.ag-cell`
 * itself when it has no cell wrapper (it then carries `ag-cell-value`),
 * otherwise the `.ag-cell-value` span inside `.ag-cell-wrapper`. When that element holds
 * only text and the text is cut (`isCutOff`, the same rule as
 * `titleWhenTruncated`), it gets a native `title` with the text; when it is
 * not cut, a title this delegate set earlier is removed. Its own titles are
 * marked with `data-cell-hover-title`, so it never overwrites or removes a
 * title somebody else set.
 *
 * Skipped: a cell being edited inline, a value element with element children
 * (a renderer's output — `TruncatedText`, a link, a chip — owns its own
 * hover), and a cell or value element that already carries a title of its
 * own — though a title this delegate set before the cell turned into one of
 * those (AG Grid reuses cells across rows) is removed. Wrapped / auto-height text grows downwards and is never cut, so it gets
 * nothing by the rule itself.
 *
 * `useColumnFreeze` installs it on the wrapper it owns, so every core and
 * extension grid has it with no per-grid wiring.
 */
import { isCutOff } from "./truncatedTitle";

/** Marks a `title` this delegate set (and may therefore remove). */
export const CELL_HOVER_TITLE_ATTR = "data-cell-hover-title";

/** The element of `cell` that holds its value text, or null. */
export function cellValueElement(cell: HTMLElement): HTMLElement | null {
  if (cell.classList.contains("ag-cell-value")) return cell;
  return cell.querySelector<HTMLElement>(".ag-cell-value");
}

/** Sets or clears the delegate's title on the plain cell holding `target`. */
export function updateCellHoverTitle(target: Element): void {
  const cell = target.closest<HTMLElement>(".ag-cell");
  if (!cell) return;
  const value = cellValueElement(cell);
  if (!value) return;
  const ours = value.hasAttribute(CELL_HOVER_TITLE_ATTR);
  // An edited cell, or one a renderer now draws (AG Grid reuses a cell for
  // another row): not ours to title — but a title we set earlier is stale.
  if (cell.classList.contains("ag-cell-inline-editing") || value.children.length > 0) {
    if (ours) clearOwnTitle(value);
    return;
  }
  if (!ours && (value.hasAttribute("title") || cell.hasAttribute("title"))) return;
  // An element's `textContent` is never null (only a document's is).
  const text = value.textContent;
  if (text && isCutOff(value)) {
    value.title = text;
    value.setAttribute(CELL_HOVER_TITLE_ATTR, "");
  } else {
    // Ours, or no title at all (a foreign one returned above): either way
    // there is nothing here that is not ours to remove.
    clearOwnTitle(value);
  }
}

function clearOwnTitle(value: HTMLElement): void {
  value.removeAttribute("title");
  value.removeAttribute(CELL_HOVER_TITLE_ATTR);
}

/** Installs the delegate on a grid wrapper; returns the uninstaller. */
export function installCellHoverTitles(container: HTMLElement): () => void {
  // A `mouseover` only reaches the wrapper from an element inside it.
  const onOver = (event: Event) => updateCellHoverTitle(event.target as Element);
  container.addEventListener("mouseover", onOver);
  return () => container.removeEventListener("mouseover", onOver);
}
