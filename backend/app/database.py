import os

from sqlmodel import SQLModel, create_engine, Session

# ──────────────────────────────────────────────────────────────────────────
# Адрес БД берём из переменной окружения DATABASE_URL (12-factor config):
#   - локально без Docker её нет -> используем SQLite-файл (удобно, 0 настройки);
#   - в Docker/проде docker-compose или сервер подставят Postgres-URL,
#     например: postgresql+psycopg://hrm:secret@db:5432/hrm
# Пароль от прод-базы НИКОГДА не хранится в коде — только в окружении/секретах.
# ──────────────────────────────────────────────────────────────────────────

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))  # .../backend
DEFAULT_SQLITE_URL = f"sqlite:///{os.path.join(BASE_DIR, 'hrm.db')}"

DATABASE_URL = os.getenv("DATABASE_URL", DEFAULT_SQLITE_URL)

# SQLite требует особый аргумент (разрешить работу из разных потоков).
# Для Postgres он не нужен — поэтому добавляем его только для sqlite.
connect_args = {"check_same_thread": False} if DATABASE_URL.startswith("sqlite") else {}

# echo печатает SQL в логи — полезно при обучении, но в проде спамит и тормозит.
# Управляем через env: SQL_ECHO=true включает. По умолчанию выключено.
SQL_ECHO = os.getenv("SQL_ECHO", "false").lower() == "true"
engine = create_engine(DATABASE_URL, echo=SQL_ECHO, connect_args=connect_args)


# Создаёт таблицы из наших моделей (если их ещё нет). Вызовем при старте приложения.
def init_db() -> None:
    SQLModel.metadata.create_all(engine)


# get_session — "зависимость": на каждый запрос FastAPI даст свежую сессию
# (это как короткий разговор с базой: открыли -> поработали -> закрыли).
def get_session():
    with Session(engine) as session:
        yield session
