"""Migration 0031: Sync updated default permissions for SALES_MANAGER and TELECALLER."""

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.identity import Role
from app.services.identity_seed import DEFAULT_ROLES

requires_session = True


async def upgrade(db: AsyncSession) -> None:
    target_codes = {"SALES_MANAGER", "TELECALLER", "FRANCHISEE_AGENT"}
    role_map = {r["code"]: r["permissions"] for r in DEFAULT_ROLES if r["code"] in target_codes}

    for code, perms in role_map.items():
        role = (await db.execute(select(Role).where(Role.code == code))).scalar_one_or_none()
        if role:
            role.permissions = perms
    await db.commit()
