"""Найм (recruitment): вакансии и кандидаты. Только роль HR."""

from datetime import date
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from sqlmodel import Session, select

from .database import get_session
from .models import (
    Vacancy, VacancyCreate, VacancyRead, VacancyStatus, VacancyStageUpdate, VacancyAssigneeUpdate,
    Candidate, CandidateCreate, CandidateRead, CandidateStage, CandidateStageUpdate,
    Employee, EmploymentStatus, Team, User, Role,
)
from .auth import require_role, get_current_user


router = APIRouter(tags=["recruitment"])


def _to_vac_read(v: Vacancy, session: Session) -> VacancyRead:
    team = session.get(Team, v.team_id) if v.team_id else None
    assignee = session.get(Employee, v.assignee_id) if v.assignee_id else None
    return VacancyRead(
        id=v.id, title=v.title, department=v.department, team_id=v.team_id,
        project=v.project, grade=v.grade, headcount=v.headcount, status=v.status, stage=v.stage,
        opened_at=v.opened_at, opened_by=v.opened_by, team_name=team.name if team else None,
        assignee_id=v.assignee_id, assignee_name=assignee.full_name if assignee else None,
    )


# Команды, которыми руководит данный сотрудник (он — лид).
def _led_team_ids(emp_id: Optional[int], session: Session) -> set[int]:
    if not emp_id:
        return set()
    teams = session.exec(select(Team).where(Team.lead_id == emp_id)).all()
    return {t.id for t in teams}


# ── Вакансии ────────────────────────────────────────────────────────────────
# Создавать вакансии может HR (любые) и руководитель (по своему отделу/команде).
@router.post("/vacancies", response_model=VacancyRead, status_code=201)
def create_vacancy(
    data: VacancyCreate,
    session: Session = Depends(get_session),
    user: User = Depends(get_current_user),
):
    if user.role not in (Role.hr, Role.manager):
        raise HTTPException(status_code=403, detail="Недостаточно прав")

    department, team_id = data.department, data.team_id
    if user.role == Role.manager:
        # Руководитель открывает вакансию только в своём отделе/команде.
        me = session.get(Employee, user.employee_id) if user.employee_id else None
        if me is None:
            raise HTTPException(status_code=400, detail="Нет карточки сотрудника")
        department = me.department
        led = _led_team_ids(user.employee_id, session)
        team_id = data.team_id if data.team_id in led else (me.team_id if me.team_id in led else None)

    # Одно место = одна заявка (карточка). headcount>1 → создаём несколько заявок по 1 месту.
    count = max(1, data.headcount or 1)
    first: Vacancy | None = None
    for _ in range(count):
        v = Vacancy(title=data.title, department=department, team_id=team_id,
                    project=data.project, grade=data.grade, headcount=1,
                    opened_by=user.employee_id)
        session.add(v)
        first = first or v
    session.commit()
    session.refresh(first)
    return _to_vac_read(first, session)


# HR видит все вакансии; руководитель — только свои (им открытые или по своим командам).
@router.get("/vacancies", response_model=list[VacancyRead])
def list_vacancies(
    mine: bool = False,
    session: Session = Depends(get_session),
    user: User = Depends(get_current_user),
):
    if user.role not in (Role.hr, Role.manager):
        raise HTTPException(status_code=403, detail="Недостаточно прав")
    vacs = session.exec(select(Vacancy)).all()
    if user.role == Role.manager or mine:
        led = _led_team_ids(user.employee_id, session)
        vacs = [v for v in vacs if v.opened_by == user.employee_id or (v.team_id in led)]
    return [_to_vac_read(v, session) for v in vacs]


# Смена стадии вакансии в воронке (канбан). HR или открывший руководитель.
@router.patch("/vacancies/{vacancy_id}/stage", response_model=VacancyRead)
def set_vacancy_stage(
    vacancy_id: int,
    data: VacancyStageUpdate,
    session: Session = Depends(get_session),
    user: User = Depends(get_current_user),
):
    vacancy = session.get(Vacancy, vacancy_id)
    if vacancy is None:
        raise HTTPException(status_code=404, detail="Vacancy not found")
    if user.role == Role.manager:
        led = _led_team_ids(user.employee_id, session)
        if vacancy.opened_by != user.employee_id and vacancy.team_id not in led:
            raise HTTPException(status_code=403, detail="Недостаточно прав")
    elif user.role != Role.hr:
        raise HTTPException(status_code=403, detail="Недостаточно прав")
    vacancy.stage = data.stage
    session.add(vacancy)
    session.commit()
    session.refresh(vacancy)
    return _to_vac_read(vacancy, session)


