import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { sliceAlong } from '@/lib/geo'
import type { SprayPlan } from '@/lib/mission'
import { INITIAL_SWARMS, INITIAL_UNITS } from '@/mock/fleet'
import { INITIAL_EVENTS, nextEventId } from '@/mock/events'
import { BASE, FIELDS, INITIAL_WEATHER, NO_FLY_ZONES, REFILL_POINT } from '@/mock/sector'
import type {
  Combine,
  Drone,
  LngLat,
  OpsEvent,
  Selection,
  Severity,
  SprayParams,
  Swarm,
  SwarmStatus,
  Unit,
  UnitStatus,
} from '@/types'

const clone = <T>(v: T): T => structuredClone(v)

export interface SwarmProgress {
  pct: number
  doneHa: number
  totalHa: number
  etaMin: number
  usedL: number
}

export const useOpsStore = defineStore('ops', () => {
  // ── state ────────────────────────────────────────────────
  const units = ref<Unit[]>(clone(INITIAL_UNITS))
  const swarms = ref<Swarm[]>(clone(INITIAL_SWARMS))
  const events = ref<OpsEvent[]>(clone(INITIAL_EVENTS))
  const weather = ref(clone(INITIAL_WEATHER))
  const selection = ref<Selection>({ type: 'swarm', id: 'SW-A' })
  const estop = ref(false)
  const simSpeed = ref(8)
  const simPaused = ref(false)
  const now = ref(Date.now())
  const missionSeq = ref(413)
  const preEstop = new Map<string, UnitStatus>()
  const preEstopSwarm = new Map<string, SwarmStatus>()

  const fields = FIELDS
  const zones = NO_FLY_ZONES
  const base = BASE
  const refillPoint = REFILL_POINT

  // ── getters ──────────────────────────────────────────────
  const unitById = computed(() => new Map(units.value.map((u) => [u.id, u])))
  const swarmById = computed(() => new Map(swarms.value.map((s) => [s.id, s])))
  const drones = computed(() => units.value.filter((u): u is Drone => u.kind === 'drone'))
  const tractors = computed(() => units.value.filter((u) => u.kind === 'tractor'))
  const combines = computed(() => units.value.filter((u): u is Combine => u.kind === 'combine'))

  function dronesOf(swarm: Swarm): Drone[] {
    return swarm.droneIds.map((id) => unitById.value.get(id)).filter((d): d is Drone => d?.kind === 'drone')
  }

  function missionDrones(swarm: Swarm): Drone[] {
    const ids = swarm.mission?.droneIds ?? []
    return ids.map((id) => unitById.value.get(id)).filter((d): d is Drone => d?.kind === 'drone')
  }

  function swarmProgress(swarm: Swarm): SwarmProgress | null {
    const m = swarm.mission
    if (!m) return null
    const ds = missionDrones(swarm)
    const total = m.laneLengthM.reduce((s, l) => s + l, 0) || 1
    let done = 0
    let maxLeft = 0
    ds.forEach((d, i) => {
      const len = m.laneLengthM[i] ?? 0
      const at = Math.min(d.pathDistM ?? 0, len)
      done += at
      maxLeft = Math.max(maxLeft, len - at)
    })
    const pct = done / total
    const speedMs = m.params.speedKmh / 3.6
    return {
      pct,
      doneHa: pct * m.areaHa,
      totalHa: m.areaHa,
      etaMin: maxLeft / speedMs / 60,
      usedL: pct * m.areaHa * m.params.rateLHa,
    }
  }

  /** Sprayed (done) and remaining lane geometry for every swarm with a mission. */
  const coverage = computed(() => {
    const done: LngLat[][] = []
    const planned: LngLat[][] = []
    for (const s of swarms.value) {
      if (!s.mission) continue
      missionDrones(s).forEach((d, i) => {
        const lane = s.mission!.lanes[i]
        if (!lane?.length) return
        for (let k = 0; k + 1 < lane.length; k += 2) planned.push([lane[k], lane[k + 1]])
        const sl = sliceAlong(lane, d.pathDistM ?? 0)
        if (sl.length > 1) done.push(sl)
      })
    }
    return { done, planned }
  })

  function sourceName(id: string): string {
    return swarmById.value.get(id)?.name ?? unitById.value.get(id)?.name ?? id
  }

  const onlineCount = computed(() => units.value.filter((u) => u.status !== 'offline').length)
  const openEvents = computed(() => events.value.filter((e) => e.status === 'new'))
  const selectedSwarm = computed(() => (selection.value?.type === 'swarm' ? swarmById.value.get(selection.value.id) : undefined))
  const selectedUnit = computed(() => (selection.value?.type === 'unit' ? unitById.value.get(selection.value.id) : undefined))

  // ── actions ──────────────────────────────────────────────
  function select(sel: Selection) {
    selection.value = sel
  }

  function log(severity: Severity, source: string, text: string, extra: Partial<OpsEvent> = {}) {
    events.value.unshift({ id: nextEventId(), ts: Date.now(), severity, source, text, status: severity === 'info' ? 'closed' : 'new', ...extra })
    if (events.value.length > 300) events.value.length = 300
  }

  function setSwarm(swarm: Swarm, status: SwarmStatus, droneStatus: UnitStatus, task?: string) {
    swarm.status = status
    for (const d of swarm.mission ? missionDrones(swarm) : dronesOf(swarm)) {
      d.status = droneStatus
      if (task) d.task = task
    }
  }

  function pauseSwarm(id: string) {
    const s = swarmById.value.get(id)
    if (!s || s.status !== 'spraying') return
    setSwarm(s, 'paused', 'paused')
    log('info', s.id, `${s.name}: місію призупинено оператором`)
  }
  function resumeSwarm(id: string) {
    const s = swarmById.value.get(id)
    if (!s || !['paused', 'hover'].includes(s.status) || !s.mission) return
    setSwarm(s, 'spraying', 'working')
    log('info', s.id, `${s.name}: місію відновлено`)
  }
  function hoverSwarm(id: string) {
    const s = swarmById.value.get(id)
    if (!s || !['spraying', 'paused'].includes(s.status)) return
    setSwarm(s, 'hover', 'hover')
    log('info', s.id, `${s.name}: зависання на поточних позиціях`)
  }
  function rtbSwarm(id: string) {
    const s = swarmById.value.get(id)
    if (!s || ['rtb', 'charging', 'ready'].includes(s.status)) return
    setSwarm(s, 'rtb', 'rtb', 'Повернення на базу')
    log('info', s.id, `${s.name}: команда «Повернути на базу»`)
  }

  function launchMission(swarmId: string, params: SprayParams, plan: SprayPlan, droneIds: string[]) {
    const s = swarmById.value.get(swarmId)
    if (!s) return
    const id = `MSN-0${missionSeq.value++}`
    s.mission = { id, params: clone(params), droneIds: [...droneIds], lanes: plan.lanes, laneLengthM: plan.laneLengthM, areaHa: plan.treatedHa, startedAt: Date.now() }
    const field = fields.find((f) => f.id === params.fieldId)
    missionDrones(s).forEach((d, i) => {
      d.path = plan.lanes[i]
      d.pathDistM = 0
      d.fieldId = params.fieldId
      d.task = `Обприскування · ${field?.name}`
      d.altM = params.altitudeM
      d.speedKmh = params.speedKmh
      d.tankL = d.tankCapL
      d.status = 'working'
      if (d.path?.length) d.pos = d.path[0]
    })
    s.status = 'spraying'
    selection.value = { type: 'swarm', id: s.id }
    log('info', s.id, `Зліт ${droneIds.length} бортів · місія ${id} · ${field?.name}`, { fieldId: params.fieldId })
    return id
  }

  function stopUnit(id: string) {
    const u = unitById.value.get(id)
    if (!u || u.status === 'offline') return
    u.status = 'idle'
    u.speedKmh = 0
    log('warning', u.id, `${u.name}: зупинено оператором`, { status: 'ack' })
  }

  function callTransport(combineId: string) {
    const t = unitById.value.get('T-02')
    const c = unitById.value.get(combineId)
    if (!t || !c) return
    log('info', c.id, `${c.name}: викликано транспорт Т-02 · ETA 04:20`)
  }

  function dispatchScout(eventId: string) {
    const ev = events.value.find((e) => e.id === eventId)
    const scout = dronesOf(swarmById.value.get('SW-C')!).find((d) => d.status === 'ready' || d.status === 'charging')
    if (!ev || !scout) return
    ev.status = 'ack'
    ev.assignee = scout.id
    log('info', scout.id, `${scout.id}: виліт на розвідку до ${ev.source}`)
    // the scout acts as a relay; the lost unit reconnects shortly after
    setTimeout(() => {
      const lost = unitById.value.get(ev.source)
      if (lost && lost.status === 'offline') {
        lost.status = 'idle'
        lost.task = 'Зупинка автопілотом · очікує команди'
        lost.speedKmh = 0
        lost.lastSeen = Date.now()
        lost.linkDbm = -78
        ev.status = 'resolved'
        log('info', lost.id, `${lost.name}: зв'язок відновлено через ретранслятор ${scout.id}`)
      }
    }, 8000)
  }

  function ackEvent(id: string) {
    const e = events.value.find((x) => x.id === id)
    if (e && e.status === 'new') e.status = 'ack'
  }
  function resolveEvent(id: string) {
    const e = events.value.find((x) => x.id === id)
    if (e) e.status = 'resolved'
  }
  function assignEvent(id: string, who: string) {
    const e = events.value.find((x) => x.id === id)
    if (e) {
      e.assignee = who
      if (e.status === 'new') e.status = 'ack'
    }
  }

  function engageEstop() {
    if (estop.value) return
    estop.value = true
    for (const u of units.value) {
      if (u.status === 'offline' || u.status === 'maintenance') continue
      preEstop.set(u.id, u.status)
      u.status = 'estop'
    }
    for (const s of swarms.value) {
      preEstopSwarm.set(s.id, s.status)
      s.status = 'estop'
    }
    log('critical', 'C2', 'АВАРІЙНА ЗУПИНКА: усі одиниці техніки зупинено', { status: 'ack', assignee: 'Оператор 1' })
  }
  function releaseEstop() {
    if (!estop.value) return
    estop.value = false
    for (const u of units.value) {
      const prev = preEstop.get(u.id)
      if (prev && u.status === 'estop') u.status = prev === 'working' && u.kind === 'drone' ? 'hover' : prev
    }
    for (const s of swarms.value) {
      const prev = preEstopSwarm.get(s.id)
      if (prev && s.status === 'estop') s.status = prev === 'spraying' ? 'hover' : prev
    }
    preEstop.clear()
    preEstopSwarm.clear()
    log('warning', 'C2', 'Аварійну зупинку знято · рої в режимі зависання, потрібне підтвердження продовження', { status: 'ack' })
  }

  function reset() {
    units.value = clone(INITIAL_UNITS)
    swarms.value = clone(INITIAL_SWARMS)
    events.value = clone(INITIAL_EVENTS)
    estop.value = false
  }

  return {
    // state
    units, swarms, events, weather, selection, estop, simSpeed, simPaused, now, fields, zones, base, refillPoint,
    // getters
    unitById, swarmById, drones, tractors, combines, coverage, onlineCount, openEvents, selectedSwarm, selectedUnit,
    dronesOf, missionDrones, swarmProgress, sourceName,
    // actions
    select, log, pauseSwarm, resumeSwarm, hoverSwarm, rtbSwarm, launchMission, stopUnit, callTransport, dispatchScout,
    ackEvent, resolveEvent, assignEvent, engageEstop, releaseEstop, reset,
  }
})

