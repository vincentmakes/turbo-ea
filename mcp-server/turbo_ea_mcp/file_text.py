"""Plain text out of an uploaded file, for the file-reading tools.

The backend stores an upload and hands it back as bytes; it never opens one
(``backend/app/services/attachment_validation.py``). Reading a document for an
assistant therefore happens here, in the optional MCP container, which holds
no database connection: a malformed or enormous file can slow this process
and nothing else.

Every reader is a generator of text chunks, so a call that asks for the first
20 000 characters of a 900-page PDF parses the pages it needs and stops.
Nothing is kept between calls.

What an uploaded document can do to its reader, and the answer here:

- **Decompress without end** (every OOXML / OpenDocument file is a zip):
  ``_open_zip`` refuses an archive whose members declare more than
  ``MAX_ZIP_TOTAL_BYTES`` or number more than ``MAX_ZIP_MEMBERS`` before any
  member is read, and ``zipfile`` never yields more than a member declares.
- **Expand entities** (XML): all XML goes through ``defusedxml``, which
  ``openpyxl`` also uses when it is installed.
- **Take for ever**: ``_Budget`` is checked between pages, slides, rows and
  paragraphs; the text read so far is returned, marked ``truncated``.
"""

from __future__ import annotations

import codecs
import io
import posixpath
import time
import zipfile
from collections.abc import Callable, Iterator
from dataclasses import dataclass, field

from defusedxml import ElementTree as SafeET

#: The four raster types a tool returns as a picture; they are also the only
#: ones the backend serves from ``/document-images``.
IMAGE_MIME_TYPES = frozenset({"image/png", "image/jpeg", "image/gif", "image/webp"})

#: Extension -> reader. SVG is XML text: its markup is what there is to read.
_KIND_BY_EXTENSION = {
    ".txt": "text",
    ".csv": "text",
    ".md": "text",
    ".json": "text",
    ".xml": "text",
    ".eml": "text",
    ".svg": "text",
    ".pdf": "pdf",
    ".docx": "docx",
    ".pptx": "pptx",
    ".xlsx": "xlsx",
    ".odt": "odf",
    ".ods": "odf",
    ".odp": "odf",
    ".odg": "odf",
}

MAX_ZIP_MEMBERS = 5000
MAX_ZIP_TOTAL_BYTES = 256 * 1024 * 1024
#: The small index parts of a presentation (relationships, slide list).
_MAX_INDEX_PART_BYTES = 4 * 1024 * 1024
#: Seconds one call may spend extracting before it returns what it has.
TIME_BUDGET_SECONDS = 20.0

_REL_ID = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id"
_STRICT_REL_ID = "{http://purl.oclc.org/ooxml/officeDocument/relationships}id"


class FileTextError(Exception):
    """The file cannot be read as text; ``code`` says which way."""

    def __init__(self, code: str, message: str) -> None:
        super().__init__(message)
        self.code = code
        self.message = message


@dataclass
class TextWindow:
    """``text`` is the characters ``[offset, offset + max_chars)`` of the file's
    text; ``next_offset`` is where the next call continues, ``None`` at the end."""

    text: str
    next_offset: int | None
    truncated: bool
    parts: dict = field(default_factory=dict)


class _Budget:
    """A wall-clock allowance; ``hit`` records that it ran out."""

    def __init__(self, seconds: float, clock: Callable[[], float]) -> None:
        self._clock = clock
        self._deadline = clock() + seconds
        self.hit = False

    def spent(self) -> bool:
        if self._clock() > self._deadline:
            self.hit = True
        return self.hit


def extension_of(name: str) -> str:
    """The last suffix, lower-cased, dot included; ``""`` when there is none."""
    base = name.rsplit("/", 1)[-1]
    dot = base.rfind(".")
    return base[dot:].lower() if dot > 0 else ""


def file_kind(name: str, mime: str) -> str:
    """``image``, a reader's name, or ``unsupported``.

    The backend stores the canonical type for a file's extension, so the two
    agree; a picture in a decision's text has a type and no name."""
    if mime in IMAGE_MIME_TYPES:
        return "image"
    return _KIND_BY_EXTENSION.get(extension_of(name), "unsupported")


