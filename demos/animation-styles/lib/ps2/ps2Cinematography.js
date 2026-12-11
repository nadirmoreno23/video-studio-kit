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
  _dir(id) { const o = this.w.chars[id]?.root; return o ? new this.THREE.Vector3(0, 0, 1).applyQuaternion(o.getWorldQuaternion(new this.THREE.Quaternion())) : new this.THREE.Vector3(0, 0, 1) }

  closeUp(id, o = {}) { return { type: 'closeUp', id, fov: o.fov || 30, dist: o.dist || 1.7, side: o.side ?? 0.25, drift: o.drift ?? 0.05 } }
  overShoulder(speaker, listener, o = {}) { return { type: 'overShoulder', speaker, listener, fov: o.fov || 36, back: o.back || 1.15, side: o.side ?? 0.45, up: o.up ?? 0.28 } }
  wide(o = {}) { return { type: 'wide', fov: o.fov || 44, pos: o.pos, target: o.target } }
  insert(propId, o = {}) { return { type: 'insert', id: propId, fov: o.fov || 34, dist: o.dist || 0.8, up: o.up ?? 0.35 } }
  slowZoom(id, o = {}) { return { type: 'slowZoom', id, fov: o.fov || 30, from: o.from || 2.6, to: o.to || 1.0, roll: o.roll ?? 0.02 } }

  // returns { pos, look, fov, roll } for shot s, u seconds into it, dur seconds long
  solve(s, u = 0, dur = 3) {
    const T = this.THREE, k = Math.min(1, u / Math.max(dur, 0.01))
    const V = (x, y, z) => new T.Vector3(x, y, z)
    if (s.type === 'closeUp') {
      const p = this._pos(s.id), h = this._h(s.id), f = this._dir(s.id), r = V(f.z, 0, -f.x)    // r = character's right-ish
      const d = s.dist - k * s.drift * 2
      return { pos: p.clone().addScaledVector(f, d).addScaledVector(r, s.side).setY(h * 0.93), look: p.clone().setY(h * 0.9), fov: s.fov }
    }
    if (s.type === 'slowZoom') {
      const p = this._pos(s.id), h = this._h(s.id), f = this._dir(s.id), r = V(f.z, 0, -f.x), d = lerp(s.from, s.to, ease(k))
      return { pos: p.clone().addScaledVector(f, d).addScaledVector(r, 0.12).setY(h * 0.92), look: p.clone().setY(h * 0.9), fov: s.fov, roll: s.roll * (k - 0.5) }
    }
    if (s.type === 'overShoulder') {
      const a = this._pos(s.listener), b = this._pos(s.speaker), hb = this._h(s.speaker), ha = this._h(s.listener)
      const axis = b.clone().sub(a).setY(0).normalize(), side = V(axis.z, 0, -axis.x)
      const pos = a.clone().addScaledVector(axis, -s.back).addScaledVector(side, s.side).setY(ha * 0.96 + s.up - 0.2 + k * 0.03)
      return { pos, look: b.clone().setY(hb * 0.86), fov: s.fov }
    }
    if (s.type === 'insert') {
      const p = this._pos(s.id), pos = s.pos ? V(...s.pos) : p.clone().add(V(0.25, s.up + 0.1 - k * 0.04, s.dist))
      return { pos, look: p.clone().setY(p.y + 0.05), fov: s.fov }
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
