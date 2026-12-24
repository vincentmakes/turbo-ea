import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import "@/i18n";

import UntrustedPublisherNotice from "./UntrustedPublisherNotice";

describe("UntrustedPublisherNotice", () => {
  it("says a loaded extension runs until the restart, and what to do about it", () => {
    render(<UntrustedPublisherNotice publisher="bob" loaded />);
    const alert = screen.getByRole("alert");
    expect(alert).toHaveClass("MuiAlert-colorWarning");
    expect(alert.textContent).toBe(
      "key_offIts publisher, bob, is no longer trusted on this instance. The extension keeps running until the backend restarts and is then not loaded; its data is kept. Trust the publisher again from the Store tab, or uninstall the extension.",
    );
  });

  it("says an extension that is not loaded needs a restart as well", () => {
    render(<UntrustedPublisherNotice publisher="bob" loaded={false} />);
    expect(screen.getByRole("alert").textContent).toBe(
      "key_offIts publisher, bob, is not trusted on this instance, so the extension is not loaded; its data is kept. Trust the publisher again from the Store tab and restart the backend, or uninstall the extension.",
    );
  });
});
