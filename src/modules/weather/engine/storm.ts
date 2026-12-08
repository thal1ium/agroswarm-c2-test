/**
 * Storm model: creation from a preset, motion, life cycle, wind and rain fields.
 * A storm is a rigid shape moving at constant speed; intensity follows a
 * grow → mature → decay cycle.
 */
import {
  BAND_RATE_MMH,
  EF_CORRIDOR_M,
  EF_WIND,
  PRESETS,
  SIZE,
} from '../presets'
import type { Band, BandLevel, EF, Phenomenon, Poly, Shape, Storm, StormType, XY } from '../types'
import {
  basis,
  between,
  blob,
  circle,
  dist,
  fromFrame,
  intervalsAt,
  lerp,
  pointInPoly,
  pointInShape,
  ring,
  ringSector,
  shapeBounds,
  spiralArm,
  toFrame,
  type Rng,
} from './geometry'

const MIN_MS = 60_000
const DEG = Math.PI / 180

interface Shapes {
  bands: Band[]
  hail?: Poly
  hazard: Shape
  front?: XY[]
  vortex?: XY
  corridorM?: number
  eyeM?: number
  phenomena: Phenomenon[]
  windMs: number
}

const band = (level: BandLevel, outer: XY[]): Band => ({ level, poly: { outer } })

/** Leading edge of an ellipse-like shape, ordered by increasing u. */
function frontArc(cu: number, cv: number, ru: number, rv: number, power = 2, n = 24): XY[] {
  const pts: XY[] = []
  const e = 2 / power
  for (let i = 0; i <= n; i++) {
    const a = lerp(150, 30, i / n) * DEG
    const c = Math.cos(a)
    const s = Math.sin(a)
    pts.push([cu + ru * Math.sign(c) * Math.abs(c) ** e, cv + rv * Math.sign(s) * Math.abs(s) ** e])
  }
  return pts
}

/** Supercell-like convective cell (thunderstorm, tornado parent). `k` scales the size. */
function convectiveCell(ru: number, rv: number, aheadM: number, rng: Rng) {
  const L0 = blob(0, 0, ru, rv, { rng, amp: 0.08 })
  const c1: [number, number, number, number] = [0, rv * 0.17, ru * 0.75, rv * 0.7]
  const L1 = blob(...c1, { rng, amp: 0.09 })
  const L2 = blob(ru * 0.06, rv * 0.3, ru * 0.45, rv * 0.4, { rng, amp: 0.12 })
  const L3 = blob(ru * 0.09, rv * 0.38, ru * 0.2, rv * 0.18, { rng, amp: 0.12 })
  // hazard: the moderate band and everything heavier, plus the gust front `aheadM` in front
  const hz: [number, number, number, number] = [c1[0], c1[1] + aheadM / 2, c1[2] * 0.95, c1[3] + aheadM / 2]
  const hazard: Shape = [{ outer: L1 }, { outer: blob(...hz) }]
  return { bands: [band(0, L0), band(1, L1), band(2, L2), band(3, L3)], hail: { outer: L3 }, hazard, front: frontArc(...hz) }
}

