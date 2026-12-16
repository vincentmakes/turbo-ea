"""Backend half of the ``local-hello`` sample extension.

Core loads ``extension`` (named by ``backend.entrypoint`` in
``extension.json``) at boot and mounts its router under
``/api/v1/ext/local-hello/``. Every route there is already gated by core on
the extension being installed and enabled; the route below adds its own
permission on top.

Import core only through ``app.services.extensions.sdk``: it is the
versioned contract. ``teax lint`` reports any other ``app.*`` import.
"""

from __future__ import annotations

from fastapi import APIRouter, Depends

from app.services.extensions.sdk import (
    ExtensionContext,
    ExtensionJob,
    ExtensionMigration,
    get_current_user,
    require_permission,
)

KEY = "local-hello"
VIEW = f"ext.{KEY}.view"

router = APIRouter()


@router.get("/hello", dependencies=[Depends(require_permission(VIEW))])
async def hello(user=Depends(get_current_user)) -> dict[str, str]:
    """Say hello to whoever is signed in."""
    return {"message": f"Hello, {user.display_name}!"}


class HelloExtension:
    """Satisfies the ``TurboExtension`` protocol of the SDK."""

    key = KEY
    sdk_version = "1.23"

    def get_router(self) -> APIRouter:
        return router

    def get_permissions(self) -> dict[str, str]:
        # Granted to roles on Admin -> Users & Roles, like any core permission.
        return {VIEW: "View the Hello sample page"}

    def get_migrations(self) -> list[ExtensionMigration]:
        return []

    def get_jobs(self) -> list[ExtensionJob]:
        return []

    async def on_startup(self, ctx: ExtensionContext) -> None:
        return None


extension = HelloExtension()
