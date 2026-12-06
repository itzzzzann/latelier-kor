"""Друковані форми (ЛР8, підрозд. 2.7): П1 «Звіт про прогрес догляду», П2 «Тижневий план догляду». А4, книжкова."""
from __future__ import annotations

import io
import os
from datetime import date, timedelta

from reportlab.lib.colors import HexColor
from reportlab.lib.pagesizes import A4
from reportlab.lib.units import mm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen.canvas import Canvas

MILK, CREAM, SAND = HexColor("#F5F2EC"), HexColor("#EFECE6"), HexColor("#C8B6A6")
CHOC, DEEP, INK = HexColor("#4A3525"), HexColor("#2A1E17"), HexColor("#141414")
W, H = A4
M = 18 * mm

_FONT_DIRS = ["/usr/share/fonts/truetype/dejavu", "/usr/share/fonts/dejavu", "/Library/Fonts",
              os.path.join(os.path.dirname(__file__), "fonts")]


def _fonts() -> tuple[str, str]:
    if "LK" in pdfmetrics.getRegisteredFontNames():
        return "LK", "LK-B"
    for d in _FONT_DIRS:
        reg, bold = os.path.join(d, "DejaVuSans.ttf"), os.path.join(d, "DejaVuSans-Bold.ttf")
        if os.path.exists(reg):
            pdfmetrics.registerFont(TTFont("LK", reg))
            pdfmetrics.registerFont(TTFont("LK-B", bold if os.path.exists(bold) else reg))
            return "LK", "LK-B"
    return "Helvetica", "Helvetica-Bold"   # без кирилиці – лише як запасний варіант


def _header(c: Canvas, title: str, subtitle: str) -> float:
    f, fb = _fonts()
    c.setFillColor(MILK)
    c.rect(0, 0, W, H, stroke=0, fill=1)
    c.setFillColor(INK)
    c.setFont(fb, 9)
    c.drawString(M, H - M, "L’ATELIER KOR")
    c.setFont(f, 9)
    c.drawRightString(W - M, H - M, subtitle)
    c.setFont(f, 22)
    c.drawString(M, H - M - 16 * mm, title)
    c.setStrokeColor(SAND)
    c.line(M, H - M - 20 * mm, W - M, H - M - 20 * mm)
    return H - M - 30 * mm


def _kpi(c: Canvas, x: float, y: float, w: float, label: str, value: str) -> None:
    f, fb = _fonts()
    c.setFillColor(CREAM)
    c.roundRect(x, y - 22 * mm, w, 22 * mm, 4 * mm, stroke=0, fill=1)
    c.setFillColor(CHOC)
    c.setFont(f, 8)
    c.drawString(x + 4 * mm, y - 7 * mm, label)
    c.setFillColor(INK)
    c.setFont(fb, 15)
    c.drawString(x + 4 * mm, y - 16 * mm, value)


