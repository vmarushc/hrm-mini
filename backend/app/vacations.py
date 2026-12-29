"""Отпуска (ТК РФ) и встречи: баланс, заявки, согласование, статус сотрудника."""

from datetime import date, datetime, timedelta, timezone
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlmodel import Session, select

from .database import get_session
from .models import (
    Employee, EmploymentStatus, Team, User, Role,
    VacationRequest, VacationCreate, VacationRead, VacationStatus, VacationBalance, LeaveKind,
    Meeting, MeetingRead,
)
from .auth import get_current_user, require_role

ANNUAL_DAYS = 28       # ст. 115 ТК РФ
MIN_REQUEST_DAYS = 14  # ст. 125 ТК РФ (одна часть ≥ 14 дней)
ACCRUAL_CAP = 56       # разумный потолок накопления

router = APIRouter(tags=["vacations"])


def _days(start: date, end: date) -> int:
    return (end - start).days + 1


def _now_msk() -> datetime:
    return (datetime.now(timezone.utc) + timedelta(hours=3)).replace(tzinfo=None)


def _accrued(hire_date: Optional[date], today: date) -> int:
    if not hire_date:
        return 0
    months = (today.year - hire_date.year) * 12 + (today.month - hire_date.month)
    if today.day < hire_date.day:
        months -= 1
    months = max(months, 0)
    return min(int(months * ANNUAL_DAYS / 12), ACCRUAL_CAP)


LEAVE_LABEL = {
    LeaveKind.vacation: "отпуск",
    LeaveKind.sick: "больничный",
    LeaveKind.absence: "отсутствие",
}


def _used(employee_id: int, session: Session) -> int:
    reqs = session.exec(select(VacationRequest).where(
        VacationRequest.employee_id == employee_id,
        VacationRequest.status == VacationStatus.approved,
        VacationRequest.kind == LeaveKind.vacation,   # больничные дни отпуска не расходуют
    )).all()
    return sum(_days(r.start_date, r.end_date) for r in reqs)


def _balance(employee_id: int, session: Session) -> VacationBalance:
    emp = session.get(Employee, employee_id)
    accrued = _accrued(emp.hire_date if emp else None, date.today())
    used = _used(employee_id, session)
    return VacationBalance(accrued=accrued, used=used, available=max(accrued - used, 0))


def _to_read(req: VacationRequest, session: Session) -> VacationRead:
    emp = session.get(Employee, req.employee_id)
    manager = session.get(Employee, emp.manager_id) if (emp and emp.manager_id) else None
    return VacationRead(
        id=req.id, employee_id=req.employee_id,
        employee_name=emp.full_name if emp else None,
        manager_id=manager.id if manager else None,
        manager_name=manager.full_name if manager else None,
        start_date=req.start_date, end_date=req.end_date,
        days=_days(req.start_date, req.end_date), status=req.status,
        kind=req.kind, sick_number=req.sick_number,
    )


# Статус сотрудника «сейчас»: отпуск / встреча / ничего. Используется в карточке.
def current_status(employee_id: int, session: Session) -> Optional[str]:
    today = date.today()
    vac = session.exec(select(VacationRequest).where(
        VacationRequest.employee_id == employee_id,
        VacationRequest.status == VacationStatus.approved,
        VacationRequest.start_date <= today,
        VacationRequest.end_date >= today,
    )).first()
    if vac:
        prefix = {
            LeaveKind.sick: "На больничном до",
            LeaveKind.absence: "Отсутствует до",
        }.get(vac.kind, "В отпуске до")
        return f"{prefix} {vac.end_date.strftime('%d.%m.%Y')}"

    now = _now_msk()
    mtg = session.exec(select(Meeting).where(
        Meeting.employee_id == employee_id,
        Meeting.starts_at <= now,
        Meeting.ends_at >= now,
    )).first()
    if mtg:
        return f"На встрече до {mtg.ends_at.strftime('%H:%M %d.%m')}"
    return None


# ── Эндпоинты ─────────────────────────────────────────────────────────────────
@router.get("/vacations/balance", response_model=VacationBalance)
def get_balance(session: Session = Depends(get_session), user: User = Depends(get_current_user)):
    if not user.employee_id:
        return VacationBalance(accrued=0, used=0, available=0)
    return _balance(user.employee_id, session)


