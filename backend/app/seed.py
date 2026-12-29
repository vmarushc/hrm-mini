"""Сид-скрипт: наполняет БД демо-данными (компания NorthByte, ~100 человек).

Запуск:
    python -m app.seed
    docker compose exec backend python -m app.seed

ВНИМАНИЕ: пересоздаёт таблицы (drop_all + create_all) — все данные стираются.
"""

import random
from datetime import date, timedelta

from datetime import datetime
from sqlalchemy import delete, text
from sqlmodel import SQLModel, Session, select

from .database import engine
from .models import (
    Employee, EmploymentStatus, Team, User, Role, Vacancy, VacancyStage, Candidate,
    Meeting, VacationRequest, VacationStatus, LeaveKind, Document, DocKind,
)

EQUIPMENT = ["MacBook Pro 16\"", "Dell UltraSharp 27\"", "Клавиатура Keychron",
             "Гарнитура", "Док-станция", "iPhone 15"]

MEETING_TITLES = [
    "Дейли", "1:1 с руководителем", "Планирование спринта", "Ревью кода",
    "Созвон с заказчиком", "Ретро команды", "Синк по проекту", "Интервью кандидата",
]
from .security import hash_password


# Пароль для ВСЕХ сгенерированных учёток (только для демо!).
DEMO_PASSWORD = "NorthByte-2026-Demo!"

# Пулы имён для генерации (микс — типично для IT-компании).
FIRST_NAMES = [
    "Иван", "Пётр", "Анна", "Мария", "Алексей", "Дмитрий", "Елена", "Ольга",
    "Сергей", "Николай", "Екатерина", "Татьяна", "Андрей", "Максим", "Юлия",
    "Виктор", "Павел", "Ирина", "Наталья", "Роман", "Артём", "София", "Егор",
    "Кирилл", "Дарья", "Михаил", "Александр", "Вера", "Глеб", "Полина",
]
LAST_NAMES = [
    "Иванов", "Петров", "Смирнов", "Кузнецов", "Попов", "Соколов", "Лебедев",
    "Козлов", "Новиков", "Морозов", "Волков", "Орлов", "Макаров", "Никитин",
    "Захаров", "Зайцев", "Соловьёв", "Борисов", "Яковлев", "Григорьев",
    "Романов", "Воробьёв", "Сергеев", "Кузьмин", "Фролов", "Белов", "Комаров",
    "Киселёв", "Щербаков", "Карпов",
]

# Команды: (название, отдел, размер включая лида).
TEAMS = [
    ("Platform", "Engineering", 9),
    ("Payments", "Engineering", 8),
    ("Web", "Engineering", 9),
    ("Mobile", "Engineering", 6),
    ("Data", "Engineering", 7),
    ("Product", "Product", 8),
    ("Design", "Design", 6),
    ("QA", "QA", 8),
    ("Infrastructure", "DevOps", 6),
    ("People", "HR", 7),
    ("Sales", "Sales", 11),
    ("Marketing", "Marketing", 8),
    ("Finance", "Finance", 6),
]

# Должность и грейды по отделу.
DEPT_POSITION = {
    "Engineering": "Software Engineer",
    "Product": "Product Manager",
    "Design": "Product Designer",
    "QA": "QA Engineer",
    "DevOps": "DevOps Engineer",
    "HR": "HR Specialist",
    "Sales": "Sales Manager",
    "Marketing": "Marketing Specialist",
    "Finance": "Financial Analyst",
}
GRADES = ["Junior", "Middle", "Senior"]

# Проекты (бизнес-юниты) — назначаются по командам.
PROJECTS = ["Atlas", "Orion", "Nebula", "Quantum", "Vega", "Helios", "Titan"]

# Базовая зарплата по грейду (руб/мес); в сиде добавляется небольшой разброс.
SALARY_BY_GRADE = {
    "Junior": 140000,
    "Middle": 220000,
    "Senior": 320000,
    "Lead": 420000,
    "Executive": 900000,
}


