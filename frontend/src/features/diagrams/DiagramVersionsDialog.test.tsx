import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("@/api/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/api/client")>()),
  api: { get: vi.fn(), post: vi.fn() },
}));

import { api, ApiError } from "@/api/client";
import type { DiagramVersionSummary } from "@/types";
import DiagramVersionsDialog from "./DiagramVersionsDialog";
import { EMPTY_DIAGRAM } from "./viewerSrc";

const mockGet = vi.mocked(api.get);
const mockPost = vi.mocked(api.post);

const TWO_PAGES =
  '<mxfile><diagram name="Page-1"><mxGraphModel/></diagram><diagram name="Page-2"><mxGraphModel/></diagram></mxfile>';

function version(over: Partial<DiagramVersionSummary>): DiagramVersionSummary {
  return {
    id: "v",
    version_no: 1,
    kind: "save",
    restored_from: null,
    created_at: "2026-12-01T10:00:00Z",
    saved_by: { id: "u1", display_name: "Ada Lovelace" },
    saved_via: "web",
    page_count: 1,
    xml_chars: 100,
    is_current: false,
    ...over,
  };
}

const LIST: DiagramVersionSummary[] = [
  version({
    id: "v4",
    version_no: 4,
    kind: "restore",
    restored_from: 2,
    is_current: true,
    page_count: 2,
  }),
  version({ id: "v3", version_no: 3, saved_via: "mcp", saved_by: { id: "u2", display_name: "Bot User" } }),
  version({ id: "v2", version_no: 2, page_count: 2 }),
  version({ id: "v1", version_no: 1, kind: "baseline", saved_by: null, saved_via: null }),
];

