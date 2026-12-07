"""Експертні правила рекомендацій «умова → дія» R-01…R-11 (курсова, підрозд. 2.5)
і R-12…R-13 (дипломна: пушистість і жирність за WO 2022/109096 A1).

Правила детерміновані: ШІ лише перефразовує пояснення, а множина можливих дій
контрольована. Поради з медичною ознакою (medical=True) не змінюють план
автоматично (BR-11) – користувачу радять звернутися до трихолога.
"""
from __future__ import annotations

from dataclasses import dataclass


@dataclass
class Context:
    regularity: float | None          # формула 2.14, 0…1
    deviation_cm: float | None        # e з формули 2.13
    deviation_flag: bool
    velocity_cm_month: float | None
    n_points: int
    split_ends: int | None            # бали 1–5 (5 – найкраще)
    shine: int | None
    smoothness: int | None
    density: int | None
    prev_density: int | None
    heat_unprotected_share: float | None   # частка гарячих укладань без термозахисту
    days_since_trim: int | None
    scalp: str | None
    plan_codes: set[str]
    frizz: int | None = None          # 1–5, 5 – лежить гладко (дипломна)
    oiliness: int | None = None       # 1–5, 5 – не жирніє (дипломна)


@dataclass
class Advice:
    code: str
    title: str
    explanation: str
    priority: int
    action: dict | None = None
    medical: bool = False


def evaluate(c: Context) -> list[Advice]:
    out: list[Advice] = []
    neg = c.deviation_flag and (c.deviation_cm or 0) < 0

    if c.regularity is not None and c.regularity < 0.6:
        out.append(Advice("R-01", "Поверніть регулярність догляду",
                          f"За останні 14 днів виконано лише {c.regularity:.0%} запланованих кроків (норма – від 60 %). "
                          "Увімкніть нагадування для пропущених кроків.", 2))
    if neg and (c.split_ends or 5) <= 2 and "MASK_REPAIR" not in c.plan_codes:
        out.append(Advice("R-02", "Додайте відновлювальну маску",
                          "Довжина відстає від прогнозу, а кінчики мають низький бал – імовірна ламкість. "
                          "Протеїнова маска раз на тиждень зменшить втрати довжини.", 1,
                          {"procedure_code": "MASK_REPAIR", "recurrence": "WEEKLY:SU"}))
    if (c.heat_unprotected_share or 0) > 0.3 and "HEAT_PROTECT" not in c.plan_codes:
        out.append(Advice("R-03", "Використовуйте термозахист",
                          f"{c.heat_unprotected_share:.0%} гарячих укладань були без термозахисту. "
                          "Термозахист знижує пошкодження кутикули.", 1,
                          {"procedure_code": "HEAT_PROTECT", "recurrence": "WEEKLY:MO,TH"}))
    if neg and c.regularity is not None and c.regularity < 0.6:
        out.append(Advice("R-04", "Відставання пов’язане з пропусками",
                          "Відхилення від прогнозу збігається з низькою регулярністю. "
                          "Спершу поверніться до плану – інші зміни поки не потрібні.", 3))
    if c.shine is not None and c.shine <= 2 and "OIL_ENDS" not in c.plan_codes:
        out.append(Advice("R-05", "Олія на кінчики",
                          "Низький бал блиску вказує на сухість довжини. Кілька крапель олії через день допоможуть.",
                          2, {"procedure_code": "OIL_ENDS", "recurrence": "EVERY:2"}))
    if c.smoothness is not None and c.smoothness <= 2 and "SILK_SLEEP" not in c.plan_codes:
        out.append(Advice("R-06", "Захист волосся вночі",
                          "Низька гладкість – ознака тертя. Шовкова наволочка або вільна коса на ніч зменшать ламкість.",
                          3, {"procedure_code": "SILK_SLEEP", "recurrence": "DAILY"}))
    if c.density is not None and c.prev_density is not None and c.prev_density - c.density >= 2:
        out.append(Advice("R-07", "Зверніться до трихолога",
                          "Оцінка густоти помітно знизилась між чекінами. Це може мати медичні причини, "
                          "тому план автоматично не змінюється.", 0, medical=True))
    if c.n_points >= 3 and c.velocity_cm_month is not None and c.velocity_cm_month < 0.6:
        out.append(Advice("R-08", "Повільний ріст – варто перевіритися",
                          f"Оцінена швидкість {c.velocity_cm_month:.2f} см/міс значно нижча за середню 1,25 см/міс. "
                          "Рекомендуємо консультацію трихолога.", 0, medical=True))
    if (c.split_ends or 5) <= 2 and (c.days_since_trim is None or c.days_since_trim > 84):
        out.append(Advice("R-09", "Час підрізати кінчики",
                          "Посічені кінці «з’їдають» довжину. Мінімальне підрізання 0,5–1 см збереже більше, ніж забере. "
                          "Після підрізання додайте запис «Стрижка» в щоденник.", 2))
    if c.deviation_flag and (c.deviation_cm or 0) > 0:
        out.append(Advice("R-10", "Ви випереджаєте прогноз",
                          f"Фактична довжина на {c.deviation_cm:.1f} см більша за прогноз. Продовжуйте поточний план.", 4))
    if c.scalp == "OILY" and "SCALP_MASSAGE" not in c.plan_codes:
        out.append(Advice("R-11", "Масаж шкіри голови",
                          "Для жирної шкіри голови щоденний масаж покращує мікроциркуляцію без обтяження довжини.",
                          3, {"procedure_code": "SCALP_MASSAGE", "recurrence": "DAILY"}))
    if c.frizz is not None and c.frizz <= 2 and "CONDITIONER" not in c.plan_codes:
        out.append(Advice("R-12", "Кондиціонер після кожного миття",
                          "Волосся помітно пушиться – кутикула розкрита й втрачає вологу. "
                          "Кондиціонер після миття її згладжує.", 2,
                          {"procedure_code": "CONDITIONER", "recurrence": "EVERY:3"}))
    if c.oiliness is not None and c.oiliness <= 2 and "CLARIFY" not in c.plan_codes:
        out.append(Advice("R-13", "Глибоке очищення раз на тиждень",
                          "Біля коренів накопичується себум і залишки засобів. "
                          "Очищувальний шампунь раз на тиждень повертає легкість без пересушування довжини.", 3,
                          {"procedure_code": "CLARIFY", "recurrence": "WEEKLY:SA"}))
    return sorted(out, key=lambda a: a.priority)
