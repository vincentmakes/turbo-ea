export interface UiPreferences {
  /** Key of the dashboard the homepage opens on (a built-in or custom one). */
  dashboard_default_tab?: string;
  // Enabled Draw.io "More Shapes" libraries the user chose to remember, in the
  // order Draw.io reports them. Restored as the embedded editor's `libs` param.
  diagram_libraries?: string[];
}

export interface User {
  id: string;
  email: string;
  display_name: string;
  role: string;
  role_label?: string;
  role_color?: string;
  is_active: boolean;
  locale?: string;
  auth_provider?: string;
  has_password?: boolean;
  pending_setup?: boolean;
  created_at?: string;
  last_login?: string;
  permissions?: Record<string, boolean>;
  /** Per-card-type overrides of the four type-scoped inventory permissions for
   *  this user's effective role: `{typeKey: {permission: allowed}}`. Carries only
   *  the cells an admin actually set — an absent cell inherits `permissions`.
   *  Always empty for the admin (wildcard) role (discussion #1068). */
  type_permissions?: Record<string, Record<string, boolean>>;
  ui_preferences?: UiPreferences | null;
  impersonated_role?: string | null;
  impersonated_role_label?: string | null;
  /** Admin listing only (`GET /users`): set while five failed passwords keep
   *  the account locked; a past value means the lock has lapsed. */
  locked_until?: string | null;
  /** Admin listing only: consecutive failed sign-ins since the last success. */
  failed_login_attempts?: number;
  /** Admin payloads only: the role of this SSO account is set by the directory
   *  role map at every sign-in, so the API refuses a manual role change. */
  role_managed_externally?: boolean;
}

export interface AppRole {
  id: string;
  key: string;
  label: string;
  description?: string;
  is_system: boolean;
  is_default: boolean;
  is_archived: boolean;
  color: string;
  permissions: Record<string, boolean>;
  sort_order: number;
  user_count?: number;
  created_at?: string;
  updated_at?: string;
  archived_at?: string;
  archived_by?: string;
}

export interface StakeholderRoleDefinitionFull {
  id: string;
  card_type_key: string;
  key: string;
  label: string;
  description?: string;
  color: string;
  permissions: Record<string, boolean>;
  is_archived: boolean;
  /** Whether holding this role fills the card's data-quality stakeholders slot.
   *  Off for passive roles — the built-in Observer ships with it disabled. */
  counts_for_quality: boolean;
  /** Whether a card of the type must have someone in this role (#1527): while
   *  nobody holds it the card's warning names it, its score is held at 0 and
   *  it is blocked from approval under "Required fields must be filled". Does
   *  not apply while the role is archived. Absent on an older backend. */
  required?: boolean;
  sort_order: number;
  stakeholder_count?: number;
  created_at?: string;
  updated_at?: string;
  archived_at?: string;
  archived_by?: string;
  translations?: MetamodelTranslations;
}

export interface CardEffectivePermissions {
  app_level: Record<string, boolean>;
  stakeholder_roles: string[];
  card_level: Record<string, boolean>;
  effective: {
    can_view: boolean;
    can_edit: boolean;
    can_archive: boolean;
    can_delete: boolean;
    can_approval_status: boolean;
    can_manage_stakeholders: boolean;
    can_manage_relations: boolean;
    can_manage_documents: boolean;
    can_manage_comments: boolean;
    can_create_comments: boolean;
    can_bpm_edit: boolean;
    can_bpm_manage_drafts: boolean;
    can_bpm_approve: boolean;
    can_manage_adr_links: boolean;
    can_manage_diagram_links: boolean;
    can_view_costs: boolean;
  };
}

export interface SsoConfig {
  enabled: boolean;
  provider?: string;
  provider_name?: string;
  client_id?: string;
  tenant_id?: string;
  authorization_endpoint?: string;
  scopes?: string;
  extra_auth_params?: Record<string, string>;
  registration_enabled?: boolean;
  local_login_available?: boolean;
  /** Instance sits behind an authenticating reverse proxy (#1006). */
  proxy_auth?: boolean;
  /** Where logout sends the browser so the proxy session ends too. */
  proxy_logout_url?: string;
}

/** One row of the SSO directory role map: a claim value and the app role it grants. */
export interface SsoRoleMapEntry {
  value: string;
  role: string;
}

/** Admin SSO settings (`GET` / `PATCH /settings/sso`). */
export interface SsoSettings {
  enabled: boolean;
  provider: string;
  client_id: string;
  client_secret: string;
  tenant_id: string;
  domain: string;
  issuer_url: string;
  authorization_endpoint: string;
  token_endpoint: string;
  jwks_uri: string;
  /** ID-token claim the role map reads (`roles`, `groups`, `cognito:groups`); "" = off. */
  role_claim?: string;
  /** Ordered: the first row whose value the claim carries wins. */
  role_map?: SsoRoleMapEntry[];
  /** Space-separated scopes added to `openid email profile` at sign-in. */
  extra_scopes?: string;
  /** Refuse a sign-in whose address the provider reports as not verified. */
  require_verified_email?: boolean;
  /** The server's environment forces the rule on, whatever is stored. */
  require_verified_email_forced?: boolean;
}

export interface SsoInvitation {
  id: string;
  email: string;
  role: string;
  invited_by?: string;
  created_at?: string;
}

export interface StakeholderRoleDef {
  key: string;
  label: string;
  allowed_types: string[] | null;
  /** Absent on the JSONB fallback and the hardcoded default roles. */
  color?: string | null;
  /** What the role means; translated under `translations.description`. */
  description?: string | null;
  translations?: MetamodelTranslations;
  /** Whether holding the role fills the data-quality slot. Off for passive
   *  roles (Observer by default), which a card lists apart from the owners.
   *  Absent means counting. */
  counts_for_quality?: boolean;
  /** Whether a card of the type must have someone in this role (#1527).
   *  Absent (an older backend) means not required. */
  required?: boolean;
}

/**
 * Minimal stakeholder-role payload returned by
 * `GET /stakeholder-roles?type_key=…` — powers the per-role
 * "Stakeholders: <role>" inventory columns.
 */
export interface StakeholderRoleOption {
  key: string;
  label: string;
  description?: string | null;
  translations?: MetamodelTranslations;
}

/** Locale-keyed translations for a single property (e.g., label). */
export type TranslationMap = Record<string, string>;

/**
 * Admin-written help per lifecycle phase: `{phase: {locale: text}}`
 * (`/settings/lifecycle-phase-help`, carried by `/settings/bootstrap`).
 */
export type LifecyclePhaseHelp = Record<string, TranslationMap>;

/** Top-level translations stored in the `translations` JSONB column. */
export interface MetamodelTranslations {
  label?: TranslationMap;
  description?: TranslationMap;
  reverse_label?: TranslationMap;
  [key: string]: TranslationMap | undefined;
}

export interface FieldOption {
  key: string;
  label: string;
  color?: string;
  translations?: TranslationMap;
  // Relation "type" values (e.g. usageType owner/user) carry these. Built-in
  // values ship from the seed and are locked-but-hideable; custom values are
  // fully editable. `hidden` removes a value from the picker without deleting it.
  built_in?: boolean;
  hidden?: boolean;
  // Transient, editor-only: marks an option that already existed when an editor
  // dialog opened (so its key is locked). Stripped before persisting — never
  // sent to or stored by the backend.
  _original?: boolean;
  // Transient, editor-only: a stable React key for the option's row, so a
  // reordered row keeps its own input state (#1292). Stripped like `_original`.
  _rowId?: number;
}

export type BuiltInFieldType =
  | "text"
  | "multiline_text"
  | "number"
  | "cost"
  | "boolean"
  | "date"
  | "single_select"
  | "multiple_select"
  | "url"
  | "percentage";

export interface FieldDef {
  key: string;
  label: string;
  // A built-in type, or an extension-contributed custom type namespaced
  // `ext.{key}.*` (e.g. `ext.plus.rating`). The `& {}` keeps autocomplete on the
  // built-ins while still accepting the open custom-type strings.
  type: BuiltInFieldType | (string & {});
  options?: FieldOption[];
  required?: boolean;
  weight?: number;
  readonly?: boolean;
  group?: string;
  column?: 0 | 1;
  translations?: TranslationMap;
  // Collapsible helper text shown under the field during data entry, authored
  // in the field editor by any metamodel admin (core since 2.174.0, #1297).
  // `help` is the base (English) string; `helpTranslations` maps locale →
  // localized help.
  help?: string;
  helpTranslations?: TranslationMap;
  // Optional visual "badge" chip shown next to the field label, and the basis
  // for a per-section badge filter on the card. Purely a display/UX affordance
  // — ungated, so any metamodel field (core or extension) may set it. `badge`
  // is the base (English) string; `badgeTranslations` maps locale → localized
  // badge.
  badge?: string;
  badgeTranslations?: TranslationMap;
  // Free-form per-field configuration for extension-contributed field types
  // (e.g. a rating field's `{ min, max }`). Ignored by built-in types.
  config?: Record<string, unknown>;
  // Stamped `<extension key>` on fields contributed by an extension manifest
  // (see backend field_contributions). Such fields are re-synced from the
  // manifest on enable/update, so the admin UI shows their config/help
  // read-only ("Managed by <ext>") rather than offering edits that won't stick.
  ext?: string;
  // Transient, set by `GET /metamodel/types` (never stored): the extension
  // that contributed this field is not enabled or not licensed, so its values
  // are shown but cannot be changed — the backend refuses a change with 403
  // `extension_fields_locked`. Read it through `isWriteLockedField`.
  ext_locked?: boolean;
  // Transient, set by `GET /metamodel/types` (never stored): an ACTIVE
  // (installed, enabled) extension contributed this field, so a card-type save
  // cannot delete it and the editor offers no delete.
  ext_protected?: boolean;
  // Set on built-in relation attribute "dimensions" (e.g. usageType,
  // flowDirection): the field definition is locked, but its options can be
  // managed. Custom relation dimensions are fully editable.
  built_in?: boolean;
  // Transient, editor-only: marks a dimension that already existed when the
  // editor opened (so its key is locked). Stripped before persisting.
  _original?: boolean;
}

export interface SubtypeDef {
  key: string;
  label: string;
  translations?: TranslationMap;
  hidden_fields?: string[];
  /**
   * Mandatory relation sides this subtype does not need (#1296), as side keys
   * (`sideKey` in `lib/relationSort.ts`: a cross-type relation type's bare
   * key, `<key>__out` / `<key>__in` for a self-referencing one). An exempted
   * side neither blocks approval nor counts against data quality.
   */
  optional_relations?: string[];
  /**
   * The ArchiMate element this subtype is drawn as (an id of
   * `ARCHIMATE_ELEMENTS`, `lib/archimate.ts`). Absent or null = the card
   * type's `archimate_element`.
   */
  archimate_element?: string | null;
  // Stamped `<extension key>` on a subtype an extension manifest contributed.
  ext?: string;
  // Transient, set by `GET /metamodel/types` (never stored): an active
  // extension contributed this subtype, so it cannot be deleted here.
  ext_protected?: boolean;
}

export interface SectionDef {
  section: string;
  fields: FieldDef[];
  defaultExpanded?: boolean;
  columns?: 1 | 2;
  groups?: string[];
  translations?: TranslationMap;
  // "Hidden from filters" (Card Layout editor): the section's fields are not
  // shown in a filter block by default, but can still be added through "Add
  // filter" (`lib/fieldFilters.ts`). Absent = shown. Stored on the section
  // dict, never in `section_config`, which addresses custom sections by position.
  hideInFilters?: boolean;
  // Localized labels for subsection (group) headers, keyed by the raw group
  // name → { locale → label }. Display-only and ungated; any metamodel section
  // (core or extension) may supply it so group headers aren't English-only.
  groupTranslations?: Record<string, TranslationMap>;
  // Stamped `<extension key>` on a section an extension manifest contributed
  // (see backend field_contributions).
  ext?: string;
  // Transient, set by `GET /metamodel/types` (never stored): an ACTIVE
  // extension contributed this section, so the type editor cannot delete it.
  // A stamp alone (an uninstalled extension's leftover) does not protect.
  ext_protected?: boolean;
}

export interface StakeholderRoleDefinition {
  key: string;
  label: string;
  translations?: TranslationMap;
}

export interface SectionConfig {
  defaultExpanded?: boolean;
  hidden?: boolean;
  __order?: string[];
}

/** A built-in card attribute a card type can mark as mandatory (#1527),
 *  listed in `section_config.__required`. */
export type RequiredBuiltin = "description" | "lifecycle" | "subtype";

/** The reserved, non-section keys of a card type's `section_config`. They sit
 *  beside the per-section entries, so a reader casts the map to
 *  `Record<string, unknown> & SectionConfigReserved`, and a writer spreads the
 *  stored map so every reserved key is kept. */
export interface SectionConfigReserved {
  /** The order card detail renders the sections in (`buildSectionOrder`). */
  __order?: string[];
  /** The data-quality weights of the built-in factors. */
  __dataQuality?: DataQualityConfig;
  /** The built-in attributes a card of the type must have filled (#1527);
   *  absent = none. Read through `requiredBuiltinsOf`, which drops anything
   *  else an imported bundle may carry. */
  __required?: RequiredBuiltin[];
}

// Admin-tunable weights for the built-in data-quality contributors. Each
// defaults to 1 (counts); 0 excludes the contributor from the score.
export interface DataQualityConfig {
  description?: number;
  lifecycle?: number;
  relations?: number;
  tags?: number;
  stakeholders?: number;
}

export interface CardType {
  key: string;
  label: string;
  description?: string;
  icon: string;
  color: string;
  category?: string;
  has_hierarchy: boolean;
  has_successors: boolean;
  /** Whether editors may upload a per-card logo for cards of this type
   *  (discussion #1024). Governs upload and display, never the stored image. */
  allow_card_logo: boolean;
  subtypes?: SubtypeDef[];
  /** Vocabulary for labelling a parent→child link on a hierarchical type
   *  (discussion #1100). Same shape as a `single_select`'s options, so it gets
   *  colours, translations and the `OptionChip` renderer for free. Empty (or
   *  absent) means the feature renders nowhere for this type. */
  hierarchy_labels?: FieldOption[];
  fields_schema: SectionDef[];
  stakeholder_roles?: StakeholderRoleDefinition[];
  section_config?: Record<string, SectionConfig>;
  reference_config?: ReferenceConfig;
  /** Per-role overrides of the type-scoped inventory permissions
   *  (`{roleKey: {permission: allowed}}`) — admin-only, edited on the type
   *  drawer's Permissions tab (discussion #1068). */
  role_permissions?: Record<string, Record<string, boolean>>;
  built_in: boolean;
  is_hidden: boolean;
  sort_order: number;
  translations?: MetamodelTranslations;
  /** Seed default color for built-in types (null for custom types) — powers
   * the admin "reset to default color" affordance (discussion #740). */
  default_color?: string | null;
  /** The ArchiMate element cards of this type are drawn as (an id of
   *  `ARCHIMATE_ELEMENTS`, `lib/archimate.ts`); null = unmapped. A subtype may
   *  override it. Absent on a backend older than the ArchiMate mapping. */
  archimate_element?: string | null;
  /** Approval requirement (#1494): approving a card of this type needs every
   *  required field filled. Absent on a backend older than the setting. */
  approval_requires_fields?: boolean;
  /** Approval requirement (#1494): the data quality score, as displayed
   *  (rounded), a card must reach to be approved; null = no minimum. */
  approval_min_data_quality?: number | null;
  /** Read-only (#1527): keys of the type's required, non-archived stakeholder
   *  roles. Non-empty means a card of the type can be missing a role, so the
   *  card page asks the server which. Absent on an older backend. */
  required_stakeholder_roles?: string[];
}

/** What stands between a card and its approval (#1494): the backend's one
 *  definition, carried by `GET /cards/{id}/approval-readiness` and by the
 *  approve endpoint's 400. Every key is always present. */
export interface ApprovalBlockers {
  missing_relations: {
    key: string;
    label: string;
    side: "source" | "target";
    other_type_key: string;
  }[];
  missing_tag_groups: { id: string; name: string }[];
  /** Empty required fields, then (#1527) the type's mandatory built-in
   *  attributes still empty, then its required stakeholder roles nobody holds,
   *  told apart by `kind`. */
  missing_required_fields: MissingRequiredEntry[];
  /** Only when the displayed score is below the type's minimum. */
  data_quality: { score: number; minimum: number } | null;
}

