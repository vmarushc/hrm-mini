"""Эндпоинты оргструктуры: команды и их состав. Доступно всем авторизованным."""

from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlmodel import Session, select

from .database import get_session
from .models import Team, TeamRead, Employee, EmployeeRead, User
from .auth import get_current_user


router = APIRouter(prefix="/teams", tags=["teams"])


# Детальный ответ: команда + её лид + состав.
class TeamDetail(BaseModel):
    id: int
    name: str
    department: str
    lead: Optional[EmployeeRead] = None
    members: list[EmployeeRead] = []


@router.get("", response_model=list[TeamRead])
def list_teams(
    session: Session = Depends(get_session),
    _: User = Depends(get_current_user),
):
    return session.exec(select(Team)).all()


@router.get("/{team_id}", response_model=TeamDetail)
def get_team(
    team_id: int,
    session: Session = Depends(get_session),
    _: User = Depends(get_current_user),
):
    team = session.get(Team, team_id)
    if team is None:
        raise HTTPException(status_code=404, detail="Team not found")
    members = session.exec(select(Employee).where(Employee.team_id == team_id)).all()
    lead = session.get(Employee, team.lead_id) if team.lead_id else None
    return TeamDetail(
        id=team.id, name=team.name, department=team.department,
        lead=lead, members=members,
    )
