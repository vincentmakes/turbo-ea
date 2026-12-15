import { describe, expect, it } from "vitest";

import { isPartialDraft, isRestorableDraft, pageCount, pageModelXml } from "./diagramDraft";

/** What the pinned DrawIO's Save posts for a two-page diagram: pretty-printed,
 *  uncompressed, with the view offset on each model. */
const SAVED_TWO_PAGES = `<mxfile host="localhost" pages="2">
  <diagram id="p1" name="Page-1">
    <mxGraphModel dx="774" dy="474" grid="1" gridSize="10" page="1">
      <root>
        <mxCell id="0" />
        <mxCell id="1" parent="0" />
        <mxCell id="first-shape" parent="1" style="rounded=1;" value="On page one" vertex="1">
          <mxGeometry height="60" width="120" x="40" y="40" as="geometry" />
        </mxCell>
      </root>
    </mxGraphModel>
  </diagram>
  <diagram id="p2" name="Page-2">
    <mxGraphModel dx="774" dy="474" grid="1" gridSize="10" page="1">
      <root>
        <mxCell id="0" />
        <mxCell id="1" parent="0" />
        <mxCell id="second-shape" parent="1" style="ellipse;" value="On page two" vertex="1">
          <mxGeometry height="60" width="120" x="200" y="120" as="geometry" />
        </mxCell>
      </root>
    </mxGraphModel>
  </diagram>
</mxfile>`;

/** The same file as the draft serialiser writes it: compact, other attribute
 *  order, other wrapper attributes, another view offset. */
const DRAFT_SAME_TWO_PAGES =
  '<mxfile host="Embed" modified="2026-12-15T08:00:00.000Z" etag="abc">' +
  '<diagram name="Page-1" id="p1"><mxGraphModel grid="1" gridSize="10" page="1" dx="10" dy="20"><root>' +
  '<mxCell id="0"/><mxCell parent="0" id="1"/>' +
  '<mxCell value="On page one" vertex="1" id="first-shape" parent="1" style="rounded=1;">' +
  '<mxGeometry as="geometry" x="40" y="40" width="120" height="60"/></mxCell>' +
  "</root></mxGraphModel></diagram>" +
  '<diagram name="Page-2" id="p2"><mxGraphModel dx="0" dy="0" grid="1" gridSize="10" page="1"><root>' +
  '<mxCell id="0"/><mxCell id="1" parent="0"/>' +
  '<mxCell id="second-shape" parent="1" style="ellipse;" value="On page two" vertex="1">' +
  '<mxGeometry height="60" width="120" x="200" y="120" as="geometry"/></mxCell>' +
  "</root></mxGraphModel></diagram></mxfile>";

/** The pre-#1526 draft: the model of the page on screen only. */
const BARE_PAGE_ONE =
  '<mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/>' +
  '<mxCell id="first-shape" parent="1" style="rounded=1;" value="On page one" vertex="1">' +
  '<mxGeometry height="60" width="120" x="40" y="40" as="geometry"/></mxCell>' +
  '<mxCell id="new" parent="1" value="First edit" vertex="1">' +
  '<mxGeometry height="60" width="120" x="300" y="300" as="geometry"/></mxCell>' +
  "</root></mxGraphModel>";

describe("pageCount", () => {
  it("counts a bare model as one page", () => {
    expect(pageCount(BARE_PAGE_ONE)).toBe(1);
  });

  it("counts the <diagram> pages of an mxfile", () => {
    expect(pageCount(SAVED_TWO_PAGES)).toBe(2);
    expect(pageCount('<mxfile><diagram id="a" name="A"><mxGraphModel/></diagram></mxfile>')).toBe(1);
  });

  it("counts a compressed page as a page", () => {
    expect(pageCount('<mxfile><diagram id="a" name="A">dZHBDoIwDIafZnfYhOiZoV48cfC8sMoWB8sGBnx6IR0SE7202ff/bdcO4bwbr0H2+uYVWEIzNRJeEEpzlpNKr3gzQaA2Zxy+oI2y7sDvHd+v7/mINr/AbbI+QeKVlJ5PTB8V8FeO24j+2w4+SdzZYdb2sNa2VHPcsWVSqgkRB5k+gDdCTPYfEWXgM7kJ1zsVYuBqQe9vLkh+</diagram><diagram id="b" name="B">x</diagram></mxfile>')).toBe(2);
  });

  it("is 0 for an empty, unreadable or foreign document", () => {
    expect(pageCount("")).toBe(0);
    expect(pageCount("   ")).toBe(0);
    expect(pageCount(undefined)).toBe(0);
    expect(pageCount("<mxGraphModel><root>")).toBe(0);
    expect(pageCount("<svg/>")).toBe(0);
    expect(pageCount("<mxfile/>")).toBe(0);
  });
});

