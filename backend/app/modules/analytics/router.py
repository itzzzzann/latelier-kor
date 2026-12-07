"""Прогноз (Ф6) і рекомендації."""
import uuid
from datetime import date, datetime, timedelta

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select

from app.api.deps import DB, AdminAccount, CurrentUser
from app.db.models import Measurement, PlanItem, ProcedureType, RecStatus, Recommendation
from app.modules.analytics import service as svc
from app.modules.care import service as care

router = APIRouter(tags=["analytics"])


class PointOut(BaseModel):
    day: date
    length_cm: float
    lo_cm: float
    hi_cm: float


class ActualOut(BaseModel):
    day: date
    length_cm: float
    density_score: int | None
    split_ends_score: int | None


class ForecastOut(BaseModel):
    status: str                      # READY | DEFERRED
    message: str | None = None
    missing: dict | None = None
    id: uuid.UUID | None = None
    created_at: datetime | None = None
    velocity_cm_month: float | None = None
    sigma_cm_month: float | None = None
    last_length_cm: float | None = None
    last_date: date | None = None
    target_length_cm: float | None = None
    goal_date: date | None = None
    goal_date_lo: date | None = None
    goal_date_hi: date | None = None
    deviation_cm: float | None = None
    deviation_flag: bool = False
    regularity: float | None = None
    is_stale: bool = False
    factors: dict | None = None
    points: list[PointOut] = []
    actual: list[ActualOut] = []


def _actual(db: DB, user_id: uuid.UUID) -> list[ActualOut]:
    return [ActualOut(day=m.measured_on, length_cm=float(m.length_cm), density_score=m.density_score,
                      split_ends_score=m.split_ends_score)
            for m in db.scalars(select(Measurement).where(Measurement.user_id == user_id)
                                .order_by(Measurement.measured_on))]


def forecast_out(db: DB, user_id: uuid.UUID) -> ForecastOut:
    f = svc.latest_forecast(db, user_id)
    actual = _actual(db, user_id)
    if f is None:
        n = len(actual)
        span = (actual[-1].day - actual[0].day).days if n else 0
        return ForecastOut(status="DEFERRED", message="Для прогнозу потрібно щонайменше 2 чекіни з інтервалом від 14 днів.",
                           missing={"check_ins": max(0, 2 - n), "days": max(0, 14 - span)}, actual=actual)
    g = svc.goal_of(db, f)
    return ForecastOut(
        status="READY", id=f.id, created_at=f.created_at,
        velocity_cm_month=round(float(f.velocity_cm_day) * 30.44, 3),
        sigma_cm_month=round(float(f.sigma_v) * 30.44, 3),
        last_length_cm=float(f.last_length_cm), last_date=f.last_date,
        target_length_cm=float(g.target_length_cm) if g else None,
        goal_date=f.goal_date, goal_date_lo=f.goal_date_lo, goal_date_hi=f.goal_date_hi,
        deviation_cm=float(f.deviation_cm) if f.deviation_cm is not None else None,
        deviation_flag=f.deviation_flag, regularity=float(f.regularity) if f.regularity is not None else None,
        is_stale=f.is_stale, factors=f.factors,
        points=[PointOut(day=p.day, length_cm=float(p.length_cm), lo_cm=float(p.lo_cm), hi_cm=float(p.hi_cm))
                for p in f.points],
        actual=actual,
    )


@router.get("/forecast", response_model=ForecastOut)
def get_forecast(db: DB, user: CurrentUser) -> ForecastOut:
    return forecast_out(db, user.id)


@router.post("/forecast/recompute", response_model=ForecastOut)
def recompute(db: DB, user: CurrentUser) -> ForecastOut:
    try:
        svc.recompute(db, user)
        db.commit()
    except svc.Deferred:
        db.rollback()
    return forecast_out(db, user.id)


# ------------------------------------------------------------------ рекомендації
class RecOut(BaseModel):
    id: uuid.UUID
    rule_code: str
    title: str
    explanation: str
    action: dict | None
    action_label: str | None
    medical: bool
    status: str
    created_at: datetime


