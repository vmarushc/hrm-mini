from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Типизированный конфиг из переменных окружения (и .env, если есть)."""

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    # Значения по умолчанию — только для локальной разработки.
    secret_key: str = "dev-insecure-secret-change-me"
    jwt_algorithm: str = "HS256"
    access_token_expire_minutes: int = 60

    # Первый HR-админ (бутстрап при пустой базе).
    admin_email: str = "admin@hrm.local"
    admin_password: str = "admin12345"

    # Разрешённые источники для CORS (в проде доступ через reverse-proxy,
    # нужно в основном для локального Vite dev-сервера).
    cors_origins: list[str] = ["http://localhost:5173"]


settings = Settings()
