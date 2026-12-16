// 04 LEGO STYLE. A toy studio: a studded baseplate on a table, a warm gradient wall, brick towers fading into fog,
// and expressive minifigures lit by a warm key, a cool fill and a rim light. Everything is glossy ABS plastic.
//
// Per beat in story.json (all optional):
//   "emotion": "confident" | "angry" | "tense" | "calm"   (also: seguridad, rabia, tension, calma)  -> the hero figure
//   "emotion2": same list                                                                            -> the second figure
//   "emotions": [{ "at": 1.2, "emotion": "tense" }]       changes the hero's face and posture at that second of the beat
//   "figures": [{ "role": "hero" | "master", "x": -1.1, "z": 0.8, "emotion": "calm" }]   replaces the default pair
import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { ss, rng, canvas, lerp } from '../lib/common.js'
const U = 0.8, PLATE = 0.32 // one stud across, one plate tall
const SKIN = '#f5c518', INK = '#161616'
const ALIAS = { seguridad: 'confident', confianza: 'confident', rabia: 'angry', enfado: 'angry', tension: 'tense', 'tensión': 'tense', calma: 'calm' }
// out = how far the arms swing away from the body, lean = forward tilt, bob = bounce, shake = jitter, sway = speed of the idle sway
const EMO = {
  confident: { out: 0.4, lean: -0.05, bob: 0.05, shake: 0, sway: 1.1 },
  angry: { out: 0.16, lean: 0.14, bob: 0.03, shake: 0.05, sway: 2.6 },
  tense: { out: 0.05, lean: 0.02, bob: 0.01, shake: 0.014, sway: 1.6 },
  calm: { out: 0.2, lean: 0, bob: 0.03, shake: 0, sway: 0.7 },
}
const emo = (e) => (EMO[ALIAS[e] || e] ? ALIAS[e] || e : 'calm')

// ---- Canvas2D textures -------------------------------------------------------------------------------------
const tex = (c, aniso = 8) => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = aniso; return t }

// A minifigure face. Transparent, painted over the yellow head. Eyes have a white shine, brows follow the emotion.
function faceTex(e, blink) {
  const c = canvas(512, 512), g = c.getContext('2d')
  g.lineCap = 'round'; g.lineJoin = 'round'
  const E = { confident: { rx: 33, ry: 44 }, angry: { rx: 32, ry: 32 }, tense: { rx: 37, ry: 54 }, calm: { rx: 33, ry: 44 } }[e]
  const eye = (cx, cy) => {
    if (blink) { g.strokeStyle = INK; g.lineWidth = 13; g.beginPath(); g.moveTo(cx - E.rx, cy + 4); g.quadraticCurveTo(cx, cy + 18, cx + E.rx, cy + 4); g.stroke(); return }
    g.fillStyle = INK; g.beginPath(); g.ellipse(cx, cy, E.rx, E.ry, 0, 0, Math.PI * 2); g.fill()
    g.fillStyle = '#fff'; g.beginPath(); g.arc(cx - E.rx * 0.3, cy - E.ry * 0.36, E.rx * 0.36, 0, Math.PI * 2); g.fill()
    g.beginPath(); g.arc(cx + E.rx * 0.34, cy + E.ry * 0.3, E.rx * 0.16, 0, Math.PI * 2); g.fill()
    if (e === 'calm') { g.fillStyle = SKIN; g.beginPath(); g.ellipse(cx, cy - E.ry * 0.95, E.rx * 1.3, E.ry * 0.78, 0, 0, Math.PI * 2); g.fill() } // half-closed lid
    if (e === 'angry') { g.fillStyle = SKIN; g.save(); g.translate(cx, cy); g.rotate(cx < 256 ? 0.42 : -0.42); g.fillRect(-E.rx * 1.4, -E.ry * 1.6, E.rx * 2.8, E.ry * 1.05); g.restore() } // heavy lid
  }
  eye(172, 228); eye(340, 228)
  g.strokeStyle = INK; g.lineWidth = 19
  const brow = (a, b) => { g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke() }
  if (e === 'angry') { brow([108, 140], [214, 176]); brow([404, 140], [298, 176]) }
  else if (e === 'tense') { brow([112, 178], [214, 134]); brow([400, 134], [298, 178]) }
  else if (e === 'confident') { brow([116, 156], [214, 148]); brow([298, 128], [400, 150]) }
  else { g.beginPath(); g.moveTo(116, 162); g.quadraticCurveTo(165, 138, 214, 160); g.stroke(); g.beginPath(); g.moveTo(298, 160); g.quadraticCurveTo(347, 138, 396, 162); g.stroke() }
  g.lineWidth = 15
  g.beginPath()
  if (e === 'confident') { g.moveTo(176, 368); g.quadraticCurveTo(268, 414, 352, 340); g.stroke(); g.beginPath(); g.moveTo(352, 340); g.lineTo(364, 356); g.stroke() } // smirk
  else if (e === 'angry') { g.fillStyle = '#fff'; g.fillRect(206, 372, 100, 30); g.strokeStyle = INK; g.lineWidth = 8; g.strokeRect(206, 372, 100, 30); g.lineWidth = 6; for (let x = 231; x < 300; x += 25) { g.beginPath(); g.moveTo(x, 372); g.lineTo(x, 402); g.stroke() } g.lineWidth = 16; g.beginPath(); g.moveTo(180, 416); g.quadraticCurveTo(256, 346, 332, 416); g.stroke() }
  else if (e === 'tense') { g.moveTo(188, 392); g.bezierCurveTo(218, 372, 238, 412, 268, 390); g.bezierCurveTo(296, 372, 312, 404, 332, 388); g.stroke(); g.fillStyle = '#7fd0ff'; g.strokeStyle = INK; g.lineWidth = 5; g.beginPath(); g.moveTo(440, 96); g.quadraticCurveTo(414, 140, 440, 156); g.quadraticCurveTo(470, 140, 440, 96); g.fill(); g.stroke() } // sweat drop
  else { g.moveTo(196, 372); g.quadraticCurveTo(256, 424, 316, 372); g.stroke() }
  return tex(c)
}