def _run():
    rng = random.Random(42)  # фиксированный seed -> воспроизводимые данные

    # Схему НЕ дропаем (ей управляет Alembic); на пустой БД создаём идемпотентно.
    SQLModel.metadata.create_all(engine)
    # Чистим данные. На Postgres — TRUNCATE ... RESTART IDENTITY (сброс ID с 1),
    # на остальных (SQLite) — обычное удаление строк.
    with Session(engine) as cleanup:
        if engine.dialect.name == "postgresql":
            cleanup.execute(text(
                'TRUNCATE team, employee, "user", vacancy, candidate, meeting, '
                'vacationrequest, document RESTART IDENTITY CASCADE'
            ))
        else:
            for model in (Candidate, Vacancy, Meeting, VacationRequest, Document, User, Employee, Team):
                cleanup.execute(delete(model))
        cleanup.commit()

    used_emails: set[str] = set()

    def make_email(first: str, last: str) -> str:
        base = f"{_translit(first)}.{_translit(last)}".lower()
        email = f"{base}@northbyte.io"
        i = 2
        while email in used_emails:
            email = f"{base}{i}@northbyte.io"
            i += 1
        used_emails.add(email)
        return email

    def random_hire_date() -> date:
        # Случайная дата найма за последние ~5 лет (от «сегодня» фиксируем 2026-12-01).
        base = date(2026, 12, 1)
        return base - timedelta(days=rng.randint(30, 5 * 365))

    def salary_for(grade: str) -> int:
        base = SALARY_BY_GRADE.get(grade, 150000)
        return base + rng.randint(-15000, 25000)   # небольшой разброс

    def phone() -> str:
        return f"+7 9{rng.randint(10, 99)} {rng.randint(100, 999)}-{rng.randint(10, 99)}-{rng.randint(10, 99)}"

    def messenger_for(first: str, last: str) -> str:
        return "@" + _translit(first)[0].lower() + _translit(last).lower()

    with Session(engine) as session:
        # 1) CEO — глава компании, без команды и руководителя.
        ceo = Employee(
            full_name="Виктор Северов",
            email="ceo@northbyte.io",
            position="CEO",
            department="Executive",
            grade="Executive",
            salary=SALARY_BY_GRADE["Executive"],
            hire_date=date(2019, 1, 15),
            status=EmploymentStatus.active,
            work_phone="+7 900 000-00-01",
            personal_phone="+7 900 000-00-02",
            messenger="@vseverov",
            desk="A-1",
            equipment='MacBook Pro 16", Dell UltraSharp 27"',
        )
        session.add(ceo)
        session.commit()
        session.refresh(ceo)
        used_emails.add(ceo.email)

        # 2) Команды + сотрудники.
        for team_index, (team_name, dept, size) in enumerate(TEAMS):
            team = Team(name=team_name, department=dept)
            session.add(team)
            session.commit()
            session.refresh(team)

            position = DEPT_POSITION[dept]
            team_project = PROJECTS[team_index % len(PROJECTS)]
            for i in range(size):
                first = rng.choice(FIRST_NAMES)
                last = rng.choice(LAST_NAMES)
                is_lead = (i == 0)  # первый в команде — тим-лид
                grade = "Lead" if is_lead else rng.choice(GRADES)

                # HR-лида фиксируем (стабильный демо-логин), остальных — по генератору.
                if team_name == "People" and is_lead:
                    first, last = "Артём", "Волков"
                    email = "artem.volkov@northbyte.io"
                    used_emails.add(email)
                else:
                    email = make_email(first, last)

                emp = Employee(
                    full_name=f"{first} {last}",
                    email=email,
                    position=f"{team_name} Lead" if is_lead else position,
                    department=dept,
                    team_id=team.id,
                    manager_id=ceo.id if is_lead else None,  # лид подчиняется CEO
                    grade=grade,
                    salary=salary_for(grade),
                    hire_date=random_hire_date(),
                    status=EmploymentStatus.active,
                    work_phone=phone(),
                    personal_phone=phone(),
                    messenger=messenger_for(first, last),
                    project=team_project,
                    desk=f"{rng.choice('ABCD')}-{rng.randint(1, 60)}",
                    equipment=", ".join(rng.sample(EQUIPMENT, 2)),
                )
                session.add(emp)
                session.commit()
                session.refresh(emp)

                if is_lead:
                    team.lead_id = emp.id          # назначаем лида команде
                    session.add(team)
                    session.commit()
                    lead_id = emp.id

            # Привязываем рядовых к лиду (manager_id). Обновляем тех, у кого нет менеджера.
            members = session.exec(
                select(Employee).where(Employee.team_id == team.id)
            ).all()
            for m in members:
                if m.manager_id is None and m.id != lead_id:
                    m.manager_id = lead_id
                    session.add(m)
            session.commit()

        # 3) Учётки User для всех сотрудников.
        #    HR-команда (People) -> роль hr; CEO -> hr; тим-лиды -> manager; остальные -> employee.
        hr_team = session.exec(select(Team).where(Team.name == "People")).first()
        lead_ids = {t.lead_id for t in session.exec(select(Team)).all()}

        all_emps = session.exec(select(Employee)).all()
        # Несколько недавних наймов — чтобы в демо были сотрудники на адаптации (испыт. срок).
        recent_hires = [e for e in all_emps if e.id != ceo.id and e.id not in lead_ids][:4]
        for i, emp in enumerate(recent_hires):
            emp.hire_date = date.today() - timedelta(days=12 + i * 18)
            session.add(emp)
        session.commit()
        for emp in all_emps:
            if emp.id == ceo.id:
                role = Role.hr
            elif emp.team_id == hr_team.id:
                role = Role.hr
            elif emp.id in lead_ids:
                role = Role.manager
            else:
                role = Role.employee
            session.add(User(
                email=emp.email,
                password_hash=hash_password(DEMO_PASSWORD),
                role=role,
                employee_id=emp.id,
            ))
        session.commit()

        # 4) Несколько уволенных сотрудников (без учёток — вход невозможен).
        ex_specs = [
            ("Олег Прошлый", "Engineering", "Platform", "Software Engineer", "Middle"),
            ("Галина Бывшая", "Sales", "Sales", "Sales Manager", "Senior"),
            ("Борис Ушедший", "QA", "QA", "QA Engineer", "Junior"),
            ("Зоя Уволенная", "Marketing", "Marketing", "Marketing Specialist", "Middle"),
            ("Тимур Экс", "Engineering", "Web", "Software Engineer", "Senior"),
        ]
        for name, dept, team_name, pos, grade in ex_specs:
            team = session.exec(select(Team).where(Team.name == team_name)).first()
            first, last = name.split(" ", 1)
            session.add(Employee(
                full_name=name,
                email=make_email(first, last),
                position=pos,
                department=dept,
                team_id=team.id if team else None,
                grade=grade,
                salary=salary_for(grade),
                hire_date=random_hire_date(),
                status=EmploymentStatus.terminated,
                terminated_at=date.today() - timedelta(days=rng.randint(30, 600)),
                work_phone=phone(),
                personal_phone=phone(),
                messenger=messenger_for(first, last),
                project=None,
            ))
        session.commit()

        # 5) Несколько открытых вакансий в разные отделы.
        def team_id_of(name):
            t = session.exec(select(Team).where(Team.name == name)).first()
            return t.id if t else None
        def lead_of(team_name):
            t = session.exec(select(Team).where(Team.name == team_name)).first()
            return t.lead_id if t else None
        people_lead = lead_of("People")   # HR-лид — закрепим за ним часть заявок
        S = VacancyStage
        # Каждое место — отдельная заявка (карточка) со своей стадией.
        for title, dept, team_name, grade, assignee, stages in [
            ("Senior Backend Engineer", "Engineering", "Platform", "Senior", people_lead, [S.interviewing, S.sourcing]),
            ("Product Manager", "Product", "Product", "Middle", people_lead, [S.sourcing]),
            ("QA Engineer", "QA", "QA", "Junior", None, [S.request, S.request, S.ceo_approved]),
            ("Frontend Engineer", "Engineering", "Platform", "Middle", None, [S.ceo_approved]),
            ("Data Analyst", "Data", "Data", "Senior", people_lead, [S.offer]),
        ]:
            for stage in stages:
                session.add(Vacancy(title=title, department=dept, team_id=team_id_of(team_name),
                                    headcount=1, opened_by=lead_of(team_name), stage=stage,
                                    grade=grade, assignee_id=assignee))
        session.commit()

        # 6) Встречи на эту неделю (пн–пт, 9:00–20:00 МСК, по часу).
        today = date.today()
        monday = today - timedelta(days=today.weekday())
        for emp in all_emps:
            for _ in range(rng.randint(2, 3)):
                day = monday + timedelta(days=rng.randint(0, 4))
                hour = rng.randint(9, 18)
                start = datetime(day.year, day.month, day.day, hour, 0)
                session.add(Meeting(
                    employee_id=emp.id,
                    title=rng.choice(MEETING_TITLES),
                    starts_at=start,
                    ends_at=start + timedelta(hours=1),
                ))
        session.commit()

        # 7) Планируем отпуска для всех, кроме HR-лида (Артёма Волкова) — чтобы
        #    под ним можно было демонстрировать подачу заявок на пустом календаре.
        hr_lead_id = hr_team.lead_id
        planned = [e for e in all_emps if e.id != hr_lead_id]
        for i, emp in enumerate(planned):
            length = rng.choice([14, 14, 14, 21, 28, 7, 10])
            start = today + timedelta(days=rng.randint(-7, 330))
            # Большинство одобрено; часть — на согласовании (очередь HR/руководителя).
            if i % 23 == 5:
                status = VacationStatus.pending_hr
            elif i % 23 == 12:
                status = VacationStatus.pending_manager
            else:
                status = VacationStatus.approved
            session.add(VacationRequest(
                employee_id=emp.id, start_date=start,
                end_date=start + timedelta(days=length - 1), status=status,
            ))
        # Гарантируем, что кто-то в отпуске прямо сейчас (для статуса карточки).
        if planned:
            session.add(VacationRequest(
                employee_id=planned[0].id, start_date=today - timedelta(days=3),
                end_date=today + timedelta(days=10), status=VacationStatus.approved,
            ))
        # Больничные (kind=sick): один прямо сейчас, один завершённый — дни отпуска не тратят.
        if len(planned) >= 3:
            session.add(VacationRequest(
                employee_id=planned[1].id, start_date=today - timedelta(days=1),
                end_date=today + timedelta(days=4), status=VacationStatus.approved,
                kind=LeaveKind.sick, sick_number="900 1234 5678",
            ))
            session.add(VacationRequest(
                employee_id=planned[2].id, start_date=today - timedelta(days=40),
                end_date=today - timedelta(days=33), status=VacationStatus.approved,
                kind=LeaveKind.sick, sick_number="900 8765 4321",
            ))
        if len(planned) >= 4:
            # Отсутствие (напр. командировка/без сохранения) прямо сейчас.
            session.add(VacationRequest(
                employee_id=planned[3].id, start_date=today,
                end_date=today + timedelta(days=2), status=VacationStatus.approved,
                kind=LeaveKind.absence,
            ))
        session.commit()

        # 8) Документы на подпись (у HR-лида и ещё нескольких — для демо).
        doc_specs = [
            ("Трудовой договор", DocKind.electronic, False),
            ("Доп. соглашение об индексации", DocKind.electronic, False),
            ("Согласие на обработку ПДн", DocKind.office, False),
            ("Политика ИБ (ознакомление)", DocKind.electronic, True),
        ]
        for emp_id in [hr_lead_id, *[e.id for e in planned[:5]]]:
            for title, kind, signed in doc_specs:
                session.add(Document(employee_id=emp_id, title=title, kind=kind, signed=signed))
        session.commit()

        # Итоговая сводка.
        total = len(all_emps)
        hr_lead = session.get(Employee, hr_team.lead_id)
        print(f"Готово. Сотрудников: {total}, команд: {len(TEAMS)}.")
        print(f"Общий пароль для всех учёток: {DEMO_PASSWORD}")
        print("Примеры логинов:")
        print(f"  CEO (hr):        {ceo.email}")
        print(f"  HR-лид (hr):     {hr_lead.email}")
        # первый лид не из HR
        some_lead = session.get(Employee, next(iter(lead_ids - {hr_team.lead_id})))
        print(f"  Тим-лид (manager): {some_lead.email}")


def _translit(text: str) -> str:
    """Грубая транслитерация RU->EN для email-логинов."""
    table = {
        "а": "a", "б": "b", "в": "v", "г": "g", "д": "d", "е": "e", "ё": "e",
        "ж": "zh", "з": "z", "и": "i", "й": "y", "к": "k", "л": "l", "м": "m",
        "н": "n", "о": "o", "п": "p", "р": "r", "с": "s", "т": "t", "у": "u",
        "ф": "f", "х": "h", "ц": "c", "ч": "ch", "ш": "sh", "щ": "sch",
        "ъ": "", "ы": "y", "ь": "", "э": "e", "ю": "yu", "я": "ya",
    }
    return "".join(table.get(ch.lower(), ch) for ch in text)


if __name__ == "__main__":
    _run()
