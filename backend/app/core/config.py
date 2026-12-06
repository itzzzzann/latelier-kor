"""Налаштування застосунку з змінних оточення (див. .env.example)."""
from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    app_name: str = "L'Atelier Kor API"
    environment: str = "development"
    api_prefix: str = "/api/v1"
    cors_origins: list[str] = ["http://localhost:5173"]

    # PostgreSQL 16
    database_url: str = "postgresql+psycopg://latelier:latelier@localhost:5432/latelier"

    # JWT (NFR-05: access 15 хв, refresh 30 днів)
    jwt_secret: str = "change-me"
    access_token_minutes: int = 15
    refresh_token_days: int = 30

    # MinIO / S3 (фото чекінів, NFR-06)
    s3_endpoint: str = "http://localhost:9000"
    s3_access_key: str = "minioadmin"
    s3_secret_key: str = "minioadmin"
    s3_bucket: str = "checkin-photos"
    s3_presign_seconds: int = 300

    # Мультимодальна модель (адаптер IAIClient, тайм-аут 20 с)
    ai_api_url: str = ""
    ai_api_key: str = ""
    ai_timeout_seconds: int = 20


@lru_cache
def get_settings() -> Settings:
    return Settings()