function renderDialog(props: Partial<React.ComponentProps<typeof DiagramVersionsDialog>> = {}) {
  const onRestored = vi.fn();
  const onClose = vi.fn();
  render(
    <DiagramVersionsDialog
      open
      diagramId="d1"
      onClose={onClose}
      onRestored={onRestored}
      {...props}
    />,
  );
  return { onRestored, onClose };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

const row = (n: number) => screen.getByTestId(`diagram-version-${n}`);

describe("DiagramVersionsDialog", () => {
  beforeEach(() => {
    mockGet.mockReset();
    mockPost.mockReset();
  });

  it("lists the versions newest first with their markers", async () => {
    mockGet.mockImplementation(async (path: string) => {
      if (path === "/diagrams/d1/versions") return LIST;
      throw new Error(`unexpected ${path}`);
    });
    renderDialog();

    expect(await screen.findByText("Version 4")).toBeInTheDocument();
    const rows = screen.getAllByTestId(/^diagram-version-/);
    expect(rows.map((r) => r.dataset.testid)).toEqual([
      "diagram-version-4",
      "diagram-version-3",
      "diagram-version-2",
      "diagram-version-1",
    ]);
    // The current one: marked, and nothing to restore.
    expect(within(row(4)).getByText("Current")).toBeInTheDocument();
    expect(within(row(4)).getByText("Restored from version 2")).toBeInTheDocument();
    expect(within(row(4)).queryByRole("button", { name: /Restore$/ })).toBeNull();
    expect(within(row(4)).getByText(/Ada Lovelace · 2 pages/)).toBeInTheDocument();
    // An MCP save carries the channel chip; a web save does not.
    expect(row(3).querySelector('[data-origin="mcp"]')).not.toBeNull();
    expect(row(2).querySelector("[data-origin]")).toBeNull();
    expect(within(row(3)).queryByText("Current")).toBeNull();
    expect(within(row(3)).getByRole("button", { name: /Restore$/ })).toBeInTheDocument();
    // The baseline: named, and nobody is credited with it.
    expect(within(row(1)).getByText("Before version history")).toBeInTheDocument();
    expect(within(row(1)).queryByText(/Ada Lovelace|Unknown user/)).toBeNull();
    expect(within(row(1)).getByText(/1 page$/)).toBeInTheDocument();
    expect(mockGet).toHaveBeenCalledWith("/diagrams/d1/versions", expect.anything());
  });

  it("names an unknown saver when the account is gone", async () => {
    mockGet.mockResolvedValue([version({ id: "v1", version_no: 1, saved_by: null })]);
    renderDialog();
    expect(await screen.findByText(/Unknown user/)).toBeInTheDocument();
  });

  it("says so when there are no versions yet", async () => {
    mockGet.mockResolvedValue([]);
    renderDialog();
    expect(await screen.findByText(/No versions yet/)).toBeInTheDocument();
  });

  it("shows a load failure instead of an empty list", async () => {
    mockGet.mockRejectedValue(new ApiError("Boom", 500, null));
    renderDialog();
    expect(await screen.findByText("The version history could not be loaded: Boom")).toBeInTheDocument();
    expect(screen.queryByText(/No versions yet/)).toBeNull();
  });

  it("fetches nothing while closed", () => {
    render(
      <DiagramVersionsDialog open={false} diagramId="d1" onClose={vi.fn()} onRestored={vi.fn()} />,
    );
    expect(mockGet).not.toHaveBeenCalled();
  });

  it("previews a version read-only in DrawIO's lightbox, every page reachable", async () => {
    mockGet.mockImplementation(async (path: string) => {
      if (path === "/diagrams/d1/versions") return LIST;
      if (path === "/diagrams/d1/versions/v2")
        return { ...LIST[2], data: { xml: TWO_PAGES } };
      throw new Error(`unexpected ${path}`);
    });
    const user = userEvent.setup();
    renderDialog();
    await screen.findByText("Version 2");

    await user.click(within(row(2)).getByRole("button", { name: /Preview$/ }));

    const frame = await screen.findByTitle("Preview of version 2");
    const [base, fragment] = frame.getAttribute("src")!.split("#R");
    expect(base).toContain("lightbox=1");
    expect(base).toContain("nav=1");
    expect(base).not.toContain("edit=");
    expect(decodeURIComponent(fragment)).toBe(TWO_PAGES);
    expect(screen.getByText("Version 2 (read-only)")).toBeInTheDocument();
  });

  it("shows a preview failure", async () => {
    mockGet.mockImplementation(async (path: string) => {
      if (path === "/diagrams/d1/versions") return LIST;
      throw new ApiError("Gone", 404, null);
    });
    const user = userEvent.setup();
    renderDialog();
    await screen.findByText("Version 2");
    await user.click(within(row(2)).getByRole("button", { name: /Preview$/ }));
    expect(await screen.findByText("This version could not be loaded: Gone")).toBeInTheDocument();
  });

  it("restores after confirming, posts to the version's URL and tells the caller", async () => {
    mockGet.mockResolvedValue(LIST);
    mockPost.mockResolvedValue({ id: "d1", name: "D", card_ids: [], version_no: 5 });
    const user = userEvent.setup();
    const { onRestored } = renderDialog();
    await screen.findByText("Version 3");

    await user.click(within(row(3)).getByRole("button", { name: /Restore$/ }));
    const confirm = await screen.findByRole("dialog", { name: "Restore version 3?" });
    expect(within(confirm).getByText(/kept in the version history/)).toBeInTheDocument();
    expect(within(confirm).queryByText(/unsaved changes/)).toBeNull();
    expect(mockPost).not.toHaveBeenCalled();

    await user.click(within(confirm).getByRole("button", { name: /Restore$/ }));

    await waitFor(() =>
      expect(onRestored).toHaveBeenCalledWith(
        { id: "d1", name: "D", card_ids: [], version_no: 5 },
        3,
      ),
    );
    expect(mockPost).toHaveBeenCalledWith("/diagrams/d1/versions/v3/restore");
    // The callers close the dialog and say so in their own snackbar.
    expect(screen.queryByText("Version 3 restored.")).toBeNull();
    // The list is read again so the new version shows.
    await waitFor(() =>
      expect(mockGet.mock.calls.filter(([p]) => p === "/diagrams/d1/versions")).toHaveLength(2),
    );
  });

  it("shows no stale restore notice when reopened after a restore", async () => {
    mockGet.mockResolvedValue(LIST);
    mockPost.mockResolvedValue({ id: "d1", name: "D", card_ids: [], version_no: 5 });
    const user = userEvent.setup();
    const props = { diagramId: "d1", onClose: vi.fn(), onRestored: vi.fn() };
    const { rerender } = render(<DiagramVersionsDialog open {...props} />);
    await screen.findByText("Version 3");
    await user.click(within(row(3)).getByRole("button", { name: /Restore$/ }));
    const confirm = await screen.findByRole("dialog", { name: "Restore version 3?" });
    await user.click(within(confirm).getByRole("button", { name: /Restore$/ }));
    await waitFor(() => expect(props.onRestored).toHaveBeenCalled());

    // The caller closes the dialog by flipping `open`, and opens it later.
    rerender(<DiagramVersionsDialog open={false} {...props} />);
    rerender(<DiagramVersionsDialog open {...props} />);
    expect(await screen.findByText("Version 4")).toBeInTheDocument();
    expect(screen.queryByText("Version 3 restored.")).toBeNull();
  });

  it("names only version 1's baseline 'Before version history'", async () => {
    // A later baseline is a state the diagram held that no save recorded
    // (a view-only change), kept before a restore or save replaced it.
    mockGet.mockResolvedValue([
      version({ id: "v4", version_no: 4, kind: "restore", restored_from: 1, is_current: true }),
      version({ id: "v3", version_no: 3, kind: "baseline", saved_by: null, saved_via: null }),
      version({ id: "v2", version_no: 2 }),
      version({ id: "v1", version_no: 1, kind: "baseline", saved_by: null, saved_via: null }),
    ]);
    renderDialog();
    await screen.findByText("Version 3");
    expect(within(row(1)).getByText("Before version history")).toBeInTheDocument();
    expect(within(row(3)).queryByText("Before version history")).toBeNull();
    expect(within(row(3)).queryByText(/Ada Lovelace|Unknown user/)).toBeNull();
    expect(within(row(3)).getByRole("button", { name: /Restore$/ })).toBeInTheDocument();
  });

  it("marks no version current when the diagram holds a state none of them has", async () => {
    mockGet.mockResolvedValue([
      version({ id: "v2", version_no: 2, is_current: false }),
      version({ id: "v1", version_no: 1 }),
    ]);
    renderDialog();
    await screen.findByText("Version 2");
    expect(screen.queryByText("Current")).toBeNull();
    expect(within(row(2)).getByRole("button", { name: /Restore$/ })).toBeInTheDocument();
  });

  it("cancelling the confirmation restores nothing", async () => {
    mockGet.mockResolvedValue(LIST);
    const user = userEvent.setup();
    const { onRestored } = renderDialog();
    await screen.findByText("Version 3");
    await user.click(within(row(3)).getByRole("button", { name: /Restore$/ }));
    const confirm = await screen.findByRole("dialog", { name: "Restore version 3?" });
    await user.click(within(confirm).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Restore version 3?" })).toBeNull());
    expect(mockPost).not.toHaveBeenCalled();
    expect(onRestored).not.toHaveBeenCalled();
  });

  it("warns that unsaved editor changes will be discarded", async () => {
    mockGet.mockResolvedValue(LIST);
    const user = userEvent.setup();
    renderDialog({ unsavedChanges: true });
    await screen.findByText("Version 3");
    await user.click(within(row(3)).getByRole("button", { name: /Restore$/ }));
    const confirm = await screen.findByRole("dialog", { name: "Restore version 3?" });
    expect(
      within(confirm).getByText("Your unsaved changes in the editor will be discarded."),
    ).toBeInTheDocument();
  });

  it("shows a failed restore and keeps the confirmation open", async () => {
    mockGet.mockResolvedValue(LIST);
    mockPost.mockRejectedValue(new ApiError("Nope", 500, null));
    const user = userEvent.setup();
    const { onRestored } = renderDialog();
    await screen.findByText("Version 2");
    await user.click(within(row(2)).getByRole("button", { name: /Restore$/ }));
    const confirm = await screen.findByRole("dialog", { name: "Restore version 2?" });
    await user.click(within(confirm).getByRole("button", { name: /Restore$/ }));
    expect(
      await within(confirm).findByText("The version could not be restored: Nope"),
    ).toBeInTheDocument();
    expect(onRestored).not.toHaveBeenCalled();
    expect(within(confirm).getByRole("button", { name: /Restore$/ })).toBeEnabled();
  });

  it("restores from the preview too", async () => {
    mockGet.mockImplementation(async (path: string) => {
      if (path === "/diagrams/d1/versions") return LIST;
      if (path === "/diagrams/d1/versions/v1") return { ...LIST[3], data: { xml: "<mxGraphModel/>" } };
      throw new Error(`unexpected ${path}`);
    });
    mockPost.mockResolvedValue({ id: "d1", name: "D", card_ids: [], version_no: 5 });
    const user = userEvent.setup();
    const { onRestored } = renderDialog();
    await screen.findByText("Version 1");
    await user.click(within(row(1)).getByRole("button", { name: /Preview$/ }));
    const previewDialog = await screen.findByRole("dialog", { name: "Version 1 (read-only)" });
    await user.click(within(previewDialog).getByRole("button", { name: /Restore$/ }));
    const confirm = await screen.findByRole("dialog", { name: "Restore version 1?" });
    await user.click(within(confirm).getByRole("button", { name: /Restore$/ }));
    await waitFor(() => expect(onRestored).toHaveBeenCalledWith(expect.anything(), 1));
    expect(mockPost).toHaveBeenCalledWith("/diagrams/d1/versions/v1/restore");
  });

  it("offers no restore in the preview of the current version", async () => {
    mockGet.mockImplementation(async (path: string) => {
      if (path === "/diagrams/d1/versions") return LIST;
      if (path === "/diagrams/d1/versions/v4") return { ...LIST[0], data: { xml: TWO_PAGES } };
      throw new Error(`unexpected ${path}`);
    });
    const user = userEvent.setup();
    const { onClose } = renderDialog();
    await screen.findByText("Version 4");
    await user.click(within(row(4)).getByRole("button", { name: /Preview$/ }));
    const previewDialog = await screen.findByRole("dialog", { name: "Version 4 (read-only)" });
    await within(previewDialog).findByTitle("Preview of version 4");
    expect(within(previewDialog).queryByRole("button", { name: /Restore$/ })).toBeNull();
    await user.click(within(previewDialog).getByRole("button", { name: "Close" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Version 4 (read-only)" })).toBeNull());
    expect(onClose).not.toHaveBeenCalled();
  });
  it("is titled and described, and its Close button tells the caller", async () => {
    mockGet.mockResolvedValue(LIST);
    const user = userEvent.setup();
    const { onClose } = renderDialog();
    const dialog = await screen.findByRole("dialog", { name: "Version history" });
    expect(within(dialog).getByText(/The last 20 saves of this diagram/)).toBeInTheDocument();
    await within(dialog).findByText("Version 4");
    expect(onClose).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole("button", { name: "Close" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("shows a spinner, not the empty state, while the list loads", async () => {
    const list = deferred<DiagramVersionSummary[]>();
    mockGet.mockReturnValue(list.promise);
    renderDialog();
    expect(await screen.findByRole("progressbar")).toBeInTheDocument();
    expect(screen.queryByText(/No versions yet/)).toBeNull();
    list.resolve(LIST);
    expect(await screen.findByText("Version 4")).toBeInTheDocument();
    expect(screen.queryByRole("progressbar")).toBeNull();
  });

  it("shows neither a spinner nor rows when the list fails to load", async () => {
    mockGet.mockRejectedValue(new ApiError("Boom", 500, null));
    renderDialog();
    expect(await screen.findByText(/could not be loaded: Boom/)).toBeInTheDocument();
    expect(screen.queryByRole("progressbar")).toBeNull();
    expect(screen.queryAllByTestId(/^diagram-version-/)).toHaveLength(0);
  });

  it("fetches only the list until a version is previewed", async () => {
    mockGet.mockResolvedValue(LIST);
    renderDialog();
    await screen.findByText("Version 4");
    expect(mockGet.mock.calls.map(([p]) => p)).toEqual(["/diagrams/d1/versions"]);
  });

  it("names the previewed version and offers its restore before its canvas arrives", async () => {
    const detail = deferred<unknown>();
    mockGet.mockImplementation((path: string) =>
      path === "/diagrams/d1/versions" ? Promise.resolve(LIST) : (detail.promise as Promise<never>),
    );
    const user = userEvent.setup();
    renderDialog();
    await screen.findByText("Version 2");
    await user.click(within(row(2)).getByRole("button", { name: /Preview$/ }));

    const previewDialog = await screen.findByRole("dialog", { name: "Version 2 (read-only)" });
    expect(within(previewDialog).getByRole("progressbar")).toBeInTheDocument();
    expect(within(previewDialog).queryByTitle(/Preview of version/)).toBeNull();
    expect(within(previewDialog).getByRole("button", { name: /Restore$/ })).toBeInTheDocument();
    expect(mockGet).toHaveBeenCalledWith("/diagrams/d1/versions/v2", expect.anything());

    detail.resolve({ ...LIST[2], data: { xml: TWO_PAGES } });
    expect(await within(previewDialog).findByTitle("Preview of version 2")).toBeInTheDocument();
    expect(within(previewDialog).queryByRole("progressbar")).toBeNull();
  });

  it("draws the preview over the whole of a 70vh box", async () => {
    mockGet.mockImplementation(async (path: string) =>
      path === "/diagrams/d1/versions" ? LIST : { ...LIST[2], data: { xml: TWO_PAGES } },
    );
    const user = userEvent.setup();
    renderDialog();
    await screen.findByText("Version 2");
    await user.click(within(row(2)).getByRole("button", { name: /Preview$/ }));
    const frame = await screen.findByTitle("Preview of version 2");
    expect(frame.style.position).toBe("absolute");
    expect(frame.style.inset).toBe("0");
    expect(frame.style.width).toBe("100%");
    expect(frame.style.height).toBe("100%");
    const box = getComputedStyle(frame.parentElement!);
    expect(box.height).toBe("70vh");
    expect(box.position).toBe("relative");
  });

  it("previews an empty canvas for a version that holds no data", async () => {
    mockGet.mockImplementation(async (path: string) =>
      path === "/diagrams/d1/versions" ? LIST : { ...LIST[2], data: null },
    );
    const user = userEvent.setup();
    renderDialog();
    await screen.findByText("Version 2");
    await user.click(within(row(2)).getByRole("button", { name: /Preview$/ }));
    const frame = await screen.findByTitle("Preview of version 2");
    expect(decodeURIComponent(frame.getAttribute("src")!.split("#R")[1])).toBe(EMPTY_DIAGRAM);
  });

  it("closes the confirmation with Escape and restores nothing", async () => {
    mockGet.mockResolvedValue(LIST);
    const user = userEvent.setup();
    const { onRestored, onClose } = renderDialog();
    await screen.findByText("Version 3");
    await user.click(within(row(3)).getByRole("button", { name: /Restore$/ }));
    await screen.findByRole("dialog", { name: "Restore version 3?" });
    await user.keyboard("{Escape}");
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Restore version 3?" })).toBeNull(),
    );
    expect(mockPost).not.toHaveBeenCalled();
    expect(onRestored).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("opens the confirmation with no error, and a retry clears the last error while it runs", async () => {
    mockGet.mockResolvedValue(LIST);
    const retry = deferred<unknown>();
    mockPost
      .mockRejectedValueOnce(new ApiError("Nope", 500, null))
      .mockReturnValueOnce(retry.promise as Promise<never>);
    const user = userEvent.setup();
    const { onRestored } = renderDialog();
    await screen.findByText("Version 2");
    await user.click(within(row(2)).getByRole("button", { name: /Restore$/ }));
    const confirm = await screen.findByRole("dialog", { name: "Restore version 2?" });
    expect(within(confirm).queryByRole("alert")).toBeNull();

    await user.click(within(confirm).getByRole("button", { name: /Restore$/ }));
    expect(await within(confirm).findByRole("alert")).toHaveTextContent(
      "The version could not be restored: Nope",
    );

    await user.click(within(confirm).getByRole("button", { name: /Restore$/ }));
    // While the retry runs: no stale error, both buttons locked, Escape ignored.
    await waitFor(() =>
      expect(within(confirm).getByRole("button", { name: /Restore$/ })).toBeDisabled(),
    );
    expect(within(confirm).getByRole("button", { name: "Cancel" })).toBeDisabled();
    expect(within(confirm).queryByRole("alert")).toBeNull();
    expect(within(confirm).getByRole("progressbar")).toBeInTheDocument();
    await user.keyboard("{Escape}");
    expect(screen.getByRole("dialog", { name: "Restore version 2?" })).toBeInTheDocument();

    retry.resolve({ id: "d1", name: "D", card_ids: [], version_no: 5 });
    await waitFor(() => expect(onRestored).toHaveBeenCalledWith(expect.anything(), 2));
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Restore version 2?" })).toBeNull(),
    );
  });

  it("keeps the rows on screen while the list is read again after a restore", async () => {
    const reread = deferred<DiagramVersionSummary[]>();
    mockGet.mockResolvedValueOnce(LIST).mockReturnValueOnce(reread.promise);
    mockPost.mockResolvedValue({ id: "d1", name: "D", card_ids: [], version_no: 5 });
    const user = userEvent.setup();
    const { onRestored } = renderDialog();
    await screen.findByText("Version 3");
    await user.click(within(row(3)).getByRole("button", { name: /Restore$/ }));
    const confirm = await screen.findByRole("dialog", { name: "Restore version 3?" });
    await user.click(within(confirm).getByRole("button", { name: /Restore$/ }));
    await waitFor(() => expect(onRestored).toHaveBeenCalled());
    await waitFor(() => expect(mockGet).toHaveBeenCalledTimes(2));
    // The confirmation closes once the restore is done.
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Restore version 3?" })).toBeNull(),
    );
    expect(screen.getByText("Version 4")).toBeInTheDocument();
    expect(screen.queryByRole("progressbar")).toBeNull();
    reread.resolve([version({ id: "v5", version_no: 5, kind: "restore", restored_from: 3 }), ...LIST]);
    expect(await screen.findByText("Version 5")).toBeInTheDocument();
  });

  it("reads the list again after every restore, not only the first", async () => {
    mockGet.mockResolvedValue(LIST);
    mockPost.mockResolvedValue({ id: "d1", name: "D", card_ids: [], version_no: 5 });
    const user = userEvent.setup();
    const { onRestored } = renderDialog();
    const listReads = () => mockGet.mock.calls.filter(([p]) => p === "/diagrams/d1/versions");
    for (const n of [3, 2]) {
      await screen.findByText(`Version ${n}`);
      // The list is accessible again once the previous confirmation has gone.
      await user.click(await within(row(n)).findByRole("button", { name: /Restore$/ }));
      const confirm = await screen.findByRole("dialog", { name: `Restore version ${n}?` });
      await user.click(within(confirm).getByRole("button", { name: /Restore$/ }));
      await waitFor(() => expect(onRestored).toHaveBeenCalledWith(expect.anything(), n));
      await waitFor(() =>
        expect(screen.queryByRole("dialog", { name: `Restore version ${n}?` })).toBeNull(),
      );
    }
    await waitFor(() => expect(listReads()).toHaveLength(3));
  });

  it("closes the preview once a restore started from it succeeds", async () => {
    mockGet.mockImplementation(async (path: string) =>
      path === "/diagrams/d1/versions" ? LIST : { ...LIST[2], data: { xml: TWO_PAGES } },
    );
    mockPost.mockResolvedValue({ id: "d1", name: "D", card_ids: [], version_no: 5 });
    const user = userEvent.setup();
    const { onRestored } = renderDialog();
    await screen.findByText("Version 2");
    await user.click(within(row(2)).getByRole("button", { name: /Preview$/ }));
    const previewDialog = await screen.findByRole("dialog", { name: "Version 2 (read-only)" });
    await user.click(within(previewDialog).getByRole("button", { name: /Restore$/ }));
    const confirm = await screen.findByRole("dialog", { name: "Restore version 2?" });
    await user.click(within(confirm).getByRole("button", { name: /Restore$/ }));
    await waitFor(() => expect(onRestored).toHaveBeenCalled());
    // By its title, not its role: a dialog left open under another is aria-hidden.
    await waitFor(() => expect(screen.queryByText("Version 2 (read-only)")).toBeNull());
    expect(screen.queryByTitle("Preview of version 2")).toBeNull();
  });

  it("writes a baseline row's details as date and page count only", async () => {
    mockGet.mockResolvedValue(LIST);
    renderDialog();
    await screen.findByText("Version 1");
    const details = within(row(1)).getByText(/1 page$/).textContent!.split(" · ");
    expect(details).toHaveLength(2);
    expect(details[0]).not.toBe("");
    expect(details[1]).toBe("1 page");
  });

  it("marks neither a plain save as restored nor a saved version 1 as before history", async () => {
    // A diagram created empty has no canvas to keep: its first save is version 1.
    mockGet.mockResolvedValue([
      version({ id: "v2", version_no: 2 }),
      version({ id: "v1", version_no: 1 }),
    ]);
    renderDialog();
    await screen.findByText("Version 1");
    expect(screen.queryByText(/Restored from/)).toBeNull();
    expect(within(row(1)).queryByText("Before version history")).toBeNull();
    expect(within(row(1)).getByText(/Ada Lovelace · 1 page/)).toBeInTheDocument();
  });
  it("closes the preview with Escape and leaves the list open", async () => {
    mockGet.mockImplementation(async (path: string) =>
      path === "/diagrams/d1/versions" ? LIST : { ...LIST[2], data: { xml: TWO_PAGES } },
    );
    const user = userEvent.setup();
    const { onClose } = renderDialog();
    await screen.findByText("Version 2");
    await user.click(within(row(2)).getByRole("button", { name: /Preview$/ }));
    await screen.findByTitle("Preview of version 2");
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByText("Version 2 (read-only)")).toBeNull());
    expect(onClose).not.toHaveBeenCalled();
    expect(await screen.findByRole("dialog", { name: "Version history" })).toBeInTheDocument();
  });
});
