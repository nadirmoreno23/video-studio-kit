// ElevenLabs text-to-speech for Video Studio. The key is read from video-studio/.env (git-ignored) or the environment.
// It is only ever sent to api.elevenlabs.io and never returned by the server or shown in the UI.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const VS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const API = 'https://api.elevenlabs.io/v1';
const MODEL = 'eleven_multilingual_v2'; // Spanish and English

export function apiKey() {
  if (process.env.ELEVENLABS_API_KEY) return process.env.ELEVENLABS_API_KEY.trim();
  const f = path.join(VS, '.env');
  if (!fs.existsSync(f)) return '';
  const m = fs.readFileSync(f, 'utf8').match(/^\s*ELEVENLABS_API_KEY\s*=\s*(.*?)\s*$/m);
  return m ? m[1].replace(/^["']|["']$/g, '') : '';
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

// one narration line → mp3 file
export async function speak(text, voiceId, outFile) {
  const r = await call(`${API}/text-to-speech/${encodeURIComponent(voiceId)}?output_format=mp3_44100_128`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'audio/mpeg' },
    body: JSON.stringify({ text, model_id: MODEL }),
  });
  fs.writeFileSync(outFile, Buffer.from(await r.arrayBuffer()));
  return outFile;
}
