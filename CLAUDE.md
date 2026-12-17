# video-studio-kit

## Ink and Explore Brand Spec (cartoon3d)
Every video made in the `cartoon3d` style (skill `cartoon-3d-short`) is an episode of the channel **Ink and Explore**.

- **Single source of truth:** the section `## Ink and Explore Brand Spec` in `.claude/skills/cartoon-3d-short/SKILL.md`. Change the rules there, not here. Keep that heading text unchanged: `video-studio/agent.mjs` finds the section by it.
- **Injected automatically** by the Video Studio (`http://localhost:4790`): when the style starts with `cartoon3d`, `agent.mjs` adds the section to the script prompt (`writeScript`) and to the build prompt (`buildProject`). Restart the studio after editing `agent.mjs`. Changes to the spec text apply on the next script or build, with no restart.
- **Enforced in code** by `video-studio/tools/stitch.mjs` for `cartoon3d` projects:
  - voice lines play in sequence with 0.15 s gaps, measured with ffprobe, so voice and captions never overlap;
  - a 0.8 s tail follows the last word, holding the last frame when the picture is shorter;
  - the music bed sits at -18 dB and covers the whole video;
  - captions keep 10 % side margins.
  - Other styles are unchanged.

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
   - The voice-over never reads stage directions.
   - Lines run in sequence: 0.15 s gaps, no overlaps, a 0.8 s tail.
   - The music bed plays at -18 dB from 0:00 to the last frame, together with the SFX.
4. **Ending.** The Explorer survives the chaos and delivers a dry, ironic punchline in the last 4–5 s.
