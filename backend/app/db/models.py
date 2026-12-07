"""ORM-модель даних L’Atelier Kor – 18 таблиць курсової (розд. 5, рис. 5.1–5.2) + 2 таблиці дипломної
(відповіді SUS і підписки на push-сповіщення).

Бізнес-правила на рівні БД:
  BR-02 – одна активна ціль і один активний план на користувача (часткові унікальні індекси);
  BR-13 – видалення акаунта каскадно видаляє всі дані користувача (ON DELETE CASCADE);
  довідник процедур захищено ON DELETE RESTRICT.
"""
from __future__ import annotations

import enum
import uuid
from datetime import date, datetime, time, timezone
from decimal import Decimal

from sqlalchemy import (
    JSON,
    Boolean,
    CheckConstraint,
    Date,
    DateTime,
    Enum,
    ForeignKey,
    Index,
    Integer,
    Numeric,
    SmallInteger,
    String,
    Text,
    Time,
    UniqueConstraint,
    Uuid,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.session import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def _uuid() -> Mapped[uuid.UUID]:
    return mapped_column(Uuid, primary_key=True, default=uuid.uuid4)


def _fk(target: str, ondelete: str = "CASCADE", nullable: bool = False, **kw) -> Mapped:
    return mapped_column(Uuid, ForeignKey(target, ondelete=ondelete), nullable=nullable, index=True, **kw)


TS = DateTime(timezone=True)


# --------------------------------------------------------------------------- переліки
class Role(str, enum.Enum):
    USER = "USER"
    ADMIN = "ADMIN"


class AccountStatus(str, enum.Enum):
    PENDING = "PENDING"      # e-mail не підтверджено (BR-16)
    ACTIVE = "ACTIVE"
    BLOCKED = "BLOCKED"


class GoalStatus(str, enum.Enum):
    ACTIVE = "ACTIVE"
    ACHIEVED = "ACHIEVED"
    ARCHIVED = "ARCHIVED"


class PlanStatus(str, enum.Enum):
    DRAFT = "DRAFT"
    ACTIVE = "ACTIVE"
    ARCHIVED = "ARCHIVED"


class EntryType(str, enum.Enum):
    PROCEDURE = "PROCEDURE"
    NOTE = "NOTE"
    HAIRCUT = "HAIRCUT"


class CheckInStatus(str, enum.Enum):
    DRAFT = "DRAFT"
    ANALYZING = "ANALYZING"
    AWAITING_MANUAL = "AWAITING_MANUAL"
    DONE = "DONE"


class PhotoAngle(str, enum.Enum):
    BACK = "BACK"
    SIDE = "SIDE"
    ENDS = "ENDS"


class MeasurementSource(str, enum.Enum):
    MANUAL = "MANUAL"
    AI_ASSISTED = "AI_ASSISTED"
    PHOTO_CALIBRATED = "PHOTO_CALIBRATED"


class RecStatus(str, enum.Enum):
    NEW = "NEW"
    ACCEPTED = "ACCEPTED"
    REJECTED = "REJECTED"
    SNOOZED = "SNOOZED"


def _enum(e: type[enum.Enum]) -> Enum:
    return Enum(e, native_enum=False, length=20, validate_strings=True)


# --------------------------------------------------------------------------- 1–4 облікові записи
class Account(Base):
    __tablename__ = "accounts"
    id: Mapped[uuid.UUID] = _uuid()
    email: Mapped[str] = mapped_column(String(254), unique=True, index=True)
    password_hash: Mapped[str] = mapped_column(String(255))
    role: Mapped[Role] = mapped_column(_enum(Role), default=Role.USER)
    status: Mapped[AccountStatus] = mapped_column(_enum(AccountStatus), default=AccountStatus.PENDING)
    created_at: Mapped[datetime] = mapped_column(TS, default=utcnow)
    last_login_at: Mapped[datetime | None] = mapped_column(TS)

    user: Mapped[User] = relationship(back_populates="account", cascade="all, delete-orphan",
                                      passive_deletes=True, uselist=False)


class User(Base):
    __tablename__ = "users"
    id: Mapped[uuid.UUID] = _uuid()
    account_id: Mapped[uuid.UUID] = _fk("accounts.id", unique=True)
    display_name: Mapped[str | None] = mapped_column(String(80))
    consent_at: Mapped[datetime] = mapped_column(TS)             # згода на обробку ПД
    ai_consent_at: Mapped[datetime | None] = mapped_column(TS)   # окрема згода на оцінку фото ШІ
    timezone: Mapped[str] = mapped_column(String(64), default="Europe/Kyiv")
    notify_channels: Mapped[list[str]] = mapped_column(JSON, default=lambda: ["PUSH", "EMAIL"])
    quiet_hours: Mapped[dict | None] = mapped_column(JSON)
    created_at: Mapped[datetime] = mapped_column(TS, default=utcnow)
    telegram_chat_id: Mapped[str | None] = mapped_column(String(32))
    telegram_link_code: Mapped[str | None] = mapped_column(String(32), index=True)

    account: Mapped[Account] = relationship(back_populates="user")
    hair_profile: Mapped[HairProfile | None] = relationship(cascade="all, delete-orphan",
                                                            passive_deletes=True, uselist=False)


class EmailToken(Base):
    """Одноразові токени підтвердження e-mail і відновлення пароля."""
    __tablename__ = "email_tokens"
    id: Mapped[uuid.UUID] = _uuid()
    account_id: Mapped[uuid.UUID] = _fk("accounts.id")
    token_hash: Mapped[str] = mapped_column(String(64), unique=True)
    purpose: Mapped[str] = mapped_column(String(20))   # VERIFY | RESET
    expires_at: Mapped[datetime] = mapped_column(TS)
    used_at: Mapped[datetime | None] = mapped_column(TS)


class RefreshToken(Base):
    __tablename__ = "refresh_tokens"
    id: Mapped[uuid.UUID] = _uuid()
    account_id: Mapped[uuid.UUID] = _fk("accounts.id")
    token_hash: Mapped[str] = mapped_column(String(64), unique=True)
    expires_at: Mapped[datetime] = mapped_column(TS)
    revoked_at: Mapped[datetime | None] = mapped_column(TS)
    created_at: Mapped[datetime] = mapped_column(TS, default=utcnow)


# --------------------------------------------------------------------------- 5–6 профіль і ціль
class HairProfile(Base):
    __tablename__ = "hair_profiles"
    id: Mapped[uuid.UUID] = _uuid()
    user_id: Mapped[uuid.UUID] = _fk("users.id", unique=True)
    hair_type: Mapped[str] = mapped_column(String(4))            # 1A…4C
    porosity: Mapped[str] = mapped_column(String(10))            # LOW | MEDIUM | HIGH | UNKNOWN
    thickness: Mapped[str | None] = mapped_column(String(10))    # FINE | MEDIUM | COARSE
    scalp: Mapped[str | None] = mapped_column(String(10))        # DRY | NORMAL | OILY
    chemical_history: Mapped[list[str]] = mapped_column(JSON, default=list)
    heat_styling_per_week: Mapped[int] = mapped_column(SmallInteger, default=0)
    base_length_cm: Mapped[Decimal] = mapped_column(Numeric(4, 1))
    updated_at: Mapped[datetime] = mapped_column(TS, default=utcnow, onupdate=utcnow)

    __table_args__ = (CheckConstraint("base_length_cm BETWEEN 1 AND 150", name="ck_profile_length"),)


class CareGoal(Base):
    __tablename__ = "care_goals"
    id: Mapped[uuid.UUID] = _uuid()
    user_id: Mapped[uuid.UUID] = _fk("users.id")
    start_length_cm: Mapped[Decimal] = mapped_column(Numeric(4, 1))
    target_length_cm: Mapped[Decimal] = mapped_column(Numeric(4, 1))
    target_date: Mapped[date | None] = mapped_column(Date)
    status: Mapped[GoalStatus] = mapped_column(_enum(GoalStatus), default=GoalStatus.ACTIVE)
    created_at: Mapped[datetime] = mapped_column(TS, default=utcnow)
    achieved_at: Mapped[datetime | None] = mapped_column(TS)

    __table_args__ = (
        CheckConstraint("target_length_cm > start_length_cm", name="ck_goal_growth"),
        Index("uq_goal_active_per_user", "user_id", unique=True,
              postgresql_where=text("status = 'ACTIVE'"), sqlite_where=text("status = 'ACTIVE'")),
    )


# --------------------------------------------------------------------------- 7–9 довідник і план
class ProcedureType(Base):
    __tablename__ = "procedure_types"
    id: Mapped[uuid.UUID] = _uuid()
    code: Mapped[str] = mapped_column(String(32), unique=True)
    name: Mapped[str] = mapped_column(String(120))
    category: Mapped[str] = mapped_column(String(20))   # WASH | CONDITION | MASK | OIL | SCALP | PROTECT | TRIM
    description: Mapped[str] = mapped_column(Text, default="")
    default_recurrence: Mapped[str] = mapped_column(String(40))   # DAILY | WEEKLY:MO,TH | EVERY:3
    default_time: Mapped[time | None] = mapped_column(Time)
    min_interval_days: Mapped[int] = mapped_column(SmallInteger, default=0)   # BR-04
    is_heat: Mapped[bool] = mapped_column(Boolean, default=False)
    hair_types: Mapped[list[str]] = mapped_column(JSON, default=list)        # порожньо = для всіх
    porosity: Mapped[list[str]] = mapped_column(JSON, default=list)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)