describe("isPartialDraft", () => {
  it("is a bare model over a multi-page server copy", () => {
    expect(isPartialDraft(BARE_PAGE_ONE, SAVED_TWO_PAGES)).toBe(true);
  });

  it("is not a bare model over a one-page or missing server copy", () => {
    expect(isPartialDraft(BARE_PAGE_ONE, BARE_PAGE_ONE)).toBe(false);
    expect(isPartialDraft(BARE_PAGE_ONE, undefined)).toBe(false);
    expect(
      isPartialDraft(BARE_PAGE_ONE, '<mxfile><diagram id="a" name="A"><mxGraphModel/></diagram></mxfile>'),
    ).toBe(false);
  });

  it("is never a whole file, whatever its page count", () => {
    const onePage = '<mxfile><diagram id="p1" name="Page-1"><mxGraphModel/></diagram></mxfile>';
    expect(isPartialDraft(onePage, SAVED_TWO_PAGES)).toBe(false);
    expect(isPartialDraft("", SAVED_TWO_PAGES)).toBe(false);
  });
});

describe("isRestorableDraft", () => {
  it("is false for an empty or unreadable draft", () => {
    expect(isRestorableDraft("", SAVED_TWO_PAGES)).toBe(false);
    expect(isRestorableDraft("<mxfile><diagram", SAVED_TWO_PAGES)).toBe(false);
    expect(isRestorableDraft("<mxfile/>", SAVED_TWO_PAGES)).toBe(false);
  });

  it("is false for a bare single-page model when the server copy has more pages (#1526)", () => {
    expect(isRestorableDraft(BARE_PAGE_ONE, SAVED_TWO_PAGES)).toBe(false);
  });

  it("is false when the draft's pages are the server's, however each is written", () => {
    expect(isRestorableDraft(DRAFT_SAME_TWO_PAGES, SAVED_TWO_PAGES)).toBe(false);
    expect(isRestorableDraft(SAVED_TWO_PAGES, SAVED_TWO_PAGES)).toBe(false);
  });

  it("is true when a page's drawing differs", () => {
    const edited = DRAFT_SAME_TWO_PAGES.replace("On page two", "Edited on page two");
    expect(isRestorableDraft(edited, SAVED_TWO_PAGES)).toBe(true);
  });

  it("is true when a page attribute in the drawing differs", () => {
    expect(isRestorableDraft(DRAFT_SAME_TWO_PAGES.replace('gridSize="10" page="1" dx', 'gridSize="20" page="1" dx'), SAVED_TWO_PAGES)).toBe(true);
  });

  it("is true when a page was renamed, added or removed", () => {
    expect(isRestorableDraft(DRAFT_SAME_TWO_PAGES.replace('name="Page-2"', 'name="Renamed"'), SAVED_TWO_PAGES)).toBe(true);
    const onlyFirst = DRAFT_SAME_TWO_PAGES.replace(/<diagram name="Page-2"[\s\S]*<\/diagram>/, "");
    expect(pageCount(onlyFirst)).toBe(1);
    expect(isRestorableDraft(onlyFirst, SAVED_TWO_PAGES)).toBe(true);
    const three = DRAFT_SAME_TWO_PAGES.replace(
      "</mxfile>",
      '<diagram id="p3" name="Page-3"><mxGraphModel><root/></mxGraphModel></diagram></mxfile>',
    );
    expect(isRestorableDraft(three, SAVED_TWO_PAGES)).toBe(true);
  });

  it("is true when there is no readable server copy", () => {
    expect(isRestorableDraft(DRAFT_SAME_TWO_PAGES, undefined)).toBe(true);
    expect(isRestorableDraft(DRAFT_SAME_TWO_PAGES, "")).toBe(true);
  });

  it("compares a bare draft with a bare or one-page server copy by drawing", () => {
    const serverBare = BARE_PAGE_ONE.replace(/<mxCell id="new"[\s\S]*?<\/mxCell>/, "");
    expect(isRestorableDraft(BARE_PAGE_ONE, serverBare)).toBe(true);
    expect(isRestorableDraft(BARE_PAGE_ONE, BARE_PAGE_ONE)).toBe(false);
    const wrapped = `<mxfile><diagram id="x" name="Page-1">${BARE_PAGE_ONE}</diagram></mxfile>`;
    expect(isRestorableDraft(BARE_PAGE_ONE, wrapped)).toBe(false);
  });

  it("compares compressed pages by their stored text", () => {
    const compressed = '<mxfile><diagram id="a" name="A">abc</diagram></mxfile>';
    expect(isRestorableDraft(compressed, compressed)).toBe(false);
    expect(isRestorableDraft(compressed.replace("abc", "abd"), compressed)).toBe(true);
  });
});

