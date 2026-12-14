import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import "@/i18n";

import OriginChip from "./OriginChip";

describe("OriginChip", () => {
  it("renders nothing for a vendor extension", () => {
    const { container } = render(<OriginChip origin="vendor" />);
    expect(container).toBeEmptyDOMElement();
  });

  it("renders nothing when the backend sends no origin", () => {
    const { container } = render(<OriginChip origin={undefined} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("marks a local extension as self-built and says who stands behind it", async () => {
    render(<OriginChip origin="local" />);
    const chip = screen.getByText("Self-built");
    await userEvent.hover(chip);
    expect(
      await screen.findByRole("tooltip", {
        name: "Built and signed by your own organization. Not built or reviewed by Turbo EA.",
      }),
    ).toBeInTheDocument();
  });

  it("names the publisher of a third-party extension and explains the trust", async () => {
    render(<OriginChip origin="publisher" publisher="alice" />);
    const chip = screen.getByText("Third-party · alice");
    await userEvent.hover(chip);
    expect(
      await screen.findByRole("tooltip", {
        name: "Signed by a publisher whose key this instance's operator chose to trust. Not built or reviewed by Turbo EA.",
      }),
    ).toBeInTheDocument();
  });

  it("names the publisher of a community extension and says it is not reviewed", async () => {
    render(<OriginChip origin="community" publisher="bob" />);
    const chip = screen.getByText("Community · bob");
    await userEvent.hover(chip);
    expect(
      await screen.findByRole("tooltip", {
        name: "Shared by another Turbo EA user through the community library. Not built or reviewed by Turbo EA.",
      }),
    ).toBeInTheDocument();
  });

  it("still marks the tier when the backend sends no publisher name", () => {
    const { rerender } = render(<OriginChip origin="publisher" publisher={null} />);
    expect(screen.getByText("Third-party")).toBeInTheDocument();
    rerender(<OriginChip origin="community" />);
    expect(screen.getByText("Community")).toBeInTheDocument();
  });
});
