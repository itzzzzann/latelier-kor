import uuid
from datetime import time

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, ConfigDict
from sqlalchemy import select

from app.api.deps import DB, AdminAccount, CurrentAccount
from app.db.models import ProcedureType
from app.modules.care.recurrence import parse_recurrence

router = APIRouter(tags=["catalog"])


class ProcedureOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    code: str
    name: str
    category: str
    description: str
    default_recurrence: str
    default_time: time | None
    min_interval_days: int
    is_heat: bool
    hair_types: list[str]
    porosity: list[str]
    is_active: bool


class ProcedureIn(BaseModel):
    code: str
    name: str
    category: str
    description: str = ""
    default_recurrence: str
    default_time: time | None = None
    min_interval_days: int = 0
    is_heat: bool = False
    hair_types: list[str] = []
    porosity: list[str] = []
    is_active: bool = True


@router.get("/procedures", response_model=list[ProcedureOut])
def list_procedures(db: DB, _: CurrentAccount) -> list[ProcedureType]:
    return list(db.scalars(select(ProcedureType).where(ProcedureType.is_active).order_by(ProcedureType.category,
                                                                                        ProcedureType.name)))


@router.get("/admin/procedures", response_model=list[ProcedureOut])
def admin_list(db: DB, _: AdminAccount) -> list[ProcedureType]:
    return list(db.scalars(select(ProcedureType).order_by(ProcedureType.code)))


@router.post("/admin/procedures", response_model=ProcedureOut, status_code=201)
def admin_create(data: ProcedureIn, db: DB, _: AdminAccount) -> ProcedureType:
    parse_recurrence(data.default_recurrence)
    if db.scalar(select(ProcedureType.id).where(ProcedureType.code == data.code)):
        raise HTTPException(409, "Процедура з таким кодом уже існує")
    p = ProcedureType(**data.model_dump())
    db.add(p)
    db.commit()
    return p


@router.put("/admin/procedures/{pid}", response_model=ProcedureOut)
def admin_update(pid: uuid.UUID, data: ProcedureIn, db: DB, _: AdminAccount) -> ProcedureType:
    p = db.get(ProcedureType, pid)
    if p is None:
        raise HTTPException(404, "Не знайдено")
    parse_recurrence(data.default_recurrence)
    for k, v in data.model_dump().items():
        setattr(p, k, v)
    db.commit()
    return p
