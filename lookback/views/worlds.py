"""Other worlds: every known planetary system, where it really is."""

from datetime import UTC, datetime

import altair as alt
import pandas as pd
import streamlit as st

from lookback import feeds, stage, ui, worlds

ui.page_width("exo")


@st.cache_data(show_spinner=False)
def prepare(stamp: str, _data: dict):  # noqa: ANN201
    df = worlds.table(_data)
    return df, worlds.hosts(df)


feed = feeds.exoplanets()
if not feed.data:
    with st.container(key="hero"):
        ui.head("Other worlds", "NASA's list of planets around other stars isn't answering. Try again in a few minutes.")
    st.stop()

df, hosts = prepare(str(feed.as_of), feed.data)
names = sorted(hosts["name"], key=str.lower)
known = set(names)
first, last = int(df["disc_year"].min()), int(df["disc_year"].max())


def clicked() -> None:
    hit = stage.picked("exo")
    if hit and hit["id"] in known:
        st.session_state.star = hit["id"]


def go(star: str | None) -> None:
    st.session_state.star = star


if st.session_state.get("star") not in {None, *known}:
    st.session_state.star = None

with st.container(key="hero"):
    # The picker runs first because it may take its value from the address bar.
    top = st.container()
    star = st.selectbox(
        "Visit a star", names, index=None, key="star", format_func=worlds.nice,
        placeholder="Search by name, or click a point", bind="query-params",
    )
    system = worlds.system(df, star) if star else None
    with top:
        if system:
            count = len(system["planets"])
            ui.head(worlds.nice(star), worlds.FAMOUS.get(star) or f"A {worlds.star_kind(system['teff'])} star with {count} known planet{'s' * (count > 1)}.")
        else:
            ui.head(
                "Other worlds",
                f"We know of {len(df):,} planets around {len(names):,} other stars. Each point is one of those stars, in its real place.",
            )

    if system:
        left = datetime.now(UTC).year - system["ly"]
        rows = [(f"{ui.number(system['ly'])}", "light-years away")]
        if left > 0:
            rows.append((f"{left:.0f}", "the year the light arriving now set out"))
        else:
            rows.append((f"{ui.number(1 - left, 2)} BC", "roughly when the light arriving now set out"))
        quick = min(system["planets"], key=lambda p: p["period"])
        rows.append((f"{ui.number(quick['period'], 2)} days", f"is a whole year on {quick['name']}"))
        if system["in_zone"]:
            rows.append((str(len(system["in_zone"])), "in the band where liquid water is possible, shown in green"))
        ui.facts(rows)
        ui.note("Orbits and their timing are to scale with each other. The star and planets are enlarged, and their surfaces are imagined.")
        st.button("Back to all the stars", on_click=go, args=(None,))
        year = last
    else:
        year = st.slider("Found by", first, last, last, key="year")
        found = int((df["disc_year"] <= year).sum())
        ui.facts([
            (f"{found:,}", f"planets known by the end of {year}"),
        ])
        ui.note("The long beam is where the Kepler telescope stared at one patch of sky for four years. Drag the slider back to watch it appear.")
        with st.container(horizontal=True, key="famous"):
            for name in worlds.FAMOUS:
                if name in known:
                    st.button(worlds.nice(name), on_click=go, args=(name,), key=f"go_{name}")
    ui.source(feed, "the NASA Exoplanet Archive")

stage.feed("exo", key="stars_feed", data={"hosts": hosts})
stage.feed(
    "exo",
    on_pick=clicked,
    data={"year": year + 1, "system": system},
    view={"target": "system", "az": 20, "el": 27, "ox": 0.17} if system else None,
)

METHODS = {"Transit": "Dimming star", "Radial Velocity": "Wobbling star"}

