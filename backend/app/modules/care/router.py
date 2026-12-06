"""Процеси 1–3 (ЛР8): профіль і ціль (Ф2), план (Ф3), щоденний трекінг і щоденник (Ф4)."""
import uuid
from datetime import date, datetime, time, timedelta, timezone
from typing import Literal

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import select

from app.api.deps import DB, CurrentUser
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
)
from app.modules.care import service as svc
from app.modules.care.recurrence import parse_recurrence
from app.modules.notifications.service import notify

router = APIRouter(tags=["care"])

HairType = Literal["1A", "1B", "1C", "2A", "2B", "2C", "3A", "3B", "3C", "4A", "4B", "4C"]


# ------------------------------------------------------------------ профіль і ціль (Ф2)
class ProfileIn(BaseModel):
    hair_type: HairType
    porosity: Literal["LOW", "MEDIUM", "HIGH", "UNKNOWN"]
    thickness: Literal["FINE", "MEDIUM", "COARSE"] | None = None
    scalp: Literal["DRY", "NORMAL", "OILY"] | None = None
    chemical_history: list[str] = []
    heat_styling_per_week: int = Field(0, ge=0, le=14)
    base_length_cm: float = Field(gt=0, le=150)
    target_length_cm: float = Field(gt=0, le=150)
    target_date: date | None = None


class GoalOut(BaseModel):
    id: uuid.UUID
    start_length_cm: float
    target_length_cm: float
    target_date: date | None
    status: str
    created_at: datetime


class ProfileOut(BaseModel):
    hair_type: str
    porosity: str
    thickness: str | None
    scalp: str | None
    chemical_history: list[str]
    heat_styling_per_week: int
    base_length_cm: float
    goal: GoalOut | None


def _goal_out(g: CareGoal | None) -> GoalOut | None:
    if g is None:
        return None
    return GoalOut(id=g.id, start_length_cm=float(g.start_length_cm), target_length_cm=float(g.target_length_cm),
                   target_date=g.target_date, status=g.status.value, created_at=g.created_at)


@router.get("/profile", response_model=ProfileOut | None)
def get_profile(db: DB, user: CurrentUser) -> ProfileOut | None:
    p = db.scalar(select(HairProfile).where(HairProfile.user_id == user.id))
    if p is None:
        return None
    return ProfileOut(hair_type=p.hair_type, porosity=p.porosity, thickness=p.thickness, scalp=p.scalp,
                      chemical_history=p.chemical_history or [], heat_styling_per_week=p.heat_styling_per_week,
                      base_length_cm=float(p.base_length_cm), goal=_goal_out(svc.active_goal(db, user.id)))


@router.put("/profile", response_model=ProfileOut)
def put_profile(data: ProfileIn, db: DB, user: CurrentUser) -> ProfileOut:
    svc.check_goal_realistic(data.base_length_cm, data.target_length_cm, data.target_date, svc.user_today(user))
    p = db.scalar(select(HairProfile).where(HairProfile.user_id == user.id))
    fields = data.model_dump(exclude={"target_length_cm", "target_date"})
    if p is None:
        p = HairProfile(user_id=user.id, **fields)
        db.add(p)
    else:
        for k, v in fields.items():
            setattr(p, k, v)
    goal = svc.active_goal(db, user.id)
    if goal is None or float(goal.target_length_cm) != data.target_length_cm or goal.target_date != data.target_date:
        if goal is not None:
            goal.status = GoalStatus.ARCHIVED
            db.flush()
        db.add(CareGoal(user_id=user.id, start_length_cm=data.base_length_cm,
                        target_length_cm=data.target_length_cm, target_date=data.target_date))
    db.commit()
    return get_profile(db, user)


# ------------------------------------------------------------------ план (Ф3)
class ItemIn(BaseModel):
    procedure_type_id: uuid.UUID
    recurrence: str
    preferred_time: time | None = None
    product: str | None = Field(default=None, max_length=120)
    reminder_enabled: bool = True


class ItemOut(BaseModel):
    id: uuid.UUID
    procedure_type_id: uuid.UUID
    procedure_code: str
    procedure_name: str
    category: str
    is_heat: bool
    recurrence: str
    recurrence_label: str
    preferred_time: time | None
    product: str | None
    reminder_enabled: bool
    source_rule: str | None


class PlanOut(BaseModel):
    id: uuid.UUID
    status: str
    created_at: datetime
    activated_at: datetime | None
    items: list[ItemOut]


def item_out(i: PlanItem) -> ItemOut:
    return ItemOut(id=i.id, procedure_type_id=i.procedure_type_id, procedure_code=i.procedure.code,
                   procedure_name=i.procedure.name, category=i.procedure.category, is_heat=i.procedure.is_heat,
                   recurrence=i.recurrence, recurrence_label=parse_recurrence(i.recurrence).label(),
                   preferred_time=i.preferred_time, product=i.product, reminder_enabled=i.reminder_enabled,
                   source_rule=i.source_rule)


