// What to drop where before the first PS2 render.   node ps2-check.mjs [scenes/barry-en-el-chiringuito.json]
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
const HERE = path.dirname(fileURLToPath(import.meta.url))
const scene = process.argv[2] || 'scenes/barry-en-el-chiringuito.json'
const reg = JSON.parse(fs.readFileSync(path.join(HERE, 'assets/models/ps2/ps2Characters.json'), 'utf8'))
const script = JSON.parse(fs.readFileSync(path.join(HERE, scene), 'utf8'))
const ids = [...new Set([...Object.keys(script.cast), ...script.dialogue.map((d) => d.char)])]
const ok = (f) => (fs.existsSync(path.join(HERE, f)) ? 'OK     ' : 'MISSING')
console.log(`\nPS2 cutscene: ${scene}   (paths are relative to ${HERE})\n`)
console.log('CHARACTERS  (Mixamo / Tripo3D / Sketchfab .glb, any scale: it is normalised to targetHeight with feet on y=0)')
for (const id of ids) {
  const c = reg.characters[id]; if (!c) { console.log(`  ${id}: NOT IN ps2Characters.json`); continue }
  console.log(`  ${ok(c.modelPath)} ${c.modelPath}   height ${c.targetHeight || reg.defaults.targetHeight}`)
  console.log(`           clip names it looks for inside the .glb: ${Object.entries(c.animations).filter(([, v]) => v).map(([k, v]) => `${k}="${v}"`).join('  ')}`)
  for (const [k, f] of Object.entries(c.animationFiles || {})) console.log(`  ${ok(f)} ${f}   (clip for "${k}")`)
  console.log(`           skin tint matches materials named: ${(c.skinMaterials || []).join(' | ')}   voice: ${c.voice?.id || '(auto-picked, see voice-cine.mjs)'}`)
}
console.log('\nPROPS  (optional: a procedural stand-in is used if missing)')
for (const id of Object.keys(script.props || {})) { const p = reg.props[id]; console.log(`  ${p ? ok(p.modelPath) : 'NOT IN ps2Characters.json'} ${p?.modelPath || id}`) }
console.log('\nFolders: assets/models/ps2/characters  assets/models/ps2/props  assets/models/ps2/animations (external Mixamo clips, listed per character in animationFiles)')
console.log('Clip names are matched case-insensitively and by substring ("Idle" finds "mixamo.com|Idle"). Missing clips fall back to idle + procedural lip-sync.')
console.log('\nThen:\n  node voice-cine.mjs ' + scene + ' --story stories/barry-en-el-chiringuito.json     # multi-voice audio + timing (spends ElevenLabs credits; add --dry to skip)\n  node render.cjs stills 0.2,6,12 --story stories/barry-en-el-chiringuito.json   # look first\n  node render.cjs video --story stories/barry-en-el-chiringuito.json --audio voice.wav\n')
