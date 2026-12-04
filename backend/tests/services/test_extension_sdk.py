"""Guard the extension SDK surface (the semver'd contract).

Backend extensions may import ONLY from ``app.services.extensions.sdk``
(AST-enforced in the vendor repo's CI), so anything an extension route
needs must be re-exported here. These tests pin each SDK minor's surface
to the exact core objects — a rename or removal in core must consciously
update the SDK (and its version), never silently break installed
extensions.
"""

from __future__ import annotations

import pytest

from app.api import deps as core_deps
from app.database import get_db as core_get_db
from app.services.extensions import sdk


def test_sdk_version_is_current():
    assert sdk.SDK_VERSION == "1.23"


def test_sdk_reexports_route_dependencies_verbatim():
    # SDK 1.1 — extension route handlers authenticate, check permissions,
    # and open DB sessions exclusively through these re-exports.
    assert sdk.get_current_user is core_deps.get_current_user
    assert sdk.require_permission is core_deps.require_permission
    assert sdk.get_db is core_get_db


def test_sdk_1_2_surface_exists():
    # SDK 1.2 — core-data bridge, event subscriptions, encrypted secrets.
    # Presence-pinned so a rename in core is a conscious SDK change.
    assert sdk.ExtensionError is not None
    assert issubclass(sdk.ExtensionPermissionError, sdk.ExtensionError)
    assert issubclass(sdk.ExtensionDataError, sdk.ExtensionError)
    assert sdk.ExtTodo is not None
    assert sdk.TodosBridge is not None
    assert sdk.EventSubscription is not None
    assert sdk.SupportsEventHandlers is not None


def test_sdk_1_3_surface_exists():
    # SDK 1.3 — read-only users bridge for connector extensions.
    assert sdk.ExtUser is not None
    assert sdk.UsersBridge is not None


def test_sdk_1_4_surface_exists():
    # SDK 1.4 — batch settings on the context (one transaction for N keys).
    fields = sdk.ExtensionContext.__dataclass_fields__
    assert "get_settings" in fields
    assert "set_settings" in fields


def test_sdk_1_5_surface_exists():
    # SDK 1.5 — inventory data bridge, cron jobs, card events scope.
    assert sdk.ExtCard is not None
    assert sdk.ExtCardPage is not None
    assert sdk.ExtRelation is not None
    assert sdk.DataBridge is not None
    fields = sdk.ExtensionContext.__dataclass_fields__
    assert "data" in fields
    job_fields = sdk.ExtensionJob.__dataclass_fields__
    assert "cron" in job_fields


def test_ext_card_is_frozen_and_wire_shaped():
    card = sdk.ExtCard(
        id="c1",
        type="Application",
        subtype=None,
        name="App",
        description=None,
        parent_id=None,
        parent_label=None,
        status="ACTIVE",
        approval_status="DRAFT",
        reference=None,
        alias=None,
        lifecycle={},
        attributes={"k": "v"},
        data_quality=0.0,
        created_at=None,
        updated_at=None,
    )
    assert card.attributes == {"k": "v"}
    try:
        card.name = "x"  # type: ignore[misc]
        raise AssertionError("ExtCard must be frozen")
    except AttributeError:
        pass


def test_extension_job_interval_construction_still_works():
    # 1.4-era positional construction (name, interval_seconds, run) must
    # keep working; cron stays an optional keyword.
    async def run(ctx):
        pass

    job = sdk.ExtensionJob("tick", 60, run)
    assert job.interval_seconds == 60
    assert job.cron is None
    cron_job = sdk.ExtensionJob(name="nightly", interval_seconds=None, run=run, cron="0 3 * * *")
    assert cron_job.cron == "0 3 * * *"


def test_ext_user_is_frozen_and_wire_shaped():
    user = sdk.ExtUser(id="u1", email="a@b.c", display_name="A", is_active=True)
    assert user.id == "u1"
    try:
        user.email = "x@y.z"  # type: ignore[misc]
        raise AssertionError("ExtUser must be frozen")
    except AttributeError:
        pass


def test_ext_todo_is_frozen_and_wire_shaped():
    todo = sdk.ExtTodo(
        id="t1",
        card_id=None,
        description="d",
        status="open",
        link=None,
        is_system=False,
        assigned_to=None,
        created_by=None,
        due_date=None,
        created_at=None,
        updated_at=None,
        external_ref="PROJ-1",
        external_url="https://tracker/PROJ-1",
        external_source="jira-sync",
        series_id=None,
        recurrence_unit="none",
    )
    assert todo.external_ref == "PROJ-1"


