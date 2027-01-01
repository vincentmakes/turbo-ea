import { afterEach, describe, it, expect, vi } from "vitest";
import { keepSelectionColumnPinned } from "./agGridSetup";

const col = (id: string) => ({ getColId: () => id });

describe("keepSelectionColumnPinned", () => {
  it("never lets the viewport guard unpin the auto selection column", () => {
    // AG Grid 33+ auto-unpins columns when the pinned region crowds the
    // centre viewport, and once the selection column is stripped nothing can
    // re-pin it — the checkboxes end up after the frozen columns. The guard
    // may relieve pressure with data columns, never with the checkboxes.
    const suggested = [col("ag-Grid-SelectionColumn"), col("name"), col("core_type")];
    expect(keepSelectionColumnPinned({ columns: suggested }).map((c) => c.getColId())).toEqual([
      "name",
      "core_type",
    ]);
  });

  it("also covers the pre-v33 controls column id and other ag-Grid internals", () => {
    const suggested = [col("ag-Grid-ControlsColumn"), col("ag-Grid-AutoColumn")];
    expect(keepSelectionColumnPinned({ columns: suggested })).toEqual([]);
  });

  it("passes an all-data-column suggestion through untouched", () => {
    const suggested = [col("a"), col("b")];
    expect(keepSelectionColumnPinned({ columns: suggested }).map((c) => c.getColId())).toEqual([
      "a",
      "b",
    ]);
  });
});

describe("development checks", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.doUnmock("ag-grid-community");
    vi.resetModules();
  });

  /** Loads the module afresh with DEV set, and returns what it asked for. */
  async function setUpWith(dev: boolean) {
    const enableDevValidations = vi.fn();
    vi.resetModules();
    vi.stubEnv("DEV", dev);
    vi.doMock("ag-grid-community", async (original) => ({
      ...(await original<typeof import("ag-grid-community")>()),
      enableDevValidations,
    }));
    await import("./agGridSetup");
    return enableDevValidations;
  }

  it("asks AG Grid for its full checks, on the console only", async () => {
    expect((await setUpWith(true)).mock.calls).toEqual([[{ showOverlayOn: [] }]]);
  });

  it("leaves them out of a production build", async () => {
    expect(await setUpWith(false)).not.toHaveBeenCalled();
  });
});
