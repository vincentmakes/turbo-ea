import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import ExternalRefLink from "./ExternalRefLink";

const URL = "https://jira.example.com/browse/PROJ-123";

describe("ExternalRefLink", () => {
  it("shows the display name as a new-tab link", () => {
    render(<ExternalRefLink url={URL} label="PROJ-123" />);
    const link = screen.getByRole("link", { name: "PROJ-123" });
    expect(link).toHaveAttribute("href", URL);
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
    expect(link).toHaveTextContent("PROJ-123");
  });

  it("shows a named link icon without a display name, the URL as its tooltip", async () => {
    const user = userEvent.setup();
    render(<ExternalRefLink url={URL} label="  " />);
    const link = screen.getByRole("link", { name: `Open external link ${URL}` });
    expect(link).toHaveAttribute("href", URL);
    expect(link).toHaveTextContent("link");
    await user.hover(link);
    expect(await screen.findByRole("tooltip")).toHaveTextContent(URL);
  });

  it.each([null, undefined, "", "javascript:alert(1)", "mailto:x@y.z", "//evil.example/x"])(
    "renders nothing for the URL %j",
    (url) => {
      const { container } = render(<ExternalRefLink url={url} label="PROJ-123" />);
      expect(container).toBeEmptyDOMElement();
    },
  );

  it("keeps its click, mouse-down, pointer-down and key-down from the row around it", () => {
    const onClick = vi.fn();
    const onMouseDown = vi.fn();
    const onPointerDown = vi.fn();
    const onKeyDown = vi.fn();
    const onTouchStart = vi.fn();
    render(
      <div
        onClick={onClick}
        onMouseDown={onMouseDown}
        onPointerDown={onPointerDown}
        onKeyDown={onKeyDown}
        onTouchStart={onTouchStart}
      >
        <ExternalRefLink url={URL} label="PROJ-123" />
      </div>,
    );
    const link = screen.getByRole("link", { name: "PROJ-123" });
    fireEvent.pointerDown(link);
    fireEvent.mouseDown(link);
    fireEvent.keyDown(link, { key: "Enter" });
    fireEvent.touchStart(link);
    // Following the link is not cancelled; only the row does not hear it.
    expect(fireEvent.click(link)).toBe(true);
    expect(onClick).not.toHaveBeenCalled();
    expect(onMouseDown).not.toHaveBeenCalled();
    expect(onPointerDown).not.toHaveBeenCalled();
    expect(onKeyDown).not.toHaveBeenCalled();
    expect(onTouchStart).not.toHaveBeenCalled();
  });

  it("starts no drag, its own or the row's", () => {
    const onDragStart = vi.fn();
    render(
      <div draggable onDragStart={onDragStart}>
        <ExternalRefLink url={URL} />
      </div>,
    );
    const link = screen.getByRole("link");
    // fireEvent returns false when the default was prevented.
    expect(fireEvent.dragStart(link)).toBe(false);
    expect(onDragStart).not.toHaveBeenCalled();
  });

  it("sits inline with the text around it, never wider than its container", () => {
    render(<ExternalRefLink url={URL} />);
    expect(screen.getByRole("link")).toHaveStyle({
      display: "inline-flex",
      alignItems: "center",
      maxWidth: "100%",
      verticalAlign: "middle",
    });
  });

  it("cuts a long display name with an ellipsis on one line", () => {
    const long = "PROJ-123 Migrate the billing service to the new platform";
    render(<ExternalRefLink url={URL} label={long} />);
    expect(screen.getByText(long)).toHaveStyle({
      overflow: "hidden",
      textOverflow: "ellipsis",
      whiteSpace: "nowrap",
    });
  });

  it("applies the caller's style on top of its own, given as one object or a list", () => {
    const { unmount } = render(
      <ExternalRefLink url={URL} label="PROJ-123" sx={{ maxWidth: 120 }} />,
    );
    expect(screen.getByRole("link")).toHaveStyle({ maxWidth: "120px", display: "inline-flex" });
    unmount();
    render(<ExternalRefLink url={URL} label="PROJ-123" sx={[{ maxWidth: 80 }]} />);
    expect(screen.getByRole("link")).toHaveStyle({ maxWidth: "80px", display: "inline-flex" });
  });
});
