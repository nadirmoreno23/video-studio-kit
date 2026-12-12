// ps2Audio: background music + sound effects under the dialogue (Node only; used by render.cjs, never by the browser).
//
//   "audio": {                                         <- in the scene json (cine.audio)
//     "bgm": "bgm_night"  |  { "name": "bgm_night", "gainDb": -22, "fadeOut": 2 }     quiet music bed, looped, faded out at the end
//     "sfx": [ { "at": 1.2, "name": "whoosh" }, { "line": 3, "offset": 0.4, "name": "cash", "gainDb": -6 } ]    one-off effects
//   }
//   sfx names: beep cash whoosh impact steps       bgm names: bgm_night bgm_chill bgm_tense       (assets/audio/ps2/<name>.wav)
//   any other name works too if you drop <name>.wav / .mp3 in assets/audio/ps2/.
//
// The folder is self-healing: every missing built-in sound is synthesised with ffmpeg (sines, filtered noise) the first time it is needed,
// and a name that cannot be found or made is skipped with a warning: the mixer never breaks the render.
//   mixAudio({ ffmpeg, voice, dur, audio, lines, out })  -> path of a wav = dialogue + bgm (-22 dB, fade out) + sfx, exactly `dur` seconds
import fs from 'node:fs'
import path from 'node:path'
import cp from 'node:child_process'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
export const AUDIO_DIR = path.resolve(HERE, '../../assets/audio/ps2')
export const SFX_NAMES = ['beep', 'cash', 'whoosh', 'impact', 'steps']
export const BGM_NAMES = ['bgm_night', 'bgm_chill', 'bgm_tense']
export const DEFAULT_BGM_DB = -22

export function findFfmpeg() {
  const shim = path.resolve(HERE, '../../../../video-studio/bin/ffmpeg')
  return fs.existsSync(shim) ? shim : 'ffmpeg'
}

// every sound is described by ffmpeg inputs + a filter graph ending in [out]; frequencies are whole numbers and the loops last 16 s, so the beds loop with no seam
const sin = (f, d, a = 1) => `sine=f=${f}:d=${d}:r=44100,volume=${a}`
const SYNTH = {
  beep:   { in: [sin(1000, 0.2)], fx: '[0]afade=t=in:d=0.004,afade=t=out:st=0.13:d=0.07,volume=0.55[out]' },
  cash:   { in: [sin(1568, 0.1), sin(2349, 0.45)], fx: '[0]afade=t=out:st=0.06:d=0.04[a];[1]afade=t=out:st=0.05:d=0.4[b];[a][b]concat=n=2:v=0:a=1,volume=0.5[out]' },
  whoosh: { in: ['anoisesrc=d=0.75:c=pink:r=44100:a=0.9'], fx: '[0]highpass=f=500,lowpass=f=7000,tremolo=f=3:d=0.4,afade=t=in:d=0.32,afade=t=out:st=0.3:d=0.45,volume=0.8[out]' },
  impact: { in: [sin(55, 0.9), 'anoisesrc=d=0.9:c=brown:r=44100:a=1'], fx: '[0]afade=t=out:st=0.05:d=0.85[a];[1]lowpass=f=240,afade=t=out:st=0.02:d=0.5[b];[a][b]amix=inputs=2:normalize=0,volume=1.6[out]' },
  steps:  { in: ['anoisesrc=d=0.08:c=brown:r=44100:a=1'], fx: '[0]lowpass=f=320,afade=t=out:st=0.03:d=0.05,volume=1.4,asplit=4[a][b][c][d];[b]adelay=430|430[b2];[c]adelay=860|860[c2];[d]adelay=1290|1290[d2];[a][b2][c2][d2]amix=inputs=4:normalize=0[out]' },
  // beds (16 s, 22.05 kHz mono)
  bgm_chill: { sr: 22050, in: [sin(110, 16, 0.5), sin(131, 16, 0.35), sin(165, 16, 0.35), sin(196, 16, 0.25)], fx: '[0][1][2][3]amix=inputs=4:normalize=0,lowpass=f=900,tremolo=f=0.25:d=0.35,volume=0.9[out]' },
  bgm_night: { sr: 22050, in: [sin(98, 16, 0.5), sin(117, 16, 0.35), sin(147, 16, 0.3), sin(49, 16, 0.8)], fx: '[0][1][2]amix=inputs=3:normalize=0,lowpass=f=700,tremolo=f=0.25:d=0.3[pad];[3]tremolo=f=2:d=0.85,lowpass=f=120[pulse];[pad][pulse]amix=inputs=2:normalize=0,volume=0.9[out]' },
  bgm_tense: { sr: 22050, in: [sin(82, 16, 0.6), sin(87, 16, 0.4), sin(330, 16, 0.12), sin(41, 16, 0.7)], fx: '[0][1]amix=inputs=2:normalize=0,tremolo=f=4:d=0.55[dr];[2]vibrato=f=5:d=0.4,tremolo=f=0.5:d=0.6[hi];[3]lowpass=f=90[sub];[dr][hi][sub]amix=inputs=3:normalize=0,lowpass=f=1200,volume=0.9[out]' },
}

