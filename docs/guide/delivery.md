# EA Delivery

The **EA Delivery** module manages **architecture initiatives and their artifacts** — diagrams, Statements of Architecture Work (SoAW), and Architecture Decision Records (ADR). It provides a single view of all ongoing architecture projects and their deliverables.

When PPM is enabled — the typical configuration — EA Delivery lives **inside the PPM module**: open **PPM** in the top nav and switch to the **EA Delivery** tab (`/ppm?tab=ea-delivery`). When PPM is disabled, **EA Delivery** appears as a dedicated top-level nav item linking to `/reports/ea-delivery`. The legacy `/ea-delivery` URL keeps working as a redirect either way, so existing bookmarks still resolve.

![EA Delivery Management](../assets/img/en/17_ea_delivery.png)

## Initiatives workspace

EA Delivery is a **two-pane workspace** (no internal tabs):

- **Left sidebar** — an indented, filterable tree of every initiative (with their child initiatives nested below). Search by name, filter by Status / Subtype / Artefacts, or pin favourites.
- **Right workspace** — the deliverables, child initiatives, and details for the initiative you select on the left. Pick another row, and the workspace re-renders.

The selection is part of the URL (`?initiative=<id>`), so you can deep-link to a specific initiative or refresh the page without losing your place.

A single primary **+ New artefact ▾** button at the top of the page lets you create a new SoAW, Diagram, or ADR — pre-linked to the initiative you have selected (or unlinked if you have no selection yet). Empty deliverable groups inside the workspace also expose a **+ Add …** button so creation is always one click away.

Each tree row shows:

| Element | Meaning |
|---------|---------|
| **Name** | Initiative name |
| **Count chip** | Total number of linked artefacts (SoAW + Diagrams + ADRs) |
| **Status dot** | Coloured dot for On Track / At Risk / Off Track / On Hold / Completed |
| **Star** | Favourite toggle — favourites bubble to the top |

The synthetic **Unlinked artefacts** row at the top of the tree appears when there are SoAWs, diagrams, or ADRs that aren't yet linked to an initiative. Open it to relink them.

### Who sees what

EA Delivery opens for any role that holds **View SoAW documents** (`soaw.view`) or **View architecture decision records** (`adr.view`). Each kind of artefact then follows its own permission:

| Artefact | Listed with | Created with |
|----------|-------------|--------------|
| **SoAW** | `soaw.view` | `soaw.manage` |
| **Diagram** | `diagrams.view` | `diagrams.manage` (also needed to link or unlink a diagram) |
| **ADR** | `adr.view` | `adr.manage` |

A group you may not view is left out of the workspace, and **+ New artefact** and **+ Add …** offer only the kinds you may create — a role that can only read sees neither button. So a role with `adr.view` alone gets the page with the decisions of each initiative and nothing about SoAWs.

