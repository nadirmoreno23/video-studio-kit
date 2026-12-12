// ps2ModelLoader: .glb -> normalised, PS2-looking, animatable character. One reusable cast for every video.
//   const c = await loadCharacter(THREE, 'barry', registry, castEntry)   // or loadProp(THREE, 'paella', registry, { prop })
//   c.root            Object3D, feet on y=0, height = targetHeight
//   c.clips / c.logical / c.proc   clips by name / logical clip per animation name / procedural layer per animation name
//   c.bones           { head, chest, handR, slotR, ... } found by role in ANY rig (ps2Rig.js)
//   c.setTint(match, color)  c.lerpTint(match, from, to, u)  match = zone name ('skin'), 'a|b', or material-name regexp, '*' = all
//   c.attachProp(spec)  stick a library prop (ps2Props.js) to a bone;  c.anchors  measured head/eyes/chest points
//   c.fallback        true when the .glb was missing and a mannequin stands in
//
// "Costumes": one base actor (archetype) becomes any character from the scene json. cast.<id> = {
//     base: "actor_male_casual",
//     outfit: { colors: { skin, hair, shirt, pants, shoes }, logo: "flag_uk" | "crest" | { kind: "text", text: "€" }, hide: "regex", show: "regex" },
//     attach: ["sunglasses", { prop: "beer_mug", bone: "rightHand", off: [0, 0, 0], rot: [0, 0, 0], scale: 1 }] }
import { findBones, resolveBoneName, retargetClip } from './ps2Rig.js'
import { LIB, makeProp, propNames } from './ps2Props.js'
import { detailMaterials } from './ps2Textures.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js'

let _loader
function loader(THREE) {
  if (_loader) return _loader
  const draco = new DRACOLoader(); draco.setDecoderPath('./node_modules/three/examples/jsm/libs/draco/gltf/')
  _loader = new GLTFLoader(); _loader.setDRACOLoader(draco); _loader.setMeshoptDecoder(MeshoptDecoder)
  return _loader
}

async function exists(url) {
  try { const r = await fetch(url, { method: 'HEAD' }); return r.ok } catch { return false }
}

// ---- PS2 look ----------------------------------------------------------------------------------------------------
export function ps2Texture(THREE, tex) {
  if (!tex) return tex
  tex.minFilter = THREE.NearestFilter; tex.magFilter = THREE.NearestFilter
  tex.generateMipmaps = false; tex.anisotropy = 1; tex.needsUpdate = true
  return tex
}

// glossy PBR -> matte console material. Keeps the original map/colour, alpha cut-outs (hair cards) stay hard-edged.
export function toPS2Material(THREE, m) {
  if (!m || m.userData?.ps2) return m
  const mat = new THREE.MeshPhongMaterial({
    name: m.name, color: (m.color || new THREE.Color(0xffffff)).clone(), map: ps2Texture(THREE, m.map || null),
    emissive: m.emissive ? m.emissive.clone() : new THREE.Color(0), emissiveMap: ps2Texture(THREE, m.emissiveMap || null),
    shininess: 4, specular: new THREE.Color(0x0c0c0c), side: m.side, vertexColors: !!m.vertexColors,
    alphaTest: m.alphaTest || ((m.transparent || m.alphaMap) ? 0.5 : 0), transparent: false,
  })
  if (m.map) mat.map.colorSpace = m.map.colorSpace
  mat.userData = { ps2: true, baseColor: mat.color.clone() }
  return mat
}

function applyPS2(THREE, root) {
  const mats = []
  root.traverse((o) => {
    if (!o.isMesh) return
    o.castShadow = o.receiveShadow = false; o.frustumCulled = false
    const list = Array.isArray(o.material) ? o.material : [o.material]
    const out = list.map((m) => { const n = toPS2Material(THREE, m); if (!mats.includes(n)) mats.push(n); return n })
    o.material = Array.isArray(o.material) ? out : out[0]
  })
  return mats
}

// scale to targetHeight and put the soles on y = 0, centred on x/z. Works for Mixamo / Tripo3D / Sketchfab scale chaos.
export function normalize(THREE, root, targetHeight) {
  root.updateMatrixWorld(true)
  const box = new THREE.Box3().setFromObject(root, true), size = box.getSize(new THREE.Vector3())
  if (!(size.y > 1e-6)) return
  const k = targetHeight / size.y
  const wrap = new THREE.Group(); wrap.name = 'ps2-normalize'
  const inner = root.children.slice(); inner.forEach((c) => wrap.add(c)); root.add(wrap)
  wrap.scale.setScalar(k)
  const c = box.getCenter(new THREE.Vector3())
  wrap.position.set(-c.x * k, -box.min.y * k, -c.z * k)
  root.updateMatrixWorld(true)
}

