/**
 * The external reference of a PPM work package or task (discussion 1525): a
 * link to the item that tracks its execution in another tool (Jira, Planner,
 * Azure DevOps, …) and an optional display name such as `PROJ-123`. A link
 * only — nothing is synchronised.
 *
 * The server's rule (`backend/app/services/ppm_external_ref.py`) is the
 * authority; the dialogs check the same one first so a save is never sent to
 * be refused: an http(s) URL of at most 2048 characters, a one-line display
 * name of at most 200, and a display name only with a URL.
 */
import { isWebHref } from "@/lib/linkify";

export const EXTERNAL_URL_MAX_LENGTH = 2048;
export const EXTERNAL_REF_MAX_LENGTH = 200;

/** What is wrong with a typed URL, or `null` when it can be saved (empty included). */
export type ExternalUrlProblem = "invalid" | "tooLong" | null;
/** What is wrong with a typed display name, or `null` when it can be saved. */
export type ExternalRefProblem = "needsUrl" | "tooLong" | "oneLine" | null;

export interface ExternalRefProblems {
  url: ExternalUrlProblem;
  ref: ExternalRefProblem;
}

/** The two values as typed into a dialog, checked as the server will. */
export function externalRefProblems(url: string, ref: string): ExternalRefProblems {
  const u = url.trim();
  const r = ref.trim();
  let urlProblem: ExternalUrlProblem = null;
  if (u.length > EXTERNAL_URL_MAX_LENGTH) urlProblem = "tooLong";
  else if (u && !isWebHref(u)) urlProblem = "invalid";
  let refProblem: ExternalRefProblem = null;
  if (r.length > EXTERNAL_REF_MAX_LENGTH) refProblem = "tooLong";
  // eslint-disable-next-line no-control-regex
  else if (/[\x00-\x1f\x7f]/.test(r)) refProblem = "oneLine";
  else if (r && !u) refProblem = "needsUrl";
  return { url: urlProblem, ref: refProblem };
}

/** Whether the two values can be saved. */
export function externalRefIsValid(url: string, ref: string): boolean {
  const problems = externalRefProblems(url, ref);
  return problems.url === null && problems.ref === null;
}

/** The two keys a dialog sends: trimmed, an empty value as `null` (the API's "none"). */
export function externalRefPayload(
  url: string,
  ref: string,
): { external_url: string | null; external_ref: string | null } {
  return { external_url: url.trim() || null, external_ref: ref.trim() || null };
}

/**
 * The text a reference cell shows — its display name, else its URL — or
 * `null` when there is no link to show (no URL, or one that is not http(s)).
 * The Gantt sorts the Reference column by it.
 */
export function externalRefText(
  url: string | null | undefined,
  ref: string | null | undefined,
): string | null {
  if (!url || !isWebHref(url)) return null;
  return ref || url;
}
