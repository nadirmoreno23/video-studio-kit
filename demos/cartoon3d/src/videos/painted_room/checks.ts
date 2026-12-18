// PAINTED ROOM · CHECKS WITHOUT RENDERING (copy this file next to every new episode's layout.ts and change the marks).
//   npm run check:cartoon3d                       (this scene)
//   node scripts/check.mjs src/videos/<name>/checks.ts   (any episode)
// Exit 0 = all PASS, 1 = something FAILS. It only reports: fix the numbers in layout.ts and run it again.
import { checkCamera } from "../../checkers/camera_check";
import { checkContacts, plane, type P3 } from "../../checkers/contacts";
import { DEPTH } from "../../painted/depth";
import { roomCam, FRAMES, HEIGHT, RUG_TOP, EXPLORER_AT, CARD_R, CARD_H, PROPS, type Prop } from "./layout";
import { breath } from "../../painted/motion";

const cam = checkCamera({ frames: FRAMES, height: HEIGHT, shot: roomCam, cuts: [], limits: { maxCuts: 12 } });

// the card seen from above as an upright capsule; a prop as the capsule that wraps its footprint box
const explorer = { x: EXPLORER_AT[0], z: EXPLORER_AT[2], y0: 0, y1: CARD_H, r: CARD_R };
const boxAir = (p: Prop) => { // horizontal air from the card capsule to the prop box (exact for a box, not a capsule)
  const dx = Math.max(0, Math.abs(explorer.x - p.c[0]) - p.half[0]), dz = Math.max(0, Math.abs(explorer.z - p.c[1]) - p.half[1]);
  return Math.hypot(dx, dz) - explorer.r; };
const con = checkContacts({ frames: FRAMES,
  feet: [{ name: "Explorer soles on the rug", foot: (): P3 => [EXPLORER_AT[0], EXPLORER_AT[1], EXPLORER_AT[2]], ground: RUG_TOP }],
  touches: [{ name: "Explorer contact shadow 1 cm over the rug", point: (): P3 => [EXPLORER_AT[0], EXPLORER_AT[1] + 0.01, EXPLORER_AT[2]], surface: plane(RUG_TOP), maxGap: 0.012, maxBite: 0 }],
  clear: PROPS.map((p) => ({ name: `Explorer ↔ ${p.name}`, air: () => boxAir(p) })) });

// depth: every band (foreground / middle / background) dressed with ≥ 1 prop inside the frame, on the first and the last frame
const lines: string[] = []; let depthOk = true;
for (const F of [0, FRAMES]) {
  const c = roomCam(F), dx = c.target[0] - c.pos[0], dz = c.target[2] - c.pos[2], l = Math.hypot(dx, dz), fx = dx / l, fz = dz / l;
  const halfW = Math.tan(((c.fov / 2) * Math.PI) / 180) * (1080 / 1920);
  const seen = (p: Prop) => { const rx = p.c[0] - c.pos[0], rz = p.c[1] - c.pos[2], d = rx * fx + rz * fz, side = Math.abs(rx * -fz + rz * fx);
    return { d, inFrame: d > 0 && side - Math.max(...p.half) < halfW * d }; };
  const got = (["fg", "mid", "bg"] as const).map((b) => { const [a, z] = DEPTH[b];
    const n = PROPS.filter((p) => { const s = seen(p); return s.inFrame && s.d >= a && s.d < z; }).length; return { b, n }; });
  const ok = got.every((g) => g.n > 0); depthOk &&= ok;
  lines.push(`DEPTH f${F}: ${got.map((g) => `${g.b} ${g.n}`).join(" · ")} props in frame (each ≥ 1) → ${ok ? "PASS" : "FAIL"}`);
}
// the character is never frozen: breathing velocity on every frame (px of a 1920 frame, card ≈ 1.8 m filling ~45 %)
let still = 0; for (let F = 1; F <= FRAMES; F++) if (Math.abs(breath(F, 7) - breath(F - 1, 7)) * 0.45 * 1920 < 0.05) still++;
const lifeOk = still / FRAMES <= 0.08;
lines.push(`LIFE: card breathing below 0.05 px/f on ${still}/${FRAMES} frames (≤ 8 %) → ${lifeOk ? "PASS" : "FAIL"}`);

const pass = cam.pass && con.pass && depthOk && lifeOk;
console.log(["CAMERA", ...cam.lines, "", "CONTACTS", ...con.lines, "", "SET", ...lines, "", `RESULT: ${pass ? "PASS" : "FAIL"}`].join("\n"));
process.exit(pass ? 0 : 1);