// Front print of the torso: the hero wears the dark hoodie with the starburst, the master a suit and tie.
function torsoTex(role) {
  const c = canvas(512, 432), g = c.getContext('2d')
  g.lineCap = 'round'; g.lineJoin = 'round'
  if (role === 'master') {
    g.fillStyle = '#20262e'; g.fillRect(0, 0, 512, 432)
    g.fillStyle = '#f2efe6'; g.beginPath(); g.moveTo(190, 0); g.lineTo(322, 0); g.lineTo(256, 190); g.closePath(); g.fill()
    g.fillStyle = '#b3262d'; g.beginPath(); g.moveTo(240, 40); g.lineTo(272, 40); g.lineTo(284, 300); g.lineTo(256, 332); g.lineTo(228, 300); g.closePath(); g.fill()
    g.fillStyle = '#d4a93a'; g.fillRect(238, 150, 36, 14)
    g.fillStyle = '#d4a93a'; for (const y of [250, 330]) { g.beginPath(); g.arc(150, y, 9, 0, Math.PI * 2); g.fill() }
    g.fillStyle = '#e9e4d6'; g.fillRect(370, 120, 70, 34)
    g.strokeStyle = '#11151a'; g.lineWidth = 6; g.beginPath(); g.moveTo(190, 0); g.lineTo(256, 190); g.lineTo(322, 0); g.stroke()
  } else {
    g.fillStyle = '#34343a'; g.fillRect(0, 0, 512, 432)
    g.strokeStyle = '#d97757'; g.lineWidth = 34
    for (let i = 0; i < 8; i++) { const a = (i * Math.PI) / 4; g.beginPath(); g.moveTo(256 + Math.cos(a) * 26, 150 + Math.sin(a) * 26); g.lineTo(256 + Math.cos(a) * 96, 150 + Math.sin(a) * 96); g.stroke() }
    g.fillStyle = '#d97757'; g.beginPath(); g.arc(256, 150, 28, 0, Math.PI * 2); g.fill()
    g.strokeStyle = '#26262b'; g.lineWidth = 10; g.beginPath(); g.moveTo(130, 330); g.lineTo(382, 330); g.lineTo(404, 428); g.moveTo(130, 330); g.lineTo(108, 428); g.stroke()
    g.strokeStyle = '#ece9e2'; g.lineWidth = 8; g.beginPath(); g.moveTo(214, 0); g.lineTo(220, 70); g.moveTo(298, 0); g.lineTo(292, 70); g.stroke()
  }
  return tex(c)
}

