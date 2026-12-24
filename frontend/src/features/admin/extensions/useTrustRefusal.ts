/**
 * The refusals of `/admin/extensions/community/publishers`, in the reader's
 * words: a code the admin can act on has its own sentence here; any other
 * failure keeps the server's own message.
 */
import { useTranslation } from "react-i18next";
import { refusalCode, refusalMessage } from "./communityRules";

/**
 * Refusal code → i18n key. The codes are the backend's: `REFUSALS` in
 * `publisher_trust.py`, and what `community_catalog.fresh_entry` raises.
 */
export const REFUSAL_KEYS = new Map([
  ["fingerprint_mismatch", "extensions.community.trustRefused.fingerprintMismatch"],
  ["in_app_trust_disabled", "extensions.community.trustRefused.disabled"],
  ["publisher_key_mismatch", "extensions.community.trustRefused.keyMismatch"],
  ["publisher_key_unusable", "extensions.community.trustRefused.keyUnusable"],
  ["revoked", "extensions.community.trustRefused.revoked"],
  ["not_in_catalogue", "extensions.community.trustRefused.notListed"],
  ["not_a_full_extension", "extensions.community.trustRefused.dataPack"],
  ["community_disabled", "extensions.community.trustRefused.libraryDisabled"],
  ["catalogue_unreachable", "extensions.community.trustRefused.unreachable"],
  ["publisher_not_trusted", "extensions.trustedPublishers.refused.notTrusted"],
  ["publisher_set_on_server", "extensions.trustedPublishers.refused.setOnServer"],
]);

export function useTrustRefusal() {
  const { t } = useTranslation("admin");
  return (err: unknown): string => {
    const key = REFUSAL_KEYS.get(refusalCode(err) ?? "");
    if (key) return t(key);
    return refusalMessage(err, (code) => t("extensions.community.trustRefused.other", { code }));
  };
}
