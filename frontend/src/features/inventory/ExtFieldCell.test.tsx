import { render, screen } from "@testing-library/react";
import { describe, it, expect, beforeEach } from "vitest";
import ExtFieldCell from "./ExtFieldCell";
import { registerExtension, resetExtensionHost } from "@/lib/extensionHost";
import type { FieldDef } from "@/types";

const FIELD: FieldDef = {
  key: "score",
  label: "Score",
  type: "ext.sample.score",
  weight: 0,
};

describe("ExtFieldCell", () => {
  beforeEach(() => {
    resetExtensionHost();
  });

  it("renders the registered field-type display component", () => {
    registerExtension("sample", {
      key: "sample",
      sdkVersion: "1.18",
      fieldTypes: [
        {
          type: "ext.sample.score",
          label: "Score",
          display: ({ value }) => <div data-testid="ext-display">{String(value)}%</div>,
        },
      ],
    });
    render(<ExtFieldCell field={FIELD} value={75} />);
    expect(screen.getByTestId("ext-display")).toHaveTextContent("75%");
  });

  it("degrades to the plain value when no display is registered", () => {
    render(<ExtFieldCell field={FIELD} value={42} />);
    expect(screen.getByText("42")).toBeInTheDocument();
  });

  it("renders nothing for an empty value without a registered display", () => {
    const { container } = render(<ExtFieldCell field={FIELD} value={null} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("shows the type's text when it has no display", () => {
    registerExtension("sample", {
      key: "sample",
      sdkVersion: "1.43",
      fieldTypes: [
        {
          type: "ext.sample.score",
          label: "Score",
          text: (value, field, config) =>
            `${String(value)} stars (${field.key}, ${String((config as { unit?: string } | undefined)?.unit)})`,
          defaultConfig: { unit: "pt" },
        },
      ],
    });
    const { container } = render(<ExtFieldCell field={FIELD} value={4} />);
    expect(container).toHaveTextContent(/^4 stars \(score, pt\)$/);
  });

  it("prefers the display over the text", () => {
    registerExtension("sample", {
      key: "sample",
      sdkVersion: "1.43",
      fieldTypes: [
        {
          type: "ext.sample.score",
          label: "Score",
          text: (value) => `${String(value)} stars`,
          display: ({ value }) => <div data-testid="ext-display">{String(value)}%</div>,
        },
      ],
    });
    const { container } = render(<ExtFieldCell field={FIELD} value={4} />);
    expect(screen.getByTestId("ext-display")).toHaveTextContent("4%");
    expect(container).not.toHaveTextContent("stars");
  });

  it("shows the stored value when the type has neither display nor text", () => {
    registerExtension("sample", {
      key: "sample",
      sdkVersion: "1.43",
      fieldTypes: [{ type: "ext.sample.score", label: "Score" }],
    });
    const { container } = render(<ExtFieldCell field={FIELD} value={4} />);
    expect(container).toHaveTextContent(/^4$/);
  });

  it("shows the stored value when the text throws", () => {
    registerExtension("sample", {
      key: "sample",
      sdkVersion: "1.43",
      fieldTypes: [
        {
          type: "ext.sample.score",
          label: "Score",
          text: () => {
            throw new Error("boom");
          },
        },
      ],
    });
    const { container } = render(<ExtFieldCell field={FIELD} value={4} />);
    expect(container).toHaveTextContent(/^4$/);
  });

  it("renders nothing when the text is empty, and shows a zero", () => {
    registerExtension("sample", {
      key: "sample",
      sdkVersion: "1.43",
      fieldTypes: [{ type: "ext.sample.score", label: "Score", text: () => "" }],
    });
    const { container } = render(<ExtFieldCell field={FIELD} value={4} />);
    expect(container).toBeEmptyDOMElement();
    resetExtensionHost();
    const zero = render(<ExtFieldCell field={FIELD} value={0} />);
    expect(zero.container).toHaveTextContent(/^0$/);
  });

  it("renders nothing for a blank value, without asking the type's text", () => {
    registerExtension("sample", {
      key: "sample",
      sdkVersion: "1.43",
      fieldTypes: [{ type: "ext.sample.score", label: "Score", text: (v) => `${String(v)} stars` }],
    });
    for (const value of [null, undefined, "", []]) {
      expect(render(<ExtFieldCell field={FIELD} value={value} />).container).toBeEmptyDOMElement();
    }
  });
});
