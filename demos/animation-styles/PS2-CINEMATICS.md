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

### Animations shared by every actor
Universal names: `idle talk angry shock walk run fall point wave cheer punch hit` (`animMap` in the registry). Clips live once in `assets/models/ps2/animations/` (`kaykit_rig_medium.glb`, 76 clips)
and are retargeted to each actor's bones by role+side at load (`retargetClip` in `ps2Rig.js`), so a Mixamo-named rig plays them too.
Where the library has no dedicated clip (talk, angry, shock, point, wave) the actor plays `Idle` plus a **procedural gesture** written in character space
(x left, y up, z forward) and converted to each bone's own axes, so it works on any rig. A rig with no clips at all gets its arms lowered out of the T-pose.
Cue it from the script: `"anim": "shock"`, `"react": { "paco": "shock" }`, `"anims": [{ "at": 12, "char": "barry", "anim": "wave" }]`.

### Adding more models: `node ps2-ingest.mjs`
Drop `.glb`/`.fbx` in `assets/models/ps2/inbox/`. `.fbx` goes through Blender headless; the `.glb` is inspected (meshes, materials, bones, clips) and filed in
`characters/`, `animations/` or `props/`, and `ps2Characters.json` is updated. Flags: `--dry`, `--as name`, `--kind character|prop|animations`, `--share-anims`, `--draco`, `--force`.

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
| `lib/ps2/ps2Post.js`, `ps2Set.js`, `ps2Subtitles.js`, `ps2Timing.js`, `ps2Cutscene.js` | dither + upscale, stages, captions, timing, orchestration |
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
- `shots`: `[{ line, offset?, type: closeUp|overShoulder|wide|insert|slowZoom, id?, char? }]`; lines without a shot cut automatically between closeUp and overShoulder
- `anims`: `[{ at, char, anim }]` extra clips by second; `tints`: `[{ char, match, from, to, start, end }]` (match = material-name regexp, `"end"` = end of video)

## Notes
- Without `voice.json` the timing is estimated, so stills and silent renders work. Lines are matched to `voice.json` by speaker order.
- Lighting/stage lives in `ps2Set.js`; add a stage there and pick it with `"set"`.
- Mixamo: drop the "with skin" `.fbx`/`.glb` in the inbox for a new archetype; "without skin" clips with `--kind animations`. Textured rigs have no zones, so recolour them with material names (`tints`) or add `zones` for atlas cells.
- `scenes/cast-lineup.json` is a demo of every archetype, accessory, logo and gesture; `scenes/barry-en-el-chiringuito.json` is the reference scene.
