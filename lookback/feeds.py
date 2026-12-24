"""Live space data. Every feed degrades to a bundled snapshot instead of an error.

Each public function returns a ``Feed``: the data, whether it is live, and when it
was fetched. Pages say so when they are showing a snapshot.
"""

from __future__ import annotations

import html
import json
import logging
import math
import re
import time
from collections.abc import Callable
from dataclasses import dataclass
from datetime import UTC, date, datetime, timedelta
from pathlib import Path
from typing import Any

import requests
import streamlit as st

log = logging.getLogger(__name__)
SNAPSHOTS = Path(__file__).parent / "snapshots"
MOON_KM = 384_400
AU_KM = 149_597_870.7
APOD_FIRST = date(1995, 6, 16)
RETRY_AFTER = 180  # seconds to leave a failing service alone
RETRY_STATION = 3600  # CelesTrak refuses some networks outright, so don't keep the page waiting


@dataclass
class Feed:
    data: Any
    live: bool
    as_of: datetime | None = None

    def __bool__(self) -> bool:
        return bool(self.data)


@st.cache_resource(show_spinner=False)
def _failures() -> dict[str, float]:
    return {}


def _snapshot(name: str) -> Feed:
    path = SNAPSHOTS / f"{name}.json"
    if not path.exists():
        return Feed(None, live=False)
    raw = json.loads(path.read_text(encoding="utf-8"))
    return Feed(raw["data"], live=False, as_of=datetime.fromisoformat(raw["as_of"]))


def _load(name: str, fetch: Callable[..., Any], *args: Any, retry: int = RETRY_AFTER) -> Feed:
    """Run a cached fetch. On failure fall back, and stop retrying for a while."""
    key = f"{name}:{args}"
    failures = _failures()
    if time.time() - failures.get(key, 0) > retry:
        try:
            data, stamp = fetch(*args)
            return Feed(data, live=True, as_of=datetime.fromtimestamp(stamp, UTC))
        except Exception as exc:  # network, HTTP status, or an unexpected payload
            log.warning("%s unavailable (%s)", name, type(exc).__name__)
            failures[key] = time.time()
    return _snapshot(name)


def _get(url: str, *, timeout: float = 15, **params: Any) -> requests.Response:
    r = requests.get(url, params=params, timeout=timeout, headers={"User-Agent": "lookback-streamlit"})
    r.raise_for_status()
    return r


# --- Earth ------------------------------------------------------------------

EVENT_KINDS = {
    "wildfires": ("Wildfires", "#e76624"),
    "severeStorms": ("Storms", "#338ced"),
    "seaLakeIce": ("Ice", "#00a888"),
    "volcanoes": ("Volcanoes", "#f4efe4"),
    "other": ("Other", "#9a968c"),
}


def parse_events(payload: dict) -> list[dict]:
    out = []
    for ev in payload.get("events", []):
        shapes = ev.get("geometry") or []
        if not shapes:
            continue
        last = shapes[-1]
        point = last.get("coordinates") or []
        while point and isinstance(point[0], list):  # polygons: use their first corner
            point = point[0]
        if len(point) < 2:
            continue
        kind = (ev.get("categories") or [{}])[0].get("id", "other")
        kind = kind if kind in EVENT_KINDS else "other"
        size = last.get("magnitudeValue")
        out.append(
            {
                "id": ev["id"],
                "title": ev.get("title", "Event").strip(),
                "kind": kind,
                "color": EVENT_KINDS[kind][1],
                "lon": round(float(point[0]), 3),
                "lat": round(float(point[1]), 3),
                "since": shapes[0].get("date", "")[:10],
                "date": last.get("date", "")[:10],
                "size": f"{size:,.0f} {last.get('magnitudeUnit') or ''}".strip() if size else "",
                "link": next((s["url"] for s in ev.get("sources", []) if s.get("url")), ev.get("link", "")),
            }
        )
    out.sort(key=lambda e: e["date"], reverse=True)
    return out


@st.cache_data(show_spinner=False, ttl=900)
def _events() -> tuple[list[dict], float]:
    r = _get("https://eonet.gsfc.nasa.gov/api/v3/events", timeout=20, status="open", days=30)
    return parse_events(r.json()), time.time()


def events() -> Feed:
    """Natural events NASA is tracking right now (EONET)."""
    return _load("events", _events)


@st.cache_data(show_spinner=False, ttl=6 * 3600)
def _station() -> tuple[list[str], float]:
    text = _get("https://celestrak.org/NORAD/elements/gp.php", timeout=5, CATNR=25544, FORMAT="TLE").text
    lines = [line.rstrip() for line in text.splitlines()]
    tle = [next(x for x in lines if x.startswith("1 ")), next(x for x in lines if x.startswith("2 "))]
    return tle, time.time()


