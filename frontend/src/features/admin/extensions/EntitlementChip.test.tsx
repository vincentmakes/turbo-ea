import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import EntitlementChip from "./EntitlementChip";
import type { EntitlementInfo } from "./types";

// The chip reads the workspace date format through the API client.
vi.mock("@/api/client", () => ({
  api: { get: vi.fn() },
  isAbortError: () => false,
}));

import { api } from "@/api/client";

const mockGet = api.get as ReturnType<typeof vi.fn>;

const FREE: EntitlementInfo = { state: "free" };

describe("EntitlementChip", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGet.mockRejectedValue(new Error("offline"));
  });

  it("renders nothing for the free state while licensing is not relevant", () => {
    const { container } = render(<EntitlementChip ent={FREE} showFree={false} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("renders Free for the free state while licensing is relevant", () => {
    render(<EntitlementChip ent={FREE} showFree />);
    expect(screen.getByText("Free")).toBeInTheDocument();
  });

  it("renders Free by default, for a caller that cannot know", () => {
    render(<EntitlementChip ent={FREE} />);
    expect(screen.getByText("Free")).toBeInTheDocument();
  });

  it("renders a free trial-flagged entitlement under the same rule", () => {
    const { container } = render(
      <EntitlementChip ent={{ state: "free", trial: true }} showFree={false} />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  describe.each([true, false])("with showFree=%s", (showFree) => {
    it.each([
      ["active", { state: "active" }, /^Active$/],
      ["active with an end date", { state: "active", expires_at: "2027-01-31" }, /^Active until /],
      ["grace", { state: "grace", grace_until: "2027-01-31" }, /^Grace until /],
      ["expired", { state: "expired" }, /^Expired$/],
      ["unlicensed", { state: "unlicensed" }, /^Unlicensed$/],
      [
        "an active trial",
        { state: "active", trial: true, expires_at: "2027-01-31" },
        /^Trial until /,
      ],
      ["an ended trial", { state: "expired", trial: true }, /^Trial ended/],
      [
        "a renewing licence",
        { state: "active", expires_at: "2027-01-31", auto_renew: true },
        /^Renews on /,
      ],
      [
        "a licence that will not renew",
        { state: "active", expires_at: "2027-01-31", auto_renew: false },
        /will not renew$/,
      ],
    ] as const)("renders %s", (_label, ent, label) => {
      render(<EntitlementChip ent={ent as EntitlementInfo} showFree={showFree} />);
      expect(screen.getByText(label)).toBeInTheDocument();
    });
  });
});