# Список HR-специалистов (для закрепления вакансий). Только HR.
@router.get("/hr-specialists")
def hr_specialists(
    session: Session = Depends(get_session),
    _: User = Depends(require_role(Role.hr)),
):
    users = session.exec(select(User).where(User.role == Role.hr, User.employee_id.is_not(None))).all()
    out = []
    for u in users:
        emp = session.get(Employee, u.employee_id)
        if emp and emp.status == EmploymentStatus.active:
            out.append({"id": emp.id, "full_name": emp.full_name})
    out.sort(key=lambda x: x["full_name"])
    return out


# Закрепить вакансию за HR-специалистом (или снять). Только HR.
@router.patch("/vacancies/{vacancy_id}/assignee", response_model=VacancyRead)
def set_vacancy_assignee(
    vacancy_id: int,
    data: VacancyAssigneeUpdate,
    session: Session = Depends(get_session),
    _: User = Depends(require_role(Role.hr)),
):
    vacancy = session.get(Vacancy, vacancy_id)
    if vacancy is None:
        raise HTTPException(status_code=404, detail="Vacancy not found")
    vacancy.assignee_id = data.assignee_id
    session.add(vacancy)
    session.commit()
    session.refresh(vacancy)
    return _to_vac_read(vacancy, session)


@router.post("/vacancies/{vacancy_id}/close", response_model=VacancyRead)
def close_vacancy(
    vacancy_id: int,
    session: Session = Depends(get_session),
    user: User = Depends(get_current_user),
):
    vacancy = session.get(Vacancy, vacancy_id)
    if vacancy is None:
        raise HTTPException(status_code=404, detail="Vacancy not found")
    # HR закрывает любую; руководитель — только свою.
    if user.role == Role.manager:
        led = _led_team_ids(user.employee_id, session)
        if vacancy.opened_by != user.employee_id and vacancy.team_id not in led:
            raise HTTPException(status_code=403, detail="Недостаточно прав")
    elif user.role != Role.hr:
        raise HTTPException(status_code=403, detail="Недостаточно прав")
    vacancy.status = VacancyStatus.closed
    session.add(vacancy)
    session.commit()
    session.refresh(vacancy)
    return _to_vac_read(vacancy, session)


# ── Кандидаты ───────────────────────────────────────────────────────────────
@router.post("/candidates", response_model=CandidateRead, status_code=201)
def create_candidate(
    data: CandidateCreate,
    session: Session = Depends(get_session),
    _: User = Depends(require_role(Role.hr)),
):
    candidate = Candidate.model_validate(data)
    session.add(candidate)
    session.commit()
    session.refresh(candidate)
    return candidate


# Список кандидатов. Необязательный фильтр по вакансии (?vacancy_id=...).
@router.get("/candidates", response_model=list[CandidateRead])
def list_candidates(
    vacancy_id: Optional[int] = None,
    session: Session = Depends(get_session),
    _: User = Depends(require_role(Role.hr)),
):
    query = select(Candidate)
    if vacancy_id is not None:
        query = query.where(Candidate.vacancy_id == vacancy_id)
    return session.exec(query).all()


# Перевод кандидата по этапам воронки; переход в hired создаёт сотрудника.
@router.patch("/candidates/{candidate_id}/stage", response_model=CandidateRead)
def move_candidate_stage(
    candidate_id: int,
    data: CandidateStageUpdate,
    session: Session = Depends(get_session),
    _: User = Depends(require_role(Role.hr)),
):
    candidate = session.get(Candidate, candidate_id)
    if candidate is None:
        raise HTTPException(status_code=404, detail="Candidate not found")

    # Переход в hired с другого этапа -> создаём сотрудника один раз.
    if data.stage == CandidateStage.hired and candidate.stage != CandidateStage.hired:
        _hire_candidate(candidate, session)

    candidate.stage = data.stage
    session.add(candidate)
    session.commit()
    session.refresh(candidate)
    return candidate


# Создание Employee из нанятого кандидата.
def _hire_candidate(candidate: Candidate, session: Session) -> None:
    vacancy = session.get(Vacancy, candidate.vacancy_id) if candidate.vacancy_id else None
    team = session.get(Team, vacancy.team_id) if (vacancy and vacancy.team_id) else None
    employee = Employee(
        full_name=candidate.full_name,
        email=candidate.email,
        position=vacancy.title if vacancy else "New Hire",
        department=(vacancy.department or "Unknown") if vacancy else "Unknown",
        team_id=vacancy.team_id if vacancy else None,
        project=vacancy.project if vacancy else None,
        manager_id=team.lead_id if team else None,  # руководитель = лид команды
        hire_date=date.today(),
        status=EmploymentStatus.active,
    )
    session.add(employee)
    # commit произойдёт у вызывающего вместе со сменой этапа.
