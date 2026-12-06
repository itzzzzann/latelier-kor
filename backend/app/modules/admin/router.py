"""Адмін-панель (FR-24–FR-26): користувачі, блокування, статистика, журнал збоїв ШІ."""
import uuid
from datetime import datetime

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from sqlalchemy import func, select

from app.api.deps import DB, AdminAccount
from app.db.models import (
    Account,
    AccountStatus,
    CarePlan,
    CheckIn,
    CheckInStatus,
    Forecast,
    Notification,
    PlanStatus,
    Recommendation,
    Role,
    User,
)

router = APIRouter(prefix="/admin", tags=["admin"])


class AdminUserOut(BaseModel):
    account_id: uuid.UUID
    email: str
    display_name: str | None
    role: str
    status: str
    created_at: datetime
    last_login_at: datetime | None
    has_active_plan: bool
    check_ins: int


@router.get("/users", response_model=list[AdminUserOut])
def users(db: DB, _: AdminAccount, q: str | None = None) -> list[AdminUserOut]:
    stmt = select(Account, User).join(User, User.account_id == Account.id).order_by(Account.created_at.desc())
    if q:
        stmt = stmt.where(Account.email.ilike(f"%{q}%"))
    out = []
    for acc, user in db.execute(stmt.limit(500)):
        out.append(AdminUserOut(
            account_id=acc.id, email=acc.email, display_name=user.display_name, role=acc.role.value,
            status=acc.status.value, created_at=acc.created_at, last_login_at=acc.last_login_at,
            has_active_plan=db.scalar(select(CarePlan.id).where(CarePlan.user_id == user.id,
                                                                CarePlan.status == PlanStatus.ACTIVE)) is not None,
            check_ins=db.scalar(select(func.count()).select_from(CheckIn).where(
                CheckIn.user_id == user.id, CheckIn.status == CheckInStatus.DONE)) or 0,
        ))
    return out


class StatusIn(BaseModel):
    blocked: bool


@router.post("/users/{account_id}/status", status_code=204)
def set_status(account_id: uuid.UUID, data: StatusIn, db: DB, admin: AdminAccount) -> None:
    acc = db.get(Account, account_id)
    if acc is None:
        raise HTTPException(404, "Не знайдено")
    if acc.id == admin.id or acc.role == Role.ADMIN:
        raise HTTPException(409, "Не можна блокувати адміністратора")
    if acc.status == AccountStatus.PENDING:
        raise HTTPException(409, "Обліковий запис ще не підтверджено")
    acc.status = AccountStatus.BLOCKED if data.blocked else AccountStatus.ACTIVE
    db.commit()


@router.get("/stats")
def stats(db: DB, _: AdminAccount) -> dict:
    def count(model, *where) -> int:
        return db.scalar(select(func.count()).select_from(model).where(*where)) or 0

    return {
        "users_active": count(Account, Account.status == AccountStatus.ACTIVE),
        "users_pending": count(Account, Account.status == AccountStatus.PENDING),
        "users_blocked": count(Account, Account.status == AccountStatus.BLOCKED),
        "active_plans": count(CarePlan, CarePlan.status == PlanStatus.ACTIVE),
        "check_ins": count(CheckIn, CheckIn.status == CheckInStatus.DONE),
        "forecasts": count(Forecast),
        "recommendations": count(Recommendation),
        "ai_failures": count(Notification, Notification.code == "N-08"),
    }


class IncidentOut(BaseModel):
    id: uuid.UUID
    title: str
    body: str
    created_at: datetime


@router.get("/incidents", response_model=list[IncidentOut])
def incidents(db: DB, admin: AdminAccount) -> list[IncidentOut]:
    rows = db.scalars(select(Notification).where(Notification.code == "N-08", Notification.account_id == admin.id)
                      .order_by(Notification.created_at.desc()).limit(100))
    return [IncidentOut(id=n.id, title=n.title, body=n.body, created_at=n.created_at) for n in rows]