class RejectIn(BaseModel):
    reason: str | None = Field(default=None, max_length=300)


def rec_out(db: DB, r: Recommendation) -> RecOut:
    label = None
    if r.action and r.action.get("procedure_code"):
        p = db.scalar(select(ProcedureType).where(ProcedureType.code == r.action["procedure_code"]))
        label = p.name if p else None
    return RecOut(id=r.id, rule_code=r.rule_code, title=r.title, explanation=r.explanation, action=r.action,
                  action_label=label, medical=r.medical, status=r.status.value, created_at=r.created_at)


@router.get("/recommendations", response_model=list[RecOut])
def list_recs(db: DB, user: CurrentUser, include_closed: bool = False) -> list[RecOut]:
    today = care.user_today(user)
    q = select(Recommendation).where(Recommendation.user_id == user.id).order_by(Recommendation.created_at.desc())
    out = []
    for r in db.scalars(q):
        if r.status == RecStatus.SNOOZED and r.snoozed_until and r.snoozed_until <= today:
            r.status = RecStatus.NEW
        if include_closed or r.status == RecStatus.NEW:
            out.append(rec_out(db, r))
    db.commit()
    return out


def _own(db: DB, user: CurrentUser, rid: uuid.UUID) -> Recommendation:
    r = db.get(Recommendation, rid)
    if r is None or r.user_id != user.id:
        raise HTTPException(404, "Пораду не знайдено")
    return r


@router.post("/recommendations/{rid}/accept", response_model=RecOut)
def accept(rid: uuid.UUID, db: DB, user: CurrentUser) -> RecOut:
    r = _own(db, user, rid)
    if r.medical:
        raise HTTPException(409, {"code": "BR-11", "message": "Медична порада не змінює план автоматично. "
                                                              "Зверніться до трихолога."})
    if r.action and r.action.get("procedure_code"):
        plan = care.active_plan(db, user.id)
        if plan is None:
            raise HTTPException(409, "Немає активного плану")
        proc = db.scalar(select(ProcedureType).where(ProcedureType.code == r.action["procedure_code"]))
        if proc and not any(i.procedure_type_id == proc.id for i in plan.items):
            care.validate_item(db, proc.id, r.action["recurrence"])
            plan.items.append(PlanItem(procedure_type_id=proc.id, recurrence=r.action["recurrence"],
                                       preferred_time=proc.default_time, position=len(plan.items),
                                       source_rule=r.rule_code))
    r.status = RecStatus.ACCEPTED
    db.commit()
    return rec_out(db, r)


@router.post("/recommendations/{rid}/reject", response_model=RecOut)
def reject(rid: uuid.UUID, data: RejectIn, db: DB, user: CurrentUser) -> RecOut:
    r = _own(db, user, rid)
    r.status, r.reject_reason = RecStatus.REJECTED, data.reason
    db.commit()
    return rec_out(db, r)


@router.post("/recommendations/{rid}/snooze", response_model=RecOut)
def snooze(rid: uuid.UUID, db: DB, user: CurrentUser) -> RecOut:
    r = _own(db, user, rid)
    r.status, r.snoozed_until = RecStatus.SNOOZED, care.user_today(user) + timedelta(days=7)
    db.commit()
    return rec_out(db, r)


@router.get("/health-index")
def get_health_index(db: DB, user: CurrentUser) -> dict:
    """Індекс стану волосся 0–100 (дипломна, за мотивами US 2021/0366614 A1)."""
    return svc.health_for_user(db, user)


@router.get("/admin/rules")
def rules_feedback(_: AdminAccount, db: DB) -> list[dict]:
    """Як користувачі реагують на кожне правило і як це змінює його пріоритет."""
    fb = svc.rule_feedback(db)
    out = []
    for code, (acc, rej) in sorted(fb.items()):
        out.append({"code": code, "accepted": acc, "rejected": rej,
                    "acceptance": round(svc.acceptance(acc, rej), 3),
                    "penalty": round(svc.FEEDBACK_WEIGHT * (1 - svc.acceptance(acc, rej)), 2)})
    return out
