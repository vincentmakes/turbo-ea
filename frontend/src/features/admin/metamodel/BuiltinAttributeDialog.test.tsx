/**
 * The built-in attribute dialog (#1527) on its own: what it shows read-only,
 * when Required can change, what Save hands back. The PATCH it leads to is
 * the drawer's (`TypeDetailDrawer.test.tsx`, "built-in attribute dialog").
 */
import { describe, it, expect, vi } from "vitest";
import { screen, within } from "@testing-library/react";
import i18n from "@/i18n";
import { renderWithProviders, wrapWithProviders } from "@/test/render";
import type { RequiredBuiltinBlock } from "@/lib/requiredBuiltins";
import BuiltinAttributeDialog from "./BuiltinAttributeDialog";
import type { EditableBuiltin } from "./builtinAttributes";

vi.mock("@/api/client", () => import("@/test/apiMock").then((m) => m.apiClientModule()));

const ta = (key: string) => i18n.t(`admin:${key}`) as string;
const tc = (key: string) => i18n.t(`common:${key}`) as string;

interface Props {
  attribute?: EditableBuiltin;
  required?: boolean;
  block?: RequiredBuiltinBlock | null;
  saving?: boolean;
  error?: string | null;
  open?: boolean;
}

function element(p: Props, onSave: (on: boolean) => void, onClose: () => void) {
  return (
    <BuiltinAttributeDialog
      open={p.open ?? true}
      attribute={p.attribute ?? "description"}
      required={p.required ?? false}
      block={p.block ?? null}
      saving={p.saving}
      error={p.error}
      onSave={onSave}
      onClose={onClose}
    />
  );
}

function setup(p: Props = {}) {
  const onSave = vi.fn<(on: boolean) => void>();
  const onClose = vi.fn<() => void>();
  const utils = renderWithProviders(element(p, onSave, onClose));
  const rerenderWith = (next: Props) => utils.rerender(wrapWithProviders(element(next, onSave, onClose)));
  return { ...utils, onSave, onClose, rerenderWith };
}

const dialog = () => screen.getByRole("dialog", { name: ta("metamodel.builtinAttribute.title") });
const field = (labelKey: string) => within(dialog()).getByLabelText(ta(labelKey));
const requiredSwitch = () => within(dialog()).getByRole("checkbox", { name: ta("metamodel.fieldEditor.required") });
const save = () => within(dialog()).getByRole("button", { name: tc("actions.save") });

describe("BuiltinAttributeDialog — read-only attribute", () => {
  it.each([
    ["description", "Description", "fieldTypes.text"],
    ["lifecycle", "Lifecycle", "fieldTypes.date"],
    ["subtype", "Subtype", "fieldTypes.singleSelect"],
  ] as const)("shows %s's key, label and type, all disabled", (attribute, label, typeKey) => {
    setup({ attribute });
    expect(field("metamodel.fieldEditor.keyLabel")).toHaveValue(attribute);
    expect(field("metamodel.fieldEditor.labelLabel")).toHaveValue(label);
    expect(field("metamodel.fieldEditor.typeLabel")).toHaveValue(tc(typeKey));
    for (const key of ["keyLabel", "labelLabel", "typeLabel"]) {
      expect(field(`metamodel.fieldEditor.${key}`)).toBeDisabled();
    }
  });

  it("says it is built in, explains what Required does and offers no other input", () => {
    setup();
    expect(within(dialog()).getByText(ta("metamodel.builtinAttribute.intro"))).toBeInTheDocument();
    expect(within(dialog()).getByText(ta("metamodel.builtinAttribute.help"))).toBeInTheDocument();
    expect(within(dialog()).getAllByRole("checkbox")).toHaveLength(1);
    const enabledTextboxes = within(dialog())
      .getAllByRole("textbox")
      .filter((el) => !(el as HTMLInputElement).disabled);
    expect(enabledTextboxes).toHaveLength(0);
  });
});

