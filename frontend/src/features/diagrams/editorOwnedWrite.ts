/**
 * Writes the editor makes to the DrawIO model on its own account — the view
 * recolour, card label rows and logos, the relation-verb self-heal — are not
 * the user's changes, and must not mark the diagram as having unsaved ones.
 *
 * DrawIO's `Editor` sets `editor.modified` from a model `CHANGE` listener
 * (`graphChangeListener`, grapheditor/Editor.js in the pinned v32.7.10) unless
 * the edit carries `ignoreEdit` — the flag DrawIO itself puts on a page switch
 * (`Pages.js`) and on a current-style-only edit (`Format.js`). The local draft
 * is written while `editor.modified` is true, so before this every diagram
 * with cards got a draft, and a "restore unsaved changes" offer, from merely
 * being opened.
 *
 * `editorOwnedWrite` runs `write` inside one model update and flags that
 * update's edit `ignoreEdit`. It never sets `editor.modified` either way: a
 * diagram that already had unsaved changes keeps them. It flags the edit only
 * when it owns it — the outermost update — so a write nested inside someone
 * else's update (a user's) stays a change, and only when the edit holds
 * changes, because mxGraph keeps an empty edit as the next one and the flag
 * would then hide the user's next change.
 */

/* eslint-disable @typescript-eslint/no-explicit-any */

interface UndoableEditLike {
  changes?: unknown[];
  isEmpty?: () => boolean;
  ignoreEdit?: boolean;
}

interface ModelLike {
  updateLevel: number;
  currentEdit?: UndoableEditLike | null;
  beginUpdate: () => void;
  endUpdate: () => void;
}

function modelOf(iframe: HTMLIFrameElement | null | undefined): ModelLike | null {
  try {
    const graph = (iframe?.contentWindow as any)?.__turboGraph;
    const model = graph?.getModel?.();
    return model && typeof model.beginUpdate === "function" ? (model as ModelLike) : null;
  } catch {
    return null;
  }
}

function holdsChanges(edit: UndoableEditLike): boolean {
  if (typeof edit.isEmpty === "function") return !edit.isEmpty();
  return Array.isArray(edit.changes) && edit.changes.length > 0;
}

/** Run an editor-owned model write without marking the diagram modified. */
export function editorOwnedWrite<T>(iframe: HTMLIFrameElement | null | undefined, write: () => T): T {
  const model = modelOf(iframe);
  if (!model) return write();
  let flagged: UndoableEditLike | null = null;
  model.beginUpdate();
  try {
    const result = write();
    const edit = model.currentEdit;
    if (model.updateLevel === 1 && edit && holdsChanges(edit)) {
      edit.ignoreEdit = true;
      flagged = edit;
    }
    return result;
  } finally {
    model.endUpdate();
    // mxGraph replaces a non-empty edit when the outermost update ends; if
    // this one somehow survived, it must not hide the next change.
    if (flagged && model.currentEdit === flagged) flagged.ignoreEdit = false;
  }
}
