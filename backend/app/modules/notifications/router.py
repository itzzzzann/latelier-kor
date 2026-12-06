import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from sqlalchemy import update

from app.api.deps import DB, CurrentUser
from app.db.models import Notification
from app.modules.notifications.service import user_feed

router = APIRouter(tags=["notifications"])


class NotificationOut(BaseModel):
    id: uuid.UUID
    code: str
    title: str
    body: str
    link: str | None
    created_at: datetime
    read: bool


@router.get("/notifications", response_model=list[NotificationOut])
def feed(db: DB, user: CurrentUser) -> list[NotificationOut]:
    return [NotificationOut(id=n.id, code=n.code, title=n.title, body=n.body, link=n.link,
                            created_at=n.created_at, read=n.read_at is not None) for n in user_feed(db, user.id)]


@router.post("/notifications/{nid}/read", status_code=204)
def mark_read(nid: uuid.UUID, db: DB, user: CurrentUser) -> None:
    n = db.get(Notification, nid)
    if n is None or n.user_id != user.id:
        raise HTTPException(404, "Не знайдено")
    n.read_at = datetime.now(timezone.utc)
    db.commit()


@router.post("/notifications/read-all", status_code=204)
def mark_all(db: DB, user: CurrentUser) -> None:
    db.execute(update(Notification).where(Notification.user_id == user.id, Notification.read_at.is_(None))
               .values(read_at=datetime.now(timezone.utc)))
    db.commit()
