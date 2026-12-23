"""Утилиты безопасности: хеширование паролей и работа с JWT."""

from datetime import datetime, timedelta, timezone

import bcrypt
import jwt

from .config import settings


# bcrypt работает максимум с 72 байтами пароля — обрезаем, чтобы не падать на длинных.
def _to_bytes(password: str) -> bytes:
    return password.encode("utf-8")[:72]


def hash_password(password: str) -> str:
    return bcrypt.hashpw(_to_bytes(password), bcrypt.gensalt()).decode()


def verify_password(password: str, password_hash: str) -> bool:
    return bcrypt.checkpw(_to_bytes(password), password_hash.encode())


# Payload подписан secret_key, поэтому кладём в токен только несекретное.
def create_access_token(user_id: int, role: str) -> str:
    expire = datetime.now(timezone.utc) + timedelta(minutes=settings.access_token_expire_minutes)
    payload = {
        "sub": str(user_id),   # в JWT sub должен быть строкой
        "role": role,          # роль в токене, чтобы не ходить в БД на каждую проверку
        "exp": expire,
    }
    return jwt.encode(payload, settings.secret_key, algorithm=settings.jwt_algorithm)


def decode_access_token(token: str) -> dict:
    # Бросает исключение при неверной подписи или истёкшем сроке.
    return jwt.decode(token, settings.secret_key, algorithms=[settings.jwt_algorithm])
