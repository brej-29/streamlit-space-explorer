"""The parsers and sums behind the pages. No network."""

import json
from datetime import UTC, date, datetime

import pytest

from lookback import feeds, saved, solar, ui, worlds


def test_events_use_latest_point_and_known_kinds():
    payload = {"events": [
        {"id": "A", "title": " Storm ", "categories": [{"id": "severeStorms"}], "sources": [{"url": "https://x.test"}],
         "geometry": [
             {"date": "2026-01-01T00:00:00Z", "coordinates": [1, 2]},
             {"date": "2026-01-03T00:00:00Z", "coordinates": [10, 20], "magnitudeValue": 65, "magnitudeUnit": "kts"},
         ]},
        {"id": "B", "title": "Dust", "categories": [{"id": "dustHaze"}],
         "geometry": [{"date": "2026-01-02T00:00:00Z", "coordinates": [[[5, 6], [7, 8]]]}]},
        {"id": "C", "title": "No place", "geometry": []},
    ]}
    a, b = feeds.parse_events(payload)
    assert (a["id"], a["title"], a["lon"], a["lat"], a["since"], a["size"]) == ("A", "Storm", 10, 20, "2026-01-01", "65 kts")
    assert (b["kind"], b["lon"], b["lat"]) == ("other", 5, 6)


def test_passes_units_and_estimates():
    fields = ["des", "cd", "dist", "v_rel", "h", "diameter", "fullname"]
    rows = [
        ["99942", "2029-Apr-13 21:46", "0.000254099", "7.42", "19.09", "0.34", " 99942 Apophis (2004 MN4)"],
        ["2020 QQ", "2029-Apr-12 00:00", "0.01", "10", "22", None, "(2020 QQ)"],
        ["none", "2029-Apr-12 00:00", "0.01", "10", None, None, "(x)"],
    ]
    first, second = feeds.parse_passes({"fields": fields, "data": rows})
    assert first["name"] == "2020 QQ" and not first["measured"]
    assert first["size"] == pytest.approx(141, abs=2)  # the textbook size for H = 22
    assert second["measured"] and second["size"] == 340
    assert second["km"] == pytest.approx(38_012, abs=5)
    assert second["t"] == datetime(2029, 4, 13, 21, 46, tzinfo=UTC).timestamp() * 1000


APOD = {
    "date": "2026-12-22", "title": "Stars &amp; Gaia", "permalink": "https://science.nasa.gov/a/", "media_type": "video",
    "explanation": "<strong>Explanation:</strong> How do <a href='x'>stars</a> , move?<br><br><strong>Tomorrow's picture:</strong> trees",
    "credit": "<b> Image Credit &amp; Copyright: </b> <a href='x'>ESA</a>", "alt": "See Explanation. Clicking",
    "hdurl": "https://assets.science.nasa.gov/content/dam/science/x.jpg",
    "basic_html": '<iframe width="9" src="//www.youtube.com/embed/abc?rel=0"></iframe>',
}


def test_apod_is_plain_text_with_a_playable_video():
    p = feeds.parse_apod(APOD)
    assert p["title"] == "Stars & Gaia"
    assert p["text"] == "How do stars, move?"
    assert (p["credit"], p["alt"]) == ("ESA", "")
    assert p["url"] == "https://www.youtube.com/embed/abc?rel=0"
    assert p["thumb"] == "https://assets.science.nasa.gov/dynamicimage/assets/science/x.jpg?w=900&fit=clip"


def test_apod_knows_when_the_picture_is_gone():
    p = feeds.parse_apod({**APOD, "media_type": "image", "hdurl": "https://assets.science.nasa.gov/content/dam/news-thumbnail.png"})
    assert p["full"] == p["thumb"] == p["url"] == ""


def test_library_picks_a_sensible_size_and_drops_repeats():
    def item(i, title):
        base = f"http://x.test/{i} a"
        return {"data": [{"nasa_id": i, "title": title}], "links": [
            {"href": f"{base}~orig.tif", "render": "image", "width": 2000},
            {"href": f"{base}~huge.jpg", "render": "image", "width": 9000, "size": 9e7},
            {"href": f"{base}~large.jpg", "render": "image", "width": 1920, "size": 5e5},
            {"href": f"{base}~thumb.jpg", "render": "image", "rel": "preview", "width": 640},
        ]}
    out = feeds.parse_library({"collection": {"items": [item("1", "Moon"), item("2", "Moon"), {"data": [{}]}]}})
    assert [p["id"] for p in out] == ["nasa:1"]
    assert out[0]["url"] == "http://x.test/1%20a~large.jpg"
    assert out[0]["thumb"].endswith("~thumb.jpg")


def test_feed_falls_back_and_stops_retrying(monkeypatch):
    calls = []

    def broken():
        calls.append(1)
        raise ValueError

    feeds._failures().clear()
    for _ in range(3):
        feed = feeds._load("events", broken)
        assert feed.data and not feed.live and feed.as_of
    assert len(calls) == 1
    feeds._failures().clear()


@pytest.mark.parametrize("name", ["events", "earth_photo", "passes", "exoplanets", "apod", "library"])
def test_snapshots_load(name):
    assert feeds._snapshot(name).data


def test_habitable_zones():
    inner, outer = worlds.mild_zone(1, 5772)
    assert (inner, outer) == (pytest.approx(0.95, abs=0.01), pytest.approx(1.68, abs=0.01))
    df = worlds.table(json.loads((feeds.SNAPSHOTS / "exoplanets.json").read_text(encoding="utf-8"))["data"])
    t1 = worlds.system(df, "TRAPPIST-1")
    assert len(t1["planets"]) == 7
    assert {p[-1] for p in t1["in_zone"]} == {"e", "f", "g"}
    assert t1["ly"] == pytest.approx(40.5, abs=0.3)
    assert worlds.system(df, "nowhere") is None


def test_every_known_system_can_be_drawn():
    df = worlds.table(json.loads((feeds.SNAPSHOTS / "exoplanets.json").read_text(encoding="utf-8"))["data"])
    hosts = worlds.hosts(df)
    assert len(hosts["x"]) == 3 * len(hosts["name"]) == 3 * len(hosts["year"])
    for name in hosts["name"][::25]:
        s = worlds.system(df, name)
        if s:
            json.dumps(s, allow_nan=False)
            assert all(p["a"] > 0 and p["period"] > 0 for p in s["planets"])


def test_birthdays():
    b = {x.planet: x for x in solar.birthdays(date(2000, 1, 1), date(2026, 1, 1))}
    assert b["Mars"].age == pytest.approx(13.82, abs=0.02)
    assert b["Neptune"].next_age == 1 and b["Neptune"].on.year in (2164, 2165)
    assert solar.heat("465 °C, day and night") == ("465 °C", "day and night")


def test_saved_items_from_the_browser_are_checked():
    ok = {"id": "a", "title": "T", "url": "https://x.test/a.jpg", "evil": "x"}
    assert "evil" not in saved._clean(ok)
    assert saved._clean({"id": "a", "url": "javascript:alert(1)"}) is None
    assert saved._clean("nope") is None


@pytest.mark.parametrize(("x", "text"), [(0, "0"), (0.0123, "0.0123"), (4.23, "4.23"), (40.54, "40.5"), (2769, "2,770"), (72889, "72,900")])
def test_number(x, text):
    assert ui.number(x) == text


def test_day_reads_the_same_everywhere():
    assert ui.day(date(2026, 3, 5)) == "5 March"
    assert ui.day(datetime(2026, 12, 24, 10, tzinfo=UTC)) == "24 December"
