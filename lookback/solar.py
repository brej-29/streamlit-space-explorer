"""Facts and simple sums about the planets, from the same file the 3D scene uses."""

from __future__ import annotations

import json
from dataclasses import dataclass
from datetime import date, timedelta
from functools import cache
from pathlib import Path

DATA = Path(__file__).resolve().parents[1] / "static" / "data" / "solar.json"
# The orbit formulas are fitted to these years.
FIRST, LAST = date(1800, 1, 1), date(2049, 12, 31)


@cache
def planets() -> dict[str, dict]:
    return {p["id"]: p for p in json.loads(DATA.read_text(encoding="utf-8"))["planets"]}


@dataclass
class Birthday:
    planet: str
    age: float
    next_age: int
    on: date


def birthdays(born: date, today: date) -> list[Birthday]:
    """Your age in each planet's years, and when the next one completes."""
    out = []
    for p in planets().values():
        age = (today - born).days / p["year"]
        turning = int(age) + 1
        out.append(Birthday(p["name"], age, turning, born + timedelta(days=round(turning * p["year"]))))
    return out


def span(hours: float) -> str:
    """A day length in words a person would use."""
    if hours < 48:
        whole, minutes = int(hours), round((hours % 1) * 60)
        return f"{whole} h {minutes} min" if minutes else f"{whole} hours"
    return f"{hours / 24:,.0f} Earth days" if hours > 240 else f"{hours / 24:.1f} Earth days"


def year(days: float) -> str:
    return f"{days:,.0f} Earth days" if days < 800 else f"{days / 365.25:,.0f} Earth years"


def heat(text: str) -> tuple[str, str]:
    """Split "465 °C, day and night" into the number and the words after it."""
    value, _, rest = text.partition("°C")
    return f"{value.strip()} °C", rest.lstrip(", ")
