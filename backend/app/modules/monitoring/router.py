"""Процес 4 «Проведення чекіну та аналіз фото» (ЛР8, рис. А.5): BR-07, BR-09, N-06, N-08."""
import uuid
from datetime import date, datetime, timezone

from fastapi import APIRouter, File, Form, HTTPException, UploadFile
from fastapi.responses import Response
from pydantic import BaseModel, Field
from sqlalchemy import select

from app.api.deps import DB, CurrentUser
from app.core.config import get_settings
from app.db.models import (
    CheckIn,
    CheckInPhoto,
    CheckInStatus,
    Measurement,
    MeasurementSource,
    PhotoAngle,
)
from app.modules.analytics import service as analytics
from app.modules.care import service as care
from app.modules.monitoring import measure, quality
from app.modules.monitoring.ai import AIUnavailable, get_ai_client
from app.modules.monitoring.storage import get_storage
from app.modules.notifications.service import notify, notify_admins

router = APIRouter(tags=["monitoring"])
ALLOWED_TYPES = {"image/jpeg", "image/png"}


class PhotoOut(BaseModel):
    id: uuid.UUID
    angle: str
    width: int
    height: int
    sharpness: float
    brightness: float
    meta: dict | None = None


class MeasurementOut(BaseModel):
    measured_on: date
    length_cm: float
    density_score: int | None
    split_ends_score: int | None
    shine_score: int | None
    smoothness_score: int | None
    frizz_score: int | None = None
    oiliness_score: int | None = None
    source: str


class CheckInOut(BaseModel):
    id: uuid.UUID
    status: str
    created_at: datetime
    completed_at: datetime | None
    ai_attempts: int
    ai_result: dict | None
    photos: list[PhotoOut]
    measurement: MeasurementOut | None


def ci_out(c: CheckIn) -> CheckInOut:
    m = c.measurement
    return CheckInOut(
        id=c.id, status=c.status.value, created_at=c.created_at, completed_at=c.completed_at,
        ai_attempts=c.ai_attempts, ai_result=c.ai_result,
        photos=[PhotoOut(id=p.id, angle=p.angle.value, width=p.width, height=p.height,
                         sharpness=float(p.sharpness), brightness=float(p.brightness), meta=p.meta) for p in c.photos],
        measurement=MeasurementOut(measured_on=m.measured_on, length_cm=float(m.length_cm),
                                   density_score=m.density_score, split_ends_score=m.split_ends_score,
                                   shine_score=m.shine_score, smoothness_score=m.smoothness_score,
                                   frizz_score=m.frizz_score, oiliness_score=m.oiliness_score,
                                   source=m.source.value) if m else None,
    )


def _own(db: DB, user: CurrentUser, cid: uuid.UUID) -> CheckIn:
    c = db.get(CheckIn, cid)
    if c is None or c.user_id != user.id:
        raise HTTPException(404, "Чекін не знайдено")
    return c


@router.get("/checkins", response_model=list[CheckInOut])
def list_checkins(db: DB, user: CurrentUser) -> list[CheckInOut]:
    return [ci_out(c) for c in db.scalars(select(CheckIn).where(CheckIn.user_id == user.id)
                                          .order_by(CheckIn.created_at.desc()))]


@router.post("/checkins", response_model=CheckInOut, status_code=201)
def start_checkin(db: DB, user: CurrentUser) -> CheckInOut:
    open_ci = db.scalar(select(CheckIn).where(CheckIn.user_id == user.id, CheckIn.status != CheckInStatus.DONE))
    if open_ci:
        return ci_out(open_ci)
    c = CheckIn(user_id=user.id)
    db.add(c)
    db.commit()
    db.refresh(c)
    return ci_out(c)


@router.get("/checkins/{cid}", response_model=CheckInOut)
def get_checkin(cid: uuid.UUID, db: DB, user: CurrentUser) -> CheckInOut:
    return ci_out(_own(db, user, cid))


@router.post("/checkins/{cid}/photos", response_model=CheckInOut)
async def upload_photo(cid: uuid.UUID, db: DB, user: CurrentUser, angle: PhotoAngle = Form(...),
                       file: UploadFile = File(...)) -> CheckInOut:
    c = _own(db, user, cid)
    if c.status == CheckInStatus.DONE:
        raise HTTPException(409, "Чекін уже завершено")
    if file.content_type not in ALLOWED_TYPES:
        raise HTTPException(422, {"code": "BR-07", "problems": ["Дозволені формати: JPEG, PNG"]})
    data = await file.read()
    if len(data) > get_settings().max_photo_mb * 1024 * 1024:
        raise HTTPException(422, {"code": "BR-07", "problems": [f"Файл більший за {get_settings().max_photo_mb} МБ"]})
    rep = quality.analyze(data)
    if not rep.ok or rep.jpeg is None:
        raise HTTPException(422, {"code": "BR-07", "problems": rep.problems,
                                  "sharpness": rep.sharpness, "brightness": rep.brightness})
    key = f"users/{user.id}/checkins/{c.id}/{angle.value.lower()}-{uuid.uuid4().hex[:8]}.jpg"
    storage = get_storage()
    old = next((p for p in c.photos if p.angle == angle), None)
    if old:
        storage.delete(old.storage_key)
        c.photos.remove(old)
        db.flush()
    storage.put(key, rep.jpeg, "image/jpeg")
    c.photos.append(CheckInPhoto(angle=angle, storage_key=key, width=rep.width, height=rep.height,
                                 sharpness=rep.sharpness, brightness=rep.brightness,
                                 meta={"faces": rep.faces, "wb": list(rep.wb) if rep.wb else None}))
    db.commit()
    db.refresh(c)
    return ci_out(c)


