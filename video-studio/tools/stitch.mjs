#!/usr/bin/env node
// Stitch a Video Studio project: clips (one per scene) → fitted to each scene's length and the format → the clip's own
// audio kept → per scene: a sound effect made from its `sound` text (ElevenLabs sound generation, cached) and the
// narration (ElevenLabs or Kokoro) at the scene's start → optional music under it, ducked by the narration → final.mp4 at -14 LUFS.
//   node tools/stitch.mjs <slug> [--music lofi|ambient|upbeat|epic|none] [--no-voice] [--no-sfx]
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { speakTimed, soundEffect } from './elevenlabs.mjs';
import { blocksFromWords, cuesFromBlocks, assFile } from './subtitles.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BUILD = path.resolve(ROOT, '..');
const slug = process.argv[2];
const arg = (n, d) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : d; };
const dir = path.join(ROOT, 'projects', slug), P = JSON.parse(fs.readFileSync(path.join(dir, 'project.json'), 'utf8'));
const work = path.join(dir, 'stitch'); fs.mkdirSync(work, { recursive: true });
const SIZE = { '9:16': [1080, 1920], '16:9': [1920, 1080], '1:1': [1080, 1080] }[P.format || '9:16'];
// audio levels relative to the narration (1.0): effects and music sit well under the voice, and the music lower still while it talks
const LEVEL = { voice: 1, clip: 0.6, sfx: 0.25, musicWithVoice: 0.08, musicAlone: 0.25 };
const run = (cmd, args) => { const r = spawnSync(cmd, args, { encoding: 'utf8', maxBuffer: 1 << 26 }); if (r.status !== 0) { console.error(r.stderr?.slice(-1500)); throw new Error(`${cmd} failed`); } return r.stdout; };
const ff = (args) => run('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args]);
const dur = (f) => +run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f]).trim();
const hasAudio = (f) => run('ffprobe', ['-v', 'error', '-select_streams', 'a', '-show_entries', 'stream=codec_type', '-of', 'csv=p=0', f]).trim() !== '';
const AUDIO = ['-c:a', 'aac', '-ar', '48000', '-ac', '2'];

// 1. every scene clip → exact length, format, 30 fps (freeze the last frame if a clip is short; fit inside with a dark pad).
//    The clip's own audio is kept, padded or cut to the scene; a silent track stands in when the clip has none.
const parts = [];
for (const s of P.scenes) {
  const len = +(s.end - s.start).toFixed(3);
  if (!(len > 0)) continue;
  const src = s.clip ? path.join(dir, s.clip) : null;
  const out = path.join(work, `part-${String(s.n).padStart(2, '0')}.mp4`);
  const [W, H] = SIZE;
  const fit = `scale=${W}:${H}:force_original_aspect_ratio=decrease,pad=${W}:${H}:(ow-iw)/2:(oh-ih)/2:color=0x101018,fps=30,format=yuv420p,setsar=1`;
  if (src && fs.existsSync(src)) {
    const have = dur(src);
    const vf = have < len ? `${fit},tpad=stop_mode=clone:stop_duration=${(len - have + 0.1).toFixed(2)}` : fit;
    if (hasAudio(src)) ff(['-i', src, '-t', String(len), '-vf', vf, '-af', 'apad', '-c:v', 'libx264', '-crf', '18', '-preset', 'fast', ...AUDIO, out]);
    else ff(['-i', src, '-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo', '-map', '0:v', '-map', '1:a', '-t', String(len), '-vf', vf, '-c:v', 'libx264', '-crf', '18', '-preset', 'fast', ...AUDIO, out]);
  } else {
    console.warn(`scene ${s.n}: no clip, using a placeholder card`);
    ff(['-f', 'lavfi', '-i', `color=c=0x101018:s=${W}x${H}:r=30:d=${len}`, '-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo', '-map', '0:v', '-map', '1:a', '-vf', `drawtext=text='scene ${s.n}':fontcolor=white:fontsize=60:x=(w-tw)/2:y=(h-th)/2`, '-t', String(len), '-c:v', 'libx264', '-pix_fmt', 'yuv420p', ...AUDIO, out]);
  }
  parts.push(out);
}
const list = path.join(work, 'list.txt'); fs.writeFileSync(list, parts.map((p) => `file '${p.replace(/\\/g, '/')}'`).join('\n'));
const video = path.join(work, 'video.mp4'); ff(['-f', 'concat', '-safe', '0', '-i', list, '-c', 'copy', video]);
const total = dur(video);

