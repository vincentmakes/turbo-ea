import { describe, it, expect } from "vitest";
import {
  AUTH_METHOD_LABEL_KEYS,
  USER_STATUS_LABEL_KEYS,
  authMethodOf,
} from "./userColumnTokens";

describe("authMethodOf", () => {
  it("is sso for an SSO account, pending setup or not", () => {
    expect(authMethodOf({ auth_provider: "sso", pending_setup: false })).toBe("sso");
    expect(authMethodOf({ auth_provider: "sso", pending_setup: true })).toBe("sso");
  });

  it("is pending for a non-SSO account that has not set a password", () => {
    expect(authMethodOf({ auth_provider: "local", pending_setup: true })).toBe("pending");
  });

  it("is local for every other account", () => {
    expect(authMethodOf({ auth_provider: "local", pending_setup: false })).toBe("local");
    expect(authMethodOf({ auth_provider: "proxy", pending_setup: undefined })).toBe("local");
  });
});

describe("the label keys", () => {
  it("name the chip each token shows", () => {
    expect(AUTH_METHOD_LABEL_KEYS).toEqual({
      sso: "users.auth.sso",
      pending: "users.auth.pendingSetup",
      local: "users.auth.local",
    });
    expect(USER_STATUS_LABEL_KEYS).toEqual({
      active: "users.status.active",
      invited: "users.status.invited",
      inactive: "users.status.disabled",
    });
  });
});
