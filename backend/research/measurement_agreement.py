"""Узгодженість виміру за фото з виміром стрічкою (метод Бленда–Альтмана).

Вхід: CSV з колонками participant,tape_cm,photo_cm (див. docs/usability-study.md).
Запуск:  python -m research.measurement_agreement research/measurements.csv
"""
from __future__ import annotations

import csv
import sys
from pathlib import Path

import numpy as np


def agreement(tape: np.ndarray, photo: np.ndarray) -> dict:
    diff = photo - tape
    bias = float(diff.mean())
    sd = float(diff.std(ddof=1)) if len(diff) > 1 else 0.0
    return {
        "n": int(len(diff)),
        "bias_cm": round(bias, 2),
        "sd_cm": round(sd, 2),
        "loa_low_cm": round(bias - 1.96 * sd, 2),
        "loa_high_cm": round(bias + 1.96 * sd, 2),
        "mae_cm": round(float(np.abs(diff).mean()), 2),
    }


def main() -> None:
    path = Path(sys.argv[1] if len(sys.argv) > 1 else "research/measurements.csv")
    rows = list(csv.DictReader(path.open(encoding="utf-8")))
    tape = np.array([float(r["tape_cm"]) for r in rows])
    photo = np.array([float(r["photo_cm"]) for r in rows])
    res = agreement(tape, photo)
    for k, v in res.items():
        print(f"{k}: {v}")

    import matplotlib

    matplotlib.use("Agg")
    import matplotlib.pyplot as plt

    mean = (tape + photo) / 2
    diff = photo - tape
    fig, ax = plt.subplots(figsize=(6, 4))
    ax.scatter(mean, diff, color="#8e2f5e")
    for y, ls in ((res["bias_cm"], "-"), (res["loa_low_cm"], "--"), (res["loa_high_cm"], "--")):
        ax.axhline(y, color="#261a33", ls=ls, lw=1)
    ax.set_xlabel("Середнє двох вимірів, см")
    ax.set_ylabel("Фото − стрічка, см")
    ax.set_title("Узгодженість виміру за фото (Бленд–Альтман)")
    ax.grid(alpha=0.25)
    out = Path(__file__).resolve().parents[2] / "docs" / "experiment" / "bland_altman.png"
    fig.tight_layout()
    fig.savefig(out, dpi=150)
    print(f"Графік: {out}")


if __name__ == "__main__":
    main()
