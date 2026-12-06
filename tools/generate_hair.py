"""Генеративне «фото» волосся зі спини на замші для інтерфейсу (frontend/public/img).

Запуск: python tools/generate_hair.py final  → hair-back.jpg, hair-short.jpg
Власна графіка замість стокових фото: без питань авторських прав, відтворювана (фіксоване зерно)."""
import numpy as np
from PIL import Image, ImageDraw, ImageFilter


def smooth(t):
    t = min(max(t, 0.0), 1.0)
    return t * t * (3 - 2 * t)


def render(W=1200, H=1500, seed=7, length=0.80, out="hair.jpg", ss=2, crop_top=0.0):
    rng = np.random.default_rng(seed)
    w, h = W * ss, H * ss
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    # тло: замшева куртка
    base = np.array([112, 74, 48], np.float32)
    vign = 1 - 0.55 * (((xx / w - 0.5) ** 2) * 1.6 + ((yy / h - 0.45) ** 2) * 1.2)
    n = rng.normal(0, 1, (h // 6 + 1, w // 6 + 1)).astype(np.float32)
    n = np.array(Image.fromarray(((n - n.min()) / np.ptp(n) * 255).astype(np.uint8)).resize((w, h), Image.BICUBIC), np.float32) / 255
    img = base * (vign[..., None] * 0.92 + 0.16 * n[..., None])
    canvas = Image.fromarray(np.clip(img, 0, 255).astype(np.uint8)).convert("RGBA")

    cx = w * 0.5
    top = -h * 0.12
    bottom = h * length
    half_top, half_bot = w * 0.16, w * 0.31
    passes = [  # (кількість, світлість, альфа, ширина)
        (6000, 0.55, (60, 120), (2, 4)),    # глибокий темний шар
        (8000, 0.85, (25, 70), (1, 3)),     # основний мед
        (2500, 1.15, (20, 60), (1, 2)),     # світлі пасма зверху
    ]
    # тінь волосся на замші
    sh = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    ImageDraw.Draw(sh).rounded_rectangle((cx - half_bot * 1.02, 0, cx + half_bot * 1.02, bottom * 1.02), radius=int(w * 0.2), fill=(25, 14, 8, 150))
    sh = sh.filter(ImageFilter.GaussianBlur(30 * ss))
    canvas = Image.alpha_composite(canvas, sh).convert("RGB")
    d = ImageDraw.Draw(canvas, "RGBA")      # справжнє змішування альфа
    mask = Image.new("L", (w, h), 0)
    dm = ImageDraw.Draw(mask)
    k_scale = W / 600
    for cnt, light, (a0, a1), (w0, w1) in passes:
        for _ in range(int(cnt * k_scale)):
            u = rng.uniform(-1, 1)
            u = np.sign(u) * abs(u) ** 0.8
            x0 = cx + u * half_top
            xb = cx + u * half_bot * (1 + rng.normal(0, 0.015))
            end = bottom - (abs(u) ** 1.8) * h * 0.13 + rng.normal(0, h * 0.015)
            t = rng.random()
            col = (np.array([214, 174, 122]) * (1 - t) + np.array([140, 96, 56]) * t) * light * rng.uniform(0.75, 1.15)
            col = tuple(int(c) for c in np.clip(col, 0, 255))
            ph = rng.uniform(0, 6.28)
            freq = rng.uniform(3, 6)
            pts = []
            steps = 70
            for k in range(steps + 1):
                sv = k / steps
                y = top + (end - top) * sv
                x = x0 + (xb - x0) * smooth((sv - 0.05) / 0.6) + np.sin(sv * freq + ph) * w * 0.0025
                if sv > 0.86:
                    x -= np.sign(u) * ((sv - 0.86) / 0.14) ** 2 * w * 0.025 * abs(u)
                pts.append((x, y))
            a = int(rng.uniform(a0, a1))
            wd = max(1, int(rng.integers(w0, w1 + 1) * max(1.0, k_scale * 0.75)))
            cut = int(steps * 0.93)
            d.line(pts[:cut], fill=(*col, a), width=wd)
            d.line(pts[cut - 1:], fill=(*col, a // 2), width=max(1, wd - 1))
            dm.line(pts, fill=255, width=wd + 2)
    canvas = canvas.filter(ImageFilter.GaussianBlur(ss * 0.5))
    M = np.array(mask.filter(ImageFilter.GaussianBlur(ss * 3)), np.float32)[..., None] / 255
    C = np.array(canvas, np.float32)
    rel = (xx - cx) / (half_bot)
    yb = 0.30 + 0.035 * rel ** 2
    band = (np.exp(-((yy / h - yb) / 0.055) ** 2) * 0.75 + np.exp(-((yy / h - (yb + 0.27)) / 0.04) ** 2) * 0.3)[..., None]
    side = (1 - 0.38 * np.clip(np.abs(rel), 0, 1) ** 2.5)[..., None]
    down = (0.86 + 0.14 * np.exp(-((yy / h - 0.32) / 0.25) ** 2))[..., None]
    lit = (C * (1 + band * 0.3) + np.array([40, 33, 22], np.float32) * band) * side * down
    C = C * (1 - M) + lit * M
    canvas = Image.fromarray(np.clip(C, 0, 255).astype(np.uint8))
    arr = np.array(canvas, np.float32)
    arr += rng.normal(0, 5, (h, w, 1)).astype(np.float32)  # зерно плівки
    # тепла тонування
    arr[..., 0] *= 1.03
    arr[..., 2] *= 0.94
    im = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8)).resize((W, H), Image.LANCZOS)
    im.save(out, quality=84, optimize=True, progressive=True)
    return im


if __name__ == "__main__":
    import sys
    if len(sys.argv) > 1 and sys.argv[1] == "final":
        render(W=1400, H=1750, out="hair-back.jpg", seed=7, length=0.80)
        render(W=1000, H=1250, out="hair-short.jpg", seed=11, length=0.52)
    else:
        render(W=600, H=750, out="proto.jpg")
