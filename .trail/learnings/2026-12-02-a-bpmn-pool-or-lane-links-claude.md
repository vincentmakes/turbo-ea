---
title: "A BPMN pool or lane links to Organization cards and its steps inherit them; the link is informative, mints no relation and is never written into the diagram"
author: Claude
date: 2026-12-02
branch: claude/clever-franklin-scsv1b
cost: { minutes: 34, tokens: 262300 }
id: l-05eee9d5
scope: repo
status: active
src: agent
touches:
  - backend/app/services/bpmn_parser.py
  - frontend/src/features/bpm/calledProcess.ts
  - backend/app/services/process_element_sync.py
  - backend/app/api/v1/bpm_workflow.py
  - backend/app/api/v1/bpm_reports.py
  - backend/app/api/v1/bpm.py
  - frontend/src/features/bpm/ProcessFlowTab.tsx
  - frontend/src/features/bpm/linkDots.ts
---

## Decided
Discussion #1478 asked to link Organization cards to swimlanes. The owner chose, on 2 December 2026:
- Both lanes and pools take the link. In the modeler a pool that has not been divided is itself the swimlane, so a lanes-only rule would leave single-lane diagrams unlinkable.
- Steps inherit. A step's organisations are its own links plus those of the nearest linked container (lane, then parent lane, then pool), worked out when a table or report is read. Nothing is copied onto the step, so dragging a step to another lane changes what it inherits at the next save, and the Process × Organization report follows.
- A pool or lane takes the Organization link only, and that link is informative like the step link: no card relation is created.
- Defaults the owner accepted with the plan: the report lists inherited entries for named steps only, and portals publish lane organisations under the existing "show element links" switch.

## Tried and ruled out
- Lane link shown on the lane only, without inheritance: steps would still need their own Organization links to reach the report, so the requester's reporting goal would be half met.
- Creating the process-to-organization relation from a lane link: the only relation type between the two means "is owned by", which is not what a lane says (a lane says who performs the steps).
- Writing the link into the BPMN file through the lane's partitionElementRef: it must point at another element defined in the same file and mainstream tools do not read it. The diagram stays plain BPMN 2.0; the cost is that the link does not travel in an exported .bpmn file.
- A separate table for lanes with its own junction: it would duplicate the draft links, both write routes, approval, draft seeding and workspace transfer for little isolation.
- Returning lanes inside the parser's element list: shipped migrations and the save route count and insert that list, so lanes live in their own list.

## Watch out
- Lanes often mean roles ("Approver"). There is no Role card type, so a role lane can only be linked if the role is modelled as an Organization card.
- The link is keyed on the lane's BPMN id: renaming keeps it, deleting and redrawing a lane loses it.
- A step can leave the Process × Organization report simply because it was dragged out of a linked lane.
- For a restricted reader, choose the nearest linked container on the stored links first and filter by read scope afterwards; filtering first would show the pool's organisations for a lane that holds only a hidden one.
- A workspace bundle exported before this change imports without pool and lane rows until the process is next saved or published.

In the code:
- Rows: process_elements with element_type "participant" / "lane"; parser-derived column process_elements.lane_element_id (migration 185).
- Parser: ParsedBpmn.lanes in backend/app/services/bpmn_parser.py; inheritance helper backend/app/services/process_lane_orgs.py.
- Gate for which links a shape offers: linkKindsFor in frontend/src/features/bpm/calledProcess.ts.
