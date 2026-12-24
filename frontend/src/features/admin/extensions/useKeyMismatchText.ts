import { useTranslation } from "react-i18next";
import type { CommunityItem } from "./types";

/** Why an entry with a mismatched key is blocked, and who can sort it out. */
export function useKeyMismatchText() {
  const { t } = useTranslation("admin");
  return (item: CommunityItem) =>
    item.publisher_trust_source === "app"
      ? t("extensions.community.keyMismatchApp")
      : t(
          "extensions.community.keyMismatch",
          "This publisher's key is not the one trusted on this instance, so it cannot be installed here. Ask whoever operates this deployment to check the publisher's key.",
        );
}
