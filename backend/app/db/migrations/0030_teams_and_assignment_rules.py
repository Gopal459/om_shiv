"""Migration 0030: Create teams and assignment_rules tables and add employees.team_id."""

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine

requires_session = False


async def upgrade(engine: AsyncEngine) -> None:
    is_sqlite = "sqlite" in str(engine.url)

    async with engine.begin() as conn:
        if is_sqlite:
            await conn.execute(
                text(
                    """
                    CREATE TABLE IF NOT EXISTS teams (
                        id INTEGER PRIMARY KEY AUTOINCREMENT,
                        name VARCHAR(120) NOT NULL,
                        code VARCHAR(50) NOT NULL UNIQUE,
                        department_id INTEGER NULL REFERENCES departments(id) ON DELETE SET NULL,
                        leader_employee_id VARCHAR(32) NULL,
                        city VARCHAR(100) NULL,
                        is_active BOOLEAN NOT NULL DEFAULT 1,
                        deleted_at TIMESTAMP NULL,
                        created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
                        updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
                    )
                    """
                )
            )
            await conn.execute(
                text(
                    """
                    CREATE TABLE IF NOT EXISTS assignment_rules (
                        id INTEGER PRIMARY KEY AUTOINCREMENT,
                        name VARCHAR(150) NOT NULL,
                        priority INTEGER NOT NULL DEFAULT 100,
                        is_active BOOLEAN NOT NULL DEFAULT 1,
                        lead_type VARCHAR(32) NULL,
                        city VARCHAR(100) NULL,
                        locality VARCHAR(150) NULL,
                        source VARCHAR(64) NULL,
                        customer_type VARCHAR(32) NULL,
                        target_type VARCHAR(32) NOT NULL DEFAULT 'ROLE_ROUND_ROBIN',
                        target_employee_id VARCHAR(32) NULL,
                        target_team_id INTEGER NULL,
                        target_role_code VARCHAR(50) NULL,
                        round_robin_index INTEGER NOT NULL DEFAULT 0,
                        created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
                        updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
                    )
                    """
                )
            )
            res = await conn.execute(text("PRAGMA table_info(employees)"))
            existing_cols = {row[1] for row in res.fetchall()}
            if "team_id" not in existing_cols:
                await conn.execute(text("ALTER TABLE employees ADD COLUMN team_id INTEGER NULL"))
        else:
            await conn.execute(
                text(
                    """
                    CREATE TABLE IF NOT EXISTS teams (
                        id SERIAL PRIMARY KEY,
                        name VARCHAR(120) NOT NULL,
                        code VARCHAR(50) NOT NULL UNIQUE,
                        department_id INTEGER NULL REFERENCES departments(id) ON DELETE SET NULL,
                        leader_employee_id VARCHAR(32) NULL,
                        city VARCHAR(100) NULL,
                        is_active BOOLEAN NOT NULL DEFAULT TRUE,
                        deleted_at TIMESTAMP WITH TIME ZONE NULL,
                        created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
                        updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
                    )
                    """
                )
            )
            await conn.execute(
                text(
                    """
                    CREATE TABLE IF NOT EXISTS assignment_rules (
                        id SERIAL PRIMARY KEY,
                        name VARCHAR(150) NOT NULL,
                        priority INTEGER NOT NULL DEFAULT 100,
                        is_active BOOLEAN NOT NULL DEFAULT TRUE,
                        lead_type VARCHAR(32) NULL,
                        city VARCHAR(100) NULL,
                        locality VARCHAR(150) NULL,
                        source VARCHAR(64) NULL,
                        customer_type VARCHAR(32) NULL,
                        target_type VARCHAR(32) NOT NULL DEFAULT 'ROLE_ROUND_ROBIN',
                        target_employee_id VARCHAR(32) NULL,
                        target_team_id INTEGER NULL,
                        target_role_code VARCHAR(50) NULL,
                        round_robin_index INTEGER NOT NULL DEFAULT 0,
                        created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
                        updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
                    )
                    """
                )
            )
            await conn.execute(
                text("ALTER TABLE employees ADD COLUMN IF NOT EXISTS team_id INTEGER NULL REFERENCES teams(id) ON DELETE SET NULL")
            )
