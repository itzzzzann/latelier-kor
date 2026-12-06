"""Залежності FastAPI: сесія БД, поточний користувач, роль адміністратора."""
import uuid
from typing import Annotated

import jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.security import decode_access_token
from app.db.models import Account, AccountStatus, Role, User
from app.db.session import get_db

DB = Annotated[Session, Depends(get_db)]
_bearer = HTTPBearer(auto_error=False)


def get_current_account(
    db: DB, cred: Annotated[HTTPAuthorizationCredentials | None, Depends(_bearer)]
) -> Account:
    if cred is None:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Потрібна автентифікація")
    try:
        payload = decode_access_token(cred.credentials)
    except jwt.PyJWTError as exc:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Недійсний або прострочений токен") from exc
    account = db.get(Account, uuid.UUID(payload["sub"]))
    if account is None or account.status != AccountStatus.ACTIVE:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Обліковий запис недоступний")
    return account


CurrentAccount = Annotated[Account, Depends(get_current_account)]


def get_current_user(db: DB, account: CurrentAccount) -> User:
    user = db.scalar(select(User).where(User.account_id == account.id))
    if user is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Профіль користувача не знайдено")
    return user


CurrentUser = Annotated[User, Depends(get_current_user)]


def require_admin(account: CurrentAccount) -> Account:
    if account.role != Role.ADMIN:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Доступно лише адміністратору")
    return account


AdminAccount = Annotated[Account, Depends(require_admin)]
