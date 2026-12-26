import { describe, expect, it } from "vitest";
import { csvCell } from "./csvCell";

describe("csvCell", () => {
  it.each([
    ["=", '=HYPERLINK("https://x.example";"open")', `"'=HYPERLINK(""https://x.example"";""open"")"`],
    ["+", "+1+1", "'+1+1"],
    ["-", "-2+3", "'-2+3"],
    ["@", "@SUM(A1)", "'@SUM(A1)"],
    ["tab", "\t=1", "'\t=1"],
    ["carriage return", "\r=1", `"'\r=1"`],
  ])("puts an apostrophe before a cell starting with %s, so it reads as text", (_name, value, cell) => {
    expect(csvCell(value)).toBe(cell);
  });

  it.each(["ERP", "Art. 5", "a=b", "1-2", "user@example.com", " =1", "'quoted"])("leaves %j as it is", (value) => {
    expect(csvCell(value)).toBe(value);
  });

  it("writes a missing value as an empty cell, and other values as text", () => {
    expect(csvCell(null)).toBe("");
    expect(csvCell(undefined)).toBe("");
    expect(csvCell("")).toBe("");
    expect(csvCell(0)).toBe("0");
    expect(csvCell(-1)).toBe("'-1");
    expect(csvCell(false)).toBe("false");
  });

  it.each([
    ["a comma", "a,b", '"a,b"'],
    ["a quote, doubled", 'He said "hi"', '"He said ""hi"""'],
    ["a line feed", "a\nb", '"a\nb"'],
    ["a carriage return", "a\rb", '"a\rb"'],
  ])("quotes a cell holding %s", (_name, value, cell) => {
    expect(csvCell(value)).toBe(cell);
  });
});
