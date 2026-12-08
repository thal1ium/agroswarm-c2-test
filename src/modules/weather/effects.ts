/**
 * The module's tick hook (design §6). Runs after the core simulator tick, also during
 * an e-stop, never while the simulation is paused.
 */
import { toLocal } from '@/lib/geo'
import { useOpsStore } from '@/stores/ops'
import { AIR_STATUSES, sectorCenter } from './context'
import { levelRank } from './engine/impact'
import { hasHail, inCorridor, inHazard, isFinished, lifeLeftMin, rainNextMm, rainRateAt, windAt } from './engine/storm'
import { DAMAGE_WIND_MS, stormNoun } from './presets'
import { useWeatherStore } from './store'
import { recordHistory } from './engine/track'
import { hailOverBase, recordConsequence, syncStormEvent, tagCoreEvent } from './stormEvents'
import { shapeBounds, toFrame } from './engine/geometry'
import { plain, recheck } from './planner'
import { clock } from '@/lib/format'
import { untilText } from './text'
import { fieldName } from '@/lib/format'
import type { Assessment, Storm } from './types'

type Ops = ReturnType<typeof useOpsStore>
type Ws = ReturnType<typeof useWeatherStore>

const round1 = (v: number) => Math.round(v * 10) / 10
const mins = (v: number) => Math.max(0, Math.round(v))
let lastTopRank = 0

export function onTick(dt: number) {
  const ws = useWeatherStore()
  const ops = useOpsStore()
  ws.simNow += dt * 1000
  // planner: scheduled starts and per-mission guards run with or without storms
  runScheduled(ws, ops)
  runGuards(ws, ops)
  if (!ws.storms.length) {
    if (ws.assessments.length) ws.assessments = []
    lastTopRank = 0
    return
  }

  // 1. motion; storms that died or passed the sector go away
  ws.provider.tick(ws.storms, dt, ws.simNow)
  for (const s of ws.storms) recordHistory(s, ws.simNow)
  const sector = sectorCenter(ops)
  for (const s of ws.storms.filter((x) => isFinished(x, ws.simNow, sector))) {
    const gone = lifeLeftMin(s, ws.simNow) <= 0
    ws.remove(s.id, gone ? 'осередок розсіявся' : 'шторм пройшов сектор')
  }
  if (!ws.storms.length) return
  ws.touch()

  // 2. impact and alerts → events
  ws.refresh()
  for (const a of ws.assessments) logAlerts(ws, ops, a)
  const topRank = ws.top ? levelRank(ws.top.level) : 0
  if (topRank > lastTopRank && topRank >= levelRank('warning')) ws.panelOpen = true
  lastTopRank = topRank

  // 3. auto-protection
  if (ws.autoProtect) for (const a of ws.assessments) autoProtect(ws, ops, a)

  // 4. consequences
  for (const s of ws.storms) consequences(ws, ops, s)

  // 5. wind and rain over the base
  applyWeather(ws, ops)
}

// ── events ────────────────────────────────────────────────────

/** The storm's single event follows the assessment; escalation to critical unfolds the card. */
function logAlerts(ws: Ws, ops: Ops, a: Assessment) {
  const s = ws.stormById.get(a.stormId)
  if (!s) return
  // passed: the whole hazard zone is behind the sector centre
  const [, v] = toFrame(s.center, s.headingDeg, sectorCenter(ops))
  const passed = !a.impacts.length && v < shapeBounds(s.hazard).minV
  const escalated = syncStormEvent(ws.evState, ops, s, a, (m) => ws.labelIn(s.id, m), passed)
  // an escalation to critical must not hide behind a folded card
  if (escalated && a.level === 'critical') {
    ws.panelOpen = true
    ws.panelCollapsed = false
    ws.selectedStormId = s.id
  }
}

function autoProtect(ws: Ws, ops: Ops, a: Assessment) {
  for (const i of a.impacts) {
    if (i.target.kind !== 'air' || i.level !== 'critical') continue
    const sw = ops.swarmById.get(i.target.id)
    if (!sw || !['spraying', 'paused', 'hover'].includes(sw.status)) continue
    tagCoreEvent(ops, a.stormId, () => ops.rtbSwarm(sw.id))
    ops.log('warning', sw.id, `Автозахист: ${sw.name} повертається на базу · ${a.stormId} через ${mins(i.etaMin)} хв`, {
      kind: 'weather', ref: a.stormId, status: 'ack', fieldId: i.target.fieldId,
    })
    ws.refresh()
  }
}

