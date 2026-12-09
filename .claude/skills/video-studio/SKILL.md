---
name: video-studio
description: Make a video from an idea with every video tool installed in this build (animation styles, tvhead, animate, painted, kinetic, what-if, HyperFrames, Remotion, Blender clay/3D, motion-studio, lemo-opuscar…). Claude turns the idea into a script and a second-by-second scene table, opens the Video Studio UI where the user edits it and picks a style per scene (each tool has a 5-second example), then builds every scene with the chosen tool and stitches the final MP4 with free local music and, only if the user picks it, a Kokoro voice-over. Use for "/video-studio", "make a video about…", "turn this idea into a video", or when the user presses Build in the Video Studio UI.
---

# Video Studio

Paths: `BUILD` = the `AI Video generator` folder (this skill lives in `BUILD/.claude/skills/video-studio`). `VS` = `BUILD/video-studio`.
Everything is free and local: Claude (this session) writes and builds, the repos render, Kokoro speaks only when the user turns the voice-over on (it is off by default).

## 1. Open the studio
- Is the UI already up? `curl -s -o /dev/null -w "%{http_code}" http://localhost:4790/api/catalog`. If not, start it **in the background**: `node "$VS/vs.mjs" serve`.
- Read `$VS/catalog.json` once: every tool, its styles, status, speed and how to build with it (`build`), plus the example clip.

## 2. Idea → script → scenes (don't ask questions first)
From the user's idea, decide: title, format (default 9:16), length (for a Short, you decide it from the idea: the shortest length that delivers the premise and its payoff, usually 15–45 s, never over 180 s; the studio has no length setting), and write the **scenes** and the **visual bible**:
- **Short:** a new picture every 2–4 s, a hook in the first scene, physical action and reactions that escalate, an unexpected visual ending, adult sarcastic humour when it fits, any topic (not only science). The full director brief is `SHORT_DIRECTOR` in `video-studio/agent.mjs`; it applies when the studio writes the script.
- **bible** (Short and Long): one paragraph that fixes the characters (look, proportions, colours, signature props), the places, the light and palette, and the tone. Every scene is built from it. Keep it identical in every scene and every block.
- One scene = one picture. Fields: `n`, `start`, `end` (seconds, contiguous from 0), `tool` (`<toolId>/<styleId>` from the catalog), `visual` (what we see, concrete), `camera` (Short: framing, camera move, and how the scene cuts in), `narration` (≤ 2.4 words per second of the scene), `onscreen` (text burned in), `sound`, `notes` (empty: for the user). Long-Form scenes are 2–6 s; Short scenes 2–4 s.
- **Pick the tool per scene by what the picture needs** and keep one look unless the user wants a style change per beat (animation-styles is built for switching). Favour fast tools (tvhead, animation-styles 2D, HyperFrames, Remotion, kinetic) and warn in a note when a scene uses a slow one (Blender clay ≈ 6 min per second of video, lemo ≈ 30–60 min per film).
- Only tools in groups `makers` and `demo-only`; never `paid` ones.
Write it to a temp JSON `{ "title", "idea", "format", "voice": {"engine":"kokoro","voice":"none","on":false}, "music": "lofi", "scenes": [...] }`, then `node "$VS/vs.mjs" new <slug> <file>`.
Open it in the browser: `http://localhost:4790/?p=<slug>` (Windows: `start "" "<url>"`, macOS: `open "<url>"`; if the user has a preferred browser profile in their memory or CLAUDE.md, use that).
In chat: 3–5 lines (title, length, scenes, tools) and "edit anything in the studio, add notes, then press **Build**".

## 3. Wait for the user
Run `node "$VS/vs.mjs" wait <slug> --timeout 3600` **in the background**. When it returns:
- `event: "note"` → do what the notes ask (re-write scenes in the project file with `vs.mjs show` → edit → `vs.mjs new <slug> <file>` keeps the slug; keep the user's own edits), answer with `node vs.mjs reply <slug> "…"`, wait again.
- `event: "build"` → the project JSON in the output is the final word: the user's edits win over your first draft. Build it (section 4).

## 4. Build
For every scene, in order (report each with `node vs.mjs progress <slug> "scene N: …" --scene N`):
1. Make a clip of exactly `end - start` seconds in the scene's tool/style, at the project's format, **silent** (music, and a voice-over only if the user picked one in the studio, are added at the end). Put it in `VS/projects/<slug>/clips/scene-NN.mp4` and register it: `vs.mjs progress <slug> "scene N rendered" --scene N --clip clips/scene-NN.mp4`.
2. Use the tool's working setup in `BUILD/demos/…` (see `catalog.json` → `build`, and the notes below) as the template: copy it to `VS/projects/<slug>/work/<tool>-<n>/`, never edit the demo in place.
3. Check before moving on: `ffmpeg -i clip -vf "fps=2,scale=200:-2,tile=8x1" -frames:v 1 sheet.jpg`, then Read it. Does it show the scene's `visual`? Any blank frames, zoom flashes, cut-off subjects? Fix once.
Keep the subject identical across scenes (same character, colours) when it is the same story. The project's `bible` and, for brick, the style craft are in the build prompt: follow them in every scene.
A clip is reused on a rebuild only while its scene is unchanged (`sig` in the project): an edited scene is rebuilt, the rest is kept.
When all scenes are done: `node "$VS/tools/stitch.mjs" <slug> [--music lofi|ambient|upbeat|epic|none]` → `projects/<slug>/final.mp4`. The stitch mixes the clip's own audio, one sound effect per scene from its `sound` field (ElevenLabs sound generation, cached in `projects/<slug>/sfx/`), the narration if the user picked a voice, and the music under them. Do not add sound yourself: the stitch does it. Watch it as a contact sheet (1 frame per second) and fix real problems, then `node vs.mjs done <slug> final.mp4` and `vs.mjs reply` a 2-line summary (length, tools, anything you couldn't do). Tell the user to listen once: Claude can't hear the mix.

