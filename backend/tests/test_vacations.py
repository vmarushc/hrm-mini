"""Тесты отпусков: баланс, валидация заявки, согласование manager→hr."""

from datetime import date, timedelta

from app.models import Role, Employee


def _emp(session, name, dept="Eng", hire_months_ago=12):
    hire = date.today() - timedelta(days=hire_months_ago * 31)
    e = Employee(full_name=name, email=f"{name.lower()}@ex.com", position="Dev",
                 department=dept, hire_date=hire)
    session.add(e); session.commit(); session.refresh(e)
    return e


def _dates(offset_start, length):
    s = date.today() + timedelta(days=offset_start)
    return {"start_date": str(s), "end_date": str(s + timedelta(days=length - 1))}


def test_balance(client, make_user, auth_headers, session):
    e = _emp(session, "Bal", hire_months_ago=12)         # ~12 мес -> 28 дней
    make_user("u@ex.com", Role.employee, employee_id=e.id)
    r = client.get("/vacations/balance", headers=auth_headers("u@ex.com"))
    assert r.status_code == 200
    assert r.json()["available"] == 28


def test_create_short_is_allowed(client, make_user, auth_headers, session):
    # Короткий отпуск разрешён (правило «≥14 дней» — только напоминание на фронте).
    e = _emp(session, "Short", hire_months_ago=12)
    make_user("u@ex.com", Role.employee, employee_id=e.id)
    r = client.post("/vacations", json=_dates(10, 5), headers=auth_headers("u@ex.com"))
    assert r.status_code == 201
    assert r.json()["days"] == 5


def test_create_rejects_over_available(client, make_user, auth_headers, session):
    e = _emp(session, "Over", hire_months_ago=12)        # 28 доступно
    make_user("u@ex.com", Role.employee, employee_id=e.id)
    r = client.post("/vacations", json=_dates(10, 30), headers=auth_headers("u@ex.com"))
    assert r.status_code == 400


def test_create_ok(client, make_user, auth_headers, session):
    e = _emp(session, "Okk", hire_months_ago=12)
    make_user("u@ex.com", Role.employee, employee_id=e.id)
    r = client.post("/vacations", json=_dates(10, 14), headers=auth_headers("u@ex.com"))
    assert r.status_code == 201
    assert r.json()["status"] == "pending_manager"
    assert r.json()["days"] == 14


def test_approval_flow(client, make_user, auth_headers, session):
    sub = _emp(session, "Sub", dept="Eng", hire_months_ago=12)
    boss = _emp(session, "Boss", dept="Eng", hire_months_ago=12)
    make_user("sub@ex.com", Role.employee, employee_id=sub.id)
    make_user("mgr@ex.com", Role.manager, employee_id=boss.id)
    make_user("hr@ex.com", Role.hr)

    rid = client.post("/vacations", json=_dates(5, 16),
                      headers=auth_headers("sub@ex.com")).json()["id"]
    # сотрудник не может согласовать сам
    assert client.post(f"/vacations/{rid}/approve", headers=auth_headers("sub@ex.com")).status_code == 403
    # руководитель -> pending_hr
    assert client.post(f"/vacations/{rid}/approve", headers=auth_headers("mgr@ex.com")).json()["status"] == "pending_hr"
    # HR -> pending_signature
    assert client.post(f"/vacations/{rid}/approve", headers=auth_headers("hr@ex.com")).json()["status"] == "pending_signature"
    # сотрудник подписывает -> approved
    assert client.post(f"/vacations/{rid}/sign", headers=auth_headers("sub@ex.com")).json()["status"] == "approved"
