"""Rebuild everything in static/tex and static/data/stars.* from public packages.

You never need this to run the app: the results are committed. It exists so the
provenance of each file is reproducible.

    pip install pillow numpy
    python tools/build_assets.py          # needs `dpkg-deb` for the parallax step

Sources (licences are listed in CREDITS.md):
  astraeus, astraeus-data, astraeus-data-constellations, d3-celestial, three-globe (npm)
  stellarium-data (Ubuntu archive), used only for Hipparcos parallaxes
"""

from __future__ import annotations

import json
import math
import struct
import subprocess
import sys
import tarfile
import tempfile
import urllib.request
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
TEX = ROOT / "static" / "tex"
DATA = ROOT / "static" / "data"
NPM = {
    "astraeus": "0.15.1",
    "astraeus-data": "0.15.1",
    "astraeus-data-constellations": "0.15.1",
    "d3-celestial": "0.7.35",
    "three-globe": "2.45.7",
}
STELLARIUM_DEB = (
    "http://archive.ubuntu.com/ubuntu/pool/universe/s/stellarium/"
    "stellarium-data_23.4-2build3_all.deb"
)
OBLIQUITY = math.radians(23.4392911)


def fetch(work: Path) -> None:
    for name, version in NPM.items():
        if (work / name).exists():
            continue
        url = f"https://registry.npmjs.org/{name}/-/{name}-{version}.tgz"
        print("fetch", url)
        with urllib.request.urlopen(url) as r, tarfile.open(fileobj=r, mode="r|gz") as tar:
            tar.extractall(work / name, filter="data")
    if not (work / "stel").exists():
        deb = work / "stellarium-data.deb"
        print("fetch", STELLARIUM_DEB)
        urllib.request.urlretrieve(STELLARIUM_DEB, deb)
        (work / "stel").mkdir()
        tar = subprocess.Popen(["dpkg-deb", "--fsys-tarfile", str(deb)], stdout=subprocess.PIPE)
        subprocess.run(
            ["tar", "x", "-C", str(work / "stel"), "--wildcards", "*/stars/default/stars_[0-2]*"],
            stdin=tar.stdout,
            check=True,
        )


