// ps2Set: stages. Warm amber interior light against a cold blue outside, fog, muddy nearest-filtered textures.
// Add a stage by adding a function to STAGES; the scene json picks it with "set": "<name>".
import { canvas, rng } from '../common.js'

export function muddy(THREE, col, n = 32, noise = 34, seed = col & 0xffff) {
  const c = canvas(n, n), x = c.getContext('2d'), r = rng(seed)
  for (let i = 0; i < n; i++) for (let k = 0; k < n; k++) { const v = (r() - 0.5) * noise; x.fillStyle = `rgb(${(((col >> 16) & 255) + v) | 0},${(((col >> 8) & 255) + v) | 0},${((col & 255) + v) | 0})`; x.fillRect(i, k, 1, 1) }
  const t = new THREE.CanvasTexture(c); t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; t.anisotropy = 1
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; return t
}

function chiringuito(THREE) {
  const g = new THREE.Group(), lam = (c, rep = 1, n = 32) => { const tx = muddy(THREE, c, n); tx.repeat.set(rep, rep); return new THREE.MeshLambertMaterial({ color: 0xffffff, map: tx }) }
  const box = (w, h, d, mat, x, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); g.add(m); return m }
  const sand = new THREE.Mesh(new THREE.PlaneGeometry(60, 60, 2, 2), lam(0xb9a574, 16)); sand.rotation.x = -Math.PI / 2; g.add(sand)
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(80, 30), new THREE.MeshBasicMaterial({ color: 0x1f8fd8, fog: true })); sea.rotation.x = -Math.PI / 2; sea.position.set(0, 0.02, -26); g.add(sea)
  // wooden deck under the roof
  box(7.2, 0.12, 5.2, lam(0x7a5434, 6), 0, 0.06, 0.2)
  // roof: posts + thatch
  const wood = lam(0x5a3d22, 1, 16)
  for (const [x, z] of [[-3.4, -2.3], [3.4, -2.3], [-3.4, 2.5], [3.4, 2.5]]) box(0.16, 2.6, 0.16, wood, x, 1.4, z)
  const thatch = new THREE.Mesh(new THREE.ConeGeometry(4.7, 1.4, 4), lam(0xa88a3c, 4)); thatch.rotation.y = Math.PI / 4; thatch.position.set(0, 3.45, 0.1); thatch.scale.set(1.15, 1, 0.95); g.add(thatch)
  // bar counter at the back, shelf with bottles, back wall
  box(6.2, 1.0, 0.7, lam(0x8a5a30, 3), 0, 0.62, -2.0)
  box(6.2, 0.08, 0.9, lam(0x3a2a1a, 2), 0, 1.16, -2.0)
  box(6.4, 2.3, 0.14, lam(0x4a6a78, 3), 0, 1.3, -2.7)
  box(5.4, 0.07, 0.3, wood, 0, 1.75, -2.55)
  const r = rng(11), bc = [0x2f7a3a, 0xb04a2a, 0xd9c36a, 0x2a5c9a]
  for (let i = 0; i < 12; i++) { const b = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.3, 5), new THREE.MeshLambertMaterial({ color: bc[i % 4] })); b.position.set(-2.4 + i * 0.44 + r() * 0.05, 1.93, -2.55); g.add(b) }
  // table between the speakers (props sit at y = 0.82)
  box(1.0, 0.06, 0.7, lam(0xc9c2b0, 2), 0, 0.79, 0.2); box(0.1, 0.67, 0.1, wood, 0, 0.455, 0.2); box(0.5, 0.05, 0.4, wood, 0, 0.145, 0.2)   // top on one leg + foot, standing on the deck (y 0.12)
  // six sun loungers with a towel each, on the sand in front
  const lounger = lam(0xf2f2f2, 1, 8)
  for (let i = 0; i < 6; i++) {
    const x = -5.2 + i * 2.1, tw = new THREE.MeshLambertMaterial({ color: [0xe8402a, 0x2a7ad9, 0xf2c230, 0x2fa05a, 0xe86aa8, 0xffffff][i] })
    box(0.8, 0.1, 1.9, lounger, x, 0.28, 6.4).rotation.x = -0.18
    const t = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.03, 1.2), tw); t.position.set(x, 0.36, 6.5); t.rotation.x = -0.18; g.add(t)
  }
  g.userData.tableTop = 0.82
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

const STAGES = { chiringuito }

// builds the scene (background, fog, lights) and returns { scene, set, lights }
export function buildStage(THREE, name = 'chiringuito') {
  // August noon: hard bright-blue sky and white sun outside, amber bulbs and shade under the roof (PS2 warm/cold contrast)
  const scene = new THREE.Scene(), sky = 0x4fb0ff
  scene.background = new THREE.Color(sky); scene.fog = new THREE.Fog(0x9fd2ff, 14, 48)
  scene.add(new THREE.HemisphereLight(0xcfe8ff, 0xe3cf94, 1.0))                  // bright sky above, sunny sand bounce below
  const sun = new THREE.DirectionalLight(0xfff1d0, 1.25); sun.position.set(-4, 14, 9); scene.add(sun)
  // warm inside: amber bulbs under the roof, plus a soft key from the bar
  const warm = (x, y, z, i, d) => { const l = new THREE.PointLight(0xff9a3c, i, d, 1.4); l.position.set(x, y, z); scene.add(l); return l }
  const lights = [warm(-1.8, 2.3, 0.6, 2.2, 8), warm(1.8, 2.3, 0.6, 2.2, 8), warm(0, 2.2, -1.6, 1.6, 7)]
  const fill = new THREE.PointLight(0xffc27a, 0.9, 6, 1.6); fill.position.set(0, 1.4, 3.2); scene.add(fill); lights.push(fill)
  const set = (STAGES[name] || STAGES.chiringuito)(THREE); scene.add(set)
  return { scene, set, lights }
}
