# PS2 cutscene engine (`styles/ps2.js`)

Real `.glb` actors in a PS2-era cutscene: nearest-filtered textures, matte Phong (shininess 6), fog, a 360x640 internal picture
(exact x3 to 1080x1920, or 405x720 for other sizes) with Bayer 4x4 dither, warm amber interior light vs cold blue exterior,
cinematic shots, lip-sync and clean captions. No arcade HUD. A beat without `cine` still plays the old fire demo (same look, no HUD).

## The reusable cast: write a JSON, get a video
Nobody has to be modelled per video. Four CC0 base actors (**archetypes**) share one 41-bone skeleton and one animation library; a scene dresses
them up ("costumes") and plays the same universal animations on all of them.

| Archetype | Use it for | Source |
|---|---|---|
| `actor_male_casual` | chaval, colega, guiri (has hair) | KayKit Adventurers (Rogue), CC0 |
| `actor_male_worker` | currante, camarero, funcionario (bald, beard) | KayKit Adventurers (Barbarian), CC0 |
| `actor_male_suit` | trajeado, comercial, politico (blond) | KayKit Adventurers (Knight), CC0 |
| `actor_female_casual` | generic female character | KayKit Adventurers (Mage), CC0 |

`barry`, `paco`, `colega` in `ps2Characters.json` are just names (voice + archetype). Any scene can also give a cast id its own `base`.

### Costumes (`cast.<id>` in `scenes/*.json`)
```json
"barry": {
  "base": "actor_male_casual",
  "pos": [-0.85, 0.12, 0.35], "face": "paco",
  "outfit": {
    "colors": { "skin": "#f4efe9", "hair": "#e9c25a", "shirt": "#f6f6f6", "pants": "#2a5fc0", "shoes": "#e8e8e8", "belt": "#7a5434" },
    "logo": { "kind": "flag_uk", "size": 0.24 },
    "hide": "regex of baked-in meshes to drop", "show": "regex of baked-in meshes to keep (hats, capes)"
  },
  "attach": ["sunglasses", "towel", { "prop": "beer_mug", "bone": "rightHand", "off": [0, 0, 0], "rot": [0, 0, 0], "scale": 1 }]
}
```
- **Zones** (`outfit.colors`): the base actors are painted from a palette atlas, so each actor gets its own copy of it and named zones are recoloured
  (the gradient inside each cell is kept). Zones per archetype are listed in `ps2Characters.json` (`skin` incl. hands, `hair`, `shirt`, `pants`, `shoes`, `belt`...).
  `tints` animate a zone: `{ "char": "barry", "match": "skin", "from": "#f4efe9", "to": "#e8402a", "start": 0, "end": "end" }`.
  Textured rigs without zones tint by material-name regexp, as before.
- **Logo** on the chest: `flag_uk`, `flag_es`, `crest` (`colors: [body, trim]`), or `{ "kind": "text", "text": "€" }`. A nearest-filtered decal glued to the chest bone.
- **attach**: bones are found by role in any rig (`mixamorigHead`, `Head`, `head`, `Hand.R`, `handslot.r`, `mixamorigRightHand`...; `ps2Rig.js`). Head props are placed from the
  measured head (eyes, top) and scaled to it; hand props are mounted from the idle pose so they stand upright; `off/rot/scale` fine-tune. `bone`: head, chest, rightHand, leftHand...
- **Prop library** (`lib/ps2/ps2Props.js`, low-poly, flat colours + NearestFilter noise): head `sunglasses crown cap visor helmet`; hand `beer_mug phone torch clipboard`; body `towel`;
  scene `sangria_bucket paella_pan flamingo_float gold_sack`. Scene props: `"props": { "flotador": { "prop": "flamingo_float", "pos": [x, y, z], "rotY": 0.6, "scale": 1 } }`.
  A new prop is one function in `LIB`, or a `.glb` through the ingest script.

### Set `jurassic` and "Segarro en el Jurasico"
`"set": "jurassic"`: Cretaceous jungle at sunset (ground y = 0, orange sky dome, dense warm fog, low-poly palms/ferns/cycads, a smoking volcano far behind) with a dirt-and-stone
path running along z (x -1.5..1.5): actors stand beside it, creatures cross it along x. Same PS2 look as every set (nearest textures, matte Phong, fog, dither, no HUD).
- **Props** (all `kind: 'scene'`, built in code): `trex` (4 m, mouth open, short arms, jaw/head idle motion), `triceratops` (scared face, trembles), `raptors_pack` (3 raptors, legs swing while the
  pack moves), `meteorite` (smoking crater + glowing rock + flickering warm point light). They face +z at `rotY` 0.
