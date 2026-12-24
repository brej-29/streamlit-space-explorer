// Everything beyond the solar system: stars, the Milky Way, other galaxies.
import * as THREE from 'three'
import * as A from './astro.js'
import { starShader, milkyWayShader, dustShader, relicShader } from './shaders.js'

function random(seed) {
  let s = seed
  return () => ((s = (s * 48271) % 2147483647) / 2147483647)
}
const gaussian = (r) => Math.sqrt(-2 * Math.log(r() + 1e-9)) * Math.cos(6.2831853 * r())
const additive = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }

export class Stars {
  constructor(scene, buffer, meta) {
    const raw = new Int16Array(buffer)
    const n = raw.length / 6
    const pos = new Float32Array(n * 3)
    const mag = new Float32Array(n)
    const col = new Float32Array(n * 3)
    for (let i = 0; i < n; i++) {
      const o = i * 6
      const dist = Math.pow(10, raw[o + 3] / 8000)
      pos.set([(raw[o] / 32767) * dist, (raw[o + 1] / 32767) * dist, (raw[o + 2] / 32767) * dist], i * 3)
      mag[i] = raw[o + 4] / 1000
      const c = A.starColor(raw[o + 5] / 1000)
      const top = Math.max(...c)
      col.set(c.map((v) => Math.pow(v / top, 1.25)), i * 3)
    }
    this.pos = pos
    this.meta = meta
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    g.setAttribute('aMag', new THREE.BufferAttribute(mag, 1))
    g.setAttribute('aColor', new THREE.BufferAttribute(col, 3))
    this.points = new THREE.Points(g, new THREE.ShaderMaterial({
      ...starShader, ...additive,
      uniforms: { uCam: { value: new THREE.Vector3() }, uExposure: { value: 4.2 }, uScale: { value: 1 }, uFade: { value: 1 } },
    }))
    this.points.frustumCulled = false
    this.points.renderOrder = -8
    scene.add(this.points)

    const lines = new Float32Array(meta.lines.length * 6)
    meta.lines.forEach(([a, b], i) => {
      lines.set(pos.subarray(a * 3, a * 3 + 3), i * 6)
      lines.set(pos.subarray(b * 3, b * 3 + 3), i * 6 + 3)
    })
    const lg = new THREE.BufferGeometry()
    lg.setAttribute('position', new THREE.BufferAttribute(lines, 3))
    // Joined by the stars' real 3D positions, so the figures fall apart as you leave.
    this.lines = new THREE.LineSegments(lg, new THREE.ShaderMaterial({
      ...additive, uniforms: { uCam: this.points.material.uniforms.uCam, uAlpha: { value: 0 } },
      vertexShader: `uniform vec3 uCam; void main(){vec3 r=position-uCam; gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*normalize(r)*890.0,1.0);}`,
      fragmentShader: `uniform float uAlpha; void main(){gl_FragColor=vec4(vec3(0.62,0.72,0.9)*uAlpha,1.0);}`,
    }))
    this.lines.frustumCulled = false
    this.lines.renderOrder = -7
    scene.add(this.lines)
  }

  star(i) {
    return [this.pos[i * 3], this.pos[i * 3 + 1], this.pos[i * 3 + 2]].map((v) => v * A.PC)
  }

  update({ camKm, logd, scale, lineAlpha, dim }) {
    const u = this.points.material.uniforms
    u.uCam.value.set(...A.mul(camKm, 1 / A.PC))
    u.uScale.value = scale
    u.uExposure.value = A.lerp(4.2, 7.6, A.smooth(13.6, 16.2, logd)) - dim
    u.uFade.value = 1 - A.smooth(16.9, 17.9, logd)
    this.points.visible = u.uFade.value > 0
    this.lines.material.uniforms.uAlpha.value = lineAlpha
    this.lines.visible = lineAlpha > 0.004
  }
}

