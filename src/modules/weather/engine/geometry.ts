/**
 * Planar geometry for storms. Shapes live in the storm frame (u across the motion,
 * v forward), the world is lib/geo local metres (x east, y north).
 */
import type { Poly, Shape, XY } from '../types'

export type Rng = () => number

/** Small deterministic PRNG (mulberry32) so storms and tests are reproducible. */
export function makeRng(seed: number): Rng {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export const lerp = (a: number, b: number, t: number) => a + (b - a) * t
export const between = (rng: Rng, [a, b]: readonly [number, number]) => lerp(a, b, rng())
const RAD = Math.PI / 180

// ── frames ────────────────────────────────────────────────────

/** Forward and right unit vectors for a compass heading. */
export function basis(headingDeg: number): { f: XY; r: XY } {
  const h = headingDeg * RAD
  return { f: [Math.sin(h), Math.cos(h)], r: [Math.cos(h), -Math.sin(h)] }
}

export function toFrame(center: XY, headingDeg: number, p: XY): XY {
  const { f, r } = basis(headingDeg)
  const dx = p[0] - center[0]
  const dy = p[1] - center[1]
  return [dx * r[0] + dy * r[1], dx * f[0] + dy * f[1]]
}

export function fromFrame(center: XY, headingDeg: number, [u, v]: XY): XY {
  const { f, r } = basis(headingDeg)
  return [center[0] + u * r[0] + v * f[0], center[1] + u * r[1] + v * f[1]]
}

// ── shape builders ────────────────────────────────────────────

/**
 * Closed ring around (cu, cv) with semi-axes ru (across) and rv (along).
 * `power` > 2 gives a squarer superellipse; `amp` adds a smooth irregular edge so
 * radar bands do not look like perfect ellipses.
 */
export function blob(
  cu: number,
  cv: number,
  ru: number,
  rv: number,
  opts: { rng?: Rng; amp?: number; power?: number; n?: number } = {},
): XY[] {
  const { rng, amp = 0, power = 2, n = 72 } = opts
  const ph = [0, 0, 0].map(() => (rng ? rng() * Math.PI * 2 : 0))
  const pts: XY[] = []
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2
    const c = Math.cos(a)
    const s = Math.sin(a)
    const k = amp ? 1 + amp * (0.55 * Math.sin(2 * a + ph[0]) + 0.3 * Math.sin(3 * a + ph[1]) + 0.15 * Math.sin(5 * a + ph[2])) : 1
    const e = 2 / power
    pts.push([cu + ru * k * Math.sign(c) * Math.abs(c) ** e, cv + rv * k * Math.sign(s) * Math.abs(s) ** e])
  }
  return pts
}

export function circle(cu: number, cv: number, r: number, n = 64): XY[] {
  return blob(cu, cv, r, r, { n })
}

/** Ring (annulus) as a polygon with a hole. */
export function ring(r1: number, r2: number, n = 96): Poly {
  return { outer: circle(0, 0, r2, n), holes: [circle(0, 0, r1, n)] }
}

/** Sector of an annulus between angles a0..a1 (radians, math convention in the u/v plane). */
export function ringSector(r1: number, r2: number, a0: number, a1: number, n = 24): XY[] {
  const out: XY[] = []
  for (let i = 0; i <= n; i++) {
    const a = lerp(a0, a1, i / n)
    out.push([r2 * Math.cos(a), r2 * Math.sin(a)])
  }
  for (let i = n; i >= 0; i--) {
    const a = lerp(a0, a1, i / n)
    out.push([r1 * Math.cos(a), r1 * Math.sin(a)])
  }
  return out
}

/** Spiral rain band: centre line r = r0 → r1 while turning `turns`·2π, tapering width. */
export function spiralArm(phase: number, r0: number, r1: number, turns: number, width: number, n = 60): XY[] {
  const left: XY[] = []
  const right: XY[] = []
  for (let i = 0; i <= n; i++) {
    const t = i / n
    const r = lerp(r0, r1, t)
    const a = phase + t * turns * Math.PI * 2
    const w = (width * (1 - 0.55 * t)) / 2
    left.push([(r - w) * Math.cos(a), (r - w) * Math.sin(a)])
    right.push([(r + w) * Math.cos(a), (r + w) * Math.sin(a)])
  }
  return [...left, ...right.reverse()]
}

