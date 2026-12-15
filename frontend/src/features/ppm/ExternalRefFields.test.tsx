/**
 * ExternalRefFields: the external reference's link and display name in the
 * work-package and task dialogs (discussion 1525). Each field shows its own
 * problem inline, or its hint when there is none; an "open" button sits
 * beside a valid link only.
 */
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import ExternalRefFields from "./ExternalRefFields";

const URL = "https://jira.example.com/browse/PROJ-123";
const URL_HINT = "A link to this item in another tool, e.g. Jira or Planner";
const NAME_HINT = "Optional, e.g. PROJ-123";
const URL_INVALID = "Enter a web address starting with http:// or https://";
const URL_TOO_LONG = "The link can be at most 2048 characters";
const NAME_NEEDS_URL = "A display name needs an external link";
const NAME_TOO_LONG = "The display name can be at most 200 characters";
const NAME_ONE_LINE = "The display name must be on one line";
const ALL_ERRORS = [URL_INVALID, URL_TOO_LONG, NAME_NEEDS_URL, NAME_TOO_LONG, NAME_ONE_LINE];

function renderFields(url: string, name: string) {
  const onUrlChange = vi.fn();
  const onNameChange = vi.fn();
  const view = render(
    <ExternalRefFields
      url={url}
      name={name}
      onUrlChange={onUrlChange}
      onNameChange={onNameChange}
    />,
  );
  return { ...view, onUrlChange, onNameChange };
}

const urlField = () => screen.getByRole("textbox", { name: "External link" });
const nameField = () => screen.getByRole("textbox", { name: "Display name" });
const openButton = () => screen.queryByRole("link", { name: "Open in a new tab" });

/** The only error texts on screen, in the order they render. */
function shownErrors(): string[] {
  return ALL_ERRORS.filter((text) => screen.queryByText(text) !== null);
}

describe("ExternalRefFields", () => {
  it("shows both hints and no open button while empty", () => {
    renderFields("", "");
    expect(screen.getByText(URL_HINT)).toBeInTheDocument();
    expect(screen.getByText(NAME_HINT)).toBeInTheDocument();
    expect(shownErrors()).toEqual([]);
    expect(urlField()).toHaveAttribute("aria-invalid", "false");
    expect(nameField()).toHaveAttribute("aria-invalid", "false");
    expect(openButton()).not.toBeInTheDocument();
  });

  it("shows both hints and an open button beside a valid link and name", () => {
    renderFields(URL, "PROJ-123");
    expect(screen.getByText(URL_HINT)).toBeInTheDocument();
    expect(screen.getByText(NAME_HINT)).toBeInTheDocument();
    expect(shownErrors()).toEqual([]);
    const open = openButton();
    expect(open).toHaveAttribute("href", URL);
    expect(open).toHaveAttribute("target", "_blank");
    expect(open).toHaveAttribute("rel", "noopener noreferrer");
  });

  it("opens the link as typed without its surrounding spaces", () => {
    renderFields(`  ${URL}  `, "");
    expect(openButton()).toHaveAttribute("href", URL);
  });

  it("names the open button in its tooltip", async () => {
    const user = userEvent.setup();
    renderFields(URL, "");
    await user.hover(openButton()!);
    expect(await screen.findByRole("tooltip")).toHaveTextContent("Open in a new tab");
  });

  it("flags a link that is not http(s), with no open button", () => {
    renderFields("javascript:alert(1)", "");
    expect(shownErrors()).toEqual([URL_INVALID]);
    expect(screen.queryByText(URL_HINT)).not.toBeInTheDocument();
    expect(screen.getByText(NAME_HINT)).toBeInTheDocument();
    expect(urlField()).toHaveAttribute("aria-invalid", "true");
    expect(openButton()).not.toBeInTheDocument();
  });

  it("flags a link over 2048 characters with its limit, with no open button", () => {
    const long = `https://jira.example.com/${"x".repeat(2049 - 25)}`;
    expect(long).toHaveLength(2049);
    renderFields(long, "");
    expect(shownErrors()).toEqual([URL_TOO_LONG]);
    expect(screen.queryByText(URL_HINT)).not.toBeInTheDocument();
    expect(urlField()).toHaveAttribute("aria-invalid", "true");
    expect(openButton()).not.toBeInTheDocument();
  });

  it("accepts a link of exactly 2048 characters", () => {
    const max = `https://jira.example.com/${"x".repeat(2048 - 25)}`;
    renderFields(max, "");
    expect(shownErrors()).toEqual([]);
    expect(openButton()).toHaveAttribute("href", max);
  });

  it("flags a display name without a link", () => {
    renderFields("", "PROJ-1");
    expect(shownErrors()).toEqual([NAME_NEEDS_URL]);
    expect(screen.queryByText(NAME_HINT)).not.toBeInTheDocument();
    expect(screen.getByText(URL_HINT)).toBeInTheDocument();
    expect(nameField()).toHaveAttribute("aria-invalid", "true");
    expect(urlField()).toHaveAttribute("aria-invalid", "false");
  });

  it("flags a display name over 200 characters with its limit", () => {
    renderFields(URL, "x".repeat(201));
    expect(shownErrors()).toEqual([NAME_TOO_LONG]);
    expect(screen.queryByText(NAME_HINT)).not.toBeInTheDocument();
    expect(nameField()).toHaveAttribute("aria-invalid", "true");
    // The link itself is fine: it keeps its hint and its open button.
    expect(screen.getByText(URL_HINT)).toBeInTheDocument();
    expect(openButton()).toHaveAttribute("href", URL);
  });

  it("flags a display name that is not on one line", () => {
    renderFields(URL, "PROJ\t123");
    expect(shownErrors()).toEqual([NAME_ONE_LINE]);
    expect(screen.queryByText(NAME_HINT)).not.toBeInTheDocument();
    expect(nameField()).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByText(URL_HINT)).toBeInTheDocument();
  });

  it("hands each field's typed value to its own callback", () => {
    const { onUrlChange, onNameChange } = renderFields("", "");
    fireEvent.change(urlField(), { target: { value: "https://x.example/a" } });
    expect(onUrlChange).toHaveBeenCalledExactlyOnceWith("https://x.example/a");
    expect(onNameChange).not.toHaveBeenCalled();
    fireEvent.change(nameField(), { target: { value: "X-1 " } });
    expect(onNameChange).toHaveBeenCalledExactlyOnceWith("X-1 ");
    expect(onUrlChange).toHaveBeenCalledTimes(1);
  });

  it("lays the two fields out in one flex box, the link twice the name's width", () => {
    const { container } = renderFields(URL, "PROJ-123");
    const row = container.firstElementChild as HTMLElement;
    expect(row).toHaveStyle({ display: "flex" });
    const [link, name] = Array.from(row.children) as HTMLElement[];
    expect(link).toContainElement(urlField());
    expect(name).toContainElement(nameField());
    expect(link).toHaveStyle({ flexGrow: "2" });
    expect(name).toHaveStyle({ flexGrow: "1" });
  });
});