export class MilkyWaySky {
  constructor(scene, texture) {
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), new THREE.ShaderMaterial({
      ...milkyWayShader, transparent: false, depthWrite: false, blending: THREE.AdditiveBlending, depthTest: false, side: THREE.BackSide,
      uniforms: {
        map: { value: texture }, uAlpha: { value: 0 }, gx: { value: new THREE.Vector3(...A.GAL_X) },
        gy: { value: new THREE.Vector3(...A.GAL_Y) }, gz: { value: new THREE.Vector3(...A.GAL_Z) },
      },
    }))
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = -10
    scene.add(this.mesh)
  }
  update(alpha) {
    this.mesh.visible = alpha > 0.004
    this.mesh.material.uniforms.uAlpha.value = alpha
  }
}

const KPC = 1000 * A.PC
export const GALACTIC_CENTRE = A.mul(A.GAL_X, 8.2 * KPC)

/** A barred spiral in kiloparsecs. The Milky Way's arms are drawn from their measured pitch. */
function spiral(count, seed) {
  const r = random(seed)
  const pos = new Float32Array(count * 3)
  const col = new Float32Array(count * 3)
  const size = new Float32Array(count)
  const pitch = Math.tan((12.5 * Math.PI) / 180)
  for (let i = 0; i < count; i++) {
    const kind = r()
    let x, y, z, c, s
    if (kind < 0.006) {
      // Unresolved light: a few broad, faint sprites that fill in the bulge.
      const q = Math.pow(r(), 1.4) * 2.6
      const ph = r() * 6.2831853
      x = q * Math.cos(ph) * 1.3
      z = q * Math.sin(ph)
      y = gaussian(r) * 0.25
      c = [1.7, 1.12, 0.66]
      s = 2.2 + r() * 2.6
    } else if (kind < 0.17) {
      const q = Math.pow(r(), 1.7) * 2.5
      const th = Math.acos(2 * r() - 1)
      const ph = r() * 6.2831853
      x = q * Math.sin(th) * Math.cos(ph) * 1.25
      z = q * Math.sin(th) * Math.sin(ph)
      y = q * Math.cos(th) * 0.62
      c = [1.5, 0.98, 0.54]
      s = 0.12 + r() * 0.2
    } else if (kind < 0.27) {
      const q = (r() * 2 - 1) * 4.6
      const a = -0.48
      const w = gaussian(r) * 0.42
      x = q * Math.cos(a) - w * Math.sin(a)
      z = q * Math.sin(a) + w * Math.cos(a)
      y = gaussian(r) * 0.22
      c = [1.35, 0.95, 0.56]
      s = 0.08 + r() * 0.14
    } else {
      let q
      do q = 2.7 - 4.4 * Math.log(1 - r() * 0.985)
      while (q > 17)
      const arm = Math.floor(r() * 4)
      const major = arm % 2 === 0
      const onArm = r() < (major ? 0.86 : 0.7)
      const base = Math.log(q / 3) / pitch + (arm * Math.PI) / 2 - 0.48
      const spread = onArm ? gaussian(r) * (0.13 + 0.03 * q * 0.3) : (r() - 0.5) * Math.PI
      const th = base + spread
      x = q * Math.cos(th) + gaussian(r) * 0.14
      z = q * Math.sin(th) + gaussian(r) * 0.14
      y = gaussian(r) * 0.13
      const young = onArm ? Math.exp(-Math.abs(spread) * 6) : 0.1
      const t = r()
      if (onArm && t < 0.035) { c = [1, 0.22, 0.34]; s = 0.2 + r() * 0.22 }
      else if (t < 0.17) { c = q < 6 ? [0.3, 0.22, 0.2] : [0.13, 0.17, 0.32]; s = 1.2 + r() * 1.8 }
      else {
        c = [A.lerp(0.72, 0.36, young), A.lerp(0.58, 0.55, young), A.lerp(0.46, 1, young)]
        s = 0.06 + Math.pow(r(), 4) * 0.22
      }
      const f = Math.exp(-q / 9)
      c = c.map((v) => v * (0.45 + 0.8 * f))
    }
    pos.set([x, y, z], i * 3)
    const k = s > 2.19 && kind < 0.006 ? 0.014 : s > 0.9 ? 0.075 : A.lerp(0.13, 0.62, Math.min(1, Math.hypot(x, z) / 8))
    col.set(c.map((v) => v * k), i * 3)
    size[i] = s
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  g.setAttribute('aColor', new THREE.BufferAttribute(col, 3))
  g.setAttribute('aSize', new THREE.BufferAttribute(size, 1))
  return g
}

const dustMaterial = (min, max) => new THREE.ShaderMaterial({
  ...dustShader, ...additive,
  uniforms: { uPx: { value: 1 }, uGain: { value: 1 }, uMin: { value: min }, uMax: { value: max }, uXf: { value: new THREE.Matrix4() } },
})

// name, RA, Dec, distance kpc, size relative to the Milky Way, tilt seed, label rank
const NEIGHBOURS = [
  ['Andromeda', 10.68, 41.27, 765, 1.45, 1], ['Triangulum', 23.46, 30.66, 840, 0.55, 2],
  ['Large Magellanic Cloud', 80.89, -69.76, 49.6, 0.24, 3], ['Small Magellanic Cloud', 13.19, -72.83, 62.4, 0.14, 4],
]
const DWARFS = [[204, 14.5, 420], [15, -33.7, 86], [40, -34.5, 147], [259, 57.9, 76], [227, 67.2, 76], [152, 12.3, 254], [168, 22.2, 233], [260, 57.9, 82], [5, 48.3, 620], [10.1, 41.7, 780], [10.7, 40.9, 760], [9.7, 48.5, 676], [8.3, 33.8, 775], [11.5, 38, 780], [260.2, 57.9, 90], [296.2, -14.8, 460], [26.7, 17.8, 730], [349, 14.7, 960], [0.49, -15.5, 933], [6.6, 59.3, 770]]

export class Galaxies {
  constructor(scene, light) {
    const n = light ? 26000 : 78000
    const own = spiral(n, 11)
    const other = spiral(light ? 7000 : 20000, 77)
    this.items = []
    const make = (geometry, centre, axes, scale, name) => {
      const m = new THREE.Points(geometry, dustMaterial(0.9, 90))
      m.frustumCulled = false
      m.renderOrder = -5
      scene.add(m)
      this.items.push({ m, centre, axes, scale, name })
    }
    make(own, GALACTIC_CENTRE, { x: A.mul(A.GAL_X, -1), y: A.GAL_Z, z: A.cross(A.mul(A.GAL_X, -1), A.GAL_Z) }, KPC, 'Milky Way')
    for (const [name, ra, dec, dist, size, seed] of NEIGHBOURS) {
      const r = random(seed * 991)
      const y = A.norm([r() - 0.5, r() * 0.7 + 0.25, r() - 0.5])
      const x = A.norm(A.cross(y, [0.3, 0.2, 1]))
      make(other, A.mul(A.equatorial(ra, dec), dist * KPC), { x, y, z: A.cross(x, y) }, size * KPC, name)
    }
    const pos = new Float32Array(DWARFS.length * 3)
    DWARFS.forEach(([ra, dec, d], i) => pos.set(A.mul(A.equatorial(ra, dec), d), i * 3))
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    g.setAttribute('aColor', new THREE.BufferAttribute(new Float32Array(DWARFS.length * 3).fill(0.3), 3))
    g.setAttribute('aSize', new THREE.BufferAttribute(new Float32Array(DWARFS.length).fill(2.4), 1))
    make(g, [0, 0, 0], { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] }, KPC, null)
  }

  update({ F, d, logd, pxPerUnit, scale, scene }) {
    const inside = A.smooth(16.85, 17.7, logd)
    const away = 1 - A.smooth(20.9, 22.1, logd)
    for (const it of this.items) {
      const own = it.name === 'Milky Way'
      const gain = (own ? inside : A.smooth(17.4, 18.3, logd)) * away
      it.gain = gain
      it.m.visible = gain > 0.004
      const c = A.mul(A.sub(it.centre, F), 1 / d)
      it.screen = c
      if (!it.m.visible) continue
      const k = it.scale / d
      const { x, y, z } = it.axes
      const u = it.m.material.uniforms
      u.uXf.value.set(x[0] * k, y[0] * k, z[0] * k, c[0], x[1] * k, y[1] * k, z[1] * k, c[1], x[2] * k, y[2] * k, z[2] * k, c[2], 0, 0, 0, 1)
      u.uPx.value = pxPerUnit * scale
      u.uGain.value = gain * (own ? A.lerp(1.0, 0.46, A.smooth(18, 18.9, logd)) * A.lerp(1, 0.5, A.smooth(20, 20.8, logd)) * (scene === 'pictures' ? 0.3 : 1) : 1.3)
      u.uMax.value = (own ? 300 : 90) * scale
    }
  }
}

