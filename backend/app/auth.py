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

# oauth2_scheme — "как доставать токен из запроса". Ищет заголовок
# Authorization: Bearer <token>. tokenUrl указывает, где получать токен
# (используется в Swagger-кнопке Authorize).
oauth2_scheme = OAuth2PasswordBearer(tokenUrl="auth/login")


# Формат ответа логина: клиент сохранит access_token и будет слать его обратно.
class Token(BaseModel):
    access_token: str
    token_type: str = "bearer"


# ── Логин ─────────────────────────────────────────────────────────────────
# OAuth2PasswordRequestForm читает поля username/password из form-data
# (стандарт OAuth2). username у нас = email.
@router.post("/login", response_model=Token)
def login(
    form_data: OAuth2PasswordRequestForm = Depends(),
    session: Session = Depends(get_session),
):
    user = session.exec(select(User).where(User.email == form_data.username)).first()
    # Одно и то же сообщение и при неверном email, и при неверном пароле —
    # чтобы не подсказывать атакующему, какой email существует.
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
        payload = decode_access_token(token)      # проверит подпись и срок
        user_id = int(payload["sub"])
    except (jwt.PyJWTError, KeyError, ValueError):
        raise credentials_exception
    user = session.get(User, user_id)
    if user is None:
        raise credentials_exception
    return user


# ── Зависимость-фабрика: проверка роли ──────────────────────────────────────
# Использование в эндпоинте: user: User = Depends(require_role(Role.hr))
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
