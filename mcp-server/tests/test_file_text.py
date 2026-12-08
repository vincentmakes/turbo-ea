"""Tests for ``file_text``: plain text out of an uploaded file.

Every sample is built in memory (``tests/file_samples.py``), so each test
states the content it expects back."""

from __future__ import annotations

import datetime

import pytest

from tests.file_samples import (
    NOTES_REL,
    SLIDE_REL,
    A,
    P,
    R,
    docx,
    odf,
    pdf,
    presentation,
    rels,
    slide,
    w_p,
    w_t,
    xlsx,
    zip_of,
)
from turbo_ea_mcp import file_text
from turbo_ea_mcp.file_text import FileTextError, TextWindow, extract

MC = "http://schemas.openxmlformats.org/markup-compatibility/2006"


def _refusal(data: bytes, name: str, mime: str = "", **kwargs) -> FileTextError:
    with pytest.raises(FileTextError) as caught:
        extract(data, name, mime, **kwargs)
    return caught.value


class TestExtensionOf:
    @pytest.mark.parametrize(
        ("name", "expected"),
        [
            ("report.PDF", ".pdf"),
            ("archive.tar.gz", ".gz"),
            ("no-extension", ""),
            (".hidden", ""),
            ("folder.d/plain", ""),
            ("a/b.c/notes", ""),
            ("folder.d/notes.TXT", ".txt"),
            ("", ""),
        ],
    )
    def test_the_last_suffix_lower_cased(self, name, expected):
        assert file_text.extension_of(name) == expected


class TestLocalName:
    @pytest.mark.parametrize(
        ("tag", "expected"),
        [
            ("{urn:word}p", "p"),
            ("p", "p"),
            # A namespace may itself hold a brace: the name starts after the last.
            ("{urn:a}b}p", "p"),
        ],
    )
    def test_the_name_follows_the_last_closing_brace(self, tag, expected):
        assert file_text._local(tag) == expected


class TestFileKind:
    @pytest.mark.parametrize(
        ("name", "kind"),
        [
            ("a.txt", "text"),
            ("a.csv", "text"),
            ("a.md", "text"),
            ("a.json", "text"),
            ("a.xml", "text"),
            ("a.eml", "text"),
            ("a.svg", "text"),
            ("a.pdf", "pdf"),
            ("a.docx", "docx"),
            ("a.pptx", "pptx"),
            ("a.xlsx", "xlsx"),
            ("a.odt", "odf"),
            ("a.ods", "odf"),
            ("a.odp", "odf"),
            ("a.odg", "odf"),
            ("a.doc", "unsupported"),
            ("a.zip", "unsupported"),
            ("a", "unsupported"),
        ],
    )
    def test_the_extension_picks_the_reader(self, name, kind):
        assert file_text.file_kind(name, "") == kind

    @pytest.mark.parametrize("mime", ["image/png", "image/jpeg", "image/gif", "image/webp"])
    def test_a_raster_type_is_a_picture_whatever_the_name(self, mime):
        assert file_text.file_kind("", mime) == "image"
        assert file_text.file_kind("scan.pdf", mime) == "image"

    def test_svg_is_text_not_a_picture(self):
        assert file_text.file_kind("logo.svg", "image/svg+xml") == "text"

    def test_the_raster_types_are_exactly_four(self):
        assert file_text.IMAGE_MIME_TYPES == {
            "image/png",
            "image/jpeg",
            "image/gif",
            "image/webp",
        }


class TestTakeWindow:
    @pytest.mark.parametrize(
        ("offset", "max_chars", "expected"),
        [
            (0, 3, ("abc", True)),
            (0, 9, ("abcdefghi", False)),
            (0, 10, ("abcdefghi", False)),
            (2, 3, ("cde", True)),
            (3, 3, ("def", True)),
            (6, 3, ("ghi", False)),
            (8, 1, ("i", False)),
            (9, 5, ("", False)),
            (1, 7, ("bcdefgh", True)),
        ],
    )
    def test_a_window_and_whether_more_follows(self, offset, max_chars, expected):
        assert file_text.take_window(iter(["abc", "def", "ghi"]), offset, max_chars) == expected

    def test_empty_chunks_are_not_more_text(self):
        assert file_text.take_window(iter(["abc", "", ""]), 0, 3) == ("abc", False)

    def test_an_empty_chunk_mid_stream_is_passed_over(self):
        assert file_text.take_window(iter(["a", "", "b"]), 0, 5) == ("ab", False)

    def test_it_stops_reading_once_it_knows(self):
        consumed: list[str] = []

        def chunks():
            for chunk in ("abc", "d", "never"):
                consumed.append(chunk)
                yield chunk

        assert file_text.take_window(chunks(), 0, 3) == ("abc", True)
        assert consumed == ["abc", "d"]

    def test_a_chunk_longer_than_the_window_ends_the_read(self):
        consumed: list[str] = []

        def chunks():
            for chunk in ("abcdef", "never"):
                consumed.append(chunk)
                yield chunk

        assert file_text.take_window(chunks(), 1, 2) == ("bc", True)
        assert consumed == ["abcdef"]


