import enum
from datetime import date, datetime
from typing import Optional

from pydantic import NaiveDatetime
from sqlmodel import SQLModel, Field


# Одна таблица Employee в БД; схемы Create/Read/Update задают разные наборы
# полей для входа и выхода API. Общие поля вынесены в EmployeeBase.


class EmploymentStatus(str, enum.Enum):
    active = "active"
    terminated = "terminated"


# Общие поля сотрудника. FK объявлены здесь, но работают в таблице Employee.
class EmployeeBase(SQLModel):
    full_name: str
    email: str
    position: str
    department: str
    team_id: Optional[int] = Field(default=None, foreign_key="team.id")
    manager_id: Optional[int] = Field(default=None, foreign_key="employee.id")  # self-ref
    hire_date: Optional[date] = None
    grade: Optional[str] = None
    salary: Optional[int] = None       # зарплата; наружу маскируется по роли (см. main.py)
    photo_url: Optional[str] = None    # ссылка на загруженное фото
    work_phone: Optional[str] = None       # рабочий телефон
    personal_phone: Optional[str] = None   # личный телефон
    messenger: Optional[str] = None        # контакт в мессенджере (напр. @telegram)
    project: Optional[str] = None          # проект/бизнес-юнит
    desk: Optional[str] = None             # номер рабочего стола
    equipment: Optional[str] = None        # оборудование (через запятую)


