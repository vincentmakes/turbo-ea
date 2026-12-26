import uuid
from datetime import date as date_type
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field, field_validator, model_validator

from app.services.ppm_external_ref import (
    check_reference_pair,
    normalise_external_ref,
    normalise_external_url,
)

# --- Status Reports ---


class PpmStatusReportCreate(BaseModel):
    report_date: date_type
    schedule_health: Literal["onTrack", "atRisk", "offTrack"] = "onTrack"
    cost_health: Literal["onTrack", "atRisk", "offTrack"] = "onTrack"
    scope_health: Literal["onTrack", "atRisk", "offTrack"] = "onTrack"
    summary: str | None = None
    accomplishments: str | None = None
    next_steps: str | None = None


class PpmStatusReportUpdate(BaseModel):
    report_date: date_type | None = None
    schedule_health: Literal["onTrack", "atRisk", "offTrack"] | None = None
    cost_health: Literal["onTrack", "atRisk", "offTrack"] | None = None
    scope_health: Literal["onTrack", "atRisk", "offTrack"] | None = None
    summary: str | None = None
    accomplishments: str | None = None
    next_steps: str | None = None


class ReporterOut(BaseModel):
    id: str
    display_name: str


class PpmStatusReportOut(BaseModel):
    id: str
    initiative_id: str
    reporter_id: str | None = None
    reporter: ReporterOut | None = None
    report_date: date_type
    schedule_health: str
    cost_health: str
    scope_health: str
    summary: str | None
    accomplishments: str | None
    next_steps: str | None
    created_at: datetime
    updated_at: datetime


# --- Cost Lines ---


class PpmCostLineCreate(BaseModel):
    description: str
    category: Literal["capex", "opex"]
    planned: float = 0
    actual: float = 0
    date: date_type | None = None


class PpmCostLineUpdate(BaseModel):
    description: str | None = None
    category: Literal["capex", "opex"] | None = None
    planned: float | None = None
    actual: float | None = None
    date: date_type | None = None


class PpmCostLineOut(BaseModel):
    id: str
    initiative_id: str
    description: str
    category: str
    planned: float
    actual: float
    date: date_type | None = None
    created_at: datetime
    updated_at: datetime


# --- Budget Lines ---


def blank_description_to_none(value: str | None) -> str | None:
    """A budget line's description is optional: a blank is "no description".

    The dialog already sends ``null`` for an empty box; this keeps an API or
    MCP caller from storing ``""`` as a second "nothing" state.
    """
    if value is None:
        return None
    stripped = value.strip()
    return stripped or None


class PpmBudgetLineCreate(BaseModel):
    fiscal_year: int
    category: Literal["capex", "opex"]
    description: str | None = None
    amount: float = 0

    @field_validator("description")
    @classmethod
    def _normalise_description(cls, value: str | None) -> str | None:
        return blank_description_to_none(value)


class PpmBudgetLineUpdate(BaseModel):
    fiscal_year: int | None = None
    category: Literal["capex", "opex"] | None = None
    description: str | None = None
    amount: float | None = None

    @field_validator("description")
    @classmethod
    def _normalise_description(cls, value: str | None) -> str | None:
        return blank_description_to_none(value)


class PpmBudgetLineOut(BaseModel):
    id: str
    initiative_id: str
    fiscal_year: int
    category: str
    description: str | None = None
    amount: float
    created_at: datetime
    updated_at: datetime


# --- Risks ---


class PpmRiskCreate(BaseModel):
    title: str
    description: str | None = None
    probability: int = Field(3, ge=1, le=5)
    impact: int = Field(3, ge=1, le=5)
    mitigation: str | None = None
    owner_id: str | None = None
    status: Literal["open", "mitigating", "mitigated", "closed", "accepted"] = "open"


class PpmRiskUpdate(BaseModel):
    title: str | None = None
    description: str | None = None
    probability: int | None = Field(None, ge=1, le=5)
    impact: int | None = Field(None, ge=1, le=5)
    mitigation: str | None = None
    owner_id: str | None = None
    status: Literal["open", "mitigating", "mitigated", "closed", "accepted"] | None = None


class PpmRiskOut(BaseModel):
    id: str
    initiative_id: str
    title: str
    description: str | None
    probability: int
    impact: int
    risk_score: int
    mitigation: str | None
    owner_id: str | None
    owner_name: str | None = None
    status: str
    created_at: datetime
    updated_at: datetime


