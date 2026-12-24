"""Make a 1200 x 630 postcard from a picture."""

from __future__ import annotations

from io import BytesIO
from pathlib import Path

import qrcode
import requests
from PIL import Image, ImageDraw, ImageFont, ImageOps

from lookback.feeds import resized

FONT = Path(__file__).resolve().parents[1] / "static" / "fonts" / "GoogleSansFlex.woff2"
SIZE = (1200, 630)
MAX_BYTES = 40_000_000


def _font(size: int, width: int = 100, weight: int = 450) -> ImageFont.FreeTypeFont:
    font = ImageFont.truetype(str(FONT), size)
    font.set_variation_by_axes([width, weight])
    return font


def _download(url: str) -> Image.Image:
    with requests.get(url, timeout=25, stream=True) as r:
        r.raise_for_status()
        raw = BytesIO()
        for chunk in r.iter_content(1 << 16):
            raw.write(chunk)
            if raw.tell() > MAX_BYTES:
                raise ValueError("picture is too large")
    raw.seek(0)
    img = Image.open(raw)
    img.draft("RGB", (SIZE[0] * 2, SIZE[1] * 2))  # decode big JPEGs at reduced size
    return img.convert("RGB")


def _wrap(text: str, font: ImageFont.FreeTypeFont, width: int, lines: int) -> list[str]:
    out = [""]
    for word in text.split():
        trial = f"{out[-1]} {word}".strip()
        if font.getlength(trial) <= width:
            out[-1] = trial
        elif len(out) == lines:
            out[-1] += "…"
            break
        else:
            out.append(word)
    return out


def compose(photo: Image.Image, title: str, caption: str, link: str) -> bytes:
    card = ImageOps.fit(photo, SIZE, Image.Resampling.LANCZOS)
    fade = Image.linear_gradient("L").resize(SIZE).point(lambda v: int(max(0, v - 90) * 1.45))
    card.paste(Image.new("RGB", SIZE, "#000"), (0, 0), fade)
    draw = ImageDraw.Draw(card)
    big, small = _font(54, 135, 580), _font(23)
    lines = _wrap(title, big, 880, 2)
    y = SIZE[1] - 92 - 58 * len(lines)
    for line in lines:
        draw.text((48, y), line, font=big, fill="#fff")
        y += 58
    draw.text((48, y + 14), _wrap(caption, small, 880, 1)[0], font=small, fill="#dcd6c9")
    code = qrcode.QRCode(border=1, box_size=6)
    code.add_data(link)
    code.make(fit=True)
    qr = code.make_image(fill_color="black", back_color="#f4efe4").convert("RGB").resize((124, 124))
    card.paste(qr, (SIZE[0] - 48 - 124, SIZE[1] - 48 - 124))
    out = BytesIO()
    card.save(out, "JPEG", quality=92)
    return out.getvalue()


def make(item: dict) -> bytes:
    caption = f"{item['date']}   {item['credit']}".strip()
    return compose(_download(resized(item["full"] or item["url"], 1300)), item["title"], caption, item["link"])