def test_event_subscription_defaults_exclude_self():
    async def handler(ctx, message):
        pass

    sub = sdk.EventSubscription(prefix="todo.", handler=handler)
    # include_self defaults False: an extension does not receive events its
    # own bridge writes caused — the sync-loop breaker.
    assert sub.include_self is False


def test_extension_context_1_1_construction_still_works():
    # 1.1-era code (and tests) construct ExtensionContext without the 1.2
    # fields — they must stay optional.
    ctx = sdk.ExtensionContext(
        key="sample-ext",
        session_factory=lambda: None,  # type: ignore[return-value]
        logger=__import__("logging").getLogger("test"),
        get_setting=None,  # type: ignore[arg-type]
        set_setting=None,  # type: ignore[arg-type]
    )
    assert ctx.todos is None
    assert ctx.get_secret is None
    assert ctx.set_secret is None
    assert ctx.users is None
    assert ctx.get_settings is None
    assert ctx.set_settings is None
    assert ctx.data is None
    assert ctx.decisions is None
    assert ctx.settings_namespace == "ext.sample-ext."


def test_1_1_shaped_instance_still_satisfies_protocol():
    # The loader's isinstance check is attribute-presence-based. An extension
    # WITHOUT the optional 1.2 hooks (get_event_handlers) must keep loading.
    class OldExtension:
        key = "old-ext"
        sdk_version = "1.1"

        def get_router(self):
            return None

        def get_permissions(self):
            return {}

        def get_migrations(self):
            return []

        def get_jobs(self):
            return []

        async def on_startup(self, ctx):
            pass

    assert isinstance(OldExtension(), sdk.TurboExtension)


def test_sdk_compatibility_is_major_only():
    # An extension built for 1.0 keeps loading on a 1.2 core (additive minor).
    assert sdk.sdk_compatible("1.0")
    assert sdk.sdk_compatible("1.1")
    assert sdk.sdk_compatible("1.2")
    assert sdk.sdk_compatible("1.3")
    assert sdk.sdk_compatible("1.4")
    assert sdk.sdk_compatible("1.5")
    assert sdk.sdk_compatible("1.8")
    assert sdk.sdk_compatible("1.10")
    assert sdk.sdk_compatible("1.11")
    assert sdk.sdk_compatible("1.12")
    assert sdk.sdk_compatible("1.13")
    assert sdk.sdk_compatible("1.14")
    assert sdk.sdk_compatible("1.15")
    assert sdk.sdk_compatible("1.16")
    assert sdk.sdk_compatible("1.17")
    assert sdk.sdk_compatible("1.18")
    assert sdk.sdk_compatible("1.19")
    assert sdk.sdk_compatible("1.20")
    assert sdk.sdk_compatible("1.21")
    assert sdk.sdk_compatible("1.22")
    assert sdk.sdk_compatible("1.23")
    assert not sdk.sdk_compatible("2.0")


def test_sdk_minor_newer_truth_table():
    # Newer minor on the same major → warn (still loads).
    assert sdk.sdk_minor_newer("1.24")
    # Same or older minor → no warning.
    assert not sdk.sdk_minor_newer("1.23")
    assert not sdk.sdk_minor_newer("1.22")
    assert not sdk.sdk_minor_newer("1.21")
    assert not sdk.sdk_minor_newer("1.20")
    assert not sdk.sdk_minor_newer("1.19")
    assert not sdk.sdk_minor_newer("1.18")
    assert not sdk.sdk_minor_newer("1.17")
    assert not sdk.sdk_minor_newer("1.16")
    assert not sdk.sdk_minor_newer("1.15")
    assert not sdk.sdk_minor_newer("1.14")
    assert not sdk.sdk_minor_newer("1.13")
    assert not sdk.sdk_minor_newer("1.12")
    assert not sdk.sdk_minor_newer("1.11")
    assert not sdk.sdk_minor_newer("1.10")
    assert not sdk.sdk_minor_newer("1.8")
    assert not sdk.sdk_minor_newer("1.5")
    assert not sdk.sdk_minor_newer("1.4")
    assert not sdk.sdk_minor_newer("1.3")
    assert not sdk.sdk_minor_newer("1.2")
    assert not sdk.sdk_minor_newer("1.0")
    # Different major is handled by sdk_compatible, not the minor warning.
    assert not sdk.sdk_minor_newer("2.0")
    # Garbage never warns.
    assert not sdk.sdk_minor_newer("nope")
    assert not sdk.sdk_minor_newer("1")


