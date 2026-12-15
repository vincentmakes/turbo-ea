import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { requiredBuiltinLabelKey } from "@/lib/requiredBuiltins";

/**
 * Names a mandatory built-in attribute (#1527) — `description`, `lifecycle`,
 * `stakeholders`, `subtype` — in the user's language; null for a key this
 * build does not know, so the caller can fall back to the server's label.
 */
export function useRequiredBuiltinName(): (key: string) => string | null {
  const { t } = useTranslation("cards");
  return useCallback(
    (key: string) => {
      const labelKey = requiredBuiltinLabelKey(key);
      return labelKey ? t(labelKey) : null;
    },
    [t],
  );
}
