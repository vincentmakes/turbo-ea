---
title: "Uploaded files are turned into text in the MCP container, never in the backend, and an AI tool reads them through the ordinary download routes"
author: Claude
date: 2026-12-08
branch: claude/vibrant-galileo-uaktww
cost: { minutes: 37, tokens: 392750 }
id: l-22436f05
scope: repo
status: active
src: agent
touches:
  - ".env.example"
  - CHANGELOG.md
  - VERSION
  - charts/turbo-ea/templates/mcp-deployment.yaml
  - charts/turbo-ea/values.schema.json
  - charts/turbo-ea/values.yaml
  - dev/ARCHITECTURE.md
  - docker-compose.yml
  - docs/admin/mcp.md
  - mcp-server/pyproject.toml
---

## Decided
The maintainer chose (8 Dec 2026) to let AI tools read uploaded files through MCP, with the parsing done in the MCP container. The backend keeps storing and serving uploads as bytes without ever opening one. The MCP server downloads a file with the signed-in user's own token, so the existing download routes stay the only authority on who may read which file, and no backend route, migration or permission was added. Scope chosen: files on a card, files on a decision, and pictures placed in the text of a decision or a SoAW. Pictures are returned as real images under a size cap and are never decoded or resized.
Each file an AI tool reads through MCP is opened in a short-lived child process: killed at 30 seconds, capped at 512 MiB of address space, started without the server's secrets, and killed when the waiting tool call is cancelled. One file is extracted at a time; pictures are not parsed and do not queue.

## Tried and ruled out
A backend endpoint returning extracted text. It would be reusable for search or AI suggestions over attachments, but it puts parsers for untrusted documents in the process that holds the database, and a heavy PDF would compete with every web user on the single backend process. If a web-app feature ever needs attachment text, that is a new decision, not a reason to move this parsing.
Returning pictures as metadata only: rejected, screenshots and exported diagrams are a main reason to read attachments.
Keeping extracted text between calls to make paging cheaper: rejected, so no file content stays in process memory and nothing can be served to a second user from a cache.
Running the parser on a thread with a time budget checked between pages, slides and paragraphs, two at a time. Review proved it does not hold: a 60 KB Word file with one huge paragraph, a 51 KB workbook with a 40 MB styles part and a 2 KB PDF each ran 10 to 40 seconds and up to 2.3 GB, because nothing can interrupt a single page or a part the library loads whole. A cancelled call also freed its slot while its thread kept running, and the shared thread pool delayed DNS lookups for every backend call.
More in-parser caps (nesting depth, elements per paragraph, per-part sizes): dropped once the process limits existed; they only added code to keep in step.

## Watch out
Legacy .doc/.xls/.ppt/.msg, archives and scanned PDFs (no OCR) are refused by design; adding them means a heavier or native parser in an alpine image.
A file's content is untrusted text entering an assistant that also holds write tools: the tools say it is data, and writes still preview first. Do not weaken either.
Some AI clients refuse a tool result above about 1 MB, which is below the default picture cap.

In the code:
- mcp-server/turbo_ea_mcp/file_text.py (readers, zip and time limits), the "Uploaded files" section of mcp-server/turbo_ea_mcp/server.py (get_card_files, read_card_file, read_adr_file, get_document_image)
- MCP_FILE_CONTENT_ENABLED (kill switch), MCP_MAX_FILE_CHARS_PER_CALL, MCP_MAX_FILE_IMAGE_BYTES; at most two files are read at once (_FILE_READ_SLOTS)
- Helm default MCP memory limit raised 256Mi -> 512Mi for this
- backend/app/services/attachment_validation.py states the backend's "never opens an upload" rule
The memory cap is address space, not resident memory, and was only measured on glibc (a 19 MB workbook with 850k strings peaks near 200 MB). The image is alpine/musl: if legitimate files start failing with the memory message, measure before raising it.
The container limit (768M) is sized for one extraction plus the server and the file it holds. Raising the slot count means raising that too.
pypdf below 7.3.1 has no content-stream limit; do not lower the floor.

- mcp-server/turbo_ea_mcp/file_text_worker.py, extract_in_child and worker_env in mcp-server/turbo_ea_mcp/file_text.py
- HARD_LIMIT_SECONDS=30, TIME_BUDGET_SECONDS=20 (graceful partial result), WORKER_MEMORY_BYTES=512 MiB, _FILE_READ_SLOTS = Semaphore(1) in server.py
- MCP_MEMORY_LIMIT default 768M (docker-compose.yml), mcp.resources.limits.memory 768Mi (Helm)
