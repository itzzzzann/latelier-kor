"""Правила повторення кроків плану.

Формати:
  DAILY            – щодня
  WEEKLY:MO,TH     – у вказані дні тижня (MO TU WE TH FR SA SU)
  EVERY:N          – кожні N днів, починаючи з дати активації плану
"""
from __future__ import annotations

from dataclasses import dataclass
from datetime import date

from fastapi import HTTPException

DAYS = ["MO", "TU", "WE", "TH", "FR", "SA", "SU"]
DAYS_UA = ["пн", "вт", "ср", "чт", "пт", "сб", "нд"]


@dataclass(frozen=True)
class Recurrence:
    kind: str                 # DAILY | WEEKLY | EVERY
    weekdays: tuple[int, ...] = ()
    every: int = 1

    def occurs_on(self, day: date, anchor: date) -> bool:
        if day < anchor:
            return False
        if self.kind == "DAILY":
            return True
        if self.kind == "WEEKLY":
            return day.weekday() in self.weekdays
        return (day - anchor).days % self.every == 0

    def min_gap_days(self) -> int:
        """Найменший інтервал між двома повтореннями – для перевірки BR-04."""
        if self.kind == "DAILY":
            return 1
        if self.kind == "EVERY":
            return self.every
        wd = sorted(self.weekdays)
        if len(wd) == 1:
            return 7
        gaps = [b - a for a, b in zip(wd, wd[1:])] + [wd[0] + 7 - wd[-1]]
        return min(gaps)

    def label(self) -> str:
        if self.kind == "DAILY":
            return "щодня"
        if self.kind == "EVERY":
            return f"кожні {self.every} дн."
        return ", ".join(DAYS_UA[d] for d in self.weekdays)


def parse_recurrence(value: str) -> Recurrence:
    v = value.strip().upper()
    try:
        if v == "DAILY":
            return Recurrence("DAILY")
        if v.startswith("WEEKLY:"):
            wd = tuple(sorted({DAYS.index(d.strip()) for d in v[7:].split(",") if d.strip()}))
            if not wd:
                raise ValueError
            return Recurrence("WEEKLY", weekdays=wd)
        if v.startswith("EVERY:"):
            n = int(v[6:])
            if not 1 <= n <= 365:
                raise ValueError
            return Recurrence("EVERY", every=n)
    except ValueError:
        pass
    raise HTTPException(422, f"Невірний формат повторення «{value}». Приклади: DAILY, WEEKLY:MO,TH, EVERY:3")
