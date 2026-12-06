"""Процес 5 «Прогноз відрощування і рекомендації» (ЛР8, рис. А.6): BR-08, BR-10, BR-11, N-07, N-09."""
from __future__ import annotations

import uuid
from datetime import date, datetime, timedelta, timezone

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.db.models import (
    CareGoal,
    DailyLog,
    EntryType,
    Forecast,
    ForecastPoint,
    GoalStatus,
    HairProfile,
    LogEntry,
    Measurement,
    RecStatus,
    Recommendation,
    User,
)
from app.modules.analytics import engine
from app.modules.analytics.rules import Context, evaluate
from app.modules.care import service as care
from app.modules.notifications.service import notify

MIN_POINTS = 2        # BR-08
MIN_SPAN_DAYS = 14    # BR-08
MAX_SHOWN = 3


class Deferred(Exception):
    def __init__(self, message: str, missing: dict):
        super().__init__(message)
        self.message, self.missing = message, missing


def _measurements(db: Session, user_id: uuid.UUID) -> list[Measurement]:
    return list(db.scalars(select(Measurement).where(Measurement.user_id == user_id).order_by(Measurement.measured_on)))


def ANCHORED() -> bool:  # noqa: N802
    """Уточнений інтервал (опора на тренд) – за замовчуванням; FORECAST_ANCHOR=last – формули курсової."""
    return get_settings().forecast_anchor == "trend"


def _haircuts(db: Session, user_id: uuid.UUID) -> list[engine.Haircut]:
    rows = db.execute(
        select(DailyLog.day, LogEntry.cut_length_cm).join(LogEntry)
        .where(DailyLog.user_id == user_id, LogEntry.type == EntryType.HAIRCUT)
    ).all()
    return [engine.Haircut(d, float(c)) for d, c in rows if c]


def latest_forecast(db: Session, user_id: uuid.UUID) -> Forecast | None:
    return db.scalar(select(Forecast).where(Forecast.user_id == user_id).order_by(Forecast.created_at.desc()))


def _heat_unprotected_share(db: Session, user_id: uuid.UUID, since: date) -> float | None:
    rows = db.execute(
        select(LogEntry.heat_protection_used).join(DailyLog)
        .where(DailyLog.user_id == user_id, DailyLog.day >= since, LogEntry.type == EntryType.PROCEDURE,
               LogEntry.done, LogEntry.heat_protection_used.is_not(None))
    ).scalars().all()
    if not rows:
        return None
    return sum(1 for r in rows if not r) / len(rows)