# --- External reference (work packages and tasks) ---


class _ExternalReferenceFields(BaseModel):
    """``external_url`` + ``external_ref`` on a work package or task.

    Both normalised by ``app.services.ppm_external_ref``; a create also checks
    the pair (a display name needs a URL). An update checks the pair in the
    route, against the row's resulting state.
    """

    external_url: str | None = None
    external_ref: str | None = None

    @field_validator("external_url")
    @classmethod
    def _normalise_external_url(cls, value: str | None) -> str | None:
        return normalise_external_url(value)

    @field_validator("external_ref")
    @classmethod
    def _normalise_external_ref(cls, value: str | None) -> str | None:
        return normalise_external_ref(value)


class _ExternalReferenceCreate(_ExternalReferenceFields):
    @model_validator(mode="after")
    def _check_reference_pair(self):
        check_reference_pair(self.external_url, self.external_ref)
        return self


# --- Tasks ---


class PpmTaskCreate(_ExternalReferenceCreate):
    title: str
    description: str | None = None
    status: Literal["todo", "in_progress", "done", "blocked"] = "todo"
    priority: Literal["critical", "high", "medium", "low"] = "medium"
    assignee_id: str | None = None
    start_date: date_type | None = None
    due_date: date_type | None = None
    sort_order: int = 0
    tags: list[str] = []
    wbs_id: str | None = None


class PpmTaskUpdate(_ExternalReferenceFields):
    title: str | None = None
    description: str | None = None
    status: Literal["todo", "in_progress", "done", "blocked"] | None = None
    priority: Literal["critical", "high", "medium", "low"] | None = None
    assignee_id: str | None = None
    start_date: date_type | None = None
    due_date: date_type | None = None
    sort_order: int | None = None
    tags: list[str] | None = None
    wbs_id: str | None = None


class PpmTaskOut(BaseModel):
    id: str
    initiative_id: str
    title: str
    description: str | None
    status: str
    priority: str
    assignee_id: str | None
    assignee_name: str | None = None
    start_date: date_type | None = None
    due_date: date_type | None
    sort_order: int
    tags: list[str]
    wbs_id: str | None = None
    external_url: str | None = None
    external_ref: str | None = None
    comment_count: int = 0
    created_at: datetime
    updated_at: datetime


# --- Task Comments ---


class PpmTaskCommentCreate(BaseModel):
    content: str = Field(..., min_length=1, max_length=10000)


class PpmTaskCommentUpdate(BaseModel):
    content: str = Field(..., min_length=1, max_length=10000)


class PpmTaskCommentOut(BaseModel):
    id: str
    task_id: str
    user_id: str
    user_display_name: str
    content: str
    created_at: datetime
    updated_at: datetime


# --- WBS (Work Breakdown Structure) ---


class PpmWbsCreate(_ExternalReferenceCreate):
    title: str
    description: str | None = None
    parent_id: str | None = None
    start_date: date_type | None = None
    end_date: date_type | None = None
    sort_order: int = 0
    is_milestone: bool = False
    completion: float = Field(0, ge=0, le=100)
    assignee_id: str | None = None


class PpmWbsUpdate(_ExternalReferenceFields):
    title: str | None = None
    description: str | None = None
    parent_id: str | None = None
    start_date: date_type | None = None
    end_date: date_type | None = None
    sort_order: int | None = None
    is_milestone: bool | None = None
    completion: float | None = Field(None, ge=0, le=100)
    assignee_id: str | None = None


class PpmWbsOut(BaseModel):
    id: str
    initiative_id: str
    parent_id: str | None
    title: str
    description: str | None
    start_date: date_type | None
    end_date: date_type | None
    sort_order: int
    is_milestone: bool = False
    completion: float = 0
    assignee_id: str | None = None
    assignee_name: str | None = None
    progress: float = 0
    task_count: int = 0
    external_url: str | None = None
    external_ref: str | None = None
    created_at: datetime
    updated_at: datetime


# --- Gantt row move (drag a row in the task list) ---


class PpmGanttMove(BaseModel):
    """Move one Gantt row: re-parent it and place it among its siblings.

    ``position`` is the index among the same-kind siblings under the new
    parent (work packages and tasks keep separate orders), counted with the
    moved row left out; a value past the end appends.
    """

    kind: Literal["task", "wbs"]
    id: uuid.UUID
    parent_wbs_id: uuid.UUID | None = None
    position: int = Field(..., ge=0)


