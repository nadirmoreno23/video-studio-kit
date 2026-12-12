// ps2SetsExtra: nine more stages for the PS2 cutscene engine: bar, street, room, office, shop, gym, vehicle, nature, limbo.
// Every stage follows the same rules so cast / props / camera work in all of them without special cases:
//   - the ground is y = 0 (userData.ground); actors stand on it, usually x -2.5..2.5, z -1..2; the camera lives on +z looking at -z
//   - the 4th wall (z > 3) is open: interiors have back + side walls and a ceiling, never a front wall
//   - userData.bounds = { min:[x,y,z], max:[x,y,z] }: the camera is clamped inside it (never through a wall, never under the floor)
//   - any mesh with userData.solid = true is a camera obstacle (the camera is pushed out of it and never looks through it)
//   - userData.lights = [{ c, i, d, pos }] extra point lights the stage wants (lamps, neon, screens)
// All textures come from ps2Textures.paint (128x128, nearest, no mipmaps). ATMOS holds each stage's sky, fog and default time of day.
import { canvas, rng } from '../common.js'
import { paint, pixelTexture } from './ps2Textures.js'

function kit(THREE) {
  const g = new THREE.Group(), cache = new Map()
  const mat = (kind, color, rep = 1, n = 128) => { const k = `${kind}${color}${rep}${n}`; if (!cache.has(k)) cache.set(k, new THREE.MeshLambertMaterial({ color: 0xffffff, map: paint(THREE, kind, color, { rep, n }) })); return cache.get(k) }
  const flat = (c) => { const k = `f${c}`; if (!cache.has(k)) cache.set(k, new THREE.MeshLambertMaterial({ color: c, flatShading: true })); return cache.get(k) }
  const glow = (c) => { const k = `g${c}`; if (!cache.has(k)) cache.set(k, new THREE.MeshBasicMaterial({ color: c })); return cache.get(k) }
  const put = (m, x, y, z, solid) => { m.position.set(x, y, z); if (solid) m.userData.solid = true; g.add(m); return m }
  const box = (w, h, d, m, x, y, z, solid) => put(new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m), x, y, z, solid)
  const cyl = (rt, rb, h, m, x, y, z, seg = 8, solid) => put(new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), m), x, y, z, solid)
  const sph = (r, m, x, y, z) => put(new THREE.Mesh(new THREE.SphereGeometry(r, 7, 5), m), x, y, z)
  const cone = (r, h, m, x, y, z, seg = 6) => put(new THREE.Mesh(new THREE.ConeGeometry(r, h, seg), m), x, y, z)
  const floor = (w, d, m, y = 0, z = 0) => { const p = new THREE.Mesh(new THREE.PlaneGeometry(w, d), m); p.rotation.x = -Math.PI / 2; p.position.set(0, y, z); g.add(p); return p }
  const lights = []; g.userData = { ground: 0, lights }
  // a lit-window facade (diffuse + emissive canvases): lit windows glow, so far buildings read as a night skyline
  const facade = (color, seed, cols = 5, rows = 9, lit = 0.45) => {
    const r = rng(seed), W = 64, H = 128, c = canvas(W, H), x = c.getContext('2d'), e = canvas(W, H), ex = e.getContext('2d')
    x.fillStyle = `#${color.toString(16).padStart(6, '0')}`; x.fillRect(0, 0, W, H); ex.fillStyle = '#000'; ex.fillRect(0, 0, W, H)
    for (let i = 0; i < 900; i++) { x.fillStyle = `rgba(0,0,0,${r() * 0.12})`; x.fillRect((r() * W) | 0, (r() * H) | 0, 2, 1) }
    const cw = W / cols, rh = H / rows
    for (let a = 0; a < cols; a++) for (let b = 0; b < rows; b++) { const on = r() < lit, px = a * cw + 3, py = b * rh + 3; x.fillStyle = on ? '#ffd47a' : '#222b3c'; x.fillRect(px, py, cw - 6, rh - 7); if (on) { ex.fillStyle = r() > 0.3 ? '#ffc060' : '#9fd8ff'; ex.fillRect(px, py, cw - 6, rh - 7) } }
    const m = new THREE.MeshLambertMaterial({ color: 0xffffff, map: pixelTexture(THREE, c), emissive: 0xffffff, emissiveMap: pixelTexture(THREE, e) }); return m
  }
  return { THREE, g, mat, flat, glow, box, cyl, sph, cone, floor, put, lights, facade, light: (c, i, d, pos) => lights.push({ c, i, d, pos }) }
}
const box3 = (g, min, max) => { g.userData.bounds = { min, max }; return g }

