"""Тесты CRUD сотрудников с учётом ролей и охвата по отделам."""

from app.models import Role, Employee, EmploymentStatus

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


# ── Видимость зарплаты ────────────────────────────────────────────────────────
def _set_salary(session, emp, amount):
    emp.salary = amount
    session.add(emp)
    session.commit()


def test_salary_visible_to_hr(client, make_user, auth_headers, session):
    emp = _add_employee(session, "Rich", "Eng")
    _set_salary(session, emp, 300000)
    make_user("hr@ex.com", Role.hr)
    r = client.get(f"/employees/{emp.id}", headers=auth_headers("hr@ex.com"))
    assert r.json()["salary"] == 300000


def test_salary_hidden_from_manager(client, make_user, auth_headers, session):
    mgr_card = _add_employee(session, "Boss", "Eng")
    sub = _add_employee(session, "Sub", "Eng")
    _set_salary(session, sub, 200000)
    make_user("mgr@ex.com", Role.manager, employee_id=mgr_card.id)
    r = client.get(f"/employees/{sub.id}", headers=auth_headers("mgr@ex.com"))
    assert r.status_code == 200
    assert r.json()["salary"] is None       # чужую зарплату руководитель не видит


def test_employee_sees_own_salary(client, make_user, auth_headers, session):
    card = _add_employee(session, "Me", "Eng")
    _set_salary(session, card, 190000)
    make_user("emp@ex.com", Role.employee, employee_id=card.id)
    r = client.get(f"/employees/{card.id}", headers=auth_headers("emp@ex.com"))
    assert r.json()["salary"] == 190000     # свою — видит


def test_manager_cannot_change_salary(client, make_user, auth_headers, session):
    mgr_card = _add_employee(session, "Boss", "Eng")
    sub = _add_employee(session, "Sub", "Eng")
    _set_salary(session, sub, 100000)
    make_user("mgr@ex.com", Role.manager, employee_id=mgr_card.id)
    client.patch(f"/employees/{sub.id}", json={"salary": 999999},
                 headers=auth_headers("mgr@ex.com"))
    session.refresh(sub)
    assert sub.salary == 100000             # зарплату меняет только HR


# ── Загрузка фото ─────────────────────────────────────────────────────────────
def test_hr_can_upload_photo(client, make_user, auth_headers, session):
    emp = _add_employee(session, "Pic", "Eng")
    make_user("hr@ex.com", Role.hr)
    r = client.post(f"/employees/{emp.id}/photo",
                    files={"file": ("avatar.png", b"\x89PNG\r\n\x1a\n", "image/png")},
                    headers=auth_headers("hr@ex.com"))
    assert r.status_code == 200
    assert r.json()["photo_url"].startswith(f"/api/uploads/emp_{emp.id}")


def test_list_pagination(client, make_user, auth_headers, session):
    for i in range(5):
        _add_employee(session, f"Emp {i}", "Eng", email=f"e{i}@ex.com")
    make_user("hr@ex.com", Role.hr)
    h = auth_headers("hr@ex.com")
    assert len(client.get("/employees?limit=2", headers=h).json()) == 2
    assert len(client.get("/employees?limit=2&offset=4", headers=h).json()) == 1  # 5 всего
    assert client.get("/employees?limit=0", headers=h).status_code == 400


def test_list_status_filter(client, make_user, auth_headers, session):
    _add_employee(session, "Active One", "Eng")
    ex = _add_employee(session, "Ex One", "Eng")
    ex.status = EmploymentStatus.terminated
    session.add(ex)
    session.commit()
    make_user("hr@ex.com", Role.hr)
    h = auth_headers("hr@ex.com")

    active = client.get("/employees", headers=h).json()              # по умолчанию active
    assert [e["full_name"] for e in active] == ["Active One"]

    terminated = client.get("/employees?status=terminated", headers=h).json()
    assert [e["full_name"] for e in terminated] == ["Ex One"]

    all_emps = client.get("/employees?status=all", headers=h).json()
    assert len(all_emps) == 2


def test_non_hr_cannot_upload_photo(client, make_user, auth_headers, session):
    emp = _add_employee(session, "Pic", "Eng")
    make_user("emp@ex.com", Role.employee)
    r = client.post(f"/employees/{emp.id}/photo",
                    files={"file": ("a.png", b"x", "image/png")},
                    headers=auth_headers("emp@ex.com"))
    assert r.status_code == 403
