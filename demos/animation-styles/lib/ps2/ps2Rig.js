// ps2Rig: skeleton conventions in one place. Every .glb rig names its bones differently (Mixamo "mixamorig:RightHand",
// KayKit "handslot.r", Blender "Hand.R", Quaternius "RightHand", generic "head"). Here they all collapse to the same slots:
//
//   findBones(root) -> { head, neck, chest, spine, hips, jaw, armL, armR, foreL, foreR, handL, handR, slotL, slotR, legL, legR, ... }
//   roleOf('mixamorig:RightForeArm') -> { role: 'fore', side: 'R' }
//   retargetClip(THREE, clip, root)  -> a copy of `clip` whose tracks point at the bones of `root` (names matched by role+side)
//
// three.js sanitises node names (strips . : / [ ]), so "upperarm.l" arrives as "upperarml": the matcher works on that form too.

const canonName = (n) => String(n || '').toLowerCase().replace(/^mixamorig\d*/, '')   // Mixamo also numbers the prefix when several rigs share a Blender session ("mixamorig9:Hips").replace(/[^a-z0-9]/g, '')

// role words, longest first so "upperarm" wins over "arm", "handslot" over "hand"
const ROLES = [
  ['handslot', 'slot'], ['upperarm', 'arm'], ['lowerarm', 'fore'], ['forearm', 'fore'], ['upperleg', 'leg'], ['lowerleg', 'shin'],
  ['upleg', 'leg'], ['thigh', 'leg'], ['calf', 'shin'], ['shoulder', 'shoulder'], ['clavicle', 'shoulder'], ['hand', 'hand'],
  ['arm', 'arm'], ['leg', 'leg'], ['foot', 'foot'], ['toes', 'toe'], ['toe', 'toe'],
]
const SIDELESS = [
  [/^(head)$/, 'head'], [/^(neck)\d?$/, 'neck'], [/^(jaw)$/, 'jaw'], [/^(hips?|pelvis)$/, 'hips'],
  [/^(chest|upperchest|spine2)$/, 'chest'], [/^(spine|spine1|abdomen)$/, 'spine'],
]
const BAD = /(ik|ctrl|control|pole|roll|target|twist|end$|top$|index|middle|ring|pinky|thumb|finger|eye|teeth|tongue|ear|hair)/

export function roleOf(name) {
  let c = canonName(name)
  if (!c || (BAD.test(c) && !/^(hips|chest)$/.test(c))) return null
  for (const [re, role] of SIDELESS) if (re.test(c)) return { role, side: null, c }
  let side = null, m
  if ((m = c.match(/^(left|right)(.+)$/))) { side = m[1] === 'left' ? 'L' : 'R'; c = m[2] }
  else if ((m = c.match(/^(.+?)(left|right)$/))) { side = m[2] === 'left' ? 'L' : 'R'; c = m[1] }
  else if ((m = c.match(/^(.+?)([lr])$/)) && ROLES.some(([w]) => m[1] === w)) { side = m[2] === 'l' ? 'L' : 'R'; c = m[1] }
  else if ((m = c.match(/^([lr])(.+)$/)) && ROLES.some(([w]) => m[2] === w)) { side = m[1] === 'l' ? 'L' : 'R'; c = m[2] }
  // Mixamo: "UpLeg" is the thigh and a bare "Leg" is the shin (every other rig calls the bare word the whole leg)
  if (c === 'leg' && /^mixamorig/i.test(String(name || ''))) return { role: 'shin', side, c }
  const hit = ROLES.find(([w]) => c === w)
  return hit ? { role: hit[1], side, c } : null
}

// slot name -> [role, side]
const SLOTS = {
  head: ['head'], neck: ['neck'], jaw: ['jaw'], hips: ['hips'], chest: ['chest'], spine: ['spine'],
  armL: ['arm', 'L'], armR: ['arm', 'R'], foreL: ['fore', 'L'], foreR: ['fore', 'R'], handL: ['hand', 'L'], handR: ['hand', 'R'],
  slotL: ['slot', 'L'], slotR: ['slot', 'R'], shoulderL: ['shoulder', 'L'], shoulderR: ['shoulder', 'R'], legL: ['leg', 'L'], legR: ['leg', 'R'],
}

export function findBones(root) {
  const found = {}
  root.traverse((o) => {
    if (!o.isBone && !o.name) return
    const r = roleOf(o.name); if (!r) return
    for (const [slot, [role, side]] of Object.entries(SLOTS)) if (r.role === role && (side || null) === (r.side || null) && !found[slot]) found[slot] = o
  })
  // fallbacks: a rig without a chest uses its spine, one without a handslot uses the hand
  found.chest = found.chest || found.spine; found.spine = found.spine || found.chest
  return found
}

// attach names the user can write in the scene json -> the bone slot to use (hand props prefer the rig's own grip slot)
export function resolveBoneName(bones, want) {
  const w = String(want || '').replace(/[\s_-]/g, '').toLowerCase()
  const table = {
    head: ['head'], chest: ['chest'], spine: ['spine'], neck: ['neck'], hips: ['hips'],
    righthand: ['slotR', 'handR'], lefthand: ['slotL', 'handL'], hand: ['slotR', 'handR'], handr: ['slotR', 'handR'], handl: ['slotL', 'handL'],
    rightarm: ['armR'], leftarm: ['armL'], rightshoulder: ['shoulderR', 'armR'], leftshoulder: ['shoulderL', 'armL'],
  }
  for (const s of table[w] || [w]) if (bones[s]) return { slot: s, bone: bones[s] }
  return null
}

// ---- clips: retarget by role+side ----------------------------------------------------------------------------------
// Track names look like "upperarml.quaternion" (sanitised) or "mixamorigRightArm.quaternion". The bone part is mapped to the
// target rig's bone with the same role+side; tracks with no counterpart are dropped; position tracks only survive for the hips
// (limbs keep their own lengths); scale tracks are dropped.
export function retargetClip(THREE, clip, root) {
  const bones = findBones(root), byKey = new Map()
  root.traverse((o) => { const r = roleOf(o.name); if (r) { const k = `${r.role}.${r.side || ''}`; if (!byKey.has(k)) byKey.set(k, o) } })
  const exact = new Map(); root.traverse((o) => { if (o.name) exact.set(o.name, o) })
  const out = []
  for (const tr of clip.tracks) {
    const dot = tr.name.lastIndexOf('.'), node = tr.name.slice(0, dot), prop = tr.name.slice(dot + 1)
    if (prop === 'scale') continue
    let target = exact.get(node)
    if (!target) { const r = roleOf(node); if (r) target = byKey.get(`${r.role}.${r.side || ''}`) }
    if (!target) continue
    if (prop === 'position' && !(roleOf(target.name)?.role === 'hips' || roleOf(node)?.role === 'hips')) continue
    const t = tr.clone(); t.name = `${target.name}.${prop}`
    if (prop === 'position' && t.values.length >= 3) {
      // the clip was made for a skeleton of another size (Mixamo cm-sized rigs differ by 2x between characters): scale the hips travel by the
      // ratio between this rig's rest hips position and the clip's first sample, so the pelvis stays at the right height
      const a = target.position.length(), b = Math.hypot(t.values[0], t.values[1], t.values[2])
      if (a > 1e-6 && b > 1e-6 && Math.abs(a / b - 1) > 0.03) { const k = a / b; for (let i = 0; i < t.values.length; i++) t.values[i] *= k }
    }
    out.push(t)
  }
  void bones
  return new THREE.AnimationClip(clip.name, clip.duration, out)
}
