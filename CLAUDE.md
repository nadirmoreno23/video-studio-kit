# video-studio-kit

## Ink and Explore Brand Spec (cartoon3d)
Every video made in the `cartoon3d` style (skill `cartoon-3d-short`) is an episode of the channel **Ink and Explore**.

- **Single source of truth:** the section `## Ink and Explore Brand Spec` in `.claude/skills/cartoon-3d-short/SKILL.md`. Change the rules there, not here. Keep that heading text unchanged: `video-studio/agent.mjs` finds the section by it.
- **Injected automatically** by the Video Studio (`http://localhost:4790`): when the style starts with `cartoon3d`, `agent.mjs` adds the section to the script prompt (`writeScript`) and to the build prompt (`buildProject`). Restart the studio after editing `agent.mjs`. Changes to the spec text apply on the next script or build, with no restart.
- **Enforced in code** by `video-studio/tools/stitch.mjs` for `cartoon3d` projects:
  - the first 2 frames of every clip are dropped (they render dark);
  - the voice plays 12 % faster and starts at 0.00 s; lines run in sequence with at least 0.04 s between them, measured with ffprobe, so voice and captions never overlap;
  - `[opponent]` in a narration switches to the second voice and `[narrator]` switches back;
  - the video ends 0.1 s after the last word (holding the last frame when the picture is shorter), unless the last scene is silent;
  - the music bed sits at -18 dB, covers the whole video and drops out for 0.4-0.5 s in a pause before the payoff; "No music" in the studio turns it off;
  - sound effects sit at 0.35; captions are yellow and white capitals with 10 % side margins.
  - Other styles are unchanged.
- **Voices:** paste the ElevenLabs ids of the narrator and the opponent at the top of `video-studio/tools/brand.mjs`. No restart needed. `node video-studio/tools/brand.test.mjs` checks the audio and caption rules without spending credits.

### Summary
1. **The Explorer** is the default protagonist, unless the prompt explicitly names another historical figure as the lead.
   - Bean head with a thick black outline, expressive eyes and stick limbs.
   - Sand hat `#9C7A54` with a band `#4A3525` and a yellow pencil.
   - Ink-purple vest or hoodie `#5B2D8E` and a gold neckerchief `#F4C430`.
   - In a period costume or uniform he keeps the same face plus the hat or the purple/gold accent.
2. **Palette and safe zones.**
   - Top titles: white and `#FFD52E` with a thick black outline.
   - Badges, dates and counters: notebook labels or stamps in `#5B2D8E`.
   - Bubbles, badges and signs keep at least a 10 % side margin and never cover the top title.
3. **Script and audio.**
   - 35-45 s. Scene 1 lasts at most 1.2 s, scene 2 at most 1.8 s, the rest 1.5-3 s. 3.0-3.6 words per second.
   - Frame 0 already shows the disaster, with The Explorer (or his face) at 45-60 % of the frame height and nothing in front of him.
   - The Explorer wants one thing; a named opponent wants the opposite and says at least one line.
   - The voice-over never reads stage directions.
4. **Ending.** The Explorer survives the chaos and delivers a dry, ironic punchline in the last 4–5 s. The last shot repeats the composition of the first one, so the video loops.
5. **Painted worlds.** The measurable set rules are in rule 5 of the brand spec.

## Painted-world engine (`demos/cartoon3d`)
This engine was ported from `cartoon-shorts-kit` (MIT). It renders the painted 3D sets of every `cartoon3d` episode. The characters stay flat 2D cards.

- **`src/painted/`** holds the shared helpers.
  - **Ported from the kit:** `light.ts` (`mountLight`, `setSky`, `paintedSky`, `contactShadow`, `worldMat`; it uses `HDRLoader` because three is at 0.187), `ink.ts` (`inkOutline`), `materials.ts` (`roundedBox`, `pbrSet`), `builder.ts` (`Builder`) and `painted_wood.ts` (`paintedWood`, `paintedMetal`, `flatPaint`, `paintedStone`).
  - **New in this repo:** `interior.ts` (`plankFloor`, `tileFloor`, `plaster`, `lamp`, `worldSign`), `depth.ts` (the depth bands and the foreground limits), `motion.ts` (blink and breathing) and `card.ts` (`CardCharacter`).
  - **What `CardCharacter` does:** it draws a toon.ts card, such as `EXPLORER`, inside the set. It adds a contact shadow away from the key light and tints the card with the site light. The card breathes and blinks without a stop.
- **The Explorer in code:** the `EXPLORER` outfit lives in `src/videos/bridge_world/toon.ts`. It uses the `explorer` hat (sand, dark band, yellow pencil) and the `scarf` field for the gold neckerchief.
- **Reference scene:** `src/videos/painted_room/` (composition `PaintedRoom`, 1080x1920). Its files are `layout.ts` (numbers), `set.ts`, `Room.tsx` and `checks.ts`. Copy it to start a new episode.
- **CC0 assets:** run `npm run fetch-assets` once. It downloads `rough_linen` (1k) and the HDRI skies `kloppenheim_06_puresky`, `rogland_moonlit_night` and `spruit_sunrise` (2k) from Poly Haven into `public/tex/` and `public/sky/`. Both folders are git-ignored.
- **Commands** (run them in `demos/cartoon3d`):
  - `npm run typecheck`
  - `npm run check:cartoon3d`: camera, contacts, frame 0, depth and micro-life, with PASS/FAIL and numbers. It runs without rendering, and it must pass before any final render.
  - `npm run still:room`: one 540x960 test still.
- **Gotchas:**
  - A window patch lands where `SUN_DIR` (in `layout.ts`) sends it, often out of sight: aim it at the character and check it with an A/B still that has the key light off (`strength: 0`). Flat things on the floor (rugs, papers) go in a `Builder().done(false)` group: they need no shadow.
