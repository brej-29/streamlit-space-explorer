"""Every page runs with NASA answering nothing, using the bundled copies."""

from pathlib import Path

import pytest
import requests
import streamlit as st
from streamlit.testing.v1 import AppTest

ROOT = Path(__file__).resolve().parents[1]


@pytest.fixture(autouse=True)
def offline(monkeypatch):
    def refuse(*_args, **_kwargs):
        raise requests.ConnectionError

    monkeypatch.setattr(requests, "get", refuse)
    st.cache_data.clear()
    st.cache_resource.clear()


def words(app: AppTest) -> str:
    return " ".join(str(getattr(e, "value", "") or getattr(e, "body", "")) for e in [*app.markdown, *app.get("html")])


def open_page(name: str) -> AppTest:
    app = AppTest.from_file(str(ROOT / "app.py"), default_timeout=30).run()
    if name != "home":
        app.switch_page(f"lookback/views/{name}.py").run()
    assert not app.exception
    return app


@pytest.mark.parametrize("name", ["home", "earth", "asteroids", "planets", "worlds", "pictures"])
def test_page_runs_offline(name):
    open_page(name)


def test_choosing_a_planet():
    app = open_page("planets")
    app.button_group(key="planet").select("saturn").run()
    assert not app.exception
    assert "Three things about Saturn" in words(app)


def test_visiting_a_system():
    app = open_page("worlds")
    app.selectbox(key="star").set_value("TRAPPIST-1").run()
    assert not app.exception
    assert "Planets of TRAPPIST-1" in words(app)


def test_following_an_asteroid():
    app = open_page("asteroids")
    app.selectbox(key="rock").select_index(0).run()
    assert not app.exception
    assert "How big is" in words(app)


def test_flying_to_an_event():
    app = open_page("earth")
    app.selectbox(key="event").select_index(0).run()
    assert not app.exception
    assert "first reported" in words(app)


def test_nothing_that_only_works_on_one_system():
    """Windows has no "%-d", and reads text as cp1252 unless told otherwise."""
    for path in [ROOT / "app.py", *(ROOT / "lookback").rglob("*.py")]:
        source = path.read_text(encoding="utf-8")
        assert ":%-" not in source, path
        assert ".read_text()" not in source, path
