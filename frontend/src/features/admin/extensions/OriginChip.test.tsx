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
});
