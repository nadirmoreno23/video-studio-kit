// node render.cjs stills 1,5,9        pictures at those seconds of the whole video, in stills/
// node render.cjs video               the video, at out/video.mp4
// node render.cjs video --audio a.mp3 the same, with that sound on it
// node render.cjs mix                  only the audio: dialogue + the scene's cine.audio (bgm -22 dB + sfx) -> out/mix.wav (free, no video)
// cine.audio in the scene json is mixed in automatically (add --no-music to skip it); see lib/ps2/ps2Audio.js
// add --story stories/x.json to play another story than story.json
const http = require('http'), fs = require('fs'), path = require('path'), cp = require('child_process')
let puppeteer
try { puppeteer = require('puppeteer') } catch { console.error('Run: npm i'); process.exit(1) }
const si = process.argv.indexOf('--story'), STORY = si > 0 ? process.argv[si + 1] : ''   // node render.cjs video --story stories/x.json
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.glb': 'model/gltf-binary', '.gltf': 'model/gltf+json', '.bin': 'application/octet-stream', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.wasm': 'application/wasm', '.mp3': 'audio/mpeg' }
const server = http.createServer((q, s) => {
  const f = path.join(__dirname, decodeURIComponent(q.url.split('?')[0]).replace(/^\/$/, '/index.html'))
  fs.readFile(f, (e, b) => { if (e) { s.writeHead(404); return s.end() } s.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' }); s.end(b) })
})
;(async () => {
  await new Promise((r) => server.listen(0, r))
  const gl = process.platform === 'darwin' ? '--use-angle=metal' : '--use-angle=swiftshader'
  // 'shell' = chrome-headless-shell (the old headless mode): it does not need a live display/compositor, so stills never hang when the screen is
  // locked or asleep or the job runs in the background. Falls back to the new headless if the shell build is not installed.
  const opts = { protocolTimeout: 300000, args: ['--enable-webgl', '--ignore-gpu-blocklist', gl, '--enable-unsafe-swiftshader'] }
  const b = await puppeteer.launch({ ...opts, headless: 'shell' }).catch(() => puppeteer.launch({ ...opts, headless: true }))
  const p = await b.newPage()
  p.on('console', (m) => { const x = m.text(); if (/^\[ps2\]/.test(x)) console.log(x) })
  p.on('pageerror', (e) => { console.error('PAGE ERROR:', e.message); process.exit(1) })
  await p.setViewport({ width: 1920, height: 1920 })
  await p.goto(`http://localhost:${server.address().port}/index.html${STORY ? '?story=' + encodeURIComponent(STORY) : ''}`, { waitUntil: 'networkidle2' })
  await p.waitForFunction(() => window.READY || window.FAILED, { timeout: 120000 })
  const failed = await p.evaluate(() => window.FAILED)
  if (failed) { console.error(failed); process.exit(1) }
  const [w, h] = await p.evaluate(() => window.SIZE)
  await p.setViewport({ width: w, height: h })
  const dur = await p.evaluate(() => window.DUR)
  const mode = process.argv[2]
  // the scene's cine.audio (music bed + effects) goes under the dialogue: mixed once here, so the video and `mix` get the same sound
  const audioFor = async (voiceFile) => {
    if (process.argv.includes('--no-music')) return voiceFile
    let scene = null
    try { const st = JSON.parse(fs.readFileSync(path.join(__dirname, STORY || 'story.json'), 'utf8')), b = st.beats.find((x) => x.cine); scene = b ? JSON.parse(fs.readFileSync(path.join(__dirname, b.cine), 'utf8')) : null } catch {}
    if (!scene?.audio) return voiceFile
    const A = await import('./lib/ps2/ps2Audio.js'), T = await import('./lib/ps2/ps2Timing.js')
    let voice = null; try { voice = JSON.parse(fs.readFileSync(path.join(__dirname, 'voice.json'), 'utf8')) } catch {}
    const { lines } = T.resolveLines(scene.dialogue || [], voice?.lines ? voice : null)
    fs.mkdirSync('out', { recursive: true })
    const m = A.mixAudio({ ffmpeg: A.findFfmpeg(), voice: voiceFile, dur, audio: scene.audio, lines, out: path.join('out', 'mix.wav') })
    if (!m) return voiceFile
    console.log(`Audio mix: out/mix.wav ${m.seconds.toFixed(1)}s (dialogue${m.bgm ? ` + ${m.bgm} at ${scene.audio.bgm?.gainDb ?? A.DEFAULT_BGM_DB} dB` : ''}${m.sfx ? ` + ${m.sfx} sfx` : ''})`)
    return m.file
  }
  if (mode === 'mix') {
    const ai = process.argv.indexOf('--audio'), f = await audioFor(ai > 0 ? process.argv[ai + 1] : (fs.existsSync('voice.wav') ? 'voice.wav' : null))
    console.log(f ? `Audio: ${f}` : 'This scene has no cine.audio: nothing to mix.')
  } else if (mode === 'stills') {
    fs.mkdirSync('stills', { recursive: true })
    for (const t of process.argv[3].split(',').map(Number)) {
      await p.evaluate((v) => window.seek(v), t)
      const file = `stills/t${t.toFixed(2).padStart(6, '0')}.jpg`
      await p.screenshot({ path: file, type: 'jpeg', quality: 88 })
      console.log(file)
    }
    console.log(`Stills in stills/. The story runs ${dur.toFixed(1)}s.`)
  } else {
    fs.mkdirSync('out', { recursive: true })
    const n = Math.round(dur * 30), ai = process.argv.indexOf('--audio')
    const audioFile = await audioFor(ai > 0 ? process.argv[ai + 1] : null)
    const args = ['-v', 'error', '-y', '-f', 'image2pipe', '-c:v', 'mjpeg', '-framerate', '30', '-i', '-']
    if (audioFile) args.push('-i', audioFile, '-c:a', 'aac', '-b:a', '192k', '-shortest')
    args.push(...(process.platform === 'darwin' ? ['-c:v', 'h264_videotoolbox', '-b:v', '16M'] : ['-c:v', 'libx264', '-preset', 'medium', '-crf', '17']), '-pix_fmt', 'yuv420p', '-movflags', '+faststart', 'out/video.mp4')
    const ff = cp.spawn('ffmpeg', args, { stdio: ['pipe', 'inherit', 'inherit'] })
    for (let i = 0; i < n; i++) {
      await p.evaluate((v) => window.seek(v), i / 30)
      const s = await p.screenshot({ type: 'jpeg', quality: 96 })
      if (!ff.stdin.write(s)) await new Promise((r) => ff.stdin.once('drain', r))
      if (i % 60 === 0) console.log(`frame ${i}/${n}`)
    }
    ff.stdin.end()
    await new Promise((r) => ff.on('close', r))
    console.log('Video: out/video.mp4')
  }
  await b.close(); server.close()
})().catch((e) => { console.error(e); process.exit(1) })
