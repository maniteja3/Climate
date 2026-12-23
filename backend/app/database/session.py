from __future__ import annotations

from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.config.settings import get_settings

settings = get_settings()
connection_url = settings.database_url
if connection_url.startswith("postgresql"):
    engine = create_engine(connection_url, pool_pre_ping=True)
else:
    engine = create_engine("sqlite:///./climate_extreme_ai.db")

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
