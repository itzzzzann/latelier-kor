"""ForecastEngine – математична модель прогнозу (курсова, розд. 2, формули 2.1–2.13).

Модуль не залежить від БД і веб-фреймворку: на вхід – виміри й стрижки,
на вихід – оцінка швидкості, прогноз із 95 % інтервалом і дата досягнення цілі.
Час вимірюється в добах від першого виміру, довжина – у сантиметрах.
"""
from __future__ import annotations

import math
from dataclasses import dataclass, field
from datetime import date, timedelta

SIGMA_M = 0.3           # похибка ручного виміру, см
V0 = 1.25 / 30.44       # апріорна швидкість, см/добу (1,25 см/міс [3])
TAU = 0.010             # апріорне СКВ швидкості, см/добу
Z95 = 1.96
DEVIATION_MIN_CM = 1.0  # BR-10


@dataclass(frozen=True)
class Observation:
    day: date
    length_cm: float


@dataclass(frozen=True)
class Haircut:
    day: date
    cut_cm: float


@dataclass
class Estimate:
    n: int
    t_mean: float
    l_mean: float
    s_t: float
    v_mnk: float | None
    a_mnk: float | None
    s2: float | None
    d_mnk: float | None
    v_hat: float
    sigma_v: float
    last_day: date
    last_length: float
    corrected: list[tuple[float, float]] = field(default_factory=list)   # (t_i, L̃_i)

    @property
    def v_cm_month(self) -> float:
        return self.v_hat * 30.44


def corrected_series(obs: list[Observation], cuts: list[Haircut]) -> tuple[date, list[tuple[float, float]]]:
    """Формула 2.1: L̃_i = L_i + Σ c_k для всіх стрижок t_k ≤ t_i."""
    obs = sorted(obs, key=lambda o: o.day)
    t0 = obs[0].day
    out = []
    for o in obs:
        c = sum(h.cut_cm for h in cuts if t0 <= h.day <= o.day)
        out.append(((o.day - t0).days, o.length_cm + c))
    return t0, out


def estimate(obs: list[Observation], cuts: list[Haircut] | None = None) -> Estimate:
    """Формули 2.3–2.8: МНК + байєсівське уточнення швидкості."""
    if not obs:
        raise ValueError("немає вимірів")
    cuts = cuts or []
    obs = sorted(obs, key=lambda o: o.day)
    _, pts = corrected_series(obs, cuts)
    n = len(pts)
    t_mean = sum(t for t, _ in pts) / n
    l_mean = sum(lv for _, lv in pts) / n
    s_t = sum((t - t_mean) ** 2 for t, _ in pts)
    last = obs[-1]

    if n < 2 or s_t == 0:
        # лише апріорна інформація
        return Estimate(n, t_mean, l_mean, s_t, None, None, None, None, V0, TAU, last.day, last.length_cm, pts)

    v_mnk = sum((t - t_mean) * (lv - l_mean) for t, lv in pts) / s_t           # 2.3
    a_mnk = l_mean - v_mnk * t_mean                                           # 2.4
    if n > 2:
        resid = [lv - a_mnk - v_mnk * t for t, lv in pts]
        s2 = max(sum(e * e for e in resid) / (n - 2), SIGMA_M ** 2)           # 2.5
    else:
        s2 = SIGMA_M ** 2
    d_mnk = s2 / s_t                                                          # 2.6
    var_v = 1.0 / (1.0 / d_mnk + 1.0 / TAU ** 2)                              # 2.7
    v_hat = var_v * (v_mnk / d_mnk + V0 / TAU ** 2)                           # 2.8
    return Estimate(n, t_mean, l_mean, s_t, v_mnk, a_mnk, s2, d_mnk, v_hat, math.sqrt(var_v),
                    last.day, last.length_cm, pts)