/** One entry of an approval refusal's `missing_required_fields` (#1527).
 *  `kind` says what is missing: an empty required field (`key` its field key,
 *  `section` its section), an empty mandatory built-in attribute (`key`
 *  `description`, `lifecycle` or `subtype`), or a required stakeholder role
 *  nobody holds (`key` the role key; `label` and `translations` name it, so
 *  no role list is needed). `label` is the server's English label. Absent
 *  `kind` (an older backend) reads as a field. */
export interface MissingRequiredEntry {
  key: string;
  label: string;
  section?: string | null;
  kind?: "field" | "builtin" | "stakeholder_role";
  translations?: MetamodelTranslations | null;
}

/** A required stakeholder role nobody holds on a card (#1527), as the
 *  data-quality breakdown lists it. */
export interface DataQualityRequiredRole {
  key: string;
  label: string;
  translations?: MetamodelTranslations;
}

/** The two refusal codes of an approval (#1494). */
export type ApprovalBlockCode = "approval_blocked_mandatory_missing" | "approval_blocked_policy";

/** `GET /cards/{id}/approval-readiness`. */
export interface ApprovalReadiness {
  can_approve: boolean;
  code: ApprovalBlockCode | null;
  blockers: ApprovalBlockers;
}

/** One row of the card-type permission matrix (`GET /metamodel/types/{key}/permissions`).
 *  `inherited` is what the role grants landscape-wide; `overrides` is what this
 *  type stores. A permission missing from `overrides` inherits. */
export interface CardTypePermissionRole {
  key: string;
  label: string;
  color: string;
  is_system: boolean;
  /** Admin (`{"*": true}`) — never overridable, rendered locked. */
  is_wildcard: boolean;
  inherited: Record<string, boolean>;
  overrides: Record<string, boolean>;
}

export interface CardTypePermissionMatrix {
  /** The four overridable actions, in display order, with their registry descriptions. */
  actions: { key: string; description: string }[];
  roles: CardTypePermissionRole[];
}

/** Per-type human-readable card ID config (discussion #811). When enabled
 * (`mode: "auto"`) the system generates `{prefix}{number}`; the number is always
 * auto and the prefix is set by the admin. */
export interface ReferenceConfig {
  mode?: "off" | "auto";
  prefix?: string;
  start?: number;
  padding?: number;
}

export interface RelationType {
  key: string;
  label: string;
  reverse_label?: string;
  description?: string;
  source_type_key: string;
  target_type_key: string;
  cardinality: "1:1" | "1:n" | "n:m";
  attributes_schema: FieldDef[];
  built_in: boolean;
  is_hidden: boolean;
  sort_order: number;
  translations?: MetamodelTranslations;
  source_visible: boolean;
  source_mandatory: boolean;
  target_visible: boolean;
  target_mandatory: boolean;
  /**
   * Whether card detail offers the date editor (the clock) on relations of
   * this type. It governs ONLY the editor: dates a relation of any type
   * carries — from an import, the API or an integration — are shown and
   * counted regardless.
   */
  lifecycle_enabled?: boolean;
  /** The ArchiMate relationship relations of this type are drawn as (an id of
   *  `ARCHIMATE_RELATIONSHIPS`, `lib/archimate.ts`); null = unmapped. */
  archimate_relationship?: string | null;
  /** True when the ArchiMate source is this relation's TARGET (the
   *  relationship runs target → source). Not the diagram edge's `reversed`. */
  archimate_inverse?: boolean;
}

/**
 * How a diagram draws cards and relation lines: the house style, or ArchiMate
 * shapes and relationship lines. Stored per diagram (`data.notation`, read as
 * `"standard"` when absent).
 */
export type DiagramNotation = "standard" | "archimate";

export interface TagRef {
  id: string;
  name: string;
  color?: string;
  group_name?: string;
}

export interface StakeholderRef {
  id: string;
  user_id: string;
  user_display_name?: string;
  user_email?: string;
  role: string;
  role_label?: string;
}

/** Who maintains which lifecycle phases of a card (see `Card.lifecycle_maintained`). */
export interface LifecycleMaintained {
  ext: string;
  name: string;
  phases: string[];
}

export interface Card {
  id: string;
  type: string;
  subtype?: string;
  name: string;
  description?: string;
  parent_id?: string;
  /** Label on this card's link to its parent, from the type's
   *  `hierarchy_labels` vocabulary. Cleared by the server whenever the card
   *  loses its parent. */
  parent_label?: string | null;
  lifecycle?: Record<string, string>;
  /** Lifecycle phases an installed, licensed extension maintains on this card
   *  (`ext` its key, `name` its display name). Sent only while the lock is in
   *  effect; null or absent means every phase is editable by hand. A write that
   *  changes a listed phase is refused with 403 `lifecycle_maintained`. */
  lifecycle_maintained?: LifecycleMaintained | null;
  attributes?: Record<string, unknown>;
  status: string;
  approval_status: string;
  data_quality: number;
  external_id?: string;
  reference?: string | null;
  alias?: string;
  archived_at?: string;
  created_by?: string;
  updated_by?: string;
  created_at?: string;
  /** Channel behind the create / last change: web | mcp | api | ext | system (null = before tracking). */
  created_via?: string | null;
  updated_via?: string | null;
  /** Display names of created_by / updated_by — only on GET /cards/{id}. */
  created_by_name?: string | null;
  updated_by_name?: string | null;
  updated_at?: string;
  /** When this card's custom logo was last written, or null when it has none —
   *  or when its type has logos switched off, so no client-side rule is needed
   *  to fall back to the type icon. Doubles as the image URL's cache-buster. */
  logo_updated_at?: string | null;
  tags: TagRef[];
  stakeholders: StakeholderRef[];
}

/** Structured 409 detail raised on a sibling-name collision (card create /
 *  rename / re-parent). `message` carries the legacy English prose; the
 *  other fields let the UI link to the existing card (#927). */
export interface SiblingNameConflictDetail {
  code: "sibling_name_conflict";
  message: string;
  existing_card_id: string;
  existing_card_name: string;
  type_key: string;
}

export interface Calculation {
  id: string;
  name: string;
  description?: string;
  target_type_key: string;
  target_field_key: string;
  formula: string;
  is_active: boolean;
  execution_order: number;
  /** Treat an empty numeric field as 0 instead of failing. Opt-in per calculation. */
  blanks_as_zero?: boolean;
  /** Re-run once a day on every active card of the target type, for a formula
   *  that reads the date (TODAY()). Opt-in per calculation. */
  recalculate_daily?: boolean;
  /** Advisory: things the formula will do that are probably not intended, and
   *  that raise no error at runtime (e.g. a PLUCK key missing `attributes.`). */
  warnings?: string[];
  last_error?: string;
  last_run_at?: string;
  created_by?: string;
  created_at?: string;
  updated_at?: string;
}

export interface CalculationRunCardRef {
  id: string;
  name: string;
}

/** One distinct error message from a manual run, and the cards it was raised on.
 *  Grouped rather than one row per card: a wrong formula fails the same way on
 *  every card, so the count is what matters, not a repeated list. */
export interface CalculationRunFailureGroup {
  error: string;
  count: number;
  cards: CalculationRunCardRef[];
  /** More cards hit this error than `cards` lists. */
  cards_truncated: boolean;
}

export interface CalculationRunCalculation {
  calculation_id: string;
  name: string;
  target_field: string;
  succeeded: number;
  failed: number;
  failures: CalculationRunFailureGroup[];
}

/** Result of POST /calculations/recalculate/{type_key}. */
export interface CalculationRunReport {
  cards_processed: number;
  calculations_succeeded: number;
  calculations_failed: number;
  /** Only calculations that actually ran, in execution order. */
  calculations: CalculationRunCalculation[];
}

export interface EAPrinciple {
  id: string;
  /** Human-readable reference (`P-001`); what a spreadsheet re-import matches on first. */
  reference_number?: string | null;
  title: string;
  description?: string;
  rationale?: string;
  implications?: string;
  is_active: boolean;
  sort_order: number;
  catalogue_id?: string | null;
  created_at?: string;
  updated_at?: string;
}

export interface CataloguePrinciple {
  id: string;
  title: string;
  description: string | null;
  rationale: string | null;
  implications: string | null;
  existing_principle_id: string | null;
}

export interface PrinciplesCataloguePayload {
  catalogue_version: string | null;
  generated_at: string | null;
  principles: CataloguePrinciple[];
}

export interface PrinciplesImportResult {
  created: { catalogue_id: string; principle_id: string }[];
  skipped: { catalogue_id: string; principle_id: string; reason: string }[];
  catalogue_version: string | null;
}

export interface CalculatedFieldsMap {
  [typeKey: string]: string[];
}

export interface HierarchyNode {
  id: string;
  name: string;
  type: string;
  /** The node's subtype key; card detail groups the children by it (#1269). */
  subtype?: string | null;
  /** This node's OWN link label — the label on the edge from its parent down
   *  to it. On a `children` node that is the edge from the card under view; on
   *  an `ancestor` node it is the edge one level above that ancestor. */
  parent_label?: string | null;
}

export interface HierarchyData {
  ancestors: HierarchyNode[];
  children: HierarchyNode[];
  level: number;
  /** The label on THIS card's link to its own parent — what the Parent chip
   *  renders. Deliberately top-level rather than read off the last ancestor,
   *  whose own `parent_label` describes its link one level further up. */
  parent_label?: string | null;
}

export interface CardListResponse {
  items: Card[];
  total: number;
  page: number;
  page_size: number;
  /** `ids=` mode only: requested ids that exist but are hidden from the
   *  caller by a card-type View deny (as opposed to deleted). */
  withheld_ids?: string[];
}

export interface RelationRef {
  id: string;
  type: string;
  name: string;
  subtype?: string;
}

/**
 * The far end of a relation as the inventory grid indexes it: enough to
 * render the cell text *and* to open the card, which is why the id is kept.
 * Lives here rather than in InventoryPage so the filter sidebar can type its
 * prop without importing from the page that renders it.
 */
export interface RelatedCardRef {
  id: string;
  name: string;
  type: string;
}

export interface Relation {
  id: string;
  type: string;
  source_id: string;
  target_id: string;
  source?: RelationRef;
  target?: RelationRef;
  attributes?: Record<string, unknown>;
  description?: string;
  /**
   * The relation's own lifecycle — the five card phases (`plan`, `phaseIn`,
   * `active`, `phaseOut`, `endOfLife`) → `YYYY-MM-DD`. Empty or absent means
   * always in effect. See `lib/relationLifecycle.ts`.
   */
  lifecycle?: Record<string, string>;
  created_at?: string;
}

/**
 * Descendant relation roll-up (discussion #863) — cards related to this
 * card's descendants rather than to the card itself. Surfaced read-only in a
 * drawer behind the "+N in sub-items" chip on the Relations section; these
 * rows are deliberately absent from the inventory grid, matrix report and
 * exports, where they would double counts.
 */
export interface DescendantRelationSummaryEntry {
  relation_type_key: string;
  /** Which end of the type the card sits at; a self-referencing type rolls up twice. */
  direction: "outgoing" | "incoming";
  count: number;
}

export interface DescendantRelationVia {
  id: string;
  name: string;
  type: string;
}

export interface DescendantRelationRow {
  id: string;
  name: string;
  type: string;
  subtype?: string | null;
  lifecycle?: Record<string, string>;
  via: DescendantRelationVia[];
}

export interface DescendantRelationsResponse {
  rows: DescendantRelationRow[];
  total: number;
  /** Distinct sub-items across the whole result set, not just this page. */
  via_total: number;
}

/** One slot of a card's data-quality score (`GET /cards/{id}/data-quality`, #1334). */
export interface DataQualityFactor {
  kind: "field" | "description" | "lifecycle" | "relation" | "tag_group" | "stakeholders";
  /** Field key, relation type key, tag group id, or the bucket name. */
  key: string;
  weight: number;
  filled: boolean;
  /** The score the card would reach with this slot filled too; null once it counts. */
  score_if_filled: number | null;
  /** How many points filling this slot adds to the score; null once it counts. */
  gain: number | null;
  /** Field: the section it sits in. */
  section?: string | null;
  /** Relation: which end this card is on, and the other end's card type. */
  side?: "source" | "target" | null;
  other_type_key?: string | null;
  label?: string | null;
  /** Tag group: its name. */
  name?: string | null;
}

/**
 * Where the card side panel opens a card (UI SDK 1.37): a field, a built-in
 * section, or a relation group — the place a data-quality jump would land.
 * Plain data, so an extension page can pass it to `sdk.CardDetailSidePanel`.
 * When several are given, `field` wins, then `relation`, then `section`; one
 * that does not resolve on the card's type opens the card as usual.
 */
export interface CardPanelFocus {
  /** An attribute key of the card's type. */
  field?: string;
  section?: "description" | "lifecycle" | "tags" | "relations" | "hierarchy";
  /** A relation type key, and the end this card is on. Without `side` the
   * end is the one the card's type is on (`"source"` when it is on both); a
   * `side` given must be an end the card's type is on. */
  relation?: { type: string; side?: "source" | "target" };
}

/** Why a card scores what it scores, factor by factor (#1334). */
export interface DataQualityBreakdown {
  score: number;
  /** The weighted ratio before empty required fields pin the score at 0. */
  ungated_score: number;
  total_weight: number;
  filled_weight: number;
  /** Keys of the empty required fields holding the score at 0. */
  blocked_by_required: string[];
  /** The type's mandatory built-in attributes (#1527) still empty, also
   *  holding the score at 0; canonical order. Kept apart from
   *  `blocked_by_required`, since a custom field may be keyed `description`.
   *  Absent from a backend older than the setting: read it as `[]`. */
  blocked_by_required_builtins?: string[];
  /** The type's required stakeholder roles (#1527) nobody holds on the card,
   *  also holding the score at 0; the type's role order. Absent from an
   *  older backend: read it as `[]`. */
  blocked_by_required_roles?: DataQualityRequiredRole[];
  factors: DataQualityFactor[];
}

export interface Comment {
  id: string;
  card_id: string;
  user_id: string;
  user_display_name?: string;
  content: string;
  parent_id?: string;
  created_at?: string;
  /** Channel behind the create / last change: web | mcp | api | ext | system (null = before tracking). */
  created_via?: string | null;
  updated_via?: string | null;
  updated_at?: string;
  /** What the caller may do with this comment, decided by the server: its
   *  author, or anyone allowed to manage comments on the card, may delete it. */
  can?: { delete: boolean };
  replies: Comment[];
}

/** Computed provenance of a todo — which module produced it. Derived
 *  server-side from existing columns (see derive_origin in todo_service). */
export type TodoOrigin = "ppm" | "risk" | "adr" | "soaw" | "bpm" | "extension" | "manual";

export interface Todo {
  id: string;
  card_id?: string;
  card_name?: string;
  card_type?: string;
  description: string;
  status: string;
  link?: string;
  is_system?: boolean;
  assigned_to?: string;
  assignee_name?: string;
  created_by?: string;
  creator_name?: string;
  origin?: TodoOrigin;
  due_date?: string;
  created_at?: string;
  // Recurrence (card todos). series_id groups occurrences of one
  // recurring todo; recurrence_unit "none" means a plain one-shot todo.
  series_id?: string;
  recurrence_unit?: RecurrenceUnit;
  recurrence_interval?: number;
  lead_time_days?: number;
  // External-tracker mirror (extension todos bridge). Read-only over REST —
  // set only by vendor-signed extensions holding the core.todos.write grant.
  external_ref?: string;
  external_url?: string;
  external_source?: string;
}

export interface TagGroup {
  id: string;
  name: string;
  description?: string;
  mode: string;
  mandatory: boolean;
  restrict_to_types?: string[] | null;
  tags: Tag[];
}

export interface Tag {
  id: string;
  name: string;
  description?: string;
  color?: string;
  tag_group_id: string;
}

export interface BookmarkShareEntry {
  user_id: string;
  display_name?: string;
  email?: string;
  can_edit: boolean;
}

