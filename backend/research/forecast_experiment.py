"""Експеримент: точність прогнозу довжини волосся (розділ «Експериментальне дослідження»).

Імітаційне моделювання когорти користувачів з відомою «справжньою» швидкістю росту.
Для кожного користувача генеруються чекіни раз на ~14 днів із похибкою виміру,
після k чекінів будується прогноз на 30/60/90 днів уперед і дата досягнення цілі,
які порівнюються зі справжніми значеннями.

Порівнювані методи:
  POP   – «як у всіх»: остання довжина + 1,25 см/міс (без персоналізації);
  OLS   – лише метод найменших квадратів за вимірами користувача (формула 2.3), без апріорі;
  BAYES – запропонована модель (формули 2.3–2.12): МНК + байєсівське уточнення.

Сценарії:
  base      – похибка виміру 0,3 см (стрічка), рівномірний ріст;
  noisy     – похибка 0,6 см (неакуратний вимір або вимір за фото);
  breakage  – базовий + незафіксоване обламування кінчиків (у середньому 0,15 см/міс);
  atypical  – ширший розкид швидкостей (0,5–2,2 см/міс).

Запуск:  python -m research.forecast_experiment [--n 2000] [--out ../docs/experiment]
"""
from __future__ import annotations

import argparse
import json
import math
from dataclasses import dataclass
from datetime import date, timedelta
from pathlib import Path

import numpy as np

from app.modules.analytics import engine as E

DAYS_PER_MONTH = 30.44
POP_V = 1.25 / DAYS_PER_MONTH
HORIZONS = (30, 60, 90)
KS = (2, 3, 4, 5, 6, 8)
GOAL_GAIN_CM = 12.0
START = date(2026, 1, 5)


@dataclass(frozen=True)
class Scenario:
    name: str
    title: str
    sigma_meas: float
    v_mean: float = 1.25
    v_sd: float = 0.25
    v_lo: float = 0.6
    v_hi: float = 2.0
    breakage_cm_month: float = 0.0


SCENARIOS = [
    Scenario("base", "Базовий (стрічка, σ = 0,3 см)", 0.3),
    Scenario("noisy", "Неточні виміри (σ = 0,6 см)", 0.6),
    Scenario("breakage", "Незафіксоване обламування кінчиків", 0.3, breakage_cm_month=0.15),
    Scenario("atypical", "Широкий розкид швидкостей", 0.3, v_sd=0.45, v_lo=0.5, v_hi=2.2),
]


def simulate_user(rng: np.random.Generator, sc: Scenario, n_checkins: int):
    v = float(np.clip(rng.normal(sc.v_mean, sc.v_sd), sc.v_lo, sc.v_hi)) / DAYS_PER_MONTH  # см/добу
    brk = rng.exponential(sc.breakage_cm_month) / DAYS_PER_MONTH if sc.breakage_cm_month else 0.0
    eff = v - brk
    l0 = float(rng.uniform(25, 50))
    days = [0]
    for _ in range(n_checkins - 1 + 8):           # запас на горизонти прогнозу
        days.append(days[-1] + int(rng.integers(11, 18)))

    def true_len(t: float) -> float:
        return l0 + eff * t

    obs = [E.Observation(START + timedelta(days=d), round(true_len(d) + rng.normal(0, sc.sigma_meas), 1)) for d in days]
    return eff, l0, true_len, obs, days


def forecast(method: str, obs: list[E.Observation]) -> tuple[float, float, float, float, float]:
    """Повертає (опорна довжина, швидкість см/добу, σ_v, σ опори, σ нового виміру) для методу."""
    est = E.estimate(obs)
    if method == "BAYES2":
        a = E.anchor(est)
        return a.length, est.v_hat, est.sigma_v, a.sigma_anchor, a.sigma_meas
    if method == "BAYES":
        return est.last_length, est.v_hat, est.sigma_v, 0.0, E.SIGMA_M
    if method == "OLS":
        v = est.v_mnk if est.v_mnk is not None else POP_V
        sv = math.sqrt(est.d_mnk) if est.d_mnk else E.TAU
        return est.last_length, v, sv, 0.0, E.SIGMA_M
    return est.last_length, POP_V, E.TAU, 0.0, E.SIGMA_M


