import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("./pdfjs", () => ({ openPdf: vi.fn() }));

import PdfPreview from "./PdfPreview";
import { openPdf, type PdfDocument } from "./pdfjs";

const UNAVAILABLE = "This file cannot be shown here. Download it to open it.";

interface FakeDoc extends PdfDocument {
  renders: { page: number; canvas: HTMLCanvasElement; scale: number; cancel: ReturnType<typeof vi.fn> }[];
  close: ReturnType<typeof vi.fn>;
}

function fakeDoc(
  pageCount: number,
  sizes: Record<number, { width: number; height: number }> = {},
  renderResult: () => Promise<void> = () => Promise.resolve(),
): FakeDoc {
  const doc: FakeDoc = {
    pageCount,
    renders: [],
    close: vi.fn(),
    page: vi.fn(async (n: number) => ({
      ...(sizes[n] ?? { width: 600, height: 800 }),
      render: (canvas: HTMLCanvasElement, scale: number) => {
        const cancel = vi.fn();
        doc.renders.push({ page: n, canvas, scale, cancel });
        return { promise: renderResult(), cancel };
      },
    })),
  };
  return doc;
}

const blob = new Blob(["%PDF-1.7"], { type: "application/pdf" });
const pages = () => screen.getAllByTestId("file-preview-pdf-page");
const zoom = () => screen.getByTestId("file-preview-pdf-zoom").textContent;

/** Give the scroll container a width, as a laid-out dialog would. */
function layOut(width: number) {
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(width);
}

