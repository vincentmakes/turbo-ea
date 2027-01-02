"""``display_names_by_id``: one query, names only."""

from __future__ import annotations

import uuid

from app.services.user_names import display_names_by_id
from tests.conftest import create_role, create_user


async def test_names_the_known_ids_and_leaves_out_the_rest(db):
    await create_role(db, key="admin", label="Admin", permissions={"*": True})
    ann = await create_user(db, email="ann@test.com", role="admin", display_name="Ann")
    bob = await create_user(db, email="bob@test.com", role="admin", display_name="Bob")
    await create_user(db, email="eve@test.com", role="admin", display_name="Eve")

    names = await display_names_by_id(db, iter([ann.id, None, bob.id, ann.id, uuid.uuid4()]))
    assert names == {ann.id: "Ann", bob.id: "Bob"}


async def test_no_ids_runs_no_query():
    class NoQueries:
        async def execute(self, *_args):
            raise AssertionError("queried for nothing")

    assert await display_names_by_id(NoQueries(), [None]) == {}
