"""Saved pictures, kept in the visitor's own browser. No account, no database."""

from __future__ import annotations

import streamlit as st

_JS = """
const KEY = 'lookback.saved';
export default function ({ data, setStateValue }) {
  if (data.items === null) {
    let kept = [];
    try { kept = JSON.parse(localStorage.getItem(KEY) || '[]'); } catch { /* storage blocked */ }
    if (Array.isArray(kept) && kept.length) setStateValue('kept', kept.slice(0, 200));
  } else {
    try { localStorage.setItem(KEY, JSON.stringify(data.items)); } catch { /* storage blocked */ }
  }
}
"""
_store = st.components.v2.component("lookback_saved", html="<i></i>", js=_JS)
FIELDS = ("id", "title", "date", "text", "credit", "kind", "url", "full", "thumb", "link", "alt", "w", "h")


def _clean(item: object) -> dict | None:
    """The browser's copy is user-editable, so keep only the shape and links we expect."""
    if not isinstance(item, dict) or not isinstance(item.get("id"), str):
        return None
    out = {k: item[k] for k in FIELDS if isinstance(item.get(k), (str, int, float))}
    for k in ("title", "date", "text", "alt", "credit", "kind", "url", "full", "thumb", "link"):
        out.setdefault(k, "")
    for k in ("url", "full", "thumb", "link"):
        if not str(out[k]).startswith(("https://", "http://")):
            out[k] = ""
    return out if out["thumb"] or out["url"] else None


def sync() -> None:
    """Load once from the browser, then write back after every change."""
    changed = st.session_state.get("saved")
    result = _store(key="saved_store", data={"items": changed}, height=1, on_kept_change=lambda: None)
    if changed is None and result.kept:
        st.session_state.saved = [c for c in map(_clean, result.kept) if c]


def items() -> list[dict]:
    return st.session_state.get("saved") or []


def has(item_id: str) -> bool:
    return any(i["id"] == item_id for i in items())


def toggle(item: dict) -> None:
    kept = [i for i in items() if i["id"] != item["id"]]
    if len(kept) == len(items()):
        kept.insert(0, {k: v for k, v in item.items() if k in FIELDS})
    st.session_state.saved = kept
