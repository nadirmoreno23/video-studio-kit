// ps2Subtitles: clean bottom captions in the TikTok safe zone. White bold, thin black outline, no box,
// automatic word-wrap (so two lines never overlap), at most `maxLines` lines per page. Long lines page through by word times.
//   const subs = new Subtitles(lines)            lines = [{ start, end, text, words?: [{text,start,end}] }]
//   subs.draw(ctx, W, H, t)
export class Subtitles {
  constructor(lines, { maxLines = 2, maxChars = 26, maxWords = 9 } = {}) { this.maxLines = maxLines; this.pages = []; for (const l of lines) this.pages.push(...this._paginate(l, maxLines, maxChars, maxWords)) }

  // Long lines are cut into chunks of at most `maxWords` words (and maxChars*maxLines characters), balanced so the last chunk is
  // never a lone word, and each chunk shows from its first word's time to the next chunk's first word: text is never cut off mid-way.
  _paginate(l, maxLines, maxChars, maxWords) {
    const words = l.words?.length ? l.words : this._spread(l)
    const chars = (ws) => ws.map((w) => w.text).join(' ').length
    const limitChars = maxChars * maxLines
    let n = 1; while (Math.ceil(words.length / n) > maxWords || chars(words) / n > limitChars) n++   // fewest chunks that fit
    const per = Math.ceil(words.length / n), pages = []
    for (let i = 0; i < words.length; i += per) pages.push(words.slice(i, i + per))
    return pages.map((p, i) => ({
      text: p.map((w) => w.text).join(' '),
      start: i === 0 ? l.start : p[0].start - 0.03,
      end: i === pages.length - 1 ? l.end + 0.2 : pages[i + 1][0].start - 0.03,
    }))
  }
  _spread(l) { const ws = l.text.split(/\s+/).filter(Boolean), tot = ws.reduce((a, w) => a + w.length + 1, 0); let t = l.start; return ws.map((w) => { const d = (l.end - l.start) * ((w.length + 1) / tot); const o = { text: w, start: t, end: t + d }; t += d; return o }) }

  at(t) { return this.pages.find((p) => t >= p.start && t < p.end) }

  draw(ctx, W, H, t) {
    const p = this.at(t); if (!p) return
    let size = Math.round(H * 0.034); const maxW = W * 0.84
    ctx.save()
    ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic'; ctx.lineJoin = 'round'; ctx.miterLimit = 2; ctx.strokeStyle = '#000'; ctx.fillStyle = '#fff'
    let lines
    for (let tries = 0; tries < 6; tries++) {   // shrink the type until the chunk fits in maxLines: never more lines, never cut
      ctx.font = `800 ${size}px "Inter Tight", "Arial Black", Arial, sans-serif`; ctx.letterSpacing = `${Math.round(size * 0.02)}px`; ctx.lineWidth = Math.max(3, Math.round(size * 0.14))
      lines = []; let line = ''
      for (const w of p.text.split(' ')) { const test = line ? `${line} ${w}` : w; if (line && ctx.measureText(test).width > maxW) { lines.push(line); line = w } else line = test }
      if (line) lines.push(line)
      if (lines.length <= this.maxLines) break
      size = Math.round(size * 0.92)
    }
    const lh = Math.round(size * 1.18), bottom = Math.round(H * 0.74)   // bottom edge ~74% down: above the platform UI
    lines.forEach((s, i) => { const y = bottom - (lines.length - 1 - i) * lh; ctx.strokeText(s, W / 2, y); ctx.fillText(s, W / 2, y) })
    ctx.restore()
  }
}
