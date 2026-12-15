/**
 * One field row of the card layout editor on its own: which actions it
 * offers for a custom field and for a protected (built-in) row, the
 * extension-owned delete, and the weight badge's on/off switch.
 */
import { describe, it, expect, vi } from "vitest";
import { screen } from "@testing-library/react";
import i18n from "@/i18n";
import { renderWithProviders } from "@/test/render";
import type { FieldDef } from "@/types";
import FieldCard, { type FieldCardProps } from "./FieldCard";

vi.mock("@/api/client", () => import("@/test/apiMock").then((m) => m.apiClientModule()));

const ta = (key: string) => i18n.t(`admin:${key}`) as string;

const field: FieldDef = { key: "budget", label: "Budget", type: "text", weight: 1 };

function setup(props: Partial<FieldCardProps> = {}) {
  return renderWithProviders(<FieldCard field={field} {...props} />);
}

const weightBadge = () => screen.queryByLabelText(/^Data quality:/);
const actions = (container: HTMLElement) => container.querySelector(".field-actions");
const editButton = () => screen.queryByRole("button", { name: "Edit Budget" });
const moveButton = () => screen.queryByRole("button", { name: ta("cardLayout.moveFieldTooltip") });
/** The plain delete button: the one icon button that is neither edit nor move. */
const deleteButtons = () =>
  screen
    .queryAllByRole("button")
    .filter((b) => b.querySelector(".material-symbols-outlined")?.textContent === "delete");

describe("FieldCard — weight badge", () => {
  it("shows the weight badge by default", () => {
    setup();
    expect(weightBadge()).toBeInTheDocument();
  });

  it("shows the weight badge when showWeight is on", () => {
    setup({ showWeight: true });
    expect(weightBadge()).toBeInTheDocument();
  });

  it("leaves the weight badge out when showWeight is off", () => {
    setup({ showWeight: false });
    expect(weightBadge()).not.toBeInTheDocument();
  });
});

describe("FieldCard — actions of a custom field", () => {
  it("renders no action strip when no handler is passed", () => {
    const { container } = setup();
    expect(actions(container)).toBeNull();
    expect(screen.queryAllByRole("button")).toHaveLength(0);
  });

  it("offers only Move when only onMove is passed", async () => {
    const onMove = vi.fn();
    const { container, user } = setup({ onMove });
    expect(actions(container)).not.toBeNull();
    expect(screen.getAllByRole("button")).toHaveLength(1);
    await user.click(moveButton()!);
    expect(onMove).toHaveBeenCalledOnce();
  });

  it("offers only Delete when only onDelete is passed", async () => {
    const onDelete = vi.fn();
    const { container, user } = setup({ onDelete });
    expect(actions(container)).not.toBeNull();
    expect(screen.getAllByRole("button")).toHaveLength(1);
    await user.click(deleteButtons()[0]);
    expect(onDelete).toHaveBeenCalledOnce();
  });

  it("offers only Edit when only onEdit is passed, with no Delete", async () => {
    const onEdit = vi.fn();
    const { container, user } = setup({ onEdit, editLabel: "Edit Budget" });
    expect(actions(container)).not.toBeNull();
    expect(screen.getAllByRole("button")).toHaveLength(1);
    expect(deleteButtons()).toHaveLength(0);
    await user.click(editButton()!);
    expect(onEdit).toHaveBeenCalledOnce();
  });

  it("disables an extension-owned field's delete and says why", async () => {
    const onDelete = vi.fn();
    const { user } = setup({ field: { ...field, ext_protected: true }, onDelete });
    const del = screen.getByRole("button", { name: ta("cardLayout.extensionOwned") });
    expect(del).toBeDisabled();
    await user.hover(del.parentElement!);
    expect(await screen.findByRole("tooltip")).toHaveTextContent(ta("cardLayout.extensionOwned"));
    expect(onDelete).not.toHaveBeenCalled();
  });
});

describe("FieldCard — a protected (built-in) row", () => {
  it("renders no action strip without onEdit, even when move and delete are passed", () => {
    const { container } = setup({ isProtected: true, onDelete: vi.fn(), onMove: vi.fn() });
    expect(actions(container)).toBeNull();
    expect(screen.queryAllByRole("button")).toHaveLength(0);
  });

  it("offers Edit alone, never Move or Delete", async () => {
    const onEdit = vi.fn();
    const { user } = setup({
      isProtected: true,
      onEdit,
      editLabel: "Edit Budget",
      onDelete: vi.fn(),
      onMove: vi.fn(),
    });
    expect(screen.getAllByRole("button")).toHaveLength(1);
    expect(moveButton()).toBeNull();
    expect(deleteButtons()).toHaveLength(0);
    await user.click(editButton()!);
    expect(onEdit).toHaveBeenCalledOnce();
  });
});
