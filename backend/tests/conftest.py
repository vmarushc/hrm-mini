"""Общие фикстуры для тестов.

pytest автоматически находит этот файл и делает фикстуры доступными
во всех тестах рядом (не нужно импортировать).
"""

import pytest
from fastapi.testclient import TestClient
from sqlmodel import SQLModel, Session, create_engine
from sqlmodel.pool import StaticPool

from app.main import app
from app.database import get_session
from app.models import User, Role
from app.security import hash_password


# ── Фикстура session ────────────────────────────────────────────────────────
# Поднимаем ОТДЕЛЬНУЮ базу SQLite прямо в оперативной памяти (:memory:),
# а не трогаем рабочий hrm.db. Нюансы:
#   - check_same_thread=False: TestClient может ходить из другого потока;
#   - StaticPool: держим ОДНО соединение, иначе каждая новая связь получила бы
#     СВОЮ пустую :memory:-базу, и таблицы "исчезали" бы между запросами.
# Фикстура создаёт таблицы перед тестом и удаляет после -> чистая база на тест.
@pytest.fixture(name="session")
def session_fixture():
    engine = create_engine(
        "sqlite://",  # пустой путь = база в памяти
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    SQLModel.metadata.create_all(engine)
    with Session(engine) as session:
        yield session
    SQLModel.metadata.drop_all(engine)


# ── Фикстура client ─────────────────────────────────────────────────────────
# Даёт готовый HTTP-клиент к нашему приложению. Главное здесь —
# dependency_overrides: подменяем настоящий get_session на тестовый,
# который отдаёт сессию к базе-в-памяти из фикстуры session.
# После теста очищаем подмену, чтобы не протекала в другие тесты.
@pytest.fixture(name="client")
def client_fixture(session: Session):
    def get_session_override():
        return session

    app.dependency_overrides[get_session] = get_session_override
    client = TestClient(app)
    yield client
    app.dependency_overrides.clear()


# ── Фикстура make_user ───────────────────────────────────────────────────────
# Фабрика: создаёт пользователя с заданной ролью (и опционально привязкой к
# сотруднику для охвата по отделу). Пароль по умолчанию одинаковый — "pw12345".
@pytest.fixture(name="make_user")
def make_user_fixture(session: Session):
    def _make(email: str, role: Role, employee_id: int | None = None,
              password: str = "pw12345") -> User:
        user = User(
            email=email,
            password_hash=hash_password(password),
            role=role,
            employee_id=employee_id,
        )
        session.add(user)
        session.commit()
        session.refresh(user)
        return user

    return _make


# ── Фикстура auth_headers ────────────────────────────────────────────────────
# Логинится указанным пользователем и возвращает готовый заголовок Authorization.
@pytest.fixture(name="auth_headers")
def auth_headers_fixture(client: TestClient):
    def _headers(email: str, password: str = "pw12345") -> dict:
        resp = client.post("/auth/login",
                           data={"username": email, "password": password})
        token = resp.json()["access_token"]
        return {"Authorization": f"Bearer {token}"}

    return _headers
