import { beforeEach, describe, expect, it } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useOpsStore } from '@/stores/ops'
import { useWeatherStore } from './store'
import { onTick } from './effects'
import { planSpray } from '@/lib/mission'
import { SWARM_A_PARAMS } from '@/mock/fleet'

/** Runs the module hook as the simulator would at ×8 (4 sim-seconds per tick). */
function run(minutes: number, dt = 4) {
  for (let t = 0; t < minutes * 60; t += dt) onTick(dt)
}

describe('weather effects (store + tick hook)', () => {
  beforeEach(() => setActivePinia(createPinia()))

  it('generation logs a weather event and raises an alert for Рій A', () => {
    const ops = useOpsStore()
    const ws = useWeatherStore()
    const s = ws.generate({ type: 'thunderstorm', fromDeg: 315, etaMin: 20 })!
    expect(s.id).toBe('ГР-1')
    expect(ops.events[0].kind).toBe('weather')
    expect(ops.events[0].ref).toBe('ГР-1')
    const a = ws.assessmentById.get('ГР-1')!
    expect(a.impacts.some((i) => i.target.id === 'SW-A')).toBe(true)
    expect(ws.top?.stormId).toBe('ГР-1')
  })

  it('one event per storm: several affected objects, no per-object alert events', () => {
    const ops = useOpsStore()
    const ws = useWeatherStore()
    ws.autoProtect = false // keep facts/actions out of this check
    const before = ops.events.length
    const s = ws.generate({ type: 'thunderstorm', fromDeg: 315, etaMin: 30 })!
    run(3)
    const a = ws.assessmentById.get(s.id)!
    expect(a.impacts.length).toBeGreaterThan(3)
    const added = ops.events.slice(0, ops.events.length - before)
    const stormEvents = added.filter((e) => e.kind === 'weather' && e.source === s.id)
    expect(stormEvents).toHaveLength(1)
    // nothing per object: no alert events sourced from a swarm or unit
    expect(added.filter((e) => e.kind === 'weather' && e.source !== s.id)).toHaveLength(0)
    expect(stormEvents[0].text).toMatch(/зачіпає \d+ об'єкт/)
    expect(stormEvents[0].severity).toBe('warning')
    expect(ws.evState.timelines[s.id].length).toBeGreaterThan(0)
  })

  it('escalation to critical: the same event moves to the top with status «Нова»; auto-protect is a separate event', () => {
    const ops = useOpsStore()
    const ws = useWeatherStore()
    const s = ws.generate({ type: 'thunderstorm', fromDeg: 315, etaMin: 20 })!
    const id = ws.evState.eventIds.get(s.id)!
    run(2)
    ops.ackEvent(id)
    // some unrelated events land on top meanwhile
    ops.log('info', 'C2', 'щось інше')
    expect(ops.events[0].id).not.toBe(id)
    run(12) // front gets closer than return + 10 min for Рій A
    const e = ops.events.find((x) => x.id === id)!
    // peak severity persists after auto-protect sends Рій A home; the text says where it is now
    expect(e.severity).toBe('critical')
    expect(e.status).toBe('new')
    const lvl = ws.assessmentById.get(s.id)!.level
    if (lvl !== 'critical') expect(e.text).toMatch(/зараз: (небезпека|прогноз)/)
    expect(ops.events.indexOf(e)).toBeLessThan(5)
    expect(ws.evState.timelines[s.id].some((l) => l.text.includes('критична'))).toBe(true)
    // still exactly one storm event
    expect(ops.events.filter((x) => x.kind === 'weather' && x.source === s.id)).toHaveLength(1)
    // auto-protection: its own event, linked to the storm, plus the core RTB event tagged
    const auto = ops.events.find((x) => x.text.startsWith('Автозахист'))!
    expect(auto).toBeTruthy()
    expect(auto.ref).toBe(s.id)
    expect(auto.id).not.toBe(id)
    expect(ops.events.some((x) => x.ref === s.id && x.text.includes('команда «Повернути на базу»'))).toBe(true)
    expect(['rtb', 'charging', 'ready']).toContain(ops.swarmById.get('SW-A')!.status)
  })

  it('removing the storm resolves its event with a final timeline line', () => {
    const ops = useOpsStore()
    const ws = useWeatherStore()
    const s = ws.generate({ type: 'thunderstorm', fromDeg: 315, etaMin: 20 })!
    const id = ws.evState.eventIds.get(s.id)!
    run(1)
    ws.remove(s.id)
    const e = ops.events.find((x) => x.id === id)!
    expect(e.status).toBe('resolved')
    expect(ws.evState.timelines[s.id][ws.evState.timelines[s.id].length - 1].text).toBe('видалено оператором')
  })

  it('without auto-protection the storm takes the drones in the air', () => {
    const ops = useOpsStore()
    const ws = useWeatherStore()
    ws.autoProtect = false
    ws.generate({ type: 'thunderstorm', fromDeg: 315, etaMin: 10 })
    run(30)
    const lost = ops.drones.filter((d) => d.task.startsWith('Втрачено'))
    expect(lost.length).toBeGreaterThan(0)
    expect(lost.every((d) => d.status === 'offline')).toBe(true)
    expect(ops.events.some((e) => e.severity === 'critical' && e.text.includes('борт втрачено'))).toBe(true)
  })

  it('tornado EF2 damages ground units in its corridor', () => {
    const ops = useOpsStore()
    const ws = useWeatherStore()
    ws.generate({ type: 'tornado', ef: 2, fromDeg: 270, etaMin: 10 })
    run(40)
    const damaged = ops.units.filter((u) => u.task === 'Пошкоджено · торнадо EF2')
    expect(damaged.length).toBeGreaterThan(0)
    expect(damaged.every((u) => u.status === 'maintenance')).toBe(true)
  })

  it('windstorm over the base drives the top-bar wind; clearing restores it', () => {
    const ops = useOpsStore()
    const ws = useWeatherStore()
    const calm = ops.weather.windMs
    ws.generate({ type: 'windstorm', fromDeg: 0, etaMin: 5 })
    run(20)
    expect(ops.weather.gustMs).toBeGreaterThan(20)
    ws.clearAll()
    expect(ws.storms).toHaveLength(0)
    expect(ws.assessments).toHaveLength(0)
    expect(ops.weather.windMs).toBeLessThan(10)
    expect(Math.abs(ops.weather.windMs - calm)).toBeLessThan(5)
  })

  it('hurricane gets a name, a seeded and recorded history and a forecast track', () => {
    const ws = useWeatherStore()
    const s = ws.generate({ type: 'hurricane', fromDeg: 315, etaMin: 30 })!
    expect(s.name).toBeTruthy()
    expect(s.history!.length).toBe(4)
    const f = ws.forecasts.get(s.id)!
    expect(f.points.length - 1).toBeGreaterThanOrEqual(5)
    expect(f.points.length - 1).toBeLessThanOrEqual(7)
    run(s.historyStepMin! + 1)
    expect(s.history!.length).toBeGreaterThanOrEqual(5)
    ws.clearAll()
    expect(ws.forecasts.size).toBe(0)
  })

  it('scheduled start: launches at its time when clear, postpones when the field is under a storm', () => {
    const ops = useOpsStore()
    const ws = useWeatherStore()
    const sw = ops.swarmById.get('SW-C')!
    const plan = planSpray(ops.fields.find((f) => f.id === 'P-09')!, { ...SWARM_A_PARAMS, fieldId: 'P-09' }, sw.droneIds.length, ops.zones)
    const base = { swarmId: 'SW-C', crewIds: [...sw.droneIds], fieldId: 'P-09', params: { ...SWARM_A_PARAMS, fieldId: 'P-09' }, plan, durationMin: plan.durationMin, autopause: true }
    // a storm right over the field at the scheduled time → postponed
    ws.generate({ type: 'thunderstorm', fromDeg: 315, etaMin: 12 })
    ws.schedule({ ...base, atSim: ws.simNow + 10 * 60_000 })
    run(11)
    expect(ops.events.some((e) => e.text.includes('відкладено'))).toBe(true)
    expect(ws.scheduled).toHaveLength(1)
    // once the storm is gone, the next attempt launches with the stored plan
    ws.clearAll()
    ws.scheduled[0].atSim = ws.simNow
    run(1)
    expect(ws.scheduled).toHaveLength(0)
    expect(ops.swarmById.get('SW-C')!.mission?.params.fieldId).toBe('P-09')
    expect(ops.events.some((e) => /^Запланований старт о \d\d:\d\d виконано/.test(e.text))).toBe(true)
  })

  it('frozen labels: a scheduled start and a storm moment keep their label while the sim runs at ×20', () => {
    const ops = useOpsStore()
    const ws = useWeatherStore()
    const s = ws.generate({ type: 'thunderstorm', fromDeg: 315, etaMin: 40 })!
    const sw = ops.swarmById.get('SW-C')!
    const plan = planSpray(ops.fields.find((f) => f.id === 'P-09')!, { ...SWARM_A_PARAMS, fieldId: 'P-09' }, sw.droneIds.length, ops.zones)
    const atSim = ws.simNow + 90 * 60_000
    const item = ws.schedule({ swarmId: 'SW-C', crewIds: [...sw.droneIds], fieldId: 'P-09', params: { ...SWARM_A_PARAMS, fieldId: 'P-09' }, plan, durationMin: plan.durationMin, atSim, autopause: true })
    const label = item.atLabel
    const stormLabel = ws.labelAt(s.id, atSim)
    const wall0 = ops.now
    // ×20: 10 sim-seconds per tick while the wall clock moves 0.5 s
    for (let k = 0; k < 120; k++) {
      ops.now += 500
      onTick(10)
    }
    expect(ws.simNow).toBeGreaterThan(19 * 60_000)
    expect(ops.now - wall0).toBe(60_000)
    expect(ws.scheduled[0].atLabel).toBe(label)
    expect(ws.labelAt(s.id, atSim)).toBe(stormLabel)
    // the naive «now + Δ» label would have moved by ~19 minutes
    expect(ws.labelIn(s.id, (atSim - ws.simNow) / 60_000)).toBe(stormLabel)
  })

  it('hail over the base: one fact event per storm listing every exposed swarm', () => {
    const ops = useOpsStore()
    const ws = useWeatherStore()
    ws.autoProtect = false
    // SW-A is grounded too, so three swarms sit at the base
    ws.generate({ type: 'thunderstorm', fromDeg: 315, etaMin: 10 })
    const swA = ops.swarmById.get('SW-A')!
    swA.status = 'ready'
    run(30)
    const hail = ops.events.filter((e) => e.text.startsWith('Град над'))
    expect(hail).toHaveLength(1)
    expect(hail[0].text).toMatch(/не укриті: .*Рій C/)
    expect(hail[0].ref).toBe('ГР-1')
    expect(ops.events.some((e) => e.text.includes('борти не укриті'))).toBe(false)
  })

  it('a passed storm summarises what happened: stopped units, not «не зачеплено»', () => {
    const ops = useOpsStore()
    const ws = useWeatherStore()
    const s = ws.generate({ type: 'thunderstorm', fromDeg: 315, etaMin: 5 })!
    const id = ws.evState.eventIds.get(s.id)!
    let passedText = ''
    for (let t = 0; t < 120 * 60 && ws.storms.length; t += 4) {
      onTick(4)
      const e = ops.events.find((x) => x.id === id)!
      if (ws.storms.length && e.text.includes('шторм пройшов сектор')) passedText ||= e.text
    }
    expect(passedText).toMatch(/шторм пройшов сектор · .*зупинено \d+ од\./)
    expect(passedText).not.toMatch(/не зачеплено/)
    const resolved = ops.events.find((x) => x.id === id)!
    expect(resolved.status).toBe('resolved')
    expect(resolved.text).toMatch(/зупинено \d+ од\./)
  })

  it('a passed storm with no consequences: «техніку не зачеплено»', () => {
    const ops = useOpsStore()
    const ws = useWeatherStore()
    // nothing exposed: ground units in service, every swarm grounded and sheltered, a squall (no hail)
    for (const u of ops.units) {
      if (u.kind === 'drone') {
        u.status = 'ready'
        u.altM = 0
      } else u.status = 'maintenance'
    }
    for (const sw of ops.swarms) {
      sw.status = 'ready'
      ws.sheltered.add(sw.id)
    }
    const s = ws.generate({ type: 'squall', fromDeg: 315, etaMin: 5 })!
    const id = ws.evState.eventIds.get(s.id)!
    let passedText = ''
    for (let t = 0; t < 120 * 60 && ws.storms.length; t += 4) {
      onTick(4)
      const e = ops.events.find((x) => x.id === id)!
      if (ws.storms.length && e.text.includes('шторм пройшов сектор')) passedText ||= e.text
    }
    expect(passedText).toMatch(/шторм пройшов сектор · техніку не зачеплено$/)
    expect(ops.events.find((x) => x.id === id)!.text).toMatch(/техніку не зачеплено$/)
  })
})
