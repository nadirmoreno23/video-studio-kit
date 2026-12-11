// ps2Animator: drives one character from the exact frame time t. No requestAnimationFrame, no deltas: every call
// rebuilds the pose from t alone, so frames can be drawn in any order (stills, seeking, video export all agree).
//
//   const a = new CharacterAnimator(THREE, character)
//   a.setCues([{ t: 0, anim: 'idle' }, { t: 2.4, anim: 'angry' }])   // from the script, sorted by t
//   a.update(t, { talk: 0..1 })                                       // talk = mouth/voice energy at t
//
// Two layers, so nobody ever freezes in a T-pose and every rig can play every universal animation:
//   1. CLIPS: the logical animations (idle, talk, angry, shock, walk, fall, point, ...) resolved by the loader from the shared
//      library in assets/models/ps2/animations/ (retargeted to this rig's bones) or from the model's own clips.
//   2. PROCEDURAL: gestures written in CHARACTER space (x = left, y = up, z = forward), converted to each bone's own axes, so the
//      same code works on KayKit, Mixamo or anything else with a head and two arms. A logical animation whose dedicated clip
//      is missing plays the idle clip + its procedural gesture.
// Crossfades are 0.15 s, evaluated as weights from the cue time (the stateless equivalent of crossFadeTo).
import { findBones, roleOf } from './ps2Rig.js'

export const FADE = 0.15
const NONLOOP = /death|fall|lie_down|standup|sit_.*down/i

export class CharacterAnimator {
  constructor(THREE, ch) {
    this.THREE = THREE; this.ch = ch; this.cues = []
    this.mixer = new THREE.AnimationMixer(ch.root)
    this.actions = {}; this.procs = ch.proc || {}
    // several logical names often share one clip (talk/angry/point all stand on the idle clip): they must share ONE action,
    // because mixer.clipAction(clip) returns the same object and its weight is the sum of the names that use it
    const byClip = new Map()
    for (const [name, src] of Object.entries(ch.logical)) {
      let e = byClip.get(src)
      if (!e) {
        const loop = !(name === 'fall' || NONLOOP.test(src.name))
        // standing clips must not move the pelvis (Mixamo clips crouch or travel): drop the Hips position track so the feet stay on y = 0.
        // Only a one-shot fall keeps it, because lying down needs the pelvis to drop.
        const clip = loop ? new THREE.AnimationClip(src.name, src.duration, src.tracks.filter((t) => !(t.name.endsWith('.position') && roleOf(t.name.slice(0, t.name.lastIndexOf('.')))?.role === 'hips'))) : src
        const act = this.mixer.clipAction(clip); act.enabled = true; act.setEffectiveWeight(0)
        if (!loop) { act.setLoop(THREE.LoopOnce, 1); act.clampWhenFinished = true }   // time is set by hand, but this keeps the last pose if the mixer ever advances it
        act.play(); e = { act, dur: Math.max(0.001, clip.duration), loop }; byClip.set(src, e)
      }
      this.actions[name] = e
    }
    this.entries = [...byClip.values()]
    this.bones = { ...findBones(ch.root) }
    this.morphs = []
    ch.root.traverse((o) => {
      if (o.isMesh && o.morphTargetDictionary) {
        const keys = Object.keys(o.morphTargetDictionary).filter((k) => /jawopen|mouthopen|viseme_aa|viseme_o\b|mouth_?open/i.test(k))
        if (keys.length) this.morphs.push({ mesh: o, idx: keys.map((k) => o.morphTargetDictionary[k]) })
      }
    })
    this.hasMorph = this.morphs.length > 0
    this.undo = new Map()   // bone -> quaternion the mixer left there, before this frame's procedural offset
    this._q = [0, 1, 2, 3].map(() => new THREE.Quaternion()); this._e = new THREE.Euler()
    // a rig with no clips at all stands in a T-pose: measure how far the arms stick out and let 'rest' lower them
    this.armsDown = this._measureTPose()
  }

  _measureTPose() {
    const T = this.THREE, b = this.bones, out = []
    if (Object.keys(this.actions).length) return out
    this.ch.root.updateMatrixWorld(true)
    for (const [s, f, hand] of [['armL', 'foreL', 'handL'], ['armR', 'foreR', 'handR']]) {
      const a = b[s], h = b[hand] || b[f]; if (!a || !h) continue
      const d = h.getWorldPosition(new T.Vector3()).sub(a.getWorldPosition(new T.Vector3())).normalize()
      if (Math.abs(d.y) < 0.6) out.push([s, Math.atan2(d.y, Math.abs(d.x)) + Math.PI / 2 * 0.96, s === 'armL' ? 1 : -1])
    }
    return out
  }

  setCues(cues) { this.cues = [...cues].sort((a, b) => a.t - b.t) }
  has(name) { return !!this.actions[name] || !!this.procs[name] }

  // rotate `slot` by euler (x, y, z) expressed in character space (x = left, y = up, z = forward); undone at the next frame
  rot(slot, x, y, z) {
    const b = this.bones[slot]; if (!b || (!x && !y && !z)) return
    if (!this.undo.has(b)) this.undo.set(b, b.quaternion.clone())
    const [pq, rq, P, L] = this._q
    b.parent.updateWorldMatrix(true, false); b.parent.getWorldQuaternion(pq); this.ch.root.getWorldQuaternion(rq)
    P.copy(rq).invert().multiply(pq)                                   // parent orientation in character space
    L.setFromEuler(this._e.set(x, y, z)); L.premultiply(P.clone().invert()).multiply(P)   // P^-1 * delta * P
    b.quaternion.premultiply(L)
  }
  // arm helpers: forward(a) raises the arm in front of the body, out(a) to the side (left arm = +x side)
  arm(side, fwd, out, fore = 0, foreOut = 0) {
    const s = side === 'L' ? 1 : -1
    this.rot(`arm${side}`, -fwd, 0, s * out); this.rot(`fore${side}`, -fore, 0, s * foreOut)
  }

