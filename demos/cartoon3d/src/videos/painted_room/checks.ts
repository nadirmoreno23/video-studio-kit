// PAINTED ROOM · CHECKS WITHOUT RENDERING (copy this file next to every new episode's layout.ts and change the marks).
//   npm run check:cartoon3d                       (this scene)
//   node scripts/check.mjs src/videos/<name>/checks.ts   (any episode)
// Exit 0 = all PASS, 1 = something FAILS. It only reports: fix the numbers in layout.ts and run it again.
import { checkCamera } from "../../checkers/camera_check";
import { checkContacts, plane, type P3 } from "../../checkers/contacts";
import { DEPTH, FG } from "../../painted/depth";
import { roomCam, CUTS, FPS, FRAMES, WIDTH, HEIGHT, RUG_TOP, EXPLORER_AT, CARD_R, CARD_H, PROPS, type Prop, type V3 } from "./layout";
import { breath } from "../../painted/motion";

// holds are allowed (the card breathes and blinks): the camera moves in bursts. Up to 22 cuts per 40 s
const seconds = FRAMES / FPS;
const cam = checkCamera({ frames: FRAMES, height: HEIGHT, shot: roomCam, cuts: CUTS, limits: { maxCuts: Math.ceil((22 * seconds) / 40), maxStillPct: 100 } });

// the card seen from above as an upright capsule; a prop as the capsule that wraps its footprint box
const explorer = { x: EXPLORER_AT[0], z: EXPLORER_AT[2], y0: 0, y1: CARD_H, r: CARD_R };
const boxAir = (p: Prop) => { // horizontal air from the card capsule to the prop box (exact for a box, not a capsule)
  const dx = Math.max(0, Math.abs(explorer.x - p.c[0]) - p.half[0]), dz = Math.max(0, Math.abs(explorer.z - p.c[1]) - p.half[1]);
  return Math.hypot(dx, dz) - explorer.r; };
const con = checkContacts({ frames: FRAMES,
  feet: [{ name: "Explorer soles on the rug", foot: (): P3 => [EXPLORER_AT[0], EXPLORER_AT[1], EXPLORER_AT[2]], ground: RUG_TOP }],
  touches: [{ name: "Explorer contact shadow 1 cm over the rug", point: (): P3 => [EXPLORER_AT[0], EXPLORER_AT[1] + 0.01, EXPLORER_AT[2]], surface: plane(RUG_TOP), maxGap: 0.012, maxBite: 0 }],
  clear: PROPS.map((p) => ({ name: `Explorer ↔ ${p.name}`, air: () => boxAir(p) })) });

// what the lens sees: the box on screen (-1 … 1, clipped to the frame) of an upright box, and its distance along the view.
// Corners behind the lens are pulled in front of it, so a prop that wraps the camera counts as huge.
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const mix = (a: V3, k: number, b: V3, q: number): V3 => [a[0] * k + b[0] * q, a[1] * k + b[1] * q, a[2] * k + b[2] * q], unit = (a: V3) => mix(a, 1 / Math.hypot(...a), a, 0);
const clip = (x: number) => Math.min(1, Math.max(-1, x));
type Seen = { d: number; x0: number; x1: number; y0: number; y1: number; area: number };
const see = (F: number, c: [number, number], half: [number, number], y0: number, y1: number): Seen => {
  const k = roomCam(F), f = unit(sub(k.target, k.pos)), r0 = unit(cross(f, [0, 1, 0])), u0 = cross(r0, f), a = (k.roll * Math.PI) / 180, t = Math.tan((k.fov * Math.PI) / 360);
  const r = mix(r0, Math.cos(a), u0, -Math.sin(a)), u = mix(u0, Math.cos(a), r0, Math.sin(a)), X: number[] = [], Y: number[] = [], Z: number[] = [];
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) for (const y of [y0, y1]) { const v = sub([c[0] + sx * half[0], y, c[1] + sz * half[1]], k.pos), z = Math.max(0.05, dot(v, f));
    Z.push(dot(v, f)); X.push(clip(dot(v, r) / (z * t * (WIDTH / HEIGHT)))); Y.push(clip(dot(v, u) / (z * t))); }
  const b = { x0: Math.min(...X), x1: Math.max(...X), y0: Math.min(...Y), y1: Math.max(...Y) }, d = dot(sub([c[0], (y0 + y1) / 2, c[1]], k.pos), f);
  return { d, ...b, area: Math.max(...Z) <= 0 ? 0 : ((b.x1 - b.x0) * (b.y1 - b.y0)) / 4 }; };
