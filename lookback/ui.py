"""Small HTML helpers. Anything that came from an API goes through ``esc``."""

from __future__ import annotations

from datetime import date
from html import escape as esc

import streamlit as st

from lookback.feeds import Feed

# Heading width per page, in percent: wider means farther from Earth.
WIDTH = {"earth": 62, "asteroids": 78, "planets": 96, "exo": 124, "pictures": 140}


def html(markup: str) -> None:
    st.html(markup)


def page_width(scene: str) -> None:
    st.html(f"<style>:root{{--w:{WIDTH[scene]}%}}</style>")


def head(title: str, lead: str) -> None:
    html(f'<h1 class="lb-h1">{esc(title)}</h1>')
    html(f'<p class="lb-lead">{esc(lead)}</p>')


def h2(text: str) -> None:
    html(f'<h2 class="lb-h2">{esc(text)}</h2>')


def body(*paragraphs: str) -> None:
    html("".join(f'<p class="lb-body">{esc(p)}</p>' for p in paragraphs))


def facts(rows: list[tuple[str, str]]) -> None:
    html(
        '<dl class="lb-facts">'
        + "".join(f"<dt>{esc(value)}</dt><dd>{esc(label)}</dd>" for value, label in rows)
        + "</dl>"
    )


def bullets(items: list[str]) -> None:
    html('<ul class="lb-list">' + "".join(f"<li>{esc(i)}</li>" for i in items) + "</ul>")


def note(text: str) -> None:
    html(f'<p class="lb-note">{esc(text)}</p>')


def source(feed: Feed, name: str) -> None:
    """Say where the numbers came from, and whether they are current."""
    if feed.live and feed.as_of:
        note(f"Live from {name}, checked at {feed.as_of:%H:%M} UTC.")
    elif feed.data and feed.as_of:
        note(f"This is a saved copy from {day(feed.as_of)} {feed.as_of.year}, because {name} isn't answering.")


def day(d: date) -> str:
    """"5 March". Spelled out because the strftime code for it differs on Windows."""
    return f"{d.day} {d:%B}"


def number(x: float, digits: int = 3) -> str:
    """Round to a few significant figures and group thousands."""
    if x == 0:
        return "0"
    from math import floor, log10

    places = digits - 1 - floor(log10(abs(x)))
    rounded = round(x, places)
    return f"{rounded:,.{max(0, min(places, 4))}f}" if places > 0 else f"{rounded:,.0f}"
