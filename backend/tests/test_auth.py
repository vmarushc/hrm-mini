"""Тесты аутентификации: логин и /auth/me."""

from app.models import Role


def test_login_success(client, make_user):
    make_user("user@ex.com", Role.hr, password="secret123")
    r = client.post("/auth/login",
                    data={"username": "user@ex.com", "password": "secret123"})
    assert r.status_code == 200
    assert r.json()["token_type"] == "bearer"
    assert r.json()["access_token"]


def test_login_wrong_password(client, make_user):
    make_user("user@ex.com", Role.hr, password="secret123")
    r = client.post("/auth/login",
                    data={"username": "user@ex.com", "password": "nope"})
    assert r.status_code == 401


def test_login_unknown_email(client):
    r = client.post("/auth/login",
                    data={"username": "ghost@ex.com", "password": "x"})
    assert r.status_code == 401


def test_me_returns_current_user(client, make_user, auth_headers):
    make_user("user@ex.com", Role.manager)
    r = client.get("/auth/me", headers=auth_headers("user@ex.com"))
    assert r.status_code == 200
    body = r.json()
    assert body["email"] == "user@ex.com"
    assert body["role"] == "manager"
    assert "password_hash" not in body      # хеш наружу не утекает


def test_me_requires_token(client):
    assert client.get("/auth/me").status_code == 401


def test_me_rejects_garbage_token(client):
    r = client.get("/auth/me", headers={"Authorization": "Bearer not.a.jwt"})
    assert r.status_code == 401
