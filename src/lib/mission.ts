import type { Field, LngLat, NoFlyZone, SprayParams } from '@/types'
import { fromLocal, generateSwaths, lanesFromSwaths, pathLength, polygonAreaHa, toLocal } from './geo'

export const DRONE_TANK_L = 40
const REFILL_MIN = 3

export interface SprayPlan {
  swaths: [LngLat, LngLat][]
  lanes: LngLat[][]
  laneLengthM: number[]
  fieldHa: number
  treatedHa: number
  passes: number
  routeKm: number
  solutionL: number
  refillsPerDrone: number
  durationMin: number
  sectorHa: number[]
}

/** Keeps the longer part of a swath that crosses a no-fly circle (+ buffer). */
function clipByZones(seg: [LngLat, LngLat], zones: NoFlyZone[]): [LngLat, LngLat] | null {
  let [a, b] = seg
  for (const z of zones) {
    const [ax, ay] = toLocal(a)
    const [bx, by] = toLocal(b)
    const [cx, cy] = toLocal(z.center)
    const r = z.radiusM + z.bufferM
    const dx = bx - ax
    const dy = by - ay
    const fx = ax - cx
    const fy = ay - cy
    const A = dx * dx + dy * dy
    const B = 2 * (fx * dx + fy * dy)
    const C = fx * fx + fy * fy - r * r
    const disc = B * B - 4 * A * C
    if (disc <= 0) continue
    const t1 = (-B - Math.sqrt(disc)) / (2 * A)
    const t2 = (-B + Math.sqrt(disc)) / (2 * A)
    if (t2 <= 0 || t1 >= 1) continue
    const before = Math.max(0, t1)
    const after = Math.max(0, 1 - t2)
    if (before < 0.05 && after < 0.05) return null
    const at = (t: number): LngLat => fromLocal(ax + dx * t, ay + dy * t)
    ;[a, b] = before >= after ? [a, at(t1)] : [at(t2), b]
  }
  return [a, b]
}

export function planSpray(field: Field, p: SprayParams, droneCount: number, zones: NoFlyZone[]): SprayPlan {
  const spacing = p.swathM * (1 - p.overlapPct / 100)
  const swaths = generateSwaths(field.polygon, spacing, p.headingDeg, p.edgeBufferM)
    .map((s) => clipByZones(s, zones))
    .filter((s): s is [LngLat, LngLat] => s !== null)
  const n = Math.max(1, droneCount)
  const lanes = lanesFromSwaths(swaths, n)
  const laneLengthM = lanes.map(pathLength)
  const sprayedLen = swaths.reduce((s, [a, b]) => s + pathLength([a, b]), 0)
  const treatedHa = (sprayedLen * spacing) / 10_000
  const solutionL = treatedHa * p.rateLHa
  const refillsPerDrone = Math.max(0, Math.ceil(solutionL / n / DRONE_TANK_L) - 1)
  const speedMs = p.speedKmh / 3.6
  const longest = Math.max(0, ...laneLengthM)
  const durationMin = longest / speedMs / 60 + refillsPerDrone * REFILL_MIN
  const sectorHa = lanes.map((lane) => {
    let len = 0
    for (let i = 0; i + 1 < lane.length; i += 2) len += pathLength([lane[i], lane[i + 1]])
    return (len * spacing) / 10_000
  })
  return {
    swaths,
    lanes,
    laneLengthM,
    fieldHa: polygonAreaHa(field.polygon),
    treatedHa,
    passes: swaths.length,
    routeKm: laneLengthM.reduce((s, l) => s + l, 0) / 1000,
    solutionL,
    refillsPerDrone,
    durationMin,
    sectorHa,
  }
}

export function formatDuration(min: number): string {
  const h = Math.floor(min / 60)
  const m = Math.round(min % 60)
  return `${h}:${String(m).padStart(2, '0')}`
}
