"""Entity-section descriptors for the card-context and module tables, consumed by
the generic :mod:`entities` engine.

Listed in dependency order: a section's intra-module parents come first
(``PpmWbs`` before ``PpmTask`` before ``PpmTaskComment``; ``Risk`` before
``RiskCard``/``RiskMitigationTask`` before the occurrences; ``ArchitectureDecision``
before its card links, decision links, people, files and diagram links, with the
file contents before the files; ``Survey`` before ``SurveyResponse``). Cards and relations
are applied earlier by the bespoke core sections, so card FKs always resolve.

Deliberately absent: ``events``, ``mutation_batches`` and ``audit_log``. They are
this instance's own history — who changed what, who signed in, which admin
touched which setting — not workspace content. Copying the security audit log
(``audit_log``, migration 154) onto another instance would forge that instance's
sign-in and admin record, so it is never exported and never imported.

Also absent: ``mcp_sessions`` (migration 181). A row is a live credential, an
AI tool's connection to this instance's MCP server, bound to this instance's
SECRET_KEY: on another instance it would be either useless or, with the same
secret, a connection nobody there signed in for.
"""

from __future__ import annotations

import sqlalchemy as sa

from app.models.architecture_decision import ArchitectureDecision
from app.models.architecture_decision_card import ArchitectureDecisionCard
from app.models.architecture_decision_diagram import ArchitectureDecisionDiagram
from app.models.architecture_decision_file import (
    ArchitectureDecisionFile,
    ArchitectureDecisionFileContent,
)
from app.models.architecture_decision_link import ArchitectureDecisionLink
from app.models.architecture_decision_person import ArchitectureDecisionPerson
from app.models.bookmark import Bookmark
from app.models.card_logo import CardLogo
from app.models.comment import Comment
from app.models.custom_locale import CustomLocale, CustomLocaleString
from app.models.diagram import Diagram
from app.models.diagram_favorite import DiagramFavorite
from app.models.diagram_group import DiagramGroup
from app.models.document import Document
from app.models.document_comment import DocumentComment
from app.models.document_history import DocumentHistoryEntry
from app.models.document_image import DocumentImage
from app.models.file_attachment import FileAttachment
from app.models.ppm_cost_line import PpmBudgetLine, PpmCostLine
from app.models.ppm_dependency import PpmDependency
from app.models.ppm_risk import PpmRisk
from app.models.ppm_status_report import PpmStatusReport
from app.models.ppm_task import PpmTask
from app.models.ppm_task_comment import PpmTaskComment
from app.models.ppm_wbs import PpmWbs
from app.models.process_assessment import ProcessAssessment
from app.models.process_diagram import ProcessDiagram
from app.models.process_element import ProcessElement, ProcessElementOrganization
from app.models.process_flow_version import ProcessFlowVersion
from app.models.process_message_flow import ProcessMessageFlow
from app.models.risk import Risk, RiskCard
from app.models.risk_mitigation_task import RiskMitigationTask, RiskMitigationTaskOccurrence
from app.models.saved_report import SavedReport
from app.models.soaw import SoAW
from app.models.stakeholder import Stakeholder
from app.models.survey import Survey, SurveyResponse
from app.models.todo import Todo
from app.models.turbolens import TurboLensAnalysisRun, TurboLensComplianceFinding
from app.models.web_portal import WebPortal
from app.services import custom_locale_store
from app.services.workspace_io import remap
from app.services.workspace_io.entities import EntitySection

# Sheet name for the bespoke Diagram↔Card association (handled like CardTags).
SHEET_DIAGRAM_CARDS = "DiagramCards"
# Sheet name for the bespoke Diagram↔Group association (both PKs preserved).
SHEET_DIAGRAM_GROUP_MEMBERS = "DiagramGroupMembers"
# Sheet name for the bespoke Bookmark↔User share association (user matched by email).
SHEET_BOOKMARK_SHARES = "BookmarkShares"

