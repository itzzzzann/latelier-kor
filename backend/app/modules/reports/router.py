from datetime import date, timedelta

from fastapi import APIRouter
from fastapi.responses import Response
from sqlalchemy import select

from app.api.deps import DB, CurrentAccount, CurrentUser
from app.db.models import Measurement, RecStatus, Recommendation
from app.modules.analytics import service as analytics
from app.modules.care import service as care
from app.modules.reports import pdf

router = APIRouter(tags=["reports"])


def _pdf(data: bytes, filename: str) -> Response:
    return Response(data, media_type="application/pdf",
                    headers={"Content-Disposition": f'inline; filename="{filename}"'})


@router.get("/reports/progress.pdf")
def progress(db: DB, acc: CurrentAccount, user: CurrentUser) -> Response:
    f = analytics.latest_forecast(db, user.id)
    goal = (analytics.goal_of(db, f) if f else None) or care.active_goal(db, user.id)
    ms = list(db.scalars(select(Measurement).where(Measurement.user_id == user.id).order_by(Measurement.measured_on)))
    last = ms[-1] if ms else None
    recs = db.scalars(select(Recommendation).where(Recommendation.user_id == user.id,
                                                   Recommendation.status.in_((RecStatus.NEW, RecStatus.ACCEPTED)))
                      .order_by(Recommendation.created_at.desc())).all()
    data = pdf.progress_report(
        name=user.display_name or acc.email, today=care.user_today(user),
        last_length=float(last.length_cm) if last else None,
        velocity_month=float(f.velocity_cm_day) * 30.44 if f else None,
        regularity=care.regularity(db, user.id, care.user_today(user)),
        target=float(goal.target_length_cm) if goal else None,
        goal_date=f.goal_date if f else None, goal_lo=f.goal_date_lo if f else None,
        goal_hi=f.goal_date_hi if f else None,
        actual=[(m.measured_on, float(m.length_cm)) for m in ms],
        forecast=[(p.day, float(p.length_cm), float(p.lo_cm), float(p.hi_cm)) for p in (f.points if f else [])],
        scores={"density": last.density_score, "split_ends": last.split_ends_score, "shine": last.shine_score,
                "smoothness": last.smoothness_score} if last else None,
        advice=[(r.rule_code, r.title) for r in recs],
    )
    return _pdf(data, "latelier-progress.pdf")


@router.get("/reports/weekly-plan.pdf")
def weekly(db: DB, acc: CurrentAccount, user: CurrentUser, week_start: date | None = None) -> Response:
    today = care.user_today(user)
    start = week_start or today - timedelta(days=today.weekday())
    plan = care.active_plan(db, user.id)
    rows = []
    if plan:
        for item in plan.items:
            mask = [item in care.items_for_day(plan, start + timedelta(days=i)) for i in range(7)]
            if any(mask):
                rows.append((item.procedure.name, item.preferred_time.strftime("%H:%M") if item.preferred_time else "—",
                             item.product or "", mask))
    return _pdf(pdf.weekly_plan(name=user.display_name or acc.email, week_start=start, rows=rows),
                "latelier-weekly-plan.pdf")
