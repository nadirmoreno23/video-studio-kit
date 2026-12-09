// LEGO parts for the brick style: bricks with studs, and minifigures built the same way every time,
// so one character looks identical in every scene. Same units as styles/brick.js (one stud pitch = U).
//   import { brick, minifig, plastic } from '../lib/lego.js'
//   brick(scene, { x, y, z, w: 4, d: 2, h: 3, color: 0xd0202a })     a 4x2 brick, 3 plates tall, at x,y,z (lower corner)
//   const m = minifig({ torso: 0xc62828, legs: 0x1e4fa3, hair: 0x222222 }); scene.add(m.group); m.group.position.set(0, 0, 2)
//   m.pose({ armR: -1.2, legL: 0.3 })                                 angles in radians; arms hang down at 0
import * as THREE from 'three'
export const U = 0.8, PLATE = 0.32

const geo = {}
const boxG = () => (geo.box ??= new THREE.BoxGeometry(1, 1, 1))
const cylG = () => (geo.cyl ??= new THREE.CylinderGeometry(1, 1, 1, 18))
const studG = () => (geo.stud ??= new THREE.CylinderGeometry(0.24 * U, 0.24 * U, 0.17, 16))

// plastic: satin, not glossy and not matte (see the craft notes in video-studio/agent.mjs)
const mats = {}
export const plastic = (c, extra = {}) => {
  const key = c + JSON.stringify(extra)
  return (mats[key] ??= new THREE.MeshStandardMaterial({ color: c, roughness: 0.32, metalness: 0, ...extra }))
}
const shadowed = (m) => { m.castShadow = true; m.receiveShadow = true; return m }

// One brick: w x d studs, h plates tall. x, z = lower corner, y = bottom. Studs on top unless studs: false.
export function brick(parent, { x = 0, y = 0, z = 0, w = 2, d = 2, h = 3, color = 0xd0202a, studs = true } = {}) {
  const g = new THREE.Group()
  g.position.set(x + (w * U) / 2, y + (h * PLATE) / 2, z + (d * U) / 2)
  const body = shadowed(new THREE.Mesh(boxG(), plastic(color)))
  body.scale.set(w * U - 0.02, h * PLATE - 0.015, d * U - 0.02)
  g.add(body)
  if (studs) for (let a = 0; a < w; a++) for (let b = 0; b < d; b++) {
    const s = shadowed(new THREE.Mesh(studG(), plastic(color)))
    s.position.set((a + 0.5) * U - (w * U) / 2, (h * PLATE) / 2 + 0.085, (b + 0.5) * U - (d * U) / 2)
    g.add(s)
  }
  parent.add(g)
  return g
}

// A minifigure, about 2.3 units tall, feet on y = 0, facing +z. Limbs hang from pivots so poses rotate them.
// Colours: torso (shirt), arms (default torso colour), legs, hair (null for none), hat (null or colour), head and hands (yellow).
export function minifig({ torso = 0xc62828, arms = null, legs = 0x1e4fa3, head = 0xffd21f, hands = 0xffd21f, hair = null, hat = null, face = true } = {}) {
  const root = new THREE.Group(), parts = {}
  const box = (w, h, d, c) => { const m = shadowed(new THREE.Mesh(boxG(), plastic(c))); m.scale.set(w, h, d); return m }
  const cyl = (r, h, c) => { const m = shadowed(new THREE.Mesh(cylG(), plastic(c))); m.scale.set(r, h, r); return m }

  // legs: hip pivots at y 0.62, 0.6 tall
  for (const [name, sx] of [['legL', -0.2], ['legR', 0.2]]) {
    const pv = new THREE.Group(); pv.position.set(sx, 0.62, 0)
    const leg = box(0.34, 0.6, 0.34, legs); leg.position.y = -0.3
    pv.add(leg); root.add(pv); parts[name] = pv
  }
  // torso: 0.8 wide, 0.8 tall, 0.4 deep, from the hips up
  const body = box(0.8, 0.8, 0.4, torso); body.position.y = 1.02; root.add(body)
  // arms: shoulder pivots at y 1.36; sleeve 0.6 long, a round hand under it
  for (const [name, sx] of [['armL', -0.56], ['armR', 0.56]]) {
    const pv = new THREE.Group(); pv.position.set(sx, 1.36, 0)
    const arm = box(0.2, 0.6, 0.2, arms ?? torso); arm.position.y = -0.3
    const hand = cyl(0.11, 0.14, hands); hand.position.y = -0.67
    pv.add(arm, hand); root.add(pv); parts[name] = pv
  }
  // head: a yellow cylinder, 0.36 tall, on a neck at y 1.42; eyes and a smile on the front
  const hp = new THREE.Group(); hp.position.set(0, 1.42, 0)
  const headM = cyl(0.27, 0.36, head); headM.position.y = 0.18; hp.add(headM)
  if (face) {
    const ink = plastic(0x161616)
    for (const ex of [-0.1, 0.1]) { const eye = shadowed(new THREE.Mesh(cylG(), ink)); eye.rotation.x = Math.PI / 2; eye.scale.set(0.045, 0.02, 0.045); eye.position.set(ex, 0.22, 0.27); hp.add(eye) }
    const smile = box(0.16, 0.03, 0.02, 0x161616); smile.position.set(0, 0.12, 0.27); hp.add(smile)
  }
  if (hair) { const h = cyl(0.285, 0.1, hair); h.position.y = 0.33; hp.add(h) }
  if (hat) { const h = box(0.52, 0.12, 0.52, hat); h.position.y = 0.4; hp.add(h) }
  root.add(hp); parts.head = hp

  // pose: any angle left out stays at 0. Head and body turns are radians around the vertical axis.
  const pose = ({ armL = 0, armR = 0, legL = 0, legR = 0, headTilt = 0, turn = 0 } = {}) => {
    parts.armL.rotation.z = armL; parts.armR.rotation.z = armR
    parts.legL.rotation.x = legL; parts.legR.rotation.x = legR
    parts.head.rotation.z = headTilt; root.rotation.y = turn
  }
  return { group: root, parts, pose }
}
