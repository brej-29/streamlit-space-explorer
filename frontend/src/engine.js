// One continuous universe behind every page. Changing page moves the camera.
import * as THREE from 'three'
import * as A from './astro.js'
import { Bodies } from './bodies.js'
import { Stars, MilkyWaySky, Galaxies, Web, GALACTIC_CENTRE } from './deep.js'
import { Layers } from './layers.js'

const FOV = 42
const RAD = Math.PI / 180
const QUERY = new URLSearchParams(location.search)
const CALM = matchMedia('(prefers-reduced-motion: reduce)')

// Views name a target, a distance (km, or r = multiples of the target's radius), and a
// direction. `sun` measures azimuth from the direction of the Sun. ox/oy slide the subject
// across the frame to leave room for text.
const HOME = [
  { target: 'earth', r: 1.62, sun: 180, el: 40, oy: -1.13, dawn: true },
  { target: 'earth', r: 4.6, sun: 52, el: 12, ox: 0.2 },
  { target: 'earth', d: 9.5e5, sun: 75, el: 20, ox: 0.16 },
  { target: 'sun', d: 7.2e8, az: 30, el: 32, ox: 0.16 },
  { target: 'sun', d: 1.35e10, az: 60, el: 34, ox: 0.12 },
  { target: 'sun', d: 7 * A.PC, az: 118, el: 12, ox: 0.1, lines: 1 },
  { target: 'galaxy', d: 41000 * A.PC, az: 200, el: 58, ox: 0.17 },
  { target: 'group', d: 5.4e5 * A.PC, az: -76, el: -25, ox: 0.05 },
  { target: 'sun', d: 1.42e24, az: 80, el: 16, ox: 0.14 },
]
const SCENES = {
  earth: { target: 'earth', r: 4.1, sun: 48, el: 14, ox: 0.19 },
  asteroids: { target: 'earth', d: 7.2e6, sun: 60, el: 26, ox: 0.14 },
  planets: { target: 'sun', d: 6.2e9, az: 34, el: 36, ox: 0.12 },
  exo: { target: 'sun', d: 2300 * A.PC, az: 292, el: 18, ox: 0.12 },
  pictures: { target: 'galaxy', d: 38000 * A.PC, az: 150, el: 24, ox: 0.16 },
}

class Labels {
  constructor(root) {
    this.root = root
    this.pool = new Map()
  }
  begin(project, w, h) { Object.assign(this, { project, w, h, items: [] }) }
  put(id, text, p, alpha, cls = '', rank = 1, gap = 0) {
    if (alpha < 0.04) return
    const s = this.project(p)
    if (s) s.x += Math.min(gap, 400)
    if (!s || s.x < 4 || s.y < 60 || s.x > this.w - 60 || s.y > this.h - 10) return
    this.items.push({ id, text, x: s.x, y: s.y, alpha, cls, rank })
  }
  end() {
    const used = new Set()
    const boxes = []
    this.items.sort((a, b) => b.rank - a.rank)
    for (const it of this.items) {
      const box = [it.x + 8, it.y - 11, it.x + 20 + it.text.length * 7.4, it.y + 11]
      if (this.w > 1000 && it.cls === 'key' && box[2] > this.w - 145) {
        // The chosen thing always keeps its name. Near the ruler, it moves to the left side.
        const shift = box[2] - box[0] + 24
        it.x -= shift
        box[0] -= shift
        box[2] -= shift
      }
      if (this.w > 1000 && box[2] > this.w - 145) continue // the ruler's space
      if (boxes.some((o) => box[0] < o[2] && box[2] > o[0] && box[1] < o[3] && box[3] > o[1])) continue
      boxes.push(box)
      used.add(it.id)
      let el = this.pool.get(it.id)
      if (!el) {
        el = document.createElement('span')
        this.root.appendChild(el)
        this.pool.set(it.id, el)
      }
      if (el.textContent !== it.text) el.textContent = it.text
      if (el.className !== it.cls) el.className = it.cls
      el.style.opacity = it.alpha.toFixed(2)
      el.style.transform = `translate(${(it.x + 12).toFixed(1)}px,${(it.y - 9).toFixed(1)}px)`
    }
    for (const [id, el] of this.pool) {
      if (used.has(id)) continue
      el.remove()
      this.pool.delete(id)
    }
  }
}

