/**
 * Alert levels and recommended actions (design §5). Pure: takes plain targets, returns
 * plain assessments, so the UI and the tick hook share one source of truth.
 */
import { BASE_WIND_MS, MARGIN_MIN, NEAR_MIN, stormNoun } from '../presets'
import type { Action, AlertLevel, Assessment, HazardWindow, Impact, ImpactStatus, NamedWindow, Storm, Target, XY } from '../types'
import { etaToPoint, etaToPoints, unionWindows } from './eta'
import { hasHail, isSevere } from './storm'

const RANK: Record<AlertLevel, number> = { none: 0, info: 1, warning: 2, critical: 3 }
export const levelRank = (l: AlertLevel) => RANK[l]
export const maxLevel = (a: AlertLevel, b: AlertLevel): AlertLevel => (RANK[a] >= RANK[b] ? a : b)

/** Swarm in the air with a mission to finish. */
export function airLevel(etaMin: number, returnMin: number, missionLeftMin: number) {
  const decideByMin = etaMin - returnMin - MARGIN_MIN
  let level: AlertLevel = 'info'
  let status: ImpactStatus = 'ok'
  if (etaMin < returnMin + MARGIN_MIN) {
    level = 'critical'
    status = 'late'
  } else if (etaMin < missionLeftMin || etaMin <= NEAR_MIN) {
    level = 'warning'
    status = 'conflict'
  }
  return { level, status, decideByMin }
}

/** Swarm already flying home. */
export function rtbLevel(etaMin: number, returnMin: number) {
  if (etaMin < returnMin) return { level: 'critical' as AlertLevel, status: 'late' as ImpactStatus }
  if (etaMin < returnMin + MARGIN_MIN) return { level: 'warning' as AlertLevel, status: 'conflict' as ImpactStatus }
  return { level: 'info' as AlertLevel, status: 'ok' as ImpactStatus }
}

/** Swarm on the ground at the base: hail or strong wind within the hour is a threat unless sheltered. */
export function baseLevel(etaMin: number, storm: Storm, sheltered: boolean) {
  const threat = etaMin <= NEAR_MIN && (hasHail(storm) || storm.windMs >= BASE_WIND_MS)
  if (threat && !sheltered) return { level: 'warning' as AlertLevel, status: 'unsheltered' as ImpactStatus }
  return { level: 'info' as AlertLevel, status: (sheltered ? 'sheltered' : 'ok') as ImpactStatus }
}

/** Tractor / combine. */
export function groundLevel(etaMin: number, storm: Storm, moving: boolean) {
  let level: AlertLevel = 'info'
  if (isSevere(storm) && etaMin <= 15) level = 'critical'
  else if (etaMin <= NEAR_MIN) level = 'warning'
  const status: ImpactStatus = level === 'info' ? 'ok' : moving ? 'stop' : 'stopped'
  return { level, status }
}

export function impactOf(storm: Storm, t: Target, window: HazardWindow): Impact {
  const eta = window.from
  switch (t.kind) {
    case 'air': {
      const r = airLevel(eta, t.returnMin ?? 0, t.missionLeftMin ?? 0)
      return { target: t, window, etaMin: eta, level: r.level, status: r.status, decideByMin: r.decideByMin }
    }
    case 'rtb': {
      const r = rtbLevel(eta, t.returnMin ?? 0)
      return { target: t, window, etaMin: eta, ...r }
    }
    case 'base':
      return { target: t, window, etaMin: eta, ...baseLevel(eta, storm, !!t.sheltered) }
    case 'ground':
      return { target: t, window, etaMin: eta, ...groundLevel(eta, storm, !!t.moving) }
  }
}

export interface AssessCtx {
  targets: Target[]
  fields: { id: string; name: string; points: XY[] }[]
  base: XY
  /** sim time, ms */
  simNow?: number
}

const ACTION_ORDER = { rtb: 0, shelter: 1, stop: 2, pause: 3, reschedule: 4 } as const