def test_sdk_1_6_surface_exists():
    # SDK 1.6 — extension-delivered notification channels. The hook is
    # duck-typed like get_event_handlers, so the Protocol is a typing helper
    # only and must NOT appear on TurboExtension.
    assert sdk.NotificationChannel is not None
    assert sdk.NotificationDelivery is not None
    assert sdk.SupportsNotificationChannels is not None
    assert not hasattr(sdk.TurboExtension, "get_notification_channels")


def test_notification_delivery_is_frozen_and_wire_shaped():
    payload = sdk.NotificationDelivery(
        notification_id=None,
        user_id="u1",
        type="todo_assigned",
        title="A todo",
        message="",
        link="/todos",
        url="http://localhost:8920/todos",
        data={"k": "v"},
        created_at="2026-01-01T00:00:00+00:00",
    )
    # notification_id is None when the recipient took this type on an
    # extension channel only — there is no bell row behind the delivery.
    assert payload.notification_id is None
    assert payload.data == {"k": "v"}
    # The recipient's email address is deliberately NOT on the payload: a
    # channel that needs it declares core.users.read and goes through
    # ctx.users, so fan-out alone never exposes the directory.
    assert not hasattr(payload, "user_email")
    try:
        payload.title = "x"  # type: ignore[misc]
        raise AssertionError("NotificationDelivery must be frozen")
    except AttributeError:
        pass


def test_sdk_1_8_surface_exists():
    # SDK 1.8 — batch inventory reads, the decisions bridge, the batch handle.
    assert sdk.ExtBatch is not None
    assert sdk.ExtStakeholder is not None
    assert sdk.ExtDecision is not None
    assert sdk.DecisionsBridge is not None
    assert "decisions" in sdk.ExtensionContext.__dataclass_fields__
    for name in ("get_cards", "get_relations_for", "get_stakeholders_for"):
        assert hasattr(sdk.DataBridge, name)


def test_ext_batch_and_stakeholder_are_frozen():
    handle = sdk.ExtBatch(id="b1", label="nightly")
    assert handle.id == "b1"
    try:
        handle.id = "x"  # type: ignore[misc]
        raise AssertionError("ExtBatch must be frozen")
    except AttributeError:
        pass
    row = sdk.ExtStakeholder(card_id="c1", user_id="u1", role="owner")
    # Least privilege: the inventory grant alone never exposes the directory.
    assert not hasattr(row, "display_name")
    assert not hasattr(row, "email")
    try:
        row.role = "x"  # type: ignore[misc]
        raise AssertionError("ExtStakeholder must be frozen")
    except AttributeError:
        pass


def test_ext_decision_is_frozen_and_wire_shaped():
    decision = sdk.ExtDecision(
        id="d1",
        reference_number="ADR-001",
        title="Keep one billing system",
        status="draft",
        revision_number=1,
        linked_card_ids=("c1",),
        attributes={"ext.sample-planner.scenario_id": "s1"},
        created_at=None,
    )
    assert decision.linked_card_ids == ("c1",)
    # SDK 1.17 trailing fields default so the eight-argument call above holds.
    assert (
        decision.standing,
        decision.is_current,
        decision.decided_on,
        decision.effective_from,
        decision.valid_until,
        decision.recorded,
    ) == (None, True, None, None, None, False)
    try:
        decision.status = "signed"  # type: ignore[misc]
        raise AssertionError("ExtDecision must be frozen")
    except AttributeError:
        pass


def test_sdk_1_9_surface_exists():
    # SDK 1.9 — the risks bridge, the notification bridge, and tag +
    # stakeholder writes on the data bridge.
    assert sdk.ExtRisk is not None
    assert sdk.RisksBridge is not None
    assert sdk.NotifyBridge is not None
    for name in ("risks", "notify"):
        assert name in sdk.ExtensionContext.__dataclass_fields__
    for name in ("get", "list_for_card", "find_by_source_ref", "create", "update"):
        assert hasattr(sdk.RisksBridge, name)
    assert hasattr(sdk.NotifyBridge, "send")
    for name in (
        "get_tag_groups",
        "get_card_tags",
        "set_card_tags",
        "assign_stakeholder",
        "remove_stakeholder",
    ):
        assert hasattr(sdk.DataBridge, name)


