// Drop any .glb / .fbx into assets/models/ps2/inbox/ and run:   node ps2-ingest.mjs
//   node ps2-ingest.mjs --dry                 show what it would do, touch nothing
//   node ps2-ingest.mjs --as sailor           name for the file(s) (default: the file name)
//   node ps2-ingest.mjs --kind character      force character | prop | animations when the guess is wrong
//   node ps2-ingest.mjs --share-anims         a character's own clips also join the shared animation library
//   node ps2-ingest.mjs --draco               .fbx -> .glb with Draco mesh compression (the engine ships the decoder)
//
// .fbx  -> Blender CLI in headless mode (BLENDER=/path/to/blender, or `blender` on PATH, or /Applications/Blender.app) -> .glb
// .glb  -> inspected (meshes, materials, bones, clips, size) and filed:
//            skinned mesh with a humanoid skeleton  -> characters/  + an archetype "actor_<name>" in ps2Characters.json
//            skeleton + clips, no mesh              -> animations/  + added to "sharedAnimations" (retargeted by bone role at load)
//            plain meshes                           -> props/       + an entry in "props"
// Without Blender an .fbx stays in the inbox and the script says what to do. Nothing is overwritten without --force.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import cp from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { roleOf } from './lib/ps2/ps2Rig.js'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const MODELS = path.join(HERE, 'assets/models/ps2'), INBOX = path.join(MODELS, 'inbox'), REG = path.join(MODELS, 'ps2Characters.json')
const args = process.argv.slice(2), flag = (n) => args.includes(`--${n}`), opt = (n) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : null }
const DRY = flag('dry'), FORCE = flag('force')
const slug = (s) => String(s).toLowerCase().replace(/\.[a-z0-9]+$/, '').replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'model'
const rel = (p) => path.relative(HERE, p)
const say = (...a) => console.log(...a)

// ---- Blender (.fbx -> .glb) ----------------------------------------------------------------------------------------
function findBlender() {
  const c = [process.env.BLENDER, 'blender', '/Applications/Blender.app/Contents/MacOS/Blender', '/usr/local/bin/blender', '/opt/homebrew/bin/blender', 'C:\\Program Files\\Blender Foundation\\Blender 4.2\\blender.exe'].filter(Boolean)
  for (const b of c) { try { if (cp.spawnSync(b, ['--version'], { encoding: 'utf8' }).status === 0) return b } catch {} }
  return null
}
const BLENDER_PY = (draco) => `
import bpy, sys, os
src, dst, tex, prefix = sys.argv[sys.argv.index('--') + 1:][:4]
tex = int(tex)
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.fbx(filepath=src, automatic_bone_orientation=True, use_anim=True)
# textures: PS2 look, nearest-filtered, so 4K maps are wasted: shrink to at most tex px
for img in bpy.data.images:
    if img.size[0] > tex or img.size[1] > tex:
        img.scale(min(img.size[0], tex), min(img.size[1], tex))
# animation-only files (Mixamo 'without skin'): every clip is called 'mixamo.com', so name it after the file
if not any(o.type == 'MESH' for o in bpy.data.objects):
    stem = os.path.splitext(os.path.basename(src))[0]
    for i, a in enumerate(bpy.data.actions):
        a.name = prefix + stem + ('' if i == 0 else '_' + str(i))
bpy.ops.export_scene.gltf(filepath=dst, export_format='GLB', export_apply=True, export_animations=True, export_skins=True,
  export_image_format='AUTO', export_yup=True, export_draco_mesh_compression_enable=${draco ? 'True' : 'False'})
`
function fbxToGlb(src, dst, draco) {   // texture size and clip-name prefix come from --tex (512) and --clip-prefix ('')
  const bl = findBlender()
  if (!bl) return { ok: false, why: 'Blender not found. Install it (https://www.blender.org) or set BLENDER=/path/to/blender, then run this again. The .fbx stays in the inbox.' }
  const py = path.join(os.tmpdir(), `ps2-fbx2glb-${process.pid}.py`); fs.writeFileSync(py, BLENDER_PY(draco))
  const r = cp.spawnSync(bl, ['-b', '--factory-startup', '--python', py, '--', src, dst, opt('tex') || '512', opt('clip-prefix') || ''], { encoding: 'utf8' }); fs.rmSync(py, { force: true })
  if (r.status !== 0 || !fs.existsSync(dst)) return { ok: false, why: `Blender failed:\n${(r.stderr || r.stdout || '').split('\n').slice(-12).join('\n')}` }
  return { ok: true }
}

