// The solar system: Sun, planets, moons, rings and orbits at their true sizes.
import * as THREE from 'three'
import * as A from './astro.js'
import { planetShader, earthShader, airShader, ringShader, sunShader, coronaShader } from './shaders.js'

const RIM = {
  mercury: [0.02, 0.018, 0.015, 3], venus: [0.75, 0.52, 0.24, 2.2], mars: [0.42, 0.18, 0.09, 3.2],
  jupiter: [0.22, 0.16, 0.1, 3], saturn: [0.24, 0.2, 0.12, 3], uranus: [0.2, 0.42, 0.46, 2.6],
  neptune: [0.12, 0.26, 0.7, 2.6], titan: [0.75, 0.42, 0.12, 2], pluto: [0.1, 0.12, 0.2, 4],
  triton: [0.06, 0.07, 0.08, 4],
}
const GAIN = { mercury: 1.7, moon: 1.9, venus: 1.35, mars: 1.55, jupiter: 1.35, saturn: 1.4, uranus: 1.25, neptune: 1.35, callisto: 1.8, titan: 1.3 }
const sphere = new THREE.SphereGeometry(1, 96, 64)
const fine = new THREE.SphereGeometry(1, 192, 128)
const plane = new THREE.PlaneGeometry(1, 1)
const v3 = (a) => new THREE.Vector3(a[0], a[1], a[2])
const m4 = new THREE.Matrix4()

function ringTexture(bands) {
  const n = 1024
  const data = new Uint8Array(n * 4)
  let seed = 7
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
  let slow = 0.5
  let quick = 0.5
  for (let i = 0; i < n; i++) {
    const r = 1 + (i / n) * 1.4
    slow = slow * 0.93 + rnd() * 0.07
    quick = quick * 0.45 + rnd() * 0.55
    let a = 0
    for (const [r0, r1, o] of bands) if (r >= r0 && r <= r1) a = o * (0.62 + 0.42 * quick + 0.5 * (slow - 0.35))
    const shade = 0.55 + 0.35 * quick + 0.25 * slow
    data.set([225 * shade, 200 * shade, 160 * shade, 255 * A.clamp(a)], i * 4)
  }
  const t = new THREE.DataTexture(data, n, 1, THREE.RGBAFormat)
  t.colorSpace = THREE.SRGBColorSpace
  t.magFilter = t.minFilter = THREE.LinearFilter
  t.needsUpdate = true
  return t
}

