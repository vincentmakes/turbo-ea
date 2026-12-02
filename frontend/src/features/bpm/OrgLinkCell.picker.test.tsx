/**
 * What OrgLinkCell does with each answer its picker can give. The real
 * `CardPicker` is stubbed here so the test can report a cleared value, which
 * the MUI Autocomplete behind it only sends for a value it was holding.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("@/hooks/useMetamodel", () => import("@/test/hooks").then((m) => m.useMetamodelModule()));
vi.mock("@/components/CardPicker", () => ({
  default: ({
    onChange,
  }: {
    onChange: (v: { id: string; name: string; type: string } | null) => void;
  }) => (
    <div data-testid="picker">
      <button onClick={() => onChange({ id: "org-9", name: "Finance Org", type: "Organization" })}>
        pick
      </button>
      <button onClick={() => onChange(null)}>clear</button>
    </div>
  ),
}));

import OrgLinkCell from "./OrgLinkCell";
import { hookState, withMetamodel } from "@/test/hooks";
import { makeCardType } from "@/test/fixtures/metamodel";

beforeEach(() => {
  hookState.reset();
  withMetamodel([makeCardType({ key: "Organization", label: "Org Unit" })]);
});

function renderOpen() {
  const onChange = vi.fn();
  const onStopEdit = vi.fn();
  render(
    <OrgLinkCell
      organizations={[{ id: "org-1", name: "Sales Dept" }]}
      editing
      onStartEdit={vi.fn()}
      onStopEdit={onStopEdit}
      onChange={onChange}
    />,
  );
  return { onChange, onStopEdit };
}

describe("OrgLinkCell's picker answers", () => {
  it("appends a picked organisation and leaves closing to the host", async () => {
    const user = userEvent.setup();
    const { onChange, onStopEdit } = renderOpen();
    await user.click(screen.getByText("pick"));
    expect(onChange).toHaveBeenCalledWith(["org-1", "org-9"]);
    expect(onStopEdit).not.toHaveBeenCalled();
  });

  it("closes the picker on a cleared value and changes nothing", async () => {
    const user = userEvent.setup();
    const { onChange, onStopEdit } = renderOpen();
    await user.click(screen.getByText("clear"));
    expect(onStopEdit).toHaveBeenCalledTimes(1);
    expect(onChange).not.toHaveBeenCalled();
  });
});