// ---- bar: night bar, brick back wall, long counter, neon, stools. Barman behind the counter (z about -1.5), clients in front (z 0..2) -------
function bar(THREE) {
  const K = kit(THREE), { g, mat, flat, glow, box, cyl, sph } = K, r = rng(21)
  K.floor(9.4, 9, mat('wood', 0x4a2e1c, 3), 0, 1.2)
  box(9.4, 3.2, 0.2, mat('brick', 0x7a3a2c, 4), 0, 1.6, -3.1, true); box(0.2, 3.2, 9, mat('brick', 0x6a3226, 4), -4.7, 1.6, 1.2, true); box(0.2, 3.2, 9, mat('brick', 0x6a3226, 4), 4.7, 1.6, 1.2, true)
  box(9.4, 0.2, 9, mat('wood', 0x2a1a12, 2), 0, 3.2, 1.2)
  for (const x of [-3, 0, 3]) box(0.18, 0.2, 9, flat(0x1a100a), x, 3.05, 1.2)                          // ceiling beams
  // back shelves with bottles + a mirror strip
  for (const y of [1.45, 1.9, 2.35]) box(5.6, 0.06, 0.3, mat('wood', 0x3a2416, 1, 64), 0, y, -2.85)
  box(5.4, 1.1, 0.04, flat(0x2a3844), 0, 1.9, -2.99)
  const bc = [0x2f7a3a, 0xb04a2a, 0xd9c36a, 0x2a5c9a, 0xd8382f, 0x6a3a9a]
  for (const y of [1.45, 1.9, 2.35]) for (let i = 0; i < 14; i++) { const h = 0.22 + r() * 0.1; box(0.07, h, 0.07, glow(bc[(i + Math.floor(y * 9)) % 6]), -2.6 + i * 0.4, y + 0.03 + h / 2, -2.85) }
  // counter (solid): barman side z -1.6.. , clients side z -0.6; wood front, polished top
  box(6.4, 1.05, 0.8, mat('wood', 0x5a3320, 2), 0, 0.52, -1.0, true); box(6.6, 0.08, 1.0, mat('wood', 0x24160e, 1), 0, 1.09, -1.0)
  box(6.4, 0.08, 0.06, flat(0x1a1a1a), 0, 0.2, -0.58)
  for (let i = 0; i < 7; i++) { cyl(0.2, 0.2, 0.04, flat(0xb02a2a), -2.5 + i * 0.84, 0.62, 0.05, 10); cyl(0.04, 0.04, 0.6, flat(0x303038), -2.5 + i * 0.84, 0.3, 0.05, 6); cyl(0.2, 0.2, 0.04, mat('metal', 0x909098, 1, 64), -2.5 + i * 0.84, 0.0 + 0.02, 0.05, 10) }
  for (const x of [-3.6, 3.6]) { cyl(0.45, 0.45, 0.06, mat('wood', 0x3a2416, 1, 64), x, 1.0, 1.9, 10); cyl(0.05, 0.05, 1.0, flat(0x222222), x, 0.5, 1.9, 6); for (const a of [0, 2.1, 4.2]) cyl(0.18, 0.18, 0.04, flat(0x8a2020), x + Math.cos(a) * 0.8, 0.62, 1.9 + Math.sin(a) * 0.8, 8) }
  // neon: three emissive tubes on the back wall (+ their lights), pendant lamps
  const tube = (w, h, c, x, y) => box(w, h, 0.04, glow(c), x, y, -2.95)
  for (const [w, h, x, y] of [[1.9, 0.06, 0, 2.95], [1.9, 0.06, 0, 2.55], [0.06, 0.46, -0.93, 2.75], [0.06, 0.46, 0.93, 2.75]]) tube(w, h, 0xff3fd0, x, y)
  tube(0.9, 0.05, 0x20e8ff, 0, 2.75); box(0.5, 0.05, 0.04, glow(0x20e8ff), -3.5, 2.3, -2.95); box(0.05, 0.5, 0.04, glow(0xff3fd0), 3.5, 2.3, -2.95)
  K.light(0xff3fd0, 1.6, 7, [0, 2.7, -2.2]); K.light(0x20e8ff, 1.2, 7, [-3.2, 2.3, -2.2])
  for (const x of [-2.4, 0, 2.4]) { cyl(0.01, 0.01, 0.8, flat(0x111111), x, 2.8, 0.5, 4); box(0.4, 0.22, 0.4, flat(0x1a1a1a), x, 2.3, 0.5); sph(0.09, glow(0xffc070), x, 2.18, 0.5); K.light(0xffa850, 1.1, 6, [x, 2.0, 0.5]) }
  g.userData.focus = [0, 1.3, 0.3]; g.userData.ground = 0
  return box3(g, [-4.4, 0.2, -2.8], [4.4, 3.0, 6.5])
}