@router.post("/vacations", response_model=VacationRead, status_code=201)
def create_vacation(
    data: VacationCreate,
    session: Session = Depends(get_session),
    user: User = Depends(get_current_user),
):
    # HR может назначить отпуск другому сотруднику — сразу одобренным.
    target_id = user.employee_id
    status = VacationStatus.pending_manager
    if data.employee_id and data.employee_id != user.employee_id:
        if user.role != Role.hr:
            raise HTTPException(status_code=403, detail="Not enough permissions")
        target_id = data.employee_id
        status = VacationStatus.approved

    if not target_id:
        raise HTTPException(status_code=400, detail="No employee profile")
    if data.end_date < data.start_date:
        raise HTTPException(status_code=400, detail="Дата конца раньше начала")

    # Нельзя наложить событие ТОГО ЖЕ типа на уже занятые даты.
    # Событие другого типа (напр. больничный во время отпуска) — разрешено.
    overlap = session.exec(select(VacationRequest).where(
        VacationRequest.employee_id == target_id,
        VacationRequest.kind == data.kind,
        VacationRequest.status != VacationStatus.rejected,
        VacationRequest.start_date <= data.end_date,
        VacationRequest.end_date >= data.start_date,
    )).first()
    if overlap:
        raise HTTPException(status_code=400, detail=f"На эти даты уже есть: {LEAVE_LABEL[data.kind]}")

    if data.kind == LeaveKind.sick:
        # Больничный: фиксируется сразу (approved), дни отпуска не тратит.
        # Номер листа можно не указывать сразу — добавляется позже.
        status = VacationStatus.approved
    elif data.kind == LeaveKind.absence:
        # Отсутствие: идёт на согласование руководителю (status остаётся pending_manager,
        # либо approved если назначил HR), но дни отпуска не расходует.
        pass
    else:
        days = _days(data.start_date, data.end_date)
        available = _balance(target_id, session).available
        if days > available:
            raise HTTPException(status_code=400, detail=f"Недостаточно дней (доступно {available})")

    req = VacationRequest(
        employee_id=target_id,
        start_date=data.start_date, end_date=data.end_date,
        status=status, kind=data.kind,
        sick_number=data.sick_number if data.kind == LeaveKind.sick else None,
    )
    session.add(req)
    session.commit()
    session.refresh(req)
    return _to_read(req, session)


@router.get("/vacations/my", response_model=list[VacationRead])
def my_vacations(session: Session = Depends(get_session), user: User = Depends(get_current_user)):
    if not user.employee_id:
        return []
    reqs = session.exec(select(VacationRequest)
                        .where(VacationRequest.employee_id == user.employee_id)
                        .order_by(VacationRequest.start_date)).all()
    return [_to_read(r, session) for r in reqs]


# Отпуска команды (своей) — для наглядности пересечений в календаре.
@router.get("/vacations/team", response_model=list[VacationRead])
def team_vacations(session: Session = Depends(get_session), user: User = Depends(get_current_user)):
    me = session.get(Employee, user.employee_id) if user.employee_id else None
    if not me or me.team_id is None:
        return []
    mates = session.exec(select(Employee.id).where(Employee.team_id == me.team_id)).all()
    reqs = session.exec(select(VacationRequest).where(
        VacationRequest.employee_id.in_(list(mates)),
        VacationRequest.status.in_([
            VacationStatus.approved, VacationStatus.pending_manager, VacationStatus.pending_hr,
        ]),
    )).all()
    return [_to_read(r, session) for r in reqs]


# Заявки, ожидающие МОЕГО согласования.
@router.get("/vacations/pending", response_model=list[VacationRead])
def pending_vacations(session: Session = Depends(get_session), user: User = Depends(get_current_user)):
    if user.role == Role.hr:
        # HR следит за всем флоу: заявка -> HR -> подпись сотрудника.
        reqs = session.exec(select(VacationRequest).where(VacationRequest.status.in_([
            VacationStatus.pending_manager, VacationStatus.pending_hr, VacationStatus.pending_signature,
        ]))).all()
        return [_to_read(r, session) for r in reqs]
    if user.role == Role.manager and user.employee_id:
        me = session.get(Employee, user.employee_id)
        dept = me.department if me else None
        if not dept:
            return []
        dept_ids = session.exec(select(Employee.id).where(Employee.department == dept)).all()
        reqs = session.exec(select(VacationRequest).where(
            VacationRequest.employee_id.in_(list(dept_ids)),
            VacationRequest.status == VacationStatus.pending_manager,
        )).all()
        return [_to_read(r, session) for r in reqs]
    return []


def _can_act(req: VacationRequest, user: User, session: Session) -> str:
    """Возвращает стадию, на которой пользователь вправе действовать, или бросает 403."""
    # Каждый действует только на своём шаге флоу.
    if user.role == Role.hr and req.status == VacationStatus.pending_hr:
        return "hr"
    if user.role == Role.manager and req.status == VacationStatus.pending_manager:
        emp = session.get(Employee, req.employee_id)
        me = session.get(Employee, user.employee_id) if user.employee_id else None
        if emp and me and emp.department == me.department:
            return "manager"
    raise HTTPException(status_code=403, detail="Not enough permissions")


