// PS2 cinematics for the Video Studio web app (style animation-styles/ps2).
//   ps2Catalog()            archetypes (+ voices/animations) from assets/models/ps2/ps2Characters.json and the prop library from lib/ps2/ps2Props.js
//   ps2Prompt()             the text injected in the script generator's prompt: the catalog and the rules for the `cine` JSON
//   PS2_CINE_SCHEMA         the `cine` object of the generator's JSON schema (cast, props, dialogue, shots, anims, tints, set)
//   cleanCine(cine)         validates and repairs a `cine` (unknown archetype/prop/bone -> nearest valid one); returns { cine, fixes }
//   ps2Preview(slug, p)     free stills (estimated timing, NO ElevenLabs) to check the shots before spending voice credits
//   ps2Render(slug, p, log) multi-voice (voice-cine.mjs, one ElevenLabs voice per character) + render with styles/ps2.js -> projects/<slug>/final.mp4
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DEMO = path.resolve(ROOT, '..', 'demos', 'animation-styles');
const PROJECTS = path.join(ROOT, 'projects');
export const isPs2 = (p) => String(p?.style || '') === 'animation-styles/ps2';

const registry = () => JSON.parse(fs.readFileSync(path.join(DEMO, 'assets/models/ps2/ps2Characters.json'), 'utf8'));
// the prop library: names, kind (head | hand | body | scene) and default bone, read from the source so a new prop appears here by itself
function propLib() {
  const src = fs.readFileSync(path.join(DEMO, 'lib/ps2/ps2Props.js'), 'utf8'), out = {};
  for (const m of src.matchAll(/^  ([a-z_]+): \{ kind: '(head|hand|body|scene)'(?:, attach: \{ bone: '(\w+)')?/gm)) out[m[1]] = { kind: m[2], bone: m[3] || null };
  return out;
}
// sets in lib/ps2/ps2Set.js (read from `const STAGES = { a, b }`, so a new set appears here by itself) + how to place things in each one
const STAGES = (() => { const m = fs.readFileSync(path.join(DEMO, 'lib/ps2/ps2Set.js'), 'utf8').match(/^const STAGES = \{([^}]*)\}/m); return m ? m[1].split(',').map((s) => s.trim()).filter(Boolean) : ['chiringuito']; })();
const LIGHT_STATES = ['meteor_flash'];   // "lighting" states (lib/ps2/ps2Set.js LIGHT_STATES)
const STAGE_INFO = {
  chiringuito: { y: 0.12, xMax: 2.6, text: 'beach bar. y is always 0.12 (the deck). The bar/counter runs along z -0.4: the barman stands behind it (z about -1.05), customers in front (z 0 to 1.5). Keep x between -2 and 2. On the bar the top is y 1.11; on the deck y 0.12.' },
  jurassic: { y: 0, xMax: 7, text: 'Cretaceous jungle at sunset with a smoking volcano far behind. Ground is y 0. A dirt-and-stone path (the prehistoric "pavement") runs along z through the middle of the picture (x -1.5..1.5, z +6 to -30). Put the actors beside it (x -3.5 to -2, z 1 to 3, rotY about 0.4 so they look into the scene). Dinosaurs live behind them (z -3 to -8, x -6 to 6; a prop with rotY 0 faces the camera, give rotY about -0.7 / 0.5 to turn it towards the actors). Use shot pos/target (wide / insert) to frame creatures: the camera usually sits at z 7 to 10.5, y 1.4 to 2.4.' },
};
const stageInfo = (s) => STAGE_INFO[s] || STAGE_INFO[STAGES[0]];
// the set follows the story: a prehistoric script (or any jurassic creature / meteor_flash in it) ALWAYS plays on "jurassic", whatever the model wrote
const JURASSIC_PROPS = ['trex', 'triceratops', 'raptors_pack', 'meteorite'];
const JURASSIC_WORDS = /jur[aá]sic|dinosaur|dinosaurio|\bdino|t-?rex|tiranosaur|tyrannosaur|raptor|tric[eé]ratops|prehist[oó]ric|cret[aá]ci|meteorit|volc[aá]n|mesozoic|mesozoico/i;
export function inferSet(cine) {
  const text = [...(cine.dialogue || []).map((d) => d?.text || ''), ...Object.keys(cine.props || {}), ...Object.values(cine.props || {}).map((p) => p?.prop || '')].join(' ');
  const props = Object.entries(cine.props || {}).map(([id, p]) => p?.prop || id);
  if (STAGES.includes('jurassic') && (JURASSIC_WORDS.test(text) || props.some((n) => JURASSIC_PROPS.includes(n)) || (cine.lighting || []).some((l) => l?.state === 'meteor_flash'))) return 'jurassic';
  return STAGES.includes(cine.set) ? cine.set : STAGES[0];
}
// narrators have a voice but no body: never in "cast"
export const NARRATOR = /^(narrator|narrador|narradora|voz_?en_?off|voiceover)$/i;
// big creatures keep a safety distance from every actor (the engine enforces the same numbers at load)
const SAFE = { trex: 6, triceratops: 5, meteorite: 5, raptors_pack: 3.5 };
const SHOTS = ['wide', 'closeUp', 'overShoulder', 'slowZoom', 'insert'];
const ANIMS = ['idle', 'talk', 'angry', 'shock', 'walk', 'fall', 'point', 'wave', 'run', 'cheer', 'punch', 'hit'];
const ZONES = ['skin', 'hair', 'shirt', 'pants', 'shoes', 'belt', 'trim'];

export function ps2Catalog() {
  const r = registry(), props = propLib();
  const arche = Object.entries(r.archetypes).map(([id, a]) => ({ id, label: a.label, zones: Object.keys(a.materials || a.zones || {}) }));
  for (const [id, d] of Object.entries(r.props || {})) if (props[d.builder]) props[id] = props[d.builder];   // registry aliases (e.g. paella -> paella_pan)
  const names = Object.entries(r.characters).map(([id, c]) => ({ id, base: c.base, name: c.name, voice: c.voice?.hint || '' }));
  return { archetypes: arche, names, props, stages: STAGES, shots: SHOTS, anims: ANIMS, zones: ZONES, animations: Object.keys(r.animMap || {}) };
}

export function ps2Prompt() {
  const c = ps2Catalog();
  return `PS2 CINEMATIC. The picture is a real-time PS2-era cutscene played by the engine styles/ps2.js. Nothing is modelled for this video: you CAST the existing actors and dress them with JSON. NEVER invent geometry (no boxes, spheres or custom meshes) and never name a model that is not listed here.

Archetypes (every character MUST use one as "base"; many characters may share one, tell them apart with outfit/attach/tints):
${c.archetypes.map((a) => `- ${a.id}: ${a.label}. Recolourable zones: ${a.zones.join(', ') || 'none'}`).join('\n')}
Names already known to the engine (use their id as the cast id to inherit base + ElevenLabs voice; any new id is fine, it gets a voice of its own): ${c.names.map((n) => `${n.id} = ${n.base}${n.voice ? ` (${n.voice})` : ''}`).join('; ')}.
Universal animations (every archetype plays all of them): ${c.anims.join(', ')}.
Accessories: head: ${Object.entries(c.props).filter(([, v]) => v.kind === 'head').map(([k]) => k).join(', ')}. hand: ${Object.entries(c.props).filter(([, v]) => v.kind === 'hand').map(([k]) => k).join(', ')} (bone rightHand or leftHand). body: ${Object.entries(c.props).filter(([, v]) => v.kind === 'body').map(([k]) => k).join(', ')}. scene props (for "props"): ${Object.entries(c.props).filter(([, v]) => v.kind === 'scene').map(([k]) => k).join(', ')}.
Sets:
${c.stages.map((s) => `- ${s}: ${stageInfo(s).text}`).join('\n')}
Scene creatures and set pieces (use them as "props"): ${Object.entries(c.props).filter(([, v]) => v.kind === 'scene').map(([k]) => k).join(', ')}. Jurassic ones: trex (4 m, mouth open, tiny arms), triceratops (scared face), raptors_pack (3 velociraptors; make them cross with props.<id>.path), meteorite (smoking crater with a glowing rock; give it "appear" so it lands at the end). Accessories for the tracksuit character "segarro" (already a known name: black tracksuit, bandolera + segarro): bandolera (body), segarro (head, cigarette in the mouth), segarro_mano and lighter (hand, bone rightHand).

The "cine" object (this is what the engine plays, with no manual retouching):
- set: one of the sets above. Write "set": "jurassic" for ANYTHING prehistoric (dinosaurs, Jurassic, meteor...); the engine forces it anyway if the script has those creatures. Never write a set that is not listed.
- narrator: a line by "narrator" / "narrador" has a voice but NO body: do NOT put it in cast. Frame those lines with shots on an actor and/or a prop (wide, slowZoom or insert with pos/target), never on the narrator. "face" may be an actor id or a prop id (e.g. face:"trex").
- Keep big creatures far from the actors: trex 6+ m, triceratops 5+ m, meteorite 5+ m (put them BEHIND the actors, z lower than theirs), and never between the camera and the actor.
- cast: { id: { base, pos:[x,y,z], face:"otherId" | rotY:radians, outfit:{ colors:{ zone:"#rrggbb" }, logo:{ kind:"flag_uk|flag_es|crest|stripes|text", size:0.2, text? } }, attach:[ "sunglasses" | { prop, bone?, scale?, off?:[x,y,z] } ] } }. Position rules of the chosen set: ${STAGES.map((s) => `[${s}] y = ${stageInfo(s).y}, x within ±${stageInfo(s).xMax}`).join('; ')}.
  Zones on an archetype with a baked-in texture are NOT recolourable (only hair): make those characters different with attach and the logo.
- props: { id: { prop:"<scene prop>", pos:[x,y,z], rotY?, appear?, vanish?, topple?: { at } (the creature falls on its side and stays down: use it on the meteorite line for every creature that must die), path?: { from:[x,y,z], to:[x,y,z], start, end } } }. Optional top-level "moves": [{ char, line, offset?, pos:[x,y,z], rotY? | face? }] re-places an actor from that line on (do it on a camera cut). appear / vanish / path.start / path.end are seconds or { line, offset } (the line index of the dialogue, which follows the real voice timing: prefer it). A prop with a path walks from "from" to "to" and turns to face where it goes (a raptors_pack crossing the dirt path: from [-6,0,-1.6] to [7,0,-1.6]). Chiringuito: on the bar the top is y 1.11; on the deck y 0.12.
- lighting: [{ state: "${LIGHT_STATES.join('|')}", line?: dialogueIndex, offset?: seconds, at?: seconds, end?: "end" }]. meteor_flash = intense orange flash, then red sky, smoke and a hot light (jurassic set): use it on the line where the meteorite arrives, with the meteorite prop "appear"ing at the same time.
- dialogue: one entry per spoken line, in order: { char, text, anim? (talk by default; any universal animation), react?: { otherId: "shock" }, then?: { anim:"fall", pos:[x,y,z], rotY? } (what the speaker does right after the line) }. The text is exactly what is said (the engine lip-syncs it and burns the captions): at most 2.4 words per second, no stage directions, no links, no social handles.
- shots: camera cuts by line index: { line, offset?:seconds, type: ${SHOTS.join(' | ')}, char?, id? (insert: a prop id), pos?:[x,y,z] and target?:[x,y,z] (insert/wide: where the camera stands and looks), fov?, from?/to? (slowZoom distance) }. Use wide to open, closeUp on the speaker, overShoulder for dialogue, insert for a prop, a slowZoom on the last line. Always cover every line.
- anims: [{ at: seconds, char, anim }] extra triggers. tints: [{ char, match:"skin", from:"#rrggbb", to:"#rrggbb", start:0, end:"end" }] to change a zone's colour over time.
- fadeOut: seconds of fade to black at the end (optional).
The total length comes from the real voice, so do not set durations. The scenes list you also return is a plain summary of the cinematic by acts (visual = what we see, narration = the lines said in that act); its tool is the PS2 style.`;
}

export const PS2_CINE_SCHEMA = {
  type: 'object', required: ['set', 'cast', 'dialogue', 'shots'],
  properties: {
    set: { type: 'string', enum: STAGES },
    cast: { type: 'object', additionalProperties: { type: 'object', required: ['base', 'pos'], properties: { base: { type: 'string' }, pos: { type: 'array', items: { type: 'number' } }, face: { type: 'string' }, outfit: { type: 'object' }, attach: { type: 'array' } } } },
    props: { type: 'object', additionalProperties: { type: 'object' } },
    lighting: { type: 'array', items: { type: 'object', properties: { state: { type: 'string', enum: LIGHT_STATES } } } },
    dialogue: { type: 'array', items: { type: 'object', required: ['char', 'text'], properties: { char: { type: 'string' }, text: { type: 'string' }, anim: { type: 'string' }, react: { type: 'object' }, then: { type: 'object' } } } },
    shots: { type: 'array', items: { type: 'object', required: ['type'], properties: { line: { type: 'integer' }, type: { type: 'string', enum: SHOTS } } } },
    anims: { type: 'array', items: { type: 'object' } }, tints: { type: 'array', items: { type: 'object' } }, fadeOut: { type: 'number' },
  },
};

// validate and repair; never throws on content problems, it reports what it changed
export function cleanCine(raw) {
  const c = ps2Catalog(), fixes = [], cine = JSON.parse(JSON.stringify(raw || {})), baseIds = c.archetypes.map((a) => a.id), known = Object.fromEntries(c.names.map((n) => [n.id, n]));
  const fix = (t) => fixes.push(t);
  cine.cast = cine.cast || {}; cine.props = cine.props || {}; cine.dialogue = Array.isArray(cine.dialogue) ? cine.dialogue.filter((d) => d && d.char && String(d.text || '').trim()) : [];
  cine.shots = Array.isArray(cine.shots) ? cine.shots : [];
  { const want = inferSet(cine); if (want !== cine.set) { fix(`set "${cine.set}" -> ${want}`); cine.set = want; } }
  for (const d of cine.dialogue) if (NARRATOR.test(d.char) || d.offscreen) { d.offscreen = true; if (NARRATOR.test(d.char)) delete cine.cast[d.char]; }   // narrator: voice only
  for (const id of Object.keys(cine.cast)) if (NARRATOR.test(id)) { fix(`"${id}" is a narrator: no body in cast (voice only)`); delete cine.cast[id]; }
  for (const d of cine.dialogue) if (!d.offscreen && !cine.cast[d.char]) { fix(`"${d.char}" speaks but was not in cast: added`); cine.cast[d.char] = { base: known[d.char]?.base || baseIds[0], pos: [0, 0.12, 0.5] }; }
  let i = 0;
  for (const [id, a] of Object.entries(cine.cast)) {
    if (!a.base && known[id]) a.base = known[id].base;   // a registered name (barry, paco...) brings its archetype
    if (!baseIds.includes(a.base)) { const to = known[id]?.base || baseIds[i % baseIds.length]; fix(`${id}: base "${a.base}" does not exist -> ${to}`); a.base = to; }
    const st = stageInfo(cine.set);
    if (!Array.isArray(a.pos) || a.pos.length !== 3 || a.pos.some((x) => !Number.isFinite(x))) { a.pos = [(i % 3 - 1) * 1.2, st.y, 0.5 + (i % 2)]; fix(`${id}: invalid position`); }
    a.pos[1] = st.y; a.pos[0] = Math.max(-st.xMax, Math.min(st.xMax, a.pos[0]));
    if (a.face && !cine.cast[a.face] && !cine.props[a.face]) { fix(`${id}: faces "${a.face}" who is not in cast`); delete a.face; }
    const zones = Object.keys(a.outfit?.colors || {}), allowed = c.archetypes.find((x) => x.id === a.base)?.zones || [];
    for (const z of zones) if (!ZONES.includes(z)) { delete a.outfit.colors[z]; fix(`${id}: zone "${z}" is not a zone`); }
    if (Array.isArray(a.attach)) a.attach = a.attach.filter((x) => { const n = typeof x === 'string' ? x : x?.prop; if (c.props[n] && c.props[n].kind !== 'scene') return true; fix(`${id}: accessory "${n}" does not exist`); return false; });
    i++; void allowed;
  }
  for (const [id, p] of Object.entries(cine.props)) { const n = p.prop || id; if (!c.props[n] || c.props[n].kind !== 'scene') { fix(`prop "${id}" ("${n}") does not exist: removed`); delete cine.props[id]; } else if (!Array.isArray(p.pos) || p.pos.length !== 3 || p.pos.some((x) => !Number.isFinite(x))) { p.pos = [0, stageInfo(cine.set).y, 0.8]; fix(`prop ${id}: invalid position`); }
    if (cine.props[id] && p.path) { const ok = (v) => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite); if (!ok(p.path.from) || !ok(p.path.to)) { delete p.path; fix(`prop ${id}: invalid path removed`); } } }
  cine.lighting = (Array.isArray(cine.lighting) ? cine.lighting : []).filter((l) => { if (l && LIGHT_STATES.includes(l.state)) return true; fix(`lighting "${l?.state}" does not exist: removed`); return false; });
  if (!cine.lighting.length) delete cine.lighting;
  { // creatures stand on the ground of the set and keep their distance from the actors (never in front of the lens: pushed behind them)
    const st = stageInfo(cine.set), actors = Object.values(cine.cast);
    for (const [id, p] of Object.entries(cine.props)) {
      if (cine.set === 'jurassic') p.pos[1] = st.y;
      const R = SAFE[p.prop || id]; if (!R || p.path) continue;
      for (const a of actors) {
        let dx = p.pos[0] - a.pos[0], dz = p.pos[2] - a.pos[2]; if (Math.hypot(dx, dz) >= R) continue;
        if (dz > -1) dz = -Math.max(1, Math.abs(dz)); const n = Math.hypot(dx, dz) || 1;
        p.pos[0] = +(a.pos[0] + (dx / n) * R).toFixed(2); p.pos[2] = +(a.pos[2] + (dz / n) * R).toFixed(2); fix(`prop ${id}: closer than ${R} m to an actor: moved back`);
      }
    }
  }
  { // creatures keep 3.5 m apart (sideways) so none hides another
    const big = Object.entries(cine.props).filter(([id, p]) => SAFE[p.prop || id] && !p.path);
    for (let i = 1; i < big.length; i++) for (let k = 0; k < i; k++) {
      const a = big[k][1].pos, b = big[i][1].pos, dx = b[0] - a[0], dz = b[2] - a[2];
      if (Math.hypot(dx, dz) < 3.5) { b[0] = +(a[0] + (dx >= 0 ? 1 : -1) * Math.sqrt(Math.max(0, 3.5 * 3.5 - dz * dz)) + (dx >= 0 ? 0.01 : -0.01)).toFixed(2); fix(`prop ${big[i][0]}: too close to ${big[k][0]}: moved sideways`); }
    }
    // the meteorite is the ending: it appears (with the flash) on the first line that talks about it, not from the first second
    const mi = Object.entries(cine.props).find(([id, p]) => (p.prop || id) === 'meteorite');
    if (mi && mi[1].appear == null) {
      const line = cine.dialogue.findIndex((d) => /meteor/i.test(d.text));
      if (line >= 0) { mi[1].appear = { line, offset: 0.2 }; fix(`prop ${mi[0]}: appears on line ${line}`); if (!cine.lighting) { cine.lighting = [{ state: 'meteor_flash', line, offset: 0.2, end: 'end' }]; fix('lighting meteor_flash added on that line'); } }
    }
  }
  for (const s of cine.shots) if (s.char && !cine.cast[s.char]) delete s.char;   // a shot never aims at somebody who has no body (narrator)
  for (const d of cine.dialogue) {
    d.text = String(d.text).replace(/https?:\/\/\S+/g, '').replace(/@\w+/g, '').trim();   // house rule: no links or handles in videos
    if (d.anim && !c.anims.includes(d.anim)) { fix(`line "${d.text.slice(0, 20)}": animation "${d.anim}" -> talk`); d.anim = 'talk'; }
  }
  cine.shots = cine.shots.filter((s) => SHOTS.includes(s.type) && (s.line == null || (s.line >= 0 && s.line < cine.dialogue.length)));
  if (!cine.shots.length) { cine.shots = [{ line: 0, type: 'wide' }]; fix('no shots: opening wide added (the other lines get automatic shots)'); }
  for (const k of ['anims', 'tints']) if (cine[k] !== undefined && !Array.isArray(cine[k])) delete cine[k];
  cine.tints = (cine.tints || []).filter((t) => cine.cast[t.char]);
  cine.anims = (cine.anims || []).filter((t) => cine.cast[t.char] && c.anims.includes(t.anim));
  return { cine, fixes };
}