// ---- street: night street. A pavement strip (z -2.2..1.6) with a shopfront wall behind it, road in front (z > 1.6), lamps, a parked car -----
function street(THREE) {
  const K = kit(THREE), { g, mat, flat, glow, box, cyl, sph } = K, r = rng(33)
  K.floor(60, 4, mat('concrete', 0x8a8a90, 10), 0, -0.2); K.floor(60, 14, mat('asphalt', 0x3a3a40, 12), 0.0, 8.6)
  box(60, 0.18, 0.4, mat('concrete', 0xa0a0a6, 6, 64), 0, 0.09, 1.75)                                   // kerb
  for (let i = -7; i < 8; i++) box(1.2, 0.012, 0.16, flat(0xe0e0d0), i * 2.4, 0.012, 7.4)            // lane dashes
  // shopfront row (solid wall) + shutter + door + upper storeys, then a second skyline row behind
  const cols = [0x6a4a3a, 0x4a5a6a, 0x7a6a50, 0x5a4a5a, 0x4a6a5a, 0x6a5a4a]
  for (let i = 0; i < 7; i++) { const w = 4.4, x = -13.2 + i * 4.4, h = 5 + (i % 3) * 1.6; const m = K.facade(cols[i % 6], 100 + i, 4, 8, 0.5); box(w, h, 1.0, m, x, h / 2, -3.0, true) }
  for (let i = 0; i < 9; i++) { const h = 9 + r() * 8; box(3.6, h, 2, K.facade(0x30384a, 200 + i, 4, 12, 0.4), -16 + i * 4.2, h / 2, -9 - r() * 4) }
  box(3.4, 2.4, 0.1, mat('metal', 0x7a7e88, 2), -4.4, 1.2, -2.45); box(1.3, 2.2, 0.1, flat(0x2a2018), 0.6, 1.1, -2.45); box(1.6, 1.3, 0.06, glow(0xffd070), 3.6, 1.35, -2.45)   // shutter, door, lit shop window
  box(1.8, 0.4, 0.1, glow(0xff3030), 3.6, 2.35, -2.42)                                                  // shop sign
  K.light(0xffd070, 1.2, 7, [3.6, 1.8, -1.2])
  // streetlamps
  for (const x of [-5.2, 0.4, 6]) { cyl(0.05, 0.07, 4.2, flat(0x24262c), x, 2.1, 1.3, 6); box(0.7, 0.07, 0.07, flat(0x24262c), x + 0.3, 4.2, 1.3); sph(0.17, glow(0xffe2a0), x + 0.6, 4.1, 1.3); K.light(0xffd890, 2.0, 11, [x + 0.6, 3.9, 1.5]) }
  // parked car on the road
  const car = (x, z, c) => { box(3.6, 0.7, 1.6, flat(c), x, 0.65, z, true); box(2.0, 0.6, 1.45, mat('metal', 0x303844, 1, 64), x - 0.1, 1.25, z, true); for (const sx of [-1.15, 1.15]) for (const sz of [-0.8, 0.8]) cyl(0.32, 0.32, 0.22, flat(0x111111), x + sx, 0.32, z + sz, 10).rotation.x = Math.PI / 2; box(0.1, 0.18, 0.3, glow(0xfff2c0), x + 1.8, 0.7, z - 0.5); box(0.1, 0.18, 0.3, glow(0xfff2c0), x + 1.8, 0.7, z + 0.5) }
  car(-3.5, 5.2, 0xb02a2a); car(7.5, 5.4, 0x2a5a9a)
  // bin, bench, bus-stop sign
  cyl(0.28, 0.24, 0.8, flat(0x2f6a3a), 2.4, 0.4, 0.7, 8, true); box(1.6, 0.08, 0.45, mat('wood', 0x6a4a2a, 1, 64), -2.2, 0.5, -1.7, true); box(1.6, 0.4, 0.06, mat('wood', 0x6a4a2a, 1, 64), -2.2, 0.8, -2.0); box(0.06, 0.5, 0.4, flat(0x222), -2.9, 0.25, -1.7); box(0.06, 0.5, 0.4, flat(0x222), -1.5, 0.25, -1.7)
  g.userData.focus = [0, 1.2, 0.5]
  return box3(g, [-9, 0.2, -2.2], [9, 5.5, 9])
}

