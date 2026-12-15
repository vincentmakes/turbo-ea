---
title: "Link dots on a process flow: every view of a revision gets that revision's links, print draws them into the picture with a colour legend, and archived revision…"
author: Claude
date: 2026-12-15
branch: claude/stoic-meitner-zxjgf7
cost: { minutes: 7, tokens: 151804 }
id: l-edc2edfb
scope: repo
status: active
src: agent
touches:
  - frontend/src/features/bpm/ProcessFlowTab.tsx
  - frontend/src/features/bpm/linkDots.ts
  - backend/app/api/v1/bpm_workflow.py
  - frontend/src/features/bpm/BpmnViewer.tsx
---

## Decided
Issue 1530 (15 Dec 2026): the dots that mark a step's linked cards showed in the small viewer on the Process Flow tab but not in View Full Size and not on Print / PDF. The owner chose:
- Print shows the dots and, under the diagram, a legend naming the card type behind each colour used. No card names on paper.
- A draft's inline preview and the full-screen view of a draft or pending revision show that draft's own links too, although the issue named only the published flow.
- Archived and withdrawn revisions show no dots.

## Tried and ruled out
- Dots only on the printed page (the literal ask): on paper a dot cannot be hovered, so a colour with no legend says nothing.
- A table of each step's linked card names under the printed diagram: the print page would grow past one sheet; the owner did not want it.
- Dots on archived revisions: a revision's links are consumed into the live rows when it is approved and are not kept per revision, so the only links available would be those of the current published flow, shown on an older diagram.

## Watch out
- The viewer's dots are HTML overlays. The diagram library's SVG export contains shapes only, so anything that must appear on the print page has to be drawn as SVG nodes inside the diagram before exporting. The green tint of automated tasks is missing from print for the same reason and was left out of this fix on purpose.
- The Process Navigator's full-screen preview already passed its elements; only the Process Flow tab's own dialog and draft preview passed an empty list.
- The viewer re-imports the diagram whenever its `elements` prop changes identity, so "no elements" must be one shared constant, never a new empty array per render.

In the code:
- `frontend/src/features/bpm/ProcessFlowTab.tsx`: `renderFullScreenDialog`, `loadVersionDetail`, the draft preview, `handlePrint`.
- `frontend/src/features/bpm/linkDots.ts`: the shared dot renderer (HTML overlay and the SVG twin for print).
- Backend: `approve_version` in `backend/app/api/v1/bpm_workflow.py` sets `draft_element_links = None`, which is why archived revisions carry no links; `GET …/flow/versions/{id}/draft-elements` serves a draft's.
