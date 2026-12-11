// Runs Claude Code headless (your subscription) for the Video Studio UI:
//   writeScript(prompt, format) → a new project with title + second-by-second scenes, status "script-ready"
//   buildProject(slug)         → Claude renders every scene with its tool and stitches final.mp4, logging into the project
import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { cutClips } from './tools/clips.mjs';
import { isPs2, ps2Prompt, PS2_CINE_SCHEMA, cleanCine, ps2Render } from './tools/ps2cine.mjs';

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

// PS2 style: the scenes summary plus the `cine` the engine plays directly (cast, props, dialogue, shots, anims, tints, set)
const PS2_SCHEMA = { ...SCENE_SCHEMA, required: [...SCENE_SCHEMA.required, 'cine'], properties: { ...SCENE_SCHEMA.properties, cine: PS2_CINE_SCHEMA } };

// Long-Form: the same scenes plus a short "bible" (characters, look, tone) that every build block repeats for continuity.
const LONG_SCHEMA = { ...SCENE_SCHEMA, properties: { ...SCENE_SCHEMA.properties, bible: { type: 'string' } } };
// Not built automatically in Long-Form yet: lemo builds a whole film per style, story-video is a manual paste.
export const LONG_EXCLUDED = ['lemo', 'story-video'];
const LONG_BLOCK = 12; // scenes per Claude session in a Long-Form build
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

export async function writeScript(prompt, format = '9:16', style = null, mode = 'short', minutes = 8, refs = []) {
  const prepared = refs.map(prepRef); // validated before the project exists
  const c = JSON.parse(fs.readFileSync(path.join(ROOT, 'catalog.json'), 'utf8'));
  const [tid, sid] = String(style || '').split('/');
  const tool = c.tools.find((t) => t.id === tid), st = tool?.styles.find((s) => s.id === sid);
  if (!st) throw new Error('Pick a style on the left first');
  const long = mode === 'long', ps2 = style === 'animation-styles/ps2';
  if (ps2 && long) throw new Error('PS2 cinematics are Short-form only for now. Switch to Short-form.');
  if (long && LONG_EXCLUDED.includes(tid)) throw new Error(`${tool.name} is not available for Long-Form yet. Pick another style or use Short-form.`);
  const styleName = st.name === tool.name ? tool.name : `${st.name} (${tool.name})`;
  const base = (prompt.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30) || 'video');
  let slug = base, k = 2; while (fs.existsSync(pfile(slug))) slug = `${base}-${k++}`;
  save({ slug, title: prompt.slice(0, 60), idea: prompt, style, styleName, format, mode, ...(long ? { minutes } : {}), voice: { engine: 'kokoro', voice: 'none', on: false }, music: 'lofi', status: 'writing-script', scenes: [], notes: [], log: [{ at: now(), text: `Claude is writing the ${long ? 'Long-Form episode' : 'script'} in ${styleName}…` }], final: null, createdAt: now() });
  prepared.forEach((r) => addRef(slug, r));
  const target = Math.round(minutes * 60), nScenes = Math.round(target / 4);
  const system = long
    ? 'You are a long-form video director. You write explainer episodes of the length requested, told scene by scene, second by second, with a hook at the start and one complete idea at the end, and you pick the best available animation tool for each scene. Return only the JSON requested.'
    : 'You are a short-form video director. You turn an idea into a script told scene by scene, second by second, and pick the best available animation tool for each scene. Return only the JSON requested.';
  const input = `The user's idea:\n"""${prompt}"""\n\nFormat: ${format}.\n\nThe user chose ONE style for the whole video: ${styleName}, tool id "${style}". About it: ${tool.what}\nEvery scene uses this style and only this style. Design every scene for what this style does well.\n\nWrite the ${long ? 'episode' : 'video'}:
- title (short), slug (lowercase-with-hyphens), music (lofi/ambient/upbeat/epic/none).
${long
  ? `- scenes: one picture each, 2-6 s, contiguous from 0. The total must be about ${target} s (${minutes} minutes, within 5%), so about ${nScenes} scenes averaging 4 s. Do not pad: every scene must add new information or action; if the idea needs less, shorten the episode instead of stretching scenes. Leave some silent beats (narration "") so the pace breathes. Keep one clear arc: hook, development, one complete idea.\n- bible: one short paragraph that fixes the characters, look, palette and tone, so every later block of scenes can match them.`
  : '- scenes: one picture each, 2-6 s, contiguous from 0, total 20-45 s unless the idea asks for another length.'}
- visual: exactly what we see (subject, action, framing), concrete enough to animate.
- narration: what the voice says in that scene, at most 2.4 words per second of the scene ("" for a silent beat).
- onscreen: text burned into the picture ("" if none). sound: the sound moment.
- tool: always "${style}".${ps2 ? '\n\n' + ps2Prompt() + '\nAlso return the "cine" object, complete and ready to play. Write the dialogue in the language of the idea (Spanish ideas: Spanish from Spain).' : ''}${refsText(slug)}`;
  // with references Claude may open the images (Read tool); without them it works text-only, as before
  const refTools = prepared.length ? ['--tools', 'Read', '--allowedTools', 'Read', '--add-dir', path.join(PROJECTS, slug)] : ['--tools', ''];
  const args = ['-p', '--model', SCRIPT_MODEL, '--output-format', 'json', ...refTools, '--system-prompt', system, '--json-schema', JSON.stringify(long ? LONG_SCHEMA : ps2 ? PS2_SCHEMA : SCENE_SCHEMA), ...leanFlags()];
  (async () => {
    try {
      const r = await claude(args, input, { cwd: ROOT });
      const d = r.structured_output || JSON.parse(r.result);
      update(slug, (p) => { p.title = d.title; p.format = d.format || format; p.music = d.music || 'lofi'; p.bible = d.bible || ''; p.scenes = d.scenes.map((s, i) => ({ ...s, tool: style, n: i + 1, notes: '' })); p.status = 'script-ready';
        if (ps2) { const { cine, fixes } = cleanCine(d.cine); p.cine = cine; for (const f of fixes) p.log.push({ at: now(), text: 'PS2 cast fixed: ' + f }); } p.log.push({ at: now(), text: long ? `Script ready: ${d.scenes.length} scenes, ${Math.round(d.scenes.reduce((a, s) => a + ((+s.end || 0) - (+s.start || 0)), 0))} s (asked for ${minutes} min). Edit anything, then validate to generate the video.` : `Script ready: ${d.scenes.length} scenes. Edit anything, then validate to generate the video.` }); });
    } catch (e) { update(slug, (p) => { p.status = 'error'; p.log.push({ at: now(), text: 'Script failed: ' + e.message }); }); }
  })();
  return slug;
}