// ---- room: a flat bedroom / living room: wood floor, rug, bed, desk with a glowing monitor, window, poster, plant ------------------------
function room(THREE) {
  const K = kit(THREE), { g, mat, flat, glow, box, cyl, sph } = K
  K.floor(7.4, 7, mat('wood', 0x8a6238, 3), 0, 0.5)
  const wall = mat('concrete', 0xc8b8a0, 4)
  box(7.4, 2.9, 0.18, wall, 0, 1.45, -3.0, true); box(0.18, 2.9, 7, wall, -3.7, 1.45, 0.5, true); box(0.18, 2.9, 7, wall, 3.7, 1.45, 0.5, true); box(7.4, 0.16, 7, mat('concrete', 0xe8e0d0, 2), 0, 2.9, 0.5)
  box(7.4, 0.14, 0.04, flat(0x4a3220), 0, 0.07, -2.9)
  box(3.0, 0.03, 2.2, mat('carpet', 0x8a3a3a, 3, 64), 0, 0.015, 0.8)                                       // rug
  // window on the left wall with a bright sky behind and a soft light coming in
  box(0.05, 1.3, 1.9, glow(0xbfe4ff), -3.6, 1.6, -0.6); for (const [h, w, y, z] of [[0.08, 2.0, 1.6, -0.6], [1.4, 0.08, 1.6, -0.6], [1.4, 0.08, 1.6, 0.35], [1.4, 0.08, 1.6, -1.55]]) box(0.12, h, w, flat(0xf0f0ea), -3.58, y, z)
  K.light(0xcfe4ff, 1.5, 8, [-2.8, 1.8, -0.6])
  // bed against the back-left corner
  box(2.0, 0.35, 1.0, mat('wood', 0x5a3a22, 1, 64), -2.3, 0.28, -2.4, true); box(1.9, 0.25, 0.95, mat('carpet', 0xd8d8e8, 2, 64), -2.3, 0.56, -2.4); box(0.7, 0.14, 0.4, flat(0xf4f4f4), -3.1, 0.76, -2.4); box(1.1, 0.06, 0.95, mat('carpet', 0x3a5a9a, 2, 64), -1.9, 0.7, -2.4)
  // desk + monitor + chair on the right
  box(1.5, 0.06, 0.7, mat('wood', 0xb8a078, 1, 64), 2.5, 0.75, -2.5, true); for (const x of [1.8, 3.2]) box(0.06, 0.75, 0.6, flat(0x3a3a3e), x, 0.38, -2.5)
  box(0.62, 0.38, 0.04, flat(0x1a1a20), 2.5, 1.1, -2.7); box(0.56, 0.32, 0.02, glow(0x6fb8ff), 2.5, 1.1, -2.67); box(0.1, 0.2, 0.1, flat(0x1a1a20), 2.5, 0.9, -2.7); K.light(0x6fb8ff, 0.9, 4, [2.5, 1.1, -2.0])
  cyl(0.24, 0.24, 0.06, flat(0x222), 2.5, 0.5, -1.8, 8); cyl(0.04, 0.04, 0.45, flat(0x222), 2.5, 0.25, -1.8, 5); box(0.5, 0.5, 0.06, flat(0x2a2a2e), 2.5, 0.85, -1.6)
  // poster, shelf, plant, floor lamp
  box(0.9, 1.2, 0.03, mat('tile', 0xc84a4a, 1, 64), 0.2, 1.7, -2.9); box(0.75, 1.05, 0.032, flat(0x2a2a40), 0.2, 1.7, -2.88)
  box(1.4, 0.05, 0.3, mat('wood', 0x5a3a22, 1, 64), 1.1, 2.0, -2.82); for (let i = 0; i < 6; i++) box(0.07, 0.26, 0.2, glow([0xd84a3a, 0x3a7ad8, 0xd8c83a, 0x3ad87a][i % 4]), 0.6 + i * 0.1, 2.16, -2.82)
  cyl(0.18, 0.13, 0.3, flat(0xa4522e), 3.1, 0.15, 0.2, 8); for (let i = 0; i < 7; i++) { const a = i * 0.9; sph(0.14, flat(0x2f7a3a), 3.1 + Math.cos(a) * 0.18, 0.5 + (i % 3) * 0.14, 0.2 + Math.sin(a) * 0.18) }
  cyl(0.02, 0.02, 1.5, flat(0x222), 3.1, 0.75, 1.4, 4); cyl(0.2, 0.28, 0.3, glow(0xffe2a0), 3.1, 1.6, 1.4, 8); K.light(0xffd090, 1.3, 6, [3.0, 1.5, 1.3])
  g.userData.focus = [0, 1.2, 0.5]
  return box3(g, [-3.4, 0.2, -2.7], [3.4, 2.6, 5.5])
}

// ---- office: open-plan office at dusk, glass wall with the skyline behind, desks with monitors, partitions, ceiling panels --------------------
function office(THREE) {
  const K = kit(THREE), { g, mat, flat, glow, box, cyl, sph } = K, r = rng(55)
  K.floor(10, 9, mat('carpet', 0x5a6a7a, 4), 0, 1.0)
  const wall = mat('concrete', 0xd8dce0, 4)
  box(0.2, 3.1, 9, wall, -5, 1.55, 1.0, true); box(0.2, 3.1, 9, wall, 5, 1.55, 1.0, true); box(10, 0.2, 9, mat('concrete', 0xe8ecef, 2), 0, 3.1, 1.0)
  // back wall = floor-to-ceiling glass: skyline of lit towers behind
  box(10, 3.1, 0.12, glow(0x7ab0e8), 0, 1.55, -3.4, true); for (let i = 0; i < 6; i++) box(0.08, 3.1, 0.16, flat(0x3a4048), -4.2 + i * 1.7, 1.55, -3.35)
  box(10, 0.08, 0.16, flat(0x3a4048), 0, 1.0, -3.35); box(10, 0.08, 0.16, flat(0x3a4048), 0, 3.0, -3.35)
  for (let i = 0; i < 9; i++) { const h = 1.2 + r() * 1.8; box(0.9, h, 0.3, flat(0x4a6a90), -4.4 + i * 1.1, h / 2 + 0.3, -3.2) }
  for (const x of [-3, 0, 3]) for (const z of [-1, 2]) { box(2.3, 0.04, 0.5, glow(0xf4f8ff), x, 3.02, z); K.light(0xeaf2ff, 0.7, 6, [x, 2.8, z]) }
  // desks: a row at the back (monitors facing the camera side = their back, stand-in) and one on the side; chairs
  const desk = (x, z) => { box(1.5, 0.05, 0.75, mat('wood', 0xa8906c, 1, 64), x, 0.74, z, true); box(0.05, 0.72, 0.7, flat(0x4a4a50), x - 0.7, 0.36, z); box(0.05, 0.72, 0.7, flat(0x4a4a50), x + 0.7, 0.36, z); box(0.5, 0.32, 0.03, flat(0x14161c), x, 1.0, z - 0.2); box(0.45, 0.27, 0.02, glow(0x8fd0ff), x, 1.0, z - 0.18); cyl(0.22, 0.22, 0.05, flat(0x24262c), x, 0.46, z + 0.7, 8); box(0.44, 0.5, 0.05, flat(0x24262c), x, 0.78, z + 0.95) }
  for (const x of [-3.6, -1.6, 3.6]) desk(x, -2.3); desk(-3.6, -0.2); desk(3.6, -0.2)
  box(0.06, 1.3, 2.0, flat(0x7a8a9a), -2.5, 0.65, -1.2, true); box(0.06, 1.3, 2.0, flat(0x7a8a9a), 2.5, 0.65, -1.2, true)   // partitions
  cyl(0.2, 0.15, 0.35, flat(0xa4522e), 4.4, 0.18, 1.8, 8); for (let i = 0; i < 6; i++) sph(0.17, flat(0x2f7a3a), 4.4 + Math.cos(i) * 0.15, 0.6 + (i % 3) * 0.16, 1.8 + Math.sin(i) * 0.15)
  box(2.2, 1.2, 0.05, flat(0xf4f4f4), 4.9, 1.6, 0.8).rotation.y = -Math.PI / 2; box(2.1, 1.1, 0.03, mat('tile', 0xe8eef4, 1, 64), 4.87, 1.6, 0.8).rotation.y = -Math.PI / 2
  g.userData.focus = [0, 1.2, 0.5]
  return box3(g, [-4.7, 0.2, -3.0], [4.7, 2.9, 6.5])
}

