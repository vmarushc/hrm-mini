"""Общие фикстуры для тестов."""

import pytest
from fastapi.testclient import TestClient
from sqlmodel import SQLModel, Session, create_engine
from sqlmodel.pool import StaticPool

from app.main import app
from app.database import get_session
from app.models import User, Role
from app.security import hash_password


# ── Фикстура session ────────────────────────────────────────────────────────
# Отдельная SQLite-база в памяти на каждый тест (рабочий hrm.db не трогаем).
# StaticPool держит одно соединение, иначе :memory:-база терялась бы между запросами.
@pytest.fixture(name="session")
def session_fixture():
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    SQLModel.metadata.create_all(engine)
    with Session(engine) as session:
        yield session
    SQLModel.metadata.drop_all(engine)


# ── Фикстура client ─────────────────────────────────────────────────────────
# HTTP-клиент с подменой get_session на тестовую сессию из фикстуры session.
@pytest.fixture(name="client")
def client_fixture(session: Session):
    def get_session_override():
        return session

    app.dependency_overrides[get_session] = get_session_override
    client = TestClient(app)
    yield client
    app.dependency_overrides.clear()


# ── Фикстура make_user ───────────────────────────────────────────────────────
# Фабрика пользователей с заданной ролью и опциональной привязкой к сотруднику.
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
# Логинится пользователем и возвращает заголовок Authorization.
@pytest.fixture(name="auth_headers")
def auth_headers_fixture(client: TestClient):
    def _headers(email: str, password: str = "pw12345") -> dict:
        resp = client.post("/auth/login",
                           data={"username": email, "password": password})
        token = resp.json()["access_token"]
        return {"Authorization": f"Bearer {token}"}

    return _headers
