"""Alembic environment: берёт metadata из SQLModel и URL из app.database.engine."""

from alembic import context
from sqlmodel import SQLModel

from app.database import engine
from app import models  # noqa: F401 — импорт регистрирует таблицы в SQLModel.metadata

target_metadata = SQLModel.metadata


def run_migrations_offline() -> None:
    context.configure(
        url=str(engine.url),
        target_metadata=target_metadata,
        literal_binds=True,
        dialect_opts={"paramstyle": "named"},
    )
    with context.begin_transaction():
        context.run_migrations()


def run_migrations_online() -> None:
    with engine.connect() as connection:
        context.configure(connection=connection, target_metadata=target_metadata)
        with context.begin_transaction():
            context.run_migrations()


if context.is_offline_mode():
    run_migrations_offline()
else:
    run_migrations_online()
