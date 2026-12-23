from __future__ import annotations

from functools import lru_cache
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

BASE_DIR = Path(__file__).resolve().parents[2]
ENV_FILES = [
    BASE_DIR / ".env",
    BASE_DIR / "backend" / ".env",
    Path.cwd() / ".env",
]


class Settings(BaseSettings):
    app_name: str = "ClimateExtremeAI"
    api_host: str = "0.0.0.0"
    api_port: int = 8000
    frontend_url: str = "http://localhost:5173"
    allowed_origins: str = "http://localhost:5173,http://127.0.0.1:5173"
    database_url: str = "sqlite:///./climate_extreme_ai.db"
    data_dir: str = "../data"
    model_dir: str = "../models"
    log_level: str = "INFO"
    live_ingestion_interval_minutes: int = 15

    model_config = SettingsConfigDict(
        env_file=[str(path) for path in ENV_FILES if path.exists()] or None,
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )


@lru_cache
def get_settings() -> Settings:
    return Settings()