const gradientWall = () => {
  const c = canvas(512, 1024), g = c.getContext('2d')
  const lg = g.createLinearGradient(0, 0, 0, 1024)
  ;[[0, '#120d26'], [0.3, '#2a1a3c'], [0.5, '#6b3350'], [0.7, '#c0604a'], [0.9, '#f2a257'], [1, '#f6bd72']].forEach(([s, col]) => lg.addColorStop(s, col))
  g.fillStyle = lg; g.fillRect(0, 0, 512, 1024)
  const rg = g.createRadialGradient(256, 655, 10, 256, 655, 340); rg.addColorStop(0, 'rgba(255,205,140,.55)'); rg.addColorStop(1, 'rgba(255,205,140,0)')
  g.fillStyle = rg; g.fillRect(0, 0, 512, 1024)
  g.filter = 'blur(5px)'; const r = rng(7)
  for (let i = 0; i < 30; i++) { g.fillStyle = r() > 0.5 ? 'rgba(255,214,150,.14)' : 'rgba(150,200,255,.10)'; g.beginPath(); g.arc(r() * 512, 380 + r() * 560, 12 + r() * 34, 0, Math.PI * 2); g.fill() } // soft bokeh
  return tex(c, 4)
}
const tableTex = () => {
  const c = canvas(512, 512), g = c.getContext('2d'), r = rng(3)
  g.fillStyle = '#3d2519'; g.fillRect(0, 0, 512, 512)
  for (let i = 0; i < 160; i++) { g.strokeStyle = `rgba(${r() > 0.5 ? '20,10,6' : '110,70,42'},${0.05 + r() * 0.12})`; g.lineWidth = 1 + r() * 3; const y = r() * 512; g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(170, y + (r() - 0.5) * 18, 340, y + (r() - 0.5) * 18, 512, y); g.stroke() }
  const t = tex(c, 4); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(10, 10); return t
}
const plateTex = () => { // faint scuffs, so the baseplate isn't a flat colour
  const c = canvas(256, 256), g = c.getContext('2d'), r = rng(11)
  g.fillStyle = '#fff'; g.fillRect(0, 0, 256, 256)
  for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(0,0,0,${r() * 0.12})`; g.fillRect(r() * 256, r() * 256, 1 + r() * 14, 1 + r() * 2) }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(6, 4); return t
}
const blobTex = () => {
  const c = canvas(128, 128), g = c.getContext('2d'), rg = g.createRadialGradient(64, 64, 4, 64, 64, 62)
  rg.addColorStop(0, 'rgba(0,0,0,.55)'); rg.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = rg; g.fillRect(0, 0, 128, 128)
  return new THREE.CanvasTexture(c)
}

// ---- the style ---------------------------------------------------------------------------------------------
export default {
  name: 'lego style',
  hero: 0.55,
  create({ W, H, renderer, index = 0, beat = {} }) {
    this.W = W; this.H = H; this.r = renderer; this.index = index
    const FOG = 0x4a2c3c
    const s = (this.scene = new THREE.Scene()); s.background = new THREE.Color(FOG) // never plain black
    s.fog = new THREE.FogExp2(FOG, 0.012)
    s.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture
    s.environmentIntensity = 0.4

    // three lights: warm key with shadows, cool soft fill, cool rim from behind to cut the figures out of the wall
    const key = new THREE.DirectionalLight(0xffd6a0, 3.2); key.position.set(-11, 17, 15); key.castShadow = true
    key.shadow.mapSize.set(2048, 2048); Object.assign(key.shadow.camera, { left: -18, right: 18, top: 16, bottom: -14, near: 1, far: 70 })
    key.shadow.bias = -0.0004; key.shadow.normalBias = 0.03; s.add(key, key.target); key.target.position.set(0, 1.5, 0)
    const fill = new THREE.DirectionalLight(0x86aaff, 0.65); fill.position.set(13, 6, 16); s.add(fill)
    const rim = new THREE.DirectionalLight(0xc4e6ff, 2.4); rim.position.set(5, 10, -17); s.add(rim, rim.target); rim.target.position.set(0, 2.5, 0)
    s.add(new THREE.HemisphereLight(0xffe8d0, 0x3a2438, 0.28))

    // ABS plastic: glossy, with a clear coat
    const mat = {}
    const M = (c) => (mat[c] ??= new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.18, metalness: 0.05, clearcoat: 0.85, clearcoatRoughness: 0.15 }))
    const boxG = new RoundedBoxGeometry(1, 1, 1, 2, 0.04)
    const STUD_R = 0.3 * U, STUD_H = 0.17, BEV = 0.035 // stud with a bevelled top edge
    const studG = new THREE.LatheGeometry([[0, 0], [STUD_R, 0], [STUD_R, STUD_H - BEV], [STUD_R - BEV, STUD_H], [0, STUD_H]].map(([x, y]) => new THREE.Vector2(x, y)), 24)
    const bricks = [], studs = []
    // A brick spans w x d studs and h plates, with its corner at x, y, z. Studs go on top when asked.
    const add = (x, y, z, w, d, h, c, top = true) => {
      bricks.push({ x: x + (w * U) / 2, y: y + (h * PLATE) / 2, z: z + (d * U) / 2, sx: w * U - 0.02, sy: h * PLATE - 0.015, sz: d * U - 0.02, c })
      if (top) for (let a = 0; a < w; a++) for (let b = 0; b < d; b++) studs.push({ x: x + (a + 0.5) * U, y: y + h * PLATE, z: z + (b + 0.5) * U, c })
    }
    const put = (list, geo) => {
      const by = new Map(); list.forEach((b) => { if (!by.has(b.c)) by.set(b.c, []); by.get(b.c).push(b) })
      const m4 = new THREE.Matrix4(), q = new THREE.Quaternion()
      for (const [c, arr] of by) {
        const im = new THREE.InstancedMesh(geo, M(c), arr.length); im.castShadow = true; im.receiveShadow = true
        arr.forEach((b, i) => { m4.compose(new THREE.Vector3(b.x, b.y, b.z), q, new THREE.Vector3(b.sx ?? 1, b.sy ?? 1, b.sz ?? 1)); im.setMatrixAt(i, m4) })
        s.add(im)
      }
    }

    // the room: wall with a warm gradient and soft bokeh, a dark wooden table, a big studded baseplate on it
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(96, 70), new THREE.MeshBasicMaterial({ map: gradientWall(), fog: false })); wall.position.set(0, 14, -34); s.add(wall)
    const table = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.MeshStandardMaterial({ map: tableTex(), roughness: 0.92, envMapIntensity: 0.08 }))
    table.rotation.x = -Math.PI / 2; table.position.y = -PLATE - 0.01; table.receiveShadow = true; s.add(table)
    const PLATE_C = 0x2f7aa0, cols = 70, rows = 58, z0 = -22
    const base = new THREE.Mesh(new RoundedBoxGeometry(cols * U, PLATE, rows * U, 2, 0.05), new THREE.MeshPhysicalMaterial({ color: PLATE_C, roughness: 0.2, metalness: 0.05, clearcoat: 0.7, clearcoatRoughness: 0.2, roughnessMap: plateTex() }))
    base.position.set(0, -PLATE / 2, z0 + (rows * U) / 2); base.castShadow = base.receiveShadow = true; s.add(base)
    for (let a = 0; a < cols; a++) for (let b = 0; b < rows; b++) studs.push({ x: (a - cols / 2 + 0.5) * U, y: 0, z: z0 + (b + 0.5) * U, c: PLATE_C })

    // brick towers behind, getting hazier with distance
    const r = rng(21), palette = [0x2f6fc4, 0xd8432f, 0x3aa35c, 0xe9e4d6, 0xef8a3a, 0xf2c230, 0x2f6fc4, 0xd8432f]
    const tower = (x0, z0t, wide, floors, c) => {
      for (let f = 0; f < floors; f++) {
        const y = f * PLATE * 3, window = f % 3 === 1
        let xx = x0; const off = f % 2 ? 1 : 0
        if (off) { add(xx, y, z0t, 1, 1, 3, c, false); xx += U }
        while (xx < x0 + wide * U - 0.01) {
          const left = Math.round((x0 + wide * U - xx) / U), w = Math.min(left, 2)
          if (window && w === 2) { add(xx, y, z0t, 1, 1, 3, c, false); add(xx + U, y, z0t, 1, 1, 3, 0x173a5e, false) } else add(xx, y, z0t, w, 1, 3, c, false)
          xx += w * U
        }
      }
      add(x0, floors * PLATE * 3, z0t, wide, 1, 1, c, true)
    }
    ;[[-14, -9, 6, 9], [-9.5, -15, 7, 13], [8.5, -14, 7, 12], [13.5, -8, 6, 8], [-22, -16, 7, 12], [21, -17, 7, 11], [-4, -30, 9, 6], [3, -28, 8, 8]].forEach(([x, z, w, fl], i) => tower(x, z, w, fl, palette[i % palette.length]))
    // loose bricks in the foreground, for depth
    add(-4.4, 0, 6, 2, 2, 3, 0xd8432f); add(3.9, 0, 6.6, 2, 2, 1, 0xf2c230); add(5.5, PLATE, 6.6, 1, 2, 1, 0x3aa35c, true)
    put(bricks, boxG); put(studs, studG)

    // minifigures
    const faces = {}, blinkFaces = {}
    for (const e of Object.keys(EMO)) { faces[e] = faceTex(e, false); blinkFaces[e] = faceTex(e, true) }
    this.faces = faces; this.blinkFaces = blinkFaces
    const torso = { hero: torsoTex('hero'), master: torsoTex('master') }
    const blob = blobTex()
    const specs = beat.figures || [
      { role: 'hero', x: -1.3, z: 0.9, emotion: beat.emotion, emotions: beat.emotions },
      { role: 'master', x: 1.55, z: -0.5, emotion: beat.emotion2 || 'calm' },
    ]
    const yellow = M(0xf5c518)
    this.figs = specs.map((sp, k) => {
      const master = sp.role === 'master'
      const bodyC = master ? 0x20262e : 0x34343a, legC = master ? 0x14171c : 0x2f4258
      const root = new THREE.Group(); root.position.set(sp.x ?? 0, STUD_H, sp.z ?? 0); root.rotation.y = (sp.x ?? 0) < 0.3 ? 0.32 : -0.32; s.add(root)
      const part = (geo, m, x, y, z, parent = root) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = true; o.receiveShadow = true; parent.add(o); return o }
      const body = new THREE.Group(); root.add(body)
      part(new RoundedBoxGeometry(0.9, 1.25, 0.9, 3, 0.07), M(legC), -0.46, 0.625, 0, root); part(new RoundedBoxGeometry(0.9, 1.25, 0.9, 3, 0.07), M(legC), 0.46, 0.625, 0, root)
      part(new RoundedBoxGeometry(1.92, 0.3, 0.96, 3, 0.07), M(legC), 0, 1.4, 0, root)
      part(new RoundedBoxGeometry(1.9, 1.55, 1.0, 3, 0.1), M(bodyC), 0, 2.325, 0, body)
      const print = new THREE.Mesh(new THREE.PlaneGeometry(1.84, 1.5), new THREE.MeshPhysicalMaterial({ map: torso[master ? 'master' : 'hero'], transparent: true, roughness: 0.25, clearcoat: 0.6, polygonOffset: true, polygonOffsetFactor: -2 }))
      print.position.set(0, 2.325, 0.503); body.add(print)
      part(new THREE.CylinderGeometry(0.26, 0.26, 0.14, 20), yellow, 0, 3.17, 0, body) // neck
      const head = new THREE.Group(); head.position.set(0, 3.24, 0); body.add(head)
      part(new THREE.CylinderGeometry(0.55, 0.55, 0.8, 40), yellow, 0, 0.4, 0, head)
      part(new THREE.LatheGeometry([[0, 0], [0.2, 0], [0.2, 0.13], [0.17, 0.16], [0, 0.16]].map(([x, y]) => new THREE.Vector2(x, y)), 20), yellow, 0, 0.8, 0, head) // head stud
      const faceMat = new THREE.MeshPhysicalMaterial({ map: faces.calm, transparent: true, roughness: 0.3, clearcoat: 0.5, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 })
      const arc = (Math.PI * 105) / 180
      const face = new THREE.Mesh(new THREE.CylinderGeometry(0.554, 0.554, 0.8, 40, 1, true, -arc / 2, arc), faceMat); face.position.y = 0.4; head.add(face)
      if (master) { // gold crown
        const gold = new THREE.MeshPhysicalMaterial({ color: 0xe0b030, roughness: 0.22, metalness: 0.85, clearcoat: 0.5 })
        part(new THREE.CylinderGeometry(0.58, 0.58, 0.2, 30), gold, 0, 0.9, 0, head)
        for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2; part(new THREE.ConeGeometry(0.12, 0.34, 4), gold, Math.sin(a) * 0.5, 1.16, Math.cos(a) * 0.5, head) }
      } else { // orange starburst hair
        const orange = M(0xd97757), rayG = new RoundedBoxGeometry(0.24, 0.72, 0.3, 2, 0.05)
        for (let i = -3; i <= 3; i++) { const a = (i * 24 * Math.PI) / 180; const m = part(rayG, orange, Math.sin(a) * 0.5, 0.88 + Math.cos(a) * 0.5, -0.02, head); m.rotation.z = -a }
      }
      const arms = [-1, 1].map((sd) => {
        const j = new THREE.Group(); j.position.set(sd * 1.2, 2.95, 0); body.add(j)
        part(new THREE.CylinderGeometry(0.24, 0.24, 1.1, 20), M(bodyC), 0, -0.55, 0, j)
        part(new THREE.CylinderGeometry(0.27, 0.27, 0.34, 20), yellow, 0, -1.22, 0, j)
        return j
      })
      const shadow = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 3.4), new THREE.MeshBasicMaterial({ map: blob, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 }))
      shadow.rotation.x = -Math.PI / 2; shadow.position.set(sp.x ?? 0, STUD_H + 0.012, sp.z ?? 0); s.add(shadow) // contact shadow under the feet
      return { sp, root, body, head, arms, faceMat, ph: k * 1.9, baseY: STUD_H, baseRot: root.rotation.y }
    })

    // camera distance, so the widest figure always stays inside the frame, even at the closest zoom and the widest pan
    const half = Math.max(...this.figs.map((f) => Math.abs(f.sp.x ?? 0))) + 1.45 + 0.4 + 0.5
    const vf = 30, tv = Math.tan((vf * Math.PI) / 360), aspect = W / H, SAFE = 0.9, ZMIN = 0.96
    this.dist = Math.max(half / (SAFE * ZMIN * tv * aspect), 3.6 / (SAFE * ZMIN * tv))
    this.cam = new THREE.PerspectiveCamera(vf, aspect, 0.1, 220)
    this.key = key
  },
  render(t, ctx, dur) {
    const u = t / dur, k = ss(0, 1, u)
    for (const f of this.figs) {
      const { sp } = f, sched = (sp.emotions || []).filter((x) => x.at <= t).pop()
      const e = emo(sched ? sched.emotion : sp.emotion || 'confident'), P = EMO[e], w = t * P.sway + f.ph
      const blink = (t + f.ph) % 3.4 < 0.13
      f.faceMat.map = (blink ? this.blinkFaces : this.faces)[e]
      f.root.position.y = f.baseY + Math.abs(Math.sin(w * 2)) * P.bob
      f.root.rotation.y = f.baseRot + Math.sin(w) * 0.05
      f.body.rotation.x = P.lean; f.body.rotation.z = Math.sin(w * 1.3) * 0.025 + Math.sin(t * 38 + f.ph) * P.shake
      f.head.rotation.y = Math.sin(w * 0.8 + 1) * 0.16 * (e === 'tense' ? 2 : 1); f.head.rotation.z = Math.sin(w * 0.6) * 0.03
      f.arms[0].rotation.z = -P.out - Math.sin(w * 1.1) * 0.05 + Math.sin(t * 44 + f.ph) * P.shake
      f.arms[1].rotation.z = P.out + Math.sin(w * 1.1 + 1) * 0.05 - Math.sin(t * 41 + f.ph) * P.shake
    }
    // continuous camera: a slow push in, pull out or orbit, plus a hint of hand-held drift. Never stands still.
    const mode = this.index % 3, zoom = mode === 1 ? lerp(0.96, 1.06, k) : lerp(1.06, 0.96, k)
    const pan = mode === 2 ? 0 : lerp(-0.75, 0.75, k) * (mode === 0 ? 1 : -1), orbit = mode === 2 ? lerp(-0.1, 0.1, k) : 0
    const d = this.dist * zoom, cx = pan + Math.sin(t * 0.9) * 0.05, cy = 3.4 + Math.sin(t * 0.7) * 0.04
    this.cam.position.set(cx + Math.sin(orbit) * d, 5.2, Math.cos(orbit) * d)
    this.cam.lookAt(cx * 0.6, cy, 0)
    const rr = this.r; rr.shadowMap.enabled = true; rr.shadowMap.needsUpdate = true
    rr.toneMapping = THREE.ACESFilmicToneMapping; rr.toneMappingExposure = 1.05
    rr.setSize(this.W, this.H, false); rr.render(this.scene, this.cam)
    rr.toneMapping = THREE.NoToneMapping
    ctx.drawImage(rr.domElement, 0, 0, this.W, this.H)
  },
}
