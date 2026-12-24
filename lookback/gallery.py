"""A justified wall of pictures. Returns the id of the one that was opened."""

from __future__ import annotations

from collections.abc import Callable

import streamlit as st

_CSS = """
:host, .wall { display: block; }
.wall { display: flex; flex-wrap: wrap; gap: 6px; }
.wall::after { content: ""; flex: 1e4; }
button { position: relative; height: clamp(150px, 21vw, 270px); flex-grow: var(--r); flex-basis: calc(var(--r) * clamp(150px, 21vw, 270px)); min-width: 110px;
  padding: 0; border: 0; background: #11131a; overflow: hidden; cursor: pointer; opacity: 0; transform: translateY(26px) scale(.985);
  transition: opacity .8s, transform .9s cubic-bezier(.16,1,.3,1); }
button.in { opacity: 1; transform: none; }
img { width: 100%; height: 100%; object-fit: cover; display: block; transition: transform 1.1s cubic-bezier(.16,1,.3,1), filter .5s; filter: brightness(.92); }
button:hover img, button:focus-visible img { transform: scale(1.055); filter: brightness(1.08); }
button:focus-visible { outline: 2px solid #ffc46b; outline-offset: 2px; z-index: 1; }
span { position: absolute; left: 0; right: 0; bottom: 0; padding: 34px 12px 10px; text-align: left; color: #fff; background: linear-gradient(transparent, #000c);
  font: 560 14px/1.3 "Google Sans Flex", sans-serif; opacity: 0; transform: translateY(8px); transition: .3s; }
button:hover span, button:focus-visible span { opacity: 1; transform: none; }
@media (hover: none) { span { opacity: 1; transform: none; font-size: 12.5px; } }
@media (prefers-reduced-motion: reduce) { button, img, span { transition: none; } button { opacity: 1; transform: none; } }
"""
_JS = """
export default function ({ data, parentElement, setTriggerValue }) {
  const wall = parentElement.querySelector('.wall');
  const sig = data.items.map((i) => i.id).join('|');
  if (wall.dataset.sig === sig) return;
  wall.dataset.sig = sig;
  wall.replaceChildren();
  const seen = new IntersectionObserver((es) => es.forEach((e) => {
    if (e.isIntersecting) { e.target.classList.add('in'); seen.unobserve(e.target); }
  }), { rootMargin: '0px 0px -5% 0px' });
  data.items.forEach((it, i) => {
    const b = document.createElement('button');
    b.style.setProperty('--r', Math.min(2.2, Math.max(0.65, it.w && it.h ? it.w / it.h : 1.4)));
    b.style.transitionDelay = (i % 6) * 55 + 'ms';
    b.setAttribute('aria-label', 'Open ' + it.title);
    const img = new Image();
    img.loading = 'lazy'; img.alt = '';
    img.onload = () => b.style.setProperty('--r', Math.min(2.2, Math.max(0.65, img.naturalWidth / img.naturalHeight)));
    img.onerror = () => b.remove();
    img.src = it.thumb;
    const s = document.createElement('span'); s.textContent = it.title;
    b.append(img, s);
    b.onclick = () => setTriggerValue('open', it.id);
    wall.append(b); seen.observe(b);
  });
}
"""
_wall = st.components.v2.component("lookback_wall", html='<div class="wall"></div>', css=_CSS, js=_JS)


def wall(items: list[dict], key: str, on_open: Callable[[], None] | None = None) -> str | None:
    keep = ("id", "title", "thumb", "w", "h")
    shown = [{k: i[k] for k in keep if k in i} for i in items if i.get("thumb")]
    return _wall(key=key, data={"items": shown}, on_open_change=on_open or (lambda: None)).open