@router.post("/vacations/{req_id}/approve", response_model=VacationRead)
def approve_vacation(req_id: int, session: Session = Depends(get_session),
                     user: User = Depends(get_current_user)):
    req = session.get(VacationRequest, req_id)
    if req is None:
        raise HTTPException(status_code=404, detail="Request not found")
    stage = _can_act(req, user, session)
    # Флоу: руководитель (→ HR) → HR (→ подпись сотрудника) → сотрудник подписывает.
    req.status = VacationStatus.pending_signature if stage == "hr" else VacationStatus.pending_hr
    session.add(req)
    session.commit()
    session.refresh(req)
    return _to_read(req, session)


@router.post("/vacations/{req_id}/reject", response_model=VacationRead)
def reject_vacation(req_id: int, session: Session = Depends(get_session),
                    user: User = Depends(get_current_user)):
    req = session.get(VacationRequest, req_id)
    if req is None:
        raise HTTPException(status_code=404, detail="Request not found")
    _can_act(req, user, session)
    req.status = VacationStatus.rejected
    session.add(req)
    session.commit()
    session.refresh(req)
    return _to_read(req, session)


# Подпись сотрудника — финальный шаг (pending_signature -> approved).
@router.post("/vacations/{req_id}/sign", response_model=VacationRead)
def sign_vacation(req_id: int, session: Session = Depends(get_session),
                  user: User = Depends(get_current_user)):
    req = session.get(VacationRequest, req_id)
    if req is None:
        raise HTTPException(status_code=404, detail="Request not found")
    if req.employee_id != user.employee_id:
        raise HTTPException(status_code=403, detail="Not enough permissions")
    if req.status != VacationStatus.pending_signature:
        raise HTTPException(status_code=400, detail="Заявка не ждёт подписи")
    req.status = VacationStatus.approved
    session.add(req)
    session.commit()
    session.refresh(req)
    return _to_read(req, session)


class SickNumberUpdate(BaseModel):
    sick_number: str


# Проставить/изменить номер больничного листа позже. Доступно владельцу или HR.
@router.patch("/vacations/{req_id}/sick-number", response_model=VacationRead)
def set_sick_number(req_id: int, data: SickNumberUpdate,
                    session: Session = Depends(get_session),
                    user: User = Depends(get_current_user)):
    req = session.get(VacationRequest, req_id)
    if req is None:
        raise HTTPException(status_code=404, detail="Request not found")
    if req.kind != LeaveKind.sick:
        raise HTTPException(status_code=400, detail="Номер есть только у больничного")
    if user.role != Role.hr and req.employee_id != user.employee_id:
        raise HTTPException(status_code=403, detail="Not enough permissions")
    if not data.sick_number.strip():
        raise HTTPException(status_code=400, detail="Укажите номер больничного листа")
    req.sick_number = data.sick_number.strip()
    session.add(req)
    session.commit()
    session.refresh(req)
    return _to_read(req, session)


class CalendarMember(BaseModel):
    id: int
    full_name: str
    team: Optional[str] = None
    department: str
    available: Optional[int] = None   # осталось; у не-HR/не-рук. видно только своё
    used: Optional[int] = None        # отгуляно


class TeamCalendar(BaseModel):
    members: list[CalendarMember]
    vacations: list[VacationRead]


# Таймлайн: HR видит всех (с группировкой по команде/отделу), остальные — свою команду.
@router.get("/vacations/calendar", response_model=TeamCalendar)
def team_calendar(session: Session = Depends(get_session), user: User = Depends(get_current_user)):
    me = session.get(Employee, user.employee_id) if user.employee_id else None

    if user.role == Role.hr:
        emps = session.exec(select(Employee)
                            .where(Employee.status == EmploymentStatus.active)
                            .order_by(Employee.department, Employee.full_name)).all()
    elif me and me.team_id is not None:
        emps = session.exec(select(Employee).where(Employee.team_id == me.team_id)
                            .order_by(Employee.full_name)).all()
    else:
        emps = [me] if me else []

    team_names = {t.id: t.name for t in session.exec(select(Team)).all()}
    ids = [e.id for e in emps]
    reqs = []
    if ids:
        reqs = session.exec(select(VacationRequest).where(
            VacationRequest.employee_id.in_(ids),
            VacationRequest.status.in_([
                VacationStatus.approved, VacationStatus.pending_manager, VacationStatus.pending_hr,
            ]),
        )).all()
    is_approver = user.role in (Role.hr, Role.manager)

    def member(e: Employee) -> CalendarMember:
        show = is_approver or e.id == user.employee_id
        bal = _balance(e.id, session) if show else None
        return CalendarMember(
            id=e.id, full_name=e.full_name,
            team=team_names.get(e.team_id) if e.team_id else None,
            department=e.department,
            available=bal.available if bal else None,
            used=bal.used if bal else None,
        )

    return TeamCalendar(
        members=[member(e) for e in emps],
        vacations=[_to_read(r, session) for r in reqs],
    )