def run(sc: Scenario, n_users: int, seed: int) -> dict:
    rng = np.random.default_rng(seed)
    methods = ("POP", "OLS", "BAYES", "BAYES2")
    err = {m: {k: {h: [] for h in HORIZONS} for k in KS} for m in methods}
    cover = {m: {k: {h: [] for h in HORIZONS} for k in KS} for m in methods}
    width = {m: {k: {h: [] for h in HORIZONS} for k in KS} for m in methods}
    goal_err = {m: {k: [] for k in KS} for m in methods}
    goal_cover = {m: {k: [] for k in KS} for m in methods}

    for _ in range(n_users):
        eff, l0, true_len, obs, days = simulate_user(rng, sc, max(KS))
        if eff <= 0:
            continue
        target = l0 + GOAL_GAIN_CM
        true_goal_t = GOAL_GAIN_CM / eff
        for k in KS:
            hist = obs[:k]
            t_last = days[k - 1]
            for m in methods:
                last, v, sv, s_anchor, s_meas = forecast(m, hist)
                for h in HORIZONS:
                    l_hat = last + v * h
                    delta = E.Z95 * math.sqrt(s_meas ** 2 + s_anchor ** 2 + (sv * h) ** 2)
                    observed = true_len(t_last + h) + rng.normal(0, sc.sigma_meas)
                    err[m][k][h].append(l_hat - true_len(t_last + h))
                    cover[m][k][h].append(abs(observed - l_hat) <= delta)
                    width[m][k][h].append(2 * delta)
                remain = target - last
                if v > 0:
                    t_star = t_last + remain / v
                    lo = t_last + remain / (v + E.Z95 * sv)
                    v_lo = v - E.Z95 * sv
                    hi = t_last + (remain / v_lo if v_lo > 0 else 3 * remain / v)
                    goal_err[m][k].append(t_star - true_goal_t)
                    goal_cover[m][k].append(lo <= true_goal_t <= hi)

    def mae(x):
        return float(np.mean(np.abs(x)))

    out = {"scenario": sc.name, "title": sc.title, "n_users": n_users, "methods": {}}
    for m in methods:
        out["methods"][m] = {
            str(k): {
                **{f"mae_{h}": round(mae(err[m][k][h]), 3) for h in HORIZONS},
                **{f"bias_{h}": round(float(np.mean(err[m][k][h])), 3) for h in HORIZONS},
                **{f"cover_{h}": round(float(np.mean(cover[m][k][h])), 3) for h in HORIZONS},
                **{f"width_{h}": round(float(np.mean(width[m][k][h])), 2) for h in HORIZONS},
                "goal_mae_days": round(float(np.median(np.abs(goal_err[m][k]))), 1),
                "goal_cover": round(float(np.mean(goal_cover[m][k])), 3),
            }
            for k in KS
        }
    return out


def plots(results: list[dict], out: Path) -> list[str]:
    import matplotlib

    matplotlib.use("Agg")
    import matplotlib.pyplot as plt

    colors = {"POP": "#9b82d9", "OLS": "#c7a03a", "BAYES": "#d18aa9", "BAYES2": "#8e2f5e"}
    names = {"POP": "Середня швидкість", "OLS": "Лише МНК", "BAYES": "Модель (курсова)", "BAYES2": "Модель з уточненим інтервалом"}
    files = []
    for metric, ylabel, fname, ref in (
        ("mae_60", "Середня абсолютна похибка, см", "mae_60.png", None),
        ("cover_60", "Частка вимірів в інтервалі", "cover_60.png", 0.95),
        ("goal_mae_days", "Медіанна похибка дати цілі, днів", "goal_mae.png", None),
    ):
        fig, axes = plt.subplots(1, len(results), figsize=(4 * len(results), 3.4), sharey=True)
        for ax, r in zip(axes, results):
            for m, series in r["methods"].items():
                ax.plot(KS, [series[str(k)][metric] for k in KS], marker="o", color=colors[m], label=names[m], lw=2)
            if ref is not None:
                ax.axhline(ref, color="#261a33", lw=1, ls="--")
            ax.set_title(r["title"], fontsize=9)
            ax.set_xlabel("Кількість чекінів")
            ax.grid(alpha=0.25)
        axes[0].set_ylabel(ylabel)
        axes[0].legend(fontsize=8)
        fig.tight_layout()
        fig.savefig(out / fname, dpi=150)
        plt.close(fig)
        files.append(fname)
    return files


