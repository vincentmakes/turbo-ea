import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { api } from "@/api/client";
import type { PpmWbs } from "@/types";

import PpmWbsDialog from "./PpmWbsDialog";

const { get } = vi.hoisted(() => ({ get: vi.fn() }));

vi.mock("@/api/client", () => ({
  api: {
    get,
    post: vi.fn().mockResolvedValue({}),
    patch: vi.fn().mockResolvedValue({}),
    delete: vi.fn().mockResolvedValue({}),
  },
  ApiError: class ApiError extends Error {},
}));

function wbs(overrides: Partial<PpmWbs> = {}): PpmWbs {
  return {
    id: "w1",
    initiative_id: "i1",
    title: "Phase 1",
    description: null,
    parent_id: null,
    start_date: "2026-01-01",
    end_date: "2026-03-31",
    is_milestone: false,
    completion: 0,
    assignee_id: null,
    ...overrides,
  } as PpmWbs;
}

function renderDialog(props: Partial<React.ComponentProps<typeof PpmWbsDialog>> = {}) {
  return render(
    <PpmWbsDialog
      initiativeId="i1"
      wbsList={[]}
      onClose={vi.fn()}
      onSaved={vi.fn()}
      {...props}
    />,
  );
}

beforeEach(() => {
  get.mockResolvedValue([]);
});

describe("PpmWbsDialog labels", () => {
  it("names the milestone when opened from the Add milestone action", () => {
    renderDialog({ defaultMilestone: true });

    // Both the title and the submit button, hence getAllBy.
    expect(screen.getAllByText("Add Milestone").length).toBeGreaterThan(0);
    expect(screen.queryByText("Add Work Package")).not.toBeInTheDocument();
  });

  it("names the work package when opened from the Add work package action", () => {
    renderDialog({ defaultMilestone: false });

    expect(screen.getAllByText("Add Work Package").length).toBeGreaterThan(0);
    expect(screen.queryByText("Add Milestone")).not.toBeInTheDocument();
  });

  it("follows the Milestone toggle live", async () => {
    const user = userEvent.setup();
    renderDialog({ defaultMilestone: false });

    expect(screen.getAllByText("Add Work Package").length).toBeGreaterThan(0);

    await user.click(screen.getByRole("checkbox", { name: /milestone/i }));

    expect(screen.getAllByText("Add Milestone").length).toBeGreaterThan(0);
    expect(screen.queryByText("Add Work Package")).not.toBeInTheDocument();
  });

  it("uses milestone wording when editing an existing milestone", async () => {
    const user = userEvent.setup();
    renderDialog({ wbs: wbs({ is_milestone: true, title: "Go live" }) });

    expect(screen.getByText("Edit Milestone")).toBeInTheDocument();
    expect(screen.getByText("Delete Milestone")).toBeInTheDocument();

    await user.click(screen.getByText("Delete Milestone"));

    expect(screen.getByText("Delete this milestone?")).toBeInTheDocument();
  });

  it("uses work-package wording when editing an existing work package", async () => {
    const user = userEvent.setup();
    renderDialog({ wbs: wbs() });

    expect(screen.getByText("Edit Work Package")).toBeInTheDocument();
    expect(screen.getByText("Delete Work Package")).toBeInTheDocument();

    await user.click(screen.getByText("Delete Work Package"));

    expect(
      screen.getByText(/Delete this work package\? Tasks assigned to it/),
    ).toBeInTheDocument();
  });
});

describe("PpmWbsDialog completion slider", () => {
  it("is read-only for a package that already holds tasks", () => {
    // Its completion is rolled up from the tasks; a slider value would be
    // overwritten on the next task save (#1111).
    renderDialog({ wbs: wbs(), hasTasks: true });
    expect(screen.getByRole("slider")).toBeDisabled();
    expect(screen.getByText("Completion is auto-calculated from child items")).toBeInTheDocument();
  });

  it("stays editable for a leaf package without tasks", () => {
    renderDialog({ wbs: wbs() });
    expect(screen.getByRole("slider")).not.toBeDisabled();
  });
});

describe("PpmWbsDialog description", () => {
  it("grows with its content instead of sitting at three fixed rows", () => {
    const text = Array.from({ length: 20 }, (_, i) => `Scope item ${i + 1}`).join("\n");
    renderDialog({ wbs: wbs({ description: text }) });

    const field = screen.getByRole("textbox", { name: "Description" });
    expect(field.tagName).toBe("TEXTAREA");
    expect(field).toHaveValue(text);
    // minRows/maxRows render MUI's autosizing textarea (no fixed `rows`,
    // plus a hidden read-only twin it measures the text in).
    expect(field).not.toHaveAttribute("rows");
    const shadow = field.parentElement?.querySelector('textarea[aria-hidden="true"]');
    expect(shadow).not.toBeNull();
    expect(shadow).toHaveAttribute("readonly");
    expect(shadow).not.toBe(field);
  });
});