@router.get("/checkins/{cid}/photos/{pid}")
def photo_content(cid: uuid.UUID, pid: uuid.UUID, db: DB, user: CurrentUser) -> Response:
    c = _own(db, user, cid)
    p = next((p for p in c.photos if p.id == pid), None)
    if p is None:
        raise HTTPException(404, "Фото не знайдено")
    return Response(get_storage().get(p.storage_key), media_type="image/jpeg",
                    headers={"Cache-Control": "private, max-age=300"})


@router.post("/checkins/{cid}/analyze", response_model=CheckInOut)
def analyze(cid: uuid.UUID, db: DB, user: CurrentUser) -> CheckInOut:
    """Надсилає фото ШІ-сервісу; за тайм-аутом – до 3 спроб (BR-09), далі ручне введення."""
    c = _own(db, user, cid)
    if user.ai_consent_at is None:
        raise HTTPException(409, "Оцінка фото ШІ потребує окремої згоди (налаштування акаунта)")
    if not c.photos:
        raise HTTPException(422, "Завантажте хоча б одне фото")
    storage = get_storage()
    prev = db.scalar(select(CheckIn).where(CheckIn.user_id == user.id, CheckIn.status == CheckInStatus.DONE,
                                           CheckIn.id != c.id).order_by(CheckIn.created_at.desc()))
    current = [storage.get(p.storage_key) for p in c.photos]
    previous = [storage.get(p.storage_key) for p in prev.photos] if prev else []
    c.status = CheckInStatus.ANALYZING
    c.ai_attempts += 1
    try:
        c.ai_result = get_ai_client().assess(current, previous)
        notify(db, "N-06", "Оцінку стану волосся за фото готово. Перевірте бали й підтвердіть вимір.",
               user=user, link=f"/checkin/{c.id}", dedup_key=f"ai:{c.id}")
    except AIUnavailable:
        if c.ai_attempts >= get_settings().ai_max_attempts:
            c.status = CheckInStatus.AWAITING_MANUAL
            notify_admins(db, "N-08", f"ШІ-сервіс не відповів {c.ai_attempts} рази поспіль (чекін {c.id}).",
                          dedup_key=f"ai-down:{c.id}")
        else:
            c.status = CheckInStatus.DRAFT
    db.commit()
    db.refresh(c)
    return ci_out(c)


class Calibration(BaseModel):
    photo_id: uuid.UUID | None = None
    ref: tuple[tuple[float, float], tuple[float, float]]
    hair: tuple[tuple[float, float], tuple[float, float]]
    ref_cm: float = Field(default=measure.CARD_WIDTH_CM, gt=1, le=50)


class MeasurementIn(BaseModel):
    length_cm: float | None = Field(default=None, gt=0, le=150)
    calibration: Calibration | None = None
    measured_on: date | None = None
    density_score: int | None = Field(default=None, ge=1, le=5)
    split_ends_score: int | None = Field(default=None, ge=1, le=5)
    shine_score: int | None = Field(default=None, ge=1, le=5)
    smoothness_score: int | None = Field(default=None, ge=1, le=5)


@router.post("/checkins/{cid}/measurement", response_model=CheckInOut)
def save_measurement(cid: uuid.UUID, data: MeasurementIn, db: DB, user: CurrentUser) -> CheckInOut:
    """Зберігає вимір і завершує чекін; запускає процес 5 (повідомлення «Вимірювання збережено»)."""
    c = _own(db, user, cid)
    if c.measurement is not None:
        raise HTTPException(409, "Вимір для цього чекіну вже збережено")
    ai = c.ai_result or {}
    length, source, calib = data.length_cm, None, None
    if data.calibration is not None:
        try:
            length = measure.length_from_photo(data.calibration.ref, data.calibration.hair, data.calibration.ref_cm)
        except ValueError as exc:
            raise HTTPException(422, str(exc)) from exc
        if not 1 <= length <= 150:
            raise HTTPException(422, f"Вийшло {length} см – схоже, точки позначено неточно. Спробуй ще раз.")
        source, calib = MeasurementSource.PHOTO_CALIBRATED, data.calibration.model_dump(mode="json")
    if length is None:
        raise HTTPException(422, "Вкажи довжину або познач точки на фото")
    m = Measurement(
        user_id=user.id, measured_on=data.measured_on or care.user_today(user), length_cm=length, calibration=calib,
        density_score=data.density_score or ai.get("density"),
        split_ends_score=data.split_ends_score or ai.get("split_ends"),
        shine_score=data.shine_score or ai.get("shine"),
        smoothness_score=data.smoothness_score or ai.get("smoothness"),
        frizz_score=ai.get("frizz"),
        oiliness_score=ai.get("oiliness"),
        source=source or (MeasurementSource.AI_ASSISTED if ai else MeasurementSource.MANUAL),
    )
    c.measurement = m
    c.status = CheckInStatus.DONE
    c.completed_at = datetime.now(timezone.utc)
    db.flush()
    try:
        with db.begin_nested():
            analytics.recompute(db, user)
    except analytics.Deferred:
        pass
    except Exception:  # noqa: BLE001 – межова подія: показуємо останній прогноз як неактуальний
        last = analytics.latest_forecast(db, user.id)
        if last:
            last.is_stale = True
    db.commit()
    db.refresh(c)
    return ci_out(c)