// ── consequences ──────────────────────────────────────────────

function consequences(ws: Ws, ops: Ops, s: Storm) {
  const noun = stormNoun(s.type, s.ef)
  const extra = { kind: 'weather', ref: s.id }
  const once = (key: string) => {
    if (ws.applied.has(key)) return false
    ws.applied.add(key)
    return true
  }

  for (const d of ops.drones) {
    const airborne = (AIR_STATUSES as readonly string[]).includes(d.status) || (d.status === 'estop' && d.altM > 0.5)
    if (!airborne || !inHazard(s, toLocal(d.pos))) continue
    d.status = 'offline'
    d.task = `Втрачено · ${noun}`
    d.speedKmh = 0
    d.altM = 0
    d.linkDbm = -100
    recordConsequence(ws.evState, s.id, 'lost', d.id)
    if (once(`${s.id}:${d.id}:lost`)) ops.log('critical', d.id, `${d.id}: борт втрачено · ${noun} ${s.id}`, { ...extra, fieldId: d.fieldId })
  }

  for (const u of ops.units) {
    if (u.kind === 'drone' || u.status === 'offline' || u.status === 'maintenance') continue
    const p = toLocal(u.pos)
    if (!inHazard(s, p)) continue
    const corridor = s.type === 'tornado' && inCorridor(s, p)
    const damage = s.type === 'tornado' ? corridor && (s.ef ?? 0) >= 1 : windAt(s, p, ws.simNow) >= DAMAGE_WIND_MS
    if (damage) {
      u.status = 'maintenance'
      u.task = `Пошкоджено · ${noun}`
      u.speedKmh = 0
      recordConsequence(ws.evState, s.id, 'damaged', u.id)
      if (once(`${s.id}:${u.id}:damage`)) ops.log('critical', u.id, `${u.name}: пошкоджено · ${noun} ${s.id}`, { ...extra, fieldId: u.fieldId })
    } else if (['working', 'transit', 'unloading'].includes(u.status)) {
      const why = s.type === 'tornado' && !corridor ? 'гроза' : s.type === 'thunderstorm' && rainRateAt(s, p) === 0 ? 'шквал' : noun
      u.status = 'idle'
      u.task = `Зупинка · ${why}`
      u.speedKmh = 0
      recordConsequence(ws.evState, s.id, 'stopped', u.id)
      if (once(`${s.id}:${u.id}:stop`)) ops.log('warning', u.id, `${u.name}: зупинка в зоні шторму · ${why} ${s.id}`, { ...extra, fieldId: u.fieldId, status: 'ack' })
    }
  }

  // drones on the ground at an unsheltered base under hail: one fact event per storm
  if (hasHail(s) && inHazard(s, toLocal(ops.base.pos))) {
    const exposed = ops.swarms.filter((sw) => ['charging', 'ready'].includes(sw.status) && !ws.sheltered.has(sw.id)).map((sw) => sw.name)
    if (exposed.length) hailOverBase(ws.evState, ops, s.id, ops.base.name, exposed)
  }
}

// ── weather in the top bar ───────────────────────────────────

function applyWeather(ws: Ws, ops: Ops) {
  const w = ops.weather
  const base = toLocal(ops.base.pos)
  let gust = 0
  let dir = w.windDirDeg
  let rain = 0
  for (const s of ws.storms) {
    const g = windAt(s, base, ws.simNow)
    if (g > gust) {
      gust = g
      dir = (s.headingDeg + 180) % 360 // meteorological: where the wind blows from
    }
    rain += rainNextMm(s, base, ws.simNow)
  }
  if (ws.windBg.rain === undefined) ws.windBg.rain = w.rainNext3hMm
  w.rainNext3hMm = round1(rain)
  // background = what the core had before the storm took over the base
  const bg = ws.windBg.wind ?? { windMs: w.windMs, gustMs: w.gustMs, windDirDeg: w.windDirDeg }
  if (gust > bg.gustMs) {
    ws.windBg.wind = bg
    w.gustMs = round1(gust)
    w.windMs = round1(Math.max(bg.windMs, gust * 0.7))
    w.windDirDeg = Math.round(dir)
  } else if (ws.windBg.wind) {
    // the storm has left the base: hand the wind back to the core simulator
    Object.assign(w, ws.windBg.wind)
    ws.windBg.wind = undefined
  }
}

