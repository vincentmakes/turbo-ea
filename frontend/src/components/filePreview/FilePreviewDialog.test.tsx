import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("@/api/client", () => import("@/test/apiMock").then((m) => m.apiClientModule()));
// The heavy renderers have their own tests; here they only say what they were given.
vi.mock("./SheetPreview", () => ({
  default: ({ blob, mimeType }: { blob: Blob; mimeType: string }) => (
    <div data-testid="sheet-stub">{`${mimeType}|${blob.type}|${blob.size}`}</div>
  ),
}));
vi.mock("./PdfPreview", () => ({
  default: ({ blob }: { blob: Blob }) => (
    <div data-testid="pdf-stub">{`${blob.type}|${blob.size}`}</div>
  ),
}));

import type { PreviewFile } from "@/lib/filePreview";
import { mockApi } from "@/test/apiMock";
import { setViewportWidth } from "@/test/matchMedia";

import FilePreviewDialog from "./FilePreviewDialog";

const PATH = "/file-attachments/f1/download";
const file = (over: Partial<PreviewFile> = {}): PreviewFile => ({
  name: "notes.txt",
  mimeType: "text/plain",
  size: 2048,
  downloadPath: PATH,
  ...over,
});
const serve = (path: string, blob: Blob) => mockApi.on("getRaw", path, { blob: async () => blob });

const original = { create: URL.createObjectURL, revoke: URL.revokeObjectURL };
let createUrl: ReturnType<typeof vi.fn>;
let saved: { href: string; download: string }[];

beforeEach(() => {
  mockApi.reset();
  createUrl = vi.fn((b: Blob) => `blob:${b.type}:${b.size}`);
  saved = [];
  Object.assign(URL, { createObjectURL: createUrl, revokeObjectURL: vi.fn() });
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    saved.push({ href: this.href, download: this.download });
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  Object.assign(URL, { createObjectURL: original.create, revokeObjectURL: original.revoke });
});