class CarePlan(Base):
    __tablename__ = "care_plans"
    id: Mapped[uuid.UUID] = _uuid()
    user_id: Mapped[uuid.UUID] = _fk("users.id")
    status: Mapped[PlanStatus] = mapped_column(_enum(PlanStatus), default=PlanStatus.DRAFT)
    created_at: Mapped[datetime] = mapped_column(TS, default=utcnow)
    activated_at: Mapped[datetime | None] = mapped_column(TS)

    items: Mapped[list[PlanItem]] = relationship(back_populates="plan", cascade="all, delete-orphan",
                                                 passive_deletes=True, order_by="PlanItem.position")

    __table_args__ = (
        Index("uq_plan_active_per_user", "user_id", unique=True,
              postgresql_where=text("status = 'ACTIVE'"), sqlite_where=text("status = 'ACTIVE'")),
    )


class PlanItem(Base):
    __tablename__ = "plan_items"
    id: Mapped[uuid.UUID] = _uuid()
    plan_id: Mapped[uuid.UUID] = _fk("care_plans.id")
    procedure_type_id: Mapped[uuid.UUID] = _fk("procedure_types.id", ondelete="RESTRICT")
    recurrence: Mapped[str] = mapped_column(String(40))
    preferred_time: Mapped[time | None] = mapped_column(Time)
    product: Mapped[str | None] = mapped_column(String(120))
    reminder_enabled: Mapped[bool] = mapped_column(Boolean, default=True)
    position: Mapped[int] = mapped_column(SmallInteger, default=0)
    source_rule: Mapped[str | None] = mapped_column(String(8))   # код правила, якщо додано з поради

    plan: Mapped[CarePlan] = relationship(back_populates="items")
    procedure: Mapped[ProcedureType] = relationship(lazy="joined")


