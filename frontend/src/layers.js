// Live data drawn into the scene: Earth events, the ISS, asteroids, exoplanets.
import * as THREE from 'three'
import { twoline2satrec, propagate } from 'satellite.js'
import * as A from './astro.js'
import { coronaShader, NOISE } from './shaders.js'
import { perp } from './bodies.js'

const additive = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }
const hash = (s) => {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619)
  return ((h >>> 0) % 100000) / 100000
}

/** Round markers with a crisp centre and a ring that breathes outward. */
class Markers {
  constructor(scene, max) {
    this.max = max
    const g = new THREE.BufferGeometry()
    this.pos = new Float32Array(max * 3)
    this.col = new Float32Array(max * 4)
    this.size = new Float32Array(max * 2)
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3))
    g.setAttribute('aColor', new THREE.BufferAttribute(this.col, 4))
    g.setAttribute('aSize', new THREE.BufferAttribute(this.size, 2))
    this.points = new THREE.Points(g, new THREE.ShaderMaterial({
      // Premultiplied: the core covers what is behind it, the halo only adds light.
      transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      uniforms: { uScale: { value: 1 }, uTime: { value: 0 } },
      vertexShader: `attribute vec4 aColor; attribute vec2 aSize; varying vec4 vC; varying float vP; uniform float uScale;
        void main(){vC=vec4(pow(aColor.rgb,vec3(1.0/2.2)),aColor.a); vP=aSize.y; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.0); gl_PointSize=aSize.x*uScale; if(aColor.a<0.01) gl_Position=vec4(2.0,2.0,2.0,1.0);}`,
      fragmentShader: `varying vec4 vC; varying float vP; uniform float uTime;
        void main(){float r=length(gl_PointCoord-0.5)*2.0; if(r>1.0) discard;
          float core=1.0-smoothstep(0.20,0.27,r); float halo=pow(1.0-r,2.5)*0.5;
          float t=fract(uTime*0.35+vP); float ring=(1.0-smoothstep(0.0,0.07,abs(r-mix(0.25,0.95,t))))*(1.0-t)*step(0.0,vP);
          float edge=1.0-smoothstep(0.30,0.40,r);
          gl_FragColor=vec4((mix(vC.rgb,vec3(1.0),0.12)*core+vC.rgb*(halo*(1.0-core)+ring*0.9))*vC.a,edge*0.75*vC.a);}`,
    }))
    this.points.frustumCulled = false
    this.points.renderOrder = 7
    scene.add(this.points)
  }
  begin() { this.n = 0 }
  put(p, color, alpha, size, phase = -1) {
    if (this.n >= this.max || alpha < 0.01) return
    const i = this.n++
    this.pos.set(p, i * 3)
    this.col.set([color.r, color.g, color.b, alpha], i * 4)
    this.size.set([size, phase], i * 2)
  }
  end(scale, time) {
    const g = this.points.geometry
    g.setDrawRange(0, this.n)
    this.points.visible = this.n > 0
    this.points.material.uniforms.uScale.value = scale
    this.points.material.uniforms.uTime.value = time
    for (const k of ['position', 'aColor', 'aSize']) g.attributes[k].needsUpdate = true
  }
}

class Strokes {
  constructor(scene, max) {
    this.pos = new Float32Array(max * 6)
    this.col = new Float32Array(max * 6)
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3))
    g.setAttribute('color', new THREE.BufferAttribute(this.col, 3))
    this.mesh = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ ...additive, vertexColors: true }))
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = 5
    this.max = max
    scene.add(this.mesh)
  }
  begin() { this.n = 0 }
  line(a, b, ca, cb = ca) {
    if (this.n >= this.max) return
    this.pos.set(a, this.n * 6)
    this.pos.set(b, this.n * 6 + 3)
    this.col.set(ca, this.n * 6)
    this.col.set(cb, this.n * 6 + 3)
    this.n++
  }
  end() {
    this.mesh.visible = this.n > 0
    this.mesh.geometry.setDrawRange(0, this.n * 2)
    this.mesh.geometry.attributes.position.needsUpdate = true
    this.mesh.geometry.attributes.color.needsUpdate = true
  }
}

