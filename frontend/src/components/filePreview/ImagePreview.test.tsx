import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";

import ImagePreview from "./ImagePreview";

const original = { create: URL.createObjectURL, revoke: URL.revokeObjectURL };
let createUrl: ReturnType<typeof vi.fn>;
let revokeUrl: ReturnType<typeof vi.fn>;

beforeEach(() => {
  let n = 0;
  createUrl = vi.fn(() => `blob:picture-${++n}`);
  revokeUrl = vi.fn();
  Object.assign(URL, { createObjectURL: createUrl, revokeObjectURL: revokeUrl });
});

afterEach(() => {
  Object.assign(URL, { createObjectURL: original.create, revokeObjectURL: original.revoke });
});

describe("ImagePreview", () => {
  it("shows the picture in an <img> from an object URL, named after the file", () => {
    const blob = new Blob(["png"], { type: "image/png" });
    render(<ImagePreview blob={blob} name="diagram.png" />);
    const img = screen.getByRole("img", { name: "diagram.png" });
    expect(img.tagName).toBe("IMG");
    expect(img).toHaveAttribute("src", "blob:picture-1");
    expect(createUrl).toHaveBeenCalledWith(blob);
    expect(revokeUrl).not.toHaveBeenCalled();
  });

  it("frees the object URL when the preview closes", () => {
    const { unmount } = render(<ImagePreview blob={new Blob(["x"])} name="a.png" />);
    unmount();
    expect(revokeUrl).toHaveBeenCalledTimes(1);
    expect(revokeUrl).toHaveBeenCalledWith("blob:picture-1");
  });

  it("swaps the URL when another picture is shown, freeing the first", () => {
    const { rerender } = render(<ImagePreview blob={new Blob(["a"])} name="a.png" />);
    rerender(<ImagePreview blob={new Blob(["b"])} name="b.png" />);
    expect(screen.getByRole("img", { name: "b.png" })).toHaveAttribute("src", "blob:picture-2");
    expect(revokeUrl).toHaveBeenCalledTimes(1);
    expect(revokeUrl).toHaveBeenCalledWith("blob:picture-1");
  });

  it("says the file cannot be shown when the browser cannot draw it", () => {
    render(<ImagePreview blob={new Blob(["not a picture"])} name="broken.png" />);
    fireEvent.error(screen.getByRole("img", { name: "broken.png" }));
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent(
      "This file cannot be shown here. Download it to open it.",
    );
  });

  it("tries again with the next picture after one that failed", () => {
    const { rerender } = render(<ImagePreview blob={new Blob(["bad"])} name="bad.png" />);
    fireEvent.error(screen.getByRole("img", { name: "bad.png" }));
    rerender(<ImagePreview blob={new Blob(["good"])} name="good.png" />);
    expect(screen.getByRole("img", { name: "good.png" })).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});
