from __future__ import annotations

from sqlalchemy import create_engine, event
from sqlalchemy.engine import Engine
from sqlalchemy.orm import sessionmaker

from config import Config
from models import Base


def _build_engine() -> Engine:
    connect_args = {"check_same_thread": False} if Config.DATABASE_URL.startswith("sqlite") else {}
    engine = create_engine(Config.DATABASE_URL, future=True, connect_args=connect_args)

    if Config.DATABASE_URL.startswith("sqlite"):
        @event.listens_for(engine, "connect")
        def _enable_sqlite_foreign_keys(dbapi_connection, _connection_record):
            cursor = dbapi_connection.cursor()
            cursor.execute("PRAGMA foreign_keys=ON")
            cursor.close()

    return engine


engine = _build_engine()
SessionLocal = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)


def create_db() -> None:
    Base.metadata.create_all(bind=engine)