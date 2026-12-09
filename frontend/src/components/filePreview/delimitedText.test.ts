import { describe, expect, it } from "vitest";

import { detectDelimiter, parseDelimited } from "./delimitedText";

const rows = (text: string, max = 100) => parseDelimited(text, max).rows;

describe("detectDelimiter", () => {
  it.each([
    ["a,b,c", ","],
    ["a;b;c", ";"],
    ["a\tb\tc", "\t"],
    ["a|b|c", "|"],
  ])("finds the delimiter of %j", (text, expected) => {
    expect(detectDelimiter(text)).toBe(expected);
  });

  it("is a comma when the first record has none of them, or the text is empty", () => {
    expect(detectDelimiter("single")).toBe(",");
    expect(detectDelimiter("")).toBe(",");
  });

  it("takes the one that occurs most often", () => {
    expect(detectDelimiter("a;b;c,d")).toBe(";");
    expect(detectDelimiter("a,b,c;d")).toBe(",");
    expect(detectDelimiter("a|b|c|d;e;f")).toBe("|");
  });

  it("prefers the earlier candidate on a tie", () => {
    expect(detectDelimiter("a,b;c")).toBe(",");
    expect(detectDelimiter("a;b\tc")).toBe(";");
  });

  it("looks at the first record only", () => {
    expect(detectDelimiter("a,b\nc;d;e;f")).toBe(",");
    expect(detectDelimiter("a,b\rc;d;e;f")).toBe(",");
  });

  it("does not count a delimiter or a line break inside quotes", () => {
    expect(detectDelimiter('"x;y;z",b')).toBe(",");
    expect(detectDelimiter('"x\ny";b;c,d')).toBe(";");
  });
});

describe("parseDelimited", () => {
  it("splits records into fields", () => {
    expect(rows("a,b\n1,2\n")).toEqual([
      ["a", "b"],
      ["1", "2"],
    ]);
  });

  it("reads the last record with or without a final line break", () => {
    expect(rows("a,b\n1,2")).toEqual([
      ["a", "b"],
      ["1", "2"],
    ]);
    expect(rows("a")).toEqual([["a"]]);
  });

  it("reads nothing from an empty text", () => {
    expect(parseDelimited("", 10)).toEqual({ rows: [], more: false });
  });

  it("ends a line on LF, CRLF or a lone CR", () => {
    expect(rows("a\r\nb\rc\nd")).toEqual([["a"], ["b"], ["c"], ["d"]]);
  });

  it("keeps a blank line as an empty row, and empty fields as empty", () => {
    expect(rows("a\n\nb\n")).toEqual([["a"], [""], ["b"]]);
    expect(rows("a,,c\n,\n")).toEqual([
      ["a", "", "c"],
      ["", ""],
    ]);
    expect(rows("a,\n")).toEqual([["a", ""]]);
  });

  it("keeps every field as typed", () => {
    expect(rows("007,1e5, padded ,TRUE\n")).toEqual([["007", "1e5", " padded ", "TRUE"]]);
  });

  it("reads a quoted field with the delimiter, a line break and a doubled quote in it", () => {
    expect(rows('"Müller, A","two\nlines","say ""hi"""\nnext,row,x\n')).toEqual([
      ["Müller, A", "two\nlines", 'say "hi"'],
      ["next", "row", "x"],
    ]);
    expect(rows('"a\r\nb",c')).toEqual([["a\r\nb", "c"]]);
  });

  it("reads an empty quoted field, and one that ends the text", () => {
    expect(rows('"",b\n')).toEqual([["", "b"]]);
    expect(rows('a,"b"')).toEqual([["a", "b"]]);
    expect(rows('""')).toEqual([[""]]);
  });

  it("takes a quote in the middle of a field literally", () => {
    expect(rows('5" disk,x\n')).toEqual([['5" disk', "x"]]);
  });

  it("uses the delimiter it detects", () => {
    expect(rows("a;b\n1,5;2\n")).toEqual([
      ["a", "b"],
      ["1,5", "2"],
    ]);
    expect(rows("a\tb\n")).toEqual([["a", "b"]]);
  });

  it("follows a sep= line and leaves it out", () => {
    expect(rows("sep=;\na;b,c\n")).toEqual([["a", "b,c"]]);
    expect(rows("sep=|\r\na|b\n")).toEqual([["a", "b"]]);
    expect(rows("sep=\t\ra\tb")).toEqual([["a", "b"]]);
    expect(rows("sep=;")).toEqual([]);
  });

  it("takes sep= for data anywhere but on a first line of its own", () => {
    expect(rows("a,b\nsep=;\n")).toEqual([["a", "b"], ["sep=;"]]);
    expect(rows("sep=;x\n")).toEqual([["sep=", "x"]]);
    expect(rows("xsep=;\n1;2\n")).toEqual([["xsep=", ""], ["1", "2"]]);
  });

  it("stops at the row cap and says there is more", () => {
    expect(parseDelimited("1\n2\n3\n", 2)).toEqual({ rows: [["1"], ["2"]], more: true });
    expect(parseDelimited("1\n2\n3", 2)).toEqual({ rows: [["1"], ["2"]], more: true });
  });

  it("reads a text exactly at the row cap whole", () => {
    expect(parseDelimited("1\n2\n", 2)).toEqual({ rows: [["1"], ["2"]], more: false });
    expect(parseDelimited("1\n2", 2)).toEqual({ rows: [["1"], ["2"]], more: false });
  });
});
