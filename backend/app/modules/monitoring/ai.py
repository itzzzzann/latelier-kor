"""Адаптер IAIClient до мультимодальної моделі (курсова, підрозд. 2.5).

Модель отримує фото попереднього й поточного чекінів і повертає JSON з балами
1–5 для густоти, кінчиків, блиску й гладкості та коротким коментарем.
Дипломна: додано пушистість і жирність (за ознаками WO 2022/109096 A1 – frizz, oiliness);
ці два бали необов’язкові, щоб старі відповіді лишалися валідними.
Оцінювати довжину й ставити діагнози моделі заборонено.

Підтримувані постачальники (AI_PROVIDER):
- anthropic – Claude Messages API (AI_API_KEY, AI_MODEL; AI_API_URL необов’язковий);
- openai – будь-який OpenAI-сумісний endpoint /chat/completions (AI_API_URL, AI_API_KEY, AI_MODEL).
Якщо AI_API_URL не задано, у режимі розробки використовується DemoAIClient,
що формує детерміновані бали з характеристик зображень (лише для демонстрації).
"""
from __future__ import annotations

import base64
import json
from typing import Protocol

import cv2
import httpx
import numpy as np

from app.core.config import get_settings

PROMPT = (
    "Ти – асистент із догляду за волоссям. Порівняй фото волосся (попередній і поточний чекін). "
    "Оціни за шкалою 1–5 (5 – найкраще): density (густота), split_ends (стан кінчиків), shine (блиск), "
    "smoothness (гладкість), frizz (пушистість: 5 – волосся лежить гладко, 1 – сильно пушиться), "
    "oiliness (жирність: 5 – чисте й легке, 1 – жирне біля коренів). НЕ оцінюй довжину і НЕ став медичних діагнозів. "
    'Відповідай лише JSON: {"density":n,"split_ends":n,"shine":n,"smoothness":n,"frizz":n,"oiliness":n,'
    '"comment":"до 200 символів українською"}'
)
KEYS = ("density", "split_ends", "shine", "smoothness")
OPTIONAL_KEYS = ("frizz", "oiliness")


class AIUnavailable(Exception):
    pass


class IAIClient(Protocol):
    def assess(self, current: list[bytes], previous: list[bytes]) -> dict: ...


def _validate(d: dict) -> dict:
    out = {}
    for k in KEYS:
        v = int(d[k])
        if not 1 <= v <= 5:
            raise ValueError(k)
        out[k] = v
    for k in OPTIONAL_KEYS:
        if d.get(k) is not None:
            v = int(d[k])
            if 1 <= v <= 5:
                out[k] = v
    out["comment"] = str(d.get("comment", ""))[:300]
    return out


class HttpAIClient:
    def assess(self, current: list[bytes], previous: list[bytes]) -> dict:
        s = get_settings()
        content: list[dict] = [{"type": "text", "text": PROMPT}]
        for label, imgs in (("Попередній чекін", previous), ("Поточний чекін", current)):
            if imgs:
                content.append({"type": "text", "text": label})
            for b in imgs:
                content.append({"type": "image_url",
                                "image_url": {"url": "data:image/jpeg;base64," + base64.b64encode(b).decode()}})
        try:
            r = httpx.post(s.ai_api_url, timeout=s.ai_timeout_seconds,
                           headers={"Authorization": f"Bearer {s.ai_api_key}"},
                           json={"model": s.ai_model, "messages": [{"role": "user", "content": content}],
                                 "response_format": {"type": "json_object"}, "temperature": 0})
            r.raise_for_status()
            text = r.json()["choices"][0]["message"]["content"]
            return _validate(_parse_json(text))
        except Exception as exc:  # noqa: BLE001
            raise AIUnavailable(str(exc)) from exc


def _parse_json(text: str) -> dict:
    """Модель іноді загортає JSON у ```-блок – прибираємо обгортку."""
    t = text.strip()
    if t.startswith("```"):
        t = t.split("\n", 1)[1] if "\n" in t else t[3:]
        t = t.rsplit("```", 1)[0]
    start, end = t.find("{"), t.rfind("}")
    return json.loads(t[start:end + 1])


def _media_type(b: bytes) -> str:
    return "image/png" if b[:8] == b"\x89PNG\r\n\x1a\n" else "image/jpeg"


class AnthropicAIClient:
    """Claude Messages API з зображеннями (vision)."""

    URL = "https://api.anthropic.com/v1/messages"

    def assess(self, current: list[bytes], previous: list[bytes]) -> dict:
        s = get_settings()
        content: list[dict] = []
        for label, imgs in (("Попередній чекін:", previous), ("Поточний чекін:", current)):
            if not imgs:
                continue
            content.append({"type": "text", "text": label})
            for b in imgs:
                content.append({"type": "image", "source": {"type": "base64", "media_type": _media_type(b),
                                                            "data": base64.b64encode(b).decode()}})
        content.append({"type": "text", "text": PROMPT})
        try:
            r = httpx.post(s.ai_api_url or self.URL, timeout=s.ai_timeout_seconds,
                           headers={"x-api-key": s.ai_api_key, "anthropic-version": "2023-06-01",
                                    "content-type": "application/json"},
                           json={"model": s.ai_model, "max_tokens": 400, "temperature": 0,
                                 "messages": [{"role": "user", "content": content}]})
            r.raise_for_status()
            text = "".join(p.get("text", "") for p in r.json()["content"] if p.get("type") == "text")
            return _validate(_parse_json(text))
        except Exception as exc:  # noqa: BLE001
            raise AIUnavailable(str(exc)) from exc


class DemoAIClient:
    """Демонстраційна оцінка без зовнішнього сервісу (детермінована)."""

    def assess(self, current: list[bytes], previous: list[bytes]) -> dict:
        sharp, bright, sat = [], [], []
        for b in current:
            img = cv2.imdecode(np.frombuffer(b, np.uint8), cv2.IMREAD_COLOR)
            if img is None:
                continue
            g = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
            sharp.append(cv2.Laplacian(g, cv2.CV_64F).var())
            bright.append(g.mean())
            sat.append(cv2.cvtColor(img, cv2.COLOR_BGR2HSV)[..., 1].mean())
        if not sharp:
            raise AIUnavailable("немає фото")

        def band(x: float, lo: float, hi: float) -> int:
            return int(max(1, min(5, round(1 + 4 * (x - lo) / (hi - lo)))))

        return {
            "density": band(float(np.mean(sat)), 20, 140),
            "split_ends": band(float(np.mean(sharp)), 100, 1500),
            "shine": band(float(np.mean(bright)), 60, 190),
            "smoothness": band(float(np.mean(sharp)), 1500, 100),
            "frizz": band(float(np.mean(sharp)), 2500, 200),
            "oiliness": band(float(np.mean(bright)), 200, 80),
            "comment": "Демонстраційна оцінка (ШІ-сервіс не налаштовано).",
        }


def get_ai_client() -> IAIClient:
    s = get_settings()
    if s.ai_provider == "demo":
        return DemoAIClient()
    if s.ai_provider == "anthropic" and s.ai_api_key:
        return AnthropicAIClient()
    if s.ai_api_url:
        return HttpAIClient()
    if s.is_dev:
        return DemoAIClient()
    raise AIUnavailable("ШІ-сервіс не налаштовано")