class TestDecodeText:
    def test_a_utf8_byte_order_mark_is_dropped(self):
        assert file_text.decode_text(b"\xef\xbb\xbfna\xc3\xafve") == "naïve"

    @pytest.mark.parametrize("encoding", ["utf-16-le", "utf-16-be"])
    def test_utf16_is_read_by_its_byte_order_mark(self, encoding):
        mark = b"\xff\xfe" if encoding == "utf-16-le" else b"\xfe\xff"
        assert file_text.decode_text(mark + "héllo".encode(encoding)) == "héllo"

    def test_plain_utf8(self):
        assert file_text.decode_text("Zürich €".encode()) == "Zürich €"

    def test_bytes_that_are_not_utf8_are_read_as_windows_1252(self):
        assert file_text.decode_text(b"caf\xe9 \x80") == "café €"

    def test_a_byte_windows_1252_does_not_define_is_replaced(self):
        assert file_text.decode_text(b"a\x81b\xe9") == "a�bé"

    def test_a_bad_byte_after_a_utf8_byte_order_mark_is_replaced(self):
        assert file_text.decode_text(b"\xef\xbb\xbfa\xffb") == "a�b"

    def test_a_stray_byte_after_a_utf16_byte_order_mark_is_replaced(self):
        assert file_text.decode_text(b"\xff\xfea\x00b") == "a�"


class TestPlainText:
    def test_a_text_file_comes_back_as_it_is(self):
        window = extract(b"name,cost\nCRM,12\n", "apps.csv", "text/csv")
        assert window == TextWindow(
            text="name,cost\nCRM,12\n", next_offset=None, truncated=False, parts={}
        )

    def test_an_empty_file_holds_no_text(self):
        error = _refusal(b"", "empty.txt")
        assert error.code == "no_text"
        assert error.message == "The file holds no text."
        assert str(error) == "The file holds no text."

    def test_an_offset_past_the_end_is_an_empty_window_not_an_error(self):
        window = extract(b"abc", "a.txt", "", offset=10)
        assert (window.text, window.next_offset, window.truncated) == ("", None, False)

    def test_windows_join_back_into_the_whole_text(self):
        data = b"0123456789abcdef"
        first = extract(data, "a.txt", "", offset=0, max_chars=6)
        assert (first.text, first.next_offset) == ("012345", 6)
        second = extract(data, "a.txt", "", offset=first.next_offset, max_chars=6)
        assert (second.text, second.next_offset) == ("6789ab", 12)
        third = extract(data, "a.txt", "", offset=second.next_offset, max_chars=6)
        assert (third.text, third.next_offset) == ("cdef", None)

    def test_the_default_window_is_20000_characters(self):
        window = extract(b"x" * 20_001, "a.txt", "")
        assert len(window.text) == 20_000
        assert window.next_offset == 20_000


class TestUnsupported:
    @pytest.mark.parametrize("name", ["old.doc", "old.xls", "old.ppt", "mail.msg", "all.zip"])
    def test_legacy_office_files_and_archives_are_refused_by_name(self, name):
        error = _refusal(b"\xd0\xcf\x11\xe0", name)
        assert error.code == "unsupported_format"
        assert f"from a {file_text.extension_of(name)} file" in error.message
        assert "saved as .docx / .xlsx / .pptx or PDF" in error.message

    def test_a_nameless_file_is_named_by_its_type(self):
        assert (
            "from a application/x-thing file" in _refusal(b"x", "", "application/x-thing").message
        )

    def test_with_neither_name_nor_type(self):
        assert "from a file of this kind file" in _refusal(b"x", "", "").message

    def test_the_refusal_names_what_is_readable(self):
        assert _refusal(b"x", "old.doc").message == (
            "No text can be read from a .doc file. Readable: PDF, .docx, .pptx, .xlsx, "
            "OpenDocument (.odt .ods .odp .odg), .txt .csv .md .json .xml .eml .svg, and "
            "PNG / JPEG / GIF / WebP pictures. A legacy Office file (.doc .xls .ppt) can be "
            "read once it is saved as .docx / .xlsx / .pptx or PDF and uploaded again."
        )

    def test_the_helper_gives_the_same_refusal(self):
        error = file_text.unsupported_format("old.doc", "application/msword")
        assert error.code == "unsupported_format"
        assert error.message == _refusal(b"", "old.doc", "application/msword").message


