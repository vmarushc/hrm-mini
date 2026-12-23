# Mini HRM

HR-система управления сотрудниками — пет-проект, прошедший **полный цикл разработки**:
модель данных → API со слоями и тестами → контейнеризация → CI/CD → деплой на VPS с HTTPS.

Демо-данные — вымышленная IT-компания **NorthByte** (~100 сотрудников, 13 команд).

## Стек

| Слой | Технологии |
|------|-----------|
| Backend | Python, FastAPI, SQLModel (ORM) |
| База данных | PostgreSQL (SQLite для локальной разработки/тестов) |
| Auth | JWT (PyJWT), bcrypt |
| Frontend | React + TypeScript + Vite + react-router |
| Инфраструктура | Docker, docker-compose, nginx, Caddy (авто-HTTPS) |
| CI/CD | GitHub Actions |

## Архитектура

```
Браузер ──HTTPS──▶ Caddy (TLS, Let's Encrypt)
                      │
                      ▼
                 nginx (frontend) ──/──▶ статика React (SPA)
                      │
                      └──/api/*──▶ FastAPI (backend) ──▶ PostgreSQL
```

Фронтенд и API — на одном origin: nginx отдаёт статику и проксирует `/api/*` на бэкенд,
поэтому CORS в проде не нужен. В dev то же делает прокси Vite.

## Роли и права

Аутентификация по JWT; пароли — bcrypt-хеши. При первом старте создаётся HR-админ
из `ADMIN_EMAIL`/`ADMIN_PASSWORD`.

| Действие | Сотрудник | Руководитель | HR / CEO |
|---|---|---|---|
| Своя карточка, `/auth/me` | ✅ | ✅ | ✅ |
| Просмотр сотрудников | только себя | свой отдел | все |
| Создание / удаление | ❌ | ❌ | ✅ |
| Редактирование | ❌ | свой отдел | ✅ все |
| Зарплаты | только свою | только свою | все (скрыты за `***`) |
| Найм, оргструктура, управление пользователями | ❌ | ❌ | ✅ |

## Возможности

- **Сотрудники**: полный CRUD, редактирование прямо в карточке (HR), создание через
  пустую карточку с выпадающими списками (отдел, руководитель, команда) и вводом новых значений.
- **Карточка**: фото (загрузка HR), зарплата (маскируется по роли), грейд, проект,
  контакты — email (`mailto`), телефоны (`tel`), Telegram (`t.me`), прямой руководитель.
- **Оргструктура** (HR): дерево отделов → команд → сотрудников; режимы «по отделам» и
  «по проектам»; drag-and-drop для переноса сотрудника между группами.
- **Найм** (HR): вакансии и воронка кандидатов (отклик → … → нанят); при найме кандидат
  автоматически становится сотрудником.
- **Фильтры**: действующие / бывшие сотрудники.
- **Разделы в разработке**: отпуска, ревью сотрудников.

Интерактивная документация API (Swagger UI) — на `/docs`.

## API (основное)

| Метод | Путь | Описание |
|-------|------|----------|
| POST | `/auth/login` | вход, выдаёт JWT |
| GET | `/auth/me` | текущий пользователь |
| GET/POST | `/employees` | список (фильтр `?status=`) / создать (HR) |
| GET/PATCH/DELETE | `/employees/{id}` | карточка / изменить / удалить |
| POST | `/employees/{id}/photo` | загрузка фото (HR) |
| GET | `/teams`, `/teams/{id}` | команды и их состав |
| POST/GET | `/vacancies` | вакансии (HR) |
| POST/GET | `/candidates` | кандидаты; `PATCH /candidates/{id}/stage` — этап |
| POST/GET | `/users` | управление пользователями (HR) |

## Запуск

### Docker (рекомендуется)

```bash
cp .env.example .env         # задайте секреты
docker compose up --build
docker compose exec backend python -m app.seed   # демо-данные NorthByte
```
- Приложение: http://localhost:8080
- API / Swagger: http://localhost:8000/docs
- Демо-логины: `ceo@northbyte.io` (HR/CEO), пароль у всех учёток — `Password123!`

### Локально без Docker

```bash
cd backend
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload        # SQLite по умолчанию

cd ../frontend && npm install && npm run dev   # http://localhost:5173
```

## Тесты

```bash
cd backend && pytest          # 43 теста
```
Изолированы: SQLite в памяти + подмена зависимости БД (`app.dependency_overrides`).
Фронтенд-тесты (Vitest + RTL) — в планах.

## Структура

```
hrm-mini/
├── backend/
│   ├── app/
│   │   ├── main.py            # приложение, CRUD сотрудников, загрузка фото
│   │   ├── models.py          # таблицы и схемы (Employee, Team, User, Vacancy, Candidate)
│   │   ├── auth.py            # логин, get_current_user, require_role
│   │   ├── security.py        # bcrypt + JWT
│   │   ├── users.py / teams.py / recruitment.py   # роутеры по доменам
│   │   ├── config.py          # настройки из окружения
│   │   ├── database.py        # engine, сессии
│   │   └── seed.py            # демо-данные NorthByte
│   └── tests/                 # pytest
├── frontend/                  # React + TypeScript + react-router
│   ├── src/
│   │   ├── App.tsx            # роутер + guard авторизации
│   │   ├── DataContext.tsx    # единый источник данных (me, сотрудники, команды)
│   │   ├── Layout.tsx         # шапка + вкладки + Outlet
│   │   ├── pages.tsx          # страницы (profile/people/employee/org/…)
│   │   ├── api.ts, types.ts   # типизированный API-слой и модели
│   │   └── *.tsx              # компоненты (EmployeeCard, OrgTree, PeopleTable…)
│   ├── nginx.conf             # статика (+ SPA-fallback) + reverse proxy /api
│   └── Dockerfile             # multi-stage: node build -> nginx
├── docker-compose.yml         # db + backend + frontend
├── docker-compose.override.yml# dev-порты (только локально)
├── docker-compose.prod.yml    # прод: Caddy (HTTPS), restart:always
├── Caddyfile                  # авто-TLS для SITE_ADDRESS
└── .github/workflows/ci.yml   # CI (pytest) + CD (SSH-деплой на VPS)
```

## CI/CD и деплой

- **CI** — на каждый push/PR в `main` прогоняется `pytest`.
- **CD** — на push в `main` (после зелёных тестов, при `DEPLOY_ENABLED=true`) пайплайн по SSH
  заходит на VPS, делает `git pull` и пересобирает контейнеры.
- **HTTPS** — Caddy автоматически получает и продлевает сертификат Let's Encrypt для домена
  из `SITE_ADDRESS` (без своего домена подойдёт «домен из IP» через sslip.io).
- **Миграции** — схема БД управляется Alembic. При старте контейнера применяется
  `alembic upgrade head` (скрипт `app/migrate.py` сам выбирает upgrade/stamp). Менять схему —
  новой миграцией, а не пересевом; `seed.py` только наполняет данные (без дропа таблиц).

## Ключевые архитектурные решения

- Разделение API-схем и модели БД (`EmployeeCreate`/`Read`/`Update`) — защита ввода, нет утечки полей.
- Маскирование зарплаты на уровне API, а не только в UI.
- Конфигурация и секреты — из окружения (12-factor); `.env` вне git.
- Reverse proxy вместо CORS; БД не публикуется в интернет (доступ через SSH-туннель).
- Деплой только после зелёных тестов.
