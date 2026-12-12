// ps2Set: stages. Warm amber interior light against a cold blue outside, fog, muddy nearest-filtered textures.
// Add a stage by adding a function to STAGES; the scene json picks it with "set": "<name>".
import { canvas, rng } from '../common.js'

export { muddy } from './ps2Textures.js'
import { muddy, paint } from './ps2Textures.js'
import { EXTRA, ATMOS } from './ps2SetsExtra.js'
import { cinematicRig, TIMES } from './ps2Lighting.js'

function chiringuito(THREE) {
  const g = new THREE.Group(), lam = (c, rep = 1, n = 32) => { const tx = muddy(THREE, c, n); tx.repeat.set(rep, rep); return new THREE.MeshLambertMaterial({ color: 0xffffff, map: tx }) }
  const pm = (kind, c, rep = 1, n = 128) => new THREE.MeshLambertMaterial({ color: 0xffffff, map: paint(THREE, kind, c, { rep, n }) })   // painted 128x128 textures (ps2Textures.js)
  const box = (w, h, d, mat, x, y, z, solid) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); if (solid) m.userData.solid = true; g.add(m); return m }
  const sand = new THREE.Mesh(new THREE.PlaneGeometry(60, 60, 2, 2), pm('sand', 0xb9a574, 16)); sand.rotation.x = -Math.PI / 2; g.add(sand)
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(80, 30), new THREE.MeshBasicMaterial({ color: 0x1f8fd8, fog: true })); sea.rotation.x = -Math.PI / 2; sea.position.set(0, 0.02, -26); g.add(sea)
  // wooden deck under the roof
  box(7.2, 0.12, 5.2, pm('wood', 0x7a5434, 3), 0, 0.06, 0.2)
  // roof: posts + thatch
  const wood = pm('wood', 0x5a3d22, 1, 64)
  for (const [x, z] of [[-3.4, -2.3], [3.4, -2.3], [-3.4, 2.5], [3.4, 2.5]]) box(0.16, 2.6, 0.16, wood, x, 1.4, z)
  const thatch = new THREE.Mesh(new THREE.ConeGeometry(4.7, 1.4, 4), pm('grass', 0xb09a48, 4)); thatch.rotation.y = Math.PI / 4; thatch.position.set(0, 3.45, 0.1); thatch.scale.set(1.15, 1, 0.95); g.add(thatch)
  // bar counter at the back, shelf with bottles, back wall
  box(6.2, 1.0, 0.7, pm('wood', 0x8a5a30, 2), 0, 0.62, -2.0, true)
  box(6.2, 0.08, 0.9, pm('wood', 0x3a2a1a, 1, 64), 0, 1.16, -2.0)
  box(6.4, 2.3, 0.14, pm('concrete', 0x4a6a78, 3), 0, 1.3, -2.7, true)
  box(5.4, 0.07, 0.3, wood, 0, 1.75, -2.55)
  const r = rng(11), bc = [0x2f7a3a, 0xb04a2a, 0xd9c36a, 0x2a5c9a]
  for (let i = 0; i < 12; i++) { const b = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.3, 5), new THREE.MeshLambertMaterial({ color: bc[i % 4] })); b.position.set(-2.4 + i * 0.44 + r() * 0.05, 1.93, -2.55); g.add(b) }
  // front bar: a solid counter down to the deck (y 0.12). The barman stands behind it (z about -1.1), customers in front (z > 0).
  // Props sit on top at y = 1.11.
  box(3.6, 0.93, 0.7, pm('wood', 0x8a5a30, 2), 0, 0.585, -0.4, true)
  box(3.8, 0.06, 0.95, pm('tile', 0xd9cdb0, 1), 0, 1.08, -0.4)
  box(3.6, 0.08, 0.06, lam(0x3a2a1a, 2), 0, 0.2, -0.03)   // kick board
  g.userData = { tableTop: 1.11, ground: 0.12, focus: [0, 1.3, 0.3], bounds: { min: [-9, 0.25, -2.5], max: [9, 3.4, 12] } }
  // palm trees + beach umbrellas outside, cold
  const palm = (x, z, h = 3.4) => {
    const p = new THREE.Group(); const t = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.16, h, 5), lam(0x6a4a2a)); t.position.y = h / 2; t.rotation.z = 0.12; p.add(t)
    for (let i = 0; i < 6; i++) { const l = new THREE.Mesh(new THREE.ConeGeometry(0.22, 1.9, 4), lam(0x2c6a3a)); l.position.set(Math.cos(i) * 0.7, h + 0.1, Math.sin(i) * 0.7); l.rotation.set(Math.sin(i) * 1.2, 0, -Math.cos(i) * 1.2); p.add(l) }
    p.position.set(x, 0, z); g.add(p)
  }
  palm(-6, -3.2); palm(5.6, -3.8, 3.8); palm(-7.5, 3); palm(8, 2.4, 3)
  const um = (x, z, c) => { const u = new THREE.Mesh(new THREE.ConeGeometry(1.0, 0.5, 8), new THREE.MeshLambertMaterial({ color: c })); u.position.set(x, 2.0, z); g.add(u); const p = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 2, 4), wood); p.position.set(x, 1, z); g.add(p) }
  um(-5.2, 5.5, 0xd9402a); um(5.0, 6.5, 0x2a7ad9)
  // string lights (emissive bulbs, no cost)
  for (let i = 0; i < 14; i++) { const b = new THREE.Mesh(new THREE.SphereGeometry(0.05, 4, 3), new THREE.MeshBasicMaterial({ color: i % 2 ? 0xffd27a : 0xff8a3a })); b.position.set(-3.3 + i * 0.5, 2.55 - Math.sin(i / 13 * Math.PI) * -0.12, 2.5); g.add(b) }
  return g
}