class TestWord:
    def test_paragraphs_tabs_and_line_breaks(self):
        data = docx(
            w_p(w_t("Scope"))
            + w_p(w_t("In"), "<w:r><w:tab/><w:t>scope</w:t><w:br/><w:t>next</w:t><w:cr/></w:r>")
            + w_p()
            + w_p(w_t("End"))
        )
        assert extract(data, "a.docx", "").text == "Scope\nIn\tscope\nnext\n\nEnd\n"

    def test_a_table_row_is_one_tab_separated_line(self):
        data = docx(
            "<w:tbl><w:tr>"
            f"<w:tc>{w_p(w_t('App'))}{w_p(w_t('name'))}{w_p()}</w:tc><w:tc>{w_p(w_t('Cost'))}</w:tc>"
            "</w:tr><w:tr>"
            f"<w:tc>{w_p(w_t('CRM'))}</w:tc><w:tc>{w_p()}</w:tc><w:tc>{w_p()}</w:tc>"
            "</w:tr><w:tr><w:tc><w:p/></w:tc></w:tr></w:tbl>" + w_p(w_t("After"))
        )
        assert extract(data, "a.docx", "").text == "App name\tCost\nCRM\nAfter\n"

    def test_field_codes_and_deleted_text_are_left_out(self):
        data = docx(
            w_p(
                w_t("Page "),
                "<w:r><w:instrText>PAGE</w:instrText></w:r>",
                "<w:del><w:r><w:delText>old</w:delText></w:r></w:del>",
                w_t("1"),
            )
        )
        assert extract(data, "a.docx", "").text == "Page 1\n"

    def test_a_text_box_is_read_once_on_lines_of_its_own(self):
        """Word writes a text box twice: a DrawingML ``Choice`` and a VML
        ``Fallback`` for older readers. Only the first is read."""
        box = f"<w:txbxContent>{w_p(w_t('Box line 1'))}{w_p(w_t('Box line 2'))}</w:txbxContent>"
        alternate = (
            f'<w:r><mc:AlternateContent xmlns:mc="{MC}">'
            f'<mc:Choice Requires="wps"><w:drawing>{box}</w:drawing></mc:Choice>'
            f"<mc:Fallback><w:pict>{box}</w:pict></mc:Fallback>"
            "</mc:AlternateContent></w:r>"
        )
        data = docx(w_p(w_t("Before"), alternate, w_t("After")))
        assert extract(data, "a.docx", "").text == "Before\nBox line 1\nBox line 2\nAfter\n"

    def test_a_text_box_after_a_line_break_adds_no_blank_line(self):
        box = f"<w:r><w:pict><w:txbxContent>{w_p(w_t('boxed'))}</w:txbxContent></w:pict></w:r>"
        data = docx(w_p(w_t("a"), "<w:r><w:br/></w:r>", box))
        assert extract(data, "a.docx", "").text == "a\nboxed\n"

    def test_the_last_cell_keeps_its_own_trailing_text(self):
        """Only the empty cells at a row's end are dropped, not the end of
        the last cell's text."""
        data = docx(
            "<w:tbl><w:tr>"
            f"<w:tc>{w_p(w_t('a'))}</w:tc><w:tc>{w_p(w_t('y '))}</w:tc>"
            "</w:tr><w:tr>"
            f"<w:tc>{w_p(w_t('b'))}</w:tc><w:tc>{w_p(w_t('MAX'))}</w:tc><w:tc>{w_p()}</w:tc>"
            "</w:tr></w:tbl>"
        )
        assert extract(data, "a.docx", "").text == "a\ty \nb\tMAX\n"

    def test_a_text_box_that_ends_its_paragraph_adds_no_blank_line(self):
        box = f"<w:r><w:pict><w:txbxContent>{w_p(w_t('boxed'))}</w:txbxContent></w:pict></w:r>"
        data = docx(w_p(box) + w_p(w_t("x"), box) + w_p(w_t("next")))
        assert extract(data, "a.docx", "").text == "boxed\nx\nboxed\nnext\n"

    def test_a_fallback_outside_a_paragraph_is_skipped_too(self):
        data = docx(
            f'<mc:AlternateContent xmlns:mc="{MC}">'
            f"<mc:Choice>{w_p(w_t('new'))}</mc:Choice>"
            f"<mc:Fallback><mc:Fallback/>{w_p(w_t('old'))}</mc:Fallback>"
            f"</mc:AlternateContent>{w_p(w_t('after'))}"
        )
        assert extract(data, "a.docx", "").text == "new\nafter\n"

    def test_tab_stop_definitions_are_not_tabs(self):
        data = docx(
            '<w:p><w:pPr><w:tabs><w:tab w:val="center" w:pos="4680"/>'
            '<w:tab w:val="right" w:leader="dot" w:pos="9350"/></w:tabs></w:pPr>'
            "<w:r><w:t>Introduction</w:t></w:r><w:r><w:tab/></w:r><w:r><w:t>3</w:t></w:r></w:p>"
        )
        assert extract(data, "a.docx", "").text == "Introduction\t3\n"

    def test_the_strict_namespace_reads_the_same(self):
        strict = "http://purl.oclc.org/ooxml/wordprocessingml/main"
        body = f'<w:document xmlns:w="{strict}"><w:body>{w_p(w_t("strict"))}</w:body></w:document>'
        assert extract(zip_of({"word/document.xml": body}), "a.docx", "").text == "strict\n"

    def test_a_window_stops_inside_the_document(self):
        data = docx("".join(w_p(w_t(f"line {n}")) for n in range(1, 6)))
        window = extract(data, "a.docx", "", offset=7, max_chars=8)
        assert (window.text, window.next_offset) == ("line 2\nl", 15)

    def test_elements_are_detached_as_they_end(self, monkeypatch):
        """Memory follows the largest paragraph, not the document: when a
        paragraph ends, every paragraph before it is already gone from the
        body (the parser reads ahead, so later ones may be there), and once
        read nothing but the root is left in the tree."""
        roots: list = []
        positions: list[int] = []
        real = file_text.SafeET.iterparse

        def spy(stream, events):
            for event, element in real(stream, events=events):
                if not roots:
                    roots.append(element)
                if event == "end" and file_text._local(element.tag) == "p":
                    body = next(e for e in roots[0] if file_text._local(e.tag) == "body")
                    positions.append(list(body).index(element))
                yield event, element

        monkeypatch.setattr(file_text.SafeET, "iterparse", spy)
        data = docx("".join(w_p(w_t(f"p{n}")) for n in range(50)))
        assert extract(data, "a.docx", "").text.count("\n") == 50
        assert positions == [0] * 50
        assert [file_text._local(e.tag) for e in roots[0].iter()] == ["document"]

    def test_a_file_without_its_document_part_is_damaged(self):
        error = _refusal(zip_of({"word/other.xml": "<a/>"}), "a.docx")
        assert error.code == "extraction_failed"
        assert error.message == "The file could not be read (KeyError); it may be damaged."

    def test_bytes_that_are_no_archive_are_damaged(self):
        error = _refusal(b"not a zip at all", "a.docx")
        assert error.code == "extraction_failed"
        assert "BadZipFile" in error.message

    def test_entity_expansion_is_refused(self):
        bomb = (
            '<?xml version="1.0"?><!DOCTYPE d [<!ENTITY a "aaaaaaaaaa">'
            '<!ENTITY b "&a;&a;&a;&a;&a;&a;&a;&a;">]>'
            '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
            "<w:body><w:p><w:r><w:t>&b;</w:t></w:r></w:p></w:body></w:document>"
        )
        error = _refusal(zip_of({"word/document.xml": bomb}), "a.docx")
        assert error.code == "extraction_failed"
        assert "EntitiesForbidden" in error.message


