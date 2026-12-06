"""Службові команди.

  python -m app.cli seed                       – довідник процедур
  python -m app.cli create-admin EMAIL PASS    – обліковий запис адміністратора
  python -m app.cli demo                       – демо-користувач demo@latelier.local / demo12345
                                                 з історією чекінів (контрольний приклад, розд. 2.6)
"""
import sys
from datetime import date, datetime, timedelta, timezone

from sqlalchemy import select

from app.core.security import hash_password
from app.db.models import (
    Account,
    AccountStatus,
    CareGoal,
    CheckIn,
    CheckInStatus,
    EntryType,
    HairProfile,
    LogEntry,
    Measurement,
    Role,
    User,
)
from app.db.session import SessionLocal
from app.modules.catalog.seed import seed_procedures


def create_admin(email: str, password: str) -> None:
    with SessionLocal() as db:
        acc = db.scalar(select(Account).where(Account.email == email.lower()))
        if acc is None:
            acc = Account(email=email.lower(), password_hash=hash_password(password))
            db.add(acc)
            db.flush()
            db.add(User(account_id=acc.id, display_name="Адміністратор", consent_at=datetime.now(timezone.utc)))
        acc.role, acc.status = Role.ADMIN, AccountStatus.ACTIVE
        db.commit()
    print(f"admin: {email}")


def demo() -> None:
    from app.modules.analytics import service as analytics
    from app.modules.care import service as care

    with SessionLocal() as db:
        seed_procedures(db)
        if db.scalar(select(Account.id).where(Account.email == "demo@latelier.local")):
            print("demo already exists")
            return
        now = datetime.now(timezone.utc)
        acc = Account(email="demo@latelier.local", password_hash=hash_password("demo12345"),
                      status=AccountStatus.ACTIVE)
        db.add(acc)
        db.flush()
        user = User(account_id=acc.id, display_name="Анна", consent_at=now, ai_consent_at=now)
        db.add(user)
        db.flush()
        db.add(HairProfile(user_id=user.id, hair_type="2B", porosity="MEDIUM", thickness="MEDIUM", scalp="NORMAL",
                           heat_styling_per_week=2, base_length_cm=32.0))
        db.add(CareGoal(user_id=user.id, start_length_cm=32.0, target_length_cm=45.0, target_date=date(2027, 6, 1)))
        db.flush()
        plan = care.generate_plan(db, user)
        care.activate_plan(db, user, plan)
        plan.activated_at = datetime(2026, 5, 1, tzinfo=timezone.utc)
        # контрольний приклад (табл. 2.1 курсової)
        series = [(date(2026, 5, 1), 32.0, 4, 3), (date(2026, 5, 31), 33.3, 4, 3), (date(2026, 7, 1), 34.2, 4, 3),
                  (date(2026, 8, 1), 33.9, 4, 4), (date(2026, 8, 31), 34.9, 4, 4), (date(2026, 10, 1), 36.3, 4, 4)]
        for d, length, dens, ends in series:
            ts = datetime(d.year, d.month, d.day, 10, tzinfo=timezone.utc)
            ci = CheckIn(user_id=user.id, status=CheckInStatus.DONE, created_at=ts, completed_at=ts)
            ci.measurement = Measurement(user_id=user.id, measured_on=d, length_cm=length, density_score=dens,
                                         split_ends_score=ends, shine_score=4, smoothness_score=3)
            db.add(ci)
        cut = care.get_or_create_log(db, user.id, date(2026, 8, 1))
        cut.entries.append(LogEntry(type=EntryType.HAIRCUT, cut_length_cm=2.0, note="Підрізання кінчиків"))
        # щоденник за останні 14 днів
        today = care.user_today(user)
        for k in range(14):
            d = today - timedelta(days=k)
            lg = care.get_or_create_log(db, user.id, d)
            for i, item in enumerate(care.items_for_day(plan, d)):
                if (k + i) % 5 != 0:
                    lg.entries.append(LogEntry(type=EntryType.PROCEDURE, plan_item_id=item.id, done=True,
                                               heat_protection_used=True if item.procedure.is_heat else None))
            care.refresh_log_counts(db, plan, lg)
        db.flush()
        analytics.recompute(db, user)
        db.commit()
    print("demo: demo@latelier.local / demo12345")


def main() -> None:
    cmd = sys.argv[1] if len(sys.argv) > 1 else ""
    if cmd == "seed":
        with SessionLocal() as db:
            print(f"procedures added: {seed_procedures(db)}")
    elif cmd == "create-admin" and len(sys.argv) == 4:
        create_admin(sys.argv[2], sys.argv[3])
    elif cmd == "demo":
        demo()
    else:
        print(__doc__)
        sys.exit(1)


if __name__ == "__main__":
    main()
