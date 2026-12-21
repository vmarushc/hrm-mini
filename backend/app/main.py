from contextlib import asynccontextmanager

from fastapi import FastAPI, Depends
from sqlmodel import Session, select

from .database import init_db, get_session
from .models import Employee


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
# employee: Employee — FastAPI сам возьмёт JSON из тела запроса и проверит поля.
# session: ... = Depends(get_session) — FastAPI подставит сюда сессию базы.
@app.post("/employees", response_model=Employee)
def create_employee(employee: Employee, session: Session = Depends(get_session)):
    session.add(employee)      # положить в "корзину" изменений
    session.commit()           # зафиксировать в базе (реально записать)
    session.refresh(employee)  # обновить объект (чтобы получить выданный базой id)
    return employee


# ПОЛУЧИТЬ список сотрудников. Метод GET = "дай данные".
@app.get("/employees", response_model=list[Employee])
def list_employees(session: Session = Depends(get_session)):
    employees = session.exec(select(Employee)).all()  # SELECT * FROM employee
    return employees