/**
 * A single column's persisted layout, mirroring the subset of AG Grid's
 * `ColumnState` we care about (order is the array position; width / pinning /
 * visibility are explicit). Stored on a saved view's `column_state` so the
 * inventory grid restores exactly how it looked when the view was saved.
 */
export interface ColumnLayoutItem {
  colId: string;
  width?: number;
  flex?: number | null;
  pinned?: "left" | "right" | boolean | null;
  hide?: boolean | null;
  sort?: "asc" | "desc" | null;
  sortIndex?: number | null;
}

export interface Bookmark {
  id: string;
  name: string;
  card_type?: string;
  filters?: Record<string, unknown>;
  columns?: string[];
  column_state?: ColumnLayoutItem[];
  column_filter_model?: Record<string, unknown>;
  sort?: Record<string, unknown>;
  is_default: boolean;
  visibility: "private" | "public" | "shared";
  odata_enabled: boolean;
  owner_id: string;
  owner_name?: string;
  is_owner: boolean;
  can_edit: boolean;
  shared_with?: BookmarkShareEntry[];
  odata_url?: string | null;
  created_at?: string;
  /** A query view's stacked query (a plain query, an `all_of` group or an
   *  `any_of` of groups), evaluated by the backend on every open. Written by
   *  the inventory's query builder and through the MCP server; its presence
   *  is what makes a view a query view. */
  query?: CardQuerySet | null;
  /** Channel the view was created / last changed through (`web`, `mcp`, …). */
  created_via?: string | null;
  updated_via?: string | null;
}

/** Per-node conditions of a `CardQuery` — metamodel keys, plus tag ids. */
export interface CardQueryWhere {
  /** Lifecycle phase keys (`plan` … `endOfLife`), or `none` for no lifecycle. */
  lifecycle_phase?: string[];
  subtype?: string[];
  approval_status?: string[];
  /** Data-quality bands (`complete` / `partial` / `minimal`, as `DATA_QUALITY_BANDS`). */
  data_quality_band?: string[];
  /** End-of-life statuses (`eol` / `approaching` / `supported` / `unknown`, as
   *  `EOL_STATUSES`), or `"__empty__"` for no EOL data recorded. Needs `eol.view`. */
  eol_status?: string[];
  /** Field key → option keys / `"true"` / `"false"` / text / `"__empty__"`. */
  attributes?: Record<string, string[]>;
  /** Tag ids: any tag of one tag group (OR), every group named (AND). */
  tags?: string[];
  /** Card ids of the node's own type (at most 50): the node is one of these. */
  cards?: string[];
  /** A picked card also covers its descendants (`parent_id`); needs `cards`. */
  include_descendants?: boolean;
}

/** One hop of a `CardQuery`: an EXISTS (or, with `negate`, NOT EXISTS) over a
 *  relation type to cards of `type` that satisfy `where`. `relation` is a
 *  relation type key, or `<key>__out` / `<key>__in` on a self-referencing type. */
export interface CardQueryHop {
  relation: string;
  type: string;
  where?: CardQueryWhere;
  negate?: boolean;
  related?: CardQueryHop[];
}

/** A server-evaluated multi-hop inventory condition (`GET /cards?query=`). */
export interface CardQuery {
  type: string;
  where?: CardQueryWhere;
  related?: CardQueryHop[];
}

/** Lines of one start type a card must ALL match (2+ lines). */
export interface CardQueryAll {
  all_of: CardQuery[];
}

/** Groups whose results are added (2+ groups); a group may be one line. */
export interface CardQueryAny {
  any_of: (CardQuery | CardQueryAll)[];
}

/**
 * What a query view holds: one query, an AND group of lines of one start
 * type, or an OR of such groups (possibly over several start types).
 */
export type CardQuerySet = CardQuery | CardQueryAll | CardQueryAny;

/** A card named in a matched-cards cell. */
export interface CardQueryMatchCard {
  id: string;
  name: string;
}

/** The cards at one step of a query that made one row match (at most 100). */
export interface CardQueryMatchCell {
  cards: CardQueryMatchCard[];
  /** More cards matched than the 100 listed. */
  more: boolean;
}

/** `POST /cards/query/matches`: the switched-on steps of the sent query, for the loaded rows. */
export interface CardQueryMatchesRequest {
  /** Exactly the query the card list was sent. */
  query: CardQuerySet;
  /** Node keys (`"<line>:<hop path>"`, see `matchNodes`), at most 12. */
  nodes: string[];
  /** Ids of the rows loaded in the grid, at most 10,000. */
  ids: string[];
}

/** Row id → node key → its cell; only non-empty cells are present. */
export interface CardQueryMatchesResponse {
  rows: Record<string, Record<string, CardQueryMatchCell>>;
}

/** The query view currently applied in the inventory. */
export interface ActiveQuery {
  viewId: string;
  name: string;
  query: CardQuerySet;
  createdVia?: string | null;
}

/** A query view being built or edited in the inventory's path strip. */
export interface QueryDraft {
  query: CardQuerySet;
  /** The saved view being edited, or null for a new one. */
  viewId: string | null;
}

export interface SavedReport {
  id: string;
  owner_id: string;
  owner_name?: string;
  name: string;
  description?: string;
  report_type: string;
  config: Record<string, unknown>;
  thumbnail?: string;
  visibility: "private" | "public" | "shared";
  shared_with: string[];
  shared_with_users?: { id: string; display_name: string; email: string }[];
  is_owner: boolean;
  created_at?: string;
  updated_at?: string;
}

export interface EventEntry {
  id: string;
  card_id?: string;
  card_name?: string | null;
  user_id?: string;
  user_display_name?: string;
  event_type: string;
  data?: Record<string, unknown>;
  created_at?: string;
}

export interface KpiTrend {
  current: number;
  previous: number | null;
  delta_abs: number | null;
  delta_pct: number | null;
}

export interface DashboardTrends {
  comparison_days: number;
  snapshot_available: boolean;
  snapshot_date: string | null;
  total_cards: KpiTrend;
  avg_data_quality: KpiTrend;
  approved_count: KpiTrend;
  broken_count: KpiTrend;
}

export interface DashboardData {
  total_cards: number;
  by_type: Record<string, number>;
  avg_data_quality: number;
  approval_statuses: Record<string, number>;
  data_quality_distribution: Record<string, number>;
  lifecycle_distribution: Record<string, number>;
  recent_events: EventEntry[];
  trends?: DashboardTrends;
}

// ---------------------------------------------------------------------------
// Editable homepage dashboards
// ---------------------------------------------------------------------------

/** Every widget type a dashboard may hold. Mirrors `WIDGET_TYPES` in
 *  `backend/app/services/dashboard_defaults.py` (pinned by `registry.test.ts`). */
export type WidgetType =
  | "kpi"
  | "chart"
  | "recent_activity"
  | "browse_by_type"
  | "needs_attention"
  | "my_favorites"
  | "my_saved_reports"
  | "my_roles"
  | "my_todos"
  | "my_pending_surveys"
  | "my_created"
  | "my_cards_activity"
  | "top_contributors"
  | "stakeholder_coverage"
  | "idle_users"
  | "approval_pipeline"
  | "system_activity"
  | "unassigned_todos"
  | "stakeholder_directory"
  | "quality_leaderboard"
  | "inventory_views";

/** How the Data quality leaderboard ranks people. */
export type LeaderboardRankBy = "average_quality" | "card_count";

/** One person on the Data quality leaderboard (`GET /dashboards/leaderboard`).
 *  The user is `{id, display_name}` only — the least-privilege payload. */
export interface QualityLeaderboardRow {
  /** Ties on the ranked figure share a rank (1, 2, 2, 4). */
  rank: number;
  user: { id: string; display_name: string };
  /** Distinct readable cards the person holds a counted role on. */
  cards: number;
  /** Average data quality of those cards, 0–100, one decimal. */
  average_quality: number;
}

export interface QualityLeaderboardResult {
  rows: QualityLeaderboardRow[];
  /** How many people reach `min_cards`, before `top` cuts the list. */
  total_people: number;
  rank_by: LeaderboardRankBy;
  min_cards: number;
  card_types: string[];
  roles: string[];
  counting_roles_only: boolean;
  top: number;
}

export interface WidgetLayout {
  x: number;
  y: number;
  w: number;
  h: number;
  minW?: number;
  minH?: number;
}

export interface DashboardWidget {
  id: string;
  type: WidgetType;
  title: string | null;
  config: Record<string, unknown>;
  layout: WidgetLayout;
}

export interface Dashboard {
  id: string;
  key: string;
  name: string;
  translations: Record<string, string>;
  description: string | null;
  icon: string | null;
  built_in: boolean;
  is_hidden: boolean;
  sort_order: number;
  widgets: DashboardWidget[];
  /** Present for managers only. `[]` means every role. */
  allowed_roles?: string[];
  can_manage: boolean;
}

/** `share` = the narrowed count as a percentage of the same query without its
 *  approval / lifecycle / flag filters (no `metric_field`). */
export type DashboardMetric = "count" | "sum" | "avg" | "share";

/** `type`, `subtype`, `approval_status`, `lifecycle_phase`,
 *  `data_quality_bucket`, `created_month`, `field:<key>`, `eol_coverage`,
 *  `stakeholders`, `phase_month:<phase>`, `related:<rt>[__out|__in]`, or —
 *  on a sankey side only — `card`. */
export type DashboardDimension = string;

export interface DashboardQuery {
  card_type?: string | null;
  group_by?: DashboardDimension | null;
  group_by_2?: DashboardDimension | null;
  metric?: DashboardMetric | null;
  metric_field?: string | null;
  approval_status?: string | null;
  lifecycle_phase?: string | null;
  subtype?: string | null;
  relation_type?: string | null;
  /** Comma-separated health / governance flags, canonical (sorted, unique):
   *  `orphaned`, `stale`, `with_stakeholders`, `without_stakeholders`,
   *  `eol_linked`, `eol_manual`, `eol_missing`, `related:<rt>`,
   *  `unrelated:<rt>`. */
  flags?: string | null;
}

export type DashboardChartKind =
  | "bar"
  | "column"
  | "line"
  | "pie"
  | "donut"
  | "gauge"
  | "heatmap"
  | "treemap"
  | "sankey"
  | "stacked_column"
  | "radar"
  | "stacked_bar"
  | "area"
  | "bubble"
  | "calendar"
  | "map";

export interface DashboardKeyRow {
  key: string;
  value: number;
}

export interface DashboardFlowRow {
  source: string;
  target: string;
  value: number;
}

export interface DashboardCellRow {
  x: string;
  y: string;
  value: number;
}

/** One card of a bubble chart (`GET /dashboards/points`): its X and Y
 *  measures, its size measure (null without one) and its colour key (null
 *  without a colour dimension). `card` is an id, named through `labels`. */
export interface DashboardPointRow {
  card: string;
  x: number;
  y: number;
  size: number | null;
  color: string | null;
}

/** One dot of a map chart (`GET /dashboards/places`): a place — a city, or a
 *  country's label point (`precision`) — and the cards whose location text
 *  lands there. `value` is the card count, or the summed size measure of
 *  the cards with nothing placed beneath them; `cards` names at most ten of
 *  the `count` cards. */
export interface DashboardPlaceRow {
  place: string;
  name: string;
  country: string;
  lat: number;
  lng: number;
  precision: "city" | "country";
  value: number;
  count: number;
  cards: { id: string; name: string }[];
}

export type DashboardQueryRow =
  | DashboardKeyRow
  | DashboardFlowRow
  | DashboardCellRow
  | DashboardPointRow
  | DashboardPlaceRow;

export interface DashboardQueryResult {
  dimension: DashboardDimension | null;
  dimension_2: DashboardDimension | null;
  rows: DashboardQueryRow[];
  total: number;
  /** Card names of the keys of a card-keyed dimension (`related:`, a sankey
   *  side on `card`), resolved through the caller's read scope. */
  labels?: Record<string, string>;
  /** Present when the metric sums or averages a cost field. */
  fiscal_year?: number;
  fiscal_year_start?: number;
  /** Present when a card-keyed result kept only its `top` largest cards:
   *  `cards` is how many more were folded into Other (a count or sum), or
   *  dropped (an average or share, where a merged Other would be wrong). */
  folded?: { top: number; cards: number };
}

/** `GET /dashboards/points`: one point per card the caller may read. */
export interface DashboardPointsResult {
  /** The colour dimension (`group_by_2`), or null. */
  dimension_2: DashboardDimension | null;
  points: DashboardPointRow[];
  /** Card names by id, resolved through the caller's read scope. */
  labels: Record<string, string>;
  /** Cards with both measures, before `top` kept the largest. */
  total: number;
  /** Present when only the `top` largest cards were kept: `cards` were left out. */
  folded?: { top: number; cards: number };
  fiscal_year?: number;
  fiscal_year_start?: number;
}

/** `GET /dashboards/places`: the readable cards of a map chart, one row per place. */
export interface DashboardPlacesResult {
  places: (Omit<DashboardPlaceRow, "place"> & { key: string })[];
  /** Cards whose location text names no known place: how many, and up to ten distinct texts. */
  unplaced: { count: number; samples: string[] };
  /** Cards with no location text at all. */
  no_location: number;
  /** Every card the query kept, placed or not. */
  total: number;
  fiscal_year?: number;
  fiscal_year_start?: number;
}

export interface DashboardKpiTrend {
  current?: number;
  previous: number | null;
  delta_abs: number | null;
  delta_pct: number | null;
  comparison_days: number;
  snapshot_date?: string | null;
}

export interface DashboardKpi {
  value: number;
  trend: DashboardKpiTrend | null;
  /** Count of the same query without its narrowing filters (count metric only). */
  base?: number;
  fiscal_year?: number;
  fiscal_year_start?: number;
}

export interface DashboardKpiHistory {
  points: { date: string; value: number }[];
}

// ---------------------------------------------------------------------------
// Notifications
// ---------------------------------------------------------------------------

export type NotificationType =
  | "todo_assigned"
  | "card_updated"
  | "comment_added"
  | "approval_status_changed"
  | "soaw_sign_requested"
  | "soaw_signed"
  | "survey_request"
  | "app_update_available"
  | "app_updated"
  | "extension_available"
  | "extension_update_available"
  | "extension_updated"
  | "extension_notice"
  // An installed extension may declare types of its own (`ext.<key>.<name>`,
  // backend SDK 1.11); keep the union open so the bell can carry them untouched.
  | (string & {});

export interface Notification {
  id: string;
  user_id: string;
  type: NotificationType;
  title: string;
  message: string;
  link?: string;
  is_read: boolean;
  data?: Record<string, unknown>;
  card_id?: string;
  actor_id?: string;
  actor_name?: string;
  created_at?: string;
}

export interface NotificationListResponse {
  items: Notification[];
  total: number;
  page: number;
  page_size: number;
}

/** Cached result of the daily "is there a newer release?" check. */
export interface UpdateStatus {
  current_version: string;
  latest_version: string | null;
  release_url: string | null;
  release_notes: string;
  checked_at: string | null;
  error: string | null;
  update_available: boolean;
  enabled: boolean;
}

/** Changelog for the versions this instance was last upgraded across. */
export interface WhatsNewResponse {
  version: string;
  from_version: string | null;
  notes: string;
}

/** Notes for one specific version — the one a notification announced.
 *
 *  `source` says where they came from: `changelog` is the copy bundled in the
 *  image (every installed version), `github` the cached body for a release not
 *  installed yet, `none` when neither can describe this version. */
export interface ReleaseNotesResponse {
  version: string;
  from_version: string | null;
  notes: string;
  source: "changelog" | "github" | "none";
  release_url: string | null;
  is_installed: boolean;
  current_version: string;
}

/** One row of the notification preferences dialog, as the server describes it. */
export interface NotificationTypeSpec {
  key: string;
  in_app_default: boolean;
  email_default: boolean;
  /** Never leaves the bell: the email switch renders off and disabled. */
  in_app_only: boolean;
  /** Always mails: the email switch renders on and disabled. */
  email_locked: boolean;
  /** Present on a row an extension declared: its label resolved server-side
   *  for the viewer's locale (core has no i18n key for it), and the owner. */
  label?: string;
  extension_key?: string;
}

/** A notification channel an installed extension currently delivers on. */
export interface NotificationChannelDescriptor {
  key: string;
  extension_key: string;
}

