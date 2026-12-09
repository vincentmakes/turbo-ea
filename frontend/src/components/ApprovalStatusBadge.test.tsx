import { describe, it, expect, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import ApprovalStatusBadge from "./ApprovalStatusBadge";

describe("ApprovalStatusBadge", () => {
  it("renders Draft badge", () => {
    render(<ApprovalStatusBadge status="DRAFT" />);
    expect(screen.getByText("Draft")).toBeInTheDocument();
  });

  it("renders Approved badge", () => {
    render(<ApprovalStatusBadge status="APPROVED" />);
    expect(screen.getByText("Approved")).toBeInTheDocument();
  });

  it("renders Broken badge", () => {
    render(<ApprovalStatusBadge status="BROKEN" />);
    expect(screen.getByText("Broken")).toBeInTheDocument();
  });

  it("renders Rejected badge", () => {
    render(<ApprovalStatusBadge status="REJECTED" />);
    expect(screen.getByText("Rejected")).toBeInTheDocument();
  });

  it("renders nothing for unknown status", () => {
    const { container } = render(
      <ApprovalStatusBadge status="UNKNOWN" />
    );
    expect(container.firstChild).toBeNull();
  });

  it("renders correct icon text for Approved", () => {
    render(<ApprovalStatusBadge status="APPROVED" />);
    // MaterialSymbol renders the icon name as text content
    expect(screen.getByText("verified")).toBeInTheDocument();
  });

  it("renders correct icon text for Rejected", () => {
    render(<ApprovalStatusBadge status="REJECTED" />);
    expect(screen.getByText("cancel")).toBeInTheDocument();
  });
});

describe("ApprovalStatusBadge — menu", () => {
  it("with no new props, renders today's three items and fires the action", async () => {
    const user = userEvent.setup();
    const onAction = vi.fn();
    render(<ApprovalStatusBadge status="DRAFT" canChange onAction={onAction} />);
    await user.click(screen.getByText("Draft"));
    const items = await screen.findAllByRole("menuitem");
    expect(items.map((i) => i.textContent)).toEqual([
      "verifiedApprove",
      "cancelReject",
      "restart_altReset to Draft",
    ]);
    expect(items[0]).not.toHaveAttribute("aria-disabled");
    expect(items[2]).toHaveAttribute("aria-disabled", "true");
    expect(screen.queryByText("Approval needs")).not.toBeInTheDocument();
    await user.click(items[0]);
    expect(onAction).toHaveBeenCalledWith("approve");
    await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument());
  });

  it("is not interactive without onAction", async () => {
    const user = userEvent.setup();
    const onMenuOpen = vi.fn();
    render(<ApprovalStatusBadge status="DRAFT" canChange onMenuOpen={onMenuOpen} />);
    await user.click(screen.getByText("Draft"));
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(onMenuOpen).not.toHaveBeenCalled();
  });

  it("calls onMenuOpen on every open, by chip or by arrow", async () => {
    const user = userEvent.setup();
    const onMenuOpen = vi.fn();
    render(
      <ApprovalStatusBadge status="DRAFT" canChange onAction={vi.fn()} onMenuOpen={onMenuOpen} />,
    );
    await user.click(screen.getByText("Draft"));
    expect(onMenuOpen).toHaveBeenCalledTimes(1);
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument());
    await user.click(screen.getByText("arrow_drop_down"));
    expect(onMenuOpen).toHaveBeenCalledTimes(2);
    expect(await screen.findByRole("menu")).toBeInTheDocument();
  });

  it("disables Approve and lists the reasons as menu items that run and close", async () => {
    const user = userEvent.setup();
    const onAction = vi.fn();
    const onField = vi.fn();
    render(
      <ApprovalStatusBadge
        status="DRAFT"
        canChange
        onAction={onAction}
        approveDisabled
        blockedReasons={[
          { key: "a", label: "Required field: Owner", onClick: onField },
          { key: "b", label: "Data quality 33%, minimum 70%" },
        ]}
      />,
    );
    await user.click(screen.getByText("Draft"));
    const approve = (await screen.findByText("Approve")).closest("li")!;
    expect(approve).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByText("Approval needs")).toBeInTheDocument();
    const reason = screen.getByText("Required field: Owner").closest("li")!;
    expect(reason).toHaveAttribute("role", "menuitem");
    expect(reason).not.toHaveAttribute("aria-disabled");
    await user.click(reason);
    expect(onField).toHaveBeenCalledTimes(1);
    expect(onAction).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument());
    // A reason with no action still closes the menu.
    await user.click(screen.getByText("Draft"));
    await user.click(await screen.findByText("Data quality 33%, minimum 70%"));
    await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument());
  });

  it("keeps Approve enabled when only reasons are given without approveDisabled", async () => {
    const user = userEvent.setup();
    render(<ApprovalStatusBadge status="DRAFT" canChange onAction={vi.fn()} />);
    await user.click(screen.getByText("Draft"));
    const approve = (await screen.findByText("Approve")).closest("li")!;
    expect(approve).not.toHaveAttribute("aria-disabled");
  });

  it("caps the list at six and offers the rest as one item", async () => {
    const user = userEvent.setup();
    const onMore = vi.fn();
    const reasons = Array.from({ length: 8 }, (_, i) => ({ key: `k${i}`, label: `Reason ${i}` }));
    render(
      <ApprovalStatusBadge
        status="DRAFT"
        canChange
        onAction={vi.fn()}
        approveDisabled
        blockedReasons={reasons}
        onMoreReasons={onMore}
      />,
    );
    await user.click(screen.getByText("Draft"));
    expect(await screen.findByText("Reason 5")).toBeInTheDocument();
    expect(screen.queryByText("Reason 6")).not.toBeInTheDocument();
    expect(screen.queryByText("Reason 7")).not.toBeInTheDocument();
    await user.click(screen.getByText("2 more"));
    expect(onMore).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument());
  });

  it("shows no 'more' item at exactly six reasons", async () => {
    const user = userEvent.setup();
    const reasons = Array.from({ length: 6 }, (_, i) => ({ key: `k${i}`, label: `Reason ${i}` }));
    render(
      <ApprovalStatusBadge
        status="DRAFT"
        canChange
        onAction={vi.fn()}
        approveDisabled
        blockedReasons={reasons}
      />,
    );
    await user.click(screen.getByText("Draft"));
    expect(await screen.findByText("Reason 5")).toBeInTheDocument();
    expect(screen.queryByText(/more$/)).not.toBeInTheDocument();
    expect(screen.getAllByRole("menuitem")).toHaveLength(9);
  });

  it("reaches a reason by keyboard", async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    render(
      <ApprovalStatusBadge
        status="DRAFT"
        canChange
        onAction={vi.fn()}
        approveDisabled
        blockedReasons={[{ key: "a", label: "Tag group: Criticality", onClick }]}
      />,
    );
    await user.click(screen.getByText("Draft"));
    await screen.findByRole("menu");
    // Approve is disabled, so focus starts past it; walk to the reason.
    for (let i = 0; i < 4; i++) {
      if (document.activeElement?.textContent?.includes("Tag group: Criticality")) break;
      await user.keyboard("{ArrowDown}");
    }
    expect(document.activeElement?.textContent).toContain("Tag group: Criticality");
    await user.keyboard("{Enter}");
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("opens from the keyboard with Delete or Backspace on the focused chip", async () => {
    const user = userEvent.setup();
    const onMenuOpen = vi.fn();
    render(
      <ApprovalStatusBadge status="DRAFT" canChange onAction={vi.fn()} onMenuOpen={onMenuOpen} />,
    );
    // MUI routes Delete / Backspace on a focused chip to onDelete; the menu
    // must open, anchored on the chip.
    const chip = screen.getByText("Draft").closest(".MuiChip-root") as HTMLElement;
    chip.focus();
    await user.keyboard("{Delete}");
    expect(await screen.findByRole("menu")).toBeInTheDocument();
    expect(onMenuOpen).toHaveBeenCalledTimes(1);
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument());
    chip.focus();
    await user.keyboard("{Backspace}");
    expect(await screen.findByRole("menu")).toBeInTheDocument();
    expect(onMenuOpen).toHaveBeenCalledTimes(2);
  });

  it("closes on 'N more' without an onMoreReasons handler", async () => {
    const user = userEvent.setup();
    const errors = vi.fn();
    window.addEventListener("error", errors);
    const reasons = Array.from({ length: 7 }, (_, i) => ({ key: `k${i}`, label: `Reason ${i}` }));
    try {
      render(
        <ApprovalStatusBadge
          status="DRAFT"
          canChange
          onAction={vi.fn()}
          approveDisabled
          blockedReasons={reasons}
        />,
      );
      await user.click(screen.getByText("Draft"));
      await user.click(await screen.findByText("1 more"));
      await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument());
      expect(errors).not.toHaveBeenCalled();
    } finally {
      window.removeEventListener("error", errors);
    }
  });

  it("separates the reasons from Reject with a divider, and has none without reasons", async () => {
    const user = userEvent.setup();
    const { unmount } = render(
      <ApprovalStatusBadge
        status="DRAFT"
        canChange
        onAction={vi.fn()}
        approveDisabled
        blockedReasons={[{ key: "a", label: "Tag group: Criticality" }]}
      />,
    );
    await user.click(screen.getByText("Draft"));
    const menu = await screen.findByRole("menu");
    expect(within(menu).getAllByRole("separator")).toHaveLength(1);
    unmount();

    render(<ApprovalStatusBadge status="DRAFT" canChange onAction={vi.fn()} />);
    await user.click(screen.getByText("Draft"));
    const plain = await screen.findByRole("menu");
    expect(within(plain).getAllByRole("menuitem")).toHaveLength(3);
    expect(within(plain).queryByRole("separator")).not.toBeInTheDocument();
  });
});