// ---- shop: a small corner shop, tiled floor, shelves full of colourful goods, fridge, checkout counter with a till -------------------------
function shop(THREE) {
  const K = kit(THREE), { g, mat, flat, glow, box, cyl, sph } = K, r = rng(77)
  K.floor(8.4, 8, mat('tile', 0xd8d8d0, 4), 0, 1.0)
  const wall = mat('concrete', 0xe8e4d4, 4)
  box(8.4, 3.0, 0.18, wall, 0, 1.5, -3.0, true); box(0.18, 3.0, 8, wall, -4.2, 1.5, 1.0, true); box(0.18, 3.0, 8, wall, 4.2, 1.5, 1.0, true); box(8.4, 0.16, 8, mat('concrete', 0xf0f0ea, 2), 0, 3.0, 1.0)
  for (const x of [-2.4, 0, 2.4]) { box(1.8, 0.05, 0.4, glow(0xfaf6e8), x, 2.92, -0.4); K.light(0xfff2d8, 0.8, 6, [x, 2.7, -0.4]) }
  const goods = [0xd8382f, 0x2a7ad8, 0xe8c83a, 0x3ab06a, 0xe87a2a, 0x9a4ad8, 0xf4f4f4]
  const shelf = (x, z, w, rotY = 0) => { const grp = new THREE.Group(); grp.position.set(x, 0, z); grp.rotation.y = rotY; g.add(grp); const m = mat('metal', 0xb0b4bc, 1, 64)
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, 1.9, 0.5), m); b.position.set(0, 0.95, 0); b.userData.solid = true; grp.add(b)
    for (const y of [0.35, 0.85, 1.35, 1.8]) for (let i = 0; i < Math.floor(w / 0.2); i++) { const h = 0.16 + r() * 0.12, c = new THREE.Mesh(new THREE.BoxGeometry(0.14, h, 0.1), K.glow(goods[(i * 3 + Math.floor(y * 7)) % 7])); c.position.set(-w / 2 + 0.12 + i * 0.2, y + h / 2, 0.26); grp.add(c) }
    return grp }
  shelf(-2.4, -2.55, 3.2); shelf(2.4, -2.55, 3.2); shelf(-3.9, 0, 3.0, Math.PI / 2); shelf(3.9, 0.2, 2.4, -Math.PI / 2)
  // fridge with a glowing door
  box(1.2, 2.0, 0.7, flat(0xdce2e8), 0, 1.0, -2.6, true); box(1.0, 1.7, 0.04, glow(0x9fe0ff), 0, 1.05, -2.24); K.light(0x9fe0ff, 0.9, 4, [0, 1.2, -1.8])
  // checkout counter + till + sweets
  box(2.4, 1.0, 0.8, mat('wood', 0x7a5a38, 2), 2.0, 0.5, 1.8, true); box(2.5, 0.06, 0.9, mat('metal', 0xc8ccd4, 1, 64), 2.0, 1.03, 1.8)
  box(0.4, 0.25, 0.35, flat(0x2a2c32), 1.6, 1.2, 1.8); box(0.3, 0.12, 0.02, glow(0x9be8a0), 1.6, 1.34, 1.62); for (let i = 0; i < 6; i++) box(0.12, 0.2, 0.12, glow(goods[i]), 2.3 + (i % 3) * 0.14, 1.16, 1.65 + Math.floor(i / 3) * 0.15)
  // OPEN sign (emissive) on the back wall
  for (const [w, h, x, y] of [[1.4, 0.07, 0, 2.6], [1.4, 0.07, 0, 2.25], [0.07, 0.4, -0.7, 2.43], [0.07, 0.4, 0.7, 2.43]]) box(w, h, 0.04, glow(0xff2a3a), x, y, -2.9)
  K.light(0xff3040, 1.0, 5, [0, 2.4, -2.3])
  g.userData.focus = [0, 1.2, 0.5]
  return box3(g, [-3.9, 0.2, -2.6], [3.9, 2.8, 5.5])
}

