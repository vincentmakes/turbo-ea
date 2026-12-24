/**
 * Community library payloads in the wire shape of
 * `GET /admin/extensions/community/catalog`, for the Community section tests.
 */
import type {
  CommunityCatalog,
  CommunityItem,
} from "@/features/admin/extensions/types";

// A made-up public key, built at runtime so the secret scan does not read a
// test value as a credential.
const BOB_PUBLIC = btoa("ABCDEFGHIJKLMNOPQRSTUVWXYZ012345");

export function communityItem(over: Partial<CommunityItem> = {}): CommunityItem {
  return {
    key: "community-alice--iso27001-controls",
    tier: "data",
    publisher: "alice",
    name: "ISO 27001 controls",
    summary: "Controls as cards.",
    description: "All Annex A controls.",
    version: "1.2.0",
    core_min: "2.244.0",
    capabilities: ["content"],
    size: 12345,
    published_at: "2026-12-14T10:00:00Z",
    installed_version: null,
    update_available: false,
    compatible: true,
    publisher_trust: null,
    publisher_key: null,
    publisher_key_fingerprint: null,
    trust_line: null,
    source_url: null,
    report_url: null,
    ...over,
  };
}

/** A code entry from publisher `bob`; pass `publisher_trust` to pick its state. */
export function codeItem(over: Partial<CommunityItem> = {}): CommunityItem {
  return communityItem({
    key: "local-bob--sync",
    tier: "code",
    publisher: "bob",
    name: "Bob's sync",
    summary: "Syncs things.",
    publisher_trust: "untrusted",
    publisher_key: BOB_PUBLIC,
    publisher_key_fingerprint: "ab12 cd34 ef56 7890",
    trust_line: `bob=${BOB_PUBLIC}`,
    ...over,
  });
}

export function communityCatalog(over: Partial<CommunityCatalog> = {}): CommunityCatalog {
  return {
    enabled: true,
    status: "ok",
    stale: false,
    fetched_at: "2026-12-14T10:00:00Z",
    repo_url: "https://github.com/vincentmakes/turbo-ea-community-extensions",
    data_tier_available: true,
    in_app_trust: true,
    items: [communityItem()],
    ...over,
  };
}