def take_window(chunks: Iterator[str], offset: int, max_chars: int) -> tuple[str, bool]:
    """Characters ``[offset, offset + max_chars)`` of the joined chunks, and
    whether at least one more character follows. Stops consuming as soon as it
    knows, so the reader behind ``chunks`` does no more work than asked."""
    end = offset + max_chars
    position = 0
    taken: list[str] = []
    for chunk in chunks:
        if not chunk:
            continue
        start = position
        position += len(chunk)
        if position <= offset:
            continue
        if start >= end:
            return "".join(taken), True
        taken.append(chunk[max(offset - start, 0) : end - start])
        if position > end:
            return "".join(taken), True
    return "".join(taken), False


def decode_text(data: bytes) -> str:
    """Text as its byte-order mark says, else UTF-8, else Windows-1252 (what a
    spreadsheet's CSV export still writes)."""
    if data.startswith(codecs.BOM_UTF8):
        return data.decode("utf-8-sig", errors="replace")
    if data.startswith((codecs.BOM_UTF16_LE, codecs.BOM_UTF16_BE)):
        return data.decode("utf-16", errors="replace")
    try:
        return data.decode("utf-8")
    except UnicodeDecodeError:
        return data.decode("cp1252", errors="replace")


def _local(tag: object) -> str:
    """An element's name without its namespace (``""`` for a comment)."""
    return tag.rsplit("}", 1)[-1] if isinstance(tag, str) else ""


def _open_zip(data: bytes) -> zipfile.ZipFile:
    """The archive, once its declared contents fit the limits."""
    archive = zipfile.ZipFile(io.BytesIO(data))
    members = archive.infolist()
    if len(members) > MAX_ZIP_MEMBERS:
        raise FileTextError(
            "extraction_failed", f"The file holds more than {MAX_ZIP_MEMBERS} parts."
        )
    if sum(member.file_size for member in members) > MAX_ZIP_TOTAL_BYTES:
        raise FileTextError(
            "extraction_failed",
            f"The file unpacks to more than {MAX_ZIP_TOTAL_BYTES // (1024 * 1024)} MB.",
        )
    return archive


# ── XML documents (Word, PowerPoint, OpenDocument) ─────────────────────────


@dataclass(frozen=True)
class _XmlDialect:
    """What a paragraph, a table and a break are called in one file format.

    ``text_tags`` empty means "every element's text and tail" (OpenDocument,
    where a paragraph mixes text with spans); otherwise only those elements
    carry text (OOXML's ``t``), which leaves field codes and deleted text out.
    """

    paragraphs: frozenset[str]
    text_tags: frozenset[str]
    breaks: dict[str, str]
    row: str
    cell: str
    sections: frozenset[str] = frozenset()


_OOXML = _XmlDialect(
    paragraphs=frozenset({"p"}),
    text_tags=frozenset({"t"}),
    breaks={"tab": "\t", "br": "\n", "cr": "\n"},
    row="tr",
    cell="tc",
)
_ODF = _XmlDialect(
    paragraphs=frozenset({"p", "h"}),
    text_tags=frozenset(),
    breaks={"tab": "\t", "line-break": "\n", "s": " "},
    row="table-row",
    cell="table-cell",
    sections=frozenset({"table", "page"}),
)


def _paragraph_text(element, dialect: _XmlDialect) -> str:
    """A finished paragraph's text, in document order."""
    if not dialect.text_tags:
        return "".join(element.itertext())
    pieces: list[str] = []
    for node in element.iter():
        name = _local(node.tag)
        if name in dialect.text_tags:
            pieces.append(node.text or "")
        elif name in dialect.breaks:
            pieces.append(dialect.breaks[name])
    return "".join(pieces)


def _section_name(element) -> str:
    """The ``name`` attribute of a sheet or slide, whatever its namespace."""
    for key, value in element.attrib.items():
        if _local(key) == "name":
            return value
    return ""