// ---- zones: recolour regions of a palette-textured rig -------------------------------------------------------------
// KayKit-style rigs paint every part from one small palette atlas (a grid of flat gradient cells). A "zone" is a named list of
// cells ("skin": [0], "hair": [1], ...). Each actor gets its own copy of the atlas, so two actors of the same base can wear
// different colours, and a zone can be animated every frame (Barry going from pale to shrimp red).
class ZoneTexture {
  constructor(THREE, srcTex, zones, grid = [8, 4], rowFlip = false) {
    const img = srcTex.image, W = img.width, H = img.height
    this.THREE = THREE; this.grid = grid; this.rowFlip = rowFlip
    this.cv = document.createElement('canvas'); this.cv.width = W; this.cv.height = H
    this.ctx = this.cv.getContext('2d', { willReadFrequently: true }); this.ctx.drawImage(img, 0, 0)
    this.cw = W / grid[0]; this.ch = H / grid[1]
    this.zones = {}; this.cur = {}
    for (const [name, cells] of Object.entries(zones)) this.zones[name] = cells.map((i) => this._cell(i))
    this.tex = new THREE.CanvasTexture(this.cv)
    this.tex.flipY = srcTex.flipY; this.tex.colorSpace = srcTex.colorSpace
    this.tex.magFilter = this.tex.minFilter = THREE.NearestFilter; this.tex.generateMipmaps = false; this.tex.anisotropy = 1
  }
  _cell(i) {
    const [gx, gy] = this.grid, col = i % gx, row = this.rowFlip ? gy - 1 - Math.floor(i / gx) : Math.floor(i / gx)
    const x = col * this.cw, y = row * this.ch, orig = this.ctx.getImageData(x, y, this.cw, this.ch), d = orig.data
    let s = 0, n = 0; for (let p = 0; p < d.length; p += 4) { s += 0.299 * d[p] + 0.587 * d[p + 1] + 0.114 * d[p + 2]; n++ }
    return { x, y, orig, avg: Math.max(24, s / n) }
  }
  // paint a zone with `color` (hex / css / THREE.Color): keeps the cell's own light-to-dark gradient
  set(name, color) {
    const cells = this.zones[name]; if (!cells) return false
    const c = color && color.isColor ? color : new this.THREE.Color(color), hex = c.getHex()
    if (this.cur[name] === hex) return true
    this.cur[name] = hex
    const r = (hex >> 16) & 255, g = (hex >> 8) & 255, b = hex & 255
    for (const cell of cells) {
      const out = new ImageData(this.cw, this.ch), s = cell.orig.data, d = out.data
      for (let p = 0; p < s.length; p += 4) {
        const k = Math.min(2.2, (0.299 * s[p] + 0.587 * s[p + 1] + 0.114 * s[p + 2]) / cell.avg)
        d[p] = Math.min(255, r * k); d[p + 1] = Math.min(255, g * k); d[p + 2] = Math.min(255, b * k); d[p + 3] = s[p + 3]
      }
      this.ctx.putImageData(out, cell.x, cell.y)
    }
    this.tex.needsUpdate = true; return true
  }
  reset(name) {
    const cells = this.zones[name]; if (!cells) return
    delete this.cur[name]; for (const c of cells) this.ctx.putImageData(c.orig, c.x, c.y); this.tex.needsUpdate = true
  }
  // paint every cell with a hue + its index number (find out which cell is the shirt, the hair, ...)
  debugCells() {
    const [gx, gy] = this.grid, x = this.ctx
    for (let i = 0; i < gx * gy; i++) {
      const col = i % gx, row = this.rowFlip ? gy - 1 - Math.floor(i / gx) : Math.floor(i / gx)
      x.fillStyle = `hsl(${(i * 47) % 360},70%,55%)`; x.fillRect(col * this.cw, row * this.ch, this.cw, this.ch)
      x.fillStyle = '#000'; x.font = `bold ${this.ch * 0.5}px sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(String(i), col * this.cw + this.cw / 2, row * this.ch + this.ch / 2)
    }
    this.tex.needsUpdate = true
  }
}

// ---- material zones: textured rigs (Mixamo) with one material per garment. archetype.materials = { skin: "Body", shirt: "Top", ... } (regex per zone).
// A zone colour replaces the texture's hue but keeps its detail: the map is turned into a neutral grey shading map once, and the colour multiplies it.
function neutralMap(THREE, m) {
  if (m.userData.neutral) return m.userData.neutral
  const img = m.map?.image; if (!img) return null
  const c = document.createElement('canvas'); c.width = img.width; c.height = img.height
  const x = c.getContext('2d'); x.drawImage(img, 0, 0)
  const d = x.getImageData(0, 0, c.width, c.height), p = d.data
  let sum = 0, n = 0
  for (let i = 0; i < p.length; i += 4) if (p[i + 3] > 8) { sum += 0.2126 * p[i] + 0.7152 * p[i + 1] + 0.0722 * p[i + 2]; n++ }
  const mean = sum / Math.max(1, n) || 1
  for (let i = 0; i < p.length; i += 4) { const l = (0.2126 * p[i] + 0.7152 * p[i + 1] + 0.0722 * p[i + 2]) / mean * 204; p[i] = p[i + 1] = p[i + 2] = Math.min(255, l) }
  x.putImageData(d, 0, 0)
  const t = new THREE.CanvasTexture(c); const o = m.map
  t.flipY = o.flipY; t.wrapS = o.wrapS; t.wrapT = o.wrapT; t.colorSpace = o.colorSpace; t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; t.anisotropy = 1
  m.userData.origMap = m.map; m.userData.neutral = t; return t
}
function materialZones(mats, table) {
  const out = {}
  for (const [zone, rx] of Object.entries(table || {})) { const re = new RegExp(rx, 'i'), hit = mats.filter((m) => re.test(m.name || '')); if (hit.length) out[zone] = hit }
  return out
}

// ---- tint: zones first, then material-name regexps (older scenes / plain .glb) ------------------------------------
function tintApi(THREE, mats, skinNames, zt, mz = {}) {
  const pickMZ = (match) => (match === '*' || match instanceof RegExp ? [] : String(match || skinNames.join('|')).split('|').map((q) => q.trim()).filter((q) => mz[q]))
  const mzSet = (names, color) => names.forEach((n) => mz[n].forEach((m) => { const t = neutralMap(THREE, m); if (t) m.map = t; m.color.copy(color).multiplyScalar(1 / 0.8); m.needsUpdate = true }))
  const mzReset = (names) => names.forEach((n) => mz[n].forEach((m) => { if (m.userData.origMap) m.map = m.userData.origMap; m.color.set(0xffffff); m.needsUpdate = true }))
  const pickMats = (match) => {
    if (match === '*') return mats
    const re = match instanceof RegExp ? match : new RegExp(String(match || skinNames.join('|')), 'i')
    return mats.filter((m) => re.test(m.name || ''))
  }
  const pickZones = (match) => {
    if (!zt || match === '*' || match instanceof RegExp) return []
    return String(match || skinNames.join('|')).split('|').map((s) => s.trim()).filter((s) => zt.zones[s])
  }
  const col = (c) => (c && c.isColor ? c : new THREE.Color(c))
  return {
    mats, zt,
    mz,
    setTint(match, color) { const q = pickMZ(match); if (q.length) return mzSet(q, col(color)); const z = pickZones(match); if (z.length) z.forEach((n) => zt.set(n, col(color))); else pickMats(match).forEach((m) => m.color.copy(col(color))) },
    lerpTint(match, from, to, u) {
      const a = col(from), b = col(to), k = Math.max(0, Math.min(1, u)), q = pickMZ(match), z = pickZones(match)
      if (q.length) return mzSet(q, a.clone().lerp(b, k))
      if (z.length) { const c = a.clone().lerp(b, k); z.forEach((n) => zt.set(n, c)) } else pickMats(match).forEach((m) => m.color.copy(a).lerp(b, k))
    },
    resetTint(match) { const q = pickMZ(match); if (q.length) return mzReset(q); const z = pickZones(match); if (z.length) z.forEach((n) => zt.reset(n)); else pickMats(match).forEach((m) => m.color.copy(m.userData.baseColor || m.color)) },
  }
}

// ---- fallback mannequin (clean, neutral; has the same named joints the animation layer looks for) -----------------
export function makeMannequin(THREE, colorHex = '#d8d8d8', height = 1.75) {
  const root = new THREE.Group(); root.name = 'mannequin'
  const mk = (c) => new THREE.MeshPhongMaterial({ name: 'skin', color: new THREE.Color(c), shininess: 6, specular: 0x0c0c0c, flatShading: false })
  const skin = mk(colorHex), cloth = mk('#5a6470'); cloth.name = 'cloth'
  const part = (geo, mat, x, y, z, name) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); if (name) m.name = name; return m }
  const hips = new THREE.Group(); hips.name = 'Hips'; hips.position.y = 0.95; root.add(hips)
  const spine = new THREE.Group(); spine.name = 'Spine'; hips.add(spine)
  spine.add(part(new THREE.CapsuleGeometry(0.17, 0.34, 3, 8), cloth, 0, 0.3, 0))
  const head = new THREE.Group(); head.name = 'Head'; head.position.y = 0.66; spine.add(head)
  head.add(part(new THREE.SphereGeometry(0.115, 10, 8), skin, 0, 0.1, 0))
  const jaw = new THREE.Group(); jaw.name = 'Jaw'; jaw.position.set(0, 0.05, 0.07); head.add(jaw)
  jaw.add(part(new THREE.BoxGeometry(0.08, 0.025, 0.05), mk('#3a1a1a'), 0, -0.02, 0.02))
  for (const [s, n] of [[-1, 'LeftArm'], [1, 'RightArm']]) {
    const arm = new THREE.Group(); arm.name = n; arm.position.set(s * 0.22, 0.56, 0); spine.add(arm)
    arm.add(part(new THREE.CapsuleGeometry(0.05, 0.5, 3, 6), skin, 0, -0.28, 0)); arm.rotation.z = s * 0.1
  }
  for (const [s, n] of [[-1, 'LeftLeg'], [1, 'RightLeg']]) {
    const leg = new THREE.Group(); leg.name = n; leg.position.set(s * 0.09, 0, 0); hips.add(leg)
    leg.add(part(new THREE.CapsuleGeometry(0.065, 0.7, 3, 6), cloth, 0, -0.45, 0))
  }
  normalize(THREE, root, height)
  return root
}

function propFallback(THREE, kind, h) {
  const g = new THREE.Group(); const m = (c) => new THREE.MeshPhongMaterial({ color: c, shininess: 6, specular: 0x0c0c0c })
  if (kind === 'paella') {
    const pan = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.3, 0.05, 14), m(0x2a2a2e)); pan.position.y = 0.025; g.add(pan)
    const rice = new THREE.Mesh(new THREE.CylinderGeometry(0.31, 0.31, 0.04, 14), m(0xe3b92f)); rice.position.y = 0.06; g.add(rice)
    for (let i = 0; i < 9; i++) { const a = i * 2.4, r = 0.05 + (i % 4) * 0.06; const b = new THREE.Mesh(new THREE.SphereGeometry(0.035, 5, 4), m(i % 3 ? 0xd9442b : 0x4a8c3a)); b.position.set(Math.cos(a) * r, 0.1, Math.sin(a) * r); g.add(b) }
  } else {
    const b = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.15, 0.3, 10), m(0xd8382f)); b.position.y = 0.15; g.add(b)
    const f = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.02, 10), m(0x8a1018)); f.position.y = 0.28; g.add(f)
    for (let i = 0; i < 4; i++) { const o = new THREE.Mesh(new THREE.SphereGeometry(0.05, 5, 4), m(0xf0a020)); o.position.set(Math.cos(i * 1.6) * 0.1, 0.32, Math.sin(i * 1.6) * 0.1); g.add(o) }
  }
  normalize(THREE, g, h); return g
}

// ---- chest logo (flag / crest / text) -> little nearest-filtered decal ---------------------------------------------
function logoTexture(THREE, spec) {
  const o = typeof spec === 'string' ? { kind: spec } : spec, W = 48, H = 32
  const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d'); x.imageSmoothingEnabled = false
  const col = o.colors || []
  if (o.kind === 'flag_uk') {
    const w = 48, h = 32; x.fillStyle = '#012169'; x.fillRect(0, 0, w, h)
    x.lineCap = 'butt'; x.strokeStyle = '#fff'; x.lineWidth = 6; x.beginPath(); x.moveTo(0, 0); x.lineTo(w, h); x.moveTo(w, 0); x.lineTo(0, h); x.stroke()
    x.strokeStyle = '#c8102e'; x.lineWidth = 2.5; x.beginPath(); x.moveTo(0, 0); x.lineTo(w, h); x.moveTo(w, 0); x.lineTo(0, h); x.stroke()
    x.fillStyle = '#fff'; x.fillRect(w / 2 - 6, 0, 12, h); x.fillRect(0, h / 2 - 5, w, 10)
    x.fillStyle = '#c8102e'; x.fillRect(w / 2 - 3.5, 0, 7, h); x.fillRect(0, h / 2 - 3, w, 6)
  } else if (o.kind === 'flag_es') {
    x.fillStyle = '#c60b1e'; x.fillRect(0, 0, W, H); x.fillStyle = '#ffc400'; x.fillRect(0, H / 4, W, H / 2)
  } else if (o.kind === 'stripes') {
    // three white tracksuit stripes, leaning (colours: [stripe])
    x.clearRect(0, 0, W, H); x.fillStyle = col[0] || '#f4f4f4'; for (let i = 0; i < 3; i++) { x.beginPath(); x.moveTo(6 + i * 11, 0); x.lineTo(12 + i * 11, 0); x.lineTo(6 + i * 11 + 10, H); x.lineTo(i * 11 + 4, H); x.closePath(); x.fill() }
  } else if (o.kind === 'crest') {
    const a = col[0] || '#0b2a5b', b = col[1] || '#d9b53a'
    x.clearRect(0, 0, W, H); x.fillStyle = b; x.beginPath(); x.moveTo(10, 1); x.lineTo(38, 1); x.lineTo(38, 17); x.quadraticCurveTo(38, 27, 24, 31); x.quadraticCurveTo(10, 27, 10, 17); x.closePath(); x.fill()
    x.fillStyle = a; x.beginPath(); x.moveTo(13, 4); x.lineTo(35, 4); x.lineTo(35, 17); x.quadraticCurveTo(35, 25, 24, 28); x.quadraticCurveTo(13, 25, 13, 17); x.closePath(); x.fill()
    x.fillStyle = b; x.fillRect(22, 5, 4, 22); x.fillRect(14, 11, 20, 4); x.fillStyle = '#fff'; x.fillRect(16, 6, 4, 4); x.fillRect(28, 6, 4, 4)
  } else {
    x.fillStyle = o.bg || 'rgba(0,0,0,0)'; x.fillRect(0, 0, W, H); x.fillStyle = o.fg || '#fff'; x.font = `bold ${o.size || 22}px sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(o.text || '?', W / 2, H / 2 + 1)
  }
  const t = new THREE.CanvasTexture(c); t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; t.colorSpace = THREE.SRGBColorSpace
  return { tex: t, aspect: W / H }
}

// ---- anchors: where the head / eyes / chest are, measured from the meshes (works for any rig) --------------------------
function measure(THREE, root, eyeLine = 0.44) {
  root.updateMatrixWorld(true)
  let head = null, body = null
  root.traverse((o) => { if (!o.isMesh) return; if (!head && /head|face/i.test(o.name)) head = o; else if (!body && /body|torso|chest/i.test(o.name)) body = o })
  const whole = new THREE.Box3().setFromObject(root, true), wh = whole.max.y - whole.min.y
  const hb = head ? new THREE.Box3().setFromObject(head, true) : new THREE.Box3(new THREE.Vector3(whole.min.x * 0.2, whole.max.y - wh * 0.14, whole.min.z * 0.2), whole.max.clone().multiply(new THREE.Vector3(0.2, 1, 0.2)))
  const bb = body ? new THREE.Box3().setFromObject(body, true) : new THREE.Box3(new THREE.Vector3(whole.min.x * 0.5, whole.min.y + wh * 0.4, whole.min.z * 0.5), new THREE.Vector3(whole.max.x * 0.5, whole.min.y + wh * 0.78, whole.max.z * 0.5))
  const hs = hb.getSize(new THREE.Vector3()), hc = hb.getCenter(new THREE.Vector3()), bs = bb.getSize(new THREE.Vector3()), bc = bb.getCenter(new THREE.Vector3())
  const V = (x, y, z) => new THREE.Vector3(x, y, z)
  // rigs measured in a T-pose (Mixamo) have their arms inside the "body" and "head" boxes: fall back to human proportions when the width is implausible
  // without a head mesh the box has no real depth: put the face front at the head bone plus about 0.42 head heights
  const hbone = findBones(root).head, hp = hbone ? hbone.getWorldPosition(new THREE.Vector3()) : null
  const faceZ = head ? hb.max.z : hp ? hp.z + hs.y * 0.42 : hb.max.z, faceX = !head && hp ? hp.x : hc.x
  const headW = hs.x > hs.y * 0.95 ? hs.y * 0.75 : hs.x, bodyW = bs.x > wh * 0.3 ? wh * 0.22 : bs.x
  return {
    headW, headH: hs.y, bodyW,
    eyes: V(faceX, hb.min.y + hs.y * eyeLine, faceZ), top: V(faceX, hb.max.y, !head && hp ? hp.z : hc.z), mouth: V(faceX, hb.min.y + hs.y * 0.3, faceZ), neck: V(hc.x, hb.min.y + hs.y * 0.05, hc.z),
    chest: V(bc.x, bb.min.y + bs.y * 0.62, bb.max.z), chestZ: bb.max.z, center: V(bc.x, bc.y, bc.z),
  }
}

// stick `obj` to a bone. world-aligned when an anchor point is given (props keep their authored orientation relative to the
// character as it stands in the bind pose); otherwise it takes the bone's own axes (hand slots are authored that way).
function mount(THREE, bone, obj, { at, unit = 1, off = [0, 0, 0], rot = [0, 0, 0] }) {
  const holder = new THREE.Group(); holder.name = 'ps2-attach'
  bone.updateWorldMatrix(true, false)
  const wp = new THREE.Vector3(), wq = new THREE.Quaternion(), ws = new THREE.Vector3(); bone.matrixWorld.decompose(wp, wq, ws)
  const R = new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot))
  if (at) {
    const tgt = at.clone().add(new THREE.Vector3(...off).multiplyScalar(unit))
    holder.position.copy(bone.worldToLocal(tgt)); holder.quaternion.copy(wq).invert().multiply(R)
  } else { holder.position.set(...off).multiplyScalar(unit / ws.x); holder.quaternion.copy(R) }
  holder.scale.setScalar(unit / ws.x); holder.add(obj); bone.add(holder)
  return holder
}

