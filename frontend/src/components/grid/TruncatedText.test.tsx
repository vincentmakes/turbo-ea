import { describe, it, expect } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import TruncatedText from "./TruncatedText";
import { titleWhenTruncated } from "./truncatedTitle";

/** jsdom does no layout: give the element the measurements a browser would. */
function measure(el: HTMLElement, scrollWidth: number, clientWidth: number) {
  Object.defineProperty(el, "scrollWidth", { configurable: true, value: scrollWidth });
  Object.defineProperty(el, "clientWidth", { configurable: true, value: clientWidth });
}

describe("TruncatedText", () => {
  it("renders its text on one ellipsised line", () => {
    render(<TruncatedText text="NexaCore ERP" />);
    const el = screen.getByTestId("truncated-text");
    expect(el).toHaveTextContent(/^NexaCore ERP$/);
    expect(el.tagName).toBe("SPAN");
    const style = getComputedStyle(el);
    expect(style.overflow).toBe("hidden");
    expect(style.textOverflow).toBe("ellipsis");
    expect(style.whiteSpace).toBe("nowrap");
    expect(style.display).toBe("block");
  });

  it("shows children instead of the text when given", () => {
    render(
      <TruncatedText text="full text">
        <a href="#x">shown</a>
      </TruncatedText>,
    );
    expect(screen.getByTestId("truncated-text")).toHaveTextContent(/^shown$/);
    expect(screen.getByRole("link", { name: "shown" })).toBeInTheDocument();
  });

  it("sets the title on hover only when the content is cut", () => {
    render(<TruncatedText text="A very long application name" />);
    const el = screen.getByTestId("truncated-text");
    measure(el, 300, 120);
    fireEvent.mouseEnter(el);
    expect(el).toHaveAttribute("title", "A very long application name");
  });

  it("clears the title once the column is wide enough again", () => {
    render(<TruncatedText text="Short" />);
    const el = screen.getByTestId("truncated-text");
    measure(el, 300, 120);
    fireEvent.mouseEnter(el);
    expect(el).toHaveAttribute("title", "Short");
    measure(el, 120, 120);
    fireEvent.mouseEnter(el);
    expect(el).not.toHaveAttribute("title");
  });

  it("never sets an empty title", () => {
    render(<TruncatedText text="">x</TruncatedText>);
    const el = screen.getByTestId("truncated-text");
    measure(el, 300, 120);
    fireEvent.mouseEnter(el);
    expect(el).not.toHaveAttribute("title");
  });

  it("merges extra sx", () => {
    render(<TruncatedText text="x" sx={{ fontWeight: 700 }} />);
    expect(getComputedStyle(screen.getByTestId("truncated-text")).fontWeight).toBe("700");
  });
});

describe("titleWhenTruncated", () => {
  it("works on any element, e.g. a link that styles its own ellipsis", () => {
    render(
      <a href="#x" onMouseEnter={titleWhenTruncated("Full name")}>
        Full name
      </a>,
    );
    const link = screen.getByRole("link");
    measure(link, 200, 100);
    fireEvent.mouseEnter(link);
    expect(link).toHaveAttribute("title", "Full name");
  });
});