// PS2 cinematic: no Claude build session, the engine plays the `cine` as it is: multi-voice + styles/ps2.js
function buildPs2(slug) {
  if (running.has(slug)) return;
  running.set(slug, { kill() {} });
  update(slug, (p) => { p.status = 'building'; p.final = null; p.savedPath = null; p.log.push({ at: now(), text: 'PS2 cinematic: voices per character + render with styles/ps2.js' }); });
  ps2Render(slug, load(slug), (t) => logTo(slug, t))
    .then(({ voiced }) => { running.delete(slug); update(slug, (p) => { p.final = 'final.mp4'; p.status = 'done'; p.log.push({ at: now(), text: voiced ? 'Finished (multi-voice)' : 'Finished (silent: no ElevenLabs key)' }); }); })
    .catch((e) => { running.delete(slug); update(slug, (p) => { p.status = 'error'; p.log.push({ at: now(), text: 'PS2 render failed: ' + e.message }); }); });
}

export function buildProject(slug) {
  if (isPs2(load(slug)) && load(slug).cine) return buildPs2(slug);
  if (load(slug).mode === 'long') return buildLong(slug);
  if (running.has(slug)) return;
  update(slug, (p) => { p.status = 'building'; p.final = null; p.savedPath = null; p.scenes.forEach((s) => { delete s.clip; s.status = 'pending'; }); p.log.push({ at: now(), text: `Claude Code (${BUILD_MODEL}) started building the video` }); });
  const skill = path.join(BUILD, '.claude', 'skills', 'video-studio', 'SKILL.md');
  const input = `Build the Video Studio project "${slug}". The user already validated its script: the scenes in ${pfile(slug)} are the contract (tool, timing, visual, narration, on-screen text, sound, notes).
Read ${skill} first (sections 4 "Build", "Tool notes" and "Rules") and ${path.join(ROOT, 'catalog.json')}, then build every scene, register each clip with node "${path.join(ROOT, 'vs.mjs')}" progress ${slug} "…" --scene N --clip clips/scene-NN.mp4, stitch with node "${path.join(ROOT, 'tools', 'stitch.mjs')}" ${slug}, check the result, and finish with node "${path.join(ROOT, 'vs.mjs')}" done ${slug} final.mp4. Report short progress lines with vs.mjs progress as you go. Work only inside ${path.join(PROJECTS, slug)} (copy templates from ${path.join(BUILD, 'demos')} there). Do not ask questions: decide and build.${refsText(slug)}`;
  const args = ['-p', '--model', BUILD_MODEL, '--output-format', 'stream-json', '--verbose', '--tools', 'Bash,Read,Write,Edit,Glob,Grep', '--allowedTools', 'Bash,Read,Write,Edit,Glob,Grep', '--add-dir', BUILD, ...leanFlags()];
  let lastLog = 0;
  claude(args, input, {
    cwd: BUILD,
    onEvent: (ev) => {
      if (ev.type === '_spawned') { running.set(slug, ev.child); return; }
      if (ev.type !== 'assistant') return;
      for (const c of ev.message?.content ?? []) {
        if (c.type === 'tool_use' && Date.now() - lastLog > 1500) {
          const i = c.input ?? {};
          const what = c.name === 'Bash' ? String(i.description || i.command || '').slice(0, 110) : `${c.name.toLowerCase()} ${path.basename(String(i.file_path || i.pattern || ''))}`;
          if (!/vs\.mjs/.test(what)) { logTo(slug, 'Claude · ' + what); lastLog = Date.now(); }
        }
      }
    },
  }).then(() => {
    running.delete(slug);
    const p = load(slug);
    if (p.status !== 'done') update(slug, (x) => { x.status = x.final ? 'done' : 'error'; x.log.push({ at: now(), text: x.final ? 'Finished' : 'Claude stopped before the final video' }); });
  }).catch((e) => { running.delete(slug); update(slug, (p) => { p.status = 'error'; p.log.push({ at: now(), text: 'Build failed: ' + e.message }); }); });
}