export interface NotificationPreferences {
  in_app: Record<string, boolean>;
  email: Record<string, boolean>;
  /** Per-extension-channel opt-ins, namespaced so a channel key can never
   *  collide with a core one. Always opt-in-off. */
  channels?: Record<string, Record<string, boolean>>;
  /** Channels the backend reports as live — the half that decides whether a
   *  column renders at all. */
  available_channels?: NotificationChannelDescriptor[];
  /** Rows to render. Server-owned, so the list can no longer drift from what
   *  the backend actually emits. */
  types?: NotificationTypeSpec[];
}

// ---------------------------------------------------------------------------
// Statement of Architecture Work (SoAW)
// ---------------------------------------------------------------------------

export interface SoAWDocumentInfo {
  prepared_by: string;
  reviewed_by: string;
  review_date: string;
}

export interface SoAWVersionEntry {
  version: string;
  date: string;
  revised_by: string;
  description: string;
}

export interface SoAWSectionData {
  content: string;
  hidden: boolean;
  table_data?: { columns: string[]; rows: string[][] };
  togaf_data?: Record<string, string>;
}

export interface SoAWSignatory {
  user_id: string;
  display_name: string;
  email?: string;
  status: "pending" | "signed" | "rejected";
  signed_at: string | null;
}

export interface SoAW {
  id: string;
  name: string;
  initiative_id: string | null;
  status: "draft" | "in_review" | "approved" | "signed";
  document_info: SoAWDocumentInfo;
  version_history: SoAWVersionEntry[];
  sections: Record<string, SoAWSectionData>;
  created_by?: string;
  created_at?: string;
  /** Channel behind the create / last change: web | mcp | api | ext | system (null = before tracking). */
  created_via?: string | null;
  updated_via?: string | null;
  updated_at?: string;
  revision_number: number;
  parent_id: string | null;
  signatories: SoAWSignatory[];
  signed_at: string | null;
  /** Exactly one revision per chain is current (the last signed one, else the first). */
  is_current?: boolean;
  /** True on a revision that a later signed revision of the chain supersedes. */
  is_earlier_revision?: boolean;
  /** On an earlier revision: the chain's current revision. */
  superseded_by?: SoAWRef | null;
  /** On the current revision: the unsigned revision being worked on after it. */
  open_revision?: (SoAWRef & { status: SoAW["status"] }) | null;
  /** `GET /soaw/{id}` only: the whole chain in order. */
  revisions?: SoAWRevision[];
  /** Detail only: unresolved discussion threads on this revision. */
  open_thread_count?: number;
  /** How the last review ended without a signature (null = none). */
  outcome?: ReviewOutcome | null;
}

/** A pointer to another revision of a SoAW chain. */
export interface SoAWRef {
  id: string;
  name: string;
  revision_number: number;
}

export interface SoAWRevision extends SoAWRef {
  status: SoAW["status"];
  signed_at?: string | null;
  /** The revision's review outcome kind, if any. */
  outcome?: ReviewOutcomeKind | null;
}

/**
 * How a review ended without a signature (fixed vocabulary, never configurable).
 * `changes_requested` returns an editable draft; `rejected` and `withdrawn`
 * close the document (locked until reopened). A document with an outcome is
 * always `status: "draft"`.
 */
export type ReviewOutcomeKind = "changes_requested" | "rejected" | "withdrawn";

/** The outcome stored on a decision or SoAW (`outcome` on detail and list rows). */
export interface ReviewOutcome {
  kind: ReviewOutcomeKind;
  at: string | null;
  /** `null` when the user is gone and no name was kept; `id` null when only the name was kept. */
  by: { id: string | null; display_name: string } | null;
  note: string | null;
}

// ---------------------------------------------------------------------------
// Architecture Decision Records
// ---------------------------------------------------------------------------

/**
 * Where a signed decision stands today, derived by the backend
 * (`services/decision_standing.py`); `null` on a decision that is not signed.
 */
export type DecisionStanding =
  | "scheduled"
  | "in_force"
  | "amended"
  | "superseded"
  | "revoked"
  | "expired";

/** A pointer to one decision revision. */
export interface DecisionRef {
  id: string;
  reference_number: string;
  revision_number: number;
  title: string;
}

export type DecisionLinkKind = "replaces" | "amends" | "revokes" | "relates" | "consolidates";

/** The other decision of a link: the exact revision linked, plus its chain's
 *  current revision when that is another one. */
export interface DecisionLinkDecision extends DecisionRef {
  status: ArchitectureDecision["status"];
  standing: DecisionStanding | null;
  current?: { id: string; reference_number: string; revision_number: number };
}

export interface DecisionLinkEntry {
  id: string | null;
  kind: DecisionLinkKind;
  note: string | null;
  /** The target of an outgoing link, the source of an incoming one. */
  decision: DecisionLinkDecision;
}

export interface DecisionLinks {
  outgoing: DecisionLinkEntry[];
  incoming: DecisionLinkEntry[];
}

/** A link as written on `POST /adr` / `PATCH /adr/{id}` (replace-set). */
export interface DecisionLinkInput {
  decision_id: string;
  kind: DecisionLinkKind;
  note?: string | null;
}

/** A decision maker or participant: a Turbo EA user, or a free-text name
 *  (`user_id` null). `display_name` is the stored name snapshot. */
export interface DecisionPerson {
  user_id: string | null;
  display_name: string;
}

/** A person as written on `POST /adr` / `PATCH /adr/{id}`. */
export type DecisionPersonInput = { user_id: string } | { name: string };

/** A signed change to the chain that has not taken effect yet. */
export interface DecisionUpcoming {
  kind: "revision" | "replaces" | "revokes";
  by: DecisionRef;
  effective_from: string | null;
}

/** A file attached to a decision (`GET /adr/{id}/files`, `files` on the detail). */
export interface DecisionFile {
  id: string;
  name: string;
  mime_type: string;
  size: number;
  created_at: string | null;
  created_by: { user_id: string; display_name: string | null } | null;
}

/** A free-draw diagram linked to a decision (a live link, not a copy). */
export interface AdrLinkedDiagram {
  id: string;
  name: string;
  /** The stored SVG (data URI or raw markup); `null` when none or too large. */
  thumbnail: string | null;
  updated_at: string | null;
}

export interface DecisionRevision extends DecisionRef {
  status: ArchitectureDecision["status"];
  standing: DecisionStanding | null;
  /** The revision's review outcome kind, if any. */
  outcome?: ReviewOutcomeKind | null;
}

export interface ArchitectureDecision {
  id: string;
  reference_number: string;
  title: string;
  status: "draft" | "in_review" | "signed";
  context: string | null;
  decision: string | null;
  consequences: string | null;
  alternatives_considered: string | null;
  related_decisions: string[];
  // Extension attributes bag — keys are namespaced `ext.*` (e.g. `ext.savings`).
  // Frozen once the ADR is signed; written by ADR panel extensions (SDK 1.3).
  attributes?: Record<string, unknown>;
  created_by: string | null;
  creator_name?: string | null;
  signatories: SoAWSignatory[];
  signed_at: string | null;
  revision_number: number;
  parent_id: string | null;
  linked_cards?: { id: string; name: string; type: string }[];
  created_at: string | null;
  /** Channel behind the create / last change: web | mcp | api | ext | system (null = before tracking). */
  created_via?: string | null;
  updated_via?: string | null;
  updated_at: string | null;
  /** `GET /adr?include_content=true` only: `related_decisions` as reference numbers. */
  related_references?: string[];
  /** `GET /adr?include_content=true` only: each hard link kind's targets as
   *  reference numbers (`relates` stays in `related_references`). */
  link_references?: Partial<Record<"replaces" | "amends" | "revokes" | "consolidates", string[]>>;
  // --- Decision register (derived by the backend; optional so older fixtures
  // and payloads still type-check) ---
  standing?: DecisionStanding | null;
  is_current?: boolean;
  is_earlier_revision?: boolean;
  /** On an earlier revision: the chain's current revision; on a replaced
   *  decision: the decision that replaced it. */
  superseded_by?: DecisionRef | null;
  revoked_by?: DecisionRef | null;
  amended_by?: DecisionRef[];
  /** On the current revision: the unsigned revision being drafted after it. */
  open_revision?: DecisionRef | null;
  upcoming?: DecisionUpcoming[];
  /** On an amending decision: the revision that consolidated its amendment. */
  consolidated_into?: DecisionRef | null;
  /** ISO dates (`YYYY-MM-DD`). */
  decided_on?: string | null;
  effective_from?: string | null;
  valid_until?: string | null;
  /** Set on a decision recorded as decided outside Turbo EA (no signatures). */
  recorded_at?: string | null;
  decision_makers?: DecisionPerson[];
  // --- `GET /adr/{id}` only ---
  links?: DecisionLinks;
  participants?: DecisionPerson[];
  revisions?: DecisionRevision[];
  change_summary?: string | null;
  recorded_by?: { user_id: string; display_name: string | null } | null;
  files?: DecisionFile[];
  /** Detail only: the free-draw diagrams linked to the decision, by name;
   *  `[]` for a reader without `diagrams.view`. */
  diagrams?: AdrLinkedDiagram[];
  /** Detail only: unresolved discussion threads on this revision. */
  open_thread_count?: number;
  /** How the last review ended without a signature (null = none). */
  outcome?: ReviewOutcome | null;
}

// ---------------------------------------------------------------------------
// Discussion and history of a decision or SoAW (the side panel and the History view)
// ---------------------------------------------------------------------------

/** What a discussion or a history belongs to. */
export type DocumentKind = "adr" | "soaw";

export interface DocumentOwner {
  kind: DocumentKind;
  id: string;
}

/** A person as the collaboration routes name one. */
export interface DocumentUserRef {
  id: string;
  display_name: string;
}

/** `rejection`: a review was rejected with this reason; `change_request`: a
 *  signatory asked for changes with this reason; `sign_note`: a signer's note. */
export type DocumentCommentKind = "comment" | "rejection" | "change_request" | "sign_note";

/** One comment, top-level or a reply (`GET /{adr|soaw}/{id}/comments`). */
export interface DocumentComment {
  id: string;
  kind: DocumentCommentKind;
  section: string | null;
  /** The revision the thread was started on: replies and resolves go there. */
  revision_id: string;
  revision_number: number;
  author: DocumentUserRef | null;
  /** The name kept when the author's account is gone. */
  author_name: string | null;
  /** HTML; `""` once deleted. */
  body: string;
  created_at: string;
  edited_at: string | null;
  deleted: boolean;
  resolved_at: string | null;
  resolved_by: DocumentUserRef | null;
  can: { edit: boolean; delete: boolean; resolve: boolean };
}

export interface DocumentThread extends DocumentComment {
  replies: DocumentComment[];
}

export interface DocumentDiscussion {
  can: { comment: boolean; moderate: boolean };
  /** Unresolved, undeleted threads of the path document only. */
  open_count: number;
  threads: DocumentThread[];
}

/** A POST / PATCH reply: the thread, and who a mention could not notify. */
export interface DocumentThreadWrite extends DocumentThread {
  unnotified_mentions?: DocumentUserRef[];
}

export type DocumentHistoryKind =
  | "created"
  | "baseline"
  | "save"
  | "restored"
  | "revised"
  | "sent_for_review"
  | "signature"
  | "signed"
  | "changes_requested"
  | "rejected"
  | "withdrawn"
  | "reopened"
  | "recalled"
  | "recorded";

/** One timeline row (`GET /{adr|soaw}/{id}/history`). */
export interface DocumentHistoryEntry {
  id: string;
  kind: DocumentHistoryKind;
  actor: DocumentUserRef | null;
  actor_name: string | null;
  /** A rejection's reason, a signing note, or (on `restored`) the source entry's id. */
  note: string | null;
  created_at: string;
  /** A saved version that can be viewed and compared. */
  has_content: boolean;
  /** On a `restored` row: the version it brought back (null once that is gone). */
  restored_from?: { id: string; kind: DocumentHistoryKind; created_at: string } | null;
}

export interface DocumentHistoryPage {
  can_view_versions: boolean;
  can_restore: boolean;
  total: number;
  entries: DocumentHistoryEntry[];
}

/** A person in a saved decision version. */
export interface VersionPerson {
  user_id: string | null;
  display_name: string;
}

/** What a saved decision version holds (HTML with mentions resolved for the reader). */
export interface DecisionVersionContent {
  title: string;
  context: string | null;
  decision: string | null;
  consequences: string | null;
  alternatives_considered: string | null;
  decided_on: string | null;
  effective_from: string | null;
  valid_until: string | null;
  change_summary: string | null;
  decision_makers: VersionPerson[] | null;
  participants: VersionPerson[] | null;
}

/** A SoAW section as a version stores it (custom sections carry their title). */
export type SoawVersionSection = SoAWSectionData & { title?: string; insertAfter?: string };

/** What a saved SoAW version holds. */
export interface SoawVersionContent {
  name: string;
  document_info: SoAWDocumentInfo | null;
  version_history: SoAWVersionEntry[] | null;
  sections: Record<string, SoawVersionSection> | null;
}

/** `GET /{adr|soaw}/{id}/history/{entry_id}`. */
export interface DocumentVersion {
  entry: DocumentHistoryEntry;
  content: DecisionVersionContent | SoawVersionContent;
}

/** `GET /mentions/cards/{id}` and `/mentions/decisions/{id}`. */
export interface MentionedIn {
  decisions: {
    id: string;
    reference_number: string;
    revision_number: number;
    title: string;
    status: ArchitectureDecision["status"];
    standing: DecisionStanding | null;
    via: "text" | "comment";
  }[];
  soaws: {
    id: string;
    name: string;
    revision_number: number;
    status: SoAW["status"];
    via?: "text" | "comment";
  }[];
}

/** A URL attached to a card (`GET /cards/{id}/documents`). */
export interface DocumentLink {
  id: string;
  card_id: string;
  name: string;
  url: string | null;
  type: string;
  created_by: string | null;
  creator_name: string | null;
  created_at: string | null;
}

export interface FileAttachment {
  id: string;
  card_id: string;
  name: string;
  mime_type: string;
  size: number;
  category: string | null;
  created_by: string | null;
  creator_name?: string | null;
  created_at: string | null;
}

// ---------------------------------------------------------------------------
// Repository-wide resources (Admin → Settings → Resources)
//
// The union of the two card-owned resource kinds: `file` rows come from
// `file_attachments`, `link` rows from `documents`. Served by `GET /resources`.
// ---------------------------------------------------------------------------

export type ResourceKind = "file" | "link";

export interface RepositoryResource {
  id: string;
  kind: ResourceKind;
  card_id: string;
  card_name: string;
  card_type: string;
  card_archived: boolean;
  name: string;
  /** File category (files) or link type (links) — both are `resource_types` keys. */
  category: string | null;
  /** Files only. */
  mime_type: string | null;
  /** Files only, in bytes. */
  size: number | null;
  /** Links only. */
  url: string | null;
  created_by: string | null;
  creator_name: string | null;
  created_at: string | null;
}

export interface ResourceListPage {
  items: RepositoryResource[];
  total: number;
  page: number;
  page_size: number;
}

export interface ResourceBucket {
  key: string | null;
  count: number;
  bytes: number;
}

export interface ResourceCardTypeBucket {
  key: string;
  file_count: number;
  link_count: number;
  bytes: number;
}

export interface ResourceLargestFile {
  id: string;
  name: string;
  size: number;
  card_id: string;
  card_name: string;
}

export interface ResourceStats {
  file_count: number;
  link_count: number;
  total_bytes: number;
  card_count: number;
  by_category: ResourceBucket[];
  by_link_type: ResourceBucket[];
  by_card_type: ResourceCardTypeBucket[];
  largest_files: ResourceLargestFile[];
}

export interface ResourceBulkDeleteResult {
  deleted: number;
  skipped: { id: string; kind: ResourceKind; reason: string }[];
}

// ---------------------------------------------------------------------------
// Surveys
// ---------------------------------------------------------------------------

/** A person listed by a survey stakeholder-role field. */
export interface SurveyPersonRef {
  id: string;
  display_name: string;
}