export function buildShapes(type: StormType, ef: EF, rng: Rng): Shapes {
  const wind = between(rng, PRESETS[type].windMs)
  switch (type) {
    case 'thunderstorm': {
      const { ru, rv, frontAheadM } = SIZE.thunderstorm
      const cell = convectiveCell(ru, rv, frontAheadM, rng)
      const hailProb = lerp(0.5, 0.7, rng())
      return {
        ...cell,
        windMs: wind,
        phenomena: [
          { kind: 'lightning', prob: 0.95, unit: 'за 10 хв', source: 'блискавки' },
          { kind: 'hail', prob: hailProb, value: 2, unit: 'см', source: 'радар' },
          { kind: 'gust', prob: 0.8, value: Math.round(wind), unit: 'м/с', source: 'модель' },
          { kind: 'shower', prob: 0.85, value: 30, unit: 'мм/год', source: 'радар' },
        ],
      }
    }
    case 'squall': {
      const { ru, rv, frontAheadM } = SIZE.squall
      const hz: [number, number, number, number] = [0, frontAheadM / 2, ru, rv + frontAheadM / 2]
      return {
        bands: [
          band(0, blob(0, -rv, ru * 1.05, rv * 2, { rng, amp: 0.05, power: 3 })),
          band(1, blob(0, rv * 0.12, ru * 0.97, rv * 0.88, { rng, amp: 0.04, power: 4 })),
          band(2, blob(0, rv * 0.4, ru * 0.8, rv * 0.4, { rng, amp: 0.08, power: 4 })),
          band(3, blob((rng() - 0.5) * ru * 0.4, rv * 0.52, ru * 0.25, rv * 0.18, { rng, amp: 0.1 })),
        ],
        hazard: [{ outer: blob(...hz, { power: 6, n: 96 }) }],
        front: frontArc(...hz, 6, 32),
        windMs: wind,
        phenomena: [
          { kind: 'gust', prob: 0.9, value: Math.round(wind), unit: 'м/с', source: 'модель' },
          { kind: 'shower', prob: 0.8, value: 25, unit: 'мм/год', source: 'радар' },
          { kind: 'lightning', prob: 0.6, unit: 'за 10 хв', source: 'блискавки' },
        ],
      }
    }
    case 'windstorm': {
      const { ru, rv } = SIZE.windstorm
      const blobs: Band[] = []
      const n = 1 + Math.floor(rng() * 3)
      for (let i = 0; i < n; i++) {
        blobs.push(band(0, blob((rng() - 0.5) * ru, (rng() - 0.5) * rv, lerp(5000, 9000, rng()), lerp(3500, 6000, rng()), { rng, amp: 0.15 })))
      }
      return {
        bands: blobs,
        hazard: [{ outer: blob(0, 0, ru, rv, { rng, amp: 0.04, n: 96 }) }],
        front: frontArc(0, 0, ru, rv),
        windMs: wind,
        phenomena: [
          { kind: 'gust', prob: 0.95, value: Math.round(wind), unit: 'м/с', source: 'станції' },
          { kind: 'rain', prob: 0.4, value: 2, unit: 'мм/год', source: 'радар' },
        ],
      }
    }
    case 'hurricane': {
      const { r, eye, hazardR } = SIZE.hurricane
      const arms = 3 + Math.floor(rng() * 2)
      const phase0 = rng() * Math.PI * 2
      const a0 = rng() * Math.PI * 2
      return {
        bands: [
          { level: 0, poly: ring(eye, r) },
          ...Array.from({ length: arms }, (_, k) => band(1, spiralArm(phase0 + (k / arms) * Math.PI * 2, eye * 1.6, r * 0.95, 0.75, 18_000))),
          { level: 2, poly: ring(eye, eye * 1.7) },
          band(3, ringSector(eye * 1.08, eye * 1.5, a0, a0 + 1.3)),
          band(3, ringSector(eye * 1.08, eye * 1.5, a0 + Math.PI, a0 + Math.PI + 0.9)),
        ],
        hazard: [ring(eye, hazardR)],
        eyeM: eye,
        windMs: wind,
        phenomena: [
          { kind: 'gust', prob: 0.99, value: Math.round(wind), unit: 'м/с', source: 'модель' },
          { kind: 'shower', prob: 0.95, value: 60, unit: 'мм/год', source: 'радар' },
          { kind: 'lightning', prob: 0.4, unit: 'за 10 хв', source: 'блискавки' },
        ],
      }
    }
    case 'tornado': {
      const { ru, rv, frontAheadM, marginM } = SIZE.tornado
      const cell = convectiveCell(ru, rv, frontAheadM, rng)
      // the vortex hangs on the rear-right flank of the parent cell (the hook)
      const vortex: XY = [ru * 0.4, -rv * 0.55]
      const corridorM = EF_CORRIDOR_M[ef]
      const efWind = between(rng, EF_WIND[ef])
      const hook = band(2, blob(vortex[0] - 500, vortex[1] + 500, 1400, 1100, { rng, amp: 0.15 }))
      return {
        ...cell,
        bands: [...cell.bands.slice(0, 2), hook, ...cell.bands.slice(2)],
        hazard: [...cell.hazard, { outer: circle(vortex[0], vortex[1], corridorM / 2 + marginM, 48) }],
        vortex,
        corridorM,
        windMs: efWind,
        phenomena: [
          { kind: 'tornado', prob: Math.min(0.95, 0.6 + ef * 0.07), value: Math.round(efWind), unit: 'м/с', source: 'модель' },
          { kind: 'lightning', prob: 0.95, unit: 'за 10 хв', source: 'блискавки' },
          { kind: 'hail', prob: 0.6, value: 3, unit: 'см', source: 'радар' },
          { kind: 'gust', prob: 0.9, value: 25, unit: 'м/с', source: 'модель' },
        ],
      }
    }
  }
}

export interface CreateOpts {
  type: StormType
  ef?: EF
  /** compass direction the storm comes FROM; -1 picks one of the 8 at random */
  fromDeg: number
  /** minutes until the leading edge of the hazard zone reaches `target` */
  etaMin: number
  target: XY
  /** sim time, ms */
  simNow: number
  seq: number
  rng: Rng
}

