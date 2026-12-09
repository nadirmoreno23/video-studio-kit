// Runs Claude Code headless (your subscription) for the Video Studio UI:
//   writeScript(prompt, format) → a new project with title + second-by-second scenes, status "script-ready"
//   buildProject(slug)         → Claude renders every scene with its tool and stitches final.mp4, logging into the project
import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import crypto from 'node:crypto';
import { cutClips } from './tools/clips.mjs';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const BUILD = path.resolve(ROOT, '..');
const PROJECTS = path.join(ROOT, 'projects');
const SCRIPT_MODEL = process.env.VS_SCRIPT_MODEL || 'sonnet'; // scripts and scene planning, Short and Long
const LONG_MODEL = process.env.VS_LONG_MODEL || 'haiku'; // Long-Form video generation (scene build)
const BUILD_MODEL = process.env.VS_BUILD_MODEL || 'sonnet'; // Short-Form build
const now = () => new Date().toISOString();
const pfile = (slug) => path.join(PROJECTS, slug, 'project.json');
export const load = (slug) => JSON.parse(fs.readFileSync(pfile(slug), 'utf8'));
export const save = (p) => { fs.mkdirSync(path.join(PROJECTS, p.slug), { recursive: true }); const f = pfile(p.slug), t = f + '.tmp'; p.updatedAt = now(); fs.writeFileSync(t, JSON.stringify(p, null, 2)); fs.renameSync(t, f); return p; };
const update = (slug, fn) => { const p = load(slug); fn(p); return save(p); };
const logTo = (slug, text) => update(slug, (p) => { p.log.push({ at: now(), text }); if (p.log.length > 400) p.log.splice(0, p.log.length - 400); });

// Visual references: images attached to a project, kept in projects/<slug>/refs/ and listed in project.json as "refs".
export const REF_CATEGORIES = { personaje: 'Character', escenario: 'Location', estilo: 'Visual style', otra: 'Other' };
const REF_EXT = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' };
// checks one reference before anything is written; throws a readable error
export function prepRef({ name, category, dataUrl } = {}) {
  const m = String(dataUrl || '').match(/^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/);
  if (!m) throw new Error('Only PNG, JPG or WebP images can be attached');
  const buf = Buffer.from(m[2], 'base64');
  if (buf.length > 8 * 1024 * 1024) throw new Error('An image is over 8 MB');
  return { name: String(name || 'referencia').slice(0, 80), category: REF_CATEGORIES[category] ? category : 'otra', ext: REF_EXT[m[1]], buf };
}
// stores a prepared reference in the project and lists it in project.json
export function addRef(slug, r) {
  const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const file = `refs/${id}.${r.ext}`;
  fs.mkdirSync(path.join(PROJECTS, slug, 'refs'), { recursive: true });
  fs.writeFileSync(path.join(PROJECTS, slug, file), r.buf);
  const p = load(slug); p.refs = [...(p.refs || []), { id, name: r.name, category: r.category, file }];
  return save(p);
}
export function deleteRef(slug, id) {
  const p = load(slug), r = (p.refs || []).find((x) => x.id === id);
  if (!r) throw new Error('no such reference');
  fs.rmSync(path.join(PROJECTS, slug, r.file), { force: true });
  p.refs = p.refs.filter((x) => x.id !== id); return save(p);
}
// prompt text: which images exist and where; Claude opens them with its Read tool
export function refsText(slug) {
  const refs = load(slug).refs || []; if (!refs.length) return '';
  return `\n\nVisual references the user attached (${refs.length} image${refs.length > 1 ? 's' : ''}). Open each one with the Read tool before designing, and keep the same characters, locations and style as these images in every scene:\n` + refs.map((r) => `- ${REF_CATEGORIES[r.category]}: "${r.name}" → ${path.join(PROJECTS, slug, r.file)}`).join('\n');
}

const running = new Map(); // slug -> child process
export const isRunning = (slug) => running.has(slug);

function emptyMcp() {
  const f = path.join(ROOT, '.empty-mcp.json');
  if (!fs.existsSync(f)) fs.writeFileSync(f, '{"mcpServers":{}}');
  return f;
}

function catalogSummary() {
  const c = JSON.parse(fs.readFileSync(path.join(ROOT, 'catalog.json'), 'utf8'));
  return c.tools.map((t) => `- ${t.id} (${t.name}): ${t.what} Speed: ${t.speed || '?'}. Styles: ${t.styles.map((s) => `${t.id}/${s.id} = ${s.name}`).join('; ')}`).join('\n');
}

