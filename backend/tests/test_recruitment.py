"""Тесты найма: вакансии, кандидаты, воронка, hired -> Employee."""

from sqlmodel import select

from app.models import Role, Employee


def _hr(make_user, auth_headers):
    make_user("hr@ex.com", Role.hr)
    return auth_headers("hr@ex.com")


def test_hr_creates_vacancy(client, make_user, auth_headers):
    h = _hr(make_user, auth_headers)
    r = client.post("/vacancies",
                    json={"title": "Backend Engineer", "department": "Engineering"},
                    headers=h)
    assert r.status_code == 201
    assert r.json()["status"] == "open"


def test_non_hr_cannot_create_vacancy(client, make_user, auth_headers):
    make_user("emp@ex.com", Role.employee)
    r = client.post("/vacancies",
                    json={"title": "X", "department": "Eng"},
                    headers=auth_headers("emp@ex.com"))
    assert r.status_code == 403


def test_create_and_filter_candidates(client, make_user, auth_headers):
    h = _hr(make_user, auth_headers)
    v = client.post("/vacancies", json={"title": "QA", "department": "QA"}, headers=h).json()
    client.post("/candidates",
                json={"full_name": "Иван К.", "email": "ivan@c.com", "vacancy_id": v["id"]},
                headers=h)
    r = client.get(f"/candidates?vacancy_id={v['id']}", headers=h)
    assert r.status_code == 200
    assert len(r.json()) == 1
    assert r.json()[0]["stage"] == "applied"


def test_move_stage(client, make_user, auth_headers):
    h = _hr(make_user, auth_headers)
    v = client.post("/vacancies", json={"title": "QA", "department": "QA"}, headers=h).json()
    c = client.post("/candidates",
                    json={"full_name": "A", "email": "a@c.com", "vacancy_id": v["id"]},
                    headers=h).json()
    r = client.patch(f"/candidates/{c['id']}/stage", json={"stage": "interview"}, headers=h)
    assert r.status_code == 200
    assert r.json()["stage"] == "interview"


def test_hired_creates_employee(client, make_user, auth_headers, session):
    h = _hr(make_user, auth_headers)
    v = client.post("/vacancies",
                    json={"title": "Senior Dev", "department": "Engineering"},
                    headers=h).json()
    c = client.post("/candidates",
                    json={"full_name": "Нанятый Кандидат", "email": "hired@c.com",
                          "vacancy_id": v["id"]},
                    headers=h).json()

    # До найма сотрудника с таким email нет.
    before = session.exec(select(Employee).where(Employee.email == "hired@c.com")).first()
    assert before is None

    r = client.patch(f"/candidates/{c['id']}/stage", json={"stage": "hired"}, headers=h)
    assert r.status_code == 200

    # После найма появился Employee с данными из вакансии.
    emp = session.exec(select(Employee).where(Employee.email == "hired@c.com")).first()
    assert emp is not None
    assert emp.position == "Senior Dev"
    assert emp.department == "Engineering"
    assert emp.hire_date is not None


def test_close_vacancy(client, make_user, auth_headers):
    h = _hr(make_user, auth_headers)
    v = client.post("/vacancies", json={"title": "X", "department": "Eng"}, headers=h).json()
    r = client.post(f"/vacancies/{v['id']}/close", headers=h)
    assert r.status_code == 200
    assert r.json()["status"] == "closed"
