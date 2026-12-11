// ps2Cinematography: reusable shot vocabulary. Each shot is a pure function of (cast positions, time into the shot),
// so the camera is deterministic. PS2 cutscenes cut hard, so shots never blend; they only drift slowly.
//
//   const cine = new Cinematography(THREE, { chars: {id: {root, height}}, props: {id: {root}} })
//   cine.closeUp('barry')                       speaker face, slightly off axis
//   cine.overShoulder('paco', 'barry')          medium shot over listener's shoulder, onto the speaker
//   cine.wide()                                 establishing shot of the whole set
//   cine.insert('paella')                       detail shot of a prop
//   cine.slowZoom('barry', { from: 2.4, to: 1.1 })   slow dramatic push-in for punchlines
// Each returns a shot object; cine.apply(camera, shot, u, dur) puts the camera there (u = seconds into the shot).
const lerp = (a, b, k) => a + (b - a) * k
const ease = (k) => k * k * (3 - 2 * k)

export class Cinematography {
  constructor(THREE, world) { this.THREE = THREE; this.w = world; this.look = new THREE.Vector3() }

  _pos(id) { const o = this.w.chars[id]?.root || this.w.props?.[id]?.root; return o ? o.getWorldPosition(new this.THREE.Vector3()) : new this.THREE.Vector3() }
  _h(id) { return this.w.chars[id]?.height || 1.7 }
  _k(id) { return this.w.chars[id]?.camScale || 1 }                       // > 1 for big-headed rigs: camera backs off
  _hy(id) { return this.w.chars[id]?.headY || this._h(id) * 0.93 }          // height of the middle of the head
  _stylised(id) { return this._k(id) > 1.25 }
  // closest the camera may get: the frame must always show at least head + shoulders with air above (about 0.9 m of the character, scaled
  // by the head size), whatever dist/from/to a scene asks for. vertical fov in degrees.
  _minD(id, fov) { return (1.35 * Math.max(1, this._k(id) * 0.8)) / (2 * Math.tan((fov * Math.PI) / 360)) }
  _air(id) { return 0.05 * this._k(id) }                                    // aim a little below the head centre so there is room over the hair
  _dd(id) { return 1 + (this._k(id) - 1) * 0.4 }                        // distance scale: framing a big head needs ~1.4x, not 2x
  // facing vector rotated about y by a quarter turn away from the other actors, so a 3/4 camera never ends up behind someone
  _aim(id, f, ang = 0.62) {
    const p = this._pos(id); let sc = 0
    for (const [oid, o] of Object.entries(this.w.chars)) {
      if (oid === id) continue
      const v = o.root.getWorldPosition(new this.THREE.Vector3()).sub(p).setY(0)
      sc += Math.sign(f.z * v.x - f.x * v.z) / (0.5 + v.length())
    }
    const t = -Math.sign(sc || 1) * ang, c = Math.cos(t), n = Math.sin(t)
    return new this.THREE.Vector3(f.x * c + f.z * n, 0, -f.x * n + f.z * c)
  }
  _dir(id) { const o = this.w.chars[id]?.root; return o ? new this.THREE.Vector3(0, 0, 1).applyQuaternion(o.getWorldQuaternion(new this.THREE.Quaternion())) : new this.THREE.Vector3(0, 0, 1) }

  closeUp(id, o = {}) { return { type: 'closeUp', id, fov: o.fov || 30, dist: o.dist || 1.7, side: o.side ?? 0.25, drift: o.drift ?? 0.05 } }
  overShoulder(speaker, listener, o = {}) { return { type: 'overShoulder', speaker, listener, fov: o.fov || 32, back: o.back || 1.15, side: o.side ?? 0.45, up: o.up ?? 0.28, dist: o.dist || 2.7, angle: o.angle ?? 13, rise: o.rise ?? 0.42 } }
  wide(o = {}) { return { type: 'wide', fov: o.fov || 44, pos: o.pos, target: o.target } }
  insert(propId, o = {}) { return { type: 'insert', id: propId, fov: o.fov || 34, dist: o.dist || 0.8, up: o.up ?? 0.35, pos: o.pos, target: o.target } }
  slowZoom(id, o = {}) { return { type: 'slowZoom', id, fov: o.fov || 30, from: o.from || 2.6, to: o.to || 1.0, roll: o.roll ?? 0.02 } }

