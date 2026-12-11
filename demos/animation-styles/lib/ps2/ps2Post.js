// ps2Post: low-res internal render -> Bayer 4x4 dither + 5-bit quantisation -> nearest-neighbour upscale.
// Fog is a normal scene.fog set by the scene. Everything here is a pure function of the pixels, so it is deterministic.
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5]

export class PS2Post {
  // lw x lh = internal resolution (default 405x720), levels = colours per channel (32 = 15-bit like the console)
  constructor({ lw = 405, lh = 720, levels = 32, strength = 0.85 } = {}) {
    this.lw = lw; this.lh = lh; this.levels = levels; this.strength = strength
    this.c = document.createElement('canvas'); this.c.width = lw; this.c.height = lh
    this.x = this.c.getContext('2d', { willReadFrequently: true })
    this.x.imageSmoothingEnabled = false
    this.lut = new Float32Array(16); for (let i = 0; i < 16; i++) this.lut[i] = ((BAYER[i] + 0.5) / 16 - 0.5) * strength
  }

  // renderer draws the scene at lw x lh; result lands in this.c (dithered)
  grab(renderer, scene, camera) {
    renderer.setSize(this.lw, this.lh, false)
    renderer.render(scene, camera)
    this.x.drawImage(renderer.domElement, 0, 0, this.lw, this.lh)
    const img = this.x.getImageData(0, 0, this.lw, this.lh), d = img.data, n = this.levels - 1, k = n / 255, lut = this.lut, W = this.lw
    for (let y = 0; y < this.lh; y++) for (let x = 0; x < W; x++) {
      const o = (y * W + x) * 4, b = lut[((y & 3) << 2) | (x & 3)]
      d[o] = Math.round(d[o] * k + b) / k; d[o + 1] = Math.round(d[o + 1] * k + b) / k; d[o + 2] = Math.round(d[o + 2] * k + b) / k
    }
    this.x.putImageData(img, 0, 0)
    return this.c
  }

  // stretch to the output canvas with no smoothing
  blit(ctx, W, H) {
    ctx.imageSmoothingEnabled = false
    ctx.drawImage(this.c, 0, 0, this.lw, this.lh, 0, 0, W, H)
  }
}