// run fn() with the skeleton in frame 0 of the idle clip, then put every bone back. Hand props are mounted from this pose so a mug is
// upright (and a clipboard faces the camera) while the character stands at rest, whatever the rig's own hand axes are.
function withIdlePose(THREE, root, clip, fn) {
  if (!clip) return fn()
  const saved = []; root.traverse((o) => { if (o.isBone) saved.push([o, o.position.clone(), o.quaternion.clone(), o.scale.clone()]) })
  const mixer = new THREE.AnimationMixer(root), act = mixer.clipAction(clip); act.play(); act.time = 0; mixer.update(0); root.updateMatrixWorld(true)
  try { return fn() } finally {
    mixer.stopAllAction(); mixer.uncacheRoot(root)
    for (const [o, p, q, sc] of saved) { o.position.copy(p); o.quaternion.copy(q); o.scale.copy(sc) }
    root.updateMatrixWorld(true)
  }
}

// ---- public ------------------------------------------------------------------------------------------------------
const gltfCache = new Map()
function loadGLB(THREE, url) {
  if (!gltfCache.has(url)) gltfCache.set(url, (async () => ((await exists(url)) ? loader(THREE).loadAsync(url) : null))())
  return gltfCache.get(url)
}

const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v)
const merge = (...xs) => xs.reduce((a, b) => { if (!isObj(b)) return a; for (const [k, v] of Object.entries(b)) if (v !== undefined) a[k] = isObj(v) && isObj(a[k]) ? merge(a[k], v) : v; return a }, {})