def test_sdk_1_10_surface_exists():
    # SDK 1.10 — the resolved end-of-life status read on the data bridge.
    assert sdk.ExtEolStatus is not None
    assert hasattr(sdk.DataBridge, "get_eol_status")
    entry = sdk.ExtEolStatus(
        card_id="c1",
        status="approaching",
        source="api",
        eol_product="postgresql",
        eol_cycle="13",
        eol_date="2026-11-13",
        support_date=None,
        latest="13.22",
    )
    try:
        entry.status = "eol"  # type: ignore[misc]
        raise AssertionError("ExtEolStatus must be frozen")
    except AttributeError:
        pass


def test_ext_risk_is_frozen_and_wire_shaped():
    risk = sdk.ExtRisk(
        id="r1",
        reference="R-000001",
        title="Unowned cost centre",
        description="",
        category="financial",
        status="identified",
        source_type="extension",
        source_ref="rule-1:card-1",
        initial_probability="high",
        initial_impact="high",
        initial_level="high",
        residual_level=None,
        owner_id=None,
        target_resolution_date=None,
        linked_card_ids=("c1",),
        created_at=None,
    )
    assert risk.linked_card_ids == ("c1",)
    try:
        risk.status = "closed"  # type: ignore[misc]
        raise AssertionError("ExtRisk must be frozen")
    except AttributeError:
        pass


def test_sdk_1_11_surface_exists():
    # SDK 1.11 — a notification sent under a type the extension declared in
    # its manifest, and one whose details open in the bell instead of a link.
    import inspect

    params = inspect.signature(sdk.NotifyBridge.send).parameters
    assert "type" in params and params["type"].default is None
    assert "detail" in params and params["detail"].default is False


def test_sdk_1_12_surface_exists():
    # SDK 1.12 — the per-card half of the permission question. require_permission
    # is a dependency factory and cannot carry a per-request card id, so these
    # take (db, user, ...) explicitly, the shape PermissionService uses.
    import inspect

    for fn in (sdk.check_card_permission, sdk.require_card_permission):
        params = list(inspect.signature(fn).parameters)
        assert params == [
            "db",
            "user",
            "app_permission",
            "card_id",
            "card_permission",
        ], fn.__name__
        assert inspect.iscoroutinefunction(fn)


def test_per_card_permission_helpers_are_not_grant_gated():
    # They are route dependencies in spirit, like require_permission above, not
    # bridges: one boolean about the CALLER, no content, and core already lets
    # any authenticated user ask more of any card via /cards/{id}/my-permissions.
    # A grant here would mean an extension without one can only write a LESS
    # safe route.
    from app.services.extensions import bundle

    assert not any("permission" in grant for grant in bundle.VALID_GRANTS)


def test_sdk_1_13_surface_exists():
    # SDK 1.13 — the batch scope reachable without the inventory grant. Every
    # write bridge already JOINS an open batch; ``ctx.batch`` is what lets an
    # extension holding only ``core.todos.write`` open one, so a poll cycle is
    # one Audit Log row instead of one per todo.
    import dataclasses

    fields = {f.name: f for f in dataclasses.fields(sdk.ExtensionContext)}
    assert "batch" in fields
    assert fields["batch"].default is None  # 1.12-era direct constructions keep working

    from app.services.extensions import data_service

    assert callable(data_service.open_context_batch)
    assert "core.todos.write" in data_service.CONTEXT_BATCH_GRANTS
    assert "core.cards.write" in data_service.CONTEXT_BATCH_GRANTS


