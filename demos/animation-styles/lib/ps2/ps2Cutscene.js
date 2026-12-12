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
import { BlobShadows } from './ps2Lighting.js'
import { LIB, makeProp } from './ps2Props.js'
import { resolveBoneName } from './ps2Rig.js'

const j = async (u) => { const r = await fetch(u); if (!r.ok) throw new Error(`${u}: ${r.status}`); return r.json() }
const smooth = (u) => { u = Math.max(0, Math.min(1, u)); return u * u * (3 - 2 * u) }
const angDiff = (a, b) => { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d }   // shortest turn from a to b
//
// SCRIPT KEYS (besides cast / props / dialogue / shots / anims / tints / lighting / moves, see PS2-CINEMATICS.md):
//   set, env { time, fog }       the stage and its time of day
//   actions: [                    physical acting on the timeline (at: seconds, or { line, offset }):
//     { do: 'moveTo',     char, to: [x,y,z] | 'actorId' | 'propId', at, dur?, speed?, face?: id }   walks there (walk clip), turns to `face` on arrival
//     { do: 'lookAt',     char, target: 'actorId' | 'propId' | [x,y,z], at, dur? }                   turns the body towards it
//     { do: 'handPropTo', from: 'actorId', to: 'actorId' | 'propId' | [x,y,z], prop: 'phone', at, dur?, bone? }   hands an accessory over (or puts it down)
//   ]
//   pace: 'fast' (default: a cut every 1.0-1.5 s) | 'normal' (<= 3 s) | 'slow' (only the written shots)   shot.hold = true keeps one shot whole
//   bloom: { threshold, radius, strength } | false      protagonist: 'actorId' (who the camera favours on narrator lines)
//   audio: { bgm, sfx } is mixed by render.cjs (lib/ps2/ps2Audio.js), not here