beforeEach(() => {
  vi.mocked(openPdf).mockReset();
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("PdfPreview — opening a document", () => {
  it("shows a spinner, then every page and the page count", async () => {
    const doc = fakeDoc(3);
    vi.mocked(openPdf).mockResolvedValue(doc);
    render(<PdfPreview blob={blob} />);
    expect(screen.getByRole("progressbar", { name: "Loading preview" })).toBeInTheDocument();

    expect(await screen.findByText("3 pages")).toBeInTheDocument();
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
    expect(pages()).toHaveLength(3);
    expect(vi.mocked(openPdf).mock.calls[0][0]).toBeInstanceOf(ArrayBuffer);
    expect(vi.mocked(openPdf).mock.calls[0][0].byteLength).toBe(8);

    // Each page is drawn into its own labelled canvas.
    await waitFor(() => expect(doc.renders.map((r) => r.page).sort()).toEqual([1, 2, 3]));
    for (const n of [1, 2, 3]) {
      const canvas = screen.getByRole("img", { name: `Page ${n}` });
      expect(canvas.tagName).toBe("CANVAS");
      expect(doc.renders.find((r) => r.page === n)?.canvas).toBe(canvas);
    }
  });

  it("counts a single page in the singular", async () => {
    vi.mocked(openPdf).mockResolvedValue(fakeDoc(1));
    render(<PdfPreview blob={blob} />);
    expect(await screen.findByText("1 page")).toBeInTheDocument();
  });

  it("says the file cannot be shown when it does not open", async () => {
    vi.mocked(openPdf).mockRejectedValue(new Error("No password given"));
    render(<PdfPreview blob={blob} />);
    expect(await screen.findByRole("alert")).toHaveTextContent(UNAVAILABLE);
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
  });

  it("frees a document whose first page cannot be read", async () => {
    const doc = fakeDoc(2);
    vi.mocked(doc.page).mockRejectedValue(new Error("bad page tree"));
    vi.mocked(openPdf).mockResolvedValue(doc);
    render(<PdfPreview blob={blob} />);
    expect(await screen.findByRole("alert")).toHaveTextContent(UNAVAILABLE);
    expect(doc.close).toHaveBeenCalledTimes(1);
  });

  it("frees the document when the preview closes", async () => {
    const doc = fakeDoc(1);
    vi.mocked(openPdf).mockResolvedValue(doc);
    const { unmount } = render(<PdfPreview blob={blob} />);
    await screen.findByText("1 page");
    expect(doc.close).not.toHaveBeenCalled();
    unmount();
    expect(doc.close).toHaveBeenCalledTimes(1);
  });

  it("frees a document that finishes opening after the preview closed", async () => {
    const doc = fakeDoc(1);
    let finish!: (d: PdfDocument) => void;
    vi.mocked(openPdf).mockReturnValue(new Promise((resolve) => (finish = resolve)));
    const { unmount } = render(<PdfPreview blob={blob} />);
    await waitFor(() => expect(openPdf).toHaveBeenCalled());
    unmount();
    await act(async () => finish(doc));
    await waitFor(() => expect(doc.close).toHaveBeenCalledTimes(1));
  });

  it("replaces the document when another file is shown, freeing the first", async () => {
    const first = fakeDoc(2);
    const second = fakeDoc(5);
    vi.mocked(openPdf).mockResolvedValueOnce(first).mockResolvedValueOnce(second);
    const { rerender } = render(<PdfPreview blob={blob} />);
    await screen.findByText("2 pages");
    rerender(<PdfPreview blob={new Blob(["%PDF-other"])} />);
    expect(await screen.findByText("5 pages")).toBeInTheDocument();
    // The first document is freed by an effect, which runs after the new pages are on screen.
    await waitFor(() => expect(first.close).toHaveBeenCalledTimes(1));
    expect(second.close).not.toHaveBeenCalled();
    expect(pages()).toHaveLength(5);
  });
});

describe("PdfPreview — page sizes", () => {
  it("sizes each page from its own dimensions at the current scale", async () => {
    const doc = fakeDoc(2, { 2: { width: 800, height: 600 } });
    vi.mocked(openPdf).mockResolvedValue(doc);
    render(<PdfPreview blob={blob} />);
    await screen.findByText("2 pages");
    await waitFor(() => expect(doc.renders).toHaveLength(2));
    // No layout under the test DOM: the scale is 1.
    expect(zoom()).toBe("100%");
    expect(screen.getByRole("img", { name: "Page 1" })).toHaveStyle({
      width: "600px",
      height: "800px",
    });
    await waitFor(() =>
      expect(screen.getByRole("img", { name: "Page 2" })).toHaveStyle({
        width: "800px",
        height: "600px",
      }),
    );
    expect(doc.renders.every((r) => r.scale === 1)).toBe(true);
  });

  it("rounds a page's size down to whole pixels", async () => {
    const doc = fakeDoc(1, { 1: { width: 595.5, height: 841.9 } });
    vi.mocked(openPdf).mockResolvedValue(doc);
    render(<PdfPreview blob={blob} />);
    await screen.findByText("1 page");
    expect(screen.getByRole("img", { name: "Page 1" })).toHaveStyle({
      width: "595px",
      height: "841px",
    });
  });

  it("says which page could not be drawn, and still draws the others", async () => {
    const doc = fakeDoc(2);
    const page = vi.mocked(doc.page).getMockImplementation()!;
    vi.mocked(doc.page).mockImplementation(async (n) => {
      if (n === 2 && vi.mocked(doc.page).mock.calls.length > 1) throw new Error("bad page");
      return page(n);
    });
    vi.mocked(openPdf).mockResolvedValue(doc);
    render(<PdfPreview blob={blob} />);
    expect(await screen.findByText("Page 2 could not be shown.")).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Page 1" })).toBeInTheDocument();
    expect(screen.queryByRole("img", { name: "Page 2" })).not.toBeInTheDocument();
  });

  it("says so when a page's drawing fails", async () => {
    const doc = fakeDoc(1, {}, () => Promise.reject(new Error("corrupt")));
    vi.mocked(openPdf).mockResolvedValue(doc);
    render(<PdfPreview blob={blob} />);
    expect(await screen.findByText("Page 1 could not be shown.")).toBeInTheDocument();
  });
});

describe("PdfPreview — zoom", () => {
  it("zooms in and out by a quarter, redrawing each page on a fresh canvas", async () => {
    const user = userEvent.setup();
    const doc = fakeDoc(1);
    vi.mocked(openPdf).mockResolvedValue(doc);
    render(<PdfPreview blob={blob} />);
    await screen.findByText("1 page");
    await waitFor(() => expect(doc.renders).toHaveLength(1));
    const firstCanvas = doc.renders[0].canvas;

    await user.click(screen.getByRole("button", { name: "Zoom in" }));
    expect(zoom()).toBe("125%");
    await waitFor(() => expect(doc.renders).toHaveLength(2));
    expect(doc.renders[1].scale).toBe(1.25);
    // The old render is cancelled, and pdf.js gets a canvas it has not used.
    expect(doc.renders[0].cancel).toHaveBeenCalledTimes(1);
    expect(doc.renders[1].canvas).not.toBe(firstCanvas);
    expect(screen.getByRole("img", { name: "Page 1" })).toHaveStyle({
      width: "750px",
      height: "1000px",
    });

    await user.click(screen.getByRole("button", { name: "Zoom out" }));
    expect(zoom()).toBe("100%");
    await user.click(screen.getByRole("button", { name: "Zoom out" }));
    expect(zoom()).toBe("80%");
    await waitFor(() => expect(doc.renders.at(-1)?.scale).toBe(0.8));
  });

  it("stops at 400% and at 25%", async () => {
    const user = userEvent.setup();
    vi.mocked(openPdf).mockResolvedValue(fakeDoc(1));
    render(<PdfPreview blob={blob} />);
    await screen.findByText("1 page");
    const zoomIn = screen.getByRole("button", { name: "Zoom in" });
    const zoomOut = screen.getByRole("button", { name: "Zoom out" });
    expect(zoomIn).toBeEnabled();
    expect(zoomOut).toBeEnabled();

    for (let i = 0; i < 7; i++) await user.click(zoomIn);
    expect(zoom()).toBe("400%");
    expect(zoomIn).toBeDisabled();
    expect(zoomOut).toBeEnabled();

    for (let i = 0; i < 13; i++) await user.click(zoomOut);
    expect(zoom()).toBe("25%");
    expect(zoomOut).toBeDisabled();
    expect(zoomIn).toBeEnabled();
  });

  it("opens a small page no larger than 150%, and fits it to the width on request", async () => {
    const user = userEvent.setup();
    layOut(1232);
    const doc = fakeDoc(1);
    vi.mocked(openPdf).mockResolvedValue(doc);
    render(<PdfPreview blob={blob} />);
    await screen.findByText("1 page");
    // 1232 - 32 of room for a 600-wide page would be 200%.
    await waitFor(() => expect(zoom()).toBe("150%"));
    const fit = screen.getByRole("button", { name: "Fit to width" });
    expect(fit).toBeEnabled();

    await user.click(fit);
    expect(zoom()).toBe("200%");
    expect(fit).toBeDisabled();
    await waitFor(() => expect(doc.renders.at(-1)?.scale).toBe(2));

    // The reader's own zoom takes over from "fit" and the button comes back.
    await user.click(screen.getByRole("button", { name: "Zoom out" }));
    expect(zoom()).toBe("160%");
    expect(fit).toBeEnabled();
  });

  it("opens a wide page fitted to the width, with nothing left to fit", async () => {
    layOut(632);
    vi.mocked(openPdf).mockResolvedValue(fakeDoc(1, { 1: { width: 1200, height: 800 } }));
    render(<PdfPreview blob={blob} />);
    await screen.findByText("1 page");
    await waitFor(() => expect(zoom()).toBe("50%"));
    expect(screen.getByRole("button", { name: "Fit to width" })).toBeDisabled();
  });

  it("keeps the reader's place when the scale changes", async () => {
    const user = userEvent.setup();
    layOut(632);
    vi.mocked(openPdf).mockResolvedValue(fakeDoc(40));
    render(<PdfPreview blob={blob} />);
    await screen.findByText("40 pages");
    await waitFor(() => expect(zoom()).toBe("100%"));
    const scrollBox = pages()[0].parentElement as HTMLElement;
    scrollBox.scrollTop = 8000;
    scrollBox.scrollLeft = 40;

    await user.click(screen.getByRole("button", { name: "Zoom in" }));
    expect(zoom()).toBe("125%");
    expect(scrollBox.scrollTop).toBe(10000);
    expect(scrollBox.scrollLeft).toBe(50);

    await user.click(screen.getByRole("button", { name: "Zoom out" }));
    await user.click(screen.getByRole("button", { name: "Zoom out" }));
    expect(zoom()).toBe("80%");
    expect(scrollBox.scrollTop).toBe(6400);
    expect(scrollBox.scrollLeft).toBe(32);
  });

  it("leaves the scroll position alone when nothing about the scale changed", async () => {
    layOut(632);
    const doc = fakeDoc(3);
    vi.mocked(openPdf).mockResolvedValue(doc);
    const { rerender } = render(<PdfPreview blob={blob} />);
    await screen.findByText("3 pages");
    await waitFor(() => expect(zoom()).toBe("100%"));
    const scrollBox = pages()[0].parentElement as HTMLElement;
    const setTop = vi.fn();
    Object.defineProperty(scrollBox, "scrollTop", { get: () => 500, set: setTop, configurable: true });
    rerender(<PdfPreview blob={blob} />);
    expect(setTop).not.toHaveBeenCalled();
  });

  it("follows the container when it is resized, while fitted", async () => {
    const user = userEvent.setup();
    let resized: (() => void) | null = null;
    const disconnect = vi.fn();
    const observed: Element[] = [];
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(cb: () => void) {
          resized = cb;
        }
        observe(el: Element) {
          observed.push(el);
        }
        disconnect = disconnect;
      },
    );
    const width = vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(1232);
    vi.mocked(openPdf).mockResolvedValue(fakeDoc(1));
    const { unmount } = render(<PdfPreview blob={blob} />);
    await screen.findByText("1 page");
    await user.click(screen.getByRole("button", { name: "Fit to width" }));
    expect(zoom()).toBe("200%");
    expect(observed).toHaveLength(1);
    expect(observed[0]).toContainElement(pages()[0]);

    width.mockReturnValue(632);
    act(() => resized?.());
    expect(zoom()).toBe("100%");

    expect(disconnect).not.toHaveBeenCalled();
    unmount();
    expect(disconnect).toHaveBeenCalledTimes(1);
  });
});

