// Positions, orientations and units. Everything is in kilometres, in a frame
// where +X is the J2000 equinox, +Y is ecliptic north and -Z completes it.
// JavaScript doubles hold the whole observable universe in km with room to spare;
// the renderer only ever sees numbers relative to the camera's focus.

export const AU = 149597870.7
export const PC = 3.0856775814913673e13
export const LY = 9.4607304725808e12
export const C = 299792.458
const RAD = Math.PI / 180
const OBL = 23.4392911 * RAD
const J2000 = Date.UTC(2000, 0, 1, 12)

export const daysSinceJ2000 = (ms) => (ms - J2000) / 86400000

export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
export const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s]
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
export const len = (a) => Math.hypot(a[0], a[1], a[2])
export const norm = (a) => mul(a, 1 / (len(a) || 1))
export const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
]
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x))
export const lerp = (a, b, t) => a + (b - a) * t
export const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a))
  return t * t * (3 - 2 * t)
}

export function equatorial(raDeg, decDeg) {
  const ra = raDeg * RAD
  const dec = decDeg * RAD
  const x = Math.cos(dec) * Math.cos(ra)
  const y = Math.cos(dec) * Math.sin(ra)
  const z = Math.sin(dec)
  return [x, -y * Math.sin(OBL) + z * Math.cos(OBL), -(y * Math.cos(OBL) + z * Math.sin(OBL))]
}

// Galactic axes in scene coordinates: toward the centre, toward l = 90, toward north.
export const GAL_X = equatorial(266.40499, -28.93617)
export const GAL_Z = equatorial(192.85948, 27.12825)
export const GAL_Y = norm(cross(GAL_Z, GAL_X))

function orbitBasis(I, node, argp) {
  const [cO, sO, ci, si, cw, sw] = [
    Math.cos(node), Math.sin(node), Math.cos(I), Math.sin(I), Math.cos(argp), Math.sin(argp),
  ]
  const P = [cw * cO - sw * sO * ci, cw * sO + sw * cO * ci, sw * si]
  const Q = [-sw * cO - cw * sO * ci, -sw * sO + cw * cO * ci, cw * si]
  const toScene = (v) => [v[0], v[2], -v[1]]
  return { P: toScene(P), Q: toScene(Q) }
}

export function kepler(M, e) {
  let E = M + e * Math.sin(M)
  for (let i = 0; i < 8; i++) {
    const dE = (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E))
    E -= dE
    if (Math.abs(dE) < 1e-10) break
  }
  return E
}

/** Heliocentric orbit at a moment: JPL's approximate elements, good to arcminutes. */
export function planetOrbit(planet, days) {
  const T = days / 36525
  const [a, e, I, L, peri, node] = planet.elements.map((v, i) => v + planet.rates[i] * T)
  const { P, Q } = orbitBasis(I * RAD, node * RAD, (peri - node) * RAD)
  const M = ((((L - peri) % 360) + 540) % 360) - 180
  return { a: a * AU, e, P, Q, E: kepler(M * RAD, e) }
}

export function orbitPoint(o, E) {
  const x = o.a * (Math.cos(E) - o.e)
  const y = o.a * Math.sqrt(1 - o.e * o.e) * Math.sin(E)
  return [o.P[0] * x + o.Q[0] * y, o.P[1] * x + o.Q[1] * y, o.P[2] * x + o.Q[2] * y]
}

/** Geocentric Moon from the largest terms of the lunar theory (about half a degree). */
export function moonPosition(d) {
  const L = 218.316 + 13.176396 * d - 3.82e-5 * d
  const M = (134.963 + 13.064993 * d) * RAD
  const F = (93.272 + 13.22935 * d) * RAD
  const D = (297.85 + 12.190749 * d) * RAD
  const S = (357.529 + 0.98560028 * d) * RAD
  const lon =
    (L + 6.289 * Math.sin(M) + 1.274 * Math.sin(2 * D - M) + 0.658 * Math.sin(2 * D) +
      0.214 * Math.sin(2 * M) - 0.186 * Math.sin(S) - 0.114 * Math.sin(2 * F)) * RAD
  const lat =
    (5.128 * Math.sin(F) + 0.281 * Math.sin(M + F) + 0.278 * Math.sin(M - F) +
      0.173 * Math.sin(2 * D - F)) * RAD
  const r = 385001 - 20905 * Math.cos(M) - 3699 * Math.cos(2 * D - M) - 2956 * Math.cos(2 * D)
  return [r * Math.cos(lat) * Math.cos(lon), r * Math.sin(lat), -r * Math.cos(lat) * Math.sin(lon)]
}