export async function createCutscene({ renderer, W, H, scenePath, lw = 405, lh = 720 }) {
  const registry = await j('assets/models/ps2/ps2Characters.json')
  const script = await j(scenePath)
  script.cast = script.cast || {}; script.dialogue = script.dialogue || []
  let stageMeta = {}; try { stageMeta = (await j('lib/ps2/ps2Stages.json')).stages || {} } catch {}
  let voice = null; try { voice = await j('voice.json') } catch {}
  const { lines, real } = resolveLines(script.dialogue, voice?.lines ? voice : null)
  if (!real) console.warn(`[ps2] no matching voice.json: using estimated dialogue timing (run: node voice-cine.mjs ${scenePath})`)
  const total = totalSeconds(lines)

  const { scene, set, fx, ground, bounds, focus } = buildStage(THREE, script.set, script.env)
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
  // contact shadows: a soft disc under every actor and grounded prop (no more floating)
  const shadows = new BlobShadows(THREE, scene, ground)
  for (const c of Object.values(chars)) shadows.add(c.root, { size: 0.95 })
  for (const pr of Object.values(props)) if (!pr.spec.noShadow) shadows.add(pr.root)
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

  // any time here may be seconds or { line, offset }: it then follows the real voice timing of that dialogue line
  const tm = (v) => (v && typeof v === 'object' ? (lines[Math.min(lines.length - 1, v.line)]?.start ?? 0) + (v.offset || 0) : v)
  const atOf = (a) => (a.at != null ? tm(a.at) : a.line != null ? tm({ line: a.line, offset: a.offset }) : 0)
  const V3 = (a) => new THREE.Vector3(a[0], a[1], a[2])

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
  for (const a of script.anims || []) if (cues[a.char]) cues[a.char].push({ t: atOf(a), anim: a.anim })
  // script.moves: [{ char, at | line + offset, pos, rotY?, face? }]: the actor is placed somewhere new from that moment (use it on a cut, so the jump is never seen)
  for (const m of script.moves || []) if (cues[m.char]) { const tt = m.at ?? ((lines[Math.min(lines.length - 1, m.line ?? 0)]?.start ?? 0) + (m.offset || 0)); const to = m.face ? (chars[m.face]?.root || props[m.face]?.root)?.position : null; moves.push({ char: m.char, t: tt, pos: m.pos, rotY: to ? Math.atan2(to.x - m.pos[0], to.z - m.pos[2]) : m.rotY }) }

  // ---- physical acting: moveTo / lookAt / handPropTo ----------------------------------------------------------------------------
  // Position and facing of every actor are pure functions of t: a track of events (teleports from `moves`, walks from `moveTo`) and a list of
  // yaw turns (walks turn towards where they go, lookAt turns towards a target). Resolved once here, in time order.
  const actions = (script.actions || []).filter((a) => a && (a.do || a.type)).map((a) => ({ ...a, do: String(a.do || a.type), t: atOf(a) })).sort((a, b) => a.t - b.t)
  const castPos = (id) => script.cast[id]?.pos || [0, 0, 0]
  const track = Object.fromEntries(ids.map((id) => [id, []])), yawEv = Object.fromEntries(ids.map((id) => [id, []]))
  for (const m of moves) { track[m.char]?.push({ t: m.t, k: 'set', pos: m.pos }); if (m.rotY != null) yawEv[m.char]?.push({ t: m.t, dur: 0, to: m.rotY }) }
  const posAt = (id, t) => {
    let cur = castPos(id)
    for (const e of [...(track[id] || [])].sort((a, b) => a.t - b.t)) {
      if (e.t > t + 1e-6) break
      if (e.k === 'set') cur = e.pos
      else { const u = Math.max(0, Math.min(1, (t - e.t) / e.dur)); cur = t >= e.t + e.dur ? e.to : [e.from[0] + (e.to[0] - e.from[0]) * u, e.from[1] + (e.to[1] - e.from[1]) * u, e.from[2] + (e.to[2] - e.from[2]) * u] }
    }
    return cur
  }
  const refPos = (ref, t) => (Array.isArray(ref) ? ref : chars[ref] ? posAt(ref, t) : props[ref] ? [props[ref].root.position.x, props[ref].root.position.y, props[ref].root.position.z] : null)
  const yawTo = (from, to) => Math.atan2(to[0] - from[0], to[2] - from[2])
  const walks = []
  for (const a of actions) {
    if (a.do === 'handPropTo') continue
    if (!chars[a.char]) { console.warn(`[ps2] action ${a.do}: "${a.char}" is not on stage`); continue }
    if (a.do === 'moveTo') {
      const from = posAt(a.char, a.t), tp = refPos(a.to, a.t); if (!tp) { console.warn(`[ps2] moveTo: unknown target ${JSON.stringify(a.to)}`); continue }
      let to = [tp[0], from[1], tp[2]]
      if (!Array.isArray(a.to)) { const dx = tp[0] - from[0], dz = tp[2] - from[2], n = Math.hypot(dx, dz) || 1, stand = a.stand ?? 0.95; to = [tp[0] - (dx / n) * stand, from[1], tp[2] - (dz / n) * stand] }   // stop in front of the person / prop, not inside
      else if (Number.isFinite(tp[1])) to[1] = tp[1]
      const dist = Math.hypot(to[0] - from[0], to[2] - from[2]), dur = Math.max(0.4, a.dur ?? dist / (a.speed || 1.4))
      track[a.char].push({ t: a.t, k: 'walk', from, to, dur }); walks.push({ char: a.char, t: a.t, dur })
      if (dist > 0.05) yawEv[a.char].push({ t: a.t, dur: 0.25, to: yawTo(from, to) })
      if (a.face) { const fp = refPos(a.face, a.t + dur); if (fp) yawEv[a.char].push({ t: a.t + dur, dur: 0.3, to: yawTo(to, fp) }) }
    } else if (a.do === 'lookAt') {
      const from = posAt(a.char, a.t), tp = refPos(a.target ?? a.to, a.t); if (!tp) { console.warn(`[ps2] lookAt: unknown target ${JSON.stringify(a.target ?? a.to)}`); continue }
      yawEv[a.char].push({ t: a.t, dur: a.dur ?? 0.35, to: yawTo(from, tp) })
    }
  }
  for (const id of ids) { let prev = chars[id].baseY; yawEv[id].sort((a, b) => a.t - b.t); for (const e of yawEv[id]) { e.from = prev; prev = e.to } }
  const yawAt = (id, t) => { const e = yawEv[id].findLast((x) => x.t <= t + 1e-6); if (!e) return chars[id].baseY; return e.from + angDiff(e.from, e.to) * (e.dur > 0 ? smooth((t - e.t) / e.dur) : 1) }
  const speaking = (id, t) => lines.some((l, i) => l.char === id && !isOff(i) && t >= l.start - 0.05 && t <= l.end + 0.1)
  for (const w of walks) {   // the walk clip plays for the whole walk (it wins over talk/idle cues inside it), then talk or idle again
    cues[w.char] = cues[w.char].filter((c) => !(c.t > w.t - 1e-6 && c.t < w.t + w.dur))
    cues[w.char].push({ t: w.t, anim: 'walk' }, { t: w.t + w.dur + 0.02, anim: speaking(w.char, w.t + w.dur + 0.02) ? 'talk' : 'idle' })
  }
  // a logical name the model has no clip for falls back to idle (so nobody freezes in a T-pose)
  for (const id of ids) animators[id].setCues(cues[id].map((c) => ({ ...c, anim: animators[id].has(c.anim) || !animators[id].has('idle') ? c.anim : 'idle' })))

  // handPropTo: the accessory leaves one actor's hand, flies in an arc and lands in another's hand (or on a spot of the set). One holder per
  // (actor, accessory); which one is visible, and where the flying copy is, are functions of t.
  const holders = {}, chains = {}
  const holderOf = (cid, name, bone) => {
    const key = `${cid}|${name}`; if (key in holders) return holders[key]
    const ch = chars[cid]; let h = ch.attached.find((x) => x.prop === name)?.holder || null
    if (!h && LIB[name]) h = ch.attachProp({ prop: name, ...(bone ? { bone } : {}) })
    return (holders[key] = h || null)
  }
  for (const a of actions.filter((x) => x.do === 'handPropTo')) {
    const name = a.prop; if (!name || !LIB[name]) { console.warn(`[ps2] handPropTo: unknown accessory "${name}"`); continue }
    if (!chars[a.from]) { console.warn(`[ps2] handPropTo: "${a.from}" is not on stage`); continue }
    const toChar = chars[a.to] ? a.to : null, place = toChar ? null : refPos(a.to, a.t)
    if (!toChar && !place) { console.warn(`[ps2] handPropTo: unknown destination ${JSON.stringify(a.to)}`); continue }
    const fh = holderOf(a.from, name, a.fromBone), th = toChar ? holderOf(toChar, name, a.bone) : null
    ;(chains[name] ||= []).push({ t: a.t, dur: Math.max(0.2, a.dur ?? 0.55), from: a.from, toChar, place: place ? V3(place).add(new THREE.Vector3(0, a.lift ?? 0.06, 0)) : null, fh, th, fly: makeProp(THREE, name) })
  }
  for (const ch of Object.values(chains)) { ch.sort((a, b) => a.t - b.t); for (const p of ch) { p.fly.visible = false; scene.add(p.fly) } }
  const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _sa = new THREE.Vector3(), _sb = new THREE.Vector3(), _qa = new THREE.Quaternion(), _qb = new THREE.Quaternion()
  const passes = (t) => {
    for (const [name, ch] of Object.entries(chains)) {
      let owner = ch[0].from
      for (const p of ch) if (t >= p.t + p.dur) owner = p.toChar
      for (const [key, h] of Object.entries(holders)) if (key.endsWith(`|${name}`) && h) h.visible = key === `${owner}|${name}`
      for (const p of ch) {
        const fl = p.fly, inFlight = t >= p.t && t < p.t + p.dur, landed = !p.toChar && t >= p.t + p.dur
        fl.visible = inFlight || landed
        if (!fl.visible || !p.fh) continue
        p.fh.getWorldScale(_sa); p.fh.getWorldQuaternion(_qa)
        if (inFlight) {
          const u = smooth((t - p.t) / p.dur); p.fh.getWorldPosition(_a)
          if (p.th) { p.th.getWorldPosition(_b); p.th.getWorldScale(_sb); p.th.getWorldQuaternion(_qb) } else { _b.copy(p.place); _sb.copy(_sa); _qb.copy(_qa) }
          fl.position.lerpVectors(_a, _b, u); fl.position.y += Math.sin(u * Math.PI) * 0.14; fl.scale.lerpVectors(_sa, _sb, u); fl.quaternion.slerpQuaternions(_qa, _qb, u)
        } else { fl.position.copy(p.place); fl.scale.copy(_sa); fl.quaternion.copy(_qa) }
      }
    }
  }

  // ---- shots -------------------------------------------------------------------------------------------------------
  const cine = new Cinematography(THREE, { chars, props, set, bounds, focus, ground, aspect: lw / lh, ...(stageMeta[script.set]?.cam || {}) })
  const protagonist = chars[script.protagonist] ? script.protagonist : ids[0] || null            // whom the camera favours when nobody on screen speaks
  const propVisibleAt = (pr, t) => !((pr.spec.appear != null && t < tm(pr.spec.appear)) || (pr.spec.vanish != null && t >= tm(pr.spec.vanish)))
  // the "active" prop of a moment: a visible one named in the line, else the first visible one (so narrator lines show what is being talked about)
  const activeProp = (t, text = '', any = false) => {
    const vis = Object.entries(props).filter(([, pr]) => propVisibleAt(pr, t)), say = String(text).toLowerCase()
    const named = vis.find(([id, pr]) => [id, pr.spec.prop || id].some((n) => say.includes(String(n).toLowerCase().replace(/_/g, ' ')) || say.includes(String(n).toLowerCase())))
    return (named || (any ? vis[0] : null))?.[0] || null
  }
  const heldItem = (who) => (chars[who]?.attached || []).find((a) => LIB[a.prop]?.kind === 'hand')?.prop || null
  const shotFrom = (s, i) => {
    const l = lines[i] || lines[0], o = typeof s === 'string' ? { type: s } : s
    // the subject of a shot is always somebody who has a body: the named char, else the speaker, else (narrator) the protagonist, else the latest on-screen speaker, else the first actor
    let who = chars[o.char] ? o.char : chars[l.char] && !isOff(i) ? l.char : null
    if (!who && protagonist && isOff(i)) who = protagonist
    for (let k = i - 1; !who && k >= 0; k--) if (chars[lines[k].char] && !isOff(k)) who = lines[k].char
    who = who || ids[0] || null
    const other = o.listener || (lines[i - 1] && chars[lines[i - 1].char] && lines[i - 1].char !== who ? lines[i - 1].char : ids.find((x) => x !== who))
    switch (o.type) {
      case 'wide': return cine.wide(o)
      case 'insert': {
        // a scene prop, an actor's hand / mouth / chest (of + part), an accessory wherever it is (item / id = 'phone'), else: the active prop, else the speaker's hand
        const sub = o.id ?? o.item
        if (sub && (props[sub] || o.pos)) return cine.insert(sub, o)
        if (sub && chars[sub]) return cine.insert(null, { ...o, of: sub })
        if (sub) return cine.insert(sub, { ...o, item: o.item || sub })
        if (o.of || o.part) return cine.insert(null, { ...o, of: chars[o.of] ? o.of : who })
        const ap = activeProp(l.start, l.text, !who); if (ap) return cine.insert(ap, o)                // a prop the line talks about (or any visible one if nobody is on stage)
        return who ? cine.insert(null, { ...o, of: who, part: o.part || 'rightHand', item: heldItem(who) || undefined }) : cine.wide(o)
      }
      case 'slowZoom': return who ? cine.slowZoom(who, o) : cine.wide(o)
      case 'overShoulder': return other && chars[other] ? cine.overShoulder(who, other, o) : who ? cine.closeUp(who, o) : cine.wide(o)
      default: return who ? cine.closeUp(who, o) : cine.wide(o)
    }
  }
  const timeline = []
  for (const s of script.shots || []) { const at = s.at != null ? tm(s.at) : s.line != null ? (s.line >= lines.length ? total : lines[s.line].start + (s.offset || 0) - 0.02) : 0; timeline.push({ at, i: s.line != null ? Math.min(s.line, lines.length - 1) : -1, shot: shotFrom(s, s.line ?? 0), hold: !!s.hold }) }
  let narr = 0
  lines.forEach((l, i) => {
    if (timeline.some((k) => Math.abs(k.at - (l.start - 0.02)) < 0.3)) return                 // a written shot already opens this line
    // narrator lines have no body: the camera goes to the protagonist, to the prop being talked about, or wide (never to the origin)
    const o = isOff(i) ? [{ type: 'slowZoom' }, { type: 'insert' }, { type: 'wide' }][narr++ % 3] : i % 2 ? { type: 'overShoulder' } : { type: 'closeUp' }
    timeline.push({ at: l.start - 0.02, i, shot: shotFrom(o, i), auto: true })
  })
  timeline.sort((a, b) => a.at - b.at)
  if (!timeline.length || timeline[0].at > 0.05) timeline.unshift({ at: 0, i: -1, shot: cine.wide() })
  timeline.forEach((s, k) => { s.end = k + 1 < timeline.length ? timeline[k + 1].at : total })
  // FAST MONTAGE: no shot lasts longer than ~1.5 s (script.pace: 'fast' default | 'normal' <= 3 s | 'slow' none). Longer ones are cut every 1.0-1.5 s into
  // coverage of the same moment: over-the-shoulder, an extreme insert on the hand / object, the other side of the face, a wide, a push-in.
  const maxShot = { fast: 1.5, normal: 3.2, slow: 1e9 }[script.pace ?? 'fast'] ?? 1.5
  const lineAt = (t) => { let k = 0; lines.forEach((l, i) => { if (l.start - 0.3 <= t) k = i }); return k }
  const coverage = (i, t) => {
    const off = isOff(i), who = chars[lines[i]?.char] && !off ? lines[i].char : protagonist, ap = activeProp(t, lines[i]?.text, !who), item = who ? heldItem(who) : null
    return off
      ? [ap ? { type: 'insert', id: ap } : who ? { type: 'insert', of: who, part: item ? undefined : 'rightHand', item: item || undefined } : { type: 'wide' }, { type: 'wide' }, { type: 'slowZoom' }, ap ? { type: 'insert', id: ap, dist: 1.2 } : { type: 'closeUp', side: -0.3 }]
      : [{ type: 'overShoulder' }, who ? { type: 'insert', of: who, part: item ? undefined : 'rightHand', item: item || undefined } : { type: 'wide' }, { type: 'closeUp', side: -0.32, dist: 1.5 }, { type: 'wide' }, { type: 'slowZoom', from: 1.9, to: 1.2 }, ap ? { type: 'insert', id: ap } : { type: 'overShoulder', side: -0.45 }]
  }
  const cut = []
  for (const k of timeline) {
    const dur = k.end - k.at, long = dur > maxShot * 1.12 && !k.hold && !(k.shot.type === 'slowZoom' && dur <= 3.2 && maxShot > 1.5)
    if (!long) { cut.push(k); continue }
    const n = Math.max(2, Math.round(dur / 1.3)), len = dur / n, i = k.i >= 0 ? k.i : lineAt(k.at), cov = coverage(i, k.at); let prev = k.shot.type
    for (let j = 0; j < n; j++) {
      let shot = k.shot
      if (j > 0) { let g = 0, c = cov[(j - 1) % cov.length]; while (c.type === prev && c.type !== 'insert' && g++ < cov.length) c = cov[(j - 1 + g) % cov.length]; shot = shotFrom(c, i); prev = c.type }
      cut.push({ at: k.at + j * len, end: k.at + (j + 1) * len, i, shot, auto: true })
    }
  }
  timeline.length = 0; timeline.push(...cut)

  const cam = new THREE.PerspectiveCamera(36, lw / lh, 0.05, 80)
  const post = new PS2Post({ lw, lh, bloom: script.bloom })
  const subs = new Subtitles(lines)
  // props may move and appear on a timeline: path {from, to, start, end} (a pack walks across, facing where it goes), appear / vanish in seconds.
  // Library props with a userData.tick(t, { moving }) animate themselves (legs, jaw, flames) as a pure function of t.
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
        const c = chars[id], p = posAt(id, t); c.root.position.set(p[0], p[1], p[2])
        c.root.rotation.y = yawAt(id, t) + Math.sin(t * 0.9 + id.length) * 0.025   // breathing sway; clips handle the rest
        animators[id].update(t, { talk: id === speaker ? e : 0 })
      }
      for (const x of tints) { const c = chars[x.char]; if (c) c.lerpTint(x.match || null, x.from, x.to, smooth((t - x.start) / Math.max(0.01, x.end - x.start))) }
      scene.updateMatrixWorld(true); passes(t); shadows.update()                       // hand-overs follow the hands; blob shadows follow actors and props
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