describe("PdfPreview — drawing only what is near", () => {
  type Callback = (entries: { isIntersecting: boolean }[]) => void;
  let observers: { cb: Callback; el: Element; options: unknown; disconnect: ReturnType<typeof vi.fn> }[];

  beforeEach(() => {
    observers = [];
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        private entry: (typeof observers)[number];
        constructor(cb: Callback, options: unknown) {
          this.entry = { cb, el: document.body, options, disconnect: vi.fn() };
        }
        observe(el: Element) {
          this.entry.el = el;
          observers.push(this.entry);
        }
        disconnect() {
          this.entry.disconnect();
        }
      },
    );
  });

  const near = (index: number, ...states: boolean[]) =>
    act(() => observers[index].cb(states.map((isIntersecting) => ({ isIntersecting }))));

  it("draws a page when it comes near and drops its canvas when it leaves", async () => {
    const doc = fakeDoc(3);
    vi.mocked(openPdf).mockResolvedValue(doc);
    render(<PdfPreview blob={blob} />);
    await screen.findByText("3 pages");
    // Every page is watched, a screen ahead; none is drawn yet.
    expect(observers.map((o) => o.el)).toEqual(pages());
    // The margin is measured from the box the pages scroll in, not the window.
    const scrollBox = pages()[0].parentElement;
    for (const observer of observers) {
      expect(observer.options).toEqual({ root: scrollBox, rootMargin: "800px 0px" });
    }
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
    expect(doc.renders).toHaveLength(0);
    // A page keeps its place while it is not drawn.
    expect(pages()[1]).toHaveStyle({ width: "600px", height: "800px" });

    near(1, true);
    expect(await screen.findByRole("img", { name: "Page 2" })).toBeInTheDocument();
    await waitFor(() => expect(doc.renders.map((r) => r.page)).toEqual([2]));
    expect(screen.queryByRole("img", { name: "Page 1" })).not.toBeInTheDocument();

    near(1, false);
    expect(screen.queryByRole("img", { name: "Page 2" })).not.toBeInTheDocument();
    expect(doc.renders[0].cancel).toHaveBeenCalledTimes(1);
    expect(pages()[1]).toHaveStyle({ width: "600px", height: "800px" });
  });

  it("goes by the latest of several reports", async () => {
    const doc = fakeDoc(1);
    vi.mocked(openPdf).mockResolvedValue(doc);
    render(<PdfPreview blob={blob} />);
    await screen.findByText("1 page");
    near(0, false, true);
    expect(await screen.findByRole("img", { name: "Page 1" })).toBeInTheDocument();
    near(0, true, false);
    expect(screen.queryByRole("img", { name: "Page 1" })).not.toBeInTheDocument();
  });

  it("does not draw a page that left before its turn came", async () => {
    const doc = fakeDoc(1);
    let release!: () => void;
    const page = vi.mocked(doc.page).getMockImplementation()!;
    vi.mocked(openPdf).mockResolvedValue(doc);
    render(<PdfPreview blob={blob} />);
    await screen.findByText("1 page");
    vi.mocked(doc.page).mockImplementation(async (n) => {
      await new Promise<void>((resolve) => (release = resolve));
      return page(n);
    });
    near(0, true);
    await waitFor(() => expect(release).toBeDefined());
    near(0, false);
    await act(async () => release());
    expect(doc.renders).toHaveLength(0);
    expect(screen.queryByText("Page 1 could not be shown.")).not.toBeInTheDocument();
  });

  it("stops watching when the preview closes", async () => {
    vi.mocked(openPdf).mockResolvedValue(fakeDoc(2));
    const { unmount } = render(<PdfPreview blob={blob} />);
    await screen.findByText("2 pages");
    expect(observers).toHaveLength(2);
    unmount();
    for (const o of observers) expect(o.disconnect).toHaveBeenCalledTimes(1);
  });
});