describe("pageModelXml", () => {
  it("returns the page with the given id", () => {
    const xml = pageModelXml(SAVED_TWO_PAGES, "p2");
    expect(xml).toContain("second-shape");
    expect(xml).not.toContain("first-shape");
    expect(xml?.startsWith("<mxGraphModel")).toBe(true);
  });

  it("falls back to the first page for an unknown or missing id", () => {
    expect(pageModelXml(SAVED_TWO_PAGES, "nope")).toContain("first-shape");
    expect(pageModelXml(SAVED_TWO_PAGES)).toContain("first-shape");
    expect(pageModelXml(SAVED_TWO_PAGES, null)).not.toContain("second-shape");
  });

  it("returns a bare model as it is", () => {
    expect(pageModelXml(BARE_PAGE_ONE)).toBe(BARE_PAGE_ONE);
  });

  it("is null for a compressed page or an unreadable file", () => {
    expect(pageModelXml('<mxfile><diagram id="a" name="A">abc</diagram></mxfile>')).toBeNull();
    expect(pageModelXml("<mxfile/>")).toBeNull();
    expect(pageModelXml("")).toBeNull();
    expect(pageModelXml("<svg/>")).toBeNull();
  });
});

describe("what the comparison reads inside a page", () => {
  const page = (inner: string) =>
    `<mxfile><diagram id="p1" name="Page-1"><mxGraphModel><root>${inner}</root></mxGraphModel></diagram></mxfile>`;

  it("reads text content: a changed text is a change, surrounding whitespace is not", () => {
    const server = page("<note>first text</note>");
    expect(isRestorableDraft(page("<note>other text</note>"), server)).toBe(true);
    expect(isRestorableDraft(page("<note>\n   first text\n</note>"), server)).toBe(false);
  });

  it("reads CDATA content the same way", () => {
    const server = page("<note><![CDATA[first text]]></note>");
    expect(isRestorableDraft(page("<note><![CDATA[other text]]></note>"), server)).toBe(true);
    expect(isRestorableDraft(page("<note><![CDATA[  first text ]]></note>"), server)).toBe(false);
  });

  it("ignores XML comments", () => {
    expect(isRestorableDraft(page("<!-- drawn by hand --><x/>"), page("<!-- other --><x/>"))).toBe(
      false,
    );
  });

  it("compares a page with no model by its stored text, ignoring surrounding whitespace", () => {
    const server = '<mxfile><diagram id="a" name="A">\n  abc\n</diagram></mxfile>';
    expect(isRestorableDraft('<mxfile><diagram id="a" name="A">abc</diagram></mxfile>', server)).toBe(
      false,
    );
  });

  it("treats a page whose child is not a <mxGraphModel> as stored text, not as a drawing", () => {
    // The text of both pages is empty: as a compressed page each is the same.
    const draft = '<mxfile><diagram id="a" name="A"><foo/></diagram></mxfile>';
    const server = '<mxfile><diagram id="a" name="A"><bar/></diagram></mxfile>';
    expect(isRestorableDraft(draft, server)).toBe(false);
  });
});

describe("what counts as a diagram file", () => {
  it("counts only <diagram> children of an <mxfile> as pages", () => {
    expect(
      pageCount('<mxfile><diagram id="a" name="A"><mxGraphModel/></diagram><other/></mxfile>'),
    ).toBe(1);
  });

  it("is no file when the root is neither <mxfile> nor <mxGraphModel>, whatever it holds", () => {
    const foreign = '<svg><diagram id="a" name="A"><mxGraphModel/></diagram></svg>';
    expect(pageCount(foreign)).toBe(0);
    expect(pageModelXml(foreign)).toBeNull();
  });

  it("is unreadable when the parser reports an error inside the root, as Chrome does", () => {
    // Chrome's DOMParser keeps the part it read and puts <parsererror> inside it.
    const broken =
      '<mxfile><parsererror>error on line 1</parsererror><diagram id="a" name="A"><mxGraphModel/></diagram></mxfile>';
    expect(pageCount(broken)).toBe(0);
    expect(isRestorableDraft(broken, undefined)).toBe(false);
    expect(pageModelXml(broken)).toBeNull();
  });
});

describe("pageModelXml picks a page", () => {
  it("skips children of the file that are not pages", () => {
    const xml =
      '<mxfile><other><mxGraphModel grid="7"/></other>' +
      '<diagram id="p1" name="Page-1"><mxGraphModel grid="1"/></diagram></mxfile>';
    expect(pageModelXml(xml)).toBe('<mxGraphModel grid="1"/>');
  });

  it("returns the page's <mxGraphModel>, not another child of the page", () => {
    const xml = '<mxfile><diagram id="p1" name="Page-1"><foo/><mxGraphModel grid="1"/></diagram></mxfile>';
    expect(pageModelXml(xml)).toBe('<mxGraphModel grid="1"/>');
  });

  it("takes the first page for a null id, not a page that has no id", () => {
    const xml =
      '<mxfile><diagram id="p1" name="Page-1"><mxGraphModel grid="1"/></diagram>' +
      '<diagram name="No id"><mxGraphModel grid="2"/></diagram></mxfile>';
    expect(pageModelXml(xml, null)).toBe('<mxGraphModel grid="1"/>');
  });
});
