// ps2Animator: drives one character from the exact frame time t. No requestAnimationFrame, no deltas: every call
// rebuilds the pose from t alone, so frames can be drawn in any order (stills, seeking, video export all agree).
//
//   const a = new CharacterAnimator(THREE, character)
//   a.setCues([{ t: 0, anim: 'idle' }, { t: 2.4, anim: 'angry' }])   // from the script, sorted by t
//   a.update(t, { talk: 0..1 })                                       // talk = mouth/voice energy at t
//
// Crossfades are 0.15 s, evaluated as weights from the cue time (the stateless equivalent of crossFadeTo).
export const FADE = 0.15

export class CharacterAnimator {
  constructor(THREE, ch) {
    this.THREE = THREE; this.ch = ch; this.cues = []
    this.mixer = new THREE.AnimationMixer(ch.root)
    this.actions = {}
    for (const [name, clip] of Object.entries(ch.logical)) {
      const act = this.mixer.clipAction(clip); act.enabled = true; act.setEffectiveWeight(0); act.play()
      this.actions[name] = { act, dur: Math.max(0.001, clip.duration), loop: !/^(fall|shock)$/.test(name) }
    }
    this.bones = { head: null, jaw: null, spine: null, armL: null, armR: null, foreL: null, foreR: null }
    this.morphs = []
    ch.root.traverse((o) => {
      if (o.isMesh && o.morphTargetDictionary) {
        const keys = Object.keys(o.morphTargetDictionary).filter((k) => /jawopen|mouthopen|viseme_aa|viseme_o\b|mouth_?open/i.test(k))
        if (keys.length) this.morphs.push({ mesh: o, idx: keys.map((k) => o.morphTargetDictionary[k]) })
      }
      const n = o.name || ''
      if (!o.isBone && !/^(Head|Jaw|Spine|LeftArm|RightArm)$/.test(n)) return
      if (/head$/i.test(n) && !/headtop|end$/i.test(n)) this.bones.head = this.bones.head || o
      else if (/jaw/i.test(n)) this.bones.jaw = this.bones.jaw || o
      else if (/spine2$|chest$|^spine$/i.test(n)) this.bones.spine = o
      else if (/(left|_l\b|\.l\b|l_)?.*arm$/i.test(n) && /left|_l$|\.l$|l_/i.test(n) && !/fore/i.test(n)) this.bones.armL = this.bones.armL || o
      else if (/(right|_r\b|\.r\b|r_)?.*arm$/i.test(n) && /right|_r$|\.r$|r_/i.test(n) && !/fore/i.test(n)) this.bones.armR = this.bones.armR || o
      else if (/forearm/i.test(n) && /left|_l$|\.l$/i.test(n)) this.bones.foreL = o
      else if (/forearm/i.test(n) && /right|_r$|\.r$/i.test(n)) this.bones.foreR = o
    })
    this.hasMorph = this.morphs.length > 0
    this.undo = new Map()   // bone -> quaternion the mixer left there, before this frame's procedural offset
  }

  setCues(cues) { this.cues = [...cues].sort((a, b) => a.t - b.t) }
  has(name) { return !!this.actions[name] }

  // pose at time t
  update(t, { talk = 0 } = {}) {
    const T = this.THREE
    // Take back last frame's procedural offsets exactly. (The mixer only writes a bone when its own value changed, so bones must hold
    // what it last wrote; resetting them from outside, or skeleton.pose(), makes a frame depend on the ones before it.)
    for (const [b, q] of this.undo) b.quaternion.copy(q); this.undo.clear()
    // which cue is live, and which one it replaces
    let i = -1; for (let k = 0; k < this.cues.length; k++) if (this.cues[k].t <= t) i = k
    const cur = i >= 0 ? this.cues[i] : { t: 0, anim: 'idle' }
    const prev = i > 0 ? this.cues[i - 1] : null
    const since = t - cur.t, w = Math.min(1, since / FADE)
    for (const [name, a] of Object.entries(this.actions)) {
      let wt = 0, local = 0
      if (name === cur.anim) { wt = prev && this.actions[prev.anim] ? w : 1; local = since }
      else if (prev && name === prev.anim && w < 1) { wt = 1 - w; local = t - prev.t }
      a.act.setEffectiveWeight(wt)
      a.act.time = a.loop ? ((local % a.dur) + a.dur) % a.dur : Math.min(Math.max(local, 0), a.dur - 1e-3)
    }
    // clips animate the same bones as the procedural layer, so the mixer runs first and the offsets ride on top.
    // With every weight at 0 the mixer puts the bones back to their saved rest pose.
    this.mixer.update(0)
    // lip-sync: morph targets if the model has them, else head nod + jaw bone + small arm gestures
    const e = Math.max(0, Math.min(1, talk))
    if (this.hasMorph) for (const m of this.morphs) for (const ix of m.idx) m.mesh.morphTargetInfluences[ix] = e * 0.9
    const nudge = (b, x, y, z) => { if (!b) return; if (!this.undo.has(b)) this.undo.set(b, b.quaternion.clone()); const q = new T.Quaternion().setFromEuler(new T.Euler(x, y, z)); b.quaternion.multiply(q) }
    if (e > 0.02 || this._talked) {
      const s1 = Math.sin(t * 7.3), s2 = Math.sin(t * 4.1 + 1.3), s3 = Math.sin(t * 5.7 + 0.4)
      if (!this.hasMorph) {
        nudge(this.bones.jaw, e * 0.45, 0, 0)
        nudge(this.bones.head, (-0.05 + s1 * 0.05) * e - e * 0.04, s2 * 0.07 * e, s3 * 0.03 * e)
        // no jaw bone: a bigger, snappier nod on the head carries the "who talks" cue
        if (!this.bones.jaw) nudge(this.bones.head, -e * 0.07 * (0.5 + 0.5 * s1), 0, 0)
        const g = this.has('talk') ? 0.4 : 1       // an authored talk clip already gestures
        nudge(this.bones.armL, 0, 0, -0.1 * e * g * (0.6 + 0.4 * s2)); nudge(this.bones.armR, 0, 0, 0.1 * e * g * (0.6 + 0.4 * s3))
        nudge(this.bones.foreL, -0.18 * e * g * (0.5 + 0.5 * s3), 0, 0); nudge(this.bones.foreR, -0.18 * e * g * (0.5 + 0.5 * s2), 0, 0)
      } else {
        nudge(this.bones.head, s2 * 0.03 * e, s3 * 0.04 * e, 0)
      }
      this._talked = e > 0.02
    }
    this.ch.root.updateMatrixWorld(true)
  }
}