// ---- gym: rubber floor, mirror wall, squat rack, benches with barbells, dumbbell rack, ceiling pipes, big window -------------------------------
function gym(THREE) {
  const K = kit(THREE), { g, mat, flat, glow, box, cyl, sph } = K
  K.floor(10, 9, mat('asphalt', 0x2a2c30, 4), 0, 1.0); K.floor(3.4, 3.4, mat('carpet', 0x2a5a8a, 2), 0.012, 0.6)
  const wall = mat('concrete', 0x6a7078, 4)
  box(10, 3.4, 0.2, wall, 0, 1.7, -3.4, true); box(0.2, 3.4, 9, wall, -5, 1.7, 1.0, true); box(0.2, 3.4, 9, wall, 5, 1.7, 1.0, true); box(10, 0.2, 9, mat('concrete', 0x4a4e56, 2), 0, 3.4, 1.0)
  box(6.2, 2.0, 0.06, flat(0x8aa4b8), -0.6, 1.5, -3.27); for (let i = 0; i < 5; i++) box(0.04, 2.0, 0.08, flat(0x303438), -3.5 + i * 1.55, 1.5, -3.25)   // mirror panels
  box(0.06, 1.5, 2.6, glow(0xcfe8ff), 4.9, 1.9, -0.4); K.light(0xcfe8ff, 1.4, 8, [4.2, 1.9, -0.4])
  for (let i = 0; i < 3; i++) cyl(0.07, 0.07, 9, flat(0x9a9ea6), -2.5 + i * 2.5, 3.25, 1.0, 6).rotation.x = Math.PI / 2   // ceiling pipes
  for (const x of [-3, 0, 3]) { box(1.6, 0.05, 0.3, glow(0xf4f8ff), x, 3.3, 0.2); K.light(0xeaf0ff, 0.8, 6, [x, 3.0, 0.2]) }
  // squat rack (solid) with a loaded bar
  for (const x of [-3.9, -2.6]) box(0.1, 2.2, 0.1, flat(0x1a1a1e), x, 1.1, -2.3, true); box(1.4, 0.08, 0.1, flat(0x1a1a1e), -3.25, 2.2, -2.3); cyl(0.02, 0.02, 2.2, mat('metal', 0xc0c4cc, 1, 64), -3.25, 1.5, -2.3, 6).rotation.z = Math.PI / 2
  for (const x of [-4.2, -2.3]) cyl(0.25, 0.25, 0.06, flat(0x16161a), x, 1.5, -2.3, 12).rotation.z = Math.PI / 2
  // bench + barbell
  box(0.5, 0.12, 1.3, flat(0x1a1a1e), 3.0, 0.45, -1.8, true); for (const z of [-2.3, -1.3]) box(0.1, 0.45, 0.1, flat(0x4a4a50), 3.0, 0.22, z); box(0.04, 0.04, 1.8, flat(0x4a4a50), 3.0, 0.9, -1.8)
  cyl(0.02, 0.02, 1.9, mat('metal', 0xc0c4cc, 1, 64), 3.0, 0.92, -1.8, 6).rotation.x = Math.PI / 2; for (const z of [-2.65, -0.95]) cyl(0.22, 0.22, 0.06, flat(0xc02a2a), 3.0, 0.92, z, 12).rotation.x = Math.PI / 2
  // dumbbell rack with rows of dumbbells
  box(2.0, 0.7, 0.4, flat(0x24262c), 0.2, 0.35, -3.0, true); for (let i = 0; i < 7; i++) { cyl(0.05, 0.05, 0.3, mat('metal', 0x9a9ea6, 1, 64), -0.6 + i * 0.27, 0.78, -3.0, 6).rotation.z = Math.PI / 2; for (const s of [-0.13, 0.13]) cyl(0.08 + (i % 3) * 0.015, 0.08 + (i % 3) * 0.015, 0.05, flat(0x1a1a1e), -0.6 + i * 0.27 + s, 0.78, -3.0, 8).rotation.z = Math.PI / 2 }
  for (const x of [-4.4, 4.5]) { cyl(0.3, 0.3, 0.9, flat(0x2a6a9a), x, 0.45, 1.8, 10, true) }    // medicine balls / barrels
  g.userData.focus = [0, 1.2, 0.5]
  return box3(g, [-4.7, 0.2, -3.0], [4.7, 3.1, 6.5])
}

