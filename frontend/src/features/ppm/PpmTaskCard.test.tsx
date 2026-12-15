/**
 * The task board's card: its external reference (discussion 1525) is a
 * compact new-tab link that neither opens the task nor starts a drag.
 */
import { fireEvent, render, screen } from "@testing-library/react";
import { DndContext, MouseSensor, useSensor, useSensors } from "@dnd-kit/core";
import { SortableContext } from "@dnd-kit/sortable";
import { describe, expect, it, vi } from "vitest";

import type { PpmTask } from "@/types";

import PpmTaskCard from "./PpmTaskCard";

const JIRA = "https://jira.example.com/browse/ERP-163";

function task(over: Partial<PpmTask> = {}): PpmTask {
  return {
    id: "t1",
    initiative_id: "i1",
    title: "Execute UAT",
    description: null,
    status: "todo",
    priority: "high",
    assignee_id: null,
    assignee_name: null,
    start_date: null,
    due_date: null,
    sort_order: 0,
    tags: [],
    wbs_id: null,
    comment_count: 0,
    external_url: null,
    external_ref: null,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
    ...over,
  };
}

function Board({ item, onClick, onDragStart }: {
  item: PpmTask;
  onClick: () => void;
  onDragStart: () => void;
}) {
  // No activation constraint: a mouse-down that reaches the card starts a drag.
  const sensors = useSensors(useSensor(MouseSensor));
  return (
    <DndContext sensors={sensors} onDragStart={onDragStart}>
      <SortableContext items={[item.id]}>
        <PpmTaskCard task={item} onClick={onClick} />
      </SortableContext>
    </DndContext>
  );
}

function renderCard(item: PpmTask) {
  const onClick = vi.fn();
  const onDragStart = vi.fn();
  render(<Board item={item} onClick={onClick} onDragStart={onDragStart} />);
  return { onClick, onDragStart };
}

describe("PpmTaskCard external reference", () => {
  it("shows the display name as a new-tab link", () => {
    renderCard(task({ external_url: JIRA, external_ref: "ERP-163" }));
    const link = screen.getByRole("link", { name: "ERP-163" });
    expect(link).toHaveAttribute("href", JIRA);
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
  });

  it("shows a link icon without a display name", () => {
    renderCard(task({ external_url: JIRA }));
    expect(screen.getByRole("link", { name: `Open external link ${JIRA}` })).toBeInTheDocument();
  });

  it("has no link without a reference", () => {
    renderCard(task());
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
    expect(screen.getByText("Execute UAT")).toBeInTheDocument();
  });

  it("opens the task and starts a drag from the card, but neither from the link", () => {
    const { onClick, onDragStart } = renderCard(
      task({ external_url: JIRA, external_ref: "ERP-163" }),
    );
    const link = screen.getByRole("link", { name: "ERP-163" });
    fireEvent.mouseDown(link, { button: 0 });
    fireEvent.click(link);
    expect(onDragStart).not.toHaveBeenCalled();
    expect(onClick).not.toHaveBeenCalled();

    // The same events on the card itself do both: the check above is not vacuous.
    const title = screen.getByText("Execute UAT");
    fireEvent.click(title);
    expect(onClick).toHaveBeenCalledTimes(1);
    fireEvent.mouseDown(title, { button: 0 });
    expect(onDragStart).toHaveBeenCalledTimes(1);
  });

  it("keeps the link compact on the card: small type, at most 120px wide", () => {
    renderCard(
      task({ external_url: JIRA, external_ref: "ERP-163 Execute the user acceptance tests" }),
    );
    expect(screen.getByRole("link", { name: /^ERP-163/ })).toHaveStyle({
      fontSize: "0.7rem",
      maxWidth: "120px",
    });
  });
});
