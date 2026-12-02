/**
 * The stakeholder role anyone can give themselves: "Observe this card"
 * (`POST /cards/{id}/me/observe`) assigns it to whoever can view the card,
 * with no right to manage stakeholders. Whatever it allows is therefore open
 * to all of them, which is how a card's costs once leaked (#1412): the
 * permission editor says so on this role, and a web portal whose preset picks
 * Observers says that those people can add cards to the published page.
 *
 * A LEAF module: no React, no API client.
 */
export const SELF_ASSIGNABLE_ROLE_KEY = "observer";

/**
 * Does a stakeholder filter pick anyone, or "(empty)", for the self-assignable
 * role? `picks` is `{roleKey: [userId | "__empty__"]}`.
 */
export function picksSelfAssignableRole(picks: Record<string, string[]> | null | undefined): boolean {
  return (picks?.[SELF_ASSIGNABLE_ROLE_KEY] ?? []).length > 0;
}
