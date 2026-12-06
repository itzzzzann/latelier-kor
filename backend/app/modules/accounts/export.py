"""FR-23 / NFR-13: експорт персональних даних користувача у форматі JSON."""
from sqlalchemy import inspect, select
from sqlalchemy.orm import Session

from app.db.models import (
    Account,
    CareGoal,
    CarePlan,
    CheckIn,
    DailyLog,
    Forecast,
    HairProfile,
    Measurement,
    Notification,
    Recommendation,
    User,
)

_SKIP = {"password_hash"}


def _row(obj) -> dict:
    out = {}
    for col in inspect(obj).mapper.column_attrs:
        if col.key in _SKIP:
            continue
        v = getattr(obj, col.key)
        out[col.key] = v.value if hasattr(v, "value") else (str(v) if v is not None and not isinstance(
            v, (int, float, bool, str, list, dict)) else v)
    return out


def export_user_data(db: Session, acc: Account, user: User) -> dict:
    uid = user.id

    def rows(model, *where):
        return [_row(o) for o in db.scalars(select(model).where(*where))]

    plans = []
    for p in db.scalars(select(CarePlan).where(CarePlan.user_id == uid)):
        d = _row(p)
        d["items"] = [{**_row(i), "procedure": i.procedure.name} for i in p.items]
        plans.append(d)
    logs = []
    for lg in db.scalars(select(DailyLog).where(DailyLog.user_id == uid).order_by(DailyLog.day)):
        d = _row(lg)
        d["entries"] = [_row(e) for e in lg.entries]
        logs.append(d)
    checkins = []
    for c in db.scalars(select(CheckIn).where(CheckIn.user_id == uid).order_by(CheckIn.created_at)):
        d = _row(c)
        d["photos"] = [_row(ph) for ph in c.photos]
        checkins.append(d)
    return {
        "account": _row(acc),
        "user": _row(user),
        "hair_profile": rows(HairProfile, HairProfile.user_id == uid),
        "goals": rows(CareGoal, CareGoal.user_id == uid),
        "plans": plans,
        "daily_logs": logs,
        "check_ins": checkins,
        "measurements": rows(Measurement, Measurement.user_id == uid),
        "forecasts": rows(Forecast, Forecast.user_id == uid),
        "recommendations": rows(Recommendation, Recommendation.user_id == uid),
        "notifications": rows(Notification, Notification.user_id == uid),
    }
