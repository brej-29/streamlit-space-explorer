"""Pictures: the Astronomy Picture of the Day, and NASA's whole library."""

import random
import re
from datetime import UTC, date, datetime, timedelta

import streamlit as st

from lookback import feeds, gallery, postcard, saved, stage, ui
from lookback.topics import TOPICS

ui.page_width("pictures")
stage.feed("pictures")
today = datetime.now(UTC).date()


def shuffle() -> None:
    days = (today - feeds.APOD_FIRST).days
    st.session_state.day = feeds.APOD_FIRST + timedelta(days=random.randint(0, days - 1))


def label(item: dict) -> str:
    return "Remove from saved" if saved.has(item["id"]) else "Save"


def actions(item: dict, where: str) -> None:
    with st.container(horizontal=True, key=f"actions_{where}"):
        st.button(label(item), on_click=saved.toggle, args=(item,), key=f"save_{where}", type="primary")
        if item["thumb"]:
            st.download_button(
                "Make a postcard", data=lambda: postcard.make(item), key=f"card_{where}", mime="image/jpeg",
                file_name=re.sub(r"[^a-z0-9]+", "-", item["title"].lower()).strip("-")[:60] + ".jpg", on_click="ignore",
            )
        if item["link"]:
            st.link_button("See it at NASA", item["link"])


@st.dialog("Picture", width="large")
def look(item: dict) -> None:
    if item["kind"] == "video" and item["url"]:
        st.video(item["url"])
    else:
        st.image(item["url"] or item["thumb"], width="stretch")
    ui.h2(item["title"])
    ui.note(" ".join(filter(None, [item["date"], item["credit"]])))
    actions(item, "dialog")
    if item["text"]:
        ui.body(item["text"][:2400])


frame = st.container()
with st.container(key="more"):
    left, right = st.columns([7, 4], gap="large")
    with right:
        # Runs before the picture above it, because it may take its value from the address bar.
        day = st.date_input(
            "Picture of the day on", value=None, min_value=feeds.APOD_FIRST, max_value=today, key="day",
            format="YYYY-MM-DD", bind="query-params", quick_select_options=False,
        )
        st.button("Show me a random day", on_click=shuffle)
        ui.note("One picture a day since 16 June 1995. Try a birthday.")

    feed = feeds.apod(day)
    item = feed.data
    with frame:
        if item and item["full"]:
            shown = date.fromisoformat(item["date"])
            ui.html(
                f'<figure class="lb-frame"><img src="{ui.esc(feeds.resized(item["full"], 2000))}" '
                f'alt="{ui.esc(item["alt"] or item["title"])}"><figcaption><h1>{ui.esc(item["title"])}</h1>'
                f"<p>Astronomy Picture of the Day, {ui.day(shown)} {shown.year}. {ui.esc(item['credit'])}</p>"
                "</figcaption></figure>"
            )
        else:
            with st.container(key="hero"):
                if item:
                    ui.head(item["title"], "NASA no longer has the picture for this day online, but its description is below.")
                else:
                    ui.head("Pictures", "There is no picture for that day, or NASA isn't answering. Try another date, or search the library below.")

    with left:
        if item:
            if item["kind"] == "video" and item["url"]:
                st.video(item["url"])
            ui.body(item["text"])
            actions(item, "day")
            ui.source(feed, "NASA APOD")

    keep = saved.items()
    if keep:
        ui.h2("Saved")
        opened = gallery.wall(keep, key="wall_saved")
        ui.note("Kept in this browser only.")
        if opened:
            hit = next((i for i in keep if i["id"] == opened), None)
            if hit:
                look(hit)

    ui.h2("Search the NASA library")
    topic = st.pills("Topics", list(TOPICS), key="topic", default="Nebulae", label_visibility="collapsed")
    typed = st.text_input("Search", key="query", placeholder="Or type anything: Voyager, sunspots, Europa", label_visibility="collapsed")
    query = typed.strip() or TOPICS[topic or "Nebulae"]
    found = feeds.library(query)
    if found.data:
        opened = gallery.wall(found.data, key="wall_found")
        ui.source(found, "images.nasa.gov")
        if opened:
            hit = next((i for i in found.data if i["id"] == opened), None)
            if hit:
                look(hit)
    elif found.live:
        ui.note(f"Nothing in the library matches “{query}”. Try a broader word.")
    else:
        ui.note("NASA's library isn't answering. Try again in a few minutes.")