// where a sound lives (wav / mp3 / ogg), synthesising the built-ins on demand. Returns null if it can neither be found nor made.
export function ensureSound(name, { ffmpeg = findFfmpeg(), dir = AUDIO_DIR } = {}) {
  const safe = String(name || '').replace(/[^\w-]/g, ''); if (!safe) return null
  for (const ext of ['wav', 'mp3', 'ogg', 'm4a', 'flac']) { const f = path.join(dir, `${safe}.${ext}`); if (fs.existsSync(f)) return f }
  const d = SYNTH[safe]; if (!d) return null
  try {
    fs.mkdirSync(dir, { recursive: true })
    const out = path.join(dir, `${safe}.wav`), args = ['-v', 'error', '-y']
    for (const i of d.in) args.push('-f', 'lavfi', '-i', i)
    args.push('-filter_complex', d.fx, '-map', '[out]', '-ar', String(d.sr || 44100), '-ac', '1', '-c:a', 'pcm_s16le', out)
    const r = cp.spawnSync(ffmpeg, args, { encoding: 'utf8' })
    if (r.status !== 0) { console.warn(`[audio] could not synthesise "${safe}": ${(r.stderr || '').slice(-200)}`); return null }
    return out
  } catch (e) { console.warn(`[audio] could not synthesise "${safe}": ${e.message}`); return null }
}

// names available right now (files in the folder + the built-ins that can be synthesised): what the web generator may use
export function listAudio(dir = AUDIO_DIR) {
  const have = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => /\.(wav|mp3|ogg|m4a|flac)$/i.test(f)).map((f) => f.replace(/\.[^.]+$/, '')) : []
  const all = [...new Set([...SFX_NAMES, ...BGM_NAMES, ...have])]
  return { sfx: all.filter((n) => !/^bgm/.test(n)), bgm: all.filter((n) => /^bgm/.test(n)) }
}

const dbToGain = (db) => Math.pow(10, db / 20)
const probeSeconds = (ffmpeg, file) => {
  const r = cp.spawnSync(ffmpeg, ['-i', file, '-f', 'null', '-'], { encoding: 'utf8' }), m = (r.stderr || '').match(/time=(\d+):(\d+):([\d.]+)/g)
  if (!m) return 0
  const [h, mi, s] = m[m.length - 1].replace('time=', '').split(':'); return +h * 3600 + +mi * 60 + +s
}

// at / { line, offset } -> seconds on the final timeline (lines = voice.json lines, real or estimated)
const when = (e, lines) => (e.at != null ? (typeof e.at === 'object' ? (lines[Math.min(lines.length - 1, e.at.line ?? 0)]?.start ?? 0) + (e.at.offset || 0) : +e.at) : (lines[Math.min(Math.max(0, lines.length - 1), e.line ?? 0)]?.start ?? 0) + (e.offset || 0))

// Mixes dialogue (voice wav, or silence) + bgm + sfx. Returns { file, bgm, sfx } or null when there is nothing to add (the caller keeps the plain voice).
export function mixAudio({ ffmpeg = findFfmpeg(), voice = null, dur, audio, lines = [], out, dir = AUDIO_DIR }) {
  if (!audio || (!audio.bgm && !(audio.sfx || []).length)) return null
  const T = Math.max(1, dur)
  const bgmSpec = typeof audio.bgm === 'string' ? { name: audio.bgm } : audio.bgm || null
  const bgmFile = bgmSpec ? ensureSound(bgmSpec.name, { ffmpeg, dir }) : null
  if (bgmSpec && !bgmFile) console.warn(`[audio] bgm "${bgmSpec.name}" not found in ${dir}: no music`)
  const sfx = []
  for (const e of audio.sfx || []) {
    const f = ensureSound(e.name, { ffmpeg, dir }); if (!f) { console.warn(`[audio] sfx "${e.name}" not found in ${dir}: skipped`); continue }
    const at = when(e, lines); if (!(at >= 0) || at > T) continue
    sfx.push({ file: f, at, gain: dbToGain(e.gainDb ?? -8) })
  }
  if (!bgmFile && !sfx.length) return null
  const args = ['-v', 'error', '-y']; let n = 0; const chains = [], labels = []
  if (voice && fs.existsSync(voice)) args.push('-i', voice); else args.push('-f', 'lavfi', '-t', String(T), '-i', 'anullsrc=r=44100:cl=mono')
  chains.push(`[${n++}:a]aresample=44100,aformat=channel_layouts=mono,apad=whole_dur=${T.toFixed(3)},atrim=0:${T.toFixed(3)}[v]`); labels.push('[v]')
  if (bgmFile) {
    const fo = Math.min(bgmSpec.fadeOut ?? 2, T / 2), g = dbToGain(bgmSpec.gainDb ?? DEFAULT_BGM_DB)
    args.push('-stream_loop', '-1', '-i', bgmFile)
    chains.push(`[${n++}:a]aresample=44100,aformat=channel_layouts=mono,atrim=0:${T.toFixed(3)},asetpts=PTS-STARTPTS,volume=${g.toFixed(5)},afade=t=in:d=0.6,afade=t=out:st=${(T - fo).toFixed(3)}:d=${fo.toFixed(3)}[b]`); labels.push('[b]')
  }
  sfx.forEach((s, i) => {
    args.push('-i', s.file); const ms = Math.round(s.at * 1000)
    chains.push(`[${n++}:a]aresample=44100,aformat=channel_layouts=mono,volume=${s.gain.toFixed(4)},adelay=${ms}|${ms}[s${i}]`); labels.push(`[s${i}]`)
  })
  chains.push(`${labels.join('')}amix=inputs=${labels.length}:duration=longest:dropout_transition=0:normalize=0,atrim=0:${T.toFixed(3)},alimiter=limit=0.95[mix]`)
  args.push('-filter_complex', chains.join(';'), '-map', '[mix]', '-ar', '44100', '-ac', '1', '-c:a', 'pcm_s16le', out)
  const r = cp.spawnSync(ffmpeg, args, { encoding: 'utf8' })
  if (r.status !== 0) { console.warn(`[audio] mix failed, keeping the plain dialogue: ${(r.stderr || '').slice(-300)}`); return null }
  return { file: out, bgm: bgmFile ? bgmSpec.name : null, sfx: sfx.length, seconds: probeSeconds(ffmpeg, out) }
}
