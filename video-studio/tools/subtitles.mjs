// Netflix-style subtitles for Video Studio. Word timings come from ElevenLabs (with-timestamps), so each caption starts and
// ends on the spoken words. Blocks break at sentences, pauses and length (max two lines); the captions are a separate ASS
// layer burned in at the end, never part of the picture. White sans-serif, thin black outline and shadow, centred, no karaoke.
const MAX_LINE = 42; // characters per line, two lines at most
const BLOCK_MAX = 70; // a block breaks before this, so the break lands on a phrase and not on a stray last word

// words: [{ text, start, end }] in seconds on the final timeline → blocks of words
export function blocksFromWords(words, blockMax = BLOCK_MAX) {
  const blocks = []; let cur = [];
  const chars = (ws) => ws.map((w) => w.text).join(' ').length;
  for (const w of words) {
    const prev = cur[cur.length - 1];
    if (prev) {
      const gap = w.start - prev.end, next = chars(cur) + 1 + w.text.length, span = w.end - cur[0].start;
      if (gap > 0.45 || next > blockMax || span > 5.5 || /[.!?…]$/.test(prev.text) || (/[,;:]$/.test(prev.text) && chars(cur) >= 28)) { blocks.push(cur); cur = []; }
    }
    cur.push(w);
  }
  if (cur.length) blocks.push(cur);
  return blocks;
}

// two balanced lines at the word boundary that keeps the longest line shortest
function wrap(text, maxLine = MAX_LINE) {
  if (text.length <= maxLine) return text;
  const ws = text.split(' '); let best = null;
  for (let i = 1; i < ws.length; i++) {
    const a = ws.slice(0, i).join(' '), b = ws.slice(i).join(' '), worst = Math.max(a.length, b.length);
    if (!best || worst < best.worst) best = { worst, text: `${a}\\N${b}` };
  }
  return best.text;
}

// blocks → timed captions. Each one stays from just before its first word to just after its last, never past the next block.
export function cuesFromBlocks(blocks, totalSec, maxLine = MAX_LINE) {
  return blocks.map((b, i) => {
    const start = Math.max(0, b[0].start - 0.05), nextStart = blocks[i + 1]?.[0].start ?? totalSec;
    const limit = Math.min(nextStart - 0.04, totalSec);
    const end = Math.min(Math.max(b[b.length - 1].end + 0.25, start + 0.8), limit);
    return { start, end, text: wrap(b.map((w) => w.text).join(' '), maxLine) };
  }).filter((c) => c.end > c.start + 0.2);
}

const ts = (t) => { const c = Math.round(t * 100), h = Math.floor(c / 360000), m = Math.floor(c / 6000) % 60, s = Math.floor(c / 100) % 60; return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(c % 100).padStart(2, '0')}`; };

// captions → ASS file for a frame of W×H. Sizes and margins are proportions of the frame; vertical video keeps clear of the
// bottom platform UI and the faces in the lower half.
export function assFile(cues, [W, H]) {
  const vertical = H > W;
  const size = Math.round(H * (vertical ? 0.038 : 0.05)), outline = vertical ? 7 : 4;
  // 0.27 of the height keeps captions above the lower-third titles that the clips already carry
  const marginV = Math.round(H * (vertical ? 0.31 : 0.09)), marginLR = Math.round(W * 0.06);
  const style = `Style: Default,Arial,${size},&H00FFFFFF,&H000000FF,&H00000000,&H00000000,-1,0,0,0,100,100,0,0,1,${outline},3,2,${marginLR},${marginLR},${marginV},1`;
  const lines = cues.map((c) => `Dialogue: 0,${ts(c.start)},${ts(c.end)},Default,,0,0,0,,{\\fad(120,120)}${c.text.replace(/[{}]/g, '')}`);
  return ['[Script Info]', 'ScriptType: v4.00+', `PlayResX: ${W}`, `PlayResY: ${H}`, 'WrapStyle: 0', '', '[V4+ Styles]',
    'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
    style, '', '[Events]', 'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text', ...lines, ''].join('\n');
}
