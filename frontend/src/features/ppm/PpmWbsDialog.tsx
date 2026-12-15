import { useState, useEffect } from "react";
import Dialog from "@mui/material/Dialog";
import DialogTitle from "@mui/material/DialogTitle";
import DialogContent from "@mui/material/DialogContent";
import DialogActions from "@mui/material/DialogActions";
import Button from "@mui/material/Button";
import TextField from "@mui/material/TextField";
import FormControl from "@mui/material/FormControl";
import FormControlLabel from "@mui/material/FormControlLabel";
import InputLabel from "@mui/material/InputLabel";
import Select from "@mui/material/Select";
import MenuItem from "@mui/material/MenuItem";
import Switch from "@mui/material/Switch";
import Slider from "@mui/material/Slider";
import Autocomplete from "@mui/material/Autocomplete";
import Typography from "@mui/material/Typography";
import Box from "@mui/material/Box";
import Alert from "@mui/material/Alert";
import CircularProgress from "@mui/material/CircularProgress";
import { useTranslation } from "react-i18next";
import { DateField } from "@/components/DateField";
import { api } from "@/api/client";
import { useFullScreenDialog } from "@/hooks/useFullScreenDialog";
import type { PpmWbs } from "@/types";
import ExternalRefFields from "./ExternalRefFields";
import { externalRefIsValid, externalRefPayload } from "./externalRef";

interface UserOption {
  id: string;
  display_name: string;
}

interface Props {
  initiativeId: string;
  wbs?: PpmWbs;
  wbsList: PpmWbs[];
  /** The package already holds tasks, so its completion is rolled up from
   *  them and the slider would be overwritten on the next task save. */
  hasTasks?: boolean;
  defaultMilestone?: boolean;
  defaultStartDate?: string;
  onClose: () => void;
  onSaved: () => void;
}

/** Collect all descendant IDs of a WBS item to prevent circular parents. */
function getDescendantIds(id: string, items: PpmWbs[]): Set<string> {
  const result = new Set<string>();
  const stack = [id];
  while (stack.length) {
    const cur = stack.pop()!;
    for (const item of items) {
      if (item.parent_id === cur && !result.has(item.id)) {
        result.add(item.id);
        stack.push(item.id);
      }
    }
  }
  return result;
}

