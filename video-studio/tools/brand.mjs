// Ink and Explore (cartoon3d) audio rules used by stitch.mjs. Check them with: node tools/brand.test.mjs
// PASTE THE TWO ELEVENLABS VOICE IDS HERE (elevenlabs.io → Voices → ⋮ → Copy voice ID).
//   narrator: replaces Adam; any other voice picked in the studio still wins. Empty = the voice picked in the studio.
//   opponent: says the lines after an [opponent] tag. Empty = same voice as the narrator, with a warning.
export const VOICES = { narrator: '', opponent: '' };

// eleven_v4 ignores voice_settings.speed, so the voice is sped up with ffmpeg
export const TEMPO = 1.12;

// "He grabs the oar. [opponent] Rent first! [narrator] He runs." → one { who, text } per voice, in order
export function voiceParts(narration) {
  let who = 'narrator';
  return narration.split(/\[(narrator|opponent)\]/i).flatMap((t, i) => {
    if (i % 2) { who = t.toLowerCase(); return []; }
    return t.trim() ? [{ who, text: t.trim() }] : [];
  });
}

// The silence before the payoff = the last pause of 0.4 s or more between voice lines, in the second half of the video.
// Returns [from, to] for the music cut (0.4-0.5 s, ending when the payoff line starts), or null when there is no pause.
export function musicCut(lines, total) {
  for (let i = lines.length - 1; i > 0 && lines[i].at > total / 2; i--) {
    const gap = lines[i].at - lines[i - 1].end;
    if (gap >= 0.4) return [lines[i].at - Math.min(0.5, gap), lines[i].at];
  }
  return null;
}
