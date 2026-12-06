"""Процес 1 «Реєстрація та налаштування профілю» (ЛР8, рис. А.2): BR-13, BR-15, BR-16, N-01."""
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Cookie, HTTPException, Response, status
from sqlalchemy import delete, select

from app.api.deps import DB, CurrentAccount, CurrentUser
from app.core.config import get_settings
from app.core.security import (
    create_access_token,
    hash_password,
    new_opaque_token,
    sha256,
    verify_password,
)
from app.db.models import (
    Account,
    AccountStatus,
    CareGoal,
    CarePlan,
    EmailToken,
    GoalStatus,
    HairProfile,
    PlanStatus,
    RefreshToken,
    User,
)
from app.modules.accounts.schemas import (
    EmailIn,
    LoginIn,
    MeOut,
    MeUpdate,
    RegisterIn,
    RegisterOut,
    ResetIn,
    TokenIn,
    TokenOut,
)
from app.modules.accounts.export import export_user_data
from app.modules.notifications.service import notify

router = APIRouter(tags=["accounts"])
REFRESH_COOKIE = "lk_refresh"


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _issue_email_token(db: DB, account: Account, purpose: str, hours: int) -> str:
    raw, h = new_opaque_token()
    db.add(EmailToken(account_id=account.id, token_hash=h, purpose=purpose, expires_at=_now() + timedelta(hours=hours)))
    return raw


def _consume_email_token(db: DB, raw: str, purpose: str) -> Account:
    tok = db.scalar(select(EmailToken).where(EmailToken.token_hash == sha256(raw), EmailToken.purpose == purpose))
    if tok is None or tok.used_at is not None or tok.expires_at < _now():
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Посилання недійсне або прострочене")
    tok.used_at = _now()
    return db.get(Account, tok.account_id)


def _login(db: DB, response: Response, account: Account) -> TokenOut:
    s = get_settings()
    raw, h = new_opaque_token()
    db.add(RefreshToken(account_id=account.id, token_hash=h, expires_at=_now() + timedelta(days=s.refresh_token_days)))
    account.last_login_at = _now()
    db.commit()
    response.set_cookie(REFRESH_COOKIE, raw, httponly=True, samesite="lax", secure=not s.is_dev,
                        max_age=s.refresh_token_days * 86400, path="/api/v1/auth")
    return TokenOut(access_token=create_access_token(account.id, account.role.value),
                    expires_in=s.access_token_minutes * 60)


@router.post("/auth/register", response_model=RegisterOut, status_code=201)
def register(data: RegisterIn, db: DB) -> RegisterOut:
    email = data.email.lower()
    if db.scalar(select(Account.id).where(Account.email == email)):
        raise HTTPException(status.HTTP_409_CONFLICT, "Цей e-mail уже зареєстровано")   # BR-15
    acc = Account(email=email, password_hash=hash_password(data.password))
    db.add(acc)
    db.flush()
    user = User(account_id=acc.id, display_name=data.display_name, consent_at=_now(),
                ai_consent_at=_now() if data.consent_ai else None)
    db.add(user)
    raw = _issue_email_token(db, acc, "VERIFY", get_settings().verify_token_hours)
    db.flush()
    notify(db, "N-01", "Щоб завершити реєстрацію в L’Atelier Kor, підтвердіть адресу. "
                       "Посилання дійсне 24 години.", account=acc, link=f"/verify?token={raw}")
    db.commit()
    return RegisterOut(id=acc.id, email=acc.email, status=acc.status.value,
                       dev_token=raw if (get_settings().is_dev or get_settings().show_verify_link) else None)


@router.post("/auth/resend-verification", status_code=204)
def resend(data: EmailIn, db: DB) -> None:
    acc = db.scalar(select(Account).where(Account.email == data.email.lower()))
    if acc and acc.status == AccountStatus.PENDING:
        raw = _issue_email_token(db, acc, "VERIFY", get_settings().verify_token_hours)
        notify(db, "N-01", "Нове посилання для підтвердження e-mail.", account=acc, link=f"/verify?token={raw}")
        db.commit()


@router.post("/auth/verify", response_model=TokenOut)
def verify(data: TokenIn, db: DB, response: Response) -> TokenOut:
    acc = _consume_email_token(db, data.token, "VERIFY")
    if acc.status == AccountStatus.PENDING:
        acc.status = AccountStatus.ACTIVE
    return _login(db, response, acc)


@router.post("/auth/login", response_model=TokenOut)
def login(data: LoginIn, db: DB, response: Response) -> TokenOut:
    acc = db.scalar(select(Account).where(Account.email == data.email.lower()))
    if acc is None or not verify_password(data.password, acc.password_hash):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Невірний e-mail або пароль")
    if acc.status == AccountStatus.PENDING:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Підтвердіть e-mail, щоб увійти")
    if acc.status == AccountStatus.BLOCKED:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Обліковий запис заблоковано")
    return _login(db, response, acc)


