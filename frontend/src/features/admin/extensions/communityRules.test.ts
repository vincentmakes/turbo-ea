import { describe, expect, it, vi } from "vitest";

vi.mock("@/api/client", () => ({
  ApiError: class ApiError extends Error {
    status: number;
    detail: unknown;
    constructor(message: string, status: number, detail: unknown) {
      super(message);
      this.status = status;
      this.detail = detail;
    }
  },
}));

import { ApiError } from "@/api/client";
import {
  communityAction,
  communityView,
  installsAfterTrust,
  refusalCode,
  refusalMessage,
  TRUST_PUBLISHERS_PERMISSION,
  trustMode,
} from "./communityRules";
import { codeItem, communityItem } from "@/test/fixtures/community";
import type { CommunityCatalog, CommunityItem } from "./types";

const code = (over: Partial<CommunityItem> = {}) => codeItem(over);

describe("communityAction", () => {
  it("offers Install on a compatible data entry not installed here", () => {
    expect(communityAction(communityItem())).toBe("install");
  });

  it("offers nothing on an entry installed at the listed version", () => {
    expect(communityAction(communityItem({ installed_version: "1.2.0" }))).toBe("installed");
  });

  it("offers Update on an installed entry with a newer version", () => {
    expect(
      communityAction(communityItem({ installed_version: "1.0.0", update_available: true })),
    ).toBe("update");
  });

  it("refuses an incompatible entry", () => {
    expect(communityAction(communityItem({ compatible: false }))).toBe("incompatible");
  });

  it("installs a code entry only from a trusted publisher", () => {
    expect(communityAction(code({ publisher_trust: "trusted" }))).toBe("install");
    expect(communityAction(code({ publisher_trust: "untrusted" }))).toBe("trust");
    expect(communityAction(code({ publisher_trust: "key_mismatch" }))).toBe("key_mismatch");
  });

  it("treats a code entry with no trust verdict as untrusted, never as trusted", () => {
    expect(communityAction(code({ publisher_trust: null }))).toBe("trust");
  });

  it("asks for trust before saying a code entry is incompatible", () => {
    expect(communityAction(code({ publisher_trust: "untrusted", compatible: false }))).toBe(
      "trust",
    );
    expect(communityAction(code({ publisher_trust: "trusted", compatible: false }))).toBe(
      "incompatible",
    );
  });

  it("ignores publisher trust on a data entry", () => {
    expect(communityAction(communityItem({ publisher_trust: "key_mismatch" }))).toBe("install");
  });

  it("asks for trust again on an installed code entry whose publisher is not trusted", () => {
    const installed = (over: Partial<CommunityItem>) =>
      communityAction(code({ installed_version: "1.2.0", ...over }));
    expect(installed({ publisher_trust: "untrusted" })).toBe("trust");
    expect(installed({ publisher_trust: null })).toBe("trust");
    expect(installed({ publisher_trust: "key_mismatch" })).toBe("key_mismatch");
    expect(installed({ publisher_trust: "trusted" })).toBe("installed");
    expect(installed({ publisher_trust: "untrusted", update_available: true })).toBe("trust");
    expect(installed({ publisher_trust: "trusted", update_available: true })).toBe("update");
  });

  it("has nothing to offer on an installed entry, whatever Turbo EA it needs", () => {
    expect(
      communityAction(
        code({ installed_version: "1.2.0", publisher_trust: "trusted", compatible: false }),
      ),
    ).toBe("installed");
  });
});

describe("installsAfterTrust", () => {
  it("installs a new entry and an update that can run here", () => {
    expect(installsAfterTrust(code())).toBe(true);
    expect(
      installsAfterTrust(code({ installed_version: "1.0.0", update_available: true })),
    ).toBe(true);
  });

  it("only trusts when the listed version is installed already", () => {
    expect(installsAfterTrust(code({ installed_version: "1.2.0" }))).toBe(false);
  });

  it("only trusts for an entry that cannot run here", () => {
    expect(installsAfterTrust(code({ compatible: false }))).toBe(false);
    expect(
      installsAfterTrust(
        code({ compatible: false, installed_version: "1.0.0", update_available: true }),
      ),
    ).toBe(false);
  });
});

