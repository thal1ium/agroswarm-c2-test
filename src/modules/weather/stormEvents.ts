/**
 * One event per storm in the core log (design §13), updated in place: the text sums up the
 * storm, severity follows the highest level among objects, an escalation bumps it to the
 * top with status «Нова». The storm's timeline lives here (the core event only has `detail`).
 * Facts and actions stay separate events with `ref` = storm id.
 */
import { clock } from '@/lib/format'
import type { useOpsStore } from '@/stores/ops'
import type { OpsEvent, Severity } from '@/types'
import { levelRank } from './engine/impact'
import { stormTitle } from './presets'
import { plural } from './text'
import type { AlertLevel, Assessment, Storm } from './types'

type Ops = ReturnType<typeof useOpsStore>

export interface TimelineEntry {
  /** wall clock, ms */
  ts: number
  text: string
  level?: AlertLevel
}

export interface StormEventState {
  /** storm id → id of its event in ops.events */
  eventIds: Map<string, string>
  /** storm id → storm level rank last reflected in the event */
  levels: Map<string, number>
  /** storm id → highest level rank reached (the event keeps this severity) */
  peaks: Map<string, number>
  /** storm id → the single «hail over the base» fact event and the swarms named in it */
  hail: Map<string, { eventId: string; names: string[] }>
  /** storm id → consequences that actually happened (kept apart from the forward-looking impact) */
  tally: Map<string, Tally>
  /** `${stormId}:${objectId}` → object level rank already in the timeline */
  objLevels: Map<string, number>
  /** storm id → timeline (reactive in the store) */
  timelines: Record<string, TimelineEntry[]>
}

export interface Tally {
  stopped: Set<string>
  damaged: Set<string>
  lost: Set<string>
  /** base name when hail hit unsheltered swarms there */
  hailBase?: string
}

export const DRONES = ['борт', 'борти', 'бортів'] as const

const tallyOf = (st: StormEventState, id: string): Tally => {
  let t = st.tally.get(id)
  if (!t) st.tally.set(id, (t = { stopped: new Set(), damaged: new Set(), lost: new Set() }))
  return t
}

/** Records a consequence for the storm's summary. */
export function recordConsequence(st: StormEventState, stormId: string, what: 'stopped' | 'damaged' | 'lost', objectId: string) {
  const t = tallyOf(st, stormId)
  t[what].add(objectId)
  // a damaged unit is no longer counted as merely stopped
  if (what === 'damaged') t.stopped.delete(objectId)
}

/** «зупинено 4 од. · пошкоджено 1 од. · втрачено 2 борти · град над База-1»; '' when nothing happened. */
export function tallyText(t: Tally | undefined): string {
  if (!t) return ''
  const parts: string[] = []
  if (t.stopped.size) parts.push(`зупинено ${t.stopped.size} од.`)
  if (t.damaged.size) parts.push(`пошкоджено ${t.damaged.size} од.`)
  if (t.lost.size) parts.push(`втрачено ${t.lost.size} ${plural(t.lost.size, DRONES)}`)
  if (t.hailBase) parts.push(`град над ${t.hailBase}`)
  return parts.join(' · ')
}

export const OBJECTS = ["об'єкт", "об'єкти", "об'єктів"] as const
export const CONFLICTS = ['конфлікт', 'конфлікти', 'конфліктів'] as const

const LEVEL_TEXT: Record<AlertLevel, string> = { none: 'загрози немає', info: 'прогноз', warning: 'небезпека', critical: 'критична' }

const LEVELS: AlertLevel[] = ['none', 'info', 'warning', 'critical']

const severityOf = (l: AlertLevel): Severity => (l === 'critical' ? 'critical' : l === 'warning' ? 'warning' : 'info')

/**
 * W1 terms: a «конфлікт» is a swarm in the air that can't finish its mission before the
 * front (flagged «конфлікт», or «не встигає» once critical); every other object at
 * warning/critical is «під загрозою».
 */
