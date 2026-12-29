import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from sqlmodel import Session, select

from .database import init_db, get_session, engine, DATABASE_URL  # noqa: F401
from .models import User, Role
from .security import hash_password
from .config import settings
from .storage import UPLOAD_DIR
from .auth import router as auth_router
from .users import router as users_router
from .teams import router as teams_router
from .recruitment import router as recruitment_router
from .employees import router as employees_router
from .vacations import router as vacations_router
from .documents import router as documents_router

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
logger = logging.getLogger("hrm")


def bootstrap_admin() -> None:
    """Создаёт первого HR-админа, если база пуста."""
    with Session(engine) as session:
        if session.exec(select(User)).first() is None:
            session.add(User(
                email=settings.admin_email,
                password_hash=hash_password(settings.admin_password),
                role=Role.hr,
            ))
            session.commit()
            logger.info("bootstrap admin created: %s", settings.admin_email)


@asynccontextmanager
async def lifespan(app: FastAPI):
    # SQLite (локальная разработка/тесты) — создаём таблицы на месте.
    # Postgres (docker/прод) — схемой управляет Alembic (alembic upgrade head).
    if DATABASE_URL.startswith("sqlite"):
        init_db()
    bootstrap_admin()
    yield


app = FastAPI(title="Mini HRM API", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth_router)
app.include_router(users_router)
app.include_router(teams_router)
app.include_router(recruitment_router)
app.include_router(employees_router)
app.include_router(vacations_router)
app.include_router(documents_router)

# Раздача загруженных фото (/uploads -> проксируется как /api/uploads).
app.mount("/uploads", StaticFiles(directory=UPLOAD_DIR), name="uploads")


@app.get("/")
def read_root():
    return {"status": "ok", "service": "Mini HRM API"}