class TestZipLimits:
    def test_an_archive_with_too_many_parts_is_refused(self, monkeypatch):
        data = zip_of({"word/document.xml": "<a/>", "b": "", "c": ""})
        monkeypatch.setattr(file_text, "MAX_ZIP_MEMBERS", 2)
        error = _refusal(data, "a.docx")
        assert error.code == "extraction_failed"
        assert error.message == "The file holds more than 2 parts."

    def test_exactly_the_part_limit_is_read(self, monkeypatch):
        monkeypatch.setattr(file_text, "MAX_ZIP_MEMBERS", 1)
        assert extract(docx(w_p(w_t("ok"))), "a.docx", "").text == "ok\n"

    def test_an_archive_that_unpacks_too_large_is_refused(self, monkeypatch):
        data = docx(w_p(w_t("x" * 5000)))
        size = sum(len(body) for body in [_member(data, "word/document.xml")])
        monkeypatch.setattr(file_text, "MAX_ZIP_TOTAL_BYTES", size - 1)
        error = _refusal(data, "a.docx")
        assert error.code == "extraction_failed"
        assert error.message == "The file unpacks to more than 0 MB."

    def test_exactly_the_size_limit_is_read(self, monkeypatch):
        data = docx(w_p(w_t("x" * 5000)))
        monkeypatch.setattr(
            file_text, "MAX_ZIP_TOTAL_BYTES", len(_member(data, "word/document.xml"))
        )
        assert len(extract(data, "a.docx", "").text) == 5001

    def test_the_message_names_the_limit_in_megabytes(self, monkeypatch):
        monkeypatch.setattr(file_text, "MAX_ZIP_TOTAL_BYTES", 3 * 1024 * 1024)
        data = zip_of({"word/document.xml": "<a>" + "y" * (3 * 1024 * 1024) + "</a>"})
        assert _refusal(data, "a.docx").message == "The file unpacks to more than 3 MB."

    def test_the_shipped_limits(self):
        assert file_text.MAX_ZIP_MEMBERS == 5000
        assert file_text.MAX_ZIP_TOTAL_BYTES == 256 * 1024 * 1024
        assert file_text.TIME_BUDGET_SECONDS == 20.0
        assert file_text.HARD_LIMIT_SECONDS == 30.0
        assert file_text.WORKER_MEMORY_BYTES == 512 * 1024 * 1024
        assert file_text._MAX_INDEX_PART_BYTES == 4 * 1024 * 1024
        assert file_text.MAX_REPEATED_CELLS == 1024
        assert file_text.MAX_REPEATED_ROWS == 1000

    def test_a_workbook_is_checked_before_openpyxl_opens_it(self, monkeypatch):
        monkeypatch.setattr(file_text, "MAX_ZIP_MEMBERS", 1)
        error = _refusal(xlsx({"S": [["a"]]}), "a.xlsx")
        assert error.code == "extraction_failed"
        assert error.message == "The file holds more than 1 parts."

    @pytest.mark.parametrize("name", ["a.pptx", "a.odt"])
    def test_every_archive_reader_is_checked(self, monkeypatch, name):
        monkeypatch.setattr(file_text, "MAX_ZIP_MEMBERS", 1)
        error = _refusal(zip_of({"a": "", "b": ""}), name)
        assert error.message == "The file holds more than 1 parts."


