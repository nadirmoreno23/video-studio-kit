// ElevenLabs for Video Studio: voice-over with word timings, sound effects and the voice list.
// The key comes from ELEVENLABS_API_KEY (environment) or video-studio/.env. Without a key nothing here runs.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const API = 'https://api.elevenlabs.io/v1';
export const DEFAULT_VOICE = 'pNInz6obpgDQGcFmaJgB'; // Adam
export const MODEL = process.env.VS_ELEVENLABS_MODEL || 'eleven_v4';

export function apiKey() {
  if (process.env.ELEVENLABS_API_KEY) return process.env.ELEVENLABS_API_KEY.trim();
  const f = path.join(ROOT, '.env');
  if (!fs.existsSync(f)) return null;
  const m = fs.readFileSync(f, 'utf8').match(/^\s*ELEVENLABS_API_KEY\s*=\s*(.+?)\s*$/m);
  return m ? m[1].replace(/^["']|["']$/g, '') : null;
}

async function call(url, body) {
  const key = apiKey();
  if (!key) throw new Error('no ELEVENLABS_API_KEY (set it in the environment or video-studio/.env)');
  const r = await fetch(url, { method: 'POST', headers: { 'xi-api-key': key, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  if (!r.ok) throw new Error(`ElevenLabs ${r.status}: ${(await r.text()).slice(0, 300)}`);
  return r;
}

// Narration with word timings. Returns { duration, words: [{ w, s, e }] } in seconds from the start of the file.
export async function speak(text, voiceId, outFile) {
  const r = await call(`${API}/text-to-speech/${voiceId}/with-timestamps?output_format=mp3_44100_128`, {
    text, model_id: MODEL, voice_settings: { stability: 0.5, similarity_boost: 0.75, use_speaker_boost: true },
  });
  const j = await r.json();
  fs.writeFileSync(outFile, Buffer.from(j.audio_base64, 'base64'));
  const a = j.normalized_alignment || j.alignment;
  const words = [];
  let cur = null;
  a.characters.forEach((ch, i) => {
    const s = a.character_start_times_seconds[i], e = a.character_end_times_seconds[i];
    if (/\s/.test(ch)) { if (cur) { words.push(cur); cur = null; } return; }
    if (!cur) cur = { w: '', s, e };
    cur.w += ch; cur.e = e;
  });
  if (cur) words.push(cur);
  return { duration: words.length ? words[words.length - 1].e : 0, words };
}

// One sound effect of the given length (0.5-30 s), written as mp3.
export async function soundEffect(text, seconds, outFile) {
  const r = await call(`${API}/sound-generation?output_format=mp3_44100_128`, {
    text, duration_seconds: Math.min(30, Math.max(0.5, seconds)), prompt_influence: 0.5,
  });
  fs.writeFileSync(outFile, Buffer.from(await r.arrayBuffer()));
}

// Voices for the studio's voice-over menu. Empty when there is no key or the request fails.
export async function listVoices() {
  if (!apiKey()) return [];
  try {
    const r = await fetch(`${API}/voices`, { headers: { 'xi-api-key': apiKey() } });
    if (!r.ok) return [];
    const j = await r.json();
    return j.voices.map((v) => ({ id: v.voice_id, name: v.name, labels: v.labels || {} }))
      .sort((a, b) => a.name.localeCompare(b.name));
  } catch { return []; }
}