def plan_out(p: CarePlan) -> PlanOut:
    return PlanOut(id=p.id, status=p.status.value, created_at=p.created_at, activated_at=p.activated_at,
                   items=[item_out(i) for i in p.items])


def _own_plan(db: DB, user: CurrentUser, plan_id: uuid.UUID) -> CarePlan:
    plan = db.get(CarePlan, plan_id)
    if plan is None or plan.user_id != user.id:
        raise HTTPException(404, "План не знайдено")
    return plan


@router.get("/plan", response_model=PlanOut | None)
def get_plan(db: DB, user: CurrentUser) -> PlanOut | None:
    plan = svc.active_plan(db, user.id) or db.scalar(
        select(CarePlan).where(CarePlan.user_id == user.id, CarePlan.status == PlanStatus.DRAFT)
        .order_by(CarePlan.created_at.desc()))
    return plan_out(plan) if plan else None


@router.post("/plan/generate", response_model=PlanOut, status_code=201)
def generate(db: DB, user: CurrentUser) -> PlanOut:
    plan = svc.generate_plan(db, user)
    db.commit()
    db.refresh(plan)
    return plan_out(plan)


@router.put("/plan/{plan_id}/items", response_model=PlanOut)
def replace_items(plan_id: uuid.UUID, items: list[ItemIn], db: DB, user: CurrentUser) -> PlanOut:
    plan = _own_plan(db, user, plan_id)
    if plan.status == PlanStatus.ARCHIVED:
        raise HTTPException(409, "Архівний план не редагується")
    for it in items:
        svc.validate_item(db, it.procedure_type_id, it.recurrence)
    plan.items.clear()
    db.flush()
    for pos, it in enumerate(items):
        plan.items.append(PlanItem(position=pos, **it.model_dump()))
    db.commit()
    db.refresh(plan)
    return plan_out(plan)


@router.post("/plan/{plan_id}/items", response_model=PlanOut, status_code=201)
def add_item(plan_id: uuid.UUID, it: ItemIn, db: DB, user: CurrentUser) -> PlanOut:
    plan = _own_plan(db, user, plan_id)
    svc.validate_item(db, it.procedure_type_id, it.recurrence)
    plan.items.append(PlanItem(position=len(plan.items), **it.model_dump()))
    db.commit()
    db.refresh(plan)
    return plan_out(plan)


@router.patch("/plan/items/{item_id}", response_model=ItemOut)
def update_item(item_id: uuid.UUID, it: ItemIn, db: DB, user: CurrentUser) -> ItemOut:
    item = db.get(PlanItem, item_id)
    if item is None or item.plan.user_id != user.id:
        raise HTTPException(404, "Крок не знайдено")
    svc.validate_item(db, it.procedure_type_id, it.recurrence)
    for k, v in it.model_dump().items():
        setattr(item, k, v)
    db.commit()
    db.refresh(item)
    return item_out(item)


@router.delete("/plan/items/{item_id}", status_code=204)
def delete_item(item_id: uuid.UUID, db: DB, user: CurrentUser) -> None:
    item = db.get(PlanItem, item_id)
    if item is None or item.plan.user_id != user.id:
        raise HTTPException(404, "Крок не знайдено")
    db.delete(item)
    db.commit()


@router.post("/plan/{plan_id}/activate", response_model=PlanOut)
def activate(plan_id: uuid.UUID, db: DB, user: CurrentUser) -> PlanOut:
    plan = svc.activate_plan(db, user, _own_plan(db, user, plan_id))
    notify(db, "N-02", f"Ваш план догляду активовано: {len(plan.items)} кроків. Нагадування надходитимуть "
                       "за 15 хвилин до процедури.", user=user, link="/plan")
    db.commit()
    db.refresh(plan)
    return plan_out(plan)


# ------------------------------------------------------------------ «Сьогодні» (Ф4)
class TodayItem(BaseModel):
    item: ItemOut
    done: bool
    heat_protection_used: bool | None


class TodayOut(BaseModel):
    day: date
    items: list[TodayItem]
    done_count: int
    planned_count: int
    note: str | None
    rating: int | None
    regularity_14d: float | None
    streak_days: int = 0


