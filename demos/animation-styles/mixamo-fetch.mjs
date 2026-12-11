// Downloads the PS2 cast and the six shared animations from Mixamo into assets/models/ps2/inbox/ (then run: node ps2-ingest.mjs --share-anims --force).
//   node mixamo-fetch.mjs [--only characters|animations] [--list]
// A visible Chrome window opens with a saved profile (.mixamo-profile/, git-ignored). The first time, log in to Adobe in that window yourself;
// the script notices the session and goes on by itself. Later runs reuse the session. The password is never typed by the script or sent anywhere.
// NOTE: written against Mixamo's web API as the site's own page uses it; if Mixamo changes it the script prints the raw response and stops.
// Mixamo content is licensed by Adobe for use in your projects, not for redistribution: inbox/*.fbx and the .glb files made from them stay out of git.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import cp from 'node:child_process'
import { fileURLToPath } from 'node:url'
import puppeteer from 'puppeteer'

const HERE = path.dirname(fileURLToPath(import.meta.url)), INBOX = path.join(HERE, 'assets/models/ps2/inbox')
const args = process.argv.slice(2), only = args.includes('--only') ? args[args.indexOf('--only') + 1] : null
const CAST = [
  ['actor_male_casual', ['Remy', 'David', 'Liam']], ['actor_male_worker', ['Douglas', 'Leonard', 'Joe']],
  ['actor_male_suit', ['Malcolm', 'Bryce', 'Adam']], ['actor_female_casual', ['Megan', 'Sophie', 'Claire']],
]
const ANIMS = [
  ['idle', ['Breathing Idle', 'Idle']], ['talk', ['Talking']], ['angry', ['Angry', 'Yelling']],
  ['shock', ['Terrified', 'Reacting', 'Surprised']], ['walk', ['Walking']], ['fall', ['Falling Flat Impact']],
]
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
fs.mkdirSync(INBOX, { recursive: true })

const browser = await puppeteer.launch({ headless: false, userDataDir: path.join(HERE, '.mixamo-profile'), defaultViewport: null, args: ['--window-size=1200,900'] })
const page = (await browser.pages())[0] || (await browser.newPage())
await page.goto('https://www.mixamo.com/', { waitUntil: 'domcontentloaded' })

const token = () => page.evaluate(() => localStorage.getItem('access_token')).catch(() => null)
if (!(await token())) {
  console.log('\n>>> Mixamo: no session. Log in to Adobe in the open window (the script waits up to 10 minutes and continues by itself).\n')
  for (let i = 0; i < 300 && !(await token()); i++) await sleep(2000)
  if (!(await token())) { console.error('no login detected, giving up'); await browser.close(); process.exit(1) }
  console.log('session detected')
}
await sleep(1500)

// every call goes through the page, with the site's own bearer token
const api = (p, body) => page.evaluate(async (p, body) => {
  const h = { Authorization: 'Bearer ' + localStorage.getItem('access_token'), 'X-Api-Key': 'mixamo2', Accept: 'application/json', 'Content-Type': 'application/json' }
  const r = await fetch('https://www.mixamo.com/api/v1' + p, { method: body ? 'POST' : 'GET', headers: h, body: body ? JSON.stringify(body) : undefined })
  const t = await r.text(); let j; try { j = JSON.parse(t) } catch { j = { raw: t.slice(0, 400) } }
  return { status: r.status, json: j }
}, p, body)
const must = (r, what) => { if (r.status >= 300) { console.error(`${what}: HTTP ${r.status}`, JSON.stringify(r.json).slice(0, 500)); throw new Error(what) } return r.json }

async function find(type, names) {
  for (const n of names) {
    const j = must(await api(`/products?page=1&limit=48&order=&type=${type}&query=${encodeURIComponent(n)}`), 'search ' + n)
    const hit = (j.results || []).find((x) => x.name.toLowerCase() === n.toLowerCase()) || (j.results || [])[0]
    if (hit) return { id: hit.id, name: hit.name }
    console.log(`  "${n}" not found, trying the next one`)
  }
  throw new Error('none of ' + names.join(', ') + ' found')
}
async function waitJob(characterId) {
  for (let i = 0; i < 120; i++) {
    const j = must(await api(`/characters/${characterId}/monitor`), 'monitor')
    if (j.status === 'completed') return j.job_result
    if (j.status === 'failed') throw new Error('export failed: ' + JSON.stringify(j).slice(0, 300))
    await sleep(2000)
  }
  throw new Error('export timed out')
}
async function save(url, outName) {
  const buf = Buffer.from(await (await fetch(url)).arrayBuffer()), out = path.join(INBOX, outName + '.fbx')
  if (buf.slice(0, 2).toString() === 'PK') {   // zip (character + textures): take the .fbx inside
    const tmp = fs.mkdtempSync(path.join(process.env.CLAUDE_JOB_DIR || os.tmpdir(), 'mixamo-'))
    fs.writeFileSync(path.join(tmp, 'x.zip'), buf); cp.execFileSync('unzip', ['-o', '-q', path.join(tmp, 'x.zip'), '-d', path.join(tmp, 'x')])
    const f = fs.readdirSync(path.join(tmp, 'x')).find((n) => n.toLowerCase().endsWith('.fbx')); if (!f) throw new Error('no .fbx in the zip')
    fs.copyFileSync(path.join(tmp, 'x', f), out); fs.rmSync(tmp, { recursive: true, force: true })
  } else fs.writeFileSync(out, buf)
  console.log(`  saved ${path.relative(HERE, out)} (${(fs.statSync(out).size / 1e6).toFixed(1)} MB)`)
}

let lastChar = null; const report = []
if (only !== 'animations') for (const [file, names] of CAST) {
  const c = await find('Character', names); console.log(`${file}: ${c.name}`)
  must(await api('/animations/export', { character_id: c.id, preferences: { format: 'fbx7_2019', mesh_motionpack: 't-pose' }, product_name: c.name, type: 'Character' }), 'export character')
  await save(await waitJob(c.id), file); lastChar = c; report.push(`${file} <- ${c.name}`)
}
if (only !== 'characters') {
  lastChar ||= await find('Character', CAST[CAST.length - 1][1])
  must(await api('/characters/update_primary', { primary_character_id: lastChar.id }), 'set primary character')
  for (const [file, names] of ANIMS) {
    const a = await find('Motion%2CMotionPack', names); console.log(`${file}: ${a.name}`)
    const d = must(await api(`/products/${a.id}?similar=0&character_id=${lastChar.id}`), 'animation details').details
    const g = d.gms_hash, params = (g.params || []).map((p) => p[1]).join(',')
    must(await api('/animations/export', {
      character_id: lastChar.id, product_name: a.name, type: 'Motion',
      gms_hash: [{ ...g, params, 'arm-space': 0, inplace: false, mirror: false, trim: [0, 100], overdrive: 0 }],
      preferences: { format: 'fbx7_2019', fps: '30', reducekf: '0', skin: 'false' },
    }), 'export animation')
    await save(await waitJob(lastChar.id), file); report.push(`${file}.fbx <- ${a.name} (without skin, 30 fps)`)
  }
}
console.log('\nDownloaded:\n  ' + report.join('\n  ') + '\n\nNext: node ps2-ingest.mjs --share-anims --force')
await browser.close()
