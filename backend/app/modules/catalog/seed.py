"""Довідник процедур (procedure_types) – початкові дані.

Поля: код, назва, категорія, періодичність за замовчуванням, час, мін. інтервал (BR-04),
гаряча процедура, типи волосся (порожньо = усі), пористість (порожньо = усі), опис.
"""
from datetime import time

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db.models import ProcedureType

PROCEDURES = [
    ("WASH", "Делікатне миття голови", "WASH", "WEEKLY:MO,TH", time(20, 0), 0, False, [], [],
     "Безсульфатний шампунь, масажні рухи по шкірі голови, кінці не терти."),
    ("CONDITIONER", "Кондиціонер після миття", "CONDITION", "WEEKLY:MO,TH", time(20, 15), 0, False, [], [],
     "Наносити на довжину й кінці, змивати прохолодною водою."),
    ("MASK_REPAIR", "Відновлювальна маска", "MASK", "WEEKLY:SU", time(19, 30), 3, False, [], [],
     "Протеїнова або протеїново-ліпідна маска на 15–20 хвилин."),
    ("MASK_MOIST", "Зволожувальна маска", "MASK", "WEEKLY:WE", time(19, 30), 3, False, [], ["HIGH", "MEDIUM"],
     "Маска з гіалуроновою кислотою чи алое для пористого волосся."),
    ("OIL_ENDS", "Олія на кінчики", "OIL", "EVERY:2", time(22, 0), 0, False, [], [],
     "2–3 краплі олії на кінці перед сном."),
    ("OIL_PREWASH", "Олійне обгортання перед миттям", "OIL", "WEEKLY:SA", time(18, 0), 3, False,
     ["2A", "2B", "2C", "3A", "3B", "3C", "4A", "4B", "4C"], [],
     "Олія на довжину за 1 годину до миття."),
    ("SCALP_MASSAGE", "Масаж шкіри голови", "SCALP", "DAILY", time(21, 30), 0, False, [], [],
     "4–5 хвилин пальцями або масажером."),
    ("SCALP_SERUM", "Сироватка для росту", "SCALP", "EVERY:2", time(21, 40), 0, False, [], [],
     "Наносити на шкіру голови за проділами."),
    ("HEAT_PROTECT", "Термозахист перед укладанням", "PROTECT", "WEEKLY:MO,TH", time(20, 30), 0, True, [], [],
     "Обов’язково перед феном, праскою чи плойкою."),
    ("SILK_SLEEP", "Шовкова наволочка / коса на ніч", "PROTECT", "DAILY", time(23, 0), 0, False, [], [],
     "Зменшує тертя й ламкість під час сну."),
    ("CURL_CREAM", "Крем для кучерів (метод LOC)", "CONDITION", "WEEKLY:MO,TH", time(20, 20), 0, False,
     ["3A", "3B", "3C", "4A", "4B", "4C"], [], "Рідина – олія – крем на вологе волосся."),
    ("CLARIFY", "Глибоке очищення", "WASH", "EVERY:14", time(20, 0), 10, False, [], ["LOW"],
     "Шампунь глибокого очищення для низькопористого волосся."),
    ("TRIM", "Підрізання кінчиків", "TRIM", "EVERY:84", None, 56, False, [], [],
     "Мінімальне підрізання 0,5–1 см кожні 10–12 тижнів."),
]


def seed_procedures(db: Session) -> int:
    added = 0
    for code, name, cat, rec, tm, gap, heat, types, por, desc in PROCEDURES:
        if db.scalar(select(ProcedureType.id).where(ProcedureType.code == code)):
            continue
        db.add(ProcedureType(code=code, name=name, category=cat, default_recurrence=rec, default_time=tm,
                             min_interval_days=gap, is_heat=heat, hair_types=types, porosity=por, description=desc))
        added += 1
    db.commit()
    return added
