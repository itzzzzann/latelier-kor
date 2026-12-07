"""Наскрізна перевірка інтерфейсу на піднятому стеку: вхід демо-користувача,
обхід основних екранів на ПК і телефоні, знімки екрана. Падає, якщо на сторінці
сталася помилка JavaScript."""
import base64
import io
import sys
import tarfile
from pathlib import Path

from playwright.sync_api import sync_playwright

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:8080"
OUT = Path("e2e-shots")
OUT.mkdir(exist_ok=True)
errors: list[str] = []


def noise_png(w: int = 900, h: int = 1200) -> bytes:
    """Різке фото-шум для перевірки якості (без сторонніх бібліотек)."""
    import os
    import struct
    import zlib

    raw = b"".join(b"\x00" + bytes(min(255, 70 + b % 120) for b in os.urandom(w * 3)) for _ in range(h))
    def chunk(t, d):
        return struct.pack(">I", len(d)) + t + d + struct.pack(">I", zlib.crc32(t + d) & 0xFFFFFFFF)
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0)) + chunk(b"IDAT", zlib.compress(raw, 1)) + chunk(b"IEND", b"")


def checkin_flow(page):
    page.goto(BASE + "/checkin")
    page.wait_for_timeout(1200)
    if page.locator("button:has-text('Почати')").count():
        page.click("button:has-text('Почати')")
        page.wait_for_timeout(800)
    png = OUT / "photo.png"
    png.write_bytes(noise_png())
    # камера з рамкою-підказкою (у CI – фейковий пристрій Chromium)
    cam_btn = page.locator("button:has-text('Зняти')").first
    if cam_btn.count():
        cam_btn.click()
        page.wait_for_timeout(1800)
        page.screenshot(path=str(OUT / "40b-camera.png"))
        page.keyboard.press("Escape")
        page.wait_for_timeout(400)
    page.locator("input[type=file]").first.set_input_files(str(png))
    page.wait_for_selector("text=Фото підходить", timeout=15000)
    shot(page, "41-checkin-photos")
    page.click("button:has-text('Далі')")
    page.wait_for_timeout(800)
    if page.locator("button:has-text('Оцінити фото')").count():
        page.click("button:has-text('Оцінити фото')")
        page.wait_for_selector("text=Густота", timeout=20000)
        shot(page, "42-checkin-ai")
        page.click("button:has-text('Далі')")
        page.wait_for_timeout(800)
    page.click("button:has-text('За фото з карткою')")
    page.wait_for_selector(".measure img", timeout=10000)
    page.wait_for_timeout(800)
    img = page.locator(".measure img")
    box = img.bounding_box()
    for fx, fy in ((0.30, 0.55), (0.55, 0.55), (0.50, 0.08), (0.50, 0.92)):
        img.click(position={"x": box["width"] * fx, "y": box["height"] * fy})   # прокручує до точки сама
        page.wait_for_timeout(250)
    shot(page, "43-checkin-measure")
    page.click("button:has-text('Зберегти чекін')")
    page.wait_for_selector("text=Подивитися прогрес", timeout=15000)
    page.wait_for_timeout(600)
    page.screenshot(path=str(OUT / "44-checkin-result.png"))
    png.unlink()


def watch(page):
    page.on("pageerror", lambda e: errors.append(f"{page.url}: {e}"))


def shot(page, name):
    page.wait_for_timeout(1800)
    page.screenshot(path=str(OUT / f"{name}.png"), full_page=True)


try:
    with sync_playwright() as p:
        b = p.chromium.launch(args=["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"])
        anon = b.new_page(viewport={"width": 1366, "height": 860})
        watch(anon)
        anon.goto(BASE + "/")
        shot(anon, "01-landing")
        anon.goto(BASE + "/register")
        shot(anon, "02-register")

        for label, vp in (("desk", {"width": 1366, "height": 860}), ("mob", {"width": 390, "height": 844})):
            ctx = b.new_context(viewport=vp, device_scale_factor=1)
            page = ctx.new_page()
            watch(page)
            page.goto(BASE + "/login")
            page.fill("input[type=email]", "demo@latelier.app")
            page.fill("input[type=password]", "demo12345")
            page.click("button:has-text('Увійти')")
            page.wait_for_url("**/today", timeout=15000)
            page.wait_for_timeout(2500)
            if label == "desk":
                page.screenshot(path=str(OUT / f"10-tour-{label}.png"))
            if page.locator("button:has-text('Пропустити')").count():
                page.click("button:has-text('Пропустити')")
            shot(page, f"11-today-{label}")
            if label == "desk":
                page.locator("[data-tour=bell]").click()
                page.wait_for_timeout(600)
                page.screenshot(path=str(OUT / "12-bell.png"))
                page.keyboard.press("Escape")
                page.mouse.click(5, 5)
            for path, name in (("/plan", "20-plan"), ("/progress", "30-progress"), ("/progress?tab=advice", "31-advice"),
                               ("/progress?tab=history", "32-history"), ("/checkin", "40-checkin"), ("/profile", "50-profile"),
                               ("/feedback", "60-feedback")):
                page.goto(BASE + path)
                shot(page, f"{name}-{label}")
            if label == "desk":
                checkin_flow(page)
                page.goto(BASE + "/today")
                shot(page, "13-today-after-checkin")
                page.goto(BASE + "/progress")
                page.wait_for_timeout(1200)
                btn = page.locator("button:has-text('Чому саме ця дата?')")
                if btn.count():
                    btn.click()
                    page.wait_for_timeout(700)
                    page.screenshot(path=str(OUT / "33-why-modal.png"))
            ctx.close()

        # адміністратор: SUS-статистика і користувачі
        ctx = b.new_context(viewport={"width": 1366, "height": 860})
        page = ctx.new_page()
        watch(page)
        page.goto(BASE + "/login")
        page.fill("input[type=email]", "admin@latelier.app")
        page.fill("input[type=password]", "admin12345")
        page.click("button:has-text('Увійти')")
        page.wait_for_url("**/admin", timeout=15000)
        shot(page, "70-admin")
        ctx.close()
        b.close()

except Exception as exc:  # noqa: BLE001
    errors.append(f"сценарій перервано: {exc!r}"[:600])

buf = io.BytesIO()
with tarfile.open(fileobj=buf, mode="w:gz") as t:
    for f in sorted(OUT.glob("*.png")):
        t.add(f, arcname=f.name)
print("SHOTS_B64:" + base64.b64encode(buf.getvalue()).decode())
if errors:
    print("Помилки на сторінках:", *errors, sep="\n")
    sys.exit(1)
print("OK, екранів:", len(list(OUT.glob('*.png'))))