def _member(data: bytes, name: str) -> bytes:
    import io
    import zipfile

    with zipfile.ZipFile(io.BytesIO(data)) as archive:
        return archive.read(name)


def _deck(order=("rId2", "rId1"), **extra: str) -> bytes:
    return zip_of(
        {
            "ppt/presentation.xml": presentation(*order),
            "ppt/_rels/presentation.xml.rels": rels(
                ("rId1", SLIDE_REL, "slides/slide1.xml"),
                ("rId2", SLIDE_REL, "slides/slide2.xml"),
            ),
            "ppt/slides/slide1.xml": slide("First made"),
            "ppt/slides/slide2.xml": slide("Second made", "more"),
            **extra,
        }
    )


class TestPowerPoint:
    def test_slides_come_in_the_order_they_are_shown(self):
        window = extract(_deck(), "a.pptx", "")
        assert window.text == ("--- slide 1 ---\nSecond made\nmore\n--- slide 2 ---\nFirst made\n")
        assert window.parts == {"slides": 2}

    def test_speaker_notes_follow_their_slide(self):
        data = _deck(
            **{
                "ppt/slides/_rels/slide1.xml.rels": rels(
                    ("rId9", "http://example.test/rel/image", "../media/image1.png"),
                    ("rId1", NOTES_REL, "../notesSlides/notesSlide1.xml"),
                ),
                "ppt/notesSlides/notesSlide1.xml": slide("Say this"),
            }
        )
        assert extract(data, "a.pptx", "").text == (
            "--- slide 1 ---\nSecond made\nmore\n--- slide 2 ---\nFirst made\nNotes:\nSay this\n"
        )

    def test_tab_stop_definitions_are_not_tabs(self):
        title = (
            '<a:p><a:pPr><a:tabLst><a:tab pos="914400" algn="l"/></a:tabLst></a:pPr>'
            "<a:r><a:t>Title</a:t></a:r><a:r><a:tab/></a:r><a:r><a:t>1</a:t></a:r></a:p>"
        )
        body = f'<p:sld xmlns:p="{P}" xmlns:a="{A}"><p:cSld>{title}</p:cSld></p:sld>'
        window = extract(_deck(**{"ppt/slides/slide2.xml": body}), "a.pptx", "")
        assert window.text.startswith("--- slide 1 ---\nTitle\t1\n--- slide 2 ---")

    def test_notes_that_are_not_in_the_file_are_skipped(self):
        data = _deck(
            **{
                "ppt/slides/_rels/slide1.xml.rels": rels(
                    ("rId1", NOTES_REL, "../notesSlides/missing.xml")
                )
            }
        )
        assert "Notes:" not in extract(data, "a.pptx", "").text

    def test_an_absolute_target_and_the_strict_relationship_id(self):
        strict = "http://purl.oclc.org/ooxml/officeDocument/relationships"
        show = (
            f'<p:presentation xmlns:p="urn:p" xmlns:r="{strict}">'
            '<p:sldIdLst><p:sldId id="1" r:id="rId7"/><p:sldId id="2"/>'
            '<p:sldId id="3" r:id="rIdGone"/><p:sldId id="4" r:id="rId5"/>'
            "</p:sldIdLst></p:presentation>"
        )
        data = zip_of(
            {
                "ppt/presentation.xml": show,
                "ppt/_rels/presentation.xml.rels": rels(
                    ("rId7", SLIDE_REL, "/ppt/slides/slide2.xml"),
                    ("rIdGone", SLIDE_REL, "slides/slide404.xml"),
                    ("rId5", SLIDE_REL, "slides/slide1.xml"),
                ),
                "ppt/slides/slide1.xml": slide("made first"),
                "ppt/slides/slide2.xml": slide("shown first"),
            }
        )
        window = extract(data, "a.pptx", "")
        assert window.text == "--- slide 1 ---\nshown first\n--- slide 2 ---\nmade first\n"
        assert window.parts == {"slides": 2}

    @pytest.mark.parametrize(
        ("incomplete", "slide_id"),
        [
            ('<Relationship Id="rId1" Target="slides/slide1.xml"/>', 'r:id="rId1"'),
            (f'<Relationship Type="{SLIDE_REL}" Target="slides/slide1.xml"/>', ""),
            (f'<Relationship Id="rId1" Type="{SLIDE_REL}"/>', 'r:id="rId1"'),
        ],
        ids=["no type", "no id", "no target"],
    )
    def test_a_relationship_missing_a_part_leads_nowhere(self, incomplete, slide_id):
        show = (
            f'<p:presentation xmlns:p="{P}" xmlns:r="{R}"><p:sldIdLst>'
            f'<p:sldId id="1" {slide_id}/><p:sldId id="2" r:id="rId2"/>'
            "</p:sldIdLst></p:presentation>"
        )
        listed = rels(("rId2", SLIDE_REL, "slides/slide2.xml"))
        data = zip_of(
            {
                "ppt/presentation.xml": show,
                "ppt/_rels/presentation.xml.rels": listed.replace(
                    "</Relationships>", incomplete + "</Relationships>"
                ),
                "ppt/slides/slide1.xml": slide("first"),
                "ppt/slides/slide2.xml": slide("second"),
            }
        )
        assert extract(data, "a.pptx", "").text == "--- slide 1 ---\nsecond\n"

    def test_without_a_slide_list_the_file_names_decide_numerically(self):
        members = {f"ppt/slides/slide{n}.xml": slide(f"s{n}") for n in (10, 2, 1)}
        members["ppt/slides/_rels/slide1.xml.rels"] = rels()
        members["ppt/slideLayouts/slideLayout1.xml"] = slide("layout")
        members["ppt/slides/slide1.txt"] = "not a slide"
        window = extract(zip_of(members), "a.pptx", "")
        assert window.text == ("--- slide 1 ---\ns1\n--- slide 2 ---\ns2\n--- slide 3 ---\ns10\n")
        assert window.parts == {"slides": 3}

    def test_an_oversized_index_part_is_refused(self, monkeypatch):
        monkeypatch.setattr(file_text, "_MAX_INDEX_PART_BYTES", 40)
        error = _refusal(_deck(), "a.pptx")
        assert error.code == "extraction_failed"
        assert error.message == "ppt/_rels/presentation.xml.rels is too large to read."

    def test_an_index_part_of_exactly_the_limit_is_read(self, monkeypatch):
        data = _deck()
        largest = max(
            len(_member(data, name))
            for name in ("ppt/presentation.xml", "ppt/_rels/presentation.xml.rels")
        )
        monkeypatch.setattr(file_text, "_MAX_INDEX_PART_BYTES", largest)
        assert extract(data, "a.pptx", "").parts == {"slides": 2}

    def test_the_time_limit_ends_the_deck_between_slides(self):
        # The budget's start, the check before slide 1, sixteen inside it (one
        # per XML event), and the check before slide 2 runs out.
        ticks = iter([0.0] * 18 + [99.0])
        window = extract(_deck(), "a.pptx", "", time_budget=5, clock=lambda: next(ticks, 99.0))
        assert window.text == "--- slide 1 ---\nSecond made\nmore\n"
        assert window.truncated is True
        assert window.next_offset is None


