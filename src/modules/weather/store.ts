import { defineStore } from 'pinia'
import { computed, markRaw, reactive, ref, shallowRef, watch } from 'vue'
import { useOpsStore } from '@/stores/ops'
import { clock, fieldName } from '@/lib/format'
import { buildCtx, sectorCenter } from './context'
import { assess, levelRank, rescheduleAtMin } from './engine/impact'
import { toFrame } from './engine/geometry'
import { forecastTrack, stormName, type Forecast } from './engine/track'
import type { Background, FieldKind } from './engine/fields'
import type { StartChoice } from './engine/window'
import type { ScheduledStart } from './planner'
import { SimProvider, type StormRequest, type WeatherProvider } from './provider'
import { PRESETS } from './presets'
import { closeStormEvent, openStormEvent, tagCoreEvent, type StormEventState } from './stormEvents'
import type { Action, Assessment, Storm } from './types'

const LAYERS_KEY = 'c2.wx.layers'
export type LayerId = 'radar' | 'lightning' | 'motion'

function loadLayers(): Record<LayerId, boolean> {
  const def = { radar: true, lightning: true, motion: true }
  try {
    const v = localStorage.getItem(LAYERS_KEY)
    if (v) return { ...def, ...JSON.parse(v) }
  } catch {
    /* storage unavailable */
  }
  return def
}

const MODE_KEY = 'c2.wx.mode'
const PANEL_KEY = 'c2.wx.panelCollapsed'
function loadFlag(key: string): boolean {
  try {
    return localStorage.getItem(key) === '1'
  } catch {
    return false
  }
}
function saveFlag(key: string, v: boolean) {
  try {
    localStorage.setItem(key, v ? '1' : '0')
  } catch {
    /* ignore */
  }
}
export type FieldId = 'off' | FieldKind
export type PaletteId = 'operational' | 'classic'
export interface MapMode {
  field: FieldId
  palette: PaletteId
  particles: boolean
  track: boolean
  /** the weather controls popover is open */
  open: boolean
  /** one-line field scale on the map while the popover is closed */
  scale: boolean
}

function loadMode(): MapMode {
  const def: MapMode = { field: 'dbz', palette: 'operational', particles: false, track: true, open: false, scale: false }
  try {
    const v = localStorage.getItem(MODE_KEY)
    if (v) {
      const { legend: _legend, ...saved } = JSON.parse(v) as Partial<MapMode> & { legend?: boolean }
      void _legend // older versions stored a legend flag
      return { ...def, ...saved }
    }
  } catch {
    /* storage unavailable */
  }
  return def
}

const COMPASS = ['Пн', 'ПнСх', 'Сх', 'ПдСх', 'Пд', 'ПдЗх', 'Зх', 'ПнЗх']
const compass8 = (deg: number) => COMPASS[Math.round((((deg % 360) + 360) % 360) / 45) % 8]

