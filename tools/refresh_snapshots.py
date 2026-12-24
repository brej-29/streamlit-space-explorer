"""Save a copy of each live feed for the app to fall back on.

    python tools/refresh_snapshots.py

The space station's orbit is left out on purpose, because it goes stale in days.
"""

import json
import sys
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime, timedelta
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from lookback import feeds
from lookback.topics import TOPICS

today = datetime.now(UTC).date()


def exoplanets() -> dict:
    data = feeds._exoplanets()[0]
    data["rows"] = [[float(f"{v:.6g}") if isinstance(v, float) else v for v in row] for row in data["rows"]]
    return data


def pictures() -> list[dict]:
    raw = feeds._get(feeds.APOD, timeout=40, per_page=15).json()
    return [p for p in map(feeds.parse_apod, raw) if p["thumb"]]


def library() -> dict:
    def one(topic: str) -> tuple[str, list[dict]]:
        return topic.lower(), [{**i, "text": i["text"][:700]} for i in feeds._library(topic, 1)[0]]

    with ThreadPoolExecutor(4) as pool:
        return dict(pool.map(one, TOPICS.values()))


JOBS = {
    "events": lambda: feeds._events()[0],
    "earth_photo": lambda: feeds._earth_photo()[0],
    "passes": lambda: feeds._passes(today - timedelta(days=7), today + timedelta(days=7))[0],
    "exoplanets": exoplanets,
    "apod": pictures,
    "library": library,
}


def save(name: str) -> str:
    data = JOBS[name]()
    text = json.dumps({"as_of": datetime.now(UTC).isoformat(timespec="seconds"), "data": data}, separators=(",", ":"), ensure_ascii=False)
    (feeds.SNAPSHOTS / f"{name}.json").write_text(text, encoding="utf-8")
    return f"{name}: {len(data)} entries, {len(text) / 1000:,.0f} kB"


if __name__ == "__main__":
    feeds.SNAPSHOTS.mkdir(exist_ok=True)
    with ThreadPoolExecutor() as pool:
        print(*pool.map(save, JOBS), sep="\n")
