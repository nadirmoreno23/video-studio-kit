// PAINTED SETS · micro-life of a 2D card, pure functions of the frame (ported from cartoon-shorts-kit kit/character/motion.ts).
// No three.js and no DOM here: checks.ts measures the same functions the render uses.
const rnd = (seed: number, k: number) => { const x = Math.sin(seed * 127.1 + k * 311.7) * 43758.5453; return x - Math.floor(x); };
/** blink starts every 3-5 s (90-150 f), deterministic per seed */
export const blinkTimes = (seed: number, frames: number) => { const t: number[] = []; for (let f = 20 + Math.floor(40 * rnd(seed, 1)), i = 2; f < frames; f += 90 + Math.floor(60 * rnd(seed, i++))) t.push(f); return t; };
/** 4 f blink (kit motion.ts blinkAt): 0 open … 1 shut */
export const blinkAt = (f: number, when: number[]) => { for (const w of when) { const d = f - w; if (d >= 0 && d < 4) return [0.5, 1, 1, 0.5][d]; } return 0; };
/** breathing: vertical stretch of the card about the soles (~1.2 %, 3.6 s cycle) */
export const breath = (f: number, seed = 0) => 1 + 0.012 * Math.sin((2 * Math.PI * f) / 108 + 6.28 * rnd(seed, 3));