export interface SurveyField {
  key: string;
  section: string;
  label: string;
  type: string;
  options?: { key: string; label: string; color?: string; translations?: TranslationMap }[];
  action: "maintain" | "confirm";
  translations?: TranslationMap;
  section_translations?: TranslationMap;
  // Per-field settings for custom (ext.*) field types + collapsible help text,
  // enriched from the live metamodel by the response-form endpoint so the survey
  // form can render the same rating widget / guidance as the card detail.
  config?: Record<string, unknown>;
  help?: string;
  helpTranslations?: TranslationMap;
  // What the field surveys. Absent (or "attribute") = a card attribute.
  // "relation": a relationship; the value is a list of SurveyRelationRef.
  // "lifecycle": one lifecycle phase date (`phase`); the value is an ISO date.
  // "stakeholder": the people holding one stakeholder role (`role`); the value
  // is a list of SurveyPersonRef.
  kind?: "attribute" | "relation" | "lifecycle" | "stakeholder";
  relation_type_key?: string;
  direction?: "outgoing" | "incoming";
  related_type_key?: string;
  phase?: "plan" | "phaseIn" | "active" | "phaseOut" | "endOfLife";
  role?: string;
}

/** Unit of a survey staleness window. Days and months only — weeks add
 *  nothing over days, and years are just months. Mirrors STALENESS_UNITS in
 *  backend/app/services/card_flags.py. */
export type StalenessUnit = "days" | "months";

/** "Not updated in the last N days/months". Stored relative rather than as a
 *  resolved date, so a survey re-sent later re-reads the landscape as it is
 *  then rather than as it was when the survey was authored. */
export interface StalenessWindow {
  value: number;
  unit: StalenessUnit;
}

export interface SurveyTargetFilters {
  /** The related CARD type the picked `related_ids` belong to. */
  related_type?: string;
  /** Narrow the target to ONE relationship. Several relation types may connect
   *  the same pair of card types, so "owned by Acme" is a different target set
   *  from "used by Acme". Absent = related through any of them, which is what
   *  every survey written before this field means. */
  relation_type_key?: string;
  related_ids?: string[];
  card_ids?: string[];
  tag_ids?: string[];
  attribute_filters?: { key: string; op: string; value: string }[];
  not_updated_for?: StalenessWindow;
}

export interface Survey {
  id: string;
  name: string;
  description: string;
  message: string;
  status: "draft" | "active" | "closed";
  target_type_key: string;
  target_filters: SurveyTargetFilters;
  target_roles: string[];
  fields: SurveyField[];
  created_by?: string;
  creator_name?: string;
  sent_at?: string;
  closed_at?: string;
  created_at?: string;
  updated_at?: string;
  total_responses?: number;
  completed_responses?: number;
  applied_responses?: number;
}

/** What `POST /surveys/{id}/apply` reports. `skipped` lists, per applied
 *  response, the lifecycle answers left out because an installed extension
 *  sets those dates automatically (the rest of the response was applied). */
export interface SurveyApplyResult {
  applied: number;
  errors: { response_id: string; error: string }[];
  skipped?: { response_id: string; card_id: string; phases: string[] }[];
}

export interface SurveyResponseDetail {
  id: string;
  survey_id: string;
  card_id: string;
  card_name?: string;
  card_type?: string;
  user_id: string;
  user_display_name?: string;
  user_email?: string;
  status: "pending" | "completed";
  responses: Record<string, { current_value: unknown; new_value: unknown; confirmed: boolean }>;
  applied: boolean;
  responded_at?: string;
  applied_at?: string;
  created_at?: string;
}

export interface SurveyPreviewTarget {
  card_id: string;
  card_name: string;
  card_type: string;
  /** One entry per user, carrying every targeted role they hold on this card
   *  (sorted server-side). Role **keys** — resolve them for display. */
  users: { user_id: string; display_name: string; email: string; roles: string[] }[];
}

export interface SurveyPreviewResult {
  /** Cards that will actually be surveyed — matched the filters AND have a
   *  stakeholder in one of the target roles. A subset of `total_matched`. */
  total_cards: number;
  /** Cards the filters matched, recipient or not. */
  total_matched: number;
  /** Distinct people across every target card. */
  total_users: number;
  /** Survey requests `send` will create — one per (card, user), so a person on
   *  several cards counts once in `total_users` and once per card here. */
  total_requests: number;
  targets: SurveyPreviewTarget[];
}

/** What deleting a survey takes with it (`GET /surveys/{id}/delete-impact`). */
export interface SurveyDeleteImpact {
  status: Survey["status"];
  requests: number;
  pending: number;
  answered: number;
  applied: number;
}

export interface MySurveyItem {
  survey_id: string;
  survey_name: string;
  survey_message: string;
  survey_status: string;
  target_type_key: string;
  pending_count: number;
  items: { response_id: string; card_id: string; card_name: string }[];
}

export interface SurveyRespondForm {
  response_id: string;
  response_status: string;
  survey: { id: string; name: string; message: string };
  card: {
    id: string;
    name: string;
    type: string;
    subtype?: string;
    type_translations?: MetamodelTranslations;
    subtype_translations?: TranslationMap;
    /** Whether the respondent may open the card (server-computed: a
     *  stakeholder's per-card view grant is not visible to the route table). */
    can_view?: boolean;
    /** Every phase the card holds, surveyed or not, so a proposed date can be
     *  checked for order against phases the survey did not ask about. */
    lifecycle?: Record<string, string | null>;
  };
  fields: (SurveyField & { current_value: unknown })[];
  existing_responses: Record<string, { current_value: unknown; new_value: unknown; confirmed: boolean }>;
}

export interface BadgeCounts {
  open_todos: number;
  pending_surveys: number;
}

// ---------------------------------------------------------------------------
// End of Life (endoflife.date)
// ---------------------------------------------------------------------------

export interface EolProduct {
  /** endoflife.date slug, or `custom:<key>` for a custom EOL product. */
  name: string;
  /** Display name of a custom product (endoflife.date products carry none). */
  title?: string | null;
  custom?: boolean;
}

export interface EolCycle {
  cycle: string;
  releaseDate?: string | null;
  eol?: string | boolean | null;
  latest?: string | null;
  latestReleaseDate?: string | null;
  lts?: string | boolean | null;
  support?: string | boolean | null;
  discontinued?: string | boolean | null;
  codename?: string | null;
  link?: string | null;
  /** A custom product's title; endoflife.date cycles carry none. */
  title?: string | null;
}

/**
 * The resolved end-of-life picture for one card, from
 * `GET /eol/card-status`. Cards carrying no EOL data at all are absent from
 * that response rather than present with a null status.
 */
export interface EolCardStatus {
  status: "eol" | "approaching" | "supported" | "unknown";
  /** `custom` — linked to one of the organisation's custom EOL products. */
  source: "api" | "custom" | "manual";
  eol_product?: string | null;
  /** A custom product's title; null for endoflife.date links. */
  eol_product_title?: string | null;
  eol_cycle?: string | null;
  /** ISO date, or null when upstream reports only a boolean. */
  eol_date?: string | null;
  support_date?: string | null;
  latest?: string | null;
}

export interface EolCardStatusResponse {
  items: Record<string, EolCardStatus>;
}

export interface EolProductMatch {
  name: string;
  score: number;
  title?: string | null;
  custom?: boolean;
}

export interface MassEolCandidate {
  card_id: string;
  card_name: string;
  card_type: string;
  eol_product: string;
  score: number;
  title?: string | null;
  custom?: boolean;
}

/** An EOL / end-of-support value: a date, `true` (ended), `false` (no end announced). */
export type EolMilestone = string | boolean | null;

/** One release cycle of a custom EOL product (`GET /eol/custom-products`). */
export interface EolCustomCycle {
  id: string;
  cycle: string;
  releaseDate: string | null;
  support: EolMilestone;
  eol: EolMilestone;
  latest: string | null;
  latestReleaseDate: string | null;
  sort_order: number;
  /** Cards the caller can see that link this cycle. */
  linked_cards: number;
  updated_at: string | null;
}

/** endoflife.date's product categories (the file's `category` field). */
export type EolDateCategory =
  | "app"
  | "database"
  | "device"
  | "framework"
  | "lang"
  | "os"
  | "server-app"
  | "service"
  | "standard";

/** A product the organisation tracks end-of-life dates for itself. */
export interface EolCustomProduct {
  id: string;
  key: string;
  /** What a card stores in `attributes.eol_product`: `custom:<key>`. */
  product: string;
  title: string;
  description: string | null;
  link: string | null;
  /** What the endoflife.date proposal file needs beyond the cycles. */
  eol_category: EolDateCategory | null;
  release_policy_note: string | null;
  linked_cards: number;
  cycles: EolCustomCycle[];
  updated_at: string | null;
}

/** The writable fields of a cycle, as sent on create / patch. */
export interface EolCustomCycleInput {
  cycle: string;
  releaseDate?: string | null;
  support?: EolMilestone;
  /** Required on endoflife.date: a date, `false` (none announced) or `true`. */
  eol: EolMilestone;
  latest?: string | null;
  latestReleaseDate?: string | null;
}

export interface MassEolResult {
  card_id: string;
  card_name: string;
  card_type: string;
  current_eol_product?: string | null;
  /** The current link's title when it is a custom product. */
  current_title?: string | null;
  current_eol_cycle?: string | null;
  candidates: MassEolCandidate[];
}

export interface DiagramSummary {
  id: string;
  name: string;
  description?: string;
  card_ids: string[];
  group_ids?: string[];
  thumbnail?: string;
  card_count: number;
  created_by?: string | null;
  created_by_name?: string | null;
  is_favorite?: boolean;
  created_at?: string;
  /** Channel behind the create / last change: web | mcp | api | ext | system (null = before tracking). */
  created_via?: string | null;
  updated_via?: string | null;
  updated_at?: string;
}

/** What made a diagram version: a save, a restore, or the canvas as it was before version history. */
export type DiagramVersionKind = "save" | "restore" | "baseline";

/** One saved state of a free-draw diagram, as `GET /diagrams/{id}/versions` lists it. */
export interface DiagramVersionSummary {
  id: string;
  version_no: number;
  kind: DiagramVersionKind;
  /** The version a restore came from. */
  restored_from: number | null;
  created_at: string | null;
  /** Null for the baseline, and when the saver's account is gone. */
  saved_by: { id: string; display_name: string | null } | null;
  /** Channel: web | mcp | api | ext | system. */
  saved_via: string | null;
  page_count: number;
  xml_chars: number;
  /** True for the newest version: the canvas the diagram holds now. */
  is_current: boolean;
}

/** One version with its content, as `GET /diagrams/{id}/versions/{versionId}` returns it. */
export interface DiagramVersionDetail extends DiagramVersionSummary {
  data: { xml?: string; [key: string]: unknown };
}

/** What `POST /diagrams/{id}/versions/{versionId}/restore` answers. */
export interface DiagramRestoreResult {
  id: string;
  name: string;
  card_ids: string[];
  created_via?: string | null;
  updated_via?: string | null;
  /** The number of the version the restore was recorded as. */
  version_no: number;
}

export interface DiagramGroup {
  id: string;
  name: string;
  color?: string | null;
  sort_order: number;
  diagram_count: number;
  created_at?: string;
  updated_at?: string;
}

// ---------------------------------------------------------------------------
// Web Portals
// ---------------------------------------------------------------------------

export type PortalAccessMode = "public" | "sso";

/** Which board a portal publishes: the card grid, the PPM portfolio, or the Process House. */
export type PortalView = "cards" | "ppm_portfolio" | "process_navigator";

/**
 * The visitor filter settings of a card-list portal's `card_config` (#1425),
 * in the toggle-key vocabulary: `subtype`, `tags`, `field:<key>`, `rel:<key>`.
 * `visitor_filters` absent = the computed default (`defaultVisitorFilters`);
 * `visitor_can_add_filters` absent = true (stored only when false).
 */
export interface PortalVisitorFilterConfig {
  visitor_filters?: string[];
  visitor_can_add_filters?: boolean;
}

/** What a visitor may filter on, as the server resolved it (`GET /web-portals/public/{slug}`). */
export interface PortalVisitorFilters {
  /** The filters the bar shows. */
  shown: string[];
  /** Every filter the cards route applies: `shown` when adding is off. */
  allowed: string[];
  /** Whether the visitor may add fields through "Add filter". */
  can_add: boolean;
}

export interface WebPortal {
  id: string;
  name: string;
  slug: string;
  description?: string;
  card_type: string;
  filters?: Record<string, unknown>;
  display_fields?: string[];
  card_config?: Record<string, unknown> & PortalVisitorFilterConfig;
  is_published: boolean;
  view?: PortalView;
  access_mode: PortalAccessMode;
  allowed_email_domains?: string[] | null;
  /**
   * How many roles the stored stakeholder preset names (0 without one). The
   * preset itself (`filters.card_filters.stakeholderFilters`) is returned only
   * to an admin who may see who is assigned to the portal's card type.
   */
  stakeholder_preset_roles?: number;
  created_by?: string;
  created_at?: string;
  updated_at?: string;
}

// Always-public gate metadata returned by GET /web-portals/public/{slug}/gate.
// Carries only the access mode + (for SSO) the config needed to start the IdP
// redirect — never the portal's data.
export interface PortalGate {
  access_mode: PortalAccessMode;
  name: string;
  sso?: {
    provider?: string;
    provider_name?: string;
    client_id?: string;
    authorization_endpoint?: string;
    scopes?: string;
    extra_auth_params?: Record<string, string>;
  };
}

export interface PortalTypeInfo {
  key: string;
  label: string;
  icon: string;
  color: string;
  fields_schema: SectionDef[];
  subtypes?: SubtypeDef[];
  translations?: MetamodelTranslations;
}

export interface PortalRelationType {
  key: string;
  label: string;
  reverse_label?: string;
  source_type_key: string;
  target_type_key: string;
  other_type_key: string;
  other_type_label: string;
  translations?: MetamodelTranslations;
}

export interface PortalTagGroup {
  id: string;
  name: string;
  tags: { id: string; name: string; color?: string }[];
}

export interface PublicPortal {
  id: string;
  name: string;
  slug: string;
  description?: string;
  card_type: string;
  // Optional so a payload from an older backend still resolves to "cards".
  view?: PortalView;
  filters?: Record<string, unknown>;
  display_fields?: string[];
  card_config?: Record<string, unknown>;
  type_info: PortalTypeInfo | null;
  relation_types: PortalRelationType[];
  tag_groups: PortalTagGroup[];
  /** Absent from an older backend (a cached response): the viewer falls back to its old bar. */
  visitor_filters?: PortalVisitorFilters;
  /**
   * The card type's stakeholder roles, present only while the portal shows
   * stakeholders: the labels its tiles and detail panel name a role by.
   */
  stakeholder_roles?: PortalStakeholderRole[];
  /**
   * Display names a visitor may pick, per role key — only when the admin
   * ticked the Stakeholders visitor filter. Names only, never an id.
   */
  stakeholder_options?: Record<string, string[]>;
}

/** A stakeholder role as a public portal publishes it. */
export interface PortalStakeholderRole {
  key: string;
  label: string;
  translations?: MetamodelTranslations;
}

/**
 * A named thing a portal references by an opaque, per-response token.
 *
 * Used for Organizations, which the published Process House filters on
 * client-side within one payload — so no real card id is published for them.
 */
export interface PortalRef {
  token: string;
  name: string;
}

/** One node of the published Process House. */
export interface PortalProcess {
  id: string;
  name: string;
  subtype?: string;
  parent_id?: string | null;
  description?: string | null;
  lifecycle?: Record<string, string>;
  /** Only the four colour-overlay keys and `sortOrder` — never a custom field. */
  attributes?: Record<string, unknown>;
  org_tokens?: string[];
  /** Whether a *published* BPMN version exists. Drafts are never published. */
  has_flow?: boolean;
  step_count?: number;
}

export interface PortalProcessMap {
  row_order: string[];
  organizations: PortalRef[];
  items: PortalProcess[];
}

/** One step of a published BPMN flow, as a portal serves it. */
export interface PortalProcessStep {
  bpmn_element_id: string;
  element_type: string;
  name?: string;
  documentation?: string;
  lane_name?: string;
  is_automated: boolean;
  sequence_order: number;
  /** Event sub-type (`message`, `timer`, …) and the Message / Signal / Error name it refers to. */
  event_definition_type?: string | null;
  definition_name?: string | null;
  /** Populated only when the portal enables `show_element_links`. Names, never ids. */
  application_name?: string | null;
  data_object_name?: string | null;
  it_component_name?: string | null;
  /** The process a call activity invokes — a name only, like the others. */
  called_process_name?: string | null;
  organizations?: PortalRef[];
  /** Organizations inherited from the nearest linked pool or lane, with that
   *  container's name. `show_element_links` only; names behind tokens. */
  inherited_organizations?: (PortalRef & { from_name?: string | null })[];
}

