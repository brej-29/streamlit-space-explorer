"""The journey: scroll from Earth to the oldest light there is."""

import streamlit as st

from lookback.ui import h2

# delay, what it reaches, copy, heading width
STOPS = [
    ("0.08 seconds", "Earth, from 23,000 km up",
     "Even this view is slightly old. Light needs 77 thousandths of a second to climb this high, "
     "which makes it one of the freshest pictures on this whole trip.", 40),
    ("1.3 seconds", "The Moon",
     "When Houston asked the Apollo crews a question, the answer took at least 2.6 seconds to come back. "
     "The delay was the speed of light, there and back.", 52),
    ("8 minutes 20 seconds", "The Sun",
     "If the Sun went out, you would get eight more minutes of ordinary daylight, and no way of knowing.", 66),
    ("4 hours", "Neptune",
     "Every planet here is where it really is today. Sunlight takes four hours to reach Neptune, "
     "and about four more to carry the picture back to us.", 80),
    ("4.2 years", "The nearest star",
     "The lines join the constellations you know from Earth. Their stars lie at wildly different distances, "
     "so the shapes bend and break as soon as you leave home.", 96),
    ("27,000 years", "The middle of the Milky Way",
     "Light arriving tonight from the centre of our galaxy set out during the last ice age. "
     "All the stars you have ever seen without a telescope fit in the small patch around the label.", 112),
    ("2.5 million years", "Andromeda",
     "The farthest thing most people can see with their own eyes: a faint smudge on a dark night. "
     "That light left when our ancestors were first chipping stone into tools.", 128),
    ("13.8 billion years", "The oldest light there is",
     "The young universe was a glowing fog. When it cleared, at 380,000 years old, this light was set free. "
     "It still arrives from every direction. Look any farther back and there is nothing to see.", 148),
]

st.html(
    '<section class="lb-stop first" data-stop="0"><h1>Looking out is looking back</h1>'
    "<p>Light takes time to travel, so everything in the sky appears as it was when its light left. "
    "Scroll to leave Earth, and watch the clock.</p></section>"
)
for i, (delay, place, text, width) in enumerate(STOPS, start=1):
    extra = "<br><small>The web of galaxies and the pattern on the sphere are illustrations.</small>" if i == 8 else ""
    st.html(
        f'<section class="lb-stop" data-stop="{i}" style="--w:{width}%"><h3>{place}</h3>'
        f"<h2>{delay}</h2><p>{text}{extra}</p></section>"
    )

pages = st.session_state["_pages"]
with st.container(key="onward"):
    h2("Now choose somewhere to stop")
    st.page_link(pages["earth"], label="Earth, as it is right now")
    st.page_link(pages["asteroids"], label="Asteroids passing this week")
    st.page_link(pages["planets"], label="The planets, on any date you like")
    st.page_link(pages["exo"], label="Worlds around other stars")
    st.page_link(pages["pictures"], label="Pictures from the archive")
