import { describe, expect, it, vi } from "vitest";
import { MX_EVENT, cardCell, fakeIframe, type FakeEventObject } from "@/test/mxGraphFake";
import { editorOwnedWrite } from "./editorOwnedWrite";

/**
 * A fake DrawIO with the flag the local draft reads: `editor.modified`, set by
 * a model `CHANGE` listener unless the edit carries `ignoreEdit` — DrawIO's
 * `Editor.graphChangeListener` (grapheditor/Editor.js, pinned v32.7.10).
 */
function drawio() {
  const f = fakeIframe({ cells: [cardCell("c1", { cardId: "a", cardType: "Application", label: "A" })] });
  const editor = { modified: false };
  const edits: Array<{ ignoreEdit?: boolean }> = [];
  f.model.addListener(MX_EVENT.CHANGE, (_sender: unknown, evt: FakeEventObject) => {
    const edit = evt.getProperty("edit") as { ignoreEdit?: boolean } | null;
    edits.push({ ignoreEdit: edit?.ignoreEdit });
    if (edit == null || !edit.ignoreEdit) editor.modified = true;
  });
  const cell = f.cells.c1;
  return { ...f, editor, edits, cell };
}

describe("editorOwnedWrite", () => {
  it("writes without marking an unmodified diagram modified, in one edit", () => {
    const d = drawio();
    const result = editorOwnedWrite(d.iframe, () => {
      d.model.setStyle(d.cell, "fillColor=red;");
      d.model.setStyle(d.cell, "fillColor=blue;");
      return 7;
    });
    expect(result).toBe(7);
    expect(d.cell.style).toBe("fillColor=blue;");
    expect(d.editor.modified).toBe(false);
    expect(d.edits).toEqual([{ ignoreEdit: true }]);
    expect(d.model.updateLevel).toBe(0);
  });

  it("leaves a diagram that already had unsaved changes modified", () => {
    const d = drawio();
    d.editor.modified = true;
    editorOwnedWrite(d.iframe, () => d.model.setStyle(d.cell, "fillColor=red;"));
    expect(d.editor.modified).toBe(true);
  });

  it("does not hide the user's next change", () => {
    const d = drawio();
    editorOwnedWrite(d.iframe, () => d.model.setStyle(d.cell, "fillColor=red;"));
    d.model.setValue(d.cell, "edited by the user");
    expect(d.editor.modified).toBe(true);
  });

  it("flags nothing when it wrote nothing, so the user's next edit still counts", () => {
    const d = drawio();
    editorOwnedWrite(d.iframe, () => undefined);
    expect(d.edits).toEqual([]);
    expect(d.model.currentEdit.ignoreEdit).toBeFalsy();
    // The user's next edit is the edit mxGraph kept open.
    d.model.beginUpdate();
    d.model.setStyle(d.cell, "fillColor=green;");
    d.model.endUpdate();
    expect(d.editor.modified).toBe(true);
  });

  it("nested inside someone else's update, leaves that update a change", () => {
    const d = drawio();
    d.model.beginUpdate();
    try {
      d.model.setValue(d.cell, "a user's edit");
      editorOwnedWrite(d.iframe, () => d.model.setStyle(d.cell, "fillColor=red;"));
    } finally {
      d.model.endUpdate();
    }
    expect(d.edits).toEqual([{ ignoreEdit: undefined }]);
    expect(d.editor.modified).toBe(true);
  });

  it("ends the update and flags nothing when the write throws", () => {
    const d = drawio();
    expect(() =>
      editorOwnedWrite(d.iframe, () => {
        d.model.setStyle(d.cell, "fillColor=red;");
        throw new Error("boom");
      }),
    ).toThrow("boom");
    expect(d.model.updateLevel).toBe(0);
    expect(d.editor.modified).toBe(true);
  });

  it("unflags an edit mxGraph did not replace", () => {
    const d = drawio();
    // An endUpdate that keeps the edit (what a failed notify would leave).
    const kept = d.model.currentEdit;
    const spy = vi.spyOn(d.model, "endUpdate").mockImplementation(() => {
      d.model.updateLevel -= 1;
    });
    editorOwnedWrite(d.iframe, () => d.model.setStyle(d.cell, "fillColor=red;"));
    expect(d.model.currentEdit).toBe(kept);
    expect(kept.ignoreEdit).toBe(false);
    spy.mockRestore();
  });

  it("just runs the write when there is no DrawIO graph", () => {
    const write = vi.fn(() => "done");
    expect(editorOwnedWrite(null, write)).toBe("done");
    const bare = document.createElement("iframe");
    expect(editorOwnedWrite(bare, write)).toBe("done");
    expect(write).toHaveBeenCalledTimes(2);
  });
});
