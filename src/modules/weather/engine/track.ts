/**
 * Storm track: recorded history, forecast from the motion and the life cycle, intensity
 * categories and the uncertainty cone (design §11.5).
 */
import type { EF, Storm, StormType, TrackSample, XY } from '../types'
import { basis, fromFrame } from './geometry'
import { etaToPoint } from './eta'
import { intensity, lifeLeftMin } from './storm'

export type CategoryScale = 'ss' | 'ef' | 'bft' | 'dot'
export interface Category {
  /** text on the marker: TS, 1…5, EF2, 11; empty for plain dots */
  label: string
  /** 0…5: index into the category colour ramp */
  level: number
  scale: CategoryScale
}

export const SCALE_NAME: Record<CategoryScale, string> = {
  ss: 'Саффір–Сімпсон',
  ef: 'Шкала EF',
  bft: 'Бофорт',
  dot: '',
}

/** Saffir–Simpson by sustained wind, m/s: 0 = tropical storm, 1…5 = hurricane category. */
export function saffirSimpson(windMs: number): number {
  if (windMs < 33) return 0
  if (windMs < 43) return 1
  if (windMs < 50) return 2
  if (windMs < 58) return 3
  if (windMs < 70) return 4
  return 5
}

/** Beaufort force for storm winds (10…12; 9 and below collapse to 9). */
export function beaufort(windMs: number): number {
  if (windMs >= 32.7) return 12
  if (windMs >= 28.5) return 11
  if (windMs >= 24.5) return 10
  return 9
}

export function categoryOf(type: StormType, windMs: number, ef?: EF): Category {
  switch (type) {
    case 'hurricane': {
      const c = saffirSimpson(windMs)
      return { label: c === 0 ? 'TS' : String(c), level: c, scale: 'ss' }
    }
    case 'tornado':
      return { label: `EF${ef ?? 0}`, level: ef ?? 0, scale: 'ef' }
    case 'windstorm': {
      const b = beaufort(windMs)
      return { label: String(b), level: Math.max(0, b - 9), scale: 'bft' }
    }
    default:
      return { label: '', level: 0, scale: 'dot' }
  }
}

/** Marker steps, minutes. */
export const STEPS = [5, 10, 15, 30, 60, 180] as const
/** The largest step that still gives at least 5 forecast points (5 min for short storms). */
export function pickStep(horizonMin: number): number {
  let best: number = STEPS[0]
  for (const s of STEPS) if (Math.floor(horizonMin / s) >= 5) best = s
  return best
}
/** Step and number of forecast points: 5–7 whenever the horizon allows (≥ 25 min). */
export function markerPlan(horizonMin: number, step = pickStep(horizonMin)) {
  return { step, n: Math.max(1, Math.min(7, Math.floor(horizonMin / step))) }
}

const CONE_R0: Record<StormType, number> = { hurricane: 10_000, windstorm: 5_000, thunderstorm: 1_500, squall: 1_500, tornado: 800 }
/** Cone radius, m: initial radius + 15% of the distance travelled by then. */
export function coneRadius(s: Storm, tMin: number): number {
  return CONE_R0[s.type] + 0.15 * s.speedMs * Math.max(0, tMin) * 60
}

/** ± minutes on an ETA from the cone (along-track uncertainty). */
export function etaSpreadMin(s: Storm, etaMin: number): number {
  return Math.max(1, Math.round(coneRadius(s, etaMin) / s.speedMs / 60))
}

/** Where the track runs: the vortex for a tornado, otherwise the centre. */
export function anchorOf(s: Storm, center: XY = s.center): XY {
  return s.vortex ? fromFrame(center, s.headingDeg, s.vortex) : center
}

export interface TrackPoint {
  /** minutes from now (negative = history) */
  tMin: number
  pos: XY
  windMs: number
  cat: Category
  /** the hazard zone covers the sector around this point's time */
  hits: boolean
  /** cone radius at this point, m */
  radiusM: number
}

export interface Forecast {
  stepMin: number
  points: TrackPoint[]
  /** cone outline, world metres */
  cone: XY[]
}

/** Forecast horizon: until the storm dies, at most 12 h. */
export const horizonOf = (s: Storm, simNow: number) => Math.max(0, Math.min(720, lifeLeftMin(s, simNow)))

