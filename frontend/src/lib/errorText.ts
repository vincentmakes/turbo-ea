import i18n from "@/i18n";

/**
 * The text to show for a caught value: its own message, or a translated
 * fallback when something other than an `Error` was thrown.
 *
 * The fallback is translated when the error happens, through the i18n instance
 * and not a component's `t`. An effect or callback that loads data therefore
 * does not depend on `t`, so switching the language neither fetches again nor
 * resets a form somebody is filling in.
 */
export function errorText(error: unknown, fallbackKey = "common:errors.generic"): string {
  return error instanceof Error ? error.message : i18n.t(fallbackKey);
}
