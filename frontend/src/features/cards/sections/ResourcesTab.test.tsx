import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor, fireEvent, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";

/* ── mocks ─────────────────────────────────────────────────────── */

const navigateMock = vi.hoisted(() => vi.fn());
vi.mock("react-router", async () => {
  const actual = await vi.importActual("react-router");
  return { ...actual, useNavigate: () => navigateMock };
});
// The dialog has its own tests; here it only says which file it was given.
vi.mock("@/components/filePreview/FilePreviewDialog", () => ({
  default: ({ file, onClose }: { file: unknown; onClose: () => void }) =>
    file ? (
      <div data-testid="file-preview">
        <span data-testid="file-preview-file">{JSON.stringify(file)}</span>
        <button type="button" onClick={onClose}>
          close preview
        </button>
      </div>
    ) : null,
}));
vi.mock("@/api/client", () => ({
  api: {
    get: vi.fn(),
    getRaw: vi.fn(),
    post: vi.fn(),
    patch: vi.fn(),
    delete: vi.fn(),
    upload: vi.fn(),
  },
  // The component tells a backend refusal (shown with its reason) from any
  // other failure by `instanceof ApiError`, so the mock must be a real class.
  ApiError: class ApiError extends Error {
    status: number;
    detail: unknown;
    constructor(message: string, status: number, detail: unknown) {
      super(message);
      this.status = status;
      this.detail = detail;
    }
  },
}));

import { api, ApiError } from "@/api/client";
import { ATTACHMENT_ACCEPT, MAX_ATTACHMENT_BYTES } from "@/lib/attachmentFormats";
import { RESOURCE_SORT_KEY } from "@/lib/resourceSortPrefs";
import { invalidateResourceTypes } from "@/hooks/useResourceTypes";
import type { ResourceType } from "@/types";
import { invalidateFileUploadsEnabled } from "@/hooks/useFileUploadsEnabled";
import ResourcesTab from "./ResourcesTab";

const CARD_ID = "card-123";

const mockFiles = [
  {
    id: "file-1",
    card_id: CARD_ID,
    name: "architecture.pdf",
    mime_type: "application/pdf",
    size: 204800,
    category: "architecture",
    created_by: "user-1",
    creator_name: "Admin",
    created_at: "2025-10-01T08:00:00Z",
  },
];

const mockDocs = [
  {
    id: "doc-1",
    card_id: CARD_ID,
    name: "External Wiki",
    url: "https://wiki.example.com",
    type: "link",
    created_at: "2025-10-15T12:00:00Z",
  },
];

function renderTab(props?: {
  canManageDocuments?: boolean;
  canManageDiagramLinks?: boolean;
}) {
  return render(
    <MemoryRouter>
      <ResourcesTab
        fsId={CARD_ID}
        canManageDocuments={props?.canManageDocuments ?? true}
        canManageDiagramLinks={props?.canManageDiagramLinks ?? true}
      />
    </MemoryRouter>,
  );
}

const mockDiagrams = [
  {
    id: "diag-1",
    name: "System Overview",
    card_ids: [CARD_ID],
    card_count: 3,
    updated_at: "2025-11-01T10:00:00Z",
  },
];

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(api.get).mockImplementation((url: string) => {
    if (url === `/cards/${CARD_ID}/file-attachments`) return Promise.resolve(mockFiles);
    if (url === `/cards/${CARD_ID}/documents`) return Promise.resolve(mockDocs);
    if (url === `/diagrams?card_id=${CARD_ID}`) return Promise.resolve(mockDiagrams);
    return Promise.reject(new Error(`no mock for ${url}`));
  });
});

