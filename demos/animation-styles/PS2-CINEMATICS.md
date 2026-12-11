# PS2 cutscene engine (`styles/ps2.js`)

Real `.glb` actors in a PS2-era cutscene: nearest-filtered textures, matte Phong (shininess 6), fog, a 360x640 internal picture
(exact x3 to 1080x1920, or 405x720 for other sizes) with Bayer 4x4 dither, warm amber interior light vs cold blue exterior,
cinematic shots, lip-sync and clean captions. No arcade HUD. A beat without `cine` still plays the old fire demo (same look, no HUD).

## Files
| File | Job |
|---|---|
| `assets/models/ps2/ps2Characters.json` | registry: `modelPath`, `targetHeight` (1.75), `voice`, `animations` (idle/talk/angry/shock/walk/fall), `animationFiles`, props |
| `assets/models/ps2/{characters,props,animations}/` | drop the `.glb` files here |
| `lib/ps2/ps2ModelLoader.js` | GLTF/Draco/Meshopt load, normalise to `targetHeight` with feet on y=0, PS2 materials, `setTint / lerpTint / resetTint`, mannequin fallback (logs the exact path it expected) |
| `lib/ps2/ps2Animator.js` | `AnimationMixer` driven by exact `t` (no deltas), 0.15 s crossfades, lip-sync (morph `jawOpen/mouthOpen/viseme_aa`, else nod + jaw/arm gestures) |
| `lib/ps2/ps2Cinematography.js` | `closeUp`, `overShoulder`, `wide`, `insert`, `slowZoom` |
| `lib/ps2/ps2Post.js`, `ps2Set.js`, `ps2Subtitles.js`, `ps2Timing.js`, `ps2Cutscene.js` | dither + upscale, stages, captions, timing, orchestration |
| `scenes/*.json` | cutscene scripts (cast, props, dialogue, shots, tints, anims) |
| `voice-cine.mjs` | one ElevenLabs voice per character -> `voice.wav` + `voice.json` (word times, mouth envelope) |
| `ps2-check.mjs` / `ps2-selftest.cjs` | what to drop where / engine self-test on a real `.glb` |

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
- Mixamo: export "with skin" for the character and "without skin" FBX->GLB for extra clips; list those in `animationFiles`.
