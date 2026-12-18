// PAINTED ROOM · the set: an explorer's warm study. Built once from layout.ts numbers with the painted kit
// (Builder + paintedWood + plaster + tileFloor + lamps + ink outlines). Three depth bands: armchair and plant in front,
// the Explorer with a side table, lamp and trunk in the middle, window, bookshelf, map and floor lamp behind.
import * as THREE from "three";
import { Builder } from "../../painted/builder";
import { paintedWood, paintedMetal, flatPaint } from "../../painted/painted_wood";
import { plankFloor, plaster, lamp, worldSign } from "../../painted/interior";
import { pbrSet } from "../../painted/materials";
import { inkOutline, INK } from "../../painted/ink";
import { ROOM, WINDOW, PROPS, TABLE_LAMP, FLOOR_LAMP, RUG_TOP } from "./layout";

const P = (name: string) => PROPS.find((p) => p.name.startsWith(name))!;

export const buildRoom = (scene: THREE.Scene) => {
  const root = new THREE.Group(); scene.add(root);
  const { x0, x1, back, front, h } = ROOM, W = x1 - x0, D = front - back, cx = (x0 + x1) / 2, cz = (back + front) / 2;
  const B = new Builder();
  const wall = plaster({ base: "#ead7b4", wainscot: "#7a4a2e", height: 0.95 });
  const ceil = flatPaint("#f1e4cc", 0.95);
  const oak = paintedWood({ base: "#8a5a34", width: 0.12, metres: 1.2, seed: 21 });
  const honey = paintedWood({ base: "#c58e55", width: 0.1, metres: 1.2, seed: 22 });
  const trim = flatPaint("#f4ead6", 0.6);
  const t = 0.12;
  // walls (back wall with the window opening), ceiling with beams
  const { x0: wx0, x1: wx1, y0: wy0, y1: wy1 } = WINDOW;
  B.box(wx0 - x0, h, t, wall, (x0 + wx0) / 2, h / 2, back, 0);
  B.box(x1 - wx1, h, t, wall, (wx1 + x1) / 2, h / 2, back, 0);
  B.box(wx1 - wx0, wy0, t, wall, (wx0 + wx1) / 2, wy0 / 2, back, 0);
  B.box(wx1 - wx0, h - wy1, t, wall, (wx0 + wx1) / 2, (h + wy1) / 2, back, 0);
  B.box(t, h, D, wall, x0, h / 2, cz, 0); B.box(t, h, D, wall, x1, h / 2, cz, 0);
  B.box(W, t, D, ceil, cx, h + t / 2, cz, 0);
  for (let z = back + 0.6; z < front; z += 1.3) B.box(W, 0.18, 0.16, oak, cx, h - 0.09, z, 0.01);
  // window: frame, mullions and sill
  const wcx = (wx0 + wx1) / 2, wcy = (wy0 + wy1) / 2;
  B.box(wx1 - wx0 + 0.16, 0.08, 0.2, trim, wcx, wy0 - 0.04, back + 0.05, 0.01);
  B.box(wx1 - wx0 + 0.1, 0.07, 0.1, trim, wcx, wy1 + 0.035, back, 0.01);
  for (const x of [wx0, wx1]) B.box(0.07, wy1 - wy0, 0.1, trim, x, wcy, back, 0.01);
  B.box(0.04, wy1 - wy0, 0.06, trim, wcx, wcy, back, 0); B.box(wx1 - wx0, 0.04, 0.06, trim, wcx, wcy, back, 0);
  // curtains (linen weave, Poly Haven CC0) either side of the window
  const linen = pbrSet("rough_linen"), curtain = new THREE.MeshStandardMaterial({ color: "#d4523f", normalMap: linen.nor, roughnessMap: linen.rough, roughness: 1 });
  for (const s of [-1, 1]) for (let i = 0; i < 4; i++) B.cyl(0.06, wy1 - wy0 + 0.5, curtain, (s < 0 ? wx0 - 0.12 : wx1 + 0.12) + s * i * 0.07, wcy - 0.1, back + 0.14, [0, 0, 0], 10);
  // rug under the Explorer (linen, striped by two layers)
  const rug = new THREE.MeshStandardMaterial({ color: "#3f8fb5", normalMap: linen.nor, roughness: 1 }), rugB = new THREE.MeshStandardMaterial({ color: "#f0c35a", normalMap: linen.nor, roughness: 1 });
  // flat things lying on the floor need no shadow of their own
  const flat = new Builder(); flat.box(2.4, 0.012, 1.7, rug, -0.1, 0.006, 0.1, 0); flat.box(2.0, 0.014, 1.3, rugB, -0.1, 0.008, 0.1, 0); flat.box(1.8, 0.016, 1.1, rug, -0.1, RUG_TOP - 0.008, 0.1, 0);
  root.add(flat.done(false));

  // ---- middle: side table + lamp, trunk ----
  const st = P("side table");
  B.box(st.half[0] * 2, 0.05, st.half[1] * 2, honey, st.c[0], st.h - 0.025, st.c[1], 0.015);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) B.box(0.05, st.h - 0.05, 0.05, oak, st.c[0] + sx * (st.half[0] - 0.05), (st.h - 0.05) / 2, st.c[1] + sz * (st.half[1] - 0.05), 0.01);
  B.box(0.16, 0.04, 0.22, flatPaint("#2f5d8a"), st.c[0] - 0.08, st.h + 0.02, st.c[1] + 0.12, 0.005); // books on the table
  B.box(0.15, 0.035, 0.2, flatPaint("#c0453a"), st.c[0] - 0.08, st.h + 0.058, st.c[1] + 0.11, 0.005, [0, 0.2, 0]);
  B.cyl(0.06, 0.12, flatPaint("#e7d2a6", 0.5), TABLE_LAMP[0], st.h + 0.06, TABLE_LAMP[2], [0, 0, 0], 16, 0.04); // lamp base
  B.cyl(0.012, TABLE_LAMP[1] - st.h - 0.12, paintedMetal("#6b5534"), TABLE_LAMP[0], (TABLE_LAMP[1] + st.h + 0.12) / 2, TABLE_LAMP[2]);
  const tr = P("trunk"), leather = flatPaint("#6e3b22", 0.75), brass = paintedMetal("#c99a3a", { rough: 0.35, metal: 0.3 });
  B.box(tr.half[0] * 2, tr.h - 0.08, tr.half[1] * 2, leather, tr.c[0], (tr.h - 0.08) / 2, tr.c[1], 0.03);
  B.box(tr.half[0] * 2 + 0.02, 0.1, tr.half[1] * 2 + 0.02, honey, tr.c[0], tr.h - 0.05, tr.c[1], 0.04);
  for (const sx of [-0.6, 0.6]) B.box(0.05, tr.h + 0.01, tr.half[1] * 2 + 0.03, brass, tr.c[0] + sx * tr.half[0], tr.h / 2, tr.c[1], 0.01);
  B.ball(0.14, flatPaint("#3c8f6a", 0.6), tr.c[0] + 0.15, tr.h + 0.14, tr.c[1]); // a globe on the trunk
  B.cyl(0.015, 0.1, brass, tr.c[0] + 0.15, tr.h + 0.02, tr.c[1]);

  // ---- foreground: armchair (cut by the frame) and a plant ----
  const ac = P("armchair"), velvet = new THREE.MeshStandardMaterial({ color: "#3aa07e", normalMap: linen.nor, roughness: 1 });
  B.box(ac.half[0] * 2, 0.42, ac.half[1] * 2, velvet, ac.c[0], 0.3, ac.c[1], 0.08);
  B.box(ac.half[0] * 2, 0.6, 0.16, velvet, ac.c[0], 0.65, ac.c[1] + ac.half[1] - 0.08, 0.07);
  for (const s of [-1, 1]) B.box(0.14, 0.3, ac.half[1] * 2, velvet, ac.c[0] + s * (ac.half[0] - 0.07), 0.58, ac.c[1], 0.06);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) B.cyl(0.03, 0.1, oak, ac.c[0] + sx * (ac.half[0] - 0.06), 0.05, ac.c[1] + sz * (ac.half[1] - 0.06), [0, 0, 0], 8, 0.02);
  const pl = P("plant pot"), terracotta = flatPaint("#c8673e", 0.8), leaf = flatPaint("#3f8f43", 0.7), leafB = flatPaint("#5fae4b", 0.7);
  B.cyl(pl.half[0], 0.36, terracotta, pl.c[0], 0.18, pl.c[1], [0, 0, 0], 18, pl.half[0] * 1.2);
  for (let i = 0; i < 9; i++) { const a = i * 2.4, r = 0.16 + 0.05 * (i % 3);
    B.ball(0.1, i % 2 ? leaf : leafB, pl.c[0] + r * Math.cos(a), 0.45 + 0.05 * i, pl.c[1] + r * Math.sin(a), [1.6, 0.35, 0.8]); }

  // ---- background: bookshelf, floor lamp, a framed map ----
  const bs = P("bookshelf");
  B.box(bs.half[0] * 2, bs.h, 0.05, oak, bs.c[0], bs.h / 2, bs.c[1] - bs.half[1] + 0.025, 0);
  for (const s of [-1, 1]) B.box(0.05, bs.h, bs.half[1] * 2, oak, bs.c[0] + s * (bs.half[0] - 0.025), bs.h / 2, bs.c[1], 0.01);
  const spines = ["#c0453a", "#2f5d8a", "#e0b24a", "#3c8f6a", "#5B2D8E", "#d97a3a", "#f1e4cc"];
  for (let r = 0; r < 5; r++) { const y = 0.05 + r * 0.44; B.box(bs.half[0] * 2, 0.04, bs.half[1] * 2, honey, bs.c[0], y, bs.c[1], 0.01);
    let x = bs.c[0] - bs.half[0] + 0.08; for (let i = 0; x < bs.c[0] + bs.half[0] - 0.12; i++) { const w = 0.04 + 0.025 * ((i * 7 + r * 3) % 3), hb = 0.26 + 0.04 * ((i + r) % 4);
      B.box(w, hb, 0.22, flatPaint(spines[(i * 3 + r) % spines.length], 0.65), x + w / 2, y + 0.02 + hb / 2, bs.c[1], 0.004, [0, 0, (i + r) % 5 === 0 ? 0.12 : 0]); x += w + 0.008; } }
  B.box(0.03, 0.6, 0.85, oak, x0 + 0.075, 1.75, -1.2, 0.01); // map frame on the left wall
  root.add(B.done());
  const map = worldSign("MAPS & MYSTERIES", 0.76, 0.5, { bg: "#efdcae", fg: "#5B2D8E" }); // text that belongs to the world
  map.position.set(x0 + 0.1, 1.75, -1.2); map.rotation.y = Math.PI / 2; root.add(map);
  root.add(plankFloor(W, D, { base: "#b9824c" }).translateX(cx).translateZ(cz));

  // ink outlines on the whole set (not on the cards, not on bulbs/signs: basic and emissive-mapped are skipped by type)
  INK.color.set("#2a1a22");
  inkOutline(root, { width: 0.012, min: 1.2, max: 3.2 });

  // lamps you can SEE (warm practicals)
  const tl = lamp(root, { at: TABLE_LAMP, color: "#ffcf8a", strength: 2.4, reach: 2.2 });
  const fl = lamp(root, { at: FLOOR_LAMP, color: "#ffc27a", strength: 2.0, reach: 2.6, pole: FLOOR_LAMP[1], shade: "#e9cf9a" });
  return { root, lamps: [tl.site, fl.site] };
};
