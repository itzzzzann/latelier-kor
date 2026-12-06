"""Процес scheduler-worker: періодичні завдання й доставка сповіщень."""
import logging

from apscheduler.schedulers.blocking import BlockingScheduler

from app.db.session import SessionLocal
from app.modules.notifications import channels, jobs
from app.modules.notifications.service import deliver_pending

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(name)s %(levelname)s %(message)s")


def _run(fn):
    def wrapper():
        with SessionLocal() as db:
            try:
                fn(db)
            except Exception:  # noqa: BLE001
                logging.getLogger("latelier.worker").exception("job %s failed", fn.__name__)
    wrapper.__name__ = fn.__name__
    return wrapper


def main() -> None:
    s = BlockingScheduler(timezone="UTC")
    s.add_job(_run(deliver_pending), "interval", minutes=1)
    s.add_job(_run(jobs.send_reminders), "interval", minutes=5)
    s.add_job(_run(jobs.purge_unverified), "interval", hours=1)
    s.add_job(_run(jobs.close_days), "cron", minute=5)          # щогодини: «00:05» у кожному часовому поясі
    s.add_job(_run(jobs.weekly_regularity), "cron", day_of_week="sun", hour=17)   # ≈19:00 за Києвом
    s.add_job(_run(jobs.checkin_due), "cron", hour=8)                             # ≈10:00 за Києвом
    s.add_job(_run(channels.poll_telegram), "interval", seconds=30)               # Telegram-бот (якщо налаштовано)
    s.start()


if __name__ == "__main__":
    main()
