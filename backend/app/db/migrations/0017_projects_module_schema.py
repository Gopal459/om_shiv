"""Migration 0017: Create Real Estate Projects Module tables (tbl_projects, tbl_projectcontactlead, tbl_leads_project, tbl_lead_activities_project, tbl_project_wishlist)."""

from sqlalchemy.ext.asyncio import AsyncEngine
from app.models.projects import (
    TblLeadActivityProject,
    TblLeadProject,
    TblProject,
    TblProjectContactLead,
    TblProjectWishlist,
)

requires_session = False

PROJECT_TABLES = [
    TblProject.__table__,
    TblProjectContactLead.__table__,
    TblLeadProject.__table__,
    TblLeadActivityProject.__table__,
    TblProjectWishlist.__table__,
]


async def upgrade(engine: AsyncEngine) -> None:
    """Create Real Estate Projects tables idempotently."""
    async with engine.begin() as conn:
        await conn.run_sync(
            lambda sync_conn: TblProject.metadata.create_all(
                sync_conn,
                tables=PROJECT_TABLES,
                checkfirst=True,
            )
        )