// ---- glb inspection --------------------------------------------------------------------------------------------------
function inspect(file) {
  const b = fs.readFileSync(file)
  if (b.readUInt32LE(0) !== 0x46546c67) throw new Error('not a binary glTF (.glb)')
  const j = JSON.parse(b.slice(20, 20 + b.readUInt32LE(12)).toString())
  const joints = new Set(); for (const s of j.skins || []) s.joints.forEach((i) => joints.add(i))
  const bones = [...joints].map((i) => j.nodes[i].name || `node${i}`)
  const roles = new Set(bones.map((n) => roleOf(n)).filter(Boolean).map((r) => r.role + (r.side || '')))
  let min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity], tris = 0
  for (const m of j.meshes || []) for (const p of m.primitives) {
    const a = j.accessors[p.attributes.POSITION]; if (a?.min) { a.min.forEach((v, k) => (min[k] = Math.min(min[k], v))); a.max.forEach((v, k) => (max[k] = Math.max(max[k], v))) }
    if (p.indices != null) tris += j.accessors[p.indices].count / 3
  }
  const size = max.map((v, k) => v - min[k])
  return {
    bytes: b.length, meshes: (j.meshes || []).length, meshNames: (j.nodes || []).filter((n) => n.mesh != null).map((n) => n.name), materials: (j.materials || []).map((m) => m.name || '(unnamed)'),
    textures: (j.images || []).length, tris, bones, humanoid: ['head', 'arm', 'hips'].every((r) => [...roles].some((x) => x.startsWith(r))) || (roles.has('headL') || roles.has('head')) && (roles.has('armL') && roles.has('armR')),
    skinned: (j.skins || []).length > 0, clips: (j.animations || []).map((a) => a.name || '(unnamed)'), size: size.every(Number.isFinite) ? size : [0, 0, 0],
  }
}
const guessKind = (i) => (i.skinned && i.meshes && i.bones.length >= 15 ? 'character' : (i.clips.length && !i.meshes) || (i.skinned === false && i.clips.length && !i.meshes) ? 'animations' : i.meshes ? 'prop' : i.clips.length ? 'animations' : 'prop')

// ---- go --------------------------------------------------------------------------------------------------------------
fs.mkdirSync(INBOX, { recursive: true })
const files = fs.readdirSync(INBOX).filter((f) => /\.(glb|fbx)$/i.test(f) && !f.startsWith('.'))
if (!files.length) { say(`Inbox is empty. Drop .glb / .fbx files in ${rel(INBOX)}/ and run this again.`); process.exit(0) }
const reg = JSON.parse(fs.readFileSync(REG, 'utf8')); reg.archetypes ||= {}; reg.props ||= {}; reg.sharedAnimations ||= []
let changed = false, failed = 0

