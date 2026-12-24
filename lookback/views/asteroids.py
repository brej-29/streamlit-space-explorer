"""Close passes: asteroids going by within twenty Moon distances."""

from datetime import UTC, datetime

import altair as alt
import pandas as pd
import streamlit as st

from lookback import feeds, stage, ui

ui.page_width("asteroids")
feed = feeds.passes()
rocks = feed.data or []
by_name = {r["name"]: r for r in rocks}
now = datetime.now(UTC)

LANDMARKS = [
    ("A person", 1.7), ("A double-decker bus", 4.4), ("A house", 9), ("Leaning Tower of Pisa", 56), ("Big Ben", 96),
    ("Great Pyramid", 139), ("Eiffel Tower", 330), ("Burj Khalifa", 828), ("Mount Fuji", 3776), ("Mount Everest", 8849),
]


def when(rock: dict) -> datetime:
    return datetime.fromtimestamp(rock["t"] / 1000, UTC)


def clicked() -> None:
    hit = stage.picked("asteroids")
    if hit and hit["id"] in by_name:
        st.session_state.rock = hit["id"]


def compare(rock: dict) -> None:
    """Draw the asteroid to scale beside familiar things."""
    size = rock["size"]
    smaller = [x for x in LANDMARKS if x[1] <= size][-2:]
    larger = [x for x in LANDMARKS if x[1] > size][: 3 - len(smaller)]
    items = [*smaller, *larger]
    top = max([size, *(h for _, h in items)])
    bars = [(h, f'<figure><i style="height:{h / top * 100:.2f}%"></i><figcaption><b>{ui.esc(n)}</b>{h:,g} m</figcaption></figure>')
            for n, h in items]
    px = size / top * 330
    bars.append((size, f'<figure style="width:{max(px, 74):.0f}px"><i class="rock" style="height:{px:.1f}px;width:{px * 1.08:.1f}px"></i>'
                       f'<figcaption><b>{ui.esc(rock["name"])}</b>about {ui.number(size, 2)} m</figcaption></figure>'))
    bars.sort(key=lambda b: b[0])
    ui.html(f'<div class="lb-scale">{"".join(b for _, b in bars)}</div>')


with st.container(key="hero"):
    ui.head(
        "Close passes",
        "Space rocks slip past Earth every day. These are the ones that come within 20 Moon distances, "
        "from last week to next.",
    )
    if rocks:
        if st.session_state.get("rock") not in by_name:
            st.session_state.rock = None
        ranked = sorted(rocks, key=lambda r: r["km"])
        st.selectbox(
            "Follow an asteroid", [r["name"] for r in ranked], index=None, key="rock",
            format_func=lambda n: f"{n}, {by_name[n]['moons']:.1f} Moon distances",
            placeholder="Closest first, or click one in the scene",
        )
        rock = by_name.get(st.session_state.rock)
        if rock:
            verb = "passed" if when(rock) < now else "passes"
            ui.facts([
                (f"{ui.number(rock['km'])} km", f"from Earth when it {verb} on {ui.day(when(rock))} at {when(rock):%H:%M} UTC"),
                (f"{rock['moons']:.1f}×", "the distance to the Moon"),
                (f"{ui.number(rock['v'] * 3600)} km/h", f"relative to Earth. London to New York in {5570 / rock['v'] / 60:.0f} minutes."),
                (f"{ui.number(rock['size'], 2)} m", "across, measured directly" if rock["measured"] else "across, estimated from its brightness"),
            ])
        else:
            inside = sum(r["moons"] < 1 for r in rocks)
            ui.facts([
                (str(len(rocks)), "asteroids in these two weeks"),
                (str(inside), "of them pass closer than the Moon"),
                (f"{ranked[0]['moons']:.2f}×", f"the Moon's distance: the closest, {ranked[0]['name']}"),
            ])
        ui.note("Distances, speeds and times are measured. The directions they arrive from are illustrative.")
    else:
        rock = None
        ui.note("JPL's close approach list isn't answering. Try again in a few minutes.")
    ui.source(feed, "NASA JPL")