class UrgentEmp(BaseModel):
    id: int
    full_name: str
    available: int


class VacStats(BaseModel):
    unused_days: int          # всего не отгуляно дней (сумма доступных)
    on_vacation_now: int      # в отпуске прямо сейчас
    on_sick_now: int          # на больничном прямо сейчас
    pending: int              # заявок на согласовании
    no_14_this_year: int      # не взяли 14 дней подряд в этом году
    urgent: list[UrgentEmp]   # кому срочно (много накоплено + нет 14 дней в этом году)
    no14_ids: list[int]       # id тех, кто без 14 дней (для фильтра по клику)


# HR-метрики по отпускам компании.
@router.get("/vacations/stats", response_model=VacStats)
def vacation_stats(session: Session = Depends(get_session),
                   user: User = Depends(require_role(Role.hr))):
    today = date.today()
    emps = session.exec(select(Employee).where(Employee.status == EmploymentStatus.active)).all()
    all_reqs = session.exec(select(VacationRequest)).all()
    by_emp: dict[int, list[VacationRequest]] = {}
    for r in all_reqs:
        by_emp.setdefault(r.employee_id, []).append(r)

    unused = on_now = on_sick = 0
    urgent: list[UrgentEmp] = []
    no14_ids: list[int] = []
    for e in emps:
        reqs = by_emp.get(e.id, [])
        accrued = _accrued(e.hire_date, today)
        vac = [r for r in reqs if r.kind == LeaveKind.vacation]   # больничные дни не расходуют
        used = sum(_days(r.start_date, r.end_date) for r in vac if r.status == VacationStatus.approved)
        available = max(accrued - used, 0)
        unused += available
        if any(r.status == VacationStatus.approved and r.start_date <= today <= r.end_date for r in vac):
            on_now += 1
        if any(r.kind == LeaveKind.sick and r.status == VacationStatus.approved
               and r.start_date <= today <= r.end_date for r in reqs):
            on_sick += 1
        has14 = any(r.status == VacationStatus.approved and r.start_date.year == today.year
                    and _days(r.start_date, r.end_date) >= MIN_REQUEST_DAYS for r in vac)
        if not has14:
            no14_ids.append(e.id)
            if available >= 28:   # много накоплено и не брал 14 дней — риск
                urgent.append(UrgentEmp(id=e.id, full_name=e.full_name, available=available))

    pending = len([r for r in all_reqs if r.status in
                   (VacationStatus.pending_manager, VacationStatus.pending_hr)])
    urgent.sort(key=lambda u: -u.available)
    return VacStats(unused_days=unused, on_vacation_now=on_now, on_sick_now=on_sick, pending=pending,
                    no_14_this_year=len(no14_ids), urgent=urgent[:20], no14_ids=no14_ids)


# Мои встречи на этой неделе.
@router.get("/meetings/my", response_model=list[MeetingRead])
def my_meetings(session: Session = Depends(get_session), user: User = Depends(get_current_user)):
    if not user.employee_id:
        return []
    return session.exec(select(Meeting)
                        .where(Meeting.employee_id == user.employee_id)
                        .order_by(Meeting.starts_at)).all()


# Встречи конкретного сотрудника: HR — любого, руководитель — свой отдел, сам — себя.
@router.get("/meetings/employee/{employee_id}", response_model=list[MeetingRead])
def employee_meetings(employee_id: int, session: Session = Depends(get_session),
                      user: User = Depends(get_current_user)):
    emp = session.get(Employee, employee_id)
    if emp is None:
        raise HTTPException(status_code=404, detail="Employee not found")
    if user.role == Role.manager:
        me = session.get(Employee, user.employee_id) if user.employee_id else None
        if not me or emp.department != me.department:
            raise HTTPException(status_code=403, detail="Not enough permissions")
    elif user.role == Role.employee and employee_id != user.employee_id:
        raise HTTPException(status_code=403, detail="Not enough permissions")
    return session.exec(select(Meeting)
                        .where(Meeting.employee_id == employee_id)
                        .order_by(Meeting.starts_at)).all()