describe("communityView", () => {
  const base: CommunityCatalog = {
    enabled: true,
    status: "ok",
    stale: false,
    fetched_at: null,
    repo_url: null,
    data_tier_available: true,
    items: [],
  };

  it("hides the section when the feature is off or nothing loaded", () => {
    expect(communityView({ ...base, enabled: false, items: [communityItem()] })).toBe("hidden");
    expect(communityView(null)).toBe("hidden");
    expect(communityView(undefined)).toBe("hidden");
  });

  it("shows tiles whenever there are items, whatever the status", () => {
    expect(communityView({ ...base, items: [communityItem()] })).toBe("items");
    expect(
      communityView({ ...base, status: "unreachable", stale: true, items: [communityItem()] }),
    ).toBe("items");
  });

  it("is empty when the index was read and lists nothing", () => {
    expect(communityView(base)).toBe("empty");
  });

  it("is unavailable when the index could not be read and there is no copy", () => {
    expect(communityView({ ...base, status: "unreachable" })).toBe("unavailable");
    expect(communityView({ ...base, status: "invalid" })).toBe("unavailable");
  });
});

describe("refusalMessage", () => {
  const withCode = (c: string) => `refused: ${c}`;

  it("uses the server's message for a plain-string refusal", () => {
    const err = new ApiError("Publisher not trusted", 400, "Publisher not trusted");
    expect(refusalMessage(err, withCode)).toBe("Publisher not trusted");
  });

  it("uses the message of a structured refusal", () => {
    const err = new ApiError("Withdrawn", 409, { code: "revoked", message: "Withdrawn" });
    expect(refusalMessage(err, withCode)).toBe("Withdrawn");
  });

  it("names the code of a structured refusal with no message", () => {
    const err = new ApiError("Bad Request", 400, { code: "bundle_checksum_mismatch" });
    expect(refusalMessage(err, withCode)).toBe("refused: bundle_checksum_mismatch");
  });

  it("ignores a non-string code", () => {
    const err = new ApiError("Bad Request", 400, { code: 7 });
    expect(refusalMessage(err, withCode)).toBe("Bad Request");
  });

  it("reads a structured refusal only off an ApiError", () => {
    const err = Object.assign(new Error("network down"), { detail: { code: "revoked" } });
    expect(refusalMessage(err, withCode)).toBe("network down");
  });

  it("falls back to the error's own message, or its text", () => {
    expect(refusalMessage(new Error("network down"), withCode)).toBe("network down");
    expect(refusalMessage("boom", withCode)).toBe("boom");
    expect(refusalMessage(new ApiError("Gateway", 502, null), withCode)).toBe("Gateway");
  });
});

describe("trustMode", () => {
  it("lets a holder of the permission trust here while the setting is on", () => {
    expect(TRUST_PUBLISHERS_PERMISSION).toBe("admin.trust_extension_publishers");
    expect(trustMode({ in_app_trust: true }, true)).toBe("trust");
  });

  it("points everyone else to an administrator", () => {
    expect(trustMode({ in_app_trust: true }, false)).toBe("ask_admin");
  });

  it("falls back to the server setting when trusting here is off, whoever asks", () => {
    expect(trustMode({ in_app_trust: false }, true)).toBe("server");
    expect(trustMode({ in_app_trust: false }, false)).toBe("server");
  });

  it("falls back to the server setting for a backend that does not send the flag", () => {
    expect(trustMode({}, true)).toBe("server");
    expect(trustMode(undefined, true)).toBe("server");
    expect(trustMode(null, true)).toBe("server");
  });
});

describe("refusalCode", () => {
  it("reads the code of a structured refusal", () => {
    expect(refusalCode(new ApiError("x", 409, { code: "revoked", message: "x" }))).toBe("revoked");
  });

  it("is null for anything else", () => {
    expect(refusalCode(new ApiError("x", 500, null))).toBeNull();
    expect(refusalCode(new ApiError("x", 400, "plain"))).toBeNull();
    expect(refusalCode(new ApiError("x", 400, { code: 7 }))).toBeNull();
    expect(refusalCode(Object.assign(new Error("x"), { detail: { code: "revoked" } }))).toBeNull();
  });
});