view = None
if rock:
    view = {"target": "earth", "d": max(rock["km"] * 3.1, 90_000), "sun": 60, "el": 22, "ox": 0.17}
stage.feed(
    "asteroids",
    on_pick=clicked,
    data={
        "neos": [{**{k: r[k] for k in ("name", "t", "km", "v", "size")}, "color": "#f0b867"} for r in rocks],
        "selected": rock["name"] if rock else None,
    },
    view=view,
)

if rocks:
    with st.container(key="more"):
        big = rock or max(rocks, key=lambda r: r["size"])
        ui.h2(f"How big is {big['name']}?" if rock else f"The biggest one this fortnight: {big['name']}")
        compare(big)
        if not big["measured"]:
            low, high = big["size"] * (0.14 / 0.25) ** 0.5, big["size"] * (0.14 / 0.05) ** 0.5
            ui.note(
                f"Nobody has measured it directly. A dark rock reflects less light than a pale one, so the same "
                f"brightness could mean anything from {ui.number(low, 2)} to {ui.number(high, 2)} m."
            )

        ui.h2("Two weeks of near misses")
        frame = pd.DataFrame(rocks)
        frame["when"] = pd.to_datetime(frame["t"], unit="ms", utc=True)
        frame["picked"] = frame["name"] == (rock["name"] if rock else "")
        x = alt.X("when:T", title=None, axis=alt.Axis(format="%-d %b", grid=False, tickCount=8))
        y = alt.Y("moons:Q", title="Distance from Earth, in Moon distances", scale=alt.Scale(domain=[0, 20]), axis=alt.Axis(tickCount=5))
        base = alt.Chart(frame)
        dots = base.mark_circle(opacity=1, stroke="#050608", strokeWidth=2).encode(
            x=x, y=y,
            size=alt.Size("size:Q", scale=alt.Scale(type="sqrt", range=[60, 900]), legend=None),
            color=alt.condition("datum.picked", alt.value("#f4efe4"), alt.value("#338ced")),
            tooltip=[
                alt.Tooltip("name:N", title="Asteroid"), alt.Tooltip("when:T", title="Closest", format="%-d %b, %H:%M"),
                alt.Tooltip("moons:Q", title="Moon distances", format=".1f"), alt.Tooltip("size:Q", title="Size (m)", format=".0f"),
            ],
        )
        guides = pd.DataFrame({"y": [1.0], "label": ["The Moon"]})
        line = alt.Chart(guides).mark_rule(color="#8f9bb0", strokeDash=[4, 4]).encode(y="y:Q")
        text = alt.Chart(guides).mark_text(align="right", dy=-8, color="#bdb7a9", fontSize=13).encode(y="y:Q", x=alt.value("width"), text="label:N")
        today = alt.Chart(pd.DataFrame({"when": [now]})).mark_rule(color="#ffffff55").encode(x="when:T")
        st.altair_chart(
            (today + line + text + dots).properties(height=380).configure(background="transparent").configure_view(strokeWidth=0),
            alt="Asteroid passes over two weeks by distance from Earth. Larger dots are larger asteroids.",
        )
        ui.note("Each dot is one asteroid, and larger dots are larger rocks. The vertical line is now.")
        with st.expander("See the numbers"):
            st.dataframe(
                frame[["when", "name", "moons", "km", "v", "size"]], hide_index=True,
                column_config={
                    "when": st.column_config.DatetimeColumn("Closest approach (UTC)", format="D MMM, HH:mm"),
                    "name": "Asteroid",
                    "moons": st.column_config.NumberColumn("Moon distances", format="%.2f"),
                    "km": st.column_config.NumberColumn("Distance (km)", format="localized"),
                    "v": st.column_config.NumberColumn("Speed (km/s)", format="%.1f"),
                    "size": st.column_config.NumberColumn("Size (m)", format="%.0f"),
                },
            )
