import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";

import { MAX_TEXT_PREVIEW_BYTES } from "@/lib/filePreview";

import TextPreview from "./TextPreview";

const TRUNCATED = "Only the beginning of this file is shown. Download it to read all of it.";

describe("TextPreview", () => {
  it("shows a spinner, then the file's text as written", async () => {
    render(<TextPreview blob={new Blob(["line one\n  line two\n"])} mimeType="text/plain" />);
    expect(screen.getByRole("progressbar", { name: "Loading preview" })).toBeInTheDocument();
    const pre = await screen.findByTestId("file-preview-text");
    expect(pre.tagName).toBe("PRE");
    expect(pre.textContent).toBe("line one\n  line two\n");
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("puts markup in the file on screen as text, never as elements", async () => {
    const source = '# Title\n<script>alert(1)</script><img src=x onerror="alert(2)">';
    render(<TextPreview blob={new Blob([source])} mimeType="text/markdown" />);
    const pre = await screen.findByTestId("file-preview-text");
    expect(pre.textContent).toBe(source);
    expect(pre.children).toHaveLength(0);
    expect(document.querySelector("script, img")).toBeNull();
  });

  it("re-indents JSON", async () => {
    render(<TextPreview blob={new Blob(['{"a":{"b":1}}'])} mimeType="application/json" />);
    const pre = await screen.findByTestId("file-preview-text");
    expect(pre.textContent).toBe('{\n  "a": {\n    "b": 1\n  }\n}');
  });

  it("leaves JSON-looking text of another type as written", async () => {
    render(<TextPreview blob={new Blob(['{"a":1}'])} mimeType="text/plain" />);
    expect((await screen.findByTestId("file-preview-text")).textContent).toBe('{"a":1}');
  });

  it("cuts a long file and says so", async () => {
    const blob = new Blob(["a".repeat(MAX_TEXT_PREVIEW_BYTES), "TAIL"]);
    render(<TextPreview blob={blob} mimeType="text/plain" />);
    const pre = await screen.findByTestId("file-preview-text");
    expect(pre.textContent).toHaveLength(MAX_TEXT_PREVIEW_BYTES);
    expect(pre.textContent?.endsWith("TAIL")).toBe(false);
    expect(screen.getByRole("alert")).toHaveTextContent(TRUNCATED);
  });

  it("shows a cut-off JSON file as written instead of re-indenting it", async () => {
    // Valid JSON once the padding is cut away, so only the size decides.
    const blob = new Blob(['{"a":1}', " ".repeat(MAX_TEXT_PREVIEW_BYTES)]);
    render(<TextPreview blob={blob} mimeType="application/json" />);
    const pre = await screen.findByTestId("file-preview-text");
    expect(pre.textContent?.startsWith('{"a":1} ')).toBe(true);
    expect(screen.getByRole("alert")).toHaveTextContent(TRUNCATED);
  });

  it("says the file cannot be shown when its bytes cannot be read", async () => {
    const unreadable = {
      arrayBuffer: () => Promise.reject(new Error("unreadable")),
    } as unknown as Blob;
    render(<TextPreview blob={unreadable} mimeType="text/plain" />);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "This file cannot be shown here. Download it to open it.",
    );
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
    expect(screen.queryByTestId("file-preview-text")).not.toBeInTheDocument();
  });

  it("shows the next file's text when the file changes", async () => {
    const { rerender } = render(<TextPreview blob={new Blob(["first"])} mimeType="text/plain" />);
    expect((await screen.findByTestId("file-preview-text")).textContent).toBe("first");
    rerender(<TextPreview blob={new Blob(['{"b":2}'])} mimeType="application/json" />);
    expect(await screen.findByText(/"b": 2/)).toBeInTheDocument();
  });
});
