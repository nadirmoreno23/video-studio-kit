// PAINTED SETS · interiors and streets, on top of the kit ported from cartoon-shorts-kit (painted_wood, builder, light, ink).
// Everything is painted by code (deterministic by seed): no photo dirt, clean flat colour with soft variation, dark seams.
//   floor:  plankFloor(8, 8, { base: "#b9824c" })  ·  tileFloor(8, 8, { a: "#d8cbb2", b: "#b9a98c", tile: 0.4 })  (street: tile ≈ 0.25, grey stone)
//   walls:  plaster({ base: "#e8d6b8", wainscot: "#7a4a2e" })  → material for Builder boxes (box projection, metres)
//   lamp:   const L = lamp(root, { at: [1, 0.78, -0.3], color: "#ffcf8a" })  → a VISIBLE bulb + shade + point light; pass L.site to the cards
//   depth:  see depth.ts (DEPTH bands that checks.ts measures: action and background in every shot, foreground only in wide shots).
import * as THREE from "three";
import { Builder } from "./builder";
import { paintedWood, flatPaint } from "./painted_wood";

type T3 = [number, number, number];
const rnd = (s: number) => () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
const hex = (c: THREE.Color) => `#${c.getHexString()}`;

/** box projection in metres for a canvas material (same trick as paintedWood): no UV work on Builder pieces */
const boxProject = (m: THREE.MeshStandardMaterial, metres: number, key: string) => {
  const U = { uScale: { value: 1 / metres } };
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = "uniform float uScale;\n" + sh.vertexShader.replace("#include <uv_vertex>", `#include <uv_vertex>
      { vec3 an = abs(normal); vec2 q = an.x > an.y && an.x > an.z ? position.zy : (an.y > an.z ? position.xz : position.xy);
        vMapUv = (mapTransform * vec3(q * uScale, 1.0)).xy; }`);
  };
  m.customProgramCacheKey = () => key;
  return m;
};
const canvasTex = (W: number, draw: (g: CanvasRenderingContext2D, R: () => number) => void, seed: number) => {
  const c = document.createElement("canvas"); c.width = c.height = W; const g = c.getContext("2d")!; draw(g, rnd(seed * 7919 + 1));
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; t.colorSpace = THREE.SRGBColorSpace; return t;
};

/** plank floor (painted wood) as one box whose TOP is at y = 0 */
export const plankFloor = (w: number, d: number, o: { base?: string; width?: number; seed?: number } = {}) => {
  const B = new Builder();
  B.box(w, 0.1, d, paintedWood({ base: o.base ?? "#b9824c", width: o.width ?? 0.18, metres: 2.4, len: 1.8, seed: o.seed ?? 11 }), 0, -0.05, 0, 0);
  return B.done();
};

/** tiles with grout lines (kitchen, bank hall, station; grey stone + tile 0.25 = street paving). TOP at y = 0 */
export const tileFloor = (w: number, d: number, o: { a: string; b?: string; tile?: number; grout?: string; seed?: number }) => {
  const tile = o.tile ?? 0.4, n = Math.max(2, Math.round(2.4 / tile)), M = n * tile, W = 1024, s = W / n;
  const A = new THREE.Color(o.a), Bc = new THREE.Color(o.b ?? o.a), G = o.grout ?? hex(A.clone().multiplyScalar(0.55));
  const map = canvasTex(W, (g, R) => {
    g.fillStyle = G; g.fillRect(0, 0, W, W);
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const base = ((i + j) % 2 ? Bc : A).clone(), hsl = { h: 0, s: 0, l: 0 }; base.getHSL(hsl);
      base.setHSL(hsl.h + (R() - 0.5) * 0.01, hsl.s, Math.min(0.95, hsl.l * (1 + (R() - 0.5) * 0.1)));
      const gw = Math.max(3, s * 0.05);
      g.fillStyle = hex(base); g.fillRect(i * s + gw / 2, j * s + gw / 2, s - gw, s - gw);
      g.fillStyle = "rgba(255,250,235,0.18)"; g.fillRect(i * s + gw / 2, j * s + gw / 2, s - gw, Math.max(2, s * 0.05)); // painted top light
    }
  }, o.seed ?? 5);
  const m = boxProject(new THREE.MeshStandardMaterial({ map, roughness: 0.62 }), M, "tilep");
  const B = new Builder(); B.box(w, 0.1, d, m, 0, -0.05, 0, 0); return B.done();
};

/** plastered wall: soft mottling, optional wainscot (dark wood band) and skirting; box projection in metres.
 *  Keep `base` a clean warm or cool tone: no purple or dirty pink on walls (SKILL rule). */
