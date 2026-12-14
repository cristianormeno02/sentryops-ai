"""Configuración de conexión SQLAlchemy compatible con SQLite y PostgreSQL."""

from sqlalchemy import create_engine
from sqlalchemy.orm import declarative_base, sessionmaker

from .config import settings

connect_args = {"check_same_thread": False} if settings.database_url.startswith("sqlite") else {}

engine = create_engine(
    settings.database_url,
    connect_args=connect_args,
    future=True,
)

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine, future=True)

Base = declarative_base()


def get_db():
    """Dependencia FastAPI para proveer sesión transaccional ACID por request."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
