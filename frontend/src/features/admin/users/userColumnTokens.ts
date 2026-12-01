// What the Users grid's "Auth" and "Status" cells say, as values.
//
// Both cells show one of three chips, and neither is a plain field of the
// user: "Pending setup" comes from `pending_setup`, "Invited" from the
// invitations list. The column's VALUE is the three-way token below and its
// `valueFormatter` the token's label, so the header filter, the sort and Show
// matching read the text on the chip (see components/grid/displayColumns.ts).
import type { User } from "@/types";

export type AuthMethodToken = "sso" | "pending" | "local";

export const AUTH_METHOD_LABEL_KEYS: Record<AuthMethodToken, string> = {
  sso: "users.auth.sso",
  pending: "users.auth.pendingSetup",
  local: "users.auth.local",
};

/** SSO wins; a non-SSO account that has not set a password yet is pending. */
export function authMethodOf(user: Pick<User, "auth_provider" | "pending_setup">): AuthMethodToken {
  if (user.auth_provider === "sso") return "sso";
  return user.pending_setup ? "pending" : "local";
}

export type UserStatusToken = "active" | "invited" | "inactive";

export const USER_STATUS_LABEL_KEYS: Record<UserStatusToken, string> = {
  active: "users.status.active",
  invited: "users.status.invited",
  inactive: "users.status.disabled",
};
