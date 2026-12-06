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


def watch(page):
    page.on("pageerror", lambda e: errors.append(f"{page.url}: {e}"))


def shot(page, name):
    page.wait_for_timeout(1800)
    page.screenshot(path=str(OUT / f"{name}.png"), full_page=True)


with sync_playwright() as p:
    b = p.chromium.launch()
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
                           ("/progress?tab=history", "32-history"), ("/checkin", "40-checkin"), ("/profile", "50-profile")):
            page.goto(BASE + path)
            shot(page, f"{name}-{label}")
        if label == "desk":
            page.goto(BASE + "/progress")
            page.wait_for_timeout(1200)
            btn = page.locator("button:has-text('Чому саме ця дата?')")
            if btn.count():
                btn.click()
                page.wait_for_timeout(700)
                page.screenshot(path=str(OUT / "33-why-modal.png"))
        ctx.close()
    b.close()

buf = io.BytesIO()
with tarfile.open(fileobj=buf, mode="w:gz") as t:
    for f in sorted(OUT.glob("*.png")):
        t.add(f, arcname=f.name)
print("SHOTS_B64:" + base64.b64encode(buf.getvalue()).decode())
if errors:
    print("Помилки на сторінках:", *errors, sep="\n")
    sys.exit(1)
print("OK, екранів:", len(list(OUT.glob('*.png'))))
