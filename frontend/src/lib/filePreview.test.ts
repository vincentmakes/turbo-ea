import { describe, expect, it } from "vitest";

import { ATTACHMENT_FORMATS } from "@/lib/attachmentFormats";
import {
  MAX_TEXT_PREVIEW_BYTES,
  decodeText,
  prettyJson,
  previewKindFor,
  type PreviewKind,
} from "@/lib/filePreview";

const bytes = (...values: number[]) => new Uint8Array(values).buffer;
const utf8 = (text: string) => new TextEncoder().encode(text).buffer as ArrayBuffer;

describe("previewKindFor", () => {
  // Every accepted upload format is listed here on purpose: a format added to
  // `attachmentFormats.ts` fails this test until someone decides how (or
  // whether) it previews.
  const EXPECTED: Record<string, PreviewKind | null> = {
    ".pdf": "pdf",
    ".docx": null,
    ".xlsx": "sheet",
    ".pptx": null,
    ".doc": null,
    ".xls": "sheet",
    ".ppt": null,
    ".odt": null,
    ".ods": "sheet",
    ".odp": null,
    ".odg": null,
    ".zip": null,
    ".gz": null,
    ".tgz": null,
    ".tar": null,
    ".7z": null,
    ".msg": null,
    ".eml": null,
    ".png": "image",
    ".jpg": "image",
    ".jpeg": "image",
    ".gif": "image",
    ".webp": "image",
    ".svg": "image",
    ".txt": "text",
    ".csv": "sheet",
    ".md": "text",
    ".json": "text",
    ".xml": "text",
  };

  it.each(ATTACHMENT_FORMATS.map((f) => [f.ext, f.mime] as const))(
    "classifies %s (%s)",
    (ext, mime) => {
      expect(EXPECTED).toHaveProperty([ext]);
      expect(previewKindFor(mime)).toBe(EXPECTED[ext]);
    },
  );

  it("has no kind for a missing or unknown type", () => {
    expect(previewKindFor(null)).toBeNull();
    expect(previewKindFor(undefined)).toBeNull();
    expect(previewKindFor("")).toBeNull();
    expect(previewKindFor("text/html")).toBeNull();
    // An object key that is not a MIME type must not match by accident.
    expect(previewKindFor("constructor")).toBeNull();
  });
});

describe("decodeText", () => {
  it("reads UTF-8", () => {
    expect(decodeText(utf8("Zürich 日本語"))).toEqual({ text: "Zürich 日本語", truncated: false });
  });

  it("drops a UTF-8 byte order mark", () => {
    expect(decodeText(bytes(0xef, 0xbb, 0xbf, 0x41)).text).toBe("A");
  });

  it("reads UTF-16 by its byte order mark, either way round", () => {
    expect(decodeText(bytes(0xff, 0xfe, 0x41, 0x00, 0xfc, 0x00)).text).toBe("Aü");
    expect(decodeText(bytes(0xfe, 0xff, 0x00, 0x41, 0x00, 0xfc)).text).toBe("Aü");
  });

  it("does not take a lone 0xFF or 0xFE for a byte order mark", () => {
    // One byte is too short to be a mark; two unrelated bytes are not one.
    expect(decodeText(bytes(0xff)).text).toBe("�");
    expect(decodeText(bytes(0xff, 0x41)).text).toBe("�A");
    expect(decodeText(bytes(0xfe, 0x41)).text).toBe("�A");
    expect(decodeText(bytes(0x41, 0xfe)).text).toBe("A�");
    expect(decodeText(bytes(0x41, 0xff)).text).toBe("A�");
  });

  it("turns malformed bytes into U+FFFD instead of failing", () => {
    expect(decodeText(bytes(0x41, 0xc3, 0x28)).text).toBe("A�(");
  });

  it("reads an empty file as empty text", () => {
    expect(decodeText(new ArrayBuffer(0))).toEqual({ text: "", truncated: false });
  });

  it("cuts a file longer than the limit and says so", () => {
    expect(decodeText(utf8("abcdef"), 4)).toEqual({ text: "abcd", truncated: true });
  });

  it("keeps a file exactly at the limit whole", () => {
    expect(decodeText(utf8("abcd"), 4)).toEqual({ text: "abcd", truncated: false });
  });

  it("limits a preview to 1 MB by default", () => {
    expect(MAX_TEXT_PREVIEW_BYTES).toBe(1024 * 1024);
    const atLimit = decodeText(new Uint8Array(MAX_TEXT_PREVIEW_BYTES).fill(0x61).buffer);
    expect(atLimit.truncated).toBe(false);
    expect(atLimit.text).toHaveLength(MAX_TEXT_PREVIEW_BYTES);
    const over = decodeText(new Uint8Array(MAX_TEXT_PREVIEW_BYTES + 1).fill(0x61).buffer);
    expect(over.truncated).toBe(true);
    expect(over.text).toHaveLength(MAX_TEXT_PREVIEW_BYTES);
  });
});

describe("prettyJson", () => {
  it("re-indents JSON by two spaces", () => {
    expect(prettyJson('{"a":[1,2],"b":{"c":true}}')).toBe(
      '{\n  "a": [\n    1,\n    2\n  ],\n  "b": {\n    "c": true\n  }\n}',
    );
  });

  it("gives back text that is not JSON unchanged", () => {
    expect(prettyJson('{"a": ')).toBe('{"a": ');
    expect(prettyJson("")).toBe("");
  });

  it("matches JSON.stringify's layout for a value it would not change", () => {
    const value = { list: [1, [2, { deep: null }]], empty: {}, none: [], text: "a, b: {c} [d]" };
    expect(prettyJson(JSON.stringify(value))).toBe(JSON.stringify(value, null, 2));
    // Already indented, with tabs, CRLF and spaces between the tokens.
    const spaced = '{\r\n\t"a" :  [ 1 ,\t2 ] ,\n "b":{ }\n,"c":[\n]}';
    expect(prettyJson(spaced)).toBe('{\n  "a": [\n    1,\n    2\n  ],\n  "b": {},\n  "c": []\n}');
  });

  it("leaves every literal as the file wrote it", () => {
    // Rebuilding from the parsed value would give 12345678901234567000, 1 and 100.
    expect(prettyJson('{"id":12345678901234567890,"v":1.0,"e":1e2}')).toBe(
      '{\n  "id": 12345678901234567890,\n  "v": 1.0,\n  "e": 1e2\n}',
    );
    // A repeated key is kept, both times.
    expect(prettyJson('{"k":1,"k":2}')).toBe('{\n  "k": 1,\n  "k": 2\n}');
  });

  it("leaves the inside of a string alone", () => {
    const text = '{"s":"a , b : c { } [ ]  \\" x \\\\","t":"\\u00e9\\n"}';
    expect(prettyJson(text)).toBe(
      '{\n  "s": "a , b : c { } [ ]  \\" x \\\\",\n  "t": "\\u00e9\\n"\n}',
    );
  });

  it("handles a bare value", () => {
    expect(prettyJson(" 42 ")).toBe("42");
    expect(prettyJson('"x y"')).toBe('"x y"');
    expect(prettyJson("[]")).toBe("[]");
    expect(prettyJson("[ [ ] ]")).toBe("[\n  []\n]");
  });
});
