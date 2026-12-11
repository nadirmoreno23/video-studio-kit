// Multi-voice dialogue for a PS2 cutscene. One ElevenLabs voice per character (assets/models/ps2/ps2Characters.json).
//   node voice-cine.mjs scenes/barry-en-el-chiringuito.json [--story stories/barry-en-el-chiringuito.json] [--dry] [--list-voices]
// Writes voice.wav (all lines on one timeline), voice.json (line + word times, speaker, mouth envelope) and, with --story,
// sets "seconds" of the cutscene beat. --dry writes only the estimated timing (no API calls, no credits).
// Then:  node render.cjs video --story <story> --audio voice.wav
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import cp from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { estimateLines, totalSeconds, LEAD, GAP, TAIL } from './lib/ps2/ps2Timing.js'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const args = process.argv.slice(2), flag = (n) => args.includes(n), opt = (n) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : null }
const scenePath = args.find((a, i) => !a.startsWith('--') && a.endsWith('.json') && args[i - 1] !== '--story')
const API = 'https://api.elevenlabs.io/v1', MODEL = 'eleven_multilingual_v2', SR = 44100, ENV_FPS = 60
const FFMPEG = fs.existsSync(path.join(HERE, '../../video-studio/bin/ffmpeg')) ? path.join(HERE, '../../video-studio/bin/ffmpeg') : 'ffmpeg'

async function apiKey() {
  if (process.env.ELEVENLABS_API_KEY) return process.env.ELEVENLABS_API_KEY.trim()
  try { return (await import('../../video-studio/tools/elevenlabs.mjs')).apiKey() } catch { return '' }   // video-studio/.env or the Claude connector key
}
async function call(key, url, init = {}) {
  const r = await fetch(url, { ...init, headers: { 'xi-api-key': key, ...(init.headers || {}) } })
  if (!r.ok) throw new Error(`ElevenLabs ${r.status}: ${(await r.text()).slice(0, 200).replace(key, '***')}`)
  return r
}

const registry = JSON.parse(fs.readFileSync(path.join(HERE, 'assets/models/ps2/ps2Characters.json'), 'utf8'))
if (!scenePath && !flag('--list-voices')) { console.error('usage: node voice-cine.mjs scenes/<scene>.json [--story stories/<story>.json] [--dry]'); process.exit(1) }
const script = scenePath ? JSON.parse(fs.readFileSync(path.join(HERE, scenePath), 'utf8')) : null

// ---- dry: estimated timing only ---------------------------------------------------------------------------------------
function setStorySeconds(total) {
  const sp = opt('--story'); if (!sp) return
  const f = path.join(HERE, sp), story = JSON.parse(fs.readFileSync(f, 'utf8'))
  const beat = story.beats.find((b) => b.cine === scenePath); if (!beat) return console.warn(`no beat with cine=${scenePath} in ${sp}`)
  beat.seconds = Math.round(total * 100) / 100; fs.writeFileSync(f, JSON.stringify(story, null, 2) + '\n'); console.log(`${sp}: seconds = ${beat.seconds}`)
}
if (flag('--dry')) {
  const lines = estimateLines(script.dialogue)
  fs.writeFileSync(path.join(HERE, 'voice.json'), JSON.stringify({ dry: true, lines, words: lines.flatMap((l) => l.words.map((w) => ({ w: w.text.toLowerCase().replace(/[.,!?]/g, ''), t: w.start }))) }, null, 1))
  console.log(`dry run: ${lines.length} lines, ${totalSeconds(lines).toFixed(1)} s (voice.json holds estimates, no audio)`); setStorySeconds(totalSeconds(lines)); process.exit(0)
}

const FROM = opt('--from-dir')   // clips made elsewhere (e.g. the ElevenLabs connector): DIR/l0.mp3.. + DIR/words.json ([[ [word,start,end].. ] per line]); no API, no key
const MOCK = flag('--mock')   // test the assembly with synthetic tones, no API calls
const key = (MOCK || FROM) ? 'mock' : await apiKey()
if (!key) { console.error('no ElevenLabs key: set ELEVENLABS_API_KEY or add it to video-studio/.env'); process.exit(1) }
const account = (MOCK || FROM) ? ['a', 'b', 'c', 'd'].map((x) => ({ voice_id: `mock-${x}`, name: x })) : (await (await call(key, `${API}/voices`)).json()).voices || []
if (flag('--list-voices')) { account.forEach((v) => console.log(`${v.voice_id}  ${v.name}  [${v.category || ''}]  ${Object.values(v.labels || {}).join(', ')}`)); process.exit(0) }

// a distinct voice per character: the id in the registry, else an unused voice from the account (printed, so you can pin it)
const used = new Set(), voiceOf = {}
for (const id of new Set(script.dialogue.map((d) => d.char))) {
  const def = registry.characters[id]; if (!def) throw new Error(`character "${id}" is not in ps2Characters.json`)
  let vid = def.voice?.id
  if (FROM) vid = vid || `external:${id}`
  if (!vid) {
    const hint = (def.voice?.hint || '').toLowerCase()
    const score = (v) => Object.values(v.labels || {}).filter((l) => hint.includes(String(l).toLowerCase())).length + (hint.includes(String(v.name).toLowerCase()) ? 3 : 0)
    const pick = [...account].filter((v) => !used.has(v.voice_id)).sort((a, b) => score(b) - score(a))[0]
    if (!pick) throw new Error('not enough voices in the ElevenLabs account for every character')
    vid = pick.voice_id; console.warn(`[voice] ${id}: no voice.id in ps2Characters.json, using "${pick.name}" (${vid}). Pin it there to keep it.`)
  }
  if (used.has(vid)) console.warn(`[voice] WARNING ${id} shares voice ${vid} with another character`)
  used.add(vid); voiceOf[id] = { id: vid, settings: def.voice?.settings || {} }
}

