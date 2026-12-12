// Is this PS2 cutscene ready to render?   node ps2-check.mjs [scenes/barry-en-el-chiringuito.json]
// Checks the cast (archetype .glb present, outfit colours match real zones, attach props exist), the shared animation library
// (which universal animations have a dedicated clip and which stand on idle + a procedural gesture) and the set dressing.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
const HERE = path.dirname(fileURLToPath(import.meta.url))
const scene = process.argv[2] || 'scenes/barry-en-el-chiringuito.json', story = `stories/${path.basename(scene)}`
const reg = JSON.parse(fs.readFileSync(path.join(HERE, 'assets/models/ps2/ps2Characters.json'), 'utf8'))
const script = JSON.parse(fs.readFileSync(path.join(HERE, scene), 'utf8'))
const propSrc = fs.readFileSync(path.join(HERE, 'lib/ps2/ps2Props.js'), 'utf8')
const LIB = {}; for (const m of propSrc.matchAll(/^\s{2}(\w+): \{ kind: '(\w+)'/gm)) LIB[m[1]] = m[2]
const LOGOS = ['flag_uk', 'flag_es', 'crest', 'stripes', 'text']
const ids = [...new Set([...Object.keys(script.cast), ...script.dialogue.map((d) => d.char)])]
const has = (f) => fs.existsSync(path.join(HERE, f))
const tag = (ok) => (ok ? 'OK     ' : 'MISSING')
let problems = 0; const bad = (s) => { problems++; return s }

function clipNames(file) {
  try {
    const b = fs.readFileSync(path.join(HERE, file)), len = b.readUInt32LE(12)
    return (JSON.parse(b.slice(20, 20 + len).toString()).animations || []).map((a) => a.name)
  } catch { return [] }
}
const shared = (reg.sharedAnimations || []).flatMap(clipNames)
const own = {}   // glb -> embedded clip names
const find = (names, pool) => {
  const list = [].concat(names || [])
  for (const n of list) { const h = pool.find((k) => k === n) || pool.find((k) => k.toLowerCase() === n.toLowerCase()); if (h) return h }
  for (const n of list) { const h = pool.find((k) => k.toLowerCase().includes(n.toLowerCase())); if (h) return h }
  return null
}

console.log(`\nPS2 cutscene: ${scene}   (paths are relative to ${HERE})\n`)
console.log('CAST')
const used = new Set()
for (const id of ids) {
  const c = reg.characters?.[id] || {}, p = script.cast[id] || {}, baseId = p.base || c.base
  const arch = baseId ? reg.archetypes?.[baseId] : null
  const def = { ...(arch || {}), ...c }
  if (!arch && !c.modelPath) { console.log(`  ${bad('NOT FOUND')} ${id}: not in ps2Characters.json and the scene gives no "base" (archetypes: ${Object.keys(reg.archetypes || {}).join(', ')})`); continue }
  used.add(def.modelPath)
  console.log(`  ${tag(has(def.modelPath))} ${id}${baseId ? `  <- ${baseId}` : ''}  ${def.modelPath}  height ${p.targetHeight || def.targetHeight || reg.defaults.targetHeight}`)
  if (!has(def.modelPath)) problems++
  const outfit = { ...(arch?.outfit || {}), ...(c.outfit || {}), ...(p.outfit || {}) }, colors = { ...(outfit.colors || {}), ...(p.colors || {}) }
  const zones = Object.keys({ ...(def.materials || {}), ...(def.zones || {}) })
  for (const z of Object.keys(colors)) if (!zones.includes(z)) console.log(`           ${bad('!')} outfit colour "${z}" is not a zone of this actor (zones: ${zones.join(', ') || 'none'})`)
  if (Object.keys(colors).length) console.log(`           outfit: ${Object.entries(colors).map(([k, v]) => `${k} ${v}`).join('  ')}`)
  if (outfit.logo) { const k = typeof outfit.logo === 'string' ? outfit.logo : outfit.logo.kind; console.log(`           logo: ${k} ${LOGOS.includes(k) ? '' : bad('(unknown kind; use ' + LOGOS.join('/') + ')')}`) }
  for (const a of p.attach ?? c.attach ?? arch?.attach ?? []) {
    const n = typeof a === 'string' ? a : a.prop
    console.log(`           attach: ${n} ${LIB[n] ? `(${LIB[n]})` : bad('<- not in ps2Props.js; have: ' + Object.keys(LIB).join(', '))}${a.bone ? ' -> ' + a.bone : ''}`)
  }
  for (const t of script.tints || []) if (t.char === id && !zones.includes(String(t.match).split('|')[0])) console.log(`           note: tint "${t.match}" is not a zone; it falls back to material names`)
  const mine = has(def.modelPath) ? (own[def.modelPath] ||= clipNames(def.modelPath)) : []
  def._pool = [...mine, ...shared]
}

console.log('\nANIMATIONS  (universal names -> clip; "idle + gesture" = no dedicated clip, procedural layer on the idle clip)')
const pool = [...Object.values(own).flat(), ...shared]
for (const [name, s0] of Object.entries(reg.animMap || {})) {
  const s = Array.isArray(s0) || typeof s0 === 'string' ? { clip: s0 } : s0
  const hit = find(s.clip, pool), base = find(s.base, pool)
  console.log(`  ${name.padEnd(6)} ${hit ? `clip ${hit}` : base ? `idle + ${s.proc || 'no gesture'} (${base})` : s.proc ? `${bad('NO idle clip')}, gesture "${s.proc}" only (T-pose risk)` : bad('NO CLIP')}`)
}
console.log(`  shared library: ${(reg.sharedAnimations || []).map((f) => `${tag(has(f))} ${f} (${clipNames(f).length} clips)`).join(', ') || '(none; clips come from each .glb)'}`)

console.log('\nPROPS  (set dressing; library props need no file)')
for (const [id, p] of Object.entries(script.props || {})) {
  const reg_ = reg.props?.[id], lib = p.prop || reg_?.builder || id
  console.log(`  ${LIB[lib] ? 'OK     ' : has(reg_?.modelPath || '-') ? 'OK     ' : bad('MISSING')} ${id} -> ${LIB[lib] ? `library "${lib}"` : reg_?.modelPath || 'unknown'}`)
}
// ---- sets, env, timeline actions and sound -----------------------------------------------------------------------------------------------
console.log('\nSETS  (lib/ps2/ps2Stages.json = engine builders in ps2Set.js / ps2SetsExtra.js)')
const meta = JSON.parse(fs.readFileSync(path.join(HERE, 'lib/ps2/ps2Stages.json'), 'utf8')), extraSrc = fs.readFileSync(path.join(HERE, 'lib/ps2/ps2SetsExtra.js'), 'utf8')
const built = ['chiringuito', 'jurassic', ...((extraSrc.match(/export const EXTRA = \{([^}]*)\}/) || [, ''])[1].split(',').map((x) => x.trim()).filter(Boolean))]
const atmos = [...extraSrc.matchAll(/^  (\w+):\s+\{ bg:/gm)].map((m) => m[1]), listed = Object.keys(meta.stages)
for (const n of built) if (!listed.includes(n)) console.log(`  ${bad('!')} set "${n}" has a builder but no entry in ps2Stages.json`)
for (const n of listed) if (!built.includes(n)) console.log(`  ${bad('!')} set "${n}" is in ps2Stages.json but has no builder`)
for (const n of built.filter((x) => !['chiringuito', 'jurassic'].includes(x))) if (!atmos.includes(n)) console.log(`  ${bad('!')} set "${n}" has no ATMOS entry (sky / fog)`)
console.log(`  ${listed.length} sets: ${listed.join(' ')}   env.time: ${meta.env.times.join(' ')}`)
console.log(`  this scene: set "${script.set || 'chiringuito'}" ${listed.includes(script.set || 'chiringuito') ? 'OK' : bad('<- not a set')}${script.env ? `, env ${JSON.stringify(script.env)} ${!script.env.time || meta.env.times.includes(script.env.time) ? '' : bad('<- unknown time')}` : ''}`)
{
  const st = meta.stages[script.set || 'chiringuito']
  for (const [id, a] of Object.entries(script.cast || {})) if (st && a.pos && (Math.abs(a.pos[0]) > st.xMax + 0.01 || a.pos[2] < st.z[0] - 0.01 || a.pos[2] > st.z[1] + 0.01)) console.log(`  ${bad('!')} ${id} stands outside the set's walkable area (x +-${st.xMax}, z ${st.z.join('..')})`)
}
console.log('\nTIMELINE  (pace, actions, shots)')
console.log(`  pace: ${script.pace || 'fast (default: a cut every 1.0-1.5 s)'}`)
const ACTIONS = ['moveTo', 'lookAt', 'handPropTo'], n = script.dialogue.length
for (const a of script.actions || []) {
  const ok = ACTIONS.includes(a.do) && (a.at != null || (Number.isInteger(a.line) && a.line < n)) && (a.do === 'handPropTo' ? script.cast[a.from] && LIB[a.prop] : script.cast[a.char])
  console.log(`  ${ok ? 'OK     ' : bad('INVALID')} ${a.do} ${a.char || a.from || '?'}${a.prop ? ' ' + a.prop : ''}${a.to ? ' -> ' + JSON.stringify(a.to) : ''}${a.target ? ' -> ' + JSON.stringify(a.target) : ''} @ ${a.at != null ? a.at + ' s' : `line ${a.line}+${a.offset || 0}`}`)
}
if (!(script.actions || []).length) console.log('  (no actions: nobody moves, looks or hands anything over; add moveTo / lookAt / handPropTo)')
const kinds = {}; for (const sh of script.shots || []) kinds[sh.type] = (kinds[sh.type] || 0) + 1
console.log(`  shots: ${(script.shots || []).length} written (${Object.entries(kinds).map(([k, v]) => `${k} ${v}`).join(', ') || 'none: all automatic'}); the engine adds cuts so none lasts over 1.5 s`)
console.log('\nAUDIO  (cine.audio: mixed by render.cjs with lib/ps2/ps2Audio.js)')
{
  const A = await import(new URL('./lib/ps2/ps2Audio.js', import.meta.url)), have = A.listAudio(), au = script.audio
  if (!au) console.log('  (no cine.audio: the video has only the dialogue)')
  else {
    const bgm = typeof au.bgm === 'string' ? au.bgm : au.bgm?.name
    if (bgm) console.log(`  bgm ${bgm} ${have.bgm.includes(bgm) ? 'OK' : bad('<- not in assets/audio/ps2 (have: ' + have.bgm.join(', ') + ')')} at ${au.bgm?.gainDb ?? A.DEFAULT_BGM_DB} dB`)
    for (const e of au.sfx || []) console.log(`  sfx ${e.name} ${have.sfx.includes(e.name) ? 'OK     ' : bad('MISSING')} @ ${e.at != null ? e.at + ' s' : `line ${e.line}+${e.offset || 0}`}`)
  }
  console.log(`  sounds available: bgm ${have.bgm.join(' ')} | sfx ${have.sfx.join(' ')}   (missing built-ins are synthesised on first use; a missing custom one is skipped)`)
}
console.log(`\nProp library: ${Object.entries(LIB).map(([k, v]) => `${k}(${v})`).join(' ')}`)
console.log('Add a new .glb/.fbx: drop it in assets/models/ps2/inbox/ and run  node ps2-ingest.mjs')
console.log(`\n${problems ? `${problems} problem(s) above.` : 'Everything this scene needs is in place.'}\nThen:\n  node render.cjs stills 0.5,6,15,24,35 --story ${story}   # look first, no audio, no credits\n  node voice-cine.mjs ${scene} --story ${story} --dry   # free timing; without --dry: multi-voice audio + timing (spends ElevenLabs credits; --dry skips)\n  node render.cjs video --story ${story} --audio voice.wav   # music + sfx from cine.audio are mixed in automatically\n`)
process.exit(problems ? 1 : 0)
