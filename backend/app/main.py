from contextlib import asynccontextmanager

from fastapi import FastAPI, Depends, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from sqlmodel import Session, select

from .database import init_db, get_session, engine
from .models import (
    Employee, EmployeeCreate, EmployeeRead, EmployeeUpdate,
    User, Role,
)
from .security import hash_password
from .config import ADMIN_EMAIL, ADMIN_PASSWORD
from .auth import router as auth_router


# bootstrap_admin — решает "проблему первого пользователя": если в базе ещё нет
# ни одного пользователя, создаём первого HR-админа из переменных окружения.
# Иначе некому было бы завести остальных (круговая зависимость).
def bootstrap_admin() -> None:
    with Session(engine) as session:
        if session.exec(select(User)).first() is None:
            admin = User(
                email=ADMIN_EMAIL,
                password_hash=hash_password(ADMIN_PASSWORD),
                role=Role.hr,
            )
            session.add(admin)
            session.commit()


# lifespan — код, который выполняется при СТАРТЕ приложения (и при остановке).
# При старте создаём таблицы и первого админа.
@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()
    bootstrap_admin()
    yield  # всё, что до yield — на старте; после yield — при выключении


app = FastAPI(title="Mini HRM API", lifespan=lifespan)

# CORS: разрешаем браузеру слать запросы к API с адреса фронтенда.
# 5173 — порт Vite dev-сервера (его увидим на шаге 5b).
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173"],
    allow_methods=["*"],   # GET, POST, PATCH, DELETE, ...
    allow_headers=["*"],
)

# Подключаем маршруты аутентификации: /auth/login, /auth/me
app.include_router(auth_router)


@app.get("/")
def read_root():
    return {"status": "ok", "service": "Mini HRM API"}


# СОЗДАТЬ сотрудника. Метод POST = "вот тебе данные, сохрани".
# Принимаем EmployeeCreate (без id) — FastAPI возьмёт JSON из тела и проверит поля.
# response_model=EmployeeRead — наружу отдадим только безопасные поля + id.
# session: ... = Depends(get_session) — FastAPI подставит сюда сессию базы.
@app.post("/employees", response_model=EmployeeRead, status_code=201)
def create_employee(data: EmployeeCreate, session: Session = Depends(get_session)):
    # Перекладываем данные из API-схемы в объект-таблицу Employee.
    employee = Employee.model_validate(data)
    session.add(employee)      # положить в "корзину" изменений
    session.commit()           # зафиксировать в базе (реально записать)
    session.refresh(employee)  # обновить объект (чтобы получить выданный базой id)
    return employee


# ПОЛУЧИТЬ список сотрудников. Метод GET = "дай данные".
@app.get("/employees", response_model=list[EmployeeRead])
def list_employees(session: Session = Depends(get_session)):
    employees = session.exec(select(Employee)).all()  # SELECT * FROM employee
    return employees


# ПОЛУЧИТЬ одного сотрудника по id.
# employee_id берётся из URL (path-параметр). session.get(Model, pk) — быстрый
# способ достать запись по первичному ключу (SELECT ... WHERE id = ?).
@app.get("/employees/{employee_id}", response_model=EmployeeRead)
def get_employee(employee_id: int, session: Session = Depends(get_session)):
    employee = session.get(Employee, employee_id)
    if employee is None:
        # Нет такой записи -> отвечаем честным 404, а не пустотой.
        raise HTTPException(status_code=404, detail="Employee not found")
    return employee


# ЧАСТИЧНО ОБНОВИТЬ сотрудника (PATCH).
# Принимаем EmployeeUpdate (все поля Optional). exclude_unset=True => берём
# только те поля, которые клиент реально прислал, и накатываем их на запись.
@app.patch("/employees/{employee_id}", response_model=EmployeeRead)
def update_employee(
    employee_id: int,
    data: EmployeeUpdate,
    session: Session = Depends(get_session),
):
    employee = session.get(Employee, employee_id)
    if employee is None:
        raise HTTPException(status_code=404, detail="Employee not found")

    update_fields = data.model_dump(exclude_unset=True)  # только присланные поля
    for key, value in update_fields.items():
        setattr(employee, key, value)                    # employee.<key> = value

    session.add(employee)
    session.commit()
    session.refresh(employee)
    return employee


# УДАЛИТЬ сотрудника. Успех -> 204 No Content (тело ответа пустое).
@app.delete("/employees/{employee_id}", status_code=204)
def delete_employee(employee_id: int, session: Session = Depends(get_session)):
    employee = session.get(Employee, employee_id)
    if employee is None:
        raise HTTPException(status_code=404, detail="Employee not found")
    session.delete(employee)
    session.commit()
    # Ничего не возвращаем: при 204 тело должно быть пустым.
