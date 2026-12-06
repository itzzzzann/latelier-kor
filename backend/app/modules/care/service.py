"""Бізнес-логіка догляду: BR-02, BR-04, BR-17, BR-18, показник регулярності (формула 2.14)."""
from __future__ import annotations

import uuid
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal
from zoneinfo import ZoneInfo

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db.models import (
    CareGoal,
    CarePlan,
    DailyLog,
    EntryType,
    GoalStatus,
    HairProfile,
    LogEntry,
    PlanItem,
    PlanStatus,
    ProcedureType,
    User,
)
from app.modules.care.recurrence import parse_recurrence

MAX_GROWTH_CM_PER_MONTH = 2.0      # BR-17
POP_GROWTH_CM_PER_MONTH = 1.25     # середня швидкість росту [3]
HEAVY_CATEGORIES = {"MASK", "OIL"}  # вага 2 у формулі 2.14


def user_today(user: User) -> date:
    try:
        return datetime.now(ZoneInfo(user.timezone)).date()
    except Exception:  # noqa: BLE001
        return datetime.now(timezone.utc).date()


# ------------------------------------------------------------------ BR-17
def check_goal_realistic(current: float, target: float, target_date: date | None, today: date) -> None:
    if target <= current:
        raise HTTPException(422, "Цільова довжина має бути більшою за поточну")
    if target_date is None:
        return
    months = (target_date - today).days / 30.44
    if months <= 0:
        raise HTTPException(422, "Бажана дата має бути в майбутньому")
    if (target - current) / months > MAX_GROWTH_CM_PER_MONTH:
        realistic = today + timedelta(days=round((target - current) / POP_GROWTH_CM_PER_MONTH * 30.44))
        raise HTTPException(422, {
            "code": "BR-17",
            "message": f"Приріст {(target - current) / months:.1f} см/міс нереалістичний (межа 2 см/міс). "
                       f"Реалістична дата – {realistic:%d.%m.%Y}.",
            "suggested_date": realistic.isoformat(),
        })


def active_goal(db: Session, user_id: uuid.UUID) -> CareGoal | None:
    return db.scalar(select(CareGoal).where(CareGoal.user_id == user_id, CareGoal.status == GoalStatus.ACTIVE))


def active_plan(db: Session, user_id: uuid.UUID) -> CarePlan | None:
    return db.scalar(select(CarePlan).where(CarePlan.user_id == user_id, CarePlan.status == PlanStatus.ACTIVE))


# ------------------------------------------------------------------ BR-18
def pick_procedures(db: Session, profile: HairProfile) -> list[ProcedureType]:
    out = []
    for p in db.scalars(select(ProcedureType).where(ProcedureType.is_active).order_by(ProcedureType.category)):
        if p.hair_types and profile.hair_type not in p.hair_types:
            continue
        # «Не знаю» трактуємо як середню пористість: найбезпечніший набір процедур
        por = profile.porosity if profile.porosity in ("LOW", "MEDIUM", "HIGH") else "MEDIUM"
        if p.porosity and por not in p.porosity:
            continue
        if p.is_heat and profile.heat_styling_per_week == 0:
            continue
        out.append(p)
    return out


def generate_plan(db: Session, user: User) -> CarePlan:
    profile = db.scalar(select(HairProfile).where(HairProfile.user_id == user.id))
    if profile is None:
        raise HTTPException(409, "Спершу заповніть профіль волосся")
    for draft in db.scalars(select(CarePlan).where(CarePlan.user_id == user.id, CarePlan.status == PlanStatus.DRAFT)):
        db.delete(draft)
    plan = CarePlan(user_id=user.id)
    db.add(plan)
    for pos, p in enumerate(pick_procedures(db, profile)):
        plan.items.append(PlanItem(procedure_type_id=p.id, recurrence=p.default_recurrence,
                                   preferred_time=p.default_time, position=pos))
    db.flush()
    return plan


