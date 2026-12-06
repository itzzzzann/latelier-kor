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
    # Прогноз: "trend" – уточнений інтервал за результатами експерименту, "last" – формули курсової
    forecast_anchor: str = "trend"
    ai_provider: str = "openai"         # "anthropic" | "openai"
    ai_api_url: str = ""
    ai_api_key: str = ""
    ai_timeout_seconds: int = 20
    ai_max_attempts: int = 3            # BR-09
    ai_model: str = "gpt-4o-mini"

    # Сховище фото: "file" (каталог storage_dir), "s3" (S3-сумісне) або "memory" (тести)
    storage_backend: str = "file"
    storage_dir: str = "/data/photos"
    max_photo_mb: int = 15              # BR-07

    # Посилання в листах
    frontend_url: str = "http://localhost:8080"

    # SMTP (якщо не задано – листи пишуться в журнал)
    smtp_host: str = ""
    smtp_port: int = 587
    smtp_user: str = ""
    smtp_password: str = ""
    # Web Push (PWA): якщо ключі не задано, вони генеруються й зберігаються в keys_dir
    vapid_public_key: str = ""
    vapid_private_key: str = ""
    vapid_subject: str = "mailto:admin@latelier.app"
    keys_dir: str = "/data/photos/.keys"
    # Демо-розгортання без пошти: показувати посилання підтвердження e-mail одразу на екрані
    show_verify_link: bool = False
    # Telegram-бот для нагадувань (токен від @BotFather)
    telegram_bot_token: str = ""
    telegram_bot_username: str = ""
    smtp_from: str = "L'Atelier Kor <no-reply@latelier.app>"

    # Предметні параметри
    checkin_interval_days: int = 14
    verify_token_hours: int = 24        # BR-16
    reset_token_hours: int = 1

    @property
    def is_dev(self) -> bool:
        return self.environment in ("development", "test")


@lru_cache
def get_settings() -> Settings:
    return Settings()
