// Automatic captions for Video Studio. Words come from ElevenLabs timings when there are any; otherwise the
// narration's words are spread over the audio's real length (weighted by letters). Output: an ASS file that
// ffmpeg burns in with the `ass` filter. Style: white bold, black outline, lower centre, 1-2 words at a time.
// `brand` (Ink and Explore): bigger Arial Black capitals above the Shorts buttons, numbers and long words in yellow, no fade.

// Estimated word timings for a line of speech that lasts `duration` seconds.
export function estimateWords(text, duration) {
  const ws = (text || '').trim().split(/\s+/).filter(Boolean);
  if (!ws.length || !(duration > 0)) return [];
  const total = ws.reduce((n, w) => n + w.length + 1, 0);
  let t = 0;
  return ws.map((w) => {
    const len = (w.length + 1) / total * duration;
    const word = { w, s: t, e: t + len };
    t += len;
    return word;
  });
}

const ts = (s) => {
  const c = Math.round(s * 100), h = Math.floor(c / 360000), m = Math.floor(c / 6000) % 60;
  return `${h}:${String(m).padStart(2, '0')}:${String(Math.floor(c / 100) % 60).padStart(2, '0')}.${String(c % 100).padStart(2, '0')}`;
};

// "misunderstanding—until" is one word to the voice engine but far too wide for one caption: split it at the dash
const splitDash = (words) => words.flatMap((x) => {
  const parts = x.w.split(/(?<=\w—)(?=\w)/);
  if (parts.length < 2) return [x];
  let t = x.s; const per = (x.e - x.s) / x.w.length;
  return parts.map((w, i) => { const s = t; t += w.length * per; return { ...x, w: w.replace(/—$/, ''), s, e: t, last: x.last && i === parts.length - 1 }; });
});

// words: [{ w, s, e }] already on the video's timeline. W/H: frame size. Groups of up to two words, split at
// pauses (> 0.5 s) and at sentence ends.
export function buildAss(words, W, H, marginX = 60, brand = false) {
  const size = Math.round(H * (brand ? 0.052 : 0.044)), outline = Math.max(3, Math.round(H * 0.0037)), mv = Math.round(H * (brand ? 0.29 : 0.08));
  const head = [
    '[Script Info]', 'ScriptType: v4.00+', `PlayResX: ${W}`, `PlayResY: ${H}`, 'WrapStyle: 0', 'ScaledBorderAndShadow: yes', '',
    '[V4+ Styles]',
    'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
    `Style: Default,${brand ? 'Arial Black' : 'Arial'},${size},&H00FFFFFF,&H00FFFFFF,&H00000000,&H64000000,-1,0,0,0,100,100,0,0,1,${outline},2,2,${marginX},${marginX},${mv},1`,
    '', '[Events]', 'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
  ];
  if (brand) words = splitDash(words);
  const oneLine = (a, b) => !brand || a.w.length + b.w.length + 1 <= 16; // 16 capitals fill the width; more would wrap over the picture
  const groups = [];
  let cur = [];
  words.forEach((x, i) => {
    const next = words[i + 1];
    cur.push(x);
    const endsSentence = x.last || /[.?!]$/.test(x.w), pause = next && next.s - x.e > 0.5;
    if (cur.length === 2 || endsSentence || pause || !next || (cur.length === 1 && !oneLine(x, next))) { groups.push(cur); cur = []; }
  });
  const events = groups.map((g, i) => {
    const s = g[0].s, held = Math.max(g[g.length - 1].e, s + 0.25), e = brand && groups[i + 1] ? Math.min(held, groups[i + 1][0].s) : held; // two at once would stack
    const plain = g.map((x) => x.w.replace(/[{}]/g, ''));
    const text = brand
      ? plain.map((w) => (/\d/.test(w) || w.replace(/\W/g, '').length >= 6 ? `{\\c&H2ED5FF&}${w.toUpperCase()}{\\c&HFFFFFF&}` : w.toUpperCase())).join(' ')
      : `{\\fad(50,50)}${plain.join(' ').toLowerCase()}`;
    return `Dialogue: 0,${ts(s)},${ts(e)},Default,,0,0,0,,${text}`;
  });
  return head.concat(events).join('\n') + '\n';
}
