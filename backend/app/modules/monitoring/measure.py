"""Вимір довжини за фото з еталоном (напівавтоматичний метод).

Користувачка тримає біля волосся предмет відомого розміру – банківську картку
(ISO/IEC 7810 ID-1: 85,60 × 53,98 мм) – і на фото позначає дві точки на краях
картки та дві точки на волоссі: маківку й кінчики. Масштаб k = L_ref / |AB| (см/px),
довжина L = k · |CD|. Еталон має лежати приблизно в тій самій площині, що й волосся,
інакше перспектива дає систематичну похибку; вона оцінюється в експерименті.
"""
from __future__ import annotations

import math

CARD_WIDTH_CM = 8.56
CARD_HEIGHT_CM = 5.398

Point = tuple[float, float]


def dist(a: Point, b: Point) -> float:
    return math.hypot(a[0] - b[0], a[1] - b[1])


def length_from_photo(ref: tuple[Point, Point], hair: tuple[Point, Point], ref_cm: float = CARD_WIDTH_CM) -> float:
    """Довжина волосся (см) за двома точками еталона і двома точками на волоссі."""
    ref_px = dist(*ref)
    if ref_px < 20:
        raise ValueError("Еталон на фото замалий: підійди ближче або познач краї картки точніше")
    hair_px = dist(*hair)
    if hair_px < ref_px * 0.5:
        raise ValueError("Точки на волоссі надто близько: познач маківку і кінчики найдовшого пасма")
    return round(hair_px * ref_cm / ref_px, 1)
