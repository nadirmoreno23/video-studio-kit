// PAINTED ROOM · every number of the set, the marks and the camera. The scene (Room.tsx / set.ts) and the checker (checks.ts)
// read the SAME numbers, so what PASSes is what renders. Pure data + pure functions of the frame: no three.js, no DOM.
// Units: metres, floor top at y = 0. The window is on the back wall (z = BACK), the camera looks towards -z.
export type V3 = [number, number, number];
export const FPS = 30, FRAMES = 150, WIDTH = 1080, HEIGHT = 1920;

export const ROOM = { x0: -3, x1: 3, back: -2.6, front: 5.5, h: 3.0 };
export const WINDOW = { x0: -2.2, x1: -0.6, y0: 0.95, y1: 2.35 };
/** towards the sun, through the window (from behind-left): lands a warm patch on the floor around the Explorer */
export const SUN_DIR: V3 = [-0.3, 0.4, -0.86];

/** top of the rug under the Explorer (three stacked layers); his soles stand on it */
export const RUG_TOP = 0.018;
/** The Explorer's soles */
export const EXPLORER_AT: V3 = [-0.15, RUG_TOP, 0.15];
/** a character seen from above for the clearance checks (m) */
export const CARD_R = 0.3, CARD_H = 1.85;

/** footprints of the props (axis-aligned boxes: centre x/z, half sizes, height). layer = depth band it dresses */
export type Prop = { name: string; c: [number, number]; half: [number, number]; h: number; layer: "fg" | "mid" | "bg" };
export const PROPS: Prop[] = [
  { name: "side table + lamp", c: [0.95, -0.25], half: [0.28, 0.28], h: 0.7, layer: "mid" },
  { name: "trunk", c: [-1.25, -0.55], half: [0.45, 0.28], h: 0.5, layer: "mid" },
  { name: "plant pot", c: [0.45, -2.1], half: [0.2, 0.2], h: 0.9, layer: "bg" },
  { name: "bookshelf", c: [1.6, -2.4], half: [0.75, 0.18], h: 2.2, layer: "bg" },
  { name: "floor lamp", c: [2.55, -2.2], half: [0.15, 0.15], h: 1.6, layer: "bg" },
];
export const TABLE_LAMP: V3 = [0.95, 0.88, -0.25];
export const FLOOR_LAMP: V3 = [2.55, 1.62, -2.2];

/** first frame of every shot after the first one (none here: a single shot). checks.ts reads the shots from it */
export const CUTS: number[] = [];
/** 0 → 1 in n frames from frame `at`, fast first and soft at the end: the camera holds, then moves with the action */
export const burst = (F: number, at: number, n = 9) => 1 - (1 - Math.min(1, Math.max(0, (F - at) / n))) ** 3;
/** camera = pure function of the frame. Frame 0: The Explorer fills 45-60 % of the height with nothing in front of him.
 *  The shot holds and moves in two bursts: a push in (f45) and a side step (f100). */
export const roomCam = (F: number): { pos: V3; target: V3; fov: number; roll: number } => {
  const push = burst(F, 45), side = burst(F, 100);
  return { pos: [0.35 - 0.3 * side, 1.2, 3.2 - 0.3 * push], target: [-0.1, 1.0, 0], fov: 60, roll: -1.5 + push };
};
