/**
 * The ArchiMate relationship controls of the relation-type dialogs: what the
 * select shows for no mapping and for an id this release does not know, how
 * the direction hint is worded, and what create / edit send. The broader
 * flows live in `RelationTypesPanel.test.tsx`.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";

import i18n from "@/i18n";
import { ARCHIMATE_RELATIONSHIP_IDS } from "@/lib/archimate";
import RelationTypesPanel, { ArchimateRelationshipControls } from "./RelationTypesPanel";

vi.mock("@/api/client", () => ({
  api: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}));

vi.mock("./RelationTypeValuesDialog", () => ({
  default: () => null,
}));

import { api } from "@/api/client";

const ta = (key: string, opts?: Record<string, unknown>) => i18n.t(`admin:${key}`, opts) as string;

type Mapping = { relationship: string | null; inverse: boolean };

function Controls({
  initial,
  onChange = vi.fn(),
  verb = "uses",
  reverseVerb = "is used by",
}: {
  initial: Mapping;
  onChange?: (v: Mapping) => void;
  verb?: string;
  reverseVerb?: string;
}) {
  const [value, setValue] = useState<Mapping>(initial);
  return (
    <ArchimateRelationshipControls
      value={value}
      onChange={(v) => {
        setValue(v);
        onChange(v);
      }}
      sourceLabel="Organization"
      targetLabel="Application"
      verb={verb}
      reverseVerb={reverseVerb}
    />
  );
}

const relationshipSelect = (root?: HTMLElement) =>
  (root ? within(root) : screen).getByRole("combobox", { name: ta("metamodel.archimate.relationship") });
const inverseSwitch = (root?: HTMLElement) =>
  (root ? within(root) : screen).getByRole("checkbox", { name: ta("metamodel.archimate.inverse") });

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(api.patch).mockResolvedValue({} as never);
  vi.mocked(api.post).mockResolvedValue({} as never);
});

describe("ArchimateRelationshipControls", () => {
  it("shows Not mapped in the select when there is no relationship", () => {
    render(<Controls initial={{ relationship: null, inverse: false }} />);
    expect(relationshipSelect()).toHaveTextContent(ta("metamodel.archimate.notMapped"));
  });

  it("offers Not mapped and the standard relationships only, with no stray option", async () => {
    const user = userEvent.setup();
    render(<Controls initial={{ relationship: "serving", inverse: false }} />);
    await user.click(relationshipSelect());
    const options = await screen.findAllByRole("option");
    expect(options).toHaveLength(1 + ARCHIMATE_RELATIONSHIP_IDS.length);
    expect(options.every((o) => (o.textContent ?? "").trim() !== "")).toBe(true);
  });

  it("keeps a stored id this release does not know, listed and named under its raw id", async () => {
    const user = userEvent.setup();
    render(<Controls initial={{ relationship: "legacy-link", inverse: false }} />);
    expect(relationshipSelect()).toHaveTextContent("legacy-link");
    expect(inverseSwitch()).toHaveAccessibleDescription(
      ta("metamodel.archimate.direction", {
        relationship: "legacy-link",
        from: "Organization",
        to: "Application",
        verb: "uses",
      }),
    );
    await user.click(relationshipSelect());
    const options = await screen.findAllByRole("option");
    expect(options).toHaveLength(2 + ARCHIMATE_RELATIONSHIP_IDS.length);
    expect(options[options.length - 1]).toHaveTextContent("legacy-link");
  });

  it("words the hint without a verb when the verb is only whitespace", () => {
    render(<Controls initial={{ relationship: "serving", inverse: false }} verb="   " />);
    expect(inverseSwitch()).toHaveAccessibleDescription(
      ta("metamodel.archimate.directionNoVerb", {
        relationship: "Serving",
        from: "Organization",
        to: "Application",
      }),
    );
  });

  it("drops the inverse flag when the relationship is cleared", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Controls initial={{ relationship: "serving", inverse: true }} onChange={onChange} />);
    expect(inverseSwitch()).toBeChecked();
    await user.click(relationshipSelect());
    await user.click(
      await screen.findByRole("option", { name: ta("metamodel.archimate.notMapped") }),
    );
    expect(onChange).toHaveBeenLastCalledWith({ relationship: null, inverse: false });
  });
});

/* ------------------------------------------------------------------------- */

