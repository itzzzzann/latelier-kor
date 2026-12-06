"""Канали доставки дипломної: Web Push (PWA) і Telegram-бот.

Обидва канали доповнюють стрічку в застосунку: сповіщення з каналом PUSH, крім запису
в стрічці, надсилається на всі підписані браузери і в Telegram, якщо користувач
його під’єднав і ввімкнув (notify_channels містить "TELEGRAM").
"""
from __future__ import annotations

import base64
import json
import logging
import secrets
from functools import lru_cache
from pathlib import Path

import httpx
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.db.models import Notification, PushSubscription, User

log = logging.getLogger("channels")


# ------------------------------------------------------------------ VAPID-ключі
def _b64url(b: bytes) -> str:
    return base64.urlsafe_b64encode(b).rstrip(b"=").decode()


@lru_cache
def vapid_keys() -> tuple[str, str] | None:
    """(публічний, приватний) ключі у форматі base64url. Генеруються один раз і зберігаються на диску."""
    s = get_settings()
    if s.vapid_public_key and s.vapid_private_key:
        return s.vapid_public_key, s.vapid_private_key
    try:
        from cryptography.hazmat.primitives.asymmetric import ec
        from cryptography.hazmat.primitives.serialization import Encoding, PublicFormat
    except ImportError:  # pragma: no cover
        return None
    path = Path(s.keys_dir) / "vapid.json"
    try:
        if path.exists():
            d = json.loads(path.read_text())
            return d["public"], d["private"]
        key = ec.generate_private_key(ec.SECP256R1())
        pub = _b64url(key.public_key().public_bytes(Encoding.X962, PublicFormat.UncompressedPoint))
        priv = _b64url(key.private_numbers().private_value.to_bytes(32, "big"))
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps({"public": pub, "private": priv}))
        path.chmod(0o600)
        return pub, priv
    except OSError:
        log.warning("Не вдалося зберегти VAPID-ключі в %s", path)
        return None


def send_webpush(db: Session, user: User, n: Notification) -> int:
    keys = vapid_keys()
    subs = list(db.scalars(select(PushSubscription).where(PushSubscription.user_id == user.id)))
    if not keys or not subs:
        return 0
    from pywebpush import WebPushException, webpush

    payload = json.dumps({"title": n.title, "body": n.body, "url": n.link or "/today"}, ensure_ascii=False)
    sent = 0
    for sub in subs:
        try:
            webpush({"endpoint": sub.endpoint, "keys": {"p256dh": sub.p256dh, "auth": sub.auth}}, payload,
                    vapid_private_key=keys[1], vapid_claims={"sub": get_settings().vapid_subject}, timeout=10)
            sent += 1
        except WebPushException as exc:
            status = getattr(exc.response, "status_code", None)
            if status in (404, 410):          # підписка більше не дійсна
                db.delete(sub)
            else:
                log.warning("web push failed: %s", exc)
    return sent


# ------------------------------------------------------------------ Telegram
def _tg(method: str, **params) -> dict:
    token = get_settings().telegram_bot_token
    r = httpx.post(f"https://api.telegram.org/bot{token}/{method}", json=params, timeout=40)
    r.raise_for_status()
    return r.json()


def telegram_enabled() -> bool:
    return bool(get_settings().telegram_bot_token)


def new_link_code() -> str:
    return secrets.token_urlsafe(12)


def send_telegram(user: User, n: Notification) -> bool:
    if not telegram_enabled() or not user.telegram_chat_id or "TELEGRAM" not in (user.notify_channels or []):
        return False
    link = f"\n{get_settings().frontend_url}{n.link}" if n.link else ""
    _tg("sendMessage", chat_id=user.telegram_chat_id, text=f"{n.title}\n{n.body}{link}", disable_web_page_preview=True)
    return True


_offset = 0


def poll_telegram(db: Session) -> int:
    """Довге опитування бота: прив’язує чат за кодом з посилання t.me/<бот>?start=<код>."""
    global _offset
    if not telegram_enabled():
        return 0
    data = _tg("getUpdates", offset=_offset, timeout=25, allowed_updates=["message"])
    linked = 0
    for upd in data.get("result", []):
        _offset = max(_offset, upd["update_id"] + 1)
        msg = upd.get("message") or {}
        text = (msg.get("text") or "").strip()
        chat = str((msg.get("chat") or {}).get("id", ""))
        if not chat:
            continue
        if text.startswith("/start"):
            code = text.split(maxsplit=1)[1] if " " in text else ""
            user = db.scalar(select(User).where(User.telegram_link_code == code)) if code else None
            if user is None:
                _tg("sendMessage", chat_id=chat, text="Відкрий L’Atelier Kor → Профіль → Telegram і натисни «Під’єднати», щоб отримати посилання.")
                continue
            user.telegram_chat_id, user.telegram_link_code = chat, None
            if "TELEGRAM" not in (user.notify_channels or []):
                user.notify_channels = [*(user.notify_channels or []), "TELEGRAM"]
            db.commit()
            linked += 1
            _tg("sendMessage", chat_id=chat, text="Готово! Нагадування про догляд і чекіни приходитимуть сюди. Вимкнути можна в профілі застосунку.")
        elif text == "/stop":
            user = db.scalar(select(User).where(User.telegram_chat_id == chat))
            if user:
                user.telegram_chat_id = None
                user.notify_channels = [c for c in (user.notify_channels or []) if c != "TELEGRAM"]
                db.commit()
            _tg("sendMessage", chat_id=chat, text="Нагадування в Telegram вимкнено.")
    return linked