// 2a. sound effects: each scene's `sound` text becomes its own effect, placed at the scene's start. Made with ElevenLabs
//     sound generation (the key the voice already uses) and cached per text and length, so a rebuild does not pay twice.
const sfx = [];
const SILENT = /^\s*(|none|ninguno|silencio|silence|-|n\/a)\s*$/i;
if (!process.argv.includes('--no-sfx')) for (const s of P.scenes) {
  const text = (s.sound || '').trim(), len = +(s.end - s.start).toFixed(2);
  if (SILENT.test(text) || !(len > 0)) continue;
  const secs = Math.min(10, Math.max(0.5, len));
  const key = crypto.createHash('md5').update(`${text}|${secs}`).digest('hex').slice(0, 8);
  const f = path.join(dir, 'sfx', `scene-${String(s.n).padStart(2, '0')}-${key}.mp3`);
  if (!fs.existsSync(f)) {
    try { fs.mkdirSync(path.dirname(f), { recursive: true }); await soundEffect(`${text}. Sound effect only: no music, no voice.`, secs, f); }
    catch (e) { console.warn(`scene ${s.n}: sound effect skipped (${e.message})`); continue; }
  }
  sfx.push({ f, at: s.start + 0.05, len, gain: LEVEL.sfx });
}

// 2b. narration: one line per scene at the scene's start. Opt-in: only when the user picked a voice (voice.on === true)
const voiceName = P.voice?.voice || 'am_michael';
const useVoice = !process.argv.includes('--no-voice') && P.voice?.on === true && voiceName !== 'none';
const tts = path.join(BUILD, 'studio', 'tts');
const py = path.join(tts, '.venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
const voice = [];
const subWords = []; // word timings on the final timeline, from ElevenLabs only (Kokoro gives none)
const elevenVoice = P.voice?.engine === 'elevenlabs';
// project.censor = ["puto"]: that word is muted in the narration and covered by a short beep; its caption reads p***.
// Single quotes around words are dropped from the captions.
const normWord = (t) => t.replace(/^['‘’"“”«»]+/, '').replace(/['‘’"“”«»]+(?=[.,;:!?…]*$)/, '');
const censorSet = new Set((P.censor || []).map((c) => String(c).toLowerCase()));
const isCensored = (t) => censorSet.has(normWord(t).replace(/[.,;:!?…]+$/, '').toLowerCase());
const maskWord = (t) => { const c = normWord(t), tail = (/[.,;:!?…]+$/.exec(c) || [''])[0], body = c.slice(0, c.length - tail.length); return body[0] + '***' + tail; };
const beeps = [];
if (useVoice) for (const s of P.scenes) {
  const text = (s.narration || '').trim(); if (!text) continue;
  const f = path.join(work, `vo-${String(s.n).padStart(2, '0')}.mp3`);
  let words = null;
  if (elevenVoice) { // same file name and timing as Kokoro: the scene sync below does not change
    // the audio and its word timings are kept beside it; a rebuild reuses them while the text and voice are unchanged
    const meta = `${f}.json`, cached = fs.existsSync(f) && fs.existsSync(meta) ? JSON.parse(fs.readFileSync(meta, 'utf8')) : null;
    if (cached?.text === text && cached?.voice === voiceName) words = cached.words;
    else try { words = await speakTimed(text, voiceName, f); fs.writeFileSync(meta, JSON.stringify({ text, voice: voiceName, words })); }
    catch (e) { console.warn(`scene ${s.n}: ElevenLabs voice failed (${e.message})`); continue; }
  } else {
    const r = spawnSync(py, [path.join(tts, 'speak.py'), f, voiceName, '1.0'], { input: text, encoding: 'utf8' });
    if (r.status !== 0 || !fs.existsSync(f)) { console.warn(`scene ${s.n}: voice failed ${r.stderr?.slice(-300)}`); continue; }
  }
  const d = dur(f), room = s.end - s.start;
  if (d > room + 0.05) console.warn(`scene ${s.n}: narration is ${d.toFixed(1)} s for a ${room.toFixed(1)} s scene (it will run over)`);
  // a line that is longer than its scene is sped up 10 %, and no line starts before the previous one has finished
  // (otherwise two voices, and two captions, overlap)
  const tempo = d > room + 0.05 ? 1.1 : 1, prevEnd = voice.length ? voice[voice.length - 1].end : 0;
  const at = Math.max(s.start + 0.15, prevEnd + 0.2);
  const mutes = [];
  for (const w of words || []) if (isCensored(w.text)) {
    const a0 = w.start / tempo, a1 = w.end / tempo, bf = path.join(work, `beep-${beeps.length}.wav`);
    mutes.push([Math.max(0, a0 - 0.02), a1 + 0.02]);
    ff(['-f', 'lavfi', '-i', `sine=frequency=1000:duration=${(a1 - a0).toFixed(3)}`, '-af', `volume=0.45,afade=t=in:d=0.008,afade=t=out:st=${Math.max(0, a1 - a0 - 0.01).toFixed(3)}:d=0.01`, '-ar', '48000', '-ac', '2', bf]);
    beeps.push({ f: bf, at: at + a0, gain: 1 });
  }
  voice.push({ f, at, gain: 1, tempo, end: at + d / tempo, mutes });
  if (at > s.start + 0.2) console.warn(`scene ${s.n}: narration starts ${(at - s.start).toFixed(1)} s late so it does not overlap the previous line`);
  for (const w of words || []) subWords.push({ text: isCensored(w.text) ? maskWord(w.text) : normWord(w.text), start: at + w.start / tempo, end: at + w.end / tempo });
}
if (useVoice && !elevenVoice) console.warn('subtitles skipped: they need the ElevenLabs voice (word timings)');

// 2c. music from tvhead's free generator (optional), one continuous bed for the whole video
let music = null; const preset = arg('--music', P.music && P.music !== 'auto' ? P.music : 'lofi');
if (preset !== 'none') {
  try {
    const { renderMusic } = await import(pathToFileURL(path.join(BUILD, 'studio', 'lib', 'music.mjs')).href);
    music = path.join(work, 'music.mp3');
    await renderMusic({ preset, duration: total + 0.5, seed: 7 }, music);
  } catch (e) { console.warn('music skipped: ' + e.message); music = null; }
}

// 3. mix and mux. Filter graph: clip audio, sound effects and narration are delayed to their scene, the narration keys a
//    compressor that ducks the music, music fades in and out, everything is summed and normalised to -14 LUFS.
// ffmpeg runs inside the work folder with short names: a long episode has 100+ effects and narration lines, and every
// absolute path plus the filter text would overflow the Windows command line (32,767 characters)
const inputs = ['-i', path.basename(video)]; const F = []; const tracks = [];
const addInput = (l, extra = '') => {
  const i = inputs.length / 2, ms = Math.round(l.at * 1000), name = path.basename(l.f), local = path.join(work, name);
  if (path.resolve(l.f) !== path.resolve(local)) fs.copyFileSync(l.f, local);
  inputs.push('-i', name);
  F.push(`[${i}:a]aformat=channel_layouts=stereo,aresample=48000,${extra ? extra + ',' : ''}adelay=${ms}|${ms},volume=${l.gain}[t${i}]`);
  return `[t${i}]`;
};
F.push(`[0:a]aformat=channel_layouts=stereo,aresample=48000,volume=${LEVEL.clip}[clip]`); tracks.push('[clip]');
// each effect starts on its action (leading silence removed), is levelled (generated effects come out at very different
// volumes), then trimmed to its scene and faded out
for (const l of sfx) tracks.push(addInput(l, `silenceremove=start_periods=1:start_threshold=-40dB,dynaudnorm=f=120:g=7,atrim=0:${l.len},afade=t=out:st=${Math.max(0, l.len - 0.3).toFixed(2)}:d=0.3`));
const voiceLabels = voice.map((l) => addInput(l, [l.tempo > 1 ? `atempo=${l.tempo}` : '', ...(l.mutes || []).map(([a, b]) => `volume='if(between(t,${a.toFixed(3)},${b.toFixed(3)}),0,1)':eval=frame`)].filter(Boolean).join(',')));
for (const b of beeps) voiceLabels.push(addInput(b));
const final = path.join(dir, 'final.mp4');
let musicLabel = null;
if (music && fs.existsSync(music)) {
  const i = inputs.length / 2; inputs.push('-i', path.basename(music));
  const base = voice.length ? LEVEL.musicWithVoice : LEVEL.musicAlone;
  F.push(`[${i}:a]aformat=channel_layouts=stereo,aresample=48000,volume=${base},afade=t=in:d=1,afade=t=out:st=${Math.max(0, total - 2).toFixed(2)}:d=2[mus]`);
  musicLabel = '[mus]';
}
if (voiceLabels.length) {
  F.push(`${voiceLabels.join('')}amix=inputs=${voiceLabels.length}:normalize=0:duration=longest[vbus]`);
  if (musicLabel) {
    // the narration keys the ducking; the key is padded with silence, because sidechaincompress stops when its key stops
    F.push('[vbus]asplit=2[vkey][vout]', '[vkey]apad[vkeyp]', `${musicLabel}[vkeyp]sidechaincompress=threshold=0.03:ratio=6:attack=20:release=400[mduck]`);
    musicLabel = '[mduck]';
    tracks.push('[vout]');
  } else tracks.push('[vbus]');
}
if (musicLabel) tracks.push(musicLabel);
F.push(`${tracks.join('')}amix=inputs=${tracks.length}:normalize=0:duration=longest,loudnorm=I=-14:TP=-1.5:LRA=11[a]`);
// 4. subtitles: a separate caption layer (ASS) burned over the picture in the final encode. The picture is re-encoded only then.
const subsOn = subWords.length > 0 && !process.argv.includes('--no-subs');
const vert = SIZE[1] > SIZE[0];
const cues = subsOn ? cuesFromBlocks(blocksFromWords(subWords, vert ? 44 : undefined), total, vert ? 24 : undefined) : [];
const videoArgs = subsOn ? ['-vf', 'ass=subs.ass', '-c:v', 'libx264', '-crf', '18', '-preset', 'fast', '-pix_fmt', 'yuv420p'] : ['-c:v', 'copy'];
if (subsOn) fs.writeFileSync(path.join(work, 'subs.ass'), assFile(cues, SIZE));
// run in the work folder so the ASS path needs no escaping on Windows
// the filter graph goes in a script file: its text alone can exceed the command-line limit on a long episode
fs.writeFileSync(path.join(work, 'mix.fg'), F.join(';'));
const r = spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...inputs, '-filter_complex_script', 'mix.fg', '-map', '0:v', '-map', '[a]', '-t', String(total), ...videoArgs, '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', final], { cwd: work, encoding: 'utf8', maxBuffer: 1 << 26 });
if (r.error || r.status !== 0) { console.error(r.error?.message || r.stderr?.slice(-1500)); throw new Error('ffmpeg failed (final mix)'); }
console.log(`final.mp4: ${total.toFixed(2)} s, ${SIZE.join('x')}, ${sfx.length} sound effect(s), ${voice.length} narration line(s), ${cues.length} subtitle(s), music: ${musicLabel ? preset : 'none'}`);