describe("PpmWbsDialog external reference", () => {
  const URL = "https://jira.example.com/browse/ERP-142";
  const urlField = () => screen.getByRole("textbox", { name: "External link" });
  const nameField = () => screen.getByRole("textbox", { name: "Display name" });
  const saveButton = () => screen.getByRole("button", { name: "Save" });

  beforeEach(() => {
    vi.mocked(api.patch).mockClear();
    vi.mocked(api.post).mockClear();
  });

  it("shows the stored link and name, with an open button for the link", () => {
    renderDialog({ wbs: wbs({ external_url: URL, external_ref: "ERP-142" }) });
    expect(urlField()).toHaveValue(URL);
    expect(nameField()).toHaveValue("ERP-142");
    const open = screen.getByRole("link", { name: "Open in a new tab" });
    expect(open).toHaveAttribute("href", URL);
    expect(open).toHaveAttribute("target", "_blank");
    expect(open).toHaveAttribute("rel", "noopener noreferrer");
  });

  it("sends the trimmed link and name on save", async () => {
    const user = userEvent.setup();
    const onSaved = vi.fn();
    renderDialog({ wbs: wbs(), onSaved });
    await user.type(urlField(), ` ${URL}  `);
    await user.type(nameField(), "  ERP-142");
    await user.click(saveButton());
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(api.patch).toHaveBeenCalledWith(
      "/ppm/wbs/w1",
      expect.objectContaining({ external_url: URL, external_ref: "ERP-142" }),
    );
  });

  it("sends null for both when they are cleared", async () => {
    const user = userEvent.setup();
    const onSaved = vi.fn();
    renderDialog({ wbs: wbs({ external_url: URL, external_ref: "ERP-142" }), onSaved });
    await user.clear(nameField());
    await user.clear(urlField());
    await user.click(saveButton());
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(api.patch).toHaveBeenCalledWith(
      "/ppm/wbs/w1",
      expect.objectContaining({ external_url: null, external_ref: null }),
    );
  });

  it("creates a work package with the reference", async () => {
    const user = userEvent.setup();
    const onSaved = vi.fn();
    renderDialog({ onSaved });
    await user.type(screen.getByRole("textbox", { name: "Title" }), "Build");
    await user.type(urlField(), URL);
    await user.type(nameField(), "ERP-142");
    await user.click(screen.getByRole("button", { name: "Add Work Package" }));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(api.post).toHaveBeenCalledWith(
      "/ppm/initiatives/i1/wbs",
      expect.objectContaining({ external_url: URL, external_ref: "ERP-142" }),
    );
  });

  it("blocks the save on a link that is not http(s)", async () => {
    const user = userEvent.setup();
    renderDialog({ wbs: wbs() });
    await user.type(urlField(), "mailto:x@y.z");
    expect(
      await screen.findByText("Enter a web address starting with http:// or https://"),
    ).toBeInTheDocument();
    expect(saveButton()).toBeDisabled();
    expect(screen.queryByRole("link", { name: "Open in a new tab" })).not.toBeInTheDocument();
    expect(api.patch).not.toHaveBeenCalled();
  });

  it("blocks the save on a display name without a link", async () => {
    const user = userEvent.setup();
    renderDialog({ wbs: wbs() });
    await user.type(nameField(), "ERP-1");
    expect(await screen.findByText("A display name needs an external link")).toBeInTheDocument();
    expect(nameField()).toHaveAttribute("aria-invalid", "true");
    expect(saveButton()).toBeDisabled();
  });

  it("refuses an over-long display name", async () => {
    renderDialog({ wbs: wbs({ external_url: URL, external_ref: "x".repeat(201) }) });
    expect(
      await screen.findByText("The display name can be at most 200 characters"),
    ).toBeInTheDocument();
    expect(saveButton()).toBeDisabled();
  });
});

describe("PpmWbsDialog Save button", () => {
  const titleField = () => screen.getByRole("textbox", { name: "Title" });

  beforeEach(() => {
    vi.mocked(api.patch).mockClear();
  });

  it("is disabled while the title is empty or only spaces", async () => {
    const user = userEvent.setup();
    renderDialog({ wbs: wbs() });
    const save = screen.getByRole("button", { name: "Save" });
    expect(save).toBeEnabled();
    await user.clear(titleField());
    expect(save).toBeDisabled();
    await user.type(titleField(), "   ");
    expect(save).toBeDisabled();
    fireEvent.click(save);
    expect(api.patch).not.toHaveBeenCalled();
    await user.type(titleField(), "Build");
    expect(save).toBeEnabled();
  });

  it("is disabled while a save is in flight", async () => {
    const user = userEvent.setup();
    let finish: (value: unknown) => void = () => {};
    vi.mocked(api.patch).mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
    const onSaved = vi.fn();
    renderDialog({ wbs: wbs(), onSaved });
    const save = screen.getByRole("button", { name: "Save" });
    await user.click(save);
    await waitFor(() => expect(save).toBeDisabled());
    fireEvent.click(save);
    expect(api.patch).toHaveBeenCalledTimes(1);
    finish({});
    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(save).toBeEnabled());
  });
});