const tone = (c, a) => [c.r * a, c.g * a, c.b * a]

export class Layers {
  constructor(scene) {
    this.scene = scene
    this.markers = new Markers(scene, 1500)
    this.strokes = new Strokes(scene, 6000)
    this.mix = { earth: 0, asteroids: 0, exo: 0 }
    this.events = []
    this.neos = []
    this.white = new THREE.Color('#fff4e2')
    this.sun = new THREE.Color('#ffc46b')
  }

  setEarth(data) {
    if (data.events) this.events = data.events.map((e) => ({ ...e, color: new THREE.Color(e.color), phase: hash(e.id) }))
    this.selectedEvent = data.selected || null
    this.satrec = null
    if (data.tle) {
      try { this.satrec = twoline2satrec(data.tle[0], data.tle[1]) } catch { /* no station then */ }
    }
  }

  setAsteroids(data) {
    if (data.neos) {
      this.neos = data.neos.map((n) => {
        // The catalogue gives distance, speed and time. The direction is chosen from the name.
        const a = hash(n.name) * Math.PI * 2
        const tilt = (hash(n.name + 'z') - 0.5) * 1.5
        const u = A.norm([Math.cos(a), Math.sin(tilt) * 0.8, Math.sin(a)])
        const s1 = perp(u)
        const s2 = A.cross(u, s1)
        const b = (hash(n.name + 'v') - 0.5) * 1.3 + (hash(n.name + 's') > 0.5 ? Math.PI : 0)
        return { ...n, u, w: A.add(A.mul(s1, Math.cos(b)), A.mul(s2, Math.sin(b))) }
      })
    }
    this.selectedNeo = data.selected || null
  }

  setExo(data) {
    if (data.hosts) {
      const { x, year, teff } = data.hosts
      const n = year.length
      const pos = new Float32Array(n * 3)
      const col = new Float32Array(n * 3)
      this.hosts = []
      for (let i = 0; i < n; i++) {
        const p = A.mul(A.equatorial(x[i * 3], x[i * 3 + 1]), x[i * 3 + 2])
        pos.set(p, i * 3)
        const c = A.blackbody(teff[i] || 5000)
        const top = Math.max(...c)
        col.set(c.map((v) => v / top), i * 3)
      }
      this.hostPos = pos
      this.hostNames = data.hosts.name
      this.hostYear = year
      const g = new THREE.BufferGeometry()
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
      g.setAttribute('aColor', new THREE.BufferAttribute(col, 3))
      g.setAttribute('aYear', new THREE.BufferAttribute(new Float32Array(year), 1))
      if (this.hostPoints) {
        this.scene.remove(this.hostPoints)
        this.hostPoints.geometry.dispose()
      }
      this.hostPoints = new THREE.Points(g, new THREE.ShaderMaterial({
        ...additive, uniforms: { uCam: { value: new THREE.Vector3() }, uYear: { value: 1990 }, uAlpha: { value: 0 }, uScale: { value: 1 } },
        vertexShader: `attribute vec3 aColor; attribute float aYear; uniform vec3 uCam; uniform float uYear,uAlpha,uScale; varying vec3 vC;
          void main(){vec3 r=position-uCam; float L=length(r); float age=uYear-aYear; float on=smoothstep(-0.05,0.25,age); float fresh=exp(-max(age,0.0)*1.1)*on;
            vC=mix(aColor,vec3(1.0),fresh*0.6)*(1.25+2.4*fresh)*on*uAlpha;
            gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*(r/L)*880.0,1.0); gl_PointSize=(clamp(5200.0/L,3.4,9.0)+fresh*11.0)*uScale;
            if(on*uAlpha<0.004) gl_Position=vec4(2.0,2.0,2.0,1.0);}`,
        fragmentShader: `varying vec3 vC; void main(){float r=length(gl_PointCoord-0.5)*2.0; if(r>1.0) discard; float a=1.0-r; gl_FragColor=vec4(vC*(a*a+exp(-r*r*18.0)),1.0);}`,
      }))
      this.hostPoints.frustumCulled = false
      this.hostPoints.renderOrder = -3
      this.scene.add(this.hostPoints)
      this.year = this.year ?? 1990
    }
    if (data.year) this.yearGoal = data.year
    if ('system' in data) this.setSystem(data.system)
  }

