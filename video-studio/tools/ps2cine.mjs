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
import { listAudio, SFX_NAMES, BGM_NAMES } from '../../demos/animation-styles/lib/ps2/ps2Audio.js';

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
// sets: lib/ps2/ps2Stages.json holds every stage (y, xMax, z range, camera, description). The engine's builders live in ps2Set.js / ps2SetsExtra.js and
// `node ps2-check.mjs` verifies the two lists agree, so a new set appears in the generator's prompt with no edit here.
const STAGE_META = JSON.parse(fs.readFileSync(path.join(DEMO, 'lib/ps2/ps2Stages.json'), 'utf8'));
const STAGES = Object.keys(STAGE_META.stages);
const ENV_TIMES = STAGE_META.env.times;
const LIGHT_STATES = ['meteor_flash'];   // "lighting" states (lib/ps2/ps2Set.js LIGHT_STATES)
const stageInfo = (s) => STAGE_META.stages[s] || STAGE_META.stages[STAGES[0]];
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
const ACTIONS = ['moveTo', 'lookAt', 'handPropTo'];   // the physical-acting commands of the cutscene engine (ps2Cutscene.js)
const PACES = ['fast', 'normal', 'slow'];
const ANIMS = ['idle', 'talk', 'angry', 'shock', 'walk', 'fall', 'point', 'wave', 'run', 'cheer', 'punch', 'hit'];
const ZONES = ['skin', 'hair', 'shirt', 'pants', 'shoes', 'belt', 'trim'];

export function ps2Catalog() {
  const r = registry(), props = propLib();
  const arche = Object.entries(r.archetypes).map(([id, a]) => ({ id, label: a.label, zones: Object.keys(a.materials || a.zones || {}) }));
  for (const [id, d] of Object.entries(r.props || {})) if (props[d.builder]) props[id] = props[d.builder];   // registry aliases (e.g. paella -> paella_pan)
  const names = Object.entries(r.characters).map(([id, c]) => ({ id, base: c.base, name: c.name, voice: c.voice?.hint || '' }));
  return { archetypes: arche, names, props, stages: STAGES, shots: SHOTS, anims: ANIMS, zones: ZONES, animations: Object.keys(r.animMap || {}), actions: ACTIONS, env: { times: ENV_TIMES }, audio: listAudio() };
}