const prop = (F: number, p: Prop) => see(F, p.c, p.half, 0, p.h);
const card = (F: number, from = 0) => see(F, [EXPLORER_AT[0], EXPLORER_AT[2]], [CARD_R, 0], EXPLORER_AT[1] + from * CARD_H, EXPLORER_AT[1] + CARD_H);
const tall = (s: Seen) => (s.y1 - s.y0) / 2; // share of the frame height
const covers = (a: Seen, b: Seen) => a.area > 0 && a.d < b.d && Math.min(a.x1, b.x1) > Math.max(a.x0, b.x0) && Math.min(a.y1, b.y1) > Math.max(a.y0, b.y0);
const pct = (x: number) => `${(100 * x).toFixed(0)} %`;

const lines: string[] = []; let depthOk = true;
const say = (s: string, ok: boolean) => { lines.push(`${s} → ${ok ? "PASS" : "FAIL"}`); depthOk &&= ok; };

// frame 0: The Explorer (or his face, the top 2/7 of the card) fills 45-60 % of the height and nothing stands in front of him
const body = card(0), face = card(0, 5 / 7), front = PROPS.filter((p) => covers(prop(0, p), body)), fills = (s: Seen) => tall(s) >= 0.45 && tall(s) <= 0.6;
say(`FRAME 0: Explorer ${pct(tall(body))} of the height, face ${pct(tall(face))} (one of them 45-60 %) · in front of him: ${front.map((p) => p.name).join(", ") || "nothing"}`, (fills(body) || fills(face)) && !front.length);

// every shot, on its first and last frame: the action (the character or a middle prop) and the background are dressed;
// foreground props only under the FG limits
const starts = [0, ...CUTS], shots = starts.map((a, i) => [a, (starts[i + 1] ?? FRAMES) - 1]); let wide = 0, withFg = 0;
shots.forEach((fs, i) => { const isWide = fs.every((F) => tall(card(F)) < FG.wide); if (isWide) wide++; let fgShot = false;
  for (const F of fs) { const me = card(F), seen = PROPS.map((p) => prop(F, p)).filter((s) => s.area > 0), n = (a: number, z: number) => seen.filter((s) => s.d >= a && s.d < z).length;
    const action = n(...DEPTH.mid) + (me.area > 0 ? 1 : 0), bg = n(...DEPTH.bg), fg = seen.filter((s) => s.d < DEPTH.fg[1]), area = fg.reduce((x, s) => x + s.area, 0);
    fgShot ||= fg.length > 0;
    say(`DEPTH shot ${i + 1} f${F}: action ${action} · bg ${bg} (each ≥ 1) · fg ${fg.length}${fg.length ? ` in a ${isWide ? "wide" : "CLOSE"} shot, ${pct(area)} of the frame (< ${pct(FG.cover)}), over the character: ${fg.some((s) => covers(s, me)) ? "YES" : "no"}` : ""}`,
      action > 0 && bg > 0 && (!fg.length || (isWide && area < FG.cover && !fg.some((s) => covers(s, me))))); }
  if (fgShot) withFg++; });
say(`FOREGROUND: in ${withFg} of ${shots.length} shots (at most 1 in 4)`, withFg <= shots.length * FG.shots);
say(`WIDE SHOTS: ${wide} (at most 3 per Short, Explorer under ${pct(FG.wide)} of the height)`, wide <= 3);
if (seconds >= 30) say(`CUTS: ${((CUTS.length * 40) / seconds).toFixed(1)} per 40 s (15-22)`, CUTS.length * 40 >= 15 * seconds && CUTS.length * 40 <= 22 * seconds);

// the character is never frozen: breathing velocity on every frame (px of a 1920 frame, card ≈ 1.8 m filling ~45 %)
let still = 0; for (let F = 1; F <= FRAMES; F++) if (Math.abs(breath(F, 7) - breath(F - 1, 7)) * 0.45 * 1920 < 0.05) still++;
const lifeOk = still / FRAMES <= 0.08;
lines.push(`LIFE: card breathing below 0.05 px/f on ${still}/${FRAMES} frames (≤ 8 %) → ${lifeOk ? "PASS" : "FAIL"}`);

const pass = cam.pass && con.pass && depthOk && lifeOk;
console.log(["CAMERA", ...cam.lines, "", "CONTACTS", ...con.lines, "", "SET", ...lines, "", `RESULT: ${pass ? "PASS" : "FAIL"}`].join("\n"));
process.exit(pass ? 0 : 1);
