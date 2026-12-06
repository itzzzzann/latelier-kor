from datetime import date

from sqlalchemy import select

from app.db.models import Recommendation
from tests.conftest import jpeg

API = "/api/v1"


def _upload(client, auth, cid, data, angle="BACK"):
    return client.post(f"{API}/checkins/{cid}/photos", data={"angle": angle},
                       files={"file": ("p.jpg", data, "image/jpeg")}, headers=auth)


def test_photo_quality_rules(client, auth, with_plan):
    cid = client.post(f"{API}/checkins", headers=auth).json()["id"]
    r = _upload(client, auth, cid, jpeg(sharp=False))
    assert r.status_code == 422 and r.json()["detail"]["code"] == "BR-07"
    r = _upload(client, auth, cid, jpeg(size=500))
    assert r.status_code == 422
    r = _upload(client, auth, cid, jpeg())
    assert r.status_code == 200 and len(r.json()["photos"]) == 1
    pid = r.json()["photos"][0]["id"]
    img = client.get(f"{API}/checkins/{cid}/photos/{pid}", headers=auth)
    assert img.status_code == 200 and img.headers["content-type"] == "image/jpeg"


def _checkin(client, auth, length, day, scores=None):
    cid = client.post(f"{API}/checkins", headers=auth).json()["id"]
    assert _upload(client, auth, cid, jpeg()).status_code == 200
    a = client.post(f"{API}/checkins/{cid}/analyze", headers=auth).json()
    assert a["ai_result"] and set(a["ai_result"]) >= {"density", "split_ends", "shine", "smoothness"}
    body = {"length_cm": length, "measured_on": day.isoformat(), **(scores or {})}
    r = client.post(f"{API}/checkins/{cid}/measurement", json=body, headers=auth)
    assert r.status_code == 200, r.text
    return r.json()


def test_forecast_flow(client, auth, with_plan, db):
    _checkin(client, auth, 32.0, date(2026, 5, 1))
    f = client.get(f"{API}/forecast", headers=auth).json()
    assert f["status"] == "DEFERRED" and f["missing"]["check_ins"] == 1           # BR-08
    _checkin(client, auth, 33.3, date(2026, 5, 31))
    _checkin(client, auth, 34.2, date(2026, 7, 1))
    _checkin(client, auth, 33.0, date(2026, 8, 1), {"split_ends_score": 1, "shine_score": 1})
    f = client.get(f"{API}/forecast", headers=auth).json()
    assert f["status"] == "READY" and f["goal_date"] and f["points"]
    assert f["deviation_flag"] and f["deviation_cm"] < -1                         # BR-10
    recs = client.get(f"{API}/recommendations", headers=auth).json()
    assert 0 < len(recs) <= 3
    with_action = next((r for r in recs if r["action"] and not r["medical"]), None)
    if with_action:
        r = client.post(f"{API}/recommendations/{with_action['id']}/accept", headers=auth)
        assert r.status_code == 200
        plan = client.get(f"{API}/plan", headers=auth).json()
        assert any(i["procedure_code"] == with_action["action"]["procedure_code"] for i in plan["items"])
    feed = client.get(f"{API}/notifications", headers=auth).json()
    assert any(n["code"] == "N-07" for n in feed)


def test_medical_advice_not_applied(client, auth, with_plan, db):
    _checkin(client, auth, 32.0, date(2026, 5, 1), {"density_score": 5})
    _checkin(client, auth, 33.2, date(2026, 6, 1), {"density_score": 2})
    rec = db.scalar(select(Recommendation).where(Recommendation.rule_code == "R-07"))
    assert rec is not None and rec.medical
    r = client.post(f"{API}/recommendations/{rec.id}/accept", headers=auth)
    assert r.status_code == 409 and r.json()["detail"]["code"] == "BR-11"


def test_reports_pdf(client, auth, with_plan):
    for path in ("/reports/progress.pdf", "/reports/weekly-plan.pdf"):
        r = client.get(f"{API}{path}", headers=auth)
        assert r.status_code == 200 and r.content[:4] == b"%PDF"
