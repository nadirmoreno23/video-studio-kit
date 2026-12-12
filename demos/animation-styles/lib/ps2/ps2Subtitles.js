// ps2Subtitles: viral-style bottom captions in the TikTok safe zone.
//   DEFAULT LOOK: ONE line (at most two short ones) in vivid yellow #FFE600, heavy black outline + a hard offset black shadow under it, no box.
//   Each line of dialogue is cut into short blocks (about 3-4 words, <= 22 characters) that appear on the first word's real time and are
//   replaced by the next block on ITS first word, so the text stays in sync with the voice. A block never ends on a loose conjunction /
//   article / preposition ("y", "que", "de", "the", "and"...): that word moves to the next block. A block is never a lone short word.
//   const subs = new Subtitles(lines)            lines = [{ start, end, text, words?: [{text,start,end}] }]
//   subs.draw(ctx, W, H, t)
const STOP = new Set(('y e o u ni que de del la las el los lo un una unos unas a al en con por para pero mas sin sobre entre como si ya mi tu su sus mis tus se me te le les nos ' +
  'and or but the a an of to in on at for with from by as if so than that this these those my your his her its our their is are was be ' +
  'et ou mais le les un une des du de la dans sur avec pour par que qui').split(/\s+/))
const bare = (w) => w.toLowerCase().replace(/[^a-záéíóúüñàèìòùâêîôûçäöß'-]/gi, '')
const endsSentence = (w) => /[.!?…]["')]*$/.test(w)
const endsClause = (w) => /[,;:]["')]*$/.test(w)

export class Subtitles {
  constructor(lines, { maxLines = 2, maxChars = 22, maxWords = 4, color = '#FFE600' } = {}) {
    this.maxLines = maxLines; this.color = color; this.pages = []
    for (const l of lines) this.pages.push(...this._paginate(l, maxChars, maxWords))
  }

  _paginate(l, maxChars, maxWords) {
    const words = l.words?.length ? l.words : this._spread(l)
    const len = (ws) => ws.map((w) => w.text).join(' ').length
    const blocks = []; let cur = []
    for (let i = 0; i < words.length; i++) {
      const w = words[i]
      if (cur.length && (cur.length >= maxWords || len([...cur, w]) > maxChars)) { blocks.push(cur); cur = [] }
      cur.push(w)
      if (endsSentence(w.text) || (endsClause(w.text) && cur.length >= 2)) { blocks.push(cur); cur = [] }
    }
    if (cur.length) blocks.push(cur)
    // a block must not end on a conjunction / article / preposition: carry it to the start of the next block
    for (let i = 0; i < blocks.length - 1; i++) {
      const b = blocks[i]
      while (b.length > 1 && STOP.has(bare(b[b.length - 1].text)) && !endsSentence(b[b.length - 1].text)) blocks[i + 1].unshift(b.pop())
    }
    // no block of a single short word at the end of a line: glue it to the previous one when the result is still readable
    for (let i = blocks.length - 1; i > 0; i--) if (blocks[i].length === 1 && blocks[i][0].text.length <= 4 && len([...blocks[i - 1], ...blocks[i]]) <= maxChars + 8) { blocks[i - 1].push(...blocks[i]); blocks.splice(i, 1) }
    return blocks.filter((b) => b.length).map((p, i, a) => ({
      text: p.map((w) => w.text).join(' '),
      start: i === 0 ? l.start : p[0].start - 0.03,
      end: i === a.length - 1 ? l.end + 0.2 : a[i + 1][0].start - 0.03,
    }))
  }
  _spread(l) { const ws = l.text.split(/\s+/).filter(Boolean), tot = ws.reduce((a, w) => a + w.length + 1, 0); let t = l.start; return ws.map((w) => { const d = (l.end - l.start) * ((w.length + 1) / tot); const o = { text: w, start: t, end: t + d }; t += d; return o }) }

  at(t) { return this.pages.find((p) => t >= p.start && t < p.end) }

  draw(ctx, W, H, t) {
    const p = this.at(t); if (!p) return
    let size = Math.round(H * 0.046); const maxW = W * 0.9
    ctx.save()
    ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic'; ctx.lineJoin = 'round'; ctx.miterLimit = 2
    let lines
    for (let tries = 0; tries < 8; tries++) {   // one line if it fits; shrink the type a little before breaking into a second short line
      ctx.font = `800 ${size}px "Inter Tight", "Arial Black", Arial, sans-serif`; ctx.letterSpacing = `${Math.round(size * 0.015)}px`
      lines = [p.text]
      if (ctx.measureText(p.text).width <= maxW) break
      if (tries >= 2) {
        const ws = p.text.split(' '); let best = null
        for (let k = 1; k < ws.length; k++) { const a = ws.slice(0, k).join(' '), b = ws.slice(k).join(' '), w = Math.max(ctx.measureText(a).width, ctx.measureText(b).width); if (!best || w < best.w) best = { w, a, b } }
        if (best && best.w <= maxW && this.maxLines >= 2) { lines = [best.a, best.b]; break }
      }
      size = Math.round(size * 0.93)
    }
    const lh = Math.round(size * 1.12), bottom = Math.round(H * 0.76), ow = Math.max(4, Math.round(size * 0.17)), sh = Math.max(3, Math.round(size * 0.07))
    lines.forEach((s, i) => {
      const y = bottom - (lines.length - 1 - i) * lh
      ctx.lineWidth = ow; ctx.strokeStyle = '#000'
      ctx.fillStyle = '#000'; ctx.strokeText(s, W / 2 + sh, y + sh); ctx.fillText(s, W / 2 + sh, y + sh)   // hard offset shadow (no blur)
      ctx.strokeText(s, W / 2, y)                                                                          // crisp black outline
      ctx.fillStyle = this.color; ctx.fillText(s, W / 2, y)
    })
    ctx.restore()
  }
}
