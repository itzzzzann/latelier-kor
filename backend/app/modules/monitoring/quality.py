"""Контроль якості фото (BR-07; курсова, підрозд. 2.5).

Фото приймається, якщо дисперсія лапласіана ≥ 100, середня яскравість 60–200
з 255, а коротша сторона ≥ 720 пікселів. Перед збереженням зображення
перекодовується в JPEG (метадані EXIF видаляються) і зменшується до 1600 px.
"""
from __future__ import annotations

from dataclasses import dataclass

import cv2
import numpy as np

MIN_SHARPNESS = 100.0
BRIGHTNESS = (60.0, 200.0)
MIN_SIDE = 720
MAX_SIDE = 1600


@dataclass
class PhotoReport:
    ok: bool
    width: int
    height: int
    sharpness: float
    brightness: float
    problems: list[str]
    jpeg: bytes | None = None


def analyze(data: bytes) -> PhotoReport:
    img = cv2.imdecode(np.frombuffer(data, np.uint8), cv2.IMREAD_COLOR)
    if img is None:
        return PhotoReport(False, 0, 0, 0, 0, ["Файл не є зображенням JPEG або PNG"])
    h, w = img.shape[:2]
    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    sharp = float(cv2.Laplacian(gray, cv2.CV_64F).var())
    bright = float(gray.mean())
    problems = []
    if min(h, w) < MIN_SIDE:
        problems.append(f"Замала роздільність: {w}×{h}, потрібно щонайменше {MIN_SIDE} px по коротшій стороні")
    if sharp < MIN_SHARPNESS:
        problems.append("Фото розмите – перезніміть, утримуючи камеру нерухомо")
    if bright < BRIGHTNESS[0]:
        problems.append("Фото затемне – знімайте при денному світлі")
    elif bright > BRIGHTNESS[1]:
        problems.append("Фото пересвічене – уникайте прямого світла")
    if problems:
        return PhotoReport(False, w, h, round(sharp, 2), round(bright, 2), problems)
    scale = MAX_SIDE / max(h, w)
    if scale < 1:
        img = cv2.resize(img, (round(w * scale), round(h * scale)), interpolation=cv2.INTER_AREA)
    ok, buf = cv2.imencode(".jpg", img, [cv2.IMWRITE_JPEG_QUALITY, 88])
    return PhotoReport(True, w, h, round(sharp, 2), round(bright, 2), [], buf.tobytes() if ok else None)
