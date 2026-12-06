"""Контрольний приклад розрахунку прогнозу (курсова, підрозд. 2.6, табл. 2.1)."""
from datetime import date

import pytest

from app.modules.analytics import engine as e
from app.modules.analytics.rules import Context, evaluate

OBS = [e.Observation(date(2026, 5, 1), 32.0), e.Observation(date(2026, 5, 31), 33.3),
       e.Observation(date(2026, 7, 1), 34.2), e.Observation(date(2026, 8, 1), 33.9),
       e.Observation(date(2026, 8, 31), 34.9), e.Observation(date(2026, 10, 1), 36.3)]
CUTS = [e.Haircut(date(2026, 8, 1), 2.0)]


def test_corrected_series():
    _, pts = e.corrected_series(OBS, CUTS)
    assert pts == [(0, 32.0), (30, 33.3), (61, 34.2), (92, 35.9), (122, 36.9), (153, 38.3)]


def test_estimate_matches_coursework():
    est = e.estimate(OBS, CUTS)
    assert est.t_mean == pytest.approx(76.33, abs=0.01)
    assert est.l_mean == pytest.approx(35.10, abs=0.01)
    assert est.s_t == pytest.approx(16417.3, abs=0.1)
    assert est.v_mnk == pytest.approx(0.04105, abs=1e-5)
    assert est.s2 == pytest.approx(0.09)            # залишкове СКВ < похибки виміру
    assert est.sigma_v == pytest.approx(0.00228, abs=1e-5)
    assert est.v_cm_month == pytest.approx(1.25, abs=0.01)


def test_goal_date_and_interval():
    est = e.estimate(OBS, CUTS)
    t, lo, hi = e.goal_date(est, 45.0)
    assert t == date(2027, 4, 30)
    assert lo == date(2027, 4, 10)
    assert hi == date(2027, 5, 26)


def test_deviation_detected():
    est = e.estimate(OBS, CUTS)
    err, threshold, flag = e.deviation(est, e.Observation(date(2026, 10, 31), 36.0))
    assert err == pytest.approx(-1.53, abs=0.01)
    assert threshold == 1.0
    assert flag


def test_prior_only_with_single_point():
    est = e.estimate(OBS[:1])
    assert est.v_hat == pytest.approx(e.V0)


def _ctx(**kw) -> Context:
    base = dict(regularity=0.9, deviation_cm=None, deviation_flag=False, velocity_cm_month=1.2, n_points=4,
                split_ends=4, shine=4, smoothness=4, density=4, prev_density=4, heat_unprotected_share=0.0,
                days_since_trim=30, scalp="NORMAL", plan_codes=set())
    base.update(kw)
    return Context(**base)


def test_rules_regularity_and_mask():
    codes = [a.code for a in evaluate(_ctx(regularity=0.4, deviation_cm=-1.5, deviation_flag=True, split_ends=2, days_since_trim=None))]
    assert {"R-01", "R-02", "R-04", "R-09"} <= set(codes)


def test_rules_medical_flag():
    adv = {a.code: a for a in evaluate(_ctx(density=2, prev_density=4))}
    assert adv["R-07"].medical and adv["R-07"].action is None


def test_anchored_variant_on_control_example():
    """Уточнений варіант (docs/experiment): опора на лінію тренду, ширший чесний інтервал."""
    est = e.estimate(OBS, CUTS)
    a = e.anchor(est)
    assert a.length == pytest.approx(36.25, abs=0.01)       # тренд у момент останнього виміру (без стрижки)
    assert 0 < a.sigma_anchor < e.SIGMA_M
    _, d_old = e.predict(est, date(2026, 10, 31))
    _, d_new = e.predict(est, date(2026, 10, 31), anchored=True)
    assert d_new > d_old
    t, lo, hi = e.goal_date(est, 45.0, anchored=True)
    assert lo < t < hi and t == date(2027, 5, 2)
    assert e.deviation(est, e.Observation(date(2026, 10, 31), 36.0), anchored=True)[2]