def save(img: Image.Image, name: str, width: int, quality: int = 82) -> None:
    if img.width != width:
        img = img.resize((width, width // 2), Image.Resampling.LANCZOS)
    img.save(TEX / f"{name}.webp", quality=quality, method=6)


def textures(work: Path) -> None:
    TEX.mkdir(parents=True, exist_ok=True)
    a = work / "astraeus/package/src/assets/textures"
    b = work / "astraeus-data/package/src/textures"
    g = work / "three-globe/package/example"

    save(Image.open(a / "earth-bmng-july-4k.jpg").convert("RGB"), "earth_day", 4096, 84)

    # City lights only: the source paints land and sea a flat blue, so subtract it.
    night = np.asarray(Image.open(g / "img/earth-night.jpg").convert("RGB")).astype(float)
    lights = np.clip((night[..., 0] - 0.24 * night[..., 2] - 5) * 2.4, 0, 255)
    save(Image.fromarray(lights.astype("uint8")), "earth_night", 4096, 90)

    clouds = Image.open(g / "clouds/clouds.png").convert("RGBA").split()[3]
    save(clouds, "earth_clouds", 4096, 72)
    save(Image.open(g / "img/earth-water.png").convert("L"), "earth_water", 2048, 70)

    for name, src in {
        "sun": a / "sun-2k.jpg",
        "mercury": a / "mercury-2k.jpg",
        "venus": a / "venus-2k-balanced.jpg",
        "moon": a / "moon-lroc-2k.jpg",
        "mars": a / "mars-2k.jpg",
        "jupiter": a / "jupiter-2k.jpg",
        "saturn": a / "saturn-2k.jpg",
        "uranus": a / "uranus-2k.jpg",
        "neptune": a / "neptune-2k.jpg",
        "pluto": b / "pluto-4k.jpg",
    }.items():
        save(Image.open(src).convert("RGB"), name, 2048)
    for name in ("io-2k", "europa-2k", "ganymede-2k", "callisto-2k", "titan-4k", "enceladus-4k",
                 "triton-4k", "charon-2k"):
        save(Image.open(b / f"{name}.jpg").convert("RGB"), name.split("-")[0], 1024)
    save(Image.open(b / "milky-way.jpg").convert("RGB"), "milky_way", 3840, 80)


def parallaxes(work: Path) -> dict[int, float]:
    """Hipparcos number -> parallax in milliarcseconds."""
    out: dict[int, float] = {}
    for path in sorted((work / "stel").rglob("stars_[0-2]*.cat")):
        raw = path.read_bytes()
        level = struct.unpack("<8i", raw[:32])[4]
        start = 32 + 4 * 20 * 4**level
        for i in range(start, len(raw), 28):
            hip = int.from_bytes(raw[i : i + 3], "little")
            out[hip] = struct.unpack_from("<i", raw, i + 24)[0] / 100
    return out


def equatorial_to_scene(ra_deg: float, dec_deg: float) -> tuple[float, float, float]:
    """J2000 equatorial direction -> scene axes (x = equinox, y = ecliptic north)."""
    ra, dec = math.radians(ra_deg), math.radians(dec_deg)
    x, y, z = math.cos(dec) * math.cos(ra), math.cos(dec) * math.sin(ra), math.sin(dec)
    ye = y * math.cos(OBLIQUITY) + z * math.sin(OBLIQUITY)
    ze = -y * math.sin(OBLIQUITY) + z * math.cos(OBLIQUITY)
    return x, ze, -ye


def stars(work: Path) -> None:
    DATA.mkdir(parents=True, exist_ok=True)
    celestial = work / "d3-celestial/package/data"
    plx = parallaxes(work)
    catalogue = json.loads((celestial / "stars.8.json").read_text(encoding="utf-8"))["features"]
    names = json.loads((celestial / "starnames.json").read_text(encoding="utf-8"))

    rows, index, labels = [], {}, []
    for f in catalogue:
        hip = int(f["id"])
        ra, dec = f["geometry"]["coordinates"]
        mag = float(f["properties"]["mag"])
        try:
            bv = float(f["properties"]["bv"])
        except (TypeError, ValueError):
            bv = 0.6
        p = plx.get(hip, 0)
        dist = 1000 / p if p > 0.6 else 1600.0  # no useful parallax: park it far away
        absmag = mag - 5 * math.log10(dist / 10)
        x, y, z = equatorial_to_scene(ra, dec)
        index[hip] = len(rows)
        rows.append((x, y, z, math.log10(dist), absmag, bv))
        name = (names.get(str(hip)) or {}).get("name")
        name = {"Rigil Kentaurus": "Alpha Centauri", "Toliman": None}.get(name, name)
        if name and p > 0.6 and (mag < 1.3 or dist < 5.2):
            labels.append({"i": index[hip], "name": name, "ly": round(dist * 3.26156, 1)})

    arr = np.array(rows)
    packed = np.empty((len(arr), 6), dtype="<i2")
    packed[:, :3] = np.round(arr[:, :3] * 32767)
    packed[:, 3] = np.round(arr[:, 3] * 8000)  # log10 parsecs
    packed[:, 4] = np.round(np.clip(arr[:, 4], -15, 20) * 1000)
    packed[:, 5] = np.round(np.clip(arr[:, 5], -0.5, 3) * 1000)
    (DATA / "stars.bin").write_bytes(packed.tobytes())

    figures = json.loads((work / "astraeus-data-constellations/package/data/figures.json").read_text(encoding="utf-8"))
    # A few vertices are given as [ra, dec] rather than a star; those have no distance, so skip them.
    segments = [
        [index[a], index[b]]
        for lines in figures.values()
        for a, b in lines
        if isinstance(a, int) and isinstance(b, int) and a in index and b in index
    ]
    (DATA / "stars.json").write_text(
        json.dumps({"count": len(rows), "lines": segments, "labels": labels}, separators=(",", ":"))
    )
    print(len(rows), "stars,", len(segments), "constellation segments,", len(labels), "labels")


if __name__ == "__main__":
    workdir = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(tempfile.mkdtemp())
    workdir.mkdir(parents=True, exist_ok=True)
    fetch(workdir)
    if "--stars-only" not in sys.argv:
        textures(workdir)
    stars(workdir)
