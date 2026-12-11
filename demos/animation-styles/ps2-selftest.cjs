// node ps2-selftest.cjs [path/to/some.glb]   Checks the PS2 engine on a real .glb: normalisation, PS2 materials, tint,
// and that the pose at time t is identical no matter what was drawn before (frame-order independence).
const http = require('http'), fs = require('fs'), path = require('path')
const puppeteer = require('puppeteer')
const glb = process.argv[2]
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.glb': 'model/gltf-binary', '.wasm': 'application/wasm' }
const server = http.createServer((q, s) => {
  const f = path.join(__dirname, decodeURIComponent(q.url.split('?')[0]).replace(/^\/$/, '/index.html'))
  fs.readFile(f, (e, b) => { if (e) { s.writeHead(404); return s.end() } s.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' }); s.end(b) })
})
;(async () => {
  await new Promise((r) => server.listen(0, r))
  const b = await puppeteer.launch({ headless: true, args: ['--enable-webgl', '--ignore-gpu-blocklist', '--use-angle=metal'] })
  const p = await b.newPage(); p.on('pageerror', (e) => { console.error('PAGE ERROR', e.message); process.exit(1) })
  await p.goto(`http://localhost:${server.address().port}/index.html?story=stories/empty.json`)
  const r = await p.evaluate(async (glbPath) => {
    const THREE = await import('three'), L = await import('./lib/ps2/ps2ModelLoader.js'), A = await import('./lib/ps2/ps2Animator.js')
    const reg = await (await fetch('assets/models/ps2/ps2Characters.json')).json()
    reg.characters.t = { ...reg.characters.barry, modelPath: glbPath || 'missing.glb', targetHeight: 1.75, animations: { idle: 'idle_A2', talk: 'walk_A1' } }
    const out = {}, c = await L.loadCharacter(THREE, 't', reg), box = new THREE.Box3().setFromObject(c.root, true)
    out.fallback = c.fallback; out.height = +(box.max.y - box.min.y).toFixed(3); out.feetY = +box.min.y.toFixed(3)
    let nearest = true, matte = true
    c.root.traverse((o) => { if (!o.isMesh) return; for (const m of [].concat(o.material)) { if (m.map && (m.map.minFilter !== THREE.NearestFilter || m.map.magFilter !== THREE.NearestFilter || m.map.generateMipmaps || m.map.anisotropy !== 1)) nearest = false; if (!(m.isMeshPhongMaterial && m.shininess === 6)) matte = false } })
    out.nearestTextures = nearest; out.matteMaterials = matte
    c.setTint('*', '#ff0000'); const col = c.mats[0].color.getHexString(); c.resetTint('*'); out.tintWorks = col === 'ff0000'
    const a = new A.CharacterAnimator(THREE, c); a.setCues([{ t: 0, anim: 'idle' }, { t: 1, anim: 'talk' }])
    const names = []; c.root.traverse((o) => { if (o.isBone) names.push(o.name) })
    const md = (x, y) => Math.max(...x.map((v, i) => Math.abs(v - y[i])))
    const snap = () => { const v = []; c.root.traverse((o) => { if (o.isBone) v.push(...o.quaternion.toArray()) }); return v }
    a.update(1.4, { talk: 0 }); const s1 = snap(); a.update(9.9, { talk: 1 }); a.update(0.2, { talk: 0 }); a.update(1.4, { talk: 0 }); const s2 = snap()
    a.update(1.4, { talk: 0 }); const s3 = snap(); a.update(1.4, { talk: 0 }); const s4 = snap(); out.s1s3 = md(s1, s3); out.s3s4 = md(s3, s4); out.s2s4 = md(s2, s4)
    out.maxPoseDiff = Math.max(...s1.map((x, i) => Math.abs(x - s2[i]))); out.orderIndependent = out.maxPoseDiff < 1e-5; out.worst = names.map((n, i) => [n, Math.max(...[0, 1, 2, 3].map((k) => Math.abs(s1[i * 4 + k] - s2[i * 4 + k])))]).sort((a, b) => b[1] - a[1]).slice(0, 4); out.bones = s1.length / 4; out.hasMorph = a.hasMorph
    a.update(1.4, { talk: 0 }); const q0 = snap(); a.update(1.4, { talk: 1 }); const q1 = snap()
    out.lipSyncMoves = q0.some((x, i) => Math.abs(x - q1[i]) > 1e-6); out.animationMoves = (a.update(1.2, {}), snap()).some((x, i) => Math.abs(x - s1[i]) > 1e-6)
    return out
  }, glb || '')
  console.log(JSON.stringify(r, null, 1)); await b.close(); server.close()
})().catch((e) => { console.error(e); process.exit(1) })