// ---- vehicle: the inside of a minibus / tour van: aisle in the middle (x -0.7..0.7), bench seats along both sides, windows, driver's cab ahead -----
function vehicle(THREE) {
  const K = kit(THREE), { g, mat, flat, glow, box, cyl, sph } = K
  const W = 2.0                                                                                   // half width of the cabin
  K.floor(2 * W, 9, mat('metal', 0x4a4e58, 2), 0, 0.6)
  box(0.1, 2.3, 9, mat('metal', 0xc8ccd4, 2), -W, 1.15, 0.6, true); box(0.1, 2.3, 9, mat('metal', 0xc8ccd4, 2), W, 1.15, 0.6, true); box(2 * W, 0.1, 9, mat('concrete', 0xe0e2e6, 2), 0, 2.3, 0.6)
  // windows: sky-blue glass strips with dark frames (a bright light pours in from outside)
  for (const sd of [-1, 1]) for (let i = 0; i < 4; i++) { const z = -1.8 + i * 1.7; box(0.04, 0.8, 1.2, glow(0xbfe4ff), sd * (W - 0.06), 1.5, z); box(0.06, 0.08, 1.3, flat(0x24262c), sd * (W - 0.06), 1.93, z); box(0.06, 0.08, 1.3, flat(0x24262c), sd * (W - 0.06), 1.07, z); K.light(0xcfe4ff, 0.7, 5, [sd * (W - 0.5), 1.6, z]) }
  // bench seats on both sides (solid), headrests
  for (const sd of [-1, 1]) for (let i = 0; i < 4; i++) { const z = -1.8 + i * 1.7; box(0.55, 0.14, 1.2, mat('carpet', sd < 0 ? 0x3a5a8a : 0x3a5a8a, 2, 64), sd * (W - 0.4), 0.5, z, true); box(0.1, 0.7, 1.2, mat('carpet', 0x2f4a76, 2, 64), sd * (W - 0.12), 0.95, z); box(0.5, 0.06, 1.2, flat(0x24262c), sd * (W - 0.4), 0.2, z) }
  // handrail on the ceiling + straps, driver's cab ahead with dashboard and a windshield showing a bright road
  cyl(0.03, 0.03, 8, mat('metal', 0xc0c4cc, 1, 64), 0, 2.15, 0.6, 6).rotation.x = Math.PI / 2; for (let i = 0; i < 4; i++) { box(0.03, 0.3, 0.03, flat(0x24262c), 0, 2.0, -1.5 + i * 1.7); box(0.06, 0.12, 0.03, flat(0xd8382f), 0, 1.8, -1.5 + i * 1.7) }
  box(2 * W, 2.3, 0.14, flat(0x30343c), 0, 1.15, -3.55, true); box(1.9, 1.0, 0.05, glow(0xd8ecff), 0, 1.5, -3.47); box(1.8, 0.4, 0.5, flat(0x1a1c22), 0, 0.85, -3.25, true)
  for (const x of [-0.5, 0.5]) cyl(0.2, 0.2, 0.04, flat(0x222), x, 1.0, -3.0, 10).rotation.x = 1.0
  box(0.3, 0.12, 0.02, glow(0x6fe8a0), 0.9, 1.0, -3.0); K.light(0xdceeff, 1.0, 6, [0, 1.8, -2.8])
  for (const z of [-1, 1.4]) { box(0.7, 0.04, 0.2, glow(0xfaf6e8), 0, 2.22, z); K.light(0xfff2d8, 0.8, 5, [0, 2.0, z]) }
  g.userData.focus = [0, 1.2, 0.3]
  return box3(g, [-1.75, 0.3, -2.8], [1.75, 2.1, 4.0])
}