// registry character + archetype + the scene's cast entry -> one definition
export function resolveCharacter(registry, id, cast = {}) {
  const def = registry.characters?.[id] || {}
  const baseId = cast.base || def.base
  const arch = baseId ? registry.archetypes?.[baseId] : null
  if (baseId && !arch) throw new Error(`ps2Characters.json has no archetype "${baseId}" (character "${id}")`)
  if (!arch && !def.modelPath) throw new Error(`ps2Characters.json has no character "${id}" and the scene gives no "base" archetype for it`)
  const out = merge({}, registry.defaults, arch, def, { targetHeight: cast.targetHeight, fallbackColor: cast.fallbackColor, voice: cast.voice })
  out.baseId = baseId || null
  out.outfit = merge({}, arch?.outfit, def.outfit, cast.outfit, cast.colors ? { colors: cast.colors } : null, cast.logo ? { logo: cast.logo } : null)
  out.attach = [...(cast.attach ?? def.attach ?? arch?.attach ?? [])]
  return out
}

async function sharedClips(THREE, registry) {
  const out = {}
  for (const url of registry.sharedAnimations || []) {
    let g = null; try { g = await loadGLB(THREE, url) } catch (e) { console.warn(`[ps2] bad shared animation file ${url}: ${e.message}`) }
    if (!g) { console.warn(`[ps2] shared animation file missing: ${url}`); continue }
    for (const c of g.animations || []) out[c.name] = c
  }
  return out
}

