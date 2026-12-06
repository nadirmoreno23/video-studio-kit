// Long-Form clips: cut 9:16 clips (30-50 s) out of a finished episode, with subtitles timed on the scenes.
// Subtitle timing: the speech windows of the narration audio when the episode has a voice-over (stitch/vo-NN.mp3),
// otherwise the scene's own start and end. Called by agent.mjs (makeClips).
import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const VS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUTPUTS = path.resolve(VS, '..', 'outputs'); // same folder as finished videos
const probe = (f) => +spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f], { encoding: 'utf8' }).stdout.trim();
const ffAsync = (args, cwd) => new Promise((ok, fail) => {
  const c = spawn('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args], { cwd, windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] });
  let err = ''; c.stderr.on('data', (d) => (err += d));
  c.on('error', fail); c.on('close', (code) => (code === 0 ? ok() : fail(new Error('ffmpeg: ' + err.slice(-400)))));
});

// speech windows (seconds) of a narration file: the gaps between ffmpeg silences
function speechWindows(file) {
  const log = spawnSync('ffmpeg', ['-hide_banner', '-i', file, '-af', 'silencedetect=noise=-35dB:d=0.12', '-f', 'null', '-'], { encoding: 'utf8' }).stderr;
  const dur = probe(file);
  const starts = [...log.matchAll(/silence_start: ([\d.]+)/g)].map((m) => +m[1]);
  const ends = [...log.matchAll(/silence_end: ([\d.]+)/g)].map((m) => +m[1]);
  const wins = []; let cur = 0;
  starts.forEach((s, i) => { if (s - cur > 0.05) wins.push([cur, s]); cur = ends[i] ?? dur; });
  if (dur - cur > 0.05) wins.push([cur, dur]);
  return wins.length ? wins : [[0, dur]];
}

// captions of one scene: narration split into phrases of up to 4 words (or at punctuation), timed over the speech windows
function sceneCaptions(s, windows) {
  const words = String(s.narration || '').replace(/\[[^\]]*\]/g, ' ').split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const groups = []; let cur = [];
  for (const w of words) { cur.push(w); if (cur.length >= 4 || /[.,;:!?…]$/.test(w)) { groups.push(cur); cur = []; } }
  if (cur.length) groups.push(cur);
  const chars = groups.map((g) => g.join(' ').length), sum = chars.reduce((a, b) => a + b, 0);
  const L = windows.reduce((a, [x, y]) => a + (y - x), 0);
  const at = (t) => { for (const [x, y] of windows) { if (t <= y - x) return x + t; t -= y - x; } return windows[windows.length - 1][1]; };
  let acc = 0;
  return groups.map((g, i) => { const a = acc / sum; acc += chars[i]; return { start: at(a * L), end: at((acc / sum) * L), text: g.join(' ') }; });
}

const ass = (t) => { const c = Math.max(0, Math.round(t * 100)); const p2 = (n) => String(n).padStart(2, '0'); return `${Math.floor(c / 360000)}:${p2(Math.floor(c / 6000) % 60)}:${p2(Math.floor(c / 100) % 60)}.${p2(c % 100)}`; };
function assFile(lines) {
  return `[Script Info]\nScriptType: v4.00+\nPlayResX: 1080\nPlayResY: 1920\nWrapStyle: 0\n\n[V4+ Styles]\nFormat: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding\nStyle: Default,Arial,78,&H00FFFFFF,&H000000FF,&H00000000,&H99000000,-1,0,0,0,100,100,0,0,1,6,2,2,60,60,380,1\n\n[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\n`
    + lines.map((l) => `Dialogue: 0,${ass(l.start)},${ass(l.end)},Default,,0,0,0,,${l.text.replace(/[{}\\]/g, '').replace(/\n/g, ' ')}`).join('\n') + '\n';
}

// picks: [{ title, why, start, end }] in episode time. Writes extracts/clip-NN.mp4 (9:16, 1080x1920) and copies it to outputs/.
export async function cutClips(dir, p, picks) {
  const work = path.join(dir, 'extracts'); fs.mkdirSync(work, { recursive: true });
  const src = path.join(dir, p.final || 'final.mp4'); if (!fs.existsSync(src)) throw new Error('no finished video to cut from');
  const out = [];
  for (let i = 0; i < picks.length; i++) {
    const pk = picks[i], k = String(i + 1).padStart(2, '0'), name = `clip-${k}`, dur = pk.end - pk.start;
    const lines = [];
    for (const s of p.scenes) {
      if (s.end <= pk.start || s.start >= pk.end) continue;
      const vo = path.join(dir, 'stitch', `vo-${String(s.n).padStart(2, '0')}.mp3`);
      // voice-over is placed at scene start + 0.15 s (stitch.mjs); without it, the whole scene is the window
      const wins = fs.existsSync(vo)
        ? speechWindows(vo).map(([a, b]) => [s.start + 0.15 + a, s.start + 0.15 + b]).map(([a, b]) => [Math.max(a, s.start), Math.min(b, s.end)]).filter(([a, b]) => b > a)
        : [[s.start, s.end]];
      for (const c of sceneCaptions(s, wins.length ? wins : [[s.start, s.end]])) {
        const a = Math.max(c.start, pk.start) - pk.start, b = Math.min(c.end, pk.end) - pk.start;
        if (b > a) lines.push({ start: a, end: b, text: c.text });
      }
    }
    fs.writeFileSync(path.join(work, `${name}.ass`), assFile(lines));
    // crop the centre to 9:16 (works for 16:9, 1:1 and 9:16 sources), then burn the subtitles
    await ffAsync(['-i', src, '-ss', pk.start.toFixed(2), '-t', dur.toFixed(2),
      '-vf', `crop='min(iw,ih*9/16)':'min(ih,iw*16/9)',scale=1080:1920,setsar=1,ass=${name}.ass`,
      '-c:v', 'libx264', '-preset', 'medium', '-crf', '20', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart', `${name}.mp4`], work);
    const title = `${(p.title || p.slug).replace(/[\/:*?"<>|]+/g, '').trim() || p.slug} - clip ${k}`, saved = path.join(OUTPUTS, `${title}.mp4`);
    fs.mkdirSync(OUTPUTS, { recursive: true }); fs.copyFileSync(path.join(work, `${name}.mp4`), saved);
    out.push({ title: pk.title, why: pk.why, start: +pk.start.toFixed(1), end: +pk.end.toFixed(1), file: `extracts/${name}.mp4`, saved });
  }
  return out;
}