def recompute(db: Session, user: User, *, stale: bool = False) -> Forecast:
    """Перераховує прогноз після нового виміру. Кидає Deferred, якщо даних замало (BR-08)."""
    ms = _measurements(db, user.id)
    span = (ms[-1].measured_on - ms[0].measured_on).days if ms else 0
    if len(ms) < MIN_POINTS or span < MIN_SPAN_DAYS:
        raise Deferred(
            "Для прогнозу потрібно щонайменше 2 чекіни з інтервалом від 14 днів.",
            {"check_ins": max(0, MIN_POINTS - len(ms)), "days": max(0, MIN_SPAN_DAYS - span)},
        )
    cuts = _haircuts(db, user.id)
    obs = [engine.Observation(m.measured_on, float(m.length_cm)) for m in ms]
    est = engine.estimate(obs, cuts)

    # BR-10 / формула 2.13: порівнюємо останній вимір із прогнозом, побудованим без нього
    dev_e, dev_flag = None, False
    if len(obs) >= 3:
        before = engine.estimate(obs[:-1], [c for c in cuts if c.day <= obs[-2].day])
        cut_after = sum(c.cut_cm for c in cuts if obs[-2].day < c.day <= obs[-1].day)
        adj = engine.Observation(obs[-1].day, obs[-1].length_cm + cut_after)
        dev_e, _, dev_flag = engine.deviation(before, adj, ANCHORED())

    goal = care.active_goal(db, user.id)
    gd = engine.goal_date(est, float(goal.target_length_cm), ANCHORED()) if goal else None
    today = care.user_today(user)
    reg = care.regularity(db, user.id, today)
    last = ms[-1]
    prev = ms[-2] if len(ms) > 1 else None
    factors = {
        "regularity": reg,
        "velocity_cm_month": round(est.v_cm_month, 3),
        "haircuts_cm": round(sum(c.cut_cm for c in cuts), 1),
        "heat_unprotected_share": _heat_unprotected_share(db, user.id, today - timedelta(days=30)),
        "split_ends": last.split_ends_score,
        "density": last.density_score,
        "density_prev": prev.density_score if prev else None,
    }
    f = Forecast(
        user_id=user.id, goal_id=goal.id if goal else None, n_points=est.n,
        velocity_cm_day=est.v_hat, sigma_v=est.sigma_v, last_length_cm=est.last_length, last_date=est.last_day,
        goal_date=gd[0] if gd else None, goal_date_lo=gd[1] if gd else None, goal_date_hi=gd[2] if gd else None,
        deviation_cm=dev_e, deviation_flag=dev_flag, regularity=reg, is_stale=stale, factors=factors,
    )
    until = max(gd[2] if gd else est.last_day, est.last_day + timedelta(days=90))
    for d, l_hat, lo, hi in engine.curve(est, min(until, est.last_day + timedelta(days=730)), anchored=ANCHORED()):
        f.points.append(ForecastPoint(day=d, length_cm=round(l_hat, 2), lo_cm=round(lo, 2), hi_cm=round(hi, 2)))
    db.add(f)
    db.flush()

    # ціль досягнута → звіт П1 і N-09
    if goal and float(last.length_cm) >= float(goal.target_length_cm):
        goal.status = GoalStatus.ACHIEVED
        goal.achieved_at = datetime.now(timezone.utc)
        notify(db, "N-09", f"Вітаємо! Довжина {float(last.length_cm):.1f} см – ціль досягнута. "
                           "Підсумковий звіт про прогрес доступний у застосунку.", user=user,
               link="/reports/progress", dedup_key=f"goal:{goal.id}")
    if dev_flag:
        sign = "менша" if dev_e < 0 else "більша"
        notify(db, "N-07", f"Фактична довжина на {abs(dev_e):.1f} см {sign} за прогноз. "
                           "Перегляньте пояснення й поради.", user=user, link="/forecast",
               dedup_key=f"dev:{f.id}")
    generate_recommendations(db, user, f)
    return f


def generate_recommendations(db: Session, user: User, f: Forecast) -> list[Recommendation]:
    ms = _measurements(db, user.id)
    last = ms[-1] if ms else None
    prev = ms[-2] if len(ms) > 1 else None
    profile = db.scalar(select(HairProfile).where(HairProfile.user_id == user.id))
    plan = care.active_plan(db, user.id)
    codes = {i.procedure.code for i in plan.items} if plan else set()
    trims = db.scalars(select(DailyLog.day).join(LogEntry).where(
        DailyLog.user_id == user.id, LogEntry.type == EntryType.HAIRCUT).order_by(DailyLog.day.desc())).first()
    ctx = Context(
        regularity=float(f.regularity) if f.regularity is not None else None,
        deviation_cm=float(f.deviation_cm) if f.deviation_cm is not None else None,
        deviation_flag=f.deviation_flag,
        velocity_cm_month=float(f.velocity_cm_day) * 30.44,
        n_points=f.n_points,
        split_ends=last.split_ends_score if last else None,
        shine=last.shine_score if last else None,
        smoothness=last.smoothness_score if last else None,
        density=last.density_score if last else None,
        prev_density=prev.density_score if prev else None,
        heat_unprotected_share=(f.factors or {}).get("heat_unprotected_share"),
        days_since_trim=(care.user_today(user) - trims).days if trims else None,
        scalp=profile.scalp if profile else None,
        plan_codes=codes,
    )
    open_codes = set(db.scalars(select(Recommendation.rule_code).where(
        Recommendation.user_id == user.id, Recommendation.status.in_((RecStatus.NEW, RecStatus.SNOOZED)))))
    created = []
    for a in evaluate(ctx):
        if a.code in open_codes:
            continue
        if len(open_codes) + len(created) >= MAX_SHOWN:
            break
        r = Recommendation(user_id=user.id, forecast_id=f.id, rule_code=a.code, title=a.title,
                           explanation=a.explanation, action=a.action, medical=a.medical)
        db.add(r)
        created.append(r)
    db.flush()
    return created


def goal_of(db: Session, f: Forecast) -> CareGoal | None:
    return db.get(CareGoal, f.goal_id) if f.goal_id else None
