import {
  useState,
  useEffect,
  useCallback,
  useMemo,
  useRef,
  type MutableRefObject,
  type ReactNode,
} from "react";
import { useNavigate } from "react-router";
import Box from "@mui/material/Box";
import MuiCard from "@mui/material/Card";
import CardContent from "@mui/material/CardContent";
import Tabs from "@mui/material/Tabs";
import Tab from "@mui/material/Tab";
import Badge from "@mui/material/Badge";
import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import IconButton from "@mui/material/IconButton";
import Snackbar, { type SnackbarCloseReason } from "@mui/material/Snackbar";
import MaterialSymbol from "@/components/MaterialSymbol";
import { useTranslation } from "react-i18next";
import { missingRequiredFields } from "@/features/cards/sections/cardDetailUtils";
import { useFieldLabel, useResolveLabel } from "@/hooks/useResolveLabel";
import { useRequiredBuiltinName, useRequiredRoleName } from "@/hooks/useRequiredBuiltinName";
import { useBlockedRequired } from "@/features/cards/useBlockedRequired";
import ErrorBoundary from "@/components/ErrorBoundary";
import EolLinkSection from "@/components/EolLinkSection";
import ProcessFlowTab from "@/features/bpm/ProcessFlowTab";
import ProcessAssessmentPanel from "@/features/bpm/ProcessAssessmentPanel";
import { useMetamodel } from "@/hooks/useMetamodel";
import { useCalculatedFields } from "@/hooks/useCalculatedFields";
import { useCurrency } from "@/hooks/useCurrency";
import { usePpmEnabled } from "@/hooks/usePpmEnabled";
import { useGrcEnabled } from "@/hooks/useGrcEnabled";
import { useCardTabActivity } from "@/hooks/useCardTabActivity";
import { api } from "@/api/client";
import { useLiveCardUpdates } from "@/features/cards/useLiveCardUpdates";
import { OwnCardWriteContext, type TrackOwnCardWrite } from "@/features/cards/ownCardWrite";
import {
  formatAreaList,
  liveChangeAreas,
  liveChangeSubject,
} from "@/features/cards/liveChangeSummary";
import { LiveListChangeContext } from "@/features/cards/liveListChange";
import {
  DescriptionSection,
  LifecycleSection,
  AttributeSection,
  HierarchySection,
  SuccessorsSection,
  RelationsSection,
  LayeredDependencySection,
  CommentsTab,
  TodosTab,
  StakeholdersTab,
  ResourcesTab,
  AdrsTab,
  HistoryTab,
  RisksTab,
  ComplianceTab,
  TagsSection,
} from "@/features/cards/sections";
import RelationLifecyclesPanel from "@/features/cards/sections/RelationLifecyclesPanel";
import { useAuthContext } from "@/hooks/AuthContext";
import { usePermissions } from "@/hooks/usePermissions";
import { hasPermission } from "@/components/RequirePermission";
import {
  ExtensionBoundary,
  ExtensionSlot,
  useExtensionUI,
  useExtensionFieldVisibilityProviders,
} from "@/lib/extensionHost";
import SoAWTab from "@/features/cards/sections/SoAWTab";
import {
  customSectionAnchor,
  sectionAnchor,
  tabAnchor,
  type DataQualityJumpTarget,
  type SectionEditRequest,
} from "@/features/cards/dataQualityJump";
import type { EditRequest } from "@/hooks/useEditRequest";
import {
  allFieldsHidden,
  buildSectionOrder,
  calculatedFieldKeys,
  customSectionsOf,
  hiddenFieldKeys as hiddenFieldKeysOf,
  makeSectionConfigReader,
  sectionDefaultExpanded,
} from "@/features/cards/sectionConfig";
import {
  CARD_TAB_LABEL_KEYS,
  cardTabKeys,
  notesVisit,
  resolveCardTab,
  visibleExtensionTabs,
  type CardTabKey,
} from "@/features/cards/cardTabs";
import type {
  ArchitectureDecision,
  Card,
  CardEffectivePermissions,
  Risk,
  TurboLensComplianceFinding,
  LiveCardReread,
  LiveCardUpdates,
  LiveChangeView,
  LiveListKey,
  ReportLiveList,
} from "@/types";

interface Props {
  card: Card;
  perms: CardEffectivePermissions["effective"];
  onCardUpdate: (card: Card) => void;
  /** Show BPM tabs (Process Flow, Assessments) for BusinessProcess cards (default true) */
  showBpmTabs?: boolean;
  /** Show PPM tab for Initiative cards (default true) */
  showPpmTab?: boolean;
  /** Tab to open: its key (`"resources"`), or an index for older links (`1`). */
  initialTab?: number | string;
  /** Initial sub-tab for Process Flow tab */
  initialSubTab?: number;
  /** Extra content rendered before tabs (e.g. archive banner, action buttons) */
  beforeTabs?: ReactNode;
  /** Field keys auto-computed by PPM (treated as readonly with "auto" badge) */
  autoFieldKeys?: string[];
  /** Show Layered Dependency View section at bottom of Card tab (default true, disabled in side panel) */
  showLdvSection?: boolean;
  /** Optional AI-suggest trigger rendered in the Description section header */
  onAiSuggest?: () => void;
  /** Whether an AI suggestion is currently in flight (disables the button) */
  aiBusy?: boolean;
  /** Notified when any editable section has unsaved changes (for a leave guard) */
  onDirtyChange?: (dirty: boolean) => void;
  /** Jump to where a data-quality gap is filled: each new `nonce` opens the
   *  target's tab and, on the Card tab, expands and scrolls to its section
   *  and asks it to open for editing (the Stakeholders tab: its add form) —
   *  which a section does only for a user who may edit it. */
  focusTarget?: { target: DataQualityJumpTarget; nonce: number } | null;
  /** Where a save that rescored the card came from: the section's (or the
   *  Stakeholders tab's) DOM id, reported just before `onCardUpdate`, in the
   *  same tick, so gamified data quality can fly the gain from there. The End
   *  of Life section reports nothing. */
  onSaveOrigin?: (anchor: string) => void;
  /** Hold live updates while the host edits something of the card itself
   *  (the card page's title editor); the held re-read runs when it clears. */
  pauseLiveUpdates?: boolean;
  /** Filled with this page's live-update handle, so the host's own writes of
   *  the card (its title, subtype, approval, AI apply, archive) run through
   *  `ownWrite` like the sections' saves: a live re-read in flight can then
   *  never land after them with the card as it was before. */
  liveUpdatesRef?: MutableRefObject<LiveCardUpdates | null>;
}