export function impactCounts(a: Assessment | undefined) {
  const imp = a?.impacts ?? []
  const conflicts = imp.filter((i) => i.target.kind === 'air' && (i.status === 'conflict' || i.status === 'late')).length
  const atRisk = imp.filter((i) => i.level === 'warning' || i.level === 'critical').length - conflicts
  return { objects: imp.length, conflicts, atRisk }
}

/** «зачіпає 8 об'єктів · 1 конфлікт · 6 під загрозою» (zero parts omitted). */
export function countsText(objects: number, conflicts: number, atRisk: number): string {
  if (!objects) return 'техніку не зачеплено'
  const parts = [`зачіпає ${objects} ${plural(objects, OBJECTS)}`]
  if (conflicts) parts.push(`${conflicts} ${plural(conflicts, CONFLICTS)}`)
  if (atRisk) parts.push(`${atRisk} під загрозою`)
  return parts.join(' · ')
}

/** «ГР-1 · Гроза з градом — П-14 о 11:50 · зачіпає 6 об'єктів · 1 конфлікт · 4 під загрозою» */
export const stormHead = (s: Storm) => `${s.id} · ${stormTitle(s.type, s.ef)}${s.name ? ` «${s.name}»` : ''}`

export interface TextOpts {
  peakRank?: number
  /** the hazard zone is behind the whole sector */
  passed?: boolean
  tally?: Tally
}

export function stormEventText(s: Storm, a: Assessment | undefined, labelIn: (min: number) => string, o: TextOpts = {}): string {
  const title = stormHead(s)
  if (!a) return title
  const done = tallyText(o.tally)
  // after the storm: what actually happened, not what is still ahead
  if (o.passed) return `${title} — шторм пройшов сектор · ${done || 'техніку не зачеплено'}`
  const first = a.fieldWindows[0]
  const front = first ? ` — ${first.name} ${first.window.from < 0.5 ? 'зараз' : `о ${labelIn(first.window.from)}`}` : ' — повз сектор'
  const c = impactCounts(a)
  const already = done ? ` · вже: ${done}` : ''
  // the event keeps its peak severity; say where the storm is now when it has eased
  const now = levelRank(a.level) < (o.peakRank ?? 0) ? ` · зараз: ${LEVEL_TEXT[a.level]}` : ''
  return `${title}${front} · ${countsText(c.objects, c.conflicts, c.atRisk)}${already}${now}`
}

const find = (ops: Ops, id: string | undefined) => (id ? ops.events.find((e) => e.id === id) : undefined)

function addLine(st: StormEventState, stormId: string, text: string, level?: AlertLevel) {
  ;(st.timelines[stormId] ??= []).push({ ts: Date.now(), text, level })
}

/** Moves an event to the top of the log with a fresh timestamp. */
function bump(ops: Ops, e: OpsEvent) {
  const i = ops.events.indexOf(e)
  if (i > 0) {
    ops.events.splice(i, 1)
    ops.events.unshift(e)
  }
  e.ts = Date.now()
}

/** Creates the storm's event when it appears. */
export function openStormEvent(st: StormEventState, ops: Ops, s: Storm, a: Assessment | undefined, labelIn: (min: number) => string, firstLine: string) {
  const level = a?.level ?? 'none'
  ops.log(severityOf(level), s.id, stormEventText(s, a, labelIn), { kind: 'weather', ref: s.id, status: level === 'warning' || level === 'critical' ? 'new' : 'closed' })
  st.eventIds.set(s.id, ops.events[0].id)
  st.levels.set(s.id, levelRank(level))
  st.peaks.set(s.id, Math.max(st.peaks.get(s.id) ?? 0, levelRank(level)))
  addLine(st, s.id, firstLine, level)
  for (const i of a?.impacts ?? []) if (i.level === 'warning' || i.level === 'critical') st.objLevels.set(`${s.id}:${i.target.id}`, levelRank(i.level))
}

