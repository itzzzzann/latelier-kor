import httpx
import pytest

from app.modules.monitoring import ai
from app.modules.monitoring.measure import CARD_WIDTH_CM, length_from_photo
from tests.conftest import jpeg

API = "/api/v1"


def test_length_from_photo_scales_by_card():
    # картка 8,56 см = 100 px → волосся 500 px = 42,8 см
    assert length_from_photo(((100, 100), (200, 100)), ((300, 50), (300, 550))) == round(5 * CARD_WIDTH_CM, 1)


def test_length_from_photo_rejects_tiny_reference():
    with pytest.raises(ValueError):
        length_from_photo(((0, 0), (5, 0)), ((0, 0), (0, 500)))


def test_calibrated_measurement_saved(client, auth, with_plan):
    ci = client.post(f"{API}/checkins", headers=auth).json()
    client.post(f"{API}/checkins/{ci['id']}/photos", headers=auth, data={"angle": "BACK"},
                files={"file": ("b.jpg", jpeg(), "image/jpeg")})
    body = {"calibration": {"ref": [[100, 100], [200, 100]], "hair": [[300, 50], [300, 450]]}}
    r = client.post(f"{API}/checkins/{ci['id']}/measurement", json=body, headers=auth)
    assert r.status_code == 200, r.text
    m = r.json()["measurement"]
    assert m["source"] == "PHOTO_CALIBRATED" and m["length_cm"] == round(4 * CARD_WIDTH_CM, 1)


def test_measurement_requires_length_or_points(client, auth, with_plan):
    ci = client.post(f"{API}/checkins", headers=auth).json()
    r = client.post(f"{API}/checkins/{ci['id']}/measurement", json={}, headers=auth)
    assert r.status_code == 422


def test_anthropic_client_parses_fenced_json(monkeypatch):
    monkeypatch.setenv("AI_PROVIDER", "anthropic")
    monkeypatch.setenv("AI_API_KEY", "test")
    from app.core.config import get_settings
    get_settings.cache_clear()

    def fake_post(url, **kw):
        assert kw["headers"]["x-api-key"] == "test"
        assert any(p["type"] == "image" for p in kw["json"]["messages"][0]["content"])
        text = '```json\n{"density":4,"split_ends":3,"shine":5,"smoothness":4,"comment":"Добре"}\n```'
        return httpx.Response(200, json={"content": [{"type": "text", "text": text}]}, request=httpx.Request("POST", url))

    monkeypatch.setattr(ai.httpx, "post", fake_post)
    try:
        client_ = ai.get_ai_client()
        assert isinstance(client_, ai.AnthropicAIClient)
        assert client_.assess([jpeg()], [])["shine"] == 5
    finally:
        monkeypatch.delenv("AI_PROVIDER")
        monkeypatch.delenv("AI_API_KEY")
        get_settings.cache_clear()
