"""Найм (recruitment): вакансии и кандидаты. Только роль HR."""

from datetime import date
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from sqlmodel import Session, select

from .database import get_session
from .models import (
    Vacancy, VacancyCreate, VacancyRead, VacancyStatus,
    Candidate, CandidateCreate, CandidateRead, CandidateStage, CandidateStageUpdate,
    Employee, EmploymentStatus, Team, User, Role,
)
from .auth import require_role


router = APIRouter(tags=["recruitment"])


# ── Вакансии ────────────────────────────────────────────────────────────────
@router.post("/vacancies", response_model=VacancyRead, status_code=201)
def create_vacancy(
    data: VacancyCreate,
    session: Session = Depends(get_session),
    _: User = Depends(require_role(Role.hr)),
):
    vacancy = Vacancy.model_validate(data)
    session.add(vacancy)
    session.commit()
    session.refresh(vacancy)
    return vacancy


@router.get("/vacancies", response_model=list[VacancyRead])
def list_vacancies(
    session: Session = Depends(get_session),
    _: User = Depends(require_role(Role.hr)),
):
    return session.exec(select(Vacancy)).all()


@router.post("/vacancies/{vacancy_id}/close", response_model=VacancyRead)
def close_vacancy(
    vacancy_id: int,
    session: Session = Depends(get_session),
    _: User = Depends(require_role(Role.hr)),
):
    vacancy = session.get(Vacancy, vacancy_id)
    if vacancy is None:
        raise HTTPException(status_code=404, detail="Vacancy not found")
    vacancy.status = VacancyStatus.closed
    session.add(vacancy)
    session.commit()
    session.refresh(vacancy)
    return vacancy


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


# Перевод кандидата по этапам воронки.
# Если новый этап = hired -> создаём из кандидата сотрудника (замыкаем цикл).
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
        department=vacancy.department if vacancy else "Unknown",
        team_id=vacancy.team_id if vacancy else None,
        manager_id=team.lead_id if team else None,  # руководитель = лид команды
        hire_date=date.today(),
        status=EmploymentStatus.active,
    )
    session.add(employee)
    # commit произойдёт у вызывающего вместе со сменой этапа.