const pickClip = (pools, names) => {
  const list = [].concat(names || []).filter(Boolean)
  const all = pools.flatMap((p) => Object.keys(p).map((k) => [k, p[k]]))
  for (const n of list) { const h = all.find(([k]) => k === n) || all.find(([k]) => k.toLowerCase() === String(n).toLowerCase()); if (h) return h[1] }
  for (const n of list) { const h = all.find(([k]) => k.toLowerCase().includes(String(n).toLowerCase())); if (h) return h[1] }
  return null
}

export async function loadCharacter(THREE, id, registry, cast = {}) {
  const def = resolveCharacter(registry, id, cast)
  const height = def.targetHeight || registry.defaults?.targetHeight || 1.75
  const outfit = def.outfit || {}
  const root = new THREE.Group(); root.name = `char:${id}`
  let own = {}, fallback = false, mats = [], zt = null, mz = {}, model = null
  let gltf = null
  // preferModel: a dedicated .glb for this character if it exists in the repo, else the archetype's own model + the registry outfit/attach
  if (def.preferModel) { try { gltf = await loadGLB(THREE, def.preferModel) } catch { gltf = null } if (gltf) def.modelPath = def.preferModel }
  if (!gltf) try { gltf = await loadGLB(THREE, def.modelPath) } catch (e) { console.warn(`[ps2] ${id}: could not read ${def.modelPath}: ${e.message}`) }
  if (gltf) {
    model = SkeletonUtils.clone(gltf.scene); root.add(model)
    for (const c of gltf.animations || []) own[c.name] = c
    // props/weapons/capes baked into the rig (unskinned meshes) and anything in outfit.hide leave; outfit.show brings some back
    const hide = outfit.hide ? new RegExp(outfit.hide, 'i') : null, show = outfit.show ? new RegExp(outfit.show, 'i') : null
    const drop = []
    model.traverse((o) => {
      if (!o.isMesh) return
      const strip = (def.hideUnskinned !== false && !o.isSkinnedMesh) || (hide && hide.test(o.name))
      if (strip && !(show && show.test(o.name))) drop.push(o)
    })
    drop.forEach((o) => o.parent.remove(o))
    mats = applyPS2(THREE, model)
    // painted detail on the character's own textures (cloth weave and folds, skin grain and deeper shadows): 256x256, nearest. Palette-atlas rigs (zones) keep their flat cells.
    if (!def.zones) detailMaterials(THREE, mats, { bakedClothes: !def.materials?.shirt, skinNames: def.skinMaterials || [] })
    // zones -> per-actor atlas copy
    const atlas = mats.find((m) => m.map?.image)
    if (def.zones && atlas) {
      zt = new ZoneTexture(THREE, atlas.map, def.zones, def.atlasGrid || [8, 4], !!def.atlasRowFlip)
      // GLTFLoader makes one Texture per use of the same png, so every mapped material of this rig gets the per-actor copy
      for (const m of mats) if (m.map && m.map.image && m.map.image.width === atlas.map.image.width && m.map.image.height === atlas.map.image.height) m.map = zt.tex
      if (outfit.debug === 'cells') zt.debugCells()
      for (const [zone, color] of Object.entries(outfit.colors || {})) if (!zt.set(zone, color)) console.warn(`[ps2] ${id}: outfit colour "${zone}" is not a zone of ${def.baseId || def.modelPath} (zones: ${Object.keys(zt.zones).join(', ')})`)
    }
    if (!zt && def.materials) {
      mz = materialZones(mats, def.materials)
      for (const [zone, color] of Object.entries(outfit.colors || {})) { if (!mz[zone]) { console.warn(`[ps2] ${id}: outfit colour "${zone}" has no material in ${def.baseId || def.modelPath} (zones: ${Object.keys(mz).join(', ') || 'none'})`); continue } mz[zone].forEach((m) => { const t = neutralMap(THREE, m); if (t) m.map = t; m.color.set(color).multiplyScalar(1 / 0.8) }) }
    }
    normalize(THREE, root, height)
    const bb = new THREE.Box3().setFromObject(root, true), sz = bb.getSize(new THREE.Vector3())
    console.log(`[ps2] ${id}: ${def.baseId ? `base ${def.baseId} (` : '('}${def.modelPath}) -> ${sz.y.toFixed(2)} m tall, feet y=${bb.min.y.toFixed(3)}, ${mats.length} materials, ${zt ? `zones ${Object.keys(zt.zones).join('/')}` : 'no zones'}, ${Object.keys(own).length} embedded clips`)
  } else {
    fallback = true
    console.warn(`[ps2] MISSING MODEL for "${id}". Expected file: ${def.modelPath}  (served from the animation-styles folder; loading a mannequin instead)`)
    root.add(makeMannequin(THREE, def.fallbackColor, height)); mats = applyPS2(THREE, root)
  }
  // clips: own + legacy per-character files + the shared library (retargeted by bone role, see ps2Rig.js)
  for (const [logical, file] of Object.entries(def.animationFiles || {})) {
    try {
      const g = await loadGLB(THREE, file)
      if (!g) { console.warn(`[ps2] ${id}: animation file missing: ${file} (for "${logical}")`); continue }
      if (g.animations?.[0]) own[`file:${logical}`] = retargetClip(THREE, g.animations[0], root)
    } catch (e) { console.warn(`[ps2] ${id}: bad animation file ${file}: ${e.message}`) }
  }
  const shared = await sharedClips(THREE, registry)
  const spec = merge({}, registry.animMap, Object.fromEntries(Object.entries(def.animations || {}).map(([k, v]) => [k, v === null ? null : (isObj(v) ? v : { clip: v })])))
  const logical = {}, proc = {}, lacking = []
  for (const [name, s0] of Object.entries(spec)) {
    if (!s0) continue
    const s = typeof s0 === 'string' || Array.isArray(s0) ? { clip: s0 } : s0
    let hit = own[`file:${name}`] || pickClip([own], s.clip) || pickClip([shared], s.clip), usedBase = false
    if (!hit && s.base) { hit = pickClip([own], s.base) || pickClip([shared], s.base); usedBase = !!hit }
    if (hit && s.proc && (usedBase || s.always)) proc[name] = s.proc
    if (!hit && s.proc) proc[name] = s.proc
    if (hit) logical[name] = own[hit.name] === hit || hit.userData?.retargeted ? hit : retargetClip(THREE, hit, root)
    else if (!s.proc) lacking.push(name)
  }
  if (lacking.length && !fallback) console.warn(`[ps2] ${id}: no clip for ${lacking.join(', ')} (idle + procedural motion stands in). Clips found: ${[...Object.keys(own), ...Object.keys(shared)].slice(0, 12).join(', ') || '(none)'}…`)

  console.log(`[ps2] ${id}: logical ${Object.entries(logical).map(([k, c]) => `${k}=${c.name}(${c.tracks.length}tr)`).join(' ')} | proc ${Object.entries(proc).map(([k, v]) => `${k}:${v}`).join(' ')} | maps ${[...new Set(mats.map((m) => m.map?.uuid?.slice(0, 4)))].join(',')}`)
  const bones = findBones(root)
  const ch = { id, def, root, clips: { ...shared, ...own }, logical, proc, fallback, height, bones, attached: [], ...tintApi(THREE, mats, def.skinMaterials || ['skin'], zt, mz) }
  ch.anchors = measure(THREE, root, def.eyeLine)
  // the camera framing assumes a ~0.25 m realistic head; stylised rigs with big heads need the camera pulled back (and aimed at the head, not the hair)
  ch.camScale = Math.max(1, ch.anchors.headH / 0.4); ch.headY = ch.anchors.top.y - ch.anchors.headH / 2
  { const a = ch.anchors; console.log(`[ps2] ${id}: head ${a.headW.toFixed(3)} x ${a.headH.toFixed(3)} m, body ${a.bodyW.toFixed(3)} m, eyes y=${a.eyes.y.toFixed(2)}, top y=${a.top.y.toFixed(2)}, chest y=${a.chest.y.toFixed(2)}`) }

  // ---- attach: props stuck to the skeleton -----------------------------------------------------------------------------
  ch.attachProp = (spec) => {
    const o = typeof spec === 'string' ? { prop: spec } : spec, lib = LIB[o.prop]
    if (!lib) { console.warn(`[ps2] ${id}: attach: unknown prop "${o.prop}" (have: ${propNames().join(', ')})`); return null }
    const A = lib.attach || {}, boneWant = o.bone || A.bone || 'head', anchorName = o.anchor ?? A.anchor
    const hit = resolveBoneName(bones, boneWant)
    if (!hit) { console.warn(`[ps2] ${id}: attach "${o.prop}": no "${boneWant}" bone in this rig (found: ${Object.keys(bones).join(', ')})`); return null }
    const a = ch.anchors, fix = lib.kind === 'hand' ? (def.attachFix?.hand || {}) : {}
    // props are authored for a 0.24 m wide head (ears and hair included) and a 1.75 m body: rescale to this rig's head / body / height
    const unit = (lib.kind === 'head' ? a.headW / 0.24 : lib.kind === 'body' ? a.bodyW / 0.36 : (a.headH / height > 0.3 ? 2.6 : 1.7) * height / 1.75) * (o.scale || A.scale || 1)
    const off = (o.off || A.off || [0, 0, 0]).map((v, i) => v + (fix.off?.[i] || 0)), rot = o.rot || A.rot || fix.rot || [0, 0, 0]
    const obj = makeProp(THREE, o.prop)
    const holder = lib.kind === 'hand' && !anchorName
      ? withIdlePose(THREE, root, logical.idle, () => mount(THREE, hit.bone, obj, { at: hit.bone.getWorldPosition(new THREE.Vector3()), unit, off, rot }))
      : mount(THREE, hit.bone, obj, { at: anchorName ? a[anchorName] : null, unit, off, rot })
    ch.attached.push({ prop: o.prop, bone: hit.bone.name, holder }); return holder
  }
  for (const s of def.attach || []) if (!fallback || bones.head) ch.attachProp(s)

  // ---- logo on the chest -----------------------------------------------------------------------------------------------
  if (outfit.logo && bones.chest) {
    const L = typeof outfit.logo === 'string' ? { kind: outfit.logo } : outfit.logo, { tex, aspect } = logoTexture(THREE, L)
    const w = (L.size || 0.2) * (ch.anchors.bodyW / 0.4), plane = new THREE.Mesh(new THREE.PlaneGeometry(w, w / aspect), new THREE.MeshPhongMaterial({ map: tex, alphaTest: 0.5, shininess: 6, specular: 0x0c0c0c, side: THREE.DoubleSide }))
    const at = ch.anchors.chest.clone(); at.z = ch.anchors.chestZ + 0.006; at.y += (L.dy || 0) * height; at.x += (L.dx || 0) * height
    const un = new THREE.Group(); un.add(plane)
    const bone = bones.chest; bone.updateWorldMatrix(true, false)
    const wq = new THREE.Quaternion(), ws = new THREE.Vector3(); bone.matrixWorld.decompose(new THREE.Vector3(), wq, ws)
    un.position.copy(bone.worldToLocal(at)); un.quaternion.copy(wq).invert(); un.scale.setScalar(1 / ws.x); bone.add(un); ch.logo = un
  }
  return ch
}

export async function loadProp(THREE, id, registry, opts = {}) {
  const def = registry.props?.[id] || {}
  const root = new THREE.Group(); root.name = `prop:${id}`
  const libName = opts.prop || (def.builder && LIB[def.builder] ? def.builder : (LIB[id] ? id : null))
  let gltf = null, fallback = false
  if (!opts.prop && def.modelPath) { try { gltf = await loadGLB(THREE, def.modelPath) } catch (e) { console.warn(`[ps2] prop ${id}: ${e.message}`) } }
  if (gltf) { const m = SkeletonUtils.clone(gltf.scene); root.add(m); applyPS2(THREE, m); normalize(THREE, root, def.targetHeight || 0.3) }
  else if (libName) { root.add(makeProp(THREE, libName)); if (opts.height || def.height) normalize(THREE, root, opts.height || def.height) }
  else { fallback = true; console.warn(`[ps2] MISSING PROP "${id}". Expected file: ${def.modelPath} (procedural stand-in used)`); root.add(propFallback(THREE, def.fallback || id, def.targetHeight || 0.3)); applyPS2(THREE, root) }
  if (opts.scale) root.scale.setScalar(opts.scale)
  return { id, def, root, fallback }
}