export function assess(storm: Storm, ctx: AssessCtx): Assessment {
  const opts = { simNow: ctx.simNow }
  const impacts: Impact[] = []
  for (const t of ctx.targets) {
    const w = etaToPoint(storm, t.pos, opts)
    if (w) impacts.push(impactOf(storm, t, w))
  }
  impacts.sort((a, b) => RANK[b.level] - RANK[a.level] || a.etaMin - b.etaMin)

  const fieldWindows: NamedWindow[] = []
  for (const f of ctx.fields) {
    const w = etaToPoints(storm, f.points, opts)
    if (w) fieldWindows.push({ id: f.id, name: f.name, window: w })
  }
  fieldWindows.sort((a, b) => a.window.from - b.window.from)
  const baseWindow = etaToPoint(storm, ctx.base, opts)
  const sectorWindow = unionWindows([...fieldWindows.map((f) => f.window), baseWindow])

  let level: AlertLevel = impacts.reduce<AlertLevel>((l, i) => maxLevel(l, i.level), 'none')
  if (level === 'none' && sectorWindow && sectorWindow.from <= NEAR_MIN) level = 'info'

  // ── recommended actions ──
  const actions: Action[] = []
  const short = stormNoun(storm.type, storm.ef)
  for (const i of impacts) {
    const t = i.target
    if (i.level === 'info' || i.level === 'none') continue
    if (t.kind === 'air') {
      const ret = Math.ceil(t.returnMin ?? 0)
      actions.push({
        id: `rtb:${t.id}`, kind: 'rtb', targetId: t.id, label: `Повернути ${t.name} на базу`,
        note: `повернення ${ret} хв · запас ${Math.max(0, Math.floor(i.etaMin - (t.returnMin ?? 0)))} хв до фронту`,
        deadlineMin: i.decideByMin, primary: false, defaultOn: true,
      })
      if (i.etaMin >= 30 && (t.missionLeftMin ?? 0) > i.etaMin) {
        actions.push({
          id: `pause:${t.id}`, kind: 'pause', targetId: t.id, label: `Призупинити ${t.name}`,
          note: `місія не встигне до фронту · ${short}`, deadlineMin: i.decideByMin, primary: false, defaultOn: false,
        })
      }
    } else if (t.kind === 'base' && i.status === 'unsheltered') {
      actions.push({
        id: `shelter:${t.id}`, kind: 'shelter', targetId: t.id, label: `Укрити ${t.name} в ангарі`,
        note: 'завдання оператору бази', deadlineMin: i.etaMin - 5, primary: false, defaultOn: true,
      })
    } else if (t.kind === 'ground' && i.status === 'stop') {
      actions.push({
        id: `stop:${t.id}`, kind: 'stop', targetId: t.id, label: `${t.name}: зупинитись`,
        note: t.context, deadlineMin: i.etaMin - 5, primary: false, defaultOn: true,
      })
    }
  }
  const covered = new Set(impacts.filter((i) => i.target.kind === 'air').map((i) => i.target.fieldId))
  for (const f of fieldWindows) {
    if (covered.has(f.id)) continue
    actions.push({
      id: `reschedule:${f.id}`, kind: 'reschedule', targetId: f.id, label: `Перенести план ${f.name} після вікна`,
      note: 'кінець вікна + 10 хв на висихання листя', primary: false, defaultOn: false, deadlineMin: undefined,
    })
  }
  actions.sort((a, b) => ACTION_ORDER[a.kind] - ACTION_ORDER[b.kind] || (a.deadlineMin ?? 1e9) - (b.deadlineMin ?? 1e9))
  if (actions.length && actions[0].kind !== 'reschedule') actions[0].primary = true

  return { stormId: storm.id, level, impacts, actions, sectorWindow, fieldWindows, baseWindow }
}

/** When a reschedule action moves the plan to: end of the field's window + 10 min. */
export function rescheduleAtMin(a: Assessment, fieldId: string): number | undefined {
  const w = a.fieldWindows.find((f) => f.id === fieldId)?.window
  return w ? w.to + 10 : undefined
}