// ---- jurassic: late-Cretaceous jungle at sunset. Ground is y = 0. A dirt-and-stone path runs along z through the middle of the picture
// (x -1.5 .. 1.5): actors stand beside it (x about -3), anything that crosses it moves along x. The volcano smokes far behind.
function jurassic(THREE) {
  const g = new THREE.Group(), r = rng(66)
  const pm = (kind, c, rep = 1, n = 128) => new THREE.MeshLambertMaterial({ color: 0xffffff, map: paint(THREE, kind, c, { rep, n }) })
  const lam = (c, rep = 1, n = 32, noise = 34) => { const tx = muddy(THREE, c, n, noise); tx.repeat.set(rep, rep); return new THREE.MeshLambertMaterial({ color: 0xffffff, map: tx }) }
  const flat = (c) => new THREE.MeshLambertMaterial({ color: c, flatShading: true })
  const add = (m, x, y, z) => { m.position.set(x, y, z); g.add(m); return m }
  // sky dome: vertex-coloured gradient (hot orange at the horizon, dusky red-violet up high), never fogged
  const dome = new THREE.SphereGeometry(70, 12, 8), cols = [], pos = dome.attributes.position, lo = new THREE.Color(0xffa24a), mid = new THREE.Color(0xe9703a), hi = new THREE.Color(0x7a3a58)
  for (let i = 0; i < pos.count; i++) { const k = Math.max(0, pos.getY(i) / 70), c = k < 0.35 ? lo.clone().lerp(mid, k / 0.35) : mid.clone().lerp(hi, (k - 0.35) / 0.65); cols.push(c.r, c.g, c.b) }
  dome.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3))
  const skyMat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false }); g.add(new THREE.Mesh(dome, skyMat))
  const sun = add(new THREE.Mesh(new THREE.CircleGeometry(4.5, 10), new THREE.MeshBasicMaterial({ color: 0xffd98a, fog: false })), 22, 9, -62); sun.lookAt(0, 4, 0)
  // ground: pixel grass with mud patches, then the path
  const ground = add(new THREE.Mesh(new THREE.PlaneGeometry(120, 120, 2, 2), pm('grass', 0x4d6b2c, 26)), 0, 0, 0); ground.rotation.x = -Math.PI / 2
  for (let i = 0; i < 16; i++) { const m = add(new THREE.Mesh(new THREE.CircleGeometry(0.8 + r() * 1.6, 7), lam(0x5a4326, 3, 16)), (r() - 0.5) * 30, 0.012, -3 - r() * 18); m.rotation.x = -Math.PI / 2 }
  const path = add(new THREE.Mesh(new THREE.PlaneGeometry(3.2, 70, 1, 1), pm('dirt', 0x7a5c38, 5)), 0, 0.02, -22); path.rotation.x = -Math.PI / 2
  for (let i = 0; i < 70; i++) { const w = 0.18 + r() * 0.3, d = 0.14 + r() * 0.22, s = add(new THREE.Mesh(new THREE.BoxGeometry(w, 0.05 + r() * 0.04, d), pm('concrete', r() > 0.5 ? 0x8d8a82 : 0x6f6a60, 1, 64)), (r() - 0.5) * 2.7, 0.04, 6 - r() * 30); s.rotation.y = r() * 3 }
  for (const sd of [-1, 1]) for (let i = 0; i < 24; i++) add(new THREE.Mesh(new THREE.BoxGeometry(0.3 + r() * 0.3, 0.2 + r() * 0.2, 0.3 + r() * 0.3), flat(r() > 0.5 ? 0x77746c : 0x5d5a52)), sd * (1.7 + r() * 0.25), 0.1, 6 - i * 1.3)   // kerb of stones
  // palms, ferns, cycads and boulders, all low-poly
  const trunk = lam(0x5e432a, 1, 16), leaf = [lam(0x2f6a2a, 1, 8), lam(0x3f7d2c, 1, 8), lam(0x24592b, 1, 8)]
  const palm = (x, z, h = 4.2) => {
    const p = new THREE.Group()
    for (let i = 0; i < 4; i++) { const t = new THREE.Mesh(new THREE.CylinderGeometry(0.12 - i * 0.012, 0.16 - i * 0.012, h / 4, 5), trunk); t.position.set(0.06 * i * i * 0.3, h / 8 + (i * h) / 4, 0); t.rotation.z = -0.05 * i; p.add(t) }
    for (let i = 0; i < 7; i++) { const a = (i / 7) * Math.PI * 2, f = new THREE.Mesh(new THREE.ConeGeometry(0.2, 2.4, 4), leaf[i % 3]); f.scale.set(1, 1, 0.35); f.position.set(Math.cos(a) * 0.95, h - 0.1, Math.sin(a) * 0.95); f.rotation.set(Math.sin(a) * 1.25, 0, -Math.cos(a) * 1.25); p.add(f) }
    p.position.set(x, 0, z); p.rotation.y = r() * 6; g.add(p)
  }
  const fern = (x, z, s = 1) => { const f = new THREE.Group(); for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2, b = new THREE.Mesh(new THREE.ConeGeometry(0.1 * s, 1.1 * s, 3), leaf[i % 3]); b.scale.set(1, 1, 0.3); b.position.set(Math.cos(a) * 0.4 * s, 0.35 * s, Math.sin(a) * 0.4 * s); b.rotation.set(Math.sin(a) * 1.0, 0, -Math.cos(a) * 1.0); f.add(b) } f.position.set(x, 0, z); g.add(f) }
  for (const [x, z, h] of [[-7, -3, 4.6], [-5.2, -9, 5.4], [6.5, -6, 4.8], [4.4, -13, 5.6], [-9.5, 2, 4.2], [9, 1, 4.4], [-3.8, -17, 5], [7.5, -20, 6], [-8, -14, 5.8], [2.5, -26, 5.4], [-1, -30, 6]]) palm(x, z, h)
  for (let i = 0; i < 46; i++) { const sd = r() > 0.5 ? 1 : -1; fern(sd * (2.4 + r() * 11), 6 - r() * 28, 0.7 + r() * 0.9) }
  for (const [x, z] of [[-3.6, 3.6], [4.2, 3.2], [-6, -6], [5.4, -9]]) {
    const c = new THREE.Group(); const st = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.34, 0.7, 6), trunk); st.position.y = 0.35; c.add(st)
    for (let i = 0; i < 8; i++) { const a = i * 0.8, b = new THREE.Mesh(new THREE.ConeGeometry(0.1, 1.3, 3), leaf[i % 3]); b.scale.set(1, 1, 0.3); b.position.set(Math.cos(a) * 0.35, 0.95, Math.sin(a) * 0.35); b.rotation.set(Math.sin(a) * 0.9, 0, -Math.cos(a) * 0.9); c.add(b) }
    c.position.set(x, 0, z); g.add(c)
  }
  for (const [x, z, s] of [[-5, 0.5, 1.1], [5.8, -2.4, 1.5], [-6.5, -11, 2], [8, -15, 2.4]]) add(new THREE.Mesh(new THREE.DodecahedronGeometry(s * 0.7, 0), flat(0x6a665e)), x, s * 0.35, z)
  // volcano far behind: a cone with a glowing crater and a rising smoke column (animated by fx.update)
  const vx = -14, vz = -46
  add(new THREE.Mesh(new THREE.ConeGeometry(19, 17, 9, 1, true), pm('dirt', 0x4a3a35, 5)), vx, 8.5, vz)
  const crater = add(new THREE.Mesh(new THREE.CylinderGeometry(3.4, 4, 0.8, 9), new THREE.MeshBasicMaterial({ color: 0xff6a1a })), vx, 16.7, vz)
  const smoke = [], smokeMat = new THREE.MeshBasicMaterial({ color: 0x6a5048, transparent: true, opacity: 0.8 })
  for (let i = 0; i < 9; i++) smoke.push(add(new THREE.Mesh(new THREE.IcosahedronGeometry(1, 0), smokeMat), vx, 18, vz))
  // meteor-flash smoke: a low pall of dark smoke over the whole stage, invisible until meteor_flash lights up
  const pall = [], pallMat = new THREE.MeshBasicMaterial({ color: 0x3a1a12, transparent: true, opacity: 0, fog: false, depthWrite: false })
  for (let i = 0; i < 10; i++) { const s = add(new THREE.Mesh(new THREE.IcosahedronGeometry(1, 1), pallMat), (i - 4.5) * 7, 12 + (i % 3) * 3, -34 + (i % 2) * 6); s.scale.set(7, 3, 4); pall.push(s) }
  g.userData = { ground: 0, focus: [0, 1.2, 1], bounds: { min: [-16, 0.25, -28], max: [16, 9, 16] }, skyMat, crater, smoke, pall, pallMat, volcano: { x: vx, y: 18, z: vz } }
  return g
}

