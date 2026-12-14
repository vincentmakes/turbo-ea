import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import "@/i18n";

import RevokedNotice from "./RevokedNotice";

describe("RevokedNotice", () => {
  it("says the extension was withdrawn and gives the library's reason", () => {
    render(<RevokedNotice reason="Ships a broken relation type." />);
    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("Withdrawn from the community library.");
    expect(alert).toHaveTextContent("Reason: Ships a broken relation type.");
  });

  it("links an address in the reason in a new tab", () => {
    render(<RevokedNotice reason="See https://example.test/notice" />);
    const link = screen.getByRole("link", { name: "https://example.test/notice" });
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
  });

  it("leaves out the reason label when the library gives none", () => {
    render(<RevokedNotice reason="" />);
    expect(screen.getByRole("alert")).not.toHaveTextContent("Reason:");
  });
});
