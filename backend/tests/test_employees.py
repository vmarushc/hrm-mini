"""Тесты CRUD сотрудников с учётом ролей и охвата по отделам."""

from app.models import Role, Employee

SAMPLE = {
    "full_name": "Анна Иванова",
    "email": "anna@example.com",
    "position": "HR Manager",
    "department": "People",
}


# ── Вспомогательное ───────────────────────────────────────────────────────────
def _add_employee(session, full_name, department, email=None):
    """Создать карточку сотрудника напрямую в БД (для подготовки данных)."""
    emp = Employee(
        full_name=full_name,
        email=email or f"{full_name.replace(' ', '').lower()}@ex.com",
        position="Dev",
        department=department,
    )
    session.add(emp)
    session.commit()
    session.refresh(emp)
    return emp


# ── Аутентификация обязательна ────────────────────────────────────────────────
def test_list_requires_auth(client):
    assert client.get("/employees").status_code == 401


# ── Создание: только HR ───────────────────────────────────────────────────────
def test_create_as_hr(client, make_user, auth_headers):
    make_user("hr@ex.com", Role.hr)
    r = client.post("/employees", json=SAMPLE, headers=auth_headers("hr@ex.com"))
    assert r.status_code == 201
    assert r.json()["id"] is not None


def test_create_as_employee_forbidden(client, make_user, auth_headers):
    make_user("emp@ex.com", Role.employee)
    r = client.post("/employees", json=SAMPLE, headers=auth_headers("emp@ex.com"))
    assert r.status_code == 403


def test_create_ignores_client_id(client, make_user, auth_headers):
    make_user("hr@ex.com", Role.hr)
    r = client.post("/employees", json={**SAMPLE, "id": 999},
                    headers=auth_headers("hr@ex.com"))
    assert r.status_code == 201
    assert r.json()["id"] != 999


def test_create_validation_error(client, make_user, auth_headers):
    make_user("hr@ex.com", Role.hr)
    bad = {"full_name": "No Email", "position": "X", "department": "Y"}
    r = client.post("/employees", json=bad, headers=auth_headers("hr@ex.com"))
    assert r.status_code == 422


# ── Список: HR видит всех, остальные — свой отдел ─────────────────────────────
def test_list_as_hr_sees_all(client, make_user, auth_headers, session):
    _add_employee(session, "A A", "People")
    _add_employee(session, "B B", "Eng")
    make_user("hr@ex.com", Role.hr)
    r = client.get("/employees", headers=auth_headers("hr@ex.com"))
    assert r.status_code == 200
    assert len(r.json()) == 2


def test_list_as_employee_sees_only_self(client, make_user, auth_headers, session):
    emp_card = _add_employee(session, "Me", "People")
    _add_employee(session, "Colleague", "People")       # тот же отдел
    _add_employee(session, "Stranger", "Eng")           # другой отдел
    make_user("emp@ex.com", Role.employee, employee_id=emp_card.id)
    r = client.get("/employees", headers=auth_headers("emp@ex.com"))
    assert r.status_code == 200
    assert len(r.json()) == 1
    assert r.json()[0]["full_name"] == "Me"


def test_list_as_manager_sees_department(client, make_user, auth_headers, session):
    mgr_card = _add_employee(session, "Boss", "People")
    _add_employee(session, "Colleague", "People")
    _add_employee(session, "Stranger", "Eng")
    make_user("mgr@ex.com", Role.manager, employee_id=mgr_card.id)
    r = client.get("/employees", headers=auth_headers("mgr@ex.com"))
    assert r.status_code == 200
    assert {e["department"] for e in r.json()} == {"People"}
    assert len(r.json()) == 2


# ── Один сотрудник: чужой отдел -> 403 ────────────────────────────────────────
def test_get_other_department_forbidden(client, make_user, auth_headers, session):
    my_card = _add_employee(session, "Me", "People")
    stranger = _add_employee(session, "Stranger", "Eng")
    make_user("emp@ex.com", Role.employee, employee_id=my_card.id)
    r = client.get(f"/employees/{stranger.id}", headers=auth_headers("emp@ex.com"))
    assert r.status_code == 403


def test_get_not_found(client, make_user, auth_headers):
    make_user("hr@ex.com", Role.hr)
    r = client.get("/employees/999", headers=auth_headers("hr@ex.com"))
    assert r.status_code == 404


# ── PATCH: HR везде, руководитель свой отдел, сотрудник нельзя ─────────────────
def test_patch_as_hr(client, make_user, auth_headers, session):
    emp = _add_employee(session, "X", "Eng")
    make_user("hr@ex.com", Role.hr)
    r = client.patch(f"/employees/{emp.id}", json={"position": "Lead"},
                     headers=auth_headers("hr@ex.com"))
    assert r.status_code == 200
    assert r.json()["position"] == "Lead"


def test_patch_as_manager_own_department(client, make_user, auth_headers, session):
    mgr_card = _add_employee(session, "Boss", "People")
    subordinate = _add_employee(session, "Sub", "People")
    make_user("mgr@ex.com", Role.manager, employee_id=mgr_card.id)
    r = client.patch(f"/employees/{subordinate.id}", json={"position": "Senior"},
                     headers=auth_headers("mgr@ex.com"))
    assert r.status_code == 200


def test_patch_as_manager_other_department_forbidden(client, make_user, auth_headers, session):
    mgr_card = _add_employee(session, "Boss", "People")
    other = _add_employee(session, "Other", "Eng")
    make_user("mgr@ex.com", Role.manager, employee_id=mgr_card.id)
    r = client.patch(f"/employees/{other.id}", json={"position": "X"},
                     headers=auth_headers("mgr@ex.com"))
    assert r.status_code == 403


def test_patch_as_employee_forbidden(client, make_user, auth_headers, session):
    card = _add_employee(session, "Me", "People")
    make_user("emp@ex.com", Role.employee, employee_id=card.id)
    r = client.patch(f"/employees/{card.id}", json={"position": "X"},
                     headers=auth_headers("emp@ex.com"))
    assert r.status_code == 403


# ── DELETE: только HR ─────────────────────────────────────────────────────────
def test_delete_as_hr(client, make_user, auth_headers, session):
    emp = _add_employee(session, "X", "Eng")
    make_user("hr@ex.com", Role.hr)
    r = client.delete(f"/employees/{emp.id}", headers=auth_headers("hr@ex.com"))
    assert r.status_code == 204


def test_delete_as_employee_forbidden(client, make_user, auth_headers, session):
    emp = _add_employee(session, "X", "Eng")
    make_user("emp@ex.com", Role.employee)
    r = client.delete(f"/employees/{emp.id}", headers=auth_headers("emp@ex.com"))
    assert r.status_code == 403