// Long-Form: the same scenes built in blocks of LONG_BLOCK, one Claude session per block, in order.
// Each block repeats the episode bible and looks at the last frame of the scene before it, so the look and story carry on.
const cancelled = new Set();
// a clip counts as finished only if ffprobe can read a video stream from it
function validClip(slug, s) {
  if (!s.clip) return false;
  const f = path.join(PROJECTS, slug, s.clip); if (!fs.existsSync(f) || fs.statSync(f).size < 1000) return false;
  const r = spawnSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=codec_type', '-of', 'csv=p=0', f], { encoding: 'utf8' });
  return r.status === 0 && /^video/.test(r.stdout.trim()); // ffprobe prints "video," with csv output
}
async function buildLong(slug) {
  if (running.has(slug)) return;
  cancelled.delete(slug);
  // keep scenes whose clip is a readable video; only the rest is (re)built. Model: the project's buildModel, else LONG_MODEL.
  const model = load(slug).buildModel || LONG_MODEL;
  update(slug, (p) => { p.status = 'building'; p.final = null; p.savedPath = null; p.scenes.forEach((s) => { if (!validClip(slug, s)) { delete s.clip; s.status = 'pending'; } }); p.log.push({ at: now(), text: `Claude Code (${model}) started the Long-Form build` }); });
  const skill = path.join(BUILD, '.claude', 'skills', 'video-studio', 'SKILL.md');
  const vs = path.join(ROOT, 'vs.mjs'), stitch = path.join(ROOT, 'tools', 'stitch.mjs');
  const args = ['-p', '--model', model, '--output-format', 'stream-json', '--verbose', '--tools', 'Bash,Read,Write,Edit,Glob,Grep', '--allowedTools', 'Bash,Read,Write,Edit,Glob,Grep', '--add-dir', BUILD, ...leanFlags()];
  const pending = load(slug).scenes.filter((s) => !s.clip);
  const blocks = []; for (let i = 0; i < pending.length; i += LONG_BLOCK) blocks.push(pending.slice(i, i + LONG_BLOCK));
  if (!blocks.length) { update(slug, (x) => { x.status = 'script-ready'; x.log.push({ at: now(), text: 'Nothing to build: every scene already has a valid clip' }); }); return; }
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
      const block = blocks[k], first = block[0].n, last = block[block.length - 1].n, isLast = k === blocks.length - 1;
      const p = load(slug), prev = p.scenes.find((s) => s.n === first - 1);
      const prevNote = prev ? `scene ${prev.n} came just before it: ${prev.visual}. Extract its last frame (ffmpeg -sseof -0.1 -i clips/scene-${String(prev.n).padStart(2, '0')}.mp4 -frames:v 1 last.png) and look at it, so this block starts where that one ends.` : 'this is the first block.';
      const input = `Build the Video Studio LONG-FORM project "${slug}", block ${k + 1} of ${blocks.length}: scenes ${first} to ${last} only. The user already validated the script: the scenes in ${pfile(slug)} are the contract (tool, timing, visual, narration, on-screen text, sound, notes).
Episode bible, keep it identical in every block (characters, look and palette, tone): ${p.bible || 'none was given: infer it from the scene descriptions and keep it consistent'}
Continuity: ${prevNote}${refsText(slug)}
Read ${skill} first (sections 4 "Build", "Tool notes", "Rules" and "Long-Form"). Register each clip with node "${vs}" progress ${slug} "…" --scene N --clip clips/scene-NN.mp4. ${isLast ? `When every scene has a clip, stitch with node "${stitch}" ${slug}, check the result, and finish with node "${vs}" done ${slug} final.mp4.` : 'Do not stitch or mark the project done: later blocks follow.'} Work only inside ${path.join(PROJECTS, slug)} (copy templates from ${path.join(BUILD, 'demos')} there). Do not ask questions: decide and build.`;
      logTo(slug, `Block ${k + 1}/${blocks.length}: scenes ${first}–${last}`);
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
