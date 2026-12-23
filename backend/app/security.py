"""Утилиты безопасности: хеширование паролей и работа с JWT."""

from datetime import datetime, timedelta, timezone

import bcrypt
import jwt

from .config import SECRET_KEY, JWT_ALGORITHM, ACCESS_TOKEN_EXPIRE_MINUTES


# ── Пароли ──────────────────────────────────────────────────────────────────
def hash_password(password: str) -> str:
    return bcrypt.hashpw(password.encode(), bcrypt.gensalt()).decode()


def verify_password(password: str, password_hash: str) -> bool:
    return bcrypt.checkpw(password.encode(), password_hash.encode())


# ── JWT ─────────────────────────────────────────────────────────────────────
# Payload подписан SECRET_KEY, поэтому кладём в токен только несекретное.
def create_access_token(user_id: int, role: str) -> str:
    expire = datetime.now(timezone.utc) + timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES)
    payload = {
        "sub": str(user_id),   # в JWT sub должен быть строкой
        "role": role,          # роль в токене, чтобы не ходить в БД на каждую проверку
        "exp": expire,
    }
    return jwt.encode(payload, SECRET_KEY, algorithm=JWT_ALGORITHM)


def decode_access_token(token: str) -> dict:
    # Бросает исключение при неверной подписи или истёкшем сроке.
    return jwt.decode(token, SECRET_KEY, algorithms=[JWT_ALGORITHM])