// ---- files for the engine ------------------------------------------------------------------------------------------------
const sceneRel = (slug) => `scenes/web-${slug}.json`, storyRel = (slug) => `stories/web-${slug}.json`;
export function writeCineFiles(slug, p) {
  const { cine } = cleanCine(p.cine), portrait = p.format !== '16:9' && p.format !== '1:1';
  fs.writeFileSync(path.join(DEMO, sceneRel(slug)), JSON.stringify({ _help: `generated by Video Studio for "${slug}"`, ...cine }, null, 2));
  fs.writeFileSync(path.join(DEMO, storyRel(slug)), JSON.stringify({ format: portrait ? 'vertical' : 'horizontal', size: portrait ? [1080, 1920] : p.format === '1:1' ? [1080, 1080] : [1920, 1080], beats: [{ style: 'ps2', seconds: 30, cine: sceneRel(slug), line: String(p.title || slug).slice(0, 60) }] }, null, 2));
  return { scene: sceneRel(slug), story: storyRel(slug) };
}
const run = (cmd, args, { onLine } = {}) => new Promise((resolve, reject) => {
  const c = spawn(cmd, args, { cwd: DEMO }); let out = '';
  const eat = (d) => { out += d; if (onLine) String(d).split('\n').filter(Boolean).forEach(onLine); };
  c.stdout.on('data', eat); c.stderr.on('data', eat);
  c.on('error', reject); c.on('close', (code) => (code === 0 ? resolve(out) : reject(new Error(`${path.basename(args[0])} failed (${code}): ${out.slice(-400)}`))));
});