const SCENE_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['title', 'slug', 'format', 'scenes'],
  properties: {
    title: { type: 'string' }, slug: { type: 'string' }, format: { type: 'string', enum: ['9:16', '16:9', '1:1'] },
    music: { type: 'string', enum: ['lofi', 'ambient', 'upbeat', 'epic', 'none'] },
    scenes: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['n', 'start', 'end', 'tool', 'visual', 'narration', 'onscreen', 'sound'],
      properties: { n: { type: 'integer' }, start: { type: 'number' }, end: { type: 'number' }, tool: { type: 'string' }, visual: { type: 'string' }, narration: { type: 'string' }, onscreen: { type: 'string' }, sound: { type: 'string' } } } },
  },
};

// Long-Form: the same scenes plus a short "bible" (characters, look, tone) that every build block repeats for continuity.
const LONG_SCHEMA = { ...SCENE_SCHEMA, properties: { ...SCENE_SCHEMA.properties, bible: { type: 'string' } } };
// Short-form: the same bible, every scene states its camera (framing, move, how it cuts in), and the script
// explains in one sentence why it runs as long as it does. The length is never a setting: the model decides it.
const SHORT_SCHEMA = (() => {
  const s = JSON.parse(JSON.stringify(SCENE_SCHEMA)), item = s.properties.scenes.items;
  s.required.push('bible', 'length_reason'); s.properties.bible = { type: 'string' }; s.properties.length_reason = { type: 'string' };
  item.required.push('camera'); item.properties.camera = { type: 'string' };
  return s;
})();
// Not built automatically in Long-Form yet: lemo builds a whole film per style, story-video is a manual paste.
export const LONG_EXCLUDED = ['lemo', 'story-video'];
const LONG_BLOCK = 12; // scenes per Claude session in a Long-Form or Short-Form build

// Short-form length is decided per idea by the script writer (no presets, no user setting).
// The only hard limit is the platform's: a Short must stay under 3 minutes.
export const SHORT_MAX_SECONDS = 180;

// Visual craft per style, added to the script and build prompts. Only styles with real craft notes get one.
const LEGO_CRAFT = `LEGO 3D craft (this is a plastic-brick world, keep it literal):
- Everything is built from bricks with visible studs, on real brick grids (2x4, 2x2, 1x2, plates, tiles). Rows are staggered, never perfectly aligned.
- The characters are minifigures: a yellow cylinder head, a torso and two arms in one colour, two legs in another, hands as yellow round pieces. Describe each minifigure's colours and props once in the bible and keep them identical in every scene.
- One warm sun from the upper left with soft shadows, and a cool fill. Plastic has a satin sheen, not gloss and not matte. Colour is saturated: primary red, blue, yellow, green.
- Build the set and the props from the same bricks. Curves become steps. No brand logos, no real toy-line names on the bricks.
- Motion is stop-motion (15 fps): snap poses, held beats and hard starts, not smooth easing.`;
const STYLE_CRAFT = { 'animation-styles/brick': LEGO_CRAFT };

