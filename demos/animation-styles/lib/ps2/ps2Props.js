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
    const k = `${c}|${o.emit || ''}|${o.alpha || ''}|${o.shine || ''}`; if (cache.has(k)) return cache.get(k)
    const m = new THREE.MeshPhongMaterial({ color: 0xffffff, map: muddy(THREE, HEX(c), 8, o.noise ?? 26), shininess: o.shine ? 45 : 4, specular: o.shine ? 0xffeebb : 0x0c0c0c, flatShading: true })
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
    for (const s of [-1, 1]) { k.box(g, 0.062, 0.04, 0.012, blk, s * 0.038, 0, 0.004); k.box(g, 0.054, 0.03, 0.004, '#2a3a66', s * 0.038, 0, 0.011, null, { shine: 45 }); k.box(g, 0.012, 0.012, 0.09, blk, s * 0.074, 0.005, -0.04) }
    k.box(g, 0.03, 0.008, 0.01, blk, 0, 0.01, 0.004); k.box(g, 0.158, 0.008, 0.012, blk, 0, 0.022, 0.004)
    return g } },
  crown: { kind: 'head', attach: { bone: 'head', anchor: 'top', off: [0, -0.03, 0] }, build(T) {
    const k = kit(T), g = new T.Group(), gold = '#e8b820'
    k.cyl(g, 0.088, 0.082, 0.05, gold, 0, 0.025, 0, 10, null, { shine: 45 })
    for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2; k.cone(g, 0.02, 0.06, gold, Math.cos(a) * 0.082, 0.078, Math.sin(a) * 0.082, 4, null, { shine: 45 }); k.sph(g, 0.011, i % 2 ? '#d02030' : '#2060d0', Math.cos(a) * 0.082, 0.112, Math.sin(a) * 0.082) }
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
    k.cyl(g, 0.043, 0.04, 0.115, '#e0a020', 0, 0, 0, 8, null, { shine: 45 }); k.cyl(g, 0.046, 0.046, 0.026, '#fbf6e6', 0, 0.065, 0, 8)
    k.tor(g, 0.03, 0.008, '#d8d8e0', 0.055, 0, 0, null, Math.PI * 2, { shine: 45 })
    return g } },
  phone: { kind: 'hand', attach: { bone: 'rightHand', scale: 0.75 }, build(T) {
    const k = kit(T), g = new T.Group()
    k.box(g, 0.07, 0.14, 0.01, '#14141a', 0, 0, 0, null, { shine: 45 }); k.box(g, 0.062, 0.122, 0.004, '#6fb8ff', 0, 0, 0.006, null, { emit: '#3a78c0', shine: 45 })
    return g } },
  torch: { kind: 'hand', attach: { bone: 'rightHand', scale: 0.6 }, build(T) {
    const k = kit(T), g = new T.Group()
    k.cyl(g, 0.016, 0.02, 0.3, '#6a4524', 0, 0.06, 0, 6); k.cyl(g, 0.03, 0.02, 0.06, '#2a2a2e', 0, 0.22, 0, 6, null, { shine: 45 })
    k.cone(g, 0.04, 0.12, '#ff7a1a', 0, 0.3, 0, 5, null, { emit: '#ff5a00' }); k.cone(g, 0.022, 0.08, '#ffe14a', 0, 0.29, 0, 4, null, { emit: '#ffd000' })
    return g } },
  clipboard: { kind: 'hand', attach: { bone: 'leftHand', scale: 0.6 }, build(T) {
    const k = kit(T), g = new T.Group()
    k.box(g, 0.2, 0.27, 0.014, '#8a5a30', 0, 0, 0); k.box(g, 0.17, 0.23, 0.004, '#f4f1e6', 0, -0.005, 0.009); k.box(g, 0.06, 0.03, 0.02, '#b0b4bc', 0, 0.125, 0.012, null, { shine: 45 })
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
    for (let i = 0; i < 6; i++) k.cyl(g, 0.04, 0.04, 0.012, '#f2c200', 0.25 + (i % 3) * 0.07, 0.006 + Math.floor(i / 3) * 0.012, 0.12 - i * 0.05, 8, null, { emit: '#a07a00', shine: 45 })
    return g } },
  // ---- detail props for INSERT shots (extreme close-ups on hands / objects): metal, glass and screens shine, paper and cloth stay matte ----------
  datafono: { kind: 'hand', attach: { bone: 'rightHand', scale: 0.8 }, build(T) {
    const k = kit(T), g = new T.Group()
    k.box(g, 0.075, 0.17, 0.032, '#2a2c32', 0, 0, 0, null, { shine: 45 }); k.box(g, 0.058, 0.044, 0.004, '#9be8a0', 0, 0.045, 0.018, null, { emit: '#4ab060', shine: 45 })
    for (let i = 0; i < 9; i++) k.box(g, 0.014, 0.011, 0.005, '#c8ccd4', -0.02 + (i % 3) * 0.02, -0.005 - Math.floor(i / 3) * 0.02, 0.018, null, { shine: 45 })
    k.box(g, 0.05, 0.008, 0.01, '#d82a2a', 0, -0.075, 0.017, null, { shine: 45 }); k.box(g, 0.064, 0.004, 0.034, '#101014', 0, 0.086, 0)
    return g } },
  billete: { kind: 'hand', attach: { bone: 'rightHand', scale: 1 }, build(T) {
    const k = kit(T), g = new T.Group()
    k.box(g, 0.07, 0.15, 0.002, '#7fb36e', 0, 0, 0); k.box(g, 0.058, 0.138, 0.0025, '#a4cf8a', 0, 0, 0); k.box(g, 0.02, 0.03, 0.003, '#4a7a3c', -0.015, 0.04, 0); k.box(g, 0.008, 0.14, 0.003, '#d8c860', 0.022, 0, 0, null, { shine: 45 })
    for (let i = 0; i < 3; i++) k.box(g, 0.03, 0.006, 0.003, '#4a7a3c', -0.005, -0.02 - i * 0.02, 0)
    return g } },
  lata: { kind: 'hand', attach: { bone: 'rightHand', scale: 0.9 }, build(T) {
    const k = kit(T), g = new T.Group()
    k.cyl(g, 0.033, 0.033, 0.12, '#d8281e', 0, 0, 0, 10, null, { shine: 45 }); k.cyl(g, 0.034, 0.034, 0.02, '#e8eaee', 0, 0.062, 0, 10, null, { shine: 45 }); k.cyl(g, 0.034, 0.034, 0.01, '#e8eaee', 0, -0.062, 0, 10, null, { shine: 45 })
    k.cyl(g, 0.034, 0.034, 0.03, '#f4f4f4', 0, 0.0, 0, 10); k.box(g, 0.012, 0.004, 0.012, '#b8bcc4', 0.012, 0.074, 0.01, null, { shine: 45 })
    return g } },
  vaso: { kind: 'hand', attach: { bone: 'rightHand', scale: 0.9 }, build(T) {
    const k = kit(T), g = new T.Group()
    k.cyl(g, 0.042, 0.034, 0.12, '#d6ecf2', 0, 0, 0, 10, null, { shine: 45 }); k.cyl(g, 0.039, 0.032, 0.085, '#e9a63a', 0, -0.012, 0, 10, null, { shine: 45, emit: '#5a3a08' })
    for (const [x, z] of [[-0.012, 0.008], [0.012, -0.006], [0.002, 0.016]]) k.box(g, 0.022, 0.022, 0.022, '#f2fafc', x, 0.034, z, [0.4, 0.5, 0.2], { shine: 45 })
    k.cyl(g, 0.005, 0.005, 0.1, '#e03a3a', 0.018, 0.05, 0, 5, [0, 0, -0.25])
    return g } },
  cigarro: { kind: 'hand', attach: { bone: 'rightHand', scale: 0.8 }, build(T) {
    const k = kit(T), g = new T.Group(), q = new T.Group()
    k.cyl(q, 0.0085, 0.0085, 0.085, '#f4f2ea', 0, 0.055, 0, 6); k.cyl(q, 0.0092, 0.0092, 0.03, '#d99a4a', 0, 0.0, 0, 6)
    k.cyl(q, 0.0088, 0.0088, 0.012, '#ff5a10', 0, 0.105, 0, 6, null, { emit: '#ff4000' }); k.cyl(q, 0.0082, 0.0082, 0.01, '#8a8a8a', 0, 0.116, 0, 6)
    q.rotation.z = 0.9; q.position.set(0.02, 0.01, 0); g.add(q)
    return g } },
  cadena_oro: { kind: 'body', attach: { bone: 'chest', anchor: 'neck', off: [0, -0.02, 0.02] }, build(T) {
    const k = kit(T), g = new T.Group(), gold = '#e8b820'
    k.tor(g, 0.1, 0.007, gold, 0, -0.04, 0.06, [0, 0, Math.PI], Math.PI, { shine: 45 })
    k.cyl(g, 0.02, 0.02, 0.008, gold, 0, -0.145, 0.07, 8, [Math.PI / 2, 0, 0], { shine: 45 }); k.sph(g, 0.011, '#d02030', 0, -0.145, 0.078, null, { shine: 45 })
    return g } },
  reloj_oro: { kind: 'hand', attach: { bone: 'leftHand', scale: 0.8 }, build(T) {
    const k = kit(T), g = new T.Group(), gold = '#e8b820'
    k.tor(g, 0.034, 0.007, gold, 0, 0, 0, [Math.PI / 2, 0, 0], Math.PI * 2, { shine: 45 }); k.cyl(g, 0.02, 0.02, 0.008, gold, 0, 0, 0.032, 10, [Math.PI / 2, 0, 0], { shine: 45 })
    k.cyl(g, 0.016, 0.016, 0.004, '#101418', 0, 0, 0.037, 10, [Math.PI / 2, 0, 0], { shine: 45 }); k.box(g, 0.002, 0.012, 0.002, '#f2f2f2', 0, 0.005, 0.04)
    return g } },
  // ================= SEGARRO EN EL JURASICO =================================================================================
  // ---- body: cross-body bag, origin at the chest anchor, +z = front, +y up (authored for a 0.36 m wide torso) ----------------
  bandolera: { kind: 'body', attach: { bone: 'chest', anchor: 'chest', off: [0, 0.12, -0.02] }, build(T) {
    const k = kit(T), g = new T.Group(), blk = '#16161a', flap = '#2a2a30'
    // strap: right shoulder (x +0.11) to left hip (x -0.2), a band on the front and one on the back
    const ang = -0.5, len = 0.7
    for (const z of [0.115, -0.115]) k.box(g, 0.04, len, 0.012, blk, -0.045, -0.12, z, [0, 0, ang])
    k.box(g, 0.05, 0.05, 0.25, blk, 0.115, 0.2, 0, [0, 0, 0])                   // strap over the shoulder
    // the bag itself rests on the left hip
    k.box(g, 0.2, 0.17, 0.09, blk, -0.2, -0.42, 0); k.box(g, 0.21, 0.07, 0.095, flap, -0.2, -0.36, 0); k.box(g, 0.03, 0.035, 0.1, '#8a8e96', -0.2, -0.385, 0, null, { shine: 45 })
    k.box(g, 0.02, 0.015, 0.1, '#e8e8e8', -0.2, -0.47, 0)
    return g } },
  // ---- head: cigarette in the corner of the mouth. Origin at the lips, +z forward. Chunky on purpose: a real one would be 1 pixel at PS2 resolution
  segarro: { kind: 'head', attach: { bone: 'head', anchor: 'eyes', off: [0.03, -0.088, 0.085], scale: 1.3 }, build(T) {
    const k = kit(T), g = new T.Group(), q = new T.Group(), R = Math.PI / 2 + 0.2
    k.cyl(q, 0.0085, 0.0085, 0.09, '#f1eee4', 0, 0.06, 0, 6)                       // paper
    k.cyl(q, 0.0092, 0.0092, 0.03, '#d99a4a', 0, 0.0, 0, 6)                        // filter
    k.cyl(q, 0.0088, 0.0088, 0.012, '#ff5a10', 0, 0.111, 0, 6, null, { emit: '#ff4000' })   // lit end
    k.cyl(q, 0.0082, 0.0082, 0.008, '#7a7a7a', 0, 0.12, 0, 6)                      // ash
    q.rotation.x = R; q.position.set(0, 0, 0.012); g.add(q)
    return g } },
  // same cigarette held between the fingers: origin at the grip
  segarro_mano: { kind: 'hand', attach: { bone: 'rightHand', scale: 0.8 }, build(T) {
    const k = kit(T), g = new T.Group(), q = new T.Group()
    k.cyl(q, 0.0085, 0.0085, 0.09, '#f1eee4', 0, 0.06, 0, 6); k.cyl(q, 0.0092, 0.0092, 0.03, '#d99a4a', 0, 0.0, 0, 6)
    k.cyl(q, 0.0088, 0.0088, 0.012, '#ff5a10', 0, 0.111, 0, 6, null, { emit: '#ff4000' }); k.cyl(q, 0.0082, 0.0082, 0.008, '#7a7a7a', 0, 0.12, 0, 6)
    q.rotation.z = 1.0; q.position.set(0.02, 0.01, 0); g.add(q)
    return g } },
  // ---- hand: classic flip lighter with a flame; origin at the grip, +y up ------------------------------------------------------
  lighter: { kind: 'hand', attach: { bone: 'rightHand', scale: 0.9 }, build(T) {
    const k = kit(T), g = new T.Group(), steel = '#c9ccd4'
    k.box(g, 0.036, 0.056, 0.014, steel, 0, 0, 0, null, { shine: 45 }); k.box(g, 0.038, 0.022, 0.016, '#b4b8c0', 0, 0.039, 0, null, { shine: 45 })
    k.cyl(g, 0.009, 0.009, 0.02, '#3a3a40', 0, 0.058, 0, 6)
    k.cone(g, 0.013, 0.05, '#ff8a1a', 0, 0.09, 0, 5, null, { emit: '#ff5a00' }); k.cone(g, 0.0075, 0.032, '#ffe14a', 0, 0.083, 0, 4, null, { emit: '#ffd000' })
    g.userData.flicker = true
    return g } },

  // ---- scene creatures: low-poly, flat matte colour + NearestFilter noise, built facing +z, feet on y = 0 ------------------------------
  // trex: 4 m tall, mouth wide open, tiny arms. Readable from every side: big wedge head, S-curved neck, tall digitigrade legs, striped flank, a tail that tapers.
  // userData.tick(t) breathes and swings the jaw a little.
  trex: { kind: 'scene', build(T) {
    const k = kit(T), g = new T.Group(), skin = '#587a3c', dark = '#2c4524', belly = '#d2c27c', stripe = '#8a5a2a', tooth = '#f1ead2'
    const torso = k.sph(g, 1, skin, 0, 2.1, -0.6, [0.74, 0.86, 1.5]); torso.rotation.x = -0.12            // chest higher than the hips
    k.sph(g, 1, belly, 0, 1.82, -0.25, [0.56, 0.62, 1.25])
    k.cone(g, 0.56, 3.5, skin, 0, 2.15, -3.7, 7, [-Math.PI / 2 + 0.16, 0, 0])                           // tail: thick at the hips, tapering, held out level
    k.cone(g, 0.26, 1.2, dark, 0, 2.1, -5.0, 6, [-Math.PI / 2 + 0.2, 0, 0])
    for (let i = 0; i < 7; i++) k.cone(g, 0.1, 0.28, dark, 0, 3.0 - i * 0.14, 0.75 - i * 0.55, 4)        // back spikes
    for (const s of [-1, 1]) {
      k.sph(g, 1, skin, s * 0.7, 1.7, -0.6, [0.42, 0.9, 0.68])                                           // thigh
      k.cyl(g, 0.2, 0.12, 1.2, skin, s * 0.7, 0.85, -0.2, 7, [0.6, 0, 0])                                // shin sloping forward
      k.cyl(g, 0.09, 0.11, 0.7, skin, s * 0.7, 0.4, -0.55, 6, [-0.55, 0, 0])                             // lower leg back to the ankle
      k.box(g, 0.34, 0.14, 0.75, skin, s * 0.7, 0.07, 0.0)                                                // foot
      for (let j = 0; j < 3; j++) k.cone(g, 0.075, 0.34, tooth, s * 0.7 + (j - 1) * 0.13, 0.1, 0.44, 4, [Math.PI / 2, 0, 0])
      k.cyl(g, 0.06, 0.09, 0.6, skin, s * 0.56, 2.25, 1.0, 6, [1.0, 0, 0])                               // short arm
      for (let j = 0; j < 2; j++) k.cone(g, 0.03, 0.17, tooth, s * 0.56 + (j - 0.5) * 0.07, 2.05, 1.3, 4, [Math.PI / 2, 0, 0])
    }
    k.cyl(g, 0.4, 0.62, 1.0, skin, 0, 2.7, 0.7, 8, [0.35, 0, 0]); k.cyl(g, 0.36, 0.42, 1.0, skin, 0, 3.4, 1.15, 8, [-0.25, 0, 0])   // S-curved neck
    const head = new T.Group(); g.add(head)
    k.box(head, 1.0, 0.72, 1.6, skin, 0, 3.7, 2.1); k.box(head, 0.78, 0.5, 0.5, skin, 0, 3.62, 3.05); k.box(head, 1.1, 0.16, 0.6, dark, 0, 4.12, 1.7)   // skull, snout, brow
    k.box(head, 0.4, 0.22, 0.3, '#c9b27a', 0, 3.78, 3.3)                                                  // nose
    for (const s of [-1, 1]) { k.sph(head, 0.11, '#e8c030', s * 0.51, 3.95, 1.9); k.sph(head, 0.05, '#111111', s * 0.56, 3.95, 1.99); k.box(head, 0.06, 0.04, 0.05, dark, s * 0.2, 3.72, 3.3) }
    for (let i = 0; i < 6; i++) for (const s of [-1, 1]) k.cone(head, 0.05, 0.19, tooth, s * 0.36, 3.3, 1.55 + i * 0.28, 4, [Math.PI, 0, 0])
    const jaw = new T.Group(); jaw.position.set(0, 3.38, 1.45); g.add(jaw)                                    // pivot at the hinge; opened 0.5 rad
    k.box(jaw, 0.74, 0.24, 1.5, skin, 0, -0.02, 0.75); k.box(jaw, 0.5, 0.06, 1.2, '#a02030', 0, 0.1, 0.7)
    for (let i = 0; i < 5; i++) for (const s of [-1, 1]) k.cone(jaw, 0.045, 0.17, tooth, s * 0.3, 0.16, 0.3 + i * 0.25, 4)
    jaw.rotation.x = 0.5
    g.userData.tick = (t) => { jaw.rotation.x = 0.5 + Math.sin(t * 3.1) * 0.06; head.position.y = Math.sin(t * 1.6) * 0.02 }
    return g } },
  // triceratops: about 3.8 m long, 2 m high, scared/uncomfortable face (round white eyes with tiny pupils, worried brows, a sweat drop).
  // Seen from the side: long barrel body on four thick legs, a thick frill that rises behind the head, three horns.
  triceratops: { kind: 'scene', build(T) {
    const k = kit(T), g = new T.Group(), skin = '#7f9468', frill = '#c06a42', horn = '#efe6c8', dark = '#1b1b1b'
    k.sph(g, 1, skin, 0, 1.45, -0.7, [0.95, 0.85, 1.7]); k.sph(g, 1, '#aebb8c', 0, 1.15, -0.55, [0.7, 0.55, 1.45])
    k.cone(g, 0.42, 1.8, skin, 0, 1.3, -3.0, 6, [-Math.PI / 2 + 0.05, 0, 0])
    for (const [x, z] of [[-0.68, 0.45], [0.68, 0.45], [-0.68, -1.7], [0.68, -1.7]]) { k.cyl(g, 0.27, 0.3, 1.05, skin, x, 0.53, z, 7); k.box(g, 0.46, 0.12, 0.54, '#4e5a44', x, 0.06, z + 0.06) }
    // head, beak, frill
    k.box(g, 0.98, 0.82, 1.1, skin, 0, 1.5, 1.35); k.box(g, 0.52, 0.42, 0.5, '#c9b27a', 0, 1.3, 2.05); k.cone(g, 0.13, 0.32, '#c9b27a', 0, 1.4, 2.4, 4, [Math.PI / 2, 0, 0])
    const fr = k.cyl(g, 1.0, 1.0, 0.34, frill, 0, 2.05, 0.7, 8, [Math.PI / 2 - 0.3, 0, 0]); fr.scale.set(1, 1, 1.1)   // thick, steep: reads as a fan from the side
    for (let i = 0; i < 9; i++) { const a = (i / 9) * Math.PI - 0.1; k.cone(g, 0.08, 0.2, '#7a3a28', Math.cos(a) * 0.98, 2.05 + Math.sin(a) * 0.62, 0.52 - Math.sin(a) * 0.18, 4) }
    for (const [x, y, z] of [[0.3, 2.15, 0.9], [-0.4, 2.0, 0.95], [0.0, 2.4, 0.75], [0.52, 1.85, 1.0], [-0.2, 1.75, 1.05]]) k.cyl(g, 0.08, 0.08, 0.04, '#f2d27a', x, y, z, 6, [Math.PI / 2 - 0.3, 0, 0])
    for (const s of [-1, 1]) k.cone(g, 0.11, 1.0, horn, s * 0.36, 2.15, 1.75, 5, [0.95, 0, s * 0.12])     // brow horns
    k.cone(g, 0.12, 0.42, horn, 0, 1.7, 2.05, 5, [0.9, 0, 0])                                          // nose horn
    // the face: wide eyes, tiny pupils, brows slanted up towards the middle, small wobbly mouth, one sweat drop
    for (const s of [-1, 1]) {
      k.sph(g, 0.16, '#fbfbf2', s * 0.5, 1.65, 1.8); k.sph(g, 0.055, dark, s * 0.53, 1.63, 1.95); k.box(g, 0.28, 0.05, 0.05, dark, s * 0.49, 1.9, 1.82, [0, 0, -s * 0.45])
    }
    const mouth = k.box(g, 0.36, 0.07, 0.04, dark, 0, 1.18, 2.31, [0, 0, 0.12]); k.sph(g, 0.06, '#7fb8ff', 0.7, 2.0, 1.55, [0.7, 1.2, 0.7])
    g.userData.tick = (t) => { mouth.rotation.z = Math.sin(t * 9) * 0.18; g.rotation.z = Math.sin(t * 7) * 0.012 }   // a little trembling
    return g } },
  // raptors_pack: 3 velociraptors in single file, walking along the pack's +z. Aim them with props.<id>.path (the engine turns the pack to face its motion).
  raptors_pack: { kind: 'scene', build(T) {
    const k = kit(T), g = new T.Group(), legs = [], bobs = []
    const raptor = (col, stripe, ox, oz, sc, ph) => {
      const r = new T.Group(), tooth = '#f1ead2'
      k.sph(r, 1, col, 0, 0.8, 0, [0.2, 0.27, 0.5]); k.cone(r, 0.14, 1.2, col, 0, 0.78, -1.0, 5, [-Math.PI / 2 - 0.05, 0, 0])
      for (const z of [-0.22, 0, 0.22]) k.box(r, 0.3, 0.04, 0.08, stripe, 0, 1.05 - Math.abs(z) * 0.2, z); for (const z of [-0.7, -1.0]) k.box(r, 0.12, 0.04, 0.08, stripe, 0, 0.82, z)
      k.cyl(r, 0.07, 0.1, 0.5, col, 0, 1.12, 0.46, 6, [0.8, 0, 0]); k.box(r, 0.17, 0.15, 0.36, col, 0, 1.33, 0.76); k.box(r, 0.12, 0.04, 0.3, col, 0, 1.22, 0.8, [0.2, 0, 0])
      for (const s of [-1, 1]) { k.sph(r, 0.032, '#f2c200', s * 0.088, 1.37, 0.72); k.sph(r, 0.016, '#111111', s * 0.1, 1.37, 0.75); for (let j = 0; j < 3; j++) k.cone(r, 0.012, 0.05, tooth, s * 0.05, 1.21, 0.7 + j * 0.08, 3, [Math.PI, 0, 0]) }
      for (const s of [-1, 1]) {
        const lg = new T.Group(); lg.position.set(s * 0.14, 0.78, 0); r.add(lg)
        k.cyl(lg, 0.075, 0.05, 0.42, col, 0, -0.14, 0.05, 6, [-0.35, 0, 0]); k.cyl(lg, 0.04, 0.03, 0.42, col, 0, -0.45, -0.02, 5, [0.3, 0, 0])
        k.box(lg, 0.07, 0.04, 0.22, col, 0, -0.74, 0.08); k.cone(lg, 0.022, 0.12, tooth, 0, -0.68, 0.2, 4, [Math.PI / 2 + 0.9, 0, 0])   // sickle claw
        legs.push({ lg, s, ph })
        k.cyl(r, 0.03, 0.04, 0.3, col, s * 0.18, 0.85, 0.34, 4, [1.0, 0, 0]); k.cone(r, 0.015, 0.1, tooth, s * 0.18, 0.74, 0.5, 3, [Math.PI / 2, 0, 0])
      }
      r.position.set(ox, 0, oz); r.scale.setScalar(sc); g.add(r); bobs.push({ r, ph })
    }
    raptor('#b5651d', '#3a2a1a', 0, 0, 1.0, 0); raptor('#8a8f3a', '#2b3016', 0.7, -1.4, 0.92, 2.1); raptor('#a64a2a', '#2a1410', -0.6, -2.5, 0.86, 4.2)
    // tick(t, { moving }): legs swing and bodies bob only while the pack is on the move; at rest they just breathe
    g.userData.tick = (t, o = {}) => {
      const m = o.moving ? 1 : 0
      for (const { lg, s, ph } of legs) lg.rotation.x = Math.sin(t * 10 + ph + (s > 0 ? Math.PI : 0)) * 0.75 * m
      for (const { r, ph } of bobs) r.position.y = m ? Math.abs(Math.sin(t * 10 + ph)) * 0.06 : Math.sin(t * 2 + ph) * 0.006
    }
    return g } },
  // meteorite: smoking crater with a giant glowing rock and a warm point light (flickers deterministically with t)
  meteorite: { kind: 'scene', build(T) {
    const k = kit(T), g = new T.Group()
    const ico = (r, c, x, y, z, sc, o, det = 0) => { const m = new T.Mesh(new T.IcosahedronGeometry(r, det), k.mat(c, o)); m.position.set(x, y, z); if (sc) m.scale.set(...sc); g.add(m); return m }
    k.cyl(g, 2.6, 2.9, 0.12, '#1c1411', 0, 0.06, 0, 10)                                       // scorched ground
    k.tor(g, 2.1, 0.42, '#4a3626', 0, 0.28, 0, [Math.PI / 2, 0, 0], Math.PI * 2, { noise: 40 }) // crater rim
    for (let i = 0; i < 9; i++) { const a = i * 0.7; ico(0.22 + (i % 3) * 0.1, i % 2 ? '#5a4632' : '#3a2c22', Math.cos(a) * 2.5, 0.2, Math.sin(a) * 2.5) }
    const rock = ico(1.25, '#ff6a20', 0, 1.0, 0, [1, 0.9, 1.05], { emit: '#ff3a00' }); rock.rotation.set(0.4, 0.6, 0.2)
    const crust = ico(1.3, '#3a2420', 0, 1.05, 0, [0.92, 0.82, 0.98], { noise: 40 }); crust.rotation.set(1.1, 0.2, 0.5)   // dark crust patches over the glow
    ico(0.5, '#ffb030', 0.5, 1.7, 0.4, null, { emit: '#ff8a00' }); ico(0.35, '#ff4a10', -0.7, 0.55, 0.9, null, { emit: '#ff2a00' })
    const smoke = [], sm = k.mat('#5a504a', { noise: 20 }); sm.transparent = true; sm.depthWrite = false
    for (let i = 0; i < 6; i++) { const s = new T.Mesh(new T.IcosahedronGeometry(0.5, 0), sm); g.add(s); smoke.push(s) }
    const emb = []; for (let i = 0; i < 10; i++) { const e = new T.Mesh(new T.BoxGeometry(0.07, 0.07, 0.07), k.mat('#ffb030', { emit: '#ff8a00' })); g.add(e); emb.push(e) }
    const light = new T.PointLight(0xff6a1a, 3.2, 16, 1.3); light.position.set(0, 1.9, 1.2); g.add(light)
    g.userData.tick = (t) => {
      smoke.forEach((s, i) => { const u = (t * 0.22 + i / smoke.length) % 1; s.position.set(Math.sin(i * 2.1 + u * 3) * 0.6 + u * 0.8, 1.8 + u * 4.2, Math.cos(i * 1.7) * 0.6); s.scale.setScalar(0.35 + u * 1.1); sm.opacity = 0.75 })
      emb.forEach((e, i) => { const u = (t * 0.5 + i / emb.length) % 1; e.position.set(Math.sin(i * 3.3) * (0.8 + u), 1.4 + u * 3, Math.cos(i * 2.9) * (0.8 + u)); e.scale.setScalar(1 - u) })
      light.intensity = 3.2 + Math.sin(t * 13) * 0.5 + Math.sin(t * 29) * 0.3
    }
    return g } },
}

export const propNames = () => Object.keys(LIB)
export function makeProp(THREE, name) {
  const def = LIB[name]; if (!def) throw new Error(`ps2Props: no prop "${name}". Available: ${propNames().join(', ')}`)
  const g = def.build(THREE); g.name = `prop:${name}`; return g
}
