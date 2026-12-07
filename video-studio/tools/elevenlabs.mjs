// ElevenLabs text-to-speech for Video Studio. The key is read from video-studio/.env (git-ignored) or the environment.
// It is only ever sent to api.elevenlabs.io and never returned by the server or shown in the UI.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const VS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const API = 'https://api.elevenlabs.io/v1';
const MODEL = 'eleven_multilingual_v2'; // Spanish and English

// order: environment variable, then video-studio/.env, then the key Claude Code already holds for its ElevenLabs connector
export function apiKey() {
  if (process.env.ELEVENLABS_API_KEY) return process.env.ELEVENLABS_API_KEY.trim();
  const f = path.join(VS, '.env');
  if (fs.existsSync(f)) {
    const m = fs.readFileSync(f, 'utf8').match(/^\s*ELEVENLABS_API_KEY\s*=\s*(.*?)\s*$/m);
    if (m && m[1]) return m[1].replace(/^["']|["']$/g, '');
  }
  try {
    const cfg = JSON.parse(fs.readFileSync(path.join(os.homedir(), '.claude.json'), 'utf8'));
    return String(cfg.mcpServers?.elevenlabs?.env?.ELEVENLABS_API_KEY || '').trim();
  } catch { return ''; }
}

async function call(url, init = {}) {
  const key = apiKey();
  if (!key) throw new Error('no ElevenLabs key: add ELEVENLABS_API_KEY to video-studio/.env');
  const r = await fetch(url, { ...init, headers: { 'xi-api-key': key, ...(init.headers || {}) } });
  if (!r.ok) throw new Error(`ElevenLabs ${r.status}: ${(await r.text()).slice(0, 160).replace(key, '***')}`);
  return r;
}

// the voices in the account, with id and name only
export async function listVoices() {
  const j = await (await call(`${API}/voices`)).json();
  return (j.voices || []).map((v) => ({ id: v.voice_id, name: v.name, category: v.category || '' })).sort((a, b) => a.name.localeCompare(b.name));
}

// one sound effect, generated from a text prompt for a given length (0.5–30 s) → mp3 file
export async function soundEffect(text, seconds, outFile) {
  const r = await call(`${API}/sound-generation?output_format=mp3_44100_128`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'audio/mpeg' },
    body: JSON.stringify({ text, duration_seconds: seconds, prompt_influence: 0.5 }),
  });
  fs.writeFileSync(outFile, Buffer.from(await r.arrayBuffer()));
  return outFile;
}

// one narration line → mp3 file, plus the word timings of that audio ([{ text, start, end }] in seconds from its start).
// Uses the character alignment of the raw text, so the words are the ones written in the script.
export async function speakTimed(text, voiceId, outFile) {
  const r = await call(`${API}/text-to-speech/${encodeURIComponent(voiceId)}/with-timestamps?output_format=mp3_44100_128`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text, model_id: MODEL }),
  });
  const j = await r.json();
  fs.writeFileSync(outFile, Buffer.from(j.audio_base64, 'base64'));
  const { characters: ch, character_start_times_seconds: st, character_end_times_seconds: en } = j.alignment;
  const words = []; let cur = null;
  ch.forEach((c, i) => {
    if (/\s/.test(c)) { if (cur) words.push(cur); cur = null; return; }
    if (!cur) cur = { text: '', start: st[i], end: en[i] };
    cur.text += c; cur.end = en[i];
  });
  if (cur) words.push(cur);
  return words;
}

// one narration line → mp3 file
export async function speak(text, voiceId, outFile) {
  const r = await call(`${API}/text-to-speech/${encodeURIComponent(voiceId)}?output_format=mp3_44100_128`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'audio/mpeg' },
    body: JSON.stringify({ text, model_id: MODEL }),
  });
  fs.writeFileSync(outFile, Buffer.from(await r.arrayBuffer()));
  return outFile;
}
