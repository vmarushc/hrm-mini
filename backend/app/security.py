"""Утилиты безопасности: хеширование паролей и работа с JWT."""

from datetime import datetime, timedelta, timezone

import bcrypt
import jwt

from .config import SECRET_KEY, JWT_ALGORITHM, ACCESS_TOKEN_EXPIRE_MINUTES


# ── Пароли ──────────────────────────────────────────────────────────────────
# bcrypt генерирует случайную "соль" и встраивает её в сам хеш, поэтому
# два одинаковых пароля дают разные хеши — защита от радужных таблиц.
def hash_password(password: str) -> str:
    return bcrypt.hashpw(password.encode(), bcrypt.gensalt()).decode()


def verify_password(password: str, password_hash: str) -> bool:
    # checkpw сам достанет соль из хеша и сравнит — безопасно, без утечки времени.
    return bcrypt.checkpw(password.encode(), password_hash.encode())


# ── JWT ─────────────────────────────────────────────────────────────────────
# Токен = base64(заголовок).base64(данные).подпись. Данные (payload) видны всем,
# но ПОДПИСЬ сделана нашим SECRET_KEY — подделать payload без ключа нельзя.
# Поэтому в токен кладём только несекретное: id пользователя, роль, срок.
def create_access_token(user_id: int, role: str) -> str:
    expire = datetime.now(timezone.utc) + timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES)
    payload = {
        "sub": str(user_id),   # subject — кто это (id). В JWT sub должен быть строкой.
        "role": role,          # кладём роль, чтобы не ходить в БД на каждую проверку
        "exp": expire,         # expiration — после этого времени токен невалиден
    }
    return jwt.encode(payload, SECRET_KEY, algorithm=JWT_ALGORITHM)


def decode_access_token(token: str) -> dict:
    # Бросит исключение, если подпись неверна или срок истёк — вызывающий это ловит.
    return jwt.decode(token, SECRET_KEY, algorithms=[JWT_ALGORITHM])
