/**
 * Weather window over a field for the mission planner (design §12.2): what the next
 * hours look like over one point, where flying is not allowed, and when to start.
 * Pure: storms are moved forward in time on copies, nothing is mutated.
 */
import { PHENOMENON_LABEL } from '../presets'
import type { PhenomenonKind, Storm, XY } from '../types'
import { basis } from './geometry'
import { hasHail, inHazard, lifeLeftMin, rainRateAt, windAt } from './storm'

export const GUST_LIMIT_MS = 5
export const DRY_MIN = 10
export const MIN_LEAD_MIN = 15
export const MARGIN_MIN = 10

export type SlotKind = PhenomenonKind | 'clear'

export interface WxSample {
  /** minutes from now */
  t: number
  rateMmH: number
  gustMs: number
  hazard: boolean
  kind: SlotKind
}

/** The storm as it will be `min` minutes from now (same shape, moved along its track). */
export function stormAt(s: Storm, min: number): Storm {
  const { f } = basis(s.headingDeg)
  const d = s.speedMs * min * 60
  return { ...s, center: [s.center[0] + f[0] * d, s.center[1] + f[1] * d] }
}

/** Weather over a point every `stepMin` for `horizonMin` (storms only while they live). */
export function sampleWeather(
  storms: Storm[],
  p: XY,
  simNow: number,
  bgWindMs: number,
  horizonMin = 360,
  stepMin = 2,
): WxSample[] {
  const out: WxSample[] = []
  for (let t = 0; t <= horizonMin; t += stepMin) {
    let rate = 0
    let gust = bgWindMs
    let hazard = false
    let kind: SlotKind = 'clear'
    let rank = 0
    for (const s0 of storms) {
      if (lifeLeftMin(s0, simNow) <= t) continue
      const s = stormAt(s0, t)
      const r = rainRateAt(s, p)
      const g = windAt(s, p, simNow + t * 60_000)
      const h = inHazard(s, p)
      rate = Math.max(rate, r)
      gust = Math.max(gust, g)
      hazard ||= h
      // dominant phenomenon, most dangerous first
      const k: [SlotKind, number] =
        h && s.type === 'tornado' ? ['tornado', 6]
        : h && r >= 30 && hasHail(s) ? ['hail', 5]
        : h && s.phenomena.some((x) => x.kind === 'lightning') ? ['lightning', 4]
        : g > GUST_LIMIT_MS && r < 8 ? ['gust', 3]
        : r >= 8 ? ['shower', 2]
        : r > 0 ? ['rain', 1]
        : ['clear', 0]
      if (k[1] > rank) {
        rank = k[1]
        kind = k[0]
      }
    }
    out.push({ t, rateMmH: rate, gustMs: gust, hazard, kind })
  }
  return out
}

export const isNoFly = (x: WxSample, gustLimit = GUST_LIMIT_MS) => x.hazard || x.gustMs > gustLimit || x.rateMmH > 0

export interface NoFlyWindow {
  from: number
  to: number
  /** the worst phenomenon inside */
  kind: SlotKind
}

const RANK: Record<SlotKind, number> = { tornado: 6, hail: 5, lightning: 4, gust: 3, shower: 2, rain: 1, snow: 1, sleet: 1, freezing_rain: 1, clear: 0 }

/** Merged no-fly intervals, minutes from now. */
export function noFlyWindows(samples: WxSample[], gustLimit = GUST_LIMIT_MS): NoFlyWindow[] {
  const out: NoFlyWindow[] = []
  const step = samples.length > 1 ? samples[1].t - samples[0].t : 1
  for (const x of samples) {
    if (!isNoFly(x, gustLimit)) continue
    const last = out[out.length - 1]
    if (last && x.t - last.to <= step + 1e-9) {
      last.to = x.t
      if (RANK[x.kind] > RANK[last.kind]) last.kind = x.kind
    } else out.push({ from: x.t, to: x.t, kind: x.kind })
  }
  return out
}

export interface WxSlot {
  /** minutes from now */
  from: number
  to: number
  kind: SlotKind
  rateMmH: number
  gustMs: number
  hazard: boolean
  noFly: boolean
}