@router.get("/today", response_model=TodayOut)
def today(db: DB, user: CurrentUser, day: date | None = None) -> TodayOut:
    d = day or svc.user_today(user)
    plan = svc.active_plan(db, user.id)
    log = db.scalar(select(DailyLog).where(DailyLog.user_id == user.id, DailyLog.day == d))
    done = svc.done_item_ids(log)
    items = svc.items_for_day(plan, d) if plan else []
    note = next((e for e in (log.entries if log else []) if e.type == EntryType.NOTE), None)
    out = [TodayItem(item=item_out(i), done=i.id in done,
                     heat_protection_used=done[i.id].heat_protection_used if i.id in done else None)
           for i in sorted(items, key=lambda x: (x.preferred_time or time(23, 59), x.position))]
    return TodayOut(day=d, items=out, done_count=sum(1 for x in out if x.done), planned_count=len(out),
                    note=note.note if note else None, rating=note.rating if note else None,
                    regularity_14d=svc.regularity(db, user.id, svc.user_today(user)),
                    streak_days=svc.streak(db, user.id, svc.user_today(user)))


class CheckIn_(BaseModel):
    plan_item_id: uuid.UUID
    day: date | None = None
    done: bool = True
    heat_protection_used: bool | None = None


@router.post("/today/check", response_model=TodayOut)
def check_item(data: CheckIn_, db: DB, user: CurrentUser) -> TodayOut:
    d = data.day or svc.user_today(user)
    if d > svc.user_today(user):
        raise HTTPException(422, "Не можна відмітити крок у майбутньому")
    item = db.get(PlanItem, data.plan_item_id)
    if item is None or item.plan.user_id != user.id:
        raise HTTPException(404, "Крок не знайдено")
    log = svc.get_or_create_log(db, user.id, d)
    entry = next((e for e in log.entries if e.type == EntryType.PROCEDURE and e.plan_item_id == item.id), None)
    if entry is None:
        entry = LogEntry(type=EntryType.PROCEDURE, plan_item_id=item.id)
        log.entries.append(entry)
    entry.done = data.done
    entry.heat_protection_used = data.heat_protection_used if item.procedure.is_heat else None
    svc.refresh_log_counts(db, svc.active_plan(db, user.id), log)
    db.commit()
    return today(db, user, d)


class NoteIn(BaseModel):
    day: date | None = None
    note: str | None = Field(default=None, max_length=500)
    rating: int | None = Field(default=None, ge=1, le=5)


@router.put("/today/note", response_model=TodayOut)
def put_note(data: NoteIn, db: DB, user: CurrentUser) -> TodayOut:
    d = data.day or svc.user_today(user)
    log = svc.get_or_create_log(db, user.id, d)
    entry = next((e for e in log.entries if e.type == EntryType.NOTE), None)
    if entry is None:
        entry = LogEntry(type=EntryType.NOTE)
        log.entries.append(entry)
    entry.note, entry.rating = data.note, data.rating
    db.commit()
    return today(db, user, d)


class HaircutIn(BaseModel):
    day: date | None = None
    cut_length_cm: float = Field(gt=0, le=50)
    note: str | None = Field(default=None, max_length=500)


@router.post("/diary/haircut", status_code=201)
def add_haircut(data: HaircutIn, db: DB, user: CurrentUser) -> dict:
    d = data.day or svc.user_today(user)
    log = svc.get_or_create_log(db, user.id, d)
    log.entries.append(LogEntry(type=EntryType.HAIRCUT, cut_length_cm=data.cut_length_cm, note=data.note))
    db.commit()
    return {"day": d, "cut_length_cm": data.cut_length_cm}


class EntryOut(BaseModel):
    id: uuid.UUID
    type: str
    procedure_name: str | None
    done: bool
    heat_protection_used: bool | None
    note: str | None
    rating: int | None
    cut_length_cm: float | None
    created_at: datetime


class DayOut(BaseModel):
    day: date
    planned_count: int
    done_count: int
    entries: list[EntryOut]


@router.get("/diary", response_model=list[DayOut])
def diary(db: DB, user: CurrentUser, date_from: date | None = Query(None, alias="from"),
          date_to: date | None = Query(None, alias="to")) -> list[DayOut]:
    to = date_to or svc.user_today(user)
    frm = date_from or to - timedelta(days=30)
    names = {}
    plan = svc.active_plan(db, user.id)
    if plan:
        names = {i.id: i.procedure.name for i in plan.items}
    out = []
    for lg in db.scalars(select(DailyLog).where(DailyLog.user_id == user.id, DailyLog.day >= frm,
                                                DailyLog.day <= to).order_by(DailyLog.day.desc())):
        entries = [EntryOut(id=e.id, type=e.type.value,
                            procedure_name=names.get(e.plan_item_id) if e.plan_item_id else None,
                            done=e.done, heat_protection_used=e.heat_protection_used, note=e.note,
                            rating=e.rating, cut_length_cm=svc.to_float(e.cut_length_cm), created_at=e.created_at)
                   for e in sorted(lg.entries, key=lambda e: e.created_at or datetime.now(timezone.utc))]
        out.append(DayOut(day=lg.day, planned_count=lg.planned_count, done_count=lg.done_count, entries=entries))
    return out
