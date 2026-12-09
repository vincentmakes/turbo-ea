import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/api/client", () => ({ api: { getRaw: vi.fn() } }));

import { api } from "@/api/client";
import { downloadFile, fetchFileBlob, saveBlob } from "@/lib/fileDownload";

const blob = new Blob(["bytes"], { type: "application/pdf" });
const response = { blob: async () => blob } as never;

let clicked: { href: string; download: string }[];
let createUrl: ReturnType<typeof vi.fn>;
let revokeUrl: ReturnType<typeof vi.fn>;
const original = { create: URL.createObjectURL, revoke: URL.revokeObjectURL };

beforeEach(() => {
  vi.mocked(api.getRaw).mockReset();
  clicked = [];
  createUrl = vi.fn(() => "blob:made");
  revokeUrl = vi.fn();
  Object.assign(URL, { createObjectURL: createUrl, revokeObjectURL: revokeUrl });
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    // Read at click time: the URL must still be alive when the browser takes it.
    expect(revokeUrl).not.toHaveBeenCalled();
    clicked.push({ href: this.href, download: this.download });
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  Object.assign(URL, { createObjectURL: original.create, revokeObjectURL: original.revoke });
});

describe("fetchFileBlob", () => {
  it("fetches the path and returns the body as a blob", async () => {
    vi.mocked(api.getRaw).mockResolvedValue(response);
    await expect(fetchFileBlob("/file-attachments/f1/download")).resolves.toBe(blob);
    expect(api.getRaw).toHaveBeenCalledTimes(1);
    expect(api.getRaw).toHaveBeenCalledWith("/file-attachments/f1/download");
  });

  it("forwards an abort signal", async () => {
    vi.mocked(api.getRaw).mockResolvedValue(response);
    const { signal } = new AbortController();
    await fetchFileBlob("/adr/a1/files/f1/download", signal);
    expect(api.getRaw).toHaveBeenCalledWith("/adr/a1/files/f1/download", { signal });
  });

  it("rejects when the request fails", async () => {
    vi.mocked(api.getRaw).mockRejectedValue(new Error("gone"));
    await expect(fetchFileBlob("/x")).rejects.toThrow("gone");
  });
});

describe("saveBlob", () => {
  it("clicks a temporary link named after the file, then frees the URL", () => {
    saveBlob(blob, "report.pdf");
    expect(createUrl).toHaveBeenCalledWith(blob);
    expect(clicked).toEqual([{ href: "blob:made", download: "report.pdf" }]);
    expect(revokeUrl).toHaveBeenCalledWith("blob:made");
  });
});

describe("downloadFile", () => {
  it("fetches the file and saves it under its name", async () => {
    vi.mocked(api.getRaw).mockResolvedValue(response);
    await downloadFile("/file-attachments/f1/download", "report.pdf");
    expect(api.getRaw).toHaveBeenCalledWith("/file-attachments/f1/download");
    expect(createUrl).toHaveBeenCalledWith(blob);
    expect(clicked).toEqual([{ href: "blob:made", download: "report.pdf" }]);
  });

  it("saves nothing when the fetch fails", async () => {
    vi.mocked(api.getRaw).mockRejectedValue(new Error("gone"));
    await expect(downloadFile("/x", "x.pdf")).rejects.toThrow("gone");
    expect(clicked).toEqual([]);
  });
});