export class Bodies {
  constructor(scene, solar, loadTexture) {
    this.scene = scene
    this.list = []
    this.byId = {}
    this.loadTexture = loadTexture

    const sun = { id: 'sun', name: 'Sun', kind: 'sun', radius: solar.sun.radius, pole: solar.sun.pole, color: '#ffe2b0' }
    this.addSun(sun)
    for (const p of solar.planets) this.addPlanet({ ...p, kind: 'planet' }, solar.rings[p.id])
    for (const m of solar.moons) this.addPlanet({ ...m, kind: 'moon', color: '#cfcac0', pole: null })

    // One draw call for every body too small to show as a disc.
    const n = this.list.length
    this.beaconPos = new Float32Array(n * 3)
    this.beaconCol = new Float32Array(n * 4)
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(this.beaconPos, 3))
    g.setAttribute('aColor', new THREE.BufferAttribute(this.beaconCol, 4))
    this.beacons = new THREE.Points(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uScale: { value: 1 } },
      vertexShader: `attribute vec4 aColor; varying vec4 vC; uniform float uScale;
        void main(){vC=aColor; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.0); gl_PointSize=16.0*uScale;}`,
      fragmentShader: `varying vec4 vC; void main(){float r=length(gl_PointCoord-0.5)*2.0; if(r>1.0||vC.a<0.01) discard;
        float a=exp(-r*r*26.0)*1.5+pow(1.0-r,3.0)*0.35; gl_FragColor=vec4(mix(vC.rgb,vec3(1.0),exp(-r*r*40.0)*0.6)*a*vC.a,1.0);}`,
    }))
    this.beacons.frustumCulled = false
    this.beacons.renderOrder = 6
    scene.add(this.beacons)
  }

  addSun(b) {
    b.mesh = new THREE.Mesh(sphere, new THREE.ShaderMaterial({
      ...sunShader, uniforms: { map: { value: this.loadTexture('sun') }, uTime: { value: 0 }, uWhite: { value: 0 }, uTint: { value: new THREE.Color(1, 1, 1) } },
    }))
    b.corona = new THREE.Mesh(plane, new THREE.ShaderMaterial({
      ...coronaShader, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uTime: { value: 0 }, uDisc: { value: 0 }, uSize: { value: 1 }, uAlpha: { value: 1 }, uDetail: { value: 0 }, uColor: { value: new THREE.Color(1, 0.72, 0.38) } },
    }))
    b.corona.renderOrder = 4
    this.register(b, [b.mesh, b.corona])
  }

  addPlanet(b, rings) {
    const rim = RIM[b.id] || [0, 0, 0, 3]
    const earth = b.id === 'earth'
    b.textured = false
    b.parts = []
    const uniforms = {
      map: { value: null }, uSun: { value: new THREE.Vector3(1, 0, 0) }, uCenter: { value: new THREE.Vector3() },
      uPole: { value: new THREE.Vector3(0, 1, 0) }, uRadius: { value: 1 }, uRings: { value: 0 }, ringMap: { value: null },
      uRim: { value: new THREE.Vector3(...rim.slice(0, 3)) }, uRimPow: { value: rim[3] }, uGain: { value: GAIN[b.id] || 1.5 },
      uSoft: { value: RIM[b.id] ? 0.12 : 0.03 },
    }
    if (earth) Object.assign(uniforms, { uNight: { value: null }, uClouds: { value: null }, uWater: { value: null }, uDrift: { value: 0 }, uCity: { value: 1 } })
    b.mesh = new THREE.Mesh(earth ? fine : sphere, new THREE.ShaderMaterial({ ...(earth ? earthShader : planetShader), uniforms }))
    b.parts.push(b.mesh)

    const air = { earth: [1.045, [0.18, 0.45, 1.0], [1.0, 0.36, 0.1], 1.25], venus: [1.03, [0.9, 0.7, 0.4], [1, 0.5, 0.2], 0.9], mars: [1.025, [0.7, 0.4, 0.25], [0.35, 0.5, 0.9], 0.5], titan: [1.09, [0.8, 0.5, 0.2], [0.9, 0.4, 0.1], 0.8], neptune: [1.02, [0.2, 0.4, 1], [0.3, 0.4, 0.9], 0.55], uranus: [1.02, [0.4, 0.75, 0.8], [0.5, 0.6, 0.7], 0.5], pluto: [1.05, [0.2, 0.35, 0.8], [0.3, 0.4, 0.9], 0.3] }[b.id]
    if (air) {
      b.airTop = air[0]
      b.air = new THREE.Mesh(earth ? fine : sphere, new THREE.ShaderMaterial({
        ...airShader, transparent: true, depthWrite: false, side: THREE.BackSide, blending: THREE.AdditiveBlending,
        uniforms: { uSun: uniforms.uSun, uCenter: uniforms.uCenter, uRadius: uniforms.uRadius, uTop: { value: 1 }, uDay: { value: v3(air[1]) }, uDusk: { value: v3(air[2]) }, uPower: { value: air[3] } },
      }))
      b.air.renderOrder = 3
      b.parts.push(b.air)
    }
    if (rings) {
      const tex = ringTexture(rings)
      if (b.id === 'saturn') uniforms.uRings.value = 1
      uniforms.ringMap.value = tex
      b.ring = new THREE.Mesh(new THREE.RingGeometry(1.1, 2.3, 256, 1), new THREE.ShaderMaterial({
        ...ringShader, transparent: true, depthWrite: false, side: THREE.DoubleSide,
        uniforms: { ringMap: uniforms.ringMap, uSun: uniforms.uSun, uCenter: uniforms.uCenter, uPole: uniforms.uPole, uRadius: uniforms.uRadius, uAlpha: { value: 1 } },
      }))
      b.ring.renderOrder = 2
      b.parts.push(b.ring)
    }

    const pts = b.kind === 'planet' ? 420 : 160
    const g = new THREE.BufferGeometry()
    b.orbitPos = new Float32Array(pts * 3)
    b.orbitCol = new Float32Array(pts * 3)
    b.orbitPts = pts
    g.setAttribute('position', new THREE.BufferAttribute(b.orbitPos, 3))
    g.setAttribute('color', new THREE.BufferAttribute(b.orbitCol, 3))
    b.orbitLine = new THREE.Line(g, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }))
    b.orbitLine.frustumCulled = false
    b.orbitLine.renderOrder = 1
    this.scene.add(b.orbitLine)
    this.register(b, b.parts)
  }

  register(b, parts) {
    b.tint = new THREE.Color(b.color)
    for (const p of parts) { p.frustumCulled = false; p.visible = false; this.scene.add(p) }
    b.partsAll = parts
    this.list.push(b)
    this.byId[b.id] = b
  }

  /** Work out where everything is at a moment, in km from the Sun. */
  place(ms) {
    const d = A.daysSinceJ2000(ms)
    this.days = d
    for (const b of this.list) {
      if (b.kind === 'sun') {
        b.pos = [0, 0, 0]
        b.axes = A.bodyAxes(b.pole, d)
      } else if (b.kind === 'planet') {
        b.orbit = A.planetOrbit(b, d)
        b.pos = A.orbitPoint(b.orbit, b.orbit.E)
        b.axes = A.bodyAxes(b.pole, d)
      }
    }
    for (const b of this.list) {
      if (b.kind !== 'moon') continue
      const p = this.byId[b.parent]
      if (b.id === 'moon') b.rel = A.moonPosition(d)
      else {
        // Period and distance are real. The starting angle is not tracked.
        const w = (d / b.period) * Math.PI * 2 + b.a
        b.rel = A.add(A.mul(p.axes.pX || (p.axes.pX = perp(p.axes.y)), b.a * Math.cos(w)), A.mul(p.axes.pZ || (p.axes.pZ = A.cross(p.axes.y, perp(p.axes.y))), b.a * Math.sin(w)))
      }
      b.pos = A.add(p.pos, b.rel)
      // Tidally locked: longitude zero always faces the planet.
      const x = A.norm(A.mul(b.rel, -1))
      const y0 = b.id === 'moon' ? [0, 1, 0] : p.axes.y
      const z = A.norm(A.cross(x, y0))
      b.axes = { x, y: A.cross(z, x), z }
    }
  }

  textures(b) {
    if (b.textured) return
    b.textured = true
    const u = b.mesh.material.uniforms
    if (b.id === 'earth') {
      u.map.value = this.loadTexture('earth_day')
      u.uNight.value = this.loadTexture('earth_night', false)
      u.uClouds.value = this.loadTexture('earth_clouds', false)
      u.uWater.value = this.loadTexture('earth_water', false)
    } else u.map.value = this.loadTexture(b.id)
  }

  update(view) {
    const { F, d, camDir, pxPerUnit, time, exo } = view
    const logd = Math.log10(d)
    const cam = camDir
    const fadeAll = 1 - A.smooth(13.6, 15.2, logd)
    this.list.forEach((b, i) => {
      let rel = A.mul(A.sub(b.pos, F), 1 / d)
      const toCam = A.sub(rel, cam)
      const D = A.len(toCam)
      let k = 1
      if (D > 500) {
        // Pull distant bodies in along the line of sight. Same direction, same apparent size.
        k = 500 / D
        rel = A.add(cam, A.mul(toCam, k))
      }
      const R = (b.radius / d) * k
      const px = (b.radius / d / D) * pxPerUnit
      b.screen = rel
      b.px = px
      b.camDist = D * d
      const show = px > 0.35 && !(exo && b.kind !== 'sun')
      for (const p of b.partsAll) p.visible = show
      const beacon = b.kind === 'sun' ? 0 : (1 - A.smooth(1.2, 5, px)) * fadeAll * (b.kind === 'moon' ? A.smooth(2.5, 9, (Math.abs(b.a) / d / D) * pxPerUnit * 0.05) : 1)
      this.beaconPos.set(rel, i * 3)
      this.beaconCol.set([b.tint.r, b.tint.g, b.tint.b, exo ? 0 : beacon], i * 4)
      b.beacon = beacon

      if (b.kind === 'sun') {
        const u = b.corona.material.uniforms
        u.uTime.value = b.mesh.material.uniforms.uTime.value = time
        b.mesh.material.uniforms.uWhite.value = 1 - A.smooth(30, 110, px)
        b.corona.visible = logd < 16.4 && !exo
        b.corona.position.set(...rel)
        const minPx = A.lerp(A.lerp(330, 150, A.smooth(4, 7, logd)), 26, A.smooth(9.5, 14, logd))
        const size = Math.max(R * 9, ((minPx * D * k) / pxPerUnit) * 2)
        u.uSize.value = size
        u.uDisc.value = Math.min(0.9, (2 * R) / size)
        u.uDetail.value = A.smooth(2, 30, px)
        u.uAlpha.value = (1 - A.smooth(15.2, 16.4, logd)) * A.lerp(1, 0.5, A.smooth(40, 300, px))
        // Depth-test the glow against planets, but never clip it with the Sun's own disc.
        const n = A.norm(A.sub(cam, rel))
        b.corona.position.add(v3(A.mul(n, R * 1.02 * (1 - A.smooth(5, 16, px)))))
      }
      if (!show) return
      if (px > 1.2 && b.kind !== 'sun') this.textures(b)
      const { x, y, z } = b.axes
      m4.set(x[0] * R, y[0] * R, z[0] * R, rel[0], x[1] * R, y[1] * R, z[1] * R, rel[1], x[2] * R, y[2] * R, z[2] * R, rel[2], 0, 0, 0, 1)
      b.mesh.matrixAutoUpdate = false
      b.mesh.matrix.copy(m4)
      if (b.kind === 'sun') return
      const u = b.mesh.material.uniforms
      u.uSun.value.set(...A.norm(A.mul(b.pos, -1)))
      u.uCenter.value.set(...rel)
      u.uRadius.value = R
      u.uPole.value.set(...y)
      if (b.id === 'earth') {
        u.uDrift.value = -((this.days * 0.012) % 1)
        u.uCity.value = 1
      }
      if (b.air) {
        b.air.matrixAutoUpdate = false
        b.air.matrix.copy(m4).multiply(new THREE.Matrix4().makeScale(b.airTop, b.airTop, b.airTop))
        b.air.material.uniforms.uTop.value = R * b.airTop
        b.air.visible = px > 6
      }
      if (b.ring) {
        b.ring.matrixAutoUpdate = false
        b.ring.matrix.copy(m4).multiply(new THREE.Matrix4().makeRotationX(-Math.PI / 2))
        b.ring.material.uniforms.uAlpha.value = A.smooth(3, 12, px)
      }
    })
    this.beacons.geometry.attributes.position.needsUpdate = true
    this.beacons.geometry.attributes.aColor.needsUpdate = true
    this.orbits(view, exo)
  }

  orbits({ F, d, camDir }, exo) {
    for (const b of this.list) {
      if (b.kind === 'sun') continue
      const a = b.kind === 'planet' ? b.orbit.a : b.a
      const ratio = Math.log10(d / a)
      let alpha = A.smooth(-2.2, -0.7, ratio) * (1 - A.smooth(1.1, 1.9, ratio))
      if (b.kind === 'moon') alpha = A.smooth(-1.3, -0.4, ratio) * (1 - A.smooth(0.7, 1.4, ratio)) * 0.8
      if (exo) alpha = 0
      b.orbitLine.visible = alpha > 0.01
      if (!b.orbitLine.visible) continue
      const n = b.orbitPts
      const parent = b.kind === 'moon' ? this.byId[b.parent] : null
      const lunar = b.id === 'moon'
      for (let i = 0; i < n; i++) {
        // Pack vertices close to the body so its orbit stays smooth when seen from nearby.
        const s = (i / (n - 1)) * 2 - 1
        const off = Math.PI * (0.12 * s + 0.88 * s * s * s)
        let p
        if (b.kind === 'planet') p = A.orbitPoint(b.orbit, b.orbit.E + off)
        else if (lunar) p = A.add(parent.pos, this.moonAt(off))
        else {
          const w = (this.days / b.period) * Math.PI * 2 + b.a + off * Math.sign(b.period)
          p = A.add(parent.pos, A.add(A.mul(parent.axes.pX, b.a * Math.cos(w)), A.mul(parent.axes.pZ, b.a * Math.sin(w))))
        }
        const r = A.mul(A.sub(p, F), 1 / d)
        b.orbitPos.set(r, i * 3)
        // Brighter just behind the planet, like a wake, and dim across the far side.
        const wake = s < 0 ? Math.pow(1 + s, 1.6) : Math.pow(1 - s, 7)
        const near = A.smooth(0.004, 0.25, A.len(A.sub(r, camDir)))
        const c = alpha * near * (0.13 + 0.6 * wake)
        b.orbitCol.set([b.tint.r * c, b.tint.g * c, b.tint.b * c], i * 3)
      }
      b.orbitLine.geometry.attributes.position.needsUpdate = true
      b.orbitLine.geometry.attributes.color.needsUpdate = true
    }
  }

  moonAt(off) {
    // The Moon's path over the surrounding month, resampled once per simulated hour.
    const key = Math.round(this.days * 24)
    if (this.moonKey !== key) {
      this.moonKey = key
      this.moonPath = []
      for (let i = 0; i <= 120; i++) this.moonPath.push(A.moonPosition(this.days + ((i / 120) * 2 - 1) * 13.66))
      this.moonPath[60] = this.byId.moon.rel
    }
    const f = A.clamp((off / Math.PI + 1) / 2) * 120
    const i = Math.min(119, Math.floor(f))
    const p = this.moonPath[i]
    const q = this.moonPath[i + 1]
    return [0, 1, 2].map((j) => A.lerp(p[j], q[j], f - i))
  }
}

export function perp(n) {
  const h = Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]
  return A.norm(A.cross(h, n))
}
