from typing import AsyncIterator, Tuple

from sqlalchemy import event
from sqlalchemy.ext.asyncio import (
    AsyncEngine,
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)
from sqlalchemy.pool import StaticPool

from app.db.models import Base


def create_engine_and_sessionmaker(
    database_url: str,
) -> Tuple[AsyncEngine, async_sessionmaker]:
    engine_kwargs = {"echo": False}

    if ":memory:" in database_url:
        engine_kwargs["poolclass"] = StaticPool
        engine_kwargs["connect_args"] = {"check_same_thread": False}
    elif database_url.startswith("sqlite"):
        engine_kwargs["connect_args"] = {"timeout": 15}
    elif database_url.startswith("postgresql"):
        # Supavisor-safe pooling: disable asyncpg prepared statement cache & enforce SSL
        engine_kwargs["pool_pre_ping"] = True
        engine_kwargs["pool_size"] = 5
        engine_kwargs["max_overflow"] = 5
        engine_kwargs["pool_recycle"] = 300
        engine_kwargs["connect_args"] = {
            "statement_cache_size": 0,
            "ssl": "require",
            "timeout": 10,
        }

    engine = create_async_engine(database_url, **engine_kwargs)

    if database_url.startswith("sqlite"):

        @event.listens_for(engine.sync_engine, "connect")
        def _set_sqlite_pragmas(dbapi_connection, _connection_record) -> None:
            cursor = dbapi_connection.cursor()
            if ":memory:" not in database_url:
                cursor.execute("PRAGMA journal_mode = WAL;")
            cursor.execute("PRAGMA foreign_keys = ON;")
            cursor.execute("PRAGMA busy_timeout = 5000;")
            cursor.execute("PRAGMA synchronous = NORMAL;")
            cursor.close()

    session_factory = async_sessionmaker(
        bind=engine,
        class_=AsyncSession,
        expire_on_commit=False,
        autoflush=False,
    )
    return engine, session_factory


async def init_db_tables(engine: AsyncEngine) -> None:
    # For PostgreSQL (Supabase), schema is managed via migrations and least-privilege app role
    if engine.dialect.name == "sqlite":
        async with engine.begin() as conn:
            await conn.run_sync(Base.metadata.create_all)


async def session_generator(
    session_factory: async_sessionmaker,
) -> AsyncIterator[AsyncSession]:
    async with session_factory() as session:
        yield session
