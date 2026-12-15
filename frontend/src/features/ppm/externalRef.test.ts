import { describe, expect, it } from "vitest";

import {
  EXTERNAL_REF_MAX_LENGTH,
  EXTERNAL_URL_MAX_LENGTH,
  externalRefIsValid,
  externalRefPayload,
  externalRefProblems,
  externalRefText,
} from "./externalRef";

const URL = "https://jira.example.com/browse/PROJ-123";

describe("externalRefProblems", () => {
  it("accepts nothing, a URL alone and a URL with a name", () => {
    expect(externalRefProblems("", "")).toEqual({ url: null, ref: null });
    expect(externalRefProblems("  ", " ")).toEqual({ url: null, ref: null });
    expect(externalRefProblems(` ${URL} `, "")).toEqual({ url: null, ref: null });
    expect(externalRefProblems(URL, " PROJ-123 ")).toEqual({ url: null, ref: null });
  });

  it.each(["javascript:alert(1)", "mailto:x@y.z", "ftp://x", "//host/x", "/x", "jira.example.com"])(
    "refuses the URL %j",
    (url) => {
      expect(externalRefProblems(url, "")).toEqual({ url: "invalid", ref: null });
    },
  );

  it("refuses a name without a URL", () => {
    expect(externalRefProblems("", "PROJ-1")).toEqual({ url: null, ref: "needsUrl" });
    expect(externalRefProblems("   ", "PROJ-1")).toEqual({ url: null, ref: "needsUrl" });
  });

  it("caps the lengths as the server does", () => {
    expect(EXTERNAL_URL_MAX_LENGTH).toBe(2048);
    expect(EXTERNAL_REF_MAX_LENGTH).toBe(200);
    const atCap = "https://x.io/" + "a".repeat(2048 - "https://x.io/".length);
    expect(externalRefProblems(atCap, "x".repeat(200))).toEqual({ url: null, ref: null });
    expect(externalRefProblems(`${atCap}a`, "")).toEqual({ url: "tooLong", ref: null });
    expect(externalRefProblems(URL, "x".repeat(201))).toEqual({ url: null, ref: "tooLong" });
    expect(externalRefProblems("", "x".repeat(201))).toEqual({ url: null, ref: "tooLong" });
  });

  it("wants the name on one line", () => {
    expect(externalRefProblems(URL, "a\nb")).toEqual({ url: null, ref: "oneLine" });
    expect(externalRefProblems(URL, "a\u007fb")).toEqual({ url: null, ref: "oneLine" });
  });
});

describe("externalRefIsValid", () => {
  it("is true only without a problem", () => {
    expect(externalRefIsValid(URL, "X")).toBe(true);
    expect(externalRefIsValid("", "")).toBe(true);
    expect(externalRefIsValid("ftp://x", "")).toBe(false);
    expect(externalRefIsValid("", "X")).toBe(false);
  });
});

describe("externalRefPayload", () => {
  it("trims and sends an empty value as null", () => {
    expect(externalRefPayload(` ${URL} `, " X-1 ")).toEqual({
      external_url: URL,
      external_ref: "X-1",
    });
    expect(externalRefPayload("  ", "")).toEqual({ external_url: null, external_ref: null });
  });
});

describe("externalRefText", () => {
  it("is the name, else the URL, and nothing without a web link", () => {
    expect(externalRefText(URL, "PROJ-123")).toBe("PROJ-123");
    expect(externalRefText(URL, null)).toBe(URL);
    expect(externalRefText(URL, "")).toBe(URL);
    expect(externalRefText(null, "PROJ-123")).toBeNull();
    expect(externalRefText(undefined, undefined)).toBeNull();
    expect(externalRefText("javascript:alert(1)", "X")).toBeNull();
  });
});