@router.post("/auth/refresh", response_model=TokenOut)
def refresh(db: DB, response: Response, lk_refresh: str | None = Cookie(default=None)) -> TokenOut:
    if not lk_refresh:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Сесію завершено")
    tok = db.scalar(select(RefreshToken).where(RefreshToken.token_hash == sha256(lk_refresh)))
    if tok is None or tok.revoked_at is not None or tok.expires_at < _now():
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Сесію завершено")
    acc = db.get(Account, tok.account_id)
    if acc is None or acc.status != AccountStatus.ACTIVE:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Обліковий запис недоступний")
    tok.revoked_at = _now()   # ротація refresh-токена
    return _login(db, response, acc)


@router.post("/auth/logout", status_code=204)
def logout(db: DB, response: Response, lk_refresh: str | None = Cookie(default=None)) -> None:
    if lk_refresh:
        tok = db.scalar(select(RefreshToken).where(RefreshToken.token_hash == sha256(lk_refresh)))
        if tok:
            tok.revoked_at = _now()
            db.commit()
    response.delete_cookie(REFRESH_COOKIE, path="/api/v1/auth")


@router.post("/auth/forgot", status_code=204)
def forgot(data: EmailIn, db: DB) -> None:
    acc = db.scalar(select(Account).where(Account.email == data.email.lower()))
    if acc and acc.status == AccountStatus.ACTIVE:
        raw = _issue_email_token(db, acc, "RESET", get_settings().reset_token_hours)
        notify(db, "N-10", "Щоб задати новий пароль, перейдіть за посиланням (дійсне 1 годину).",
               account=acc, link=f"/reset?token={raw}")
        db.commit()


@router.post("/auth/reset", status_code=204)
def reset(data: ResetIn, db: DB) -> None:
    acc = _consume_email_token(db, data.token, "RESET")
    acc.password_hash = hash_password(data.new_password)
    for t in db.scalars(select(RefreshToken).where(RefreshToken.account_id == acc.id, RefreshToken.revoked_at.is_(None))):
        t.revoked_at = _now()
    db.commit()


# ------------------------------------------------------------------ профіль акаунта
def _me(db: DB, acc: Account, user: User) -> MeOut:
    return MeOut(
        account_id=acc.id, user_id=user.id, email=acc.email, role=acc.role.value,
        display_name=user.display_name, timezone=user.timezone, notify_channels=user.notify_channels or [],
        telegram_linked=bool(user.telegram_chat_id),
        ai_consent=user.ai_consent_at is not None,
        has_profile=db.scalar(select(HairProfile.id).where(HairProfile.user_id == user.id)) is not None,
        has_active_goal=db.scalar(select(CareGoal.id).where(CareGoal.user_id == user.id,
                                                            CareGoal.status == GoalStatus.ACTIVE)) is not None,
        has_active_plan=db.scalar(select(CarePlan.id).where(CarePlan.user_id == user.id,
                                                            CarePlan.status == PlanStatus.ACTIVE)) is not None,
        created_at=acc.created_at,
    )


@router.get("/me", response_model=MeOut)
def me(db: DB, acc: CurrentAccount, user: CurrentUser) -> MeOut:
    return _me(db, acc, user)


@router.patch("/me", response_model=MeOut)
def update_me(data: MeUpdate, db: DB, acc: CurrentAccount, user: CurrentUser) -> MeOut:
    if data.display_name is not None:
        user.display_name = data.display_name
    if data.timezone is not None:
        user.timezone = data.timezone
    if data.notify_channels is not None:
        user.notify_channels = data.notify_channels
    if data.ai_consent is not None:
        user.ai_consent_at = _now() if data.ai_consent else None
    db.commit()
    return _me(db, acc, user)


@router.get("/me/export")
def export_me(db: DB, acc: CurrentAccount, user: CurrentUser) -> dict:
    """FR-23: експорт усіх персональних даних у JSON."""
    return export_user_data(db, acc, user)


@router.delete("/me", status_code=204)
def delete_me(db: DB, acc: CurrentAccount, response: Response) -> None:
    """BR-13: видалення акаунта – усі дані користувача видаляються каскадно."""
    from app.modules.monitoring.storage import get_storage
    from app.db.models import CheckIn, CheckInPhoto

    keys = db.scalars(
        select(CheckInPhoto.storage_key).join(CheckIn).join(User, User.id == CheckIn.user_id)
        .where(User.account_id == acc.id)
    ).all()
    db.execute(delete(Account).where(Account.id == acc.id))
    db.commit()
    storage = get_storage()
    for k in keys:
        storage.delete(k)
    response.delete_cookie(REFRESH_COOKIE, path="/api/v1/auth")