// Free preview: estimated timing (voice-cine --dry makes no API call) + stills of the shots. No ElevenLabs credits.
export async function ps2Preview(slug, p) {
  const f = writeCineFiles(slug, p), dir = path.join(PROJECTS, slug, 'preview'); fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
  await run('node', ['voice-cine.mjs', f.scene, '--story', f.story, '--dry']);
  const secs = JSON.parse(fs.readFileSync(path.join(DEMO, f.story), 'utf8')).beats[0].seconds;
  // one still per shot start: the middle of every line plus the first and last second
  const lines = JSON.parse(fs.readFileSync(path.join(DEMO, 'voice.json'), 'utf8')).lines || [];
  const ts = [...new Set([0.5, ...lines.map((l) => +((l.start + l.end) / 2).toFixed(1)), Math.max(0.5, +(secs - 0.5).toFixed(1))])].slice(0, 12);
  fs.rmSync(path.join(DEMO, 'stills'), { recursive: true, force: true });
  await run('node', ['render.cjs', 'stills', ts.join(','), '--story', f.story]);
  const files = [];
  for (const t of ts) { const name = `t${t.toFixed(2).padStart(6, '0')}.jpg`, src = path.join(DEMO, 'stills', name); if (fs.existsSync(src)) { fs.copyFileSync(src, path.join(dir, name)); files.push({ t, url: `/files/${slug}/preview/${name}` }); } }
  return { seconds: secs, stills: files };
}

