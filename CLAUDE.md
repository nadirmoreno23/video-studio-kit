# video-studio-kit

## PS2 cinematics: the default flow

**Any request for a PS2-style video (or "PS2 style" chosen in the Video Studio web app) uses the reusable Mixamo cast + `demos/animation-styles/styles/ps2.js`. Always.** Do not model characters, do not write procedural boxes/spheres, do not hand-build a new style for it.

- **Cast:** four base archetypes in `demos/animation-styles/assets/models/ps2/ps2Characters.json`: `actor_male_casual`, `actor_male_worker`, `actor_male_suit`, `actor_female_casual`. They share one skeleton and one animation library (`assets/models/ps2/animations/`: idle, talk, angry, shock, walk, fall; point/wave are procedural). A character is a name + archetype + voice; any scene can add new ones.
- **A video is a JSON** (`scenes/<name>.json`, see `demos/animation-styles/PS2-CINEMATICS.md`): `set`, `cast` (`base`, `pos`, `face`, `outfit.colors`, `outfit.logo`, `attach`), `props`, `dialogue` (`char`, `text`, `anim`, `react`, `then`), `shots`, `anims`, `tints`. Archetypes whose clothes are baked into the texture only recolour hair: dress those with `attach` and `logo`.
- **Accessories** (`lib/ps2/ps2Props.js`): head `sunglasses crown cap visor helmet segarro`; hand `beer_mug phone torch clipboard lighter segarro_mano`; body `towel bandolera`; scene `sangria_bucket paella_pan flamingo_float gold_sack trex triceratops raptors_pack meteorite`.
- **Sets** (`lib/ps2/ps2Set.js`): `chiringuito` (default) and `jurassic` (ground y 0, path along z; `lighting: [{ state: "meteor_flash", line, offset }]`, props with `path`/`appear`/`vanish`). The `segarro` character (black tracksuit + `bandolera` + `segarro`) is in the registry; demo scene `scenes/segarro-en-el-jurasico.json`.
- **Order of work:**
  1. write the scene JSON;
  2. `node ps2-check.mjs`;
  3. **free preview**: `node voice-cine.mjs <scene> --story <story> --dry`, then `node render.cjs stills 1,6,18,28 --story <story>` (no ElevenLabs credits);
  4. only when the shots look right, the voiced video: `node voice-cine.mjs <scene> --story <story>` (one ElevenLabs voice per character; `--from-dir` assembles clips made with the ElevenLabs connector), then `node render.cjs video --story <story> --audio voice.wav`.
- **Web app (`video-studio/`):** choosing *Animation styles / PS2 style* injects the catalog (archetypes, voices, animations, accessories) into the script generator, which returns the `cine` JSON directly. It is editable under the script table and validated/repaired by `video-studio/tools/ps2cine.mjs`. "Preview stills (free)" renders the shots with estimated timing. "Validate script & generate video" runs `voice-cine.mjs` + the PS2 render with no Claude build session (silent, estimated timing, if there is no ElevenLabs key).
- **New models:** drop `.fbx`/`.glb` in `assets/models/ps2/inbox/` and run `node ps2-ingest.mjs` (Blender headless converts FBX). `node mixamo-fetch.mjs` logs in once to Mixamo (visible window, profile saved in `.mixamo-profile/`; never ask for the password in chat).
- **Never in a video:** links/URLs, Instagram or `@handles`.

### Licences and git

- `.mixamo-profile/` and `assets/models/ps2/inbox/` are git-ignored. No `.glb` in the repo may exceed 50 MB (the current ones are far below).
- Mixamo characters and animations belong to Adobe (free to use in projects, **not** redistributable as standalone assets). The committed registry and actors are the CC0 KayKit ones; the Mixamo `.glb` files and the registry that points to them stay local unless the repository is private.
