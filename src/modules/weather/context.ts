/**
 * Bridge from the core ops store to the engine's plain data: what the storm can hit.
 */
import { centroid, toLocal } from '@/lib/geo'
import { fieldName } from '@/lib/format'
import type { useOpsStore } from '@/stores/ops'
import type { Swarm } from '@/types'
import type { AssessCtx } from './engine/impact'
import { dist } from './engine/geometry'
import { RTB_SPEED_MS } from './presets'
import type { Target, XY } from './types'

type Ops = ReturnType<typeof useOpsStore>

export const AIR_STATUSES = ['working', 'paused', 'hover', 'rtb'] as const
const FLYING_SWARM = ['spraying', 'paused', 'hover']
const MOVING_GROUND = ['working', 'transit', 'unloading']

/** Centre of the sector: middle of the fields' bounding box. */
export function sectorCenter(ops: Ops): XY {
  const pts = ops.fields.flatMap((f) => f.polygon.map(toLocal))
  const xs = pts.map((p) => p[0])
  const ys = pts.map((p) => p[1])
  return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2]
}

/** Every point that should be in view together with a storm. */
export function sectorPoints(ops: Ops): XY[] {
  return [...ops.fields.flatMap((f) => f.polygon.map(toLocal)), toLocal(ops.base.pos)]
}

const minutesHome = (from: XY, base: XY) => dist(from, base) / RTB_SPEED_MS / 60

function swarmTarget(ops: Ops, s: Swarm, base: XY, sheltered: Set<string>): Target {
  const drones = ops.dronesOf(s)
  const airborne = drones.filter((d) => (AIR_STATUSES as readonly string[]).includes(d.status) || (d.status === 'estop' && d.altM > 0.5))
  const fieldId = s.mission?.params.fieldId
  const flying = FLYING_SWARM.includes(s.status) || (s.status === 'estop' && airborne.length > 0)
  if (flying && airborne.length) {
    const pos = toLocal(airborne[0].pos)
    const state = s.status === 'paused' ? 'пауза' : s.status === 'hover' ? 'зависання' : s.status === 'estop' ? 'E-STOP' : 'у повітрі'
    return {
      id: s.id, name: s.name, kind: 'air', pos, fieldId,
      context: `${fieldName(fieldId)} · ${state}`,
      missionLeftMin: ops.swarmProgress(s)?.etaMin ?? 0,
      returnMin: minutesHome(pos, base),
    }
  }
  if (s.status === 'rtb' && airborne.length) {
    const ret = Math.max(...airborne.map((d) => minutesHome(toLocal(d.pos), base)))
    return { id: s.id, name: s.name, kind: 'rtb', pos: toLocal(airborne[0].pos), context: 'RTB', returnMin: ret }
  }
  const state = s.status === 'charging' ? 'зарядка' : s.status === 'ready' ? 'готовий' : 'на землі'
  return { id: s.id, name: s.name, kind: 'base', pos: base, context: `${ops.base.name} · ${state}`, sheltered: sheltered.has(s.id) }
}

export function buildCtx(ops: Ops, sheltered: Set<string>, simNow: number): AssessCtx {
  const base = toLocal(ops.base.pos)
  const targets: Target[] = ops.swarms.map((s) => swarmTarget(ops, s, base, sheltered))
  for (const u of ops.units) {
    if (u.kind === 'drone' || u.status === 'offline' || u.status === 'maintenance') continue
    const where = fieldName(u.fieldId) === '—' ? '' : `${fieldName(u.fieldId)} · `
    const what = u.kind === 'combine' ? `бункер ${Math.round((u.hopperT / u.hopperCapT) * 100)}%` : u.task.split(' · ')[0].toLowerCase()
    targets.push({
      id: u.id, name: u.name, kind: 'ground', pos: toLocal(u.pos), fieldId: u.fieldId,
      context: `${where}${what}`, moving: MOVING_GROUND.includes(u.status),
    })
  }
  const fields = ops.fields.map((f) => ({ id: f.id, name: f.name, points: [...f.polygon.map(toLocal), toLocal(centroid(f.polygon))] }))
  return { targets, fields, base, simNow }
}
