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


def test_sick_leave_auto_approved_and_keeps_balance(client, make_user, auth_headers, session):
    e = _emp(session, "Sick", hire_months_ago=12)        # 28 доступно
    make_user("u@ex.com", Role.employee, employee_id=e.id)
    body = {**_dates(2, 5), "kind": "sick", "sick_number": "900-123"}
    r = client.post("/vacations", json=body, headers=auth_headers("u@ex.com"))
    assert r.status_code == 201
    j = r.json()
    assert j["status"] == "approved"           # больничный фиксируется сразу
    assert j["kind"] == "sick"
    assert j["sick_number"] == "900-123"
    # дни отпуска не расходуются
    bal = client.get("/vacations/balance", headers=auth_headers("u@ex.com")).json()
    assert bal["available"] == 28


def test_sick_leave_without_number_allowed_then_added(client, make_user, auth_headers, session):
    e = _emp(session, "SickNoNum", hire_months_ago=12)
    make_user("u@ex.com", Role.employee, employee_id=e.id)
    # Больничный можно создать без номера.
    body = {**_dates(2, 3), "kind": "sick"}
    r = client.post("/vacations", json=body, headers=auth_headers("u@ex.com"))
    assert r.status_code == 201
    assert r.json()["status"] == "approved"
    assert r.json()["sick_number"] is None
    rid = r.json()["id"]
    # Номер добавляется позже.
    r2 = client.patch(f"/vacations/{rid}/sick-number",
                      json={"sick_number": "900-999"}, headers=auth_headers("u@ex.com"))
    assert r2.status_code == 200
    assert r2.json()["sick_number"] == "900-999"


def test_absence_goes_to_manager_approval(client, make_user, auth_headers, session):
    e = _emp(session, "Abs", hire_months_ago=12)
    make_user("u@ex.com", Role.employee, employee_id=e.id)
    body = {**_dates(2, 3), "kind": "absence"}
    r = client.post("/vacations", json=body, headers=auth_headers("u@ex.com"))
    assert r.status_code == 201
    assert r.json()["status"] == "pending_manager"   # уходит на согласование
    assert r.json()["kind"] == "absence"
    # дни отпуска не расходуются
    bal = client.get("/vacations/balance", headers=auth_headers("u@ex.com")).json()
    assert bal["available"] == 28


def test_hr_assigned_absence_is_approved(client, make_user, auth_headers, session):
    e = _emp(session, "AbsHR", hire_months_ago=12)
    make_user("hr@ex.com", Role.hr)
    body = {**_dates(2, 3), "kind": "absence", "employee_id": e.id}
    r = client.post("/vacations", json=body, headers=auth_headers("hr@ex.com"))
    assert r.status_code == 201
    assert r.json()["status"] == "approved"


def test_same_kind_overlap_rejected(client, make_user, auth_headers, session):
    e = _emp(session, "Ov", hire_months_ago=12)
    make_user("u@ex.com", Role.employee, employee_id=e.id)
    client.post("/vacations", json=_dates(10, 5), headers=auth_headers("u@ex.com"))
    # Второй отпуск, пересекающийся по датам с первым — запрещён.
    r = client.post("/vacations", json=_dates(12, 5), headers=auth_headers("u@ex.com"))
    assert r.status_code == 400


def test_different_kind_overlap_allowed(client, make_user, auth_headers, session):
    e = _emp(session, "Ov2", hire_months_ago=12)
    make_user("u@ex.com", Role.employee, employee_id=e.id)
    client.post("/vacations", json=_dates(10, 5), headers=auth_headers("u@ex.com"))
    # Больничный в те же даты, что и отпуск — разрешён (другой тип).
    body = {**_dates(10, 5), "kind": "sick", "sick_number": "1"}
    r = client.post("/vacations", json=body, headers=auth_headers("u@ex.com"))
    assert r.status_code == 201


def test_stats_counts_on_sick_now(client, make_user, auth_headers, session):
    e = _emp(session, "SickNow", hire_months_ago=12)
    make_user("hr@ex.com", Role.hr)
    # Больничный, покрывающий сегодня.
    body = {**_dates(0, 1), "kind": "sick", "sick_number": "7", "employee_id": e.id}
    client.post("/vacations", json=body, headers=auth_headers("hr@ex.com"))
    stats = client.get("/vacations/stats", headers=auth_headers("hr@ex.com")).json()
    assert stats["on_sick_now"] >= 1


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
