import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import OriginCell from "./OriginCell";

describe("OriginCell", () => {
  it("shows the chip for a marked channel", () => {
    const { container } = render(<OriginCell origin="mcp" label="MCP" />);
    expect(container.querySelector('[data-origin="mcp"]')).not.toBeNull();
    expect(screen.getByText("MCP")).toBeInTheDocument();
  });

  it("shows the label as plain text for the web UI, with no chip", () => {
    const { container } = render(<OriginCell origin="web" label="Web UI" />);
    expect(screen.getByText("Web UI")).toBeInTheDocument();
    expect(container.querySelector("[data-origin]")).toBeNull();
    expect(container.querySelector(".MuiChip-root")).toBeNull();
  });

  it("stays empty when there is no origin or no label", () => {
    const none = render(<OriginCell origin={null} label="" />);
    expect(none.container.firstChild).toBeNull();
    none.unmount();
    const unlabelled = render(<OriginCell origin="web" label="" />);
    expect(unlabelled.container.firstChild).toBeNull();
  });
});