describe("BuiltinAttributeDialog — Required", () => {
  it("starts from the stored state, with Save disabled until it changes", async () => {
    const { user } = setup({ required: true });
    expect(requiredSwitch()).toBeChecked();
    expect(save()).toBeDisabled();
    await user.click(requiredSwitch());
    expect(requiredSwitch()).not.toBeChecked();
    expect(save()).toBeEnabled();
    await user.click(requiredSwitch());
    expect(save()).toBeDisabled();
  });

  it("hands Save the new state: on", async () => {
    const { user, onSave } = setup({ required: false });
    await user.click(requiredSwitch());
    await user.click(save());
    expect(onSave).toHaveBeenCalledExactlyOnceWith(true);
  });

  it("hands Save the new state: off", async () => {
    const { user, onSave } = setup({ required: true });
    await user.click(requiredSwitch());
    await user.click(save());
    expect(onSave).toHaveBeenCalledExactlyOnceWith(false);
  });

  it("Cancel closes without saving", async () => {
    const { user, onSave, onClose } = setup();
    await user.click(requiredSwitch());
    await user.click(within(dialog()).getByRole("button", { name: tc("actions.cancel") }));
    expect(onClose).toHaveBeenCalledOnce();
    expect(onSave).not.toHaveBeenCalled();
  });

  it("re-opens on the stored state, not on what was toggled last time", async () => {
    const { user, rerenderWith } = setup({ required: false });
    await user.click(requiredSwitch());
    expect(requiredSwitch()).toBeChecked();
    rerenderWith({ required: false, open: false });
    rerenderWith({ required: false, open: true });
    expect(await screen.findByRole("checkbox", { name: ta("metamodel.fieldEditor.required") })).not.toBeChecked();
  });

  it("locks Save, Cancel and the switch while the parent saves, and says so", () => {
    setup({ required: false, saving: true });
    expect(requiredSwitch()).toBeDisabled();
    expect(within(dialog()).getByRole("button", { name: ta("metamodel.typeDrawer.saving") })).toBeDisabled();
    expect(within(dialog()).getByRole("button", { name: tc("actions.cancel") })).toBeDisabled();
  });

  it("does not close on Escape while saving", async () => {
    const { user, onClose } = setup({ saving: true });
    await user.keyboard("{Escape}");
    expect(onClose).not.toHaveBeenCalled();
  });

  it("closes on Escape when not saving, without saving", async () => {
    const { user, onClose, onSave } = setup({ saving: false });
    await user.click(requiredSwitch());
    await user.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledOnce();
    expect(onSave).not.toHaveBeenCalled();
  });

  it("keeps the toggled state while it closes, instead of flipping back during the fade-out", async () => {
    const { user, rerenderWith } = setup({ required: false });
    await user.click(requiredSwitch());
    rerenderWith({ required: false, open: false });
    // The dialog is still on screen while its exit transition runs.
    expect(screen.getByRole("checkbox", { name: ta("metamodel.fieldEditor.required"), hidden: true })).toBeChecked();
  });

  it.each([
    ["unchanged", { required: false }],
    ["saving", { required: false, saving: true }],
  ] as const)("never saves while %s, even on a click that reaches the button", (_label, props) => {
    const { onSave } = setup(props);
    const button = within(dialog()).getAllByRole("button").at(-1) as HTMLButtonElement;
    expect(button).toBeDisabled();
    button.disabled = false;
    button.click();
    expect(onSave).not.toHaveBeenCalled();
  });

  it("shows the parent's failed save", () => {
    setup({ error: "rescore failed" });
    expect(within(dialog()).getByRole("alert")).toHaveTextContent("rescore failed");
  });
});

describe("BuiltinAttributeDialog — a requirement that cannot apply", () => {
  it.each([
    ["sectionHidden", "lifecycle"],
    ["noSubtypes", "subtype"],
  ] as const)("%s: says why, and the switch cannot be switched on", (block, attribute) => {
    setup({ attribute, block, required: false });
    const reason = within(dialog()).getByText(ta(`metamodel.builtinAttribute.reason.${block}`));
    const describedBy = requiredSwitch().getAttribute("aria-describedby");
    expect(describedBy).toBeTruthy();
    expect(reason.closest(`[id="${describedBy}"]`)).not.toBeNull();
    expect(requiredSwitch()).toBeDisabled();
    expect(requiredSwitch()).not.toBeChecked();
    expect(save()).toBeDisabled();
  });

  it("ignores a change event that would switch it on, even one reaching the disabled input", () => {
    setup({ attribute: "subtype", block: "noSubtypes", required: false });
    // A change event dispatched straight at the input, bypassing the disabled state.
    const input = requiredSwitch() as HTMLInputElement;
    input.disabled = false;
    input.click();
    expect(save()).toBeDisabled();
  });

  it("lets a stored requirement be switched off and saved, then not back on", async () => {
    const { user, onSave } = setup({ attribute: "description", block: "sectionHidden", required: true });
    expect(requiredSwitch()).toBeEnabled();
    await user.click(requiredSwitch());
    expect(requiredSwitch()).not.toBeChecked();
    expect(requiredSwitch()).toBeDisabled();
    await user.click(save());
    expect(onSave).toHaveBeenCalledExactlyOnceWith(false);
  });

  it("shows no reason and leaves the switch free when the requirement applies", () => {
    setup({ attribute: "subtype", block: null });
    expect(within(dialog()).queryByText(ta("metamodel.builtinAttribute.reason.noSubtypes"))).not.toBeInTheDocument();
    expect(requiredSwitch()).not.toHaveAttribute("aria-describedby");
    expect(requiredSwitch()).toBeEnabled();
  });
});
