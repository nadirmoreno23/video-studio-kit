// Automatic captions for Video Studio. Words come from ElevenLabs timings when there are any; otherwise the
// narration's words are spread over the audio's real length (weighted by letters). Output: an ASS file that
// ffmpeg burns in with the `ass` filter. Style: white bold, black outline, lower centre, 1-2 words at a time.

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

// words: [{ w, s, e }] already on the video's timeline. W/H: frame size. Groups of up to two words, split at
// pauses (> 0.5 s) and at sentence ends.
export function buildAss(words, W, H, marginX = 60) {
  const size = Math.round(H * 0.044), outline = Math.max(3, Math.round(H * 0.0037)), mv = Math.round(H * 0.08);
  const head = [
    '[Script Info]', 'ScriptType: v4.00+', `PlayResX: ${W}`, `PlayResY: ${H}`, 'WrapStyle: 0', 'ScaledBorderAndShadow: yes', '',
    '[V4+ Styles]',
    'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
    `Style: Default,Arial,${size},&H00FFFFFF,&H00FFFFFF,&H00000000,&H64000000,-1,0,0,0,100,100,0,0,1,${outline},2,2,${marginX},${marginX},${mv},1`,
    '', '[Events]', 'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
  ];
  const groups = [];
  let cur = [];
  words.forEach((x, i) => {
    const next = words[i + 1];
    cur.push(x);
    const endsSentence = /[.?!]$/.test(x.w), pause = next && next.s - x.e > 0.5;
    if (cur.length === 2 || endsSentence || pause || !next) { groups.push(cur); cur = []; }
  });
  const events = groups.map((g) => {
    const s = g[0].s, e = Math.max(g[g.length - 1].e, s + 0.25);
    const text = g.map((x) => x.w.toLowerCase().replace(/[{}]/g, '')).join(' ');
    return `Dialogue: 0,${ts(s)},${ts(e)},Default,,0,0,0,,{\\fad(50,50)}${text}`;
  });
  return head.concat(events).join('\n') + '\n';
}