/** Which line across the storm should pass over the target (u in the storm frame). */
function aimU(type: StormType, sh: Shapes, rng: Rng): number {
  if (type === 'tornado' && sh.vortex) return sh.vortex[0]
  if (type === 'hurricane') return SIZE.hurricane.eye * 2 // right-front quadrant, the strongest
  if (type === 'windstorm') return 0
  const b = shapeBounds(sh.hazard)
  return (rng() - 0.5) * 0.2 * (b.maxU - b.minU) * 0.5
}

export function createStorm(o: CreateOpts): Storm {
  const { type, rng } = o
  const ef: EF = o.ef ?? 0
  const from = o.fromDeg < 0 ? Math.floor(rng() * 8) * 45 : o.fromDeg
  const headingDeg = (from + 180 + (rng() - 0.5) * 16 + 360) % 360
  const speedMs = between(rng, PRESETS[type].speedKmh) / 3.6
  const sh = buildShapes(type, ef, rng)

  // put the storm so that the front of its hazard zone reaches the target in etaMin
  const u = aimU(type, sh, rng)
  const ivs = intervalsAt(sh.hazard, u)
  const frontV = ivs.length ? ivs[ivs.length - 1][1] : 0
  const backV = ivs.length ? ivs[0][0] : 0
  const v0 = frontV + speedMs * o.etaMin * 60
  const { f, r } = basis(headingDeg)
  const center: XY = [o.target[0] - u * r[0] - v0 * f[0], o.target[1] - u * r[1] - v0 * f[1]]

  const passMin = (frontV - backV) / speedMs / 60
  const lifeMin = Math.round(o.etaMin + passMin + between(rng, PRESETS[type].lifeExtraMin))
  // the cell is already developing when first seen
  const bornAt = o.simNow - lifeMin * 0.06 * MIN_MS

  const storm: Storm = {
    id: `${PRESETS[type].prefix}-${o.seq}`,
    type,
    ef: type === 'tornado' ? ef : undefined,
    center,
    headingDeg,
    speedMs,
    bornAt,
    lifeMin,
    bands: sh.bands,
    hail: sh.hail,
    hazard: sh.hazard,
    front: sh.front,
    vortex: sh.vortex,
    corridorM: sh.corridorM,
    eyeM: sh.eyeM,
    phenomena: sh.phenomena,
    windMs: Math.round(sh.windMs * 10) / 10,
    track: [],
    strikes: [],
  }
  if (sh.vortex) {
    // seed the damage path the vortex has already left behind (touch-down ~12 min ago)
    for (let t = -12 * 60; t <= 0; t += 30) {
      storm.track.push(fromFrame(center, headingDeg, [sh.vortex[0], sh.vortex[1] + speedMs * t]))
    }
  }
  return storm
}

// ── life cycle ────────────────────────────────────────────────

export function lifePhase(s: Storm, simNow: number): number {
  return (simNow - s.bornAt) / (s.lifeMin * MIN_MS)
}

/** 0..1: grows to maturity, holds, then decays. */
export function intensity(s: Storm, simNow: number): number {
  const p = lifePhase(s, simNow)
  if (p < 0) return 0.6
  if (p < 0.12) return lerp(0.6, 1, p / 0.12)
  if (p < 0.85) return 1
  if (p < 1) return lerp(1, 0.35, (p - 0.85) / 0.15)
  return 0
}

/** Minutes of life left. */
export function lifeLeftMin(s: Storm, simNow: number): number {
  return s.lifeMin - (simNow - s.bornAt) / MIN_MS
}

/** Over (life ended) or the hazard zone is far past the point (km behind it). */
export function isFinished(s: Storm, simNow: number, sector: XY, passedByM = 15_000): boolean {
  if (lifeLeftMin(s, simNow) <= 0) return true
  const [, v] = toFrame(s.center, s.headingDeg, sector)
  return v < shapeBounds(s.hazard).minV - passedByM
}

// ── motion ────────────────────────────────────────────────────

const LIGHTNING_RATE: Record<StormType, number> = {
  thunderstorm: 46 / 600,
  tornado: 40 / 600,
  squall: 30 / 600,
  hurricane: 20 / 600,
  windstorm: 0,
}