export default function PpmWbsDialog({
  initiativeId,
  wbs,
  wbsList,
  hasTasks,
  defaultMilestone,
  defaultStartDate,
  onClose,
  onSaved,
}: Props) {
  const { t } = useTranslation("ppm");
  const fullScreen = useFullScreenDialog();
  const isEdit = !!wbs;

  const [title, setTitle] = useState(wbs?.title || "");
  const [description, setDescription] = useState(wbs?.description || "");
  const [parentId, setParentId] = useState(wbs?.parent_id || "");
  const [startDate, setStartDate] = useState(
    wbs?.start_date || defaultStartDate || "",
  );
  const [endDate, setEndDate] = useState(wbs?.end_date || "");
  const [isMilestone, setIsMilestone] = useState(
    wbs?.is_milestone || defaultMilestone || false,
  );
  const [completion, setCompletion] = useState(wbs?.completion ?? 0);
  const [assigneeId, setAssigneeId] = useState(wbs?.assignee_id || "");
  const [externalUrl, setExternalUrl] = useState(wbs?.external_url || "");
  const [externalRef, setExternalRef] = useState(wbs?.external_ref || "");
  const referenceValid = externalRefIsValid(externalUrl, externalRef);
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [users, setUsers] = useState<UserOption[]>([]);

  // The dialog serves work packages and milestones alike, switched by the
  // Milestone toggle below — so every label follows `isMilestone` live rather
  // than the mode the dialog happened to open in (#1018).
  const titleLabel = isEdit
    ? t(isMilestone ? "editMilestone" : "editWbs")
    : t(isMilestone ? "addMilestone" : "addWbs");
  const submitLabel = isEdit
    ? t("common:actions.save", "Save")
    : t(isMilestone ? "addMilestone" : "addWbs");
  const deleteLabel = t(isMilestone ? "deleteMilestone" : "deleteWbs");
  const confirmDeleteLabel = t(
    isMilestone ? "confirmDeleteMilestone" : "confirmDeleteWbs",
  );

  useEffect(() => {
    api
      .get<UserOption[]>("/users")
      .then((res) => {
        const list = Array.isArray(res)
          ? res
          : ((res as unknown as { items: UserOption[] }).items || []);
        setUsers(list.filter((u) => u.id && u.display_name));
      })
      .catch(() => {});
  }, []);

  // Completion is auto-rolled up when the package has child packages OR
  // tasks — either way the slider is read-only.
  const hasChildren = wbsList.some((w) => w.parent_id === wbs?.id) || !!hasTasks;

  // Filter parent options: exclude self and descendants
  const excludeIds = wbs ? getDescendantIds(wbs.id, wbsList) : new Set<string>();
  if (wbs) excludeIds.add(wbs.id);
  const parentOptions = wbsList.filter((w) => !excludeIds.has(w.id));

  const handleSave = async () => {
    if (!title.trim() || !referenceValid) return;
    setSaving(true);
    try {
      const payload = {
        title: title.trim(),
        description: description.trim() || null,
        parent_id: parentId || null,
        start_date: startDate || null,
        end_date: isMilestone ? startDate || null : endDate || null,
        is_milestone: isMilestone,
        completion,
        assignee_id: assigneeId || null,
        ...externalRefPayload(externalUrl, externalRef),
      };
      if (isEdit) {
        await api.patch(`/ppm/wbs/${wbs.id}`, payload);
      } else {
        await api.post(`/ppm/initiatives/${initiativeId}/wbs`, payload);
      }
      onSaved();
    } catch {
      // ignore
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!wbs) return;
    await api.delete(`/ppm/wbs/${wbs.id}`);
    onSaved();
  };

  return (
    <Dialog
      open
      onClose={onClose}
      maxWidth="sm"
      fullWidth
      fullScreen={fullScreen}
      disableRestoreFocus
    >
      <DialogTitle>{titleLabel}</DialogTitle>
      <DialogContent>
        <Box display="flex" flexDirection="column" gap={2} mt={1}>
          <TextField
            label={t("wbsTitle")}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            fullWidth
            required
            autoFocus={!fullScreen}
          />
          <TextField
            label={t("wbsDescription")}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            fullWidth
            multiline
            minRows={3}
            maxRows={12}
          />
          <FormControl fullWidth size="small">
            <InputLabel>{t("wbsParent")}</InputLabel>
            <Select
              value={parentId}
              label={t("wbsParent")}
              onChange={(e) => setParentId(e.target.value)}
            >
              <MenuItem value="">—</MenuItem>
              {parentOptions.map((w) => (
                <MenuItem key={w.id} value={w.id}>
                  {w.title}
                </MenuItem>
              ))}
            </Select>
          </FormControl>
          <Autocomplete
            options={users}
            getOptionLabel={(opt) => opt.display_name}
            value={users.find((u) => u.id === assigneeId) || null}
            onChange={(_e, val) => setAssigneeId(val?.id || "")}
            isOptionEqualToValue={(opt, val) => opt.id === val.id}
            renderInput={(params) => (
              <TextField
                {...params}
                label={t("wbsAssignee")}
                size="small"
              />
            )}
            size="small"
          />
          <ExternalRefFields
            url={externalUrl}
            name={externalRef}
            onUrlChange={setExternalUrl}
            onNameChange={setExternalRef}
          />
          <FormControlLabel
            control={
              <Switch
                checked={isMilestone}
                onChange={(e) => setIsMilestone(e.target.checked)}
              />
            }
            label={t("milestone")}
          />
          <Box
          display="flex"
          flexDirection={{ xs: "column", sm: "row" }}
          gap={2}
        >
            <DateField
              label={isMilestone ? t("milestoneDate") : t("wbsStartDate")}
              value={startDate}
              onChange={(v) => setStartDate(v)}
              fullWidth
              size="small"
            />
            {!isMilestone && (
              <DateField
                label={t("wbsEndDate")}
                value={endDate}
                onChange={(v) => setEndDate(v)}
                fullWidth
                size="small"
              />
            )}
          </Box>
          <Box>
            <Typography variant="body2" gutterBottom>
              {t("completion")}: {Math.round(completion)}%
            </Typography>
            <Slider
              value={completion}
              onChange={(_, v) => setCompletion(v as number)}
              min={0}
              max={100}
              step={5}
              disabled={hasChildren}
              valueLabelDisplay="auto"
              valueLabelFormat={(v) => `${v}%`}
            />
            {hasChildren && (
              <Typography variant="caption" color="text.secondary">
                {t("completionAutoRollup")}
              </Typography>
            )}
          </Box>
        </Box>
      </DialogContent>
      {isEdit && confirmDelete && (
        <Alert
          severity="error"
          sx={{ mx: 3, mb: 1 }}
          action={
            <Box display="flex" gap={0.5}>
              <Button
                color="inherit"
                size="small"
                onClick={() => setConfirmDelete(false)}
              >
                {t("common:actions.cancel", "Cancel")}
              </Button>
              <Button color="error" size="small" onClick={handleDelete}>
                {t("deleteConfirm")}
              </Button>
            </Box>
          }
        >
          {confirmDeleteLabel}
        </Alert>
      )}
      <DialogActions>
        {isEdit && (
          <Button
            color="error"
            onClick={() => setConfirmDelete(true)}
            sx={{ mr: "auto" }}
          >
            {deleteLabel}
          </Button>
        )}
        <Button onClick={onClose}>{t("common:actions.cancel", "Cancel")}</Button>
        <Button
          variant="contained"
          onClick={handleSave}
          disabled={saving || !title.trim() || !referenceValid}
          startIcon={saving ? <CircularProgress size={16} /> : undefined}
        >
          {submitLabel}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