class TestExcel:
    def test_each_sheet_is_tab_separated_rows(self):
        data = xlsx(
            {
                "Apps": [
                    ["Name", "Cost", "Go-live", None],
                    ["CRM", 1200, datetime.datetime(2026, 1, 2, 9, 30), None],
                    [None, None, None],
                    ["ERP", 3.5, None, None],
                    [None, "indented"],
                ],
                "Empty": [],
            }
        )
        window = extract(data, "apps.xlsx", "")
        assert window.text == (
            "--- sheet Apps ---\n"
            "Name\tCost\tGo-live\n"
            "CRM\t1200\t2026-01-02T09:30:00\n"
            "ERP\t3.5\n"
            "\tindented\n"
            "--- sheet Empty ---\n"
        )
        assert window.parts == {"sheets": ["Apps", "Empty"]}

    def test_the_last_cell_keeps_its_own_trailing_text(self):
        data = xlsx({"S": [["a", "y "], ["b", "MAX", None]]})
        assert extract(data, "a.xlsx", "").text == "--- sheet S ---\na\ty \nb\tMAX\n"

    def test_the_time_limit_ends_the_sheet_between_rows(self):
        ticks = iter([0.0, 0.0, 99.0])
        data = xlsx({"S": [["one"], ["two"], ["three"]]})
        window = extract(data, "a.xlsx", "", time_budget=5, clock=lambda: next(ticks, 99.0))
        assert window.text == "--- sheet S ---\none\n"
        assert window.truncated is True

    def test_the_workbook_is_closed_when_the_read_ends(self, monkeypatch):
        import openpyxl

        closed: list[bool] = []
        real = openpyxl.load_workbook

        def spy(*args, **kwargs):
            assert kwargs == {"read_only": True, "data_only": True, "keep_links": False}
            workbook = real(*args, **kwargs)
            original = workbook.close
            workbook.close = lambda: (closed.append(True), original())[1]
            return workbook

        monkeypatch.setattr(openpyxl, "load_workbook", spy)
        assert extract(xlsx({"S": [["a"]]}), "a.xlsx", "").text == "--- sheet S ---\na\n"
        assert closed == [True]


class TestCellText:
    @pytest.mark.parametrize(
        ("value", "expected"),
        [
            (None, ""),
            ("text", "text"),
            (0, "0"),
            (False, "False"),
            (2.5, "2.5"),
            (datetime.date(2026, 3, 4), "2026-03-04"),
            (datetime.time(8, 5), "08:05:00"),
        ],
    )
    def test_a_cell_as_text(self, value, expected):
        assert file_text._cell_text(value) == expected