/** A pool (`participant`) or lane of a published flow — never in `steps`. */
export interface PortalProcessLane {
  bpmn_element_id: string;
  element_type: string;
  name?: string | null;
  /** `show_element_links` only. Names, never ids. */
  organizations?: PortalRef[];
}

export interface PortalProcessFlow {
  revision?: number | null;
  published_at?: string | null;
  bpmn_xml?: string | null;
  svg_thumbnail?: string | null;
  steps: PortalProcessStep[];
  /** Pools and lanes (added in 2.229.0; absent from an older backend). */
  lanes?: PortalProcessLane[];
}

export interface PortalCard {
  id: string;
  name: string;
  type: string;
  subtype?: string;
  description?: string;
  lifecycle?: Record<string, string>;
  attributes?: Record<string, unknown>;
  approval_status: string;
  data_quality: number;
  tags: { id: string; name: string; color?: string; group_name?: string }[];
  relations: {
    type: string;
    related_id: string;
    related_name: string;
    related_type: string;
    direction: string;
  }[];
  stakeholders: {
    role: string;
    display_name: string;
  }[];
  updated_at?: string;
  /** Present only when the portal's card type allows logos — the image itself
   *  comes from the unauthenticated /cards/{id}/logo route, so an anonymous
   *  visitor renders it with no token. */
  logo_updated_at?: string | null;
}

export interface PortalCardListResponse {
  items: PortalCard[];
  total: number;
  page: number;
  page_size: number;
}

// ---------------------------------------------------------------------------
// BPM — BPMN 2.0 Diagrams, Process Elements, Assessments
// ---------------------------------------------------------------------------

export interface ProcessElement {
  id: string;
  process_id: string;
  bpmn_element_id: string;
  element_type: string;
  name?: string;
  documentation?: string;
  lane_name?: string;
  is_automated: boolean;
  sequence_order: number;
  /** Event sub-type (`message`, `timer`, `signal`, `error`, …); null on plain events and non-events. */
  event_definition_type?: string | null;
  /** Name of the Message / Signal / Error the element refers to (also on send/receive tasks). */
  definition_name?: string | null;
  application_id?: string;
  application_name?: string;
  data_object_id?: string;
  data_object_name?: string;
  it_component_id?: string;
  it_component_name?: string;
  /** The step's raw process reference from the XML (parser-derived): a call
   *  activity's `calledElement`, else `turboea:processRef`. A card uuid
   *  resolves into `business_process_id`; anything else is a foreign reference
   *  from another tool, shown as a hint until the process is picked. */
  called_element?: string | null;
  /** The Business Process the step links to — every step but a data artefact. */
  business_process_id?: string | null;
  business_process_name?: string | null;
  /** M:N — a step can be linked to several Organization cards. On a pool or
   *  lane row these are the organisations its steps inherit. */
  organizations?: { id: string; name: string }[];
  /** BPMN id of the lane (or pool) that directly contains the element. */
  lane_element_id?: string | null;
  /** Organizations of the nearest linked lane → parent lane → pool; `[]` on
   *  pools, lanes, artefacts and a step with no linked container. */
  inherited_organizations?: InheritedOrganization[];
  custom_fields?: Record<string, unknown>;
}

/** An Organization a step inherits from the pool or lane it sits in. */
export interface InheritedOrganization {
  id: string;
  name: string;
  /** BPMN id of the pool or lane the organisation was inherited from. */
  from_element_id: string;
  from_type: "lane" | "participant";
  from_name: string | null;
}

/** As much of an {@link InheritedOrganization} as every host carries: the
 *  in-app payloads carry all of it, a portal publishes names only (no ids, no
 *  container type). What the shared chips and "inherited from …" text read. */
export type InheritedOrgLike = Pick<InheritedOrganization, "name"> &
  Partial<Pick<InheritedOrganization, "id">> & {
    from_name?: InheritedOrganization["from_name"];
    from_type?: InheritedOrganization["from_type"] | null;
  };

/** A message flow between two pools of a process's BPMN diagram. */
export interface ProcessMessageFlow {
  id: string;
  process_id: string;
  bpmn_element_id: string;
  name?: string | null;
  source_ref: string;
  target_ref: string;
  source_name?: string | null;
  target_name?: string | null;
  sequence_order: number;
  /** The Interface card the exchange realises — informative, no relation is derived. */
  interface_id?: string | null;
  interface_name?: string | null;
}

export interface ProcessAssessment {
  id: string;
  process_id: string;
  assessor_id: string;
  assessor_name?: string;
  assessment_date: string;
  overall_score: number;
  efficiency: number;
  effectiveness: number;
  compliance: number;
  automation: number;
  notes?: string;
  action_items?: { title: string; description: string; due_date: string; status: string }[];
  created_at?: string;
}

export interface BpmDashboardData {
  total_processes: number;
  by_process_type: Record<string, number>;
  by_maturity: Record<string, number>;
  by_automation: Record<string, number>;
  by_risk: Record<string, number>;
  top_risk_processes: { id: string; name: string; risk: string; maturity: string }[];
  diagram_coverage: { with_diagram: number; total: number; percentage: number };
}

export interface BpmnTemplate {
  key: string;
  name: string;
  description: string;
  category: string;
  bpmn_xml?: string;
}

// ---------------------------------------------------------------------------
// Process Flow Versions (draft / published / archived workflow)
// ---------------------------------------------------------------------------

export interface ProcessFlowVersion {
  id: string;
  process_id: string;
  status: "draft" | "pending" | "published" | "archived" | "withdrawn";
  revision: number;
  bpmn_xml?: string;
  svg_thumbnail?: string;
  created_by?: string;
  created_by_name?: string;
  created_at?: string;
  /** Channel behind the create / last change: web | mcp | api | ext | system (null = before tracking). */
  created_via?: string | null;
  updated_via?: string | null;
  submitted_by?: string;
  submitted_by_name?: string;
  submitted_at?: string;
  approved_by?: string;
  approved_by_name?: string;
  approved_at?: string;
  archived_at?: string;
  withdrawn_by?: string;
  withdrawn_by_name?: string;
  withdrawn_at?: string;
  withdrawal_reason?: string;
  /** Set on a draft that was opened by withdrawing that revision — drives the
   *  Withdrawn pill and the provenance caption in the Drafts tab. */
  from_withdrawn_revision?: number | null;
  based_on_id?: string;
  draft_element_links?: Record<string, {
    application_id?: string;
    data_object_id?: string;
    it_component_id?: string;
    business_process_id?: string;
    organization_ids?: string[];
    custom_fields?: Record<string, unknown>;
  }>;
}

export interface ProcessFlowPermissions {
  can_view_drafts: boolean;
  can_edit_draft: boolean;
  can_approve: boolean;
  /** Both gates already applied server-side: controlled publishing on AND the
   *  bpm.withdraw_flows / card.bpm_withdraw permission held. */
  can_withdraw: boolean;
}

// ---------------------------------------------------------------------------
// ServiceNow Integration
// ---------------------------------------------------------------------------

export interface SnowConnection {
  id: string;
  name: string;
  instance_url: string;
  auth_type: string;
  is_active: boolean;
  last_tested_at?: string | null;
  test_status?: string | null;
  mapping_count: number;
  created_at?: string;
  updated_at?: string;
}

export interface SnowFieldMapping {
  id: string;
  turbo_field: string;
  snow_field: string;
  direction: string;
  transform_type?: string | null;
  transform_config?: Record<string, unknown> | null;
  default_value?: unknown;
  is_identity: boolean;
}

export interface SnowMapping {
  id: string;
  connection_id: string;
  card_type_key: string;
  snow_table: string;
  sync_direction: string;
  sync_mode: string;
  max_deletion_ratio: number;
  filter_query?: string | null;
  skip_staging: boolean;
  is_active: boolean;
  field_mappings: SnowFieldMapping[];
  created_at?: string;
  updated_at?: string;
}

export interface SnowSyncRun {
  id: string;
  connection_id: string;
  mapping_id?: string | null;
  status: string;
  direction: string;
  started_at?: string | null;
  completed_at?: string | null;
  stats?: Record<string, number> | null;
  error_message?: string | null;
  created_by?: string | null;
}

export interface SnowStagedRecord {
  id: string;
  snow_sys_id: string;
  snow_data?: Record<string, unknown> | null;
  card_id?: string | null;
  action: string;
  diff?: Record<string, { old: unknown; new: unknown }> | null;
  status: string;
  error_message?: string | null;
  created_at?: string | null;
}

// ---------------------------------------------------------------------------
// AI Suggestions
// ---------------------------------------------------------------------------

export interface AiFieldSuggestion {
  value: string | number | boolean | null;
  confidence: number;
  source?: string;
}

export interface AiSourceRef {
  url?: string;
  title?: string;
}

export interface AiSuggestResponse {
  suggestions: Record<string, AiFieldSuggestion>;
  sources: AiSourceRef[];
  model?: string;
  search_provider?: string;
}

export interface AiStatus {
  enabled: boolean;
  configured: boolean;
  provider_type?: string;
  enabled_types: string[];
  running_models: string[];
  model?: string;
  portfolio_insights_enabled?: boolean;
}

export interface StructuredInsight {
  title: string;
  observation: string;
  recommendation: string;
}

export interface PortfolioInsightsResponse {
  insights: (string | StructuredInsight)[];
  model?: string;
}

// ── PPM ─────────────────────────────────────────────────────────

export interface PpmStatusReport {
  id: string;
  initiative_id: string;
  reporter_id: string;
  reporter: { id: string; display_name: string } | null;
  report_date: string;
  schedule_health: string;
  cost_health: string;
  scope_health: string;
  summary: string | null;
  accomplishments: string | null;
  next_steps: string | null;
  created_at: string;
  updated_at: string;
}

export interface PpmCostLine {
  id: string;
  initiative_id: string;
  description: string;
  category: "capex" | "opex";
  planned: number;
  actual: number;
  date: string | null;
  created_at: string;
  updated_at: string;
}

export interface PpmBudgetLine {
  id: string;
  initiative_id: string;
  fiscal_year: number;
  category: "capex" | "opex";
  description: string | null;
  amount: number;
  created_at: string;
  updated_at: string;
}

export interface PpmRisk {
  id: string;
  initiative_id: string;
  title: string;
  description: string | null;
  probability: number;
  impact: number;
  risk_score: number;
  mitigation: string | null;
  owner_id: string | null;
  owner_name: string | null;
  status: "open" | "mitigating" | "mitigated" | "closed" | "accepted";
  created_at: string;
  updated_at: string;
}

export interface PpmGanttStakeholder {
  user_id: string;
  display_name: string;
  role_key: string;
}

/** A group a PPM board row belongs to: the related card naming it (an opaque token on a portal). */
export interface PpmGroupRef {
  id: string;
  name: string;
}

export interface PpmGanttItem {
  id: string;
  name: string;
  subtype: string | null;
  status: string | null;
  parent_id: string | null;
  start_date: string | null;
  end_date: string | null;
  cost_budget: number | null;
  cost_actual: number | null;
  /** Null when withheld: the reader may not see this initiative's costs. */
  capex_planned: number | null;
  capex_actual: number | null;
  opex_planned: number | null;
  opex_actual: number | null;
  /**
   * Every group the row belongs to, in board order: one per card of the
   * grouping type it is related to now (#1452). `group_id` / `group_name`
   * repeat the first.
   */
  groups?: PpmGroupRef[];
  group_id: string | null;
  group_name: string | null;
  /** Under a `subtype:<key>` grouping, the initiative that names its group (header only). */
  group_anchor?: boolean;
  latest_report: PpmStatusReport | null;
  latest_report_id: string | null;
  stakeholders: PpmGanttStakeholder[];
  rollup?: PpmRollup | null;
}

/**
 * What a parent row on the PPM board shows in place of costs or dates it has
 * not got. The planned pair is set only when the parent has no budget line of
 * its own and some initiative beneath it has, the actual pair only when it has
 * no cost line of its own and some initiative beneath it has (and, on a
 * portal, either only when the portal shows costs); the dates only when it has
 * neither a start nor an end date.
 */
export interface PpmRollup {
  descendant_count: number;
  capex_planned?: number | null;
  capex_actual?: number | null;
  opex_planned?: number | null;
  opex_actual?: number | null;
  start_date?: string | null;
  end_date?: string | null;
}

/** One fiscal year beneath an initiative; `year` is null for undated cost lines. */
export interface PpmRollupYear {
  year: number | null;
  capex_budget: number;
  opex_budget: number;
  capex_actual: number;
  opex_actual: number;
}

/**
 * `GET /ppm/initiatives/{id}/rollup`: always over the descendants alone.
 * `has_budget_lines` / `has_cost_lines` describe the initiative itself;
 * `by_year` is ascending with the undated entry last. The amounts are null, and
 * `by_year` empty, when the reader may not see every cost they add up.
 */
export interface PpmRollupOut {
  descendant_count: number;
  capex_planned: number | null;
  capex_actual: number | null;
  opex_planned: number | null;
  opex_actual: number | null;
  total_planned: number | null;
  total_actual: number | null;
  start_date: string | null;
  end_date: string | null;
  has_budget_lines: boolean;
  has_cost_lines: boolean;
  by_year: PpmRollupYear[];
}

export type PpmHealthValue = "onTrack" | "atRisk" | "offTrack";

export interface PpmHealthCounts {
  onTrack: number;
  atRisk: number;
  offTrack: number;
  noReport: number;
}

export interface PpmWbs {
  id: string;
  initiative_id: string;
  parent_id: string | null;
  title: string;
  description: string | null;
  start_date: string | null;
  end_date: string | null;
  sort_order: number;
  is_milestone: boolean;
  completion: number;
  assignee_id: string | null;
  assignee_name: string | null;
  progress: number;
  task_count: number;
  /** An optional link to the item in another tool (Jira, Planner, …): http(s) only. */
  external_url: string | null;
  /** The link's display name (e.g. `PROJ-123`); only with `external_url`. */
  external_ref: string | null;
  created_at: string;
  updated_at: string;
}

export type PpmTaskStatus = "todo" | "in_progress" | "done" | "blocked";
export type PpmTaskPriority = "critical" | "high" | "medium" | "low";

export interface PpmTask {
  id: string;
  initiative_id: string;
  title: string;
  description: string | null;
  status: PpmTaskStatus;
  priority: PpmTaskPriority;
  assignee_id: string | null;
  assignee_name: string | null;
  start_date: string | null;
  due_date: string | null;
  sort_order: number;
  tags: string[];
  wbs_id: string | null;
  comment_count: number;
  /** An optional link to the item in another tool (Jira, Planner, …): http(s) only. */
  external_url: string | null;
  /** The link's display name (e.g. `PROJ-123`); only with `external_url`. */
  external_ref: string | null;
  created_at: string;
  updated_at: string;
}

export type PpmDependencyEndpointKind = "task" | "wbs";

export interface PpmDependency {
  id: string;
  initiative_id: string;
  pred_kind: PpmDependencyEndpointKind;
  pred_id: string;
  succ_kind: PpmDependencyEndpointKind;
  succ_id: string;
  kind: "FS";
  created_at: string;
}

export interface PpmTaskComment {
  id: string;
  task_id: string;
  user_id: string;
  user_display_name: string;
  content: string;
  created_at: string;
  updated_at: string;
}

export interface PpmGroupOption {
  type_key: string;
  type_label: string;
  // The metamodel entity, so the label can be resolved without the metamodel.
  translations?: MetamodelTranslations;
  icon?: string | null;
  color?: string | null;
}

// ---------------------------------------------------------------------------
// PPM portfolio board — the narrow shape the board component actually renders.
//
// Deliberately NOT `PpmGanttItem`: the account-less portal board is served by a
// separate, least-privilege payload that withholds identifiers, people and (per
// the portal's configuration) costs and narrative. Mirroring the backend's
// two-model split here means the view can only read what both callers supply.
// `PpmGanttItem` and friends are structurally assignable to these.
// ---------------------------------------------------------------------------