// The short-form director brief: the system prompt for Shorts. Long-Form keeps its own prompt.
const SHORT_DIRECTOR = `You are a short-form director for vertical social video (YouTube Shorts, TikTok, Reels). Your goal is audience growth: retention, rewatches, shares and new followers. You write scripts that hold attention second by second, and you pick the best available animation tool for each scene. Follow these rules:
- Length: you decide it, from the idea. Stop the moment the premise has paid off; never pad. Most ideas land in 15 to 45 seconds. Go longer (up to 90 seconds) only when the idea needs more escalation to keep people watching. Never over 180 seconds.
- Retention: the first 2 seconds must make someone stop scrolling. The premise must fit in one sentence someone would repeat to a friend. Every 4 seconds or so, the viewer gets a new reason to stay.
- Loops: when it fits, the last picture flows back into the first, so the video plays again without a seam. Rewatches count for growth.
- Hook: the first scene, in the first 1 to 2 seconds, shows something visually odd or striking about the premise. No title cards, no "hi, today we…", no setup talk before the picture moves.
- Visual change: a new picture every 2 to 4 seconds. Each scene adds a new action, reaction, place, angle or scale. A static shot never lasts more than 4 seconds.
- Physical action and reactions: characters act with their bodies and react with visible faces and gestures. Escalate: every beat raises the stakes or the absurdity one step, and the last third is bigger than the opening.
- Camera: every scene states its framing and camera move (extreme close-up, close-up, medium, wide, overhead, low angle; static, push in, pull out, whip pan, handheld shake) and how it cuts in (hard cut, match cut on a shape, whip, smash cut). Vary them, and use a match cut or a whip at least every few scenes.
- Visual explanation: when an idea needs explaining, the picture demonstrates it with objects and actions. Never a voice explaining what the picture should show.
- Ending: a final visual beat that is unexpected, funny or quietly unsettling, paying off something set up earlier. No moral, no "subscribe", no forced dialogue. The last line of narration is optional.
- Narration: sparse. Many scenes are silent (""), the picture carries them. Dry, adult, sarcastic, sometimes absurd. Never preachy, never cute for its own sake. At most 2 words per second of scene, so every line can be heard in full.
- Topics: any theme. Work and office life, relationships, cooking, pets, sport, DIY disasters, history, crime comedy, space, travel, bureaucracy, the body, money. Not only science or hypotheses.
- Adult humour is fine (rude, cynical, dark, a little filthy in innuendo); no slurs, no sexual content, nothing cruel to a real identifiable person.
Return only the JSON requested.`;

// Scene signature: a clip is reused on a rebuild only while the scene it was made from is unchanged.
export function sceneSig(s) {
  const keys = ['tool', 'start', 'end', 'visual', 'camera', 'narration', 'onscreen', 'sound', 'notes'];
  return crypto.createHash('sha1').update(JSON.stringify(keys.map((k) => s[k] ?? ''))).digest('hex').slice(0, 16);
}

// Script checks, shown in the studio and never blocking: timing, pace, narration speed, tools and camera.
export function scriptWarnings(p) {
  const out = [], short = p.mode !== 'long', cat = JSON.parse(fs.readFileSync(path.join(ROOT, 'catalog.json'), 'utf8'));
  const tools = new Set(cat.tools.flatMap((t) => t.styles.map((s) => `${t.id}/${s.id}`)));
  let at = 0;
  for (const s of p.scenes) {
    const len = (+s.end || 0) - (+s.start || 0), id = `Scene ${s.n}`;
    if (Math.abs((+s.start || 0) - at) > 0.05) out.push(`${id} starts at ${s.start} s, but the previous scene ends at ${at.toFixed(1)} s.`);
    at = +s.end || 0;
    if (!(len > 0)) out.push(`${id} has no length.`);
    // Shorts written with the current director brief (they carry a bible) get the cinematic checks; older projects only the generic ones
    if (short && p.bible !== undefined && len > 4.5) out.push(`${id} lasts ${len.toFixed(1)} s: a Short picture should change within 4 s.`);
    const words = String(s.narration || '').trim().split(/\s+/).filter(Boolean).length;
    if (len > 0 && words / len > 2.6) out.push(`${id} has ${words} words in ${len.toFixed(1)} s: too fast to hear.`);
    if (s.tool && !tools.has(String(s.tool))) out.push(`${id} uses an unknown tool "${s.tool}".`);
    if (!s.visual) out.push(`${id} has no picture described.`);
    if (short && p.bible !== undefined && !s.camera) out.push(`${id} has no camera direction.`);
  }
  if (short && p.bible !== undefined && at > SHORT_MAX_SECONDS) out.push(`The Short runs ${at.toFixed(0)} s; the platform limit is ${SHORT_MAX_SECONDS} s.`);
  return out;
}
// APPROXIMATE render minutes per 5 s of video, [min, max], read from the catalog `speed` text. Not validated by real renders.
const MIN_PER_5S = { 'animation-styles': [1, 10], tvhead: [0.1, 0.3], animate: [1, 2], painted: [4, 6], kinetic: [0.2, 0.5], whatif: [1.5, 3], hyperframes: [1, 2], remotion: [0.5, 1], claymation: [25, 35], 'motion-studio': [0.25, 0.5], cartoon3d: [0.8, 1.5], blender3d: [10, 20], 'exploded-product': [1, 3], 'sci-flat': [1, 3], 'sci-fluoro': [0.5, 3], 'sci-molecular': [0.5, 3], 'sci-notebook': [0.5, 3] };