# --------------------------------------------------------------------------- 10–11 щоденник
class DailyLog(Base):
    __tablename__ = "daily_logs"
    id: Mapped[uuid.UUID] = _uuid()
    user_id: Mapped[uuid.UUID] = _fk("users.id")
    day: Mapped[date] = mapped_column(Date)
    planned_count: Mapped[int] = mapped_column(SmallInteger, default=0)
    done_count: Mapped[int] = mapped_column(SmallInteger, default=0)
    closed_at: Mapped[datetime | None] = mapped_column(TS)

    entries: Mapped[list[LogEntry]] = relationship(back_populates="log", cascade="all, delete-orphan",
                                                   passive_deletes=True)
    __table_args__ = (UniqueConstraint("user_id", "day", name="uq_daily_log_day"),)


class LogEntry(Base):
    __tablename__ = "log_entries"
    id: Mapped[uuid.UUID] = _uuid()
    daily_log_id: Mapped[uuid.UUID] = _fk("daily_logs.id")
    type: Mapped[EntryType] = mapped_column(_enum(EntryType))
    plan_item_id: Mapped[uuid.UUID | None] = _fk("plan_items.id", ondelete="SET NULL", nullable=True)
    done: Mapped[bool] = mapped_column(Boolean, default=True)
    heat_protection_used: Mapped[bool | None] = mapped_column(Boolean)
    note: Mapped[str | None] = mapped_column(String(500))
    rating: Mapped[int | None] = mapped_column(SmallInteger)
    cut_length_cm: Mapped[Decimal | None] = mapped_column(Numeric(4, 1))
    created_at: Mapped[datetime] = mapped_column(TS, default=utcnow)

    log: Mapped[DailyLog] = relationship(back_populates="entries")

    __table_args__ = (
        CheckConstraint("rating IS NULL OR rating BETWEEN 1 AND 5", name="ck_entry_rating"),
        CheckConstraint("cut_length_cm IS NULL OR cut_length_cm > 0", name="ck_entry_cut"),
    )