const STAGES = { chiringuito, jurassic, ...EXTRA }
export const STAGE_NAMES = Object.keys(STAGES)

// Lighting states a script can trigger at a time:  "lighting": [{ "state": "meteor_flash", "at": 28, "end": "end" }]
export const LIGHT_STATES = ['meteor_flash']
// 0..1 strength of a state at time t: 0.12 s hard attack to 1 (the orange flash), settles to 0.6 (red afterglow), fades out over 0.8 s after end
export function stateK(st, t, total = 1e9) {
  const end = st.end === 'end' || st.end == null ? total : st.end
  if (t < st.at || t > end + 0.8) return 0
  const u = t - st.at, attack = Math.min(1, u / 0.12), settle = 1 - 0.4 * Math.min(1, Math.max(0, (u - 0.12) / 0.9))
  return attack * settle * (t > end ? Math.max(0, 1 - (t - end) / 0.8) : 1)
}

// the instant white-orange pop of the impact: 1 at `at`, gone in ~0.45 s
export function stateSpike(st, t) { const u = t - st.at; return u < 0 || u > 0.6 ? 0 : Math.exp(-u * 6) }

// stage atmosphere (background, fog, lights) -> { scene, set, lights, fx, ground, bounds, focus }. fx.update(t, states, total) is a pure function of t.
// env = cine.env: { time: 'day' | 'dusk' | 'night' | 'neon' | 'overcast', fog: multiplier of the fog distance (1 = the set's own) }
export function buildStage(THREE, name = 'chiringuito', env = {}) {
  const scene = new THREE.Scene(), fogK = Math.max(0.3, Math.min(3, Number(env?.fog) || 1)), tm = TIMES[env?.time] ? env.time : null
  const out = (set, lights, fx) => { const u = set.userData || {}; return { scene, set, lights, fx, ground: u.ground ?? 0, bounds: u.bounds || null, focus: u.focus || [0, 1.2, 0.3] } }
  const tint = (color, fog) => { if (!tm || !TIMES[tm].tint) return; const c = new THREE.Color(TIMES[tm].tint); color.lerp(c, 0.85); if (fog) fog.color.copy(color) }
  if (name === 'jurassic') {
    // cretaceous sunset: orange sky, dense warm fog, low amber sun against cool violet shade (PS2 warm/cold contrast)
    const base = { bg: new THREE.Color(0xf0964a), fog: new THREE.Color(0xe4884a), red: new THREE.Color(0xc4200e), fogRed: new THREE.Color(0xa81a0c) }
    scene.background = base.bg.clone(); scene.fog = new THREE.Fog(base.fog.getHex(), 9, 46)
    const hemi = new THREE.HemisphereLight(0xffc890, 0x4a5a2a, 0.55); scene.add(hemi); scene.add(new THREE.AmbientLight(0xffffff, 0.2))
    const sun = new THREE.DirectionalLight(0xffb060, 1.35); sun.position.set(8, 6, -9); scene.add(sun)
    const rim = new THREE.DirectionalLight(0x7a8ae0, 0.95); rim.position.set(-7, 4, -8); scene.add(rim)       // cold rim light behind-left cuts the silhouettes
    const warmKey = new THREE.DirectionalLight(0xffb878, 1.0); warmKey.position.set(5, 5, 8); scene.add(warmKey)   // warm key from the front-right
    const key = new THREE.PointLight(0xffa860, 0.9, 9, 1.6); key.position.set(-1, 2.2, 4); scene.add(key)
    const boom = new THREE.PointLight(0xff5a10, 0, 40, 1.2); boom.position.set(2, 7, -6); scene.add(boom)
    const set = jurassic(THREE); scene.add(set)
    const ud = set.userData, tmp = new THREE.Color()
    const fx = {
      update(t, states = [], total) {
        let k = 0, sp = 0; for (const s of states) if (s.state === 'meteor_flash') { k = Math.max(k, stateK(s, t, total)); sp = Math.max(sp, stateSpike(s, t)) }
        // volcano smoke drifts upward in a loop (pure function of t)
        ud.smoke.forEach((m, i) => { const u = (t * 0.07 + i / ud.smoke.length) % 1; m.position.set(ud.volcano.x + Math.sin(u * 5 + i) * 2.5 + u * 6, ud.volcano.y + u * 20, ud.volcano.z); m.scale.setScalar(1.8 + u * 5); m.rotation.y = i })
        scene.background.copy(base.bg).lerp(tmp.copy(base.red), k * 0.85).lerp(tmp.setHex(0xffc870), sp * 0.9); scene.fog.color.copy(base.fog).lerp(tmp.copy(base.fogRed), k * 0.9).lerp(tmp.setHex(0xffb858), sp * 0.8)
        scene.fog.near = 9 - k * 5; scene.fog.far = 46 - k * 22
        ud.skyMat.color.setRGB(1 + k * 0.3, 1 - k * 0.45, 1 - k * 0.6)
        hemi.intensity = 0.55 + k * 0.5 + sp * 1.2; hemi.color.setHex(0xffc890).lerp(tmp.setHex(0xff6a3a), k)
        sun.intensity = 1.35 + k * 1.6; sun.color.setHex(0xffb060).lerp(tmp.setHex(0xff5a20), k)
        boom.intensity = k * 9 * (0.85 + 0.15 * Math.sin(t * 31)); ud.crater.material.color.setHex(0xff6a1a).lerp(tmp.setHex(0xffd060), k)
        ud.pallMat.opacity = k * 0.42; ud.pall.forEach((m, i) => { m.position.y = 11 + (i % 3) * 3 - k * 3 + Math.sin(t * 0.4 + i) * 0.4 })
        return k
      },
    }
    return out(set, [key, boom], fx)
  }
  if (EXTRA[name]) {
    // indoor / outdoor stages from ps2SetsExtra.js: sky + fog from ATMOS, the cinematic rig graded by time of day, the stage's own lamps
    const A = ATMOS[name], time = tm || A.time
    scene.background = new THREE.Color(A.bg); scene.fog = new THREE.Fog(A.fog[0], A.fog[1] * fogK, A.fog[2] * fogK)
    if (tm && A.outdoor) tint(scene.background, scene.fog)
    cinematicRig(THREE, scene, { time })
    const set = EXTRA[name](THREE); scene.add(set)
    const lights = (set.userData.lights || []).map((l) => { const pl = new THREE.PointLight(l.c, l.i, l.d, 1.4); pl.position.set(...l.pos); scene.add(pl); return pl })
    return out(set, lights, { update: () => 0 })
  }
  // August noon: hard bright-blue sky and white sun outside, amber bulbs and shade under the roof (PS2 warm/cold contrast)
  const sky = 0x4fb0ff
  scene.background = new THREE.Color(sky); scene.fog = new THREE.Fog(0x9fd2ff, 14 * fogK, 48 * fogK)
  tint(scene.background, scene.fog)
  cinematicRig(THREE, scene, { time: tm || 'day', keyPos: [-4, 14, 9], rimPos: [6, 4, -9] })               // ambient 0.2 + warm sun key + cold rim
  // warm inside: amber bulbs under the roof, plus a soft key from the bar
  const warm = (x, y, z, i, d) => { const l = new THREE.PointLight(0xff9a3c, i, d, 1.4); l.position.set(x, y, z); scene.add(l); return l }
  const lights = [warm(-1.8, 2.3, 0.6, 2.2, 8), warm(1.8, 2.3, 0.6, 2.2, 8), warm(0, 2.2, -1.6, 1.6, 7)]
  const fill = new THREE.PointLight(0xffc27a, 0.9, 6, 1.6); fill.position.set(0, 1.4, 3.2); scene.add(fill); lights.push(fill)
  const set = (STAGES[name] || STAGES.chiringuito)(THREE); scene.add(set)
  return out(set, lights, { update: () => 0 })
}
