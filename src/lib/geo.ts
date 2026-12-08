import type { LngLat } from '@/types'

/** Local planar frame (metres) anchored near the farm. Accurate enough for a few km. */
export const ORIGIN: LngLat = [34.5, 49.6]
const M_PER_DEG_LAT = 111_320
const M_PER_DEG_LNG = 111_320 * Math.cos((ORIGIN[1] * Math.PI) / 180)

type XY = [number, number]

export function fromLocal(x: number, y: number): LngLat {
  return [ORIGIN[0] + x / M_PER_DEG_LNG, ORIGIN[1] + y / M_PER_DEG_LAT]
}

export function toLocal(p: LngLat): XY {
  return [(p[0] - ORIGIN[0]) * M_PER_DEG_LNG, (p[1] - ORIGIN[1]) * M_PER_DEG_LAT]
}

export function distanceM(a: LngLat, b: LngLat): number {
  const [ax, ay] = toLocal(a)
  const [bx, by] = toLocal(b)
  return Math.hypot(bx - ax, by - ay)
}

/** Compass bearing a→b in degrees (0 = north, clockwise). */
export function bearingDeg(a: LngLat, b: LngLat): number {
  const [ax, ay] = toLocal(a)
  const [bx, by] = toLocal(b)
  const deg = (Math.atan2(bx - ax, by - ay) * 180) / Math.PI
  return (deg + 360) % 360
}

export function polygonAreaHa(poly: LngLat[]): number {
  const pts = poly.map(toLocal)
  let s = 0
  for (let i = 0; i < pts.length; i++) {
    const [x1, y1] = pts[i]
    const [x2, y2] = pts[(i + 1) % pts.length]
    s += x1 * y2 - x2 * y1
  }
  return Math.abs(s) / 2 / 10_000
}

export function centroid(poly: LngLat[]): LngLat {
  const n = poly.length
  return [poly.reduce((s, p) => s + p[0], 0) / n, poly.reduce((s, p) => s + p[1], 0) / n]
}

export function pathLength(path: LngLat[]): number {
  let d = 0
  for (let i = 1; i < path.length; i++) d += distanceM(path[i - 1], path[i])
  return d
}

/** Position and heading at a distance along a polyline (clamped). */
export function pointAlong(path: LngLat[], dist: number): { pos: LngLat; headingDeg: number; done: boolean } {
  let rest = Math.max(0, dist)
  for (let i = 1; i < path.length; i++) {
    const seg = distanceM(path[i - 1], path[i])
    if (rest <= seg) {
      const t = seg === 0 ? 0 : rest / seg
      const a = path[i - 1]
      const b = path[i]
      return { pos: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], headingDeg: bearingDeg(a, b), done: false }
    }
    rest -= seg
  }
  const last = path[path.length - 1]
  const prev = path[path.length - 2] ?? last
  return { pos: last, headingDeg: bearingDeg(prev, last), done: true }
}

/** The part of a polyline from its start up to `dist`. */
export function sliceAlong(path: LngLat[], dist: number): LngLat[] {
  if (dist <= 0 || path.length < 2) return []
  const out: LngLat[] = [path[0]]
  let rest = dist
  for (let i = 1; i < path.length; i++) {
    const seg = distanceM(path[i - 1], path[i])
    if (rest <= seg) {
      out.push(pointAlong([path[i - 1], path[i]], rest).pos)
      return out
    }
    out.push(path[i])
    rest -= seg
  }
  return out
}

/** Walks from a towards b by `step` metres; returns the new point and whether b was reached. */
export function stepTowards(a: LngLat, b: LngLat, step: number): { pos: LngLat; arrived: boolean } {
  const d = distanceM(a, b)
  if (d <= step) return { pos: b, arrived: true }
  const t = step / d
  return { pos: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], arrived: false }
}

export function circlePolygon(center: LngLat, radiusM: number, steps = 64): LngLat[] {
  const [cx, cy] = toLocal(center)
  const ring: LngLat[] = []
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * Math.PI * 2
    ring.push(fromLocal(cx + Math.cos(a) * radiusM, cy + Math.sin(a) * radiusM))
  }
  return ring
}

function rotate([x, y]: XY, rad: number): XY {
  const c = Math.cos(rad)
  const s = Math.sin(rad)
  return [x * c - y * s, x * s + y * c]
}

/**
 * Parallel swath segments covering a polygon.
 * @param headingDeg compass bearing the passes run along
 * @param spacingM   distance between pass centre-lines
 * @param edgeBufferM headland kept untreated at the polygon edge
 */
export function generateSwaths(
  poly: LngLat[],
  spacingM: number,
  headingDeg: number,
  edgeBufferM = 0,
): [LngLat, LngLat][] {
  if (spacingM <= 0.5 || poly.length < 3) return []
  const alpha = ((90 - headingDeg) * Math.PI) / 180 // direction angle from the x-axis
  const pts = poly.map((p) => rotate(toLocal(p), -alpha))
  const ys = pts.map((p) => p[1])
  const minY = Math.min(...ys) + edgeBufferM
  const maxY = Math.max(...ys) - edgeBufferM
  const segments: [LngLat, LngLat][] = []
  for (let y = minY + spacingM / 2; y <= maxY; y += spacingM) {
    const xs: number[] = []
    for (let i = 0; i < pts.length; i++) {
      const [x1, y1] = pts[i]
      const [x2, y2] = pts[(i + 1) % pts.length]
      if ((y1 <= y && y2 > y) || (y2 <= y && y1 > y)) xs.push(x1 + ((y - y1) / (y2 - y1)) * (x2 - x1))
    }
    if (xs.length < 2) continue
    xs.sort((a, b) => a - b)
    const x0 = xs[0] + edgeBufferM
    const x1 = xs[xs.length - 1] - edgeBufferM
    if (x1 - x0 < spacingM) continue
    const a = rotate([x0, y], alpha)
    const b = rotate([x1, y], alpha)
    segments.push([fromLocal(a[0], a[1]), fromLocal(b[0], b[1])])
  }
  return segments
}

/** Splits swaths into `n` contiguous sectors and turns each into a back-and-forth path. */
export function lanesFromSwaths(swaths: [LngLat, LngLat][], n: number): LngLat[][] {
  const lanes: LngLat[][] = []
  const per = Math.ceil(swaths.length / Math.max(1, n))
  for (let k = 0; k < n; k++) {
    const chunk = swaths.slice(k * per, (k + 1) * per)
    const path: LngLat[] = []
    chunk.forEach(([a, b], i) => {
      if (i % 2 === 0) path.push(a, b)
      else path.push(b, a)
    })
    lanes.push(path)
  }
  return lanes
}

export function boundsOf(points: LngLat[]): [LngLat, LngLat] {
  const xs = points.map((p) => p[0])
  const ys = points.map((p) => p[1])
  return [
    [Math.min(...xs), Math.min(...ys)],
    [Math.max(...xs), Math.max(...ys)],
  ]
}
