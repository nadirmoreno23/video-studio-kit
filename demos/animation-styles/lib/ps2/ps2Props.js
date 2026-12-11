// ps2Props: a library of light, low-poly props built in code (flat colours + tiny NearestFilter noise textures, matte Phong).
// Use them two ways from a scene json, no modelling needed:
//   cast.<id>.attach: ["sunglasses", { "prop": "beer_mug", "bone": "rightHand" }]      (stuck to the skeleton)
//   props.<id>:       { "prop": "sangria_bucket", "pos": [x, y, z] }                  (standing in the set)
//
// Sizes are real-world metres for a 1.75 m human with a 0.16 m wide head. The loader rescales head props to the actual head of
// the rig it is attached to, so the same "sunglasses" fit a chibi KayKit head and a realistic Mixamo one.
//   LIB[name] = { kind: 'head'|'hand'|'body'|'scene', build(THREE, H) -> Group, attach?: { bone, anchor, off, rot, scale } }
import { muddy } from './ps2Set.js'

const HEX = (c) => (typeof c === 'number' ? c : parseInt(String(c).replace('#', ''), 16))

function kit(THREE) {
  const cache = new Map()
  const mat = (c, o = {}) => {
    const k = `${c}|${o.emit || ''}|${o.alpha || ''}`; if (cache.has(k)) return cache.get(k)
    const m = new THREE.MeshPhongMaterial({ color: 0xffffff, map: muddy(THREE, HEX(c), 8, o.noise ?? 26), shininess: o.shine ?? 6, specular: 0x0c0c0c, flatShading: true })
    if (o.emit) { m.emissive = new THREE.Color(HEX(o.emit)); m.emissiveIntensity = 0.9 }
    m.userData = { ps2: true, baseColor: m.color.clone() }
    cache.set(k, m); return m
  }
  const put = (g, mesh, x = 0, y = 0, z = 0, rot) => { mesh.position.set(x, y, z); if (rot) mesh.rotation.set(...rot); g.add(mesh); return mesh }
  const box = (g, w, h, d, c, x, y, z, rot, o) => put(g, new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(c, o)), x, y, z, rot)
  const cyl = (g, rt, rb, h, c, x, y, z, seg = 8, rot, o) => put(g, new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat(c, o)), x, y, z, rot)
  const sph = (g, r, c, x, y, z, sc, o) => { const m = put(g, new THREE.Mesh(new THREE.SphereGeometry(r, 8, 6), mat(c, o)), x, y, z); if (sc) m.scale.set(...sc); return m }
  const tor = (g, r, t, c, x, y, z, rot, arc = Math.PI * 2, o) => put(g, new THREE.Mesh(new THREE.TorusGeometry(r, t, 5, 12, arc), mat(c, o)), x, y, z, rot)
  const cone = (g, r, h, c, x, y, z, seg = 6, rot, o) => put(g, new THREE.Mesh(new THREE.ConeGeometry(r, h, seg), mat(c, o)), x, y, z, rot)
  return { THREE, mat, put, box, cyl, sph, tor, cone }
}

