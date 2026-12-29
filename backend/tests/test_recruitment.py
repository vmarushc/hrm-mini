"""Тесты найма: вакансии, кандидаты, воронка, hired -> Employee."""

from sqlmodel import select

from app.models import Role, Employee, Team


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


def test_vacancy_stage_defaults_and_moves(client, make_user, auth_headers):
    h = _hr(make_user, auth_headers)
    v = client.post("/vacancies", json={"title": "X", "department": "Eng"}, headers=h).json()
    assert v["stage"] == "request"
    r = client.patch(f"/vacancies/{v['id']}/stage", json={"stage": "interviewing"}, headers=h)
    assert r.status_code == 200
    assert r.json()["stage"] == "interviewing"


def test_assign_vacancy_to_hr(client, make_user, auth_headers, session):
    hr_emp = Employee(full_name="HR Спец", email="hrs@ex.com", position="Recruiter", department="People")
    session.add(hr_emp); session.commit(); session.refresh(hr_emp)
    make_user("hr@ex.com", Role.hr, employee_id=hr_emp.id)
    h = auth_headers("hr@ex.com")
    v = client.post("/vacancies", json={"title": "X", "department": "Eng"}, headers=h).json()
    r = client.patch(f"/vacancies/{v['id']}/assignee", json={"assignee_id": hr_emp.id}, headers=h)
    assert r.status_code == 200
    assert r.json()["assignee_id"] == hr_emp.id
    assert r.json()["assignee_name"] == "HR Спец"
    # снять закрепление
    r2 = client.patch(f"/vacancies/{v['id']}/assignee", json={"assignee_id": None}, headers=h)
    assert r2.json()["assignee_id"] is None


def test_hr_specialists_list(client, make_user, auth_headers, session):
    hr_emp = Employee(full_name="HR Один", email="h1@ex.com", position="Recruiter", department="People")
    session.add(hr_emp); session.commit(); session.refresh(hr_emp)
    make_user("hr@ex.com", Role.hr, employee_id=hr_emp.id)
    r = client.get("/hr-specialists", headers=auth_headers("hr@ex.com"))
    assert r.status_code == 200
    assert any(x["full_name"] == "HR Один" for x in r.json())


def test_project_vacancy_without_department(client, make_user, auth_headers):
    h = _hr(make_user, auth_headers)
    r = client.post("/vacancies", json={"title": "Analyst", "project": "Alpha"}, headers=h)
    assert r.status_code == 201
    assert r.json()["project"] == "Alpha"
    assert r.json()["department"] is None


def test_headcount_creates_one_vacancy_per_seat(client, make_user, auth_headers):
    # headcount=3 → три отдельные заявки по одному месту (одна карточка = одно место).
    h = _hr(make_user, auth_headers)
    r = client.post("/vacancies",
                    json={"title": "QA", "department": "QA", "headcount": 3},
                    headers=h)
    assert r.status_code == 201
    assert r.json()["headcount"] == 1
    allv = client.get("/vacancies", headers=h).json()
    qa = [v for v in allv if v["title"] == "QA"]
    assert len(qa) == 3
    assert all(v["headcount"] == 1 for v in qa)


def test_manager_creates_vacancy_in_own_department(client, make_user, auth_headers, session):
    # Руководитель команды Platform (отдел Engineering).
    boss = Employee(full_name="Босс", email="boss@ex.com", position="Lead",
                    department="Engineering")
    session.add(boss); session.commit(); session.refresh(boss)
    team = Team(name="Platform", department="Engineering", lead_id=boss.id)
    session.add(team); session.commit(); session.refresh(team)
    boss.team_id = team.id; session.add(boss); session.commit()
    make_user("boss@ex.com", Role.manager, employee_id=boss.id)

    # Даже если прислать чужой отдел — бэкенд подставит отдел руководителя.
    r = client.post("/vacancies",
                    json={"title": "Backend Engineer", "department": "ЧужойОтдел",
                          "team_id": team.id, "headcount": 2},
                    headers=auth_headers("boss@ex.com"))
    assert r.status_code == 201
    body = r.json()
    assert body["department"] == "Engineering"
    assert body["team_id"] == team.id
    assert body["opened_by"] == boss.id
    assert body["headcount"] == 1   # каждое место — отдельная заявка


def test_manager_sees_only_own_vacancies(client, make_user, auth_headers, session):
    boss = Employee(full_name="Б", email="b@ex.com", position="Lead", department="Eng")
    session.add(boss); session.commit(); session.refresh(boss)
    team = Team(name="T", department="Eng", lead_id=boss.id)
    session.add(team); session.commit(); session.refresh(team)
    make_user("b@ex.com", Role.manager, employee_id=boss.id)
    hr = _hr(make_user, auth_headers)

    # HR открыл вакансию в другом отделе — руководитель её не видит.
    client.post("/vacancies", json={"title": "Чужая", "department": "Other"}, headers=hr)
    # Руководитель открыл свою.
    client.post("/vacancies", json={"title": "Моя", "department": "Eng", "team_id": team.id},
                headers=auth_headers("b@ex.com"))

    mine = client.get("/vacancies", headers=auth_headers("b@ex.com")).json()
    assert [v["title"] for v in mine] == ["Моя"]
    # HR видит обе.
    assert len(client.get("/vacancies", headers=hr).json()) == 2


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