def station() -> Feed:
    """Orbital elements of the International Space Station. No snapshot: they go stale in days."""
    return _load("station", _station, retry=RETRY_STATION)


@st.cache_data(show_spinner=False, ttl=3600)
def _earth_photo() -> tuple[dict, float]:
    shots = _get("https://epic.gsfc.nasa.gov/api/natural").json()
    s = shots[len(shots) // 2]
    day = s["date"][:10].replace("-", "/")
    c = s["centroid_coordinates"]
    return {
        "url": f"https://epic.gsfc.nasa.gov/archive/natural/{day}/jpg/{s['image']}.jpg",
        "date": s["date"],
        "lat": c["lat"],
        "lon": c["lon"],
    }, time.time()


def earth_photo() -> Feed:
    """The latest full-disc photo from the DSCOVR spacecraft, 1.5 million km away."""
    return _load("earth_photo", _earth_photo)


# --- Asteroids --------------------------------------------------------------


def diameter_m(h: float, albedo: float = 0.14) -> float:
    """Size from brightness. The true value depends on how reflective the rock is."""
    return 1_329_000 / math.sqrt(albedo) * 10 ** (-h / 5)


def parse_passes(payload: dict) -> list[dict]:
    fields = payload.get("fields", [])
    out = []
    for row in payload.get("data") or []:
        r = dict(zip(fields, row, strict=False))
        if not r.get("h") and not r.get("diameter"):
            continue
        km = float(r["dist"]) * AU_KM
        size = float(r["diameter"]) * 1000 if r.get("diameter") else diameter_m(float(r["h"]))
        when = datetime.strptime(r["cd"], "%Y-%b-%d %H:%M").replace(tzinfo=UTC)
        out.append(
            {
                "name": (r.get("fullname") or r["des"]).strip().strip("()"),
                "t": int(when.timestamp() * 1000),
                "km": round(km),
                "moons": round(km / MOON_KM, 2),
                "v": round(float(r["v_rel"]), 2),
                "size": round(size, 1),
                "measured": bool(r.get("diameter")),
            }
        )
    out.sort(key=lambda n: n["t"])
    return out


@st.cache_data(show_spinner=False, ttl=3 * 3600)
def _passes(start: date, end: date) -> tuple[list[dict], float]:
    r = _get(
        "https://ssd-api.jpl.nasa.gov/cad.api",
        **{"date-min": start.isoformat(), "date-max": end.isoformat(), "dist-max": "20LD"},
        fullname="true",
        diameter="true",
        sort="date",
    )
    return parse_passes(r.json()), time.time()


def passes() -> Feed:
    """Asteroids within 20 Moon distances, a week either side of today (JPL)."""
    today = datetime.now(UTC).date()
    return _load("passes", _passes, today - timedelta(days=7), today + timedelta(days=7))


# --- Exoplanets -------------------------------------------------------------

EXO_COLUMNS = [
    "pl_name", "hostname", "ra", "dec", "sy_dist", "st_teff", "st_rad", "st_lum", "disc_year",
    "discoverymethod", "disc_facility", "pl_orbper", "pl_orbsmax", "pl_rade", "pl_bmasse", "pl_eqt",
    "pl_bmassprov",
]


def parse_exoplanets(rows: list[dict]) -> dict:
    """Column names once, then plain rows. ``rade_est`` marks a width that was not measured."""
    return {
        "columns": [*EXO_COLUMNS, "rade_est"],
        "rows": [
            [*(r.get(c) for c in EXO_COLUMNS), "alculated" in (r.get("pl_rade_reflink") or "")] for r in rows
        ],
    }


@st.cache_data(show_spinner=False, ttl=24 * 3600)
def _exoplanets() -> tuple[dict, float]:
    # Many widths and masses in this table are worked out from each other, not measured.
    query = f"select {','.join(EXO_COLUMNS)},pl_rade_reflink from pscomppars where sy_dist is not null"
    rows = _get(
        "https://exoplanetarchive.ipac.caltech.edu/TAP/sync", timeout=60, query=query, format="json"
    ).json()
    if len(rows) < 1000:
        raise ValueError("short reply")
    return parse_exoplanets(rows), time.time()


def exoplanets() -> Feed:
    """Every confirmed planet with a known distance (NASA Exoplanet Archive)."""
    return _load("exoplanets", _exoplanets)


# --- Pictures ---------------------------------------------------------------


APOD = "https://science.nasa.gov/wp-json/wp/v2/apod-basic"
_TAG = re.compile(r"<[^>]+>")
_PLAYER = re.compile(r"""<(?:iframe|source|video)[^>]*?\ssrc=["']([^"']+)""", re.I)


def plain(markup: str) -> str:
    """HTML from NASA to one line of text."""
    return re.sub(r"\s+([.,;:!?)])", r"\1", " ".join(html.unescape(_TAG.sub(" ", markup or "")).split()))


def resized(url: str, width: int) -> str:
    """NASA's image host can scale pictures, and some originals are over 100 MB."""
    small = url.replace("/content/dam/", "/dynamicimage/assets/", 1)
    if url.lower().endswith(".png"):  # sent as PNG whatever is asked for, so keep it smaller
        width = min(width, 1300)
    return f"{small}?w={width}&fit=clip" if small != url else url


def parse_apod(raw: dict) -> dict:
    kind = raw.get("media_type") or "image"
    full = raw.get("hdurl") or ""
    if full.endswith("/news-thumbnail.png"):  # stands in for pictures lost in NASA's move
        full = ""
    text = plain(re.split(r"<strong>\s*Tomorrow", raw.get("explanation") or "")[0])
    credit = re.sub(r"^(Image |Video |Illustration )?Credit( & Copyright)?\s*:\s*", "", plain(raw.get("credit") or ""), flags=re.I)
    player = _PLAYER.search(raw.get("basic_html") or "") if kind != "image" else None
    video = html.unescape(player[1]) if player else ""
    if video.startswith("//"):
        video = "https:" + video
    alt = plain(raw.get("alt") or "")
    return {
        "id": f"apod:{raw['date']}",
        "title": plain(raw.get("title") or ""),
        "date": raw["date"],
        "text": text.removeprefix("Explanation:").strip(),
        "alt": "" if alt.startswith("See Explanation") else alt,
        "credit": credit or "NASA",
        "kind": kind,
        "url": video or resized(full, 2000),
        "full": full,
        "thumb": resized(full, 900),
        "link": raw.get("permalink") or "https://science.nasa.gov/apod/",
    }


@st.cache_data(show_spinner=False, ttl=1800)
def _apod(day: str) -> tuple[dict, float]:
    if day:
        raw = _get(f"{APOD}/{day[2:].replace('-', '')}", timeout=25).json()
    else:
        raw = _get(APOD, timeout=25, per_page=1).json()[0]
    return parse_apod(raw), time.time()


def apod(day: date | None = None) -> Feed:
    """Astronomy Picture of the Day. ``None`` means today's."""
    feed = _load("apod", _apod, day.isoformat() if day else "")
    if feed.live or not feed.data:
        return feed
    picks = feed.data
    exact = [p for p in picks if day and p["date"] == day.isoformat()]
    if exact:
        return Feed(exact[0], live=False, as_of=feed.as_of)
    return Feed(None if day else picks[0], live=False, as_of=feed.as_of)


def parse_library(payload: dict) -> list[dict]:
    out, titles = [], set()
    for item in payload.get("collection", {}).get("items", []):
        meta = (item.get("data") or [{}])[0]
        links = [x for x in item.get("links") or [] if x.get("render") == "image" and x.get("href")]
        if not links or not meta.get("nasa_id"):
            continue
        title = (meta.get("title") or "Untitled").strip()
        if title in titles:  # the library often holds a dozen frames of one scene
            continue
        titles.add(title)
        preview = next((x for x in links if x.get("rel") == "preview"), links[0])
        # Something screen-sized. The originals can be hundreds of MB, or TIFF.
        fits = [
            x for x in links
            if x["href"].lower().endswith((".jpg", ".jpeg", ".png")) and (x.get("width") or 0) <= 3000 and (x.get("size") or 0) < 6e6
        ]
        large = max(fits, key=lambda x: x.get("width") or 0, default=preview)["href"]
        out.append(
            {
                "id": f"nasa:{meta['nasa_id']}",
                "title": title,
                "date": (meta.get("date_created") or "")[:10],
                "text": (meta.get("description") or "").strip(),
                "credit": meta.get("photographer") or f"NASA {meta.get('center') or ''}".strip(),
                "kind": "image",
                "url": large.replace(" ", "%20"),
                "full": large.replace(" ", "%20"),
                "thumb": preview["href"].replace(" ", "%20"),
                "w": preview.get("width") or 0,
                "h": preview.get("height") or 0,
                "link": f"https://images.nasa.gov/details/{meta['nasa_id']}",
            }
        )
    return out


@st.cache_data(show_spinner=False, ttl=3600)
def _library(query: str, page: int) -> tuple[list[dict], float]:
    r = _get(
        "https://images-api.nasa.gov/search", timeout=25, q=query, media_type="image", page=page, page_size=60
    )
    return parse_library(r.json()), time.time()


def library(query: str, page: int = 1) -> Feed:
    """Search NASA's image library."""
    feed = _load("library", _library, query, page)
    if feed.live or not feed.data:
        return feed
    return Feed(feed.data.get(query.lower()) if page == 1 else None, live=False, as_of=feed.as_of)