def test_sdk_1_14_surface_exists():
    # SDK 1.14 — the surveys bridge: send a data-maintenance survey to the
    # stakeholders of a set of cards. Send only; closing and applying stay
    # human acts, and the send is what a rollback reverses (by closing).
    import dataclasses

    fields = {f.name: f for f in dataclasses.fields(sdk.ExtensionContext)}
    assert "surveys" in fields
    assert fields["surveys"].default is None  # 1.13-era direct constructions keep working
    assert sdk.SurveysBridge is not None
    assert {f.name for f in dataclasses.fields(sdk.ExtSurvey)} == {
        "id",
        "name",
        "status",
        "target_type",
        "card_count",
        "targeted_card_count",
        "user_count",
        "response_count",
        "completed_count",
        "sent_at",
        "closed_at",
    }
    assert {f.name for f in dataclasses.fields(sdk.ExtSurveyPreview)} == {
        "cards_matched",
        "cards_with_targets",
        "users",
        "requests",
        "targets",
    }
    for name in ("get", "preview", "send", "list_surveys", "pending_responses"):
        assert callable(getattr(sdk.SurveysBridge, name))
    # 1.16: the pending-request read model — ids and the request time only.
    assert {f.name for f in dataclasses.fields(sdk.ExtSurveyResponse)} == {
        "survey_id",
        "card_id",
        "user_id",
        "status",
        "requested_at",
    }
    for name in ("close", "update", "delete", "apply"):
        assert not hasattr(sdk.SurveysBridge, name)

    from app.services.extensions import bundle, data_service

    assert {"core.surveys.read", "core.surveys.write"} <= bundle.VALID_GRANTS
    assert "core.surveys.write" in data_service.CONTEXT_BATCH_GRANTS


def test_sdk_1_18_surface_exists():
    # SDK 1.18 — agent tools: routes an extension offers to AI assistants
    # through the MCP server. The hook is duck-typed like get_event_handlers,
    # so the Protocol is a typing helper only and must NOT be on TurboExtension.
    import dataclasses

    assert sdk.SupportsAgentTools is not None
    assert not hasattr(sdk.TurboExtension, "get_agent_tools")
    assert sdk.AGENT_TOOL_KINDS == ("read", "write", "destructive")
    fields = {f.name: f for f in dataclasses.fields(sdk.AgentTool)}
    assert list(fields) == [
        "name",
        "title",
        "description",
        "method",
        "path",
        "permission",
        "kind",
        "input_schema",
        "path_params",
        "query_params",
        "supports_dry_run",
    ]
    tool = sdk.AgentTool(
        name="list_items",
        title="List items",
        description="Lists the items.",
        method="GET",
        path="/items",
        permission="ext.sample-ext.view",
        kind="read",
    )
    # The optional fields default so a seven-argument construction works.
    assert tool.input_schema is None
    assert tool.path_params == ()
    assert tool.query_params == ()
    assert tool.supports_dry_run is False
    with pytest.raises(dataclasses.FrozenInstanceError):
        tool.name = "other"  # type: ignore[misc]

    from app.services.extensions import bundle

    assert "core.agent.tools" in bundle.VALID_GRANTS


def test_sdk_1_19_surface_exists():
    # SDK 1.19 — ``ctx.on_behalf_of(user)``: writes made for a signed-in
    # person name that person. Defaulted on the context so older direct
    # constructions keep working, wired by build_context, and ungated.
    import dataclasses

    fields = {f.name: f for f in dataclasses.fields(sdk.ExtensionContext)}
    assert "on_behalf_of" in fields
    assert fields["on_behalf_of"].default is None

    from app.services.extensions import bundle, data_service
    from app.services.extensions.jobs import build_context, reset_contexts

    try:
        assert build_context("sample-ext").on_behalf_of is data_service.on_behalf_of
    finally:
        reset_contexts()
    assert not any("behalf" in grant for grant in bundle.VALID_GRANTS)


def test_sdk_1_20_surface_exists():
    # SDK 1.20 — relation lifecycle. ``ExtRelation.lifecycle`` is trailing and
    # defaulted, so the seven-argument construction older extensions use
    # still works; the relation reads take ``include_inactive`` and the
    # relation upsert takes ``lifecycle``, all keyword-only with defaults.
    import dataclasses
    import inspect

    rel = sdk.ExtRelation("r", "t", "s", "g", {}, None, None)
    assert rel.lifecycle == {}
    names = [f.name for f in dataclasses.fields(sdk.ExtRelation)]
    assert names[-1] == "lifecycle"
    with pytest.raises(dataclasses.FrozenInstanceError):
        rel.lifecycle = {"active": "2026-01-01"}  # type: ignore[misc]

    from app.services.extensions.data_service import ExtensionData

    for method in ("get_relations", "get_relations_for"):
        for impl in (getattr(sdk.DataBridge, method), getattr(ExtensionData, method)):
            param = inspect.signature(impl).parameters["include_inactive"]
            assert param.kind is inspect.Parameter.KEYWORD_ONLY
            assert param.default is False
    for impl in (sdk.DataBridge.upsert_relation, ExtensionData.upsert_relation):
        param = inspect.signature(impl).parameters["lifecycle"]
        assert param.kind is inspect.Parameter.KEYWORD_ONLY
        assert param.default is None

    from app.services.extensions import bundle

    # Relation lifecycle came with no grant; the only lifecycle grant is the
    # SDK 1.22 one for maintained CARD lifecycle phases.
    assert {g for g in bundle.VALID_GRANTS if "lifecycle" in g} == {"core.cards.maintain_lifecycle"}