export function ps2Prompt() {
  const c = ps2Catalog();
  return `PS2 CINEMATIC. The picture is a real-time PS2-era cutscene played by the engine styles/ps2.js. Nothing is modelled for this video: you CAST the existing actors and dress them with JSON. NEVER invent geometry (no boxes, spheres or custom meshes, no procedural characters) and never name a model, set, prop, accessory or sound that is not listed here. The cast are real Mixamo actors with their own textures; the sets are real built stages.

Archetypes (every character MUST use one as "base"; many characters may share one, tell them apart with outfit/attach/tints):
${c.archetypes.map((a) => `- ${a.id}: ${a.label}. Recolourable zones: ${a.zones.join(', ') || 'none'}`).join('\n')}
Names already known to the engine (use their id as the cast id to inherit base + ElevenLabs voice; any new id is fine, it gets a voice of its own): ${c.names.map((n) => `${n.id} = ${n.base}${n.voice ? ` (${n.voice})` : ''}`).join('; ')}.
Universal animations (every archetype plays all of them): ${c.anims.join(', ')}.
Accessories: head: ${Object.entries(c.props).filter(([, v]) => v.kind === 'head').map(([k]) => k).join(', ')}. hand: ${Object.entries(c.props).filter(([, v]) => v.kind === 'hand').map(([k]) => k).join(', ')} (bone rightHand or leftHand). body: ${Object.entries(c.props).filter(([, v]) => v.kind === 'body').map(([k]) => k).join(', ')}. scene props (for "props"): ${Object.entries(c.props).filter(([, v]) => v.kind === 'scene').map(([k]) => k).join(', ')}.
Sets (${c.stages.length}; "set" must be one of them; pick the one that fits the story: a bar scene on "bar", a chase on "street", an interview on "office"):
${c.stages.map((s) => `- ${s}: ${stageInfo(s).text}`).join('\n')}
Scene creatures and set pieces (use them as "props"): ${Object.entries(c.props).filter(([, v]) => v.kind === 'scene').map(([k]) => k).join(', ')}. Jurassic ones: trex (4 m, mouth open, tiny arms), triceratops (scared face), raptors_pack (3 velociraptors; make them cross with props.<id>.path), meteorite (smoking crater with a glowing rock; give it "appear" so it lands at the end). Accessories for the tracksuit character "segarro" (already a known name: black tracksuit, bandolera + segarro): bandolera (body), segarro (head, cigarette in the mouth), segarro_mano and lighter (hand, bone rightHand).

The "cine" object (this is what the engine plays, with no manual retouching):
- set: one of the sets above (and "env" for the time of day). Write "set": "jurassic" for ANYTHING prehistoric (dinosaurs, Jurassic, meteor...); the engine forces it anyway if the script has those creatures. Never write a set that is not listed.
- narrator: a line by "narrator" / "narrador" has a voice but NO body: do NOT put it in cast. Frame those lines with shots on an actor and/or a prop (wide, slowZoom or insert with pos/target), never on the narrator. "face" may be an actor id or a prop id (e.g. face:"trex").
- Keep big creatures far from the actors: trex 6+ m, triceratops 5+ m, meteorite 5+ m (put them BEHIND the actors, z lower than theirs), and never between the camera and the actor.
- cast: { id: { base, pos:[x,y,z], face:"otherId" | rotY:radians, outfit:{ colors:{ zone:"#rrggbb" }, logo:{ kind:"flag_uk|flag_es|crest|stripes|text", size:0.2, text? } }, attach:[ "sunglasses" | { prop, bone?, scale?, off?:[x,y,z] } ] } }. Position rules of the chosen set: ${STAGES.map((s) => `[${s}] y = ${stageInfo(s).y}, x within ±${stageInfo(s).xMax}`).join('; ')}.
  Zones on an archetype with a baked-in texture are NOT recolourable (only hair): make those characters different with attach and the logo.
- props: { id: { prop:"<scene prop>", pos:[x,y,z], rotY?, appear?, vanish?, topple?: { at } (the creature falls on its side and stays down: use it on the meteorite line for every creature that must die), path?: { from:[x,y,z], to:[x,y,z], start, end } } }. Optional top-level "moves": [{ char, line, offset?, pos:[x,y,z], rotY? | face? }] re-places an actor from that line on (do it on a camera cut). appear / vanish / path.start / path.end are seconds or { line, offset } (the line index of the dialogue, which follows the real voice timing: prefer it). A prop with a path walks from "from" to "to" and turns to face where it goes (a raptors_pack crossing the dirt path: from [-6,0,-1.6] to [7,0,-1.6]). Chiringuito: on the bar the top is y 1.11; on the deck y 0.12.
- lighting: [{ state: "${LIGHT_STATES.join('|')}", line?: dialogueIndex, offset?: seconds, at?: seconds, end?: "end" }]. meteor_flash = intense orange flash, then red sky, smoke and a hot light (jurassic set): use it on the line where the meteorite arrives, with the meteorite prop "appear"ing at the same time.
- dialogue: one entry per spoken line, in order: { char, text, anim? (talk by default; any universal animation), react?: { otherId: "shock" }, then?: { anim:"fall", pos:[x,y,z], rotY? } (what the speaker does right after the line) }. The text is exactly what is said (the engine lip-syncs it and burns the captions): at most 2.4 words per second, no stage directions, no links, no social handles.
- env: { time: "${ENV_TIMES.join('|')}", fog?: 0.5-2 } colours the lights and the sky (night = blue moonlight + pink rim, neon = magenta/cyan club light, dusk = orange, overcast = flat grey). Optional: every set has a sensible default. Use it to set the mood (a heist at night, a flashback at dusk).
- PACE / MONTAGE (this is what makes it viral): cut FAST. A new shot every 1.0 to 1.5 seconds, never a static camera on a long line. Because each line lasts 2 to 5 seconds, write 2 to 4 shots PER LINE with { line, offset } (offset = seconds inside the line: 0, 1.3, 2.6...). Rotate the types so no two neighbours are alike: wide (establishing / reaction), closeUp (face), overShoulder (dialogue), insert (an EXTREME close-up on an object or hand: phone, billete, datafono, cigarro, vaso, lata, reloj_oro, cadena_oro, a prop of the set), slowZoom (punchline). Open with a wide, put an insert on every object the line mentions, end with a slowZoom. "pace": "fast" is the default and makes the engine cut any shot longer than 1.5 s by itself; keep it.
- shots: { line, offset?:seconds, type: ${SHOTS.join(' | ')}, char?: actor id, fov?, hold?: true (keep this shot long) }. For type "insert" choose ONE subject: id (a prop id of "props") | item (an accessory worn by someone: "phone", "billete", "datafono"...: the camera finds it) | of: actorId + part: "rightHand"|"leftHand"|"mouth"|"face"|"chest" (hands, lips, chest logo), or pos:[x,y,z] + target:[x,y,z]. For wide/insert you may also give pos/target; for slowZoom from/to (distance). Cover every line; a narrator line (no body) is framed on the protagonist, on the prop being talked about or wide: use slowZoom / insert / wide for them.
- protagonist: the actor id the camera favours when a narrator talks (default: the first in cast).
- actions: PHYSICAL ACTING, so nobody just stands on their mark. [{ do, ..., line, offset? }] (or at: seconds). do = moveTo: { char, to: [x,y,z] | actorId | propId, dur?, face?: id } the actor WALKS (walk animation) and stops in front of the target and turns to "face"; lookAt: { char, target: actorId | propId | [x,y,z] } turns the body towards it; handPropTo: { from: actorId, to: actorId | [x,y,z], prop: "<accessory name>", dur? } the accessory flies from one actor's hand to another's hand (or lands on a spot: a billete on the bar), the actor must have it in attach OR it is created in their hand. Use at least 2 actions per video (someone walks up, someone turns when addressed, something is handed over) and put them in the lines where they happen. Keep walks inside the set (check the position rules above); a walk takes about 1 s per 1.4 m.
- audio: ALWAYS include it. { bgm: { name: "${BGM_NAMES.join('|')}", gainDb: -22, fadeOut: 2 }, sfx: [{ line?, offset?, at?: seconds, name: "${SFX_NAMES.join('|')}", gainDb?: -8 }] }. The music bed is quiet and faded out at the end (pick by mood: bgm_night for night / city / heist, bgm_chill for relaxed / comedy, bgm_tense for danger). Add 3 to 6 sfx on the beats that earn them: whoosh on a camera cut or a character rushing in, beep on a datafono/phone, cash on money changing hands, impact on a shock / a fall / the punchline, steps on a long walk. Names available now: bgm ${c.audio.bgm.join(', ')}; sfx ${c.audio.sfx.join(', ')}.
- bloom / pace: optional engine knobs (leave them out).
- anims: [{ at: seconds, char, anim }] extra triggers. tints: [{ char, match:"skin", from:"#rrggbb", to:"#rrggbb", start:0, end:"end" }] to change a zone's colour over time.
- fadeOut: seconds of fade to black at the end (optional).
The total length comes from the real voice, so do not set durations. The scenes list you also return is a plain summary of the cinematic by acts (visual = what we see, narration = the lines said in that act); its tool is the PS2 style.`;
}