def _xml_blocks(stream, dialect: _XmlDialect, budget: _Budget) -> Iterator[str]:
    """One chunk per paragraph or table row of an XML part, read as a stream.

    Each element is detached from its parent once it has ended, except inside
    a paragraph (whose text is read whole when it closes), so memory follows
    the largest paragraph and not the document."""
    stack: list = []
    paragraph_depth = 0
    rows: list[list[str]] = []
    cells: list[list[str]] = []
    for event, element in SafeET.iterparse(stream, events=("start", "end")):
        name = _local(element.tag)
        if event == "start":
            stack.append(element)
            if name in dialect.paragraphs:
                paragraph_depth += 1
            elif name == dialect.row:
                rows.append([])
            elif name == dialect.cell:
                cells.append([])
            elif name in dialect.sections and not paragraph_depth:
                title = _section_name(element)
                if title:
                    yield f"--- {title} ---\n"
            continue
        stack.pop()
        if not dialect.text_tags and name in dialect.breaks:
            # Read back by ``itertext`` when the paragraph closes.
            element.text = dialect.breaks[name]
        if name in dialect.paragraphs:
            paragraph_depth -= 1
            if not paragraph_depth:
                text = _paragraph_text(element, dialect)
                if cells:
                    cells[-1].append(text)
                elif text:
                    yield text + "\n"
        elif name == dialect.cell and cells:
            finished = " ".join(part for part in cells.pop() if part)
            if rows:
                rows[-1].append(finished)
        elif name == dialect.row and rows:
            line = "\t".join(rows.pop()).rstrip("\t")
            if line:
                yield line + "\n"
        if not paragraph_depth and stack:
            stack[-1].remove(element)
            if budget.spent():
                return


def _member_blocks(
    archive: zipfile.ZipFile, name: str, dialect: _XmlDialect, budget: _Budget
) -> Iterator[str]:
    with archive.open(name) as stream:
        yield from _xml_blocks(stream, dialect, budget)


def _docx(data: bytes, budget: _Budget) -> tuple[dict, Iterator[str]]:
    archive = _open_zip(data)
    return {}, _member_blocks(archive, "word/document.xml", _OOXML, budget)


def _odf(data: bytes, budget: _Budget) -> tuple[dict, Iterator[str]]:
    archive = _open_zip(data)
    return {}, _member_blocks(archive, "content.xml", _ODF, budget)


# ── PowerPoint ─────────────────────────────────────────────────────────────


def _index_part(archive: zipfile.ZipFile, name: str):
    """A small XML part parsed whole, ``None`` when the file has no such part."""
    try:
        info = archive.getinfo(name)
    except KeyError:
        return None
    if info.file_size > _MAX_INDEX_PART_BYTES:
        raise FileTextError("extraction_failed", f"{name} is too large to read.")
    return SafeET.fromstring(archive.read(name))


def _relationships(archive: zipfile.ZipFile, part: str) -> list[tuple[str, str, str]]:
    """``(id, type, target path)`` for each relationship of ``part``."""
    folder, _, leaf = part.rpartition("/")
    root = _index_part(archive, f"{folder}/_rels/{leaf}.rels")
    if root is None:
        return []
    found = []
    for rel in root:
        target = rel.get("Target", "")
        path = target.lstrip("/") if target.startswith("/") else posixpath.join(folder, target)
        found.append((rel.get("Id", ""), rel.get("Type", ""), posixpath.normpath(path)))
    return found


def _slide_paths(archive: zipfile.ZipFile) -> list[str]:
    """The slides in the order the presentation shows them.

    The file names (``slide1.xml`` …) follow the order slides were created
    in, not the order they are shown in; that is the slide list of
    ``presentation.xml``. A file without a usable list falls back to the
    names, numerically."""
    names = set(archive.namelist())
    targets = {rid: path for rid, _, path in _relationships(archive, "ppt/presentation.xml")}
    root = _index_part(archive, "ppt/presentation.xml")
    ordered: list[str] = []
    for node in root.iter() if root is not None else ():
        if _local(node.tag) != "sldId":
            continue
        path = targets.get(node.get(_REL_ID) or node.get(_STRICT_REL_ID) or "")
        if path in names:
            ordered.append(path)
    if ordered:
        return ordered
    slides = [n for n in names if n.startswith("ppt/slides/slide") and n.endswith(".xml")]
    return sorted(slides, key=lambda n: (len(n), n))


def _pptx_chunks(archive: zipfile.ZipFile, slides: list[str], budget: _Budget) -> Iterator[str]:
    for number, slide in enumerate(slides, 1):
        if budget.spent():
            return
        yield f"--- slide {number} ---\n"
        yield from _member_blocks(archive, slide, _OOXML, budget)
        for _, kind, path in _relationships(archive, slide):
            if kind.endswith("/notesSlide") and path in archive.namelist():
                yield "Notes:\n"
                yield from _member_blocks(archive, path, _OOXML, budget)


def _pptx(data: bytes, budget: _Budget) -> tuple[dict, Iterator[str]]:
    archive = _open_zip(data)
    slides = _slide_paths(archive)
    return {"slides": len(slides)}, _pptx_chunks(archive, slides, budget)