/** Card types whose labels differ from their keys, so the hint shows which one it read. */
const ORG = {
  key: "Organization",
  label: "Business Unit",
  icon: "corporate_fare",
  color: "#2889ff",
  has_hierarchy: true,
} as never;
const APP = {
  key: "Application",
  label: "Software",
  icon: "apps",
  color: "#0f7eb5",
  has_hierarchy: false,
} as never;

const REL = {
  key: "relOrgToApp",
  label: "uses",
  reverse_label: "is used by",
  source_type_key: "Organization",
  target_type_key: "Application",
  cardinality: "n:m",
  built_in: true,
  is_hidden: false,
  attributes_schema: [],
  source_visible: true,
  source_mandatory: false,
  target_visible: true,
  target_mandatory: false,
  archimate_relationship: "serving",
  archimate_inverse: true,
};

function renderPanel(relationType: Record<string, unknown> = REL) {
  render(
    <RelationTypesPanel
      types={[ORG, APP]}
      relationTypes={[relationType as never]}
      onRefresh={vi.fn()}
    />,
  );
}

async function openEdit(user: ReturnType<typeof userEvent.setup>) {
  const row = (await screen.findByText("uses")).closest(".MuiCard-root") as HTMLElement;
  await user.click(within(row).getByRole("button", { name: /^edit$/i }));
  return screen.findByRole("dialog");
}

describe("RelationTypesPanel — ArchiMate mapping on save", () => {
  it("keeps a stored inverse flag when the edit leaves the mapping alone", async () => {
    const user = userEvent.setup();
    renderPanel();
    const dialog = await openEdit(user);
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(api.patch).toHaveBeenCalledWith(
        "/metamodel/relation-types/relOrgToApp",
        expect.objectContaining({ archimate_relationship: "serving", archimate_inverse: true }),
      ),
    );
  });

  it("sends a strict false inverse for a type stored with the flag but no relationship", async () => {
    const user = userEvent.setup();
    renderPanel({ ...REL, archimate_relationship: null, archimate_inverse: true });
    const dialog = await openEdit(user);
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(api.patch).toHaveBeenCalledTimes(1));
    const body = vi.mocked(api.patch).mock.calls[0][1] as Record<string, unknown>;
    expect(body.archimate_relationship).toBeNull();
    expect(body.archimate_inverse).toBe(false);
  });

  it("words the edit dialog's hint with the card types' labels, not their keys", async () => {
    const user = userEvent.setup();
    renderPanel();
    const dialog = await openEdit(user);
    expect(inverseSwitch(dialog)).toHaveAccessibleDescription(
      ta("metamodel.archimate.direction", {
        relationship: "Serving",
        from: "Software",
        to: "Business Unit",
        verb: "is used by",
      }),
    );
  });
});

describe("RelationTypesPanel — ArchiMate hint in the create dialog", () => {
  it("names the ends Source / Target type until they are chosen, then by label", async () => {
    const user = userEvent.setup();
    renderPanel();
    await user.click(await screen.findByRole("button", { name: /new relation/i }));
    const dialog = await screen.findByRole("dialog");
    await user.click(relationshipSelect(dialog));
    await user.click(await screen.findByRole("option", { name: "Serving" }));
    expect(inverseSwitch(dialog)).toHaveAccessibleDescription(
      ta("metamodel.archimate.directionNoVerb", {
        relationship: "Serving",
        from: ta("metamodel.sourceType"),
        to: ta("metamodel.targetType"),
      }),
    );

    const [source, target] = within(dialog).getAllByRole("combobox");
    await user.click(source);
    await user.click(await screen.findByRole("option", { name: /Business Unit/ }));
    await user.click(target);
    await user.click(await screen.findByRole("option", { name: /Software/ }));
    expect(inverseSwitch(dialog)).toHaveAccessibleDescription(
      ta("metamodel.archimate.directionNoVerb", {
        relationship: "Serving",
        from: "Business Unit",
        to: "Software",
      }),
    );
  });
});