# --------------------------------------------------------------------------- 12–14 чекіни
class CheckIn(Base):
    __tablename__ = "check_ins"
    id: Mapped[uuid.UUID] = _uuid()
    user_id: Mapped[uuid.UUID] = _fk("users.id")
    status: Mapped[CheckInStatus] = mapped_column(_enum(CheckInStatus), default=CheckInStatus.DRAFT)
    ai_attempts: Mapped[int] = mapped_column(SmallInteger, default=0)
    ai_result: Mapped[dict | None] = mapped_column(JSON)
    created_at: Mapped[datetime] = mapped_column(TS, default=utcnow)
    completed_at: Mapped[datetime | None] = mapped_column(TS)

    photos: Mapped[list[CheckInPhoto]] = relationship(back_populates="check_in", cascade="all, delete-orphan",
                                                      passive_deletes=True)
    measurement: Mapped[Measurement | None] = relationship(back_populates="check_in", uselist=False,
                                                           cascade="all, delete-orphan", passive_deletes=True)


class CheckInPhoto(Base):
    __tablename__ = "check_in_photos"
    id: Mapped[uuid.UUID] = _uuid()
    check_in_id: Mapped[uuid.UUID] = _fk("check_ins.id")
    angle: Mapped[PhotoAngle] = mapped_column(_enum(PhotoAngle))
    storage_key: Mapped[str] = mapped_column(String(255))
    width: Mapped[int] = mapped_column(Integer)
    height: Mapped[int] = mapped_column(Integer)
    sharpness: Mapped[float] = mapped_column(Numeric(10, 2))
    brightness: Mapped[float] = mapped_column(Numeric(6, 2))
    # {"faces": n розмитих облич, "wb": [R, G, B] множники балансу білого}
    meta: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    created_at: Mapped[datetime] = mapped_column(TS, default=utcnow)

    check_in: Mapped[CheckIn] = relationship(back_populates="photos")
    __table_args__ = (UniqueConstraint("check_in_id", "angle", name="uq_photo_angle"),)


class Measurement(Base):
    __tablename__ = "measurements"
    id: Mapped[uuid.UUID] = _uuid()
    check_in_id: Mapped[uuid.UUID] = _fk("check_ins.id", unique=True)
    user_id: Mapped[uuid.UUID] = _fk("users.id")
    measured_on: Mapped[date] = mapped_column(Date)
    length_cm: Mapped[Decimal] = mapped_column(Numeric(4, 1))
    density_score: Mapped[int | None] = mapped_column(SmallInteger)
    split_ends_score: Mapped[int | None] = mapped_column(SmallInteger)
    shine_score: Mapped[int | None] = mapped_column(SmallInteger)
    smoothness_score: Mapped[int | None] = mapped_column(SmallInteger)
    frizz_score: Mapped[int | None] = mapped_column(SmallInteger)      # 5 – волосся лежить гладко
    oiliness_score: Mapped[int | None] = mapped_column(SmallInteger)   # 5 – не жирніє
    source: Mapped[MeasurementSource] = mapped_column(_enum(MeasurementSource), default=MeasurementSource.MANUAL)
    # Точки еталона й волосся на фото (вимір за фото), для перевірки й експерименту
    calibration: Mapped[dict | None] = mapped_column(JSON, nullable=True)

    check_in: Mapped[CheckIn] = relationship(back_populates="measurement")
    __table_args__ = (CheckConstraint("length_cm BETWEEN 1 AND 150", name="ck_meas_length"),)


# --------------------------------------------------------------------------- 15–17 аналітика
class Forecast(Base):
    __tablename__ = "forecasts"
    id: Mapped[uuid.UUID] = _uuid()
    user_id: Mapped[uuid.UUID] = _fk("users.id")
    goal_id: Mapped[uuid.UUID | None] = _fk("care_goals.id", ondelete="SET NULL", nullable=True)
    created_at: Mapped[datetime] = mapped_column(TS, default=utcnow)
    n_points: Mapped[int] = mapped_column(SmallInteger)
    velocity_cm_day: Mapped[float] = mapped_column(Numeric(10, 6))
    sigma_v: Mapped[float] = mapped_column(Numeric(10, 6))
    last_length_cm: Mapped[float] = mapped_column(Numeric(5, 2))
    last_date: Mapped[date] = mapped_column(Date)
    goal_date: Mapped[date | None] = mapped_column(Date)
    goal_date_lo: Mapped[date | None] = mapped_column(Date)
    goal_date_hi: Mapped[date | None] = mapped_column(Date)
    deviation_cm: Mapped[float | None] = mapped_column(Numeric(5, 2))
    deviation_flag: Mapped[bool] = mapped_column(Boolean, default=False)
    regularity: Mapped[float | None] = mapped_column(Numeric(4, 3))
    is_stale: Mapped[bool] = mapped_column(Boolean, default=False)
    factors: Mapped[dict | None] = mapped_column(JSON)

    points: Mapped[list[ForecastPoint]] = relationship(cascade="all, delete-orphan", passive_deletes=True,
                                                       order_by="ForecastPoint.day")


