/**
 * The viewer's click handler: a step opens the details popover, a pool or lane
 * and an element the payload does not list open nothing. bpmn-js is replaced
 * by a fake whose event bus hands the test the `element.click` listener.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router";

const fake = vi.hoisted(() => ({
  click: null as null | ((e: { element?: { id: string } }) => void),
}));

vi.mock("bpmn-js/lib/NavigatedViewer", () => ({
  default: class FakeNavigatedViewer {
    async importXML() {}
    get(name: string) {
      if (name === "canvas") return { zoom: () => {} };
      if (name === "overlays") return { add: () => {} };
      if (name === "eventBus") {
        return {
          on: (event: string, cb: (e: { element?: { id: string } }) => void) => {
            if (event === "element.click") fake.click = cb;
          },
        };
      }
      // elementRegistry: every id has a shape and graphics in the document.
      return {
        get: (id: string) => ({ id }),
        getGraphics: (id: string) => {
          const gfx = document.createElement("div");
          gfx.dataset.gfx = id;
          document.body.appendChild(gfx);
          return gfx;
        },
      };
    }
    destroy() {}
  },
}));

import BpmnViewer from "./BpmnViewer";
import type { BpmnViewerElement } from "./BpmnViewer";

const ELEMENTS: BpmnViewerElement[] = [
  {
    bpmn_element_id: "Task_1",
    element_type: "task",
    name: "Approve order",
    is_automated: false,
    inherited_organizations: [{ id: "o1", name: "Sales Dept", from_type: "lane", from_name: "Sales" }],
  },
  { bpmn_element_id: "Lane_1", element_type: "lane", name: "Sales", is_automated: false },
  { bpmn_element_id: "Pool_1", element_type: "participant", name: "Acme", is_automated: false },
];

async function renderViewer() {
  const onElementClick = vi.fn();
  render(
    <MemoryRouter>
      <BpmnViewer bpmnXml="<definitions/>" elements={ELEMENTS} onElementClick={onElementClick} />
    </MemoryRouter>,
  );
  await waitFor(() => expect(fake.click).not.toBeNull());
  return onElementClick;
}

function clickOn(id: string) {
  act(() => fake.click!({ element: { id } }));
}

beforeEach(() => {
  fake.click = null;
  document.querySelectorAll("[data-gfx]").forEach((n) => n.remove());
});

describe("BpmnViewer element clicks", () => {
  it("opens the popover for a step, with what it inherits", async () => {
    const onElementClick = await renderViewer();
    clickOn("Task_1");
    expect(onElementClick).toHaveBeenCalledWith("Task_1");
    expect(await screen.findByText("Approve order")).toBeInTheDocument();
    expect(screen.getByTestId("inherited-org-chip")).toHaveTextContent("Sales Dept");
  });

  it("opens nothing for a pool or a lane", async () => {
    const onElementClick = await renderViewer();
    clickOn("Lane_1");
    clickOn("Pool_1");
    expect(onElementClick).not.toHaveBeenCalled();
    expect(screen.queryByRole("presentation")).toBeNull();
  });

  it("opens nothing for an element the payload does not list", async () => {
    const onElementClick = await renderViewer();
    clickOn("Flow_9");
    expect(onElementClick).not.toHaveBeenCalled();
    expect(screen.queryByRole("presentation")).toBeNull();
  });
});
