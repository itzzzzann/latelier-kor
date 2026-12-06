from datetime import date, datetime, timedelta, timezone

from sqlalchemy import select

from app.db.models import CarePlan, PlanStatus
from app.modules.notifications import jobs
from tests.conftest import PROFILE

API = "/api/v1"


def test_unrealistic_goal_rejected(client, auth):
    bad = {**PROFILE, "target_date": (date.today() + timedelta(days=60)).isoformat()}
    r = client.put(f"{API}/profile", json=bad, headers=auth)
    assert r.status_code == 422 and r.json()["detail"]["code"] == "BR-17"
    assert r.json()["detail"]["suggested_date"]


def test_plan_generation_respects_profile(client, auth):
    client.put(f"{API}/profile", json={**PROFILE, "heat_styling_per_week": 0}, headers=auth)
    plan = client.post(f"{API}/plan/generate", headers=auth).json()
    codes = {i["procedure_code"] for i in plan["items"]}
    assert "WASH" in codes and "HEAT_PROTECT" not in codes                        # BR-18
    assert "CURL_CREAM" not in codes                                             # лише для 3A–4C


def test_mask_interval_rule(client, auth):
    client.put(f"{API}/profile", json=PROFILE, headers=auth)
    plan = client.post(f"{API}/plan/generate", headers=auth).json()
    mask = next(i for i in plan["items"] if i["procedure_code"] == "MASK_REPAIR")
    body = {"procedure_type_id": mask["procedure_type_id"], "recurrence": "EVERY:2"}
    r = client.patch(f"{API}/plan/items/{mask['id']}", json=body, headers=auth)
    assert r.status_code == 422 and r.json()["detail"]["code"] == "BR-04"
    body["recurrence"] = "WEEKLY:MO,FR"
    assert client.patch(f"{API}/plan/items/{mask['id']}", json=body, headers=auth).status_code == 200


def test_single_active_plan(client, auth, db, with_plan):
    second = client.post(f"{API}/plan/generate", headers=auth).json()
    client.post(f"{API}/plan/{second['id']}/activate", headers=auth)
    statuses = sorted(p.status for p in db.scalars(select(CarePlan)))
    assert statuses.count(PlanStatus.ACTIVE) == 1                                 # BR-02


def test_today_check_and_note(client, auth, with_plan):
    t = client.get(f"{API}/today", headers=auth).json()
    assert t["planned_count"] > 0
    item = t["items"][0]["item"]
    t2 = client.post(f"{API}/today/check", json={"plan_item_id": item["id"]}, headers=auth).json()
    assert t2["done_count"] == 1
    t3 = client.put(f"{API}/today/note", json={"note": "Волосся м’якше", "rating": 4}, headers=auth).json()
    assert t3["rating"] == 4 and t3["regularity_14d"] is not None
    assert client.post(f"{API}/diary/haircut", json={"cut_length_cm": 1.5}, headers=auth).status_code == 201
    days = client.get(f"{API}/diary", headers=auth).json()
    assert any(e["type"] == "HAIRCUT" for e in days[0]["entries"])


def test_reminder_skipped_when_done(client, auth, db, with_plan):
    """BR-12: нагадування N-03 не надсилається, якщо крок уже відмічено."""
    t = client.get(f"{API}/today", headers=auth).json()
    timed = [x["item"] for x in t["items"] if x["item"]["preferred_time"]]
    assert timed
    item = timed[0]
    hh, mm = map(int, item["preferred_time"][:5].split(":"))
    local_day = date.fromisoformat(t["day"])
    from zoneinfo import ZoneInfo
    at = datetime(local_day.year, local_day.month, local_day.day, hh, mm, tzinfo=ZoneInfo("Europe/Kyiv"))
    now = (at - timedelta(minutes=10)).astimezone(timezone.utc)
    client.post(f"{API}/today/check", json={"plan_item_id": item["id"]}, headers=auth)
    sent_titles = []
    jobs.send_reminders(db, now=now)
    feed = client.get(f"{API}/notifications", headers=auth).json()
    sent_titles = [n["body"] for n in feed if n["code"] == "N-03"]
    assert not any(item["procedure_name"] in b for b in sent_titles)


def test_unknown_porosity_and_streak(client, auth):
    assert client.put(f"{API}/profile", json={**PROFILE, "porosity": "UNKNOWN"}, headers=auth).status_code == 200
    plan = client.post(f"{API}/plan/generate", headers=auth).json()
    assert plan["items"]                                                         # «не знаю» → як середня
    client.post(f"{API}/plan/{plan['id']}/activate", headers=auth)
    t = client.get(f"{API}/today", headers=auth).json()
    assert t["streak_days"] == 0
    for it in t["items"]:
        t = client.post(f"{API}/today/check", json={"plan_item_id": it["item"]["id"]}, headers=auth).json()
    assert t["streak_days"] == (1 if t["planned_count"] else 0)
