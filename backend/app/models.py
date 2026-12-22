import enum
from datetime import date
from typing import Optional

from sqlmodel import SQLModel, Field


# ──────────────────────────────────────────────────────────────────────────
# ИДЕЯ: разделяем "форму данных" по направлениям движения.
#   - в базе хранится ОДНА таблица (Employee),
#   - но наружу (API) мы принимаем и отдаём РАЗНЫЕ наборы полей.
# Общие поля выносим в базовый класс, чтобы не дублировать их.
# ──────────────────────────────────────────────────────────────────────────


# EmploymentStatus — статус занятости сотрудника.
class EmploymentStatus(str, enum.Enum):
    active = "active"            # работает
    terminated = "terminated"   # уволен


# EmployeeBase — общие поля сотрудника (наследуются Create/Read).
# team_id/manager_id — ссылки на оргструктуру (FK объявлены здесь, работают
# в таблице Employee; в схемах Create/Read это просто optional-поля).
class EmployeeBase(SQLModel):
    full_name: str          # ФИО
    email: str              # почта
    position: str           # должность
    department: str         # отдел
    team_id: Optional[int] = Field(default=None, foreign_key="team.id")       # команда
    manager_id: Optional[int] = Field(default=None, foreign_key="employee.id")  # руководитель (self-ref)
    hire_date: Optional[date] = None   # дата найма
    grade: Optional[str] = None        # грейд: Junior/Middle/Senior/Lead/...


# Employee — ЕДИНСТВЕННЫЙ класс-таблица (table=True) => реально хранится в БД.
class Employee(EmployeeBase, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    status: EmploymentStatus = Field(default=EmploymentStatus.active)


# EmployeeCreate — то, что КЛИЕНТ присылает в POST /employees.
# Здесь НЕТ id: клиент не должен его задавать, id выдаёт база.
# Полей ровно столько, сколько в EmployeeBase => все обязательны при создании.
class EmployeeCreate(EmployeeBase):
    pass


# EmployeeRead — то, что мы ОТДАЁМ наружу в ответах.
# Здесь id ЕСТЬ и он обязателен (у сохранённой записи он всегда есть).
# Если завтра в таблицу добавим внутреннее поле (например, salary),
# оно НЕ попадёт в ответ, пока мы явно не добавим его сюда.
class EmployeeRead(EmployeeBase):
    id: int
    status: EmploymentStatus


# EmployeeUpdate — то, что присылают в PATCH /employees/{id}.
# Все поля Optional со значением None по умолчанию: клиент присылает
# только те поля, которые хочет изменить, остальные остаются как были.
class EmployeeUpdate(SQLModel):
    full_name: Optional[str] = None
    email: Optional[str] = None
    position: Optional[str] = None
    department: Optional[str] = None
    team_id: Optional[int] = None
    manager_id: Optional[int] = None
    hire_date: Optional[date] = None
    grade: Optional[str] = None
    status: Optional[EmploymentStatus] = None


# ──────────────────────────────────────────────────────────────────────────
# Команды (оргструктура)
# ──────────────────────────────────────────────────────────────────────────

class TeamBase(SQLModel):
    name: str               # "Platform", "Payments", ...
    department: str         # "Engineering", "HR", ...
    # id тим-лида. Без FK-ограничения, чтобы не создавать цикл Team<->Employee;
    # целостность контролируем в коде/сиде.
    lead_id: Optional[int] = None


class Team(TeamBase, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    name: str = Field(unique=True, index=True)


class TeamCreate(TeamBase):
    pass


class TeamRead(TeamBase):
    id: int


# ──────────────────────────────────────────────────────────────────────────
# Пользователи и роли (аутентификация/авторизация)
# ──────────────────────────────────────────────────────────────────────────

# Role — фиксированный набор ролей. str + Enum => в JSON это обычная строка
# ("hr"), а в коде — типобезопасное перечисление Role.hr.
class Role(str, enum.Enum):
    employee = "employee"
    manager = "manager"
    hr = "hr"


# User — учётная запись для входа. Отдельно от Employee (разделение
# "доступа" и "анкеты сотрудника"). Связь с карточкой — через employee_id.
class User(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    email: str = Field(unique=True, index=True)     # логин, уникальный
    password_hash: str                              # ТОЛЬКО хеш, не сам пароль
    role: Role = Field(default=Role.employee)
    # Ссылка на запись сотрудника (для охвата "свой отдел"). Может быть пустой
    # (например, у чистого HR-администратора без карточки сотрудника).
    employee_id: Optional[int] = Field(default=None, foreign_key="employee.id")


# UserCreate — что присылают при создании пользователя (внутри: пароль в открытом
# виде — мы его тут же захешируем и в базу положим хеш, а не пароль).
class UserCreate(SQLModel):
    email: str
    password: str
    role: Role = Role.employee
    employee_id: Optional[int] = None


# UserRead — что отдаём наружу. Обрати внимание: password_hash ОТСУТСТВУЕТ.
class UserRead(SQLModel):
    id: int
    email: str
    role: Role
    employee_id: Optional[int] = None


# ──────────────────────────────────────────────────────────────────────────
# Найм (recruitment / ATS)
# ──────────────────────────────────────────────────────────────────────────

class VacancyStatus(str, enum.Enum):
    open = "open"       # идёт набор
    closed = "closed"   # закрыта


# Этапы воронки кандидата.
class CandidateStage(str, enum.Enum):
    applied = "applied"        # откликнулся
    screening = "screening"    # первичный отбор
    interview = "interview"    # интервью
    offer = "offer"            # сделан оффер
    hired = "hired"            # нанят (станет сотрудником)
    rejected = "rejected"      # отказ


class VacancyBase(SQLModel):
    title: str                         # "Senior Backend Engineer"
    department: str                    # отдел
    team_id: Optional[int] = Field(default=None, foreign_key="team.id")


class Vacancy(VacancyBase, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    status: VacancyStatus = Field(default=VacancyStatus.open)
    opened_at: date = Field(default_factory=date.today)


class VacancyCreate(VacancyBase):
    pass


class VacancyRead(VacancyBase):
    id: int
    status: VacancyStatus
    opened_at: date


class CandidateBase(SQLModel):
    full_name: str
    email: str
    vacancy_id: Optional[int] = Field(default=None, foreign_key="vacancy.id")
    notes: Optional[str] = None


class Candidate(CandidateBase, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    stage: CandidateStage = Field(default=CandidateStage.applied)
    created_at: date = Field(default_factory=date.today)


class CandidateCreate(CandidateBase):
    pass


class CandidateRead(CandidateBase):
    id: int
    stage: CandidateStage
    created_at: date


# Для смены этапа кандидата (PATCH).
class CandidateStageUpdate(SQLModel):
    stage: CandidateStage