@dataclass(frozen=True)
class Anchor:
    """Опорна точка прогнозу на лінії тренду (уточнення за результатами експерименту)."""
    length: float          # L_fit(t_n) = L̄ + v̂ (t_n − t̄)
    sigma_anchor: float    # СКВ опорної точки
    sigma_meas: float      # оцінка похибки одного виміру σ̂ = max(√s², σ_m)


def anchor(est: Estimate) -> Anchor:
    """Замість останнього (зашумленого) виміру прогноз спирається на значення лінії тренду
    в момент останнього виміру. Дисперсія опори: σ̂²/n + (t_n − t̄)²·σ_v²."""
    sig = math.sqrt(max(est.s2 or 0.0, SIGMA_M ** 2))
    if est.n < 2 or est.s_t == 0:
        return Anchor(est.last_length, 0.0, sig)
    t_n = est.corrected[-1][0]
    cut_total = est.corrected[-1][1] - est.last_length          # стрижки, враховані у L̃
    fit = est.l_mean + est.v_hat * (t_n - est.t_mean) - cut_total
    var = sig ** 2 / est.n + (t_n - est.t_mean) ** 2 * est.sigma_v ** 2
    return Anchor(fit, math.sqrt(var), sig)


def _base(est: Estimate, anchored: bool) -> tuple[float, float]:
    """Опорна довжина і дисперсія «шуму» прогнозу без складової швидкості."""
    if anchored:
        a = anchor(est)
        return a.length, a.sigma_meas ** 2 + a.sigma_anchor ** 2
    return est.last_length, SIGMA_M ** 2


def predict(est: Estimate, day: date, anchored: bool = False) -> tuple[float, float]:
    """Формули 2.9–2.10: прогноз L̂(t) і напівширина 95 % інтервалу Δ(t).

    anchored=True – уточнений варіант (експеримент, docs/experiment): опора на лінію тренду
    і дисперсія σ̂² + σ_A² + (σ_v·Δt)² замість σ_m² + (σ_v·Δt)²."""
    dt = (day - est.last_day).days
    base, var0 = _base(est, anchored)
    l_hat = base + est.v_hat * dt
    delta = Z95 * math.sqrt(var0 + (est.sigma_v * dt) ** 2)
    return l_hat, delta


def goal_date(est: Estimate, target_cm: float, anchored: bool = False) -> tuple[date, date, date] | None:
    """Формули 2.11–2.12: дата досягнення цілі та її 95 % інтервал."""
    base, _ = _base(est, anchored)
    remain = target_cm - (base if anchored else est.last_length)
    if remain <= 0 or (anchored and est.last_length >= target_cm):
        return est.last_day, est.last_day, est.last_day
    if est.v_hat <= 0:
        return None
    t_star = remain / est.v_hat
    v_hi = est.v_hat + Z95 * est.sigma_v
    v_lo = est.v_hat - Z95 * est.sigma_v
    lo = remain / v_hi
    hi = remain / v_lo if v_lo > 0 else t_star * 3

    def d(x: float) -> date:
        return est.last_day + timedelta(days=math.floor(x))

    return d(t_star), d(lo), d(hi)


def deviation(est_before: Estimate, obs: Observation, anchored: bool = False) -> tuple[float, float, bool]:
    """Формула 2.13: e = L_obs − L̂(t_obs); відхилення фіксується, якщо |e| > max(1 см; 2σ)."""
    l_hat, delta = predict(est_before, obs.day, anchored)
    e = obs.length_cm - l_hat
    threshold = max(DEVIATION_MIN_CM, 2 * delta / Z95)
    return e, threshold, abs(e) > threshold


def curve(est: Estimate, until: date, step_days: int = 15, anchored: bool = False) -> list[tuple[date, float, float, float]]:
    """Точки графіка прогнозу від останнього виміру до `until`."""
    out = []
    d = est.last_day
    while d <= until:
        l_hat, delta = predict(est, d, anchored)
        out.append((d, l_hat, l_hat - delta, l_hat + delta))
        d += timedelta(days=step_days)
    return out
