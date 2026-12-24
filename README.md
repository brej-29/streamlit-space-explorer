# Lookback

Looking out is looking back. Light takes time to travel, so everything in the sky appears as it was when its light left.

Lookback is a Streamlit app that flies you from the sunrise over your own planet to the oldest light in the universe. Behind every page is one continuous 3D universe with true sizes, distances and positions. Changing page flies the camera through it, and a clock shows how old the view is.

![The Sun rising over the night side of Earth](docs/home.webp)

## What you can do

**Leave home.** Scroll from low orbit to 13.8 billion years ago, past the Moon, the planets, the nearest stars, the Milky Way and the cosmic web.

**See Earth right now.** Daylight falls where it falls this minute. Click any fire, storm, volcano or iceberg NASA is tracking, and watch the space station go round.

![Earth with live events and the space station](docs/earth.webp)

**Follow asteroids.** Every known rock passing within 20 Moon distances over two weeks, with its real distance, speed and time, drawn to scale beside things you know.

![Asteroids passing Earth](docs/asteroids.webp)

**Visit the planets.** They sit where they really are, today or on any date from 1800 to 2049. You can also find out how old you are on each one.

![Saturn, with its shadow on its rings](docs/saturn.webp)

**Explore other worlds.** Thousands of stars with known planets, each in its true place in 3D. Drag the year back and watch the discoveries appear, then visit any system.

![Every star with known planets](docs/worlds.webp)

![The seven planets of TRAPPIST-1](docs/trappist.webp)

**Look at pictures.** The Astronomy Picture of the Day back to 1995, and NASA's whole image library. Save favourites in your browser, or turn one into a postcard.

![An Astronomy Picture of the Day](docs/pictures.webp)

## Run it

You need Python 3.11 or newer. There are no API keys, accounts or databases to set up.

```bash
pip install -r requirements.txt
```

```bash
streamlit run app.py
```

To put it online, point [Streamlit Community Cloud](https://streamlit.io/cloud) at `app.py`. No secrets are needed.

## What is real

| Shown | Source | Accuracy |
| --- | --- | --- |
| Planet positions | JPL approximate orbital elements | Within 0.07° of a full ephemeris on the date tested |
| Daylight, night and the Moon | Computed from the current time | Subsolar point checked against astropy |
| Stars | 41,411 stars with measured distances | Nearby constellations bend correctly as you move |
| Space station | CelesTrak orbit, updated every six hours | Hidden if the orbit can't be fetched |
| Fires, storms, volcanoes, ice | NASA EONET | Live |
| Asteroid distance, speed and time | NASA JPL close approach data | Live |
| Planets around other stars | NASA Exoplanet Archive | Orbits to scale, updated daily |

Some things have to be drawn from imagination, and the app says so where it matters:

- The direction each asteroid arrives from.
- The surfaces of planets around other stars, and the enlarged size of those stars and planets.
- The web of galaxies and the pattern on the oldest light.
- The clouds on Earth, which are a fixed picture and not today's weather.

If a service is down, the page shows a saved copy and its date.

## How it works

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

The scene is a single WebGL canvas that lives outside Streamlit's element tree, so it survives reruns and page changes. Python tells it where to look through a small [custom component](https://docs.streamlit.io/develop/concepts/custom-components). A float can't hold both a crater and a galaxy, so positions are kept in double precision and everything is drawn relative to the camera.

People who ask their system for less motion get cuts instead of flights.

### Working on it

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

## Credits

The code is under the [MIT License](LICENSE). The textures, star data and font have their own licences, listed in [CREDITS.md](CREDITS.md).

Made by Brejesh Balakrishnan. [GitHub](https://github.com/brej-29), [LinkedIn](https://www.linkedin.com/in/brejesh-balakrishnan-7855051b9/).
