#!/usr/bin/env node
// Stitch a Video Studio project: clips (one per scene) → fitted to each scene's length and the format → narration per
// scene placed at the scene's start (ElevenLabs when chosen, else Kokoro, local) → sound effect per scene from its
// "sound" line (ElevenLabs only) → optional generated music under it → automatic captions burned in → final.mp4 at -14 LUFS.
//   node tools/stitch.mjs <slug> [--music lofi|ambient|upbeat|epic|none] [--no-voice] [--reuse] [--sfx-volume 0.35]
//   --voice-only  make the voice files, print when each line starts and ends, and stop (to fit the scenes to the voice)
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { speak, soundEffect, apiKey, DEFAULT_VOICE } from './elevenlabs.mjs';
import { estimateWords, buildAss } from './subtitles.mjs';
import { VOICES, TEMPO, voiceParts, musicCut } from './brand.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BUILD = path.resolve(ROOT, '..');
const slug = process.argv[2];
const arg = (n, d) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : d; };
const dir = path.join(ROOT, 'projects', slug), P = JSON.parse(fs.readFileSync(path.join(dir, 'project.json'), 'utf8'));
const work = path.join(dir, 'stitch'); fs.mkdirSync(work, { recursive: true });
const SIZE = { '9:16': [1080, 1920], '16:9': [1920, 1080], '1:1': [1080, 1080] }[P.format || '9:16'];
const [W, H] = SIZE;
// Every ffmpeg call runs inside the work folder, so the captions file can be named with a plain relative path.
const run = (cmd, args) => { const r = spawnSync(cmd, args, { encoding: 'utf8', maxBuffer: 1 << 26, cwd: work }); if (r.status !== 0) { console.error(r.stderr?.slice(-1500)); throw new Error(`${cmd} failed`); } return r.stdout; };
const ff = (args) => run('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args]);
const dur = (f) => +run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f]).trim();

// Ink and Explore brand (cartoon3d, see the cartoon-3d-short skill's Brand Spec): voice from 0.00 s, sped up, 0.04 s apart,
// two voices, 0.1 s tail, music bed at -18 dB with a cut before the payoff, brand captions with 10 % margins
const BRAND = String(P.style || '').startsWith('cartoon3d');