/**
 * Brings the storm's event in line with the assessment. Returns true when the storm
 * level went up (the caller unfolds the alert card on critical).
 */
export function syncStormEvent(st: StormEventState, ops: Ops, s: Storm, a: Assessment, labelIn: (min: number) => string, passed = false): boolean {
  let e = find(ops, st.eventIds.get(s.id))
  if (!e) {
    // the core trims its log at 300 events: start the storm's event again
    openStormEvent(st, ops, s, a, labelIn, 'подію шторму відновлено')
    e = find(ops, st.eventIds.get(s.id))!
  }
  const rank = levelRank(a.level)
  const prev = st.levels.get(s.id) ?? 0

  // object escalations go to the timeline quietly
  const raised: string[] = []
  for (const i of a.impacts) {
    if (i.level !== 'warning' && i.level !== 'critical') continue
    const k = `${s.id}:${i.target.id}`
    const r = levelRank(i.level)
    if (r <= (st.objLevels.get(k) ?? 0)) continue
    st.objLevels.set(k, r)
    raised.push(`${i.target.name} → ${LEVEL_TEXT[i.level]}`)
    addLine(st, s.id, `${i.target.name} → ${LEVEL_TEXT[i.level]}`, i.level)
  }

  const peak = Math.max(st.peaks.get(s.id) ?? 0, rank)
  st.peaks.set(s.id, peak)
  e.text = stormEventText(s, a, labelIn, { peakRank: peak, passed, tally: st.tally.get(s.id) })
  e.severity = severityOf(LEVELS[peak])
  st.levels.set(s.id, rank)
  if (rank > prev && rank >= levelRank('warning')) {
    // escalation of the storm: to the top, «Нова», a timeline line
    e.status = 'new'
    bump(ops, e)
    if (!raised.length) addLine(st, s.id, `рівень шторму → ${LEVEL_TEXT[a.level]}`, a.level)
    return true
  }
  return false
}

/** The storm is gone: its event becomes «Вирішено» with a final timeline line. */
export function closeStormEvent(st: StormEventState, ops: Ops, stormId: string, reason: string) {
  const e = find(ops, st.eventIds.get(stormId))
  if (e) {
    e.status = 'resolved'
    e.text = `${e.text.split(' — ')[0]} — ${reason} · ${tallyText(st.tally.get(stormId)) || 'техніку не зачеплено'}`
  }
  addLine(st, stormId, reason)
  st.eventIds.delete(stormId)
  st.levels.delete(stormId)
  st.peaks.delete(stormId)
  st.hail.delete(stormId)
  for (const k of [...st.objLevels.keys()]) if (k.startsWith(`${stormId}:`)) st.objLevels.delete(k)
}

/**
 * One fact event per storm for hail over an unsheltered base, listing every exposed swarm;
 * swarms exposed later are added to the same event in place.
 */
export function hailOverBase(st: StormEventState, ops: Ops, stormId: string, baseName: string, names: string[]) {
  const text = (list: string[]) => `Град над ${baseName} · не укриті: ${list.join(', ')}`
  const cur = st.hail.get(stormId)
  const e = find(ops, cur?.eventId)
  if (cur && e) {
    const add = names.filter((n) => !cur.names.includes(n))
    if (!add.length) return
    cur.names.push(...add)
    e.text = text(cur.names)
    return
  }
  ops.log('warning', stormId, text(names), { kind: 'weather', ref: stormId })
  st.hail.set(stormId, { eventId: ops.events[0].id, names: [...names] })
  tallyOf(st, stormId).hailBase = baseName
}

/**
 * Runs a core action and tags the event it logged (if any) with the storm, so operator
 * actions show up under «Метео» and open the storm's detail.
 */
export function tagCoreEvent(ops: Ops, stormId: string, run: () => void) {
  const before = ops.events[0]
  run()
  const e = ops.events[0]
  if (e && e !== before && !e.kind) {
    e.kind = 'weather'
    e.ref = stormId
  }
}

export const timeLabel = (ts: number) => clock(ts, false)
