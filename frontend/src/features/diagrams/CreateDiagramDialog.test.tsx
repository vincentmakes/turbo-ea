import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";

vi.mock("@/api/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/api/client")>()),
  api: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}));
vi.mock("@/hooks/useMetamodel", () => ({
  useMetamodel: () => ({ types: [], relationTypes: [], loading: false }),
}));

import { api } from "@/api/client";
import i18n from "@/i18n";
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

function pickNotation(label: string) {
  fireEvent.mouseDown(screen.getByRole("combobox", { name: "Notation" }));
  fireEvent.click(within(screen.getByRole("listbox")).getByRole("option", { name: label }));
}

describe("CreateDiagramDialog notation", () => {
  it("starts on standard and stamps it on the new diagram", async () => {
    renderDialog();
    const select = await screen.findByRole("combobox", { name: "Notation" });
    expect(select).toHaveTextContent("Standard");
    // The choice explains itself under the field.
    const helper = document.getElementById(select.getAttribute("aria-describedby")!.split(" ")[0])!;
    expect(helper.textContent!.length).toBeGreaterThan(0);
    expect(helper.textContent).toBe(i18n.t("diagrams:gallery.notation.helperText"));
    const body = await create("Landscape");
    expect(body).toMatchObject({ name: "Landscape", data: { notation: "standard" } });
  });

  it("writes ArchiMate when the user picks it", async () => {
    renderDialog();
    await screen.findByRole("combobox", { name: "Notation" });
    pickNotation("ArchiMate®");
    expect(screen.getByRole("combobox", { name: "Notation" })).toHaveTextContent("ArchiMate®");
    const body = await create("Layered");
    expect(body.data).toEqual({ notation: "archimate" });
  });

  it("keeps what was typed when a notation is picked", async () => {
    renderDialog();
    const name = screen.getByRole("textbox", { name: "Name" });
    fireEvent.change(name, { target: { value: "Half typed" } });
    fireEvent.change(screen.getByRole("textbox", { name: "Description" }), {
      target: { value: "Notes" },
    });
    pickNotation("ArchiMate®");
    expect(name).toHaveValue("Half typed");
    expect(screen.getByRole("textbox", { name: "Description" })).toHaveValue("Notes");
    fireEvent.click(screen.getByRole("button", { name: "Create" }));
    await waitFor(() => expect(api.post).toHaveBeenCalledTimes(1));
    expect(vi.mocked(api.post).mock.calls[0][1]).toMatchObject({
      name: "Half typed",
      description: "Notes",
      data: { notation: "archimate" },
    });
  });

  it("starts on standard again when it is reopened after ArchiMate was picked", async () => {
    const view = render(
      <MemoryRouter>
        <CreateDiagramDialog open onClose={() => {}} navigateOnCreate={false} />
      </MemoryRouter>,
    );
    await screen.findByRole("combobox", { name: "Notation" });
    pickNotation("ArchiMate®");
    expect(screen.getByRole("combobox", { name: "Notation" })).toHaveTextContent("ArchiMate®");
    for (const open of [false, true]) {
      view.rerender(
        <MemoryRouter>
          <CreateDiagramDialog open={open} onClose={() => {}} navigateOnCreate={false} />
        </MemoryRouter>,
      );
    }
    await waitFor(() =>
      expect(screen.getByRole("combobox", { name: "Notation" })).toHaveTextContent("Standard"),
    );
    const body = await create("Again");
    expect(body.data).toEqual({ notation: "standard" });
  });
});
