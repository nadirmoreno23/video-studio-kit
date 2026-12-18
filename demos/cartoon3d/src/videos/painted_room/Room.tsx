// PAINTED ROOM · reference scene for the painted-world engine: The Explorer (flat 2D card, toon.ts) inside a painted 3D study.
// Light (cartoon-shorts-kit look): a warm STRONG key through the window with a crisp shadow, a low blue fill, the HDRI sky
// (Poly Haven CC0, run `npm run fetch-assets`) as environment light and seen through the window, warm practical lamps,
// Neutral tone mapping. Camera and marks come from layout.ts, the same numbers checks.ts measures.
//   npx remotion still src/index.tsx PaintedRoom out/painted_room.png --frame=75 --scale=0.5 --gl=angle
import React, { useEffect, useMemo, useState } from "react";
import * as THREE from "three";
import { AbsoluteFill, continueRender, delayRender, staticFile, useCurrentFrame } from "remotion";
import { ThreeCanvas } from "@remotion/three";
import { useThree } from "@react-three/fiber";
import { palette, mountLight, setSky, paintedSky } from "../../painted/light";
import { texBase, texturesReady } from "../../painted/materials";
import { CardCharacter } from "../../painted/card";
import { EXPLORER } from "../bridge_world/toon";
import { buildRoom } from "./set";
import { roomCam, SUN_DIR, EXPLORER_AT, FRAMES, WIDTH, HEIGHT } from "./layout";

export const PAINTED_ROOM_FRAMES = FRAMES;
/** interior preset: warm key, blue fill, cool sky outside; contact shadows warm-dark (coloured, never grey) */
const LOOK = { key: "#ffd9a8", strength: 3.6, fill: 1.25, sky: "#9ec0ff", ground: "#d8b48a", env: 0.7, ambient: "#9fb3e0", shadow: "#3f221b", expo: 1.15 };

const Inner: React.FC = () => {
  const F = useCurrentFrame();
  const { camera, scene, gl, invalidate } = useThree(), cam = camera as THREE.PerspectiveCamera;
  const W = useMemo(() => {
    texBase(staticFile("tex/"));
    gl.toneMapping = THREE.NeutralToneMapping; gl.outputColorSpace = THREE.SRGBColorSpace;
    const PAL = palette("#f3ead8", "#56657a", "#c0453a");
    const L = mountLight(scene, gl, PAL, { sun: SUN_DIR, strength: LOOK.strength, fill: LOOK.fill, warm: LOOK.key, soft: 1.5, skyCol: LOOK.sky, groundCol: LOOK.ground });
    paintedSky(scene, PAL, L.sunDir, { halo: 0.6 }); // clean painted sky through the window (the HDRI stays the environment light)
    const room = buildRoom(scene);
    const chars = new THREE.Group(); scene.add(chars);
    const explorer = new CardCharacter(chars, { outfit: EXPLORER, seed: 7, frames: FRAMES });
    return { L, room, explorer };
  }, [scene, gl]);
  const [handle] = useState(() => delayRender("painted room: sky + textures"));
  useEffect(() => { (async () => {
    try { await setSky(scene, gl, staticFile("sky/kloppenheim_06_puresky_2k.hdr"), W.L.sunDir, { env: LOOK.env, bg: 1, blur: 0 }); await texturesReady(); }
    catch (e) { console.error("painted room: run `npm run fetch-assets` first", e); }
    invalidate(); requestAnimationFrame(() => continueRender(handle)); })(); }, [W, scene, gl, handle, invalidate]);

  gl.toneMappingExposure = LOOK.expo;
  const s = roomCam(F), tp = new THREE.Vector3(...s.target);
  cam.position.set(...s.pos); cam.fov = s.fov; cam.near = 0.05; cam.far = 1500;
  const fwd = tp.clone().sub(cam.position).normalize(); cam.up.set(0, 1, 0).applyAxisAngle(fwd, THREE.MathUtils.degToRad(s.roll));
  cam.lookAt(tp); cam.updateProjectionMatrix(); cam.updateMatrixWorld();
  W.L.fit(cam, 12, 3.2);
  W.explorer.update(F, { at: EXPLORER_AT, cam, expr: "smile", site: { keyDir: W.L.sunDir, key: LOOK.key, ambient: LOOK.ambient, lamps: W.room.lamps, shadow: LOOK.shadow, shadowK: 0.55 } });
  return null;
};

export const PaintedRoom: React.FC = () => (
  <AbsoluteFill style={{ backgroundColor: "#2a1a22" }}>
    <ThreeCanvas width={WIDTH} height={HEIGHT} shadows="percentage" gl={{ antialias: true, stencil: false, powerPreference: "high-performance" }} camera={{ fov: 78, near: 0.05, far: 1500 }}>
      <Inner />
    </ThreeCanvas>
    {/* very soft vignette (corner/centre ≈ 0.95) */}
    <AbsoluteFill style={{ background: "radial-gradient(ellipse 85% 75% at 50% 48%, rgba(0,0,0,0) 65%, rgba(40,20,10,0.18) 100%)", pointerEvents: "none" }} />
  </AbsoluteFill>
);
