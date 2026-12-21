from contextlib import asynccontextmanager

from fastapi import FastAPI, Depends
from sqlmodel import Session, select

from .database import init_db, get_session
from .models import Employee, EmployeeCreate, EmployeeRead


# lifespan — код, который выполняется при СТАРТЕ приложения (и при остановке).
# Здесь при старте создаём таблицы в базе.
@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()
    yield  # всё, что до yield — на старте; после yield — при выключении


app = FastAPI(title="Mini HRM API", lifespan=lifespan)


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