// ---- nature: a meadow with a dirt path, pines and round trees, rocks, flowers, a lake and blue mountains far behind ---------------------------
function nature(THREE) {
  const K = kit(THREE), { g, mat, flat, glow, box, cyl, sph, cone } = K, r = rng(88)
  K.floor(120, 120, mat('grass', 0x5a8a3a, 26), 0, -20)
  const path = K.floor(2.6, 60, mat('dirt', 0x8a6a42, 4), 0.012, -12); path.rotation.z = 0
  K.floor(70, 22, new THREE.MeshBasicMaterial({ color: 0x3a8ad0, fog: true }), 0.02, -48)                                      // lake
  for (let i = 0; i < 7; i++) { const h = 10 + r() * 9; cone(8 + r() * 5, h, flat(i % 2 ? 0x5a7aa0 : 0x6a88ac), -38 + i * 12 + r() * 4, h / 2, -78 - r() * 8, 6) }   // distant mountains
  const pine = (x, z, h) => { cyl(0.14, 0.2, h * 0.3, mat('wood', 0x5a3a22, 1, 64), x, h * 0.15, z, 6); for (let i = 0; i < 4; i++) cone(1.25 - i * 0.25, h * 0.34, flat(i % 2 ? 0x2a6a36 : 0x24592b), x, h * (0.34 + i * 0.2), z, 7) }
  const oak = (x, z, h) => { cyl(0.2, 0.28, h * 0.5, mat('wood', 0x6a4a2a, 1, 64), x, h * 0.25, z, 6); sph(h * 0.32, flat(0x3f7d2c), x, h * 0.62, z); sph(h * 0.24, flat(0x4a8a34), x + h * 0.2, h * 0.5, z + 0.2); sph(h * 0.22, flat(0x356e28), x - h * 0.2, h * 0.52, z - 0.2) }
  for (const [x, z, h] of [[-5, -3, 5.5], [-8, -7, 6.5], [6, -5, 5.8], [8.5, -9, 6.8], [-11, 0, 5], [11, 1, 5.4], [-3.5, -14, 6], [4, -17, 6.8], [-9, -18, 7], [10, -20, 7.2]]) (r() > 0.45 ? pine : oak)(x, z, h)
  for (const [x, z, s] of [[-4, 0.8, 0.8], [4.4, 0.4, 1.0], [-6.5, -5, 1.6], [7, -3, 1.3], [2.8, -9, 1.9]]) { const m = new THREE.Mesh(new THREE.DodecahedronGeometry(s * 0.7, 0), mat('concrete', 0x8a8a84, 1, 64)); m.scale.y = 0.7; K.put(m, x, s * 0.3, z, s > 1) }
  for (let i = 0; i < 90; i++) { const x = (r() - 0.5) * 22, z = 3 - r() * 26; if (Math.abs(x) < 1.6) continue; box(0.06, 0.16, 0.06, glow([0xf4e84a, 0xf04a8a, 0xf4f4f4, 0xb04af0][i % 4]), x, 0.1, z) }
  for (let i = 0; i < 16; i++) { const x = (r() > 0.5 ? 1 : -1) * (2 + r() * 8), z = 4 - r() * 14; sph(0.35 + r() * 0.3, flat(0x2f6a2a), x, 0.3, z) }
  for (let i = 0; i < 12; i++) { box(0.08, 0.8, 0.08, mat('wood', 0x6a4a2a, 1, 64), -4.5 + i * 0.75, 0.4, 2.6) } ; box(9, 0.07, 0.06, mat('wood', 0x6a4a2a, 1, 64), -0.4, 0.62, 2.6); box(9, 0.07, 0.06, mat('wood', 0x6a4a2a, 1, 64), -0.4, 0.3, 2.6)
  g.userData.focus = [0, 1.2, 0.3]
  return box3(g, [-14, 0.2, -16], [14, 9, 14])
}

// ---- limbo: a liminal void: pale tiled floor melting into fog, a few monoliths and door frames, one hanging bulb ------------------------------
function limbo(THREE) {
  const K = kit(THREE), { g, mat, flat, glow, box, cyl, sph } = K, r = rng(99)
  K.floor(140, 140, mat('tile', 0xc8ccd2, 60), 0, -20)
  for (let i = 0; i < 9; i++) { const x = (r() - 0.5) * 24, z = -6 - r() * 22, h = 3 + r() * 5; box(1 + r() * 1.5, h, 0.8 + r(), flat(0xdde0e6), x, h / 2, z) }
  for (const [x, z] of [[-4.5, -6], [4.2, -9], [0.4, -14]]) { box(0.18, 2.6, 0.18, flat(0xeceef2), x - 0.8, 1.3, z); box(0.18, 2.6, 0.18, flat(0xeceef2), x + 0.8, 1.3, z); box(1.8, 0.18, 0.18, flat(0xeceef2), x, 2.6, z) }   // door frames to nowhere
  cyl(0.01, 0.01, 6, flat(0x222), 0, 4.6, -1, 4); sph(0.16, glow(0xfff2cc), 0, 1.7, -1); K.light(0xfff0c8, 1.6, 12, [0, 1.8, -0.6])
  g.userData.focus = [0, 1.2, 0.3]
  return box3(g, [-14, 0.2, -16], [14, 8, 14])
}

export const EXTRA = { bar, street, room, office, shop, gym, vehicle, nature, limbo }

// sky / fog / default time of day of each stage. outdoor = the sky is visible, so env.time also re-tints it.
export const ATMOS = {
  bar:     { bg: 0x0b0610, fog: [0x0b0610, 8, 26], time: 'neon' },
  street:  { bg: 0x0c1226, fog: [0x141c34, 12, 46], time: 'night', outdoor: true },
  room:    { bg: 0x2a2018, fog: [0x2a2018, 10, 30], time: 'day' },
  office:  { bg: 0x203040, fog: [0x203040, 12, 34], time: 'dusk' },
  shop:    { bg: 0x2a2a24, fog: [0x2a2a24, 12, 34], time: 'day' },
  gym:     { bg: 0x14161a, fog: [0x14161a, 12, 34], time: 'overcast' },
  vehicle: { bg: 0x20242c, fog: [0x20242c, 10, 28], time: 'day' },
  nature:  { bg: 0x8ec8f0, fog: [0xb8dcf0, 18, 70], time: 'day', outdoor: true },
  limbo:   { bg: 0xcfd4dc, fog: [0xcfd4dc, 6, 26], time: 'overcast', outdoor: true },
}
