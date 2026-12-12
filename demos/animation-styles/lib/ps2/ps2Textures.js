// ps2Textures: hand-painted low-res textures, the way the console had them. Every texture is a 128x128 (sets, props) or 256x256
// (characters) CanvasTexture with NearestFilter and no mipmaps, painted pixel by pixel from a seeded rng, so a render is always
// the same. Two groups:
//   paint(THREE, kind, color, { n, rep, seed })   tileable SET textures: wood, tile, concrete, brick, dirt, grass, sand, asphalt, carpet, metal
//   detailCharacterTexture(THREE, tex, kind)      a character's own texture (Mixamo/Tripo, any size) -> 256x256 with painted detail on top:
//                                                  kind 'cloth' = thread weave + folds, 'skin' = grain + deeper shadows under cheekbones / chin,
//                                                  'mixed' = baked-in clothes (skin grain + a light weave)
import { canvas, rng } from '../common.js'

const rgb = (c) => [(c >> 16) & 255, (c >> 8) & 255, c & 255]
const clamp255 = (v) => (v < 0 ? 0 : v > 255 ? 255 : v)

export function pixelTexture(THREE, c, rep = 1, srgb = true) {
  const t = new THREE.CanvasTexture(c)
  t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; t.anisotropy = 1
  t.wrapS = t.wrapT = THREE.RepeatWrapping; if (srgb) t.colorSpace = THREE.SRGBColorSpace
  t.repeat.set(rep, rep); return t
}

// plain noisy tile, the old "muddy" texture (kept for props and anything that only needs a flat colour with grain)
export function muddy(THREE, col, n = 32, noise = 34, seed = col & 0xffff) {
  const c = canvas(n, n), x = c.getContext('2d'), r = rng(seed)
  for (let i = 0; i < n; i++) for (let k = 0; k < n; k++) { const v = (r() - 0.5) * noise; x.fillStyle = `rgb(${(((col >> 16) & 255) + v) | 0},${(((col >> 8) & 255) + v) | 0},${((col & 255) + v) | 0})`; x.fillRect(i, k, 1, 1) }
  return pixelTexture(THREE, c)
}

// value noise 0..1 on a coarse grid, bilinear (used for low-frequency blotches and wood grain)
function vnoise(seed, gw, gh) {
  const r = rng(seed), g = Array.from({ length: gw * gh }, () => r())
  return (u, v) => { const x = (((u % 1) + 1) % 1) * gw, y = (((v % 1) + 1) % 1) * gh, x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0, a = (i, j) => g[((j % gh) * gw) + (i % gw)]; const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy); return (a(x0, y0) * (1 - sx) + a(x0 + 1, y0) * sx) * (1 - sy) + (a(x0, y0 + 1) * (1 - sx) + a(x0 + 1, y0 + 1) * sx) * sy }
}