def test_sdk_1_21_surface_exists():
    # SDK 1.21 — review outcomes. ``ExtDecision.outcome`` is trailing and
    # defaulted, so the construction older extensions use still works; the
    # status vocabulary is unchanged and no grant came with it.
    import dataclasses

    decision = sdk.ExtDecision("d", "ADR-001", "T", "draft", 1, (), {}, None)
    assert decision.outcome is None
    names = [f.name for f in dataclasses.fields(sdk.ExtDecision)]
    assert names[-1] == "outcome"
    with pytest.raises(dataclasses.FrozenInstanceError):
        decision.outcome = "rejected"  # type: ignore[misc]

    from app.services.extensions import bundle

    assert not any("outcome" in grant for grant in bundle.VALID_GRANTS)


def test_sdk_1_22_surface_exists():
    # SDK 1.22 — maintained lifecycle phases. ``ExtCard.lifecycle_maintained``
    # is trailing and defaulted, so the sixteen-argument construction older
    # extensions use still works; the two bridge calls take ``dry_run`` as a
    # keyword-only flag, and the grant is valid in manifests.
    import dataclasses
    import inspect

    card = sdk.ExtCard(
        "c", "Application", None, "N", None, None, None, "ACTIVE", "DRAFT", None, None,
        {}, {}, 0.0, None, None,
    )  # fmt: skip
    assert card.lifecycle_maintained is None
    names = [f.name for f in dataclasses.fields(sdk.ExtCard)]
    assert names[-1] == "lifecycle_maintained"
    with pytest.raises(dataclasses.FrozenInstanceError):
        card.lifecycle_maintained = {"ext": "x", "phases": ["active"]}  # type: ignore[misc]

    from app.services.extensions.data_service import ExtensionData

    for impl in (sdk.DataBridge.maintain_lifecycle, ExtensionData.maintain_lifecycle):
        params = inspect.signature(impl).parameters
        assert list(params)[:3] == ["self", "card_id", "values"]
        assert params["dry_run"].kind is inspect.Parameter.KEYWORD_ONLY
        assert params["dry_run"].default is False
    for impl in (sdk.DataBridge.release_lifecycle, ExtensionData.release_lifecycle):
        params = inspect.signature(impl).parameters
        assert list(params)[:2] == ["self", "card_id"]
        assert params["dry_run"].kind is inspect.Parameter.KEYWORD_ONLY
        assert params["dry_run"].default is False

    from app.services.extensions import bundle, lifecycle_gate

    assert lifecycle_gate.MAINTAIN_GRANT == "core.cards.maintain_lifecycle"
    assert lifecycle_gate.MAINTAIN_GRANT in bundle.VALID_GRANTS


def test_sdk_1_23_surface_exists():
    # SDK 1.23 — restore an archived card and delete one relation on the data
    # bridge. Both take one positional id and nothing else, and need no new
    # grant: they run under the inventory write grant.
    import inspect

    from app.services.extensions import bundle
    from app.services.extensions.data_service import WRITE_GRANT, ExtensionData

    for name, arg in (("restore_card", "card_id"), ("delete_relation", "relation_id")):
        for impl in (getattr(sdk.DataBridge, name), getattr(ExtensionData, name)):
            assert list(inspect.signature(impl).parameters) == ["self", arg]
            assert inspect.iscoroutinefunction(impl)
    assert WRITE_GRANT == "core.cards.write"
    assert not any("restore" in g or "relations.delete" in g for g in bundle.VALID_GRANTS)