// Final video: one ElevenLabs voice per character (mandatory: no key / API error aborts, never a silent video), then the render.
export async function ps2Render(slug, p, log = () => {}) {
  const f = writeCineFiles(slug, p);
  // the voice is mandatory: if voice-cine fails (no key, a character without a voice, API error) we ABORT with the error instead of rendering a silent video
  try { await run('node', ['voice-cine.mjs', f.scene, '--story', f.story], { onLine: (l) => /^line |voice\.wav|\[voice\]/.test(l) && log('Voice · ' + l.slice(0, 110)) }); }
  catch (e) { throw new Error('Voice generation failed, no video rendered (it would be silent): ' + String(e.message).replace(/^voice-cine\.mjs failed \(\d+\): /, '').trim().slice(-300)); }
  const wav = path.join(DEMO, 'voice.wav'); if (!fs.existsSync(wav) || fs.statSync(wav).size < 10000) throw new Error('Voice generation produced no voice.wav: no video rendered');
  log('Rendering with styles/ps2.js (no arcade HUD)…');
  await run('node', ['render.cjs', 'video', '--story', f.story, '--audio', 'voice.wav'], { onLine: (l) => /Video:|error/i.test(l) && log('Render · ' + l.slice(0, 110)) });
  const out = path.join(DEMO, 'out', 'video.mp4'); if (!fs.existsSync(out)) throw new Error('the render produced no video');
  fs.mkdirSync(path.join(PROJECTS, slug), { recursive: true }); fs.copyFileSync(out, path.join(PROJECTS, slug, 'final.mp4'));
  const probe = await run('ffprobe', ['-v', 'error', '-select_streams', 'a', '-show_entries', 'stream=codec_name', '-of', 'csv=p=0', out]).catch(() => null);
  if (probe !== null && !probe.trim()) throw new Error('the rendered video has no audio track');
  return { voiced: true };
}
