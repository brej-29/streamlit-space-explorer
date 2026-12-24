"""Turn the NASA Exoplanet Archive table into systems the scene can draw."""

from __future__ import annotations

import math

import pandas as pd

PC_TO_LY = 3.26156

FAMOUS = {
    "TRAPPIST-1": "Seven rocky planets, all closer to their star than Mercury is to the Sun. Several could have seas.",
    "Proxima Cen": "The nearest star to the Sun, and it has a planet about the size of Earth in the mild zone.",
    "51 Peg": "The first planet found around a star like the Sun, in 1995. It won its discoverers a Nobel Prize.",
    "KOI-351": "Eight known planets, as many as our own Sun has.",
    "K2-18": "A world larger than Earth where Webb found methane and carbon dioxide in the air.",
    "55 Cnc": "Its innermost planet circles in 18 hours, and its surface is probably molten rock.",
    "HR 8799": "Four giant planets that have been photographed directly, moving along their orbits.",
    "HD 189733": "A deep blue giant where the wind blows glass sideways at thousands of km/h.",
    "TOI-700": "A quiet red star with two Earth-sized planets where water could stay liquid.",
}


# The archive's short names, spelled out where people know them better that way.
NICE = {"Proxima Cen": "Proxima Centauri", "51 Peg": "51 Pegasi", "KOI-351": "Kepler-90", "55 Cnc": "55 Cancri"}


def nice(host: str) -> str:
    return NICE.get(host, host)


def table(data: dict) -> pd.DataFrame:
    return pd.DataFrame(data["rows"], columns=data["columns"])


def hosts(df: pd.DataFrame) -> dict:
    """One point per star: position, colour temperature, and the year its first planet was found."""
    g = df.sort_values("disc_year").groupby("hostname", sort=False)
    first = g.first()
    first = first[first["sy_dist"] > 0]
    xyz = first[["ra", "dec", "sy_dist"]].round(4).to_numpy().ravel().tolist()
    return {
        "x": xyz,
        "year": first["disc_year"].astype(int).tolist(),
        "teff": first["st_teff"].fillna(5000).round().astype(int).tolist(),
        "name": first.index.tolist(),
    }


def _num(value: object) -> float | None:
    try:
        f = float(value)  # type: ignore[arg-type]
    except (TypeError, ValueError):
        return None
    return f if math.isfinite(f) else None


def luminosity(star: pd.Series) -> float:
    logl = _num(star.get("st_lum"))
    if logl is not None:
        return 10**logl
    radius, teff = _num(star.get("st_rad")) or 1.0, _num(star.get("st_teff")) or 5772
    return radius**2 * (teff / 5772) ** 4


def mild_zone(lum: float, teff: float) -> tuple[float, float]:
    """Where a planet could keep liquid water, in AU.

    Runaway and maximum greenhouse limits from Kopparapu et al. 2014. Cool red stars
    warm a planet more per watt, which is why the star's temperature matters.
    """
    t = min(max(teff, 2600), 7200) - 5780
    inner = 1.107 + t * (1.332e-4 + t * (1.580e-8 + t * (-8.308e-12 + t * -1.931e-15)))
    outer = 0.356 + t * (6.171e-5 + t * (1.698e-9 + t * (-3.198e-12 + t * -5.575e-16)))
    return math.sqrt(lum / inner), math.sqrt(lum / outer)


def look(radius: float | None, temp: float | None) -> tuple[list[str], int]:
    """An imagined surface. Nobody has seen one of these planets as more than a dot."""
    r, t = radius or 2.0, temp or 300
    if r < 1.7:
        if t > 700:
            return ["#4a2118", "#d0683c"], 0
        return (["#1f5c94", "#c7a867"], 0) if t > 200 else (["#6f97b8", "#eef4f8"], 0)
    if r < 4:
        return ["#3b6ba3", "#b2d3e4"], 3
    return (["#3b1c28", "#e07a48"], 6) if t > 1000 else (["#8a6646", "#ecd9b6"], 7)


def system(df: pd.DataFrame, host: str) -> dict | None:
    rows = df[df["hostname"] == host]
    if rows.empty:
        return None
    star = rows.iloc[0]
    lum = luminosity(star)
    mass = lum ** (1 / 3.5)
    planets = []
    for _, p in rows.iterrows():
        period = _num(p["pl_orbper"])
        a = _num(p["pl_orbsmax"]) or ((period / 365.25) ** (2 / 3) * mass ** (1 / 3) if period else None)
        if not a:
            continue
        colors, bands = look(_num(p["pl_rade"]), _num(p["pl_eqt"]))
        planets.append(
            {
                "name": str(p["pl_name"]).replace(host, nice(host), 1),
                "label": str(p["pl_name"]).removeprefix(host).strip() or p["pl_name"],
                "a": a,
                "period": period or 365.25 * math.sqrt(a**3 / mass),
                "radius": _num(p["pl_rade"]),
                "estimated": bool(p["rade_est"]),
                "temp": _num(p["pl_eqt"]),
                "year": int(p["disc_year"]),
                "colors": colors,
                "bands": bands,
            }
        )
    if not planets:
        return None
    planets.sort(key=lambda p: p["a"])
    zone = mild_zone(lum, _num(star["st_teff"]) or 5772)
    edge = planets[-1]["a"]
    return {
        "name": host,
        "ra": float(star["ra"]),
        "dec": float(star["dec"]),
        "dist": float(star["sy_dist"]),
        "ly": float(star["sy_dist"]) * PC_TO_LY,
        "teff": _num(star["st_teff"]) or 5000,
        "radius": _num(star["st_rad"]) or 1.0,
        "hz": list(zone) if zone[0] < edge * 1.5 else None,
        "in_zone": [p["name"] for p in planets if zone[0] <= p["a"] <= zone[1]],
        "planets": planets,
    }


def star_kind(teff: float) -> str:
    for limit, name in ((3900, "red"), (5300, "orange"), (6000, "yellow-white"), (7500, "white")):
        if teff < limit:
            return name
    return "blue-white"