class Ruler {
  constructor(root) {
    this.root = root
    const marks = [
      [Math.log10(384400), 'Moon'], [Math.log10(A.AU), 'Sun'], [Math.log10(30 * A.AU), 'Neptune'],
      [Math.log10(4.24 * A.LY), 'Nearest star'], [Math.log10(26700 * A.LY), 'Galactic centre'],
      [Math.log10(2.5e6 * A.LY), 'Andromeda'], [Math.log10(4.4e23), 'Oldest light'],
    ]
    let html = '<div class="lb-track">'
    for (let i = 3; i <= 24; i++) html += `<i style="bottom:${this.at(i)}%"></i>`
    for (const [v, name] of marks) html += `<b style="bottom:${this.at(v)}%" data-v="${v}">${name}</b>`
    html += '</div><div class="lb-mark"><strong></strong><span></span></div>'
    root.innerHTML = html
    this.mark = root.querySelector('.lb-mark')
    this.big = root.querySelector('strong')
    this.small = root.querySelector('span')
    this.names = [...root.querySelectorAll('b')]
  }
  at(log) { return ((A.clamp(log, 2.6, 24.4) - 2.6) / 21.8) * 100 }
  set(real) {
    const old = real > 1.306e23 // light that has been travelling since the universe turned clear
    const km = old ? 4.35e23 : real
    const log = Math.log10(Math.max(km, 400))
    this.mark.style.bottom = `${this.at(log).toFixed(2)}%`
    const light = old ? '13.8 billion years' : A.formatLight(km)
    if (this.last === light) return
    this.last = light
    this.big.textContent = light
    this.small.textContent = A.formatDistance(km)
    for (const b of this.names) b.classList.toggle('near', Math.abs(b.dataset.v - log) < 0.9)
  }
}