const tmp = fs.mkdtempSync(path.join(process.env.CLAUDE_JOB_DIR || os.tmpdir(), 'voice-cine-'))
const pcm = (file) => cp.spawnSync(FFMPEG, ['-v', 'error', '-i', file, '-f', 'f32le', '-ac', '1', '-ar', String(SR), '-'], { maxBuffer: 1 << 29 }).stdout
const clips = []
for (const [i, d] of script.dialogue.entries()) {
  const v = voiceOf[d.char], file = path.join(tmp, `l${i}.${MOCK ? 'wav' : 'mp3'}`)
  let j
  if (FROM) {
    const ws = JSON.parse(fs.readFileSync(path.join(FROM, 'words.json'), 'utf8'))[i], cs = [], st = [], en = []
    ws.forEach(([t, a, b], k) => { for (const c of t) { cs.push(c); st.push(a); en.push(b) } if (k < ws.length - 1) { cs.push(' '); st.push(b); en.push(b) } })
    j = { audio_base64: fs.readFileSync(path.join(FROM, `l${i}.mp3`)).toString('base64'), alignment: { characters: cs, character_start_times_seconds: st, character_end_times_seconds: en } }
  } else if (MOCK) {
    const secs = d.text.length * 0.055, hz = 120 + (i % 3) * 60
    cp.execFileSync(FFMPEG, ['-v', 'error', '-y', '-f', 'lavfi', '-i', `sine=f=${hz}:d=${secs}`, '-af', `tremolo=f=5:d=0.9`, file])
    const cs = [...d.text], per = secs / cs.length
    j = { audio_base64: fs.readFileSync(file).toString('base64'), alignment: { characters: cs, character_start_times_seconds: cs.map((_, k) => k * per), character_end_times_seconds: cs.map((_, k) => (k + 1) * per) } }
  } else {
    const r = await call(key, `${API}/text-to-speech/${v.id}/with-timestamps?output_format=mp3_44100_128`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: d.text, model_id: MODEL, voice_settings: v.settings }) })
    j = await r.json()
  }
  fs.writeFileSync(file, Buffer.from(j.audio_base64, 'base64'))
  const { characters: ch, character_start_times_seconds: st, character_end_times_seconds: en } = j.alignment, words = []; let cur = null
  ch.forEach((c, k) => { if (/\s/.test(c)) { if (cur) words.push(cur); cur = null; return } if (!cur) cur = { text: '', start: st[k], end: en[k] }; cur.text += c; cur.end = en[k] }); if (cur) words.push(cur)
  const buf = pcm(file), samples = new Float32Array(buf.buffer, buf.byteOffset, Math.floor(buf.byteLength / 4))
  clips.push({ d, samples, words, speech: en[en.length - 1] }); console.log(`line ${i + 1}/${script.dialogue.length} ${d.char}: ${samples.length / SR | 0}s`)
}

// lay every line on one timeline: LEAD, then each line + GAP (+ pause); mouth envelope = RMS of the mixed speech
let t = LEAD; const lines = [], placed = []
for (const [i, c] of clips.entries()) {
  const dur = c.samples.length / SR, start = t
  lines.push({ i, char: c.d.char, text: c.d.text.trim(), start: +(start + (c.words[0]?.start || 0)).toFixed(3), end: +(start + c.speech).toFixed(3), words: c.words.map((w) => ({ text: w.text, start: +(start + w.start).toFixed(3), end: +(start + w.end).toFixed(3) })) })
  placed.push({ at: Math.round(start * SR), samples: c.samples }); t = start + dur + GAP + (c.d.pause || 0)
}
const total = lines[lines.length - 1].end + TAIL, out = new Float32Array(Math.ceil((total + 0.5) * SR))
for (const p of placed) out.set(p.samples.subarray(0, Math.max(0, out.length - p.at)), p.at)
const win = Math.round(SR / ENV_FPS), env = []
for (let i = 0; i < Math.ceil(total * ENV_FPS) + 2; i++) { let s = 0, n = 0; for (let k = i * win; k < Math.min(out.length, (i + 1) * win); k++) { s += out[k] * out[k]; n++ } env.push(n ? Math.sqrt(s / n) : 0) }
const ref = [...env].sort((a, b) => a - b)[Math.floor(env.length * 0.95)] || 1, gate = ref * 0.04
const envN = env.map((v) => Math.round(Math.min(1, Math.max(0, (v - gate) / (ref - gate))) * 100)).map((v, i, a) => Math.round((v * 2 + (a[i - 1] ?? v) + (a[i + 1] ?? v)) / 4))
const wav = path.join(tmp, 'all.f32'); fs.writeFileSync(wav, Buffer.from(out.buffer))
cp.execFileSync(FFMPEG, ['-v', 'error', '-y', '-f', 'f32le', '-ar', String(SR), '-ac', '1', '-i', wav, '-c:a', 'pcm_s16le', path.join(HERE, 'voice.wav')])
fs.writeFileSync(path.join(HERE, 'voice.json'), JSON.stringify({ lines, envFps: ENV_FPS, env: envN, words: lines.flatMap((l) => l.words.map((w) => ({ w: w.text.toLowerCase().replace(/[.,!?]/g, ''), t: w.start }))) }))
console.log(`voice.wav + voice.json: ${lines.length} lines, ${total.toFixed(1)} s, voices: ${Object.entries(voiceOf).map(([k, v]) => `${k}=${v.id}`).join(' ')}`); setStorySeconds(total)
fs.rmSync(tmp, { recursive: true, force: true })
