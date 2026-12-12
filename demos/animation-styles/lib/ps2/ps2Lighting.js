// ps2Lighting: cinematic light rig + blob (contact) shadows.
//   cinematicRig(THREE, scene, { time, key, rim })   AmbientLight 0.2 + a strong warm key + a cold rim light on the opposite side, graded by time of day
//   new BlobShadows(THREE, scene)                    a soft dark disc on the ground under every actor / prop, so nothing floats
// `cine.env = { time: 'day' | 'dusk' | 'night' | 'neon' | 'overcast', fog: 0.5..2 }` picks the grade (see TIMES) and scales the fog distance.

export const TIMES = {
  //            key colour, key I,  rim colour, rim I, ambient colour, sky / fog tint (null = keep the set's own), hemi I, hemi sky, hemi ground (the bounce: warm sand, never the cold rim)
  day:      { key: 0xffe2b0, keyI: 1.75, rim: 0x86aaff, rimI: 0.7, amb: 0xffffff, tint: null, hemi: 0.5, hs: 0xd6e6ff, hg: 0xe0c890 },
  dusk:     { key: 0xff9448, keyI: 1.7, rim: 0x6a6ad8, rimI: 1.0, amb: 0xffd0b0, tint: 0xf08850, hemi: 0.4, hs: 0xffb890, hg: 0x70506a },
  night:    { key: 0x7f96ff, keyI: 1.1, rim: 0xff7ab0, rimI: 0.9, amb: 0x6070c0, tint: 0x070b1e, hemi: 0.22, hs: 0x5068b0, hg: 0x241c3a },
  neon:     { key: 0xff3fd0, keyI: 1.3, rim: 0x20e8ff, rimI: 1.2, amb: 0x8040c0, tint: 0x0b0620, hemi: 0.18, hs: 0x7a3ad0, hg: 0x141040 },
  overcast: { key: 0xe4eaf2, keyI: 1.05, rim: 0xa4b4cc, rimI: 0.55, amb: 0xffffff, tint: 0x8c98a8, hemi: 0.55, hs: 0xdde4ee, hg: 0x9a9080 },
}
export const ENV_TIMES = Object.keys(TIMES)

// Key light in front-right and above (the camera mostly stands on +z looking at -z), rim light behind-left and low: it cuts the silhouette out
// of the background. Ambient is deliberately low (0.2): the contrast between lit and shaded side is the look.
export function cinematicRig(THREE, scene, { time = 'day', keyI, rimI, keyPos = [4.5, 7, 7], rimPos = [-5, 3.5, -7], hemi = true } = {}) {
  const g = TIMES[time] || TIMES.day
  const ambient = new THREE.AmbientLight(g.amb, 0.2); scene.add(ambient)
  const key = new THREE.DirectionalLight(g.key, keyI ?? g.keyI); key.position.set(...keyPos); scene.add(key)
  const rim = new THREE.DirectionalLight(g.rim, rimI ?? g.rimI); rim.position.set(...rimPos); scene.add(rim)
  let hemiL = null
  if (hemi && g.hemi) { hemiL = new THREE.HemisphereLight(g.hs, g.hg, g.hemi); scene.add(hemiL) }   // a weak sky/ground bounce so the dark side is not pitch black
  return { ambient, key, rim, hemi: hemiL, grade: g }
}

let _tex
function discTexture(THREE) {
  if (_tex) return _tex
  const n = 32, c = document.createElement('canvas'); c.width = c.height = n
  const x = c.getContext('2d'), g = x.createRadialGradient(n / 2, n / 2, 1, n / 2, n / 2, n / 2)
  g.addColorStop(0, 'rgba(0,0,0,0.78)'); g.addColorStop(0.55, 'rgba(0,0,0,0.5)'); g.addColorStop(1, 'rgba(0,0,0,0)')
  x.fillStyle = g; x.fillRect(0, 0, n, n)
  _tex = new THREE.CanvasTexture(c); _tex.magFilter = _tex.minFilter = THREE.NearestFilter; _tex.generateMipmaps = false   // chunky 32 px shadow, like the console's
  return _tex
}

// blob shadows: one flat disc per tracked object, at ground + 0.01. update() is a pure function of the objects' current state.
export class BlobShadows {
  constructor(THREE, scene, ground = 0) {
    this.THREE = THREE; this.scene = scene; this.ground = ground; this.items = []
    this.mat = new THREE.MeshBasicMaterial({ map: discTexture(THREE), transparent: true, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })
    this.box = new THREE.Box3(); this.sz = new THREE.Vector3(); this.ct = new THREE.Vector3()
  }
  // root: Object3D standing on the ground; size: diameter in metres (null = measure the object's footprint each frame)
  add(root, { size = null, minY = null, stretch = 1 } = {}) {
    const m = new this.THREE.Mesh(new this.THREE.PlaneGeometry(1, 1), this.mat); m.rotation.x = -Math.PI / 2; m.renderOrder = 1; m.frustumCulled = false
    this.scene.add(m); this.items.push({ root, size, mesh: m, stretch }); return m
  }
  update() {
    const T = this.THREE
    for (const it of this.items) {
      const r = it.root; let vis = r.visible
      for (let p = r.parent; vis && p; p = p.parent) vis = p.visible
      if (!vis) { it.mesh.visible = false; continue }
      let d = it.size, cx = r.position.x, cz = r.position.z
      if (d == null) {                                                  // props: measure the footprint
        r.updateWorldMatrix(true, true); this.box.setFromObject(r)
        if (this.box.isEmpty() || this.box.min.y > this.ground + 0.9) { it.mesh.visible = false; continue }   // floating (flying things, meteorite before the fall)
        this.box.getSize(this.sz); this.box.getCenter(this.ct); cx = this.ct.x; cz = this.ct.z
        d = Math.min(8, Math.max(0.25, Math.max(this.sz.x, this.sz.z) * 1.15))
      }
      const h = Math.max(0, r.position.y - this.ground)                  // a jump / fall lifts the actor: the shadow shrinks and fades
      const k = 1 / (1 + h * 1.2)
      it.mesh.visible = true; it.mesh.position.set(cx, this.ground + 0.01, cz); it.mesh.scale.set(d * k * it.stretch, d * k, 1)
      void T
    }
  }
}