class TestPdf:
    def test_pages_are_marked_and_blank_ones_skipped(self):
        window = extract(pdf(["Hello PDF", "", "Third page"]), "a.pdf", "application/pdf")
        assert window.text == "--- page 1 ---\nHello PDF\n--- page 3 ---\nThird page\n"
        assert window.parts == {"pages": 3}
        assert window.truncated is False

    def test_a_pdf_without_a_text_layer_says_there_is_no_ocr(self):
        error = _refusal(pdf(["", ""]), "scan.pdf")
        assert error.code == "no_text"
        assert error.message == (
            "The PDF has no text layer (a scan, or pages that are only pictures). "
            "This server does no OCR."
        )

    def test_a_password_protected_pdf_is_refused(self):
        error = _refusal(pdf(["secret"], password="pw"), "locked.pdf")
        assert error.code == "extraction_failed"
        assert error.message == "The PDF is password-protected."

    def test_a_pdf_encrypted_with_an_empty_password_is_read(self):
        window = extract(pdf(["open"], password=""), "a.pdf", "")
        assert window.text == "--- page 1 ---\nopen\n"

    def test_a_damaged_pdf(self):
        error = _refusal(b"%PDF-1.7 nothing else", "a.pdf")
        assert error.code == "extraction_failed"
        assert error.message.startswith("The file could not be read (")
        assert error.message.endswith("); it may be damaged.")

    def test_a_small_window_reads_only_the_pages_it_needs(self, monkeypatch):
        read: list[int] = []
        real = file_text._pdf_chunks

        def spy(reader, budget):
            for chunk in real(reader, budget):
                read.append(len(read) + 1)
                yield chunk

        monkeypatch.setattr(file_text, "_pdf_chunks", spy)
        window = extract(pdf(["one", "two", "three", "four"]), "a.pdf", "", max_chars=10)
        assert window.text == "--- page 1"
        assert window.next_offset == 10
        assert read == [1]

    def test_the_time_limit_returns_the_pages_read_so_far(self):
        ticks = iter([0.0, 0.0, 99.0])
        window = extract(
            pdf(["one", "two", "three"]),
            "a.pdf",
            "",
            time_budget=5,
            clock=lambda: next(ticks, 99.0),
        )
        assert window.text == "--- page 1 ---\none\n"
        assert window.truncated is True
        assert window.next_offset is None

    def test_running_out_of_time_before_any_text_is_not_an_empty_file(self):
        ticks = iter([0.0, 99.0])
        window = extract(pdf(["one"]), "a.pdf", "", time_budget=5, clock=lambda: next(ticks, 99.0))
        assert (window.text, window.truncated, window.next_offset) == ("", True, None)


class TestBudget:
    def test_the_deadline_itself_is_still_in_time(self):
        now = [10.0]
        budget = file_text._Budget(5, lambda: now[0])
        now[0] = 15.0
        assert budget.spent() is False
        assert budget.hit is False
        now[0] = 15.01
        assert budget.spent() is True
        assert budget.hit is True

    def test_once_spent_it_stays_spent(self):
        now = [0.0]
        budget = file_text._Budget(1, lambda: now[0])
        now[0] = 2.0
        assert budget.spent() is True
        now[0] = 0.5
        assert budget.spent() is True