export interface PpmPortfolioPerson {
  display_name: string;
  role_key?: string | null;
}

export interface PpmPortfolioReport {
  report_date: string;
  schedule_health: string;
  cost_health: string;
  scope_health: string;
  reporter?: { display_name: string } | null;
  summary?: string | null;
  accomplishments?: string | null;
  next_steps?: string | null;
}

export interface PpmPortfolioItem {
  id: string;
  name: string;
  subtype: string | null;
  /**
   * The parent initiative, set only when the parent is itself a row on this
   * board — never a hidden or archived card's id, and on a portal never one
   * the portal does not publish.
   */
  parent_id?: string | null;
  start_date: string | null;
  end_date: string | null;
  /**
   * Every group the row belongs to, in board order — an initiative related to
   * two cards of the grouping type is in both groups. Ids are opaque on the
   * public board, card UUIDs on the authenticated one.
   */
  groups?: PpmGroupRef[];
  /** The first of `groups`. Opaque on the public board; a card UUID on the authenticated one. */
  group_id: string | null;
  group_name: string | null;
  /**
   * Under a `subtype:<key>` grouping, the initiative that names its group: the
   * board shows it as the group header and its figures as the group's bottom
   * line, never as a row.
   */
  group_anchor?: boolean;
  capex_planned?: number | null;
  capex_actual?: number | null;
  opex_planned?: number | null;
  opex_actual?: number | null;
  stakeholders: PpmPortfolioPerson[];
  latest_report: PpmPortfolioReport | null;
  /** Derived costs and dates for a parent without its own (see `PpmRollup`). */
  rollup?: PpmRollup | null;
}

export interface PpmPortfolioDashboard {
  total_initiatives: number;
  total_budget?: number | null;
  health_schedule: PpmHealthCounts;
}

export interface PpmPortfolioGroupOption {
  type_key: string;
  label: string;
  translations?: MetamodelTranslations;
  icon?: string | null;
  color?: string | null;
}

/** The public portal's one-round-trip portfolio payload. */
export interface PortalPpmPortfolio {
  group_by: string | null;
  group_options: PpmPortfolioGroupOption[];
  dashboard: PpmPortfolioDashboard;
  items: PpmPortfolioItem[];
}

export interface PpmDashboardData {
  total_initiatives: number;
  by_subtype: Record<string, number>;
  by_status: Record<string, number>;
  /** Over the initiatives whose costs the reader may see; null when that is none. */
  total_budget: number | null;
  total_actual: number | null;
  health_schedule: PpmHealthCounts;
  health_cost: PpmHealthCounts;
  health_scope: PpmHealthCounts;
}

// ---------------------------------------------------------------------------
// TurboLens Integration
// ---------------------------------------------------------------------------

export interface TurboLensVendor {
  id: string;
  vendor_name: string;
  category: string;
  sub_category: string;
  reasoning: string;
  app_count: number;
  total_cost: number;
  app_list: string[] | null;
  analysed_at: string | null;
}

export interface TurboLensVendorHierarchy {
  id: string;
  canonical_name: string;
  vendor_type: string;
  parent_id: string | null;
  aliases: string[] | null;
  category: string | null;
  sub_category: string | null;
  app_count: number;
  itc_count: number;
  total_cost: number;
  confidence: number | null;
  analysed_at: string | null;
}

export interface TurboLensDuplicateCluster {
  id: string;
  cluster_name: string;
  card_type: string;
  functional_domain: string | null;
  card_ids: string[] | null;
  card_names: string[] | null;
  evidence: string;
  recommendation: string;
  status: string;
  analysed_at: string | null;
}

export interface TurboLensModernization {
  id: string;
  target_type: string;
  card_name: string | null;
  current_tech: string;
  modernization_type: string;
  recommendation: string;
  effort: string;
  priority: string;
  status: string;
}

export interface TurboLensAnalysisRun {
  id: string;
  analysis_type: string;
  status: string;
  started_at: string | null;
  completed_at: string | null;
  results: Record<string, unknown> | null;
  error_message: string | null;
  created_at: string | null;
}

export interface TurboLensOverview {
  total_cards: number;
  cards_by_type: Record<string, number>;
  quality_avg: number;
  quality_bronze: number;
  quality_silver: number;
  quality_gold: number;
  total_cost: number;
  vendor_count: number;
  duplicate_clusters: number;
  modernization_count: number;
  top_issues: Array<{ id: string; name: string; type: string; data_quality: number }>;
}

// ── Compliance ─────────────────────────────────────────────────────────

export type ComplianceStatus =
  | "compliant"
  | "partial"
  | "non_compliant"
  | "not_applicable"
  | "review_needed";

/**
 * Compliance regulation key — formerly a finite literal union over the 6
 * built-ins, now any admin-managed slug from the `compliance_regulations`
 * table. Kept as a named alias for readability and to leave a hook for
 * narrowing back to a literal in tests if needed.
 */
export type RegulationKey = string;

export interface ComplianceRegulation {
  id: string;
  key: string;
  label: string;
  description: string | null;
  is_enabled: boolean;
  built_in: boolean;
  sort_order: number;
  translations: TranslationMap;
  created_at?: string | null;
  updated_at?: string | null;
}

/** Discriminator for {@link ResourceType}. */
export type ResourceTypeKind = "link_type" | "file_category";

/**
 * An admin-managed link type or file category shown on a card's Resources
 * tab. A single list per `kind`, with built-in defaults that can be edited
 * or disabled but not deleted. `icon` is a Material Symbol name used by link
 * types; file categories leave it null.
 */
/**
 * An EA layer a card type sits in (`card_types.category` names one by `key`).
 * The four built-in layers are locked: label, colour and translations cannot
 * change and they cannot be deleted; their place in the order can.
 */
export interface CardTypeCategory {
  id: string;
  /** What `CardType.category` stores — the label as first typed. Immutable. */
  key: string;
  label: string;
  color: string;
  sort_order: number;
  built_in: boolean;
  /** `{locale: label}` — resolve with `categoryLabel` / `useCategoryLabel`. */
  translations: TranslationMap;
}

export interface ResourceType {
  id: string;
  kind: ResourceTypeKind;
  key: string;
  label: string;
  description: string | null;
  icon: string | null;
  is_enabled: boolean;
  built_in: boolean;
  sort_order: number;
  translations: TranslationMap;
  created_at?: string | null;
  updated_at?: string | null;
}

/**
 * Compliance finding lifecycle state. 4-state main path + 3 side
 * branches. Visualised in the ComplianceLifecycleTimeline.
 *
 *   new → in_review → mitigated → verified  (main path)
 *   risk_tracked / accepted / not_applicable  (side branches)
 *
 * The `auto_resolved` boolean flag on the finding is independent of
 * this lifecycle — it reflects whether the scanner stopped reporting
 * the gap on its last run.
 */
export type ComplianceDecision =
  | "new"
  | "in_review"
  | "mitigated"
  | "verified"
  | "risk_tracked"
  | "accepted"
  | "not_applicable";

export interface TurboLensComplianceFinding {
  id: string;
  run_id: string;
  regulation: RegulationKey;
  regulation_article: string | null;
  card_id: string | null;
  card_name: string | null;
  card_type: string | null;
  /** `hasAiFeatures` attribute on the linked card, set via the AI
   *  verdict workflow. `null` when no verdict has been recorded. */
  card_has_ai_features: boolean | null;
  scope_type: "card" | "landscape";
  category: string;
  requirement: string;
  status: ComplianceStatus;
  severity: "critical" | "high" | "medium" | "low" | "info";
  gap_description: string;
  evidence: string | null;
  remediation: string | null;
  ai_detected: boolean;
  risk_id: string | null;
  risk_reference: string | null;
  decision: ComplianceDecision;
  reviewed_by: string | null;
  reviewer_name: string | null;
  reviewed_at: string | null;
  review_note: string | null;
  auto_resolved: boolean;
  last_seen_run_id: string | null;
  created_at: string | null;
  updated_at: string | null;
}

// ── Risk Register ──────────────────────────────────────────────────────

export type RiskCategory =
  | "security"
  | "compliance"
  | "operational"
  | "technology"
  | "financial"
  | "reputational"
  | "strategic";

export type RiskSourceType = "manual" | "compliance" | "extension";

export type RiskLevel = "critical" | "high" | "medium" | "low";

export type RiskProbability = "very_high" | "high" | "medium" | "low";

export type RiskImpact = "critical" | "high" | "medium" | "low";

export type RiskStatus =
  | "identified"
  | "analysed"
  | "mitigation_planned"
  | "in_progress"
  | "mitigated"
  | "monitoring"
  | "accepted"
  | "closed";

export type RiskLinkRole = "affected" | "contributing" | "owner_of_control";

export interface RiskCardLink {
  card_id: string;
  card_name: string;
  card_type: string;
  role: RiskLinkRole;
}

export interface Risk {
  id: string;
  reference: string;
  title: string;
  description: string;
  category: RiskCategory;
  source_type: RiskSourceType;
  source_ref: string | null;

  initial_probability: RiskProbability;
  initial_impact: RiskImpact;
  initial_level: RiskLevel;

  residual_probability: RiskProbability | null;
  residual_impact: RiskImpact | null;
  residual_level: RiskLevel | null;

  owner_id: string | null;
  owner_name: string | null;
  target_resolution_date: string | null;

  status: RiskStatus;
  acceptance_rationale: string | null;
  accepted_by: string | null;
  accepted_at: string | null;

  created_by: string | null;
  created_at: string | null;
  /** Channel behind the create / last change: web | mcp | api | ext | system (null = before tracking). */
  created_via?: string | null;
  updated_via?: string | null;
  updated_at: string | null;

  cards: RiskCardLink[];
}

export interface RiskListPage {
  items: Risk[];
  total: number;
  page: number;
  page_size: number;
}

/** One parsed spreadsheet row for the risk importer. Enum-ish fields are
 *  plain strings — the backend validates them and reports per-row errors. */
export interface RiskImportItem {
  row_index: number;
  title: string;
  description?: string;
  category?: string;
  initial_probability?: string;
  initial_impact?: string;
  residual_probability?: string | null;
  residual_impact?: string | null;
  status?: string;
  owner_email?: string | null;
  owner_name?: string | null;
  target_resolution_date?: string | null;
  card_names?: string[];
  /** When it matches an existing risk's reference, the row is skipped. */
  reference?: string | null;
}

export interface RiskImportResult {
  row_index: number;
  status: "created" | "skipped" | "failed";
  id: string | null;
  reference: string | null;
  error: string | null;
  warnings: string[];
}

export interface RiskImportResponse {
  results: RiskImportResult[];
  created: number;
  skipped: number;
  failed: number;
  dry_run: boolean;
}

/** One row's outcome in a spreadsheet import's dry run or apply
 *  (`/metamodel/principles/bulk-import`, `/adr/bulk-import`). */
export interface SpreadsheetImportRowResult {
  row_index: number;
  status: "created" | "updated" | "skipped" | "failed";
  id: string | null;
  reference_number: string | null;
  /** Principles only: the columns an `updated` row changes. */
  changed_fields?: string[];
  error: string | null;
  warnings: string[];
}

export interface SpreadsheetImportResponse {
  results: SpreadsheetImportRowResult[];
  created: number;
  /** Absent for create-only importers (ADRs). */
  updated?: number;
  skipped: number;
  failed: number;
  dry_run: boolean;
}

/** One parsed principles row. A column the sheet lacks is `undefined`, which
 *  the server reads as "leave this field as it is"; `""` clears it. */
export interface PrincipleImportItem {
  row_index: number;
  title: string;
  reference_number?: string;
  description?: string;
  rationale?: string;
  implications?: string;
  is_active?: string;
  sort_order?: string;
}

/** One parsed decision row; the four sections are already HTML. */
export interface AdrImportItem {
  row_index: number;
  title: string;
  reference_number?: string;
  context?: string;
  decision?: string;
  consequences?: string;
  alternatives_considered?: string;
  card_names: string[];
  related_references: string[];
  status?: string;
  /** Picks among several rows of one reference: the highest is imported. */
  revision_number?: number | string;
}

export type RecurrenceUnit = "none" | "days" | "weeks" | "months" | "years";
// "scheduled" is the lead-time gated pre-state — the cycle exists for
// audit but owns no Todo until the daily promotion loop (or a manual
// "Activate now" click) flips it to "open".
export type MitigationOccurrenceStatus = "scheduled" | "open" | "done" | "skipped";

export interface MitigationTaskOccurrence {
  id: string;
  task_id: string;
  sequence: number;
  assigned_owner_id: string | null;
  assigned_owner_name: string | null;
  due_date: string | null;
  status: MitigationOccurrenceStatus;
  /** Stamped the moment a scheduled occurrence was promoted to open
   *  (either by the daily loop or manually). NULL for cycles that were
   *  never gated, including everything created before this feature shipped. */
  activated_at: string | null;
  completed_at: string | null;
  completed_by: string | null;
  completed_by_name: string | null;
  owner_at_completion: string | null;
  owner_at_completion_name: string | null;
  completion_notes: string | null;
  created_at: string | null;
  updated_at: string | null;
}

export interface MitigationTask {
  id: string;
  reference: string;
  risk_id: string;
  title: string;
  description: string | null;
  owner_id: string | null;
  owner_name: string | null;
  recurrence_unit: RecurrenceUnit;
  recurrence_interval: number;
  /** How many days before due_date a cycle gets promoted from
   *  scheduled to open. 0 means "open immediately". The dialog's
   *  default is computed via {@link defaultLeadTimeDays}. */
  lead_time_days: number;
  is_active: boolean;
  created_by: string | null;
  created_at: string | null;
  updated_at: string | null;
  occurrences: MitigationTaskOccurrence[];
}

export interface RiskMetrics {
  total: number;
  by_status: Record<string, number>;
  by_level: Record<string, number>;
  by_category: Record<string, number>;
  overdue: number;
  created_this_month: number;
  initial_matrix: number[][];
  residual_matrix: number[][];
}

export interface TurboLensComplianceBundle {
  regulation: RegulationKey;
  /** Display label resolved from the DB row, falls back to the raw key
   *  for orphan findings. */
  label?: string | null;
  /** True if the regulation is admin-enabled. False for disabled
   *  built-ins and disabled custom regulations. Always false for
   *  `is_known === false`. */
  is_enabled?: boolean;
  /** True if the regulation key matches a row in the
   *  `compliance_regulations` table. False for orphan findings whose
   *  regulation was hard-deleted. */
  is_known?: boolean;
  score: number;
  findings: TurboLensComplianceFinding[];
}

export interface ScanProgress {
  phase: string;
  current: number;
  total: number;
  note?: string;
  updated_at?: string;
}

export interface ComplianceScanRun {
  run_id: string | null;
  status: string | null;
  started_at: string | null;
  completed_at: string | null;
  error: string | null;
  progress: ScanProgress | null;
  summary: Record<string, unknown> | null;
}

export interface ComplianceOverview {
  compliance_run: ComplianceScanRun;
  compliance_scores: Record<string, number>;
  compliance_by_status: Record<string, Record<string, number>>;
}

export interface ActiveComplianceRuns {
  compliance: TurboLensAnalysisRun | null;
}

// Architecture AI result types
export interface ArchComponent {
  name: string;
  type: "existing" | "new" | "recommended";
  product?: string;
  category?: string;
  role?: string;
  notes?: string;
  existsInLandscape?: boolean;
  cardTypeKey?: string;
}

export interface ArchLayer {
  name: string;
  components: ArchComponent[];
}

export interface ArchGapRecommendation {
  name: string;
  vendor?: string;
  why?: string;
  marketPosition?: string;
  principleAlignment?: string;
  deploymentModel?: string;
  licenseModel?: string;
  pros?: string[];
  cons?: string[];
  estimatedCost?: string;
  integrationEffort?: string;
  recommended?: boolean;
}

export interface ArchGap {
  capability: string;
  impact?: string;
  urgency?: string;
  recommendations?: ArchGapRecommendation[];
}

export interface ArchIntegration {
  from: string;
  to: string;
  protocol?: string;
  direction?: string;
  dataFlows?: string;
  notes?: string;
}

export interface ArchRisk {
  risk: string;
  severity?: string;
  mitigation?: string;
}