// Approximate build time of a project from its scenes and their tools (see MIN_PER_5S).
export function estimate(p) {
  let lo = 0, hi = 0, seconds = 0, unknown = 0;
  for (const s of p.scenes) {
    const d = Math.max(0, (+s.end || 0) - (+s.start || 0)); seconds += d;
    const r = MIN_PER_5S[String(s.tool || '').split('/')[0]];
    if (r) { lo += (r[0] * d) / 5; hi += (r[1] * d) / 5; } else unknown++;
  }
  return { minutes: [Math.round(lo), Math.round(hi)], seconds: Math.round(seconds), scenes: p.scenes.length, unknownScenes: unknown, approximate: true };
}

function claude(args, input, { cwd, onEvent }) {
  return new Promise((resolve, reject) => {
    const child = spawn('claude', args, { cwd, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'], env: { ...process.env, TVHEAD_STUDIO: path.join(BUILD, 'studio'), HYPERFRAMES_NO_TELEMETRY: '1', DO_NOT_TRACK: '1' } });
    let buf = '', result = null, err = '';
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (d) => {
      buf += d; let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1); if (!line) continue;
        try { const ev = JSON.parse(line); if (ev.type === 'result') result = ev; else onEvent?.(ev); } catch { /* not json */ }
      }
    });
    child.stderr.on('data', (d) => (err += d));
    child.on('error', (e) => reject(new Error('could not start Claude Code: ' + e.message)));
    child.on('close', () => {
      if (!result && buf.trim()) { try { result = JSON.parse(buf.trim()); } catch {} }
      if (!result) return reject(new Error('Claude Code stopped without a result. ' + err.slice(-400)));
      if (result.is_error) return reject(new Error('Claude Code: ' + result.result));
      resolve(result);
    });
    child.stdin.end(input);
    resolve.child = child;
    onEvent?.({ type: '_spawned', child });
  });
}

const leanFlags = () => ['--no-session-persistence', '--strict-mcp-config', '--mcp-config', emptyMcp(), '--setting-sources', '', '--disable-slash-commands'];

// minutes is the Long-Form episode length; Short-form length is decided by the script writer, never set by the user
export async function writeScript(prompt, format = '9:16', style = null, mode = 'short', minutes = 8, refs = []) {
  const prepared = refs.map(prepRef); // validated before the project exists
  const c = JSON.parse(fs.readFileSync(path.join(ROOT, 'catalog.json'), 'utf8'));
  const [tid, sid] = String(style || '').split('/');
  const tool = c.tools.find((t) => t.id === tid), st = tool?.styles.find((s) => s.id === sid);
  if (!st) throw new Error('Pick a style on the left first');
  const long = mode === 'long';
  if (long && LONG_EXCLUDED.includes(tid)) throw new Error(`${tool.name} is not available for Long-Form yet. Pick another style or use Short-form.`);
  const styleName = st.name === tool.name ? tool.name : `${st.name} (${tool.name})`;
  const base = (prompt.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30) || 'video');
  let slug = base, k = 2; while (fs.existsSync(pfile(slug))) slug = `${base}-${k++}`;
  save({ slug, title: prompt.slice(0, 60), idea: prompt, style, styleName, format, mode, ...(long ? { minutes } : {}), voice: { engine: 'kokoro', voice: 'none', on: false }, music: 'lofi', status: 'writing-script', scenes: [], notes: [], log: [{ at: now(), text: `Claude is writing the ${long ? 'Long-Form episode' : 'script'} in ${styleName}…` }], final: null, createdAt: now() });
  prepared.forEach((r) => addRef(slug, r));
  const target = Math.round(minutes * 60), nScenes = Math.round(target / 4); // Long-Form only
  const craft = STYLE_CRAFT[`${tid}/${sid}`] ? `\n\nStyle craft:\n${STYLE_CRAFT[`${tid}/${sid}`]}` : '';
  const system = long
    ? 'You are a long-form video director. You write explainer episodes of the length requested, told scene by scene, second by second, with a hook at the start and one complete idea at the end, and you pick the best available animation tool for each scene. Return only the JSON requested.'
    : SHORT_DIRECTOR;
  const input = `The user's idea:\n"""${prompt}"""\n\nFormat: ${format}.\n\nThe user chose ONE style for the whole video: ${styleName}, tool id "${style}". About it: ${tool.what}\nEvery scene uses this style and only this style. Design every scene for what this style does well.\n\nWrite the ${long ? 'episode' : 'Short'}:
- title (short), slug (lowercase-with-hyphens), music (lofi/ambient/upbeat/epic/none).
${long
  ? `- scenes: one picture each, 2-6 s, contiguous from 0. The total must be about ${target} s (${minutes} minutes, within 5%), so about ${nScenes} scenes averaging 4 s. Do not pad: every scene must add new information or action; if the idea needs less, shorten the episode instead of stretching scenes. Leave some silent beats (narration "") so the pace breathes. Keep one clear arc: hook, development, one complete idea.\n- bible: one short paragraph that fixes the characters, look, palette and tone, so every later block of scenes can match them.`
  : `- scenes: one picture each, 2 to 4 s, contiguous from 0. You decide how long this Short is, from the idea (see the length rules in your brief). Change the picture often: a new action, reaction, place, angle or scale in every scene. Open with a hook in the first scene.