class Engine {
  constructor() {
    this.base = new URL('app/static/', location.href).href
    this.root = document.createElement('div')
    this.root.id = 'lookback'
    this.root.setAttribute('aria-hidden', 'true')
    this.root.innerHTML = '<canvas></canvas><div class="lb-veil"></div><div class="lb-labels"></div>'
    document.body.prepend(this.root)
    const ruler = document.createElement('div')
    ruler.id = 'lookback-ruler'
    ruler.setAttribute('aria-hidden', 'true')
    document.body.appendChild(ruler)
    this.ruler = new Ruler(ruler)
    this.canvas = this.root.querySelector('canvas')
    this.veil = this.root.querySelector('.lb-veil')
    this.labels = new Labels(this.root.querySelector('.lb-labels'))

    this.light = matchMedia('(max-width: 800px)').matches || (navigator.hardwareConcurrency || 8) <= 2
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, powerPreference: 'high-performance' })
    this.renderer.setClearColor(0x000000, 1)
    this.dpr = Math.min(window.devicePixelRatio || 1, 2)
    this.scene = new THREE.Scene()
    this.camera = new THREE.PerspectiveCamera(FOV, 1, 0.004, 3000)
    this.loader = new THREE.TextureLoader()
    this.scenario = 'home'
    this.progress = 0
    this.drag = { az: 0, el: 0, vaz: 0, vel: 0 }
    this.options = {}
    this.state = null
    this.started = performance.now()
    this.last = this.started
    this.pickers = new Set()
    this.bind()
  }

  texture = (name, color = true) => {
    const t = this.loader.load(`${this.base}tex/${name}.webp`)
    if (color) t.colorSpace = THREE.SRGBColorSpace
    t.wrapS = THREE.RepeatWrapping
    t.anisotropy = 8
    return t
  }

  async boot() {
    const json = (p) => fetch(this.base + p).then((r) => r.json())
    const [solar, meta, bin] = await Promise.all([
      json('data/solar.json'), json('data/stars.json'), fetch(`${this.base}data/stars.bin`).then((r) => r.arrayBuffer()),
    ])
    this.bodies = new Bodies(this.scene, solar, this.texture)
    this.stars = new Stars(this.scene, bin, meta)
    const sky = this.texture('milky_way')
    sky.generateMipmaps = false
    sky.minFilter = THREE.LinearFilter
    this.sky = new MilkyWaySky(this.scene, sky)
    this.layers = new Layers(this.scene)
    this.homeTime()
    this.bodies.textures(this.bodies.byId.earth)
    this.bodies.textures(this.bodies.byId.moon)
    this.resize()
    // The far universe is generated, so build it after the first frame is up.
    setTimeout(() => {
      this.galaxies = new Galaxies(this.scene, this.light)
      this.web = new Web(this.scene, this.light)
      this.root.dataset.full = '1'
    }, 60)
    this.pending?.forEach((c) => this.apply(c))
    this.pending = null
    this.root.classList.add('on')
    this.tick = this.tick.bind(this)
    requestAnimationFrame(this.tick)
  }

  // The opening shot skims the night side. Use the nearest hour at which that is Europe
  // and the Middle East rather than the empty Pacific. Every other page shows real time.
  homeTime() {
    this.bodies.place(Date.now())
    const earth = this.bodies.byId.earth
    const sun = A.norm(A.mul(earth.pos, -1))
    const el = 39.7 * RAD
    const flat = A.norm([sun[0], 0, sun[2]])
    const cam = [-flat[0] * Math.cos(el), Math.sin(el), -flat[2] * Math.cos(el)]
    // The ground in frame lies about 34 degrees from under the camera, toward the Sun.
    const side = A.norm(A.sub(sun, A.mul(cam, A.dot(sun, cam))))
    const seen = A.add(A.mul(cam, Math.cos(34 * RAD)), A.mul(side, Math.sin(34 * RAD)))
    const lon = Math.atan2(-A.dot(seen, earth.axes.z), A.dot(seen, earth.axes.x)) / RAD
    const turn = ((((lon - 28) % 360) + 540) % 360) - 180
    this.timeGoal = (turn / 360.9856) * 86400000
    this.timeOffset ??= this.timeGoal
  }

  now() { return Date.now() + this.timeOffset }

  // ---- input -------------------------------------------------------------
  bind() {
    addEventListener('resize', () => this.resize())
    const empty = (t) =>
      t instanceof Element &&
      (t === document.body || t.closest('[data-testid="stApp"]')) &&
      !t.closest('a,button,input,textarea,select,label,p,h1,h2,h3,h4,li,img,video,iframe,summary,canvas,[role],[data-solid],.solid,[data-testid="stDataFrame"],[data-testid="stSlider"],[data-baseweb]')
    let start = null
    addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || !empty(e.target)) return
      start = { x: e.clientX, y: e.clientY, px: e.clientX, py: e.clientY, moved: false, touch: e.pointerType === 'touch' }
    })
    addEventListener('pointermove', (e) => {
      this.pointer = { x: e.clientX, y: e.clientY, over: empty(e.target) }
      if (!start) return
      const dx = e.clientX - start.px
      const dy = e.clientY - start.py
      if (Math.hypot(e.clientX - start.x, e.clientY - start.y) > 5 && !start.moved) {
        start.moved = true
        document.body.classList.add('lb-drag')
      }
      if (!start.moved) return
      start.px = e.clientX
      start.py = e.clientY
      const k = 0.24
      this.drag.vaz = -dx * k
      this.drag.az += this.drag.vaz
      if (!start.touch) {
        this.drag.vel = dy * k
        this.drag.el += this.drag.vel
      }
    })
    const stop = (e) => {
      if (start && !start.moved && e.type === 'pointerup') this.click(e.clientX, e.clientY)
      start = null
      document.body.classList.remove('lb-drag')
    }
    addEventListener('pointerup', stop)
    addEventListener('pointercancel', stop)
    addEventListener('selectstart', (e) => { if (start) e.preventDefault() })
    document.addEventListener('visibilitychange', () => { this.last = performance.now() })
  }

  hits() {
    const out = []
    if (this.scenario === 'planets') {
      for (const b of this.bodies.list) if (b.kind !== 'moon' && b.screen) out.push({ kind: 'body', id: b.id, name: b.name, p: b.screen, r: Math.max(b.px, 22) })
    }
    if (this.scenario === 'earth') out.push(...(this.layers.eventHits || []))
    if (this.scenario === 'asteroids') out.push(...(this.layers.neoHits || []))
    if (this.scenario === 'exo' && this.layers.hostPoints && !this.layers.system) {
      const L = this.layers
      const cam = A.mul(this.view.camKm, 1 / A.PC)
      for (let i = 0; i < L.hostYear.length; i++) {
        if (L.hostYear[i] > L.year) continue
        const r = [L.hostPos[i * 3] - cam[0], L.hostPos[i * 3 + 1] - cam[1], L.hostPos[i * 3 + 2] - cam[2]]
        out.push({ kind: 'host', id: L.hostNames[i], name: L.hostNames[i], p: A.add(this.view.camDir, A.norm(r)), r: 14 })
      }
    }
    return out
  }

  nearest(x, y) {
    let best = null
    for (const h of this.hits()) {
      const s = this.project(h.p)
      if (!s) continue
      const q = Math.hypot(s.x - x, s.y - y) / (h.r || 20)
      if (q < 1 && (!best || q < best.q)) best = { ...h, q }
    }
    return best
  }

  click(x, y) {
    if (!this.view) return
    const h = this.nearest(x, y)
    if (h) this.pickers.forEach((f) => f({ kind: h.kind, id: h.id, n: Date.now() }))
  }

  // ---- pages -------------------------------------------------------------
  update(cfg) {
    if (!this.bodies) (this.pending ||= []).push(cfg)
    else this.apply(cfg)
  }

  apply({ scene, view, data, time }) {
    if (scene && scene !== this.scenario) {
      this.scenario = scene
      this.options = {}
      this.timeGoal = 0
      if (scene === 'home') this.homeTime()
      this.fly()
    }
    if (time !== undefined) this.timeGoal = time ? time - Date.now() : 0
    if (data) {
      if (this.scenario === 'earth') this.layers.setEarth(data)
      if (this.scenario === 'asteroids') this.layers.setAsteroids(data)
      if (this.scenario === 'exo') this.layers.setExo(data)
    }
    if (view !== undefined) {
      const key = JSON.stringify(view)
      if (key !== JSON.stringify(this.options.view ?? null)) {
        this.options.view = view
        this.fly()
      }
    }
    document.documentElement.dataset.scene = this.scenario
  }

  fly() {
    if (!this.state) return
    this.flight = { from: { ...this.state, F: [...this.state.F] }, t: 0 }
  }

  target(name) {
    if (name === 'galaxy') return A.mul(GALACTIC_CENTRE, 0.8)
    if (name === 'group') return A.mul(A.equatorial(10.68, 41.27), 0.42 * 765000 * A.PC)
    if (name === 'system') return this.layers.system?.pos || [0, 0, 0]
    const b = this.bodies.byId[name]
    return b ? b.pos : [0, 0, 0]
  }

  resolve(v, elapsed) {
    const F = this.target(v.target)
    const body = this.bodies.byId[v.target]
    let d = v.d || (v.r || 4) * (body ? body.radius : 1)
    if (v.target === 'system' && this.layers.system) d = Math.max(...this.layers.system.planets.map((p) => p.a), 0.01) * A.AU * 2.7
    const narrow = innerWidth < 800
    const tall = innerHeight / innerWidth
    // A tall screen needs a step back to fit the same view. The ruler leaves that step out.
    const fit = narrow && !v.dawn ? Math.max(1, tall * 0.92) : 1
    d *= fit
    let az = v.az || 0
    let el = v.el || 0
    if (v.sun !== undefined) {
      const s = A.mul(F, -1)
      az = Math.atan2(s[0], s[2]) / RAD + v.sun
    }
    if (v.lat !== undefined) {
      const n = A.surfacePoint(body.axes, v.lat, v.lon)
      az = Math.atan2(n[0], n[2]) / RAD - 14
      el = A.clamp(Math.asin(n[1]) / RAD + 6, -60, 60)
    }
    let oy = v.oy || 0
    if (v.dawn) {
      // Sunrise: the Sun clears the edge of the Earth over the first few seconds.
      const k = CALM.matches ? 1 : A.smooth(0.2, 9, elapsed)
      el = A.lerp(35.6, 39.7, k)
      az += A.lerp(-6, 4, k)
      oy = narrow ? -1.04 : v.oy
    }
    return { F, d, fit, az, el, ox: narrow ? 0 : v.ox || 0, oy: narrow && !v.dawn ? 0.2 : oy, lines: v.lines || 0 }
  }

  blend(a, b, t) {
    const D = A.len(A.sub(a.F, b.F))
    const p = A.zoomPath(D, a.d, b.d).at(t)
    const turn = ((((b.az - a.az) % 360) + 540) % 360) - 180
    return {
      F: A.add(b.F, A.mul(A.sub(a.F, b.F), p.remain)),
      d: p.d, az: a.az + turn * t, el: A.lerp(a.el, b.el, t),
      ox: A.lerp(a.ox, b.ox, t), oy: A.lerp(a.oy, b.oy, t), lines: A.lerp(a.lines || 0, b.lines || 0, t), fit: A.lerp(a.fit || 1, b.fit || 1, t),
    }
  }

  scroll() {
    const s = this.scroller?.isConnected ? this.scroller : (this.scroller = document.querySelector('[data-testid="stMain"]'))
    if (!s) return { top: 0, p: 0 }
    const h = innerHeight
    if (this.scenario !== 'home') return { top: s.scrollTop / h, p: 0 }
    const stops = s.querySelectorAll('[data-stop]')
    if (!stops.length) return { top: 0, p: 0 }
    const mid = h * 0.5
    let p = 0
    for (let i = 0; i < stops.length; i++) {
      const r = stops[i].getBoundingClientRect()
      const c = r.top + r.height / 2
      if (c <= mid) p = i
      else {
        if (i === 0) { p = 0; break }
        const q = stops[i - 1].getBoundingClientRect()
        const c0 = q.top + q.height / 2
        const f = A.clamp((mid - c0) / (c - c0))
        // Rest on each stop for a moment, then travel.
        p = i - 1 + A.smooth(0.14, 0.86, f)
        break
      }
    }
    return { top: 0, p }
  }

  goal(elapsed, dt) {
    const sc = this.scroll()
    this.depth = this.depth === undefined ? sc.top : this.depth + (sc.top - this.depth) * Math.min(1, dt * 6)
    if (this.scenario === 'home') {
      this.progress += (sc.p - this.progress) * Math.min(1, dt * (CALM.matches ? 60 : 3.6))
      if (Math.abs(sc.p - this.progress) < 0.0004) this.progress = sc.p
      const i = Math.min(HOME.length - 2, Math.floor(this.progress))
      const a = this.resolve(HOME[i], elapsed)
      const b = this.resolve(HOME[i + 1], elapsed)
      return this.blend(a, b, this.progress - i)
    }
    const base = { ...SCENES[this.scenario] }
    const own = this.options.view || {}
    if (own.r) delete base.d
    if (own.az !== undefined || own.lat !== undefined) delete base.sun
    const v = this.resolve({ ...base, ...own }, elapsed)
    v.d *= 1 + 0.35 * A.clamp(this.depth, 0, 2)
    v.el += 7 * A.clamp(this.depth, 0, 2)
    return v
  }

  // ---- frame -------------------------------------------------------------
  resize() {
    const w = innerWidth
    const h = innerHeight
    this.size = { w, h }
    this.renderer.setPixelRatio(this.dpr)
    this.renderer.setSize(w, h, false)
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
  }

  project = (p) => {
    const v = new THREE.Vector3(...p).project(this.camera)
    if (v.z > 1 || v.z < -1) return null
    return { x: ((v.x + 1) / 2) * this.size.w, y: ((1 - v.y) / 2) * this.size.h }
  }

  tick(ms) {
    requestAnimationFrame(this.tick)
    if (document.hidden) return
    const real = (ms - this.last) / 1000
    const dt = Math.min(0.1, Math.max(0.0001, real))
    this.last = ms
    this.pace(real)
    const elapsed = (ms - this.started) / 1000
    const time = CALM.matches ? 12 : elapsed

    this.timeOffset += (this.timeGoal - this.timeOffset) * (CALM.matches ? 1 : Math.min(1, dt * 2.4))
    if (Math.abs(this.timeGoal - this.timeOffset) < 2000) this.timeOffset = this.timeGoal
    this.bodies.place(this.now())

    const goal = this.goal(elapsed, dt)
    let s = goal
    if (this.flight) {
      const f = this.flight
      if (f.span === undefined) {
        const path = A.zoomPath(A.len(A.sub(f.from.F, goal.F)), f.from.d, goal.d).length
        f.span = CALM.matches ? 0.001 : A.clamp(1.5 + path * 0.17, 1.7, 5.6)
        f.drag = { ...this.drag }
      }
      f.t += dt / f.span
      const t = A.clamp(f.t)
      const e = t < 0.5 ? 8 * t * t * t * t : 1 - Math.pow(-2 * t + 2, 4) / 2
      s = this.blend(f.from, goal, e)
      this.drag.az = f.drag.az * (1 - e)
      this.drag.el = f.drag.el * (1 - e)
      if (t >= 1) this.flight = null
    }
    this.state = s

    if (!document.body.classList.contains('lb-drag')) {
      this.drag.az += this.drag.vaz *= Math.exp(-dt * 4)
      this.drag.el += this.drag.vel *= Math.exp(-dt * 4)
    }
    const drift = CALM.matches || this.scenario === 'home' ? 0 : elapsed * 0.55
    const az = (s.az + this.drag.az + drift) * RAD
    const lift = A.clamp(s.el + this.drag.el, -86, 86)
    this.drag.el = lift - s.el
    const el = lift * RAD
    const camDir = [Math.cos(el) * Math.sin(az), Math.sin(el), Math.cos(el) * Math.cos(az)]
    this.camera.position.set(...camDir)
    this.camera.lookAt(0, 0, 0)
    const { w, h } = this.size
    this.camera.setViewOffset(w, h, -s.ox * w, s.oy * h, w, h)
    this.camera.updateMatrixWorld()

    const camKm = A.add(s.F, A.mul(camDir, s.d))
    const view = (this.view = {
      F: s.F, d: s.d, logd: Math.log10(s.d), camDir, camKm, dt, time, now: this.now(), still: CALM.matches,
      pxPerUnit: h / 2 / Math.tan((FOV * RAD) / 2), scale: this.renderer.getPixelRatio(),
      scene: this.scenario, exo: this.scenario === 'exo' && this.layers.system && A.len(s.F) > A.PC,
    })
    this.labels.begin(this.project, w, h)
    this.bodies.beacons.material.uniforms.uScale.value = view.scale
    this.bodies.update(view)
    const earthPx = this.bodies.byId.earth.px || 0
    this.stars.update({ ...view, lineAlpha: 0.34 * s.lines + (this.scenario === 'home' ? 0 : 0), dim: Math.max(0.7 * A.smooth(200, 900, earthPx), this.hostsShown || 0) })
    this.sky.update((1 - A.smooth(15.6, 17, view.logd)) * A.lerp(0.5, 0.2, A.smooth(200, 700, earthPx)))
    this.galaxies?.update(view)
    this.web?.update(view)
    this.layers.update(view, this.bodies, this.labels)
    // On the map of other worlds, ordinary stars step back so the ones with planets stand out.
    this.hostsShown = 3.4 * (this.layers.hostPoints?.material.uniforms.uAlpha.value || 0)
    this.nameThings(view, s)
    this.labels.end()
    this.hover()

    const away = A.sub(camKm, this.bodies.byId.earth.pos)
    this.ruler.set(Math.max(400, A.len(away) / (s.fit || 1) - 6378))
    const veil = this.scenario === 'home' ? 0 : A.smooth(0.25, 0.95, this.depth) * 0.78
    this.veil.style.opacity = veil.toFixed(3)
    this.labels.root.style.opacity = (1 - veil * 1.25).toFixed(3)
    this.renderer.render(this.scene, this.camera)
    this.frames = (this.frames || 0) + 1
  }

  covered(b) {
    const cam = this.view.camDir
    const to = A.sub(b.screen, cam)
    const dir = A.norm(to)
    return this.bodies.list.some((o) => {
      if (o === b || o.px < 8 || o.camDist > b.camDist) return false
      const L = A.sub(o.screen, cam)
      const t = A.dot(L, dir)
      return t > 0 && A.len(A.sub(A.mul(dir, t), L)) < o.radius / this.view.d
    })
  }

  nameThings(view, s) {
    const { logd, scene } = view
    const L = this.labels
    if (scene !== 'exo') {
      for (const b of this.bodies.list) {
        if (!b.screen) continue
        let a = 0
        if (b.kind === 'planet') a = b.beacon
        if (b.kind === 'moon') a = Math.max(b.beacon, b.px > 0.35 && b.px < 60 ? 0.8 * A.smooth(4.6, 5.4, logd) : 0)
        if (b.kind === 'sun') a = A.smooth(7.6, 8.6, logd) * (1 - A.smooth(14.8, 15.6, logd))
        if (scene === 'asteroids' && b.kind === 'planet' && b.id !== 'earth') a = 0
        if (this.options.view?.target === b.id && scene !== 'asteroids') a = 0
        if (logd < 4.12 || this.covered(b)) a = 0
        L.put(b.id, b.name, b.screen, a * 0.95, '', b.kind === 'moon' ? 3 : 6, b.kind === 'sun' ? Math.max(b.px, 12) : b.px)
      }
    } else if (!this.layers.system) L.put('sun', 'You are here', A.mul(s.F, -1 / s.d), A.smooth(15, 16, logd), 'key', 8, 30)
    if (s.lines > 0.2) {
      const cam = A.mul(view.camKm, 1 / A.PC)
      for (const { i, name, ly } of this.stars.meta.labels) {
        const p = [0, 1, 2].map((k) => this.stars.pos[i * 3 + k] - cam[k])
        L.put(`s${i}`, `${name}, ${ly} ly`, A.add(view.camDir, A.norm(p)), (s.lines - 0.2) * (ly < 40 ? 0.95 : 0.5), ly < 40 ? '' : 'dim', ly < 40 ? 4 : 2)
      }
      L.put('home', 'The Sun', A.mul(s.F, -1 / s.d), s.lines, 'key', 9)
    }
    if (this.galaxies && logd > 17.2) {
      for (const it of this.galaxies.items) {
        if (!it.name) continue
        const own = it.name === 'Milky Way'
        const a = it.gain * (own ? A.smooth(18.6, 19.1, logd) : A.smooth(17.5, 18.2, logd)) * (1 - A.smooth(20.4, 21, logd))
        L.put(it.name, it.name, it.screen, a * 0.9, '', own ? 7 : 5)
      }
      const a = A.smooth(17.3, 17.9, logd) * (1 - A.smooth(18.7, 19.2, logd))
      if (scene === 'home') L.put('here', 'You are here', A.mul(s.F, -1 / s.d), a, 'key', 9)
      if (scene === 'home') L.put('us', 'You are here', A.mul(s.F, -1 / s.d), A.smooth(23.2, 23.8, logd), 'key', 9)
    }
  }

  hover() {
    const p = this.pointer
    const h = p?.over && this.scenario !== 'home' && !this.flight && (this.frames % 3 === 0 ? (this.hot = this.nearest(p.x, p.y)) : this.hot)
    const name = h ? h.name : ''
    if (name === this.hotName) return
    this.hotName = name
    document.body.classList.toggle('lb-hot', !!h)
    if (!this.tip) {
      this.tip = document.createElement('div')
      this.tip.className = 'lb-tip'
      this.root.appendChild(this.tip)
    }
    this.tip.textContent = name
    this.tip.style.opacity = h ? 1 : 0
    if (h) this.tip.style.transform = `translate(${p.x + 16}px,${p.y + 14}px)`
  }

  /** Drop the resolution if the machine can't keep up. */
  pace(dt) {
    if (QUERY.has('fixed')) return
    this.avg = (this.avg ?? 0.016) * 0.96 + Math.min(dt, 0.2) * 0.04
    this.settle = (this.settle || 0) + 1
    if (this.settle < 120 || this.avg < 0.03 || this.dpr <= 0.75) return
    this.dpr = Math.max(0.75, this.dpr * 0.75)
    this.settle = 0
    this.resize()
  }
}

let engine = null
export function start() {
  if (engine) return engine
  engine = window.__lookback = new Engine()
  engine.boot().catch((e) => {
    console.error('lookback', e)
    document.documentElement.classList.add('lb-plain')
  })
  return engine
}