export const PS2_CINE_SCHEMA = {
  type: 'object', required: ['set', 'cast', 'dialogue', 'shots'],
  properties: {
    set: { type: 'string', enum: STAGES },
    env: { type: 'object', properties: { time: { type: 'string', enum: ENV_TIMES }, fog: { type: 'number' } } },
    protagonist: { type: 'string' },
    pace: { type: 'string', enum: PACES },
    actions: { type: 'array', items: { type: 'object', required: ['do'], properties: { do: { type: 'string', enum: ACTIONS }, char: { type: 'string' }, from: { type: 'string' }, prop: { type: 'string' }, line: { type: 'integer' }, offset: { type: 'number' }, at: { type: 'number' }, dur: { type: 'number' } } } },
    audio: { type: 'object', properties: { bgm: { type: 'object', properties: { name: { type: 'string' }, gainDb: { type: 'number' }, fadeOut: { type: 'number' } } }, sfx: { type: 'array', items: { type: 'object', properties: { name: { type: 'string' }, line: { type: 'integer' }, offset: { type: 'number' }, at: { type: 'number' }, gainDb: { type: 'number' } } } } } },
    cast: { type: 'object', additionalProperties: { type: 'object', required: ['base', 'pos'], properties: { base: { type: 'string' }, pos: { type: 'array', items: { type: 'number' } }, face: { type: 'string' }, outfit: { type: 'object' }, attach: { type: 'array' } } } },
    props: { type: 'object', additionalProperties: { type: 'object' } },
    lighting: { type: 'array', items: { type: 'object', properties: { state: { type: 'string', enum: LIGHT_STATES } } } },
    dialogue: { type: 'array', items: { type: 'object', required: ['char', 'text'], properties: { char: { type: 'string' }, text: { type: 'string' }, anim: { type: 'string' }, react: { type: 'object' }, then: { type: 'object' } } } },
    shots: { type: 'array', items: { type: 'object', required: ['type'], properties: { line: { type: 'integer' }, offset: { type: 'number' }, type: { type: 'string', enum: SHOTS }, id: { type: 'string' }, item: { type: 'string' }, of: { type: 'string' }, part: { type: 'string' }, char: { type: 'string' } } } },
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
    if (st.z) a.pos[2] = Math.max(st.z[0], Math.min(st.z[1], a.pos[2]));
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
  cine.shots = cine.shots.filter((s) => s && SHOTS.includes(s.type) && ((s.line == null && Number.isFinite(s.at)) || (Number.isInteger(s.line) && s.line >= 0 && s.line < cine.dialogue.length)));
  { // inserts: the subject must exist (a prop of the scene, an actor, an accessory somebody wears); otherwise the engine picks the active prop / the speaker's hand
    const worn = new Set(Object.values(cine.cast).flatMap((a) => (a.attach || []).map((x) => (typeof x === 'string' ? x : x?.prop))));
    for (const a of cine.actions || []) if (a?.prop) worn.add(a.prop);
    for (const s of cine.shots) {
      if (s.type !== 'insert') { delete s.of; delete s.part; delete s.item; continue; }
      if (s.id && !cine.props[s.id] && !cine.cast[s.id] && !worn.has(s.id)) { fix(`insert "${s.id}" is nothing on stage: the engine picks the active prop`); delete s.id; }
      if (s.item && !worn.has(s.item) && !c.props[s.item]) { delete s.item; }
      if (s.of && !cine.cast[s.of]) { delete s.of; delete s.part; }
    }
  }
  // fast montage: a shot that sits within 0.4 s of another on the same line (the model repeated itself) is dropped; the engine still cuts long shots by itself
  cine.shots = cine.shots.filter((s, i, a) => !a.slice(0, i).some((q) => q.line === s.line && Math.abs((q.offset || 0) - (s.offset || 0)) < 0.4 && s.line != null));
  if (!cine.shots.length) { cine.shots = [{ line: 0, type: 'wide' }]; fix('no shots: opening wide added (the other lines get automatic shots)'); }
  for (const k of ['anims', 'tints']) if (cine[k] !== undefined && !Array.isArray(cine[k])) delete cine[k];
  cine.tints = (cine.tints || []).filter((t) => cine.cast[t.char]);
  // env: time of day + fog
  if (cine.env && typeof cine.env === 'object') { if (cine.env.time && !ENV_TIMES.includes(cine.env.time)) { fix(`env.time "${cine.env.time}" -> removed`); delete cine.env.time; } if (cine.env.fog != null) cine.env.fog = Math.max(0.3, Math.min(3, Number(cine.env.fog) || 1)); if (!Object.keys(cine.env).length) delete cine.env; } else delete cine.env;
  if (cine.protagonist && !cine.cast[cine.protagonist]) delete cine.protagonist;
  if (cine.pace && !PACES.includes(cine.pace)) delete cine.pace;
  { // actions: physical acting. Every action needs a time (line / at) and actors that exist; destinations are clamped into the set.
    const st = stageInfo(cine.set), n = cine.dialogue.length, okPos = (v) => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite);
    const timed = (a) => (Number.isFinite(a.at) || (Number.isInteger(a.line) && a.line >= 0 && a.line < n));
    const known = (r) => typeof r === 'string' ? !!(cine.cast[r] || cine.props[r]) : okPos(r);
    const clampPos = (v) => { const q = v.slice(); q[1] = st.y; q[0] = Math.max(-st.xMax, Math.min(st.xMax, q[0])); if (st.z) q[2] = Math.max(st.z[0], Math.min(st.z[1], q[2])); return q.map((x) => +x.toFixed(2)); };
    cine.actions = (Array.isArray(cine.actions) ? cine.actions : []).filter((a) => {
      if (!a || !ACTIONS.includes(a.do)) { fix(`action "${a?.do}" does not exist: removed`); return false; }
      if (!timed(a)) { fix(`action ${a.do}: no time (line / at): removed`); return false; }
      if (a.do === 'handPropTo') {
        if (!cine.cast[a.from] || !c.props[a.prop] || c.props[a.prop].kind === 'scene' || !known(a.to)) { fix(`handPropTo ${a.prop || '?'}: from/to/prop invalid: removed`); return false; }
        if (okPos(a.to)) a.to = clampPos(a.to); return true;
      }
      const target = a.do === 'moveTo' ? a.to : (a.target ?? a.to);
      if (!cine.cast[a.char] || !known(target)) { fix(`${a.do} ${a.char || '?'}: unknown actor or target: removed`); return false; }
      if (a.do === 'moveTo' && okPos(a.to)) a.to = clampPos(a.to);
      if (a.face && !known(a.face)) delete a.face;
      return true;
    });
    if (!cine.actions.length) delete cine.actions;
  }
  { // audio is ALWAYS present: a quiet bgm fitting the mood + the sfx the model chose (unknown names dropped)
    const A = listAudio(), au = cine.audio && typeof cine.audio === 'object' ? cine.audio : {}, bgm = typeof au.bgm === 'string' ? { name: au.bgm } : au.bgm || {};
    const mood = cine.set === 'jurassic' ? 'bgm_tense' : ['night', 'neon'].includes(cine.env?.time) || ['bar', 'street'].includes(cine.set) ? 'bgm_night' : 'bgm_chill';
    if (!A.bgm.includes(bgm.name)) { if (bgm.name) fix(`audio.bgm "${bgm.name}" does not exist -> ${mood}`); bgm.name = mood; }
    bgm.gainDb = Math.max(-40, Math.min(-12, Number.isFinite(bgm.gainDb) ? bgm.gainDb : -22)); bgm.fadeOut = Math.max(0.5, Math.min(5, Number.isFinite(bgm.fadeOut) ? bgm.fadeOut : 2));
    let sfx = (Array.isArray(au.sfx) ? au.sfx : []).filter((e) => { if (!e || !A.sfx.includes(e.name)) { fix(`sfx "${e?.name}" does not exist: removed`); return false; } return Number.isFinite(e.at) || (Number.isInteger(e.line) && e.line >= 0 && e.line < cine.dialogue.length); });
    if (!sfx.length) { sfx = [{ at: 0.3, name: 'whoosh' }]; fix('no sfx: a whoosh on the opening cut was added'); }
    cine.audio = { bgm, sfx };
  }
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
  await run('node', ['render.cjs', 'video', '--story', f.story, '--audio', 'voice.wav'], { onLine: (l) => /Video:|Audio mix|error/i.test(l) && log('Render · ' + l.slice(0, 110)) });
  const out = path.join(DEMO, 'out', 'video.mp4'); if (!fs.existsSync(out)) throw new Error('the render produced no video');
  fs.mkdirSync(path.join(PROJECTS, slug), { recursive: true }); fs.copyFileSync(out, path.join(PROJECTS, slug, 'final.mp4'));
  const probe = await run('ffprobe', ['-v', 'error', '-select_streams', 'a', '-show_entries', 'stream=codec_name', '-of', 'csv=p=0', out]).catch(() => null);
  if (probe !== null && !probe.trim()) throw new Error('the rendered video has no audio track');
  return { voiced: true };
}