- **Accessories**: `bandolera` (body, cross-body black bag), `segarro` (head, cigarette in the mouth, lit tip), `segarro_mano` and `lighter` (hand, bone `rightHand`).
- **Prop timeline** (`props.<id>`): `path: { from, to, start, end }` (walks and faces where it goes), `appear`, `vanish`. Every time is seconds or `{ "line": n, "offset": s }` (follows the real voice).
- **Lighting**: `"lighting": [{ "state": "meteor_flash", "line": 5, "offset": 0.2, "end": "end" }]`: orange pop, red sky, shorter fog, dark smoke pall and a hot light.
- **`segarro`** (registry character): `actor_segarro.glb` if it exists in `characters/` (`preferModel`), otherwise automatically `actor_male_casual` in black (`shirt`/`pants`/`shoes`), with the `stripes` chest logo
  (white tracksuit stripes) and `attach: ["bandolera", "segarro"]`. The casual actor's shirt is short-sleeved: sleeves/leg stripes would need a dedicated model.
- Demo: `scenes/segarro-en-el-jurasico.json` (`node ps2-check.mjs scenes/segarro-en-el-jurasico.json`, then `voice-cine.mjs ... --dry` and `render.cjs stills ... --story stories/segarro-en-el-jurasico.json`).
- **Narrator**: a line by `narrator` / `narrador` / `voz_en_off` (or with `"offscreen": true`) has a voice and no body: it is never loaded as an actor or framed; its lines use the `shots` you give
  (else an automatic `wide` / `slowZoom` on an on-screen actor). `cast.<id>.face` may name an actor **or a prop** (`"face": "trex"`).
- **Camera safety**: the camera is kept out of every visible prop's bounding box (+0.3 m) and swings round the subject if a prop would sit between lens and subject. `insert` on a creature
  frames it whole by its size. Creatures keep a minimum distance from actors (`trex` 6 m, `triceratops` 5, `meteorite` 5, `raptors_pack` 3.5; moved behind the actor) and 3.5 m from each other.
- **Set choice**: the web generator forces `"set": "jurassic"` whenever the script has prehistoric words or any creature/`meteor_flash` (`inferSet` in `ps2cine.mjs`); the meteorite gets `appear` + `meteor_flash` on the first line that mentions it.
- Shots: `insert` and `wide` take `pos` and `target` (camera position and look-at point) and `fov`; frame tall creatures with them.

### Animations shared by every actor
Universal names: `idle talk angry shock walk run fall point wave cheer punch hit` (`animMap` in the registry). Clips live once in `assets/models/ps2/animations/` (`kaykit_rig_medium.glb`, 76 clips)
and are retargeted to each actor's bones by role+side at load (`retargetClip` in `ps2Rig.js`), so a Mixamo-named rig plays them too.
Where the library has no dedicated clip (talk, angry, shock, point, wave) the actor plays `Idle` plus a **procedural gesture** written in character space
(x left, y up, z forward) and converted to each bone's own axes, so it works on any rig. A rig with no clips at all gets its arms lowered out of the T-pose.
Cue it from the script: `"anim": "shock"`, `"react": { "paco": "shock" }`, `"anims": [{ "at": 12, "char": "barry", "anim": "wave" }]`.

### Adding more models: `node ps2-ingest.mjs`
Drop `.glb`/`.fbx` in `assets/models/ps2/inbox/`. `.fbx` goes through Blender headless; the `.glb` is inspected (meshes, materials, bones, clips) and filed in
`characters/`, `animations/` or `props/`, and `ps2Characters.json` is updated. Flags: `--dry`, `--as name`, `--kind character|prop|animations`, `--share-anims`, `--draco`, `--force`.

