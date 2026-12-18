"""Migration 0043: Grant add/verify/live property permissions to Sales Manager and Sales roles."""

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.identity import Role

requires_session = True

TARGET_SALES_ROLE_CODES = {
    "SALES_MANAGER",
    "FIELD_EXECUTIVE",
    "SALE",
    "SALES",
    "SALES_EXECUTIVE",
    "SALES_AGENT",
}
REQUIRED_PROPERTY_PERMS = ("view_all", "post_listing", "verify", "approve_reject")


async def upgrade(db: AsyncSession) -> None:
    roles = (
        await db.execute(select(Role).where(Role.code.in_(TARGET_SALES_ROLE_CODES)))
    ).scalars().all()
    for role in roles:
        perms = dict(role.permissions or {})
        existing_prop_perms = list(perms.get("properties") or [])
        for perm in REQUIRED_PROPERTY_PERMS:
            if perm not in existing_prop_perms:
                existing_prop_perms.append(perm)
        perms["properties"] = existing_prop_perms
        role.permissions = perms
    await db.commit()