/**
 * Body axes from the IAU pole and prime meridian: [x: lon 0, y: north, z: lon 90 W].
 * This matches how three.js wraps an equirectangular map onto a sphere.
 */
export function bodyAxes([ra, dec, w0, rate], days) {
  const pole = equatorial(ra, dec)
  const node = equatorial(ra + 90, 0)
  const third = cross(pole, node)
  const W = ((w0 + rate * days) % 360) * RAD
  const x = add(mul(node, Math.cos(W)), mul(third, Math.sin(W)))
  const east = add(mul(node, -Math.sin(W)), mul(third, Math.cos(W)))
  return { x, y: pole, z: mul(east, -1) }
}

export function surfacePoint(axes, latDeg, lonDeg) {
  const la = latDeg * RAD
  const lo = lonDeg * RAD
  const c = Math.cos(la)
  return add(
    add(mul(axes.x, c * Math.cos(lo)), mul(axes.z, -c * Math.sin(lo))),
    mul(axes.y, Math.sin(la)),
  )
}

/**
 * Smooth zoom-and-pan between two views (van Wijk & Nuij, 2003), written so it
 * stays exact when the two scales differ by twenty powers of ten.
 * Returns { remain: share of the focus offset left, d: camera distance, length }.
 */
const RHO = 1.42
export function zoomPath(D, w0, w1) {
  if (D < 1e-9 * Math.min(w0, w1)) {
    const S = Math.log(w1 / w0)
    return { length: Math.abs(S) / RHO, at: (t) => ({ remain: 1 - t, d: w0 * Math.exp(S * t) }) }
  }
  const k = RHO * RHO
  const b0 = (w1 * w1 - w0 * w0 + k * k * D * D) / (2 * w0 * k * D)
  const b1 = (w1 * w1 - w0 * w0 - k * k * D * D) / (2 * w1 * k * D)
  const r0 = -Math.asinh(b0)
  const r1 = -Math.asinh(b1)
  const S = (r1 - r0) / RHO
  const lcosh = (x) => Math.abs(x) + Math.log1p(Math.exp(-2 * Math.abs(x))) - Math.LN2
  return {
    length: S,
    at(t) {
      const s = S * t
      const d = w0 * Math.exp(lcosh(r0) - lcosh(RHO * s + r0))
      // sinh(a)/cosh(b), evaluated from whichever end is closer to keep precision.
      const ratio = (a, b) => Math.sign(a) * Math.exp(Math.log(Math.abs(Math.sinh(Math.min(Math.abs(a), 350))) || 1e-300) - lcosh(b))
      const remain =
        t < 0.5
          ? 1 - (w0 / (k * D)) * ratio(RHO * s, RHO * s + r0)
          : (w1 / (k * D)) * ratio(RHO * (S - s), RHO * s + r0)
      return { remain: clamp(remain), d }
    },
  }
}

/** Approximate colour of a star from its B-V index, as linear RGB. */
export function starColor(bv) {
  const t = 4600 * (1 / (0.92 * bv + 1.7) + 1 / (0.92 * bv + 0.62))
  return blackbody(t)
}

export function blackbody(kelvin) {
  const t = clamp(kelvin, 1500, 30000) / 100
  let r, g, b
  if (t <= 66) {
    r = 255
    g = 99.47 * Math.log(t) - 161.12
    b = t <= 19 ? 0 : 138.52 * Math.log(t - 10) - 305.04
  } else {
    r = 329.7 * Math.pow(t - 60, -0.1332)
    g = 288.12 * Math.pow(t - 60, -0.0755)
    b = 255
  }
  return [r, g, b].map((v) => Math.pow(clamp(v / 255), 2.2))
}

const nf = new Intl.NumberFormat('en-US')
const round = (x) => {
  if (x < 10) return (Math.round(x * 10) / 10).toString()
  const p = Math.pow(10, Math.max(0, Math.floor(Math.log10(x)) - 2))
  return nf.format(Math.round(x / p) * p)
}
const big = (x) =>
  x >= 1e9 ? `${round(x / 1e9)} billion` : x >= 1e6 ? `${round(x / 1e6)} million` : round(x)

export function formatDistance(km) {
  if (km < 0.1 * LY) return `${big(km)} km`
  return `${big(km / LY)} light-years`
}
export function formatLight(km) {
  const s = km / C
  if (s < 1) return `${Math.max(1, Math.round(s * 1000))} ms`
  if (s < 90) return `${round(s)} s`
  if (s < 5400) return `${round(s / 60)} min`
  if (s < 172800) return `${round(s / 3600)} hours`
  if (s < 3.15e7) return `${round(s / 86400)} days`
  return `${big(s / 3.15576e7)} years`
}
