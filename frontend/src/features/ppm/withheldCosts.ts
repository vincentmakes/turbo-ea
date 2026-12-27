import { ApiError } from "@/api/client";

/**
 * A read of an initiative's budget or cost lines: `null` when the reader may
 * not see its costs. The backend refuses those two reads with a 403, by the
 * rule that hides the card's own cost fields, and the page then shows
 * everything but the money. Any other failure is the caller's.
 */
export async function orWithheld<T>(lines: Promise<T>): Promise<T | null> {
  try {
    return await lines;
  } catch (e) {
    if (e instanceof ApiError && e.status === 403) return null;
    throw e;
  }
}
