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
from .auth import router as auth_router, get_current_user, require_role
from .users import router as users_router
from .teams import router as teams_router
from .recruitment import router as recruitment_router


# Если в базе нет ни одного пользователя, создаём первого HR-админа из env.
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


# При старте создаём таблицы и первого админа.
@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()
    bootstrap_admin()
    yield


app = FastAPI(title="Mini HRM API", lifespan=lifespan)

# CORS: разрешаем запросы с адреса фронтенда (Vite dev-сервер на 5173).
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173"],
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth_router)
app.include_router(users_router)
app.include_router(teams_router)
app.include_router(recruitment_router)


@app.get("/")
def read_root():
    return {"status": "ok", "service": "Mini HRM API"}


# Отдел текущего пользователя (из связанной карточки Employee).
def _user_department(user: User, session: Session):
    if user.employee_id is None:
        return None
    emp = session.get(Employee, user.employee_id)
    return emp.department if emp else None


# Создание сотрудника — только HR.
@app.post("/employees", response_model=EmployeeRead, status_code=201)
def create_employee(
    data: EmployeeCreate,
    session: Session = Depends(get_session),
    _: User = Depends(require_role(Role.hr)),
):
    employee = Employee.model_validate(data)
    session.add(employee)
    session.commit()
    session.refresh(employee)
    return employee


# Область видимости: HR — все; руководитель — свой отдел; сотрудник — только себя.
@app.get("/employees", response_model=list[EmployeeRead])
def list_employees(
    session: Session = Depends(get_session),
    user: User = Depends(get_current_user),
):
    if user.role == Role.hr:
        return session.exec(select(Employee)).all()

    if user.role == Role.manager:
        dept = _user_department(user, session)
        if dept is None:
            return []
        return session.exec(select(Employee).where(Employee.department == dept)).all()

    # Обычный сотрудник видит только свою карточку.
    if user.employee_id is None:
        return []
    own = session.get(Employee, user.employee_id)
    return [own] if own else []


# Один сотрудник: HR — любого; руководитель — из своего отдела; сотрудник — только себя.
@app.get("/employees/{employee_id}", response_model=EmployeeRead)
def get_employee(
    employee_id: int,
    session: Session = Depends(get_session),
    user: User = Depends(get_current_user),
):
    employee = session.get(Employee, employee_id)
    if employee is None:
        raise HTTPException(status_code=404, detail="Employee not found")

    if user.role == Role.manager:
        if employee.department != _user_department(user, session):
            raise HTTPException(status_code=403, detail="Not enough permissions")
    elif user.role == Role.employee:
        if employee.id != user.employee_id:
            raise HTTPException(status_code=403, detail="Not enough permissions")
    return employee


# PATCH: HR — любого; руководитель — свой отдел; сотрудник — нельзя.
@app.patch("/employees/{employee_id}", response_model=EmployeeRead)
def update_employee(
    employee_id: int,
    data: EmployeeUpdate,
    session: Session = Depends(get_session),
    user: User = Depends(get_current_user),
):
    employee = session.get(Employee, employee_id)
    if employee is None:
        raise HTTPException(status_code=404, detail="Employee not found")

    if user.role == Role.hr:
        pass
    elif user.role == Role.manager:
        if employee.department != _user_department(user, session):
            raise HTTPException(status_code=403, detail="Not enough permissions")
    else:
        raise HTTPException(status_code=403, detail="Not enough permissions")

    update_fields = data.model_dump(exclude_unset=True)  # только присланные поля
    for key, value in update_fields.items():
        setattr(employee, key, value)

    session.add(employee)
    session.commit()
    session.refresh(employee)
    return employee


# Удаление сотрудника — только HR.
@app.delete("/employees/{employee_id}", status_code=204)
def delete_employee(
    employee_id: int,
    session: Session = Depends(get_session),
    _: User = Depends(require_role(Role.hr)),
):
    employee = session.get(Employee, employee_id)
    if employee is None:
        raise HTTPException(status_code=404, detail="Employee not found")
    session.delete(employee)
    session.commit()