The diagrams attached to a decision follow `diagrams.view` too: a role without it sees no [Diagrams](grc.md#decision-diagrams) section on a decision.

## Statement of Architecture Work (SoAW)

A **Statement of Architecture Work (SoAW)** is a formal document defined by the [TOGAF standard](https://pubs.opengroup.org/togaf-standard/) (The Open Group Architecture Framework). It establishes the scope, approach, deliverables, and governance for an architecture engagement. In TOGAF, the SoAW is produced during the **Preliminary Phase** and **Phase A (Architecture Vision)** and serves as an agreement between the architecture team and its stakeholders.

Turbo EA provides a built-in SoAW editor with TOGAF-aligned section templates, rich text editing, and export capabilities — so you can author and manage SoAW documents directly alongside your architecture data.

### Creating a SoAW

1. Select the initiative on the left (optional — you can also create an unlinked SoAW).
2. Click **+ New artefact ▾** at the top of the page (or the **+ Add** button inside the *Deliverables* section) and choose **New Statement of Architecture Work**.
3. Enter the document title.
4. The editor opens with **pre-built section templates** based on the TOGAF standard.

### The SoAW menu and duplicating a SoAW {: #soaw-duplicate }

Each SoAW row in the workspace has a **⋮** menu offering **Preview**, **Edit**, **Duplicate** and **Delete**. Preview is offered to anyone who can view SoAWs; Edit, Duplicate and Delete need **Create and edit SoAW documents** (`soaw.manage`), and Delete is offered only on a draft that is not closed.

**Duplicate** makes an independent copy, for instance to start one SoAW per domain from the same common objectives. It works on a SoAW in any status (signed, in review or closed) and opens the copy in the editor, ready to be renamed:

- **Kept**: the name followed by *(copy)*, the linked initiative, every section (text, tables, pictures and hidden sections) and the document information (prepared by, reviewed by, review date).
- **Not kept**: the version-history table, the signatories and signature date, any review outcome, the discussion and the timeline (the copy starts its own). The copy is a new draft, revision 1, with no link to the original's revisions.

The original SoAW is left unchanged.

### The SoAW Editor

The editor provides:

- **Rich text editing** — a formatting toolbar on every text section: bold, italic, underline, strikethrough, inline code, a heading and a sub-heading, bulleted and numbered lists, quotes, code blocks, dividers, links, tables, mentions and pictures
- **Links** — select some words and click **Link**, or press **Ctrl+K** (**Cmd+K** on a Mac), to link them to a web or e-mail address; the same button or shortcut edits or removes the link under the caret. A web address you type or paste becomes a link on its own. While you are editing, a click on a link places the caret in it and **Ctrl+click** (**Cmd+click**) opens it; in the preview and a locked document a click opens it. Every link opens in a new tab, and addresses in documents written before links were supported are linked when the document is displayed. See [Links in the text](grc.md#decision-text-links)
- **Section templates** — Pre-defined sections following TOGAF standards (e.g., Problem Description, Objectives, Approach, Stakeholders, Constraints, Work Plan)
- **Template tables** — the template's table sections (objectives, stakeholders, risks and the like) are grids with fixed columns: add and remove rows inline
- **Tables in the text** — insert a table of your own in any text section (see [Tables](#soaw-tables))
- **Mentions** — type **@** in a section's text to mention a card or a decision (see [Discussion, mentions and history](#soaw-collaboration))
- **Pictures** — insert a screenshot or a diagram into a section's text (see [Pictures](#soaw-pictures))
- **Document Version History** — a table the authors fill in by hand (version, date, revised by, description). It is part of the document and is not the [History](#soaw-collaboration) view
- **Status workflow** — Documents progress through defined stages:

| Status | Meaning |
|--------|---------|
| **Draft** | Being written, not yet ready for review |
| **In Review** | Sent for signature — locked until the signatures are recalled |
| **Approved** | Reviewed and accepted |
| **Signed** | Formally signed off |

### Pictures {: #soaw-pictures }

A section's text can hold pictures, as a decision's can. Click **Insert picture** in the section's toolbar and choose a file, paste a picture from the clipboard, or drag a picture file onto the section. Drag a picture's corner to resize it (its proportions are kept), and select it to align it left, centre or right from the toolbar. PNG, JPEG, GIF and WebP are accepted, up to 5 MB each; SVG is not.

Pictures appear in the preview, the PDF / printed copy and the Word export, and in the [History](#soaw-collaboration), where **Changes** marks a picture added or removed as *[Picture]*. A revision and a restored version keep their pictures. Only pictures uploaded to a SoAW are kept: a picture that links to another website is removed when the document is saved. Comments in the discussion take no pictures, and the picture controls disappear when an administrator has [switched file uploads off](../admin/resources.md#when-file-uploads-are-disabled). The full description is in the GRC guide: [Pictures](grc.md#decision-pictures).

### Tables {: #soaw-tables }

A section's text can hold tables, as a decision's can. Click **Table** in the section's toolbar and choose **Insert table** for a table of three rows and three columns with a header row; with the caret in a table the same menu selects, adds, moves and deletes rows and columns, turns the header row on or off, merges and splits cells and deletes the table. The same actions open on a right-click in a cell, and while you edit, grips beside a row and above a column open that row's or column's actions, and a **+** or a bar at the table's edge adds a row or a column. Drag a column border to resize it, and use **Tab** / **Shift+Tab** to move between cells. Formatting, links, mentions and pictures work in a cell.

Tables appear in the preview, the PDF / printed copy (fitted to the page) and the Word export (as a real Word table), and in the [History](#soaw-collaboration), where **Changes** reads a row as one line. Comments in the discussion take no tables. The full description is in the GRC guide: [Tables](grc.md#decision-tables).

### Sign-off Workflow

From a draft or an approved SoAW, you can request sign-offs from stakeholders. Click **Request Signatures**, then use the search field to find and add signatories by name or email. The system tracks who has signed and sends notifications to pending signers.

A SoAW in review is **locked**, so signatories sign exactly what they were sent: only its initiative can still change. To edit the content, click **Recall Signatures**, which returns it to draft.

The review outcomes are the same as a decision's (see [Sign-off workflow](grc.md#sign-off-workflow) in the GRC guide), each with a reason:

- **Request changes** (a signatory) returns the SoAW to an editable draft under the same revision number, marked **Changes requested** until signatures are requested again. Until version 2.221.0 this is what **Reject** did.
- **Reject** (a signatory) closes the SoAW, marked **Rejected**.
- **Withdraw** (a holder of `soaw.manage`, on a saved draft or a SoAW in review) cancels the pending signature requests and closes the SoAW, marked **Withdrawn**.
- **Reopen** (a holder of `soaw.manage`) turns a closed SoAW back into a plain draft.

A **closed** SoAW is kept on record but locked like one in review: only its initiative can still change, and it cannot be sent for review, restored or deleted until it is reopened. The status chip shows the outcome in place of *Draft*, and a banner says who, when and why. Only a draft SoAW that is not closed can be deleted. The lifecycle is fixed and cannot be configured.

### Revisions

A signed SoAW is read-only. Click **New Revision** to start a new draft from it, under the same name with the next revision number. There is one open revision at a time: while a revision is being drafted, the signed SoAW says so and offers **Open the revision** instead of starting another. Only the latest revision can be revised, and a rejection does not change the revision number. A rejected or withdrawn revision stays the open revision: open it and click **Reopen** to try again.

An earlier revision shows a banner linking to the current one, and the **Revisions** strip on every revision lists them all. Lists of SoAWs — the initiative's deliverables, the SoAW tab, the EA Delivery report — show the current revision of each document and any revision being drafted.

### Discussion, mentions and history {: #soaw-collaboration }

A SoAW has the same discussion, mentions and history as a decision: the discussion in a panel beside its editor and preview, the history behind the **History** button at the top of the page. The behaviour they share is described once, in the GRC guide: [Discussion](grc.md#decision-discussion), [Mentions](grc.md#decision-mentions), [History](grc.md#decision-history) and [Known limits](grc.md#collaboration-limits). What differs for a SoAW:

- **Who can post.** Posting, replying, resolving and reopening need the `soaw.comment` permission, which members and admins hold by default and viewers do not; reading the discussion follows `soaw.view`. The SoAW's signatories can always comment on it. Anyone who can edit SoAWs (`soaw.manage`) can delete any comment.
- **Sections.** A thread is tagged to one of the SoAW's own sections with a section chip, or to none (a general thread). A SoAW has many sections, so the composer shows a chip for each section already discussed and for the chosen one; **More…** opens a searchable list of the others. The chips at the top of the discussion filter it by section, as for a decision. A thread tagged to a custom section that has since been removed shows *Removed section*. Each section carries the same chat icon beside its heading as a decision's, on the editor and the preview, with the open-thread count when there is discussion; click it to open the discussion on that section with the section already selected for a new comment.
- **Rejecting and requesting changes.** Any signatory who holds the sign permission (`soaw.sign`) — or the edit permission — may request changes to or reject a SoAW, as for decisions. The reason opens a **Changes requested** or a **Rejection reason** thread in the discussion.
- **Mentions.** A SoAW has no linked cards, so with nothing typed after **@** the cards are listed alphabetically; in a comment, the SoAW's signatories come first among the people. **Browse…** works as for a decision.
- **Signing note.** **Sign** now opens a dialog where the signatory can add an optional note; it appears in the discussion as a **Signing note** and in the History.
- **History.** A version holds the SoAW's name, its document information, its Document Version History table and every section; the initiative is not part of a version. The History records what happens to the document; the Document Version History table in the document records only what its authors write in it. A SoAW in the **Approved** status can still be edited, so, as for a draft, its saves are kept as versions and an earlier version can be restored into it.

### Preview and Export

- **Preview mode** — Read-only view of the complete SoAW document
- **DOCX export** — Download the SoAW as a formatted Word document for offline sharing or printing. Formatting and clickable links are kept in every part of the text, code keeps a monospace font, and tables in the text become real Word tables
- **PDF export** — Opens a print-ready view in a new tab; use the browser's *Save as PDF*. Allow pop-ups for this site if nothing opens.

### SoAW Tab on Initiative Cards

![Initiative card — SoAW tab](../assets/img/en/55_initiative_soaw_tab.png)

Initiatives also expose a dedicated **SoAW** tab directly on their card detail page. The tab lists the current revision of every SoAW linked to that initiative, plus any revision being drafted (title, status chip, revision number, last-modified date) with a **+ New SoAW** button that pre-selects the current initiative — so you can author or jump to a SoAW without leaving the card you're working on. Creation reuses the same dialog as the EA Delivery page, and the new document appears in both places. The tab is shown to roles that hold **View SoAW documents** (`soaw.view`); the **+ New SoAW** button and the delete action on a draft need **Create and edit SoAW documents** (`soaw.manage`), whether or not you can edit the initiative itself.

## Architecture Decision Records (ADR)

An **Architecture Decision Record (ADR)** captures an important architecture decision along with its context, consequences, and alternatives considered. The EA Delivery workspace surfaces ADRs that are **linked to the selected initiative** inline, under the *Architecture Decisions* deliverable section, so you can read and open them without leaving the initiative view. Use the **+ New artefact ▾** split-button (or the **+ Add** button on the section) to create a new ADR pre-linked to the selected initiative.

The **master ADR registry** — where every ADR across the landscape is filtered, searched, signed off, revised and previewed — lives in the GRC module at **GRC → Governance → [Decisions](grc.md#governance)**. See the GRC guide for the full ADR lifecycle (grid columns, filter sidebar, sign-off workflow, revisions, preview).

## Resources Tab

![Card Resources Tab](../assets/img/en/17c_card_resources.png)

Cards now include a **Resources** tab that consolidates:

- **Architecture Decisions** — ADRs are no longer listed here. Every card now has its own **ADRs** tab; see [Card Details](card-details.md) for what it shows and how to link, create, or unlink decisions from a card.
- **File Attachments** — Upload and manage files (documents, spreadsheets, presentations, OpenDocument and legacy Office files, images, archives, Outlook and e-mail messages, CSV, Markdown, JSON and XML — up to 20 MB). When uploading, select a **document category** from: Architecture, Security, Compliance, Operations, Meeting Notes, Design, or Other. The category appears as a chip next to each file.
- **Document Links** — URL-based document references. When adding a link, select a **link type** from: Documentation, Security, Compliance, Architecture, Operations, Support, or Other. The link type appears as a chip next to each link, and the icon changes based on the selected type.