def report(results: list[dict], out: Path, figs: list[str]) -> None:
    names = {"POP": "Середня швидкість (1,25 см/міс)", "OLS": "Лише МНК", "BAYES": "Модель курсової (2.10)", "BAYES2": "Модель з уточненим інтервалом"}
    lines = [
        "# Експериментальне дослідження точності прогнозу",
        "",
        "Згенеровано скриптом `backend/research/forecast_experiment.py`. Результати відтворювані (фіксоване зерно генератора).",
        "",
        "## Постановка",
        "",
        f"- Когорта з {results[0]['n_users']} імітованих користувачів на кожен сценарій; справжня швидкість росту кожного – з нормального розподілу (середнє 1,25 см/міс), обрізаного до фізіологічного діапазону.",
        "- Чекіни раз на 11–17 днів; виміряна довжина = справжня + нормальна похибка виміру.",
        "- Після k чекінів кожен метод прогнозує довжину через 30, 60 і 90 днів та дату, коли буде +12 см.",
        "- Метрики: середня абсолютна похибка (MAE), зсув, частка майбутніх вимірів усередині 95 % інтервалу (покриття), середня ширина інтервалу, медіанна похибка дати цілі в днях і частка випадків, коли справжня дата потрапила в інтервал.",
        "",
        "## Порівнювані методи",
        "",
        "- **Середня швидкість** – остання довжина + 1,25 см/міс для всіх, без персоналізації.",
        "- **Лише МНК** – нахил прямої за вимірами користувача (формула 2.3) без апріорної інформації.",
        "- **Модель курсової** – МНК з байєсівським уточненням (формули 2.3–2.12); прогноз від останнього виміру, Δ = 1,96·√(σ_m² + (σ_v·Δt)²).",
        "- **Модель з уточненим інтервалом** – та сама оцінка швидкості, але прогноз спирається на лінію тренду в момент останнього виміру, а дисперсія включає похибку опори й оцінену похибку виміру: Δ = 1,96·√(σ̂² + σ_A² + (σ_v·Δt)²), σ̂² = max(s², σ_m²), σ_A² = σ̂²/n + (t_n − t̄)²·σ_v².",
        "",
    ]
    for r in results:
        lines += [f"## Сценарій: {r['title']}", "", "Прогноз на 60 днів і дата цілі:", "",
                  "| Метод | k | MAE, см | Зсув, см | Покриття 95 % | Ширина, см | Медіанна похибка дати, дн | Дата в інтервалі |",
                  "|---|---|---|---|---|---|---|---|"]
        for m, series in r["methods"].items():
            for k in (2, 4, 8):
                s = series[str(k)]
                lines.append(f"| {names[m]} | {k} | {s['mae_60']:.2f} | {s['bias_60']:+.2f} | {s['cover_60']:.0%} | {s['width_60']:.1f} | {s['goal_mae_days']:.0f} | {s['goal_cover']:.0%} |")
        lines.append("")
    lines += ["## Графіки", ""] + [f"![{f}]({f})" for f in figs] + [""]
    b = {r["scenario"]: r["methods"] for r in results}
    base, noisy, atyp = b["base"], b["noisy"], b["atypical"]
    lines += [
        "## Висновки",
        "",
        f"1. **Інтервал формули 2.10 завузький.** Прогноз курсової спирається на останній вимір, який сам містить похибку, а в дисперсії її враховано лише раз. Тому з накопиченням чекінів покриття 95 % інтервалу падає до {base['BAYES']['8']['cover_60']:.0%} (k = 8) замість заявлених 95 %.",
        f"2. **Уточнений варіант виправляє це** і заразом зменшує похибку: після 8 чекінів MAE на 60 днів {base['BAYES2']['8']['mae_60']:.2f} см проти {base['BAYES']['8']['mae_60']:.2f} см, покриття {base['BAYES2']['8']['cover_60']:.0%}. За неточних вимірів (σ = 0,6 см) покриття зростає з {noisy['BAYES']['8']['cover_60']:.0%} до {noisy['BAYES2']['8']['cover_60']:.0%}, бо похибка виміру оцінюється з даних. Застосунок використовує уточнений варіант (`FORECAST_ANCHOR=trend`).",
        f"3. **Апріорна інформація потрібна на старті.** Після 2 чекінів чистий МНК помиляється на {base['OLS']['2']['mae_60']:.2f} см, байєсівська модель – на {base['BAYES2']['2']['mae_60']:.2f} см, на рівні підходу «як у всіх» ({base['POP']['2']['mae_60']:.2f} см).",
        f"4. **Персоналізація окупається з даними,** особливо для людей з нетиповою швидкістю росту: після 8 чекінів MAE {atyp['BAYES2']['8']['mae_60']:.2f} см проти {atyp['POP']['8']['mae_60']:.2f} см у підходу «як у всіх», медіанна похибка дати цілі {atyp['BAYES2']['8']['goal_mae_days']:.0f} дн проти {atyp['POP']['8']['goal_mae_days']:.0f} дн.",
        f"5. **Незафіксоване обламування** модель поглинає в оцінку швидкості: зсув прогнозу після 8 чекінів {b['breakage']['BAYES2']['8']['bias_60']:+.2f} см проти {b['breakage']['POP']['8']['bias_60']:+.2f} см у підходу «як у всіх».",
        "",
        "Обмеження: моделювання припускає лінійний ріст і нормальну похибку виміру. Сезонність, гормональні зміни й систематичні помилки виміру потрібно перевірити на реальних даних (див. `docs/usability-study.md`, частина «Точність виміру за фото»).",
    ]
    (out / "README.md").write_text("\n".join(lines), encoding="utf-8")


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--n", type=int, default=2000)
    ap.add_argument("--seed", type=int, default=20261207)
    ap.add_argument("--out", type=Path, default=Path(__file__).resolve().parents[2] / "docs" / "experiment")
    a = ap.parse_args()
    a.out.mkdir(parents=True, exist_ok=True)
    results = [run(sc, a.n, a.seed + i) for i, sc in enumerate(SCENARIOS)]
    (a.out / "results.json").write_text(json.dumps(results, ensure_ascii=False, indent=1), encoding="utf-8")
    figs = plots(results, a.out)
    report(results, a.out, figs)
    print(f"Готово: {a.out}")


if __name__ == "__main__":
    main()
