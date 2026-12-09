/**
 * Which uploaded files can be shown in the app, and how.
 *
 * Keyed on the stored MIME type, which is the backend's own canonical value
 * (`attachment_validation.py` decides it from the extension and the leading
 * bytes), never on what a browser called the file. Every preview is rendered
 * in the browser from the bytes the download route already serves: the server
 * never opens an upload, and a file is never served inline.
 *
 * A format with no entry here is download-only. That is deliberate for Word,
 * PowerPoint, OpenDocument text, mail and archives: nothing in the browser
 * renders them well, and converting them on the server was ruled out.
 */

export type PreviewKind = "image" | "pdf" | "text" | "sheet";

/** What the preview dialog needs to know about a file. */
export interface PreviewFile {
  name: string;
  mimeType: string;
  /** In bytes; `null` when the list did not say. */
  size: number | null;
  /** API path of the file's download route, without the `/api/v1` prefix. */
  downloadPath: string;
}

const KIND_BY_MIME: ReadonlyMap<string, PreviewKind> = new Map<string, PreviewKind>([
  // Pictures are shown in an <img>, which runs no script: that is what makes
  // an SVG safe here. Never render one inline or in a frame.
  ["image/png", "image"],
  ["image/jpeg", "image"],
  ["image/gif", "image"],
  ["image/webp", "image"],
  ["image/svg+xml", "image"],
  ["application/pdf", "pdf"],
  ["text/plain", "text"],
  ["text/markdown", "text"],
  ["application/json", "text"],
  ["application/xml", "text"],
  ["text/csv", "sheet"],
  ["application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "sheet"],
  ["application/vnd.ms-excel", "sheet"],
  ["application/vnd.oasis.opendocument.spreadsheet", "sheet"],
]);

/** How a stored file is previewed, or `null` when it can only be downloaded. */
export function previewKindFor(mimeType: string | null | undefined): PreviewKind | null {
  return (mimeType && KIND_BY_MIME.get(mimeType)) || null;
}

/** Text files are cut here: a 20 MB log in one `<pre>` freezes the tab. */
export const MAX_TEXT_PREVIEW_BYTES = 1024 * 1024;

export interface DecodedText {
  text: string;
  /** The file was longer than the preview shows. */
  truncated: boolean;
}

/**
 * The start of a text file as a string.
 *
 * UTF-8 unless the file opens with a UTF-16 byte order mark (the backend
 * accepts those as text too). Malformed bytes become U+FFFD rather than an
 * error: a preview shows what it can.
 */
export function decodeText(buffer: ArrayBuffer, maxBytes = MAX_TEXT_PREVIEW_BYTES): DecodedText {
  const truncated = buffer.byteLength > maxBytes;
  const bytes = new Uint8Array(buffer, 0, truncated ? maxBytes : buffer.byteLength);
  let encoding = "utf-8";
  if (bytes.length >= 2) {
    if (bytes[0] === 0xff && bytes[1] === 0xfe) encoding = "utf-16le";
    else if (bytes[0] === 0xfe && bytes[1] === 0xff) encoding = "utf-16be";
  }
  // TextDecoder drops the byte order mark of the encoding it was given.
  return { text: new TextDecoder(encoding).decode(bytes), truncated };
}

const JSON_WHITESPACE = new Set([" ", "\t", "\n", "\r"]);

/**
 * JSON re-indented for reading; anything that does not parse (or was cut
 * short) comes back unchanged.
 *
 * Only the whitespace between tokens changes. The text is not rebuilt from the
 * parsed value: that would round an integer past 2^53, turn `1.0` into `1` and
 * drop a repeated key, and a preview must show what the file says.
 */
export function prettyJson(text: string): string {
  try {
    JSON.parse(text);
  } catch {
    return text;
  }
  let out = "";
  let depth = 0;
  const newline = () => `\n${"  ".repeat(depth)}`;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '"') {
      const from = i;
      for (i++; text[i] !== '"'; i++) if (text[i] === "\\") i++;
      out += text.slice(from, i + 1);
    } else if (ch === "{" || ch === "[") {
      let next = i + 1;
      while (JSON_WHITESPACE.has(text[next])) next++;
      if (text[next] === "}" || text[next] === "]") {
        // An empty object or array stays on one line.
        out += ch + text[next];
        i = next;
      } else {
        depth++;
        out += ch + newline();
      }
    } else if (ch === "}" || ch === "]") {
      depth--;
      out += newline() + ch;
    } else if (ch === ",") out += ch + newline();
    else if (ch === ":") out += ": ";
    else if (!JSON_WHITESPACE.has(ch)) out += ch;
  }
  return out;
}