describe("ResourcesTab — file preview", () => {
  const DECK = {
    id: "file-2",
    card_id: CARD_ID,
    name: "roadmap.pptx",
    mime_type: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    size: 4096,
    category: null,
    created_by: "user-1",
    creator_name: "Admin",
    created_at: "2025-10-02T08:00:00Z",
  };
  const row = (name: string) => screen.getByText(name).closest("li") as HTMLElement;
  const shown = () => JSON.parse(screen.getByTestId("file-preview-file").textContent ?? "null");
  const original = { create: URL.createObjectURL, revoke: URL.revokeObjectURL };
  let saved: string[];

  beforeEach(() => {
    vi.mocked(api.get).mockImplementation((url: string) => {
      if (url === `/cards/${CARD_ID}/file-attachments`) return Promise.resolve([...mockFiles, DECK]);
      if (url === `/cards/${CARD_ID}/documents`) return Promise.resolve(mockDocs);
      if (url === `/diagrams?card_id=${CARD_ID}`) return Promise.resolve(mockDiagrams);
      return Promise.reject(new Error(`no mock for ${url}`));
    });
    vi.mocked(api.getRaw).mockResolvedValue({ blob: async () => new Blob(["x"]) } as never);
    saved = [];
    Object.assign(URL, { createObjectURL: vi.fn(() => "blob:1"), revokeObjectURL: vi.fn() });
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      saved.push(this.download);
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    Object.assign(URL, { createObjectURL: original.create, revokeObjectURL: original.revoke });
  });

  it("offers a preview only for a file the app can show", async () => {
    renderTab({ canManageDocuments: false });
    await screen.findByText("roadmap.pptx");
    expect(
      within(row("architecture.pdf")).getByRole("button", { name: "Preview" }),
    ).toBeInTheDocument();
    expect(within(row("roadmap.pptx")).queryByRole("button", { name: "Preview" })).toBeNull();
    expect(screen.getAllByRole("button", { name: "Download" })).toHaveLength(2);
    expect(screen.queryByTestId("file-preview")).toBeNull();
  });

  it("opens the preview from the eye button, on the file's download route", async () => {
    renderTab();
    await screen.findByText("roadmap.pptx");
    fireEvent.click(within(row("architecture.pdf")).getByRole("button", { name: "Preview" }));
    expect(shown()).toEqual({
      name: "architecture.pdf",
      mimeType: "application/pdf",
      size: 204800,
      downloadPath: "/file-attachments/file-1/download",
    });
    // Opening the preview is not a download.
    expect(api.getRaw).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "close preview" }));
    expect(screen.queryByTestId("file-preview")).toBeNull();
  });

  it("opens the preview from the file's name", async () => {
    renderTab();
    fireEvent.click(await screen.findByRole("button", { name: "architecture.pdf" }));
    expect(shown().downloadPath).toBe("/file-attachments/file-1/download");
    expect(api.getRaw).not.toHaveBeenCalled();
  });

  it("downloads from the name of a file it cannot show", async () => {
    renderTab();
    fireEvent.click(await screen.findByRole("button", { name: "roadmap.pptx" }));
    await waitFor(() => expect(saved).toEqual(["roadmap.pptx"]));
    expect(api.getRaw).toHaveBeenCalledWith("/file-attachments/file-2/download");
    expect(screen.queryByTestId("file-preview")).toBeNull();
  });

  it("downloads a previewable file from its download button", async () => {
    renderTab();
    await screen.findByText("roadmap.pptx");
    fireEvent.click(within(row("architecture.pdf")).getByRole("button", { name: "Download" }));
    await waitFor(() => expect(saved).toEqual(["architecture.pdf"]));
    expect(api.getRaw).toHaveBeenCalledWith("/file-attachments/file-1/download");
    expect(screen.queryByTestId("file-preview")).toBeNull();
  });

  it("stays quiet when a download fails", async () => {
    vi.mocked(api.getRaw).mockRejectedValue(new Error("gone"));
    renderTab();
    fireEvent.click(await screen.findByRole("button", { name: "roadmap.pptx" }));
    await waitFor(() => expect(api.getRaw).toHaveBeenCalledTimes(1));
    expect(saved).toEqual([]);
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

describe("ResourcesTab", () => {
  it("renders the three accordion sections", async () => {
    renderTab();
    await waitFor(() => {
      expect(screen.getByText(/File Attachments/)).toBeInTheDocument();
      expect(screen.getByText(/Document Links/)).toBeInTheDocument();
      expect(screen.getByText(/Diagrams/)).toBeInTheDocument();
    });
  });

  it("no longer renders the Architecture Decisions section", async () => {
    renderTab();
    await waitFor(() => {
      expect(screen.getByText(/File Attachments/)).toBeInTheDocument();
    });
    // ADRs moved to their own card tab — see AdrsTab.
    expect(screen.queryByText(/Architecture Decisions/)).not.toBeInTheDocument();
    expect(api.get).not.toHaveBeenCalledWith(`/adr/by-card/${CARD_ID}`);
  });

  it("displays file attachments with size", async () => {
    renderTab();
    await waitFor(() => {
      expect(screen.getByText("architecture.pdf")).toBeInTheDocument();
      expect(screen.getByText("200.0 KB")).toBeInTheDocument();
    });
  });

  it("displays document links", async () => {
    renderTab();
    await waitFor(() => {
      expect(screen.getByText("External Wiki")).toBeInTheDocument();
    });
  });

  it("displays linked diagrams", async () => {
    renderTab();
    await waitFor(() => {
      expect(screen.getByText("System Overview")).toBeInTheDocument();
    });
  });

  it("fetches data on mount including diagrams", async () => {
    renderTab();
    await waitFor(() => {
      expect(api.get).toHaveBeenCalledWith(`/cards/${CARD_ID}/file-attachments`);
      expect(api.get).toHaveBeenCalledWith(`/cards/${CARD_ID}/documents`);
      expect(api.get).toHaveBeenCalledWith(`/diagrams?card_id=${CARD_ID}`);
    });
  });

  /* ── upload gates ─────────────────────────────────────────────
   * The backend is the authority (it checks the bytes); these only spare the
   * user a round-trip on a file it is certain to refuse.
   */

  function fileOfSize(name: string, size: number): File {
    const file = new File(["x"], name);
    Object.defineProperty(file, "size", { value: size });
    return file;
  }

  async function selectFile(file: File) {
    const { container } = renderTab();
    await waitFor(() => expect(screen.getByText(/File Attachments/)).toBeInTheDocument());
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    Object.defineProperty(input, "files", { value: [file] });
    fireEvent.change(input);
    return input;
  }

  it("offers every accepted extension in the file picker", async () => {
    const { container } = renderTab();
    await waitFor(() => expect(screen.getByText(/File Attachments/)).toBeInTheDocument());
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    expect(input.getAttribute("accept")).toBe(ATTACHMENT_ACCEPT);
    // The formats this change added must really be offered.
    expect(input.getAttribute("accept")).toContain(".zip");
    expect(input.getAttribute("accept")).toContain(".msg");
    expect(input.getAttribute("accept")).toContain(".odt");
  });

  it("refuses a file over the size cap without calling the API", async () => {
    await selectFile(fileOfSize("huge.pdf", MAX_ATTACHMENT_BYTES + 1));
    await waitFor(() => expect(screen.getByText(/exceeds maximum size/i)).toBeInTheDocument());
    expect(api.upload).not.toHaveBeenCalled();
  });

  it("accepts a file of exactly the cap", async () => {
    await selectFile(fileOfSize("big.pdf", MAX_ATTACHMENT_BYTES));
    // No complaint — the upload dialog opens instead.
    await waitFor(() => expect(screen.queryByText(/exceeds maximum size/i)).toBeNull());
  });

  it("refuses an extension that is not accepted, before uploading", async () => {
    // `accept=` is advisory: a drag-drop or an "All files" pick bypasses it.
    await selectFile(fileOfSize("setup.exe", 1024));
    await waitFor(() => expect(screen.getByText(/not allowed/i)).toBeInTheDocument());
    expect(api.upload).not.toHaveBeenCalled();
  });

  it("shows the reason the backend gave when an upload is rejected", async () => {
    // A generic "upload failed" hides the one thing the user can act on.
    vi.mocked(api.upload).mockRejectedValueOnce(
      new Error("File content does not match its '.pdf' extension."),
    );
    await selectFile(fileOfSize("invoice.pdf", 2048));
    const confirm = await screen.findByRole("button", { name: /upload/i });
    fireEvent.click(confirm);
    await waitFor(() =>
      expect(screen.getByText(/does not match its '.pdf' extension/i)).toBeInTheDocument(),
    );
  });

  it("shows empty state when no data", async () => {
    vi.mocked(api.get).mockResolvedValue([]);
    renderTab();
    await waitFor(() => {
      expect(screen.getByText(/No file attachments/)).toBeInTheDocument();
    });
  });

  /* ── file replace + edit (#1166) ──────────────────────────────── */

  function fileRow(): HTMLElement {
    return screen.getByText("architecture.pdf").closest("li") as HTMLElement;
  }

  it("replaces a file through the hidden input and PUTs it into the same entry", async () => {
    vi.mocked(api.upload).mockResolvedValue({ id: "file-1" });
    const { container } = renderTab();
    await waitFor(() => expect(screen.getByText("architecture.pdf")).toBeInTheDocument());
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    const clickSpy = vi.spyOn(input, "click");

    fireEvent.click(within(fileRow()).getByRole("button", { name: /replace file/i }));
    expect(clickSpy).toHaveBeenCalled();

    const file = fileOfSize("architecture-v2.pdf", 4096);
    Object.defineProperty(input, "files", { value: [file] });
    fireEvent.change(input);

    const dialog = within(await screen.findByRole("dialog"));
    // The dialog names the entry being replaced and keeps its category.
    expect(dialog.getByText("Replace architecture.pdf")).toBeInTheDocument();
    expect(dialog.getByText("architecture-v2.pdf")).toBeInTheDocument();
    fireEvent.click(dialog.getByRole("button", { name: /replace file/i }));

    await waitFor(() =>
      expect(api.upload).toHaveBeenCalledWith(
        "/file-attachments/file-1/content",
        file,
        "file",
        { category: "architecture" },
        { method: "PUT" },
      ),
    );
    const fileReads = vi
      .mocked(api.get)
      .mock.calls.filter(([url]) => url === `/cards/${CARD_ID}/file-attachments`);
    await waitFor(() => expect(fileReads.length).toBe(2));
  });

  it("hides Replace, but not Edit, while uploads are disabled", async () => {
    invalidateFileUploadsEnabled(false);
    try {
      renderTab();
      await waitFor(() => expect(screen.getByText("architecture.pdf")).toBeInTheDocument());
      const row = within(fileRow());
      expect(row.queryByRole("button", { name: /replace file/i })).not.toBeInTheDocument();
      expect(row.getByRole("button", { name: /edit file/i })).toBeInTheDocument();
      expect(row.getByRole("button", { name: /download/i })).toBeInTheDocument();
    } finally {
      invalidateFileUploadsEnabled(true);
    }
  });

  it("edits a file's name and category and PATCHes it", async () => {
    vi.mocked(api.patch).mockResolvedValue({ id: "file-1" });
    renderTab();
    await waitFor(() => expect(screen.getByText("architecture.pdf")).toBeInTheDocument());
    fireEvent.click(within(fileRow()).getByRole("button", { name: /edit file/i }));
    const dialog = within(await screen.findByRole("dialog"));
    expect((dialog.getByLabelText(/file name/i) as HTMLInputElement).value).toBe(
      "architecture.pdf",
    );
    fireEvent.change(dialog.getByLabelText(/file name/i), {
      target: { value: "Architecture overview.pdf" },
    });
    fireEvent.click(dialog.getByRole("button", { name: /^save$/i }));
    await waitFor(() =>
      expect(api.patch).toHaveBeenCalledWith("/file-attachments/file-1", {
        name: "Architecture overview.pdf",
        category: "architecture",
      }),
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("blocks Save when the rename would change the extension", async () => {
    renderTab();
    await waitFor(() => expect(screen.getByText("architecture.pdf")).toBeInTheDocument());
    fireEvent.click(within(fileRow()).getByRole("button", { name: /edit file/i }));
    const dialog = within(await screen.findByRole("dialog"));
    fireEvent.change(dialog.getByLabelText(/file name/i), {
      target: { value: "architecture.docx" },
    });
    expect(dialog.getByText(/keep the \.pdf extension/i)).toBeInTheDocument();
    const save = dialog.getByRole("button", { name: /^save$/i });
    expect(save).toBeDisabled();
    fireEvent.click(save);
    expect(api.patch).not.toHaveBeenCalled();
  });

  it("shows the backend's reason inside the edit dialog when the rename is refused", async () => {
    vi.mocked(api.patch).mockRejectedValueOnce(
      new ApiError("Keep the file's extension (.pdf); use Replace to store a different format.", 400, ""),
    );
    renderTab();
    await waitFor(() => expect(screen.getByText("architecture.pdf")).toBeInTheDocument());
    fireEvent.click(within(fileRow()).getByRole("button", { name: /edit file/i }));
    const dialog = within(await screen.findByRole("dialog"));
    fireEvent.change(dialog.getByLabelText(/file name/i), { target: { value: "renamed.pdf" } });
    fireEvent.click(dialog.getByRole("button", { name: /^save$/i }));
    await waitFor(() =>
      expect(dialog.getByText(/Keep the file's extension \(\.pdf\)/)).toBeInTheDocument(),
    );
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  /* ── document links (#1166) ───────────────────────────────────── */

  async function openAddLinkDialog() {
    renderTab();
    await waitFor(() => expect(screen.getByText("External Wiki")).toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: /add link/i }));
    const dialog = await screen.findByRole("dialog");
    return within(dialog);
  }

  function typeInto(dialog: ReturnType<typeof within>, label: RegExp, value: string) {
    fireEvent.change(dialog.getByLabelText(label), { target: { value } });
  }

  it("trims the name and URL and posts the link", async () => {
    vi.mocked(api.post).mockResolvedValue({ id: "doc-2" });
    const dialog = await openAddLinkDialog();
    typeInto(dialog, /^name/i, "  Wiki  ");
    typeInto(dialog, /^url/i, "  https://x.example  ");
    fireEvent.click(dialog.getByRole("button", { name: /^add$/i }));
    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith(`/cards/${CARD_ID}/documents`, {
        name: "Wiki",
        url: "https://x.example",
        type: "documentation",
      }),
    );
    // The list is re-read and the dialog closes.
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    const docReads = vi
      .mocked(api.get)
      .mock.calls.filter(([url]) => url === `/cards/${CARD_ID}/documents`);
    expect(docReads).toHaveLength(2);
  });

  it("blocks a URL without a scheme and says why, before any request", async () => {
    // This is the 422 of #1166: the backend refuses anything but http(s) and
    // mailto, and the dialog used to find that out only after the click.
    const dialog = await openAddLinkDialog();
    typeInto(dialog, /^name/i, "Intranet wiki");
    typeInto(dialog, /^url/i, "wiki.example.com");
    expect(dialog.getByText(/must use http:\/\/, https:\/\/, or mailto:/i)).toBeInTheDocument();
    const add = dialog.getByRole("button", { name: /^add$/i });
    expect(add).toBeDisabled();
    fireEvent.click(add);
    expect(api.post).not.toHaveBeenCalled();
  });

  it("shows the backend's own reason inside the dialog when the post is refused", async () => {
    vi.mocked(api.post).mockRejectedValueOnce(
      new ApiError("URL must use http://, https://, or mailto: scheme", 422, []),
    );
    const dialog = await openAddLinkDialog();
    typeInto(dialog, /^name/i, "Guide");
    typeInto(dialog, /^url/i, "https://x.example");
    fireEvent.click(dialog.getByRole("button", { name: /^add$/i }));
    await waitFor(() =>
      expect(
        dialog.getByText("URL must use http://, https://, or mailto: scheme"),
      ).toBeInTheDocument(),
    );
    // Still open, so the user can fix it in place.
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.queryByText(/^Failed to link$/)).not.toBeInTheDocument();
  });

  it("forgets what was typed when the dialog is cancelled", async () => {
    const dialog = await openAddLinkDialog();
    typeInto(dialog, /^name/i, "Half typed");
    fireEvent.click(dialog.getByRole("button", { name: /cancel/i }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: /add link/i }));
    const reopened = within(await screen.findByRole("dialog"));
    expect((reopened.getByLabelText(/^name/i) as HTMLInputElement).value).toBe("");
  });

  it("edits an existing link through the same dialog and PATCHes it", async () => {
    vi.mocked(api.patch).mockResolvedValue({ id: "doc-1" });
    renderTab();
    await waitFor(() => expect(screen.getByText("External Wiki")).toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: /^edit$/i }));
    const dialog = within(await screen.findByRole("dialog"));
    expect(dialog.getByText("Edit Document Link")).toBeInTheDocument();
    expect((dialog.getByLabelText(/^name/i) as HTMLInputElement).value).toBe("External Wiki");
    expect((dialog.getByLabelText(/^url/i) as HTMLInputElement).value).toBe(
      "https://wiki.example.com",
    );
    typeInto(dialog, /^name/i, "Internal Wiki");
    fireEvent.click(dialog.getByRole("button", { name: /^save$/i }));
    await waitFor(() =>
      expect(api.patch).toHaveBeenCalledWith("/documents/doc-1", {
        name: "Internal Wiki",
        url: "https://wiki.example.com",
        type: "link",
      }),
    );
    expect(api.post).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("hides the edit and delete actions from a reader without the permission", async () => {
    renderTab({ canManageDocuments: false });
    await waitFor(() => expect(screen.getByText("External Wiki")).toBeInTheDocument());
    expect(screen.queryByRole("button", { name: /^edit$/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^delete$/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /replace file|edit file/i })).not.toBeInTheDocument();
    // Reading stays.
    expect(screen.getByRole("button", { name: /download/i })).toBeInTheDocument();
  });

  it("deletes a link after confirmation", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    vi.mocked(api.delete).mockResolvedValue(undefined);
    renderTab();
    await waitFor(() => expect(screen.getByText("External Wiki")).toBeInTheDocument());
    // The file row above has a Delete of its own; take the link row's.
    const row = screen.getByText("External Wiki").closest("li") as HTMLElement;
    fireEvent.click(within(row).getByRole("button", { name: /^delete$/i }));
    await waitFor(() => expect(api.delete).toHaveBeenCalledWith("/documents/doc-1"));
  });

  /* ── diagram unlink (#1166) ───────────────────────────────────── */

  it("unlinks a diagram without navigating to it", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    vi.mocked(api.delete).mockResolvedValue(undefined);
    renderTab();
    await waitFor(() => expect(screen.getByText("System Overview")).toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: /^unlink$/i }));
    await waitFor(() =>
      expect(api.delete).toHaveBeenCalledWith(`/diagrams/diag-1/cards/${CARD_ID}`),
    );
    expect(navigateMock).not.toHaveBeenCalled();
  });

  it("does nothing when the diagram unlink is cancelled", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(false);
    renderTab();
    await waitFor(() => expect(screen.getByText("System Overview")).toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: /^unlink$/i }));
    expect(api.delete).not.toHaveBeenCalled();
    expect(navigateMock).not.toHaveBeenCalled();
  });

  it("still opens the diagram when its row is clicked", async () => {
    renderTab();
    await waitFor(() => expect(screen.getByText("System Overview")).toBeInTheDocument());
    fireEvent.click(screen.getByText("System Overview"));
    expect(navigateMock).toHaveBeenCalledWith("/diagrams/diag-1");
  });
});