## Look: painted textures, cinematic light, bloom, contact shadows
- **Textures** (`lib/ps2/ps2Textures.js`): every texture is a 128x128 (sets, props) or 256x256 (characters) `CanvasTexture`, `NearestFilter`, no mipmaps. Sets are painted per pixel (`wood`, `tile`, `concrete`, `brick`, `dirt`, `grass`, `sand`, `asphalt`, `carpet`, `metal`). A character's own texture is downsampled to 256x256 and given painted detail: cloth weave + shaded folds, skin grain + deeper shadows under cheekbones and chin (local-contrast boost), `mixed` for rigs with the clothes baked in.
- **Light** (`lib/ps2/ps2Lighting.js`): `AmbientLight` 0.2 + a strong warm key + a cold rim light on the opposite side (behind) to cut out the silhouettes, graded by `env.time`. Skin and cloth are matte (`shininess 4`); metal, glass, screens, jewels, lighters, cans, phones use `shine: 45` + `specular 0xffeebb` in `ps2Props.js`.
- **Contact shadows**: a soft disc at ground + 0.01 under every actor and grounded prop (`BlobShadows`); it shrinks when something jumps or falls. `props.<id>.noShadow: true` skips one.
- **Bloom** (`ps2Post.js`): high threshold (0.8), soft radius, added before the 15-bit quantisation + Bayer 4x4 dither, so lamps, screens, jewels and fire glow like the console's. Scene knob: `"bloom": { "threshold": 0.8, "radius": 2, "strength": 0.6 }` or `false`.

## Sets (11) and `env`
`chiringuito` (beach bar, default), `jurassic`, `bar`, `street`, `room`, `office`, `shop`, `gym`, `vehicle`, `nature`, `limbo`. Metadata (ground `y`, `xMax`, `z` range, default wide camera, one-paragraph description) lives in `lib/ps2/ps2Stages.json`; builders in `ps2Set.js` (`chiringuito`, `jurassic`) and `ps2SetsExtra.js` (the other nine). Ground is `y 0` except the chiringuito deck (`0.12`). Every stage has `userData.bounds` (the camera never leaves it) and solid meshes (`userData.solid`: walls, counters, furniture) the camera is pushed out of; the 4th wall is open.
`"env": { "time": "day|dusk|night|neon|overcast", "fog": 0.5..2 }` grades the lights (and the sky of outdoor sets) and scales the fog. Add a set: write the builder, add it to `STAGES`/`EXTRA`, add `ATMOS` + a `ps2Stages.json` entry; `node ps2-check.mjs` verifies the three agree and Video Studio's generator picks it up by itself.

## Fast montage, physical acting, inserts
- **Pace** (`"pace": "fast"` default): no shot lasts longer than ~1.5 s. A longer shot is cut every 1.0-1.5 s into coverage of the same moment (over-the-shoulder, an `insert` on the hand/object, the other side of the face, a wide, a push-in). `normal` = 3 s, `slow` = only the written shots; `hold: true` on a shot keeps it whole. Narrator lines (no body) go to the `protagonist`, to the prop the line talks about, or wide, never to `[0,0,0]`; the wide shot backs off (or opens the lens) until everyone fits the frame.
- **Inserts**: `{ type: "insert", id: "<scene prop>" }`, `{ type: "insert", item: "phone" }` (an accessory wherever it is: hand, mouth, neck), `{ type: "insert", of: "barry", part: "rightHand|leftHand|mouth|face|chest" }`, or `pos` + `target`.
- **Actions** (`"actions": [...]`, time = `at` seconds or `{ line, offset }`):
  - `{ do: "moveTo", char, to: [x,y,z] | actorId | propId, dur?, face? }` walks with the `walk` clip, stops 0.95 m in front of an actor/prop and turns to `face`.
  - `{ do: "lookAt", char, target: actorId | propId | [x,y,z], dur? }` turns the body.
  - `{ do: "handPropTo", from, to: actorId | [x,y,z], prop: "phone", dur? }` an accessory leaves one hand, flies in an arc and lands in another's hand (or on a spot of the set).
- **Captions** (`ps2Subtitles.js`): one line (two short at most), vivid `#FFE600`, heavy black outline + hard black shadow, blocks of ~3-4 words synced to the real word times, never ending on a loose conjunction / article / preposition.
- **Camera safety** (`ps2Cinematography.js`): clamped into the set's `bounds`, pushed out of every solid and prop `Box3` (+ margin), swung round the subject when a box sits between lens and subject, pulled in as a last resort.

## Sound: `cine.audio`
```json
"audio": { "bgm": { "name": "bgm_night", "gainDb": -22, "fadeOut": 2 },
           "sfx": [ { "at": 0.4, "name": "whoosh" }, { "line": 3, "offset": 2.8, "name": "cash", "gainDb": -6 } ] }
```
`render.cjs` mixes it under the dialogue (`lib/ps2/ps2Audio.js`): bgm looped at -22 dB with a fade-out, sfx at their times, limited to -0.4 dBFS. Built-ins (`beep cash whoosh impact steps`, beds `bgm_night bgm_chill bgm_tense`) live in `assets/audio/ps2/` and are synthesised with ffmpeg when missing; a name that cannot be found is skipped with a warning, the mix never breaks. `node render.cjs mix --story <story>` writes only `out/mix.wav` (free). `--no-music` skips it.