class TestOpenDocument:
    def test_paragraphs_headings_spans_and_breaks(self):
        data = odf(
            "<office:text>"
            "<text:h>Title</text:h>"
            "<text:p>Hello <text:span>bold</text:span> world<text:s/>x"
            "<text:tab/>y<text:line-break/>z</text:p>"
            "<text:p/>"
            "</office:text>"
        )
        assert extract(data, "a.odt", "").text == "Title\nHello bold world x\ty\nz\n"

    def test_a_sheet_is_named_and_its_rows_tab_separated(self):
        data = odf(
            "<office:spreadsheet>"
            '<table:table table:name="Costs">'
            "<table:table-row>"
            "<table:table-cell><text:p>App</text:p></table:table-cell>"
            "<table:table-cell><text:p>Run</text:p><text:p>cost</text:p></table:table-cell>"
            '<table:table-cell table:number-columns-repeated="16000"/>'
            "</table:table-row>"
            '<table:table-row table:number-rows-repeated="1000000"><table:table-cell/>'
            "</table:table-row>"
            "</table:table>"
            "<table:table><table:table-row><table:table-cell><text:p>unnamed</text:p>"
            "</table:table-cell></table:table-row></table:table>"
            "</office:spreadsheet>"
        )
        assert extract(data, "a.ods", "").text == "--- Costs ---\nApp\tRun cost\nunnamed\n"

    def test_the_last_cell_keeps_its_own_trailing_text(self):
        data = odf(
            '<office:spreadsheet><table:table table:name="S">'
            "<table:table-row><table:table-cell><text:p>a</text:p></table:table-cell>"
            "<table:table-cell><text:p>y </text:p></table:table-cell></table:table-row>"
            "<table:table-row><table:table-cell><text:p>b</text:p></table:table-cell>"
            "<table:table-cell><text:p>MAX</text:p></table:table-cell><table:table-cell/>"
            "</table:table-row></table:table></office:spreadsheet>"
        )
        assert extract(data, "a.ods", "").text == "--- S ---\na\ty \nb\tMAX\n"

    def test_repeated_and_covered_cells_keep_their_columns(self):
        """LibreOffice writes a run of equal or empty cells as one repeated
        cell, and the cells a merged cell hides as covered cells."""
        data = odf(
            '<office:spreadsheet><table:table table:name="S">'
            "<table:table-row>"
            + "".join(f"<table:table-cell><text:p>{h}</text:p></table:table-cell>" for h in "abcd")
            + "</table:table-row>"
            "<table:table-row><table:table-cell><text:p>x</text:p></table:table-cell>"
            '<table:table-cell table:number-columns-repeated="2"/>'
            "<table:table-cell><text:p>y</text:p></table:table-cell></table:table-row>"
            '<table:table-row><table:table-cell table:number-columns-spanned="2">'
            "<text:p>merged</text:p></table:table-cell><table:covered-table-cell/>"
            "<table:table-cell><text:p>z</text:p></table:table-cell></table:table-row>"
            '<table:table-row><table:table-cell table:number-columns-repeated="3">'
            "<text:p>same</text:p></table:table-cell></table:table-row>"
            "</table:table></office:spreadsheet>"
        )
        assert extract(data, "a.ods", "").text == (
            "--- S ---\na\tb\tc\td\nx\t\t\ty\nmerged\t\tz\nsame\tsame\tsame\n"
        )

    @pytest.mark.parametrize(
        ("repeat", "copies"),
        [("3", 3), ("0", 1), ("-2", 1), ("lots", 1), ("1000", 1000), ("1001", 1000)],
    )
    def test_a_repeated_row_is_read_that_many_times_up_to_the_cap(self, repeat, copies):
        data = odf(
            "<office:spreadsheet><table:table>"
            f'<table:table-row table:number-rows-repeated="{repeat}">'
            "<table:table-cell><text:p>r</text:p></table:table-cell></table:table-row>"
            "<table:table-row><table:table-cell><text:p>end</text:p></table:table-cell>"
            "</table:table-row></table:table></office:spreadsheet>"
        )
        assert extract(data, "a.ods", "", max_chars=10_000).text == "r\n" * copies + "end\n"

    @pytest.mark.parametrize(("repeat", "copies"), [("1024", 1024), ("1025", 1024)])
    def test_a_repeated_cell_is_capped(self, repeat, copies):
        data = odf(
            "<office:spreadsheet><table:table><table:table-row>"
            f'<table:table-cell table:number-columns-repeated="{repeat}"><text:p>c</text:p>'
            "</table:table-cell></table:table-row></table:table></office:spreadsheet>"
        )
        assert extract(data, "a.ods", "", max_chars=10_000).text == "\t".join("c" * copies) + "\n"

    def test_a_text_box_in_a_paragraph_goes_on_lines_of_its_own(self):
        data = odf(
            "<office:text><text:p>Outer<draw:frame><draw:text-box>"
            "<text:p>Cap 1</text:p><text:p>Cap 2</text:p>"
            "</draw:text-box></draw:frame>tail</text:p></office:text>"
        )
        assert extract(data, "a.odt", "").text == "Outer\nCap 1\nCap 2\ntail\n"

    def test_the_name_is_found_among_other_attributes(self):
        data = odf(
            '<office:spreadsheet><table:table table:style-name="ta1" table:name="Run">'
            "<table:table-row><table:table-cell><text:p>x</text:p></table:table-cell>"
            "</table:table-row></table:table></office:spreadsheet>"
        )
        assert extract(data, "a.ods", "").text == "--- Run ---\nx\n"

    def test_a_slide_is_named(self):
        data = odf(
            '<office:presentation><draw:page draw:name="Intro">'
            "<draw:frame><draw:text-box><text:p>Welcome</text:p></draw:text-box></draw:frame>"
            "</draw:page></office:presentation>"
        )
        assert extract(data, "a.odp", "").text == "--- Intro ---\nWelcome\n"

    def test_a_note_inside_a_paragraph_goes_on_a_line_of_its_own(self):
        data = odf(
            "<office:text><text:p>Body<text:note><text:note-body>"
            '<table:table table:name="inner"/><text:p> (note)</text:p>'
            "</text:note-body></text:note> end</text:p></office:text>"
        )
        assert extract(data, "a.odt", "").text == "Body\n (note)\n end\n"

    def test_the_time_limit_ends_the_document_between_paragraphs(self):
        # The budget's start and one check per XML event: the document, body
        # and text open, "one" opens and closes, "two" opens and closes, and
        # the time is up when "three" opens.
        ticks = iter([0.0] * 8 + [99.0])
        data = odf(
            "<office:text><text:p>one</text:p><text:p>two</text:p><text:p>three</text:p>"
            "</office:text>"
        )
        window = extract(data, "a.odt", "", time_budget=5, clock=lambda: next(ticks, 99.0))
        assert window.text == "one\ntwo\n"
        assert window.truncated is True