/** The large-scale web of galaxies. Its texture is real physics; this layout is illustrative. */
export class Web {
  constructor(scene, light) {
    const r = random(2024)
    const R = 4.0e23
    const nodes = [[0, 0, 0]]
    while (nodes.length < 210) {
      const p = [r() * 2 - 1, r() * 2 - 1, r() * 2 - 1]
      if (A.len(p) < 1) nodes.push(p)
    }
    const edges = []
    nodes.forEach((p, i) => {
      const near = nodes.map((q, j) => [A.len(A.sub(p, q)), j]).sort((a, b) => a[0] - b[0]).slice(1, 5)
      for (const [l, j] of near) if (j > i || !near.length) edges.push([p, nodes[j], l])
    })
    const n = light ? 26000 : 74000
    const pos = new Float32Array(n * 3)
    const col = new Float32Array(n * 3)
    const size = new Float32Array(n)
    for (let i = 0; i < n; i++) {
      const [a, b, l] = edges[Math.floor(r() * edges.length)]
      const cluster = r() < 0.3
      const t = cluster ? (r() < 0.5 ? 0 : 1) : r()
      const sag = Math.sin(t * Math.PI) * l * 0.09
      const w = cluster ? 0.012 * (0.3 + Math.pow(r(), 2) * 2.4) : 0.006 + 0.014 * r()
      const p = [0, 1, 2].map((k) => (A.lerp(a[k], b[k], t) + sag * Math.sin(a[(k + 1) % 3] * 9 + k) + gaussian(r) * w) * R)
      pos.set(p.map((v) => v / 1e23), i * 3)
      const warm = cluster ? 1 : r() * 0.5
      const g = 0.32 + 0.4 * r()
      col.set([A.lerp(0.42, 1, warm) * g, A.lerp(0.55, 0.7, warm) * g, A.lerp(1, 0.42, warm) * g], i * 3)
      size[i] = cluster ? 0.02 + r() * 0.04 : 0.014 + r() * 0.02
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    g.setAttribute('aColor', new THREE.BufferAttribute(col, 3))
    g.setAttribute('aSize', new THREE.BufferAttribute(size, 1))
    this.points = new THREE.Points(g, dustMaterial(1.1, 26))
    this.points.frustumCulled = false
    this.points.renderOrder = -6
    scene.add(this.points)

    this.relic = new THREE.Mesh(new THREE.SphereGeometry(1, 96, 64), new THREE.ShaderMaterial({ ...relicShader, ...additive, uniforms: { uAlpha: { value: 0 } } }))
    this.relic.frustumCulled = false
    this.relic.renderOrder = -4
    scene.add(this.relic)
  }

  update({ F, d, logd, pxPerUnit, scale, scene }) {
    const gain = A.smooth(20.2, 21.8, logd)
    this.points.visible = gain > 0.004
    this.relic.visible = logd > 23.2
    if (!this.points.visible) return
    const k = 1e23 / d
    const c = A.mul(F, -1 / d)
    const u = this.points.material.uniforms
    u.uXf.value.set(k, 0, 0, c[0], 0, k, 0, c[1], 0, 0, k, c[2], 0, 0, 0, 1)
    u.uPx.value = pxPerUnit * scale
    u.uGain.value = gain * A.lerp(1.1, 0.62, A.smooth(22.5, 24, logd))
    u.uMax.value = 26 * scale
    this.relic.position.set(...c)
    this.relic.scale.setScalar(4.35e23 / d)
    this.relic.material.uniforms.uAlpha.value = A.smooth(23.45, 24.0, logd)
  }
}