# ── Excel ──────────────────────────────────────────────────────────────────


def _cell_text(value: object) -> str:
    if value is None:
        return ""
    isoformat = getattr(value, "isoformat", None)
    return isoformat() if isoformat else str(value)


def _xlsx_chunks(workbook, budget: _Budget) -> Iterator[str]:
    try:
        for sheet in workbook.worksheets:
            yield f"--- sheet {sheet.title} ---\n"
            for row in sheet.iter_rows(values_only=True):
                if budget.spent():
                    return
                line = "\t".join(_cell_text(value) for value in row).rstrip("\t")
                if line:
                    yield line + "\n"
    finally:
        workbook.close()


def _xlsx(data: bytes, budget: _Budget) -> tuple[dict, Iterator[str]]:
    from openpyxl import load_workbook

    _open_zip(data).close()
    # Read-only streams each sheet; data_only gives a formula's last value.
    workbook = load_workbook(io.BytesIO(data), read_only=True, data_only=True)
    return {"sheets": list(workbook.sheetnames)}, _xlsx_chunks(workbook, budget)


# ── PDF ────────────────────────────────────────────────────────────────────


def _pdf_chunks(reader, budget: _Budget) -> Iterator[str]:
    for number, page in enumerate(reader.pages, 1):
        if budget.spent():
            return
        text = (page.extract_text() or "").strip()
        if text:
            yield f"--- page {number} ---\n{text}\n"


def _pdf(data: bytes, budget: _Budget) -> tuple[dict, Iterator[str]]:
    from pypdf import PdfReader

    reader = PdfReader(io.BytesIO(data))
    if reader.is_encrypted and not reader.decrypt(""):
        raise FileTextError("extraction_failed", "The PDF is password-protected.")
    return {"pages": len(reader.pages)}, _pdf_chunks(reader, budget)


def _text(data: bytes, _budget: _Budget) -> tuple[dict, Iterator[str]]:
    return {}, iter([decode_text(data)])


_READERS: dict[str, Callable[[bytes, _Budget], tuple[dict, Iterator[str]]]] = {
    "text": _text,
    "pdf": _pdf,
    "docx": _docx,
    "pptx": _pptx,
    "xlsx": _xlsx,
    "odf": _odf,
}

_NO_TEXT = {
    "pdf": (
        "The PDF has no text layer (a scan, or pages that are only pictures). "
        "This server does no OCR."
    ),
}


def unsupported_format(name: str, mime: str) -> FileTextError:
    """The refusal for a file no reader here takes, naming what is readable."""
    return FileTextError(
        "unsupported_format",
        f"No text can be read from a {extension_of(name) or mime or 'file of this kind'} "
        "file. Readable: PDF, .docx, .pptx, .xlsx, OpenDocument (.odt .ods .odp .odg), "
        ".txt .csv .md .json .xml .eml .svg, and PNG / JPEG / GIF / WebP pictures. "
        "A legacy Office file (.doc .xls .ppt) can be read once it is saved as "
        ".docx / .xlsx / .pptx or PDF and uploaded again.",
    )


def extract(
    data: bytes,
    name: str,
    mime: str,
    offset: int = 0,
    max_chars: int = 20_000,
    *,
    time_budget: float = TIME_BUDGET_SECONDS,
    clock: Callable[[], float] = time.monotonic,
) -> TextWindow:
    """One window of the file's text.

    Raises ``FileTextError`` with ``unsupported_format`` (nothing here reads
    that kind of file), ``extraction_failed`` (damaged, password-protected,
    or over a limit) or ``no_text`` (readable, and empty)."""
    kind = file_kind(name, mime)
    reader = _READERS.get(kind)
    if reader is None:
        raise unsupported_format(name, mime)
    budget = _Budget(time_budget, clock)
    try:
        parts, chunks = reader(data, budget)
        text, more = take_window(chunks, offset, max_chars)
    except FileTextError:
        raise
    except Exception as exc:  # noqa: BLE001 — any parser failure is one answer
        raise FileTextError(
            "extraction_failed",
            f"The file could not be read ({type(exc).__name__}); it may be damaged.",
        ) from exc
    if not text and not more and not offset and not budget.hit:
        raise FileTextError("no_text", _NO_TEXT.get(kind, "The file holds no text."))
    return TextWindow(
        text=text,
        next_offset=offset + len(text) if more else None,
        truncated=budget.hit,
        parts=parts,
    )
