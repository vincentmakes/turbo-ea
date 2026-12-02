/**
 * The shared editable Organizations cell of the steps and pools-and-lanes
 * tables: a picker that appends, chips that delete, and the read-only
 * inherited chips beside them.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";

vi.mock("@/api/client", () => import("@/test/apiMock").then((m) => m.apiClientModule()));
vi.mock("@/hooks/useMetamodel", () => import("@/test/hooks").then((m) => m.useMetamodelModule()));

import OrgLinkCell from "./OrgLinkCell";
import type { OrgLinkCellProps } from "./OrgLinkCell";
import { mockApi } from "@/test/apiMock";
import { hookState, withMetamodel } from "@/test/hooks";
import { makeCardType } from "@/test/fixtures/metamodel";

/** The host owns the editing flag, as ProcessFlowTab does. */
function Host(props: Partial<OrgLinkCellProps> & { onChange: (ids: string[]) => void }) {
  const [editing, setEditing] = useState(false);
  return (
    <OrgLinkCell
      editing={editing}
      onStartEdit={() => setEditing(true)}
      onStopEdit={() => setEditing(false)}
      {...props}
    />
  );
}

beforeEach(() => {
  mockApi.reset();
  hookState.reset();
  withMetamodel([makeCardType({ key: "Organization", label: "Org Unit" })]);
  mockApi.on("get", /^\/cards\?/, {
    items: [
      { id: "org-1", name: "Sales Dept", type: "Organization" },
      { id: "org-9", name: "Finance Org", type: "Organization" },
    ],
    total: 2,
  });
});

describe("OrgLinkCell", () => {
  it("offers a link, named by the metamodel label, when nothing is linked or inherited", () => {
    render(<Host onChange={vi.fn()} />);
    expect(screen.getByText("Link Org Unit")).toBeInTheDocument();
  });

  it("appends a picked organisation to the linked set", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Host organizations={[{ id: "org-1", name: "Sales Dept" }]} onChange={onChange} />);
    await user.click(screen.getByText("Sales Dept"));
    expect(screen.getByPlaceholderText("Search Org Unit...")).toBeInTheDocument();
    // Already-linked organisations are excluded from the picker.
    expect(await screen.findByRole("option", { name: /Finance Org/ })).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: /Sales Dept/ })).toBeNull();
    await user.click(screen.getByRole("option", { name: /Finance Org/ }));
    expect(onChange).toHaveBeenCalledWith(["org-1", "org-9"]);
  });

  it("removes one organisation and keeps the rest", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(
      <Host
        organizations={[
          { id: "org-1", name: "Sales Dept" },
          { id: "org-2", name: "Ops" },
        ]}
        onChange={onChange}
      />,
    );
    const chip = screen.getByText("Sales Dept").closest(".MuiChip-root") as HTMLElement;
    await user.click(chip.querySelector(".MuiChip-deleteIcon")!);
    expect(onChange).toHaveBeenCalledWith(["org-2"]);
    // A cell holding its own organisations offers no "Link …" prompt.
    expect(screen.queryByText("Link Org Unit")).toBeNull();
    expect(screen.queryByText("add_link")).toBeNull();
    // Deleting does not open the picker.
    expect(screen.queryByPlaceholderText("Search Org Unit...")).toBeNull();
  });

  it("closes the picker on blur without a change", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(
      <>
        <Host onChange={onChange} />
        <button>elsewhere</button>
      </>,
    );
    await user.click(screen.getByText("Link Org Unit"));
    expect(screen.getByPlaceholderText("Search Org Unit...")).toBeInTheDocument();
    await user.click(screen.getByText("elsewhere"));
    await waitFor(() => expect(screen.queryByPlaceholderText("Search Org Unit...")).toBeNull());
    expect(onChange).not.toHaveBeenCalled();
  });

  it("shows inherited organisations read-only, and drops the link text for an add icon", () => {
    render(
      <Host
        inherited={[{ id: "org-1", name: "Sales Dept", from_type: "lane", from_name: "Sales" }]}
        onChange={vi.fn()}
      />,
    );
    const chip = screen.getByTestId("inherited-org-chip");
    expect(chip).toHaveTextContent("Sales Dept");
    expect(chip.querySelector(".MuiChip-deleteIcon")).toBeNull();
    expect(screen.queryByText("Link Org Unit")).toBeNull();
  });

  it("shows own and inherited organisations side by side", () => {
    render(
      <Host
        organizations={[{ id: "org-2", name: "Ops" }]}
        inherited={[{ id: "org-1", name: "Sales Dept", from_type: "lane", from_name: "Sales" }]}
        onChange={vi.fn()}
      />,
    );
    const own = screen.getByText("Ops").closest(".MuiChip-root") as HTMLElement;
    expect(own.querySelector(".MuiChip-deleteIcon")).not.toBeNull();
    expect(screen.getByTestId("inherited-org-chip")).toHaveTextContent("Sales Dept");
  });

  it("still offers an organisation the step only inherits, and links it as its own", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(
      <Host
        organizations={[{ id: "org-2", name: "Ops" }]}
        inherited={[{ id: "org-1", name: "Sales Dept", from_type: "lane", from_name: "Sales" }]}
        onChange={onChange}
      />,
    );
    await user.click(screen.getByText("Ops"));
    // Only own links are excluded: the inherited Sales Dept stays pickable.
    await user.click(await screen.findByRole("option", { name: /Sales Dept/ }));
    expect(onChange).toHaveBeenCalledWith(["org-2", "org-1"]);
  });

  it("names the column itself while the metamodel has no Organization type", () => {
    withMetamodel([]);
    render(<Host onChange={vi.fn()} />);
    expect(screen.getByText("Link Organization")).toBeInTheDocument();
  });
});
