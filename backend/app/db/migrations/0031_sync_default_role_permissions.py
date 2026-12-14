"""Migration 0031: Sync updated default permissions for SALES_MANAGER and TELECALLER."""

from sqlalchemy import update
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.identity import Role
from app.services.identity_seed import DEFAULT_ROLES

requires_session = True


async def upgrade(db: AsyncSession) -> None:
    target_codes = {"SALES_MANAGER", "TELECALLER", "FRANCHISEE_AGENT"}
    role_map = {r["code"]: r["permissions"] for r in DEFAULT_ROLES if r["code"] in target_codes}

    for code, perms in role_map.items():
        await db.execute(update(Role).where(Role.code == code).values(permissions=perms))
    await db.commit()
