// ps2Cutscene: plays one cutscene script (scenes/*.json) with real .glb actors, cinematic shots, lip-sync and captions.
// Everything is a pure function of t: draw(t) can be called for any t in any order.
import * as THREE from 'three'
import { loadCharacter, loadProp } from './ps2ModelLoader.js'
import { CharacterAnimator } from './ps2Animator.js'
import { Cinematography } from './ps2Cinematography.js'
import { PS2Post } from './ps2Post.js'
import { Subtitles } from './ps2Subtitles.js'
import { buildStage } from './ps2Set.js'
import { resolveLines, talkEnergy, totalSeconds } from './ps2Timing.js'

const j = async (u) => { const r = await fetch(u); if (!r.ok) throw new Error(`${u}: ${r.status}`); return r.json() }
const smooth = (u) => { u = Math.max(0, Math.min(1, u)); return u * u * (3 - 2 * u) }

export async function createCutscene({ renderer, W, H, scenePath, lw = 405, lh = 720 }) {
  const registry = await j('assets/models/ps2/ps2Characters.json')
  const script = await j(scenePath)
  let voice = null; try { voice = await j('voice.json') } catch {}
  const { lines, real } = resolveLines(script.dialogue, voice?.lines ? voice : null)
  if (!real) console.warn(`[ps2] no matching voice.json: using estimated dialogue timing (run: node voice-cine.mjs ${scenePath})`)
  const total = totalSeconds(lines)

  const { scene, set, fx } = buildStage(THREE, script.set)
  const chars = {}, props = {}, animators = {}
  // a narrator (char "narrator"/"narrador"/"voz_en_off", or a line with offscreen: true) has a voice but NO body: never loaded, never framed
  const NARR = /^(narrator|narrador|narradora|voz_?en_?off|voiceover)$/i
  const offIds = new Set([...script.dialogue.filter((d) => NARR.test(d.char)).map((d) => d.char), ...Object.entries(script.cast).filter(([id, p]) => p.offscreen || NARR.test(id)).map(([id]) => id)])
  const isOff = (i) => !!(script.dialogue[i]?.offscreen || offIds.has(script.dialogue[i]?.char))
  const ids = [...new Set([...Object.keys(script.cast), ...script.dialogue.map((d) => d.char)])].filter((id) => !offIds.has(id))
  for (const id of ids) {
    const p = script.cast[id] || { pos: [0, 0, 0] }, c = await loadCharacter(THREE, id, registry, p)
    c.root.position.set(...p.pos); chars[id] = c; scene.add(c.root); animators[id] = new CharacterAnimator(THREE, c)
  }
  for (const [id, p] of Object.entries(script.props || {})) { const pr = await loadProp(THREE, id, registry, p); pr.root.position.set(...p.pos); if (p.rotY) pr.root.rotation.y = p.rotY; pr.spec = p; props[id] = pr; scene.add(pr.root) }
  // big creatures keep a safety distance from every actor (so the camera and the actor never end up inside them): pushed away behind the actor, never towards the lens
  const SAFE = { trex: 6, triceratops: 5, meteorite: 5, raptors_pack: 3.5 }
  for (const [id, pr] of Object.entries(props)) {
    const R = SAFE[pr.spec.prop || id]; if (!R || pr.spec.path) continue
    for (const c of Object.values(chars)) {
      const a = c.root.position, p = pr.root.position; let dx = p.x - a.x, dz = p.z - a.z
      if (Math.hypot(dx, dz) >= R) continue
      if (dz > -1) dz = -Math.max(1, Math.abs(dz)); const n = Math.hypot(dx, dz) || 1
      p.x = a.x + (dx / n) * R; p.z = a.z + (dz / n) * R; pr.spec.pos = [p.x, p.y, p.z]
      console.warn(`[ps2] prop "${id}" was closer than ${R} m to "${c.id}": moved to x ${p.x.toFixed(1)}, z ${p.z.toFixed(1)}`)
    }
  }
  const big = Object.entries(props).filter(([id, pr]) => SAFE[pr.spec.prop || id] && !pr.spec.path)   // creatures keep 3.5 m apart too (sideways)
  for (let i = 1; i < big.length; i++) for (let k = 0; k < i; k++) {
    const a = big[k][1].root.position, b = big[i][1].root.position, dx = b.x - a.x, dz = b.z - a.z
    if (Math.hypot(dx, dz) < 3.5) { b.x = a.x + (dx >= 0 ? 1 : -1) * Math.sqrt(Math.max(0, 3.5 * 3.5 - dz * dz)) + (dx >= 0 ? 0.01 : -0.01); big[i][1].spec.pos = [b.x, b.y, b.z] }
  }
  for (const [id, p] of Object.entries(script.cast)) {   // face each other; "face" may be another actor OR a prop (trex...)
    if (!chars[id]) continue
    const me = chars[id].root, to = p.face ? (chars[p.face]?.root || props[p.face]?.root)?.position : null
    if (to) me.rotation.y = Math.atan2(to.x - me.position.x, to.z - me.position.z); else me.rotation.y = p.rotY || 0
    chars[id].baseY = me.rotation.y
  }

  // ---- animation cues: speaker talks during their line, then back to idle; "react" gives listeners a clip ----------
  const cues = Object.fromEntries(ids.map((id) => [id, [{ t: 0, anim: 'idle' }]])), moves = []   // moves: an actor is placed somewhere new from time t on
  lines.forEach((l, i) => {
    const d = script.dialogue[i]
    if (!cues[l.char] || isOff(i)) { for (const [who, anim] of Object.entries(d.react || {})) if (cues[who]) { cues[who].push({ t: l.start + 0.15, anim }); if (!/fall|death/i.test(anim)) cues[who].push({ t: l.end + 0.1, anim: 'idle' }) } return }   // narrator: no body to animate
    cues[l.char].push({ t: l.start - 0.05, anim: d.anim || 'talk' })
    // a fall is a one-shot that stays down: the actor must not get back to idle at the end of the line
    if (d.then) { cues[l.char].push({ t: l.end + (d.then.dt ?? 0.1), anim: d.then.anim }); if (d.then.pos) moves.push({ char: l.char, t: l.end + (d.then.dt ?? 0.1), pos: d.then.pos, rotY: d.then.rotY }) }
    else cues[l.char].push({ t: l.end + 0.1, anim: 'idle' })
    for (const [who, anim] of Object.entries(d.react || {})) if (cues[who]) { cues[who].push({ t: l.start + 0.15, anim }); if (!/fall|death/i.test(anim)) cues[who].push({ t: l.end + 0.1, anim: 'idle' }) }
  })
  for (const a of script.anims || []) if (cues[a.char]) cues[a.char].push({ t: a.at, anim: a.anim })
  // script.moves: [{ char, at | line + offset, pos, rotY?, face? }]: the actor is placed somewhere new from that moment (use it on a cut, so the jump is never seen)
  for (const m of script.moves || []) if (cues[m.char]) { const tt = m.at ?? ((lines[Math.min(lines.length - 1, m.line ?? 0)]?.start ?? 0) + (m.offset || 0)); const to = m.face ? (chars[m.face]?.root || props[m.face]?.root)?.position : null; moves.push({ char: m.char, t: tt, pos: m.pos, rotY: to ? Math.atan2(to.x - m.pos[0], to.z - m.pos[2]) : m.rotY }) }
  // a logical name the model has no clip for falls back to idle (so nobody freezes in a T-pose)
  for (const id of ids) animators[id].setCues(cues[id].map((c) => ({ ...c, anim: animators[id].has(c.anim) || !animators[id].has('idle') ? c.anim : 'idle' })))

  // ---- shots -------------------------------------------------------------------------------------------------------
  const cine = new Cinematography(THREE, { chars, props, ...(script.set === 'jurassic' ? { wideZ: 5.6, wideY: 1.6 } : {}) })
  const shotFrom = (s, i) => {
    const l = lines[i] || lines[0], o = typeof s === 'string' ? { type: s } : s
    // the subject of a shot is always somebody who has a body: the named char, else the speaker, else the latest on-screen speaker before this line, else the first actor
    let who = chars[o.char] ? o.char : chars[l.char] && !isOff(i) ? l.char : null
    for (let k = i - 1; !who && k >= 0; k--) if (chars[lines[k].char] && !isOff(k)) who = lines[k].char
    who = who || ids[0]
    const other = o.listener || (lines[i - 1] && chars[lines[i - 1].char] && lines[i - 1].char !== who ? lines[i - 1].char : ids.find((x) => x !== who))
    switch (o.type) {
      case 'wide': return cine.wide(o)
      case 'insert': return cine.insert(o.id, o)
      case 'slowZoom': return cine.slowZoom(who, o)
      case 'overShoulder': return other && chars[other] ? cine.overShoulder(who, other, o) : cine.closeUp(who, o)
      default: return cine.closeUp(who, o)
    }
  }
  const timeline = []
  for (const s of script.shots || []) timeline.push({ at: s.line != null ? (s.line >= lines.length ? total : lines[s.line].start + (s.offset || 0) - 0.02) : s.at, shot: shotFrom(s, s.line ?? 0) })
  lines.forEach((l, i) => { if (!(script.shots || []).some((s) => s.line === i)) timeline.push({ at: l.start - 0.02, shot: shotFrom(isOff(i) ? (i % 2 ? 'slowZoom' : 'wide') : i % 2 ? 'overShoulder' : 'closeUp', i), auto: true }) })
  timeline.sort((a, b) => a.at - b.at)
  if (!timeline.length || timeline[0].at > 0.05) timeline.unshift({ at: 0, shot: cine.wide() })
  timeline.forEach((s, k) => { s.end = k + 1 < timeline.length ? timeline[k + 1].at : total })

  const cam = new THREE.PerspectiveCamera(36, lw / lh, 0.05, 80)
  const post = new PS2Post({ lw, lh })
  const subs = new Subtitles(lines)
  // props may move and appear on a timeline: path {from, to, start, end} (a pack walks across, facing where it goes), appear / vanish in seconds.
  // Library props with a userData.tick(t, { moving }) animate themselves (legs, jaw, flames) as a pure function of t.
  // any time here may be seconds or { line, offset }: it then follows the real voice timing of that dialogue line
  const tm = (v) => (v && typeof v === 'object' ? (lines[Math.min(lines.length - 1, v.line)]?.start ?? 0) + (v.offset || 0) : v)
  const place = (t) => {
    for (const pr of Object.values(props)) {
      const p = pr.spec, root = pr.root; let moving = false
      root.visible = !((p.appear != null && t < tm(p.appear)) || (p.vanish != null && t >= tm(p.vanish)))
      if (p.path) {
        const a = p.path.from || p.pos, b = p.path.to || p.pos, s = tm(p.path.start ?? 0), e = p.path.end === 'end' || p.path.end == null ? total : tm(p.path.end)
        const u = Math.max(0, Math.min(1, (t - s) / Math.max(0.01, e - s))); moving = t > s && t < e
        root.position.set(a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u)
        if (p.path.face !== false) root.rotation.y = Math.atan2(b[0] - a[0], b[2] - a[2]) + (p.rotY || 0)
      }
      if (p.topple) {   // topple: { at, rotZ? (default 90 deg: lies on its side), dur? }: after the hit it falls over and stays down on the ground
        const at = tm(p.topple.at ?? p.topple), u = Math.max(0, Math.min(1, (t - at) / (p.topple.dur || 0.5))), e = u * u * (3 - 2 * u)
        root.rotation.z = e * (p.topple.rotZ ?? Math.PI / 2); root.position.y = p.pos?.[1] ?? 0
        if (u > 0) { root.updateMatrixWorld(true); const bb = new THREE.Box3().setFromObject(root); if (!bb.isEmpty()) root.position.y += (p.pos?.[1] ?? 0) - bb.min.y + 0.02 }
      }
      root.traverse((o) => { if (o.userData?.tick) o.userData.tick(t, { moving }) })
    }
  }
  const lighting = (script.lighting || []).map((x) => ({ ...x, at: tm(x.at ?? { line: x.line ?? 0, offset: x.offset }), end: x.end === 'end' || x.end == null ? 'end' : tm(x.end) }))
  const tints = (script.tints || []).map((x) => ({ ...x, end: x.end === 'end' ? total : x.end }))

  return {
    total, lines, chars, props, scene, cam,
    draw(t, ctx) {
      place(t); fx.update(t, lighting, total)
      // actors
      const { char: speaker, e } = talkEnergy(lines, voice?.env ? voice : null, t)
      for (const id of ids) {
        const c = chars[id]; c.root.rotation.y = c.baseY + Math.sin(t * 0.9 + id.length) * 0.025   // breathing sway; clips handle the rest
        const mv = moves.findLast((m) => m.char === id && m.t <= t + 1e-6); c.root.position.set(...(mv ? mv.pos : script.cast[id]?.pos || [0, 0, 0]))
        if (mv && mv.rotY != null) c.root.rotation.y = mv.rotY
        animators[id].update(t, { talk: id === speaker ? e : 0 })
      }
      for (const x of tints) { const c = chars[x.char]; if (c) c.lerpTint(x.match || null, x.from, x.to, smooth((t - x.start) / Math.max(0.01, x.end - x.start))) }
      // camera
      const s = timeline.findLast((k) => k.at <= t + 1e-6) || timeline[0]
      cine.apply(cam, s.shot, t - s.at, s.end - s.at)
      renderer.shadowMap.enabled = false
      post.grab(renderer, scene, cam)
      post.blit(ctx, W, H)
      subs.draw(ctx, W, H, t)
      const fo = script.fadeOut || 0; if (fo && t > total - fo) { ctx.fillStyle = `rgba(0,0,0,${Math.min(1, (t - (total - fo)) / fo)})`; ctx.fillRect(0, 0, W, H) }
    },
  }
}
