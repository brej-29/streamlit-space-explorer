"""Lookback: a space explorer. Run with ``streamlit run app.py``."""

from pathlib import Path

import streamlit as st

from lookback import saved, stage

st.set_page_config(page_title="Lookback", page_icon=":material/planet:", layout="wide")

HERE = Path(__file__).parent / "lookback"
VIEWS = "lookback/views"
PAGES = {
    "home": st.Page(f"{VIEWS}/home.py", title="Lookback", default=True),
    "earth": st.Page(f"{VIEWS}/earth.py", title="Earth"),
    "asteroids": st.Page(f"{VIEWS}/asteroids.py", title="Asteroids"),
    "planets": st.Page(f"{VIEWS}/planets.py", title="Planets"),
    "exo": st.Page(f"{VIEWS}/worlds.py", title="Other worlds", url_path="worlds"),
    "pictures": st.Page(f"{VIEWS}/pictures.py", title="Pictures"),
}

page = st.navigation(list(PAGES.values()), position="hidden")
scene = next(name for name, p in PAGES.items() if p.url_path == page.url_path)

with st.container(key="styles"):
    css = "".join((HERE / name).read_text(encoding="utf-8") for name in ("stage.css", "style.css"))
    st.html(f"<style>{css}</style>")

# The camera leaves before the page starts loading its data.
stage.fly_to(scene)
saved.sync()

with st.container(key="nav", horizontal=True):
    for p in PAGES.values():
        st.page_link(p, label=p.title)

st.session_state["_pages"] = PAGES
page.run()