/** Long enough for the Card tab to mount and the section to start expanding. */
const FOCUS_SCROLL_DELAY_MS = 250;

/** How long the live-update toast stays up (paused while hovered). */
export const LIVE_TOAST_HIDE_MS = 6000;

/** The lists the page compares, in the order a toast names them. */
const LIVE_LISTS: LiveListKey[] = ["hierarchy", "successors", "relations"];

/** Where the Show action of a list-only toast goes, per reporting list. */
const LIST_ANCHORS: Record<LiveListKey, string> = {
  relations: sectionAnchor("relations"),
  hierarchy: sectionAnchor("hierarchy"),
  successors: sectionAnchor("successors"),
};

/** The toast for one changed list, and each list's title for several. */
const LIST_MESSAGES: Record<LiveListKey, string> = {
  relations: "liveUpdate.relationsOnly",
  hierarchy: "liveUpdate.hierarchyOnly",
  successors: "liveUpdate.lineageOnly",
};
const LIST_TITLES: Record<LiveListKey, string> = {
  relations: "relations.title",
  hierarchy: "hierarchy.title",
  successors: "successors.title",
};

interface LiveToast {
  message: string;
  /** The section the Show action scrolls to; `null`: no Show action. */
  anchor: string | null;
  /** One per toast: a newer one replaces the one on screen. */
  nonce: number;
}