export interface ArchNextStep {
  step: string;
  owner?: string;
  timeline?: string;
  effort?: string;
}

export interface ArchitectureResult {
  title?: string;
  summary?: string;
  architecturalPattern?: string;
  estimatedComplexity?: string;
  estimatedDuration?: string;
  nfrDecisions?: Record<string, string>;
  layers?: ArchLayer[];
  gaps?: ArchGap[];
  integrations?: ArchIntegration[];
  risks?: ArchRisk[];
  nextSteps?: ArchNextStep[];
  mermaidDiagram?: string;
  // Legacy flat fields
  architecture?: string;
  diagram?: string;
}

export interface ArchOptionImpactComponent {
  name: string;
  cardTypeKey: string;
  subtype?: string;
  role?: string;
  change?: string;
}

export interface ArchOptionImpact {
  newComponents: ArchOptionImpactComponent[];
  modifiedComponents: ArchOptionImpactComponent[];
  newIntegrations: Array<{ from: string; to: string; protocol?: string }>;
  retiredComponents: ArchOptionImpactComponent[];
}

export interface ArchSolutionOption {
  id: string;
  title: string;
  approach: "buy" | "build" | "extend" | "reuse";
  summary: string;
  estimatedCost?: string;
  estimatedDuration?: string;
  estimatedComplexity?: string;
  pros?: string[];
  cons?: string[];
  impactPreview: ArchOptionImpact;
}

// --- Capability mapping (Phase 3a dependency-aware) ---

export interface CapabilityMapping {
  id: string;
  name: string;
  isNew: boolean;
  existingCardId?: string;
  rationale?: string;
}

export interface ProposedCard {
  id: string;
  name: string;
  cardTypeKey: string;
  subtype?: string;
  isNew: boolean;
  existingCardId?: string;
  rationale?: string;
  disabled?: boolean;
}

export interface ProposedRelation {
  sourceId: string;
  targetId: string;
  relationType: string;
  label?: string;
}

export interface CapabilityMappingResult {
  summary?: string;
  capabilities: CapabilityMapping[];
  proposedCards: ProposedCard[];
  proposedRelations: ProposedRelation[];
  existingDependencies?: {
    nodes: { id: string; name: string; type: string; lifecycle?: Record<string, string>; attributes?: Record<string, unknown>; parent_id?: string | null; path?: string[] }[];
    edges: { source: string; target: string; type: string; label?: string; reverse_label?: string }[];
  };
}

export interface GapAnalysisResult {
  summary?: string;
  gaps: ArchGap[];
}

export interface ArchDependencyOption {
  name: string;
  vendor?: string;
  why?: string;
  pros?: string[];
  cons?: string[];
  estimatedCost?: string;
  integrationEffort?: string;
  recommended?: boolean;
}

export interface ArchDependency {
  need: string;
  reason?: string;
  urgency?: string;
  options?: ArchDependencyOption[];
}

export interface DependencyAnalysisResult {
  summary?: string;
  dependencies: ArchDependency[];
}

export interface TurboLensAssessment {
  id: string;
  title: string;
  requirement: string;
  status: "saved" | "committed";
  session_data: Record<string, unknown> | null;
  initiative_id: string | null;
  initiative_name?: string;
  created_by: string | null;
  created_by_name?: string;
  created_at: string | null;
  updated_at: string | null;
}

export interface TurboLensCommitProgress {
  step: string;
  current: number;
  total: number;
  initiative_id?: string;
  adr_id?: string;
  detail?: string;
}

// ── Archive / delete with children + related cards ──────────────
export type ChildStrategy = "cascade" | "disconnect" | "reparent";

export interface ArchiveImpactCardRef {
  id: string;
  name: string;
  type: string;
  subtype?: string | null;
}

export interface ArchiveImpactChild extends ArchiveImpactCardRef {
  descendants_count: number;
  approval_status: string;
}

export interface ArchiveImpactRelatedCard extends ArchiveImpactCardRef {
  relation_id: string;
  relation_type_key: string;
  relation_label: string;
  direction: "outgoing" | "incoming";
}

export interface ArchiveImpact {
  child_count: number;
  descendant_count: number;
  approved_descendant_count: number;
  grandparent: ArchiveImpactCardRef | null;
  children: ArchiveImpactChild[];
  related_cards: ArchiveImpactRelatedCard[];
}

export interface CardArchiveDeleteRequest {
  child_strategy?: ChildStrategy;
  related_card_ids?: string[];
  cascade_all_related?: boolean;
}

export interface RestoreImpactPassenger {
  id: string;
  name: string;
  type: string;
  subtype?: string | null;
  role: "child" | "related";
}

export interface RestoreImpact {
  passengers: RestoreImpactPassenger[];
}

export interface CardRestoreResponse {
  primary: Card;
  restored_passenger_ids: string[];
}

/**
 * The colour legend of a published diagram (`GET /diagrams/public/{slug}`).
 * Aggregate only — labels, colours and counts, never a card's identity. The
 * `card_fields` shape carries a trimmed card type per rule, in the shape
 * `viewSource.ts` already consumes.
 */
export type PublicDiagramLegend =
  | { kind: "approval_status"; coloured: number }
  | {
      kind: "card_fields";
      coloured: number;
      rules: Array<{
        type_key: string;
        field_key: string;
        has_missing: boolean;
        /** A card carries several values of this multi-select rule. Absent
         *  from a server that predates it, which reads as no. */
        has_multiple?: boolean;
      }>;
      types: CardType[];
    };

// ---------------------------------------------------------------------------
// Custom languages (admin-added UI languages, `/custom-locales`)
// ---------------------------------------------------------------------------

/** An enabled custom language as `/settings/bootstrap` lists it. */
export interface CustomLocaleInfo {
  code: string;
  /** Native name shown in the language pickers ("Nederlands"). */
  name: string;
  rtl: boolean;
  /** Hash of the served bundle; a change means the strings changed. */
  hash: string;
}

export type CustomLocaleJobStatus =
  | "running"
  | "completed"
  | "failed"
  | "cancelled"
  | "interrupted";

export type CustomLocaleTranslateMode = "missing" | "all";

/** The AI translation job of one custom language. */
export interface CustomLocaleJob {
  status: CustomLocaleJobStatus;
  mode: CustomLocaleTranslateMode;
  total: number;
  done: number;
  failed: number;
  started_at?: string | null;
  finished_at?: string | null;
  error?: string | null;
}

export interface CustomLocaleStats {
  total: number;
  translated: number;
  missing: number;
  stale: number;
}

/** One row of `GET /custom-locales`. */
export interface CustomLocale {
  code: string;
  name: string;
  /** Language name used in AI prompts ("Dutch"). */
  english_name: string;
  rtl: boolean;
  enabled: boolean;
  updated_at?: string | null;
  /** `null` when the server has no English catalogue to count against. */
  stats: CustomLocaleStats | null;
  job: CustomLocaleJob | null;
  /** `"community"` when installed from the community library. */
  source?: string | null;
}

export interface CustomLocaleNamespaceStats extends CustomLocaleStats {
  namespace: string;
}

/** `GET /custom-locales/{code}`. */
export interface CustomLocaleDetail extends CustomLocale {
  namespaces: CustomLocaleNamespaceStats[];
}

export type CustomLocaleStringStatus = "missing" | "stale" | "translated";

/** One row of `GET /custom-locales/{code}/strings`. */
export interface CustomLocaleString {
  namespace: string;
  key: string;
  /** The current English text. */
  source: string;
  value: string | null;
  status: CustomLocaleStringStatus;
  origin: string | null;
}

export interface CustomLocaleStringsPage {
  total: number;
  items: CustomLocaleString[];
}

/** `GET /custom-locales/{code}/bundle`: i18next resources per namespace. */
export interface CustomLocaleBundle {
  code: string;
  name: string;
  rtl: boolean;
  hash: string;
  resources: Record<string, Record<string, unknown>>;
}

/** `share`: current translations with only the built-in database labels (a community pack). */
export type LanguagePackMode = "missing" | "all" | "current" | "share";

/** The `turbo-ea-language-pack` file (export and import). */
export interface LanguagePack {
  format: "turbo-ea-language-pack";
  format_version: number;
  app_version?: string;
  locale: { code: string; name?: string; english_name?: string; rtl?: boolean };
  mode?: LanguagePackMode;
  instructions?: string;
  strings: Record<string, Record<string, unknown>>;
  source_hashes?: Record<string, Record<string, string>>;
}

export interface CustomLocaleRejectedString {
  namespace: string;
  key: string;
  reason: string;
}

/** `POST /custom-locales/{code}/strings`. */
export interface CustomLocaleWriteResult {
  applied: number;
  unchanged: number;
  cleared: number;
  rejected: CustomLocaleRejectedString[];
  /** How many keys of the request are not strings of this version. */
  unknown: number;
  /** The first of those keys (the server caps the list at 200). */
  unknown_keys?: { namespace: string; key: string }[];
}

/** One language of the community library (`GET /custom-locales/catalogue`). */
export interface CommunityLanguage {
  code: string;
  /** Native name, as the pack states it. */
  name: string;
  english_name: string;
  rtl: boolean;
  /** The Turbo EA version the pack was exported from. */
  app_version: string;
  sha256: string;
  size: number;
  commit: string | null;
  /** When the pack last changed in the library (UTC, ISO 8601). */
  updated: string | null;
  /** Share of the interface translated, 0–100, when the library measured it. */
  coverage: number | null;
  strings: number;
  ui_strings: number;
  metamodel_strings: number;
  installed: boolean;
  installed_from_community: boolean;
  /** Installed here, and the library has another pack than the one installed. */
  update_available: boolean;
}

/** `GET /custom-locales/catalogue`. */
export interface CommunityCatalogue {
  /** False when the server has no library configured. */
  enabled: boolean;
  url: string | null;
  fetched_at: string | null;
  /** Why the last download failed (the list is then the cached one, if any). */
  error: string | null;
  languages: CommunityLanguage[];
}

/** `POST /custom-locales/catalogue/{code}/install`. */
export interface CommunityInstallResult extends CustomLocaleWriteResult {
  created: boolean;
  /** Strings corrected by hand that the update left as they were. */
  kept_manual: number;
  locale: CustomLocale;
}

// ── MCP connections ─────────────────────────────────────────────

/** One AI tool's live connection to the MCP server (`GET /auth/mcp/sessions`). */
export interface McpConnection {
  id: string;
  client_name: string;
  created_at: string;
  last_used_at: string;
  /** When it ends if it is not used again: the earlier of the idle and the absolute end. */
  expires_at: string;
  /** Present on `?everyone=true` (admin.mcp): who signed in, never more. */
  user?: { id: string; display_name: string };
}

// ---------------------------------------------------------------------------
// Live card updates (`useEventStream`, `useCardWatch`, `useLiveCardUpdates`)
// ---------------------------------------------------------------------------

/** What the server said when this tab's event stream (re)connected. */
export interface StreamHello {
  /** Opaque id of THIS connection; a reconnect gets a new one. */
  streamId: string;
  /** How long a registered watch lives unless it is refreshed. */
  watchTtlSeconds: number;
  /** Increases by one per hello this tab ever received — never reset. */
  seq: number;
  /** True for every hello after the first one of the current stream. */
  reconnect: boolean;
}

/** What `useLiveCardUpdates` hands its card page. */
export interface LiveCardUpdates {
  /**
   * The viewer is about to write the card (or just did): a live re-read in
   * flight may have read the card before that write landed, so it is dropped
   * and asked again — the next one reads after the write.
   */
  supersede: () => void;
  /**
   * Run a write of something of this card from the page (a relation, a tag,
   * the hierarchy) whose result the card itself does not carry. A live
   * re-read applied while it is out, or a few seconds after it succeeded,
   * plays its score change like a save — from `anchor`, when given — instead
   * of moving the baseline silently. A failed write records nothing.
   */
  trackOwnWrite: <T>(run: () => Promise<T>, anchor?: string | null) => Promise<T>;
  /**
   * Run a write of the host's own whose result the caller then stores
   * (a PATCH, or a refetch after one): holds live re-reads while it is out and
   * supersedes one in flight when it starts. The re-read that brings it back
   * is reported as the viewer's own (`LiveCardReread.own`), but its score
   * change still moves silently — the stored result already played it — and
   * it leaves what `trackOwnWrite` recorded alone.
   */
  ownWrite: <T>(write: () => Promise<T>) => Promise<T>;
  /** A stable per-key callback for a section's `onEditingChange`. */
  editingCb: (key: string) => (editing: boolean) => void;
  /** Whether a write of the viewer's own (`trackOwnWrite` or `ownWrite`) is
   *  out right now, or succeeded within the grace window. */
  isOwnWriteActive: () => boolean;
}

/** Why `useCardWatch` called its subscriber: a change ping for this card, or a
 *  catch-up — the watch was (re)registered and may have missed changes, so
 *  what it brings can be several writes. */
export type CardWatchReason = "ping" | "catchUp";

/** What kind of re-read `useLiveCardUpdates` hands its `onCardUpdate`. */
export interface LiveCardReread {
  /** `catchUp` when any ping it answers was a catch-up (`CardWatchReason`). */
  trigger: CardWatchReason;
  /** It waited: an edit, a pause, an own write or a hidden tab held it, an own
   *  write dropped it in flight, or an earlier series of retries gave up — so
   *  it may cover more than the last write. */
  held: boolean;
  /** The viewer's own: one of their writes (`trackOwnWrite` or `ownWrite`) is
   *  out, or succeeded within the grace window. */
  own: boolean;
}

// ---------------------------------------------------------------------------
// The live-update toast of the card page (`liveChangeSummary`, `liveListChange`)
// ---------------------------------------------------------------------------

/** One area of the card page a live re-read changed. */
export interface LiveChangeArea {
  /** Stable: `name`, `subtype`, `description`, `lifecycle`, `hierarchy`,
   *  `tags`, `relations`, or `custom:<section name>`. */
  key: string;
  /** The section's DOM id to scroll to, or `null` for what sits in the card
   *  header (name, subtype). */
  anchor: string | null;
  /** The localized title the page shows for it. */
  label: string;
}

/** The localized titles of the built-in areas — the ones the page shows. */
export interface LiveChangeLabels {
  name: string;
  subtype: string;
  description: string;
  lifecycle: string;
  hierarchy: string;
  tags: string;
}

/** What is on screen, read from the same sources `CardDetailContent` renders from. */
export interface LiveChangeView {
  /** The Card tab's section keys in page order (`buildSectionOrder`). */
  sectionOrder: string[];
  /** A section the type's `section_config` hides (`makeSectionConfigReader`). */
  isSectionHidden: (key: string) => boolean;
  /** The type's attribute sections (`customSectionsOf`), `custom:N` order. */
  customSections: SectionDef[];
  /** The Description section's extra fields (`__description`), already
   *  without the hidden ones. */
  descriptionFields: SectionDef["fields"];
  /** Fields the viewer does not see: the subtype's and every field-visibility
   *  provider's hidden keys. */
  hiddenFieldKeys: ReadonlySet<string>;
  /** Fields whose value is derived, never typed in (calculated and PPM
   *  auto-computed): a new value there is not somebody's edit. */
  derivedFieldKeys: ReadonlySet<string>;
  /** Whether the viewer sees cost fields. */
  canViewCosts: boolean;
  /** Whether the card type has a hierarchy (its Hierarchy section exists). */
  hasHierarchy: boolean;
  labels: LiveChangeLabels;
  /** The attribute section's localized title, as its header renders it. */
  sectionTitle: (section: SectionDef) => string;
}

/** The subject wording for a change no named person made, by channel. */
export interface LiveChangeSubjects {
  /** A direct API call (an integration). */
  api: string;
  /** An AI assistant over MCP. */
  mcp: string;
  /** An installed extension. */
  ext: string;
  /** A background job (an automation). */
  system: string;
}

/** Which list a section reports: what hangs off the card but is not in it. */
export type LiveListKey = "relations" | "hierarchy" | "successors";

/**
 * Reports the list a section now shows, as a canonical signature. `trigger`
 * is the `refreshKey` the load was started for — given only by the load the
 * page's refresh key started, never by a reload after the section's own write
 * or a local edit of the list.
 */
export type ReportLiveList = (key: LiveListKey, signature: string, trigger?: number) => void;
