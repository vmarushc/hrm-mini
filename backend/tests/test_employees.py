"""Тесты CRUD-эндпоинтов сотрудников.

Каждый тест получает фикстуру `client` (см. conftest.py) — HTTP-клиент,
работающий с чистой базой-в-памяти. Паттерн любого теста:
  1) сделать запрос,  2) проверить статус-код,  3) проверить тело ответа.
"""

# Заготовка валидных данных, чтобы не повторять в каждом тесте.
SAMPLE = {
    "full_name": "Анна Иванова",
    "email": "anna@example.com",
    "position": "HR Manager",
    "department": "People",
}


def test_create_employee(client):
    r = client.post("/employees", json=SAMPLE)
    assert r.status_code == 201
    body = r.json()
    assert body["full_name"] == SAMPLE["full_name"]
    assert body["id"] is not None            # id выдала база


def test_create_ignores_client_id(client):
    # Клиент пытается навязать id=999. Схема EmployeeCreate не имеет поля id,
    # поэтому лишнее поле игнорируется, а id выдаёт база (будет 1, не 999).
    r = client.post("/employees", json={**SAMPLE, "id": 999})
    assert r.status_code == 201
    assert r.json()["id"] != 999


def test_create_validation_error(client):
    # Нет обязательного поля email -> FastAPI вернёт 422 Unprocessable Entity.
    bad = {"full_name": "No Email", "position": "X", "department": "Y"}
    r = client.post("/employees", json=bad)
    assert r.status_code == 422


def test_list_employees(client):
    client.post("/employees", json=SAMPLE)
    client.post("/employees", json={**SAMPLE, "email": "second@example.com"})
    r = client.get("/employees")
    assert r.status_code == 200
    assert len(r.json()) == 2


def test_get_one(client):
    created = client.post("/employees", json=SAMPLE).json()
    r = client.get(f"/employees/{created['id']}")
    assert r.status_code == 200
    assert r.json()["email"] == SAMPLE["email"]


def test_get_not_found(client):
    r = client.get("/employees/999")
    assert r.status_code == 404
    assert r.json()["detail"] == "Employee not found"


def test_patch_partial_update(client):
    created = client.post("/employees", json=SAMPLE).json()
    r = client.patch(f"/employees/{created['id']}", json={"position": "Lead HR"})
    assert r.status_code == 200
    assert r.json()["position"] == "Lead HR"       # поле изменилось
    assert r.json()["full_name"] == SAMPLE["full_name"]  # остальное не тронуто


def test_patch_not_found(client):
    r = client.patch("/employees/999", json={"position": "X"})
    assert r.status_code == 404


def test_delete(client):
    created = client.post("/employees", json=SAMPLE).json()
    r = client.delete(f"/employees/{created['id']}")
    assert r.status_code == 204
    # После удаления записи больше нет -> 404.
    assert client.get(f"/employees/{created['id']}").status_code == 404


def test_delete_not_found(client):
    r = client.delete("/employees/999")
    assert r.status_code == 404
