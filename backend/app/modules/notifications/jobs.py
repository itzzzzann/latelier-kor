"""Періодичні завдання процесу scheduler-worker (ЛР8, процеси 1, 3, 4; N-03, N-04, N-05; BR-12, BR-16)."""
from __future__ import annotations

import logging
from datetime import date, datetime, timedelta, timezone
from zoneinfo import ZoneInfo

from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.db.models import Account, AccountStatus, CheckIn, CheckInStatus, User
from app.modules.care import service as care
from app.modules.notifications.service import notify

log = logging.getLogger("latelier.jobs")


def _local(user: User, now: datetime) -> datetime:
    try:
        return now.astimezone(ZoneInfo(user.timezone))
    except Exception:  # noqa: BLE001
        return now


def _active_users(db: Session) -> list[User]:
    return list(db.scalars(select(User).join(Account).where(Account.status == AccountStatus.ACTIVE)))


def purge_unverified(db: Session, now: datetime | None = None) -> int:
    """BR-16: обліковий запис, не підтверджений за 24 год, видаляється."""
    now = now or datetime.now(timezone.utc)
    limit = now - timedelta(hours=get_settings().verify_token_hours)
    res = db.execute(delete(Account).where(Account.status == AccountStatus.PENDING, Account.created_at < limit))
    db.commit()
    return res.rowcount or 0


def send_reminders(db: Session, now: datetime | None = None, lead_minutes: int = 15) -> int:
    """N-03 за 15 хв до процедури; BR-12 – лише якщо крок ще не відмічено."""
    now = now or datetime.now(timezone.utc)
    sent = 0
    for user in _active_users(db):
        plan = care.active_plan(db, user.id)
        if plan is None:
            continue
        local = _local(user, now)
        day = local.date()
        log_ = care.get_or_create_log(db, user.id, day)
        done = care.done_item_ids(log_)
        for item in care.items_for_day(plan, day):
            if not item.reminder_enabled or item.preferred_time is None or item.id in done:
                continue
            at = datetime.combine(day, item.preferred_time, tzinfo=local.tzinfo)
            if timedelta(0) <= at - local <= timedelta(minutes=lead_minutes):
                if notify(db, "N-03", f"О {item.preferred_time:%H:%M} – «{item.procedure.name}».",
                          user=user, link="/today", dedup_key=f"rem:{item.id}:{day}"):
                    sent += 1
    db.commit()
    return sent


def close_days(db: Session, now: datetime | None = None) -> int:
    """Процес 3: щодня 00:00 – підсумок попереднього дня (% виконання)."""
    now = now or datetime.now(timezone.utc)
    n = 0
    for user in _active_users(db):
        plan = care.active_plan(db, user.id)
        if plan is None:
            continue
        yesterday = _local(user, now).date() - timedelta(days=1)
        lg = care.get_or_create_log(db, user.id, yesterday)
        care.refresh_log_counts(db, plan, lg)
        lg.closed_at = now
        n += 1
    db.commit()
    return n


def weekly_regularity(db: Session, now: datetime | None = None) -> int:
    """N-04: щонеділі, якщо регулярність за 14 днів < 60 % (R-01); не частіше 1 разу на тиждень."""
    now = now or datetime.now(timezone.utc)
    n = 0
    for user in _active_users(db):
        today = _local(user, now).date()
        reg = care.regularity(db, user.id, today)
        if reg is not None and reg < 0.6:
            week = today.isocalendar()
            if notify(db, "N-04", f"За останні 14 днів виконано {reg:.0%} кроків плану. Невеликі щоденні дії "
                                  "дають найбільший результат.", user=user, link="/today",
                      dedup_key=f"reg:{user.id}:{week.year}-{week.week}"):
                n += 1
    db.commit()
    return n


def checkin_due(db: Session, now: datetime | None = None) -> int:
    """N-05: настав день чекіну (кожні CHECKIN_INTERVAL_DAYS днів)."""
    now = now or datetime.now(timezone.utc)
    interval = get_settings().checkin_interval_days
    n = 0
    for user in _active_users(db):
        if care.active_plan(db, user.id) is None:
            continue
        today: date = _local(user, now).date()
        last = db.scalar(select(CheckIn.completed_at).where(CheckIn.user_id == user.id,
                                                             CheckIn.status == CheckInStatus.DONE)
                         .order_by(CheckIn.completed_at.desc()))
        base = last.date() if last else user.created_at.date()
        if (today - base).days >= interval:
            if notify(db, "N-05", "Час чекіну: три фото й вимір довжини оновлять ваш прогноз.", user=user,
                      link="/checkin", dedup_key=f"ci:{user.id}:{today}"):
                n += 1
    db.commit()
    return n