export function stepStorm(s: Storm, dtS: number, simNow: number, rng: Rng) {
  const { f } = basis(s.headingDeg)
  s.center = [s.center[0] + f[0] * s.speedMs * dtS, s.center[1] + f[1] * s.speedMs * dtS]

  if (s.vortex) {
    const p = fromFrame(s.center, s.headingDeg, s.vortex)
    const last = s.track[s.track.length - 1]
    if (!last || dist(last, p) >= 150) s.track.push(p)
    if (s.track.length > 600) s.track.splice(0, s.track.length - 600)
  }

  // lightning: new strikes inside the heavy band, kept for 10 min of sim time
  const rate = LIGHTNING_RATE[s.type] * intensity(s, simNow)
  if (rate > 0) {
    const expected = rate * dtS
    let n = Math.floor(expected) + (rng() < expected % 1 ? 1 : 0)
    const zone = s.bands.find((b) => b.level === 2) ?? s.bands.find((b) => b.level === 1)
    if (zone) {
      let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity
      for (const [u, v] of zone.poly.outer) {
        minU = Math.min(minU, u); maxU = Math.max(maxU, u); minV = Math.min(minV, v); maxV = Math.max(maxV, v)
      }
      for (let tries = 0; n > 0 && tries < 40; tries++) {
        const p: XY = [lerp(minU, maxU, rng()), lerp(minV, maxV, rng())]
        if (!pointInPoly(zone.poly, p)) continue
        s.strikes.push({ p: fromFrame(s.center, s.headingDeg, p), t: simNow })
        n--
      }
    }
  }
  const cutoff = simNow - 10 * MIN_MS
  if (s.strikes.length && s.strikes[0].t < cutoff) s.strikes = s.strikes.filter((k) => k.t >= cutoff)
}

// ── fields ────────────────────────────────────────────────────

export const frameOf = (s: Storm, p: XY): XY => toFrame(s.center, s.headingDeg, p)

export function inHazard(s: Storm, p: XY): boolean {
  return pointInShape(s.hazard, frameOf(s, p))
}

/**
 * Tornado: the point is in the damage path — the EF corridor plus half of the safety
 * margin for track uncertainty. The full margin is used only for ETA and alerts (hazard).
 */
export function inCorridor(s: Storm, p: XY): boolean {
  if (!s.vortex || s.corridorM === undefined) return false
  return dist(frameOf(s, p), s.vortex) <= s.corridorM / 2 + SIZE.tornado.marginM / 2
}

const inBand0 = (s: Storm, q: XY) => s.bands.some((b) => b.level === 0 && pointInPoly(b.poly, q))

/** Gusts at a point right now, m/s (0 outside the storm's wind field). */
export function windAt(s: Storm, p: XY, simNow: number): number {
  const k = intensity(s, simNow)
  const q = frameOf(s, p)
  let w = 0
  switch (s.type) {
    case 'thunderstorm':
    case 'squall':
      w = pointInShape(s.hazard, q) ? s.windMs : inBand0(s, q) ? s.windMs * 0.55 : 0
      break
    case 'windstorm': {
      const { ru, rv } = SIZE.windstorm
      const rn = Math.hypot(q[0] / ru, q[1] / rv)
      w = pointInShape(s.hazard, q) ? s.windMs * (1 - 0.15 * rn) : rn < 1.3 ? lerp(s.windMs * 0.6, 8, (rn - 1) / 0.3) : 0
      break
    }
    case 'hurricane': {
      const { eye, hazardR, r } = SIZE.hurricane
      const d = Math.hypot(q[0], q[1])
      const wall = eye * 1.7
      if (d < eye) w = lerp(6, 18, d / eye)
      else if (d < wall) w = s.windMs
      else if (d < hazardR) w = lerp(s.windMs, 33, (d - wall) / (hazardR - wall))
      else if (d < r) w = lerp(32, 16, (d - hazardR) / (r - hazardR))
      break
    }
    case 'tornado':
      w = inCorridor(s, p) ? s.windMs : pointInShape(s.hazard, q) ? 22 : inBand0(s, q) ? 12 : 0
      break
  }
  return Math.max(0, w * k)
}

/** Rain rate at a frame point, mm/h. */
function rateAtFrame(s: Storm, q: XY): number {
  let level = -1
  for (const b of s.bands) if (b.level > level && pointInPoly(b.poly, q)) level = b.level
  return level < 0 ? 0 : BAND_RATE_MMH[level]
}

export function rainRateAt(s: Storm, p: XY): number {
  return rateAtFrame(s, frameOf(s, p))
}

/** Rain expected over a point for the next `minutes`, mm (1-min steps). */
export function rainNextMm(s: Storm, p: XY, simNow: number, minutes = 180): number {
  const [u, v0] = frameOf(s, p)
  const perMin = s.speedMs * 60
  const life = lifeLeftMin(s, simNow)
  let mm = 0
  for (let t = 0; t < Math.min(minutes, life); t++) mm += rateAtFrame(s, [u, v0 - perMin * t]) / 60
  return mm
}

/** Storm frame polygon → world metres. */
export function ringToWorld(s: Storm, pts: XY[], centre: XY = s.center): XY[] {
  return pts.map((q) => fromFrame(centre, s.headingDeg, q))
}

export const hasHail = (s: Storm) => s.phenomena.some((p) => p.kind === 'hail')

/** Storms whose winds destroy ground equipment (design §5). */
export const isSevere = (s: Storm) => s.type === 'hurricane' || s.type === 'windstorm' || (s.type === 'tornado' && (s.ef ?? 0) >= 2)