  // returns { pos, look, fov, roll } for shot s, u seconds into it, dur seconds long
  solve(s, u = 0, dur = 3) {
    const T = this.THREE, k = Math.min(1, u / Math.max(dur, 0.01))
    const V = (x, y, z) => new T.Vector3(x, y, z)
    if (s.type === 'closeUp') {
      const p = this._pos(s.id), h = this._h(s.id), f = this._dir(s.id), r = V(f.z, 0, -f.x)    // r = character's right-ish
      const cs = this._k(s.id), d = Math.max((s.dist - k * s.drift * 2) * this._dd(s.id), this._minD(s.id, s.fov)), ly = this._hy(s.id) - 0.02 - this._air(s.id)
      if (this._stylised(s.id)) return { pos: p.clone().addScaledVector(this._aim(s.id, f), d).setY(this._hy(s.id)), look: p.clone().setY(ly), fov: s.fov }
      return { pos: p.clone().addScaledVector(f, d).addScaledVector(r, s.side * cs).setY(this._hy(s.id)), look: p.clone().setY(ly), fov: s.fov }
    }
    if (s.type === 'slowZoom') {
      const p = this._pos(s.id), f = this._dir(s.id), r = V(f.z, 0, -f.x), cs = this._k(s.id), d = Math.max(lerp(s.from, s.to, ease(k)) * this._dd(s.id), this._minD(s.id, s.fov)), ly = this._hy(s.id) - 0.02 - this._air(s.id)
      if (this._stylised(s.id)) return { pos: p.clone().addScaledVector(this._aim(s.id, f, 0.4), d).setY(this._hy(s.id)), look: p.clone().setY(ly), fov: s.fov, roll: s.roll * (k - 0.5) }
      return { pos: p.clone().addScaledVector(f, d).addScaledVector(r, 0.12 * cs).setY(this._hy(s.id)), look: p.clone().setY(ly), fov: s.fov, roll: s.roll * (k - 0.5) }
    }
    if (s.type === 'overShoulder') {
      const a = this._pos(s.listener), b = this._pos(s.speaker), cs = Math.max(this._k(s.listener), this._k(s.speaker))
      const axis = b.clone().sub(a).setY(0).normalize(), side = V(axis.z, 0, -axis.x)
      if (cs > 1.25) {
        // big-headed rigs: the listener's head would fill the frame, so frame the speaker three-quarter from the listener's side instead
        void axis; void side
        const pos = b.clone().addScaledVector(this._aim(s.speaker, this._dir(s.speaker)), 2.1 * this._dd(s.speaker)).setY(this._hy(s.speaker) + 0.05)
        return { pos, look: b.clone().setY(this._hy(s.speaker) - 0.05), fov: s.fov }
      }
      // wide-angle over the shoulder: the camera sits well behind the listener and a little to one side (s.angle degrees off the line between the
      // two), and above head height, so the listener is a shoulder in a lower corner (about a quarter of the frame) and the speaker's face is clear
      const ang = (s.angle * Math.PI / 180) * (s.side < 0 ? -1 : 1), c = Math.cos(ang), n = Math.sin(ang)
      const u = a.clone().sub(b).setY(0).normalize(), dir = V(u.x * c + u.z * n, 0, -u.x * n + u.z * c)
      const pos = b.clone().addScaledVector(dir, s.dist * Math.max(1, cs * 0.8)).setY(this._hy(s.speaker) + s.rise - k * 0.03)
      return { pos, look: b.clone().setY(this._hy(s.speaker) - 0.12), fov: s.fov }
    }
    if (s.type === 'insert') {
      const p = this._pos(s.id), pos = s.pos ? V(...s.pos) : p.clone().add(V(0.25, s.up + 0.1 - k * 0.04, s.dist))
      return { pos, look: s.target ? V(...s.target) : p.clone().setY(p.y + 0.05), fov: s.fov }
    }
    // wide: sees everyone in the set from a gentle high angle, slow lateral drift
    const ids = Object.keys(this.w.chars), c = V(0, 0, 0)
    ids.forEach((id) => c.add(this._pos(id))); if (ids.length) c.multiplyScalar(1 / ids.length)
    const pos = s.pos ? V(...s.pos) : V(c.x + lerp(-0.6, 0.6, k), 1.9, c.z + 7.4)
    return { pos, look: s.target ? V(...s.target) : c.clone().setY(1.1), fov: s.fov }
  }

  apply(camera, s, u, dur) {
    const r = this.solve(s, u, dur)
    camera.position.copy(r.pos); camera.fov = r.fov; camera.updateProjectionMatrix()
    camera.up.set(0, 1, 0); camera.lookAt(r.look)
    if (r.roll) camera.rotateZ(r.roll)
    return r
  }
}