class ForecastPoint(Base):
    __tablename__ = "forecast_points"
    id: Mapped[uuid.UUID] = _uuid()
    forecast_id: Mapped[uuid.UUID] = _fk("forecasts.id")
    day: Mapped[date] = mapped_column(Date)
    length_cm: Mapped[float] = mapped_column(Numeric(5, 2))
    lo_cm: Mapped[float] = mapped_column(Numeric(5, 2))
    hi_cm: Mapped[float] = mapped_column(Numeric(5, 2))


class Recommendation(Base):
    __tablename__ = "recommendations"
    id: Mapped[uuid.UUID] = _uuid()
    user_id: Mapped[uuid.UUID] = _fk("users.id")
    forecast_id: Mapped[uuid.UUID | None] = _fk("forecasts.id", ondelete="SET NULL", nullable=True)
    rule_code: Mapped[str] = mapped_column(String(8))
    title: Mapped[str] = mapped_column(String(160))
    explanation: Mapped[str] = mapped_column(Text)
    action: Mapped[dict | None] = mapped_column(JSON)    # {"procedure_code": ..., "recurrence": ...}
    medical: Mapped[bool] = mapped_column(Boolean, default=False)   # BR-11
    status: Mapped[RecStatus] = mapped_column(_enum(RecStatus), default=RecStatus.NEW)
    reject_reason: Mapped[str | None] = mapped_column(String(300))
    snoozed_until: Mapped[date | None] = mapped_column(Date)
    created_at: Mapped[datetime] = mapped_column(TS, default=utcnow)


# --------------------------------------------------------------------------- 18 сповіщення
class Notification(Base):
    __tablename__ = "notifications"
    id: Mapped[uuid.UUID] = _uuid()
    user_id: Mapped[uuid.UUID | None] = _fk("users.id", nullable=True)
    account_id: Mapped[uuid.UUID | None] = _fk("accounts.id", nullable=True)
    code: Mapped[str] = mapped_column(String(8))   # N-01 … N-09
    channel: Mapped[str] = mapped_column(String(10))   # PUSH | EMAIL | INAPP
    title: Mapped[str] = mapped_column(String(160))
    body: Mapped[str] = mapped_column(Text)
    link: Mapped[str | None] = mapped_column(String(200))
    dedup_key: Mapped[str | None] = mapped_column(String(120), unique=True)
    created_at: Mapped[datetime] = mapped_column(TS, default=utcnow)
    sent_at: Mapped[datetime | None] = mapped_column(TS)
    read_at: Mapped[datetime | None] = mapped_column(TS)


# --------------------------------------------------------------------------- дипломна: 19–20
class SusResponse(Base):
    """Відповідь на анкету System Usability Scale (10 тверджень, шкала 1–5)."""
    __tablename__ = "sus_responses"
    id: Mapped[uuid.UUID] = _uuid()
    user_id: Mapped[uuid.UUID] = _fk("users.id")
    answers: Mapped[list[int]] = mapped_column(JSON)
    score: Mapped[Decimal] = mapped_column(Numeric(5, 1))
    comment: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(TS, default=utcnow)


class PushSubscription(Base):
    """Підписка браузера на Web Push (PWA)."""
    __tablename__ = "push_subscriptions"
    id: Mapped[uuid.UUID] = _uuid()
    user_id: Mapped[uuid.UUID] = _fk("users.id")
    endpoint: Mapped[str] = mapped_column(Text, unique=True)
    p256dh: Mapped[str] = mapped_column(String(200))
    auth: Mapped[str] = mapped_column(String(100))
    created_at: Mapped[datetime] = mapped_column(TS, default=utcnow)


ALL_TABLES = [m.__tablename__ for m in (
    Account, User, EmailToken, RefreshToken, HairProfile, CareGoal, ProcedureType, CarePlan, PlanItem,
    DailyLog, LogEntry, CheckIn, CheckInPhoto, Measurement, Forecast, ForecastPoint, Recommendation, Notification,
    SusResponse, PushSubscription,
)]
assert len(ALL_TABLES) == 20
