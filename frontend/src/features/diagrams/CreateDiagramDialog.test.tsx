import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";

vi.mock("@/api/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/api/client")>()),
  api: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}));
vi.mock("@/hooks/useMetamodel", () => ({
  useMetamodel: () => ({ types: [], relationTypes: [], loading: false }),
}));

import { api } from "@/api/client";
import { invalidateDiagramNotation } from "@/hooks/useDiagramNotation";
import CreateDiagramDialog from "./CreateDiagramDialog";

function renderDialog() {
  return render(
    <MemoryRouter>
      <CreateDiagramDialog open onClose={() => {}} navigateOnCreate={false} />
    </MemoryRouter>,
  );
}

async function create(name: string) {
  fireEvent.change(screen.getByRole("textbox", { name: "Name" }), { target: { value: name } });
  fireEvent.click(screen.getByRole("button", { name: "Create" }));
  await waitFor(() => expect(api.post).toHaveBeenCalledTimes(1));
  return vi.mocked(api.post).mock.calls[0][1] as { name: string; data: { notation: string } };
}

beforeEach(() => {
  vi.mocked(api.get).mockResolvedValue({ items: [] });
  vi.mocked(api.post).mockResolvedValue({ id: "d-new" });
});
afterEach(() => vi.clearAllMocks());

describe("CreateDiagramDialog notation", () => {
  it("starts from the admin default and stamps it on the new diagram", async () => {
    invalidateDiagramNotation("archimate");
    renderDialog();
    expect(await screen.findByRole("combobox", { name: "Notation" })).toHaveTextContent("ArchiMate®");
    const body = await create("Landscape");
    expect(body).toMatchObject({ name: "Landscape", data: { notation: "archimate" } });
  });

  it("writes the notation the user picked", async () => {
    invalidateDiagramNotation("archimate");
    renderDialog();
    fireEvent.mouseDown(await screen.findByRole("combobox", { name: "Notation" }));
    fireEvent.click(within(screen.getByRole("listbox")).getByRole("option", { name: "Standard" }));
    expect(screen.getByRole("combobox", { name: "Notation" })).toHaveTextContent("Standard");
    const body = await create("Plain");
    expect(body.data).toEqual({ notation: "standard" });
  });

  it("keeps what was typed when the admin default arrives late, and follows it until the user picks", async () => {
    invalidateDiagramNotation("standard");
    renderDialog();
    const name = screen.getByRole("textbox", { name: "Name" });
    fireEvent.change(name, { target: { value: "Half typed" } });
    fireEvent.change(screen.getByRole("textbox", { name: "Description" }), { target: { value: "Notes" } });
    // The fallback GET resolves while the dialog is open.
    act(() => invalidateDiagramNotation("archimate"));
    expect(await screen.findByRole("combobox", { name: "Notation" })).toHaveTextContent("ArchiMate®");
    expect(name).toHaveValue("Half typed");
    expect(screen.getByRole("textbox", { name: "Description" })).toHaveValue("Notes");
    // Once the user picks, a later default no longer moves the select.
    fireEvent.mouseDown(screen.getByRole("combobox", { name: "Notation" }));
    fireEvent.click(within(screen.getByRole("listbox")).getByRole("option", { name: "Standard" }));
    act(() => invalidateDiagramNotation("archimate"));
    expect(screen.getByRole("combobox", { name: "Notation" })).toHaveTextContent("Standard");
    fireEvent.click(screen.getByRole("button", { name: "Create" }));
    await waitFor(() => expect(api.post).toHaveBeenCalledTimes(1));
    expect(vi.mocked(api.post).mock.calls[0][1]).toMatchObject({
      name: "Half typed",
      description: "Notes",
      data: { notation: "standard" },
    });
  });

  it("starts from the default again when it is reopened", async () => {
    invalidateDiagramNotation("archimate");
    const view = render(
      <MemoryRouter>
        <CreateDiagramDialog open onClose={() => {}} navigateOnCreate={false} />
      </MemoryRouter>,
    );
    fireEvent.mouseDown(await screen.findByRole("combobox", { name: "Notation" }));
    fireEvent.click(within(screen.getByRole("listbox")).getByRole("option", { name: "Standard" }));
    for (const open of [false, true]) {
      view.rerender(
        <MemoryRouter>
          <CreateDiagramDialog open={open} onClose={() => {}} navigateOnCreate={false} />
        </MemoryRouter>,
      );
    }
    expect(await screen.findByRole("combobox", { name: "Notation" })).toHaveTextContent("ArchiMate®");
  });

  it("defaults to standard when the admin default is standard", async () => {
    invalidateDiagramNotation("standard");
    renderDialog();
    const body = await create("Other");
    expect(body.data).toEqual({ notation: "standard" });
  });
});