const PAINTERS = {
  // horizontal planks: tone per plank, grain lines along x, dark gaps, a knot or two
  wood(set, n, r, base) {
    const ph = Math.max(6, n >> 3), grain = vnoise(r() * 1e9, 4, n >> 1)
    for (let y = 0; y < n; y++) {
      const p = Math.floor(y / ph), tone = ((p * 37) % 11) / 11 - 0.5, gap = y % ph === 0
      for (let x = 0; x < n; x++) {
        const g = grain(x / n + p * 0.31, y / n) - 0.5, v = tone * 26 + g * 34 + (r() - 0.5) * 8 + (((x + p * 23) % n) < 1 ? -34 : 0)
        set(x, y, gap ? [base[0] * 0.45, base[1] * 0.42, base[2] * 0.4] : [base[0] + v, base[1] + v * 0.9, base[2] + v * 0.8])
      }
    }
    for (let k = 0; k < 2; k++) { const kx = (r() * n) | 0, ky = (r() * n) | 0; for (let a = -2; a <= 2; a++) for (let b = -1; b <= 1; b++) set((kx + a + n) % n, (ky + b + n) % n, [base[0] * 0.55, base[1] * 0.5, base[2] * 0.45]) }
  },
  // 4x4 tiles, 1 px grout, tone per tile, speckles
  tile(set, n, r, base) {
    const ts = n >> 2
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const tx = Math.floor(x / ts), ty = Math.floor(y / ts), grout = x % ts === 0 || y % ts === 0, tone = (((tx * 7 + ty * 13) % 9) / 9 - 0.5) * 22, hl = (x % ts === 1 || y % ts === 1) ? 10 : 0
      const v = tone + hl + (r() - 0.5) * 12
      set(x, y, grout ? [base[0] * 0.5, base[1] * 0.5, base[2] * 0.5] : [base[0] + v, base[1] + v, base[2] + v])
    }
  },
  concrete(set, n, r, base) {
    const blot = vnoise(r() * 1e9, 6, 6)
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const v = (blot(x / n, y / n) - 0.5) * 30 + (r() - 0.5) * 22 + (r() < 0.012 ? -40 : 0); set(x, y, [base[0] + v, base[1] + v, base[2] + v]) }
    let cx = (r() * n) | 0, cy = 0; for (let i = 0; i < n * 0.8; i++) { set(cx % n, cy % n, [base[0] * 0.8, base[1] * 0.8, base[2] * 0.8]); cy++; cx += r() < 0.4 ? (r() < 0.5 ? -1 : 1) : 0 }
  },
  // running-bond bricks, light mortar, tone per brick
  brick(set, n, r, base) {
    const bh = Math.max(5, n >> 3), bw = bh * 2
    for (let y = 0; y < n; y++) {
      const row = Math.floor(y / bh), off = row % 2 ? bw / 2 : 0
      for (let x = 0; x < n; x++) {
        const bx = Math.floor((x + off) / bw), mort = y % bh === 0 || (x + off) % bw === 0, tone = (((bx * 31 + row * 17) % 13) / 13 - 0.5) * 36
        const v = tone + (r() - 0.5) * 14
        set(x, y, mort ? [176 + (r() - 0.5) * 10, 170 + (r() - 0.5) * 10, 158] : [base[0] + v, base[1] + v * 0.7, base[2] + v * 0.6])
      }
    }
  },
  dirt(set, n, r, base) {
    const blot = vnoise(r() * 1e9, 5, 5)
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const v = (blot(x / n, y / n) - 0.5) * 40 + (r() - 0.5) * 26; set(x, y, [base[0] + v, base[1] + v * 0.9, base[2] + v * 0.8]) }
    for (let k = 0; k < n * 0.4; k++) { const px = (r() * n) | 0, py = (r() * n) | 0, l = r() > 0.5 ? 38 : -34; for (const [a, b] of [[0, 0], [1, 0], [0, 1]]) set((px + a) % n, (py + b) % n, [base[0] + l, base[1] + l, base[2] + l]) }
  },
  // vertical-ish tufts of two greens + brown specks
  grass(set, n, r, base) {
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const v = (r() - 0.5) * 26; set(x, y, [base[0] + v * 0.6, base[1] + v, base[2] + v * 0.5]) }
    for (let k = 0; k < n * 2.2; k++) { const px = (r() * n) | 0, py = (r() * n) | 0, l = r() > 0.5 ? 34 : -30, len = 2 + ((r() * 3) | 0); for (let i = 0; i < len; i++) set(px, (py - i + n) % n, [base[0] + l * 0.4, base[1] + l, base[2] + l * 0.3]) }
    for (let k = 0; k < n * 0.25; k++) set((r() * n) | 0, (r() * n) | 0, [110, 84, 52])
  },
  sand(set, n, r, base) {
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const rip = Math.sin((y + Math.sin(x * 0.18) * 3) * 0.55) * 7, v = rip + (r() - 0.5) * 18 + (r() < 0.02 ? -36 : 0); set(x, y, [base[0] + v, base[1] + v, base[2] + v * 0.9]) }
  },
  asphalt(set, n, r, base) {
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const v = (r() - 0.5) * 20 + (r() < 0.05 ? 34 : 0) + (r() < 0.02 ? -20 : 0); set(x, y, [base[0] + v, base[1] + v, base[2] + v]) }
  },
  carpet(set, n, r, base) {
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const w = ((x + y) & 1 ? 6 : -6) + ((x >> 2) + (y >> 2)) % 2 * 5, v = w + (r() - 0.5) * 14; set(x, y, [base[0] + v, base[1] + v, base[2] + v]) }
  },
  metal(set, n, r, base) {
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const brush = (r() - 0.5) * 8 + Math.sin(y * 1.7) * 5, panel = x % (n >> 1) === 0 || y % (n >> 1) === 0 ? -34 : 0; set(x, y, [base[0] + brush + panel, base[1] + brush + panel, base[2] + brush + panel]) }
    for (let k = 0; k < 6; k++) { const px = ((k & 1) ? 3 : n - 4), py = (k >> 1) * (n >> 1) + 3; set(px, py, [base[0] + 40, base[1] + 40, base[2] + 40]) }
  },
}
export const KINDS = Object.keys(PAINTERS)

const cache = new Map()
// tileable 128x128 texture. `color` is the hex base tone; `rep` how many times it repeats over the UV 0..1 of the mesh.
export function paint(THREE, kind, color = 0x808080, { n = 128, rep = 1, seed } = {}) {
  const key = `${kind}|${color}|${n}|${seed ?? ''}`
  let base = cache.get(key)
  if (!base) {
    const c = canvas(n, n), x = c.getContext('2d'), img = x.createImageData(n, n), d = img.data, r = rng(seed ?? (color & 0xffff) + kind.length * 977), b = rgb(color)
    const set = (px, py, col) => { const o = (py * n + px) * 4; d[o] = clamp255(col[0]); d[o + 1] = clamp255(col[1]); d[o + 2] = clamp255(col[2]); d[o + 3] = 255 }
    ;(PAINTERS[kind] || PAINTERS.concrete)(set, n, r, b)
    x.putImageData(img, 0, 0); base = c; cache.set(key, base)
  }
  return pixelTexture(THREE, base, rep)
}
// a Lambert material with a painted texture (what every set uses)
export function paintedMaterial(THREE, kind, color, opts = {}) {
  return new THREE.MeshLambertMaterial({ color: 0xffffff, map: paint(THREE, kind, color, opts) })
}