# Единственный класс-таблица (table=True).
class Employee(EmployeeBase, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    status: EmploymentStatus = Field(default=EmploymentStatus.active)
    terminated_at: Optional[date] = None   # дата увольнения (для бывших сотрудников)


# Тело POST /employees: без id (его выдаёт база), все поля обязательны.
class EmployeeCreate(EmployeeBase):
    pass


# Ответ API: только перечисленные поля попадают наружу.
class EmployeeRead(EmployeeBase):
    id: int
    status: EmploymentStatus
    terminated_at: Optional[date] = None
    manager_name: Optional[str] = None     # имя прямого руководителя (вычисляется)
    current_status: Optional[str] = None   # "В отпуске до…" / "На встрече до…" (вычисляется)


# Тело PATCH /employees/{id}: присылаются только изменяемые поля.
class EmployeeUpdate(SQLModel):
    full_name: Optional[str] = None
    email: Optional[str] = None
    position: Optional[str] = None
    department: Optional[str] = None
    team_id: Optional[int] = None
    manager_id: Optional[int] = None
    hire_date: Optional[date] = None
    grade: Optional[str] = None
    salary: Optional[int] = None
    status: Optional[EmploymentStatus] = None
    work_phone: Optional[str] = None
    personal_phone: Optional[str] = None
    messenger: Optional[str] = None
    project: Optional[str] = None
    desk: Optional[str] = None
    equipment: Optional[str] = None


# ── Команды (оргструктура) ──────────────────────────────────────────────────

class TeamBase(SQLModel):
    name: str
    department: str
    # id тим-лида. Без FK, чтобы не создавать цикл Team<->Employee; целостность в коде/сиде.
    lead_id: Optional[int] = None


class Team(TeamBase, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    name: str = Field(unique=True, index=True)


class TeamCreate(TeamBase):
    pass


class TeamRead(TeamBase):
    id: int


# ── Пользователи и роли (аутентификация/авторизация) ─────────────────────────

class Role(str, enum.Enum):
    employee = "employee"
    manager = "manager"
    hr = "hr"


# Учётная запись для входа. Отдельно от Employee; связь через employee_id.
class User(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    email: str = Field(unique=True, index=True)     # логин
    password_hash: str                              # только хеш, не пароль
    role: Role = Field(default=Role.employee)
    # Связь с карточкой сотрудника (для охвата "свой отдел"). Может быть пустой.
    employee_id: Optional[int] = Field(default=None, foreign_key="employee.id")
    # Временный пароль: при True нужно сменить пароль на первом входе.
    must_change_password: bool = Field(default=False)


# Тело создания пользователя: пароль приходит в открытом виде и хешируется.
class UserCreate(SQLModel):
    email: str
    password: str
    role: Role = Role.employee
    employee_id: Optional[int] = None


# Ответ API: без password_hash.
class UserRead(SQLModel):
    id: int
    email: str
    role: Role
    employee_id: Optional[int] = None
    must_change_password: bool = False


# ── Найм (recruitment / ATS) ─────────────────────────────────────────────────

class VacancyStatus(str, enum.Enum):
    open = "open"
    closed = "closed"


# Стадии воронки вакансии (канбан в разделе «Найм»).
class VacancyStage(str, enum.Enum):
    request = "request"             # создана заявка на вакансию
    ceo_approved = "ceo_approved"   # одобрено CEO
    sourcing = "sourcing"           # в поиске кандидатов
    interviewing = "interviewing"   # в процессе собеседований
    offer = "offer"                 # сделан оффер
    onboarding = "onboarding"       # на оформлении в компанию


# Этапы воронки кандидата.
class CandidateStage(str, enum.Enum):
    applied = "applied"
    screening = "screening"
    interview = "interview"
    offer = "offer"
    hired = "hired"            # нанят -> станет сотрудником
    rejected = "rejected"


class VacancyBase(SQLModel):
    title: str
    department: Optional[str] = None     # None для вакансий, привязанных к проекту
    team_id: Optional[int] = Field(default=None, foreign_key="team.id")
    project: Optional[str] = None        # привязка к проекту (режим «по проектам»)
    grade: Optional[str] = None          # грейд открываемой позиции
    headcount: int = Field(default=1)   # сколько сотрудников нужно нанять


class Vacancy(VacancyBase, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    status: VacancyStatus = Field(default=VacancyStatus.open)
    stage: VacancyStage = Field(default=VacancyStage.request)
    opened_at: date = Field(default_factory=date.today)
    opened_by: Optional[int] = Field(default=None, foreign_key="employee.id")  # кто открыл
    assignee_id: Optional[int] = Field(default=None, foreign_key="employee.id")  # HR-ответственный


class VacancyCreate(VacancyBase):
    pass


class VacancyStageUpdate(SQLModel):
    stage: VacancyStage


class VacancyAssigneeUpdate(SQLModel):
    assignee_id: Optional[int] = None


class VacancyRead(VacancyBase):
    id: int
    status: VacancyStatus
    stage: VacancyStage = VacancyStage.request
    opened_at: date
    opened_by: Optional[int] = None
    assignee_id: Optional[int] = None
    assignee_name: Optional[str] = None
    team_name: Optional[str] = None   # имя команды (для отображения)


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


class CandidateStageUpdate(SQLModel):
    stage: CandidateStage


# ──────────────────────────────────────────────────────────────────────────
# Отпуска (ТК РФ: 28 календ. дней/год; одна часть ≥ 14 дней) и встречи
# ──────────────────────────────────────────────────────────────────────────

class VacationStatus(str, enum.Enum):
    pending_manager = "pending_manager"       # заявка — ждёт руководителя
    pending_hr = "pending_hr"                 # ждёт HR
    pending_signature = "pending_signature"   # ждёт подписи сотрудника
    approved = "approved"                     # одобрено
    rejected = "rejected"                     # отклонено


class LeaveKind(str, enum.Enum):
    vacation = "vacation"   # отпуск (расходует дни, проходит согласование)
    sick = "sick"           # больничный (дни не расходует, нужен номер листа)
    absence = "absence"     # отсутствие (дни не расходует, фиксируется сразу)


class VacationRequest(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    employee_id: int = Field(foreign_key="employee.id", index=True)
    start_date: date
    end_date: date
    status: VacationStatus = Field(default=VacationStatus.pending_manager)
    kind: LeaveKind = Field(default=LeaveKind.vacation)
    sick_number: Optional[str] = None   # номер больничного листа (для kind=sick)
    created_at: date = Field(default_factory=date.today)


class VacationCreate(SQLModel):
    start_date: date
    end_date: date
    employee_id: Optional[int] = None   # HR может назначить отпуск другому сотруднику
    kind: LeaveKind = LeaveKind.vacation
    sick_number: Optional[str] = None


class VacationRead(SQLModel):
    id: int
    employee_id: int
    employee_name: Optional[str] = None   # заполняется для календаря команды
    manager_id: Optional[int] = None      # руководитель-согласующий
    manager_name: Optional[str] = None
    start_date: date
    end_date: date
    days: int
    status: VacationStatus
    kind: LeaveKind = LeaveKind.vacation
    sick_number: Optional[str] = None


class VacationBalance(SQLModel):
    accrued: int       # накоплено всего
    used: int          # использовано (одобренные)
    available: int     # доступно сейчас


class Meeting(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    employee_id: int = Field(foreign_key="employee.id", index=True)
    title: str
    starts_at: NaiveDatetime   # наивное MSK-время
    ends_at: NaiveDatetime


class MeetingRead(SQLModel):
    id: int
    title: str
    starts_at: datetime
    ends_at: datetime


# ──────────────────────────────────────────────────────────────────────────
# Документы на подпись
# ──────────────────────────────────────────────────────────────────────────

class DocKind(str, enum.Enum):
    office = "office"            # подписать лично в HR
    electronic = "electronic"   # электронная подпись


class Document(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    employee_id: int = Field(foreign_key="employee.id", index=True)
    title: str
    kind: DocKind = Field(default=DocKind.electronic)
    signed: bool = Field(default=False)
    created_at: date = Field(default_factory=date.today)


class DocumentCreate(SQLModel):
    employee_id: int
    title: str
    kind: DocKind = DocKind.electronic


class DocumentRead(SQLModel):
    id: int
    title: str
    kind: DocKind
    signed: bool
