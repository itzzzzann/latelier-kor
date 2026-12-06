import re
import uuid
from datetime import datetime

from pydantic import BaseModel, EmailStr, Field, field_validator


def _check_password(v: str) -> str:
    # BR-15: не менше 8 символів, літери й цифри
    if len(v) < 8 or not re.search(r"[A-Za-zА-Яа-яІіЇїЄєҐґ]", v) or not re.search(r"\d", v):
        raise ValueError("Пароль має містити щонайменше 8 символів, літери й цифри")
    return v


class RegisterIn(BaseModel):
    email: EmailStr
    password: str
    display_name: str | None = Field(default=None, max_length=80)
    consent_personal: bool
    consent_ai: bool = False

    _pw = field_validator("password")(_check_password)

    @field_validator("consent_personal")
    @classmethod
    def _consent(cls, v: bool) -> bool:
        if not v:
            raise ValueError("Потрібна згода на обробку персональних даних")
        return v


class RegisterOut(BaseModel):
    id: uuid.UUID
    email: EmailStr
    status: str
    dev_token: str | None = None   # лише в режимі розробки, щоб пройти підтвердження без пошти


class TokenIn(BaseModel):
    token: str


class EmailIn(BaseModel):
    email: EmailStr


class LoginIn(BaseModel):
    # Формат не перевіряємо: невірна адреса дає звичайну помилку входу, а не 422
    email: str = Field(max_length=254)
    password: str


class ResetIn(BaseModel):
    token: str
    new_password: str
    _pw = field_validator("new_password")(_check_password)


class TokenOut(BaseModel):
    access_token: str
    token_type: str = "bearer"
    expires_in: int


class MeOut(BaseModel):
    account_id: uuid.UUID
    user_id: uuid.UUID
    email: EmailStr
    role: str
    display_name: str | None
    timezone: str
    notify_channels: list[str]
    ai_consent: bool
    has_profile: bool
    has_active_goal: bool
    has_active_plan: bool
    created_at: datetime
    telegram_linked: bool = False


class MeUpdate(BaseModel):
    display_name: str | None = Field(default=None, max_length=80)
    timezone: str | None = None
    notify_channels: list[str] | None = None
    ai_consent: bool | None = None

    @field_validator("notify_channels")
    @classmethod
    def _channels(cls, v: list[str] | None) -> list[str] | None:
        if v is not None and not set(v) <= {"PUSH", "EMAIL", "TELEGRAM"}:
            raise ValueError("Канали: PUSH, EMAIL, TELEGRAM")
        return v
