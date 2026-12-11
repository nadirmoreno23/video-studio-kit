// ps2Timing: dialogue timing shared by the browser engine and the node voice script. Pure functions, no DOM.
// With a voice.json the real times win; without one lines are laid out from an estimate so stills and silent renders work.
export const LEAD = 0.5, GAP = 0.32, TAIL = 1.2

export function estimateLines(dialogue) {
  let t = LEAD
  return dialogue.map((d, i) => {
    const ws = d.text.trim().split(/\s+/); let at = t; const words = []
    for (const w of ws) { const dur = 0.1 + w.length * 0.04 + (/[,;:]$/.test(w) ? 0.12 : 0) + (/[.!?…]$/.test(w) ? 0.22 : 0); words.push({ text: w, start: at, end: at + dur - (/[.!?…,;:]$/.test(w) ? 0.08 : 0) }); at += dur }
    const line = { i, char: d.char, text: d.text.trim(), start: t, end: at, words }
    t = at + GAP + (d.pause || 0)
    return line
  })
}

// voice.json lines (real audio) if they match the script, else the estimate
export function resolveLines(dialogue, voice) {
  if (voice?.lines?.length === dialogue.length && voice.lines.every((l, i) => l.char === dialogue[i].char)) return { lines: voice.lines, real: true }
  return { lines: estimateLines(dialogue), real: false }
}

// mouth energy 0..1 at time t for the speaker of the line that is live. env = voice.json envelope, else word pulses.
export function talkEnergy(lines, voice, t) {
  const l = lines.find((x) => t >= x.start - 0.02 && t <= x.end + 0.05)
  if (!l) return { char: null, e: 0 }
  if (voice?.env?.length) {
    const f = t * voice.envFps, a = Math.floor(f), k = f - a, v = voice.env
    return { char: l.char, e: ((v[a] ?? 0) * (1 - k) + (v[a + 1] ?? 0) * k) / 100 }
  }
  const w = l.words?.find((x) => t >= x.start && t <= x.end)
  if (!w) return { char: l.char, e: 0.06 }
  const u = (t - w.start) / Math.max(0.05, w.end - w.start)
  return { char: l.char, e: Math.pow(Math.sin(Math.PI * Math.min(1, u)), 0.6) * (0.65 + 0.35 * Math.abs(Math.sin(t * 21))) }
}

export const totalSeconds = (lines) => (lines.length ? lines[lines.length - 1].end : 0) + TAIL
