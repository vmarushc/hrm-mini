"""Применение миграций при старте контейнера, безопасно для трёх случаев:
  1) пустая БД            -> alembic upgrade head (создаёт схему);
  2) БД без alembic       -> alembic stamp head (помечаем существующую схему актуальной);
  3) БД уже под alembic   -> alembic upgrade head (накатываем новые миграции).
"""

from alembic import command
from alembic.config import Config
from sqlalchemy import inspect

from .database import engine


def run() -> None:
    cfg = Config("alembic.ini")
    tables = set(inspect(engine).get_table_names())

    if "alembic_version" in tables:
        command.upgrade(cfg, "head")
    elif "employee" in tables:
        # Существующая БД создавалась без alembic — фиксируем текущее состояние.
        command.stamp(cfg, "head")
    else:
        command.upgrade(cfg, "head")


if __name__ == "__main__":
    run()
