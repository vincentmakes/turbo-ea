/**
 * "Update all" on the Extensions page: review, run, summary, in one dialog.
 *
 * One review replaces the per-extension confirmation: every pending update
 * with its release notes, one button, and then nothing more is asked. While
 * the queue runs the dialog cannot be dismissed, because it is the only place
 * that shows what is going on; Stop is the way out.
 */
import { useState } from "react";
import {
  Accordion,
  AccordionDetails,
  AccordionSummary,
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  LinearProgress,
  Stack,
  Typography,
} from "@mui/material";
import { useTranslation } from "react-i18next";

import ExtensionChangelog from "@/components/ExtensionChangelog";
import MaterialSymbol from "@/components/MaterialSymbol";
import { useApiQuery } from "@/hooks/useApiQuery";
import { useFullScreenDialog } from "@/hooks/useFullScreenDialog";
import { iconSize } from "@/theme/tokens";
import ExtensionLogo from "./ExtensionLogo";
import { changelogPath } from "./StoreDetailDialog";
import type { ExtensionNotes, StoreItem } from "./types";
import type { UpdateState } from "./updateAllRunner";
import type { UpdateAll } from "./useUpdateAll";

interface Props {
  open: boolean;
  /** Pending updates the queue can run (`pendingStoreUpdates().runnable`). */
  runnable: StoreItem[];
  /** Pending updates left out: each needs a license first. */
  needsLicence: StoreItem[];
  updateAll: UpdateAll;
  /** Keys of installed extensions that wait for a backend restart. */
  restartKeys: readonly string[];
  /** key -> the installed bundle's own logo. */
  installedLogos: Record<string, string | null | undefined>;
  onClose: () => void;
}

const PHASE_COLOR = {
  queued: "default",
  downloading: "info",
  installing: "info",
  updated: "success",
  failed: "error",
  skipped: "warning",
} as const;

const PHASE_ICON = {
  queued: "schedule",
  downloading: null,
  installing: null,
  updated: "check_circle",
  failed: "error",
  skipped: "skip_next",
} as const;

const isFinished = (state: UpdateState | undefined) =>
  state?.phase === "updated" || state?.phase === "failed" || state?.phase === "skipped";

/** Logo, name and "installed → new version": the start of every row. */
function ItemHeading({ item, logoUrl }: { item: StoreItem; logoUrl?: string | null }) {
  const { t } = useTranslation("admin");
  return (
    <Stack direction="row" spacing={1.5} alignItems="center" sx={{ flex: 1, minWidth: 0 }}>
      <ExtensionLogo
        extKey={item.key}
        name={item.name}
        bundleLogoUrl={logoUrl}
        catalogLogoUrl={item.logo}
        size={32}
        radius={1}
      />
      <Box sx={{ minWidth: 0 }}>
        <Typography variant="body2" sx={{ fontWeight: 600 }}>
          {item.name}
        </Typography>
        <Typography variant="caption" color="text.secondary">
          {t("extensions.updateAll.versions", {
            from: item.installed_version,
            to: item.version,
          })}
        </Typography>
      </Box>
    </Stack>
  );
}

/** The release notes of one pending update; mounted when its row is first opened. */
function UpdateNotes({ item }: { item: StoreItem }) {
  const { t } = useTranslation("admin");
  const { data, loading, error } = useApiQuery<ExtensionNotes>(changelogPath(item));
  if (loading) return <LinearProgress aria-label={t("extensions.updateAll.notesLoading")} />;
  if (error || !data) {
    return (
      <Alert severity="info" variant="outlined">
        {t("extensions.updateAll.notesUnavailable")}
      </Alert>
    );
  }
  return (
    <ExtensionChangelog
      notes={data.notes}
      version={data.version}
      fromVersion={data.from_version}
      name={item.name}
      changelogUrl={data.changelog_url}
    />
  );
}

function ReviewRow({ item, logoUrl }: { item: StoreItem; logoUrl?: string | null }) {
  // Kept mounted once read, so folding a row and opening it again is instant.
  const [opened, setOpened] = useState(false);
  return (
    <Accordion disableGutters variant="outlined" onChange={() => setOpened(true)}>
      <AccordionSummary expandIcon={<MaterialSymbol icon="expand_more" size={iconSize.md} />}>
        <ItemHeading item={item} logoUrl={logoUrl} />
      </AccordionSummary>
      <AccordionDetails>{opened && <UpdateNotes item={item} />}</AccordionDetails>
    </Accordion>
  );
}

function RunRow({
  item,
  logoUrl,
  state,
}: {
  item: StoreItem;
  logoUrl?: string | null;
  state: UpdateState;
}) {
  const { t } = useTranslation("admin");
  const icon = PHASE_ICON[state.phase];
  let reason = "";
  if (state.phase === "failed") {
    reason = state.message || t(`extensions.updateAll.failed.${state.reason}`);
  } else if (state.phase === "skipped") {
    reason = t(`extensions.updateAll.skipped.${state.reason}`);
  }
  return (
    <Box component="li" sx={{ py: 1 }}>
      <Stack direction="row" spacing={1} alignItems="center">
        <ItemHeading item={item} logoUrl={logoUrl} />
        <Chip
          size="small"
          variant="outlined"
          color={PHASE_COLOR[state.phase]}
          icon={
            icon ? (
              <MaterialSymbol icon={icon} size={iconSize.xs} />
            ) : (
              <CircularProgress size={14} color="inherit" />
            )
          }
          label={t(`extensions.updateAll.phase.${state.phase}`)}
        />
      </Stack>
      {reason && (
        <Typography
          variant="body2"
          color="text.secondary"
          sx={{ mt: 0.5, overflowWrap: "anywhere" }}
        >
          {reason}
        </Typography>
      )}
    </Box>
  );
}

