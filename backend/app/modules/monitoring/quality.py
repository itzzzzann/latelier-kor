"""Контроль якості фото (BR-07; курсова, підрозд. 2.5).

Фото приймається, якщо дисперсія лапласіана ≥ 100, середня яскравість 60–200
з 255, а коротша сторона ≥ 720 пікселів. Перед збереженням зображення
перекодовується в JPEG (метадані EXIF видаляються) і зменшується до 1600 px.

Дипломна (за мотивами патентів):
- обличчя на фото автоматично розмиваються (WO 2022/109096 A1: обрізання/маскування
  обличчя як захист персональних даних) – зберігається вже знеособлене зображення;
- обчислюються коефіцієнти балансу білого за методом «сірого світу» (US 9,542,595 B2:
  калібрування кольору), щоб фото різних чекінів можна було порівнювати.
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
    faces: int = 0
    wb: tuple[float, float, float] | None = None   # множники R, G, B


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
    faces = blur_faces(img)
    ok, buf = cv2.imencode(".jpg", img, [cv2.IMWRITE_JPEG_QUALITY, 88])
    return PhotoReport(True, w, h, round(sharp, 2), round(bright, 2), [], buf.tobytes() if ok else None,
                       faces=faces, wb=gray_world(img))


_CASCADES: list = []


def _detectors() -> list:
    if not _CASCADES:
        base = getattr(cv2, "data", None)
        root = base.haarcascades if base else ""
        for name in ("haarcascade_frontalface_default.xml", "haarcascade_profileface.xml"):
            c = cv2.CascadeClassifier(root + name)
            if not c.empty():
                _CASCADES.append(c)
    return _CASCADES


def detect_faces(img: np.ndarray) -> list[tuple[int, int, int, int]]:
    gray = cv2.equalizeHist(cv2.cvtColor(img, cv2.COLOR_BGR2GRAY))
    min_side = max(40, min(img.shape[:2]) // 12)
    boxes: list[tuple[int, int, int, int]] = []
    for det in _detectors():
        for (x, y, fw, fh) in det.detectMultiScale(gray, scaleFactor=1.1, minNeighbors=6, minSize=(min_side, min_side)):
            boxes.append((int(x), int(y), int(fw), int(fh)))
        # профіль в інший бік – дзеркальне зображення
        if det is _detectors()[-1] and len(_detectors()) > 1:
            flipped = cv2.flip(gray, 1)
            for (x, y, fw, fh) in det.detectMultiScale(flipped, scaleFactor=1.1, minNeighbors=6, minSize=(min_side, min_side)):
                boxes.append((img.shape[1] - int(x) - int(fw), int(y), int(fw), int(fh)))
    return boxes


def blur_faces(img: np.ndarray, boxes: list[tuple[int, int, int, int]] | None = None) -> int:
    """Розмиває знайдені обличчя на місці (з запасом 25 %). Повертає кількість облич."""
    boxes = detect_faces(img) if boxes is None else boxes
    H, W = img.shape[:2]
    for (x, y, fw, fh) in boxes:
        px, py = int(fw * 0.25), int(fh * 0.25)
        x0, y0, x1, y1 = max(0, x - px), max(0, y - py), min(W, x + fw + px), min(H, y + fh + py)
        roi = img[y0:y1, x0:x1]
        if roi.size == 0:
            continue
        small = cv2.resize(roi, (max(1, roi.shape[1] // 16), max(1, roi.shape[0] // 16)), interpolation=cv2.INTER_LINEAR)
        img[y0:y1, x0:x1] = cv2.GaussianBlur(cv2.resize(small, (roi.shape[1], roi.shape[0]), interpolation=cv2.INTER_NEAREST), (31, 31), 0)
    return len(boxes)


def gray_world(img: np.ndarray) -> tuple[float, float, float]:
    """Баланс білого «сірий світ»: середні каналів вирівнюються до спільного середнього.
    Множники обмежено 0,7–1,4, щоб не «перефарбовувати» насичені сцени."""
    b, g, r = (float(img[..., i].mean()) or 1.0 for i in range(3))
    m = (r + g + b) / 3

    def k(c: float) -> float:
        return round(min(1.4, max(0.7, m / c)), 3)

    return k(r), k(g), k(b)
