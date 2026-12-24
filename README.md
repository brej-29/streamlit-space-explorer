<div align="center">

# 🌌 Lookback

**Looking out is looking back.**<br>
Fly from the sunrise over Earth to the oldest light in the universe, in your browser.

[![Tests](https://github.com/brej-29/streamlit-space-explorer/actions/workflows/tests.yml/badge.svg)](https://github.com/brej-29/streamlit-space-explorer/actions/workflows/tests.yml)
[![Live data](https://github.com/brej-29/streamlit-space-explorer/actions/workflows/feeds.yml/badge.svg)](https://github.com/brej-29/streamlit-space-explorer/actions/workflows/feeds.yml)
[![Release](https://img.shields.io/github/v/release/brej-29/streamlit-space-explorer?color=ffc46b&label=Release)](https://github.com/brej-29/streamlit-space-explorer/releases/latest)
[![Streamlit](https://img.shields.io/badge/Streamlit-1.69-ff4b4b?logo=streamlit&logoColor=white)](https://streamlit.io)
[![three.js](https://img.shields.io/badge/three.js-WebGL-1a1a1a?logo=threedotjs)](https://threejs.org)
[![MIT License](https://img.shields.io/badge/License-MIT-338ced)](LICENSE)

### [🚀 Launch the live app](https://space-explorer-brejesh.streamlit.app/)

[![Scrolling from low Earth orbit past the Sun, the nearest stars and the Milky Way, out to the oldest light](docs/journey.gif)](https://space-explorer-brejesh.streamlit.app/)

[What you can do](#-what-you-can-do) · [Run it](#-run-it) · [What is real](#-what-is-real) · [How it works](#-how-it-works) · [Credits](#-credits)

</div>

Light takes time to travel, so everything in the sky appears as it was when its light left. You see the Sun as it was 8 minutes ago, and the Andromeda galaxy as it was 2.5 million years ago.

Lookback turns that into a place you can fly through. Behind every page is **one continuous 3D universe**, with planets and stars at their true distances. Changing page flies the camera through it, and a clock on the edge of the screen shows how old the view is.

## ✨ What you can do

<table>
<tr>
<td width="50%" valign="top">

### 🌍 See Earth right now

[![Flying to a volcano in Indonesia](docs/earth.gif)](https://space-explorer-brejesh.streamlit.app/earth)

Daylight falls where it falls this minute. Click any fire, storm, volcano or iceberg NASA is tracking, and watch the space station go round.

</td>
<td width="50%" valign="top">

### 🪐 Visit the planets

[![Flying from Earth to Saturn, then to Mars](docs/flights.gif)](https://space-explorer-brejesh.streamlit.app/planets)

They sit where they really are, today or on any date from 1800 to 2049. Find out how old you are on each one.

</td>
</tr>
<tr>
<td width="50%" valign="top">

### 🔭 Explore other worlds

[![A 3D map of stars with known planets, then the seven planets of TRAPPIST-1](docs/worlds.gif)](https://space-explorer-brejesh.streamlit.app/worlds)

Thousands of stars with known planets, each in its real place. Drag the year back, watch the discoveries appear, then visit any system.

</td>
<td width="50%" valign="top">

### ☄️ Follow asteroids

[![Asteroids passing Earth](docs/asteroids.gif)](https://space-explorer-brejesh.streamlit.app/asteroids)

Known rocks passing within 20 Moon distances over two weeks, with their real distance, speed and time, drawn to scale beside things you know.

</td>
</tr>
</table>

### 🖼️ Look at pictures

[![An Astronomy Picture of the Day filling the screen](docs/pictures.webp)](https://space-explorer-brejesh.streamlit.app/pictures)

Browse the Astronomy Picture of the Day back to 1995 and NASA's image library. Save favourites in your browser, or turn one into a postcard.

### 🔗 Jump straight in

- 💍 [Saturn and the shadow on its rings](https://space-explorer-brejesh.streamlit.app/planets?planet=Saturn)
- 🔴 [Mars, where sunsets are blue](https://space-explorer-brejesh.streamlit.app/planets?planet=Mars)
- 🌊 [TRAPPIST-1 and its seven rocky planets](https://space-explorer-brejesh.streamlit.app/worlds?star=TRAPPIST-1)
- 🎄 [The Astronomy Picture of the Day for Christmas Eve 2026](https://space-explorer-brejesh.streamlit.app/pictures?day=2026-12-24)

## 🚀 Run it

There are no API keys, accounts or databases to set up.

### 🐳 With Docker

```bash
docker run --rm -p 8501:8501 ghcr.io/brej-29/streamlit-space-explorer
```

Then open <http://localhost:8501>.

### 🐍 With Python 3.11 or newer

```bash
git clone https://github.com/brej-29/streamlit-space-explorer.git
```

```bash
cd streamlit-space-explorer
```

```bash
pip install -r requirements.txt
```

```bash
streamlit run app.py
```

### ☁️ In the cloud

[![Open in GitHub Codespaces](https://github.com/codespaces/badge.svg)](https://codespaces.new/brej-29/streamlit-space-explorer)

To host your own copy, fork this repository and point [Streamlit Community Cloud](https://streamlit.io/cloud) at `app.py`.

## 🔬 What is real

| | Shown | Source | Accuracy |
| --- | --- | --- | --- |
| 🪐 | Planet positions | JPL approximate orbital elements | Within 0.07° of a full ephemeris on the date tested |
| 🌗 | Daylight, night and the Moon | Computed from the current time | Subsolar point checked against astropy |
| ⭐ | Stars | 41,411 stars with measured distances | Nearby constellations bend correctly as you move |
| 🛰️ | Space station | CelesTrak orbit, updated every six hours | Hidden if the orbit can't be fetched |
| 🔥 | Fires, storms, volcanoes, ice | NASA EONET | Live |
| ☄️ | Asteroid distance, speed and time | NASA JPL close approach data | Live |
| 🔭 | Planets around other stars | NASA Exoplanet Archive | Orbits to scale, updated daily |

> [!NOTE]
> Some things have to be drawn from imagination, and the app says so where it matters: the direction each asteroid arrives from, the surfaces and enlarged sizes of planets around other stars, the web of galaxies, and the pattern on the oldest light. The clouds on Earth are a fixed picture, not today's weather.

If a service is down, the page shows a saved copy and its date.

## 🧭 How it works

```mermaid
flowchart LR
    A["🛰️ NASA, JPL and<br>CelesTrak feeds"] -->|cached| B["🐍 feeds.py"]
    S["💾 Saved copies"] -.->|if a feed is down| B
    B --> C["📄 Streamlit pages"]
    C -->|where to look| D["🌌 3D scene<br>three.js, one canvas"]
    D -->|what you clicked| C
```

**🎬 One canvas for every page.** Streamlit normally rebuilds the page when you navigate. The scene lives outside its element tree, so it survives, and a page change becomes a flight. Python steers it through a small [custom component](https://docs.streamlit.io/develop/concepts/custom-components).

**📏 From craters to galaxies.** Graphics cards work in 32-bit numbers, which can't hold both. Positions are kept in double precision, and everything is drawn relative to the camera.

**🕰️ Real orbits.** Planet positions are worked out in the browser from JPL's formulas, so changing the date moves them all at once.

**♿ Less motion when asked.** People who ask their system for less motion get cuts instead of flights.

<details>
<summary><b>📁 Where things are</b></summary>

```
app.py                 page setup and navigation
lookback/views/        one file per page
lookback/feeds.py      live data, caching and saved copies
lookback/stage.py      Python's side of the 3D scene
lookback/snapshots/    the saved copies
frontend/src/          the 3D scene (three.js), built into static/engine.js
static/                textures, stars, font and the built scene
tools/                 scripts that rebuild the data in static/ and snapshots/
tests/                 parsers, sums, and every page running offline
```

</details>

<details>
<summary><b>👩‍💻 Working on it</b></summary>

Run the tests:

```bash
pip install pytest && pytest
```

Rebuild the scene after changing `frontend/src`:

```bash
cd frontend && npm ci && npm run build
```

Refresh the saved copies:

```bash
python tools/refresh_snapshots.py
```

</details>

### 🤖 Checked automatically

| Workflow | When | What it does |
| --- | --- | --- |
| [✅ Tests](.github/workflows/tests.yml) | Every push | Runs every page on Linux and Windows, rebuilds the 3D scene, and starts the container |
| [📡 Live data](.github/workflows/feeds.yml) | Every Monday | Fetches every NASA feed and checks the app can still read it |
| [📦 Release](.github/workflows/release.yml) | Every release | Publishes the [container](https://github.com/brej-29/streamlit-space-explorer/pkgs/container/streamlit-space-explorer) for Intel and ARM |

## 💛 Credits

The code is under the [MIT License](LICENSE). The textures, star data and font have their own licences, listed in [CREDITS.md](CREDITS.md). NASA does not endorse this project.

<div align="center">

Made by **Brejesh Balakrishnan**

[GitHub](https://github.com/brej-29) · [LinkedIn](https://www.linkedin.com/in/brejesh-balakrishnan-7855051b9/)

⭐ If it made you look up, give it a star.

</div>
