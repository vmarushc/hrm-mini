"""Тесты эндпоинтов команд."""

from app.models import Role, Team, Employee


def _seed_team(session):
    lead = Employee(full_name="Lead Person", email="lead@ex.com",
                    position="Lead", department="Eng")
    session.add(lead); session.commit(); session.refresh(lead)
    team = Team(name="Core", department="Eng", lead_id=lead.id)
    session.add(team); session.commit(); session.refresh(team)
    lead.team_id = team.id
    member = Employee(full_name="Member One", email="m1@ex.com",
                      position="Dev", department="Eng", team_id=team.id,
                      manager_id=lead.id)
    session.add(lead); session.add(member); session.commit()
    return team


def test_list_teams(client, make_user, auth_headers, session):
    _seed_team(session)
    make_user("u@ex.com", Role.employee)
    r = client.get("/teams", headers=auth_headers("u@ex.com"))
    assert r.status_code == 200
    assert len(r.json()) == 1


def test_team_detail_with_members(client, make_user, auth_headers, session):
    team = _seed_team(session)
    make_user("u@ex.com", Role.employee)
    r = client.get(f"/teams/{team.id}", headers=auth_headers("u@ex.com"))
    assert r.status_code == 200
    body = r.json()
    assert body["lead"]["full_name"] == "Lead Person"
    assert len(body["members"]) == 2       # лид + 1 участник


def test_teams_require_auth(client):
    assert client.get("/teams").status_code == 401


def test_hr_creates_team_new_department(client, make_user, auth_headers):
    make_user("hr@ex.com", Role.hr)
    r = client.post("/teams", json={"name": "Mobile", "department": "Engineering"},
                    headers=auth_headers("hr@ex.com"))
    assert r.status_code == 201
    assert r.json()["name"] == "Mobile"
    assert r.json()["department"] == "Engineering"


def test_non_hr_cannot_create_team(client, make_user, auth_headers):
    make_user("emp@ex.com", Role.employee)
    r = client.post("/teams", json={"name": "X", "department": "Y"},
                    headers=auth_headers("emp@ex.com"))
    assert r.status_code == 403


def test_create_team_duplicate_name_rejected(client, make_user, auth_headers, session):
    _seed_team(session)   # создаёт команду "Core"
    make_user("hr@ex.com", Role.hr)
    r = client.post("/teams", json={"name": "Core", "department": "Eng"},
                    headers=auth_headers("hr@ex.com"))
    assert r.status_code == 400