export default function CardDetailContent({
  card,
  perms,
  onCardUpdate,
  showBpmTabs = true,
  showPpmTab = true,
  initialTab = 0,
  initialSubTab,
  beforeTabs,
  autoFieldKeys = [],
  showLdvSection = true,
  onAiSuggest,
  aiBusy = false,
  onDirtyChange,
  focusTarget,
  onSaveOrigin,
  pauseLiveUpdates = false,
  liveUpdatesRef,
}: Props) {
  const { t, i18n } = useTranslation("cards");
  const navigate = useNavigate();
  const { getType } = useMetamodel();
  const { isCalculated } = useCalculatedFields();
  const { fmt: currencyFmt } = useCurrency();
  const { ppmEnabled } = usePpmEnabled();
  const { grcEnabled } = useGrcEnabled();
  const { user } = useAuthContext();
  const { can } = usePermissions(user);

  // Card-scoped Risks / Compliance counts. `null` = still loading → render the
  // tab optimistically so we don't flash it on for cards that DO have items.
  // After the fetch settles, a 0 count removes the tab so empty surfaces don't
  // take up tab-strip space.
  const [risksCount, setRisksCount] = useState<number | null>(null);
  const [complianceCount, setComplianceCount] = useState<number | null>(null);
  const canViewCompliance = can("compliance.view");
  const canViewRisks = can("risks.view");

  useEffect(() => {
    if (!grcEnabled) {
      setRisksCount(0);
      setComplianceCount(0);
      return;
    }
    let cancelled = false;
    if (canViewRisks) {
      setRisksCount(null);
      api
        .get<Risk[]>(`/cards/${card.id}/risks`)
        .then((rows) => {
          if (!cancelled) setRisksCount(rows.length);
        })
        .catch(() => {
          if (!cancelled) setRisksCount(0);
        });
    } else {
      setRisksCount(0);
    }
    if (canViewCompliance) {
      setComplianceCount(null);
      api
        .get<TurboLensComplianceFinding[]>(`/cards/${card.id}/compliance-findings`)
        .then((rows) => {
          if (!cancelled) setComplianceCount(rows.length);
        })
        .catch(() => {
          if (!cancelled) setComplianceCount(0);
        });
    } else {
      setComplianceCount(0);
    }
    return () => {
      cancelled = true;
    };
  }, [card.id, grcEnabled, canViewRisks, canViewCompliance]);

  // Card-scoped ADR count. Same `null = loading` convention as above, but ADRs
  // are not GRC-gated so this lives in its own effect. Unlike Risks the tab
  // also stays visible on an empty card for users who may link/create ADRs —
  // otherwise there'd be no way to attach the first decision to a card.
  const [adrCount, setAdrCount] = useState<number | null>(null);
  const canViewAdr = can("adr.view");

  useEffect(() => {
    if (!canViewAdr) {
      setAdrCount(0);
      return;
    }
    let cancelled = false;
    setAdrCount(null);
    api
      // Counted like the tab lists them: earlier revisions are not counted.
      .get<ArchitectureDecision[]>(`/adr/by-card/${card.id}?include_earlier=false`)
      .then((rows) => {
        if (!cancelled) setAdrCount(rows.length);
      })
      .catch(() => {
        if (!cancelled) setAdrCount(0);
      });
    return () => {
      cancelled = true;
    };
  }, [card.id, canViewAdr]);

  // The tab the user asked for: a key, or an index from an older deep link.
  const [requestedTab, setRequestedTab] = useState<number | string>(initialTab);
  // Relations, Hierarchy and Lineage reload when their key moves. The keys
  // live in a ref too, so a live re-read knows the exact key its reload was
  // started for (`reportLiveList`'s `trigger`).
  const listRefreshRef = useRef<Record<LiveListKey, number>>({
    relations: 0,
    hierarchy: 0,
    successors: 0,
  });
  const [listRefresh, setListRefresh] = useState(listRefreshRef.current);
  const bumpListRefresh = useCallback((keys: LiveListKey[]) => {
    const next = { ...listRefreshRef.current };
    for (const key of keys) next[key] += 1;
    listRefreshRef.current = next;
    setListRefresh(next);
    return next;
  }, []);
  const bumpRelRefresh = useCallback(() => bumpListRefresh(["relations"]), [bumpListRefresh]);
  const relRefresh = listRefresh.relations;
  // The Lifecycle section's relation lifecycles reload on this one; a relation
  // added, removed or re-dated in the Relations section moves it.
  const [relLifecycleRefresh, setRelLifecycleRefresh] = useState(0);
  const hierarchyRefresh = listRefresh.hierarchy;
  const successorsRefresh = listRefresh.successors;

  // Reset tab when card changes
  useEffect(() => {
    setRequestedTab(initialTab);
  }, [card.id, initialTab]);

  // A data-quality jump: open the tab, expand the section, then scroll to the
  // anchor once the tab has mounted (falling back to the section when the
  // anchor — a relation group still loading — is not there yet). The same
  // jump asks the section to open for editing (`editOn`), or the Stakeholders
  // tab to open its add form (`addRequest`): one object per jump, which the
  // receiver acts on once (`useEditRequest`).
  const [expandRequest, setExpandRequest] = useState<{ anchor: string; nonce: number } | null>(
    null,
  );
  const [editRequest, setEditRequest] = useState<SectionEditRequest | null>(null);
  const [addRequest, setAddRequest] = useState<EditRequest | null>(null);
  const focusNonce = focusTarget?.nonce;
  useEffect(() => {
    if (!focusTarget) return;
    const { target, nonce } = focusTarget;
    setRequestedTab(target.tab);
    if (target.tab !== "card") {
      setAddRequest({ nonce });
      return;
    }
    setExpandRequest({ anchor: target.sectionAnchor, nonce });
    setEditRequest({
      anchor: target.sectionAnchor,
      nonce,
      fieldKey: target.fieldKey,
      tagGroupId: target.tagGroupId,
      relation: target.relation,
    });
    const timer = setTimeout(() => {
      const el =
        document.getElementById(target.anchor) ?? document.getElementById(target.sectionAnchor);
      el?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, FOCUS_SCROLL_DELAY_MS);
    return () => clearTimeout(timer);
    // Only a new jump (a new nonce) acts; the target object may be re-created.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusNonce]);
  const expandOn = (anchor: string) =>
    expandRequest?.anchor === anchor ? expandRequest.nonce : undefined;
  const editOn = (anchor: string) =>
    editRequest?.anchor === anchor ? editRequest : undefined;

  const typeConfig = getType(card.type);
  const fieldLabel = useFieldLabel();

  // Mandatory fields still empty on this card (respecting the subtype's hidden
  // fields; boolean/readonly exempt) — while any exist, data quality is pinned
  // to 0 server-side and a warning banner above the sections says what to fill.
  // Calculated fields are excluded: the user cannot type those in by hand.
  const missingMandatory = missingRequiredFields(
    typeConfig,
    card.subtype,
    card.attributes,
  ).filter((f) => !isCalculated(card.type, f.key) && !autoFieldKeys.includes(f.key));
  // The type's mandatory built-in attributes still empty and its required
  // stakeholder roles nobody holds (#1527), as the server reports them (it
  // alone holds the card's stakeholders); named after the fields in the same
  // banner: fields, then built-ins, then roles.
  const blockedRequired = useBlockedRequired(card, typeConfig);
  const builtinName = useRequiredBuiltinName();
  const roleName = useRequiredRoleName();
  const bannerNames = [
    ...missingMandatory.map((f) => fieldLabel(f)),
    ...blockedRequired.builtins.map((key) => builtinName(key) ?? key),
    ...blockedRequired.roles.map(roleName),
  ];

  // Calculated field keys (includes auto-computed PPM fields)
  const calcFieldKeys = calculatedFieldKeys(
    typeConfig?.fields_schema,
    (key) => isCalculated(card.type, key),
    autoFieldKeys,
  );

  // Extensions may hide specific card fields at render time (display-only,
  // ungated, never deletes stored values). Each registered provider renders as
  // a headless slot below and reports its own hidden-key set, keyed by its
  // extension. Stable provider list → each provider's own hooks keep a fixed
  // order across re-renders.
  const fieldVisibilityProviders = useExtensionFieldVisibilityProviders();
  const [extHiddenByKey, setExtHiddenByKey] = useState<Record<string, string[]>>({});
  const reportHiddenFields = useCallback((extKey: string, keys: string[]) => {
    setExtHiddenByKey((prev) => {
      const cur = prev[extKey];
      if (cur && cur.length === keys.length && cur.every((k, i) => k === keys[i])) {
        return prev; // no change — avoid needless re-render
      }
      return { ...prev, [extKey]: keys };
    });
  }, []);

  // Determine hidden fields: subtype hidden_fields ∪ every currently-registered
  // extension provider's reported keys. Reports from an extension that is no
  // longer registered are ignored (its slot is gone).
  const hiddenFieldKeys = hiddenFieldKeysOf(
    typeConfig?.subtypes,
    card.subtype,
    extHiddenByKey,
    fieldVisibilityProviders.map((p) => p.extKey),
  );

  const customSections = customSectionsOf(typeConfig?.fields_schema);
  const descExtraSection = (typeConfig?.fields_schema || []).find(
    (s) => s.section === "__description",
  );
  const descExtraFields = (descExtraSection?.fields || []).filter(
    (f) => !hiddenFieldKeys.has(f.key),
  );

  // Section config — see `sectionConfig.ts` for the explicit-boolean and
  // legacy-key semantics this reader encapsulates.
  const sc = typeConfig?.section_config || {};
  const sectionCfg = makeSectionConfigReader(sc, customSections);
  const secRaw = sectionCfg.raw;
  const secExpanded = sectionCfg.expanded;
  const secHidden = sectionCfg.hidden;

  const sectionOrder = buildSectionOrder(sc as Record<string, unknown>, customSections.length, {
    hierarchy: !!typeConfig?.has_hierarchy,
    successors: !!typeConfig?.has_successors,
  });

  // Saves name the section they came from (`onSaveOrigin`) right before the
  // card update, so both land in one render. Read through a ref so the per-
  // section callbacks below keep a stable identity.
  const onSaveOriginRef = useRef(onSaveOrigin);
  useEffect(() => {
    onSaveOriginRef.current = onSaveOrigin;
  }, [onSaveOrigin]);
  // Live updates: another user, an integration or an automation changed this
  // card — re-read it, and the sections that list what hangs off it
  // (Relations, the relation lifecycles, Hierarchy, Lineage). Held while a
  // section is in edit mode (see `useLiveCardUpdates`). Every write of the
  // card's own that this page stores — the sections' saves below and the
  // host's through `liveUpdatesRef` — runs through `ownWrite`, so a re-read in
  // flight can never land after it with the card as it was before; a section
  // that writes something of the card and stores it later (or never) wraps
  // the write in `OwnCardWriteContext`'s tracker, so the re-read bringing it
  // back plays its score gain.
  //
  // The page also SAYS when a live re-read changed what is on screen: a toast
  // naming who changed which areas, with a Show action that jumps there. The
  // areas are the card before and after, compared over what the viewer sees
  // (`liveChangeAreas`); when the card object shows no change, the lists that
  // hang off it are compared as the reload THIS re-read started brings them
  // (`LiveListChangeContext`: the section passes back the refresh key its load
  // was started for), and a difference is reported per list. Nothing is said
  // for a re-read that counts as the viewer's own (`LiveCardReread.own`: a
  // write of theirs out or inside the grace window, a host save included) —
  // even when it also brings a change in an area they did not just write:
  // telling the two apart would need the server to say what changed, which the
  // ping deliberately does not, and a toast crediting someone else with the
  // viewer's own save would be worse than one that stays away. Who made it is
  // named only for a re-read that answers a ping promptly, nothing held: one
  // that waited, or a catch-up, may cover several writers.
  const rl = useResolveLabel();
  const liveView: LiveChangeView = {
    sectionOrder,
    isSectionHidden: secHidden,
    customSections,
    descriptionFields: descExtraFields,
    hiddenFieldKeys,
    derivedFieldKeys: new Set(calcFieldKeys),
    canViewCosts: !!perms.can_view_costs,
    hasHierarchy: !!typeConfig?.has_hierarchy,
    labels: {
      name: t("common:labels.name"),
      subtype: t("common:labels.subtype"),
      description: t("description.title"),
      lifecycle: t("lifecycle.title"),
      hierarchy: t("hierarchy.title"),
      tags: t("sections.tags"),
    },
    sectionTitle: (section) => rl(section.section, section.translations),
  };
  const liveViewRef = useRef(liveView);
  const shownCardRef = useRef(card);
  const onCardUpdateRef = useRef(onCardUpdate);
  useEffect(() => {
    liveViewRef.current = liveView;
    shownCardRef.current = card;
    onCardUpdateRef.current = onCardUpdate;
  });
  const [liveToast, setLiveToast] = useState<LiveToast | null>(null);
  const toastNonceRef = useRef(0);
  const showLiveToast = useCallback((message: string, anchor: string | null) => {
    // Never into a hidden tab (a held re-read is applied once it is shown).
    if (document.hidden) return;
    toastNonceRef.current += 1;
    setLiveToast({ message, anchor, nonce: toastNonceRef.current });
  }, []);
  /** Whether the Card tab (where the lists render) is on screen. */
  const cardTabShownRef = useRef(true);
  /** The re-read just applied asks its list reloads to be compared. */
  const armListWatchRef = useRef(false);
  /** The refresh key, per list, of the reload a live re-read started that is
   *  still to report, and the lists it found changed so far. */
  const listWatchRef = useRef<{
    tokens: Partial<Record<LiveListKey, number>>;
    changed: LiveListKey[];
  } | null>(null);
  const listSignaturesRef = useRef<Map<LiveListKey, string>>(new Map());
  // The live-update handle, read by `reportLiveList` (declared before it).
  const liveRef = useRef<LiveCardUpdates | null>(null);
  useEffect(() => {
    listSignaturesRef.current = new Map();
    listWatchRef.current = null;
    armListWatchRef.current = false;
    setLiveToast(null);
  }, [card.id]);
  const onLiveCardUpdate = useCallback(
    (next: Card, reread: LiveCardReread) => {
      const before = shownCardRef.current;
      armListWatchRef.current = false;
      // The card first: whatever the toast does, the page shows the new card.
      onCardUpdateRef.current(next);
      if (reread.own) return;
      try {
        const areas = liveChangeAreas(before, next, liveViewRef.current);
        if (areas.length === 0) {
          armListWatchRef.current = cardTabShownRef.current;
          return;
        }
        const list = formatAreaList(
          areas.map((a) => a.label),
          i18n.language,
          (count) => t("liveUpdate.more", { count }),
        );
        const attributable = reread.trigger === "ping" && !reread.held;
        const subject = attributable
          ? liveChangeSubject(before, next, {
              api: t("liveUpdate.subject.api"),
              mcp: t("liveUpdate.subject.mcp"),
              ext: t("liveUpdate.subject.ext"),
              system: t("liveUpdate.subject.system"),
            })
          : null;
        showLiveToast(
          subject
            ? t("liveUpdate.bySubject", { name: subject, areas: list })
            : t("liveUpdate.noSubject", { count: areas.length, areas: list }),
          areas.find((a) => a.anchor !== null)?.anchor ?? null,
        );
      } catch {
        // A toast that cannot be worded is left out; the card is stored.
      }
    },
    [i18n.language, t, showLiveToast],
  );
  const onLiveReloaded = useCallback(() => {
    setRelLifecycleRefresh((n) => n + 1);
    const keys = bumpListRefresh(LIVE_LISTS);
    listWatchRef.current = armListWatchRef.current
      ? { tokens: { ...keys }, changed: [] }
      : null;
    armListWatchRef.current = false;
  }, [bumpListRefresh]);
  const reportLiveList = useCallback<ReportLiveList>(
    (key, signature, trigger) => {
      const before = listSignaturesRef.current.get(key);
      // Every report is the new baseline, whatever happens below: the page
      // compares with what the viewer sees.
      listSignaturesRef.current.set(key, signature);
      const watch = listWatchRef.current;
      if (!watch) return;
      const token = watch.tokens[key];
      if (token === undefined) return;
      // Only the reload a live re-read started speaks, and only once. A report
      // from anything else while that reload is due — the section's own reload
      // after a write, Retry, an edit in place — superseded it: the list may
      // now hold someone else's change mixed with the viewer's, and it is
      // taken into the baseline without a word. Deliberate: silence over a
      // toast that could credit someone else with the viewer's own change.
      delete watch.tokens[key];
      if (trigger !== token) return;
      // The first load is the starting point, never a change.
      if (before === undefined || before === signature) return;
      // A write of the viewer's own is out or just landed: the change is
      // absorbed into the baseline above, unannounced, for the same reason.
      if (liveRef.current?.isOwnWriteActive()) return;
      if (!watch.changed.includes(key)) watch.changed.push(key);
      const changed = LIVE_LISTS.filter((k) => watch.changed.includes(k));
      const message =
        changed.length === 1
          ? t(LIST_MESSAGES[changed[0]])
          : t("liveUpdate.listsUpdated", {
              lists: formatAreaList(
                changed.map((k) => t(LIST_TITLES[k])),
                i18n.language,
                (count) => t("liveUpdate.more", { count }),
              ),
            });
      showLiveToast(message, LIST_ANCHORS[changed[0]]);
    },
    [t, i18n.language, showLiveToast],
  );
  const closeLiveToast = useCallback(
    (_event?: unknown, reason?: SnackbarCloseReason) => {
      // Only its own timer closes it (and the Close / Show buttons): a click
      // elsewhere, or Escape closing a popover, is not a dismissal.
      if (reason !== undefined && reason !== "timeout") return;
      setLiveToast(null);
    },
    [],
  );
  // Show: open the Card tab, expand the section and scroll to it — the
  // data-quality jump's path, without asking the section to edit. Negative
  // nonces, so they never collide with the host's jump nonces.
  const jumpNonceRef = useRef(0);
  const jumpTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (jumpTimerRef.current !== null) clearTimeout(jumpTimerRef.current);
    },
    [],
  );
  const showLiveChange = (anchor: string) => {
    setLiveToast(null);
    setRequestedTab("card");
    jumpNonceRef.current -= 1;
    setExpandRequest({ anchor, nonce: jumpNonceRef.current });
    if (jumpTimerRef.current !== null) clearTimeout(jumpTimerRef.current);
    jumpTimerRef.current = setTimeout(() => {
      jumpTimerRef.current = null;
      document.getElementById(anchor)?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, FOCUS_SCROLL_DELAY_MS);
  };

  const live = useLiveCardUpdates(
    card.id,
    onLiveCardUpdate,
    pauseLiveUpdates,
    onLiveReloaded,
    (anchor) => onSaveOriginRef.current?.(anchor),
  );
  useEffect(() => {
    liveRef.current = live;
  }, [live]);
  const { ownWrite, trackOwnWrite } = live;
  useEffect(() => {
    if (!liveUpdatesRef) return;
    liveUpdatesRef.current = live;
    return () => {
      if (liveUpdatesRef.current === live) liveUpdatesRef.current = null;
    };
  }, [live, liveUpdatesRef]);
  // One stable tracker per section, so the context value never changes identity.
  const ownWriteFrom = useMemo(() => {
    const trackers = new Map<string, TrackOwnCardWrite>();
    /** `null`: a section with no anchor of its own (the gain plays at the pill). */
    return (anchor: string | null) => {
      const key = anchor ?? "";
      let cb = trackers.get(key);
      if (!cb) {
        cb = (run) => trackOwnWrite(run, anchor);
        trackers.set(key, cb);
      }
      return cb;
    };
  }, [trackOwnWrite]);
  const patchCard = useCallback(
    async (updates: Record<string, unknown>, anchor: string | null) => {
      const updated = await ownWrite(() => api.patch<Card>(`/cards/${card.id}`, updates));
      if (anchor) onSaveOriginRef.current?.(anchor);
      onCardUpdate(updated);
    },
    [card.id, onCardUpdate, ownWrite],
  );
  const refreshCard = useCallback(
    async (anchor: string) => {
      const updated = await ownWrite(() => api.get<Card>(`/cards/${card.id}`));
      onSaveOriginRef.current?.(anchor);
      onCardUpdate(updated);
    },
    [card.id, onCardUpdate, ownWrite],
  );
  // The End of Life section: no origin, the gain plays at the pill.
  const handleUpdate = useCallback(
    (updates: Record<string, unknown>) => patchCard(updates, null),
    [patchCard],
  );
  // One stable callback per section and kind, rebuilt only with the card.
  const { saveFrom, refreshFrom } = useMemo(() => {
    const saves = new Map<string, (updates: Record<string, unknown>) => Promise<void>>();
    const refreshes = new Map<string, () => Promise<void>>();
    return {
      /** A section's save: PATCH the card, then report `anchor` and update. */
      saveFrom: (anchor: string) => {
        let cb = saves.get(anchor);
        if (!cb) {
          cb = (updates: Record<string, unknown>) => patchCard(updates, anchor);
          saves.set(anchor, cb);
        }
        return cb;
      },
      /** A section that saved on its own: refetch the card, report `anchor`. */
      refreshFrom: (anchor: string) => {
        let cb = refreshes.get(anchor);
        if (!cb) {
          cb = () => refreshCard(anchor);
          refreshes.set(anchor, cb);
        }
        return cb;
      },
    };
  }, [patchCard, refreshCard]);

  // Relation dates saved in one place show in the other: the Relations section
  // reloads the relation lifecycles panel, and the panel reloads the Relations
  // section. Both also refetch the card, whose data quality score counts only
  // relations in effect today.
  const refreshRelationsCard = refreshFrom(sectionAnchor("relations"));
  const refreshLifecycleCard = refreshFrom(sectionAnchor("lifecycle"));
  const onRelationsSectionChange = useCallback(() => {
    setRelLifecycleRefresh((n) => n + 1);
    return refreshRelationsCard();
  }, [refreshRelationsCard]);
  const onRelationLifecyclesChange = useCallback(() => {
    bumpRelRefresh();
    void refreshLifecycleCard();
  }, [bumpRelRefresh, refreshLifecycleCard]);

  // Track which sections have unsaved edits so the page can warn on navigation
  // (#843). Each editable section reports its dirty state under a stable key;
  // we bubble a single boolean up whenever the "any dirty" state flips.
  // `onDirtyChange` is read through a ref so `registerDirty` (and the per-key
  // callbacks derived from it) keep a stable identity and don't re-trigger each
  // section's dirty-reporting effect on every render.
  const onDirtyChangeRef = useRef(onDirtyChange);
  useEffect(() => {
    onDirtyChangeRef.current = onDirtyChange;
  }, [onDirtyChange]);
  const dirtySectionsRef = useRef<Set<string>>(new Set());
  const dirtyCbCacheRef = useRef<Map<string, (dirty: boolean) => void>>(
    new Map(),
  );
  const registerDirty = useCallback((key: string, dirty: boolean) => {
    const set = dirtySectionsRef.current;
    const wasEmpty = set.size === 0;
    if (dirty) set.add(key);
    else set.delete(key);
    const isEmpty = set.size === 0;
    if (wasEmpty !== isEmpty) onDirtyChangeRef.current?.(!isEmpty);
  }, []);
  const dirtyCb = useCallback(
    (key: string) => {
      let cb = dirtyCbCacheRef.current.get(key);
      if (!cb) {
        cb = (dirty: boolean) => registerDirty(key, dirty);
        dirtyCbCacheRef.current.set(key, cb);
      }
      return cb;
    },
    [registerDirty],
  );

  const renderSection = (key: string) => {
    if (secHidden(key)) return null;
    const exp = secExpanded(key, sectionDefaultExpanded(key));

    if (key === "description") {
      return (
        <ErrorBoundary key={key} label="Description" inline>
          <DescriptionSection
            card={card}
            onSave={saveFrom(sectionAnchor("description"))}
            canEdit={perms.can_edit}
            initialExpanded={exp}
            extraFields={
              descExtraFields.length > 0 ? descExtraFields : undefined
            }
            currencyFmt={currencyFmt}
            onAiSuggest={onAiSuggest}
            aiBusy={aiBusy}
            onDirtyChange={dirtyCb("description")}
            onEditingChange={live.editingCb("description")}
            calculatedFieldKeys={calcFieldKeys}
            expandOn={expandOn(sectionAnchor("description"))}
            editOn={editOn(sectionAnchor("description"))}
          />
        </ErrorBoundary>
      );
    }
    if (key === "eol") {
      return (
        <ErrorBoundary key={key} label="End of Life" inline>
          {/* `undefined` keeps EolLinkSection's own default (expand only when a
              product is linked); an explicit setting overrides it. */}
          <EolLinkSection
            card={card}
            onSave={handleUpdate}
            initialExpanded={secRaw("eol")}
            canEdit={perms.can_edit}
          />
        </ErrorBoundary>
      );
    }
    if (key === "lifecycle") {
      return (
        <ErrorBoundary key={key} label="Lifecycle" inline>
          <LifecycleSection
            card={card}
            onSave={saveFrom(sectionAnchor("lifecycle"))}
            canEdit={perms.can_edit}
            initialExpanded={exp}
            onDirtyChange={dirtyCb("lifecycle")}
            onEditingChange={live.editingCb("lifecycle")}
            expandOn={expandOn(sectionAnchor("lifecycle"))}
            editOn={editOn(sectionAnchor("lifecycle"))}
            maintained={card.lifecycle_maintained ?? null}
            footer={
              <OwnCardWriteContext.Provider value={ownWriteFrom(sectionAnchor("lifecycle"))}>
                <RelationLifecyclesPanel
                  cardId={card.id}
                  cardTypeKey={card.type}
                  cardLifecycle={card.lifecycle}
                  canManageRelations={perms.can_manage_relations}
                  refreshKey={relLifecycleRefresh}
                  onChanged={onRelationLifecyclesChange}
                />
              </OwnCardWriteContext.Provider>
            }
          />
        </ErrorBoundary>
      );
    }
    if (key === "hierarchy") {
      return (
        <ErrorBoundary key={key} label="Hierarchy" inline>
          <OwnCardWriteContext.Provider value={ownWriteFrom(sectionAnchor("hierarchy"))}>
            <HierarchySection
              card={card}
              onUpdate={refreshFrom(sectionAnchor("hierarchy"))}
              canEdit={perms.can_edit}
              initialExpanded={exp}
              refreshKey={hierarchyRefresh}
              expandOn={expandOn(sectionAnchor("hierarchy"))}
            />
          </OwnCardWriteContext.Provider>
        </ErrorBoundary>
      );
    }
    if (key === "successors") {
      return (
        <ErrorBoundary key={key} label="Successors" inline>
          <OwnCardWriteContext.Provider value={ownWriteFrom(null)}>
            <SuccessorsSection
              card={card}
              canEdit={perms.can_manage_relations}
              initialExpanded={exp}
              refreshKey={successorsRefresh}
              expandOn={expandOn(sectionAnchor("successors"))}
            />
          </OwnCardWriteContext.Provider>
        </ErrorBoundary>
      );
    }
    if (key === "tags") {
      return (
        <ErrorBoundary key={key} label="Tags" inline>
          <OwnCardWriteContext.Provider value={ownWriteFrom(sectionAnchor("tags"))}>
            <TagsSection
              card={card}
              onUpdate={refreshFrom(sectionAnchor("tags"))}
              canEdit={perms.can_edit}
              initialExpanded={exp}
              expandOn={expandOn(sectionAnchor("tags"))}
              editOn={editOn(sectionAnchor("tags"))}
              onEditingChange={live.editingCb("tags")}
            />
          </OwnCardWriteContext.Provider>
        </ErrorBoundary>
      );
    }
    if (key === "relations") {
      return (
        <ErrorBoundary key={key} label="Relations" inline>
          <OwnCardWriteContext.Provider value={ownWriteFrom(sectionAnchor("relations"))}>
            <RelationsSection
              fsId={card.id}
              cardTypeKey={card.type}
              cardSubtype={card.subtype}
              refreshKey={relRefresh}
              canManageRelations={perms.can_manage_relations}
              initialExpanded={exp}
              onCardUpdate={onRelationsSectionChange}
              expandOn={expandOn(sectionAnchor("relations"))}
              editOn={editOn(sectionAnchor("relations"))}
              cardLifecycle={card.lifecycle}
            />
          </OwnCardWriteContext.Provider>
        </ErrorBoundary>
      );
    }
    if (key.startsWith("custom:")) {
      const idx = parseInt(key.split(":")[1], 10);
      const section = customSections[idx];
      if (!section) return null;
      // Skip section if all its fields are hidden for the active subtype
      if (allFieldsHidden(section, hiddenFieldKeys)) return null;
      return (
        <ErrorBoundary key={key} label={section.section}>
          <OwnCardWriteContext.Provider
            value={ownWriteFrom(customSectionAnchor(section.section))}
          >
            <AttributeSection
              section={section}
              card={card}
              onSave={saveFrom(customSectionAnchor(section.section))}
              onRelationChange={() => {
                bumpRelRefresh();
                setRelLifecycleRefresh((n) => n + 1);
              }}
              canEdit={perms.can_edit}
              calculatedFieldKeys={calcFieldKeys}
              initialExpanded={exp}
              hiddenFieldKeys={hiddenFieldKeys}
              canViewCosts={perms.can_view_costs}
              onDirtyChange={dirtyCb(key)}
              onEditingChange={live.editingCb(key)}
              expandOn={expandOn(customSectionAnchor(section.section))}
              editOn={editOn(customSectionAnchor(section.section))}
            />
          </OwnCardWriteContext.Provider>
        </ErrorBoundary>
      );
    }
    return null;
  };

  const tabKeys = cardTabKeys({
    cardType: card.type,
    showBpmTabs,
    showPpmTab,
    ppmEnabled,
    grcEnabled,
    canViewRisks,
    risksCount,
    canViewCompliance,
    complianceCount,
    canViewSoaw: can("soaw.view"),
    canViewAdr,
    adrCount,
    canManageAdrLinks: perms.can_manage_adr_links,
  });

  // Extension-contributed tabs render at the very end of the strip,
  // filtered by card type (appliesTo) and app-level permission.
  const uiExtensions = useExtensionUI();
  const extensionTabs = visibleExtensionTabs(uiExtensions, card.type, (permission) =>
    hasPermission(user?.permissions, permission),
  );
  // A tab that vanished (a count settled at 0) or never existed opens the
  // Card tab rather than leaving the strip with no selection.
  const tab = resolveCardTab(requestedTab, [
    ...tabKeys,
    ...extensionTabs.map((x) => x.value),
  ]);
  useEffect(() => {
    cardTabShownRef.current = tab === "card";
    // Leaving the Card tab unmounts the list sections, abandoning any reload a
    // re-read started; on return they load again with the SAME refresh key,
    // which must not pass for that re-read's reload minutes later — over
    // whatever the viewer changed meanwhile. That load is a new baseline.
    if (tab !== "card") listWatchRef.current = null;
  }, [tab]);

  const { hasUpdates, noteVisit } = useCardTabActivity(card.id, user?.id);

  // Note which tabs the user has opened during this visit. The dots stay
  // visible for the whole visit — noteVisit buffers the timestamps and the
  // hook flushes them to localStorage on unmount / beforeunload so the
  // *next* visit starts fresh.
  useEffect(() => {
    if (notesVisit(tab)) noteVisit(tab);
  }, [tab, card.id, noteVisit]);

  const renderTabLabel = (key: string, label: string) => {
    if (!hasUpdates(key)) return label;
    return (
      <Badge
        variant="dot"
        color="primary"
        title={t("tabs.newActivity")}
        slotProps={{ badge: { "aria-hidden": "true" } }}
        sx={{ "& .MuiBadge-dot": { right: -6, top: 6 } }}
      >
        {label}
      </Badge>
    );
  };

  return (
    <>
      {/* Headless extension field-visibility providers (render null). Stable
          list + stable key per extension so each provider's hooks keep order.
          Each runs inside ExtensionBoundary so a crash can't blank the card. */}
      {fieldVisibilityProviders.map(({ extKey, provider: Provider }) => (
        <ExtensionBoundary key={`fv-${extKey}`} extensionKey={extKey}>
          <Provider card={card} report={reportHiddenFields} />
        </ExtensionBoundary>
      ))}

      {/* Generic extension slot (SDK 1.12): any extension can render header
          content on any card without a dedicated SDK extension point. Core owns
          the layout — one wrapping row, so several extensions' chips line up
          instead of each inventing its own full-width band. `&:empty` keeps the
          margin off a card nobody decorates (a contribution that has nothing to
          say renders null, and ExtensionBoundary adds no wrapper of its own). */}
      <Box
        data-testid="card-header-slot"
        sx={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          gap: 1,
          mb: 1.5,
          "&:empty": { display: "none" },
          // `align-items: center` centres a flex item's MARGIN box, not its
          // border box — so a contribution carrying its own bottom margin, as
          // every extension built before this row does to space a band it no
          // longer needs, renders visibly higher than a margin-less sibling.
          // The row owns the spacing (its gap and its own bottom margin), so
          // children contribute none, and core enforces that rather than
          // waiting for every installed bundle to be rebuilt.
          // Doubled parent selector for specificity: a single `& > *` ties with
          // the child's own emotion class at (0,1,0) and loses on source order.
          "&& > *": { margin: 0 },
        }}
      >
        <ExtensionSlot
          name="card.detail.header"
          context={{ cardId: card.id, cardType: card.type }}
        />
      </Box>

      {beforeTabs}

      <Tabs
        value={tab}
        onChange={(_, v: string) => {
          if (v === "ppm") {
            navigate(`/ppm/${card.id}`);
            return;
          }
          setRequestedTab(v);
        }}
        variant="scrollable"
        scrollButtons="auto"
        allowScrollButtonsMobile
        sx={{ borderBottom: 1, borderColor: "divider", mb: 2 }}
      >
        {tabKeys.map((key: CardTabKey) => (
          <Tab key={key} value={key} label={renderTabLabel(key, t(CARD_TAB_LABEL_KEYS[key]))} />
        ))}
        {extensionTabs.map(({ def, value }) => (
          <Tab key={value} value={value} label={def.label} />
        ))}
      </Tabs>

      {tab === "card" && (
        <LiveListChangeContext.Provider value={reportLiveList}>
          <Box sx={{ display: "flex", flexDirection: "column", gap: 1 }}>
            {bannerNames.length > 0 && (
              <Alert severity="warning">
                {t("requiredBanner", { fields: bannerNames.join(", ") })}
              </Alert>
            )}
            {sectionOrder.map(renderSection)}
            {showLdvSection && (
              <ErrorBoundary label="Dependencies" inline>
                <LayeredDependencySection cardId={card.id} />
              </ErrorBoundary>
            )}
          </Box>
        </LiveListChangeContext.Provider>
      )}
      {tab === "processFlow" && (
        <ErrorBoundary label="Process Flow">
          <MuiCard>
            <CardContent>
              <ProcessFlowTab
                processId={card.id}
                processName={card.name}
                initialSubTab={initialSubTab}
              />
            </CardContent>
          </MuiCard>
        </ErrorBoundary>
      )}
      {tab === "soaw" && (
        <ErrorBoundary label="SoAW">
          <MuiCard>
            <CardContent>
              {/* Create and delete are what `POST` / `DELETE /soaw` ask for:
                  `soaw.manage`, not the right to edit this card. */}
              <SoAWTab initiativeId={card.id} canManage={can("soaw.manage")} />
            </CardContent>
          </MuiCard>
        </ErrorBoundary>
      )}
      {tab === "assessments" && (
        <ErrorBoundary label="Assessments">
          <MuiCard>
            <CardContent>
              <ProcessAssessmentPanel processId={card.id} />
            </CardContent>
          </MuiCard>
        </ErrorBoundary>
      )}
      {tab === "comments" && (
        <ErrorBoundary label="Comments">
          <MuiCard>
            <CardContent>
              <CommentsTab
                fsId={card.id}
                canCreateComments={perms.can_create_comments}
              />
            </CardContent>
          </MuiCard>
        </ErrorBoundary>
      )}
      {tab === "todos" && (
        <ErrorBoundary label="Todos">
          <MuiCard>
            <CardContent>
              <TodosTab fsId={card.id} />
            </CardContent>
          </MuiCard>
        </ErrorBoundary>
      )}
      {tab === "stakeholders" && (
        <ErrorBoundary label="Stakeholders">
          <MuiCard id={tabAnchor("stakeholders")}>
            <CardContent>
              <StakeholdersTab
                card={card}
                onRefresh={refreshFrom(tabAnchor("stakeholders"))}
                canManageStakeholders={perms.can_manage_stakeholders}
                addOn={addRequest ?? undefined}
              />
            </CardContent>
          </MuiCard>
        </ErrorBoundary>
      )}
      {tab === "resources" && (
        <ErrorBoundary label="Resources">
          <MuiCard>
            <CardContent>
              <ResourcesTab
                fsId={card.id}
                canManageDocuments={perms.can_manage_documents}
                canManageDiagramLinks={perms.can_manage_diagram_links}
              />
            </CardContent>
          </MuiCard>
        </ErrorBoundary>
      )}
      {tab === "adrs" && (
        <ErrorBoundary label="ADRs">
          <MuiCard>
            <CardContent>
              <AdrsTab
                cardId={card.id}
                cardName={card.name}
                cardType={card.type}
                canManageAdrLinks={perms.can_manage_adr_links}
              />
            </CardContent>
          </MuiCard>
        </ErrorBoundary>
      )}
      {tab === "risks" && (
        <ErrorBoundary label="Risks">
          <MuiCard>
            <CardContent>
              <RisksTab cardId={card.id} />
            </CardContent>
          </MuiCard>
        </ErrorBoundary>
      )}
      {tab === "compliance" && (
        <ErrorBoundary label="Compliance">
          <MuiCard>
            <CardContent>
              <ComplianceTab cardId={card.id} />
            </CardContent>
          </MuiCard>
        </ErrorBoundary>
      )}
      {tab === "history" && (
        <ErrorBoundary label="History">
          <MuiCard>
            <CardContent>
              <HistoryTab fsId={card.id} cardType={card.type} />
            </CardContent>
          </MuiCard>
        </ErrorBoundary>
      )}
      {extensionTabs.map(({ extKey, def, value }) =>
        tab === value ? (
          <ExtensionBoundary key={value} extensionKey={extKey}>
            <MuiCard>
              <CardContent>
                <def.component cardId={card.id} cardType={card.type} />
              </CardContent>
            </MuiCard>
          </ExtensionBoundary>
        ) : null,
      )}

      {/* Somebody else changed this card: say who changed what. Polite, never
          focused, bottom-centre like the app's other toasts; above a drawer
          (the side panel) by the Snackbar's own z-index. A newer toast
          replaces this one (its key restarts the timer). */}
      {liveToast && (
        <Snackbar
          key={liveToast.nonce}
          open
          autoHideDuration={LIVE_TOAST_HIDE_MS}
          onClose={closeLiveToast}
          anchorOrigin={{ vertical: "bottom", horizontal: "center" }}
        >
          <Alert
            severity="info"
            variant="filled"
            role="status"
            aria-live="polite"
            data-testid="live-update-toast"
            sx={{ width: "100%", alignItems: "center" }}
            action={
              <>
                {liveToast.anchor !== null && (
                  <Button
                    color="inherit"
                    size="small"
                    onClick={() => showLiveChange(liveToast.anchor as string)}
                  >
                    {t("liveUpdate.show")}
                  </Button>
                )}
                <IconButton
                  color="inherit"
                  size="small"
                  aria-label={t("common:actions.close")}
                  onClick={() => closeLiveToast()}
                >
                  <MaterialSymbol icon="close" size={18} />
                </IconButton>
              </>
            }
          >
            {liveToast.message}
          </Alert>
        </Snackbar>
      )}
    </>
  );
}