// canvas label texture (nearest) for sacks / signs
function label(THREE, text, bg, fg, n = 32) {
  const c = document.createElement('canvas'); c.width = c.height = n
  const x = c.getContext('2d'); x.fillStyle = bg; x.fillRect(0, 0, n, n); x.fillStyle = fg; x.font = `bold ${n * 0.8}px sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(text, n / 2, n / 2 + 1)
  const t = new THREE.CanvasTexture(c); t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; t.colorSpace = THREE.SRGBColorSpace; return t
}

export const LIB = {
  // ---- head: origin at its anchor; +z = face front, +y = up -----------------------------------------------------------
  sunglasses: { kind: 'head', attach: { bone: 'head', anchor: 'eyes', scale: 0.8 }, build(T) {
    const k = kit(T), g = new T.Group(), blk = '#101018'
    for (const s of [-1, 1]) { k.box(g, 0.062, 0.04, 0.012, blk, s * 0.038, 0, 0.004); k.box(g, 0.054, 0.03, 0.004, '#2a3a66', s * 0.038, 0, 0.011, null, { shine: 40 }); k.box(g, 0.012, 0.012, 0.09, blk, s * 0.074, 0.005, -0.04) }
    k.box(g, 0.03, 0.008, 0.01, blk, 0, 0.01, 0.004); k.box(g, 0.158, 0.008, 0.012, blk, 0, 0.022, 0.004)
    return g } },
  crown: { kind: 'head', attach: { bone: 'head', anchor: 'top', off: [0, -0.03, 0] }, build(T) {
    const k = kit(T), g = new T.Group(), gold = '#e8b820'
    k.cyl(g, 0.088, 0.082, 0.05, gold, 0, 0.025, 0, 10)
    for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2; k.cone(g, 0.02, 0.06, gold, Math.cos(a) * 0.082, 0.078, Math.sin(a) * 0.082, 4); k.sph(g, 0.011, i % 2 ? '#d02030' : '#2060d0', Math.cos(a) * 0.082, 0.112, Math.sin(a) * 0.082) }
    k.sph(g, 0.014, '#d02030', 0, 0.03, 0.09)
    return g } },
  cap: { kind: 'head', attach: { bone: 'head', anchor: 'top', off: [0, -0.04, 0] }, build(T) {
    const k = kit(T), g = new T.Group(), c = '#c9302c'
    k.sph(g, 0.095, c, 0, 0.012, 0, [1, 0.7, 1.05]); k.cyl(g, 0.014, 0.014, 0.012, '#f2f2f2', 0, 0.082, 0, 6)
    const brim = k.cyl(g, 0.088, 0.088, 0.008, '#8e1f1c', 0, 0.008, 0.075, 10); brim.scale.set(1.05, 1, 0.8)
    return g } },
  visor: { kind: 'head', attach: { bone: 'head', anchor: 'top', off: [0, -0.05, 0], scale: 1.2 }, build(T) {
    const k = kit(T), g = new T.Group()
    k.tor(g, 0.092, 0.011, '#f4f4f4', 0, 0.01, 0, [Math.PI / 2, 0, 0])
    const brim = k.cyl(g, 0.1, 0.1, 0.006, '#1fb36b', 0, 0.01, 0.07, 10); brim.scale.set(1.1, 1, 0.75)
    return g } },
  helmet: { kind: 'head', attach: { bone: 'head', anchor: 'top', off: [0, -0.075, 0] }, build(T) {
    const k = kit(T), g = new T.Group(), y = '#f2c200'
    k.sph(g, 0.108, y, 0, 0.02, 0, [1, 0.85, 1.08]); k.box(g, 0.026, 0.014, 0.2, y, 0, 0.1, 0); k.cyl(g, 0.118, 0.118, 0.012, y, 0, 0.0, 0.01, 10)
    const peak = k.cyl(g, 0.1, 0.1, 0.01, '#d9a800', 0, 0.0, 0.07, 10); peak.scale.set(1, 1, 0.7)
    return g } },
  // ---- hand: origin at the grip, +y up (KayKit hand slots are authored this way) ------------------------------------------
  beer_mug: { kind: 'hand', attach: { bone: 'rightHand' }, build(T) {
    const k = kit(T), g = new T.Group()
    k.cyl(g, 0.043, 0.04, 0.115, '#e0a020', 0, 0, 0, 8, null, { shine: 30 }); k.cyl(g, 0.046, 0.046, 0.026, '#fbf6e6', 0, 0.065, 0, 8)
    k.tor(g, 0.03, 0.008, '#d8d8e0', 0.055, 0, 0, null, Math.PI * 2, { shine: 30 })
    return g } },
  phone: { kind: 'hand', attach: { bone: 'rightHand', scale: 0.75 }, build(T) {
    const k = kit(T), g = new T.Group()
    k.box(g, 0.07, 0.14, 0.01, '#14141a', 0, 0, 0); k.box(g, 0.062, 0.122, 0.004, '#6fb8ff', 0, 0, 0.006, null, { emit: '#3a78c0' })
    return g } },
  torch: { kind: 'hand', attach: { bone: 'rightHand', scale: 0.6 }, build(T) {
    const k = kit(T), g = new T.Group()
    k.cyl(g, 0.016, 0.02, 0.3, '#6a4524', 0, 0.06, 0, 6); k.cyl(g, 0.03, 0.02, 0.06, '#2a2a2e', 0, 0.22, 0, 6)
    k.cone(g, 0.04, 0.12, '#ff7a1a', 0, 0.3, 0, 5, null, { emit: '#ff5a00' }); k.cone(g, 0.022, 0.08, '#ffe14a', 0, 0.29, 0, 4, null, { emit: '#ffd000' })
    return g } },
  clipboard: { kind: 'hand', attach: { bone: 'leftHand', scale: 0.6 }, build(T) {
    const k = kit(T), g = new T.Group()
    k.box(g, 0.2, 0.27, 0.014, '#8a5a30', 0, 0, 0); k.box(g, 0.17, 0.23, 0.004, '#f4f1e6', 0, -0.005, 0.009); k.box(g, 0.06, 0.03, 0.02, '#b0b4bc', 0, 0.125, 0.012)
    for (let i = 0; i < 5; i++) k.box(g, 0.13, 0.006, 0.002, '#3a4a6a', 0, 0.07 - i * 0.04, 0.012)
    return g } },
  towel: { kind: 'body', attach: { bone: 'chest', anchor: 'neck' }, build(T) {
    const k = kit(T), g = new T.Group(), a = '#f2f2f2', b = '#e0407a'
    k.box(g, 0.2, 0.05, 0.12, a, 0, 0, 0); k.box(g, 0.05, 0.3, 0.025, a, -0.075, -0.15, 0.065); k.box(g, 0.05, 0.3, 0.025, b, 0.075, -0.15, 0.065)
    for (let i = 0; i < 3; i++) { k.box(g, 0.051, 0.025, 0.026, b, -0.075, -0.07 - i * 0.07, 0.066); k.box(g, 0.051, 0.025, 0.026, a, 0.075, -0.07 - i * 0.07, 0.066) }
    return g } },
  // ---- scene props: origin at the base centre, standing on y = 0 ----------------------------------------------------------
  sangria_bucket: { kind: 'scene', build(T) {
    const k = kit(T), g = new T.Group()
    k.cyl(g, 0.2, 0.15, 0.3, '#d8382f', 0, 0.15, 0, 10); k.cyl(g, 0.19, 0.19, 0.02, '#7a0c1c', 0, 0.28, 0, 10)
    for (let i = 0; i < 4; i++) { const a = i * 1.6; k.cyl(g, 0.05, 0.05, 0.012, '#f0a020', Math.cos(a) * 0.1, 0.3, Math.sin(a) * 0.1, 8) }
    for (const [x, c, r] of [[-0.05, '#f2f2f2', 0.2], [0.05, '#2fb6ff', -0.25]]) k.cyl(g, 0.007, 0.007, 0.28, c, x, 0.42, 0.02, 4, [0, 0, r])
    return g } },
  paella_pan: { kind: 'scene', build(T) {
    const k = kit(T), g = new T.Group()
    k.cyl(g, 0.34, 0.3, 0.05, '#2a2a2e', 0, 0.025, 0, 14); k.cyl(g, 0.31, 0.31, 0.04, '#e3b92f', 0, 0.06, 0, 14)
    k.box(g, 0.2, 0.02, 0.035, '#2a2a2e', 0.44, 0.04, 0); k.box(g, 0.2, 0.02, 0.035, '#2a2a2e', -0.44, 0.04, 0)
    for (let i = 0; i < 9; i++) { const a = i * 2.4, r = 0.05 + (i % 4) * 0.06; k.sph(g, 0.035, i % 3 ? '#e0502b' : '#4a8c3a', Math.cos(a) * r, 0.1, Math.sin(a) * r, [1, 0.8, 1]) }
    for (let i = 0; i < 4; i++) { const a = i * 1.57 + 0.4; k.cyl(g, 0.045, 0.045, 0.012, '#f2e24a', Math.cos(a) * 0.2, 0.095, Math.sin(a) * 0.2, 6) }
    return g } },
  flamingo_float: { kind: 'scene', build(T) {
    const k = kit(T), g = new T.Group(), pink = '#ff5fa8'
    k.tor(g, 0.45, 0.13, pink, 0, 0.13, 0, [Math.PI / 2, 0, 0]); k.tor(g, 0.45, 0.133, '#ffffff', 0, 0.13, 0, [Math.PI / 2, 0, 0], 0.7)
    k.cyl(g, 0.035, 0.05, 0.5, pink, 0.45, 0.42, 0, 6, [0, 0, -0.12]); k.sph(g, 0.075, pink, 0.5, 0.7, 0, [1.3, 1, 1])
    k.cone(g, 0.03, 0.12, '#2a2a2e', 0.6, 0.68, 0, 4, [0, 0, -Math.PI / 2]); k.sph(g, 0.012, '#ffffff', 0.54, 0.73, 0.045)
    return g } },
  gold_sack: { kind: 'scene', build(T) {
    const k = kit(T), g = new T.Group()
    const sack = k.sph(g, 0.22, '#9a7340', 0, 0.2, 0, [1, 1.05, 1]); k.cyl(g, 0.07, 0.1, 0.1, '#9a7340', 0, 0.42, 0, 7); k.cyl(g, 0.085, 0.085, 0.025, '#c9302c', 0, 0.38, 0, 7)
    const lbl = new T.Mesh(new T.PlaneGeometry(0.2, 0.2), new T.MeshPhongMaterial({ map: label(T, '€', '#9a7340', '#f2c200'), shininess: 6, specular: 0x0c0c0c })); lbl.position.set(0, 0.22, 0.205); g.add(lbl); void sack
    for (let i = 0; i < 6; i++) k.cyl(g, 0.04, 0.04, 0.012, '#f2c200', 0.25 + (i % 3) * 0.07, 0.006 + Math.floor(i / 3) * 0.012, 0.12 - i * 0.05, 8, null, { emit: '#a07a00' })
    return g } },
}

export const propNames = () => Object.keys(LIB)
export function makeProp(THREE, name) {
  const def = LIB[name]; if (!def) throw new Error(`ps2Props: no prop "${name}". Available: ${propNames().join(', ')}`)
  const g = def.build(THREE); g.name = `prop:${name}`; return g
}
