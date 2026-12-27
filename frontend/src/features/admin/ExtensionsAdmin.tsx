import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  LinearProgress,
  Stack,
  Switch,
  Tab,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Tabs,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { usePageSection } from "@/hooks/usePageTitle";
import { useSearchParams } from "react-router";

import { api, ApiError, isAbortError } from "@/api/client";
import { useLatestRequest } from "@/hooks/useLatestRequest";
import MaterialSymbol from "@/components/MaterialSymbol";
import { useDateFormat } from "@/hooks/useDateFormat";
import { invalidateExtensionCapabilities } from "@/hooks/useExtensionCapabilities";
import { invalidateCache as invalidateMetamodel } from "@/hooks/useMetamodel";

// Tab state rides the URL (and localStorage) so a refresh on the Installed
// tab does not bounce back to the Store — same pattern as GrcPage.
const TAB_KEYS = ["store", "installed"] as const;
type TabKey = (typeof TAB_KEYS)[number];
const TAB_STORAGE_KEY = "turboea.extensions.tab";

function readStoredTab(): TabKey | null {
  try {
    const v = localStorage.getItem(TAB_STORAGE_KEY);
    return v && TAB_KEYS.includes(v as TabKey) ? (v as TabKey) : null;
  } catch {
    return null;
  }
}
import { ExtensionBoundary, useExtensionUI } from "@/lib/extensionHost";
import EntitlementChip from "./extensions/EntitlementChip";
import OriginChip from "./extensions/OriginChip";
import ExtensionLogo from "./extensions/ExtensionLogo";
import StoreCheckStatusLine from "./extensions/StoreCheckStatusLine";
import StoreDetailDialog from "./extensions/StoreDetailDialog";
import StoreTile from "./extensions/StoreTile";
import { droppedEntitlements } from "./extensions/licenseErrors";
import CommunitySection from "./extensions/CommunitySection";
import { refusalMessage } from "./extensions/communityRules";
import RevokedNotice from "./extensions/RevokedNotice";
import TrustedPublishers from "./extensions/TrustedPublishers";
import UntrustedPublisherNotice from "./extensions/UntrustedPublisherNotice";
import {
  canBuy,
  installsWithoutLicence,
  licensingRelevant,
  pendingStoreUpdates,
  showFreeLabel,
  storeFilterTags,
} from "./extensions/storeActionRules";
import { groupStoreItems } from "./extensions/storeCategories";
import UpdateAllDialog from "./extensions/UpdateAllDialog";
import { useUpdateAll } from "./extensions/useUpdateAll";
import ExtensionChangelog from "@/components/ExtensionChangelog";
import type { BuyPlan, StoreActionHandlers } from "./extensions/StoreActions";
import {
  MODEL_TAGS,
  STATUS_COLOR,
  type ClaimResult,
  type ExtensionInfo,
  type ExtensionInstall,
  type ExtensionNotes,
  type LicenseInfo,
  type StoreCatalog,
  type StoreItem,
} from "./extensions/types";
import { brand } from "@/theme/tokens";

const POLL_MS = 2000;
const CLAIM_POLL_MS = 5000;
const CLAIM_MAX_POLLS = 120; // ~10 minutes
const TERMINAL = new Set(["previewed", "installed", "failed"]);

