import os
from sqlmodel import SQLModel, create_engine, Session

# Кладём файл базы hrm.db прямо в папку backend/, рядом с кодом,
# чтобы путь не зависел от того, откуда запущен сервер.
BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))  # .../backend
DATABASE_URL = f"sqlite:///{os.path.join(BASE_DIR, 'hrm.db')}"

# engine — "подключение" к базе. echo=True печатает в логи сам SQL,
# который уходит в базу — удобно для обучения (видно, что происходит).
engine = create_engine(DATABASE_URL, echo=True)


# Создаёт таблицы из наших моделей (если их ещё нет). Вызовем при старте приложения.
def init_db() -> None:
    SQLModel.metadata.create_all(engine)


# get_session — "зависимость": на каждый запрос FastAPI даст свежую сессию
# (это как короткий разговор с базой: открыли -> поработали -> закрыли).
def get_session():
    with Session(engine) as session:
        yield session