ENTITY_SECTIONS: tuple[EntitySection, ...] = (
    # --- Card context ----------------------------------------------------
    EntitySection(
        "Stakeholders", Stakeholder, card_fk_columns=("card_id",), user_fk_columns=("user_id",)
    ),
    EntitySection(
        "Documents", Document, card_fk_columns=("card_id",), user_fk_columns=("created_by",)
    ),
    EntitySection(
        "Comments",
        Comment,
        card_fk_columns=("card_id",),
        user_fk_columns=("user_id",),
        self_parent_column="parent_id",
    ),
    EntitySection(
        "Todos",
        Todo,
        card_fk_columns=("card_id",),
        user_fk_columns=("assigned_to", "created_by"),
        # An in-app link: /cards/{id}, /ppm/{id}?tab=…
        rewrite=remap.rewrite_todo_row,
        id_bearing_columns=("link",),
    ),
    EntitySection(
        "FileAttachments",
        FileAttachment,
        card_fk_columns=("card_id",),
        user_fk_columns=("created_by",),
        asset_columns=(("data", "bytes", "bin"),),
        filename_column="name",  # keep the original filename + extension
    ),
    EntitySection(
        "CardLogos",
        CardLogo,
        card_fk_columns=("card_id",),
        user_fk_columns=("created_by",),
        asset_columns=(("data", "bytes", "bin"),),
        # Served to visitors with no account (GET /cards/{id}/logo).
        image_columns=("data", "mime_type"),
    ),
    EntitySection(
        "Diagrams",
        Diagram,
        user_fk_columns=("created_by",),
        # Extract the DrawIO XML from data["xml"] into a real .drawio file;
        # the thumbnail / view / card_refs keys stay inline as JSON.
        json_asset_columns=(("data", "xml", "drawio"),),
        filename_column="name",
        # Publication state never travels. A diagram imported into another
        # instance lands unpublished with no slug, so cloning a workspace can
        # never silently re-expose a public link on the target — the operator
        # there has to make that decision themselves. Excluded rather than
        # exported-and-reset because `public_slug` is unique: carrying it would
        # also collide the moment two instances shared a bundle.
        exclude_columns=(
            "is_published",
            "public_slug",
            "access_mode",
            "allowed_email_domains",
        ),
        # Every card cell carries cardId="<uuid>" and every synced edge
        # relationId="<uuid>" (#1246).
        rewrite=remap.rewrite_diagram_row,
        id_bearing_columns=("data",),
    ),
    # Diagram groups (shared) + per-user favorites. After Diagrams so the
    # favorites' diagram_id (an intra-module FK, preserved verbatim) resolves.
    EntitySection("DiagramGroups", DiagramGroup, user_fk_columns=("created_by",)),
    EntitySection("DiagramFavorites", DiagramFavorite, user_fk_columns=("user_id",)),
    # --- BPM --------------------------------------------------------------
    EntitySection(
        "ProcessDiagrams",
        ProcessDiagram,
        card_fk_columns=("process_id",),
        user_fk_columns=("created_by",),
        asset_columns=(("bpmn_xml", "text", "bpmn"), ("svg_thumbnail", "text", "svg")),
        # calledElement / turboea:processRef name a BusinessProcess card.
        rewrite=remap.rewrite_process_diagram_row,
        id_bearing_columns=("bpmn_xml",),
    ),
    EntitySection(
        "ProcessElements",
        ProcessElement,
        card_fk_columns=(
            "process_id",
            "application_id",
            "data_object_id",
            "it_component_id",
            "business_process_id",
        ),
        # A copy of the called process's card id out of the XML.
        rewrite=remap.rewrite_process_element_row,
        id_bearing_columns=("called_element",),
    ),
    # After ProcessElements so the junction's element_id (an intra-module FK,
    # preserved verbatim) resolves; organization_id is remapped by card ref.
    EntitySection(
        "ProcessElementOrgs",
        ProcessElementOrganization,
        card_fk_columns=("organization_id",),
    ),
    # Message flows between pools; `interface_id` is the one EA link a flow
    # carries, remapped by card ref like an element's Application link.
    EntitySection(
        "ProcessMessageFlows",
        ProcessMessageFlow,
        card_fk_columns=("process_id", "interface_id"),
    ),
    EntitySection(
        "ProcessFlowVersions",
        ProcessFlowVersion,
        card_fk_columns=("process_id",),
        user_fk_columns=("created_by", "submitted_by", "approved_by", "withdrawn_by"),
        self_parent_column="based_on_id",
        asset_columns=(("bpmn_xml", "text", "bpmn"), ("svg_thumbnail", "text", "svg")),
        # The XML as above, plus a draft's per-step card links.
        rewrite=remap.rewrite_flow_version_row,
        id_bearing_columns=("bpmn_xml", "draft_element_links"),
    ),
    EntitySection(
        "ProcessAssessments",
        ProcessAssessment,
        card_fk_columns=("process_id",),
        user_fk_columns=("assessor_id",),
    ),
    # --- PPM (wbs before task before comment/dependency) -----------------
    EntitySection(
        "PpmStatusReports",
        PpmStatusReport,
        card_fk_columns=("initiative_id",),
        user_fk_columns=("reporter_id",),
    ),
    EntitySection("PpmCostLines", PpmCostLine, card_fk_columns=("initiative_id",)),
    EntitySection("PpmBudgetLines", PpmBudgetLine, card_fk_columns=("initiative_id",)),
    EntitySection(
        "PpmRisks", PpmRisk, card_fk_columns=("initiative_id",), user_fk_columns=("owner_id",)
    ),
    EntitySection(
        "PpmWbs",
        PpmWbs,
        card_fk_columns=("initiative_id",),
        user_fk_columns=("assignee_id",),
        self_parent_column="parent_id",
    ),
    EntitySection(
        "PpmTasks", PpmTask, card_fk_columns=("initiative_id",), user_fk_columns=("assignee_id",)
    ),
    EntitySection("PpmTaskComments", PpmTaskComment, user_fk_columns=("user_id",)),
    EntitySection("PpmDependencies", PpmDependency, card_fk_columns=("initiative_id",)),
    # --- GRC risk register -----------------------------------------------
    EntitySection("Risks", Risk, user_fk_columns=("owner_id", "accepted_by", "created_by")),
    EntitySection("RiskCards", RiskCard, card_fk_columns=("card_id",)),
    EntitySection(
        "RiskMitigationTasks", RiskMitigationTask, user_fk_columns=("owner_id", "created_by")
    ),
    EntitySection(
        "RiskMitTaskOccurrences",
        RiskMitigationTaskOccurrence,
        user_fk_columns=("assigned_owner_id", "completed_by", "owner_at_completion"),
    ),
    # --- TurboLens compliance ----------------------------------------------
    # Runs before findings (NOT-NULL run_id resolves verbatim — module PKs are
    # preserved); after Risks so a promoted finding's risk_id back-link resolves.
    # Only runs actually referenced by a finding are exported — vendor/duplicate/
    # architect analysis results stay instance-local (they can be regenerated).
    EntitySection(
        "TurbolensAnalysisRuns",
        TurboLensAnalysisRun,
        user_fk_columns=("created_by",),
        export_where=sa.or_(
            TurboLensAnalysisRun.id.in_(sa.select(TurboLensComplianceFinding.run_id)),
            TurboLensAnalysisRun.id.in_(
                sa.select(TurboLensComplianceFinding.last_seen_run_id).where(
                    TurboLensComplianceFinding.last_seen_run_id.is_not(None)
                )
            ),
        ),
    ),
    EntitySection(
        "ComplianceFindings",
        TurboLensComplianceFinding,
        card_fk_columns=("card_id",),
        user_fk_columns=("reviewed_by",),
        # A hash over the card id: a copied key never matches a re-scan.
        rewrite=remap.refresh_finding_key_row,
        id_bearing_columns=("finding_key",),
    ),
    # --- Governance / delivery -------------------------------------------
    # The pictures in decision and SoAW text, before the documents that show
    # them. The text names a picture by its id
    # (``/api/v1/document-images/{kind}/{id}``), which survives the transfer
    # like every module PK, so no text is rewritten. ``used_at`` travels with
    # the row: a picture a document holds is never purged as unused.
    EntitySection(
        "DocumentImages",
        DocumentImage,
        user_fk_columns=("created_by",),
        asset_columns=(("data", "bytes", "bin"),),
    ),
    EntitySection(
        "Adrs",
        ArchitectureDecision,
        user_fk_columns=("created_by", "recorded_by", "outcome_by"),
        self_parent_column="parent_id",
        # Mention spans name cards and users in the four text sections; the
        # signatories name users.
        rewrite=remap.rewrite_adr_row,
        id_bearing_columns=(
            "context",
            "decision",
            "consequences",
            "alternatives_considered",
            "signatories",
        ),
    ),
    EntitySection("AdrCards", ArchitectureDecisionCard, card_fk_columns=("card_id",)),
    # Decision-to-decision links: both ends are decision ids, preserved
    # verbatim like every module PK, so they need no remap.
    EntitySection("AdrLinks", ArchitectureDecisionLink),
    # A person whose user has no match on the target keeps the stored name
    # with user_id null (the FK is nullable).
    EntitySection("AdrPeople", ArchitectureDecisionPerson, user_fk_columns=("user_id",)),
    # The bytes before the file rows that point at them: one content row may
    # be shared by the file rows of several revisions.
    EntitySection(
        "AdrFileContents",
        ArchitectureDecisionFileContent,
        asset_columns=(("data", "bytes", "bin"),),
    ),
    EntitySection("AdrFiles", ArchitectureDecisionFile, user_fk_columns=("created_by",)),
    # Live links from a decision to a free-draw diagram. Both ends are module
    # PKs (``Diagrams`` and ``Adrs`` both come earlier and keep their ids), so
    # they resolve verbatim with no remap, like ``AdrLinks``.
    EntitySection("AdrDiagrams", ArchitectureDecisionDiagram),
    EntitySection(
        "Soaws",
        SoAW,
        card_fk_columns=("initiative_id",),
        user_fk_columns=("created_by", "outcome_by"),
        self_parent_column="parent_id",
        # Mention spans in each section's rich text; signatories name users.
        rewrite=remap.rewrite_soaw_row,
        id_bearing_columns=("sections", "signatories"),
    ),
    # The discussion and the timeline of decisions and SoAWs, after both
    # owners. A reply's parent is a preserved PK, placed before it. Both carry
    # ``created_at`` (threads and replies are ordered by it; it is a timeline
    # row's date). An empty ``body`` (a deleted comment, a rejection without a
    # reason) comes back as ``""``, as every section's empty text does.
    EntitySection(
        "DocumentComments",
        DocumentComment,
        user_fk_columns=("author_id", "resolved_by"),
        self_parent_column="parent_id",
        rewrite=remap.rewrite_document_comment_row,
        id_bearing_columns=("body",),
        carry_timestamps=("created_at",),
    ),
    # ``seq`` is an identity the target assigns: never carried. Exported in
    # ``seq`` order and inserted in sheet order, so the timeline keeps it.
    EntitySection(
        "DocumentHistory",
        DocumentHistoryEntry,
        user_fk_columns=("actor_id",),
        exclude_columns=("seq",),
        export_order_by=(DocumentHistoryEntry.seq,),
        rewrite=remap.rewrite_document_history_row,
        id_bearing_columns=("content", "signatories"),
        carry_timestamps=("created_at",),
    ),
    # --- Saved views + surveys -------------------------------------------
    # Report scopes and filters, survey targets, portal and bookmark tag
    # filters all hold card or tag ids.
    EntitySection(
        "SavedReports",
        SavedReport,
        user_fk_columns=("owner_id",),
        rewrite=remap.rewrite_saved_report_row,
        id_bearing_columns=("config",),
    ),
    EntitySection(
        "Bookmarks",
        Bookmark,
        user_fk_columns=("user_id",),
        rewrite=remap.rewrite_bookmark_row,
        id_bearing_columns=("filters", "query"),
    ),
    EntitySection(
        "WebPortals",
        WebPortal,
        user_fk_columns=("created_by",),
        rewrite=remap.rewrite_portal_row,
        id_bearing_columns=("filters",),
    ),
    EntitySection(
        "Surveys",
        Survey,
        user_fk_columns=("created_by",),
        rewrite=remap.rewrite_survey_row,
        id_bearing_columns=("target_filters",),
    ),
    EntitySection(
        "SurveyResponses",
        SurveyResponse,
        card_fk_columns=("card_id",),
        user_fk_columns=("user_id",),
        # A relation answer is a list of {id, name} card refs.
        rewrite=remap.rewrite_survey_response_row,
        id_bearing_columns=("responses",),
    ),
    # Custom languages: the language, then its strings (one row per namespace).
    # ``translate_job`` is this instance's transient AI-job state, not content.
    # The two blobs are far over a workbook cell's 32 767 characters, so they
    # travel as JSON assets. A language's ``metamodel`` labels travel inside
    # the metamodel records' own ``translations`` (bespoke core sections).
    # A language is matched by its code as well as its id: a target that
    # created the same language itself keeps its own row, and the bundle's
    # strings land on it — a namespace it already holds is skipped, a missing
    # one is added. A row a hand-edited bundle gives a built-in code (``de``)
    # or an English name unfit for a prompt is refused, with its strings.
    EntitySection(
        "CustomLocales",
        CustomLocale,
        exclude_columns=("translate_job",),
        natural_key=("code",),
        refuse=custom_locale_store.transfer_problem,
    ),
    EntitySection(
        "CustomLocaleStrings",
        CustomLocaleString,
        asset_columns=(("strings", "json", "json"), ("meta", "json", "json")),
        natural_key=("locale_id", "namespace"),
        parent_columns=(("locale_id", "CustomLocales"),),
    ),
)
