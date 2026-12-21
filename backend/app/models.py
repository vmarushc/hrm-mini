from typing import Optional

from sqlmodel import SQLModel, Field


# ──────────────────────────────────────────────────────────────────────────
# ИДЕЯ: разделяем "форму данных" по направлениям движения.
#   - в базе хранится ОДНА таблица (Employee),
#   - но наружу (API) мы принимаем и отдаём РАЗНЫЕ наборы полей.
# Общие поля выносим в базовый класс, чтобы не дублировать их.
# ──────────────────────────────────────────────────────────────────────────


# EmployeeBase — просто "общие поля сотрудника". Это НЕ таблица (нет table=True)
# и НЕ эндпоинт сам по себе. От него наследуются остальные классы.
class EmployeeBase(SQLModel):
    full_name: str          # ФИО
    email: str              # почта
    position: str           # должность
    department: str         # отдел


# Employee — ЕДИНСТВЕННЫЙ класс-таблица (table=True) => реально хранится в БД.
# Берёт все поля из EmployeeBase и добавляет id (его выдаёт база).
class Employee(EmployeeBase, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)


# EmployeeCreate — то, что КЛИЕНТ присылает в POST /employees.
# Здесь НЕТ id: клиент не должен его задавать, id выдаёт база.
# Полей ровно столько, сколько в EmployeeBase => все обязательны при создании.
class EmployeeCreate(EmployeeBase):
    pass


# EmployeeRead — то, что мы ОТДАЁМ наружу в ответах.
# Здесь id ЕСТЬ и он обязателен (у сохранённой записи он всегда есть).
# Если завтра в таблицу добавим внутреннее поле (например, salary),
# оно НЕ попадёт в ответ, пока мы явно не добавим его сюда.
class EmployeeRead(EmployeeBase):
    id: int


# EmployeeUpdate — то, что присылают в PATCH /employees/{id}.
# Все поля Optional со значением None по умолчанию: клиент присылает
# только те поля, которые хочет изменить, остальные остаются как были.
class EmployeeUpdate(SQLModel):
    full_name: Optional[str] = None
    email: Optional[str] = None
    position: Optional[str] = None
    department: Optional[str] = None