function Review({
  runnable,
  needsLicence,
  installedLogos,
}: Pick<Props, "runnable" | "needsLicence" | "installedLogos">) {
  const { t } = useTranslation("admin");
  return (
    <>
      <DialogContentText sx={{ mb: 2 }}>{t("extensions.updateAll.intro")}</DialogContentText>
      {runnable.map((item) => (
        <ReviewRow key={item.key} item={item} logoUrl={installedLogos[item.key]} />
      ))}
      {needsLicence.length > 0 && (
        <Box component="section" aria-labelledby="update-all-not-included" sx={{ mt: 3 }}>
          <Typography id="update-all-not-included" variant="subtitle2" component="h3">
            {t("extensions.updateAll.notIncluded")}
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
            {t("extensions.updateAll.needsLicense")}
          </Typography>
          <Stack spacing={1}>
            {needsLicence.map((item) => (
              <ItemHeading key={item.key} item={item} logoUrl={installedLogos[item.key]} />
            ))}
          </Stack>
        </Box>
      )}
    </>
  );
}

function RunProgress({
  updateAll,
  restartKeys,
  installedLogos,
}: Pick<Props, "updateAll" | "restartKeys" | "installedLogos">) {
  const { t } = useTranslation("admin");
  const { status, items, states, stopping } = updateAll;
  const total = items.length;
  const finished = items.filter((item) => isFinished(states[item.key])).length;
  const keysIn = (phase: UpdateState["phase"]) =>
    items.filter((item) => states[item.key]?.phase === phase).map((item) => item.key);
  const updated = keysIn("updated");
  const failed = keysIn("failed");
  const skipped = keysIn("skipped");
  const counts = [
    t("extensions.updateAll.countUpdated", { count: updated.length }),
    ...(failed.length > 0
      ? [t("extensions.updateAll.countFailed", { count: failed.length })]
      : []),
    ...(skipped.length > 0
      ? [t("extensions.updateAll.countSkipped", { count: skipped.length })]
      : []),
  ];

  return (
    <>
      {status === "running" ? (
        <Box sx={{ mb: 1 }}>
          <Typography variant="body2" role="status" sx={{ mb: 1 }}>
            {stopping
              ? t("extensions.updateAll.stopping")
              : t("extensions.updateAll.progress", { done: finished, total })}
          </Typography>
          <LinearProgress
            variant="determinate"
            value={(finished / total) * 100}
            aria-label={t("extensions.updateAll.titleRunning")}
          />
        </Box>
      ) : (
        <Alert severity={updated.length === total ? "success" : "warning"} sx={{ mb: 1 }}>
          {counts.join(" · ")}
        </Alert>
      )}
      {status === "done" && updated.some((key) => restartKeys.includes(key)) && (
        <Alert
          severity="warning"
          icon={<MaterialSymbol icon="restart_alt" />}
          sx={{ mb: 1 }}
        >
          {t("extensions.needsRestart")}
        </Alert>
      )}
      <Box component="ul" sx={{ listStyle: "none", m: 0, p: 0 }}>
        {items.map((item) => (
          <RunRow
            key={item.key}
            item={item}
            logoUrl={installedLogos[item.key]}
            state={states[item.key]}
          />
        ))}
      </Box>
    </>
  );
}

export default function UpdateAllDialog({
  open,
  runnable,
  needsLicence,
  updateAll,
  restartKeys,
  installedLogos,
  onClose,
}: Props) {
  const { t } = useTranslation("admin");
  const fullScreen = useFullScreenDialog();
  const { status, stopping, start, stop } = updateAll;
  const running = status === "running";

  const title = {
    idle: t("extensions.updateAll.titleReview", { count: runnable.length }),
    running: t("extensions.updateAll.titleRunning"),
    done: t("extensions.updateAll.titleDone"),
  }[status];

  return (
    <Dialog
      open={open}
      // Escape and a click outside both land here: neither may hide a run.
      onClose={() => {
        if (!running) onClose();
      }}
      fullWidth
      maxWidth="sm"
      fullScreen={fullScreen}
    >
      <DialogTitle>{title}</DialogTitle>
      <DialogContent dividers>
        {status === "idle" ? (
          <Review
            runnable={runnable}
            needsLicence={needsLicence}
            installedLogos={installedLogos}
          />
        ) : (
          <RunProgress
            updateAll={updateAll}
            restartKeys={restartKeys}
            installedLogos={installedLogos}
          />
        )}
      </DialogContent>
      <DialogActions>
        {status === "idle" && (
          <>
            <Button onClick={onClose}>{t("extensions.updateConfirm.cancel")}</Button>
            <Button
              variant="contained"
              disabled={runnable.length === 0}
              onClick={() => start(runnable)}
              startIcon={<MaterialSymbol icon="upgrade" size={iconSize.sm} />}
            >
              {t("extensions.updateAll.confirm", { count: runnable.length })}
            </Button>
          </>
        )}
        {running && (
          <Button
            onClick={stop}
            disabled={stopping}
            startIcon={<MaterialSymbol icon="stop_circle" size={iconSize.sm} />}
          >
            {t("extensions.updateAll.stop")}
          </Button>
        )}
        {status === "done" && (
          <Button onClick={onClose}>{t("extensions.install.close")}</Button>
        )}
      </DialogActions>
    </Dialog>
  );
}
