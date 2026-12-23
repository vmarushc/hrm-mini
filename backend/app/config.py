import os

# Настройки из окружения. Значения по умолчанию — только для локальной разработки;
# в проде SECRET_KEY и пароль админа задаются через .env/секреты.

# Ключ подписи JWT. Критический секрет.
SECRET_KEY = os.getenv("SECRET_KEY", "dev-insecure-secret-change-me")

JWT_ALGORITHM = "HS256"

ACCESS_TOKEN_EXPIRE_MINUTES = int(os.getenv("ACCESS_TOKEN_EXPIRE_MINUTES", "60"))

# Креды первого HR-админа для бутстрапа.
ADMIN_EMAIL = os.getenv("ADMIN_EMAIL", "admin@hrm.local")
ADMIN_PASSWORD = os.getenv("ADMIN_PASSWORD", "admin12345")