/** Aggregates samples into display slots (30 min by default, 12 slots for 6 h). */
export function slotsOf(samples: WxSample[], slotMin = 30, count = 12): WxSlot[] {
  const out: WxSlot[] = []
  for (let k = 0; k < count; k++) {
    const from = k * slotMin
    const to = from + slotMin
    const xs = samples.filter((x) => x.t >= from && x.t < to)
    let kind: SlotKind = 'clear'
    for (const x of xs) if (RANK[x.kind] > RANK[kind]) kind = x.kind
    out.push({
      from,
      to,
      kind,
      rateMmH: Math.max(0, ...xs.map((x) => x.rateMmH)),
      gustMs: Math.max(0, ...xs.map((x) => x.gustMs)),
      hazard: xs.some((x) => x.hazard),
      noFly: xs.some((x) => isNoFly(x)),
    })
  }
  return out
}

/** Minutes of [a, b] that overlap the windows, and the worst phenomenon there. */
export function overlap(windows: NoFlyWindow[], a: number, b: number): { min: number; kind: SlotKind } {
  let min = 0
  let kind: SlotKind = 'clear'
  for (const w of windows) {
    const o = Math.min(b, w.to) - Math.max(a, w.from)
    if (o >= 0 && (o > 0 || (w.from >= a && w.from <= b))) {
      min += Math.max(o, 1)
      if (RANK[w.kind] > RANK[kind]) kind = w.kind
    }
  }
  return { min, kind }
}

export type StartChoice = 'now' | 'after' | 'partial'

export interface StartOption {
  id: StartChoice
  /** minutes from now */
  startMin: number
  available: boolean
  recommended: boolean
  /** why «now» is blocked / why an option is unavailable */
  reason?: string
  /** partial: when the swarm must head home, minutes from now */
  untilMin?: number
  /** the window that forced the choice */
  window?: NoFlyWindow
}

export const phenomenonText = (k: SlotKind) => (k === 'clear' ? 'погіршення' : k === 'lightning' ? 'грозу' : PHENOMENON_LABEL[k].toLowerCase())

/**
 * Start options for a mission of `durationMin` (design §12.2):
 * - «now» — blocked if the mission overlaps a no-fly window;
 * - «after» — end of the overlapping window + 10 min for the leaves to dry, moved past
 *   any later window the mission would hit; recommended;
 * - «partial» — start now and head home `returnMin + 10` before the window, only if the
 *   window starts at least 15 min from now.
 * Without anything in the way only «now» is offered.
 */
export function startOptions(
  windows: NoFlyWindow[],
  durationMin: number,
  opts: { returnMin: number; horizonMin?: number; dryMin?: number; minLeadMin?: number },
): StartOption[] {
  const horizon = opts.horizonMin ?? 360
  const dry = opts.dryMin ?? DRY_MIN
  const lead = opts.minLeadMin ?? MIN_LEAD_MIN
  const nowHit = overlap(windows, 0, durationMin)
  if (nowHit.min === 0) return [{ id: 'now', startMin: 0, available: true, recommended: true }]

  const first = windows.find((w) => w.to >= 0 && w.from <= durationMin)!
  const now: StartOption = {
    id: 'now', startMin: 0, available: false, recommended: false, window: first,
    reason: `перетинає ${phenomenonText(nowHit.kind)} на ${Math.round(nowHit.min)} хв`,
  }

  let start = first.to + dry
  for (let guard = 0; guard < 20; guard++) {
    const next = windows.find((w) => w.to >= start && w.from <= start + durationMin)
    if (!next) break
    start = next.to + dry
  }
  const after: StartOption =
    start <= horizon
      ? { id: 'after', startMin: start, available: true, recommended: true, window: first }
      : { id: 'after', startMin: start, available: false, recommended: false, reason: 'поза горизонтом прогнозу 6 год' }

  const until = first.from - opts.returnMin - MARGIN_MIN
  const partial: StartOption =
    first.from >= lead && until > 0
      ? { id: 'partial', startMin: 0, untilMin: until, available: true, recommended: false, window: first }
      : { id: 'partial', startMin: 0, available: false, recommended: false, reason: `до вікна менше ${lead} хв` }

  return [now, after, partial]
}

/** Rain expected over [a, b] minutes, mm (from the samples). */
export function rainMm(samples: WxSample[], a: number, b: number): number {
  const step = samples.length > 1 ? samples[1].t - samples[0].t : 1
  return samples.filter((x) => x.t >= a && x.t <= b).reduce((s, x) => s + (x.rateMmH * step) / 60, 0)
}

/** When the last rain before `startMin` ended (minutes from now), or null if it did not rain. */
export function lastRainEnd(samples: WxSample[], startMin: number): number | null {
  let end: number | null = null
  for (const x of samples) {
    if (x.t > startMin) break
    if (x.rateMmH > 0) end = x.t
  }
  return end
}