describe("ResourcesTab — groups, sorting and row details (#1573)", () => {
  const type = (
    kind: ResourceType["kind"],
    key: string,
    label: string,
    sort_order: number,
    is_enabled = true,
  ): ResourceType => ({
    id: `${kind}-${key}`,
    kind,
    key,
    label,
    description: null,
    icon: null,
    is_enabled,
    built_in: true,
    sort_order,
    translations: {},
  });
  const link = (id: string, name: string, linkType: string, day: number, extra = {}) => ({
    id,
    card_id: CARD_ID,
    name,
    url: `https://www.${id}.example.com/page`,
    type: linkType,
    created_by: "user-1",
    creator_name: "Ann Lee",
    created_at: `2025-10-0${day}T12:00:00Z`,
    ...extra,
  });
  const file = (id: string, name: string, category: string | null, day: number) => ({
    ...mockFiles[0],
    id,
    name,
    category,
    created_at: `2025-10-0${day}T12:00:00Z`,
  });

  const LINKS = [
    link("l1", "Zeta", "contract", 3),
    link("l2", "Plain", "link", 4),
    link("l3", "Runbook 10", "operations", 2),
    link("l4", "Runbook 2", "operations", 1),
  ];
  const FILES = [file("f1", "a.pdf", "design", 1), file("f2", "b.pdf", null, 3)];

  function serve(links: unknown[], files: unknown[]) {
    vi.mocked(api.get).mockImplementation((url: string) => {
      if (url === `/cards/${CARD_ID}/file-attachments`) return Promise.resolve(files);
      if (url === `/cards/${CARD_ID}/documents`) return Promise.resolve(links);
      if (url === `/diagrams?card_id=${CARD_ID}`) return Promise.resolve([]);
      return Promise.reject(new Error(`no mock for ${url}`));
    });
  }

  /** One section's list, line by line: headings as "Label|count", rows by their name. */
  function lines(nameInSection: string): string[] {
    const list = screen.getByText(nameInSection).closest("ul") as HTMLElement;
    return [...list.children].map((li) => {
      const primary = li.querySelector(".MuiListItemText-primary");
      if (primary) return primary.textContent ?? "";
      return [...li.children].map((child) => child.textContent).join("|");
    });
  }

  async function pickSort(current: RegExp, next: string) {
    fireEvent.click(screen.getByRole("button", { name: current }));
    fireEvent.click(await screen.findByRole("menuitemradio", { name: next }));
  }

  beforeEach(() => {
    window.localStorage.clear();
    // Labels in reverse alphabetical order, so only `sort_order` explains the groups.
    invalidateResourceTypes([
      type("link_type", "contract", "Contract", 20),
      type("link_type", "operations", "Operations", 10, false),
      type("file_category", "design", "Design", 10),
    ]);
    serve(LINKS, FILES);
  });

  afterEach(() => {
    invalidateResourceTypes([]);
    window.localStorage.clear();
  });

  it("groups links in the admin's order, links by name and untyped ones last", async () => {
    renderTab();
    await screen.findByText("Zeta");
    expect(lines("Zeta")).toEqual([
      "Operations|2",
      "Runbook 2",
      "Runbook 10",
      "Contract|1",
      "Zeta",
      "No type|1",
      "Plain",
    ]);
  });

  it("groups files by category, files without one last", async () => {
    renderTab();
    await screen.findByText("a.pdf");
    expect(lines("a.pdf")).toEqual(["Design|1", "a.pdf", "No category|1", "b.pdf"]);
  });

  it("shows a plain list, without headings, when nothing has a type", async () => {
    serve([link("l1", "Beta", "link", 1), link("l2", "Alpha", "", 2)], [
      file("f1", "old.pdf", null, 1),
      file("f2", "new.pdf", null, 2),
    ]);
    renderTab();
    await screen.findByText("Beta");
    await screen.findByText("old.pdf");
    expect(lines("Beta")).toEqual(["Alpha", "Beta"]);
    expect(lines("old.pdf")).toEqual(["new.pdf", "old.pdf"]);
  });

  it("re-sorts one section, leaves the other alone and remembers the choice", async () => {
    serve(LINKS, [file("f1", "a.pdf", null, 1), file("f2", "b.pdf", null, 3)]);
    renderTab();
    await screen.findByText("Zeta");
    await screen.findByText("a.pdf");

    await pickSort(/sort: name$/i, "Newest first");
    expect(lines("Zeta").slice(0, 3)).toEqual(["Operations|2", "Runbook 10", "Runbook 2"]);
    expect(lines("a.pdf")).toEqual(["b.pdf", "a.pdf"]);
    expect(JSON.parse(window.localStorage.getItem(RESOURCE_SORT_KEY) ?? "")).toEqual({
      links: "newest",
      files: "newest",
    });
  });

  it("re-sorts the files from their own menu", async () => {
    serve([], [file("f1", "a.pdf", null, 1), file("f2", "b.pdf", null, 3)]);
    renderTab();
    await screen.findByText("a.pdf");
    await pickSort(/sort: newest first$/i, "Oldest first");
    expect(lines("a.pdf")).toEqual(["a.pdf", "b.pdf"]);
    expect(JSON.parse(window.localStorage.getItem(RESOURCE_SORT_KEY) ?? "")).toEqual({
      links: "name",
      files: "oldest",
    });
  });

  it("starts from the remembered choice", async () => {
    window.localStorage.setItem(RESOURCE_SORT_KEY, '{"links":"newest","files":"name"}');
    renderTab();
    await screen.findByText("Zeta");
    expect(lines("Zeta").slice(0, 3)).toEqual(["Operations|2", "Runbook 10", "Runbook 2"]);
    expect(screen.getByRole("button", { name: /sort: newest first$/i })).toBeInTheDocument();
  });

  it("lets a reader sort without offering any edit", async () => {
    renderTab({ canManageDocuments: false });
    await screen.findByText("Zeta");
    await screen.findByText("a.pdf");
    expect(screen.getAllByRole("button", { name: /sort:/i })).toHaveLength(2);
    expect(screen.queryByRole("button", { name: /add link|upload file|edit|delete/i })).toBeNull();
  });

  it("offers no sort menu for a single row", async () => {
    serve([LINKS[0]], [FILES[0]]);
    renderTab();
    await screen.findByText("Zeta");
    await screen.findByText("a.pdf");
    expect(screen.queryByRole("button", { name: /sort:/i })).toBeNull();
    expect(screen.getByRole("button", { name: /add link/i })).toBeInTheDocument();
  });

  it("says where a link goes, when it was added and by whom", async () => {
    serve(
      [
        link("l1", "Full", "link", 1),
        link("l2", "Bare", "link", 2, { url: null, creator_name: null }),
      ],
      [file("f1", "a.pdf", null, 3)],
    );
    renderTab();
    const details = (name: string) =>
      screen.getByText(name).closest("li")?.querySelector(".MuiListItemText-secondary")
        ?.textContent;
    await screen.findByText("Full");
    await screen.findByText("a.pdf");
    expect(details("Full")).toBe("l1.example.com·01 Oct 2025·Ann Lee");
    // Nothing known, nothing shown: no stray separator either.
    expect(details("Bare")).toBe("02 Oct 2025");
    expect(details("a.pdf")).toBe("200.0 KB·03 Oct 2025·Admin");
    expect(screen.getByRole("link", { name: "Full" })).toHaveAttribute(
      "href",
      "https://www.l1.example.com/page",
    );
  });
});
