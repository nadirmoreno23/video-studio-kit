// ps2ModelLoader: .glb -> normalised, PS2-looking, animatable character.
//   const c = await loadCharacter(THREE, 'barry', registry)   // or loadProp(THREE, 'paella', registry)
//   c.root            Object3D, feet on y=0, height = targetHeight
//   c.clips           { clipName: AnimationClip }  (embedded + animationFiles)
//   c.setTint(match, color)   match = material-name regexp/string ('skin') or '*' for all; color = hex | THREE.Color
//   c.lerpTint(match, from, to, u)  blend between two colours (u 0..1), e.g. pale white -> shrimp red
//   c.fallback        true when the .glb was missing and a mannequin stands in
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
    shininess: 6, specular: new THREE.Color(0x0c0c0c), side: m.side, vertexColors: !!m.vertexColors,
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

// ---- tint --------------------------------------------------------------------------------------------------------
function tintApi(THREE, mats, skinNames) {
  const pick = (match) => {
    if (match === '*' ) return mats
    const re = match instanceof RegExp ? match : new RegExp(String(match || skinNames.join('|')), 'i')
    return mats.filter((m) => re.test(m.name || ''))
  }
  const col = (c) => (c && c.isColor ? c : new THREE.Color(c))
  return {
    mats,
    setTint(match, color) { pick(match).forEach((m) => m.color.copy(col(color))) },
    lerpTint(match, from, to, u) { const a = col(from), b = col(to); pick(match).forEach((m) => m.color.copy(a).lerp(b, Math.max(0, Math.min(1, u)))) },
    resetTint(match) { pick(match).forEach((m) => m.color.copy(m.userData.baseColor || m.color)) },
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

// ---- public ------------------------------------------------------------------------------------------------------
async function loadGLB(THREE, url) {
  if (!(await exists(url))) return null
  return loader(THREE).loadAsync(url)
}

export async function loadCharacter(THREE, id, registry) {
  const def = registry.characters?.[id]
  if (!def) throw new Error(`ps2Characters.json has no character "${id}"`)
  const height = def.targetHeight || registry.defaults?.targetHeight || 1.75
  const root = new THREE.Group(); root.name = `char:${id}`
  let clips = {}, fallback = false, mats = []
  let gltf = null
  try { gltf = await loadGLB(THREE, def.modelPath) } catch (e) { console.warn(`[ps2] ${id}: could not read ${def.modelPath}: ${e.message}`) }
  if (gltf) {
    const model = SkeletonUtils.clone(gltf.scene); root.add(model)
    for (const c of gltf.animations || []) clips[c.name] = c
    mats = applyPS2(THREE, model)
    normalize(THREE, root, height)
    const bb = new THREE.Box3().setFromObject(root, true), sz = bb.getSize(new THREE.Vector3())
    console.log(`[ps2] ${id}: loaded ${def.modelPath} -> ${sz.y.toFixed(2)} m tall (${sz.x.toFixed(2)} x ${sz.z.toFixed(2)}), feet y=${bb.min.y.toFixed(3)}, ${mats.length} materials, clips: ${Object.keys(clips).join(', ') || 'none'}`)
  } else {
    fallback = true
    console.warn(`[ps2] MISSING MODEL for "${id}". Expected file: ${def.modelPath}  (served from the animation-styles folder; loading a mannequin instead)`)
    root.add(makeMannequin(THREE, def.fallbackColor, height)); mats = applyPS2(THREE, root)
  }
  // external clips (Mixamo "without skin" fbx->glb): each file's first clip is registered under the logical name given
  for (const [logical, file] of Object.entries(def.animationFiles || {})) {
    try {
      const g = await loadGLB(THREE, file)
      if (!g) { console.warn(`[ps2] ${id}: animation file missing: ${file} (for "${logical}")`); continue }
      if (g.animations?.[0]) clips[`file:${logical}`] = g.animations[0]
    } catch (e) { console.warn(`[ps2] ${id}: bad animation file ${file}: ${e.message}`) }
  }
  // logical -> clip (embedded name, 'file:logical', or case-insensitive fuzzy match)
  const logical = {}, lacking = []
  for (const [name, clipName] of Object.entries(def.animations || {})) {
    if (!clipName) continue
    const keys = Object.keys(clips)
    const hit = clips[`file:${name}`] || clips[clipName] || clips[keys.find((k) => k.toLowerCase() === String(clipName).toLowerCase())]
      || clips[keys.find((k) => k.toLowerCase().includes(String(clipName).toLowerCase()))]
    if (hit) logical[name] = hit
    else lacking.push(`${name}="${clipName}"`)
  }
  if (lacking.length && !fallback) console.warn(`[ps2] ${id}: ${def.modelPath} has no clip for ${lacking.join(', ')} (those fall back to idle + procedural motion). Clips found: ${Object.keys(clips).join(', ') || '(none)'}`)
  return { id, def, root, clips, logical, fallback, height, ...tintApi(THREE, mats, def.skinMaterials || ['skin']) }
}

export async function loadProp(THREE, id, registry) {
  const def = registry.props?.[id]
  if (!def) throw new Error(`ps2Characters.json has no prop "${id}"`)
  const root = new THREE.Group(); root.name = `prop:${id}`
  let gltf = null
  try { gltf = await loadGLB(THREE, def.modelPath) } catch (e) { console.warn(`[ps2] prop ${id}: ${e.message}`) }
  if (gltf) { const m = SkeletonUtils.clone(gltf.scene); root.add(m); applyPS2(THREE, m); normalize(THREE, root, def.targetHeight || 0.3) }
  else { console.warn(`[ps2] MISSING PROP "${id}". Expected file: ${def.modelPath} (procedural stand-in used)`); root.add(propFallback(THREE, def.fallback || id, def.targetHeight || 0.3)); applyPS2(THREE, root) }
  return { id, def, root, fallback: !gltf }
}
