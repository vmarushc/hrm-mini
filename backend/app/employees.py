"""Эндпоинты сотрудников: CRUD, область видимости по ролям, загрузка фото."""

import logging
import os
import shutil
from datetime import date
from typing import Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, UploadFile, File
from sqlmodel import Session, select

from .database import get_session
from .models import (
    Employee, EmployeeCreate, EmployeeRead, EmployeeUpdate, EmploymentStatus,
    User, Role,
)
from .auth import get_current_user, require_role
from .storage import UPLOAD_DIR, ALLOWED_PHOTO_EXT
from .vacations import current_status

logger = logging.getLogger("hrm")

router = APIRouter(prefix="/employees", tags=["employees"])


# ── Вспомогательные функции ───────────────────────────────────────────────────
def _user_department(user: User, session: Session) -> Optional[str]:
    if user.employee_id is None:
        return None
    emp = session.get(Employee, user.employee_id)
    return emp.department if emp else None


def _to_read(emp: Employee, user: User, manager_name: Optional[str]) -> EmployeeRead:
    """Представление наружу: имя руководителя + маскирование зарплаты."""
    read = EmployeeRead.model_validate(emp, from_attributes=True)
    read.manager_name = manager_name
    if not (user.role == Role.hr or emp.id == user.employee_id):
        read.salary = None
    return read


def _manager_name(emp: Employee, session: Session) -> Optional[str]:
    if not emp.manager_id:
        return None
    manager = session.get(Employee, emp.manager_id)
    return manager.full_name if manager else None


def _ensure_can_view(emp: Employee, user: User, session: Session) -> None:
    if user.role == Role.hr:
        return
    if user.role == Role.manager:
        if emp.department != _user_department(user, session):
            raise HTTPException(status_code=403, detail="Not enough permissions")
    elif emp.id != user.employee_id:   # обычный сотрудник — только своя карточка
        raise HTTPException(status_code=403, detail="Not enough permissions")


def _ensure_can_edit(emp: Employee, user: User, session: Session) -> None:
    if user.role == Role.hr:
        return
    if user.role == Role.manager and emp.department == _user_department(user, session):
        return
    raise HTTPException(status_code=403, detail="Not enough permissions")


# ── Эндпоинты ─────────────────────────────────────────────────────────────────
@router.post("", response_model=EmployeeRead, status_code=201)
def create_employee(
    data: EmployeeCreate,
    session: Session = Depends(get_session),
    user: User = Depends(require_role(Role.hr)),
):
    employee = Employee.model_validate(data)
    session.add(employee)
    session.commit()
    session.refresh(employee)
    logger.info("employee created id=%s by user=%s", employee.id, user.email)
    return _to_read(employee, user, _manager_name(employee, session))


@router.get("", response_model=list[EmployeeRead])
def list_employees(
    status: Literal["active", "terminated", "all"] = "active",
    limit: Optional[int] = None,     # None = все (нужно фронту для оргструктуры)
    offset: int = 0,
    session: Session = Depends(get_session),
    user: User = Depends(get_current_user),
):
    if limit is not None and not (1 <= limit <= 500):
        raise HTTPException(status_code=400, detail="limit must be 1..500")

    query = select(Employee)
    if status == "active":
        query = query.where(Employee.status == EmploymentStatus.active)
    elif status == "terminated":
        query = query.where(Employee.status == EmploymentStatus.terminated)

    def paginate(q):
        q = q.offset(offset)
        return q.limit(limit) if limit is not None else q

    if user.role == Role.hr:
        rows = session.exec(paginate(query)).all()
    elif user.role == Role.manager:
        dept = _user_department(user, session)
        rows = session.exec(paginate(query.where(Employee.department == dept))).all() if dept else []
    else:
        own = session.get(Employee, user.employee_id) if user.employee_id else None
        rows = [own] if own else []

    # Имена руководителей — ОДНИМ запросом (без N+1).
    manager_ids = {e.manager_id for e in rows if e.manager_id}
    names: dict[int, str] = {}
    if manager_ids:
        for mid, mname in session.exec(
            select(Employee.id, Employee.full_name).where(Employee.id.in_(manager_ids))
        ).all():
            names[mid] = mname

    return [_to_read(e, user, names.get(e.manager_id)) for e in rows]


@router.get("/{employee_id}", response_model=EmployeeRead)
def get_employee(
    employee_id: int,
    session: Session = Depends(get_session),
    user: User = Depends(get_current_user),
):
    employee = session.get(Employee, employee_id)
    if employee is None:
        raise HTTPException(status_code=404, detail="Employee not found")
    _ensure_can_view(employee, user, session)
    read = _to_read(employee, user, _manager_name(employee, session))
    read.current_status = current_status(employee.id, session)
    return read


@router.patch("/{employee_id}", response_model=EmployeeRead)
def update_employee(
    employee_id: int,
    data: EmployeeUpdate,
    session: Session = Depends(get_session),
    user: User = Depends(get_current_user),
):
    employee = session.get(Employee, employee_id)
    if employee is None:
        raise HTTPException(status_code=404, detail="Employee not found")
    _ensure_can_edit(employee, user, session)

    update_fields = data.model_dump(exclude_unset=True)
    if user.role != Role.hr:
        update_fields.pop("salary", None)   # зарплату меняет только HR
    for key, value in update_fields.items():
        setattr(employee, key, value)

    # Дата увольнения проставляется/снимается автоматически при смене статуса.
    if "status" in update_fields:
        if employee.status == EmploymentStatus.terminated and employee.terminated_at is None:
            employee.terminated_at = date.today()
        elif employee.status == EmploymentStatus.active:
            employee.terminated_at = None

    session.add(employee)
    session.commit()
    session.refresh(employee)
    return _to_read(employee, user, _manager_name(employee, session))


@router.delete("/{employee_id}", status_code=204)
def delete_employee(
    employee_id: int,
    session: Session = Depends(get_session),
    user: User = Depends(require_role(Role.hr)),
):
    employee = session.get(Employee, employee_id)
    if employee is None:
        raise HTTPException(status_code=404, detail="Employee not found")
    session.delete(employee)
    session.commit()
    logger.info("employee deleted id=%s by user=%s", employee_id, user.email)


@router.post("/{employee_id}/photo", response_model=EmployeeRead)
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

    version = int(os.path.getmtime(dest))   # cache-busting при перезаливке
    employee.photo_url = f"/api/uploads/{filename}?v={version}"
    session.add(employee)
    session.commit()
    session.refresh(employee)
    logger.info("photo uploaded for employee id=%s", employee_id)
    return _to_read(employee, user, _manager_name(employee, session))