with st.container(key="more"):
    if system:
        ui.h2(f"Planets of {worlds.nice(star)}")
        ui.facts([
            (p["name"], ", ".join(filter(None, [
                f"{'probably about ' if p['estimated'] else ''}{p['radius']:.1f} times as wide as Earth" if p["radius"] else None,
                f"a year of {ui.number(p['period'], 3)} days",
                f"about {p['temp'] - 273:,.0f} °C" if p["temp"] else None,
                f"found in {p['year']}",
            ])))
            for p in system["planets"]
        ])

    ui.h2("What we find depends on how we look")
    ui.body(
        "Almost every planet here was found indirectly. Watching for a star to dim as a planet crosses it favours planets "
        "that hug their star. Watching for a star to wobble favours heavy ones. Earth sits in an empty corner of this "
        "chart, but that doesn't make it rare. Planets like ours are just hard to see from far away."
    )
    plot = df.dropna(subset=["pl_orbsmax", "pl_bmasse"])
    plot = plot[plot["pl_bmassprov"] != "M-R relationship"].copy()
    plot["found"] = plot["discoverymethod"].map(METHODS).fillna("Other ways")
    order = ["Dimming star", "Wobbling star", "Other ways"]
    pick = alt.selection_point(fields=["found"], bind="legend")
    x_scale = alt.Scale(type="log", domain=[0.005, 10_000], clamp=True)
    y_scale = alt.Scale(type="log", domain=[0.1, 20_000], clamp=True)
    dots = (
        alt.Chart(plot[["pl_name", "pl_orbsmax", "pl_bmasse", "found", "disc_year"]])
        .mark_circle(size=30)
        .encode(
            x=alt.X("pl_orbsmax:Q", title="Distance from its star (Earth to Sun = 1)", scale=x_scale,
                    axis=alt.Axis(grid=False, values=[0.01, 0.1, 1, 10, 100, 1000, 10_000], format=",~g")),
            y=alt.Y("pl_bmasse:Q", title="Mass (Earth = 1)", scale=y_scale,
                    axis=alt.Axis(values=[0.1, 1, 10, 100, 1000, 10_000], format=",~g")),
            color=alt.Color("found:N", title=None, sort=order,
                            scale=alt.Scale(domain=order, range=["#338ced", "#e76624", "#00a888"]),
                            legend=alt.Legend(orient="top", symbolSize=90, symbolOpacity=1, labelFontSize=14)),
            opacity=alt.condition(pick, alt.value(0.66), alt.value(0.05)),
            tooltip=[
                alt.Tooltip("pl_name:N", title="Planet"), alt.Tooltip("pl_bmasse:Q", title="Mass (Earths)", format=",.1f"),
                alt.Tooltip("pl_orbsmax:Q", title="Distance (Earth to Sun)", format=",.3f"),
                alt.Tooltip("found:N", title="Found by"), alt.Tooltip("disc_year:Q", title="In"),
            ],
        )
        .add_params(pick)
    )
    ours = pd.DataFrame({"n": ["Earth", "Jupiter", "Neptune"], "x": [1, 5.2, 30.07], "y": [1, 317.8, 17.15]})
    place = {"x": alt.X("x:Q", scale=x_scale), "y": alt.Y("y:Q", scale=y_scale)}
    marks = alt.Chart(ours).mark_circle(size=110, color="#f4efe4", stroke="#050608", strokeWidth=2, opacity=1).encode(**place)
    halo = alt.Chart(ours).mark_text(align="left", dx=11, fontSize=14, fontWeight=600, stroke="#050608", strokeWidth=4).encode(**place, text="n:N")
    labels = alt.Chart(ours).mark_text(align="left", dx=11, color="#f4efe4", fontSize=14, fontWeight=600).encode(**place, text="n:N")
    st.altair_chart(
        (dots + marks + halo + labels).properties(height=480).configure(background="transparent").configure_view(strokeWidth=0),
        alt="Exoplanets by mass and distance from their star, coloured by discovery method, with Earth, Jupiter and Neptune marked.",
    )
    ui.note(f"The {len(plot):,} planets with a measured mass. For most planets, only their width or their mass is known.")
    with st.expander("See the numbers"):
        st.dataframe(
            df[["pl_name", "hostname", "sy_dist", "pl_orbper", "pl_rade", "pl_bmasse", "pl_eqt", "discoverymethod", "disc_year"]],
            hide_index=True,
            column_config={
                "pl_name": "Planet", "hostname": "Star",
                "sy_dist": st.column_config.NumberColumn("Distance (parsecs)", format="%.1f"),
                "pl_orbper": st.column_config.NumberColumn("Year (days)", format="%.2f"),
                "pl_rade": st.column_config.NumberColumn("Width (Earths)", format="%.2f"),
                "pl_bmasse": st.column_config.NumberColumn("Mass (Earths)", format="%.2f"),
                "pl_eqt": st.column_config.NumberColumn("Temperature (K)", format="%.0f"),
                "discoverymethod": "Method", "disc_year": st.column_config.NumberColumn("Found", format="%d"),
            },
        )