for (const f of files) {
  let src = path.join(INBOX, f), name = (files.length === 1 && opt('as')) ? slug(opt('as')) : slug(f)
  say(`\n== ${f}`)
  if (/\.fbx$/i.test(f)) {
    const out = path.join(INBOX, `${slug(f)}.glb`)
    if (DRY) { say(`  would convert to ${rel(out)} with Blender (${findBlender() || 'NOT FOUND'})`); continue }
    const r = fbxToGlb(src, out, flag('draco')); if (!r.ok) { say(`  ${r.why}`); failed++; continue }
    fs.mkdirSync(path.join(INBOX, '_done'), { recursive: true }); fs.renameSync(src, path.join(INBOX, '_done', f)); src = out
    say(`  converted with Blender -> ${rel(out)} (original kept in inbox/_done/)`)
  }
  let info; try { info = inspect(src) } catch (e) { say(`  cannot read: ${e.message}`); failed++; continue }
  const kind = opt('kind') || guessKind(info)
  say(`  ${(info.bytes / 1e6).toFixed(2)} MB  ${info.meshes} meshes (${info.tris} tris)  ${info.materials.length} materials  ${info.textures} textures  ${info.bones.length} bones  ${info.clips.length} clips`)
  say(`  size ${info.size.map((v) => v.toFixed(2)).join(' x ')} (x y z, glTF units)   humanoid skeleton: ${info.humanoid ? 'yes' : 'no'}   ->  ${kind.toUpperCase()}`)
  if (info.materials.length) say(`  materials: ${info.materials.slice(0, 10).join(', ')}${info.materials.length > 10 ? '…' : ''}`)
  if (info.bones.length) say(`  bones: ${info.bones.slice(0, 14).join(', ')}${info.bones.length > 14 ? '…' : ''}`)
  if (info.clips.length) say(`  clips: ${info.clips.slice(0, 14).join(', ')}${info.clips.length > 14 ? '…' : ''}`)
  if (kind === 'character' && !info.humanoid) say('  ! the skeleton has no recognisable head/arms: gestures and attach will not find bones (bone names it tried: see ps2Rig.js)')
  const dirName = kind === 'character' ? 'characters' : kind === 'animations' ? 'animations' : 'props'
  if (kind === 'character' && !name.startsWith('actor_')) name = `actor_${name}`
  const dest = path.join(MODELS, dirName, `${name}.glb`)
  if (fs.existsSync(dest) && !FORCE) { say(`  ${rel(dest)} already exists (use --force to replace, or --as <other name>)`); failed++; continue }
  if (DRY) { say(`  would move to ${rel(dest)} and update ps2Characters.json`); continue }
  fs.mkdirSync(path.dirname(dest), { recursive: true }); fs.renameSync(src, dest)
  const mp = path.relative(HERE, dest).split(path.sep).join('/')
  if (kind === 'character') {
    const skinMats = info.materials.filter((m) => /skin|body|face|head/i.test(m))
    reg.archetypes[name] = {
      label: `ingested ${new Date().toISOString().slice(0, 10)} from ${f}`, source: f, modelPath: mp, targetHeight: 1.75,
      skinMaterials: skinMats.length ? skinMats : ['skin'], zones: flag('keep-zones') ? reg.archetypes[name]?.zones : undefined,   // atlas cells only make sense for the model they were made for
    }
    if (!reg.archetypes[name].zones) delete reg.archetypes[name].zones
    say(`  archetype "${name}" added. Use it in a scene:  "cast": { "someone": { "base": "${name}", "outfit": { ... }, "attach": [ ... ] } }`)
    say(`  recolour: textured rigs tint by material name (${(skinMats.join(', ')) || 'none matched "skin"'}); palette-atlas rigs can declare "zones" (lists of atlas cells) in the registry.`)
    if (info.clips.length && flag('share-anims')) { const ap = path.join(MODELS, 'animations', `${name}.glb`); fs.copyFileSync(dest, ap); reg.sharedAnimations.push(path.relative(HERE, ap).split(path.sep).join('/')); say(`  its ${info.clips.length} clips also joined the shared animation library`) }
    else if (info.clips.length) say(`  its ${info.clips.length} embedded clips play on this actor; add --share-anims to let every actor use them`)
  } else if (kind === 'animations') {
    if (!reg.sharedAnimations.includes(mp)) reg.sharedAnimations.push(mp)
    say(`  added to sharedAnimations (${info.clips.length} clips). Universal names resolve via "animMap" in ps2Characters.json; edit it if your clip names differ.`)
  } else {
    const h = info.size[1] > 0.02 && info.size[1] < 3 ? +info.size[1].toFixed(2) : 0.3
    reg.props[name] = { modelPath: mp, targetHeight: h }
    say(`  prop "${name}" added (height ${h} m). Use it:  "props": { "x": { "prop": "${name}", "pos": [0, 0.8, 0] } }`)
  }
  changed = true
}
if (changed) { fs.writeFileSync(REG, JSON.stringify(reg, null, 2) + '\n'); say(`\nUpdated ${rel(REG)}. Check it with:  node ps2-check.mjs`) }
if (failed) process.exit(1)
