"""In-memory SQLite async-compatible session wrapper for fast unittest execution without aiosqlite."""

from __future__ import annotations

from typing import Any, Optional

from sqlalchemy import create_engine
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

import app.db.base  # noqa: F401 - ensure all registered models populate Base.metadata
from app.core.database import Base


class _AsyncTransactionWrapper:
    """Async context manager & awaitable wrapper around a synchronous SQLAlchemy SessionTransaction."""

    def __init__(self, sync_tx_factory) -> None:
        self._sync_tx_factory = sync_tx_factory
        self._tx = None

    def _ensure_started(self):
        if self._tx is None:
            self._tx = self._sync_tx_factory()
        return self._tx

    def __await__(self):
        async def _start():
            self._ensure_started()
            return self

        return _start().__await__()

    async def __aenter__(self) -> "_AsyncTransactionWrapper":
        self._ensure_started()
        self._tx.__enter__()
        return self

    async def __aexit__(self, exc_type, exc_val, exc_tb) -> bool:
        if self._tx is not None:
            return bool(self._tx.__exit__(exc_type, exc_val, exc_tb))
        return False

    async def commit(self) -> None:
        if self._tx is not None:
            self._tx.commit()

    async def rollback(self) -> None:
        if self._tx is not None:
            self._tx.rollback()


class SqliteAsyncSessionWrapper:
    """Wraps a synchronous SQLAlchemy Session with AsyncSession-compatible methods."""

    def __init__(
        self,
        sync_session: Session,
        engine: Engine,
        session_factory: sessionmaker,
    ) -> None:
        self._session = sync_session
        self.sync_session = sync_session
        self.engine = engine
        self._session_factory = session_factory

    def new_session(self) -> "SqliteAsyncSessionWrapper":
        """Create an independent session bound to the same in-memory SQLite engine."""
        return SqliteAsyncSessionWrapper(
            self._session_factory(),
            self.engine,
            self._session_factory,
        )

    async def __aenter__(self) -> "SqliteAsyncSessionWrapper":
        return self

    async def __aexit__(self, exc_type, exc_val, exc_tb) -> None:
        if exc_type is not None:
            self._session.rollback()
        await self.close()

    async def execute(self, statement: Any, params: Any = None, **kwargs: Any) -> Any:
        if params is not None:
            return self._session.execute(statement, params, **kwargs)
        return self._session.execute(statement, **kwargs)

    async def scalar(self, statement: Any, params: Any = None, **kwargs: Any) -> Any:
        if params is not None:
            return self._session.scalar(statement, params, **kwargs)
        return self._session.scalar(statement, **kwargs)

    async def scalars(self, statement: Any, params: Any = None, **kwargs: Any) -> Any:
        if params is not None:
            return self._session.scalars(statement, params, **kwargs)
        return self._session.scalars(statement, **kwargs)

    async def get(self, entity: Any, ident: Any, **kwargs: Any) -> Any:
        return self._session.get(entity, ident, **kwargs)

    def add(self, instance: Any) -> None:
        self._session.add(instance)

    def add_all(self, instances: Any) -> None:
        self._session.add_all(instances)

    async def delete(self, instance: Any) -> None:
        self._session.delete(instance)

    async def flush(self, objects: Optional[Any] = None) -> None:
        self._session.flush(objects=objects)

    async def commit(self) -> None:
        self._session.commit()

    async def rollback(self) -> None:
        self._session.rollback()

    async def refresh(
        self,
        instance: Any,
        attribute_names: Optional[Any] = None,
        with_for_update: Optional[Any] = None,
    ) -> None:
        self._session.refresh(
            instance,
            attribute_names=attribute_names,
            with_for_update=with_for_update,
        )

    def expunge(self, instance: Any) -> None:
        self._session.expunge(instance)

    def expunge_all(self) -> None:
        self._session.expunge_all()

    def begin_nested(self) -> _AsyncTransactionWrapper:
        return _AsyncTransactionWrapper(self._session.begin_nested)

    def begin(self) -> _AsyncTransactionWrapper:
        return _AsyncTransactionWrapper(self._session.begin)

    def in_transaction(self) -> bool:
        return self._session.in_transaction()

    @property
    def is_active(self) -> bool:
        return self._session.is_active

    @property
    def dirty(self) -> Any:
        return self._session.dirty

    @property
    def new(self) -> Any:
        return self._session.new

    @property
    def deleted(self) -> Any:
        return self._session.deleted

    @property
    def info(self) -> dict:
        return self._session.info

    async def close(self) -> None:
        self._session.close()


def make_sqlite_async_session() -> SqliteAsyncSessionWrapper:
    """Build an isolated in-memory SQLite database with all Base tables and return an async session wrapper."""
    import app.db.base  # noqa: F401

    sync_engine = create_engine(
        "sqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(sync_engine)
    factory = sessionmaker(
        bind=sync_engine,
        expire_on_commit=False,
        autoflush=False,
        autocommit=False,
    )
    return SqliteAsyncSessionWrapper(factory(), sync_engine, factory)
