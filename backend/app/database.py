import os

from sqlmodel import SQLModel, create_engine, Session

# Адрес БД из DATABASE_URL; по умолчанию локальный SQLite-файл.
# Секреты прод-базы хранятся только в окружении, не в коде.

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DEFAULT_SQLITE_URL = f"sqlite:///{os.path.join(BASE_DIR, 'hrm.db')}"

DATABASE_URL = os.getenv("DATABASE_URL", DEFAULT_SQLITE_URL)

# check_same_thread нужен только для SQLite.
connect_args = {"check_same_thread": False} if DATABASE_URL.startswith("sqlite") else {}

# SQL_ECHO=true включает лог SQL-запросов (по умолчанию выключено).
SQL_ECHO = os.getenv("SQL_ECHO", "false").lower() == "true"
engine = create_engine(DATABASE_URL, echo=SQL_ECHO, connect_args=connect_args)


def init_db() -> None:
    SQLModel.metadata.create_all(engine)


def get_session():
    with Session(engine) as session:
        yield session
