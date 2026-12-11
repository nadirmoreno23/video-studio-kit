// 02 PS2 STYLE: a PS2-era CUTSCENE engine. Real .glb actors (GTA San Andreas / Sims 2 / Silent Hill look), nearest-filtered
// textures, matte materials, fog, a 360x640 internal picture (x3) with Bayer 4x4 dither stretched up with no smoothing,
// warm interior light against a cold exterior, cinematic shots, lip-sync, clean captions. No arcade HUD.
//
// A beat uses it with a script:   { "style": "ps2", "seconds": 20, "cine": "scenes/barry-en-el-chiringuito.json" }
// Without "cine" it plays the old fire demo (same PS2 look, HUD removed).
import * as THREE from 'three'
import { makeFireScene } from '../lib/fire3d.js'
import { muddy } from '../lib/ps2/ps2Set.js'
import { PS2Post } from '../lib/ps2/ps2Post.js'
import { createCutscene } from '../lib/ps2/ps2Cutscene.js'

// internal picture: exact third of a 1080x1920 frame (360x640, pixel-perfect x3), else 405x720
const sizeFor = (W, H) => (W % 3 === 0 && H % 3 === 0 ? { lw: W / 3, lh: H / 3 } : W > H ? { lw: 720, lh: 405 } : { lw: 405, lh: 720 })

export default {
  name: 'ps2 style',
  async create({ W, H, renderer, beat }) {
    this.W = W; this.H = H; this.r = renderer
    const { lw, lh } = sizeFor(W, H)
    if (beat?.cine) { this.cut = await createCutscene({ renderer, W, H, scenePath: beat.cine, lw, lh }); beat.cineSeconds = this.cut.total; return }
    // ---- fire demo (no script) -------------------------------------------------------------------------------------
    const s = (this.scene = new THREE.Scene()); s.background = new THREE.Color(0x1d2340); s.fog = new THREE.Fog(0x1d2340, 9, 30)
    s.add(new THREE.HemisphereLight(0x8090c0, 0x302820, 1.1))
    const moon = new THREE.DirectionalLight(0xb8c4ff, 0.9); moon.position.set(-6, 10, 6); s.add(moon)
    const lam = (c, rep = 1) => { const tx = muddy(THREE, c); tx.repeat.set(rep, rep); return new THREE.MeshLambertMaterial({ color: 0xffffff, map: tx }) }
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(60, 60, 4, 4), lam(0x4d5a32, 14)); ground.rotation.x = -Math.PI / 2; s.add(ground)
    const kit = { seg: 6, smooth: false, mat: (c) => new THREE.MeshLambertMaterial({ color: c }), lightMax: 40 }
    this.fire = makeFireScene(kit); s.add(this.fire.group)
    this.cam = new THREE.PerspectiveCamera(46, lw / lh, 0.1, 100)
    this.post = new PS2Post({ lw, lh })
  },
  render(t, ctx, dur) {
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    if (this.cut) return this.cut.draw(t, ctx)
    this.fire.update(t, dur, t)
    const wide = this.W > this.H
    this.cam.position.set(-1.6 + Math.sin(t * 0.5) * 0.4, 2.4, wide ? 6.5 : 8.2); this.cam.lookAt(0.2, 1.1, 0)
    this.r.shadowMap.enabled = false
    this.post.grab(this.r, this.scene, this.cam); this.post.blit(ctx, this.W, this.H)
  },
}
