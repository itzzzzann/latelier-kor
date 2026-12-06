"""Залученість і зворотний зв’язок: анкета SUS, підписки Web Push, прив’язка Telegram."""
from __future__ import annotations

import math
import statistics
from decimal import Decimal

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import delete, func, select

from app.api.deps import DB, AdminAccount, CurrentUser
from app.core.config import get_settings
from app.db.models import PushSubscription, SusResponse
from app.modules.notifications import channels

router = APIRouter(tags=["engagement"])

SUS_ITEMS = [
    "Думаю, я хотіла б користуватися цим застосунком регулярно",
    "Застосунок здався мені надто складним",
    "Ним було легко користуватися",
    "Мені знадобилася б допомога, щоб розібратися в застосунку",
    "Функції застосунку добре поєднані між собою",
    "У застосунку забагато непослідовності",
    "Більшість людей, думаю, швидко навчаться ним користуватися",
    "Застосунок незручний у використанні",
    "Я почувалася впевнено, користуючись ним",
    "Мені довелося багато чого вивчити, перш ніж почати",
]


def sus_score(answers: list[int]) -> float:
    """Бал SUS (Brooke, 1996): непарні – (a − 1), парні – (5 − a), сума × 2,5."""
    if len(answers) != 10 or not all(1 <= a <= 5 for a in answers):
        raise ValueError("Потрібно 10 відповідей від 1 до 5")
    total = sum((a - 1) if i % 2 == 0 else (5 - a) for i, a in enumerate(answers))
    return total * 2.5


class SusIn(BaseModel):
    answers: list[int] = Field(min_length=10, max_length=10)
    comment: str | None = Field(default=None, max_length=2000)


@router.get("/feedback/sus")
def sus_form(user: CurrentUser, db: DB) -> dict:
    last = db.scalar(select(SusResponse).where(SusResponse.user_id == user.id).order_by(SusResponse.created_at.desc()))
    return {"items": SUS_ITEMS, "last_score": float(last.score) if last else None}


@router.post("/feedback/sus", status_code=201)
def sus_submit(data: SusIn, user: CurrentUser, db: DB) -> dict:
    try:
        score = sus_score(data.answers)
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc
    db.add(SusResponse(user_id=user.id, answers=data.answers, score=Decimal(str(score)), comment=data.comment))
    db.commit()
    return {"score": score}


@router.get("/admin/sus")
def sus_stats(_: AdminAccount, db: DB) -> dict:
    rows = list(db.scalars(select(SusResponse).order_by(SusResponse.created_at.desc())))
    scores = [float(r.score) for r in rows]
    n = len(scores)
    mean = statistics.fmean(scores) if scores else None
    ci = 1.96 * statistics.stdev(scores) / math.sqrt(n) if n > 1 else None
    per_item = [round(statistics.fmean(r.answers[i] for r in rows), 2) for i in range(10)] if rows else []
    return {
        "n": n, "mean": round(mean, 1) if mean is not None else None, "ci95": round(ci, 1) if ci else None,
        "items": SUS_ITEMS, "per_item": per_item,
        "comments": [{"score": float(r.score), "comment": r.comment, "created_at": r.created_at} for r in rows if r.comment][:50],
    }


# ------------------------------------------------------------------ Web Push
class SubIn(BaseModel):
    endpoint: str = Field(max_length=2000)
    keys: dict[str, str]


@router.get("/push/key")
def push_key() -> dict:
    keys = channels.vapid_keys()
    return {"public_key": keys[0] if keys else None}


@router.post("/push/subscribe", status_code=201)
def push_subscribe(data: SubIn, user: CurrentUser, db: DB) -> dict:
    if not data.keys.get("p256dh") or not data.keys.get("auth"):
        raise HTTPException(422, "Неповна підписка браузера")
    sub = db.scalar(select(PushSubscription).where(PushSubscription.endpoint == data.endpoint))
    if sub is None:
        sub = PushSubscription(user_id=user.id, endpoint=data.endpoint, p256dh=data.keys["p256dh"], auth=data.keys["auth"])
        db.add(sub)
    else:
        sub.user_id, sub.p256dh, sub.auth = user.id, data.keys["p256dh"], data.keys["auth"]
    db.commit()
    count = db.scalar(select(func.count()).select_from(PushSubscription).where(PushSubscription.user_id == user.id))
    return {"devices": count}


@router.post("/push/unsubscribe")
def push_unsubscribe(data: SubIn, user: CurrentUser, db: DB) -> dict:
    db.execute(delete(PushSubscription).where(PushSubscription.user_id == user.id, PushSubscription.endpoint == data.endpoint))
    db.commit()
    return {"ok": True}


# ------------------------------------------------------------------ Telegram
@router.post("/telegram/link")
def telegram_link(user: CurrentUser, db: DB) -> dict:
    s = get_settings()
    if not channels.telegram_enabled() or not s.telegram_bot_username:
        raise HTTPException(409, "Telegram-бот ще не налаштовано на сервері")
    user.telegram_link_code = channels.new_link_code()
    db.commit()
    return {"url": f"https://t.me/{s.telegram_bot_username}?start={user.telegram_link_code}"}


@router.delete("/telegram/link")
def telegram_unlink(user: CurrentUser, db: DB) -> dict:
    user.telegram_chat_id = None
    user.telegram_link_code = None
    user.notify_channels = [c for c in (user.notify_channels or []) if c != "TELEGRAM"]
    db.commit()
    return {"ok": True}


@router.get("/telegram/status")
def telegram_status(user: CurrentUser) -> dict:
    return {"available": channels.telegram_enabled() and bool(get_settings().telegram_bot_username),
            "linked": bool(user.telegram_chat_id)}