def progress_report(*, name: str, today: date, last_length: float | None, velocity_month: float | None,
                    regularity: float | None, target: float | None, goal_date: date | None,
                    goal_lo: date | None, goal_hi: date | None, actual: list[tuple[date, float]],
                    forecast: list[tuple[date, float, float, float]], scores: dict | None,
                    advice: list[tuple[str, str]]) -> bytes:
    """П1 – формується в процесі 5 у разі досягнення цілі або на запит."""
    buf = io.BytesIO()
    c = Canvas(buf, pagesize=A4)
    f, fb = _fonts()
    y = _header(c, "Звіт про прогрес догляду", f"{name} · {today:%d.%m.%Y}")
    kw = (W - 2 * M - 9 * mm) / 4
    vals = [
        ("Поточна довжина", f"{last_length:.1f} см" if last_length else "—"),
        ("Швидкість росту", f"{velocity_month:.2f} см/міс" if velocity_month else "—"),
        ("Регулярність, 14 дн.", f"{regularity:.0%}" if regularity is not None else "—"),
        ("Дата цілі", f"{goal_date:%d.%m.%Y}" if goal_date else "—"),
    ]
    for i, (lab, v) in enumerate(vals):
        _kpi(c, M + i * (kw + 3 * mm), y, kw, lab, v)
    y -= 30 * mm
    if goal_lo and goal_hi:
        c.setFont(f, 9)
        c.setFillColor(CHOC)
        c.drawString(M, y, f"95 % інтервал дати досягнення {target:.0f} см: {goal_lo:%d.%m.%Y} – {goal_hi:%d.%m.%Y}")
        y -= 8 * mm

    # графік
    gx, gy, gw, gh = M, y - 70 * mm, W - 2 * M, 65 * mm
    c.setFillColor(CREAM)
    c.roundRect(gx, gy, gw, gh, 4 * mm, stroke=0, fill=1)
    pts = [(d, v) for d, v in actual] + [(d, hi) for d, _, _, hi in forecast] + [(d, lo) for d, _, lo, _ in forecast]
    if target:
        pts.append((pts[0][0] if pts else today, target))
    if len(pts) >= 2:
        d0 = min(p[0] for p in pts)
        d1 = max(p[0] for p in pts)
        vmin = min(p[1] for p in pts) - 1
        vmax = max(p[1] for p in pts) + 1
        span = max((d1 - d0).days, 1)

        def X(d: date) -> float:
            return gx + 10 * mm + (gw - 16 * mm) * (d - d0).days / span

        def Y(v: float) -> float:
            return gy + 8 * mm + (gh - 14 * mm) * (v - vmin) / (vmax - vmin)

        if forecast:
            p = c.beginPath()
            p.moveTo(X(forecast[0][0]), Y(forecast[0][3]))
            for d, _, _, hi in forecast:
                p.lineTo(X(d), Y(hi))
            for d, _, lo, _ in reversed(forecast):
                p.lineTo(X(d), Y(lo))
            p.close()
            c.setFillColor(SAND)
            c.drawPath(p, stroke=0, fill=1)
            c.setStrokeColor(CHOC)
            c.setDash(3, 2)
            for (da, va, _, _), (db_, vb, _, _) in zip(forecast, forecast[1:]):
                c.line(X(da), Y(va), X(db_), Y(vb))
            c.setDash()
        if target:
            c.setStrokeColor(SAND)
            c.line(gx + 10 * mm, Y(target), gx + gw - 6 * mm, Y(target))
            c.setFillColor(CHOC)
            c.setFont(f, 7)
            c.drawString(gx + 11 * mm, Y(target) + 1.5 * mm, f"ціль {target:.0f} см")
        c.setStrokeColor(DEEP)
        c.setFillColor(DEEP)
        for (da, va), (db_, vb) in zip(actual, actual[1:]):
            c.line(X(da), Y(va), X(db_), Y(vb))
        for d, v in actual:
            c.circle(X(d), Y(v), 1.3 * mm, stroke=0, fill=1)
        c.setFont(f, 7)
        c.setFillColor(INK)
        c.drawString(gx + 2 * mm, gy + 3 * mm, f"{d0:%m.%Y}")
        c.drawRightString(gx + gw - 3 * mm, gy + 3 * mm, f"{d1:%m.%Y}")
    y = gy - 10 * mm

    if scores:
        c.setFont(fb, 11)
        c.setFillColor(INK)
        c.drawString(M, y, "Стан волосся за останнім чекіном (бали 1–5)")
        y -= 7 * mm
        c.setFont(f, 10)
        names = {"density": "Густота", "split_ends": "Кінчики", "shine": "Блиск", "smoothness": "Гладкість"}
        for i, (k, lab) in enumerate(names.items()):
            v = scores.get(k)
            c.drawString(M + i * 42 * mm, y, f"{lab}: {v if v else '—'}")
        y -= 12 * mm

    c.setFont(fb, 11)
    c.drawString(M, y, "Активні поради")
    y -= 7 * mm
    c.setFont(f, 9)
    for code, title in advice[:6] or [("", "Немає активних порад")]:
        c.drawString(M, y, f"{code}  {title}" if code else title)
        y -= 6 * mm
    c.setFont(f, 7)
    c.setFillColor(CHOC)
    c.drawString(M, 12 * mm, "Прогноз має довідковий характер і не є медичним висновком.")
    c.showPage()
    c.save()
    return buf.getvalue()


def weekly_plan(*, name: str, week_start: date, rows: list[tuple[str, str, str, list[bool]]]) -> bytes:
    """П2 – таблиця кроків на 7 днів із кружками для відміток. rows: (процедура, час, засіб, [пн…нд])."""
    buf = io.BytesIO()
    c = Canvas(buf, pagesize=A4)
    f, fb = _fonts()
    end = week_start + timedelta(days=6)
    y = _header(c, "Тижневий план догляду", f"{name} · {week_start:%d.%m} – {end:%d.%m.%Y}")
    days = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Нд"]
    col0, colw = M, 62 * mm
    dw = (W - 2 * M - colw - 22 * mm) / 7
    c.setFont(fb, 8)
    c.setFillColor(CHOC)
    c.drawString(col0, y, "Крок")
    c.drawString(col0 + colw, y, "Час")
    for i, d in enumerate(days):
        c.drawCentredString(col0 + colw + 22 * mm + dw * (i + 0.5), y, f"{d} {week_start + timedelta(days=i):%d}")
    y -= 4 * mm
    c.setStrokeColor(SAND)
    for name_, tm, product, mask in rows:
        c.line(M, y, W - M, y)
        y -= 9 * mm
        c.setFillColor(INK)
        c.setFont(f, 9)
        c.drawString(col0, y + 2 * mm, name_[:40])
        if product:
            c.setFont(f, 7)
            c.setFillColor(CHOC)
            c.drawString(col0, y - 1.5 * mm, product[:50])
        c.setFont(f, 9)
        c.setFillColor(INK)
        c.drawString(col0 + colw, y + 2 * mm, tm)
        for i, on in enumerate(mask):
            cx = col0 + colw + 22 * mm + dw * (i + 0.5)
            if on:
                c.circle(cx, y + 3 * mm, 2.6 * mm, stroke=1, fill=0)
            else:
                c.setFillColor(SAND)
                c.drawCentredString(cx, y + 2 * mm, "·")
                c.setFillColor(INK)
        if y < 70 * mm:
            break
    c.line(M, y - 2 * mm, W - M, y - 2 * mm)
    y -= 14 * mm
    c.setFont(fb, 10)
    c.drawString(M, y, "Нотатки")
    c.drawString(W / 2 + 4 * mm, y, "На тиждень")
    c.setStrokeColor(SAND)
    for i in range(6):
        yy = y - 9 * mm - i * 8 * mm
        c.line(M, yy, W / 2 - 4 * mm, yy)
    c.setFont(f, 9)
    for i, t in enumerate(["○ Чекін: фото + вимір", "○ Консультація", "○ Підрізання кінчиків", "○ Ціль тижня: ______"]):
        c.drawString(W / 2 + 4 * mm, y - 9 * mm - i * 8 * mm, t)
    c.showPage()
    c.save()
    return buf.getvalue()