## Tool notes (learned on this PC: Windows, Intel GPU, user name with "Á")
- **animation-styles** (`demos/animation-styles`): one beat per scene in `story.json`; new subjects = new draw functions like `lib/fire.js` / `lib/fire3d.js`, used by every style. 3D looks ≈ 2–7 s/frame.
- **animation-styles brick (LEGO 3D)**: copy the template, then write the scene's subject in `styles/brick.js` with `lib/lego.js`: `brick(scene, {x,y,z,w,d,h,color})` for every brick (studs on top), and `minifig({torso, legs, hair, hat})` + `pose({armL, armR, legL, legR, turn})` for the characters (the same colours every scene, from the bible). Use one warm sun with shadows, the same camera framing per shot family, and the brick grid (rows staggered). Render stills and look: the minifigure must read at phone size. The render runs at 15 fps (stop-motion): build poses that snap, not smooth easing. Software rendering in Chrome needs `--no-sandbox` when running as root (`PUPPETEER_EXECUTABLE_PATH` to a wrapper script).
- **tvhead** (`studio/`): story.json in `studio/episodes/<slug>/`. Always top-level `"transition": "cut"`, `"flips": false`, scene `"cam": "still"`, cast `"enter": "none"` (the defaults read as zoom flashes). Standing props need `"y": 615`. Kokoro is the voice (patched in `studio/lib/voice.mjs`; re-apply `studio/tts/patch_voice.py` after tvhead's bootstrap). For a silent clip use `--offline` or mute it.
- **animate**: pieces in `demos/animate/pieces/<name>`; `node .claude/skills/animate/tools/build.mjs`, `still.mjs`, `export.mjs --share`.
- **painted**: `demos/painted` (copy, don't use its rsync scaffold); 16:9; 1–4 s/frame.
- **kinetic**: `demos/kinetic`; cue names in `reel/cues.js` must match `music/score.mjs`; 16:9.
- **what-if**: `demos/whatif/src/episodes/<slug>`; register in `episodes/index.ts`; Remotion render.
- **hyperframes**: `demos/hyperframes-fire` as template; always `export HYPERFRAMES_NO_TELEMETRY=1 DO_NOT_TRACK=1`; `npx hyperframes@0.9.33 check`, `snapshot --at`, `render --output`.
- **remotion / cartoon3d / motion-studio**: set `TEMP`/`TMP` to `BUILD/tmp-remotion` and `--gl=angle`. cartoon-3d only renders with `--props='{"post":{"off":true}}'` here. motion-studio needs `TVHEAD_STUDIO=BUILD/studio`; its styles cue animations on spoken words (`W(scene, line, word)`), so the script must contain those words.
- **Blender clay** (`demos/claymation/scenes`): use `plocal()` for parenting, even video sizes (406 not 405), 720×406 / 28 samples ≈ 30 s per frame.
- **lemo-opuscar**: `LEMO_OPUSCAR_HOME=BUILD/repos/lemomo-ai_lemo-opuscar`, follow its `AGENTS.md`; budget 30–60 min.
- Python with this user's path: espeak/Kokoro need ASCII paths (handled in `studio/tts/speak.py`).
- Disk C: is nearly full: clean `BUILD/tmp-remotion` after big Remotion renders.

## Short-Form (project `mode` is `"short"`)
- A Short, 9:16, whose length the script writer chose from the idea (`lengthReason` in the project says why). Scenes of 2–4 s. Builds use the same **blocks of 12 scenes** as Long-Form: a Short over 12 scenes is built in several Claude sessions, and each one starts from the last frame of the one before.
- `warnings` in the project (shown in the studio) list timing, pace, unknown tools and missing camera directions. Fix them in the scene table before building.

## Long-Form (project `mode` is `"long"`)
- An episode of the length the user picked (1–20 min, default 8; about 4 s per scene, so about 15 scenes per minute), 16:9 by default. The build runs in **blocks of 12 scenes**, one Claude session per block, in order. The server gives you the block's scene numbers and the **bible** (characters, look, palette, tone): repeat the bible exactly in every block.
- Before the first scene of a block, extract the last frame of the scene before it and look at it, so the look and the story carry on from there.
- Only the last block stitches and marks the project done. Lemo and story-video are not built in Long-Form.
- Clips (30–50 s, 9:16, subtitles) are cut afterwards from the finished episode by `tools/clips.mjs`; you do not build them.

## Rules
- The user's scene table is the contract: build what it says; if something can't be done with the chosen tool, say so in a note and use the closest tool rather than silently changing the story.
- Never copy a real film's characters, logos or footage; styles are looks, stories are the user's.
- Report honestly: what rendered, what was approximated, what failed.