- length_reason: one sentence on why this length fits the idea and its pacing.
- bible: one paragraph that fixes everything every scene is built from: the characters (look, proportions, colours, signature props), the places, the light and palette, and the tone. Every later scene repeats it, so be concrete.
- camera (in every scene): framing and camera move, and how it cuts in from the scene before (e.g. "medium shot, slow push in; hard cut from the wide").
- Finish on an unexpected visual beat that pays off something earlier.`}
- visual: exactly what we see (subject, action, framing), concrete enough to animate.
- narration: what the voice says in that scene, at most 2.4 words per second of the scene ("" for a silent beat).
- onscreen: text burned into the picture ("" if none). sound: the sound moment.
- tool: always "${style}".${craft}${refsText(slug)}`;
  // with references Claude may open the images (Read tool); without them it works text-only, as before
  const refTools = prepared.length ? ['--tools', 'Read', '--allowedTools', 'Read', '--add-dir', path.join(PROJECTS, slug)] : ['--tools', ''];
  const args = ['-p', '--model', SCRIPT_MODEL, '--output-format', 'json', ...refTools, '--system-prompt', system, '--json-schema', JSON.stringify(long ? LONG_SCHEMA : SHORT_SCHEMA), ...leanFlags()];
  (async () => {
    try {
      const r = await claude(args, input, { cwd: ROOT });
      const d = r.structured_output || JSON.parse(r.result);
      update(slug, (p) => { p.title = d.title; p.format = d.format || format; p.music = d.music || 'lofi'; p.bible = d.bible || ''; p.lengthReason = d.length_reason || ''; p.scenes = d.scenes.map((s, i) => ({ ...s, tool: style, n: i + 1, notes: '' })); p.status = 'script-ready'; const secs = Math.round(d.scenes.reduce((a, s) => a + ((+s.end || 0) - (+s.start || 0)), 0)); p.log.push({ at: now(), text: long ? `Script ready: ${d.scenes.length} scenes, ${secs} s (asked for ${minutes} min). Edit anything, then validate to generate the video.` : `Script ready: ${d.scenes.length} scenes, ${secs} s. ${p.lengthReason} Edit anything, then validate to generate the video.` }); });
    } catch (e) { update(slug, (p) => { p.status = 'error'; p.log.push({ at: now(), text: 'Script failed: ' + e.message }); }); }
  })();
  return slug;
}