export function forecastTrack(s: Storm, simNow: number, sector: XY): Forecast {
  const horizon = horizonOf(s, simNow)
  const { step: stepMin, n } = markerPlan(horizon, s.historyStepMin)
  const { f } = basis(s.headingDeg)
  const win = etaToPoint(s, sector, { simNow, horizonMin: horizon + stepMin })
  const a0 = anchorOf(s)
  const points: TrackPoint[] = []
  // markers sit on a fixed sim-time grid (multiples of the step), so a marker keeps its
  // moment — and its time label — while the storm moves; the first one is «now»
  const nowMin = simNow / 60_000
  let first = stepMin - (((nowMin % stepMin) + stepMin) % stepMin)
  if (first < stepMin * 0.25) first += stepMin
  for (let k = 0; k <= n; k++) {
    const t = k === 0 ? 0 : first + (k - 1) * stepMin
    const d = s.speedMs * t * 60
    const w = s.windMs * intensity(s, simNow + t * 60_000)
    const lo = t - stepMin / 2
    const hi = t + stepMin / 2
    points.push({
      tMin: t,
      pos: [a0[0] + f[0] * d, a0[1] + f[1] * d],
      windMs: w,
      cat: categoryOf(s.type, w, s.ef),
      hits: !!win && win.from <= hi && win.to >= lo,
      radiusM: coneRadius(s, t),
    })
  }
  return { stepMin, points, cone: coneOutline(points) }
}

/**
 * Outline of a cone along points with growing radii: left side out, a round cap at the
 * far end, right side back, a small round cap at the start.
 */
export function coneOutline(points: { pos: XY; radiusM: number }[], capSteps = 12): XY[] {
  if (points.length < 2) return []
  const dir = (i: number): XY => {
    const a = points[Math.max(0, i - 1)].pos
    const b = points[Math.min(points.length - 1, i + 1)].pos
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
    return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]
  }
  const left: XY[] = []
  const right: XY[] = []
  points.forEach((p, i) => {
    const [dx, dy] = dir(i)
    left.push([p.pos[0] - dy * p.radiusM, p.pos[1] + dx * p.radiusM])
    right.push([p.pos[0] + dy * p.radiusM, p.pos[1] - dx * p.radiusM])
  })
  const cap = (p: { pos: XY; radiusM: number }, d: XY, end: boolean): XY[] => {
    const base = Math.atan2(d[1], d[0]) + (end ? Math.PI / 2 : -Math.PI / 2)
    const out: XY[] = []
    for (let k = 1; k < capSteps; k++) {
      const a = base - (k / capSteps) * Math.PI
      out.push([p.pos[0] + Math.cos(a) * p.radiusM, p.pos[1] + Math.sin(a) * p.radiusM])
    }
    return out
  }
  const last = points.length - 1
  return [...left, ...cap(points[last], dir(last), true), ...right.reverse(), ...cap(points[0], dir(0), false)]
}

// ── history ───────────────────────────────────────────────────

/** Back-fills `n` samples before now so a fresh storm already shows where it came from. */
export function seedHistory(s: Storm, simNow: number, n = 4) {
  const step = pickStep(horizonOf(s, simNow))
  s.historyStepMin = step
  const { f } = basis(s.headingDeg)
  const a0 = anchorOf(s)
  const out: TrackSample[] = []
  for (let k = n; k >= 1; k--) {
    const t = -k * step
    const d = s.speedMs * t * 60
    // before it was first seen the storm was weaker
    const k0 = Math.max(0.5, 0.95 - k * 0.1)
    out.push({ t: simNow + t * 60_000, pos: [a0[0] + f[0] * d, a0[1] + f[1] * d], windMs: s.windMs * k0 })
  }
  s.history = out
}

/** Appends a sample when the last one is a full step old. */
export function recordHistory(s: Storm, simNow: number) {
  const step = (s.historyStepMin ?? 15) * 60_000
  const h = (s.history ??= [])
  const last = h[h.length - 1]
  if (last && simNow - last.t < step) return
  h.push({ t: simNow, pos: anchorOf(s), windMs: s.windMs * intensity(s, simNow) })
  if (h.length > 48) h.splice(0, h.length - 48)
}

/** Mock central pressure by Saffir–Simpson category, hPa. */
export const PRESSURE_HPA = [995, 985, 970, 955, 940, 920] as const

const NAMES = ['Андрій', 'Богдана', 'Василь', 'Галина', 'Дмитро', 'Євгенія', 'Захар', 'Ірина', 'Кирило', 'Леся', 'Микола', 'Оксана', 'Петро', 'Роксолана', 'Степан', 'Тетяна']
/** Names go in turn, shared by hurricanes and windstorms. */
export const stormName = (n: number) => NAMES[(n - 1 + NAMES.length) % NAMES.length]