# --- Gantt Dependencies (FS only for now) ---


class PpmDependencyCreate(BaseModel):
    pred_kind: Literal["task", "wbs"]
    pred_id: str
    succ_kind: Literal["task", "wbs"]
    succ_id: str
    kind: Literal["FS"] = "FS"


class PpmDependencyOut(BaseModel):
    id: str
    initiative_id: str
    pred_kind: Literal["task", "wbs"]
    pred_id: str
    succ_kind: Literal["task", "wbs"]
    succ_id: str
    kind: str
    created_at: datetime


# --- Gantt / Dashboard ---


class PpmGanttStakeholder(BaseModel):
    user_id: str
    display_name: str
    role_key: str


class PpmRollup(BaseModel):
    """What a parent row shows in place of costs or dates it has not got.

    The quartet is two pairs, each all set or all ``None`` on its own: the
    planned pair when the parent has no budget line of its own and some
    initiative beneath it has, the actual pair when it has no cost line of its
    own and some initiative beneath it has. The dates
    are set only when it has neither a start nor an end date. ``descendant_count``
    is the number of initiatives beneath it on the board
    (``app.services.ppm_rollup``).
    """

    descendant_count: int
    capex_planned: float | None = None
    capex_actual: float | None = None
    opex_planned: float | None = None
    opex_actual: float | None = None
    start_date: str | None = None
    end_date: str | None = None


class PpmRollupYear(BaseModel):
    """One fiscal year of the initiatives beneath one initiative.

    ``year`` is ``None`` for cost lines without a date, which belong to no year.
    Budget lines sit on their stored fiscal year, cost lines on the fiscal year
    their date falls in (the same rule as ``ppm.byYear``).
    """

    year: int | None
    capex_budget: float = 0
    opex_budget: float = 0
    capex_actual: float = 0
    opex_actual: float = 0


class PpmRollupOut(BaseModel):
    """``GET /ppm/initiatives/{id}/rollup``: the initiatives beneath one initiative.

    Always summed over the descendants alone, never including the initiative's
    own lines or dates — the Overview and Budget & Costs tabs show it beside
    those, or in their place on a side the initiative has no lines of its own
    for. ``has_budget_lines`` / ``has_cost_lines`` describe the initiative
    itself; ``by_year`` is ascending with the undated entry last. The six
    amounts are ``None``, and ``by_year`` empty, when withheld: the reader may
    not see the costs of every initiative they add up.
    """

    descendant_count: int
    capex_planned: float | None = 0
    capex_actual: float | None = 0
    opex_planned: float | None = 0
    opex_actual: float | None = 0
    total_planned: float | None = 0
    total_actual: float | None = 0
    start_date: str | None = None
    end_date: str | None = None
    has_budget_lines: bool = False
    has_cost_lines: bool = False
    by_year: list[PpmRollupYear] = []


class PpmGroupRef(BaseModel):
    """A group a board row belongs to: the related card that names it."""

    id: str
    name: str


class PpmGanttItem(BaseModel):
    id: str
    name: str
    subtype: str | None
    status: str | None
    parent_id: str | None
    start_date: str | None
    end_date: str | None
    cost_budget: float | None
    cost_actual: float | None
    # None when withheld: the reader may not see this initiative's costs.
    capex_planned: float | None = 0
    capex_actual: float | None = 0
    opex_planned: float | None = 0
    opex_actual: float | None = 0
    # Every group the row belongs to, in board order: under a related-card-type
    # grouping one per visible card of that type it is related to now, so an
    # initiative related to two Applications is listed under both. ``group_id`` /
    # ``group_name`` repeat the first entry for clients that read one group.
    groups: list[PpmGroupRef] = []
    group_id: str | None = None
    group_name: str | None = None
    # Under a ``subtype:<key>`` grouping, True on the initiative that names its
    # group (the board shows it as the group header, never as a row).
    group_anchor: bool = False
    latest_report: PpmStatusReportOut | None = None
    latest_report_id: str | None = None
    stakeholders: list[PpmGanttStakeholder] = []
    rollup: PpmRollup | None = None


class PpmGroupOption(BaseModel):
    type_key: str
    type_label: str
    # The metamodel entity, so callers can resolve the display name themselves.
    # `type_label` used to be the raw type key, which surfaced internal slugs in
    # the grouping dropdown whenever the caller had no metamodel to look up.
    translations: dict = {}
    icon: str | None = None
    color: str | None = None
