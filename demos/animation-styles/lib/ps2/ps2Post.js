// ps2Post: low-res internal render -> PS2 bloom -> Bayer 4x4 dither + 5-bit quantisation -> nearest-neighbour upscale.
// Fog is a normal scene.fog set by the scene. Everything here is a pure function of the pixels, so it is deterministic.
//
// BLOOM: the console's glow was a cheap trick (a blurred, half-resolution copy of the bright parts added back). Same here: a high threshold
// (only lamps, screens, jewels, fire and hard highlights pass), a soft radius, added with 'lighter' BEFORE the 16-bit quantisation and
// dither, so the glow gets the same banding as everything else.
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5]

export class PS2Post {
  // lw x lh = internal resolution (default 405x720), levels = colours per channel (32 = 15-bit like the console)
  // bloom: { threshold 0..1 (default 0.8), radius in internal px (2), strength (0.6) } or false
  constructor({ lw = 405, lh = 720, levels = 32, strength = 0.85, bloom = {} } = {}) {
    this.lw = lw; this.lh = lh; this.levels = levels; this.strength = strength
    this.bloom = bloom === false ? null : { threshold: 0.8, radius: 2, strength: 0.6, ...bloom }
    this.c = document.createElement('canvas'); this.c.width = lw; this.c.height = lh
    this.x = this.c.getContext('2d', { willReadFrequently: true })
    this.x.imageSmoothingEnabled = false
    this.lut = new Float32Array(16); for (let i = 0; i < 16; i++) this.lut[i] = ((BAYER[i] + 0.5) / 16 - 0.5) * strength
    // bloom works at a quarter of the internal resolution
    this.bw = Math.max(8, lw >> 2); this.bh = Math.max(8, lh >> 2)
    if (this.bloom) {
      this.b1 = document.createElement('canvas'); this.b1.width = this.bw; this.b1.height = this.bh
      this.b2 = document.createElement('canvas'); this.b2.width = this.bw; this.b2.height = this.bh
      this.x1 = this.b1.getContext('2d', { willReadFrequently: true }); this.x2 = this.b2.getContext('2d')
    }
  }

  _bloom() {
    const B = this.bloom; if (!B || B.strength <= 0) return
    const { x1, x2, bw, bh } = this
    x1.globalCompositeOperation = 'source-over'; x1.imageSmoothingEnabled = true; x1.clearRect(0, 0, bw, bh); x1.drawImage(this.c, 0, 0, bw, bh)
    const img = x1.getImageData(0, 0, bw, bh), d = img.data, th = B.threshold * 255, span = Math.max(1, 255 - th)
    for (let i = 0; i < d.length; i += 4) {
      const l = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2], v = l > th ? (l - th) / span : 0   // bright pass
      d[i] *= v; d[i + 1] *= v; d[i + 2] *= v; d[i + 3] = 255
    }
    x1.putImageData(img, 0, 0)
    x2.globalCompositeOperation = 'source-over'; x2.fillStyle = '#000'; x2.fillRect(0, 0, bw, bh)
    x2.imageSmoothingEnabled = true; x2.filter = `blur(${B.radius}px)`; x2.drawImage(this.b1, 0, 0); x2.drawImage(this.b1, 0, 0); x2.filter = 'none'   // soft radius (two passes = wider falloff)
    const x = this.x; x.save(); x.globalCompositeOperation = 'lighter'; x.globalAlpha = Math.min(1, B.strength); x.imageSmoothingEnabled = true; x.drawImage(this.b2, 0, 0, this.lw, this.lh); x.restore(); x.imageSmoothingEnabled = false
  }

  // renderer draws the scene at lw x lh; result lands in this.c (bloomed + dithered)
  grab(renderer, scene, camera) {
    renderer.setSize(this.lw, this.lh, false)
    renderer.render(scene, camera)
    this.x.drawImage(renderer.domElement, 0, 0, this.lw, this.lh)
    this._bloom()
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
