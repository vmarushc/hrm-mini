from typing import Optional
from sqlmodel import SQLModel, Field


# class ... (SQLModel, table=True) => этот класс одновременно:
#   1) Python-объект "сотрудник",
#   2) таблица "employee" в базе данных.
# Каждое поле ниже = колонка в таблице.
class Employee(SQLModel, table=True):
    # id — уникальный номер записи (первичный ключ). База сама его выдаёт,
    # поэтому Optional и default=None: при создании мы его не указываем.
    id: Optional[int] = Field(default=None, primary_key=True)

    full_name: str          # ФИО
    email: str              # почта
    position: str           # должность
    department: str         # отдел
