"""Earth right now: natural events, the space station and the day/night line."""

from datetime import date

import streamlit as st

from lookback import feeds, stage, ui

ui.page_width("earth")
# The same colours as on the globe. The names map to hex values in .streamlit/config.toml.
DOTS = {"wildfires": ":orange[●]", "severeStorms": ":blue[●]", "seaLakeIce": ":green[●]", "volcanoes": "●", "other": ":gray[●]"}
feed = feeds.events()
station = feeds.station()
events = feed.data or []
by_id = {e["id"]: e for e in events}
names = {k: v[0] for k, v in feeds.EVENT_KINDS.items()}


def clicked() -> None:
    hit = stage.picked("earth")
    if hit and hit.get("kind") == "event" and hit["id"] in by_id:
        st.session_state.event = hit["id"]
        kinds = st.session_state.get("kinds") or []
        if kinds and by_id[hit["id"]]["kind"] not in kinds:
            st.session_state.kinds = []


with st.container(key="hero"):
    ui.head(
        "Earth, right now",
        "The line between day and night is where it is this minute. "
        "The lights on the globe are fires, storms, volcanoes and icebergs that NASA is tracking.",
    )
    present = [k for k in names if any(e["kind"] == k for e in events)]
    if events:
        chosen = st.pills(
            "Show only", present, selection_mode="multi", key="kinds",
            format_func=lambda k: f"{DOTS[k]} {names[k]} {sum(e['kind'] == k for e in events)}",
        )
        shown = [e for e in events if not chosen or e["kind"] in chosen]
        if st.session_state.get("event") not in {e["id"] for e in shown}:
            st.session_state.event = None
        st.selectbox(
            "Fly to an event", [e["id"] for e in shown], index=None, key="event",
            format_func=lambda i: by_id[i]["title"], placeholder="Pick one, or click a light on the globe",
        )
    else:
        shown = []
        ui.note("NASA's event tracker isn't answering. The globe, the daylight and the station still work.")

    event = by_id.get(st.session_state.get("event"))
    if event:
        rows = [(names[event["kind"]], event["title"]), (f"{date.fromisoformat(event['since']):%-d %B}", "first reported")]
        if event["size"]:
            rows.append((event["size"], "at the latest measurement"))
        ui.facts(rows)
        if event["link"].startswith("http"):
            st.link_button("Read the source report", event["link"])
    elif station.data:
        ui.facts([
            ("420 km", "how high the space station flies. Its path is the thin white line."),
            ("92 min", "to go once around. The crew sees about 16 sunrises a day."),
        ])
    ui.note("The clouds are a fixed picture, not today's weather.")
    ui.source(feed, "NASA EONET")

view = {"target": "earth", "r": 2.7, "lat": event["lat"], "lon": event["lon"], "ox": 0.19} if event else None
stage.feed(
    "earth",
    on_pick=clicked,
    data={
        "events": [{k: e[k] for k in ("id", "title", "lat", "lon", "color")} for e in shown],
        "selected": event["id"] if event else None,
        "tle": station.data,
    },
    view=view,
)

with st.container(key="more"):
    photo = feeds.earth_photo()
    left, right = st.columns([5, 6], gap="large", vertical_alignment="center")
    with left:
        ui.h2("The whole planet in one photograph")
        ui.body(
            "The globe above is drawn by your computer. This one is a photograph, taken by the DSCOVR spacecraft "
            "from 1.5 million km away, four times farther than the Moon.",
            "DSCOVR sits where the pull of the Sun and the Earth balance, so it always looks at the daylight side. "
            "It has never seen a night on Earth.",
        )
        if photo.data:
            ui.note(f"Taken {photo.data['date'][:16]} UTC. NASA EPIC team.")
    with right:
        if photo.data:
            st.image(photo.data["url"], width="stretch")
        else:
            ui.note("The latest photograph isn't available at the moment.")