## Files
| File | Job |
|---|---|
| `assets/models/ps2/ps2Characters.json` | registry: `archetypes` (base actors: `modelPath`, `zones`), `characters` (name -> archetype + `voice`), `animMap`, `sharedAnimations`, `props` |
| `assets/models/ps2/{characters,props,animations,inbox}/` | the `.glb` files; `inbox/` is where `ps2-ingest.mjs` reads new ones |
| `lib/ps2/ps2ModelLoader.js` | GLTF/Draco/Meshopt load, archetype + outfit resolution, atlas zones, chest logo, `attachProp`, shared-clip retargeting, normalise to `targetHeight`, PS2 materials, `setTint / lerpTint / resetTint`, mannequin fallback |
| `lib/ps2/ps2Rig.js` | bone roles across naming conventions (`findBones`, `roleOf`), `retargetClip` |
| `lib/ps2/ps2Props.js` | the code-built prop library |
| `lib/ps2/ps2Animator.js` | `AnimationMixer` driven by exact `t` (no deltas), 0.15 s crossfades, procedural gestures (talk, angry, shock, point, wave) on top of the clips, lip-sync (morph targets, else nod + jaw/arm gestures) |
| `lib/ps2/ps2Cinematography.js` (distances scale with the measured head size, so chibi actors are framed too) | `closeUp`, `overShoulder`, `wide`, `insert`, `slowZoom` |
| `lib/ps2/ps2Post.js`, `ps2Set.js`, `ps2SetsExtra.js`, `ps2Stages.json`, `ps2Textures.js`, `ps2Lighting.js`, `ps2Subtitles.js`, `ps2Timing.js`, `ps2Cutscene.js`, `ps2Audio.js` | bloom + dither + upscale, stages (11) and their metadata, painted textures, light rig + blob shadows, captions, timing, orchestration (actions, montage), music/sfx mixer |
| `scenes/*.json` | cutscene scripts (cast, props, dialogue, shots, tints, anims) |
| `voice-cine.mjs` | one ElevenLabs voice per character -> `voice.wav` + `voice.json` (word times, mouth envelope) |
| `ps2-check.mjs` / `ps2-selftest.cjs` / `ps2-ingest.mjs` | is the scene ready (cast, zones, props, clips) / engine self-test on a real `.glb` / file new models |

## Workflow
```
node ps2-check.mjs                                   # exact paths + clip names expected
node voice-cine.mjs scenes/barry-en-el-chiringuito.json --story stories/barry-en-el-chiringuito.json   # add --dry for no credits
node render.cjs stills 0.2,6,12 --story stories/barry-en-el-chiringuito.json
node render.cjs video --story stories/barry-en-el-chiringuito.json --audio voice.wav
```

## Script format (`scenes/*.json`)
- `cast`: `{ id: { pos:[x,y,z], face:"otherId" } }`; `props`: `{ id: { pos } }`
- `dialogue`: `[{ char, text, anim?, react?:{ who: anim }, pause? }]` (the speaker gets `talk`, others stay `idle`)
- `shots`: `[{ line, offset?, type: closeUp|overShoulder|wide|insert|slowZoom, id?, item?, of?, part?, char?, hold? }]` (or `at` seconds); lines without a shot cut automatically; `pace` (`fast` default) cuts any long shot into 1.0-1.5 s coverage
- `set`, `env`, `protagonist`, `pace`, `bloom`, `actions`, `audio`: see the sections above
- `anims`: `[{ at, char, anim }]` extra clips by second; `tints`: `[{ char, match, from, to, start, end }]` (match = material-name regexp, `"end"` = end of video)

## Notes
- Without `voice.json` the timing is estimated, so stills and silent renders work. Lines are matched to `voice.json` by speaker order.
- Lighting/stage lives in `ps2Set.js`; add a stage there and pick it with `"set"`.
- Mixamo: drop the "with skin" `.fbx`/`.glb` in the inbox for a new archetype; "without skin" clips with `--kind animations`. Textured rigs have no zones, so recolour them with material names (`tints`) or add `zones` for atlas cells.
- `scenes/cast-lineup.json` is a demo of every archetype, accessory, logo and gesture; `scenes/barry-en-el-chiringuito.json` is the reference scene and `scenes/calle-de-noche.json` the v2 showcase (street set at night, fast montage, `moveTo` / `lookAt` / `handPropTo`, inserts, `cine.audio`).
