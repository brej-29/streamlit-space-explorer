"""Python's side of the 3D scene.

The scene is one WebGL canvas that lives outside Streamlit's element tree, so it
survives reruns and page changes. ``fly_to`` says which part of the universe to look
at; ``feed`` hands it data and returns what the visitor last clicked in the scene.
"""

from __future__ import annotations

from collections.abc import Callable
from pathlib import Path
from typing import Any

import streamlit as st

ROOT = Path(__file__).resolve().parents[1]
ENGINE = ROOT / "static" / "engine.js"

_JS = """
const load = (v) => (window.__lookbackReady ||= import(
  new URL('app/static/engine.js?v=' + v, location.href).href
).then((m) => m.start()));

export default function ({ data, parentElement, setTriggerValue }) {
  let gone = false;
  const node = parentElement;
  const sent = JSON.stringify(data.cfg);
  const pick = (hit) => setTriggerValue('pick', hit);
  let engine = null;
  load(data.v).then((e) => {
    if (gone) return;
    engine = e;
    // Streamlit calls this on every rerun. Only pass on real changes.
    if (node.__sent !== sent) { node.__sent = sent; e.update(data.cfg); }
    if (data.clicks) e.pickers.add(pick);
  }).catch((err) => {
    console.error('lookback', err);
    document.documentElement.classList.add('lb-plain');
  });
  return () => { gone = true; engine?.pickers.delete(pick); };
}
"""

_component = st.components.v2.component("lookback_scene", html="<i></i>", js=_JS)


def _version() -> int:
    return int(ENGINE.stat().st_mtime) if ENGINE.exists() else 0


def fly_to(scene: str) -> None:
    """Move the camera to a page's part of the universe. Call before slow work."""
    _component(key="scene", data={"v": _version(), "clicks": False, "cfg": {"scene": scene}}, height=1)


def feed(
    scene: str,
    *,
    key: str = "feed",
    on_pick: Callable[[], None] | None = None,
    **cfg: Any,
) -> dict | None:
    """Send data or a view to the scene. Returns the thing just clicked, if any."""
    result = _component(
        key=f"{scene}_{key}",
        data={"v": _version(), "clicks": on_pick is not None, "cfg": {"scene": scene, **cfg}},
        height=1,
        on_pick_change=on_pick or (lambda: None),
    )
    return result.pick


def picked(scene: str, key: str = "feed") -> dict | None:
    """The click being handled, for use inside an ``on_pick`` callback."""
    state = st.session_state.get(f"{scene}_{key}")
    return state.pick if state else None