export const useWeatherStore = defineStore('weather', () => {
  const ops = useOpsStore()
  const provider: WeatherProvider = new SimProvider()

  // ── state ───────────────────────────────────────────────
  /** storms are big plain objects mutated in place every tick: kept raw, the array is swapped to notify */
  const storms = shallowRef<Storm[]>([])
  const assessments = shallowRef<Assessment[]>([])
  /** module sim clock, ms (advances only while the simulation runs) */
  const simNow = ref(0)
  const layers = reactive(loadLayers())
  /** weather map mode (W5): active field, palette, wind particles, track and cone */
  const mode = reactive(loadMode())
  /** planner choices (W3): start option and per-mission autopause */
  const planner = reactive({ choice: 'now' as StartChoice, autopause: true })
  /** future starts waiting for their sim time */
  const scheduled = ref<ScheduledStart[]>([])
  let schedSeq = 0
  /** per-mission guards: autopause when the front is < 15 min, deadline of a partial start */
  const guards = new Map<string, { missionId: string; autopause: boolean; rtbAtSim?: number; note?: string }>()
  /**
   * Wall-clock labels for sim moments. Sim time runs faster than the wall clock, so a
   * label computed as «now + Δ» would drift towards the present. Each owner (a storm,
   * the planner) freezes a wall/sim anchor when it appears; every moment of that owner
   * is labelled from the anchor, so its label never changes and stays in order.
   */
  const anchors = new Map<string, { wall: number; sim: number }>()
  /** forecast track per storm, recomputed with the assessments */
  const forecasts = shallowRef(new Map<string, Forecast>())
  const autoProtect = ref(true)
  const selectedStormId = ref<string | null>(null)
  const panelOpen = ref(false)
  /** alert panel folded into a pill (remembered); escalations unfold it */
  const panelCollapsed = ref(loadFlag(PANEL_KEY))
  watch(panelCollapsed, (v) => saveFlag(PANEL_KEY, v))
  const sheltered = reactive(new Set<string>())
  /** `${stormId}:${actionId}` of actions the operator already ran */
  const executed = reactive(new Set<string>())
  /** bumped to make the map fly to the storm */
  const flyNonce = ref(0)
  const seq: Record<string, number> = {}
  let nameSeq = 0

  // bookkeeping that must not trigger renders
  /** one event per storm in the core log: ids, levels, timelines (design §13) */
  const evState: StormEventState = { eventIds: new Map(), levels: new Map(), peaks: new Map(), hail: new Map(), tally: new Map(), objLevels: new Map(), timelines: reactive({}) }
  /** consequences already applied: `${stormId}:${unitId}:${what}` */
  const applied = new Set<string>()
  /** wind values the core had before the module overrode them */
  const windBg: { wind?: { windMs: number; gustMs: number; windDirDeg: number }; rain?: number } = {}

  watch(mode, (v) => {
    try {
      localStorage.setItem(MODE_KEY, JSON.stringify(v))
    } catch {
      /* ignore */
    }
  })
  watch(layers, (v) => {
    try {
      localStorage.setItem(LAYERS_KEY, JSON.stringify(v))
    } catch {
      /* ignore */
    }
  })

  // ── getters ─────────────────────────────────────────────
  const stormById = computed(() => new Map(storms.value.map((s) => [s.id, s])))
  const assessmentById = computed(() => new Map(assessments.value.map((a) => [a.stormId, a])))

  const etaOf = (a: Assessment) => a.impacts[0]?.etaMin ?? a.sectorWindow?.from ?? Infinity
  /** the most serious alert across all storms */
  const top = computed(() => {
    const list = assessments.value.filter((a) => a.level !== 'none')
    list.sort((a, b) => levelRank(b.level) - levelRank(a.level) || etaOf(a) - etaOf(b))
    return list[0]
  })
  /** what the alert panel shows: the selected storm, or the most serious one */
  const focus = computed(() => {
    const sel = selectedStormId.value ? assessmentById.value.get(selectedStormId.value) : undefined
    return sel && sel.level !== 'none' ? sel : top.value
  })

  function anchorOf(owner: string) {
    let a = anchors.get(owner)
    if (!a) anchors.set(owner, (a = { wall: ops.now, sim: simNow.value }))
    return a
  }
  /** Frozen label of a sim moment (ms) for an owner. */
  function labelAt(owner: string, simMoment: number): string {
    const a = anchorOf(owner)
    return clock(a.wall + (simMoment - a.sim), false)
  }
  /** Frozen label of the moment `min` sim minutes from now. */
  const labelIn = (owner: string, min: number) => labelAt(owner, simNow.value + min * 60_000)

  /** background the weather fields start from: the core's calm values, not a storm override */
  function fieldBg(): Background {
    const w = windBg.wind ?? ops.weather
    return { windMs: w.windMs, windDirDeg: w.windDirDeg, tempC: ops.weather.tempC }
  }

  // ── actions ─────────────────────────────────────────────
  function touch() {
    storms.value = [...storms.value]
  }

  function refresh() {
    const ctx = buildCtx(ops, sheltered, simNow.value)
    assessments.value = storms.value.map((s) => assess(s, ctx))
    const sector = sectorCenter(ops)
    forecasts.value = new Map(storms.value.map((s) => [s.id, forecastTrack(s, simNow.value, sector)]))
  }

  function generate(req: StormRequest) {
    if (!provider.generate) return
    const prefix = PRESETS[req.type].prefix
    seq[prefix] = (seq[prefix] ?? 0) + 1
    const target = sectorCenter(ops)
    const s = markRaw(provider.generate(req, { target, simNow: simNow.value, seq: seq[prefix] }))
    if (s.type === 'hurricane' || s.type === 'windstorm') s.name = stormName(++nameSeq)
    anchorOf(s.id)
    storms.value = [...storms.value, s]
    refresh()
    const [, v] = toFrame(s.center, s.headingDeg, target)
    const from = compass8(s.headingDeg + 180)
    openStormEvent(evState, ops, s, assessmentById.value.get(s.id), (m) => labelIn(s.id, m),
      `новий осередок · ${Math.round(Math.abs(v) / 1000)} км на ${from}, курс на ${compass8(s.headingDeg)} ${Math.round(s.speedMs * 3.6)} км/год`)
    selectedStormId.value = s.id
    flyNonce.value++
    const a = assessmentById.value.get(s.id)
    // a new storm always unfolds the alert card
    panelCollapsed.value = false
    if (a && levelRank(a.level) >= levelRank('warning')) panelOpen.value = true
    return s
  }

  function forget(id: string) {
    for (const k of [...executed]) if (k.startsWith(`${id}:`)) executed.delete(k)
    if (selectedStormId.value === id) selectedStormId.value = null
    anchors.delete(id)
  }

  function restoreWind() {
    if (windBg.rain !== undefined) ops.weather.rainNext3hMm = windBg.rain
    windBg.rain = undefined
    if (windBg.wind) {
      // back to the background values the core had; its simulator keeps walking them from here
      Object.assign(ops.weather, windBg.wind)
      windBg.wind = undefined
    }
  }

  /** `reason` ends the storm's timeline and its event («Вирішено») */
  function remove(id: string, reason = 'видалено оператором') {
    closeStormEvent(evState, ops, id, reason)
    storms.value = storms.value.filter((s) => s.id !== id)
    forget(id)
    refresh()
    if (!storms.value.length) {
      restoreWind()
      panelOpen.value = false
    }
  }

  function clearAll() {
    for (const s of storms.value) {
      closeStormEvent(evState, ops, s.id, 'видалено оператором')
      forget(s.id)
    }
    storms.value = []
    assessments.value = []
    forecasts.value = new Map()
    panelOpen.value = false
    restoreWind()
  }

  /** `atLabel`: the label the operator saw when scheduling; frozen from then on */
  function schedule(s: Omit<ScheduledStart, 'id' | 'postponed' | 'atLabel' | 'stormRef'> & { atLabel?: string; stormRef?: string }) {
    const atLabel = s.atLabel ?? clock(ops.now + (s.atSim - simNow.value), false)
    const stormRef = s.stormRef ?? storms.value[0]?.id
    const item: ScheduledStart = { ...s, atLabel, stormRef, id: `PLN-${++schedSeq}`, postponed: 0 }
    scheduled.value = [...scheduled.value, item]
    ops.log('info', s.swarmId, `Заплановано старт ${ops.sourceName(s.swarmId)} · ${fieldName(s.fieldId)} о ${atLabel}`, {
      kind: 'weather', ref: stormRef, fieldId: s.fieldId,
    })
    return item
  }

  function cancelScheduled(id: string) {
    const it = scheduled.value.find((x) => x.id === id)
    if (!it) return
    scheduled.value = scheduled.value.filter((x) => x.id !== id)
    ops.log('info', it.swarmId, `Запланований старт ${ops.sourceName(it.swarmId)} · ${fieldName(it.fieldId)} о ${it.atLabel} скасовано`, { kind: 'weather', ref: it.stormRef, fieldId: it.fieldId })
  }

  /** Puts a just-launched mission under the module's guard (autopause / partial deadline). */
  function guardMission(swarmId: string, o: { autopause: boolean; rtbAtSim?: number; note?: string }) {
    const m = ops.swarmById.get(swarmId)?.mission
    if (m) guards.set(swarmId, { missionId: m.id, ...o })
  }

  function openPanel(stormId?: string) {
    if (stormId) selectedStormId.value = stormId
    panelOpen.value = true
    panelCollapsed.value = false
  }

  const isDone = (stormId: string, a: Action) => executed.has(`${stormId}:${a.id}`)

  function runAction(stormId: string, a: Action) {
    const ref = { kind: 'weather', ref: stormId }
    switch (a.kind) {
      // operator actions: the core logs them; tag that event with the storm
      case 'rtb':
        tagCoreEvent(ops, stormId, () => ops.rtbSwarm(a.targetId))
        break
      case 'pause':
        tagCoreEvent(ops, stormId, () => ops.pauseSwarm(a.targetId))
        break
      case 'stop':
        tagCoreEvent(ops, stormId, () => ops.stopUnit(a.targetId))
        break
      case 'shelter':
        sheltered.add(a.targetId)
        ops.log('info', a.targetId, `${ops.sourceName(a.targetId)}: завдання оператору бази — укрити борти в ангарі · ${stormId}`, ref)
        break
      case 'reschedule': {
        const as = assessmentById.value.get(stormId)
        const at = as ? rescheduleAtMin(as, a.targetId) : undefined
        const when = at !== undefined ? labelIn(stormId, at) : 'після вікна'
        ops.log('info', 'C2', `План ${fieldName(a.targetId)} перенесено на ${when} · після вікна ${stormId}`, { ...ref, fieldId: a.targetId })
        break
      }
    }
    executed.add(`${stormId}:${a.id}`)
    refresh()
  }

  return {
    provider, storms, assessments, forecasts, mode, planner, scheduled, guards, simNow, layers, autoProtect, selectedStormId, panelOpen, panelCollapsed, sheltered, executed, flyNonce,
    evState, applied, windBg,
    stormById, assessmentById, top, focus, fieldBg, labelAt, labelIn,
    touch, refresh, generate, remove, clearAll, openPanel, isDone, runAction, schedule, cancelScheduled, guardMission,
  }
})
