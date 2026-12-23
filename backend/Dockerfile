FROM python:3.12-slim

WORKDIR /app

# Слой зависимостей (кэшируется, пока requirements не менялся).
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Код приложения и миграции.
COPY app ./app
COPY alembic ./alembic
COPY alembic.ini .

# Непривилегированный пользователь + каталог для загрузок с нужными правами.
RUN useradd -m -u 1000 appuser \
    && mkdir -p /app/uploads \
    && chown -R appuser:appuser /app
USER appuser

EXPOSE 8000

# Перед стартом применяем миграции (app.migrate сам выберет upgrade/stamp).
CMD ["sh", "-c", "python -m app.migrate && uvicorn app.main:app --host 0.0.0.0 --port 8000"]
