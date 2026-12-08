/**
 * Mock telemetry simulator. Mutates the ops store on a fixed tick so the UI behaves
 * like it is fed by a live C2 backend. Replace with a WebSocket/MQTT adapter later:
 * the UI reads only from the store.
 */
import { pointAlong, pathLength, stepTowards, fromLocal, toLocal } from '@/lib/geo'
import { useOpsStore } from '@/stores/ops'
import { runTickHooks } from '@/modules/registry'
import type { Combine, Drone, Tractor, Unit } from '@/types'

const TICK_MS = 500
const once = new Set<string>()

const rand = (a: number, b: number) => a + Math.random() * (b - a)
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))
const walk = (v: number, step: number, a: number, b: number) => clamp(v + rand(-step, step), a, b)

export function startSimulation(): () => void {
  const store = useOpsStore()
  let tickNo = 0

  function moveAlong(u: Unit, metres: number, loop: boolean) {
    if (!u.path?.length) return true
    const len = pathLength(u.path)
    let dist = (u.pathDistM ?? 0) + metres
    if (dist >= len && loop) dist = dist % len
    u.pathDistM = Math.min(dist, len)
    const p = pointAlong(u.path, u.pathDistM)
    u.pos = p.pos
    u.headingDeg = p.headingDeg
    return p.done
  }

  function tickDrone(d: Drone, dt: number, idx: number) {
    const swarm = store.swarmById.get(d.swarmId)
    if (!swarm) return
    switch (d.status) {
      case 'working': {
        const m = swarm.mission
        if (!m) return
        const speed = m.params.speedKmh / 3.6
        const step = speed * dt
        const done = moveAlong(d, step, false)
        d.speedKmh = m.params.speedKmh
        d.altM = m.params.altitudeM + rand(-0.15, 0.15)
        const lPerM = (m.params.rateLHa * m.params.swathM * (1 - m.params.overlapPct / 100)) / 10_000
        d.tankL -= lPerM * step
        d.batteryPct -= 0.022 * dt
        if (d.tankL <= 0) {
          d.tankL = d.tankCapL
          store.log('info', d.id, `${d.id}: дозаправка бака ${d.tankCapL} л · точка Т-03`, { fieldId: d.fieldId })
        }
        if (d.batteryPct < 25 && !once.has(`bat-${d.id}-${Math.floor(store.now / 600_000)}`)) {
          once.add(`bat-${d.id}-${Math.floor(store.now / 600_000)}`)
          store.log('warning', d.id, `${d.id}: АКБ ${Math.round(d.batteryPct)}% · заміна АКБ на точці дозаправки`, { fieldId: d.fieldId, status: 'ack' })
          d.batteryPct = 98
        }
        if (done) {
          d.status = 'hover'
          d.speedKmh = 0
        }
        break
      }
      case 'paused':
      case 'hover':
        d.speedKmh = 0
        d.batteryPct -= 0.012 * dt
        break
      case 'rtb': {
        const [bx, by] = toLocal(store.base.pos)
        const target = fromLocal(bx - 15 + (idx % 3) * 14, by - 15 + Math.floor(idx / 3) * 14)
        const r = stepTowards(d.pos, target, 10 * dt)
        d.pos = r.pos
        d.speedKmh = 36
        d.altM = 15
        d.batteryPct -= 0.015 * dt
        if (r.arrived) {
          d.status = 'charging'
          d.speedKmh = 0
          d.altM = 0
          d.task = 'Заряджання'
          d.tankL = 0
        }
        break
      }
      case 'charging':
        d.batteryPct = Math.min(100, d.batteryPct + 0.12 * dt)
        if (d.batteryPct >= 99.5) {
          d.status = 'ready'
          d.task = 'Готовий'
        }
        break
    }
    d.batteryPct = clamp(d.batteryPct, 3, 100)
    d.linkDbm = Math.round(walk(d.linkDbm, 1.5, -78, -45))
  }

  function tickSwarms() {
    for (const s of store.swarms) {
      const ds = store.dronesOf(s)
      const md = store.missionDrones(s)
      if (s.status === 'spraying' && s.mission && md.length && md.every((d) => d.status === 'hover')) {
        const p = store.swarmProgress(s)
        store.log('info', s.id, `Місію ${s.mission.id} завершено · ${p?.doneHa.toFixed(1)} га`, { fieldId: s.mission.params.fieldId })
        s.status = 'rtb'
        md.forEach((d) => {
          d.status = 'rtb'
          d.task = 'Повернення на базу'
        })
      }
      if (s.status === 'rtb' && ds.every((d) => d.status === 'charging' || d.status === 'ready' || d.status === 'offline')) {
        s.status = 'charging'
        store.log('info', s.id, `${s.name}: усі борти на базі`)
      }
      if (s.status === 'charging' && ds.every((d) => d.status === 'ready')) {
        s.status = 'ready'
        s.mission = undefined
        ds.forEach((d) => {
          d.path = undefined
          d.pathDistM = 0
          d.fieldId = undefined
        })
        store.log('info', s.id, `${s.name}: готовий до місії`)
      }
    }
  }

  function tickTractor(t: Tractor, dt: number) {
    if (t.status === 'working' || t.status === 'transit') {
      const speed = t.status === 'working' ? 7.2 : 18.5
      t.speedKmh = +walk(speed, 0.4, speed - 0.8, speed + 0.8).toFixed(1)
      moveAlong(t, (t.speedKmh / 3.6) * dt, true)
      t.fuelPct = Math.max(5, t.fuelPct - 0.004 * dt)
    }
  }

  function tickCombine(c: Combine, dt: number) {
    if (c.status !== 'working' && c.status !== 'unloading') return
    c.speedKmh = +walk(c.speedKmh || 6, 0.2, 5.4, 6.8).toFixed(1)
    const metres = (c.speedKmh / 3.6) * dt
    moveAlong(c, metres, true)
    const ha = (metres * c.headerM) / 10_000
    c.yieldTHa = +walk(c.yieldTHa, 0.08, 4.2, 7.0).toFixed(2)
    c.moisturePct = +walk(c.moisturePct, 0.05, 12.5, 15.5).toFixed(1)
    c.lossPct = +walk(c.lossPct, 0.04, 0.3, 1.3).toFixed(2)
    c.engineLoadPct = Math.round(walk(c.engineLoadPct, 2, 62, 92))
    c.rpm = Math.round(walk(c.rpm, 15, 1880, 2080) / 10) * 10
    c.fuelPct = Math.max(5, c.fuelPct - 0.003 * dt)
    c.harvestedHaToday += ha
    c.harvestedTToday += ha * c.yieldTHa
    c.fieldProgressPct = Math.min(100, c.fieldProgressPct + ha / 0.48)
    if (c.status === 'working') {
      c.hopperT += ha * c.yieldTHa
      if (c.hopperT >= c.hopperCapT * 0.85 && !once.has(`hop-${c.id}`)) {
        once.add(`hop-${c.id}`)
        store.log('warning', c.id, `${c.name}: бункер 85% · потрібне вивантаження`, { fieldId: c.fieldId })
      }
      if (c.hopperT >= c.hopperCapT * 0.98) {
        c.status = 'unloading'
        c.task = `Вивантаження на ходу · ${c.fieldId === 'P-11' ? 'П-11' : 'П-12'}`
        store.log('info', c.id, `${c.name}: початок вивантаження в Т-02`, { fieldId: c.fieldId })
      }
    } else {
      c.hopperT = Math.max(0, c.hopperT - 0.12 * dt)
      if (c.hopperT === 0) {
        c.status = 'working'
        c.task = `Збирання · ${c.fieldId === 'P-11' ? 'П-11' : 'П-12'}`
        once.delete(`hop-${c.id}`)
      }
    }
    if (tickNo % 24 === 0) {
      c.yieldHistory = [...c.yieldHistory.slice(-14), c.yieldTHa]
    }
  }

  function tick() {
    store.now = Date.now()
    if (store.simPaused) return
    tickNo++
    const dt = (TICK_MS / 1000) * store.simSpeed
    const w = store.weather
    w.windMs = +walk(w.windMs, 0.15, 2.6, 4.6).toFixed(1)
    w.gustMs = +(w.windMs + rand(0.6, 1.4)).toFixed(1)
    w.windDirDeg = Math.round(walk(w.windDirDeg, 3, 290, 340))
    if (!store.estop) {
      const swarmIdx = new Map<string, number>()
      for (const u of store.units) {
        if (u.status !== 'offline') u.lastSeen = store.now
        if (u.kind === 'drone') {
          const i = swarmIdx.get(u.swarmId) ?? 0
          swarmIdx.set(u.swarmId, i + 1)
          tickDrone(u, dt, i)
        } else if (u.kind === 'tractor') tickTractor(u, dt)
        else tickCombine(u, dt)
      }
      tickSwarms()
    }
    // modules run after the core tick, also during an e-stop (the world keeps moving),
    // but not while the simulation itself is paused
    runTickHooks(dt)
  }

  const timer = window.setInterval(tick, TICK_MS)
  return () => window.clearInterval(timer)
}