  // pose at time t
  update(t, { talk = 0 } = {}) {
    // Take back last frame's procedural offsets exactly. (The mixer only writes a bone when its own value changed, so bones must hold
    // what it last wrote; resetting them from outside, or skeleton.pose(), makes a frame depend on the ones before it.)
    for (const [b, q] of this.undo) b.quaternion.copy(q); this.undo.clear()
    // which cue is live, and which one it replaces
    let i = -1; for (let k = 0; k < this.cues.length; k++) if (this.cues[k].t <= t) i = k
    const cur = i >= 0 ? this.cues[i] : { t: 0, anim: 'idle' }
    const prev = i > 0 ? this.cues[i - 1] : null
    const since = t - cur.t, w = Math.min(1, since / FADE)
    const aw = new Map(), al = new Map(), pw = {}
    const feed = (anim, wt, local) => {
      const key = this.actions[anim] || this.actions.idle || null
      if (key) { aw.set(key, (aw.get(key) || 0) + wt); if (!al.has(key) || wt > 0.5) al.set(key, local) }
      const p = this.procs[anim]; if (p) pw[p] = (pw[p] || 0) + wt
    }
    feed(cur.anim, prev ? w : 1, since)
    if (prev && w < 1) feed(prev.anim, 1 - w, t - prev.t)
    for (const a of this.entries) {
      a.act.setEffectiveWeight(Math.min(1, aw.get(a) || 0))
      // loops follow the clock (several logical names share one idle clip: switching must not restart it); one-shots follow their cue
      const local = a.loop ? t : (al.get(a) ?? 0)
      a.act.time = a.loop ? ((local % a.dur) + a.dur) % a.dur : Math.min(Math.max(local, 0), a.dur - 1e-3)
    }
    // clips animate the same bones as the procedural layer, so the mixer runs first and the offsets ride on top.
    // With every weight at 0 the mixer puts the bones back to their saved rest pose.
    this.mixer.update(0)
    const e = Math.max(0, Math.min(1, talk))
    if (this.hasMorph) for (const m of this.morphs) for (const ix of m.idx) m.mesh.morphTargetInfluences[ix] = e * 0.9
    for (const [s, ang, sg] of this.armsDown) this.rot(s, 0, 0, -sg * ang)
    for (const [name, k] of Object.entries(pw)) if (k > 1e-3 && PROCS[name]) PROCS[name].call(this, t, Math.min(1, k), e)
    this._talked = e > 0.02
    this.ch.root.updateMatrixWorld(true)
  }
}

// ---- procedural gestures (k = blend weight 0..1, e = mouth energy 0..1) ----------------------------------------------
const S = Math.sin
const PROCS = {
  talk(t, k, e) {
    const s1 = S(t * 7.3), s2 = S(t * 4.1 + 1.3), s3 = S(t * 5.7 + 0.4), a = k * e
    if (!this.hasMorph) {
      this.rot('jaw', a * 0.45, 0, 0)
      this.rot('head', a * (0.05 + s1 * 0.05), a * s2 * 0.08, a * s3 * 0.03)
      this.rot('chest', a * 0.02 * s1, a * 0.03 * s2, 0)
      this.arm('L', a * 0.25 * (0.5 + 0.5 * S(t * 3.3 + 2)), a * 0.12 * (0.6 + 0.4 * s2), a * 0.55 * (0.5 + 0.5 * s3))
      this.arm('R', a * 0.3 * (0.5 + 0.5 * s2), a * 0.12 * (0.6 + 0.4 * s3), a * 0.65 * (0.5 + 0.5 * s1))
    } else this.rot('head', a * s2 * 0.03, a * s3 * 0.04, 0)
  },
  angry(t, k, e) {
    // fists up and forward, torso leaning in, head shaking
    this.rot('chest', k * (0.14 + 0.02 * S(t * 12)), k * 0.04 * S(t * 9), 0)
    this.rot('head', k * (0.1 + 0.04 * S(t * 13)), k * 0.08 * S(t * 11), 0)
    this.arm('L', k * (0.45 + 0.05 * S(t * 15)), k * 0.15, k * (1.5 + 0.1 * S(t * 17)))
    this.arm('R', k * (0.45 + 0.05 * S(t * 14 + 1)), k * 0.15, k * (1.5 + 0.1 * S(t * 16)))
    this.rot('jaw', k * e * 0.4, 0, 0)
  },
  shock(t, k) {
    // lean back, head back, arms flung up and out, a nervous tremble
    this.rot('chest', -k * 0.2, 0, 0); this.rot('head', -k * 0.14, 0, k * 0.02 * S(t * 31))
    this.arm('L', k * 0.5, k * 0.75, k * 0.7, k * 0.2); this.arm('R', k * 0.5, k * 0.75, k * 0.7, k * 0.2)
    this.rot('foreL', 0, 0, k * 0.04 * S(t * 33)); this.rot('foreR', 0, 0, k * 0.04 * S(t * 35))
  },
  point(t, k) {
    this.arm('R', k * 1.45, k * 0.12, k * 0.1); this.rot('head', k * 0.03, -k * 0.1, 0); this.rot('chest', 0, -k * 0.1, 0)
    this.rot('handR', k * 0.1 * S(t * 4), 0, 0)
  },
  wave(t, k) {
    this.arm('R', k * 0.35, k * 2.0, k * 0.5); this.rot('foreR', 0, 0, -k * 0.5 * S(t * 9))
    this.rot('head', 0, k * 0.1, k * 0.05)
  },
}
