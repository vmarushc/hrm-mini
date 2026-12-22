# Mini HRM

Небольшая система учёта сотрудников (HR Management) — пет-проект, проходящий **полный цикл разработки**: от модели данных до автодеплоя на сервер.

Проект демонстрирует: чистую слоёную архитектуру API, тесты, контейнеризацию и CI/CD.

## Стек

| Слой | Технологии |
|------|-----------|
| Backend | Python, FastAPI, SQLModel (ORM) |
| База данных | PostgreSQL (SQLite для локальной разработки/тестов) |
| Frontend | React + Vite |
| Инфраструктура | Docker, docker-compose, nginx |
| CI/CD | GitHub Actions |

## Архитектура

```
Браузер
   │
   ▼
nginx (frontend)  ──/──▶  статика React (SPA)
   │
   └──/api/*──▶  FastAPI (backend)  ──▶  PostgreSQL
```

Фронтенд и API живут на одном origin: nginx отдаёт статику и проксирует `/api/*`
на бэкенд. Поэтому CORS в проде не нужен (в dev то же делает прокси Vite).

## Возможности (API)

Полный CRUD по сотрудникам:

| Метод | Путь | Описание | Код успеха |
|-------|------|----------|-----------|
| POST | `/employees` | создать сотрудника | 201 |
| GET | `/employees` | список сотрудников | 200 |
| GET | `/employees/{id}` | один сотрудник | 200 / 404 |
| PATCH | `/employees/{id}` | частично обновить | 200 / 404 |
| DELETE | `/employees/{id}` | удалить | 204 / 404 |

Интерактивная документация (Swagger UI) доступна на `/docs`.

## Авторизация и роли

Аутентификация по **JWT**: `POST /auth/login` (email+пароль, form-data) возвращает
токен, который клиент шлёт в заголовке `Authorization: Bearer <token>`.
Пароли хранятся как **bcrypt-хеши**. При первом старте создаётся HR-админ из
переменных `ADMIN_EMAIL` / `ADMIN_PASSWORD`.

Три роли и их права:

| Действие | Сотрудник | Руководитель | HR |
|---|---|---|---|
| Войти, `/auth/me` | ✅ | ✅ | ✅ |
| Список/просмотр сотрудников | свой отдел | свой отдел | все |
| Создать сотрудника | ❌ | ❌ | ✅ |
| Редактировать | ❌ | свой отдел | ✅ все |
| Удалить | ❌ | ❌ | ✅ |
| Управление пользователями (`/users`) | ❌ | ❌ | ✅ |

«Свой отдел» определяется по связанной карточке сотрудника (`User.employee_id`).

## Запуск

### Вариант 1 — через Docker (рекомендуется)

Поднимает БД + бэкенд + фронтенд одной командой.

```bash
cp .env.example .env     # при желании поменяйте пароль БД
docker compose up --build
```

- Приложение: http://localhost:8080
- API / Swagger: http://localhost:8000/docs

### Вариант 2 — локально без Docker

Бэкенд (использует SQLite по умолчанию):

```bash
cd backend
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload
```

Фронтенд (в отдельном терминале):

```bash
cd frontend
npm install
npm run dev        # http://localhost:5173
```

## Тесты

```bash
cd backend
pytest
```

Тесты изолированы: используют SQLite в памяти и подмену зависимости БД
(`app.dependency_overrides`), рабочие данные не затрагиваются.

## Структура проекта

```
hrm-mini/
├── backend/
│   ├── app/
│   │   ├── database.py      # engine, сессии, конфиг БД через DATABASE_URL
│   │   ├── models.py        # таблица Employee + схемы Create/Read/Update
│   │   └── main.py          # FastAPI-приложение и эндпоинты
│   ├── tests/               # pytest (conftest с фикстурами + тесты CRUD)
│   ├── Dockerfile
│   └── requirements.txt
├── frontend/
│   ├── src/                 # React-компоненты
│   ├── nginx.conf           # раздача статики + reverse proxy на /api
│   └── Dockerfile           # multi-stage: node build -> nginx
├── docker-compose.yml       # dev-сборка (db + backend + frontend)
├── docker-compose.prod.yml  # прод-оверрайд (frontend:80, restart:always)
└── .github/workflows/ci.yml # CI (тесты) + CD (SSH-деплой на VPS)
```

## Ключевые архитектурные решения

- **Разделение схем и модели БД.** Отдельные `EmployeeCreate` / `EmployeeRead` /
  `EmployeeUpdate` — клиент не навяжет `id`, внутренние поля не утекают наружу.
- **Конфигурация через окружение (12-factor).** Адрес БД читается из
  `DATABASE_URL`; секреты не хранятся в коде.
- **Reverse proxy вместо CORS.** Один origin в dev и prod.
- **Контейнеризация.** Воспроизводимое окружение; `docker compose up` поднимает всё.

## CI/CD

GitHub Actions (`.github/workflows/ci.yml`):

1. **CI** — на каждый push/PR в `main` запускается `pytest`.
2. **CD** — на push в `main` (после успешных тестов), если включён флаг
   `DEPLOY_ENABLED`, пайплайн по SSH заходит на VPS, делает `git pull` и
   пересобирает контейнеры (`docker compose up -d --build`).

Деплой защищён: красные тесты блокируют выкатку, секреты (IP, SSH-ключ)
хранятся в GitHub Secrets.
