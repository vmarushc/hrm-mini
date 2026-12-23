"""Тесты управления пользователями (только HR)."""

from app.models import Role


def test_hr_can_create_user(client, make_user, auth_headers):
    make_user("hr@ex.com", Role.hr)
    r = client.post("/users",
                    json={"email": "new@ex.com", "password": "pw12345",
                          "role": "manager"},
                    headers=auth_headers("hr@ex.com"))
    assert r.status_code == 201
    assert r.json()["role"] == "manager"
    assert r.json()["must_change_password"] is True   # временный пароль
    assert "password_hash" not in r.json()


def test_non_hr_cannot_create_user(client, make_user, auth_headers):
    make_user("mgr@ex.com", Role.manager)
    r = client.post("/users",
                    json={"email": "new@ex.com", "password": "pw12345",
                          "role": "employee"},
                    headers=auth_headers("mgr@ex.com"))
    assert r.status_code == 403


def test_duplicate_email_conflict(client, make_user, auth_headers):
    make_user("hr@ex.com", Role.hr)
    payload = {"email": "dup@ex.com", "password": "pw12345", "role": "employee"}
    first = client.post("/users", json=payload, headers=auth_headers("hr@ex.com"))
    assert first.status_code == 201
    second = client.post("/users", json=payload, headers=auth_headers("hr@ex.com"))
    assert second.status_code == 409


def test_hr_can_list_users(client, make_user, auth_headers):
    make_user("hr@ex.com", Role.hr)
    make_user("emp@ex.com", Role.employee)
    r = client.get("/users", headers=auth_headers("hr@ex.com"))
    assert r.status_code == 200
    assert len(r.json()) == 2


def test_list_users_requires_auth(client):
    assert client.get("/users").status_code == 401