  setSystem(s) {
    if (s && this.system && s.name === this.system.name) return
    if (this.sysGroup) {
      this.scene.remove(this.sysGroup)
      this.sysGroup.traverse((o) => { o.geometry?.dispose(); o.material?.dispose() })
    }
    this.system = s || null
    this.sysGroup = null
    if (!s) return
    s.pos = A.mul(A.equatorial(s.ra, s.dec), s.dist * A.PC)
    // Face the orbits toward us at a gentle angle, whatever part of the sky the star is in.
    s.up = A.norm([0.18, 1, 0.1])
    s.ex = perp(s.up)
    s.ez = A.cross(s.up, s.ex)
    const g = new THREE.Group()
    const c = A.blackbody(s.teff || 5000)
    const top = Math.max(...c)
    const tint = new THREE.Color(...c.map((v) => v / top))
    s.tint = tint
    const star = new THREE.Mesh(new THREE.SphereGeometry(1, 64, 48), new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uTint: { value: tint } },
      vertexShader: `varying vec3 vL,vN,vW; void main(){vL=position;vN=normalize(mat3(modelMatrix)*normal);vec4 w=modelMatrix*vec4(position,1.0);vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`,
      fragmentShader: `uniform float uTime; uniform vec3 uTint; varying vec3 vL,vN,vW; ${NOISE}
        void main(){float mu=max(dot(normalize(vN),normalize(cameraPosition-vW)),0.0); float g=fbm(vL*7.0+uTime*0.06);
          gl_FragColor=vec4(mix(uTint,vec3(1.0),0.35+0.3*mu)*(0.85+0.4*g)*mix(0.5,1.25,mu),1.0);
          #include <colorspace_fragment>
        }`,
    }))
    const glow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({
      ...coronaShader, ...additive, uniforms: { uTime: { value: 0 }, uDisc: { value: 0.12 }, uSize: { value: 1 }, uAlpha: { value: 1 }, uDetail: { value: 1 }, uColor: { value: tint } },
    }))
    glow.renderOrder = 4
    g.add(star, glow)
    if (s.hz) {
      const ring = new THREE.RingGeometry(s.hz[0], s.hz[1], 160, 1)
      ring.applyMatrix4(new THREE.Matrix4().makeBasis(new THREE.Vector3(...s.ex), new THREE.Vector3(...s.ez), new THREE.Vector3(...s.up)))
      s.band = new THREE.Mesh(ring, new THREE.ShaderMaterial({
        ...additive, side: THREE.DoubleSide, uniforms: { uAlpha: { value: 0 }, uEdge: { value: new THREE.Vector2(...s.hz) } },
        vertexShader: 'varying float vR; void main(){vR=length(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
        fragmentShader: `uniform float uAlpha; uniform vec2 uEdge; varying float vR;
          void main(){float t=(vR-uEdge.x)/(uEdge.y-uEdge.x); gl_FragColor=vec4(vec3(0.22,0.72,0.46)*uAlpha*(0.55+0.45*sin(t*3.14159)),1.0);}`,
      }))
      s.band.renderOrder = 2
      g.add(s.band)
    }
    s.planets.forEach((p) => {
      p.mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), new THREE.ShaderMaterial({
        uniforms: { uSun: { value: new THREE.Vector3() }, uA: { value: new THREE.Color(p.colors[0]) }, uB: { value: new THREE.Color(p.colors[1]) }, uBands: { value: p.bands }, uSeed: { value: hash(p.name) * 40 } },
        vertexShader: `varying vec3 vL,vN,vW; void main(){vL=position;vN=normalize(mat3(modelMatrix)*normal);vec4 w=modelMatrix*vec4(position,1.0);vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`,
        fragmentShader: `uniform vec3 uSun,uA,uB; uniform float uBands,uSeed; varying vec3 vL,vN,vW; ${NOISE}
          void main(){vec3 N=normalize(vN); float nl=dot(N,uSun); vec3 q=vL*mix(vec3(2.2),vec3(0.7,uBands,0.7),step(1.0,uBands))+uSeed;
            float n=fbm(q+0.5*fbm(q*1.7)); vec3 c=mix(uA,uB,smoothstep(-0.45,0.45,n));
            float f=pow(1.0-max(dot(N,normalize(cameraPosition-vW)),0.0),3.0);
            gl_FragColor=vec4(c*(max(nl,0.0)*1.3+0.02)+uB*f*smoothstep(-0.2,0.5,nl)*0.7,1.0);
            #include <colorspace_fragment>
          }`,
      }))
      g.add(p.mesh)
    })
    g.traverse((o) => { o.frustumCulled = false })
    Object.assign(s, { star, glow })
    this.sysGroup = g
    this.scene.add(g)
  }

  update(view, bodies, labels) {
    const { dt, time, scale, d, F, logd, camKm, scene } = view
    for (const k of Object.keys(this.mix)) {
      const goal = k === scene ? 1 : 0
      this.mix[k] += (goal - this.mix[k]) * Math.min(1, dt * (goal ? 1.6 : 4))
    }
    this.markers.begin()
    this.strokes.begin()
    if (this.mix.earth > 0.01) this.drawEarth(view, bodies.byId.earth, labels)
    if (this.mix.asteroids > 0.01) this.drawAsteroids(view, bodies, labels)
    this.drawExo(view, labels, { dt, time, scale, d, F, logd, camKm })
    this.markers.end(scale, time)
    this.strokes.end()
  }

  drawEarth({ d, camDir, F, now }, earth, labels) {
    const a = this.mix.earth * (1 - A.smooth(5.2, 5.9, Math.log10(d)))
    if (a < 0.01) return
    const origin = A.mul(A.sub(earth.pos, F), 1 / d)
    const R = earth.radius / d
    this.eventHits = []
    for (const e of this.events) {
      const n = A.norm(surface(earth.axes, e.lat, e.lon))
      const p = A.add(origin, A.mul(n, R * 1.004))
      const facing = A.dot(n, A.norm(A.sub(camDir, p)))
      const vis = a * A.smooth(0.02, 0.22, facing)
      if (vis < 0.02) continue
      const on = e.id === this.selectedEvent
      this.markers.put(p, e.color, vis, on ? 54 : 30, e.phase)
      const hit = { kind: 'event', id: e.id, name: e.title, p, vis }
      this.eventHits.push(hit)
      if (on) labels.put(`e:${e.id}`, e.title, A.add(origin, A.mul(n, R * 1.03)), vis, 'key', 9)
    }
    if (this.satrec) {
      const ring = []
      for (let i = 0; i <= 90; i++) {
        const p = this.station(now + ((i - 45) / 90) * 92.9 * 60000)
        if (p) ring.push(A.add(origin, A.mul(p, 1 / d)))
      }
      const c = this.white
      for (let i = 1; i < ring.length; i++) {
        const w = i <= 45 ? Math.pow(i / 45, 2.2) : 0.12
        if (hidden(ring[i], camDir, origin, R)) continue
        this.strokes.line(ring[i - 1], ring[i], tone(c, a * w * 0.7))
      }
      const here = this.station(now)
      if (here) {
        const p = A.add(origin, A.mul(here, 1 / d))
        if (!hidden(p, camDir, origin, R)) {
          this.markers.put(p, this.sun, a, 30, 0.2)
          labels.put('iss', 'Space station', p, a, 'key', 8)
        }
      }
    }
  }

  station(ms) {
    const r = propagate(this.satrec, new Date(ms))
    const q = r && r.position
    if (!q || Number.isNaN(q.x)) return null
    const l = Math.hypot(q.x, q.y, q.z)
    return A.mul(A.equatorial(Math.atan2(q.y, q.x) * 57.29577951, Math.asin(q.z / l) * 57.29577951), l)
  }

  drawAsteroids({ d, F, camDir, time, now, still }, bodies, labels) {
    const earth = bodies.byId.earth
    const a = this.mix.asteroids
    const origin = A.mul(A.sub(earth.pos, F), 1 / d)
    const LD = 384400
    const grey = new THREE.Color('#8f9bb0')
    for (const [n, name] of [[1, 'Moon distance'], [5, '5 Moon distances'], [10, '10'], [20, '20 Moon distances']]) {
      const r = (n * LD) / d
      const vis = a * A.smooth(0.03, 0.12, r) * (1 - A.smooth(2.2, 4, r))
      if (vis < 0.02) continue
      for (let i = 0; i < 128; i++) {
        const t0 = (i / 128) * 6.2831853
        const t1 = ((i + 1) / 128) * 6.2831853
        this.strokes.line(
          A.add(origin, [Math.cos(t0) * r, 0, Math.sin(t0) * r]),
          A.add(origin, [Math.cos(t1) * r, 0, Math.sin(t1) * r]), tone(grey, vis * (n === 1 ? 0.5 : 0.24)))
      }
      if (n !== 10) labels.put(`ld${n}`, name, A.add(origin, [Math.cos(0.9) * r, 0, Math.sin(0.9) * r]), vis * 0.8, 'dim', 2)
    }
    // Loop through the period shown, so every pass happens while you watch.
    if (!this.neos.length) return
    const times = this.neos.map((n) => n.t)
    const t0 = Math.min(...times) - 1.5 * 86400000
    const t1 = Math.max(...times) + 1.5 * 86400000
    this.clock = still ? now : t0 + ((((time - (this.clock0 ??= time)) / 48) % 1) * (t1 - t0))
    this.neoHits = []
    for (const n of this.neos) {
      const on = n.name === this.selectedNeo
      const t = on ? n.t + Math.sin(time * 0.5) * Math.min(0.35 * 86400000, (0.85 * n.km / n.v) * 1000) : this.clock
      const at = (ms) => A.add(origin, A.mul(A.add(A.mul(n.u, n.km), A.mul(n.w, n.v * ((ms - n.t) / 1000))), 1 / d))
      const p = at(t)
      const near = A.len(A.sub(p, origin))
      const vis = a * (1 - A.smooth(2.4, 5, near)) * (this.selectedNeo && !on ? 0.3 : 1)
      if (vis < 0.02) continue
      const c = new THREE.Color(n.color)
      const span = 1.6 * 86400000
      for (let i = 0; i < 14; i++) {
        const f = 1 - i / 14
        this.strokes.line(at(t - (span * i) / 14), at(t - (span * (i + 1)) / 14), tone(c, vis * f * f * 0.75), tone(c, vis * Math.pow(f - 1 / 14, 2) * 0.75))
      }
      if (on) {
        for (let i = 0; i < 30; i++) if (i % 2) this.strokes.line(at(n.t + (i - 15) * 0.4 * 86400000), at(n.t + (i - 14) * 0.4 * 86400000), tone(c, 0.3 * vis))
        const best = at(n.t)
        this.strokes.line(origin, best, tone(this.white, 0.7 * vis), tone(this.white, 0.7 * vis))
      }
      if (on) labels.put('gap', `${n.km.toLocaleString('en')} km`, A.mul(A.add(origin, at(n.t)), 0.5), vis * 0.9, '', 7)
      this.markers.put(p, c, vis, A.clamp(12 + n.size * 0.09, 13, 44) * (on ? 1.5 : 1), on ? 0 : -1)
      this.neoHits.push({ kind: 'neo', id: n.name, name: n.name, p, vis })
      const close = Math.abs(t - n.t) < 0.8 * 86400000 && n.km < 6 * LD
      if (on || close) labels.put(`n:${n.name}`, n.name, p, vis, on ? 'key' : '', on ? 9 : 4)
    }
  }

  drawExo({ camDir }, labels, { dt, time, scale, d, F, logd, camKm }) {
    const a = this.mix.exo
    if (this.hostPoints) {
      const u = this.hostPoints.material.uniforms
      const goal = this.yearGoal ?? 2030
      const gap = goal - this.year
      this.year += Math.sign(gap) * Math.min(Math.abs(gap), dt * Math.max(2.2, Math.abs(gap) * 0.55))
      if (a < 0.02) this.year = 1990
      u.uYear.value = this.year
      u.uScale.value = scale
      u.uAlpha.value = a * A.smooth(13.9, 15.6, logd) * (1 - A.smooth(17.6, 18.4, logd))
      u.uCam.value.set(...A.mul(camKm, 1 / A.PC))
      this.hostPoints.visible = u.uAlpha.value > 0.004
    }
    const s = this.system
    if (!s) return
    const c = A.mul(A.sub(s.pos, F), 1 / d)
    const outer = Math.max(...s.planets.map((p) => p.a), 0.02) * A.AU
    const vis = a * (1 - A.smooth(1.6, 3.2, Math.log10(d / outer)))
    this.sysGroup.visible = vis > 0.01
    if (a > 0.05 && vis < 0.6) labels.put('sys', s.name, c, a * (1 - vis), 'key', 9)
    if (!this.sysGroup.visible) return
    // Orbits are to scale with each other. Star and planets are enlarged to be visible.
    const inner = Math.min(...s.planets.map((p) => p.a)) * A.AU
    const starR = Math.min(Math.max((s.radius || 1) * 695700, outer * 0.028), inner * 0.42) / d
    s.star.position.set(...c)
    s.star.scale.setScalar(starR * Math.min(1, vis + 0.2))
    s.star.material.uniforms.uTime.value = time
    s.glow.position.set(...A.add(c, A.mul(A.norm(A.sub(camDir, c)), starR * 1.05)))
    const gu = s.glow.material.uniforms
    gu.uTime.value = time
    gu.uSize.value = Math.max(starR * 11, 0.28)
    gu.uDisc.value = Math.min(0.9, (2 * starR) / gu.uSize.value)
    gu.uAlpha.value = vis * 0.9
    const at = (r, w) => A.add(c, A.add(A.mul(s.ex, Math.cos(w) * r), A.mul(s.ez, Math.sin(w) * r)))
    if (s.hz) {
      const green = new THREE.Color('#5fbf8a')
      s.band.position.set(...c)
      s.band.scale.setScalar(A.AU / d)
      s.band.material.uniforms.uAlpha.value = vis * 0.2
      for (const edge of s.hz) {
        const r = (edge * A.AU) / d
        for (let i = 0; i < 110; i += 2) this.strokes.line(at(r, (i / 110) * 6.28318), at(r, ((i + 1) / 110) * 6.28318), tone(green, vis * 0.4))
      }
      // Label the point of the band that is nearest the viewer.
      const toCam = A.sub(camDir, c)
      labels.put('hz', 'Liquid water possible', at((s.hz[1] * A.AU) / d, Math.atan2(A.dot(toCam, s.ez), A.dot(toCam, s.ex))), vis * 0.9, 'green', 5)
    }
    const fastest = Math.min(...s.planets.map((p) => p.period || 365))
    s.planets.forEach((p, i) => {
      const r = (p.a * A.AU) / d
      // The innermost planet laps in nine seconds and the rest keep their true rhythm.
      const w = -((time / 9) * (fastest / (p.period || 365)) + hash(p.name)) * 6.2831853
      const q = at(r, w)
      for (let j = 0; j < 120; j++) {
        const f = 1 - j / 120
        this.strokes.line(at(r, w + (j / 120) * 6.28318), at(r, w + ((j + 1) / 120) * 6.28318), tone(this.white, vis * (0.1 + 0.5 * f * f * f)))
      }
      const gap = Math.min(...s.planets.filter((o) => o !== p).map((o) => Math.abs(o.a - p.a)), p.a) * A.AU
      const size = Math.min(0.006 + 0.0052 * Math.pow(p.radius || 1.5, 0.62), (gap / d) * 0.46)
      p.mesh.position.set(...q)
      p.mesh.scale.setScalar(size * vis)
      p.mesh.rotation.y = time * 0.2
      p.mesh.material.uniforms.uSun.value.set(...A.norm(A.sub(c, q)))
      labels.put(`x${i}`, p.label, A.add(q, [0, size * 1.2, 0]), vis, '', 6)
    })
  }
}

function hidden(p, cam, centre, R) {
  const v = A.sub(p, cam)
  const L = A.sub(centre, cam)
  const l = A.len(v)
  const D = A.mul(v, 1 / l)
  const t = A.dot(L, D)
  return t > 0 && t < l && A.len(A.sub(A.mul(D, t), L)) < R
}

const surface = A.surfacePoint
