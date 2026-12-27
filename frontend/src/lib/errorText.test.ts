import { afterEach, describe, expect, it } from "vitest";

import i18n from "@/i18n";
import genericDe from "@/i18n/locales/de/common.json";

import { errorText } from "./errorText";

afterEach(async () => {
  await i18n.changeLanguage("en");
});

describe("errorText", () => {
  it("shows an Error's own message", () => {
    expect(errorText(new Error("Host unreachable"), "admin:roles.loadError")).toBe(
      "Host unreachable",
    );
  });

  it("falls back to the generic text for anything else that was thrown", () => {
    expect(errorText("nope")).toBe(i18n.t("common:errors.generic"));
    expect(errorText(undefined)).not.toBe("common:errors.generic");
  });

  it("takes another fallback key", () => {
    expect(errorText(null, "admin:roles.loadError")).toBe(i18n.t("admin:roles.loadError"));
    expect(errorText(null, "admin:roles.loadError")).not.toBe(errorText(null));
  });

  it("translates the fallback into the language in use when the error happens", async () => {
    await i18n.changeLanguage("de");
    expect(errorText(null)).toBe(genericDe["errors.generic"]);
  });
});
