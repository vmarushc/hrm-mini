"""Аутентификация (логин, выдача токена) и зависимости авторизации."""

import jwt
from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.security import OAuth2PasswordBearer, OAuth2PasswordRequestForm
from pydantic import BaseModel
from sqlmodel import Session, select

from .database import get_session
from .models import User, UserRead, Role
from .security import verify_password, create_access_token, decode_access_token


router = APIRouter(prefix="/auth", tags=["auth"])

oauth2_scheme = OAuth2PasswordBearer(tokenUrl="auth/login")


class Token(BaseModel):
    access_token: str
    token_type: str = "bearer"


# ── Логин ─────────────────────────────────────────────────────────────────
# username в form-data = email.
@router.post("/login", response_model=Token)
def login(
    form_data: OAuth2PasswordRequestForm = Depends(),
    session: Session = Depends(get_session),
):
    # Нормализуем email: без учёта регистра и крайних пробелов.
    email = form_data.username.strip().lower()
    user = session.exec(select(User).where(User.email == email)).first()
    # Одинаковое сообщение при неверном email и пароле — чтобы не раскрывать,
    # какие email существуют.
    if user is None or not verify_password(form_data.password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect email or password",
            headers={"WWW-Authenticate": "Bearer"},
        )
    token = create_access_token(user.id, user.role.value)
    return Token(access_token=token)


# ── Зависимость: текущий пользователь из токена ─────────────────────────────
def get_current_user(
    token: str = Depends(oauth2_scheme),
    session: Session = Depends(get_session),
) -> User:
    credentials_exception = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Could not validate credentials",
        headers={"WWW-Authenticate": "Bearer"},
    )
    try:
        payload = decode_access_token(token)
        user_id = int(payload["sub"])
    except (jwt.PyJWTError, KeyError, ValueError):
        raise credentials_exception
    user = session.get(User, user_id)
    if user is None:
        raise credentials_exception
    return user


# ── Зависимость-фабрика: проверка роли ──────────────────────────────────────
def require_role(*roles: Role):
    def checker(user: User = Depends(get_current_user)) -> User:
        if user.role not in roles:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Not enough permissions",
            )
        return user
    return checker


# ── Кто я ───────────────────────────────────────────────────────────────────
@router.get("/me", response_model=UserRead)
def read_me(user: User = Depends(get_current_user)):
    return user