// ---- characters ---------------------------------------------------------------------------------------------------------------------
const MAX = 256
const detailCache = new WeakMap()
const mid = (a, b, k) => a + (b - a) * k

// `tex` -> a new 256x256 nearest texture: the original image downsampled (the PS2 look) + local contrast (deepens the shadows painted in
// the original: under the cheekbones, the chin, folds of the cloth) + kind-specific painted detail
export function detailCharacterTexture(THREE, tex, kind = 'cloth', size = MAX) {
  const img = tex?.image; if (!img || !(img.width > 0)) return tex
  const hit = detailCache.get(img)?.[kind]; if (hit) return hit
  const c = canvas(size, size), x = c.getContext('2d', { willReadFrequently: true })
  x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high'; x.drawImage(img, 0, 0, size, size)
  // blurred copy at 1/8 scale, stretched back: the low-pass for the local-contrast boost
  const sm = canvas(size >> 3, size >> 3), sx = sm.getContext('2d', { willReadFrequently: true }); sx.imageSmoothingEnabled = true; sx.imageSmoothingQuality = 'high'; sx.drawImage(c, 0, 0, sm.width, sm.height)
  const bl = canvas(size, size), bx = bl.getContext('2d', { willReadFrequently: true }); bx.imageSmoothingEnabled = true; bx.drawImage(sm, 0, 0, size, size)
  const out = x.getImageData(0, 0, size, size), o = out.data, lp = bx.getImageData(0, 0, size, size).data, r = rng(kind === 'skin' ? 4242 : kind === 'mixed' ? 515 : 9191), blot = vnoise(7, 8, 8)
  const clarity = kind === 'skin' ? 0.85 : kind === 'mixed' ? 0.6 : 0.5, grain = kind === 'skin' ? 9 : 5
  for (let py = 0; py < size; py++) for (let px = 0; px < size; px++) {
    const i = (py * size + px) * 4; if (o[i + 3] < 8) continue
    const lum = 0.299 * o[i] + 0.587 * o[i + 1] + 0.114 * o[i + 2], low = 0.299 * lp[i] + 0.587 * lp[i + 1] + 0.114 * lp[i + 2]
    let k = 1 + clarity * (lum - low) / Math.max(40, low)                      // local contrast: shadows deeper, highlights a touch lighter
    let add = (r() - 0.5) * grain                                                // film grain: no smooth plastic
    if (kind === 'skin' || kind === 'mixed') add += (blot(px / size, py / size) - 0.5) * 7   // slightly uneven complexion
    if (kind === 'cloth' || kind === 'mixed') {
      const m = kind === 'mixed' ? 0.5 : 1
      add += (((px + py) & 1) ? 5 : -5) * m + ((px & 3) === 0 ? -6 : 0) * m + ((py & 3) === 0 ? -4 : 0) * m   // weave: alternating threads + a darker thread every 4 px
      k *= 1 + Math.sin(py * 0.21 + Math.sin(px * 0.07) * 2.2) * 0.045 * m                                // soft shaded folds
      if (px % 64 === 0 || py % 64 === 0) k *= 0.82                                                         // stitched seams on the atlas grid
    }
    o[i] = clamp255(o[i] * k + add); o[i + 1] = clamp255(o[i + 1] * k + add); o[i + 2] = clamp255(o[i + 2] * k + add)
  }
  x.putImageData(out, 0, 0)
  const t = new THREE.CanvasTexture(c)
  t.flipY = tex.flipY; t.wrapS = tex.wrapS; t.wrapT = tex.wrapT; t.colorSpace = tex.colorSpace; t.channel = tex.channel
  t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; t.anisotropy = 1
  const m = detailCache.get(img) || {}; m[kind] = t; detailCache.set(img, m)
  void mid; return t
}

const SKIP = /hair|brow|lash|eye|teeth|tongue|cornea|mouth|beard|moustache|mustache|cap$|hat/i
const SKIN = /body|skin|head|face|hand|arm|flesh/i
// give every textured material of a rig its painted detail. `bakedClothes` = the clothes are part of the body texture (no separate garment materials)
export function detailMaterials(THREE, mats, { bakedClothes = false, skinNames = [] } = {}) {
  let n = 0
  for (const m of mats) {
    if (!m.map || !m.map.image || SKIP.test(m.name || '')) continue
    const isSkin = skinNames.some((s) => new RegExp(s, 'i').test(m.name || '')) || SKIN.test(m.name || '')
    const kind = isSkin ? (bakedClothes ? 'mixed' : 'skin') : 'cloth'
    m.map = detailCharacterTexture(THREE, m.map, kind); m.needsUpdate = true; n++
  }
  return n
}
