#!/usr/bin/env python3
"""Import a SQLite .dump .sql file into the production PostgreSQL database.

Usage (inside backend container):
    python /app/scripts/import_sqlite_dump_to_pg.py /tmp/omshiv_live_dump.sql
"""
from __future__ import annotations

import asyncio
import json
import os
import sqlite3
import sys
from datetime import date, datetime, timezone
from decimal import Decimal
from pathlib import Path
from typing import Any

import asyncpg

SKIP_TABLES = {"sqlite_sequence", "alembic_version", "schema_migrations"}


def _parse_datetime(val: Any, aware: bool) -> datetime | None:
    if val is None or val == "":
        return None
    if isinstance(val, datetime):
        dt = val
    else:
        s = str(val).strip()
        if s.endswith("Z"):
            s = s[:-1] + "+00:00"
        dt = datetime.fromisoformat(s)
    if aware:
        return dt if dt.tzinfo is not None else dt.replace(tzinfo=timezone.utc)
    return dt.replace(tzinfo=None) if dt.tzinfo is not None else dt


def _parse_date(val: Any) -> date | None:
    if val is None or val == "":
        return None
    if isinstance(val, date) and not isinstance(val, datetime):
        return val
    return date.fromisoformat(str(val).strip()[:10])


def _coerce_value(val: Any, udt_name: str, data_type: str) -> Any:
    if val is None:
        return None

    if udt_name == "bool":
        if isinstance(val, bool):
            return val
        if isinstance(val, (int, float)):
            return bool(val)
        return str(val).strip().lower() not in ("0", "false", "f", "no", "")

    if udt_name in ("json", "jsonb"):
        if isinstance(val, str):
            s = val.strip()
            if s == "":
                return "null"
            try:
                json.loads(s)
                return s
            except json.JSONDecodeError:
                return json.dumps(s)
        return json.dumps(val)

    if udt_name == "timestamptz" or "with time zone" in data_type:
        return _parse_datetime(val, aware=True)

    if udt_name == "timestamp" or "without time zone" in data_type:
        return _parse_datetime(val, aware=False)

    if udt_name == "date":
        return _parse_date(val)

    if udt_name in ("int2", "int4", "int8"):
        if isinstance(val, str) and val.strip() == "":
            return None
        return int(val)

    if udt_name == "numeric":
        if isinstance(val, str) and val.strip() == "":
            return None
        return Decimal(str(val))

    if udt_name in ("float4", "float8"):
        if isinstance(val, str) and val.strip() == "":
            return None
        return float(val)

    if udt_name == "bytea" and isinstance(val, str):
        return val.encode("utf-8")

    return val


def load_sqlite_dump(dump_path: Path) -> sqlite3.Connection:
    sql_text = dump_path.read_text(encoding="utf-8", errors="replace")
    mem = sqlite3.connect(":memory:")
    mem.executescript(sql_text)
    return mem


async def import_to_postgres(dump_path: Path, database_url: str) -> None:
    pg_dsn = database_url.replace("postgresql+asyncpg://", "postgresql://", 1)
    sqlite_conn = load_sqlite_dump(dump_path)
    pg_conn = await asyncpg.connect(pg_dsn)

    try:
        sqlite_tables = [
            r[0]
            for r in sqlite_conn.execute(
                "SELECT name FROM sqlite_master WHERE type='table' ORDER BY name"
            ).fetchall()
            if r[0] not in SKIP_TABLES
        ]

        col_rows = await pg_conn.fetch(
            """
            SELECT table_name, column_name, udt_name, data_type
            FROM information_schema.columns
            WHERE table_schema = 'public'
            ORDER BY table_name, ordinal_position
            """
        )
        pg_schema: dict[str, dict[str, tuple[str, str]]] = {}
        for row in col_rows:
            pg_schema.setdefault(row["table_name"], {})[row["column_name"]] = (
                row["udt_name"],
                row["data_type"],
            )

        target_tables = [t for t in pg_schema if t not in SKIP_TABLES]
        import_tables = [t for t in sqlite_tables if t in pg_schema]

        async with pg_conn.transaction():
            await pg_conn.execute("SET LOCAL session_replication_role = 'replica'")

            if target_tables:
                quoted = ", ".join(f'"{t}"' for t in target_tables)
                await pg_conn.execute(f"TRUNCATE TABLE {quoted} RESTART IDENTITY CASCADE")

            total_rows = 0
            for table in import_tables:
                sq_cols = [
                    r[1]
                    for r in sqlite_conn.execute(f'PRAGMA table_info("{table}")').fetchall()
                ]
                pg_cols = pg_schema[table]
                common_cols = [c for c in sq_cols if c in pg_cols]
                if not common_cols:
                    continue

                sq_select = ", ".join(f'"{c}"' for c in common_cols)
                rows = sqlite_conn.execute(f'SELECT {sq_select} FROM "{table}"').fetchall()
                if not rows:
                    continue

                converted_rows = []
                for row in rows:
                    converted_rows.append(
                        tuple(
                            _coerce_value(val, pg_cols[col][0], pg_cols[col][1])
                            for col, val in zip(common_cols, row)
                        )
                    )

                pg_col_list = ", ".join(f'"{c}"' for c in common_cols)
                placeholders = ", ".join(f"${i}" for i in range(1, len(common_cols) + 1))
                insert_sql = f'INSERT INTO "{table}" ({pg_col_list}) VALUES ({placeholders})'
                await pg_conn.executemany(insert_sql, converted_rows)
                total_rows += len(converted_rows)
                print(f"  ✔ {table}: {len(converted_rows)} rows imported")

            # Reset all SERIAL / IDENTITY sequences to max(col)
            seq_rows = await pg_conn.fetch(
                """
                SELECT table_name, column_name,
                       pg_get_serial_sequence(format('%I.%I', table_schema, table_name), column_name) AS seq_name
                FROM information_schema.columns
                WHERE table_schema = 'public'
                """
            )
            for sr in seq_rows:
                seq_name = sr["seq_name"]
                if not seq_name:
                    continue
                t_name = sr["table_name"]
                c_name = sr["column_name"]
                max_val = await pg_conn.fetchval(f'SELECT MAX("{c_name}") FROM "{t_name}"')
                if max_val is not None:
                    await pg_conn.execute("SELECT setval($1, $2, true)", seq_name, int(max_val))
                else:
                    await pg_conn.execute("SELECT setval($1, 1, false)", seq_name)

            await pg_conn.execute("SET LOCAL session_replication_role = 'origin'")

        print(f"\n✅ Import completed: {total_rows} total rows imported across {len(import_tables)} tables.")
    finally:
        sqlite_conn.close()
        await pg_conn.close()


def main() -> None:
    if len(sys.argv) < 2:
        print("Usage: python import_sqlite_dump_to_pg.py <path-to-omshiv_live_dump.sql>")
        sys.exit(1)

    dump_path = Path(sys.argv[1]).resolve()
    if not dump_path.is_file():
        print(f"❌ Error: Dump file not found: {dump_path}")
        sys.exit(1)

    db_url = os.environ.get("DATABASE_URL", "")
    if not db_url:
        print("❌ Error: DATABASE_URL environment variable is not set.")
        sys.exit(1)

    asyncio.run(import_to_postgres(dump_path, db_url))


if __name__ == "__main__":
    main()
