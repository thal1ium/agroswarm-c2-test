/**
 * Planner side of the weather module (design §12.2): the weather window over a field,
 * scheduled starts and per-mission guards (autopause, partial-start deadline).
 */
import { centroid, toLocal } from '@/lib/geo'
import { fieldName } from '@/lib/format'
import type { SprayPlan } from '@/lib/mission'
import type { useOpsStore } from '@/stores/ops'
import type { SprayParams } from '@/types'
import { dist } from './engine/geometry'
import { noFlyWindows, overlap, phenomenonText, sampleWeather, slotsOf, startOptions } from './engine/window'
import { RTB_SPEED_MS } from './presets'
import type { Storm, XY } from './types'

type Ops = ReturnType<typeof useOpsStore>

export const fieldPoint = (ops: Ops, fieldId: string): XY => {
  const f = ops.fields.find((x) => x.id === fieldId)
  return f ? toLocal(centroid(f.polygon)) : toLocal(ops.base.pos)
}

export const returnMinFrom = (ops: Ops, p: XY) => dist(p, toLocal(ops.base.pos)) / RTB_SPEED_MS / 60

/** Everything the planner shows about the weather over a field for a mission. */
export function analyzeField(storms: Storm[], ops: Ops, fieldId: string, durationMin: number, simNow: number, bgWindMs: number) {
  const p = fieldPoint(ops, fieldId)
  const samples = sampleWeather(storms, p, simNow, bgWindMs, Math.max(360, durationMin + 150))
  const windows = noFlyWindows(samples)
  const returnMin = returnMinFrom(ops, p)
  return {
    samples,
    windows,
    slots: slotsOf(samples),
    returnMin,
    options: startOptions(windows, durationMin, { returnMin }),
  }
}

export interface ScheduledStart {
  id: string
  swarmId: string
  crewIds: string[]
  fieldId: string
  params: SprayParams
  plan: SprayPlan
  durationMin: number
  /** module sim time, ms */
  atSim: number
  /** wall-clock label frozen when scheduled (or postponed) */
  atLabel: string
  /** storm whose window caused the schedule (events link to it) */
  stormRef?: string
  autopause: boolean
  postponed: number
}

/** Plain copy of reactive planner data, safe to keep after the planner is gone. */
export const plain = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T

/** At the scheduled time: is the mission interval still clear? Returns the reason if not. */
export function recheck(storms: Storm[], ops: Ops, s: ScheduledStart, simNow: number, bgWindMs: number) {
  const a = analyzeField(storms, ops, s.fieldId, s.durationMin, simNow, bgWindMs)
  const hit = overlap(a.windows, 0, s.durationMin)
  if (hit.min === 0) return { ok: true as const }
  const after = a.options.find((o) => o.id === 'after')
  return {
    ok: false as const,
    reason: `${phenomenonText(hit.kind)} над ${fieldName(s.fieldId)} на ${Math.round(hit.min)} хв`,
    nextMin: after?.available ? after.startMin : 30,
  }
}

