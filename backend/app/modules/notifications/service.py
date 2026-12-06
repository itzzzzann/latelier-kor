"""Правила оповіщення N-01…N-09 (ЛР8, табл. 6; курсова, табл. 3.3).

Сповіщення спершу записуються в таблицю notifications (outbox), а доставку
виконує deliver_pending(): e-mail через SMTP (або журнал у режимі розробки),
push – через Web Push (у MVP фіксується як доставлене в застосунку).
"""
from __future__ import annotations

import logging
import smtplib
import uuid
from datetime import datetime, timezone
from email.message import EmailMessage

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.db.models import Account, Notification, User

log = logging.getLogger("latelier.notifications")

# код -> (заголовок за замовчуванням, канали)
RULES: dict[str, tuple[str, tuple[str, ...]]] = {
    "N-01": ("Підтвердіть e-mail", ("EMAIL",)),
    "N-02": ("План догляду активовано", ("PUSH", "EMAIL")),
    "N-03": ("Час процедури", ("PUSH",)),
    "N-04": ("Регулярність догляду знизилась", ("PUSH", "EMAIL")),
    "N-05": ("Настав день чекіну", ("PUSH", "EMAIL")),
    "N-06": ("Результат аналізу фото готовий", ("PUSH",)),
    "N-07": ("Відхилення від прогнозу", ("PUSH", "EMAIL")),
    "N-08": ("ШІ-сервіс недоступний", ("EMAIL",)),
    "N-09": ("Ціль досягнута!", ("EMAIL",)),
    "N-10": ("Відновлення пароля", ("EMAIL",)),
}


def notify(
    db: Session,
    code: str,
    body: str,
    *,
    user: User | None = None,
    account: Account | None = None,
    title: str | None = None,
    link: str | None = None,
    dedup_key: str | None = None,
) -> list[Notification]:
    """Створює сповіщення в усіх каналах правила, які дозволив користувач."""
    default_title, channels = RULES[code]
    allowed = set(user.notify_channels) if user is not None and user.notify_channels else set(channels)
    created: list[Notification] = []
    for ch in channels:
        if ch != "EMAIL" and ch not in allowed:
            continue
        key = f"{dedup_key}:{ch}" if dedup_key else None
        if key and db.scalar(select(Notification.id).where(Notification.dedup_key == key)):
            continue
        n = Notification(
            user_id=user.id if user else None,
            account_id=account.id if account else (user.account_id if user else None),
            code=code, channel=ch, title=title or default_title, body=body, link=link, dedup_key=key,
        )
        db.add(n)
        created.append(n)
    # копія в стрічці застосунку
    if user is not None and "PUSH" not in channels:
        db.add(Notification(user_id=user.id, account_id=user.account_id, code=code, channel="INAPP",
                            title=title or default_title, body=body, link=link,
                            sent_at=datetime.now(timezone.utc)))
    db.flush()
    return created


def notify_admins(db: Session, code: str, body: str, dedup_key: str | None = None) -> None:
    from app.db.models import Role
    for acc in db.scalars(select(Account).where(Account.role == Role.ADMIN)):
        notify(db, code, body, account=acc, dedup_key=f"{dedup_key}:{acc.id}" if dedup_key else None)


def _send_email(to: str, subject: str, body: str) -> None:
    s = get_settings()
    if not s.smtp_host:
        log.info("EMAIL to=%s subject=%s\n%s", to, subject, body)
        return
    msg = EmailMessage()
    msg["From"], msg["To"], msg["Subject"] = s.smtp_from, to, subject
    msg.set_content(body)
    with smtplib.SMTP(s.smtp_host, s.smtp_port, timeout=10) as smtp:
        smtp.starttls()
        if s.smtp_user:
            smtp.login(s.smtp_user, s.smtp_password)
        smtp.send_message(msg)


def _external(db: Session, user: User, n: Notification) -> None:
    """Push на пристрої й Telegram; збій зовнішнього каналу не блокує стрічку в застосунку."""
    from app.modules.notifications import channels
    try:
        channels.send_webpush(db, user, n)
    except Exception:  # noqa: BLE001
        log.warning("web push failed for %s", n.id, exc_info=True)
    try:
        channels.send_telegram(user, n)
    except Exception:  # noqa: BLE001
        log.warning("telegram failed for %s", n.id, exc_info=True)


def deliver_pending(db: Session, limit: int = 100) -> int:
    """Доставляє ще не надіслані сповіщення. Викликається воркером щохвилини."""
    pending = db.scalars(
        select(Notification).where(Notification.sent_at.is_(None)).order_by(Notification.created_at).limit(limit)
    ).all()
    sent = 0
    for n in pending:
        try:
            if n.channel == "EMAIL" and n.account_id:
                acc = db.get(Account, n.account_id)
                if acc:
                    link = f"\n\n{get_settings().frontend_url}{n.link}" if n.link else ""
                    _send_email(acc.email, n.title, n.body + link)
            elif n.channel == "PUSH" and n.user_id:
                user = db.get(User, n.user_id)
                if user:
                    _external(db, user, n)
            n.sent_at = datetime.now(timezone.utc)
            sent += 1
        except Exception:  # noqa: BLE001 – доставку буде повторено
            log.exception("delivery failed for %s", n.id)
    db.commit()
    return sent


def user_feed(db: Session, user_id: uuid.UUID, limit: int = 50) -> list[Notification]:
    return list(db.scalars(
        select(Notification)
        .where(Notification.user_id == user_id, Notification.channel.in_(("PUSH", "INAPP")))
        .order_by(Notification.created_at.desc()).limit(limit)
    ))
