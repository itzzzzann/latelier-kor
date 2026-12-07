"""Функції за мотивами патентів (дипломна)."""
import numpy as np

from app.modules.analytics import service as svc
from app.modules.analytics.rules import Context, evaluate
from app.modules.monitoring import ai, quality

API = "/api/v1"


def test_face_cascades_are_available():
    # opencv-python-headless постачає каскади Хаара – без них розмиття облич не працює
    assert len(quality._detectors()) >= 1


def test_blur_faces_changes_only_face_region():
    rng = np.random.default_rng(1)
    img = rng.integers(0, 255, (400, 400, 3), dtype=np.uint8)
    before = img.copy()
    assert quality.blur_faces(img, [(150, 150, 80, 80)]) == 1
    assert not np.array_equal(img[160:220, 160:220], before[160:220, 160:220])   # обличчя розмите
    assert np.array_equal(img[:100, :100], before[:100, :100])                   # решта не змінилась


def test_gray_world_balances_channels():
    img = np.full((50, 50, 3), (60, 120, 180), np.uint8)   # BGR: теплий відтінок
    r, g, b = quality.gray_world(img)
    assert r < 1 < b and g == 1.0


def test_ai_validate_keeps_optional_traits():
    d = ai._validate({"density": 4, "split_ends": 3, "shine": 4, "smoothness": 4, "frizz": 2, "oiliness": 9})
    assert d["frizz"] == 2 and "oiliness" not in d          # невалідне значення відкидається
    assert "frizz" not in ai._validate({"density": 4, "split_ends": 3, "shine": 4, "smoothness": 4})


def _ctx(**kw):
    base = dict(regularity=0.9, deviation_cm=None, deviation_flag=False, velocity_cm_month=1.2, n_points=4,
                split_ends=4, shine=4, smoothness=4, density=4, prev_density=4, heat_unprotected_share=0.0,
                days_since_trim=30, scalp="NORMAL", plan_codes=set())
    base.update(kw)
    return Context(**base)


def test_frizz_and_oiliness_rules():
    codes = {a.code for a in evaluate(_ctx(frizz=2, oiliness=1))}
    assert {"R-12", "R-13"} <= codes
    assert not {"R-12", "R-13"} & {a.code for a in evaluate(_ctx(frizz=2, oiliness=1, plan_codes={"CONDITIONER", "CLARIFY"}))}


def test_health_index():
    h = svc.health_index({"density": 5, "shine": 5}, 1.0, 0.0)
    assert h["score"] == 100 and h["label"] == "відмінний"
    h = svc.health_index({"density": 1}, None, None)
    assert h["score"] == 0 and set(h["parts"]) == {"condition"}
    assert svc.health_index({}, None, None)["score"] is None
    mid = svc.health_index({"shine": 3}, 0.5, 0.5)["score"]
    assert mid == 50


def test_acceptance_laplace():
    assert svc.acceptance(0, 0) == 0.5
    assert svc.acceptance(9, 0) > svc.acceptance(0, 9)


def test_feedback_ranking_and_suppression(client, auth, db, with_plan):
    from app.db.models import Recommendation, RecStatus, User
    from app.modules.analytics.rules import Advice
    user = db.query(User).one()
    # інші користувачі часто відхиляють R-05 – він має опинитися нижче за R-06 з тим самим пріоритетом
    for _ in range(6):
        db.add(Recommendation(user_id=user.id, rule_code="R-05", title="t", explanation="e", status=RecStatus.REJECTED))
    db.commit()
    ranked = svc.rank_by_feedback(db, [Advice("R-05", "a", "b", 2), Advice("R-06", "a", "b", 2), Advice("R-07", "m", "m", 0, medical=True)])
    assert [a.code for a in ranked] == ["R-07", "R-06", "R-05"]
    assert "R-05" in svc.suppressed_rules(db, user.id)


def test_health_index_endpoint(client, auth, with_plan):
    r = client.get(f"{API}/health-index", headers=auth)
    assert r.status_code == 200 and "score" in r.json()


def test_admin_rules_endpoint(client, admin_auth):
    assert client.get(f"{API}/admin/rules", headers=admin_auth).status_code == 200