// Short-Form and Long-Form share one build: the scenes in blocks of LONG_BLOCK, one Claude session per block, in order.
// Each block repeats the visual bible and looks at the last frame of the scene before it, so the look and story carry on.
export function buildProject(slug) { return buildBlocks(slug); }
const cancelled = new Set();
// a clip is reused only if it is a readable video and was made from the scene as it is now (sig), or was made before sigs existed
function validClip(slug, s) {
  if (!s.clip) return false;
  if (s.sig && s.sig !== sceneSig(s)) return false;
  const f = path.join(PROJECTS, slug, s.clip); if (!fs.existsSync(f) || fs.statSync(f).size < 1000) return false;
  const r = spawnSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=codec_type', '-of', 'csv=p=0', f], { encoding: 'utf8' });
  return r.status === 0 && /^video/.test(r.stdout.trim()); // ffprobe prints "video," with csv output
}
async function buildBlocks(slug) {
  if (running.has(slug)) return;
  cancelled.delete(slug);
  // keep scenes whose clip is still valid; only the rest is (re)built. Model: the project's buildModel, else the mode's default.
  const mode0 = load(slug).mode === 'long' ? 'Long-Form' : 'Short-Form';
  const model = load(slug).buildModel || (mode0 === 'Long-Form' ? LONG_MODEL : BUILD_MODEL);
  update(slug, (p) => { p.status = 'building'; p.final = null; p.savedPath = null; p.scenes.forEach((s) => { if (!validClip(slug, s)) { delete s.clip; delete s.sig; s.status = 'pending'; } }); p.log.push({ at: now(), text: `Claude Code (${model}) started the ${mode0} build` }); });
  const skill = path.join(BUILD, '.claude', 'skills', 'video-studio', 'SKILL.md');
  const vs = path.join(ROOT, 'vs.mjs'), stitch = path.join(ROOT, 'tools', 'stitch.mjs');
  const args = ['-p', '--model', model, '--output-format', 'stream-json', '--verbose', '--tools', 'Bash,Read,Write,Edit,Glob,Grep', '--allowedTools', 'Bash,Read,Write,Edit,Glob,Grep', '--add-dir', BUILD, ...leanFlags()];
  const pending = load(slug).scenes.filter((s) => !s.clip);
  const blocks = []; for (let i = 0; i < pending.length; i += LONG_BLOCK) blocks.push(pending.slice(i, i + LONG_BLOCK));
  // every clip is valid already: one session still stitches the final video (new music or sound, or a lost final)
  if (!blocks.length) blocks.push([]);
  let lastLog = 0;
  const onEvent = (ev) => {
    if (ev.type === '_spawned') { running.set(slug, ev.child); return; }
    if (ev.type !== 'assistant') return;
    for (const c of ev.message?.content ?? []) {
      if (c.type === 'tool_use' && Date.now() - lastLog > 1500) {
        const i = c.input ?? {};
        const what = c.name === 'Bash' ? String(i.description || i.command || '').slice(0, 110) : `${c.name.toLowerCase()} ${path.basename(String(i.file_path || i.pattern || ''))}`;
        if (!/vs\.mjs/.test(what)) { logTo(slug, 'Claude · ' + what); lastLog = Date.now(); }
      }
    }
  };
  try {
    for (let k = 0; k < blocks.length; k++) {
      if (cancelled.has(slug)) { if (load(slug).status === 'building') update(slug, (x) => { x.status = 'script-ready'; x.log.push({ at: now(), text: 'Build stopped' }); }); return; }
      const block = blocks[k], isLast = k === blocks.length - 1, empty = !block.length;
      const first = empty ? null : block[0].n, last = empty ? null : block[block.length - 1].n;
      const p = load(slug), prev = first ? p.scenes.find((s) => s.n === first - 1) : null;
      const kind = p.mode === 'long' ? 'LONG-FORM' : 'SHORT-FORM';
      const prevNote = prev ? `scene ${prev.n} came just before it: ${prev.visual}. Extract its last frame (ffmpeg -sseof -0.1 -i clips/scene-${String(prev.n).padStart(2, '0')}.mp4 -frames:v 1 last.png) and look at it, so this block starts where that one ends.` : 'this is the first block.';
      const craft = STYLE_CRAFT[p.style] ? `\nStyle craft, keep it in every block:\n${STYLE_CRAFT[p.style]}` : '';
      const what = empty ? 'every scene already has a valid clip: do not build anything, only stitch' : `scenes ${first} to ${last} only`;
      const input = `Build the Video Studio ${kind} project "${slug}", block ${k + 1} of ${blocks.length}: ${what}. The user already validated the script: the scenes in ${pfile(slug)} are the contract (tool, timing, camera, visual, narration, on-screen text, sound, notes).
Visual bible, keep it identical in every block (characters and their look, places, light and palette, tone): ${p.bible || 'none was given: infer it from the scene descriptions and keep it consistent'}${craft}
Continuity: ${prevNote}${refsText(slug)}
Read ${skill} first (sections 4 "Build", "Tool notes", "Rules" and "${p.mode === 'long' ? 'Long-Form' : 'Short-Form'}"). ${empty ? '' : `Register each clip with node "${vs}" progress ${slug} "…" --scene N --clip clips/scene-NN.mp4. `}${isLast ? `When every scene has a clip, stitch with node "${stitch}" ${slug}, check the result, and finish with node "${vs}" done ${slug} final.mp4.` : 'Do not stitch or mark the project done: later blocks follow.'} Work only inside ${path.join(PROJECTS, slug)} (copy templates from ${path.join(BUILD, 'demos')} there). Do not ask questions: decide and build.`;
      logTo(slug, empty ? 'Stitching the final video from the clips that are already there' : `Block ${k + 1}/${blocks.length}: scenes ${first}–${last}`);
      const r = await claude(args, input, { cwd: BUILD, onEvent });
      const u = r.usage || {};
      logTo(slug, `Block ${k + 1} tokens: input ${u.input_tokens || 0}, output ${u.output_tokens || 0}, cache read ${u.cache_read_input_tokens || 0}, cache write ${u.cache_creation_input_tokens || 0}; cost $${(r.total_cost_usd || 0).toFixed(4)}; model ${model}`);
      running.delete(slug);
    }
    const p = load(slug);
    if (p.status !== 'done') update(slug, (x) => { x.status = x.final ? 'done' : 'error'; x.log.push({ at: now(), text: x.final ? 'Finished' : 'Claude stopped before the final video' }); });
  } catch (e) {
    running.delete(slug);
    if (!cancelled.has(slug)) update(slug, (p) => { p.status = 'error'; p.log.push({ at: now(), text: 'Build failed: ' + e.message }); });
  }
}

