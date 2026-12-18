// PAINTED SETS · a 2D card character (The Explorer, or any toon.ts outfit) living inside a painted 3D set.
// The character stays a FLAT card facing the lens (Ink and Explore rule): this file only adds what glues it to the set,
// ported from cartoon-shorts-kit (kit/light.ts contactShadow, kit/character/paint.ts applySiteLight, kit/character/motion.ts blinkAt):
//  · contact shadow: a soft bluish pool under the body + a tighter, darker one under the feet, on the floor (y ≈ 0.01),
//    pushed AWAY from the key light;
//  · site light: the card takes the colour of the key, the ambient and every lamp near it (falloff 1/(1+(d/reach)²)),
//    normalised so the face stays white (L* 96-99) and only the hue changes;
//  · micro-life: breathing (~3.6 s cycle) and a blink every 3-5 s, both pure functions of the frame, so nobody freezes.
//   const ex = new CardCharacter(root, { outfit: EXPLORER, seed: 7 });
//   every frame: ex.update(F, { at: [0, 0, 0], cam, site: { keyDir, key: "#ffe2b8", ambient: "#9fb3e0", lamps: [lamp.site] }, expr: "smile" });
import * as THREE from "three";
import { Actor, Pool } from "../videos/bridge_world/cast";
import { bodyFront, type Outfit, type Expr } from "../videos/bridge_world/toon";
import { NOINK } from "../videos/bridge_world/ink";
import { CHAR } from "../videos/bridge_world/shade";
import { contactShadow } from "./light";
import type { SiteLamp } from "./interior";
import { blinkTimes, blinkAt, breath } from "./motion";
export { blinkTimes, blinkAt, breath };

type T3 = [number, number, number];
export type Site = { /** towards the key light (normalised) */ keyDir: THREE.Vector3; key: string; ambient: string; lamps?: SiteLamp[];
  /** contact shadow colour and strength (coloured, never grey: warm interior #3f221b, day #4a293b, night #2c2d3e) */ shadow?: string; shadowK?: number };

/** colour the card takes at `pos` (applySiteLight): ambient + key + lamps, normalised to luminance 1 (only hue changes) */
export const siteTint = (pos: THREE.Vector3, s: Site, out = new THREE.Color()) => {
  out.set(s.ambient).multiplyScalar(0.55).add(new THREE.Color(s.key).multiplyScalar(0.6));
  for (const l of s.lamps ?? []) { const d = pos.distanceTo(new THREE.Vector3(...l.pos)); out.add(new THREE.Color(l.color).multiplyScalar((0.35 * l.strength) / (1 + (d / l.reach) ** 2))); }
  const lum = 0.2126 * out.r + 0.7152 * out.g + 0.0722 * out.b;
  return out.multiplyScalar(1 / Math.max(lum, 1e-3));
};

export class CardCharacter {
  readonly actor: Actor; readonly pool = new Pool(); readonly blinks: number[];
  private body: THREE.Mesh; private feet: THREE.Mesh;
  constructor(parent: THREE.Object3D, readonly o: { outfit: Outfit; seed?: number; frames?: number; res?: number }) {
    this.actor = new Actor(parent); this.actor.mesh.visible = true;
    this.blinks = blinkTimes(o.seed ?? 1, o.frames ?? 9000);
    this.body = contactShadow(parent, 0, 0.004, 0, 0.42, 0.24, 0.5); this.feet = contactShadow(parent, 0, 0.0045, 0, 0.24, 0.1, 0.7);
    for (const m of [this.body, this.feet]) { m.layers.set(NOINK); m.renderOrder = 0.5; }
    CHAR.uCharTint.value.set(1, 1, 1); // the site tint goes on the material colour instead (per character)
  }
  /** the card's soles sit at `at` (y = floor top); call after the camera is placed for this frame */
  update(F: number, o: { at: T3; cam: THREE.Camera; site: Site; expr?: Expr; look?: number; wave?: number }) {
    const { at, cam, site } = o, seed = this.o.seed ?? 1, m = this.actor.mesh;
    cam.layers.enable(NOINK); // cards live on the NOINK layer (bridge_world convention)
    // face to camera: the card only turns about the vertical axis
    m.position.set(...at); m.rotation.set(0, Math.atan2(cam.position.x - at[0], cam.position.z - at[2]), 0);
    m.scale.set(1 / Math.sqrt(breath(F, seed)), breath(F, seed), 1);
    // painted crescent and thick outline away from the key, as seen on screen
    const right = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 0), side = site.keyDir.dot(right) >= 0 ? 1 : -1;
    const light = side > 0 ? -Math.PI / 3 : (-2 * Math.PI) / 3, blink = blinkAt(F, this.blinks), res = this.o.res ?? 1.2;
    const expr = o.expr ?? "neutral", look = o.look ?? 0;
    this.actor.r = this.pool.req(`card|${expr}|${blink}|${side}|${look}|${o.wave ?? "-"}`, Math.round(600 * res), Math.round(1000 * res), res,
      (p) => bodyFront(p, this.o.outfit, { mode: "stand", expr, blink, light, look, seed, wave: o.wave }));
    this.pool.flush(); this.actor.bind();
    siteTint(m.position.clone().setY(at[1] + 1.4), site, this.actor.mat.color);
    // contact shadows: on the floor, pushed away from the key (its horizontal direction), stretched along it
    const away = new THREE.Vector2(-site.keyDir.x, -site.keyDir.z), len = away.length(), ang = Math.atan2(away.y, away.x);
    const col = new THREE.Color(site.shadow ?? "#3f221b");
    for (const [me, push, k] of [[this.body, 0.16, site.shadowK ?? 0.5], [this.feet, 0.05, (site.shadowK ?? 0.5) * 1.3]] as const) {
      const d = len > 1e-3 ? push / len : 0;
      me.position.set(at[0] + away.x * d, at[1] + 0.01, at[2] + away.y * d); me.rotation.set(-Math.PI / 2, 0, -ang);
      const mt = me.material as THREE.MeshBasicMaterial; mt.color.copy(col); mt.opacity = Math.min(0.9, k);
    }
  }
}