export const plaster = (o: { base: string; wainscot?: string; height?: number; seed?: number }) => {
  const W = 1024, M = 4, ppm = W / M, base = new THREE.Color(o.base);
  const map = canvasTex(W, (g, R) => {
    g.fillStyle = hex(base); g.fillRect(0, 0, W, W);
    for (let i = 0; i < 60; i++) { const x = R() * W, y = R() * W, r = W * (0.05 + 0.12 * R()), k = R() < 0.5 ? 0.94 : 1.05;
      const c = base.clone().multiplyScalar(k), gr = g.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, `rgba(${Math.round(Math.min(1, c.r) * 255)},${Math.round(Math.min(1, c.g) * 255)},${Math.round(Math.min(1, c.b) * 255)},0.12)`); gr.addColorStop(1, "rgba(0,0,0,0)");
      g.fillStyle = gr; g.fillRect(x - r, y - r, 2 * r, 2 * r); }
    if (o.wainscot) { // box projection maps world y to v; y = 0 lands on the canvas bottom
      const h = (o.height ?? 0.9) * ppm, top = W - h, wc = new THREE.Color(o.wainscot);
      g.fillStyle = hex(wc); g.fillRect(0, top, W, h);
      for (let x = 0; x < W; x += ppm * 0.5) { g.fillStyle = hex(wc.clone().multiplyScalar(0.55)); g.fillRect(x, top, 4, h); g.fillStyle = "rgba(255,235,205,0.16)"; g.fillRect(x + 4, top, 3, h); }
      g.fillStyle = hex(wc.clone().multiplyScalar(0.5)); g.fillRect(0, top - 8, W, 8); g.fillStyle = "rgba(255,235,205,0.3)"; g.fillRect(0, top - 12, W, 4);
      g.fillStyle = hex(wc.clone().multiplyScalar(0.45)); g.fillRect(0, W - 0.12 * ppm, W, 0.12 * ppm); // skirting
    }
  }, o.seed ?? 3);
  map.flipY = true;
  return boxProject(new THREE.MeshStandardMaterial({ map, roughness: 0.9 }), M, "plasterp");
};

export type SiteLamp = { pos: T3; color: string; strength: number; reach: number };
/** a lamp you can SEE: emissive bulb (blooms/reads as the source), a cloth shade, an optional pole or stand, and a point light.
 *  `site` goes to the 2D cards (card.ts siteTint) so a character next to it takes its colour. */
export const lamp = (parent: THREE.Object3D, o: { at: T3; color?: string; strength?: number; reach?: number; pole?: number; shade?: string }) => {
  const col = o.color ?? "#ffcf8a", [x, y, z] = o.at, B = new Builder(), shadeCol = o.shade ?? "#f1dcb0";
  const shade = new THREE.MeshStandardMaterial({ color: shadeCol, roughness: 0.85, emissive: new THREE.Color(col), emissiveIntensity: 0.55 });
  B.cyl(0.17, 0.2, shade, x, y + 0.1, z, [0, 0, 0], 20, 0.11);
  if (o.pole) { const brass = flatPaint("#6b5534", 0.5); B.cyl(0.015, o.pole, brass, x, y - o.pole / 2, z); B.cyl(0.13, 0.03, brass, x, y - o.pole + 0.015, z); }
  const g = B.done(false);
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.05, 12, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(col).multiplyScalar(2.2), toneMapped: true }));
  bulb.position.set(x, y + 0.02, z); g.add(bulb);
  const L = new THREE.PointLight(new THREE.Color(col), o.strength ?? 2.2, (o.reach ?? 2.5) * 3, 1.6); L.position.set(x, y + 0.05, z); g.add(L);
  parent.add(g);
  const site: SiteLamp = { pos: [x, y, z], color: col, strength: o.strength ?? 2.2, reach: o.reach ?? 2.5 };
  return { group: g, light: L, site };
};

/** a sign, label or paper that belongs to the world (text in 3D, never a floating overlay): emissive so light does not wash it out */
export const worldSign = (text: string, w: number, h: number, o: { bg?: string; fg?: string; font?: string } = {}) => {
  const c = document.createElement("canvas"); c.width = 512; c.height = Math.round((512 * h) / w); const g = c.getContext("2d")!;
  g.fillStyle = o.bg ?? "#f3e6c8"; g.fillRect(0, 0, c.width, c.height);
  g.strokeStyle = "#2a1a22"; g.lineWidth = 10; g.strokeRect(5, 5, c.width - 10, c.height - 10);
  g.fillStyle = o.fg ?? "#5B2D8E"; g.textAlign = "center"; g.textBaseline = "middle";
  let fs = c.height * 0.5; g.font = `900 ${fs}px ${o.font ?? "Arial Black, Arial, sans-serif"}`;
  while (g.measureText(text).width > c.width * 0.86 && fs > 8) { fs -= 2; g.font = `900 ${fs}px ${o.font ?? "Arial Black, Arial, sans-serif"}`; }
  g.fillText(text, c.width / 2, c.height / 2);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: t, roughness: 0.8, emissive: new THREE.Color("#ffffff"), emissiveMap: t, emissiveIntensity: 0.25 }));
  return m;
};