/** Outline of a polyline buffered by `half` metres (flat joins, round caps). */
export function corridor(path: XY[], half: number, capSteps = 8): XY[] {
  if (path.length === 0) return []
  if (path.length === 1) return circle(path[0][0], path[0][1], half, 24)
  const left: XY[] = []
  const right: XY[] = []
  const dirAt = (i: number): XY => {
    const a = path[Math.max(0, i - 1)]
    const b = path[Math.min(path.length - 1, i + 1)]
    const dx = b[0] - a[0]
    const dy = b[1] - a[1]
    const l = Math.hypot(dx, dy) || 1
    return [dx / l, dy / l]
  }
  for (let i = 0; i < path.length; i++) {
    const [dx, dy] = dirAt(i)
    const [x, y] = path[i]
    left.push([x - dy * half, y + dx * half])
    right.push([x + dy * half, y - dx * half])
  }
  const cap = (c: XY, d: XY, start: boolean): XY[] => {
    const base = Math.atan2(d[1], d[0]) + (start ? Math.PI / 2 : -Math.PI / 2)
    const pts: XY[] = []
    for (let k = 1; k < capSteps; k++) {
      const a = base + (k / capSteps) * Math.PI
      pts.push([c[0] + Math.cos(a) * half, c[1] + Math.sin(a) * half])
    }
    return pts
  }
  const last = path.length - 1
  return [...left, ...cap(path[last], dirAt(last), false), ...right.reverse(), ...cap(path[0], dirAt(0), true)]
}

// ── queries ───────────────────────────────────────────────────

function ringContains(ringPts: XY[], [x, y]: XY): boolean {
  let inside = false
  for (let i = 0, j = ringPts.length - 1; i < ringPts.length; j = i++) {
    const [xi, yi] = ringPts[i]
    const [xj, yj] = ringPts[j]
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside
  }
  return inside
}

export function pointInPoly(poly: Poly, p: XY): boolean {
  if (!ringContains(poly.outer, p)) return false
  return !(poly.holes ?? []).some((h) => ringContains(h, p))
}

export function pointInShape(shape: Shape, p: XY): boolean {
  return shape.some((poly) => pointInPoly(poly, p))
}

/** v-coordinates where a ring crosses the vertical line u = const. */
function crossings(ringPts: XY[], u: number, out: number[]) {
  for (let i = 0, j = ringPts.length - 1; i < ringPts.length; j = i++) {
    const [ui, vi] = ringPts[i]
    const [uj, vj] = ringPts[j]
    if (ui > u !== uj > u) out.push(vi + ((u - ui) / (uj - ui)) * (vj - vi))
  }
}

/** Sorted, merged [vFrom, vTo] intervals where the line u = const is inside the shape. */
export function intervalsAt(shape: Shape, u: number): [number, number][] {
  const all: [number, number][] = []
  for (const poly of shape) {
    const vs: number[] = []
    crossings(poly.outer, u, vs)
    for (const h of poly.holes ?? []) crossings(h, u, vs)
    vs.sort((a, b) => a - b)
    for (let i = 0; i + 1 < vs.length; i += 2) all.push([vs[i], vs[i + 1]])
  }
  all.sort((a, b) => a[0] - b[0])
  const merged: [number, number][] = []
  for (const iv of all) {
    const last = merged[merged.length - 1]
    if (last && iv[0] <= last[1]) last[1] = Math.max(last[1], iv[1])
    else merged.push([iv[0], iv[1]])
  }
  return merged
}

export function shapeBounds(shape: Shape): { minU: number; maxU: number; minV: number; maxV: number } {
  let minU = Infinity
  let maxU = -Infinity
  let minV = Infinity
  let maxV = -Infinity
  for (const poly of shape) {
    for (const [u, v] of poly.outer) {
      minU = Math.min(minU, u)
      maxU = Math.max(maxU, u)
      minV = Math.min(minV, v)
      maxV = Math.max(maxV, v)
    }
  }
  return { minU, maxU, minV, maxV }
}

export const dist = (a: XY, b: XY) => Math.hypot(b[0] - a[0], b[1] - a[1])