# ------------------------------------------------------------------ BR-04
def validate_item(db: Session, procedure_type_id: uuid.UUID, recurrence: str) -> ProcedureType:
    proc = db.get(ProcedureType, procedure_type_id)
    if proc is None:
        raise HTTPException(422, "Невідома процедура")
    rec = parse_recurrence(recurrence)
    if proc.min_interval_days and rec.min_gap_days() < proc.min_interval_days:
        raise HTTPException(422, {
            "code": "BR-04",
            "message": f"«{proc.name}»: інтервал між повтореннями має бути не менше "
                       f"{proc.min_interval_days} дн. (зараз – {rec.min_gap_days()}).",
        })
    return proc


# ------------------------------------------------------------------ BR-02
def activate_plan(db: Session, user: User, plan: CarePlan) -> CarePlan:
    if not plan.items:
        raise HTTPException(422, "План порожній")
    current = active_plan(db, user.id)
    if current is not None and current.id != plan.id:
        current.status = PlanStatus.ARCHIVED
        db.flush()
    plan.status = PlanStatus.ACTIVE
    plan.activated_at = datetime.now(timezone.utc)
    db.flush()
    return plan


# ------------------------------------------------------------------ щоденні кроки
def plan_anchor(plan: CarePlan) -> date:
    return (plan.activated_at or plan.created_at).date()


def items_for_day(plan: CarePlan, day: date) -> list[PlanItem]:
    anchor = plan_anchor(plan)
    return [i for i in plan.items if parse_recurrence(i.recurrence).occurs_on(day, anchor)]


def get_or_create_log(db: Session, user_id: uuid.UUID, day: date) -> DailyLog:
    log = db.scalar(select(DailyLog).where(DailyLog.user_id == user_id, DailyLog.day == day))
    if log is None:
        log = DailyLog(user_id=user_id, day=day)
        db.add(log)
        db.flush()
    return log


def done_item_ids(log: DailyLog | None) -> dict[uuid.UUID, LogEntry]:
    if log is None:
        return {}
    return {e.plan_item_id: e for e in log.entries if e.type == EntryType.PROCEDURE and e.plan_item_id and e.done}


def refresh_log_counts(db: Session, plan: CarePlan | None, log: DailyLog) -> None:
    planned = items_for_day(plan, log.day) if plan else []
    done = done_item_ids(log)
    log.planned_count = len(planned)
    log.done_count = sum(1 for i in planned if i.id in done)


# ------------------------------------------------------------------ формула 2.14
def regularity(db: Session, user_id: uuid.UUID, today: date, window: int = 14) -> float | None:
    """A = Σ w_j·d_j / Σ w_j за останні `window` днів (до сьогодні включно)."""
    plan = active_plan(db, user_id)
    if plan is None:
        return None
    start = max(today - timedelta(days=window - 1), plan_anchor(plan))
    logs = {lg.day: lg for lg in db.scalars(
        select(DailyLog).where(DailyLog.user_id == user_id, DailyLog.day >= start, DailyLog.day <= today))}
    num = den = 0.0
    d = start
    while d <= today:
        done = done_item_ids(logs.get(d))
        for item in items_for_day(plan, d):
            w = 2.0 if item.procedure.category in HEAVY_CATEGORIES else 1.0
            den += w
            num += w if item.id in done else 0.0
        d += timedelta(days=1)
    return round(num / den, 3) if den else None


def streak(db: Session, user_id: uuid.UUID, today: date, limit: int = 365) -> int:
    """Скільки днів поспіль (до сьогодні) виконано всі заплановані кроки.

    Дні без процедур серію не переривають; сьогоднішній незавершений день теж
    не перериває, бо він ще триває."""
    plan = active_plan(db, user_id)
    if plan is None:
        return 0
    anchor = plan_anchor(plan)
    start = max(today - timedelta(days=limit), anchor)
    logs = {lg.day: lg for lg in db.scalars(
        select(DailyLog).where(DailyLog.user_id == user_id, DailyLog.day >= start, DailyLog.day <= today))}
    count = 0
    d = today
    while d >= start:
        items = items_for_day(plan, d)
        if items:
            done = done_item_ids(logs.get(d))
            if all(i.id in done for i in items):
                count += 1
            elif d != today:
                break
        d -= timedelta(days=1)
    return count


def to_float(v: Decimal | float | None) -> float | None:
    return float(v) if v is not None else None