// 1. every scene clip → exact length, format, 30 fps (freeze the last frame if a clip is short; fit inside with a dark pad)
const voiceOnly = process.argv.includes('--voice-only'); // needs no clips
const parts = [];
for (const s of voiceOnly ? [] : P.scenes) {
  const len = +(s.end - s.start).toFixed(3);
  if (!(len > 0)) continue;
  const src = s.clip ? path.join(dir, s.clip) : null;
  const out = path.join(work, `part-${String(s.n).padStart(2, '0')}.mp4`);
  const fit = `scale=${W}:${H}:force_original_aspect_ratio=decrease,pad=${W}:${H}:(ow-iw)/2:(oh-ih)/2:color=0x101018,fps=30,format=yuv420p,setsar=1`;
  if (src && fs.existsSync(src)) {
    const skip = BRAND ? 2 : 0; // the first 2 frames of a cartoon3d render come out dark
    const have = dur(src) - skip / 30, cut = skip ? `trim=start_frame=${skip},setpts=PTS-STARTPTS,` : '';
    const vf = cut + (have < len ? `${fit},tpad=stop_mode=clone:stop_duration=${(len - have + 0.1).toFixed(2)}` : fit);
    ff(['-i', src, '-t', String(len), '-vf', vf, '-an', '-c:v', 'libx264', '-crf', '18', '-preset', 'fast', out]);
  } else {
    console.warn(`scene ${s.n}: no clip, using a placeholder card`);
    ff(['-f', 'lavfi', '-i', `color=c=0x101018:s=${W}x${H}:r=30:d=${len}`, '-vf', `drawtext=text='scene ${s.n}':fontcolor=white:fontsize=60:x=(w-tw)/2:y=(h-th)/2`, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', out]);
  }
  parts.push(out);
}
const list = path.join(work, 'list.txt'); fs.writeFileSync(list, parts.map((p) => `file '${p.replace(/\\/g, '/')}'`).join('\n'));
const video = path.join(work, 'video.mp4'); if (!voiceOnly) ff(['-f', 'concat', '-safe', '0', '-i', list, '-c', 'copy', video]);
let total = voiceOnly ? 0 : dur(video);
let prevEnd = -Infinity; // end of the previous voice line on the timeline

// 2. voice-over: one line per scene, placed at the scene's start. ElevenLabs gives exact word timings; Kokoro does not,
// so its captions are estimated from the audio's real length.
const useEL = P.voice?.engine === 'elevenlabs' && !!apiKey();
if (P.voice?.engine === 'elevenlabs' && !useEL) console.warn('ElevenLabs chosen but no ELEVENLABS_API_KEY: using Kokoro');
const kokoroVoice = P.voice?.engine === 'elevenlabs' ? 'am_michael' : (P.voice?.voice || 'am_michael'); // an ElevenLabs id means nothing to Kokoro
const picked = P.voice?.voice || DEFAULT_VOICE;
const voiceName = useEL ? ((BRAND && picked === DEFAULT_VOICE && VOICES.narrator) || picked) : kokoroVoice;
const opponentVoice = useEL ? P.voice?.opponent || VOICES.opponent || voiceName : voiceName === 'bm_george' ? 'am_onyx' : 'bm_george';
// voice-over is opt-in: only when the user picked a voice in the studio (voice.on === true)
const useVoice = !process.argv.includes('--no-voice') && P.voice?.on === true && voiceName !== 'none';
const useCaptions = true; // captions are fixed on for every video
// --reuse keeps the voice-over and sound files already in stitch/ (no new credits); captions are then estimated (brand: exact, from vo-NN.words.json)
const reuse = process.argv.includes('--reuse');
const SFX_VOL = +arg('--sfx-volume', BRAND ? '0.35' : '0.12'); // sound effects sit under the voice
const tts = path.join(BUILD, 'studio', 'tts');
const py = path.join(tts, '.venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
const lines = [];   // { n, f, at, end, words } — words already on the video's timeline
const sounds = [];  // { f, at } — ElevenLabs sound effects
const num = (s) => String(s.n).padStart(2, '0');
if (useVoice) for (const s of P.scenes) for (const [i, { who, text }] of (BRAND ? voiceParts(s.narration || '') : [{ who: 'narrator', text: (s.narration || '').trim() }]).entries()) {
  if (!text) continue;
  const f = path.join(work, `vo-${num(s)}${i ? `-${i + 1}` : ''}.mp3`), timing = f.replace(/mp3$/, 'words.json');
  const voice = who === 'opponent' ? opponentVoice : voiceName;
  if (who === 'opponent' && voice === voiceName) console.warn(`scene ${s.n}: no opponent voice in tools/brand.mjs, using the narrator's`);
  let words = null;
  try {
    if (reuse && fs.existsSync(f) && fs.statSync(f).size > 0) { if (BRAND && fs.existsSync(timing)) words = JSON.parse(fs.readFileSync(timing, 'utf8')); }
    else {
      if (useEL) words = (await speak(text, voice, f)).words;
      else {
        const r = spawnSync(py, [path.join(tts, 'speak.py'), f, voice, '1.0'], { input: text, encoding: 'utf8' });
        if (r.status !== 0 || !fs.existsSync(f)) { console.warn(`scene ${s.n}: voice failed ${r.stderr?.slice(-300)}`); continue; }
      }
      if (BRAND) {
        const fast = f.replace(/mp3$/, 'fast.mp3');
        ff(['-i', f, '-filter:a', `atempo=${TEMPO}`, fast]); fs.renameSync(fast, f);
        words = words?.map((x) => ({ w: x.w, s: x.s / TEMPO, e: x.e / TEMPO }));
        fs.writeFileSync(timing, JSON.stringify(words ?? null));
      }
    }
  } catch (e) { console.warn(`scene ${s.n}: voice failed ${e.message}`); continue; }
  const d = dur(f), room = s.end - s.start;
  if (d > room + 0.05) console.warn(`scene ${s.n}: narration is ${d.toFixed(1)} s for a ${room.toFixed(1)} s scene (it will run over)`);
  const at = BRAND ? Math.max(s.start, prevEnd + 0.04) : s.start + 0.15; // brand: from 0.00 s, 0.04 s apart, never overlapping
  prevEnd = at + d;
  if (BRAND) console.log(`scene ${s.n} ${who}: voice ${at.toFixed(2)}-${prevEnd.toFixed(2)} s, scene ${s.start}-${s.end} s`);
  const timed = words?.length ? words : estimateWords(text, d);
  // `last` keeps a caption from joining two lines (two voices, or two scenes)
  lines.push({ n: s.n, f, at, end: prevEnd, words: timed.map((x, k) => ({ w: x.w, s: x.s + at, e: x.e + at, last: BRAND && k === timed.length - 1 })) });
}
if (voiceOnly) process.exit(0);

// brand: the video ends 0.1 s after the last word, so it loops. A shorter picture holds its last frame; a longer one is cut,
// unless the script ends on a silent scene.
if (BRAND && lines.length) {
  const end = prevEnd + 0.1;
  if (end > total) {
    const longer = path.join(work, 'video-tail.mp4');
    ff(['-i', video, '-vf', `tpad=stop_mode=clone:stop_duration=${(end - total + 0.05).toFixed(3)}`, '-an', '-c:v', 'libx264', '-crf', '18', '-preset', 'fast', '-pix_fmt', 'yuv420p', longer]);
    fs.renameSync(longer, video); total = end;
  } else if (lines.at(-1).n === P.scenes.at(-1).n) total = end;
}

// 2b. sound effects (ElevenLabs): each scene's "sound" line, as long as the scene, under the narration
if (useEL && P.sfx !== false) for (const s of P.scenes) {
  const what = (s.sound || '').trim(), len = s.end - s.start;
  if (!what || !(len > 0)) continue;
  const f = path.join(work, `sfx-${num(s)}.mp3`);
  if (reuse && fs.existsSync(f)) { sounds.push({ f, at: s.start }); continue; }
  try { await soundEffect(`${what}, sound effects only, no music, no melody`, len, f); sounds.push({ f, at: s.start }); }
  catch (e) { console.warn(`scene ${s.n}: sound effect failed ${e.message}`); }
}

// 3. music from tvhead's free generator (optional)
let music = null; const preset = arg('--music', P.music && P.music !== 'auto' ? P.music : 'lofi');
if (preset !== 'none') {
  try {
    const { renderMusic } = await import(pathToFileURL(path.join(BUILD, 'studio', 'lib', 'music.mjs')).href);
    music = path.join(work, 'music.mp3');
    await renderMusic({ preset, duration: total + 0.5, seed: 7 }, music);
  } catch (e) { console.warn('music skipped: ' + e.message); music = null; }
}

// 4. mix, burn in the captions, mux
const inputs = ['-i', video]; const filters = []; const mixIn = []; let k = 0;
const delay = (at) => `adelay=${Math.round(at * 1000)}:all=1`;
for (const l of lines) { k++; inputs.push('-i', l.f); filters.push(`[${k}:a]${delay(l.at)},aresample=48000[v${k}]`); mixIn.push(`[v${k}]`); }
for (const x of sounds) { k++; inputs.push('-i', x.f); filters.push(`[${k}:a]${delay(x.at)},aresample=48000,volume=${SFX_VOL}[s${k}]`); mixIn.push(`[s${k}]`); }
if (music && fs.existsSync(music)) {
  const cut = BRAND && musicCut(lines, total); // brand: the bed drops out in the silence before the payoff
  k++; inputs.push('-i', music); mixIn.push('[m]');
  filters.push(`[${k}:a]volume=${BRAND ? '-18dB' : lines.length ? 0.22 : 0.6}${cut ? `,volume=0:enable='between(t,${cut[0].toFixed(3)},${cut[1].toFixed(3)})'` : ''},aresample=48000[m]`);
  if (cut) console.log(`music cut ${cut[0].toFixed(2)}-${cut[1].toFixed(2)} s, before the payoff`);
}
const captions = useCaptions && lines.length > 0;
if (captions) {
  fs.writeFileSync(path.join(work, 'captions.ass'), buildAss(lines.flatMap((l) => l.words), W, H, BRAND ? Math.round(W * 0.1) : 60, BRAND));
  filters.push('[0:v]ass=captions.ass[vout]');
}
if (mixIn.length) filters.push(`${mixIn.join('')}amix=inputs=${mixIn.length}:normalize=0:duration=longest,loudnorm=I=-14:TP=-1.5:LRA=11${BRAND ? ',alimiter=limit=0.7:level=0:attack=1' : ''}[a]`);
const final = path.join(dir, 'final.mp4');
if (filters.length) {
  const args = [...inputs, '-filter_complex', filters.join(';'), '-map', captions ? '[vout]' : '0:v'];
  if (mixIn.length) args.push('-map', '[a]', '-c:a', 'aac', '-b:a', '192k');
  args.push('-t', String(total), '-c:v', captions ? 'libx264' : 'copy', ...(captions ? ['-crf', '18', '-preset', 'fast', '-pix_fmt', 'yuv420p'] : []), '-movflags', '+faststart', final);
  ff(args);
} else ff(['-i', video, '-c', 'copy', '-movflags', '+faststart', final]);
console.log(`final.mp4: ${total.toFixed(2)} s, ${W}x${H}, ${lines.length} narration line(s), ${sounds.length} sound effect(s), captions: ${captions ? 'yes' : 'no'}, music: ${music ? preset : 'none'}`);
