# assets/audio/ps2: music beds and sound effects for PS2 cutscenes

`cine.audio` in a scene json (see `PS2-CINEMATICS.md`) names sounds from this folder; `render.cjs` mixes them under the dialogue
(`lib/ps2/ps2Audio.js`).

| Name | Kind | What it is |
|---|---|---|
| `beep` | sfx | datafono / phone beep (1 kHz, 0.2 s) |
| `cash` | sfx | two bright pings: money changing hands |
| `whoosh` | sfx | filtered pink-noise sweep: a cut, somebody rushing in |
| `impact` | sfx | 55 Hz thump + brown noise: shock, fall, punchline |
| `steps` | sfx | four footsteps, 0.43 s apart |
| `bgm_night` | bgm | 16 s loop: minor pad + slow pulse (night, city, heist) |
| `bgm_chill` | bgm | 16 s loop: A minor 7 pad (relaxed, comedy) |
| `bgm_tense` | bgm | 16 s loop: low drone with a semitone clash and a tremolo (danger) |

These files are **synthesised with ffmpeg** (sines and filtered noise: no samples, nothing to license), the first time a render needs one
that is missing, so you can delete any of them and the mixer recreates it. The beds are loops with whole-number frequencies over 16 s, so
they repeat without a click; the mixer plays them at -22 dB by default and fades them out over the last 2 s.

Your own sounds: drop `<name>.wav` (or `.mp3`, `.ogg`, `.m4a`, `.flac`) here and use `<name>` in `cine.audio`. Names starting with `bgm`
are treated as music beds by Video Studio's generator, the rest as effects. A name that cannot be found is skipped with a warning
(`[audio] sfx "x" not found ...`): the mixer never breaks a render.

Check without spending anything: `node render.cjs mix --story stories/<story>.json` writes `out/mix.wav` and prints what went in.