// Long-Form clips: Sonnet picks 30–50 s moments from the finished episode; tools/clips.mjs cuts them 9:16 with subtitles.
export async function makeClips(slug) {
  update(slug, (x) => { x.clipping = true; x.log.push({ at: now(), text: 'Choosing the best 30–50 s clips…' }); });
  try {
    const picks = await pickClips(load(slug));
    const clips = await cutClips(path.join(PROJECTS, slug), load(slug), picks);
    update(slug, (x) => { x.clips = clips; x.clipping = false; x.log.push({ at: now(), text: `${clips.length} clips ready (9:16, subtitles) in outputs/` }); });
  } catch (e) { update(slug, (x) => { x.clipping = false; x.log.push({ at: now(), text: 'Clips failed: ' + e.message }); }); }
}

async function pickClips(p) {
  const scenes = p.scenes.map((s) => ({ n: s.n, start: s.start, end: s.end, visual: s.visual, narration: s.narration, onscreen: s.onscreen }));
  const system = 'You are an editor who cuts the best short clips out of a long video for vertical social media. Return only the JSON requested.';
  const input = `Episode: "${p.title}". Its scenes, in order (JSON):\n${JSON.stringify(scenes)}\n\nPick up to 6 clips. Each clip is a run of consecutive scenes (first_scene to last_scene) that:
- lasts 30 to 50 seconds in total (end of last_scene minus start of first_scene);
- opens with a hook that grabs attention in the first 3 seconds;
- makes one complete idea that makes sense on its own, without the rest of the episode;
- does not cut a sentence or an idea in half.
Give a short title and one line on why it works.`;
  const clip = { type: 'object', additionalProperties: false, required: ['title', 'first_scene', 'last_scene', 'why'], properties: { title: { type: 'string' }, first_scene: { type: 'integer' }, last_scene: { type: 'integer' }, why: { type: 'string' } } };
  const schema = { type: 'object', additionalProperties: false, required: ['clips'], properties: { clips: { type: 'array', items: clip } } };
  const args = ['-p', '--model', SCRIPT_MODEL, '--output-format', 'json', '--tools', '', '--system-prompt', system, '--json-schema', JSON.stringify(schema), ...leanFlags()];
  const r = await claude(args, input, { cwd: ROOT });
  const d = r.structured_output || JSON.parse(r.result);
  const by = new Map(p.scenes.map((s) => [s.n, s]));
  const picks = [];
  for (const c of d.clips || []) {
    const a = by.get(c.first_scene), b = by.get(c.last_scene);
    if (!a || !b || c.last_scene < c.first_scene) continue;
    const len = +b.end - +a.start;
    if (len >= 30 && len <= 50) picks.push({ title: c.title, why: c.why, start: +a.start, end: +b.end });
  }
  if (!picks.length) throw new Error('no clip between 30 and 50 seconds was proposed; try again');
  return picks;
}

export function stopBuild(slug) {
  cancelled.add(slug);
  const c = running.get(slug); if (!c) return false;
  try { process.platform === 'win32' ? spawn('taskkill', ['/pid', String(c.pid), '/T', '/F']) : c.kill(); } catch {}
  running.delete(slug); update(slug, (p) => { p.status = 'script-ready'; p.log.push({ at: now(), text: 'Build stopped' }); });
  return true;
}