describe("FilePreviewDialog — frame", () => {
  it("renders nothing and fetches nothing without a file", () => {
    render(<FilePreviewDialog file={null} onClose={vi.fn()} />);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(mockApi.callsOf("getRaw")).toHaveLength(0);
  });

  it("is a dialog named after the file, showing its size", async () => {
    serve(PATH, new Blob(["hello"]));
    render(<FilePreviewDialog file={file()} onClose={vi.fn()} />);
    const dialog = screen.getByRole("dialog", { name: "notes.txt" });
    expect(within(dialog).getByRole("heading", { name: "notes.txt" })).toHaveAttribute(
      "title",
      "notes.txt",
    );
    expect(within(dialog).getByText("2 KB")).toBeInTheDocument();
    expect(await within(dialog).findByTestId("file-preview-text")).toHaveTextContent("hello");
  });

  it("shows no size when the list did not give one, and still shows zero bytes", async () => {
    serve(PATH, new Blob(["x"]));
    const { rerender } = render(<FilePreviewDialog file={file({ size: null })} onClose={vi.fn()} />);
    await screen.findByTestId("file-preview-text");
    expect(screen.queryByText(/\d (B|KB)$/)).not.toBeInTheDocument();
    rerender(<FilePreviewDialog file={file({ size: 0 })} onClose={vi.fn()} />);
    expect(screen.getByText("0 B")).toBeInTheDocument();
  });

  it("shows the format's icon, and a generic one for a type it does not know", async () => {
    serve(PATH, new Blob(["x"]));
    const { rerender } = render(
      <FilePreviewDialog file={file({ mimeType: "application/pdf" })} onClose={vi.fn()} />,
    );
    const title = () => screen.getByRole("heading", { name: "notes.txt" }).closest(".MuiDialogTitle-root")!;
    expect(within(title() as HTMLElement).getByText("picture_as_pdf")).toBeInTheDocument();
    rerender(<FilePreviewDialog file={file({ mimeType: "application/x-unknown" })} onClose={vi.fn()} />);
    expect(within(title() as HTMLElement).getByText("description")).toBeInTheDocument();
  });

  it("closes from its close button", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    serve(PATH, new Blob(["x"]));
    render(<FilePreviewDialog file={file()} onClose={onClose} />);
    await user.click(screen.getByRole("button", { name: "Close" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("closes on Escape", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    serve(PATH, new Blob(["x"]));
    render(<FilePreviewDialog file={file()} onClose={onClose} />);
    await screen.findByTestId("file-preview-text");
    await user.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("is a fixed-height window on a desktop and fills a phone's screen", async () => {
    serve(PATH, new Blob(["x"]));
    const { unmount } = render(<FilePreviewDialog file={file()} onClose={vi.fn()} />);
    const paper = () => screen.getByRole("dialog");
    expect(paper()).not.toHaveClass("MuiDialog-paperFullScreen");
    expect(paper()).toHaveClass("MuiDialog-paperWidthLg", "MuiDialog-paperFullWidth");
    expect(paper().querySelector(".MuiDialogContent-root")).toHaveStyle({ height: "78vh" });
    unmount();

    setViewportWidth(400);
    render(<FilePreviewDialog file={file()} onClose={vi.fn()} />);
    expect(paper()).toHaveClass("MuiDialog-paperFullScreen");
    expect(paper().querySelector(".MuiDialogContent-root")).toHaveStyle({ height: "auto" });
  });
});

describe("FilePreviewDialog — loading the file", () => {
  it("fetches the file once from its download route, showing a spinner meanwhile", async () => {
    let finish!: (r: unknown) => void;
    mockApi.on("getRaw", PATH, () => new Promise((resolve) => (finish = resolve)));
    render(<FilePreviewDialog file={file()} onClose={vi.fn()} />);
    expect(screen.getByRole("progressbar", { name: "Loading preview" })).toBeInTheDocument();
    expect(screen.queryByTestId("file-preview-text")).not.toBeInTheDocument();
    await waitFor(() => expect(finish).toBeDefined());

    finish({ blob: async () => new Blob(["done"]) });
    expect(await screen.findByTestId("file-preview-text")).toHaveTextContent("done");
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
    expect(mockApi.callsOf("getRaw").map((c) => c.path)).toEqual([PATH]);
  });

  it("says the file could not be loaded when the request fails", async () => {
    mockApi.fail("getRaw", PATH, 404, "Not found");
    render(<FilePreviewDialog file={file()} onClose={vi.fn()} />);
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("The file could not be loaded.");
    expect(alert).toHaveClass("MuiAlert-colorError");
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
  });

  it("loads the next file when the file changes, and never shows the previous one's bytes", async () => {
    serve(PATH, new Blob(["first file"]));
    let finish!: (r: unknown) => void;
    mockApi.on("getRaw", "/adr/a1/files/f2/download", () => new Promise((r) => (finish = r)));
    const { rerender } = render(<FilePreviewDialog file={file()} onClose={vi.fn()} />);
    expect(await screen.findByTestId("file-preview-text")).toHaveTextContent("first file");

    rerender(
      <FilePreviewDialog
        file={file({ name: "second.txt", downloadPath: "/adr/a1/files/f2/download" })}
        onClose={vi.fn()}
      />,
    );
    expect(screen.getByRole("dialog", { name: "second.txt" })).toBeInTheDocument();
    expect(screen.queryByText("first file")).not.toBeInTheDocument();
    expect(screen.getByRole("progressbar")).toBeInTheDocument();
    await waitFor(() => expect(finish).toBeDefined());
    finish({ blob: async () => new Blob(["second file"]) });
    expect(await screen.findByTestId("file-preview-text")).toHaveTextContent("second file");
  });

  it("clears a failure when another file is opened", async () => {
    mockApi.fail("getRaw", PATH, 500, "boom");
    serve("/file-attachments/f2/download", new Blob(["fine"]));
    const { rerender } = render(<FilePreviewDialog file={file()} onClose={vi.fn()} />);
    await screen.findByRole("alert");
    rerender(
      <FilePreviewDialog
        file={file({ downloadPath: "/file-attachments/f2/download" })}
        onClose={vi.fn()}
      />,
    );
    expect(await screen.findByTestId("file-preview-text")).toHaveTextContent("fine");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("fetches again when the same file is reopened", async () => {
    serve(PATH, new Blob(["x"]));
    const { rerender } = render(<FilePreviewDialog file={file()} onClose={vi.fn()} />);
    await screen.findByTestId("file-preview-text");
    rerender(<FilePreviewDialog file={null} onClose={vi.fn()} />);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    rerender(<FilePreviewDialog file={file()} onClose={vi.fn()} />);
    await screen.findByTestId("file-preview-text");
    expect(mockApi.callsOf("getRaw")).toHaveLength(2);
  });

  it("ignores an answer that arrives after the dialog closed", async () => {
    let finish!: (r: unknown) => void;
    mockApi.on("getRaw", PATH, () => new Promise((resolve) => (finish = resolve)));
    const { rerender } = render(<FilePreviewDialog file={file()} onClose={vi.fn()} />);
    await waitFor(() => expect(finish).toBeDefined());
    rerender(<FilePreviewDialog file={null} onClose={vi.fn()} />);
    finish({ blob: async () => new Blob(["late"]) });
    // Reopened on another file: the late bytes must not be shown for it.
    let finishOther!: (r: unknown) => void;
    mockApi.on("getRaw", "/other", () => new Promise((resolve) => (finishOther = resolve)));
    rerender(<FilePreviewDialog file={file({ downloadPath: "/other" })} onClose={vi.fn()} />);
    await waitFor(() => expect(finishOther).toBeDefined());
    expect(screen.queryByText("late")).not.toBeInTheDocument();
    expect(screen.getByRole("progressbar")).toBeInTheDocument();
  });
});

describe("FilePreviewDialog — what it shows", () => {
  it("shows a picture as an <img> of the stored type", async () => {
    // A proxy rewrote the header: the stored type still decides.
    serve(PATH, new Blob(["<svg/>"], { type: "application/octet-stream" }));
    render(
      <FilePreviewDialog
        file={file({ name: "logo.svg", mimeType: "image/svg+xml" })}
        onClose={vi.fn()}
      />,
    );
    const img = await screen.findByRole("img", { name: "logo.svg" });
    expect(img).toHaveAttribute("src", "blob:image/svg+xml:6");
    expect(createUrl.mock.calls[0][0].type).toBe("image/svg+xml");
  });

  it("uses the fetched blob as it is when its type already matches", async () => {
    const blob = new Blob(["png"], { type: "image/png" });
    serve(PATH, blob);
    render(
      <FilePreviewDialog file={file({ name: "a.png", mimeType: "image/png" })} onClose={vi.fn()} />,
    );
    await screen.findByRole("img", { name: "a.png" });
    expect(createUrl.mock.calls[0][0]).toBe(blob);
  });

  it("re-indents a JSON file", async () => {
    serve(PATH, new Blob(['{"a":1}']));
    render(
      <FilePreviewDialog
        file={file({ name: "c.json", mimeType: "application/json" })}
        onClose={vi.fn()}
      />,
    );
    expect((await screen.findByTestId("file-preview-text")).textContent).toBe('{\n  "a": 1\n}');
  });

  it("hands a spreadsheet to the sheet preview", async () => {
    serve(PATH, new Blob(["a,b"], { type: "text/csv; charset=utf-8" }));
    render(
      <FilePreviewDialog file={file({ name: "d.csv", mimeType: "text/csv" })} onClose={vi.fn()} />,
    );
    expect(await screen.findByTestId("sheet-stub")).toHaveTextContent("text/csv|text/csv|3");
    expect(screen.queryByTestId("pdf-stub")).not.toBeInTheDocument();
  });

  it("hands a PDF to the PDF preview", async () => {
    serve(PATH, new Blob(["%PDF"], { type: "application/pdf" }));
    render(
      <FilePreviewDialog
        file={file({ name: "r.pdf", mimeType: "application/pdf" })}
        onClose={vi.fn()}
      />,
    );
    expect(await screen.findByTestId("pdf-stub")).toHaveTextContent("application/pdf|4");
    expect(screen.queryByTestId("sheet-stub")).not.toBeInTheDocument();
  });

  it("says a format it cannot draw has to be downloaded", async () => {
    serve(PATH, new Blob(["PK"]));
    render(
      <FilePreviewDialog
        file={file({
          name: "deck.pptx",
          mimeType: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
        })}
        onClose={vi.fn()}
      />,
    );
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("This file cannot be shown here. Download it to open it.");
    expect(alert).toHaveClass("MuiAlert-colorWarning");
  });
});

describe("FilePreviewDialog — Download", () => {
  it("saves the bytes it already holds, without asking the server again", async () => {
    const user = userEvent.setup();
    const blob = new Blob(["hello"], { type: "text/plain" });
    serve(PATH, blob);
    render(<FilePreviewDialog file={file()} onClose={vi.fn()} />);
    await screen.findByTestId("file-preview-text");
    await user.click(screen.getByRole("button", { name: "Download" }));
    expect(saved).toEqual([{ href: "blob:text/plain:5", download: "notes.txt" }]);
    expect(createUrl).toHaveBeenCalledWith(blob);
    expect(mockApi.callsOf("getRaw")).toHaveLength(1);
  });

  it("fetches the file itself while the preview is still loading", async () => {
    const user = userEvent.setup();
    let asked = 0;
    mockApi.on("getRaw", PATH, () => {
      asked += 1;
      // The preview's own request never answers; the download's does.
      return asked === 1
        ? new Promise(() => {})
        : { blob: async () => new Blob(["bytes"], { type: "text/plain" }) };
    });
    render(<FilePreviewDialog file={file()} onClose={vi.fn()} />);
    await waitFor(() => expect(asked).toBe(1));
    await user.click(screen.getByRole("button", { name: "Download" }));
    await waitFor(() =>
      expect(saved).toEqual([{ href: "blob:text/plain:5", download: "notes.txt" }]),
    );
    expect(asked).toBe(2);
  });

  it("says so when that download fails too", async () => {
    const user = userEvent.setup();
    let asked = 0;
    mockApi.on("getRaw", PATH, () => {
      asked += 1;
      if (asked === 1) return new Promise(() => {});
      throw new Error("gone");
    });
    render(<FilePreviewDialog file={file()} onClose={vi.fn()} />);
    await waitFor(() => expect(asked).toBe(1));
    await user.click(screen.getByRole("button", { name: "Download" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("The file could not be loaded.");
    expect(saved).toEqual([]);
  });
});