// ── planner: scheduled starts and mission guards ─────────────

const FLYING = ['spraying', 'paused', 'hover']

function runScheduled(ws: Ws, ops: Ops) {
  if (!ws.scheduled.length) return
  const due = ws.scheduled.filter((x) => ws.simNow >= x.atSim)
  if (!due.length) return
  const bgWind = ws.fieldBg().windMs
  for (const it of due) {
    const sw = ops.swarmById.get(it.swarmId)
    const name = ops.sourceName(it.swarmId)
    const extra = { kind: 'weather', ref: it.stormRef, fieldId: it.fieldId }
    let reason: string | null = null
    let nextMin = 10
    if (!sw || !['ready', 'charging'].includes(sw.status) || sw.mission) reason = `${name} зайнятий`
    else {
      const r = recheck(ws.storms, ops, it, ws.simNow, bgWind)
      if (!r.ok) {
        reason = r.reason
        nextMin = r.nextMin
      }
    }
    if (reason) {
      const was = it.atLabel
      const delay = Math.max(5, nextMin)
      it.atSim = ws.simNow + delay * 60_000
      it.atLabel = clock(ops.now + delay * 60_000, false) // frozen anew, like when scheduling
      it.postponed++
      ops.log('warning', it.swarmId, `Старт ${name} · ${fieldName(it.fieldId)} о ${was} відкладено: ${reason} · новий час ${it.atLabel} (${untilText(delay)})`, extra)
      continue
    }
    // the store keeps reactive proxies; the core clones what it gets, so hand it plain data
    const id = ops.launchMission(it.swarmId, plain(it.params), plain(it.plan), [...it.crewIds])
    ws.scheduled = ws.scheduled.filter((x) => x.id !== it.id)
    if (!id) continue
    ops.log('info', it.swarmId, `Запланований старт о ${it.atLabel} виконано · ${id} · ${fieldName(it.fieldId)}`, extra)
    ws.guardMission(it.swarmId, { autopause: it.autopause })
  }
  ws.scheduled = [...ws.scheduled]
}

function runGuards(ws: Ws, ops: Ops) {
  for (const [swarmId, g] of ws.guards) {
    const sw = ops.swarmById.get(swarmId)
    if (!sw || sw.mission?.id !== g.missionId) {
      ws.guards.delete(swarmId)
      continue
    }
    if (!FLYING.includes(sw.status)) continue
    if (g.rtbAtSim !== undefined && ws.simNow >= g.rtbAtSim) {
      const ref = ws.storms[0]?.id
      if (ref) tagCoreEvent(ops, ref, () => ops.rtbSwarm(swarmId))
      else ops.rtbSwarm(swarmId)
      ops.log('info', swarmId, `Частковий старт: ${sw.name} повертається за планом до вікна${g.note ? ` · ${g.note}` : ''}`, { kind: 'weather', ref, fieldId: sw.mission?.params.fieldId })
      ws.guards.delete(swarmId)
      continue
    }
    if (!g.autopause) continue
    // the front of any storm closer than 15 min to this swarm
    const close = ws.assessments
      .flatMap((a) => a.impacts.map((i) => ({ a, i })))
      .find(({ i }) => i.target.id === swarmId && i.target.kind === 'air' && i.etaMin < 15)
    if (close) {
      tagCoreEvent(ops, close.a.stormId, () => ops.rtbSwarm(swarmId))
      ops.log('warning', swarmId, `Автопауза місії ${g.missionId}: ${sw.name} повертається · фронт ${close.a.stormId} через ${Math.max(0, Math.round(close.i.etaMin))} хв`, {
        kind: 'weather', ref: close.a.stormId, status: 'ack', fieldId: sw.mission?.params.fieldId,
      })
      ws.guards.delete(swarmId)
    }
  }
}
