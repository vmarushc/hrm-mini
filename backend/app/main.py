import os
import shutil
from contextlib import asynccontextmanager

from fastapi import FastAPI, Depends, HTTPException, UploadFile, File
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from sqlmodel import Session, select

from .database import init_db, get_session, engine
from .models import (
    Employee, EmployeeCreate, EmployeeRead, EmployeeUpdate,
    EmploymentStatus, User, Role,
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

# Каталог для загруженных фото (в проде смонтирован как volume) и его раздача.
UPLOAD_DIR = os.path.join(os.path.dirname(os.path.dirname(__file__)), "uploads")
os.makedirs(UPLOAD_DIR, exist_ok=True)
app.mount("/uploads", StaticFiles(directory=UPLOAD_DIR), name="uploads")

ALLOWED_PHOTO_EXT = {".jpg", ".jpeg", ".png", ".webp", ".gif"}


@app.get("/")
def read_root():
    return {"status": "ok", "service": "Mini HRM API"}


# Отдел текущего пользователя (из связанной карточки Employee).
def _user_department(user: User, session: Session):
    if user.employee_id is None:
        return None
    emp = session.get(Employee, user.employee_id)
    return emp.department if emp else None


# Представление сотрудника наружу: имя руководителя + маскирование зарплаты.
# Зарплату видят только HR/CEO или сам владелец своей карточки.
def _employee_read(emp: Employee, user: User, session: Session) -> EmployeeRead:
    read = EmployeeRead.model_validate(emp, from_attributes=True)
    if emp.manager_id:
        manager = session.get(Employee, emp.manager_id)
        read.manager_name = manager.full_name if manager else None
    if not (user.role == Role.hr or emp.id == user.employee_id):
        read.salary = None
    return read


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
    return _employee_read(employee, _, session)


# Область видимости: HR — все; руководитель — свой отдел; сотрудник — только себя.
# status: active (по умолчанию) | terminated | all — фильтр по занятости.
@app.get("/employees", response_model=list[EmployeeRead])
def list_employees(
    status: str = "active",
    session: Session = Depends(get_session),
    user: User = Depends(get_current_user),
):
    query = select(Employee)
    if status == "active":
        query = query.where(Employee.status == EmploymentStatus.active)
    elif status == "terminated":
        query = query.where(Employee.status == EmploymentStatus.terminated)

    if user.role == Role.hr:
        rows = session.exec(query).all()
    elif user.role == Role.manager:
        dept = _user_department(user, session)
        rows = session.exec(query.where(Employee.department == dept)).all() if dept else []
    else:
        # Обычный сотрудник видит только свою карточку.
        own = session.get(Employee, user.employee_id) if user.employee_id else None
        rows = [own] if own else []
    return [_employee_read(e, user, session) for e in rows]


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
    return _employee_read(employee, user, session)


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
    if user.role != Role.hr:
        update_fields.pop("salary", None)   # зарплату меняет только HR
    for key, value in update_fields.items():
        setattr(employee, key, value)

    session.add(employee)
    session.commit()
    session.refresh(employee)
    return _employee_read(employee, user, session)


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


# Загрузка фото сотрудника — только HR. Файл кладётся в UPLOAD_DIR и отдаётся
# статикой через /api/uploads/... (nginx/Caddy проксируют /api на бэкенд).
@app.post("/employees/{employee_id}/photo", response_model=EmployeeRead)
def upload_employee_photo(
    employee_id: int,
    file: UploadFile = File(...),
    session: Session = Depends(get_session),
    user: User = Depends(require_role(Role.hr)),
):
    employee = session.get(Employee, employee_id)
    if employee is None:
        raise HTTPException(status_code=404, detail="Employee not found")

    ext = os.path.splitext(file.filename or "")[1].lower()
    if ext not in ALLOWED_PHOTO_EXT:
        raise HTTPException(status_code=400, detail="Unsupported image type")

    filename = f"emp_{employee_id}{ext}"
    dest = os.path.join(UPLOAD_DIR, filename)
    with open(dest, "wb") as out:
        shutil.copyfileobj(file.file, out)

    # ?v=mtime — защита от кэша браузера при перезаливке того же имени.
    version = int(os.path.getmtime(dest))
    employee.photo_url = f"/api/uploads/{filename}?v={version}"
    session.add(employee)
    session.commit()
    session.refresh(employee)
    return _employee_read(employee, user, session)
