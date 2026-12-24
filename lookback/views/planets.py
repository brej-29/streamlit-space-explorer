"""The solar system at true scale, on any date."""

from datetime import UTC, date, datetime

import streamlit as st

from lookback import solar, stage, ui

ui.page_width("planets")
PLANETS = solar.planets()
NAMES = {"sun": "Sun", **{k: p["name"] for k, p in PLANETS.items()}}
DISTANCE = {"sun": 3.7, "saturn": 6.0, "uranus": 4.4}  # camera distance in planet radii
SUN_FACTS = [
    "It holds 99.8% of all the mass in the solar system. A million Earths would fit inside.",
    "Every second it turns about four million tonnes of matter into light.",
    "The light warming your face today was made in the core tens of thousands of years ago or more. "
    "It spent nearly all that time finding its way out, then eight minutes crossing space.",
]
today = datetime.now(UTC).date()


def clicked() -> None:
    hit = stage.picked("planets")
    if hit and hit.get("kind") == "body" and hit["id"] in NAMES:
        st.session_state.planet = hit["id"]


with st.container(key="hero"):
    # The pills come first because they may take their value from the address bar.
    top = st.container()
    here = st.pills("Fly to", list(NAMES), format_func=NAMES.get, key="planet", bind="query-params", label_visibility="collapsed")
    with top:
        if here is None:
            ui.head(
                "The planets",
                "Sizes, distances and positions are all true, which is why there is so much empty space. "
                "Pick a planet, or click its name, to fly there.",
            )
        elif here == "sun":
            ui.head("The Sun", "An ordinary star, seen from unusually close")
        else:
            ui.head(NAMES[here], PLANETS[here]["line"])

    if here == "sun":
        ui.facts([("1.39 million km", "across, or 109 Earths side by side"), ("5,500 °C", "at the surface"),
                  ("15 million °C", "at the centre"), ("4.6 billion", "years old, about halfway through its life")])
    elif here:
        p = PLANETS[here]
        ui.facts([
            (solar.span(p["day"]), "from one noon to the next"),
            (solar.year(p["year"]), "to go once around the Sun"),
            (f"{70 * p['gravity'] / 9.81:.0f} kg", "is what a scale would show for a 70 kg person"),
            solar.heat(p["temp"]),
        ])
    else:
        day = st.date_input(
            "Show the planets on", value=today, min_value=solar.FIRST, max_value=solar.LAST,
            format="YYYY-MM-DD", key="sky_date", quick_select_options=False,
        )
        ui.note("Try the day you were born. Positions come from JPL's orbit formulas and hold from 1800 to 2049.")

day = st.session_state.get("sky_date") or today
moment = None if day == today or here else int(datetime(day.year, day.month, day.day, 12, tzinfo=UTC).timestamp() * 1000)
view = None
if here == "sun":
    view = {"target": "sun", "r": DISTANCE["sun"], "az": 30, "el": 8, "ox": 0.19}
elif here:
    view = {"target": here, "r": DISTANCE.get(here, 4.0), "sun": 42, "el": 12, "ox": 0.19}
stage.feed("planets", on_pick=clicked, view=view, time=moment)

with st.container(key="more"):
    if here:
        ui.h2(f"Three things about {'the Sun' if here == 'sun' else NAMES[here]}")
        ui.bullets(SUN_FACTS if here == "sun" else PLANETS[here]["facts"])

    ui.h2("How old are you out there?")
    left, right = st.columns([4, 7], gap="large")
    with left:
        ui.body("A birthday is one trip around the Sun. On Mercury you would have had many more of them. On Neptune, you may still be waiting for the first.")
        born = st.date_input(
            "Your date of birth", value=None, min_value=date(1900, 1, 1), max_value=today,
            format="YYYY-MM-DD", key="born", quick_select_options=False,
        )
    with right:
        if born:
            ui.facts([
                (f"{b.age:,.1f}" if b.age >= 1 else f"{b.age:.2f}",
                 f"{b.planet} years old. You turn {b.next_age} there on {b.on.day} {b.on:%B %Y}.")
                for b in solar.birthdays(born, today)
            ])
        else:
            ui.note("Enter a date and your ages appear here. It stays in this session and is not stored.")
