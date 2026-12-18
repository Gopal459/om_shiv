"""Migration 0044: Add placement (ALWAYSTOP/TOP/NORMAL) to tbl_property and backfill 30-day expiarydate."""

from datetime import datetime, timedelta, timezone
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

requires_session = True


async def upgrade(db: AsyncSession) -> None:
    bind = db.get_bind()
    dialect = bind.dialect.name if bind is not None else "sqlite"

    if dialect == "postgresql":
        await db.execute(
            text(
                "ALTER TABLE tbl_property "
                "ADD COLUMN IF NOT EXISTS placement VARCHAR(20) NOT NULL DEFAULT 'NORMAL'"
            )
        )
    else:
        cols = (await db.execute(text("PRAGMA table_info(tbl_property)"))).fetchall()
        col_names = {c[1] for c in cols}
        if "placement" not in col_names:
            await db.execute(
                text(
                    "ALTER TABLE tbl_property "
                    "ADD COLUMN placement VARCHAR(20) NOT NULL DEFAULT 'NORMAL'"
                )
            )

    # Backfill exclusive properties as TOP if still NORMAL
    await db.execute(
        text(
            "UPDATE tbl_property SET placement = 'TOP' "
            "WHERE is_exclusive = 1 AND (placement IS NULL OR placement = '' OR placement = 'NORMAL')"
        )
    )

    # Backfill 30-day expiarydate for currently live properties that have no expiarydate
    default_expiry = datetime.now(timezone.utc) + timedelta(days=30)
    await db.execute(
        text(
            "UPDATE tbl_property SET expiarydate = :exp "
            "WHERE is_active = 1 AND expiarydate IS NULL"
        ),
        {"exp": default_expiry},
    )
    await db.commit()