function makeClaimToken(): string {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  let bin = "";
  bytes.forEach((b) => {
    bin += String.fromCharCode(b);
  });
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/**
 * The "Install from file…" trigger. File and air-gapped installs go through
 * the same pipeline as a store install, and on an offline instance this is the
 * only way in at all.
 *
 * #1063 lifted it out of the foot of the Store tab into the page header; that
 * stopped it hiding below the whole catalogue, but left it reading as page
 * chrome, wedged between the title and the instance ID with five blocks of
 * prose between it and the tabs. It now rides the tab strip, which puts it
 * with the content it acts on rather than with the page title, keeps it on
 * both tabs and in every store state, and leaves it directly above the
 * notices that used to have to describe where it was.
 *
 * Module-level, not a closure inside the page: a component declared during
 * render is a new type on every render, so React would unmount and remount
 * the button (losing focus) each time the pipeline ticks.
 */
function InstallFromFileButton({
  onPick,
  busy,
  uploading,
  color,
  size,
}: {
  onPick: () => void;
  /** Anything in the install pipeline is running — the button is inert. */
  busy: boolean;
  /** This upload specifically is in flight — the button says so. */
  uploading: boolean;
  color?: "inherit";
  size?: "small";
}) {
  const { t } = useTranslation("admin");
  return (
    <Tooltip
      title={t(
        "extensions.store.installFromFileHint",
        "For air-gapped installs and self-built extensions: upload a signed .teax bundle, whether you received it from the vendor or built and signed it yourself.",
      )}
    >
      {/* A disabled button swallows the pointer events the Tooltip listens
          for, so the span keeps the hint reachable mid-upload. */}
      <span>
        <Button
          variant="outlined"
          color={color}
          size={size}
          onClick={onPick}
          disabled={busy}
          startIcon={
            uploading ? (
              <CircularProgress size={16} color="inherit" />
            ) : (
              <MaterialSymbol icon="upload" />
            )
          }
        >
          {uploading
            ? t("extensions.install.uploading", "Uploading…")
            : t("extensions.store.installFromFile", "Install from file…")}
        </Button>
      </span>
    </Tooltip>
  );
}

export default function ExtensionsAdmin() {
  const { t } = useTranslation("admin");

  const [searchParams, setSearchParams] = useSearchParams();
  const paramTab = searchParams.get("tab") as TabKey | null;
  const validParam = paramTab && TAB_KEYS.includes(paramTab) ? paramTab : null;
  // Priority: valid URL param > localStorage > default. localStorage is read
  // only once (lazy initializer) so it never fights a subsequent tab click.
  const [tab, setTab] = useState<TabKey>(
    () => validParam ?? readStoredTab() ?? "store",
  );
  usePageSection(
    t(tab === "store" ? "extensions.tabs.store" : "extensions.tabs.installed"),
  );

  useEffect(() => {
    if (validParam && validParam !== tab) setTab(validParam);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [validParam]);
  useEffect(() => {
    try {
      localStorage.setItem(TAB_STORAGE_KEY, tab);
    } catch {
      /* private mode etc. — the URL param still covers refreshes */
    }
  }, [tab]);

  const handleTabChange = (_: React.SyntheticEvent, val: string) => {
    const next = val as TabKey;
    setTab(next);
    const params = new URLSearchParams(searchParams);
    if (next === "store") params.delete("tab");
    else params.set("tab", next);
    setSearchParams(params, { replace: true });
  };
  // Entitlement/license dates follow the app-wide configured date format
  // (Admin → Settings), never the browser locale.
  const { formatDate: fmtDate } = useDateFormat();
  const [extensions, setExtensions] = useState<ExtensionInfo[]>([]);
  const [license, setLicense] = useState<LicenseInfo | null>(null);
  const [catalog, setCatalog] = useState<StoreCatalog | null>(null);
  // Store extensions are free: licence and purchase prompts show only where a
  // licence exists, an installed extension needs one, or something is for sale.
  // The "Free" label follows the same verdict — beside nothing that is not
  // free it says nothing — on the Installed rows, the tiles, the detail dialog
  // and the tag filter alike.
  const licensing = licensingRelevant(license, extensions, catalog);
  const showFree = showFreeLabel(licensing);
  // Multi-select AND filter over the catalogue's category tags. Empty = All.
  const [activeTags, setActiveTags] = useState<string[]>([]);
  const allTags = useMemo(() => {
    const union = new Set(
      (catalog?.items ?? []).flatMap((item) => item.tags ?? []),
    );
    return storeFilterTags(
      [
        ...MODEL_TAGS.filter((tag) => union.has(tag)),
        ...[...union].filter((tag) => !MODEL_TAGS.includes(tag)).sort(),
      ],
      licensing,
    );
  }, [catalog, licensing]);
  // A hidden pill is never applied either: a `free` tag picked while it was
  // offered stops filtering once its pill is gone.
  const appliedTags = useMemo(
    () => storeFilterTags(activeTags, licensing),
    [activeTags, licensing],
  );
  const filteredItems = useMemo(() => {
    const items = catalog?.items ?? [];
    if (appliedTags.length === 0) return items;
    return items.filter((item) =>
      appliedTags.every((tag) => (item.tags ?? []).includes(tag)),
    );
  }, [catalog, appliedTags]);
  const toggleTag = (tag: string) =>
    setActiveTags((current) =>
      current.includes(tag)
        ? current.filter((t) => t !== tag)
        : [...current, tag],
    );
  // Sections are cut AFTER the tag filter so a filtered-out section simply
  // disappears with its heading.
  const storeGroups = useMemo(
    () => groupStoreItems(filteredItems),
    [filteredItems],
  );
  // key -> the installed bundle's own logo, for catalogue items already
  // installed here. The bundle artwork wins over the catalogue's: it is what
  // this instance actually runs, and it resolves with the store unreachable.
  const installedLogos = useMemo(() => {
    const map: Record<string, string | null | undefined> = {};
    for (const ext of extensions) map[ext.key] = ext.logo_url;
    return map;
  }, [extensions]);
  // An update paused for confirmation: the administrator reads what the
  // release contains before it is applied. Only ever set for an UPDATE — a
  // first install has no "what changed" to show and stays one click.
  const [updateConfirm, setUpdateConfirm] = useState<{
    id: string;
    name: string;
    notes: ExtensionNotes;
  } | null>(null);
  const [updateNotesBusy, setUpdateNotesBusy] = useState(false);
  const [downgradeConfirm, setDowngradeConfirm] = useState<{
    id: string;
    from: string;
    to: string;
  } | null>(null);
  const [instanceId, setInstanceId] = useState("");
  const [instanceCopied, setInstanceCopied] = useState(false);
  const [storeBusyKey, setStoreBusyKey] = useState<string | null>(null);
  // The store item whose install/update owns the current pipeline. Unlike
  // `storeBusyKey` (which spans only the POST that starts it) this survives
  // the whole download → verify → preview → apply run, so the button the
  // admin pressed keeps its spinner until something actually happened.
  const [activeStoreKey, setActiveStoreKey] = useState<string | null>(null);
  // Per-row in-flight markers for the Installed tab's own actions.
  const [toggleBusyKey, setToggleBusyKey] = useState<string | null>(null);
  const [uninstallBusy, setUninstallBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // License dialog: opened from the install gate (with a store item to buy)
  // or from per-row "Enter license…" (gateItem null).
  const [licenseDialogOpen, setLicenseDialogOpen] = useState(false);
  const [gateItem, setGateItem] = useState<StoreItem | null>(null);

  // Store details dialog. The KEY, not the item: the catalogue is refetched
  // after a purchase or an install, and holding the object would leave the
  // open dialog showing the entitlement and buttons from before it landed.
  const [detailKey, setDetailKey] = useState<string | null>(null);
  const [licenseText, setLicenseText] = useState("");
  const [licenseBusy, setLicenseBusy] = useState(false);
  const [licenseError, setLicenseError] = useState<string | null>(null);
  const licenseFileRef = useRef<HTMLInputElement>(null);
  // Set when a license was refused with 409 entitlement_downgrade: it drops
  // entitlements the current one still covers, so the admin must confirm
  // before the replace lapses them. Exactly one source: `text` for a pasted
  // license, `claim` for one a purchase brought back from the store.
  const [downgrade, setDowngrade] = useState<{
    text?: string;
    claim?: { token: string; itemKey: string };
    dropped: string[];
  } | null>(null);

  // Purchase claim polling (Buy → Stripe tab → poll until license lands).
  const [claiming, setClaiming] = useState<{
    token: string;
    itemKey: string;
  } | null>(null);
  const claimPollRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const claimCountRef = useRef(0);

  // Bundle install pipeline (shared by store install + manual upload).
  const [install, setInstall] = useState<ExtensionInstall | null>(null);
  // Bumped when an install or uninstall lands, or a publisher is trusted or
  // removed, so the Community section and the trusted publishers, which load
  // on their own, re-read what is installed and trusted.
  const [communityRev, setCommunityRev] = useState(0);
  const [installBusy, setInstallBusy] = useState(false);
  const [installError, setInstallError] = useState<string | null>(null);
  const bundleFileRef = useRef<HTMLInputElement>(null);
  const pollRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Each status read runs as the newest request: a reply still in flight when
  // its poll was cleared (Discard, Close, a newer run) belongs to nobody and is
  // aborted and dropped.
  const pollRequest = useLatestRequest();

  // Continue an install automatically once its license arrives.
  const pendingInstallRef = useRef<string | null>(null);

  // Store installs are one-click: a trusted, signed catalogue bundle
  // auto-applies straight through "previewed" to "installed" (unless the
  // dry-run preview reports failures). Manual .teax uploads keep the
  // explicit preview → Install step, where reviewing the diff matters.
  const autoApplyRef = useRef(false);

  const [uninstallKey, setUninstallKey] = useState<string | null>(null);
  const [renewBusy, setRenewBusy] = useState(false);
  const [manageBusy, setManageBusy] = useState(false);
  const [removeLicenseOpen, setRemoveLicenseOpen] = useState(false);
  const [removeLicenseBusy, setRemoveLicenseBusy] = useState(false);
  // When a file-uploaded extension can't be applied for lack of a license,
  // remember which install to retry once the license lands (so the admin
  // never has to leave the flow for the Installed tab). applyGate drives the
  // dialog copy for that case.
  const pendingApplyRef = useRef<string | null>(null);
  const [applyGate, setApplyGate] = useState(false);

  const clearPoll = useCallback(() => {
    pollRequest.cancel();
    if (pollRef.current) {
      clearTimeout(pollRef.current);
      pollRef.current = null;
    }
  },
  // Stryker disable next-line ArrayDeclaration: pollRequest is identity-stable, so the deps only satisfy the lint rule
  [pollRequest]);

  const clearClaimPoll = useCallback(() => {
    if (claimPollRef.current) {
      clearTimeout(claimPollRef.current);
      claimPollRef.current = null;
    }
  }, []);

  useEffect(
    () => () => {
      clearPoll();
      clearClaimPoll();
    },
    [clearPoll, clearClaimPoll],
  );

  const loadAll = useCallback(async () => {
    try {
      const [exts, lic, cat, inst] = await Promise.all([
        api.get<ExtensionInfo[]>("/admin/extensions"),
        api.get<LicenseInfo>("/admin/extensions/license").catch(() => null),
        api
          .get<StoreCatalog>("/admin/extensions/store/catalog")
          .catch(() => null),
        api
          .get<{ instance_id: string }>("/admin/extensions/instance")
          .catch(() => null),
      ]);
      setExtensions(exts);
      setLicense(lic);
      setCatalog(cat);
      setInstanceId(inst?.instance_id ?? "");
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  // A publisher was trusted or removed: whether an installed extension's
  // publisher is trusted has changed with it. Only the installed list is read
  // again, so the notice does not wait for the store catalogue.
  const trustRequest = useLatestRequest();
  const refreshAfterTrustChange = useCallback(() => {
    setCommunityRev((n) => n + 1);
    void trustRequest.run(async ({ signal, isCurrent }) => {
      try {
        const exts = await api.get<ExtensionInfo[]>("/admin/extensions", { signal });
        if (isCurrent()) setExtensions(exts);
      } catch (e) {
        if (isCurrent()) setError(e instanceof Error ? e.message : String(e));
      }
    });
  }, [trustRequest]);

  // What the page and the app re-read once an install, or a batch of updates,
  // has landed.
  const refreshAfterInstall = useCallback(() => {
    // Content packs can add card types — refresh the metamodel cache.
    void invalidateMetamodel();
    // A newly installed extension may grant metamodel authoring
    // capabilities — drop the capability cache so they appear without
    // a full page reload.
    invalidateExtensionCapabilities();
    void loadAll();
    setCommunityRev((n) => n + 1);
  }, [loadAll]);

  // "Update all": every store update that needs no answer from the admin, one
  // after another through the same routes, from one review.
  const updateAll = useUpdateAll(refreshAfterInstall);
  const [updateAllOpen, setUpdateAllOpen] = useState(false);
  const pendingUpdates = useMemo(() => pendingStoreUpdates(catalog), [catalog]);

  const applyInstall = useCallback(
    async (id: string, opts?: { confirmDowngrade?: boolean }) => {
      setInstallBusy(true);
      setInstallError(null);
      try {
        const updated = opts?.confirmDowngrade
          ? await api.post<ExtensionInstall>(
              `/admin/extensions/install/${id}/apply`,
              {
                confirm_downgrade: true,
              },
            )
          : await api.post<ExtensionInstall>(
              `/admin/extensions/install/${id}/apply`,
            );
        setInstall(updated);
        poll(updated.id);
      } catch (err) {
        // Not-yet-licensed extension (backend 403): don't dump an error and
        // send the admin to the Installed tab — open the license dialog right
        // here and retry the apply automatically once the license is applied.
        if (err instanceof ApiError && err.status === 403) {
          pendingApplyRef.current = id;
          setGateItem(null);
          setLicenseError(null);
          setApplyGate(true);
          setLicenseDialogOpen(true);
        } else if (
          err instanceof ApiError &&
          err.status === 409 &&
          typeof err.detail === "object" &&
          err.detail !== null &&
          (err.detail as { code?: string }).code === "version_downgrade"
        ) {
          // Belt-and-braces: the server recomputed a downgrade the client
          // missed — surface the same confirmation dialog.
          const detail = err.detail as { installed?: string; bundle?: string };
          autoApplyRef.current = false;
          setDowngradeConfirm({
            id,
            from: detail.installed ?? "?",
            to: detail.bundle ?? "?",
          });
        } else {
          setInstallError(err instanceof Error ? err.message : String(err));
        }
      } finally {
        setInstallBusy(false);
      }
    },
    // poll is defined below; referenced lazily via pollFnRef to avoid a cycle.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  /**
   * Pause an update on its preview and show what the release contains.
   *
   * The bundle's own notes are already in the preview, so the dialog opens
   * immediately with them. Only when the bundle carries none — every bundle
   * published before per-extension changelogs existed — is the store's feed
   * asked, which is the source that covers those. A failure there is not an
   * error: the dialog just shows the honest empty state and still offers
   * Install and Cancel.
   */
  const openUpdateConfirm = useCallback(
    async (next: ExtensionInstall) => {
      const stamped = next.diff?.changelog;
      if (!stamped) return;
      const key = next.extension_key ?? "";
      // No key at all: the bundle's file name, as the install dialog does.
      const name =
        catalog?.items.find((i) => i.key === key)?.name ??
        extensions.find((e) => e.key === key)?.name ??
        (key || next.filename);
      setUpdateConfirm({ id: next.id, name, notes: stamped });
      if (stamped.notes || !key) return;

      setUpdateNotesBusy(true);
      try {
        const params = new URLSearchParams({ version: stamped.version });
        if (stamped.from_version)
          params.set("from_version", stamped.from_version);
        const fetched = await api.get<ExtensionNotes>(
          `/admin/extensions/store/changelog/${encodeURIComponent(key)}?${params}`,
        );
        if (fetched.notes) {
          setUpdateConfirm((prev) =>
            prev?.id === next.id ? { ...prev, notes: fetched } : prev,
          );
        }
      } catch {
        /* the store is optional — the empty state is a valid answer */
      } finally {
        setUpdateNotesBusy(false);
      }
    },
    [catalog, extensions],
  );

  const poll = useCallback(
    (id: string) => {
      clearPoll();
      pollRef.current = setTimeout(() => {
        void pollRequest.run(async ({ signal, isCurrent }) => {
          try {
            // Stryker disable next-line ObjectLiteral: the signal only cancels the request on the wire; the stale-reply guard, which is what the tests pin, is isCurrent()
            const next = await api.get<ExtensionInstall>(`/admin/extensions/install/${id}`, {
              signal,
            });
            if (!isCurrent()) return;
            setInstall(next);
            if (!TERMINAL.has(next.status)) {
              poll(id);
              return;
            }
            if (next.status === "installed") {
              autoApplyRef.current = false;
              refreshAfterInstall();
            } else if (next.status === "previewed" && autoApplyRef.current) {
              // One-click store install: apply automatically unless the
              // dry-run flagged failures (then fall back to manual review) or
              // this would be a version DOWNGRADE (then confirm explicitly).
              if (next.diff?.downgrade) {
                autoApplyRef.current = false;
                setDowngradeConfirm({ id: next.id, ...next.diff.downgrade });
              } else if (next.diff?.totals?.failed) {
                autoApplyRef.current = false;
              } else if (next.diff?.changelog?.from_version) {
                // An UPDATE, not a first install: stop and show what changes.
                // `from_version` comes from the backend, so this is the same
                // answer for a store update and a manual upload.
                autoApplyRef.current = false;
                void openUpdateConfirm(next);
              } else {
                void applyInstall(next.id);
              }
            } else if (next.status === "failed") {
              autoApplyRef.current = false;
            }
          } catch (e) {
            if (!isCurrent() || isAbortError(e)) return;
            setInstallError(e instanceof Error ? e.message : String(e));
          }
        });
      }, POLL_MS);
    },
    [clearPoll, pollRequest, refreshAfterInstall, applyInstall, openUpdateConfirm],
  );

  // One pipeline start for both catalogues. A store install is one-click
  // (auto-applies through the preview); a community install stops on the
  // preview so the admin reviews what an unreviewed extension adds or runs.
  const startCatalogInstall = useCallback(
    async (itemKey: string, source: "store" | "community") => {
      setStoreBusyKey(itemKey);
      setActiveStoreKey(itemKey);
      setInstallError(null);
      setInstall(null);
      autoApplyRef.current = source === "store";
      try {
        const created = await api.post<ExtensionInstall>(
          `/admin/extensions/${source}/install`,
          {
            key: itemKey,
          },
        );
        setInstall(created);
        poll(created.id);
      } catch (err) {
        autoApplyRef.current = false;
        setActiveStoreKey(null);
        setInstallError(
          refusalMessage(err, (code) =>
            t("extensions.community.refusedCode", "The install was refused ({{code}}).", {
              code,
            }),
          ),
        );
      } finally {
        setStoreBusyKey(null);
      }
    },
    [poll, t],
  );
  const startStoreInstall = useCallback(
    (itemKey: string) => startCatalogInstall(itemKey, "store"),
    [startCatalogInstall],
  );
  const startCommunityInstall = useCallback(
    (itemKey: string) => void startCatalogInstall(itemKey, "community"),
    [startCatalogInstall],
  );

  // Every opening starts from an empty paste and no error.
  const openLicenseDialog = (item: StoreItem | null) => {
    setGateItem(item);
    setLicenseText("");
    setLicenseError(null);
    setLicenseDialogOpen(true);
  };

  const closeLicenseDialog = useCallback(() => {
    setLicenseDialogOpen(false);
    setGateItem(null);
    setLicenseText("");
    setLicenseError(null);
    setDowngrade(null);
    pendingInstallRef.current = null;
    pendingApplyRef.current = null;
    setApplyGate(false);
  }, []);

  const submitLicense = async (text: string, confirm = false) => {
    setLicenseBusy(true);
    setLicenseError(null);
    try {
      await api.put("/admin/extensions/license", { text, confirm });
      setLicenseText("");
      // A new license can activate capability grants — drop the cache.
      invalidateExtensionCapabilities();
      await loadAll();
      const continueKey = pendingInstallRef.current;
      const continueApplyId = pendingApplyRef.current;
      setLicenseDialogOpen(false);
      setGateItem(null);
      setApplyGate(false);
      pendingInstallRef.current = null;
      pendingApplyRef.current = null;
      // Resume whatever the license was needed for: a store install, or the
      // just-uploaded file waiting to be applied.
      if (continueApplyId) void applyInstall(continueApplyId);
      else if (continueKey) void startStoreInstall(continueKey);
    } catch (e) {
      const dropped = droppedEntitlements(e);
      if (dropped) {
        setDowngrade({ text, dropped });
      } else {
        setLicenseError(e instanceof Error ? e.message : String(e));
      }
    } finally {
      setLicenseBusy(false);
    }
  };

  const handleLicenseFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    if (licenseFileRef.current) licenseFileRef.current.value = "";
    await submitLicense(text);
  };

  // A purchase's license is in effect: close what was waiting on it and
  // resume whatever the license was needed for, as a pasted one does — the
  // uploaded file waiting to be applied, or a store install.
  const finishClaim = useCallback(async () => {
    setClaiming(null);
    setNotice(
      t("extensions.store.purchaseApplied", "Purchase confirmed — license applied."),
    );
    await loadAll();
    const continueKey = pendingInstallRef.current;
    const continueApplyId = pendingApplyRef.current;
    setLicenseDialogOpen(false);
    setGateItem(null);
    setLicenseText("");
    setLicenseError(null);
    setApplyGate(false);
    pendingInstallRef.current = null;
    pendingApplyRef.current = null;
    if (continueApplyId) void applyInstall(continueApplyId);
    else if (continueKey) void startStoreInstall(continueKey);
  }, [loadAll, startStoreInstall, applyInstall, t]);

  const pollClaim = useCallback(
    (token: string, itemKey: string) => {
      clearClaimPoll();
      claimPollRef.current = setTimeout(async () => {
        try {
          const res = await api.post<ClaimResult>(
            "/admin/extensions/store/claim",
            { token },
          );
          if (res.status === "applied") {
            await finishClaim();
            return;
          }
        } catch (e) {
          const dropped = droppedEntitlements(e);
          if (dropped) {
            // The payment landed, but the purchased license would replace one
            // that still covers other extensions. Polling on would only end
            // in "no payment confirmation" for a checkout that did complete —
            // stop and ask, as a pasted license does. `claiming` stays set so
            // nothing offers the same purchase again meanwhile.
            setDowngrade({ claim: { token, itemKey }, dropped });
            return;
          }
          /* transient — keep polling */
        }
        claimCountRef.current += 1;
        if (claimCountRef.current >= CLAIM_MAX_POLLS) {
          setClaiming(null);
          setNotice(
            t(
              "extensions.store.claimTimeout",
              "No payment confirmation received. If you completed the checkout, paste the license from your email.",
            ),
          );
          return;
        }
        pollClaim(token, itemKey);
      }, CLAIM_POLL_MS);
    },
    [clearClaimPoll, finishClaim, t],
  );

  // A paid-for license that was not applied must not look like nothing
  // happened: say where it is.
  const leaveClaimUnapplied = () => {
    setClaiming(null);
    setNotice(
      t(
        "extensions.store.claimNotApplied",
        "Your purchase is confirmed, but its license was not applied. Paste the license from your confirmation email when you are ready.",
      ),
    );
  };

  // The admin confirmed that a purchased license may drop the entitlements
  // it does not carry: claim it again, this time saying so.
  const confirmClaim = async (token: string) => {
    setLicenseBusy(true);
    try {
      const res = await api.post<ClaimResult>("/admin/extensions/store/claim", {
        token,
        confirm: true,
      });
      if (res.status === "applied") {
        await finishClaim();
      } else {
        // The store answers a claim for a day; past that, the license is the
        // one in the confirmation email.
        leaveClaimUnapplied();
      }
    } catch (e) {
      setClaiming(null);
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLicenseBusy(false);
    }
  };

  // Close the downgrade confirmation without applying anything.
  const dismissDowngrade = () => {
    const pending = downgrade;
    setDowngrade(null);
    if (pending?.claim) leaveClaimUnapplied();
  };

  // Open a Stripe checkout link (paid subscription or no-card trial) and
  // start polling the store's claim endpoint. The claim flow is mechanism-
  // agnostic: a completed trial checkout resolves to a license exactly like
  // a paid one.
  const openCheckout = (
    link: string,
    itemKey: string,
    kind: "buy" | "trial",
    // Which billing plan, when the listing sells two. The store defaults to
    // the yearly one, so it is sent only for the monthly alternative — an
    // older store that knows nothing about plans then behaves as before.
    plan?: "month",
  ) => {
    const token = makeClaimToken();
    // The instance ID rides along so the store can key the purchase to this
    // instance (composite licensing) — parsed off the end by the webhook
    // (fixed TEA-XXXX-XXXX-XXXX shape). Stripe allows [A-Za-z0-9_-] here.
    const ref = instanceId ? `${token}-${instanceId}` : token;
    // Prefer the store's server-created checkout: no typed instance-ID field
    // (the app passes it; the store stamps it onto the subscription and uses
    // the same token-instance client_reference_id, so the claim poll below
    // works identically). The static payment link stays as the fallback for
    // an unknown instance id — and the store itself falls back to it too.
    const storeBase = catalog?.store_url?.replace(/\/$/, "");
    let target: string;
    if (instanceId && storeBase) {
      target =
        `${storeBase}/checkout?item=${encodeURIComponent(itemKey)}` +
        `&kind=${kind}&ref=${token}&instance=${instanceId}` +
        (plan ? `&plan=${plan}` : "");
    } else {
      const sep = link.includes("?") ? "&" : "?";
      target = `${link}${sep}client_reference_id=${ref}`;
    }
    window.open(target, "_blank", "noopener");
    claimCountRef.current = 0;
    // Poll with the FULL ref: the store looks the checkout session up by an
    // EXACT client_reference_id match, so polling with the bare token while
    // the session carries token-instance never resolves ("waiting for
    // payment confirmation" forever, paid and trial alike).
    setClaiming({ token: ref, itemKey });
    pollClaim(ref, itemKey);
  };

  const handleBuy = (item: StoreItem, plan: BuyPlan = "year") => {
    // Each plan has its OWN Payment Link, which is the fallback when the
    // store cannot create a session — so pick the right one here, not just
    // the query parameter.
    const monthly = plan === "month";
    const link = monthly ? item.monthly_payment_link : item.payment_link;
    if (!link) return;
    openCheckout(link, item.key, "buy", monthly ? "month" : undefined);
  };

  const handleTrial = (item: StoreItem) => {
    if (!item.trial_link) return;
    openCheckout(item.trial_link, item.key, "trial");
  };

  const handleInstallClick = (item: StoreItem) => {
    if (installsWithoutLicence(item)) {
      // Free extensions (and already-entitled ones) install straight away —
      // no license needed.
      void startStoreInstall(item.key);
      return;
    }
    // Not entitled: ask for the license first, then continue automatically.
    pendingInstallRef.current = item.key;
    openLicenseDialog(item);
  };

  const handleBundleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setInstallBusy(true);
    setInstallError(null);
    setInstall(null);
    setActiveStoreKey(null); // a bespoke bundle is nobody's catalogue tile
    try {
      const created = await api.upload<ExtensionInstall>(
        "/admin/extensions/install",
        file,
      );
      setInstall(created);
      poll(created.id);
    } catch (err) {
      setInstallError(err instanceof Error ? err.message : String(err));
    } finally {
      setInstallBusy(false);
      if (bundleFileRef.current) bundleFileRef.current.value = "";
    }
  };

  const handleApply = async () => {
    if (!install) return;
    if (install.diff?.downgrade) {
      setDowngradeConfirm({ id: install.id, ...install.diff.downgrade });
      return;
    }
    await applyInstall(install.id);
  };

  // Dismiss the dialog without touching the server. NOT handleDiscard: the
  // DELETE drops the extension_installs row, which is the audit record of
  // what was installed and when — so a finished install is closed, never
  // discarded. Only a preview or a rejection is worth deleting.
  const closeInstall = () => {
    clearPoll();
    autoApplyRef.current = false;
    setInstall(null);
    setInstallError(null);
    setActiveStoreKey(null);
  };

  const handleDiscard = async () => {
    if (!install) return;
    clearPoll();
    try {
      await api.delete(`/admin/extensions/install/${install.id}`);
    } catch {
      /* best-effort cleanup */
    }
    closeInstall();
  };

  /**
   * Declining an update leaves nothing behind: the uploaded bundle is
   * discarded, so the Installed tab does not accumulate previewed rows for
   * updates nobody took.
   */
  const cancelUpdateConfirm = useCallback(async () => {
    const pending = updateConfirm;
    setUpdateConfirm(null);
    if (!pending) return;
    clearPoll();
    try {
      await api.delete(`/admin/extensions/install/${pending.id}`);
    } catch {
      /* best-effort cleanup */
    }
    autoApplyRef.current = false;
    setInstall(null);
    setInstallError(null);
    setActiveStoreKey(null);
  }, [updateConfirm, clearPoll]);

  const handleToggle = async (ext: ExtensionInfo) => {
    setToggleBusyKey(ext.key);
    try {
      await api.put(`/admin/extensions/${ext.key}/enabled`, {
        enabled: !ext.enabled,
      });
      invalidateExtensionCapabilities();
      await loadAll();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setToggleBusyKey(null);
    }
  };

  const handleUninstall = async () => {
    if (!uninstallKey) return;
    setUninstallBusy(true);
    try {
      await api.delete(`/admin/extensions/${uninstallKey}`);
      invalidateExtensionCapabilities();
      await loadAll();
      setCommunityRev((n) => n + 1);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setUninstallBusy(false);
      setUninstallKey(null);
    }
  };

  const handleRemoveLicense = async () => {
    setRemoveLicenseBusy(true);
    try {
      await api.delete("/admin/extensions/license");
      invalidateExtensionCapabilities();
      setNotice(
        t(
          "extensions.license.removed",
          "License removed. Licensed extensions are disabled until a license is applied — no data was deleted.",
        ),
      );
      await loadAll();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setRemoveLicenseBusy(false);
      setRemoveLicenseOpen(false);
    }
  };

  const handleRenew = async (key: string) => {
    setRenewBusy(true);
    try {
      const res = await api.post<{ refreshed: boolean }>(
        "/admin/extensions/store/refresh-license",
      );
      if (res.refreshed) {
        setNotice(
          t("extensions.rows.renewed", "License refreshed from the store."),
        );
        await loadAll();
      } else {
        // Manual license or nothing newer — fall back to the paste dialog.
        setNotice(
          t(
            "extensions.rows.nothingNew",
            "The store has no newer license — check your subscription, or paste a license file.",
          ),
        );
        // No subscription renews this one: the dialog then also offers to
        // buy it, which a lapsed hand-issued license otherwise never could.
        const item = (catalog?.items ?? []).find((i) => i.key === key);
        openLicenseDialog(
          item && canBuy(item, claiming?.itemKey ?? null) ? item : null,
        );
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setRenewBusy(false);
    }
  };

  // Open the store's billing portal (renewal date, cancel/restore
  // auto-renew, payment method, invoices) in a new tab. The backend proxies
  // the request so the license's renewal credential never reaches the
  // browser. Air-gapped instances get a friendly hint instead — they manage
  // via the link in their license emails.
  const handleManageSubscription = async () => {
    setManageBusy(true);
    try {
      const res = await api.post<{ url: string }>(
        "/admin/extensions/store/billing-portal",
      );
      window.open(res.url, "_blank", "noopener");
    } catch {
      setError(
        t(
          "extensions.license.manageUnreachable",
          "The extension store could not be reached. On an offline instance, use the Manage subscription link in your license email instead.",
        ),
      );
    } finally {
      setManageBusy(false);
    }
  };

  const restartKeys = extensions
    .filter((x) => x.status === "needs_restart")
    .map((x) => x.key);
  const needsRestart = restartKeys.length > 0;
  const isWorking = install ? !TERMINAL.has(install.status) : false;
  // During a one-click store install the "previewed" state is transient
  // (auto-apply kicks in), so treat it as still-working for the UI.
  const autoApplying =
    autoApplyRef.current &&
    install?.status === "previewed" &&
    !install.diff?.totals?.failed;
  const report = install?.result || install?.diff || null;

  // One busy truth for every install affordance on the page.
  //
  // `isWorking` alone is not it: "previewed" is a TERMINAL status, so during
  // a one-click store install the buttons re-enabled and dropped their
  // spinner in the middle of the run, right before the auto-apply POST.
  // `installBusy` covers that apply, `autoApplying` the gap around it.
  // An "Update all" run is the same pipeline driven by its own queue, so it
  // blocks the page the same way.
  const pipelineBusy =
    isWorking || autoApplying || installBusy || updateAll.status === "running";
  // One hidden input serves every trigger, so opening the picker is one
  // callback rather than a ref threaded through each of them.
  const pickBundleFile = useCallback(() => bundleFileRef.current?.click(), []);
  // Which item's button carries the spinner: the one being POSTed, or —
  // for the rest of the pipeline — whichever store item started it. A manual
  // file upload sets no key, so it disables the buttons without pretending
  // some tile is installing.
  const busyKey = storeBusyKey ?? (pipelineBusy ? activeStoreKey : null);
  // The pipeline owns ONE surface: a bespoke upload from the header, a store
  // one-click install and the Installed tab's update chip all land in the
  // same modal. Derived, never stored — the pipeline's own state decides
  // whether it is on screen, so no flag can drift out of sync with it, and
  // closing the dialog means clearing that state (closeInstall/handleDiscard).
  const installDialogOpen =
    install !== null ||
    installBusy ||
    storeBusyKey !== null ||
    installError !== null;

  // One handler bundle for the tile and the drawer, so the two surfaces
  // cannot end up wiring the same button to different things.
  const storeHandlers: StoreActionHandlers = {
    onInstall: handleInstallClick,
    onBuy: handleBuy,
    onTrial: handleTrial,
    busyKey,
    isWorking: pipelineBusy,
    claimingKey: claiming?.itemKey ?? null,
  };
  // Derived, never stored: a refetch after a purchase or an install must be
  // reflected in an open dialog rather than leaving it on a stale snapshot.
  const detailItem = useMemo(
    () =>
      detailKey
        ? ((catalog?.items ?? []).find((i) => i.key === detailKey) ?? null)
        : null,
    [catalog, detailKey],
  );

  const uiExtensions = useExtensionUI();
  const adminPanels = uiExtensions.flatMap(({ key, plugin }) =>
    (plugin.adminPanels ?? []).map((panel) => ({ extKey: key, panel })),
  );

  // The body of the install dialog: progress, then whatever the pipeline has
  // to show. The ACTIONS are deliberately not in here — they live in the
  // dialog's pinned DialogActions, which is the whole point of the modal:
  // the preview scrolls, "Install extension" does not scroll away with it.
  const installBody = (
    <>
      {installBusy && !install && (
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
          {t(
            "extensions.install.help",
            "Upload a signed .teax bundle. The signature is verified and a preview is shown before anything is applied — unsigned or tampered bundles are rejected.",
          )}
        </Typography>
      )}

      {(isWorking || autoApplying || (installBusy && !install)) && (
        <LinearProgress sx={{ mb: 2 }} />
      )}

      {installError && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {installError}
        </Alert>
      )}

      {install?.error_message && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {install.error_message}
        </Alert>
      )}

      {/* A manual upload stops here and reads the notes in place. A store
          update is paused by the confirm dialog instead, which shows the same
          component — so only one of the two ever renders them. */}
      {report?.changelog &&
        install?.status === "previewed" &&
        !updateConfirm && (
          <Box sx={{ mb: 2 }}>
            <ExtensionChangelog
              notes={report.changelog.notes}
              version={report.changelog.version}
              fromVersion={report.changelog.from_version}
              name={install?.extension_key ?? undefined}
              changelogUrl={report.changelog.changelog_url}
            />
          </Box>
        )}

      {report?.totals && (
        <Box sx={{ mb: 1 }}>
          <Typography variant="body2" sx={{ mb: 0.5 }}>
            {t("extensions.install.previewSummary", "Content preview")} —{" "}
            {t("extensions.install.created", "Created")}:{" "}
            {report.totals.created},{" "}
            {t("extensions.install.updated", "Updated")}:{" "}
            {report.totals.updated},{" "}
            {t("extensions.install.skipped", "Skipped")}:{" "}
            {report.totals.skipped}, {t("extensions.install.failed", "Failed")}:{" "}
            {report.totals.failed}
          </Typography>
          <Table size="small">
            <TableBody>
              {(report.sections ?? [])
                .filter((s) => s.created || s.updated || s.skipped || s.failed)
                .map((s) => (
                  <TableRow key={s.sheet}>
                    <TableCell>{s.sheet}</TableCell>
                    <TableCell align="right">
                      {s.created
                        ? t("extensions.install.nCreated", "{{n}} created", {
                            n: s.created,
                          })
                        : ""}
                    </TableCell>
                    <TableCell align="right">
                      {s.updated
                        ? t("extensions.install.nUpdated", "{{n}} updated", {
                            n: s.updated,
                          })
                        : ""}
                    </TableCell>
                    <TableCell align="right">
                      {s.skipped
                        ? t("extensions.install.nSkipped", "{{n}} skipped", {
                            n: s.skipped,
                          })
                        : ""}
                    </TableCell>
                    <TableCell align="right">
                      {s.failed ? (
                        <Chip size="small" color="error" label={s.failed} />
                      ) : (
                        ""
                      )}
                    </TableCell>
                  </TableRow>
                ))}
            </TableBody>
          </Table>
        </Box>
      )}

      {install?.status === "installed" && (
        <Alert severity="success" sx={{ mt: 1 }}>
          {t("extensions.install.done", "Extension installed.")}
        </Alert>
      )}
    </>
  );

  return (
    <Stack spacing={3}>
      {/* One input for every trigger above — it is never inside a tab, so
          switching tabs mid-upload cannot unmount the element the pending
          change event belongs to. */}
      <input
        ref={bundleFileRef}
        type="file"
        accept=".teax,.zip"
        hidden
        onChange={handleBundleFile}
      />
      <Box
        sx={{ display: "flex", alignItems: "center", gap: 1, flexWrap: "wrap" }}
      >
        <MaterialSymbol icon="extension" size={28} color={brand.primary} />
        <Typography variant="h5" sx={{ fontWeight: 700, flex: 1 }}>
          {t("extensions.title", "Extensions")}
        </Typography>
        {instanceId && (
          <Tooltip
            title={
              licensing
                ? t(
                    "extensions.instanceIdHint",
                    "This instance's licensing identity. Quote it when purchasing or requesting a license — checkout asks for it.",
                  )
                : t(
                    "extensions.instanceIdHintNeutral",
                    "Identifies this instance. You only need it if you are ever issued a license for it.",
                  )
            }
          >
            <Chip
              variant="outlined"
              size="small"
              icon={
                <MaterialSymbol
                  icon={instanceCopied ? "check" : "content_copy"}
                  size={16}
                />
              }
              label={`${t("extensions.instanceId", "Instance ID")}: ${instanceId}`}
              sx={{ fontFamily: "monospace" }}
              onClick={() => {
                void navigator.clipboard?.writeText(instanceId);
                setInstanceCopied(true);
                setTimeout(() => setInstanceCopied(false), 2000);
              }}
            />
          </Tooltip>
        )}
      </Box>

      {license?.problem && (
        <Alert severity="error" icon={<MaterialSymbol icon="report" />}>
          {license.problem}
        </Alert>
      )}

      <Typography variant="body2" color="text.secondary">
        {t("extensions.intro")}
      </Typography>

      <Alert severity="info" icon={<MaterialSymbol icon="verified" />}>
        {t(
          "extensions.signingNote",
          "Store extensions are built and signed by Turbo EA. You can also build and sign your own for this instance, at your own risk — they are marked Self-built.",
        )}
      </Alert>

      {error && <Alert severity="error">{error}</Alert>}
      {notice && (
        <Alert severity="info" onClose={() => setNotice(null)}>
          {notice}
        </Alert>
      )}

      {needsRestart && (
        <Alert severity="warning" icon={<MaterialSymbol icon="restart_alt" />}>
          {t(
            "extensions.needsRestart",
            "One or more extensions carry backend code that loads at startup. Restart the backend container to finish (docker compose restart backend).",
          )}
        </Alert>
      )}

      {/* The install trigger rides the tab strip: it belongs to the page's
          content, not to its title, and from here it is on both tabs and in
          every store state — including the one where it is the only way in.
          The rule under the tabs moves to the wrapper so it still spans the
          full width. "Update all" sits beside it for the same reason, and only
          while there is something to update. */}
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          flexWrap: "wrap",
          gap: 1,
          borderBottom: 1,
          borderColor: "divider",
        }}
      >
        <Tabs value={tab} onChange={handleTabChange} sx={{ flex: "1 1 auto" }}>
          <Tab value="store" label={t("extensions.tabs.store", "Store")} />
          <Tab
            value="installed"
            label={t("extensions.tabs.installed", "Installed")}
          />
        </Tabs>
        {pendingUpdates.runnable.length > 0 && (
          <Button
            variant="outlined"
            size="small"
            disabled={pipelineBusy || storeBusyKey !== null}
            onClick={() => {
              updateAll.reset();
              setUpdateAllOpen(true);
            }}
            startIcon={<MaterialSymbol icon="upgrade" />}
          >
            {t("extensions.updateAll.button", { count: pendingUpdates.runnable.length })}
          </Button>
        )}
        <InstallFromFileButton
          onPick={pickBundleFile}
          busy={pipelineBusy}
          uploading={installBusy}
          size="small"
        />
      </Box>

      {tab === "store" && (
        <>
          {loading ? (
            <LinearProgress />
          ) : !catalog?.configured ? (
            // None of these notices names a location any more: the install
            // trigger is on the tab strip directly above them.
            <Alert severity="info">
              {t(
                "extensions.store.notConfigured",
                "No extension store is configured on this instance. Install a signed bundle from file instead — the file-based flow covers everything the store does.",
              )}
            </Alert>
          ) : !catalog.reachable ? (
            <Alert severity="warning">
              {catalog.reason === "blocked"
                ? t("extensions.store.blocked", {
                    status: catalog.status_code ?? "",
                    defaultValue:
                      "The extension store refused this instance's request (HTTP {{status}}). Something between this instance and the store — a proxy, a firewall or the store's own bot protection — is blocking it; outbound internet access itself is working. Install a signed bundle from file meanwhile.",
                  })
                : t(
                    "extensions.store.unreachable",
                    "The extension store could not be reached. Air-gapped or offline? Install a signed bundle from file instead.",
                  )}
            </Alert>
          ) : catalog.items.length === 0 ? (
            <Alert severity="info">
              {t("extensions.store.empty", "No extensions published yet.")}
            </Alert>
          ) : (
            <>
              <Box
                sx={{
                  display: "flex",
                  alignItems: "center",
                  gap: 1,
                  flexWrap: "wrap",
                }}
              >
                {allTags.length > 0 && (
                  <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
                    <Chip
                      size="small"
                      label={t("extensions.store.allTags", "All")}
                      color={appliedTags.length === 0 ? "primary" : "default"}
                      variant={appliedTags.length === 0 ? "filled" : "outlined"}
                      onClick={() => setActiveTags([])}
                    />
                    {allTags.map((tag) => (
                      <Chip
                        key={tag}
                        size="small"
                        label={tag}
                        color={activeTags.includes(tag) ? "primary" : "default"}
                        variant={
                          activeTags.includes(tag) ? "filled" : "outlined"
                        }
                        onClick={() => toggleTag(tag)}
                      />
                    ))}
                  </Stack>
                )}
              </Box>
              <StoreCheckStatusLine />
              {filteredItems.length === 0 && (
                <Typography variant="body2" color="text.secondary">
                  {t(
                    "extensions.store.noTagMatch",
                    "No extensions match the selected tags.",
                  )}
                </Typography>
              )}
              {storeGroups.map((group, index) => (
                <Box key={group.category ?? "all"}>
                  {group.category && (
                    <Typography
                      variant="subtitle1"
                      component="h3"
                      sx={{ fontWeight: 600, mb: 1.5, mt: index === 0 ? 0 : 1 }}
                    >
                      {t(
                        `extensions.store.category.${group.category}`,
                        group.category,
                      )}
                    </Typography>
                  )}
                  <Box
                    sx={{
                      display: "grid",
                      gap: 2,
                      // auto-fill over a hard column count: four up on a normal
                      // desktop, degrading to 3 / 2 / 1 with no extra breakpoints
                      // and never squeezing a tile below a readable width.
                      // auto-FIT would stretch a three-item catalogue into three
                      // enormous cards, which is exactly this store's shape.
                      gridTemplateColumns:
                        "repeat(auto-fill, minmax(280px, 1fr))",
                    }}
                  >
                    {group.items.map((item) => (
                      <StoreTile
                        key={item.key}
                        item={item}
                        bundleLogoUrl={installedLogos[item.key]}
                        handlers={storeHandlers}
                        onOpen={setDetailKey}
                        showFree={showFree}
                      />
                    ))}
                  </Box>
                </Box>
              ))}
              {licensing && (
                <Typography variant="caption" color="text.secondary">
                  {t(
                    "extensions.store.afterPurchase",
                    "Payment opens in a new tab and your license applies automatically once the payment is confirmed (a copy also arrives by email). Bundles are verified against the vendor signature before anything is applied.",
                  )}
                </Typography>
              )}
            </>
          )}
          <CommunitySection
            onInstall={startCommunityInstall}
            busyKey={busyKey}
            isWorking={pipelineBusy}
            refreshKey={communityRev}
            onPublisherTrusted={refreshAfterTrustChange}
          />
        </>
      )}

      {tab === "installed" && (
        <>
          {license && (
            <Stack direction="row" spacing={1} alignItems="center">
              <MaterialSymbol icon="verified" size={20} />
              <Typography variant="subtitle2">
                {t("extensions.license.licensedTo", "Licensed to {{name}}", {
                  name: license.licensee,
                })}
              </Typography>
              <Typography variant="caption" color="text.secondary">
                {t("extensions.license.uploaded", "uploaded {{date}}", {
                  date: fmtDate(license.uploaded_at),
                })}
              </Typography>
              {license.store_managed && (
                <Button
                  size="small"
                  startIcon={
                    <MaterialSymbol icon="manage_accounts" size={18} />
                  }
                  disabled={manageBusy}
                  onClick={() => void handleManageSubscription()}
                >
                  {t("extensions.license.manage", "Manage subscription")}
                </Button>
              )}
              <Button
                size="small"
                onClick={() => openLicenseDialog(null)}
              >
                {t("extensions.rows.enterLicense", "Enter license…")}
              </Button>
              <Button
                size="small"
                color="error"
                onClick={() => setRemoveLicenseOpen(true)}
              >
                {t("extensions.license.remove", "Remove license")}
              </Button>
            </Stack>
          )}
          {!license && licensing && (
            <Alert
              severity="info"
              action={
                <Button
                  size="small"
                  color="inherit"
                  onClick={() => openLicenseDialog(null)}
                >
                  {t("extensions.rows.enterLicense", "Enter license…")}
                </Button>
              }
            >
              {t(
                "extensions.license.none",
                "No license installed. Paste the license text you received (or upload the license file) to activate extensions.",
              )}
            </Alert>
          )}
          {/* Nothing here needs a licence: no notice, but manual and
              enterprise licences still exist, so the way in stays. */}
          {!license && !licensing && (
            <Box sx={{ display: "flex", justifyContent: "flex-end" }}>
              <Button size="small" onClick={() => openLicenseDialog(null)}>
                {t("extensions.rows.enterLicense", "Enter license…")}
              </Button>
            </Box>
          )}

          <Card variant="outlined">
            <CardContent>
              <Typography variant="h6" gutterBottom>
                {t("extensions.list.title", "Installed extensions")}
              </Typography>
              {loading ? (
                <LinearProgress />
              ) : extensions.length === 0 ? (
                <Typography variant="body2" color="text.secondary">
                  {t("extensions.list.empty", "No extensions installed yet.")}
                </Typography>
              ) : (
                <Table size="small">
                  <TableHead>
                    <TableRow>
                      <TableCell>{t("extensions.list.name", "Name")}</TableCell>
                      <TableCell>
                        {t("extensions.list.version", "Version")}
                      </TableCell>
                      <TableCell>
                        {t("extensions.list.status", "Status")}
                      </TableCell>
                      <TableCell>
                        {t("extensions.list.license", "License")}
                      </TableCell>
                      <TableCell align="center">
                        {t("extensions.list.enabled", "Enabled")}
                      </TableCell>
                      <TableCell align="right" />
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {extensions.map((ext) => {
                      // The store catalog (already fetched by loadAll) knows
                      // whether a newer version exists — surface it here too,
                      // not only on the Store tab. Air-gapped instances have
                      // no catalog, so the chip simply never renders.
                      const updateItem = catalog?.reachable
                        ? catalog.items.find(
                            (item) =>
                              item.key === ext.key && item.update_available,
                          )
                        : undefined;
                      return (
                        <TableRow key={ext.key}>
                          <TableCell>
                            {/* Inside the existing cell rather than a column of
                              its own: 24px is what keeps a `size="small"` row
                              at its current height. */}
                            <Stack
                              direction="row"
                              spacing={1}
                              alignItems="center"
                            >
                              <ExtensionLogo
                                extKey={ext.key}
                                name={ext.name}
                                bundleLogoUrl={ext.logo_url}
                                catalogLogoUrl={
                                  catalog?.items.find(
                                    (item) => item.key === ext.key,
                                  )?.logo
                                }
                                size={24}
                                radius={1}
                              />
                              <Typography variant="body2">
                                {ext.name}
                              </Typography>
                            </Stack>
                            <Typography
                              variant="caption"
                              color="text.secondary"
                            >
                              {ext.key}
                              {ext.capabilities.length > 0 &&
                                ` · ${ext.capabilities.join(", ")}`}
                            </Typography>
                            {ext.last_error && (
                              <Tooltip title={ext.last_error}>
                                <Chip
                                  size="small"
                                  color="error"
                                  variant="outlined"
                                  label={t(
                                    "extensions.list.loadError",
                                    "Load error",
                                  )}
                                  sx={{ ml: 1 }}
                                />
                              </Tooltip>
                            )}
                            {ext.revoked && (
                              <RevokedNotice reason={ext.revoked.reason} />
                            )}
                            {ext.publisher_trusted === false && (
                              <UntrustedPublisherNotice
                                publisher={ext.publisher ?? ""}
                                loaded={ext.status !== "failed"}
                              />
                            )}
                          </TableCell>
                          <TableCell>
                            {ext.version}
                            {updateItem && (
                              <Chip
                                size="small"
                                color="info"
                                variant="outlined"
                                icon={
                                  busyKey === ext.key ? (
                                    <CircularProgress
                                      size={14}
                                      color="inherit"
                                    />
                                  ) : (
                                    <MaterialSymbol icon="upgrade" size={16} />
                                  )
                                }
                                label={
                                  busyKey === ext.key
                                    ? t("extensions.list.updating", "Updating…")
                                    : t(
                                        "extensions.list.updateAvailable",
                                        "Update to {{version}}",
                                        { version: updateItem.version },
                                      )
                                }
                                onClick={() => handleInstallClick(updateItem)}
                                disabled={busyKey !== null || pipelineBusy}
                                sx={{ ml: 1 }}
                              />
                            )}
                          </TableCell>
                          <TableCell>
                            <Chip
                              size="small"
                              color={STATUS_COLOR[ext.status] ?? "default"}
                              label={t(
                                `extensions.status.${ext.status}`,
                                ext.status,
                              )}
                            />
                          </TableCell>
                          <TableCell>
                            {/* A flex row with a gap, not a margin on the
                                second chip: the Free chip can be absent, and
                                the Self-built chip must not then start on a
                                stray margin. */}
                            <Stack
                              direction="row"
                              spacing={1}
                              useFlexGap
                              flexWrap="wrap"
                              alignItems="center"
                            >
                              <EntitlementChip
                                ent={ext.entitlement}
                                showFree={showFree}
                              />
                              <OriginChip
                                origin={ext.origin}
                                publisher={ext.publisher}
                              />
                            </Stack>
                          </TableCell>
                          <TableCell align="center">
                            <Switch
                              size="small"
                              checked={ext.enabled}
                              disabled={toggleBusyKey === ext.key}
                              onChange={() => void handleToggle(ext)}
                              inputProps={{
                                "aria-label": t(
                                  "extensions.list.enabledToggle",
                                  "Toggle extension",
                                ),
                              }}
                            />
                          </TableCell>
                          <TableCell align="right">
                            {!["active", "free"].includes(
                              ext.entitlement.state,
                            ) && (
                              <Button
                                size="small"
                                onClick={() => void handleRenew(ext.key)}
                                disabled={renewBusy}
                                startIcon={
                                  renewBusy ? (
                                    <CircularProgress
                                      size={14}
                                      color="inherit"
                                    />
                                  ) : (
                                    <MaterialSymbol
                                      icon="autorenew"
                                      size={18}
                                    />
                                  )
                                }
                              >
                                {t("extensions.rows.renew", "Renew")}
                              </Button>
                            )}
                            <Tooltip
                              title={t(
                                "extensions.list.uninstall",
                                "Uninstall",
                              )}
                            >
                              <Button
                                size="small"
                                color="error"
                                onClick={() => setUninstallKey(ext.key)}
                                startIcon={
                                  <MaterialSymbol icon="delete" size={18} />
                                }
                              >
                                {t("extensions.list.uninstall", "Uninstall")}
                              </Button>
                            </Tooltip>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>

          <TrustedPublishers refreshKey={communityRev} onChanged={refreshAfterTrustChange} />

          {/* Extension-contributed admin panels (third UI extension point) */}
          {adminPanels.map(({ extKey, panel }) => (
            <Card variant="outlined" key={`${extKey}:${panel.id}`}>
              <CardContent>
                <Typography variant="h6" gutterBottom>
                  {panel.label}
                </Typography>
                <ExtensionBoundary extensionKey={extKey}>
                  <panel.component />
                </ExtensionBoundary>
              </CardContent>
            </Card>
          ))}
        </>
      )}

      {/* The install pipeline is a MODAL, not a panel on the page.
          #1063 moved the "Install from file…" trigger out of the Store tab
          but left what it produces at the foot of the page, below the whole
          catalogue — so the admin pressed a button and the preview, plus the
          "Install extension" button they then had to press, appeared
          off-screen at the bottom. In a dialog the preview scrolls inside
          DialogContent while the actions stay pinned, so the primary action
          can never scroll away however long the preview; and being
          tab-agnostic it also settles where an update started from the
          Installed tab reports its progress — which is what lets the trigger
          itself live per-tab. */}
      <Dialog
        open={installDialogOpen}
        // A backdrop click must not orphan a run that is mid-flight; Escape
        // is disabled for the same window.
        onClose={() => {
          if (!pipelineBusy) closeInstall();
        }}
        disableEscapeKeyDown={pipelineBusy}
        fullWidth
        maxWidth="md"
      >
        <DialogTitle sx={{ pb: 1 }}>
          <Stack
            direction="row"
            spacing={1}
            alignItems="center"
            flexWrap="wrap"
            useFlexGap
          >
            <Typography variant="h6" component="span">
              {install?.filename ??
                t("extensions.install.title", "Install extension")}
            </Typography>
            {install?.extension_key && (
              <Chip
                size="small"
                variant="outlined"
                label={`${install.extension_key} ${install.extension_version ?? ""}`}
              />
            )}
            {install && (
              <Chip
                size="small"
                label={autoApplying ? "installing" : install.status}
              />
            )}
          </Stack>
        </DialogTitle>
        <DialogContent dividers>{installBody}</DialogContent>
        <DialogActions>
          {/* Cancel-then-confirm, matching this page's other dialogs. There
              is always exactly one way out once the pipeline is not actively
              writing — including the error-only case, where no upload exists
              to discard. Discard DELETEs the staged upload; Close only
              dismisses, which is what a finished install gets so its
              extension_installs audit row survives. */}
          {install &&
          !autoApplying &&
          !["applying", "installed"].includes(install.status) ? (
            <Button color="inherit" onClick={() => void handleDiscard()}>
              {t("extensions.install.discard", "Discard")}
            </Button>
          ) : (
            !pipelineBusy && (
              <Button onClick={closeInstall}>
                {t("extensions.install.close", "Close")}
              </Button>
            )
          )}
          {install?.status === "previewed" && !autoApplying && (
            <Button
              variant="contained"
              color="warning"
              onClick={handleApply}
              disabled={installBusy}
              startIcon={<MaterialSymbol icon="extension" />}
            >
              {t("extensions.install.apply", "Install extension")}
            </Button>
          )}
        </DialogActions>
      </Dialog>

      <UpdateAllDialog
        open={updateAllOpen}
        runnable={pendingUpdates.runnable}
        needsLicence={pendingUpdates.needsLicence}
        updateAll={updateAll}
        restartKeys={restartKeys}
        installedLogos={installedLogos}
        onClose={() => setUpdateAllOpen(false)}
      />

      {/* License dialog — install gate (with Buy) or plain license entry.
          It nests OVER the install dialog on the applyGate path (a 403 from
          the apply), so it needs disableRestoreFocus. */}
      <Dialog
        open={licenseDialogOpen}
        onClose={closeLicenseDialog}
        fullWidth
        maxWidth="sm"
        disableRestoreFocus
      >
        <DialogTitle>
          {gateItem || applyGate
            ? t("extensions.gate.title", "License required")
            : t("extensions.license.dialogTitle", "Apply a license")}
        </DialogTitle>
        <DialogContent>
          {gateItem && (
            <DialogContentText sx={{ mb: 2 }}>
              {t(
                "extensions.gate.body",
                "{{name}} needs a license entitlement to run. Buy it now — your license applies automatically after payment — or paste a license you already received.",
                { name: gateItem.name },
              )}
            </DialogContentText>
          )}
          {applyGate && !gateItem && (
            <DialogContentText sx={{ mb: 2 }}>
              {t(
                "extensions.gate.applyBody",
                "This extension is verified but needs a license to finish installing. Paste the license you received (or upload the file) — the install continues automatically.",
              )}
            </DialogContentText>
          )}
          {gateItem?.payment_link && (
            <Box sx={{ mb: 2 }}>
              {claiming?.itemKey === gateItem.key ? (
                <>
                  <Typography variant="caption" color="text.secondary">
                    {t(
                      "extensions.store.waitingPayment",
                      "Waiting for payment confirmation — complete the checkout in the other browser tab…",
                    )}
                  </Typography>
                  <LinearProgress sx={{ mt: 0.5 }} />
                </>
              ) : (
                <Stack direction="row" spacing={1}>
                  <Button
                    variant="contained"
                    onClick={() => handleBuy(gateItem)}
                    startIcon={
                      <MaterialSymbol icon="shopping_cart" size={18} />
                    }
                  >
                    {gateItem.price
                      ? t("extensions.gate.buyFor", "Buy — {{price}}", {
                          price: gateItem.price,
                        })
                      : t("extensions.store.buy", "Buy")}
                  </Button>
                  {gateItem.trial_link &&
                    gateItem.entitlement_state === "unlicensed" && (
                      <Button
                        variant="outlined"
                        onClick={() => handleTrial(gateItem)}
                        startIcon={
                          <MaterialSymbol icon="hourglass_top" size={18} />
                        }
                      >
                        {t("extensions.store.startTrial", "Start 30-day trial")}
                      </Button>
                    )}
                </Stack>
              )}
            </Box>
          )}
          <TextField
            value={licenseText}
            onChange={(e) => setLicenseText(e.target.value)}
            placeholder={t(
              "extensions.license.placeholder",
              "Paste license text here…",
            )}
            multiline
            minRows={3}
            fullWidth
            size="small"
            sx={{ fontFamily: "monospace" }}
          />
          <input
            ref={licenseFileRef}
            type="file"
            accept=".tealic,.json,.txt"
            hidden
            onChange={handleLicenseFile}
          />
          {licenseError && (
            <Alert severity="error" sx={{ mt: 2 }}>
              {licenseError}
            </Alert>
          )}
        </DialogContent>
        <DialogActions>
          <Button
            disabled={licenseBusy}
            onClick={() => licenseFileRef.current?.click()}
            startIcon={<MaterialSymbol icon="upload_file" />}
          >
            {t("extensions.license.uploadFile", "Upload license file…")}
          </Button>
          <Box sx={{ flex: 1 }} />
          <Button onClick={closeLicenseDialog}>
            {t("extensions.uninstall.cancel", "Cancel")}
          </Button>
          <Button
            variant="contained"
            disabled={licenseBusy || !licenseText.trim()}
            onClick={() => void submitLicense(licenseText)}
            startIcon={
              licenseBusy ? (
                <CircularProgress size={16} color="inherit" />
              ) : (
                <MaterialSymbol icon="key" />
              )
            }
          >
            {t("extensions.license.apply", "Apply license")}
          </Button>
        </DialogActions>
      </Dialog>

      {/* Entitlement-downgrade confirmation. Applying a license REPLACES the
          active one, so entitlements the new license does not carry lapse —
          the 409 from the backend routes here instead of applying silently. */}
      <Dialog
        open={downgrade !== null}
        onClose={dismissDowngrade}
        fullWidth
        maxWidth="sm"
        disableRestoreFocus
      >
        <DialogTitle>
          {t(
            "extensions.license.downgradeTitle",
            "This license drops active entitlements",
          )}
        </DialogTitle>
        <DialogContent>
          <DialogContentText sx={{ mb: 1.5 }}>
            {t(
              "extensions.license.downgradeBody",
              "Your instance holds one license at a time, and the license you are applying does not include the entitlements below. Applying it will disable these extensions until a license covering them is applied again — no data is deleted.",
            )}
          </DialogContentText>
          <Stack spacing={0.5} sx={{ mb: 1.5 }}>
            {(downgrade?.dropped ?? []).map((key) => (
              <Stack key={key} direction="row" spacing={1} alignItems="center">
                <MaterialSymbol icon="extension_off" size={18} />
                <Typography variant="body2">
                  {extensions.find((x) => x.key === key)?.name ?? key}
                </Typography>
              </Stack>
            ))}
          </Stack>
          <DialogContentText>
            {t(
              "extensions.license.downgradeHint",
              "If you expected this license to cover everything you own, ask your vendor for one combined license instead of per-extension files.",
            )}
          </DialogContentText>
        </DialogContent>
        <DialogActions>
          <Button onClick={dismissDowngrade}>
            {t("extensions.uninstall.cancel", "Cancel")}
          </Button>
          <Button
            color="warning"
            variant="contained"
            // Null while the dialog fades out: nothing left to confirm.
            disabled={licenseBusy || downgrade === null}
            onClick={() => {
              if (!downgrade) return;
              const { text, claim } = downgrade;
              setDowngrade(null);
              if (claim) void confirmClaim(claim.token);
              else if (text !== undefined) void submitLicense(text, true);
            }}
            startIcon={<MaterialSymbol icon="warning" size={18} />}
          >
            {t("extensions.license.downgradeConfirm", "Apply anyway")}
          </Button>
        </DialogActions>
      </Dialog>

      <StoreDetailDialog
        item={detailItem}
        bundleLogoUrl={detailItem ? installedLogos[detailItem.key] : null}
        handlers={storeHandlers}
        onClose={() => setDetailKey(null)}
        onToggleTag={toggleTag}
        showFree={showFree}
      />

      <Dialog
        open={removeLicenseOpen}
        onClose={() => setRemoveLicenseOpen(false)}
      >
        <DialogTitle>
          {t("extensions.license.removeTitle", "Remove license?")}
        </DialogTitle>
        <DialogContent>
          <DialogContentText>
            {t(
              "extensions.license.removeBody",
              "Licensed extensions will be disabled until you apply a license again — their pages stop working and their jobs pause. No data is deleted, and applying a license restores everything.",
            )}
          </DialogContentText>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setRemoveLicenseOpen(false)}>
            {t("extensions.uninstall.cancel", "Cancel")}
          </Button>
          <Button
            color="error"
            variant="contained"
            disabled={removeLicenseBusy}
            onClick={() => void handleRemoveLicense()}
            startIcon={
              removeLicenseBusy ? (
                <CircularProgress size={16} color="inherit" />
              ) : (
                <MaterialSymbol icon="delete" />
              )
            }
          >
            {t("extensions.license.remove", "Remove license")}
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog
        open={uninstallKey !== null}
        onClose={() => setUninstallKey(null)}
      >
        <DialogTitle>
          {t("extensions.uninstall.title", "Uninstall extension?")}
        </DialogTitle>
        <DialogContent>
          <DialogContentText>
            {t(
              "extensions.uninstall.body",
              "The extension's files are removed, its features stop working, and its card types are hidden from the metamodel. Cards and data it created are kept — everything reappears if you reinstall.",
            )}
          </DialogContentText>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setUninstallKey(null)}>
            {t("extensions.uninstall.cancel", "Cancel")}
          </Button>
          <Button
            color="error"
            variant="contained"
            onClick={() => void handleUninstall()}
            disabled={uninstallBusy}
            startIcon={
              uninstallBusy ? (
                <CircularProgress size={16} color="inherit" />
              ) : undefined
            }
          >
            {t("extensions.uninstall.confirm", "Uninstall")}
          </Button>
        </DialogActions>
      </Dialog>

      {/* Nests over the install dialog — reached from its Install button and
          from the auto-apply branch of the poll. */}
      <Dialog
        open={updateConfirm !== null}
        onClose={() => void cancelUpdateConfirm()}
        disableRestoreFocus
        maxWidth="sm"
        fullWidth
      >
        <DialogTitle>
          {t(
            "extensions.updateConfirm.title",
            "Update {{name}} to {{version}}?",
            {
              name: updateConfirm?.name ?? "",
              version: updateConfirm?.notes.version ?? "",
            },
          )}
        </DialogTitle>
        <DialogContent dividers>
          {updateNotesBusy && <LinearProgress sx={{ mb: 2 }} />}
          {updateConfirm && (
            <ExtensionChangelog
              notes={updateConfirm.notes.notes}
              version={updateConfirm.notes.version}
              fromVersion={updateConfirm.notes.from_version}
              name={updateConfirm.name}
              changelogUrl={updateConfirm.notes.changelog_url}
            />
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => void cancelUpdateConfirm()}>
            {t("extensions.updateConfirm.cancel", "Cancel")}
          </Button>
          <Button
            variant="contained"
            onClick={() => {
              const pending = updateConfirm;
              setUpdateConfirm(null);
              if (pending) void applyInstall(pending.id);
            }}
          >
            {t("extensions.updateConfirm.confirm", "Install")}
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog
        open={downgradeConfirm !== null}
        onClose={() => setDowngradeConfirm(null)}
        disableRestoreFocus
      >
        <DialogTitle>
          {t("extensions.downgrade.title", "Install an older version?")}
        </DialogTitle>
        <DialogContent>
          <DialogContentText>
            {t(
              "extensions.downgrade.body",
              "This will install version {{to}} over the currently installed {{from}} — a downgrade. Extension data is never deleted, but the older version may not understand data written by the newer one.",
              {
                from: downgradeConfirm?.from ?? "",
                to: downgradeConfirm?.to ?? "",
              },
            )}
          </DialogContentText>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDowngradeConfirm(null)}>
            {t("extensions.downgrade.cancel", "Cancel")}
          </Button>
          <Button
            color="warning"
            variant="contained"
            onClick={() => {
              const pending = downgradeConfirm;
              setDowngradeConfirm(null);
              if (pending)
                void applyInstall(pending.id, { confirmDowngrade: true });
            }}
          >
            {t("extensions.downgrade.confirm", "Install older version")}
          </Button>
        </DialogActions>
      </Dialog>
    </Stack>
  );
}
