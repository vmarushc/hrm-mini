"""Управление пользователями. Доступно только роли HR."""

from fastapi import APIRouter, Depends, HTTPException, status
from sqlmodel import Session, select

from .database import get_session
from .models import User, UserCreate, UserRead, Role
from .security import hash_password
from .auth import require_role


router = APIRouter(prefix="/users", tags=["users"])


# СОЗДАТЬ пользователя. Пароль приходит в открытом виде — сразу хешируем.
@router.post("", response_model=UserRead, status_code=201)
def create_user(
    data: UserCreate,
    session: Session = Depends(get_session),
    _: User = Depends(require_role(Role.hr)),
):
    # Email — логин, он уникален. Дубликат -> 409 Conflict.
    if session.exec(select(User).where(User.email == data.email)).first():
        raise HTTPException(status_code=status.HTTP_409_CONFLICT,
                            detail="Email already registered")
    user = User(
        email=data.email,
        password_hash=hash_password(data.password),
        role=data.role,
        employee_id=data.employee_id,
    )
    session.add(user)
    session.commit()
    session.refresh(user)
    return user


# СПИСОК пользователей.
@router.get("", response_model=list[UserRead])
def list_users(
    session: Session = Depends(get_session),
    _: User = Depends(require_role(Role.hr)),
):
    return session.exec(select(User)).all()
